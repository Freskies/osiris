package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"net/http"
	"slices"
	"strings"
	"time"
)

// Only the header and the selection are writable. Goods always come from the frozen source.
type dispatchHeader struct {
	accounting
	Reason              string `json:"reason"`
	Notes               string `json:"notes"`
	Inspection          bool   `json:"inspection"`
	InspectionNotes     string `json:"inspectionNotes"`
	PurchaseOrder       string `json:"purchaseOrder"`
	SalesContract       string `json:"salesContract"`
	Rda                 string `json:"rda"`
	Incoterms           string `json:"incoterms"`
	IncotermsName       string `json:"incotermsName"`
	Porto               string `json:"porto"`
	Currency            string `json:"currency"`
	CurrencyName        string `json:"currencyName"`
	Owner               string `json:"owner"`
	OwnerAttention      string `json:"ownerAttention"`
	Transferee          string `json:"transferee"`
	TransfereeAttention string `json:"transfereeAttention"`
	RecipientCode       string `json:"recipientCode"`
	RecipientAddressID  string `json:"recipientAddressId"`
	CountryCode         string `json:"countryCode"`
	Delivery            string `json:"delivery"`
	Hours               string `json:"hours"`
	Division            string `json:"division"`
	AdditionalNotes     string `json:"additionalNotes"`
	Recipient           string `json:"recipient"`
	Address             string `json:"address"`
	Country             string `json:"country"`
	Contact             string `json:"contact"`
	Email               string `json:"email"`
	Phone               string `json:"phone"`
	Transport           string `json:"transport"`
	Unloading           string `json:"unloading"`
	Pickup              string `json:"pickup"`
	PickupTime          string `json:"pickupTime"`
	ExportRef           string `json:"exportRef"`
	Invoice             string `json:"invoice"`
	InvoiceDate         string `json:"invoiceDate"`
	Awb                 string `json:"awb"`
	Hawb                string `json:"hawb"`
	CarrierDocument     string `json:"carrierDocument"`
	Carrier             string `json:"carrier"`
	Appearance          string `json:"appearance"`
}

const dispatchNumber = `'DDC'||to_char(x.created_at AT TIME ZONE 'Europe/Rome','YYYY')||coalesce(s.short_code,upper(s.id))||'-'||x.serial_number`

const dispatchList = `SELECT coalesce(jsonb_agg(row_data ORDER BY updated_at DESC),'[]') FROM (
	SELECT q.updated_at,jsonb_build_object('id',q.rds_id,'number',q.source,'source',q.source,'site',s.name,
	'recipient',q.recipient,'count',q.available,'status','Da spedire','self','/ddc/nuova/'||q.rds_id) row_data
	FROM dispatch_queue q JOIN dispatch_access a USING(site_id) JOIN rds_sites s ON s.id=q.site_id
	WHERE a.username=$1 AND a.writable AND (NOT $2 OR a.on_desk)
	UNION ALL
	SELECT x.updated_at,jsonb_build_object('id',x.id,'number',` + dispatchNumber + `,'site',s.name,
	'source',d.base_number||CASE WHEN d.revision>1 THEN '-'||d.revision ELSE '' END,
	'recipient',x.header->>'recipient','count',cardinality(x.roots),'status',x.status,'creator',x.created_by,'self','/ddc/'||x.id)
	FROM dispatches x JOIN rds_drafts d ON d.id=x.rds_id JOIN dispatch_access a USING(site_id)
	JOIN rds_sites s ON s.id=d.site_id WHERE a.username=$1 AND (NOT $2 OR
	(a.on_desk AND x.status='Bozza' AND x.created_by=$1))
) items`

const dispatchDeskCount = `(SELECT count(*) FROM dispatch_queue q JOIN dispatch_access a USING(site_id)
	WHERE a.username=$1 AND a.on_desk) + (SELECT count(*) FROM dispatches x JOIN rds_drafts d ON d.id=x.rds_id
	JOIN dispatch_access a USING(site_id) WHERE a.username=$1 AND a.on_desk AND x.created_by=$1 AND x.status='Bozza')`

type dispatchRecord struct {
	ID        string         `json:"id"`
	Number    string         `json:"number"`
	Site      string         `json:"site"`
	Source    string         `json:"source"`
	SourceID  string         `json:"sourceId"`
	Requester string         `json:"requester"`
	Version   int64          `json:"version"`
	Status    string         `json:"status"`
	Editable  bool           `json:"editable"`
	Header    dispatchHeader `json:"header"`
	Roots     []string       `json:"roots"`
	Boxes     []parcel       `json:"boxes"`
	Lines     []material     `json:"lines"`
	change
}

// Project each subtree onto its root without recalculating the original packaging weights.
func (out *dispatchRecord) project(body draftBody, available []string) {
	out.Boxes = []parcel{}
	out.Lines = []material{}
	parents := map[string]string{}
	for _, b := range body.Boxes {
		parents[b.ID] = b.ParentID
	}
	totals := map[string]map[string]*big.Rat{}
	for _, b := range body.Boxes {
		root := b.ID
		for parents[root] != "" {
			root = parents[root]
		}
		if totals[root] == nil {
			totals[root] = map[string]*big.Rat{}
		}
		for id, raw := range b.Contents {
			qty := amount(raw)
			if qty == nil {
				continue
			}
			if totals[root][id] == nil {
				totals[root][id] = new(big.Rat)
			}
			totals[root][id].Add(totals[root][id], qty)
		}
	}
	included := map[string]bool{}
	selected := map[string]*big.Rat{}
	for _, b := range body.Boxes {
		if b.ParentID != "" || !(slices.Contains(out.Roots, b.ID) || out.Editable && slices.Contains(available, b.ID)) {
			continue
		}
		b.Contents = map[string]string{}
		for id, qty := range totals[b.ID] {
			precision, _ := qty.FloatPrec()
			b.Contents[id] = qty.FloatString(precision)
			included[id] = true
			if slices.Contains(out.Roots, b.ID) {
				if selected[id] == nil {
					selected[id] = new(big.Rat)
				}
				selected[id].Add(selected[id], qty)
			}
		}
		out.Boxes = append(out.Boxes, b)
	}
	for _, line := range body.Lines {
		if !included[line.ID] {
			continue
		}
		line.Quantity = "0"
		if q := selected[line.ID]; q != nil {
			precision, _ := q.FloatPrec()
			line.Quantity = q.FloatString(precision)
		}
		out.Lines = append(out.Lines, line)
	}
}

type dispatchReader interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

func readDispatch(ctx context.Context, db dispatchReader, user, id string, fresh bool) (dispatchRecord, error) {
	var out dispatchRecord
	var body, header, roots, available []byte
	err := db.QueryRowContext(ctx, `SELECT coalesce(x.id::text,''),coalesce(`+dispatchNumber+`,''),s.name,d.id,
	d.base_number||CASE WHEN d.revision>1 THEN '-'||d.revision ELSE '' END,d.requester,
	coalesce(x.version,d.version),coalesce(x.status,'Bozza'),a.writable AND coalesce(x.status,'Bozza')='Bozza' AND d.status='Consolidata',
	d.body,coalesce(x.header,d.body),coalesce(to_jsonb(x.roots),'[]'),
	coalesce((SELECT jsonb_agg(box_id) FROM dispatch_roots WHERE rds_id=d.id AND dispatch_id IS NULL),'[]'),
	coalesce(x.created_by,$1),coalesce(to_jsonb(x.created_at)#>>'{}',''),coalesce(x.updated_by,''),coalesce(to_jsonb(x.updated_at)#>>'{}','')
	FROM rds_drafts d JOIN dispatch_access a USING(site_id) JOIN rds_sites s ON s.id=d.site_id
	LEFT JOIN dispatches x ON NOT $3 AND x.rds_id=d.id AND x.id::text=$2
	WHERE a.username=$1 AND (x.id IS NOT NULL OR ($3 AND a.writable AND d.id::text=$2 AND EXISTS(
	SELECT FROM dispatch_queue q WHERE q.rds_id=d.id)))`, user, id, fresh).Scan(&out.ID, &out.Number, &out.Site, &out.SourceID, &out.Source, &out.Requester,
		&out.Version, &out.Status, &out.Editable, &body, &header, &roots, &available, &out.CreatedBy, &out.CreatedAt, &out.UpdatedBy, &out.UpdatedAt)
	if err != nil {
		return out, err
	}
	var source draftBody
	var free []string
	if json.Unmarshal(body, &source) != nil || json.Unmarshal(header, &out.Header) != nil || json.Unmarshal(roots, &out.Roots) != nil || json.Unmarshal(available, &free) != nil {
		return out, errors.New("invalid dispatch data")
	}
	out.project(source, free)
	return out, nil
}

func (a auth) dispatch(w http.ResponseWriter, r *http.Request) {
	user, err := a.currentIdentity(r)
	unavailable := func() { problem(w, 503, "unavailable", "Uscita merce non disponibile. Riprova.") }
	if err != nil {
		unavailable()
		return
	}
	if !user.Authenticated {
		problem(w, 401, "unauthenticated", "Accedi a Osiris.")
		return
	}
	ctx := r.Context()
	id := r.PathValue("id")
	fresh := r.Pattern == "GET /api/ddc/new/{id}" || r.Pattern == "POST /api/ddc/new/{id}"
	if r.Method == "GET" {
		if id == "" {
			var rows json.RawMessage
			if a.db.QueryRowContext(ctx, dispatchList, user.Username, r.URL.Query().Get("desk") == "true").Scan(&rows) != nil {
				unavailable()
				return
			}
			writeJSON(w, 200, rows)
			return
		}
		data, err := readDispatch(ctx, a.db, user.Username, id, fresh)
		if errors.Is(err, sql.ErrNoRows) {
			problem(w, 404, "not_found", "Pratica non disponibile o senza colli liberi.")
			return
		}
		if err != nil {
			unavailable()
			return
		}
		writeJSON(w, 200, data)
		return
	}
	var input struct {
		Version int64           `json:"version"`
		Header  json.RawMessage `json:"header"`
		Roots   []string        `json:"roots"`
		Confirm bool            `json:"confirm"`
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&input) != nil || decoder.Decode(new(any)) != io.EOF || input.Version < 1 {
		problem(w, 422, "invalid_request", "Dati DDC non validi.")
		return
	}
	cancel := r.Pattern == "POST /api/ddc/cancel/{id}"
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		unavailable()
		return
	}
	defer tx.Rollback()
	var permission int64
	if tx.QueryRowContext(ctx, "SELECT permission_version FROM app_users WHERE username=$1 FOR SHARE", user.Username).Scan(&permission) != nil {
		unavailable()
		return
	}
	// Always lock the RDS first, including on updates, confirmations and cancellations.
	var status, kind string
	err = tx.QueryRowContext(ctx, `SELECT d.status,coalesce(d.body->>'kind','') FROM rds_drafts d
	JOIN dispatch_access a USING(site_id) WHERE a.username=$1 AND a.writable AND
	(($3 AND d.id::text=$2) OR (NOT $3 AND d.id=(SELECT rds_id FROM dispatches WHERE id::text=$2))) FOR UPDATE OF d`, user.Username, id, fresh).Scan(&status, &kind)
	if errors.Is(err, sql.ErrNoRows) {
		problem(w, 403, "forbidden", "Operazione riservata all’Ufficio della sede.")
		return
	}
	if err != nil {
		unavailable()
		return
	}
	if status != "Consolidata" || kind != "Nazionale" {
		problem(w, 409, "invalid_source", "Serve una RDS nazionale consolidata.")
		return
	}
	current, err := readDispatch(ctx, tx, user.Username, id, fresh)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		unavailable()
		return
	}
	if err != nil || !current.Editable || current.Version != input.Version {
		problem(w, 409, "version_conflict", "Pratica modificata o colli non più disponibili. Le modifiche locali sono conservate.")
		return
	}
	result := 200
	if cancel {
		_, err = tx.ExecContext(ctx, `UPDATE dispatches SET status='Annullata',updated_by=$2,updated_at=now(),version=version+1 WHERE id=$1`, id, user.Username)
	} else {
		if len(input.Roots) == 0 {
			fieldProblem(w, "roots", "Seleziona almeno un collo.")
			return
		}
		free := map[string]bool{}
		for _, b := range current.Boxes {
			free[b.ID] = true
		}
		for _, root := range input.Roots {
			if !free[root] {
				problem(w, 409, "unavailable_box", "Seleziona solo colli esterni disponibili, una volta ciascuno.")
				return
			}
			delete(free, root)
		}
		h := current.Header
		if len(input.Header) > 0 {
			fields := json.NewDecoder(bytes.NewReader(input.Header))
			fields.DisallowUnknownFields()
			if fields.Decode(&h) != nil {
				problem(w, 422, "invalid_header", "Dati di testata non validi.")
				return
			}
		}
		for _, date := range []struct{ name, value, format string }{{"pickup", h.Pickup, time.DateOnly}, {"invoiceDate", h.InvoiceDate, time.DateOnly}, {"pickupTime", h.PickupTime, "15:04"}} {
			if _, err := time.Parse(date.format, date.value); date.value != "" && err != nil {
				fieldProblem(w, date.name, "Data o ora non valida.")
				return
			}
		}
		next := "Bozza"
		if input.Confirm {
			missing := map[string]string{}
			for name, value := range map[string]string{"pickup": h.Pickup, "carrier": h.Carrier, "carrierDocument": h.CarrierDocument, "appearance": h.Appearance} {
				if strings.TrimSpace(value) == "" {
					missing[name] = "Campo obbligatorio per la conferma."
				}
			}
			if len(missing) > 0 {
				requiredProblem(w, missing)
				return
			}
			next = "Confermata"
		}
		header, _ := json.Marshal(h)
		if fresh {
			result = 201
			err = tx.QueryRowContext(ctx, `INSERT INTO dispatches(rds_id,header,roots,status,created_by,updated_by)
		VALUES($1,$2,$3,$4,$5,$5) RETURNING id`, current.SourceID, header, input.Roots, next, user.Username).Scan(&id)
		} else {
			_, err = tx.ExecContext(ctx, `UPDATE dispatches SET header=$2,roots=$3,status=$4,updated_by=$5,updated_at=now(),version=version+1 WHERE id=$1`, id, header, input.Roots, next, user.Username)
		}
	}
	if err != nil {
		unavailable()
		return
	}
	saved, err := readDispatch(ctx, tx, user.Username, id, false)
	if err != nil || tx.Commit() != nil {
		unavailable()
		return
	}
	writeJSON(w, result, saved)
}
