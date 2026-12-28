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
	a.tableRequest(w, r, nil, nil)
}

func (a auth) queryTables(w http.ResponseWriter, r *http.Request) {
	// Large multi-selections belong in the body, outside the URL.
	var selections map[string]textSelection
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<20)).Decode(&selections); err != nil || selections == nil {
		http.Error(w, "Invalid selections", http.StatusBadRequest)
		return
	}
	a.tableRequest(w, r, selections, nil)
}

func (a auth) tableRequest(w http.ResponseWriter, r *http.Request, selections map[string]textSelection, csvColumns []csvColumn) {
	kind := r.PathValue("kind")
	q := r.URL.Query()
	direction := ""
	if kind == "intrastat" {
		direction = q.Get("direction")
	}
	var source string
	var args []any
	switch kind {
	case "licenses":
		source = "SELECT code,name FROM trade_licenses"
	case "export_notes":
		source = "SELECT code,name,document,template,secondary FROM export_notes"
	case "sites":
		user, err := a.currentIdentity(r)
		if err != nil || !user.IsAdmin {
			http.Error(w, "Forbidden", 403)
			return
		}
		args = []any{user.Username}
		source = `SELECT id AS code,name,short_code,can_edit FROM rds_sites JOIN rds_access ON site_id=id WHERE username=$1`
	case "materials", "customs_codes":
		if r.Method != "GET" && selections == nil {
			http.Error(w, "Read only", http.StatusMethodNotAllowed)
			return
		}
		if kind == "materials" {
			source = "SELECT code,description AS name,source_unit,status FROM materials"
		} else {
			source = "SELECT code,description AS name,coalesce(obsolete,false) AS obsolete FROM customs_codes"
		}
	case "countries":
		source = "SELECT code,name FROM countries"
	case "parties":
		source = `SELECT code,name,name2,category,tax_code,vat_number,eori,street,street2,street_number,city,postal_code,province,country_code,phone,other_phone,email,pec,website,obsolete_on FROM parties`
	case "units":
		source = "SELECT code,label AS name FROM material_units"
	case "phones":
		source = "SELECT code,name,prefix FROM phone_regions"
	case "programs", "cost_centers":
		source = "SELECT code,description AS name,coalesce(closed,false) AS closed FROM " + kind
	case "projects":
		source = `SELECT p.code,p.description AS name,g.code AS program,coalesce(p.closed,false) AS closed
			FROM projects p LEFT JOIN programs g ON g.id=p.program_id`
	case "pairs":
		source = `SELECT c.id::text AS code,p.code AS project,c.cig,c.cup
			FROM project_cig_cup c JOIN projects p ON p.id=c.project_id`
	case "addresses":
		source = `SELECT a.id AS code,p.code AS party,a.name,a.name2,a.attention,a.street,a.street_number,
			a.street2,a.city,a.postal_code,a.province,a.country_code,a.phone
			FROM party_addresses a JOIN parties p ON p.id=a.party_id`
	case "incoterms", "currencies", "kinds", "porto", "choices", "causes", "locations", "notes", "packaging", "carriers", "intrastat":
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
		bind := func(v any) string { args = append(args, v); return "$" + strconv.Itoa(len(args)) }
		column := func(key string) string {
			if key == "code" {
				return "t.code::text"
			}
			if kind == "materials" {
				switch key {
				case "name":
					return "t.name"
				case "source_unit", "status":
					return "coalesce(t." + key + ",'')"
				}
			}
			return "coalesce(to_jsonb(t)->>" + bind(key) + "::text,'')"
		}
		where := " WHERE true"
		if term := strings.TrimSpace(q.Get("q")); term != "" {
			if key := q.Get("field"); key != "" {
				where += " AND " + containsSQL(column(key), term, bind)
			} else {
				sourceFilter, rowFilter := catalogSearch(kind, term, bind)
				source += sourceFilter
				where += " AND " + rowFilter
			}
		}
		for name, selection := range selections {
			if name == q.Get("distinct") {
				continue
			}
			where += " AND " + selection.condition(column(name), bind)
		}
		for key := range q {
			name, ok := strings.CutPrefix(key, "filter.")
			value := strings.TrimSpace(q.Get(key))
			if !ok || value == "" {
				continue
			}
			if name == "registry" || name == "is_default" {
				where += " AND " + column(name) + "=" + bind(value)
			} else {
				where += " AND " + containsSQL(column(name), value, bind)
			}
		}
		stmt := "WITH matches AS NOT MATERIALIZED (SELECT t.* FROM (" + source + ") t" + where + "), selected AS NOT MATERIALIZED (SELECT * FROM matches"
		if direction != "" {
			stmt += " WHERE direction=" + bind(direction)
		}
		stmt += ")"
		if csvColumns != nil {
			a.writeCatalogCSV(w, r, stmt+" SELECT * FROM selected ORDER BY code::text", args, csvColumns)
			return
		}
		if distinct := q.Get("distinct"); distinct != "" {
			stmt += listOptions("selected t", column(distinct), q, bind)
		} else {
			limit := 25
			if q.Get("export") == "true" {
				limit = 1000
			}
			paged := q.Get("paging") == "cursor"
			start := ""
			total := "(SELECT count(*) FROM selected)"
			counts := "NULL::jsonb"
			if direction != "" {
				counts = "(SELECT jsonb_object_agg(direction,n) FROM (SELECT direction,count(*) n FROM matches GROUP BY direction) counts)"
			}
			if paged {
				offset = 0
				if q.Has("after") {
					start = " WHERE code::text>" + bind(q.Get("after")) + "::text"
					total, counts = "NULL::bigint", "NULL::jsonb"
				}
			}
			size := strconv.Itoa(limit)
			stmt += ", block AS (SELECT * FROM selected" + start + " ORDER BY code::text LIMIT " + strconv.Itoa(limit+1) + " OFFSET " + bind(offset) + "), page AS (SELECT * FROM block ORDER BY code::text LIMIT " + size + ")"
			cursor := ""
			if paged {
				cursor = ",'nextCursor',CASE WHEN EXISTS(SELECT 1 FROM block OFFSET " + size + ") THEN (SELECT code::text FROM page ORDER BY code::text DESC LIMIT 1) END"
			}
			stmt += " SELECT jsonb_build_object('total'," + total + ",'counts'," + counts + cursor + ",'items',coalesce((SELECT jsonb_agg(page ORDER BY code::text) FROM page),'[]'))"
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
		Program, Project, Cig, Cup, Party, Attention, Prefix                               string
		Closed                                                                             bool
		Document, Template, Secondary                                                      string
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
	create := r.Method == "POST"
	generated := kind == "pairs" || kind == "addresses"
	if (row.Code == "" && !(generated && create)) || (row.Name == "" && kind != "pairs" && kind != "addresses") {
		http.Error(w, "Missing code or name", 400)
		return
	}
	var stmt string
	switch kind {
	case "licenses":
		args = []any{row.Code, row.Name}
		stmt = "UPDATE trade_licenses SET name=$2 WHERE code=$1"
		if create {
			stmt = "INSERT INTO trade_licenses(code,name) VALUES($1,$2)"
		}
	case "export_notes":
		args = []any{row.Code, row.Name, row.Document, strings.TrimSpace(row.Template), row.Secondary}
		stmt = "UPDATE export_notes SET name=$2,document=$3,template=$4,secondary=$5 WHERE code=$1"
		if create {
			stmt = "INSERT INTO export_notes(code,name,document,template,secondary) VALUES($1,$2,$3,$4,$5)"
		}
	case "sites":
		if create {
			http.Error(w, "Forbidden", 403)
			return
		}
		stmt = `UPDATE rds_sites SET name=$3 WHERE id=$2 AND EXISTS(SELECT FROM rds_access WHERE site_id=$2 AND username=$1 AND can_edit)`
		args = append(args, row.Code, row.Name)
	case "units":
		args = []any{row.Code, row.Name}
		stmt = "UPDATE material_units SET label=$2 WHERE code=$1"
		if create {
			stmt = "INSERT INTO material_units(code,label,position) SELECT $1,$2,coalesce(max(position),0)+1 FROM material_units"
		}
	case "phones":
		args = []any{row.Code, row.Name, strings.TrimSpace(row.Prefix)}
		stmt = "UPDATE phone_regions SET name=$2,prefix=$3 WHERE code=$1"
		if create {
			stmt = "INSERT INTO phone_regions(code,name,prefix,initial_country) VALUES($1,$2,$3,$2)"
		}
	case "programs", "cost_centers":
		args = []any{row.Code, row.Name, row.Closed}
		stmt = "UPDATE " + kind + " SET description=$2,closed=$3 WHERE code=$1"
		if create {
			stmt = "INSERT INTO cost_centers(code,description,closed) VALUES($1,$2,$3)"
			if kind == "programs" {
				stmt = "INSERT INTO programs(id,code,description,closed) VALUES(gen_random_uuid()::text,$1,$2,$3)"
			}
		}
	case "projects":
		args = []any{row.Code, row.Name, row.Closed, strings.TrimSpace(row.Program)}
		stmt = `UPDATE projects SET description=$2,closed=$3,program_id=(SELECT id FROM programs WHERE code=$4)
			WHERE code=$1 AND ($4='' OR EXISTS(SELECT FROM programs WHERE code=$4))`
		if create {
			stmt = `INSERT INTO projects(id,code,description,closed,program_id)
				SELECT gen_random_uuid()::text,$1,$2,$3,(SELECT id FROM programs WHERE code=$4)
				WHERE $4='' OR EXISTS(SELECT FROM programs WHERE code=$4)`
		}
	case "pairs":
		args = []any{strings.TrimSpace(row.Project), strings.TrimSpace(row.Cig), strings.TrimSpace(row.Cup)}
		stmt = `INSERT INTO project_cig_cup(project_id,cig,cup)
			SELECT id,nullif($2,''),nullif($3,'') FROM projects WHERE code=$1`
		if !create {
			args = append(args, row.Code)
			stmt = `UPDATE project_cig_cup c SET project_id=p.id,cig=nullif($2,''),cup=nullif($3,'')
				FROM projects p WHERE p.code=$1 AND c.id=$4::bigint`
		}
	case "addresses":
		args = []any{strings.TrimSpace(row.Party), row.Name, row.Name2, row.Attention, row.Street, row.StreetNumber,
			row.Street2, row.City, row.PostalCode, row.Province, row.CountryCode, row.Phone}
		const columns = "party_id,name,name2,attention,street,street_number,street2,city,postal_code,province,country_code,phone"
		const values = `p.id,nullif($2,''),nullif($3,''),nullif($4,''),nullif($5,''),nullif($6,''),
			nullif($7,''),nullif($8,''),nullif($9,''),nullif($10,''),nullif($11,''),nullif($12,'')`
		stmt = "INSERT INTO party_addresses(id," + columns + ") SELECT gen_random_uuid()::text," + values + " FROM parties p WHERE p.code=$1"
		if !create {
			args = append(args, row.Code)
			stmt = "UPDATE party_addresses a SET (" + columns + ")=(" + values + `),
				locality_alias_id=CASE WHEN (a.city,a.postal_code,a.province,a.country_code) IS NOT DISTINCT FROM
				(nullif($8,''),nullif($9,''),nullif($10,''),nullif($11,'')) THEN a.locality_alias_id END
				FROM parties p WHERE p.code=$1 AND a.id=$13`
		}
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
			case "23514", "23503", "22007", "22008", "22P02":
				http.Error(w, "Invalid values", 400)
				return
			}
		}
		http.Error(w, "Save failed", 503)
		return
	}
	if n, _ := result.RowsAffected(); n == 0 {
		if kind == "addresses" || kind == "pairs" || kind == "projects" {
			http.Error(w, "Invalid reference", 400)
			return
		}
		http.NotFound(w, r)
		return
	}
	writeJSON(w, 200, map[string]string{"code": row.Code})
}
