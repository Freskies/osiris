package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5/pgconn"
)

func (a auth) tables(w http.ResponseWriter, r *http.Request) {
	a.tableRequest(w, r, nil)
}

func (a auth) queryTables(w http.ResponseWriter, r *http.Request) {
	// Large multi-selections belong in the body, outside the URL.
	var selections map[string][]string
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<20)).Decode(&selections); err != nil || selections == nil {
		http.Error(w, "Invalid selections", http.StatusBadRequest)
		return
	}
	a.tableRequest(w, r, selections)
}

func (a auth) tableRequest(w http.ResponseWriter, r *http.Request, selections map[string][]string) {
	kind := r.PathValue("kind")
	q := r.URL.Query()
	direction := ""
	if kind == "intrastat" {
		direction = q.Get("direction")
	}
	var source string
	var args []any
	switch kind {
	case "sites":
		user, err := a.currentIdentity(r)
		if err != nil || !user.IsAdmin {
			http.Error(w, "Forbidden", 403)
			return
		}
		args = []any{user.Username}
		source = `SELECT id AS code,name,short_code,can_edit FROM rds_sites JOIN rds_draft_access ON site_id=id WHERE username=$1`
	case "countries":
		source = "SELECT code,name FROM countries"
	case "parties":
		source = `SELECT code,name,name2,category,tax_code,vat_number,eori,street,street2,street_number,city,postal_code,province,country_code,phone,other_phone,email,pec,website,obsolete_on FROM parties`
	case "causes", "locations", "notes", "packaging", "carriers", "intrastat":
		if kind == "intrastat" && direction != "Export" && direction != "Import" {
			http.Error(w, "Invalid direction", 400)
			return
		}

		source = "SELECT code,name,registry,is_default,direction FROM reference_entries WHERE kind=$1"
		args = []any{kind}
	default:
		http.NotFound(w, r)
		return
	}
	if r.Method == "GET" || selections != nil {
		offset, _ := strconv.Atoi(q.Get("offset"))
		if offset < 0 {
			http.Error(w, "Invalid offset", 400)
			return
		}
		// Only fixed projections above can enter the SQL. Column filters use JSON keys as values.
		param := func(v any) string { args = append(args, v); return "$" + strconv.Itoa(len(args)) }
		field, term, dir := param(q.Get("field")), param(strings.TrimSpace(q.Get("q"))), param(direction)
		var conditions strings.Builder
		for name, values := range selections {
			// An empty selection excludes every row. Omitting the column includes every value.
			conditions.WriteString(" AND coalesce(item->>" + param(name) + "::text,'') = ANY(" + param(values) + "::text[])")
		}
		for key := range q {
			name, ok := strings.CutPrefix(key, "filter.")
			value := strings.TrimSpace(q.Get(key))
			if !ok || value == "" {
				continue
			}
			column := "(item->>" + param(name) + "::text)"
			if name == "registry" || name == "is_default" {
				conditions.WriteString(" AND " + column + "=" + param(value))
			} else {
				conditions.WriteString(" AND strpos(lower(" + column + "), lower(" + param(value) + "::text))>0")
			}
		}
		limit := 25
		if q.Get("export") == "true" {
			limit = 1000
		}
		stmt := `WITH entries AS (SELECT to_jsonb(t) AS item FROM (` + source + `) t),
  matches AS (SELECT item FROM entries WHERE (` + term + `::text='' OR
   strpos(lower(CASE WHEN ` + field + `::text='' THEN (SELECT string_agg(value,' ') FROM jsonb_each_text(item))
    ELSE item->>` + field + `::text END), lower(` + term + `))>0)` + conditions.String() + `),
  selected AS (SELECT item FROM matches WHERE ` + dir + `::text='' OR item->>'direction'=` + dir + ` )`
		if distinct := q.Get("distinct"); distinct != "" {
			stmt += ` SELECT jsonb_build_object('options',coalesce(jsonb_agg(v ORDER BY v),'[]'))
				FROM (SELECT DISTINCT coalesce(item->>` + param(distinct) + `::text,'') AS v FROM selected) opts`
		} else {
			stmt += ` SELECT jsonb_build_object('total',(SELECT count(*) FROM selected),
  'counts',(SELECT jsonb_object_agg(direction,n) FROM
    (SELECT item->>'direction' AS direction,count(*) n FROM matches WHERE item ? 'direction' GROUP BY 1) counts),
  'items',coalesce((SELECT jsonb_agg(item) FROM
    (SELECT item FROM selected ORDER BY item->>'code' LIMIT ` + param(limit) + ` OFFSET ` + param(offset) + `) page),'[]'))`
		}
		var result json.RawMessage
		if err := a.db.QueryRowContext(r.Context(), stmt, args...).Scan(&result); err != nil {
			http.Error(w, "Table unavailable", 503)
			return
		}
		writeJSON(w, 200, result)
		return
	}
	var row struct {
		Code, Name, Registry                                                               string
		Default                                                                            bool `json:"is_default"`
		Name2, Category, Eori, Street, Street2, City, Province, Phone, Email, Pec, Website string
		TaxCode                                                                            string `json:"tax_code"`
		VATNumber                                                                          string `json:"vat_number"`
		StreetNumber                                                                       string `json:"street_number"`
		PostalCode                                                                         string `json:"postal_code"`
		CountryCode                                                                        string `json:"country_code"`
		OtherPhone                                                                         string `json:"other_phone"`
		ObsoleteOn                                                                         string `json:"obsolete_on"`
	}
	if !readManagementJSON(w, r, &row) {
		return
	}
	row.Code = strings.TrimSpace(row.Code)
	row.Name = strings.TrimSpace(row.Name)
	if row.Code == "" || row.Name == "" {
		http.Error(w, "Missing code or name", 400)
		return
	}
	create := r.Method == "POST"
	var stmt string
	switch kind {
	case "sites":
		if create {
			http.Error(w, "Forbidden", 403)
			return
		}
		stmt = `UPDATE rds_sites SET name=$3 WHERE id=$2 AND EXISTS(SELECT FROM rds_draft_access WHERE site_id=$2 AND username=$1 AND can_edit)`
		args = append(args, row.Code, row.Name)
	case "countries":
		stmt = "UPDATE countries SET name=$2 WHERE code=$1"
		if create {
			stmt = "INSERT INTO countries(code,name) VALUES($1,$2)"
		}
		args = []any{row.Code, row.Name}
	case "parties":
		args = []any{row.Code, row.Name, row.Name2, row.Category, row.TaxCode, row.VATNumber, row.Eori, row.Street, row.Street2, row.StreetNumber, row.City, row.PostalCode, row.Province, row.CountryCode, row.Phone, row.OtherPhone, row.Email, row.Pec, row.Website, row.ObsoleteOn}
		const columns = "name,name2,category,tax_code,vat_number,eori,street,street2,street_number,city,postal_code,province,country_code,phone,other_phone,email,pec,website,obsolete_on"
		const values = `$2,nullif($3,''),nullif($4,''),nullif($5,''),nullif($6,''),nullif($7,''),nullif($8,''),nullif($9,''),nullif($10,''),nullif($11,''),nullif($12,''),nullif($13,''),nullif($14,''),nullif($15,''),nullif($16,''),nullif($17,''),nullif($18,''),nullif($19,''),nullif($20,'')::date`
		stmt = `UPDATE parties SET (` + columns + `)=(` + values + `),
   locality_alias_id=CASE WHEN (city,postal_code,province,country_code) IS NOT DISTINCT FROM
   (nullif($11,''),nullif($12,''),nullif($13,''),nullif($14,'')) THEN locality_alias_id END WHERE code=$1`
		if create {
			stmt = "INSERT INTO parties(id,code," + columns + ") VALUES(gen_random_uuid()::text,$1," + values + ")"
		}
	default:
		if row.Registry == "" {
			row.Registry = "Nessuno"
		}
		args = []any{kind, direction, row.Code, row.Name, row.Registry, row.Default}
		stmt = "UPDATE reference_entries SET name=$4,registry=$5,is_default=$6 WHERE kind=$1 AND direction=$2 AND code=$3"
		if create {
			stmt = "INSERT INTO reference_entries(kind,direction,code,name,registry,is_default) VALUES($1,$2,$3,$4,$5,$6)"
		}
	}
	result, err := a.db.ExecContext(r.Context(), stmt, args...)
	if err != nil {
		var pg *pgconn.PgError
		if errors.As(err, &pg) {
			switch pg.Code {
			case "23505":
				http.Error(w, "Duplicate", 409)
				return
			case "23514", "23503", "22007", "22008":
				http.Error(w, "Invalid values", 400)
				return
			}
		}
		http.Error(w, "Save failed", 503)
		return
	}
	if n, _ := result.RowsAffected(); n == 0 {
		http.NotFound(w, r)
		return
	}
	writeJSON(w, 200, map[string]string{"code": row.Code})
}
