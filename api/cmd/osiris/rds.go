package main

import (
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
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
 'actions',case when d.status='Rifiutata' and a.can_create and a.can_edit
 and not exists(select 1 from rds_drafts child where child.predecessor=d.id) then array['read','revise']
 when d.status='Bozza' and a.can_edit then array['read','edit'] when d.status='Bozza' and a.can_pack then array['read','pack'] else array['read'] end)`

const materialSearch = `SELECT jsonb_build_object('items',coalesce((
	SELECT jsonb_agg(m) FROM (
		SELECT code,description,unit FROM materials
		WHERE strpos(lower(code),lower($2))>0 OR strpos(lower(description),lower($2))>0
		ORDER BY (lower(code)=lower($2)) DESC, (strpos(lower(code),lower($2))=1) DESC, code
		LIMIT 60
	) m
),'[]')) WHERE EXISTS (SELECT FROM rds_access WHERE username=$1)`

const visibleDrafts = ` FROM rds_drafts d JOIN rds_access a ON a.site_id=d.site_id AND a.username=$1 `

// Read versions and menus in one snapshot. Matching versions skip all catalog aggregates.
const rdsCatalogs = `SELECT jsonb_build_object(
	'version',menus::text,'accounting',accounting::text,'parties',parties::text,'sites',sites::text
) || CASE WHEN menus::text=$2 THEN '{}'::jsonb ELSE jsonb_build_object(
 'catalogs', (SELECT jsonb_object_agg(kind, entries) FROM (
   SELECT kind, jsonb_agg(jsonb_build_object('code',code,'name',name) ORDER BY code) entries
   FROM reference_entries WHERE kind IN ('causes','kinds','incoterms','currencies','porto','choices')
   GROUP BY kind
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
) END
FROM rds_catalog_versions WHERE EXISTS (SELECT FROM rds_access WHERE username=$1)`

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
	if r.URL.Path == "/api/rds/query" {
		a.queryRDS(w, r, user.Username)
		return
	}
	id := r.PathValue("id")
	var result json.RawMessage
	if r.Method == "GET" {
		if r.URL.Path == "/api/rds/parties" {
			term := strings.TrimSpace(r.URL.Query().Get("q"))
			offset, errOffset := strconv.ParseUint(r.URL.Query().Get("offset"), 10, 31)
			if errOffset != nil {
				offset = 0
			}
			err = a.db.QueryRowContext(ctx, partySearch, user.Username, term, r.URL.Query().Get("selected"), offset,
				r.URL.Query().Get("recipient") == "true", r.URL.Query().Get("code")).Scan(&result)
		} else if r.URL.Path == "/api/rds/catalogs" {
			err = a.db.QueryRowContext(ctx, rdsCatalogs, user.Username, r.URL.Query().Get("version")).Scan(&result)
		} else if r.URL.Path == "/api/rds/materials" {
			err = a.db.QueryRowContext(ctx, materialSearch, user.Username, strings.TrimSpace(r.URL.Query().Get("q"))).Scan(&result)
		} else if r.URL.Path == "/api/rds/accounting" {
			err = a.db.QueryRowContext(ctx, accountingCatalog, user.Username).Scan(&result)
		} else if r.URL.Path == "/api/desk" {
			err = a.db.QueryRowContext(ctx, deskSQL, user.Username).Scan(&result)
		} else if id == "" {
			err = a.db.QueryRowContext(ctx, `SELECT jsonb_build_object(
 'sites', COALESCE((SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'canCreate',a.can_create,'responsible',a.responsible,
 'code',coalesce(s.short_code,upper(s.id)),
 'nextByYear',case when a.can_create then coalesce((
    SELECT jsonb_object_agg(substr(prefix,4,4),(last_number+1)::text)
    FROM rds_counters WHERE substr(prefix,8)=coalesce(s.short_code,upper(s.id))
 ),'{}') end) ORDER BY s.name)
 FROM rds_sites s JOIN rds_access a ON a.site_id=s.id WHERE a.username=$1),'[]'),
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
		Site    string `json:"siteId"`
		Version int64  `json:"version"`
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
	if input.Site == "" {
		fieldProblem(w, "siteId", "Seleziona il sito della spedizione.")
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
		if l.Quantity != "" && !decimal.MatchString(l.Quantity) {
			msg := fmt.Sprintf("Merce, riga %d: inserisci una quantità numerica, ad esempio 2,5.", i+1)
			w.Header().Set("Content-Type", "application/problem+json")
			writeJSON(w, 422, map[string]any{"code": "invalid_decimal", "message": msg, "fieldErrors": map[string]string{fmt.Sprintf("lines.%s.quantity", l.ID): msg}})
			return
		}
	}
	if !packing {
		if issue := input.validatePacking(); issue != nil {
			if invalid, ok := issue.(*invalidField); ok {
				fieldProblem(w, invalid.path, invalid.message)
			} else {
				problem(w, 422, "invalid_packing", issue.Error())
			}
			return
		}
	}
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		unavailable()
		return
	}
	defer tx.Rollback()
	// Serialize permission revocations with the document write.
	var permissionVersion int64
	if err = tx.QueryRowContext(ctx, "SELECT permission_version FROM app_users WHERE username=$1 FOR SHARE", user.Username).Scan(&permissionVersion); err != nil {
		unavailable()
		return
	}
	var create, edit, pack bool
	err = tx.QueryRowContext(ctx, "SELECT can_create,can_edit,can_pack FROM rds_access WHERE username=$1 AND site_id=$2", user.Username, input.Site).Scan(&create, &edit, &pack)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		unavailable()
		return
	}
	revise := id != "" && r.Method == "POST"
	if packing {
		edit = pack
	}
	if ((id == "" || revise) && !create) || (id != "" && !edit) {
		problem(w, 403, "scope_changed", "Accesso alla bozza non consentito.")
		return
	}
	var previous draftBody
	if id != "" {
		var version int64
		var state string
		var prior []byte
		err = tx.QueryRowContext(ctx, "SELECT version,body,status FROM rds_drafts WHERE id::text=$1 AND site_id=$2 FOR UPDATE", id, input.Site).Scan(&version, &prior, &state)
		if errors.Is(err, sql.ErrNoRows) {
			problem(w, 404, "not_found", "Bozza non disponibile.")
			return
		}
		if err != nil || json.Unmarshal(prior, &previous) != nil {
			unavailable()
			return
		}
		if version != input.Version {
			w.Header().Set("Content-Type", "application/problem+json")
			writeJSON(w, 409, map[string]any{"code": "version_conflict", "currentVersion": version, "message": "Un altro operatore ha modificato la bozza. Le tue modifiche sono ancora qui."})
			return
		}
		if revise {
			if state != "Rifiutata" {
				problem(w, 409, "invalid_status", "Puoi creare una revisione solo da una RDS rifiutata.")
				return
			}
			input.draftBody = previous
		} else if state != "Bozza" {
			problem(w, 409, "invalid_status", "La pratica non è più modificabile.")
			return
		}
		if packing {
			boxes := input.Boxes
			input.draftBody = previous
			input.Boxes = boxes
			if issue := input.validatePacking(); issue != nil {
				problem(w, 422, "invalid_packing", issue.Error())
				return
			}
		}
		if input.OpeningDate == "" {
			input.OpeningDate = previous.OpeningDate
		}
	}
	if !packing {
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
		input.Reason = strings.TrimSpace(input.Reason)
		if input.Reason == "" {
			fieldProblem(w, "reason", "Seleziona la causale della spedizione.")
			return
		}
		divisions := map[string]string{input.Division: "division"}
		for i, a := range input.Approvers {
			if _, exists := divisions[a.Division]; !exists {
				divisions[a.Division] = fmt.Sprintf("approvers.%d.division", i)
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
			version=version+1,updated_by=$2,updated_at=now() WHERE id::text=$3`, body, user.Username, id)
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
	err = tx.QueryRowContext(ctx, "SELECT "+draftFields+" || d.body"+visibleDrafts+"WHERE d.id::text=$2", user.Username, id).Scan(&result)
	if err != nil || tx.Commit() != nil {
		unavailable()
		return
	}
	writeJSON(w, status, result)
}

func fieldProblem(w http.ResponseWriter, path, message string) {
	w.Header().Set("Content-Type", "application/problem+json")
	writeJSON(w, 422, map[string]any{"code": "invalid_field", "message": message, "fieldErrors": map[string]string{path: message}})
}
