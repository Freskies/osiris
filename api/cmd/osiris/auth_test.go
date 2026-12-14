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

func TestHealth(t *testing.T) {
	response := httptest.NewRecorder()
	newHandler(nil, "", true).ServeHTTP(response, httptest.NewRequest("GET", "/api/health", nil))
	if response.Code != http.StatusOK || strings.TrimSpace(response.Body.String()) != `{"status":"ok"}` {
		t.Fatalf("health returned %d %s", response.Code, response.Body)
	}
}

func TestDatabaseLogin(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL is unset")
	}
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := seedAdmin(context.Background(), db, "admin"); err != nil {
		t.Fatal(err)
	}
	salt := []byte("test-user-salt!!")
	if _, err := db.Exec(`INSERT INTO app_users (username, password_salt, password_hash)
		VALUES ('operator-test', $1, $2) ON CONFLICT (username) DO NOTHING`, salt, passwordHash("operator-test", salt)); err != nil {
		t.Fatal(err)
	}

	handler := newHandler(db, "", true)
	request := func(method, path, body string, cookie *http.Cookie, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		if cookie != nil {
			r.AddCookie(cookie)
		}
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, r)
		if response.Code != want {
			t.Fatalf("%s %s returned %d %s, want %d", method, path, response.Code, response.Body, want)
		}
		return response
	}
	checkIdentity := func(response *httptest.ResponseRecorder, want identity) {
		t.Helper()
		var got identity
		if err := json.Unmarshal(response.Body.Bytes(), &got); err != nil || got.Authenticated != want.Authenticated || got.Username != want.Username || got.IsAdmin != want.IsAdmin || (got.ExpiresAt > 0) != want.Authenticated {
			t.Fatalf("identity returned %s, want %+v (%v)", response.Body, want, err)
		}
	}
	request("GET", "/api/ready", "", nil, 200)
	checkIdentity(request("GET", "/api/session", "", nil, 200), identity{})
	request("POST", "/api/session", `{"username":"admin","password":"wrong"}`, nil, 401)
	request("GET", "/api/users", "", nil, 401)
	request("POST", "/api/user-groups", `{"name":"Denied"}`, nil, 401)
	admin := request("POST", "/api/session", `{"username":"admin","password":"admin"}`, nil, 200).Result().Cookies()[0]
	defer func() {
		_, _ = db.Exec("DELETE FROM app_users WHERE username = 'created-test'")
		_, _ = db.Exec("DELETE FROM user_groups WHERE name = 'Group test'")
	}()
	var groups []userGroup
	if err := json.Unmarshal(request("GET", "/api/user-groups", "", admin, 200).Body.Bytes(), &groups); err != nil || len(groups) < 4 {
		t.Fatalf("expected predefined groups, got %v (%v)", groups, err)
	}
	var group userGroup
	response := request("POST", "/api/user-groups", `{"name":"Group test","isAdmin":true}`, admin, 201)
	if err := json.Unmarshal(response.Body.Bytes(), &group); err != nil || group.ID == 0 || group.IsAdmin {
		t.Fatalf("unexpected group %s (%v)", response.Body, err)
	}
	payload, err := json.Marshal(map[string]any{
		"username": "created-test", "password": "test-password", "groupIds": []int{group.ID},
	})
	if err != nil {
		t.Fatal(err)
	}
	request("POST", "/api/users", `{"username":"created-test","password":"test-password","groupIds":[0]}`, admin, 400)
	request("POST", "/api/users", string(payload), admin, 201)
	request("POST", "/api/users", string(payload), admin, 409)
	request("GET", "/api/users", "", admin, 200)
	operator := request("POST", "/api/session", `{"username":"created-test","password":"test-password"}`, nil, 200).Result().Cookies()[0]
	checkIdentity(request("GET", "/api/session", "", operator, 200), identity{Authenticated: true, Username: "created-test"})
	request("POST", "/api/users", string(payload), operator, 403)
	request("GET", "/api/user-groups", "", operator, 403)
	t.Run("admin tables", func(t *testing.T) {
		for _, method := range []string{"GET", "POST", "PUT"} {
			request(method, "/api/tables/parties", "{}", operator, 403)
		}
		if _, err := db.Exec(`INSERT INTO rds_sites(id,name) VALUES ('visible-test','Visible'),('hidden-test','Hidden');
			INSERT INTO rds_draft_access VALUES ('admin','visible-test',false,true)`); err != nil {
			t.Fatal(err)
		}
		defer db.Exec(`DELETE FROM rds_draft_access WHERE site_id='visible-test';
			DELETE FROM rds_sites WHERE id IN ('visible-test','hidden-test');
			DELETE FROM parties WHERE code='demo-test-112';
			DELETE FROM reference_entries WHERE code='demo-test-112'`)
		sites := request("GET", "/api/tables/sites", "", admin, 200).Body.String()
		if !strings.Contains(sites, "visible-test") || strings.Contains(sites, "hidden-test") {
			t.Fatal(sites)
		}
		request("PUT", "/api/tables/sites", `{"code":"hidden-test","name":"Changed"}`, admin, 404)
		const party = `{"code":"demo-test-112","name":"Fittizio","city":"Torino"}`
		request("POST", "/api/tables/parties", party, admin, 200)
		request("POST", "/api/tables/parties", party, admin, 409)
		request("PUT", "/api/tables/parties", party, admin, 200)
		if !strings.Contains(request("GET", "/api/rds/parties?q=demo-test-112", "", admin, 200).Body.String(), "Fittizio") {
			t.Fatal("missing party")
		}
		const path = "/api/tables/intrastat?direction="
		request("POST", path+"Export", party, admin, 200)
		request("POST", "/api/tables/parties/query", "{}", operator, 403)
		options := request("GET", "/api/tables/sites?distinct=code", "", admin, 200).Body.String()
		if !strings.Contains(options, "visible-test") || strings.Contains(options, "hidden-test") {
			t.Fatal(options)
		}
		for _, suffix := range []string{"", "&export=true"} {
			for _, city := range []string{"Torino", "Tor"} {
				body := `{"code":["absent","demo-test-112"],"city":["` + city + `"],"vat_number":[""]}`
				page := request("POST", "/api/tables/parties/query?q=fitt"+suffix, body, admin, 200)
				if strings.Contains(page.Body.String(), "demo-test-112") != (city == "Torino") {
					t.Fatal(page.Body.String())
				}
			}
		}
		empty := request("POST", "/api/tables/parties/query", `{"city":[]}`, admin, 200)
		if strings.Contains(empty.Body.String(), "demo-test-112") {
			t.Fatal(empty.Body.String())
		}
		const filtered = path + "Export&filter.code=DEMO-test-112&filter.name=fitt&filter.is_default=false"
		for _, suffix := range []string{"", "&export=true"} {
			for _, registry := range []string{"Nessuno", "Carico"} {
				page := request("GET", filtered+"&filter.registry="+registry+suffix, "", admin, 200)
				if strings.Contains(page.Body.String(), "demo-test-112") != (registry == "Nessuno") {
					t.Fatal(page.Body.String())
				}
			}
		}
		for _, direction := range []string{"Export", "Import"} {
			page := request("GET", path+direction+"&field=name&q=fittizio", "", admin, 200)
			if strings.Contains(page.Body.String(), "demo-test-112") != (direction == "Export") {
				t.Fatal(page.Body.String())
			}
		}
	})
	t.Run("RDS permissions and versions", func(t *testing.T) {
		if _, err := db.Exec(`INSERT INTO rds_sites VALUES ('test-site','Test');
			INSERT INTO rds_draft_access VALUES ('created-test','test-site',true,true)`); err != nil {
			t.Fatal(err)
		}
		defer func() {
			_, _ = db.Exec(`DELETE FROM rds_drafts WHERE site_id='test-site';
				DELETE FROM rds_draft_access WHERE site_id='test-site';
				DELETE FROM rds_sites WHERE id='test-site'`)
		}()
		request("GET", "/api/rds", "", nil, 401)
		if _, err := db.Exec(`INSERT INTO programs(id,code) VALUES ('test-p','test-p'),('test-q','test-q');
			INSERT INTO projects(id,code,program_id) VALUES ('test-a','test-a','test-p');
			INSERT INTO project_cig_cup(project_id,cig,cup) VALUES ('test-a','C1','U1'),('test-a','C2','U2')`); err != nil {
			t.Fatal(err)
		}
		defer db.Exec(`DELETE FROM project_cig_cup WHERE project_id='test-a';
			DELETE FROM projects WHERE id='test-a';
			DELETE FROM programs WHERE id IN ('test-p','test-q')`)
		if _, err := db.Exec(`INSERT INTO parties(id,code,name) VALUES ('test-party','T9876','Officina Demo')`); err != nil {
			t.Fatal(err)
		}
		defer db.Exec("DELETE FROM parties WHERE id='test-party'")
		request("GET", "/api/rds/parties?q=officina", "", admin, 404)
		for _, q := range []string{"officina", "t9876"} {
			res := request("GET", "/api/rds/parties?q="+q, "", operator, 200)
			if !strings.Contains(res.Body.String(), "Officina Demo") {
				t.Fatal("party missing")
			}
		}
		defer db.Exec(`DELETE FROM reference_entries WHERE code='catalog-test';
			DELETE FROM material_units WHERE code='catalog-test';
			DELETE FROM party_addresses WHERE party_id='test-party';
			DELETE FROM project_cig_cup WHERE project_id IN (SELECT id FROM projects WHERE code='catalog-test');
			DELETE FROM projects WHERE code='catalog-test';
			DELETE FROM programs WHERE code='catalog-test';
			DELETE FROM cost_centers WHERE code='catalog-test'`)
		for _, kind := range []string{"causes", "porto", "kinds", "choices", "incoterms", "currencies", "units", "programs", "projects", "cost_centers"} {
			path := "/api/tables/" + kind
			request("GET", path, "", operator, 403)
			body := `{"code":"catalog-test","name":"Prova"}`
			if kind == "projects" {
				body = `{"code":"catalog-test","name":"Prova","program":"catalog-test"}`
			}
			request("POST", path, body, admin, 200)
			request("PUT", path, strings.Replace(body, "Prova", "Modifica-"+kind, 1), admin, 200)
			page := request("GET", path+"?q=catalog-test", "", admin, 200)
			if !strings.Contains(page.Body.String(), "Modifica-"+kind) {
				t.Fatal(page.Body.String())
			}
		}
		request("POST", "/api/tables/pairs", `{"project":"catalog-test","cig":"TEST-CIG"}`, admin, 200)
		request("POST", "/api/tables/addresses", `{"party":"T9876","name":"Sede test","city":"Milano","country_code":"IT"}`, admin, 200)
		for _, kind := range []string{"addresses", "pairs"} {
			path := "/api/tables/" + kind
			q := map[string]string{"addresses": "T9876", "pairs": "catalog-test"}[kind]
			page := request("GET", path+"?q="+q, "", admin, 200)
			var rows struct{ Items []map[string]any }
			if err := json.Unmarshal(page.Body.Bytes(), &rows); err != nil || len(rows.Items) != 1 {
				t.Fatal(page.Body.String())
			}
			row := rows.Items[0]
			if kind == "addresses" {
				row["city"] = "Roma"
			} else {
				row["cup"] = "TEST-CUP"
			}
			body, _ := json.Marshal(row)
			request("PUT", path, string(body), admin, 200)
		}
		parties := request("GET", "/api/rds/parties?recipient=true&code=T9876", "", operator, 200)
		if !strings.Contains(parties.Body.String(), "Roma") {
			t.Fatal(parties.Body.String())
		}
		options := request("GET", "/api/rds", "", operator, 200).Body.String()
		for _, value := range []string{"Modifica-causes", "Modifica-porto", "Modifica-kinds", "Modifica-choices", "Modifica-incoterms", "Modifica-currencies", "Modifica-units", "Franco Vettore", "C/TO CALIBRAZIONE", "Italia"} {
			if !strings.Contains(options, value) {
				t.Fatalf("missing %s", value)
			}
		}
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"Modifica-causes","porto":"catalog-test","kind":"catalog-test"}`, operator, 201)
		catalog := request("GET", "/api/rds/accounting", "", operator, 200)
		if !strings.Contains(catalog.Body.String(), "U2") || !strings.Contains(catalog.Body.String(), "TEST-CUP") {
			t.Fatal("missing CUP")
		}
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"C/TO VENDITA","project":"test-a","cig":"C1","cup":"U2"}`, operator, 422)
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"C/TO VENDITA","project":"test-a","cig":"C1","cup":"U1","program":"test-q"}`, operator, 201)
		request("GET", "/api/rds/accounting", "", admin, 404)
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"C/TO VENDITA","project":"A","costCenter":"B"}`, operator, 422)
		request("POST", "/api/rds", `{"siteId":"test-site","openingDate":"2026-02-29"}`, operator, 422)
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"C/TO VENDITA","division":"unknown"}`, operator, 422)
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"C/TO VENDITA","approvers":[{"division":"unknown"}]}`, operator, 422)
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"C/TO VENDITA","lines":[{"id":"a","quantity":"3"}],"boxes":[{"contents":{"a":"1"}},{"contents":{"a":"2.1"}}]}`, operator, 422)
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"C/TO VENDITA","lines":[{"quantity":"many"}]}`, operator, 422)
		for _, test := range []struct{ body, path string }{
			{`{"siteId":"test-site","reason":"C/TO VENDITA","lines":[{"id":"one","unit":"invalid"}]}`, "lines.one.unit"},
			{`{"siteId":"test-site","reason":"C/TO VENDITA","boxes":[{"id":"one","tare":"abc"}]}`, "boxes.one.tare"},
			{`{"siteId":"test-site"}`, "reason"},
			{`{"siteId":"test-site","reason":"   "}`, "reason"},
			{`{"siteId":"test-site","porto":"Altro"}`, "porto"},
			{`{"siteId":"test-site","packingDate":"2026-02-31"}`, "packingDate"},
			{`{"siteId":"test-site","reason":"C/TO VENDITA","approvers":[{"division":"unknown"}]}`, "approvers.0.division"},
		} {
			response := request("POST", "/api/rds", test.body, operator, 422)
			var problem struct{ FieldErrors map[string]string }
			if err := json.Unmarshal(response.Body.Bytes(), &problem); err != nil || problem.FieldErrors[test.path] == "" {
				t.Fatal(response.Body.String())
			}
		}
		body := `{"siteId":"test-site","reason":"C/TO VENDITA","lines":[{"quantity":"2.75","createdBy":"forged","updatedAt":"2000-01-01"}]}`
		var directory struct {
			Sites []struct {
				Code       string
				NextByYear map[string]string
			}
		}
		list := request("GET", "/api/rds", "", operator, 200)
		if err := json.Unmarshal(list.Body.Bytes(), &directory); err != nil || len(directory.Sites) != 1 {
			t.Fatal(list.Body.String())
		}
		created := request("POST", "/api/rds", body, operator, 201)
		var draft struct {
			ID                  string
			Number, OpeningDate string
			Version             int
			Lines               []material
		}
		if err := json.Unmarshal(created.Body.Bytes(), &draft); err != nil || draft.ID == "" ||
			draft.Version != 1 || len(draft.Lines) != 1 || draft.Lines[0].ID == "" {
			t.Fatal(created.Body.String())
		}
		if draft.OpeningDate == "" || !strings.HasPrefix(draft.Number, "RDS"+draft.OpeningDate[:4]+"TEST-SITE") {
			t.Fatal(created.Body.String())
		}
		site := directory.Sites[0]
		year := draft.OpeningDate[:4]
		if draft.Number != "RDS"+year+site.Code+site.NextByYear[year] {
			t.Fatal("preview differs from assigned number")
		}
		line := draft.Lines[0]
		if line.Unit != "NR" || line.CreatedBy != "created-test" || line.CreatedAt == "" || line.UpdatedBy != line.CreatedBy || line.UpdatedAt != line.CreatedAt {
			t.Fatal("expected system audit and default unit")
		}
		path := "/api/rds/" + draft.ID
		request("GET", path, "", operator, 200)
		request("GET", path, "", admin, 404)
		request("POST", "/api/rds", body, admin, 403)
		if strings.Contains(request("GET", "/api/rds", "", admin, 200).Body.String(), draft.ID) {
			t.Fatal("out-of-scope draft returned")
		}
		update := `{"siteId":"test-site","reason":"C/TO VENDITA","version":1}`
		request("PUT", path, update, operator, 200)
		request("PUT", path, update, operator, 409)
		revision := `{"siteId":"test-site","version":2}`
		request("POST", path+"/revisions", revision, operator, 409)
		if _, err := db.Exec("UPDATE rds_drafts SET status='Rifiutata' WHERE id=$1", draft.ID); err != nil {
			t.Fatal(err)
		}
		request("PUT", path, revision, operator, 409)
		request("POST", path+"/revisions", revision, admin, 403)
		copy := request("POST", path+"/revisions", revision, operator, 201)
		var next struct {
			ID, Number, Status string
			Version            int
		}
		if err := json.Unmarshal(copy.Body.Bytes(), &next); err != nil || next.ID == draft.ID || next.Number != draft.Number+"-2" || next.Status != "Bozza" || next.Version != 1 {
			t.Fatal(copy.Body.String())
		}
		request("POST", path+"/revisions", revision, operator, 409)
		if !strings.Contains(request("GET", path, "", operator, 200).Body.String(), "Rifiutata") {
			t.Fatal("original changed")
		}
		if _, err := db.Exec("UPDATE rds_draft_access SET can_edit=false WHERE site_id='test-site'"); err != nil {
			t.Fatal(err)
		}
		request("PUT", path, update, operator, 403)
		request("GET", path, "", operator, 200)
	})
	request("DELETE", "/api/session", "", admin, 200)
	for _, account := range []struct {
		username string
		admin    bool
	}{{"admin", true}, {"operator-test", false}} {
		body := `{"username":"` + account.username + `","password":"` + account.username + `"}`
		login := request("POST", "/api/session", body, nil, 200)
		cookies := login.Result().Cookies()
		if len(cookies) != 1 || !cookies[0].HttpOnly || !cookies[0].Secure {
			t.Fatalf("login did not set a secure session cookie: %v", cookies)
		}
		checkIdentity(request("GET", "/api/session", "", cookies[0], 200), identity{Authenticated: true, Username: account.username, IsAdmin: account.admin})
		request("DELETE", "/api/session", "", cookies[0], 200)
		checkIdentity(request("GET", "/api/session", "", cookies[0], 200), identity{})
	}
}
