package main

import (
	"encoding/json"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const deskScope = visibleDrafts + ` WHERE (a.responsible AND d.requester=$1 AND d.status IN ('Bozza','Rifiutata'))
	OR (a.urs_responsible AND d.status='Autorizzata')`

const summaryFields = draftFields + ` || jsonb_build_object('recipient',d.body->>'recipient',
	'delivery',d.body->>'delivery','materials',jsonb_array_length(d.body->'lines'))`

const deskSQL = `SELECT jsonb_build_object('items',coalesce(jsonb_agg(` + summaryFields +
	` ORDER BY d.updated_at DESC,d.id),'[]'))` + deskScope

type listRange struct {
	Kind, Min, Max string
}

func (b listRange) valid(kind string) bool {
	if b.Kind == "" && b.Min == "" && b.Max == "" {
		return true
	}
	if b.Kind != kind {
		return false
	}
	for _, v := range []string{b.Min, b.Max} {
		if v == "" {
			continue
		}
		if kind == "date" {
			if _, err := time.Parse(time.DateOnly, v); err != nil {
				return false
			}
		} else if len(v) > 128 || !decimal.MatchString(v) {
			return false
		}
	}
	return true
}

// Only the projected list values participate in search and linked filters.
// Build full row summaries (including actions) for the requested block only.
const rdsMatches = `WITH entries AS (
	SELECT d.id,d.updated_at,d.requester,d.status,s.name AS site,
		d.base_number || CASE WHEN d.revision>1 THEN '-'||d.revision ELSE '' END AS ref,
		d.body->>'recipient' AS recipient,nullif(d.body->>'delivery','') AS delivery,
		jsonb_array_length(d.body->'lines') AS materials` + visibleDrafts + `
	JOIN rds_sites s ON s.id=d.site_id
), projected AS (
	SELECT *,ref||' '||coalesce(nullif(recipient,''),'Destinatario da indicare') AS number
	FROM entries
), matches AS NOT MATERIALIZED (
	SELECT * FROM projected
	WHERE ($2::text='' OR strpos(lower(concat_ws(' ',ref,id,requester,coalesce(recipient,''),site)),lower($2))>0)
	AND ($3::text='' OR delivery >= $3)
	AND ($4::text='' OR delivery <= $4)
	AND ($5::text='' OR materials >= nullif($5,'')::numeric)
	AND ($6::text='' OR materials <= nullif($6,'')::numeric)
`

var cursorID = regexp.MustCompile(`^[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$`)

func (a auth) queryRDS(w http.ResponseWriter, r *http.Request, user string) {
	var filters struct {
		Number, Site, Requester, Status textSelection
		Delivery, Materials             listRange
	}
	q := r.URL.Query()
	offset, err := strconv.Atoi(q.Get("offset"))
	bad := func() { problem(w, 400, "invalid_query", "Filtri o posizione non validi.") }
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<20))
	decoder.DisallowUnknownFields()
	if err != nil || offset < 0 || decoder.Decode(&filters) != nil ||
		!filters.Delivery.valid("date") || !filters.Materials.valid("number") {
		bad()
		return
	}
	args := []any{user, q.Get("q"), filters.Delivery.Min, filters.Delivery.Max, strings.ReplaceAll(filters.Materials.Min, ",", "."),
		strings.ReplaceAll(filters.Materials.Max, ",", ".")}
	bind := func(v any) string { args = append(args, v); return "$" + strconv.Itoa(len(args)) }
	field := q.Get("distinct")
	stmt := rdsMatches
	for name, filter := range map[string]textSelection{"number": filters.Number, "site": filters.Site, "requester": filters.Requester, "status": filters.Status} {
		if name != field && (filter.Values != nil || filter.Contains != "" || len(filter.Exclude)+len(filter.Include) > 0) {
			stmt += " AND " + filter.condition(name, bind)
		}
	}
	stmt += ")"
	switch field {
	case "":
		total := "(SELECT count(*) FROM matches)"
		start, cursor := "", ""
		if q.Get("paging") == "cursor" {
			offset = 0
			if q.Has("after") {
				date, id, ok := strings.Cut(q.Get("after"), "|")
				stamp, err := time.Parse(time.RFC3339Nano, date)
				if !ok || err != nil || !cursorID.MatchString(id) {
					bad()
					return
				}
				ts := bind(stamp)
				start = " WHERE (updated_at<" + ts + " OR (updated_at=" + ts + " AND id>" + bind(id) + "::uuid))"
				total = "NULL::bigint"
			}
			cursor = `,'nextCursor',CASE WHEN EXISTS(SELECT 1 FROM block OFFSET 25) THEN
			(SELECT to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')||'|'||id
			 FROM page ORDER BY updated_at ASC,id DESC LIMIT 1) END`
		}
		stmt += ", block AS (SELECT id,updated_at FROM matches" + start + " ORDER BY updated_at DESC,id LIMIT 26 OFFSET " + bind(offset) +
			`), page AS (SELECT * FROM block ORDER BY updated_at DESC,id LIMIT 25)
		SELECT jsonb_build_object('total',` + total + cursor + `,
		'items',coalesce(jsonb_agg(` + summaryFields + ` ORDER BY d.updated_at DESC,d.id),'[]'))` +
			visibleDrafts + " JOIN page ON page.id=d.id"
	case "number", "site", "requester", "status":
		stmt += listOptions("matches", field, q, bind)
	default:
		bad()
		return
	}
	var result json.RawMessage
	if err := a.db.QueryRowContext(r.Context(), stmt, args...).Scan(&result); err != nil {
		problem(w, 503, "unavailable", "Servizio non disponibile. Riprova.")
		return
	}
	writeJSON(w, 200, result)
}
