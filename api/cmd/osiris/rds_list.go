package main

import (
	"encoding/json"
	"net/http"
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
), matches AS (
	SELECT *,ref||' '||coalesce(nullif(recipient,''),'Destinatario da indicare') AS number
	FROM entries
	WHERE ($2::text='' OR strpos(lower(concat_ws(' ',ref,id,requester,coalesce(recipient,''),site)),lower($2))>0)
	AND ($3::text[] IS NULL OR ref||' '||coalesce(nullif(recipient,''),'Destinatario da indicare')=ANY($3))
	AND ($4::text[] IS NULL OR site=ANY($4))
	AND ($5::text[] IS NULL OR requester=ANY($5))
	AND ($6::text[] IS NULL OR status=ANY($6))
	AND ($7::text='' OR delivery >= $7)
	AND ($8::text='' OR delivery <= $8)
	AND ($9::text='' OR materials >= nullif($9,'')::numeric)
	AND ($10::text='' OR materials <= nullif($10,'')::numeric)
) `

const rdsPage = `, page AS (
	SELECT id FROM matches ORDER BY updated_at DESC,id LIMIT 25 OFFSET $11
) SELECT jsonb_build_object('total',(SELECT count(*) FROM matches),
	'items',coalesce(jsonb_agg(` + summaryFields + ` ORDER BY d.updated_at DESC,d.id),'[]'))` +
	visibleDrafts + ` JOIN page ON page.id=d.id`

func (a auth) queryRDS(w http.ResponseWriter, r *http.Request, user string) {
	var filters struct {
		Number, Site, Requester, Status []string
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
	args := []any{user, q.Get("q"), filters.Number, filters.Site, filters.Requester, filters.Status,
		filters.Delivery.Min, filters.Delivery.Max, strings.ReplaceAll(filters.Materials.Min, ",", "."),
		strings.ReplaceAll(filters.Materials.Max, ",", ".")}
	var stmt string
	switch field := q.Get("distinct"); field {
	case "":
		stmt = rdsMatches + rdsPage
		args = append(args, offset)
	case "number", "site", "requester", "status":
		stmt = rdsMatches + `SELECT jsonb_build_object('options',coalesce(jsonb_agg(DISTINCT ` + field + `),'[]')) FROM matches`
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
