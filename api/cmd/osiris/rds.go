package main

import (
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

var decimal = regexp.MustCompile(`^[+-]?[0-9]+([.,][0-9]+)?$`)
var lineID = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)

func problem(w http.ResponseWriter, status int, code, message string) {
	w.Header().Set("Content-Type", "application/problem+json")
	writeJSON(w, status, map[string]string{"code": code, "message": message})
}

const draftFields = `jsonb_build_object('id',d.id,'siteId',d.site_id,'requester',d.requester,
	'version',d.version,'status',d.status,'number',d.base_number||case when d.revision>1 then '-'||d.revision else '' end,'self','/rds/'||d.id,'inherited',d.creation_estimated,'updatedAt',d.updated_at,'updatedBy',d.updated_by,'createdAt',d.created_at,'createdBy',d.requester,
	'consolidatedAt',d.consolidated_at,
	'canDispatch',d.status='Consolidata' AND a.can_pack AND EXISTS(SELECT FROM dispatch_queue WHERE rds_id=d.id),
	'canCancelConsolidated',d.status='Consolidata' AND EXISTS(SELECT FROM app_users WHERE username=$1 AND is_admin)
	AND EXISTS(SELECT FROM dispatch_roots WHERE rds_id=d.id AND status IS DISTINCT FROM 'Confermata'),
	'decisions', (select jsonb_object_agg(position,jsonb_build_object('signer',signer,'reason',rejection)) from rds_approvals where draft_id=d.id and signer is not null),
	'actions',case when d.status='Rifiutata' and a.can_create and a.can_edit
	and not exists(select 1 from rds_drafts child where child.predecessor=d.id) then array['read','revise']
	when d.status='Bozza' and a.can_edit then array['read','edit']
	when d.status in ('Bozza','In Firma','Autorizzata') and a.can_pack then array['read','pack'] else array['read'] end ||
	case when d.status='Autorizzata' and a.can_consolidate
	then array['consolidate'] else array[]::text[] end ||
	case when d.requester=$1 and a.can_edit and d.status in ('Bozza','In Firma','Autorizzata')
	then array['cancel'] else array[]::text[] end)`

const materialSearch = `SELECT jsonb_build_object('items',coalesce((
	SELECT jsonb_agg(m) FROM (
		SELECT code,description,unit FROM materials
		WHERE ($3::text IS NULL OR lower(code || ' ' || description || coalesce(' ' || status,'') ||
			coalesce(' ' || source_unit,'')) LIKE lower($3) ESCAPE chr(92))
		AND (strpos(lower(code),lower($2))>0 OR strpos(lower(description),lower($2))>0)
		ORDER BY (lower(code)=lower($2)) DESC, (strpos(lower(code),lower($2))=1) DESC, code
		LIMIT 60
	) m
),'[]')) WHERE EXISTS (SELECT FROM rds_access WHERE username=$1)`

const visibleDrafts = ` FROM rds_drafts d JOIN rds_read_scope a ON a.site_id=d.site_id AND a.username=$1 AND (NOT a.consolidated_only OR d.consolidated_at IS NOT NULL) `

// Read versions and menus in one snapshot. Matching versions skip all catalog aggregates.
const rdsCatalogs = `SELECT jsonb_build_object(
	'version',menus::text,'accounting',accounting::text,'parties',parties::text,'sites',sites::text
) || CASE WHEN menus::text=$2 THEN '{}'::jsonb ELSE ` + catalogData + ` END
FROM rds_catalog_versions WHERE EXISTS (SELECT FROM rds_read_scope WHERE username=$1)`

const catalogData = `jsonb_build_object(
	'catalogs', (SELECT jsonb_object_agg(kind, entries) FROM (
		SELECT kind, jsonb_agg(jsonb_build_object('code',code,'name',name) ORDER BY code) entries
		FROM reference_entries WHERE kind IN ('causes','kinds','incoterms','currencies','porto','choices','packaging')
		GROUP BY kind
		UNION ALL
		SELECT 'licenses',jsonb_agg(to_jsonb(l) ORDER BY code) FROM trade_licenses l
		UNION ALL
		SELECT 'exportNotes',jsonb_agg(jsonb_build_object('code',code,'name',name,'template',template) ORDER BY code)
		FROM export_notes
		UNION ALL
		SELECT 'materialTypes',jsonb_agg(jsonb_build_object('code',code,'name',description) ORDER BY code)
		FROM customs_codes WHERE obsolete IS NOT TRUE
		UNION ALL
		SELECT 'countries',jsonb_agg(jsonb_build_object('code',c.code,'name',c.name,'alias',p.name) ORDER BY c.code)
		FROM countries c LEFT JOIN phone_regions p USING (code)
		UNION ALL
		SELECT 'phones',jsonb_agg(jsonb_build_object('code',p.code,'name',p.name,'prefix',p.prefix,'alias',c.name) ORDER BY p.code)
		FROM phone_regions p LEFT JOIN countries c USING (code)
	) catalogs),
	'units', (SELECT jsonb_agg(jsonb_build_object('code',code,'label',label) ORDER BY position,code) FROM material_units)
)`

func (a auth) drafts(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, err := a.currentIdentity(r)
	unavailable := func() { problem(w, 503, "unavailable", "Servizio non disponibile. Riprova.") }
	if err != nil {
		unavailable()
		return
	}
	if !user.Authenticated {
		problem(w, 401, "unauthenticated", "Accedi a Osiris.")
		return
	}
	if r.Pattern == "POST /api/approvals/{id}" {
		a.decide(w, r, user.Username)
		return
	}
	if r.URL.Path == "/api/rds/query" {
		a.queryRDS(w, r, user.Username)
		return
	}
	id := r.PathValue("id")
	var result json.RawMessage
	if r.Method == "GET" {
		if r.Pattern == "GET /api/approvals/{id}" {
			err = a.db.QueryRowContext(ctx, approvalDetail, user.Username, false, false, id).Scan(&result)
		} else if r.URL.Path == "/api/approvals" {
			filter := r.URL.Query().Get("firma")
			err = a.db.QueryRowContext(ctx, approvalList, user.Username, filter == "mia" || filter == "scrivania", filter == "scrivania").Scan(&result)
		} else if r.URL.Path == "/api/rds/approvers" {
			filters := r.URL.Query()
			err = a.db.QueryRowContext(ctx, approverDirectory, user.Username, filters.Get("role"), filters["site"]).Scan(&result)
		} else if r.URL.Path == "/api/rds/parties" {
			term := strings.TrimSpace(r.URL.Query().Get("q"))
			offset, errOffset := strconv.ParseUint(r.URL.Query().Get("offset"), 10, 31)
			if errOffset != nil {
				offset = 0
			}
			err = a.db.QueryRowContext(ctx, partySearch, user.Username, term, r.URL.Query().Get("selected"), offset,
				r.URL.Query().Get("recipient") == "true", r.URL.Query().Get("code"), pickerPattern(term)).Scan(&result)
		} else if r.URL.Path == "/api/rds/catalogs" {
			err = a.db.QueryRowContext(ctx, rdsCatalogs, user.Username, r.URL.Query().Get("version")).Scan(&result)
		} else if r.URL.Path == "/api/rds/materials" {
			term := strings.TrimSpace(r.URL.Query().Get("q"))
			err = a.db.QueryRowContext(ctx, materialSearch, user.Username, term, pickerPattern(term)).Scan(&result)
		} else if r.URL.Path == "/api/rds/accounting" {
			err = a.db.QueryRowContext(ctx, accountingCatalog, user.Username).Scan(&result)
		} else if r.URL.Path == "/api/desk" {
			err = a.db.QueryRowContext(ctx, deskSQL, user.Username).Scan(&result)
		} else if id == "" {
			err = a.db.QueryRowContext(ctx, `SELECT jsonb_build_object(
	'sites', COALESCE((SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'canCreate',a.can_create,'canPack',a.can_pack,'responsible',a.responsible,'ursResponsible',a.urs_responsible,
	'code',coalesce(s.short_code,upper(s.id)),
	'nextByYear',case when a.can_create then coalesce((
		SELECT jsonb_object_agg(substr(prefix,4,4),(last_number+1)::text)
		FROM rds_counters WHERE substr(prefix,8)=coalesce(s.short_code,upper(s.id))
	),'{}') end) ORDER BY s.name)
	FROM rds_sites s JOIN rds_read_scope a ON a.site_id=s.id WHERE a.username=$1),'[]'),
	'dispatchAccess', EXISTS(SELECT FROM dispatch_access WHERE username=$1),
	'dispatchCount', `+dispatchDeskCount+`,
	'approvalCount', (SELECT count(distinct draft_id) FROM approval_queue WHERE username=$1 AND on_desk),
	'deskCount', (SELECT count(*)`+deskScope+`))`, user.Username).Scan(&result)
		} else {
			err = a.db.QueryRowContext(ctx, "SELECT "+draftFields+" || d.body"+visibleDrafts+"WHERE d.id::text=$2", user.Username, id).Scan(&result)
		}
		if errors.Is(err, sql.ErrNoRows) {
			problem(w, 404, "not_found", "Bozza non disponibile.")
			return
		}
		if err != nil {
			unavailable()
			return
		}
		writeJSON(w, 200, result)
		return
	}
	var input struct {
		Site        string `json:"siteId"`
		Version     int64  `json:"version"`
		Consolidate bool   `json:"consolidate"`
		Submit      bool   `json:"submit"`
		draftBody
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil {
		var size *http.MaxBytesError
		var mismatch *json.UnmarshalTypeError
		switch {
		case errors.As(err, &size):
			problem(w, 413, "too_large", "La bozza supera 2 MB. Riduci il contenuto prima di salvare.")
		case errors.As(err, &mismatch):
			problem(w, 422, "invalid_type", fmt.Sprintf("Formato non valido nel campo %s. Ricevuto %s.", mismatch.Field, mismatch.Value))
		case strings.HasPrefix(err.Error(), "json: unknown field "):
			problem(w, 422, "unknown_field", "Campo non riconosciuto nella bozza: "+strings.TrimPrefix(err.Error(), "json: unknown field "))
		default:
			problem(w, 422, "invalid_json", fmt.Sprintf("La richiesta JSON è incompleta o non valida vicino al byte %d.", decoder.InputOffset()))
		}
		return
	}
	if decoder.Decode(new(any)) != io.EOF {
		problem(w, 422, "invalid_json", "La richiesta contiene dati aggiuntivi dopo la bozza.")
		return
	}
	if r.Pattern == "POST /api/rds/boxes/fit" {
		// Pure geometry check without reading a draft.
		message := ""
		if issue := checkDimensions(input.Boxes); issue != nil {
			message = issue.Error()
		}
		writeJSON(w, 200, map[string]string{"message": message})
		return
	}
	if strings.TrimSpace(input.Site) == "" {
		fields := input.requiredFields(input.Submit)
		fields["siteId"] = "Seleziona il sito della spedizione."
		requiredProblem(w, fields)
		return
	}
	if id != "" && input.Version < 1 {
		problem(w, 422, "invalid_version", "Manca la versione della bozza. Apri la pratica in una nuova scheda per verificare la versione salvata.")
		return
	}
	for _, date := range []struct{ path, label, value string }{{"openingDate", "Data apertura", input.OpeningDate}, {"delivery", "Data consegna", input.Delivery}, {"packingDate", "Data imballo", input.PackingDate}} {
		if _, err = time.Parse(time.DateOnly, date.value); date.value != "" && err != nil {
			fieldProblem(w, date.path, date.label+": inserisci una data valida.")
			return
		}
	}
	if input.Completion != "" {
		percent := amount(input.Completion)
		if percent == nil || percent.Sign() < 0 || percent.Cmp(amount("100")) > 0 {
			fieldProblem(w, "completion", "Completamento: inserisci una percentuale tra 0 e 100.")
			return
		}
	}
	packing := r.Pattern == "PUT /api/rds/{id}/boxes"
	if packing && input.Boxes == nil {
		problem(w, 422, "missing_boxes", "Indica i colli da salvare.")
		return
	}
	if input.Boxes == nil {
		input.Boxes = []parcel{}
	}
	if input.Approvers == nil {
		input.Approvers = []approver{}
	}
	if input.Lines == nil {
		input.Lines = []material{}
	}
	seen := map[string]bool{}
	for i := range input.Lines {
		l := &input.Lines[i]
		if l.ID == "" {
			l.ID = rand.Text()
		}
		if !lineID.MatchString(l.ID) || seen[l.ID] {
			problem(w, 422, "invalid_line", "Identificativo riga non valido.")
			return
		}
		seen[l.ID] = true
	}
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		unavailable()
		return
	}
	defer tx.Rollback()
	// Serialize permission revocations with the document write.
	var permissionVersion int64
	var admin bool
	if err = tx.QueryRowContext(ctx, "SELECT permission_version,is_admin FROM app_users WHERE username=$1 FOR SHARE", user.Username).Scan(&permissionVersion, &admin); err != nil {
		unavailable()
		return
	}
	var create, edit, pack, submit, consolidate bool
	err = tx.QueryRowContext(ctx, "SELECT can_create,can_edit,can_pack,can_submit,can_consolidate FROM rds_access WHERE username=$1 AND site_id=$2", user.Username, input.Site).Scan(&create, &edit, &pack, &submit, &consolidate)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		unavailable()
		return
	}
	cancel := r.Pattern == "POST /api/rds/{id}/cancel"
	revise := r.Pattern == "POST /api/rds/{id}/revisions"
	if cancel && admin {
		edit = true
	}
	if packing {
		edit = pack
	}
	if (input.Consolidate && (!packing || !consolidate)) || (input.Submit && (!submit || packing || revise || cancel)) || ((id == "" || revise) && !create) || (id != "" && !edit) {
		problem(w, 403, "scope_changed", "Accesso alla bozza non consentito.")
		return
	}
	var previous draftBody
	if id != "" {
		var version int64
		var state, requester string
		var prior []byte
		err = tx.QueryRowContext(ctx, "SELECT version,body,status,requester FROM rds_drafts WHERE id::text=$1 AND site_id=$2 FOR UPDATE", id, input.Site).Scan(&version, &prior, &state, &requester)
		if errors.Is(err, sql.ErrNoRows) {
			problem(w, 404, "not_found", "Bozza non disponibile.")
			return
		}
		if err != nil || json.Unmarshal(prior, &previous) != nil {
			unavailable()
			return
		}
		adminCancel := cancel && admin && state == "Consolidata"
		if cancel && !adminCancel && (requester != user.Username || !create) {
			problem(w, 403, "not_requester", "Solo il richiedente può annullare la RDS.")
			return
		}
		if version != input.Version {
			w.Header().Set("Content-Type", "application/problem+json")
			writeJSON(w, 409, map[string]any{"code": "version_conflict", "currentVersion": version, "message": "Un altro operatore ha modificato la bozza. Le tue modifiche sono ancora qui."})
			return
		}
		if cancel {
			if adminCancel {
				var remaining bool
				err = tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT FROM dispatch_roots WHERE rds_id=$1 AND status IS DISTINCT FROM 'Confermata')", id).Scan(&remaining)
				if err != nil {
					unavailable()
					return
				}
				if !remaining {
					problem(w, 409, "all_dispatched", "Tutti i colli sono in DDC confermate.")
					return
				}
				if _, err = tx.ExecContext(ctx, "UPDATE dispatches SET status='Annullata',version=version+1,updated_by=$2,updated_at=now() WHERE rds_id=$1 AND status='Bozza'", id, user.Username); err != nil {
					unavailable()
					return
				}
			} else if state != "Bozza" && state != "In Firma" && state != "Autorizzata" {
				problem(w, 409, "invalid_status", "La RDS non può essere annullata.")
				return
			}
			// Leaving In Firma removes pending slots while preserving the signature history.
			_, err = tx.ExecContext(ctx, "UPDATE rds_drafts SET status='Annullata',version=version+1,updated_by=$2,updated_at=now() WHERE id=$1", id, user.Username)
			if err != nil {
				unavailable()
				return
			}
			err = tx.QueryRowContext(ctx, "SELECT "+draftFields+" || d.body"+visibleDrafts+"WHERE d.id::text=$2", user.Username, id).Scan(&result)
			if err != nil || tx.Commit() != nil {
				unavailable()
				return
			}
			writeJSON(w, 200, result)
			return
		}
		if revise {
			if state != "Rifiutata" {
				problem(w, 409, "invalid_status", "Puoi creare una revisione solo da una RDS rifiutata.")
				return
			}
			input.draftBody = previous
		} else if input.Consolidate {
			if state != "Autorizzata" {
				problem(w, 409, "invalid_status", "La RDS non può essere consolidata.")
				return
			}
		} else if state != "Bozza" && !(packing && (state == "In Firma" || state == "Autorizzata")) {
			problem(w, 409, "invalid_status", "La pratica non è più modificabile.")
			return
		}
		if packing {
			boxes := input.Boxes
			input.draftBody = previous
			input.Boxes = boxes
			if issue := input.checkPacking(input.Consolidate); issue != nil {
				packingProblem(w, issue)
				return
			}
		}
		if !input.Submit && input.OpeningDate == "" {
			input.OpeningDate = previous.OpeningDate
		}
	}
	if !pack && input.changesMem(previous) {
		problem(w, 403, "mem_forbidden", "Solo l’Ufficio Ricezione e Spedizione della sede può modificare i bollini MEM.")
		return
	}
	if !packing {
		input.Reason = strings.TrimSpace(input.Reason)
		if !revise {
			if fields := input.requiredFields(input.Submit); len(fields) > 0 {
				requiredProblem(w, fields)
				return
			}
		}
		if issue := input.validatePacking(); issue != nil {
			packingProblem(w, issue)
			return
		}
		for _, field := range []struct{ path, kind, value, prior string }{
			{"kind", "kinds", input.Kind, previous.Kind},
			{"porto", "porto", input.Porto, previous.Porto},
		} {
			if field.value == "" || field.value == field.prior {
				continue
			}
			var valid bool
			err = tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT FROM reference_entries WHERE kind=$1 AND code=$2)", field.kind, field.value).Scan(&valid)
			if err != nil {
				unavailable()
				return
			}
			if !valid {
				fieldProblem(w, field.path, "Scegli una voce dall’elenco.")
				return
			}
		}
		divisions := map[string]string{input.Division: "division"}
		for i := range input.Approvers {
			p := &input.Approvers[i]
			path := fmt.Sprintf("approvers.%d.division", i)
			if p.Division != "" && p.Division != input.Division {
				divisions[p.Division] = path
			}
			p.Username = strings.TrimSpace(p.Username)
			if p.Username != "" || p.Role != "urs" {
				p.Sites = nil
				continue
			}
			if len(p.Sites) == 0 && p.Division != "" {
				p.Sites = []string{p.Division}
			}
			slices.Sort(p.Sites)
			p.Sites = slices.Compact(p.Sites)
			for _, site := range p.Sites {
				if site == "" {
					fieldProblem(w, path, "Sede non valida.")
					return
				}
				divisions[site] = path
			}
		}
		delete(divisions, "")
		for division, path := range divisions {
			var name string
			err = tx.QueryRowContext(ctx, "SELECT site_id FROM rds_access WHERE username=$1 AND site_id=$2", user.Username, division).Scan(&name)
			if errors.Is(err, sql.ErrNoRows) {
				fieldProblem(w, path, "Divisione non disponibile. Seleziona una delle divisioni autorizzate.")
				return
			}
			if err != nil {
				unavailable()
				return
			}
		}
		for _, choice := range []struct{ field, code, prior, query, message string }{
			{"license", input.License, previous.License, "SELECT code FROM trade_licenses WHERE code=$1 FOR SHARE", "Scegli una licenza dall’elenco."},
			{"exportNote", input.ExportNote, previous.ExportNote, "SELECT code FROM export_notes WHERE code=$1 FOR SHARE", "Scegli una nota dall’elenco."},
		} {
			if choice.code == "" || choice.code == choice.prior {
				continue
			}
			var code string
			err = tx.QueryRowContext(ctx, choice.query, choice.code).Scan(&code)
			if errors.Is(err, sql.ErrNoRows) {
				fieldProblem(w, choice.field, choice.message)
				return
			}
			if err != nil {
				unavailable()
				return
			}
		}
		oldUnits := map[string]string{}
		for _, l := range previous.Lines {
			oldUnits[l.ID] = l.Unit
		}
		checked := map[string]bool{}
		for i := range input.Lines {
			l := &input.Lines[i]
			if l.Unit == "" {
				l.Unit = "NR"
			}
			if checked[l.Unit] || oldUnits[l.ID] == l.Unit {
				continue
			}
			var code string
			err = tx.QueryRowContext(ctx, "SELECT code FROM material_units WHERE code=$1 FOR SHARE", l.Unit).Scan(&code)
			if errors.Is(err, sql.ErrNoRows) {
				fieldProblem(w, "lines."+l.ID+".unit", fmt.Sprintf("Merce, riga %d: seleziona un’unità di misura dall’elenco.", i+1))
				return
			}
			if err != nil {
				unavailable()
				return
			}
			checked[code] = true
		}
		if !revise {
			if issue, err := input.validateAccounts(ctx, tx, previous); err != nil {
				unavailable()
				return
			} else if issue != nil {
				fieldProblem(w, issue.path, issue.message)
				return
			}
		}
	}
	// Match by parcel ID so reordering or nesting preserves legacy free-text types.
	priorTypes := make(map[string]string, len(previous.Boxes))
	for _, box := range previous.Boxes {
		priorTypes[box.ID] = box.BoxType
	}
	changedTypes := map[string]string{}
	for _, box := range input.Boxes {
		if box.BoxType != "" && box.BoxType != priorTypes[box.ID] {
			changedTypes[box.BoxType] = box.ID
		}
	}
	if len(changedTypes) > 0 {
		var invalid string
		err = tx.QueryRowContext(ctx, `SELECT t.code FROM unnest($1::text[]) AS t(code)
			WHERE NOT EXISTS (SELECT FROM reference_entries WHERE kind='packaging' AND code=t.code)
			LIMIT 1`, slices.Collect(maps.Keys(changedTypes))).Scan(&invalid)
		if err == nil {
			fieldProblem(w, "boxes."+changedTypes[invalid]+".boxType", "Scegli un tipo di imballo dall’elenco.")
			return
		}
		if !errors.Is(err, sql.ErrNoRows) {
			unavailable()
			return
		}
	}
	if !packing && !revise {
		stage, last := 0, ""
		for i := range input.Approvers {
			p := &input.Approvers[i]
			if i == 0 || p.Sequence != last {
				stage++
			}
			last, p.Sequence = p.Sequence, strconv.Itoa(stage)
		}
	}
	if !revise {
		input.stamp(previous, user.Username)
	}
	body, err := json.Marshal(input.draftBody)
	if err != nil {
		unavailable()
		return
	}
	status := 200
	if revise {
		status = 201
		err = tx.QueryRowContext(ctx, `INSERT INTO rds_drafts(site_id,requester,updated_by,body,predecessor)
	SELECT site_id,$2,$2,body,id FROM rds_drafts WHERE id::text=$1
	ON CONFLICT(predecessor) DO NOTHING RETURNING id::text`, id, user.Username).Scan(&id)
		if errors.Is(err, sql.ErrNoRows) {
			problem(w, 409, "already_revised", "Esiste già una revisione di questa pratica.")
			return
		}
	} else if packing {
		_, err = tx.ExecContext(ctx, `UPDATE rds_drafts SET body=jsonb_set(body,'{boxes}',$1::jsonb->'boxes'),
			status=CASE WHEN $4 THEN 'Consolidata' ELSE status END,
			consolidated_at=CASE WHEN $4 THEN now() END,
			version=version+1,updated_by=$2,updated_at=now() WHERE id::text=$3`, body, user.Username, id, input.Consolidate)
	} else if id == "" {
		status = 201
		err = tx.QueryRowContext(ctx, "INSERT INTO rds_drafts(site_id,requester,updated_by,body) VALUES($1,$2,$2,$3) RETURNING id::text", input.Site, user.Username, body).Scan(&id)
	} else {
		_, err = tx.ExecContext(ctx, "UPDATE rds_drafts SET body=$1,version=version+1,updated_by=$2,updated_at=now() WHERE id::text=$3", body, user.Username, id)
	}
	if err != nil {
		unavailable()
		return
	}
	if input.Submit {
		if err := submitApprovals(ctx, tx, id, input.Site, input.draftBody); err != nil {
			var invalid *invalidField
			if errors.As(err, &invalid) {
				fieldProblem(w, invalid.path, invalid.message)
			} else {
				unavailable()
			}
			return
		}
	}
	err = tx.QueryRowContext(ctx, "SELECT "+draftFields+" || d.body"+visibleDrafts+"WHERE d.id::text=$2", user.Username, id).Scan(&result)
	if err != nil || tx.Commit() != nil {
		unavailable()
		return
	}
	writeJSON(w, status, result)
}

func requiredProblem(w http.ResponseWriter, fields map[string]string) {
	w.Header().Set("Content-Type", "application/problem+json")
	writeJSON(w, 422, map[string]any{
		"code": "required_fields", "message": "Completa i campi evidenziati.", "fieldErrors": fields,
	})
}

func fieldProblem(w http.ResponseWriter, path, message string) {
	w.Header().Set("Content-Type", "application/problem+json")
	writeJSON(w, 422, map[string]any{"code": "invalid_field", "message": message, "fieldErrors": map[string]string{path: message}})
}

func packingProblem(w http.ResponseWriter, issue error) {
	if invalid, ok := issue.(*invalidField); ok {
		fieldProblem(w, invalid.path, invalid.message)
		return
	}
	problem(w, 422, "invalid_packing", issue.Error())
}
