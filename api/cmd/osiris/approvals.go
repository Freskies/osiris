package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
)

// The picker exposes only usernames to operators who can submit a shipment.
const approverDirectory = `SELECT jsonb_build_object('items',coalesce((
	SELECT jsonb_agg(u.username ORDER BY lower(u.username),u.username)
	FROM app_users u
	WHERE $2='' OR EXISTS (
		SELECT FROM document_permissions p
		WHERE p.username=u.username AND p.resource='rds' AND p.role_code=$2
			AND (coalesce(cardinality($3::text[]),0)=0 OR p.site_id=ANY($3))
	)
),'[]')) WHERE EXISTS (SELECT FROM rds_access WHERE username=$1 AND can_submit)`

// A personal nomination stays valid without a site role. Role signatures require a current grant.
const ownDecisions = `SELECT draft_id,position,role_code,rejection FROM rds_approvals r
	WHERE signer=$1 AND (assignee=$1 OR EXISTS (
		SELECT FROM document_permissions g WHERE g.username=$1 AND g.resource='rds'
			AND g.role_code=r.role_code AND g.site_id=ANY(r.sites)
	))`

const approvalScope = ` FROM rds_drafts d JOIN rds_sites s ON s.id=d.site_id
LEFT JOIN rds_access a ON a.site_id=d.site_id AND a.username=$1
LEFT JOIN LATERAL (
	(SELECT position,role_code,NULL::text AS decision FROM approval_queue
		WHERE draft_id=d.id AND username=$1 AND (NOT $3::boolean OR on_desk)
		ORDER BY position LIMIT 1)
	UNION ALL
	SELECT position,role_code,CASE WHEN rejection IS NULL THEN 'approve' ELSE 'reject' END
	FROM (` + ownDecisions + `) own WHERE draft_id=d.id AND d.status='In Firma' AND NOT $2::boolean
) p ON true
WHERE (p.position IS NOT NULL OR (NOT $2::boolean AND a.username IS NOT NULL AND EXISTS (
	SELECT FROM rds_approvals WHERE draft_id=d.id
)))`

const approvalList = `SELECT jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object(
	'id',d.id,'number',d.base_number||case when d.revision>1 then '-'||d.revision else '' end,
	'version',d.version,'requester',d.requester,'site',s.name,'position',p.position,'role',p.role_code,
	'recipient',d.body->>'recipient','decision',p.decision,
	'canSign',p.position IS NOT NULL,'status',d.status
) order by p.position IS NULL,d.updated_at DESC,d.id,p.position),'[]'))` + approvalScope

const approvalDetail = `SELECT jsonb_build_object(
	'record',` + draftFields + ` || d.body || jsonb_build_object('actions',array['read']),
	'site',jsonb_build_object('id',s.id,'name',s.name,'code',coalesce(s.short_code,upper(s.id)))
) || ` + catalogData + approvalScope + ` AND d.id::text=$4 LIMIT 1`

func submitApprovals(ctx context.Context, tx *sql.Tx, id, site string, body draftBody) error {
	if len(body.Lines) == 0 || len(body.Approvers) == 0 {
		return &invalidField{"approvers", "Inserisci almeno una merce e un approvatore."}
	}
	type group struct{ stage, scope, role string }
	counts := map[group]int{}
	for i, p := range body.Approvers {
		required := 1
		if p.Username == "" {
			if p.Role == "rds" || p.Role == "customs" {
				p.Sites = []string{site}
			}
			if len(p.Sites) == 0 {
				return &invalidField{fmt.Sprintf("approvers.%d.role", i), "Seleziona un ruolo e le eventuali sedi."}
			}
			// Keep the first site as the legacy single-site reference.
			p.Division = p.Sites[0]
			key := group{p.Sequence, strings.Join(p.Sites, "\x00"), p.Role}
			counts[key]++
			required = counts[key]
		}
		var valid bool
		err := tx.QueryRowContext(ctx, `SELECT CASE WHEN $1<>'' THEN EXISTS(SELECT FROM app_users WHERE username=$1)
			ELSE (SELECT count(DISTINCT username) FROM document_permissions WHERE role_code=$2 AND site_id=ANY($3::text[]) AND resource='rds') >= $4 END`,
			p.Username, p.Role, p.Sites, required).Scan(&valid)
		if err != nil {
			return err
		}
		if !valid {
			return &invalidField{fmt.Sprintf("approvers.%d.username", i), fmt.Sprintf("Approvatore %d: verifica l’utente o la disponibilità di firmatari distinti per ruolo e sedi.", i+1)}
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO rds_approvals(draft_id,position,stage,assignee,division,role_code,sites)
			VALUES($1,$2,$3::text::integer,nullif($4,''),nullif($5,''),$6,coalesce($7::text[],'{}'))`, id, i+1, p.Sequence, p.Username, p.Division, p.Role, p.Sites)
		if err != nil {
			return err
		}
	}
	_, err := tx.ExecContext(ctx, "UPDATE rds_drafts SET status='In Firma' WHERE id=$1", id)
	return err
}

func (a auth) decide(w http.ResponseWriter, r *http.Request, user string) {
	var input struct {
		Position         int
		Version          int64
		Decision, Reason string
	}
	err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&input)
	input.Reason = strings.TrimSpace(input.Reason)
	reject := input.Decision == "reject"
	if err != nil || input.Position < 1 || input.Version < 1 || (!reject && input.Decision != "approve") || reject != (input.Reason != "") {
		problem(w, 422, "invalid_decision", "Controlla la decisione e indica il motivo del rifiuto.")
		return
	}
	ctx := r.Context()
	id := r.PathValue("id")
	fail := func() { problem(w, 503, "unavailable", "Firma non registrata. Riprova.") }
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		fail()
		return
	}
	defer tx.Rollback()
	if _, err = tx.ExecContext(ctx, "SELECT FROM app_users WHERE username=$1 FOR SHARE", user); err != nil {
		fail()
		return
	}
	var version int64
	var status string
	err = tx.QueryRowContext(ctx, "SELECT version,status FROM rds_drafts WHERE id::text=$1 FOR UPDATE", id).Scan(&version, &status)
	if errors.Is(err, sql.ErrNoRows) {
		problem(w, 404, "not_found", "RDS non disponibile.")
		return
	}
	if err != nil {
		fail()
		return
	}
	var repeated, allowed bool
	err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT FROM rds_approvals WHERE draft_id=$2 AND position=$3 AND signer=$1 AND coalesce(rejection,'')=$4),
		EXISTS(SELECT FROM pending_approvals WHERE draft_id=$2 AND position=$3 AND username=$1)
		OR EXISTS(SELECT FROM (`+ownDecisions+`) own WHERE draft_id=$2 AND position=$3)`, user, id, input.Position, input.Reason).Scan(&repeated, &allowed)
	if err != nil {
		fail()
		return
	}
	if repeated && status != "Annullata" {
		writeJSON(w, 200, true)
		return
	}
	if !allowed || status != "In Firma" {
		problem(w, 403, "not_assigned", "Firma non disponibile.")
		return
	}
	if version != input.Version {
		problem(w, 409, "version_conflict", "RDS aggiornata. Riapri la richiesta.")
		return
	}
	_, err = tx.ExecContext(ctx, `UPDATE rds_approvals SET signer=$3,signed_at=now(),rejection=nullif($4,'')
		WHERE draft_id=$1 AND position=$2`, id, input.Position, user, input.Reason)
	if err != nil {
		fail()
		return
	}
	// Keep every decision reversible until the last signature closes the request.
	_, err = tx.ExecContext(ctx, `UPDATE rds_drafts SET updated_by=$2,updated_at=now(),version=version+1,
		status=CASE WHEN EXISTS(SELECT FROM rds_approvals WHERE draft_id=$1 AND signer IS NULL) THEN 'In Firma'
		WHEN EXISTS(SELECT FROM rds_approvals WHERE draft_id=$1 AND rejection IS NOT NULL) THEN 'Rifiutata'
		ELSE 'Autorizzata' END WHERE id=$1`, id, user)
	if err != nil || tx.Commit() != nil {
		fail()
		return
	}
	writeJSON(w, 200, true)
}
