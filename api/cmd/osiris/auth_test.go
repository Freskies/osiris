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
