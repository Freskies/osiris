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
	admin := request("POST", "/api/session", `{"username":"admin","password":"admin"}`, nil, 200).Result().Cookies()[0]
	defer db.Exec("DELETE FROM app_users WHERE username = 'created-test'")
	request("GET", "/api/permission-templates", "", admin, 404)
	const payload = `{"username":"created-test","password":"test-password"}`
	request("POST", "/api/users", `{"username":"created-test","password":"test-password","groupIds":[0]}`, admin, 400)
	t.Run("administrator flag", func(t *testing.T) {
		defer db.Exec("DELETE FROM app_users WHERE username='copy-test'")
		request("POST", "/api/users", `{"username":"copy-test","password":"test-password"}`, admin, 201)
		const path = "/api/users/permissions?username=copy-test"
		var user struct {
			IsAdmin bool
			Roles   []roleGrant
		}
		if err := json.Unmarshal(request("GET", path, "", admin, 200).Body.Bytes(), &user); err != nil || user.IsAdmin || len(user.Roles) != 0 {
			t.Fatal(user, err)
		}
		cookie := request("POST", "/api/session", `{"username":"copy-test","password":"test-password"}`, nil, 200).Result().Cookies()[0]
		request("GET", "/api/users", "", cookie, 403)
		request("PUT", path, `{"version":1,"isAdmin":true,"roles":[]}`, admin, 200)
		request("GET", "/api/users", "", cookie, 200)
		request("PUT", path, `{"version":2,"isAdmin":false,"roles":[]}`, admin, 200)
		request("GET", "/api/users", "", cookie, 403)
	})
	request("POST", "/api/users", string(payload), admin, 201)
	request("POST", "/api/users", string(payload), admin, 409)
	request("GET", "/api/users", "", admin, 200)
	operator := request("POST", "/api/session", `{"username":"created-test","password":"test-password"}`, nil, 200).Result().Cookies()[0]
	checkIdentity(request("GET", "/api/session", "", operator, 200), identity{Authenticated: true, Username: "created-test"})
	request("POST", "/api/users", string(payload), operator, 403)
	request("GET", "/api/users", "", operator, 403)
	t.Run("material cursors and linked options", func(t *testing.T) {
		if _, err := db.Exec(`INSERT INTO materials(code,description,status,source_unit)
			SELECT 'CUR'||lpad(i::text,3,'0'),'Valve 5%_X','Open','PZ' FROM generate_series(1,105) i`); err != nil {
			t.Fatal(err)
		}
		defer db.Exec(`DELETE FROM materials WHERE code IN
			(SELECT 'CUR'||lpad(i::text,3,'0') FROM generate_series(1,105) i)`)
		const base = "/api/tables/materials/query?paging=cursor&q=CUR"
		check := func(path, filters string, count int) string {
			t.Helper()
			response := request("POST", base+path, filters, admin, 200)
			var result struct {
				Items      []struct{ Code string }
				Options    []string
				NextCursor string
				HasMore    bool
				Total      *int
			}
			if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil || len(result.Items)+len(result.Options) != count {
				t.Fatal(response.Body.String())
			}
			if strings.Contains(path, "&after=") && result.Total != nil {
				t.Fatal("repeated count")
			}
			if result.HasMore {
				return result.Options[len(result.Options)-1]
			}
			return result.NextCursor
		}
		if check("", "{}", 25) != "CUR025" {
			t.Fatal("cursor")
		}
		check("&after=CUR100", "{}", 5)
		const options = "&distinct=code&optionLimit=100"
		if check(options, `{"status":["Open"]}`, 100) != "CUR100" {
			t.Fatal("options cursor")
		}
		check(options+"&optionAfter=CUR100", "{}", 5)
		check(options+"&optionQuery=99", "{}", 1)
		check(options, `{"status":[]}`, 0)
		check("", `{"code":{"contains":"CUR10","exclude":["CUR102"],"include":["CUR001"]}}`, 6)
		check("", `{"status":{"exclude":["Open"]}}`, 0)
		request("POST", base, "{}", operator, 403)
		for _, term := range []string{"5%25_X", "X+Open+PZ", "5%25_Y"} {
			res := request("GET", "/api/tables/materials?q="+term, "", admin, 200)
			if strings.Contains(res.Body.String(), "CUR001") != (term != "5%25_Y") {
				t.Fatal(term, res.Body.String())
			}
		}
	})
	t.Run("catalog search and export", func(t *testing.T) {
		testCatalogSearch(t, db, handler, admin)
		request("POST", "/api/tables/parties/export", "{}", operator, 403)
		request("POST", "/api/tables/parties/export", "{}", nil, 401)
		request("POST", "/api/tables/parties/export", `{"filters":{},"columns":[{"key":"id","label":"ID"}]}`, admin, 400)
	})
	t.Run("admin tables", func(t *testing.T) {
		for _, method := range []string{"GET", "POST", "PUT"} {
			request(method, "/api/tables/parties", "{}", operator, 403)
		}
		if _, err := db.Exec(`INSERT INTO rds_sites(id,name) VALUES ('visible-test','Visible'),('hidden-test','Hidden');
			INSERT INTO user_roles VALUES ('admin','urs',false);
			INSERT INTO user_urs_sites(username,site_id) VALUES ('admin','visible-test')`); err != nil {
			t.Fatal(err)
		}
		defer db.Exec(`DELETE FROM user_roles WHERE username='admin' AND role_code='urs';
			DELETE FROM rds_sites WHERE id IN ('visible-test','hidden-test');
			DELETE FROM parties WHERE code='demo-test-112';
			DELETE FROM reference_entries WHERE code='demo-test-112'`)
		sites := request("GET", "/api/tables/sites", "", admin, 200).Body.String()
		csvSites := request("POST", "/api/tables/sites/export?q=test", `{"filters":{},"columns":[{"key":"code","label":"Codice"}]}`, admin, 200)
		if csvSites.Body.String() != "\uFEFF\"Codice\"\r\n\"visible-test\"" {
			t.Fatal(csvSites.Body.String())
		}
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
		const exportBody = `{"filters":{},"columns":[{"key":"code","label":"Codice"}]}`
		for _, direction := range []string{"Export", "Import"} {
			file := request("POST", "/api/tables/intrastat/export?q=fittizio&direction="+direction, exportBody, admin, 200)
			if strings.Contains(file.Body.String(), "demo-test-112") != (direction == "Export") {
				t.Fatal(file.Body.String())
			}
		}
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
			INSERT INTO user_roles VALUES ('created-test','rds',false)`); err != nil {
			t.Fatal(err)
		}
		defer func() {
			_, _ = db.Exec(`DELETE FROM rds_drafts WHERE site_id='test-site';
				DELETE FROM user_roles WHERE username='created-test';
				DELETE FROM rds_sites WHERE id='test-site'`)
		}()
		request("GET", "/api/rds", "", nil, 401)
		request("GET", "/api/desk", "", nil, 401)
		request("GET", "/api/rds/catalogs", "", nil, 401)
		request("GET", "/api/rds/catalogs", "", admin, 404)
		request("POST", "/api/rds/query?offset=0", "{}", nil, 401)
		t.Run("desk and paged search", func(t *testing.T) {
			const endpoint = "/api/rds/query?offset="
			for i := 0; i < 26; i++ {
				request("POST", "/api/rds", `{"siteId":"test-site","reason":"C/TO VENDITA","recipient":"Page Test","delivery":"2026-12-10","lines":[{"code":"A","materialType":"B","quantity":"2"}]}`, operator, 201)
			}
			check := func(method, path, body string, count, total int) string {
				t.Helper()
				res := request(method, path, body, operator, 200)
				var result struct {
					Items []struct{ ID string }
					Total int
				}
				if err := json.Unmarshal(res.Body.Bytes(), &result); err != nil || len(result.Items) != count || result.Total != total {
					t.Fatalf("%s: %s", path, res.Body.String())
				}
				if count == 0 {
					return ""
				}
				return result.Items[0].ID
			}
			check("GET", "/api/desk", "", 0, 0)
			if _, err := db.Exec("UPDATE user_roles SET is_responsible=true WHERE username='created-test'"); err != nil {
				t.Fatal(err)
			}
			check("GET", "/api/desk", "", 26, 0)
			info := request("GET", "/api/rds", "", operator, 200)
			var directory struct {
				DeskCount int
				Items     json.RawMessage
			}
			if json.Unmarshal(info.Body.Bytes(), &directory) != nil || directory.DeskCount != 26 || directory.Items != nil {
				t.Fatal("unexpected directory")
			}
			const filters = `{"materials":{"kind":"number","min":"0,5","max":"1"},"delivery":{"kind":"date","max":"2026-12-10"},"site":["Test"]}`
			first := check("POST", endpoint+"0&q=page", filters, 25, 26)
			var block struct{ NextCursor string }
			res := request("POST", endpoint+"0&q=page&paging=cursor", filters, operator, 200)
			if json.Unmarshal(res.Body.Bytes(), &block) != nil || block.NextCursor == "" {
				t.Fatal(res.Body.String())
			}
			check("POST", endpoint+"0&q=page&paging=cursor&after="+block.NextCursor, filters, 1, 0)
			request("POST", endpoint+"0&paging=cursor&after=invalid", "{}", operator, 400)
			last := check("POST", endpoint+"25&q=page", filters, 1, 26)
			if first == last || last == "" {
				t.Fatal("duplicate page")
			}
			check("POST", endpoint+"0&q="+last, "{}", 1, 1)
			check("POST", endpoint+"0", `{"requester":[]}`, 0, 0)
			options := request("POST", endpoint+"0&distinct=requester", filters, operator, 200)
			if !strings.Contains(options.Body.String(), "created-test") {
				t.Fatal(options.Body.String())
			}
			request("POST", endpoint+"-1", "{}", operator, 400)
			request("POST", endpoint+"0&distinct=body", "{}", operator, 400)
			request("POST", endpoint+"0", `{"materials":{"kind":"number","min":"bad"}}`, operator, 400)
		})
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
		for _, q := range []string{"officina", "t9876", "of", "officina+demo"} {
			res := request("GET", "/api/rds/parties?q="+q, "", operator, 200)
			if !strings.Contains(res.Body.String(), "Officina Demo") {
				t.Fatal("party missing")
			}
		}
		defer db.Exec(`DELETE FROM trade_licenses WHERE code='catalog-test';
			DELETE FROM export_notes WHERE code='catalog-test';
			DELETE FROM reference_entries WHERE code='catalog-test';
			DELETE FROM material_units WHERE code='catalog-test';
			DELETE FROM party_addresses WHERE party_id='test-party';
			DELETE FROM project_cig_cup WHERE project_id IN (SELECT id FROM projects WHERE code='catalog-test');
			DELETE FROM projects WHERE code='catalog-test';
			DELETE FROM programs WHERE code='catalog-test';
			DELETE FROM cost_centers WHERE code='catalog-test'`)
		type menuSnapshot struct {
			Version, Accounting, Parties string
			Catalogs, Units              json.RawMessage
		}
		readMenus := func(version string) menuSnapshot {
			t.Helper()
			res := request("GET", "/api/rds/catalogs?version="+version, "", operator, 200)
			var snapshot menuSnapshot
			if err := json.Unmarshal(res.Body.Bytes(), &snapshot); err != nil || snapshot.Version == "" {
				t.Fatal(res.Body.String())
			}
			return snapshot
		}
		initial := readMenus("")
		if len(initial.Catalogs) == 0 || len(initial.Units) == 0 {
			t.Fatal("missing initial catalogs")
		}
		for _, kind := range []string{"causes", "porto", "licenses", "export_notes", "packaging", "kinds", "choices", "incoterms", "currencies", "units", "programs", "projects", "cost_centers"} {
			path := "/api/tables/" + kind
			request("GET", path, "", operator, 403)
			body := `{"code":"catalog-test","name":"Prova"}`
			if kind == "export_notes" {
				body = `{"code":"catalog-test","name":"Prova","template":"Testo esempio"}`
			}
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
		changed := readMenus(initial.Version)
		if changed.Version == initial.Version || changed.Accounting == initial.Accounting || changed.Parties == initial.Parties {
			t.Fatal("administrator changes did not advance versions")
		}
		options := string(changed.Catalogs) + string(changed.Units)
		for _, value := range []string{"Modifica-causes", "Modifica-porto", "Modifica-licenses", "Modifica-export_notes", "Testo esempio", "Modifica-packaging", "Modifica-kinds", "Modifica-choices", "Modifica-incoterms", "Modifica-currencies", "Modifica-units", "Franco Vettore", "C/TO CALIBRAZIONE", "Italia"} {
			if !strings.Contains(options, value) {
				t.Fatalf("missing %s", value)
			}
		}
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"Modifica-causes","license":"missing"}`, operator, 422)
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"Modifica-causes","exportNote":"missing"}`, operator, 422)
		savedTrade := request("POST", "/api/rds", `{"siteId":"test-site","reason":"Modifica-causes","porto":"catalog-test","kind":"catalog-test",
			"license":"catalog-test","pecpCecc":"P1","exportNote":"catalog-test","exportText":"Personalizzata"}`, operator, 201)
		var createdTrade struct{ ID string }
		if err := json.Unmarshal(savedTrade.Body.Bytes(), &createdTrade); err != nil || createdTrade.ID == "" {
			t.Fatal(savedTrade.Body.String())
		}
		reopened := request("GET", "/api/rds/"+createdTrade.ID, "", operator, 200)
		var trade struct{ License, PecpCecc, ExportNote, ExportText string }
		if err := json.Unmarshal(reopened.Body.Bytes(), &trade); err != nil || trade.License != "catalog-test" ||
			trade.ExportNote != "catalog-test" || trade.PecpCecc != "P1" || trade.ExportText != "Personalizzata" {
			t.Fatal(reopened.Body.String())
		}
		unchanged := readMenus(changed.Version)
		if unchanged.Version != changed.Version || unchanged.Units != nil || unchanged.Catalogs != nil {
			t.Fatal("saving a draft reloaded menus")
		}
		directoryResponse := request("GET", "/api/rds", "", operator, 200).Body.String()
		if strings.Contains(directoryResponse, `"catalogs"`) || strings.Contains(directoryResponse, `"units"`) {
			t.Fatal("directory still contains menu data")
		}
		if _, err := db.Exec(`INSERT INTO materials(code,description,unit,source_unit) VALUES ('test-sap','Test ricambio','kg','KG');
			INSERT INTO customs_codes(code,description,obsolete) VALUES ('test-current','Cavi',false),('test-old','Cavi',true)`); err != nil {
			t.Fatal(err)
		}
		defer db.Exec(`DELETE FROM materials WHERE code='test-sap';
			DELETE FROM customs_codes WHERE code IN ('test-current','test-old')`)
		types := string(readMenus(changed.Version).Catalogs)
		if !strings.Contains(types, "test-current") || strings.Contains(types, "test-old") {
			t.Fatal("wrong customs menu")
		}
		var found struct {
			Items []struct{ Code, Description, Unit string }
		}
		search := request("GET", "/api/rds/materials?q=RICAMBIO", "", operator, 200)
		if err := json.Unmarshal(search.Body.Bytes(), &found); err != nil {
			t.Fatal(err)
		}
		if len(found.Items) != 1 || found.Items[0].Code != "test-sap" || found.Items[0].Description != "Test ricambio" || found.Items[0].Unit != "kg" {
			t.Fatal("missing material, description or normalized unit")
		}
		request("GET", "/api/rds/materials?q=test", "", admin, 404)
		if strings.Contains(request("GET", "/api/rds/materials?q=ricambio+KG", "", operator, 200).Body.String(), "test-sap") {
			t.Fatal("material picker matched the source unit")
		}
		for _, kind := range []string{"materials", "customs_codes"} {
			request("GET", "/api/tables/"+kind, "", admin, 200)
			request("POST", "/api/tables/"+kind, "{}", admin, 405)
		}
		catalog := request("GET", "/api/rds/accounting", "", operator, 200)
		if !strings.Contains(catalog.Body.String(), "U2") || !strings.Contains(catalog.Body.String(), "TEST-CUP") {
			t.Fatal("missing CUP")
		}
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"C/TO VENDITA","project":"test-a","cig":"C1","cup":"U2"}`, operator, 422)
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"C/TO VENDITA","project":"test-a","cig":"C1","cup":"U1","program":"test-q"}`, operator, 201)
		request("GET", "/api/rds/accounting", "", admin, 404)
		const signatureDraft = `{"siteId":"test-site",
			"reason":"C/TO VENDITA",
			"submit":true,
			"openingDate":"2026-01-02",
			"kind":"catalog-test",
			"location":"A",
			"packingDate":"2026-01-03",
			"recipient":"Test",
			"address":"Via A",
			"countryCode":"IT",
			"purchaseOrder":"A",
			"salesContract":"B",
			"rda":"C",
			"incoterms":"FCA",
			"porto":"catalog-test",
			"currency":"EUR",
			"owner":"Test",
			"ownerAttention":"Test",
			"phone":"+390612345678",
			"lines":[{"code":"test-sap",
			"materialType":"test-current",
			"description":"Test",
			"partNumber":"A",
			"serialNumber":"B",
			"lot":"C",
			"originCode":"IT",
			"quantity":"2",
			"unit":"NR",
			"unitWeight":"1",
			"unitValue":"1",
			"program":"test-q",
			"costCenter":"A",
			"dangerous":"No",
			"xray":"Sì"}],`
		t.Run("approver directory", func(t *testing.T) {
			const path = "/api/rds/approvers"
			request("GET", path, "", nil, 401)
			request("GET", path, "", admin, 404)
			if _, err := db.Exec(`INSERT INTO user_roles VALUES ('admin','urs',false);
				INSERT INTO user_urs_sites(username,site_id) VALUES ('admin','test-site')`); err != nil {
				t.Fatal(err)
			}
			defer db.Exec("DELETE FROM user_roles WHERE username='admin' AND role_code='urs'")
			request("GET", path, "", admin, 404)
			for filter, want := range map[string]bool{"": true, "?role=rds": false, "?role=urs": true, "?role=urs&site=torino": false, "?role=urs&site=torino&site=test-site": true} {
				body := request("GET", path+filter, "", operator, 200).Body.String()
				if strings.Contains(body, `"admin"`) != want || strings.Contains(body, "password") {
					t.Fatal(filter, body)
				}
			}
			const draft = signatureDraft + `"approvers":[{"role":"urs","sites":`
			request("POST", "/api/rds", draft+`[]}]}`, operator, 422)
			request("POST", "/api/rds", draft+`["unknown"]}]}`, operator, 422)
			res := request("POST", "/api/rds", draft+`["torino","test-site"]}]}`, operator, 201)
			var row struct{ ID string }
			if err := json.Unmarshal(res.Body.Bytes(), &row); err != nil {
				t.Fatal(err)
			}
			defer db.Exec("DELETE FROM rds_drafts WHERE id=$1", row.ID)
			checkDesk := func(want int) {
				t.Helper()
				list := request("GET", "/api/approvals?firma=scrivania", "", admin, 200)
				directory := request("GET", "/api/rds", "", admin, 200)
				var counts struct{ ApprovalCount int }
				if json.Unmarshal(directory.Body.Bytes(), &counts) != nil || counts.ApprovalCount != want || strings.Count(list.Body.String(), row.ID) != want {
					t.Fatal(counts, list.Body.String())
				}
			}
			checkDesk(0)
			if _, err := db.Exec("INSERT INTO user_urs_sites(username,site_id,is_responsible) VALUES ('admin','torino',true)"); err != nil {
				t.Fatal(err)
			}
			checkDesk(1)
			list := request("GET", "/api/approvals", "", admin, 200)
			if strings.Count(list.Body.String(), row.ID) != 1 {
				t.Fatal(list.Body.String())
			}
			if _, err := db.Exec("DELETE FROM user_urs_sites WHERE username='admin' AND site_id='test-site'"); err != nil {
				t.Fatal(err)
			}
			request("POST", "/api/approvals/"+row.ID, `{"version":1,"position":1,"decision":"approve"}`, admin, 200)
			if !strings.Contains(request("GET", "/api/rds/"+row.ID, "", operator, 200).Body.String(), "Autorizzata") {
				t.Fatal("one signature should authorize all selected sites")
			}
		})
		t.Run("warehouse packing through approval", func(t *testing.T) {
			if _, err := db.Exec(`INSERT INTO user_roles VALUES ('admin','urs',false);
				INSERT INTO user_urs_sites(username,site_id,is_responsible) VALUES ('admin','test-site',true)`); err != nil {
				t.Fatal(err)
			}
			defer db.Exec("DELETE FROM user_roles WHERE username='admin' AND role_code='urs'")
			body := strings.Replace(signatureDraft, `"code":"test-sap"`, `"id":"item","code":"test-sap"`, 1)
			res := request("POST", "/api/rds", body+`"approvers":[{"username":"admin"}]}`, operator, 201)
			var row struct{ ID string }
			if err := json.Unmarshal(res.Body.Bytes(), &row); err != nil {
				t.Fatal(err)
			}
			defer db.Exec("DELETE FROM rds_drafts WHERE id=$1", row.ID)
			path := "/api/rds/" + row.ID
			if !strings.Contains(request("GET", path, "", admin, 200).Body.String(), `"pack"`) {
				t.Fatal("missing warehouse action during approval")
			}
			const partial = `{"siteId":"test-site","version":1,"boxes":[{"id":"one","contents":{"item":"1"}}]}`
			request("PUT", path+"/boxes", strings.Replace(partial, "test-site", "torino", 1), admin, 403)
			request("PUT", path+"/boxes", partial, operator, 403)
			request("PUT", path+"/boxes", `{"consolidate":true,`+partial[1:], admin, 409)
			request("PUT", path+"/boxes", partial, admin, 200)
			request("POST", "/api/approvals/"+row.ID, `{"version":1,"position":1,"decision":"approve"}`, admin, 409)
			request("POST", "/api/approvals/"+row.ID, `{"version":2,"position":1,"decision":"approve"}`, admin, 200)
			const complete = `{"siteId":"test-site","version":3,"consolidate":true,"boxes":[
				{"id":"one","mem":"M1","contents":{"item":"0,3"}},
				{"id":"two","mem":"M2","contents":{"item":"1.7"}}]}`
			request("PUT", path+"/boxes", complete, operator, 403)
			request("PUT", path+"/boxes", strings.Replace(complete, "M2", " ", 1), admin, 422)
			request("PUT", path+"/boxes", strings.Replace(complete, "1.7", "1.6", 1), admin, 422)
			saved := request("PUT", path+"/boxes", complete, admin, 200)
			var final struct {
				Status         string
				Actions        []string
				Boxes          []parcel
				ConsolidatedAt string
			}
			if json.Unmarshal(saved.Body.Bytes(), &final) != nil || final.Status != "Consolidata" || final.ConsolidatedAt == "" ||
				len(final.Actions) != 1 || final.Actions[0] != "read" {
				t.Fatal(saved.Body.String())
			}
			request("PUT", path+"/boxes", complete, admin, 409)
			if strings.Contains(request("GET", "/api/desk", "", admin, 200).Body.String(), row.ID) {
				t.Fatal("consolidated shipment still pending")
			}
			const change = `{"siteId":"test-site","version":4,"boxes":[]}`
			request("PUT", path+"/boxes", change, admin, 409)
			request("PUT", path+"/boxes", strings.Replace(complete, `"version":3`, `"version":4`, 1), admin, 409)
			request("PUT", path, change, operator, 409)
			request("POST", path+"/cancel", change, operator, 409)
			reopened := request("GET", path, "", admin, 200)
			if json.Unmarshal(reopened.Body.Bytes(), &final) != nil || final.Status != "Consolidata" ||
				len(final.Boxes) != 2 || final.Boxes[1].Mem != "M2" {
				t.Fatal(reopened.Body.String())
			}
		})
		t.Run("personal approval in support after warehouse signature", func(t *testing.T) {
			if _, err := db.Exec(`INSERT INTO user_roles VALUES ('admin','rds',false), ('admin','urs',false),
				('admin','customs',false), ('created-test','urs',false);
				INSERT INTO user_urs_sites(username,site_id,is_responsible)
				VALUES ('admin','test-site',false), ('created-test','test-site',true)`); err != nil {
				t.Fatal(err)
			}
			defer db.Exec("DELETE FROM user_roles WHERE username='admin' OR (username='created-test' AND role_code='urs')")
			res := request("POST", "/api/rds", signatureDraft+`"approvers":[{"role":"urs","sites":["test-site"],"sequence":"1"},{"username":"admin","sequence":"2"}]}`, operator, 201)
			var row struct{ ID string }
			if err := json.Unmarshal(res.Body.Bytes(), &row); err != nil {
				t.Fatal(err)
			}
			defer db.Exec("DELETE FROM rds_drafts WHERE id=$1", row.ID)
			path := "/api/approvals/" + row.ID
			checkAdmin := func(position, count int) {
				t.Helper()
				var directory struct{ ApprovalCount int }
				info := request("GET", "/api/rds", "", admin, 200)
				if json.Unmarshal(info.Body.Bytes(), &directory) != nil || directory.ApprovalCount != count {
					t.Fatal(info.Body.String())
				}
				list := request("GET", "/api/approvals?firma=scrivania", "", admin, 200)
				if strings.Count(list.Body.String(), row.ID) != count {
					t.Fatal(list.Body.String())
				}
				mine := request("GET", "/api/approvals?firma=mia", "", admin, 200)
				var result struct {
					Items []struct {
						ID       string
						Position int
					}
				}
				if json.Unmarshal(mine.Body.Bytes(), &result) != nil || len(result.Items) != 1 ||
					result.Items[0].ID != row.ID || result.Items[0].Position != position {
					t.Fatal(mine.Body.String())
				}
			}
			checkAdmin(1, 0)
			request("POST", path, `{"version":1,"position":2,"decision":"approve"}`, admin, 403)
			request("POST", path, `{"version":1,"position":1,"decision":"approve"}`, operator, 200)
			checkAdmin(2, 1)
			request("POST", path, `{"version":2,"position":2,"decision":"approve"}`, admin, 200)
		})
		t.Run("parallel approvals", func(t *testing.T) {
			const draft = signatureDraft
			request("POST", "/api/rds", draft+`"approvers":[]}`, operator, 422)
			request("POST", "/api/rds", draft+`"approvers":[{"username":"unknown-user"}]}`, operator, 422)
			res := request("POST", "/api/rds", draft+`"approvers":[{"username":"admin","sequence":"2"},{"division":"test-site","role":"rds","sequence":"2"},{"username":"created-test","sequence":"7"}]}`, operator, 201)
			var row struct{ ID, Status string }
			if err := json.Unmarshal(res.Body.Bytes(), &row); err != nil || row.Status != "In Firma" {
				t.Fatal(res.Body.String())
			}
			request("PUT", "/api/rds/"+row.ID, `{"siteId":"test-site","version":1,"reason":"Cambio"}`, operator, 409)
			path := "/api/approvals/" + row.ID
			defer db.Exec("DELETE FROM rds_drafts WHERE id=$1", row.ID)
			if list := request("GET", "/api/approvals?firma=scrivania", "", admin, 200); !strings.Contains(list.Body.String(), row.ID) {
				t.Fatal(list.Body.String())
			}
			check := func(cookie *http.Cookie, position int, reversible bool) {
				t.Helper()
				mine := request("GET", "/api/approvals?firma=mia", "", cookie, 200)
				if strings.Contains(mine.Body.String(), row.ID) != (position > 0) {
					t.Fatal(mine.Body.String())
				}
				list := request("GET", "/api/approvals", "", cookie, 200)
				var result struct {
					Items []struct {
						Position int
						CanSign  bool
						Decision string
					}
				}
				if json.Unmarshal(list.Body.Bytes(), &result) != nil {
					t.Fatal(list.Body.String())
				}
				pending, decided := 0, false
				for _, item := range result.Items {
					if !item.CanSign {
						t.Fatal(list.Body.String())
					}
					if item.Decision == "approve" && item.Position == 2 {
						decided = true
					} else if item.Decision == "" {
						pending = item.Position
					}
				}
				want := 0
				if position > 0 {
					want++
				}
				if reversible {
					want++
				}
				if len(result.Items) != want || pending != position || decided != reversible {
					t.Fatal(list.Body.String())
				}
			}
			check(admin, 1, false)
			check(operator, 2, false)
			const first = `{"version":1,"position":1,"decision":"approve"}`
			request("POST", path, first, operator, 403)
			request("POST", path, `{"version":1,"position":2,"decision":"approve"}`, operator, 200)
			request("POST", path, `{"version":1,"position":3,"decision":"approve"}`, operator, 403)
			check(operator, 0, true)
			request("POST", path, first, admin, 409)
			const refreshed = `{"version":2,"position":1,"decision":"approve"}`
			request("POST", path, refreshed, admin, 200)
			request("POST", path, refreshed, admin, 200)
			check(operator, 3, true)
			request("POST", path, `{"version":1,"position":3,"decision":"approve"}`, operator, 409)
			request("POST", path, `{"version":2,"position":3,"decision":"reject","reason":" "}`, operator, 422)
			request("POST", path, `{"version":3,"position":3,"decision":"approve"}`, operator, 200)
			if !strings.Contains(request("GET", "/api/rds/"+row.ID, "", operator, 200).Body.String(), "Autorizzata") {
				t.Fatal("missing final authorization")
			}
			cancel := "/api/rds/" + row.ID + "/cancel"
			request("POST", cancel, `{"siteId":"test-site","version":2}`, operator, 409)
			request("POST", cancel, `{"siteId":"test-site","version":4}`, admin, 403)
			if !strings.Contains(request("POST", cancel, `{"siteId":"test-site","version":4}`, operator, 200).Body.String(), "Annullata") {
				t.Fatal("authorization still active")
			}
			request("POST", path, first, admin, 403)
			request("POST", cancel, `{"siteId":"test-site","version":5}`, operator, 409)
			pending := request("POST", "/api/rds", draft+`"approvers":[{"username":"admin"}]}`, operator, 201)
			if err := json.Unmarshal(pending.Body.Bytes(), &row); err != nil {
				t.Fatal(err)
			}
			defer db.Exec("DELETE FROM rds_drafts WHERE id=$1", row.ID)
			request("POST", "/api/rds/"+row.ID+"/cancel", `{"siteId":"test-site","version":1}`, operator, 200)
			request("POST", "/api/approvals/"+row.ID, first, admin, 403)
			rejected := request("POST", "/api/rds", draft+`"approvers":[{"username":"admin"},{"username":"created-test"}]}`, operator, 201)
			if err := json.Unmarshal(rejected.Body.Bytes(), &row); err != nil {
				t.Fatal(err)
			}
			defer db.Exec("DELETE FROM rds_drafts WHERE id=$1", row.ID)
			path = "/api/approvals/" + row.ID
			request("POST", path, `{"version":1,"position":1,"decision":"reject","reason":"Quantità errata"}`, admin, 200)
			request("POST", path, `{"version":1,"position":2,"decision":"approve"}`, operator, 409)
			request("POST", path, `{"version":2,"position":2,"decision":"approve"}`, operator, 200)
			if !strings.Contains(request("GET", "/api/rds/"+row.ID, "", operator, 200).Body.String(), "Quantità errata") {
				t.Fatal("missing rejection reason")
			}
		})
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"C/TO VENDITA","project":"A","costCenter":"B"}`, operator, 422)
		request("POST", "/api/rds", `{"siteId":"test-site","openingDate":"2026-02-29"}`, operator, 422)
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"C/TO VENDITA","division":"unknown"}`, operator, 422)
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"C/TO VENDITA","approvers":[{"division":"unknown"}]}`, operator, 422)
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"C/TO VENDITA","lines":[{"code":"A","materialType":"B","id":"a","quantity":"3"}],"boxes":[{"contents":{"a":"1"}},{"contents":{"a":"2.1"}}]}`, operator, 422)
		request("POST", "/api/rds", `{"siteId":"test-site","reason":"C/TO VENDITA","lines":[{"code":"A","materialType":"B","quantity":"many"}]}`, operator, 422)
		for _, test := range []struct{ body, path string }{
			{`{"siteId":"test-site","reason":"C/TO VENDITA","lines":[{"code":"A","materialType":"B","id":"one","unit":"invalid"}]}`, "lines.one.unit"},
			{`{"siteId":"test-site","reason":"C/TO VENDITA","boxes":[{"id":"one","tare":"abc"}]}`, "boxes.one.tare"},
			{`{"siteId":"test-site","reason":"C/TO VENDITA","boxes":[{"id":"one","boxType":"UNKNOWN"}]}`, "boxes.one.boxType"},
			{`{"siteId":"test-site"}`, "reason"},
			{`{"siteId":"test-site","reason":"   "}`, "reason"},
			{`{"siteId":"test-site","reason":"Test","porto":"Altro"}`, "porto"},
			{`{"siteId":"test-site","packingDate":"2026-02-31"}`, "packingDate"},
			{`{"siteId":"test-site","reason":"C/TO VENDITA","approvers":[{"division":"unknown"}]}`, "approvers.0.division"},
		} {
			response := request("POST", "/api/rds", test.body, operator, 422)
			var problem struct{ FieldErrors map[string]string }
			if err := json.Unmarshal(response.Body.Bytes(), &problem); err != nil || problem.FieldErrors[test.path] == "" {
				t.Fatal(response.Body.String())
			}
		}
		body := `{"siteId":"test-site","reason":"C/TO VENDITA","lines":[{"code":"A","materialType":"B","quantity":"2.75","createdBy":"forged","updatedAt":"2000-01-01"}]}`
		var directory struct {
			Sites []struct {
				Code       string
				NextByYear map[string]string
			}
		}
		list := request("GET", "/api/rds", "", operator, 200)
		if err := json.Unmarshal(list.Body.Bytes(), &directory); err != nil || len(directory.Sites) < 2 {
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
		for _, candidate := range directory.Sites {
			if candidate.Code == "TEST-SITE" {
				site = candidate
			}
		}
		year := draft.OpeningDate[:4]
		if draft.Number != "RDS"+year+site.Code+site.NextByYear[year] {
			t.Fatal("preview differs from assigned number")
		}
		line := draft.Lines[0]
		if line.Unit != "NR" || line.CreatedBy != "created-test" || line.CreatedAt == "" || line.UpdatedBy != line.CreatedBy || line.UpdatedAt != line.CreatedAt {
			t.Fatal("expected system audit and default unit")
		}
		path := "/api/rds/" + draft.ID
		incomplete := `{"siteId":"test-site","version":1,"reason":"Reso","submit":true,"lines":[{"id":"local"}]}`
		failed := request("PUT", path, incomplete, operator, 422)
		for _, key := range []string{"owner", "lines.local.code", "lines.local.materialType", "lines.local.xray"} {
			if !strings.Contains(failed.Body.String(), key) {
				t.Fatal(failed.Body.String())
			}
		}
		request("GET", path, "", operator, 200)
		request("GET", path, "", admin, 404)
		request("POST", "/api/rds", body, admin, 403)
		if strings.Contains(request("POST", "/api/rds/query?offset=0&q="+draft.ID, "{}", admin, 200).Body.String(), draft.ID) {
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
		if _, err := db.Exec("UPDATE user_roles SET role_code='customs' WHERE username='created-test'"); err != nil {
			t.Fatal(err)
		}
		request("PUT", path, update, operator, 403)
		request("GET", path, "", operator, 200)
	})
	t.Run("site roles and packaging", func(t *testing.T) {
		const endpoint = "/api/users/permissions?username=created-test"
		request("GET", endpoint, "", operator, 403)
		request("PUT", endpoint, "{}", operator, 403)
		request("GET", endpoint, "", admin, 200)
		if _, err := db.Exec("INSERT INTO rds_sites(id,name) VALUES ('role-test','Role test'),('other-test','Other test')"); err != nil {
			t.Fatal(err)
		}
		defer db.Exec(`DELETE FROM rds_drafts WHERE site_id IN ('role-test','other-test');
			DELETE FROM user_roles WHERE username='created-test';
			DELETE FROM rds_sites WHERE id IN ('role-test','other-test')`)
		checkMatrix := func(readable, writable string, consolidate bool) {
			t.Helper()
			var read, write string
			var allowed bool
			err := db.QueryRow(`SELECT string_agg(resource,',' ORDER BY resource),
				coalesce(string_agg(resource,',' ORDER BY resource) FILTER (WHERE can_edit),''),
				bool_or(can_consolidate)
				FROM document_permissions WHERE username='created-test' AND site_id='role-test'`).Scan(&read, &write, &allowed)
			if err != nil || read != readable || write != writable || allowed != consolidate {
				t.Fatalf("unexpected access: %s %s %v (%v)", read, write, allowed, err)
			}
		}
		const initial = `{"version":1,"roles":[{"role":"rds","responsible":true}]}`
		request("PUT", endpoint, initial, admin, 200)
		request("PUT", endpoint, initial, admin, 409)
		checkMatrix("rds", "rds", false)
		request("PUT", endpoint, `{"version":2,"roles":[{"sites":["missing"],"role":"urs"}]}`, admin, 400)
		request("PUT", endpoint, `{"version":2,"roles":[{"role":"admin"}]}`, admin, 400)
		request("PUT", endpoint, `{"version":2,"roles":[{"role":"rds","sites":["role-test"]}]}`, admin, 400)
		request("PUT", endpoint, `{"version":2,"roles":[{"role":"urs","sites":[]}]}`, admin, 400)
		request("PUT", endpoint, `{"version":2,"roles":[{"role":"rds"},{"role":"rds"}]}`, admin, 400)
		other := request("POST", "/api/rds", `{"siteId":"other-test","reason":"C/TO VENDITA","recipient":"Outside"}`, operator, 201)
		var outside struct{ ID string }
		if err := json.Unmarshal(other.Body.Bytes(), &outside); err != nil {
			t.Fatal(err)
		}
		const body = `{"siteId":"role-test","reason":"C/TO VENDITA","recipient":"Original"}`
		const marked = `{"siteId":"role-test","reason":"C/TO VENDITA","boxes":[{"id":"box1","mem":"M1"}]}`
		request("POST", "/api/rds", marked, operator, 403)
		res := request("POST", "/api/rds", body, operator, 201)
		var draft struct{ ID string }
		if err := json.Unmarshal(res.Body.Bytes(), &draft); err != nil {
			t.Fatal(err)
		}
		path := "/api/rds/" + draft.ID
		request("PUT", endpoint, `{"version":2,"roles":[{"sites":["role-test"],"role":"urs","responsibleSites":["other-test"]}]}`, admin, 400)
		request("PUT", endpoint, `{"version":2,"roles":[{"sites":["role-test"],"role":"urs","responsibleSites":["role-test"]}]}`, admin, 200)
		checkMatrix("cmr,ddc,ex,im,rds,stock", "cmr,ddc,stock", true)
		request("GET", "/api/rds/"+outside.ID, "", operator, 404)
		if strings.Contains(request("POST", "/api/rds/query?offset=0", "{}", operator, 200).Body.String(), outside.ID) {
			t.Fatal("outside site visible")
		}
		var submit, consolidate bool
		if err := db.QueryRow("SELECT can_submit,can_consolidate FROM rds_workflow_permissions WHERE username='created-test' AND draft_id=$1", draft.ID).Scan(&submit, &consolidate); err != nil || submit || consolidate {
			t.Fatal("warehouse cannot submit or consolidate a draft", err)
		}
		request("POST", "/api/rds", body, operator, 403)
		const update = `{"siteId":"role-test","version":1,"recipient":"Changed","boxes":[{"id":"box1","mem":"M1","boxType":"PLT"}]}`
		request("PUT", path+"/boxes", strings.Replace(update, "PLT", "UNKNOWN", 1), operator, 422)
		request("PUT", path, update, operator, 403)
		res = request("PUT", path+"/boxes", update, operator, 200)
		if !strings.Contains(res.Body.String(), "Original") || !strings.Contains(res.Body.String(), "box1") || strings.Contains(res.Body.String(), "Changed") {
			t.Fatal(res.Body.String())
		}
		request("PUT", path+"/boxes", update, operator, 409)
		request("PUT", endpoint, `{"version":3,"roles":[{"role":"customs"}]}`, admin, 200)
		checkMatrix("cmr,ddc,ex,im,rds,stock", "ex,im", false)
		request("GET", "/api/rds/"+outside.ID, "", operator, 200)
		request("GET", path, "", operator, 200)
		request("PUT", path+"/boxes", update, operator, 403)
		request("PUT", endpoint, `{"version":4,"roles":[]}`, admin, 200)
		request("GET", path, "", operator, 404)
		request("PUT", endpoint, `{"version":5,"roles":[{"role":"rds"},{"role":"urs","sites":["role-test"],"responsibleSites":["role-test"]},{"role":"customs"}]}`, admin, 200)
		request("POST", "/api/rds", strings.Replace(marked, "role-test", "other-test", 1), operator, 403)
		if _, err := db.Exec("INSERT INTO rds_sites(id,name) VALUES ('future-test','Future')"); err != nil {
			t.Fatal(err)
		}
		defer db.Exec("DELETE FROM rds_sites WHERE id='future-test'")
		for _, site := range []string{"role-test", "other-test", "future-test"} {
			var create, pack, desk, customs bool
			err := db.QueryRow(`SELECT can_create,can_pack,responsible,EXISTS(
				SELECT FROM document_permissions WHERE username=$1 AND site_id=$2 AND resource='im' AND can_edit
			) FROM rds_access WHERE username=$1 AND site_id=$2`, "created-test", site).Scan(&create, &pack, &desk, &customs)
			if err != nil || !create || !customs || desk || pack != (site == "role-test") {
				t.Fatalf("combined roles at %s: %v %v %v %v %v", site, create, pack, desk, customs, err)
			}
		}
		if err := db.QueryRow("SELECT can_submit,can_consolidate FROM rds_workflow_permissions WHERE username='created-test' AND draft_id=$1", draft.ID).Scan(&submit, &consolidate); err != nil || !submit || consolidate {
			t.Fatal("only submission is allowed for a draft", err)
		}
		var ok bool
		if err := db.QueryRow(`SELECT EXISTS(SELECT FROM permission_audit WHERE actor='admin' AND username='created-test' AND version=5 AND after_roles='[]')`).Scan(&ok); err != nil || !ok {
			t.Fatal("missing audit", err)
		}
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
