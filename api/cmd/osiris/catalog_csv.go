package main

import (
	"bufio"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode"
)

type csvColumn struct {
	Key   string
	Label string
}

func (a auth) exportTable(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Filters map[string]textSelection
		Columns []csvColumn
	}
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<20))
	d.DisallowUnknownFields()
	if d.Decode(&body) != nil || body.Filters == nil || len(body.Columns) == 0 || len(body.Columns) > 64 {
		http.Error(w, "Invalid export", 400)
		return
	}
	seen := map[string]bool{}
	for _, col := range body.Columns {
		if seen[col.Key] || col.Label == "" || len(col.Label) > 256 {
			http.Error(w, "Invalid column", 400)
			return
		}
		seen[col.Key] = true
	}
	a.tableRequest(w, r, body.Filters, body.Columns)
}

// Keep the original Excel dialect, including the guard against spreadsheet
// formulas. Quote every field, including headers and multi-line cells.
func csvCell(value any) string {
	var text string
	switch v := value.(type) {
	case nil:
	case time.Time:
		text = v.Format(time.DateOnly)
	case string:
		text = v
	case []byte:
		text = string(v)
	default:
		text = fmt.Sprint(v)
	}
	first := strings.TrimLeftFunc(text, func(r rune) bool { return unicode.IsSpace(r) || r == '\uFEFF' })
	if len(first) > 0 && strings.ContainsAny(first[:1], "=+@-") {
		text = "'" + text
	}
	return `"` + strings.ReplaceAll(text, `"`, `""`) + `"`
}

func (a auth) writeCatalogCSV(w http.ResponseWriter, r *http.Request, query string, args []any, columns []csvColumn) {
	// Bound both the transaction and slow downloads, independently of the shorter
	// write timeout used for interactive requests.
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
	defer cancel()
	deadline, _ := ctx.Deadline()
	_ = http.NewResponseController(w).SetWriteDeadline(deadline)
	tx, err := a.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		http.Error(w, "Export unavailable", 503)
		return
	}
	defer tx.Rollback()
	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		http.Error(w, "Export unavailable", 503)
		return
	}
	defer rows.Close()
	names, err := rows.Columns()
	if err != nil {
		http.Error(w, "Export unavailable", 503)
		return
	}
	// The client chooses order and labels only. Keys never enter the SQL.
	order := make([]int, len(columns))
	line := make([]string, len(columns))
	for i, col := range columns {
		order[i] = slices.Index(names, col.Key)
		if order[i] < 0 {
			http.Error(w, "Invalid column", 400)
			return
		}
		line[i] = csvCell(col.Label)
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="osiris.csv"`)
	w.Header().Set("Cache-Control", "private, no-store")
	out := bufio.NewWriterSize(w, 64*1024)
	// Once streaming has begun the only safe failure is an interrupted HTTP
	// response. The browser rejects the blob instead of saving a truncated CSV.
	write := func(prefix string) {
		if _, err := out.WriteString(prefix + strings.Join(line, ";")); err != nil {
			panic(http.ErrAbortHandler)
		}
	}
	write("\uFEFF")
	values := make([]any, len(names))
	dest := make([]any, len(names))
	for i := range values {
		dest[i] = &values[i]
	}
	for rows.Next() {
		if rows.Scan(dest...) != nil {
			panic(http.ErrAbortHandler)
		}
		for i, j := range order {
			line[i] = csvCell(values[j])
		}
		write("\r\n")
	}
	if rows.Err() != nil || tx.Commit() != nil || out.Flush() != nil {
		panic(http.ErrAbortHandler)
	}
}
