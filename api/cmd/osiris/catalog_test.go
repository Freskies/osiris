package main

import (
	"database/sql"
	"encoding/csv"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

type firstWrite struct {
	*httptest.ResponseRecorder
	onWrite func()
}

func (w *firstWrite) Write(data []byte) (int, error) {
	n, err := w.ResponseRecorder.Write(data)
	if w.onWrite != nil {
		w.onWrite()
		w.onWrite = nil
	}
	return n, err
}

func testCatalogSearch(t *testing.T, db *sql.DB, h http.Handler, admin *http.Cookie) {
	exec := func(stmt string) {
		t.Helper()
		if _, err := db.Exec(stmt); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO parties(id,code,name,city,obsolete_on) VALUES('search-party','ZXPARENT','Alfa_5%','Verona','2025-03-19');
	INSERT INTO party_addresses(id,party_id,name) VALUES('ZXADDR','search-party','Filiale');
	INSERT INTO programs(id,code) VALUES('search-program','ZXPROGRAM');
	INSERT INTO projects(id,code,program_id) VALUES('search-project','ZXPROJECT','search-program');
	INSERT INTO project_cig_cup(project_id,cig) VALUES('search-project','ZXCIG');
	INSERT INTO materials(code,description,status)
	SELECT 'ZXCSV'||lpad(i::text,5,'0'),repeat('x',80),'old' FROM generate_series(1,4000) i;`)
	defer exec(`DELETE FROM materials WHERE code IN (SELECT 'ZXCSV'||lpad(i::text,5,'0') FROM generate_series(1,4001) i);
	DELETE FROM project_cig_cup WHERE project_id='search-project';
	DELETE FROM projects WHERE id='search-project';
	DELETE FROM programs WHERE id='search-program';
	DELETE FROM party_addresses WHERE id='ZXADDR';
	DELETE FROM parties WHERE id='search-party'`)
	send := func(w http.ResponseWriter, method, path, body string) {
		req := httptest.NewRequest(method, "/api/tables/"+path, strings.NewReader(body))
		req.AddCookie(admin)
		req.Header.Set("Content-Type", "application/json")
		h.ServeHTTP(w, req)
	}
	check := func(kind, term string, want int) {
		t.Helper()
		w := httptest.NewRecorder()
		send(w, "GET", kind+"?direction=Export&q="+url.QueryEscape(term), "")
		var result struct{ Total int }
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &result) != nil || result.Total != want {
			t.Fatalf("%s %q: %d %s", kind, term, w.Code, w.Body.String())
		}
	}
	for _, kind := range strings.Fields("countries units licenses phones customs_codes export_notes cost_centers intrastat programs sites parties projects pairs addresses incoterms currencies kinds porto choices causes locations notes packaging carriers") {
		check(kind, "zxnoresults123", 0)
	}
	check("parties", "verona zxparent", 1)
	check("parties", "alfa_5% 2025-03-19", 1)
	check("parties", "AlfaX5%", 0)
	dates := httptest.NewRecorder()
	send(dates, "POST", "parties/export?q=ZXParent", `{"filters":{"city":["Verona"]},"columns":[{"key":"obsolete_on","label":"Data"},{"key":"phone","label":"Telefono"}]}`)
	if dates.Body.String() != "\uFEFF\"Data\";\"Telefono\"\r\n\"2025-03-19\";\"\"" {
		t.Fatal(dates.Body.String())
	}
	check("addresses", "Filiale ZXPARENT", 1)
	check("addresses", "ZXPARENT", 1)
	check("projects", "false ZXPROGRAM", 1)
	check("pairs", "ZXPROJECT", 1)
	check("pairs", "ZXCIG", 1)
	exec("UPDATE parties SET code='ZXCHANGED' WHERE id='search-party'")
	check("addresses", "ZXPARENT", 0)
	check("addresses", "ZXCHANGED", 1)

	const body = `{"filters":{"status":["old"]},"columns":[{"key":"code","label":"Codice"},{"key":"name","label":"Nome"}]}`
	const path = "materials/export?q=zxcsv"
	w := &firstWrite{ResponseRecorder: httptest.NewRecorder(), onWrite: func() {
		// Commit on a second connection while the export is still streaming.
		exec(`UPDATE materials SET description='changed' WHERE code='ZXCSV03999';
		DELETE FROM materials WHERE code='ZXCSV04000';
		INSERT INTO materials(code,description,status) VALUES('ZXCSV04001','new','old')`)
	}}
	send(w, "POST", path, body)
	if w.onWrite != nil || w.Code != 200 || w.Header().Get("Content-Type") != "text/csv; charset=utf-8" {
		t.Fatalf("export failed: %d", w.Code)
	}
	read := func(s string) [][]string {
		t.Helper()
		reader := csv.NewReader(strings.NewReader(strings.TrimPrefix(s, "\uFEFF")))
		reader.Comma = ';'
		rows, err := reader.ReadAll()
		if err != nil || len(rows) != 4001 {
			t.Fatalf("CSV rows=%d err=%v", len(rows), err)
		}
		return rows
	}
	rows := read(w.Body.String())
	if rows[3999][1] != strings.Repeat("x", 80) || rows[4000][0] != "ZXCSV04000" {
		t.Fatal("mixed snapshots")
	}
	next := httptest.NewRecorder()
	send(next, "POST", path, body)
	rows = read(next.Body.String())
	if rows[3999][1] != "changed" || rows[4000][0] != "ZXCSV04001" {
		t.Fatal("stale export")
	}
	excluded := httptest.NewRecorder()
	send(excluded, "POST", path, `{"filters":{"code":{"contains":"ZXCSV0399","exclude":["ZXCSV03999"]}},"columns":[{"key":"code","label":"Codice"}]}`)
	if strings.Count(excluded.Body.String(), "\r\n") != 9 || strings.Contains(excluded.Body.String(), "ZXCSV03999") {
		t.Fatal(excluded.Body.String())
	}
}

func TestCSVCells(t *testing.T) {
	for input, want := range map[string]string{"": `""`, "a;b": `"a;b"`, "a\"b": `"a""b"`, "  =2": `"'  =2"`, "@x": `"'@x"`, "-1": `"'-1"`, "+39": `"'+39"`} {
		if got := csvCell(input); got != want {
			t.Errorf("%q: %s", input, got)
		}
	}
}
