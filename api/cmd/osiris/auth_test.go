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
		if err := json.Unmarshal(response.Body.Bytes(), &got); err != nil || got != want {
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
	checkIdentity(request("GET", "/api/session", "", operator, 200), identity{true, false})
	request("POST", "/api/users", string(payload), operator, 403)
	request("GET", "/api/user-groups", "", operator, 403)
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
		checkIdentity(request("GET", "/api/session", "", cookies[0], 200), identity{true, account.admin})
		request("DELETE", "/api/session", "", cookies[0], 200)
		checkIdentity(request("GET", "/api/session", "", cookies[0], 200), identity{})
	}
}
