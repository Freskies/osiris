package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestDispatchLifecycle(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL is unset")
	}
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err = seedAdmin(context.Background(), db, "admin"); err != nil {
		t.Fatal(err)
	}
	salt := []byte("ddc-test-salt-01")
	_, err = db.Exec(`INSERT INTO app_users(username,password_salt,password_hash) VALUES ('ddc-one',$1,$2),('ddc-two',$1,$2)`, salt, passwordHash("test-password", salt))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Exec(`DELETE FROM app_users WHERE username IN ('ddc-one','ddc-two')`)

	_, err = db.Exec(`INSERT INTO rds_sites(id,name) VALUES ('ddc-test-a','Sede A'),('ddc-test-b','Sede B');
	INSERT INTO user_roles VALUES ('ddc-one','urs',false),('ddc-two','urs',false);
	INSERT INTO user_urs_sites(username,site_id,is_responsible) VALUES ('ddc-one','ddc-test-a',true),('ddc-two','ddc-test-a',true)`)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Exec(`DELETE FROM user_roles WHERE username IN ('ddc-one','ddc-two'); DELETE FROM rds_sites WHERE id IN ('ddc-test-a','ddc-test-b')`)
	defer db.Exec(`DELETE FROM dispatches WHERE created_by IN ('ddc-one','ddc-two'); DELETE FROM rds_drafts WHERE requester='ddc-one'`)
	handler := newHandler(db, "", false)
	send := func(cookie *http.Cookie, method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		if cookie != nil {
			r.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		return w
	}
	call := func(cookie *http.Cookie, method, path, body string, want int) string {
		t.Helper()
		result := send(cookie, method, path, body)
		if result.Code != want {
			t.Fatalf("%s %s: %d %s, expected %d", method, path, result.Code, result.Body.String(), want)
		}
		return result.Body.String()
	}
	login := func(name, password string) *http.Cookie {
		return send(nil, "POST", "/api/session", `{"username":"`+name+`","password":"`+password+`"}`).Result().Cookies()[0]
	}
	one, two, admin := login("ddc-one", "test-password"), login("ddc-two", "test-password"), login("admin", "admin")
	source := func(site, kind string) string {
		var id string
		err := db.QueryRow(`INSERT INTO rds_drafts(site_id,requester,updated_by,status,consolidated_at,body)
		VALUES($1,'ddc-one','ddc-one','Consolidata',now(),$2) RETURNING id`, site, `{"kind":"`+kind+`","recipient":"Originale","lines":[{"id":"m","code":"ABC","quantity":"10"}],
		"boxes":[{"id":"A","contents":{"m":"1.1"}},{"id":"B","contents":{"m":"6"}},{"id":"C","parentId":"A","contents":{"m":"2,9"}}]}`).Scan(&id)
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	read := func(body string) dispatchRecord {
		var v dispatchRecord
		if err := json.Unmarshal([]byte(body), &v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	id := source("ddc-test-a", "Nazionale")
	path := "/api/ddc/new/" + id
	other := "/api/ddc/new/" + source("ddc-test-b", "Nazionale")
	foreign := "/api/ddc/new/" + source("ddc-test-a", "Internazionale")
	const first = `{"version":1,"roots":["A"],"header":{"recipient":"Modificato"}}`
	const second = `{"version":1,"roots":["B"]}`
	const confirm = `{"version":1,"roots":["A"],"confirm":true,"header":{"pickup":"2026-12-01","carrier":"Test","carrierDocument":"123","appearance":"Cartone"}}`
	call(one, "GET", other, "", 404)
	call(one, "POST", other, first, 403)
	call(one, "POST", foreign, first, 409)
	call(admin, "POST", path, first, 403)
	call(one, "POST", path, `{"version":1,"roots":[]}`, 422)
	call(one, "POST", path, `{"version":1,"roots":["C"]}`, 409)
	call(one, "POST", path, `{"version":1,"roots":["A","A"]}`, 409)
	call(one, "POST", path, `{"version":1,"roots":["A"],"lines":[]}`, 422)
	call(one, "POST", path, `{"version":1,"roots":["A"],"confirm":true}`, 422)
	initial := read(call(one, "GET", path, "", 200))
	if len(initial.Boxes) != 2 || initial.Boxes[0].Contents["m"] != "4" || initial.Header.Recipient != "Originale" {
		t.Fatal(initial)
	}
	doc := read(call(one, "POST", path, first, 201))
	if len(doc.Lines) != 1 || doc.Lines[0].Quantity != "4" || doc.Header.Recipient != "Modificato" || doc.SourceID != id {
		t.Fatal(doc)
	}
	if strings.Contains(call(two, "GET", "/api/ddc?desk=true", "", 200), doc.ID) || !strings.Contains(call(one, "GET", "/api/ddc?desk=true", "", 200), doc.ID) {
		t.Fatal("desk owner")
	}
	call(two, "POST", path, first, 409)
	call(two, "PUT", "/api/ddc/"+doc.ID, first, 200)
	call(one, "PUT", "/api/ddc/"+doc.ID, first, 409)
	call(two, "POST", "/api/ddc/cancel/"+doc.ID, `{"version":2}`, 200)
	if len(read(call(one, "GET", path, "", 200)).Boxes) != 2 {
		t.Fatal("not released")
	}
	confirmed := read(call(two, "POST", path, confirm, 201))
	call(one, "POST", "/api/ddc/cancel/"+confirmed.ID, `{"version":1}`, 409)
	draft := read(call(one, "POST", path, second, 201))
	call(one, "GET", path, "", 404)
	const cancel = `{"siteId":"ddc-test-a","version":1}`
	call(one, "POST", "/api/rds/"+id+"/cancel", cancel, 403)
	call(admin, "POST", "/api/rds/"+id+"/cancel", cancel, 200)
	if confirmed.Header.Recipient != "Originale" || read(call(one, "GET", "/api/ddc/"+confirmed.ID, "", 200)).Status != "Confermata" || read(call(one, "GET", "/api/ddc/"+draft.ID, "", 200)).Status != "Annullata" {
		t.Fatal("cascade")
	}
	call(one, "POST", path, second, 409)
	full := source("ddc-test-a", "Nazionale")
	create := "/api/ddc/new/" + full
	results := make(chan int, 2)
	for _, user := range []*http.Cookie{one, two} {
		go func() { results <- send(user, "POST", create, confirm).Code }()
	}
	a, b := <-results, <-results
	if !(a == 201 && b == 409 || a == 409 && b == 201) {
		t.Fatal(a, b)
	}
	call(one, "POST", create, strings.Replace(confirm, `"A"`, `"B"`, 1), 201)
	call(admin, "POST", "/api/rds/"+full+"/cancel", cancel, 409)
}
