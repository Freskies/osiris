package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"mime"
	"net/http"
	"path/filepath"
	"time"

	"golang.org/x/crypto/argon2"
)

const sessionLifetime = 8 * time.Hour
const sessionCookie = "osiris_session"

type auth struct {
	db     *sql.DB
	secure bool
	hashes chan struct{}
}

func newHandler(db *sql.DB, webDir string, secure bool) http.Handler {
	mux := http.NewServeMux()
	auth := auth{db: db, secure: secure, hashes: make(chan struct{}, 4)}
	mux.HandleFunc("GET /api/health", health)
	mux.HandleFunc("GET /api/ready", auth.ready)
	mux.HandleFunc("GET /api/session", auth.session)
	mux.HandleFunc("POST /api/session", auth.login)
	mux.HandleFunc("DELETE /api/session", auth.logout)
	for _, method := range []string{"GET", "POST", "PUT"} {
		mux.HandleFunc(method+" /api/tables/{kind}", auth.requireAdmin(auth.tables))
	}
	mux.HandleFunc("POST /api/tables/{kind}/query", auth.requireAdmin(auth.queryTables))
	mux.HandleFunc("POST /api/tables/{kind}/export", auth.requireAdmin(auth.exportTable))
	mux.HandleFunc("GET /api/users/permissions", auth.requireAdmin(auth.permissions))
	mux.HandleFunc("PUT /api/users/permissions", auth.requireAdmin(auth.permissions))
	mux.HandleFunc("POST /api/rds/boxes/fit", auth.drafts)
	mux.HandleFunc("PUT /api/rds/{id}/boxes", auth.drafts)
	mux.HandleFunc("GET /api/users", auth.requireAdmin(auth.listUsers))
	mux.HandleFunc("POST /api/users", auth.requireAdmin(auth.createUser))
	mux.HandleFunc("GET /api/approvals", auth.drafts)
	mux.HandleFunc("GET /api/approvals/{id}", auth.drafts)
	mux.HandleFunc("POST /api/approvals/{id}", auth.drafts)
	for _, route := range []string{"GET /api/ddc", "GET /api/ddc/new/{id}", "POST /api/ddc/new/{id}", "GET /api/ddc/{id}", "PUT /api/ddc/{id}", "POST /api/ddc/cancel/{id}"} {
		mux.HandleFunc(route, auth.dispatch)
	}
	mux.HandleFunc("GET /api/desk", auth.drafts)
	mux.HandleFunc("POST /api/rds/query", auth.drafts)
	mux.HandleFunc("GET /api/rds", auth.drafts)
	mux.HandleFunc("POST /api/rds", auth.drafts)
	mux.HandleFunc("POST /api/rds/{id}/revisions", auth.drafts)
	mux.HandleFunc("POST /api/rds/{id}/cancel", auth.drafts)
	mux.HandleFunc("GET /api/rds/approvers", auth.drafts)
	mux.HandleFunc("GET /api/rds/parties", auth.drafts)
	mux.HandleFunc("GET /api/rds/catalogs", auth.drafts)
	mux.HandleFunc("GET /api/rds/materials", auth.drafts)
	mux.HandleFunc("GET /api/rds/accounting", auth.drafts)
	mux.HandleFunc("GET /api/rds/{id}", auth.drafts)
	mux.HandleFunc("PUT /api/rds/{id}", auth.drafts)
	mux.HandleFunc("/api/", http.NotFound)
	if webDir != "" {
		mux.Handle("GET /assets/", http.FileServer(http.Dir(webDir)))
		mux.HandleFunc("GET /release.json", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			http.ServeFile(w, r, filepath.Join(webDir, "release.json"))
		})
		for _, route := range []string{"GET /{$}", "GET /approvazioni", "GET /admin", "GET /admin/tabelle", "GET /rds", "GET /rds/{id}", "GET /ddc", "GET /ddc/{id}", "GET /ddc/nuova/{id}"} {
			mux.HandleFunc(route, func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Cache-Control", "no-cache")
				http.ServeFile(w, r, filepath.Join(webDir, "index.html"))
			})
		}
	}
	return http.NewCrossOriginProtection().Handler(mux)
}

func health(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (a auth) ready(w http.ResponseWriter, r *http.Request) {
	var schemaReady bool
	err := a.db.QueryRowContext(r.Context(), `
		SELECT to_regclass('app_users') IS NOT NULL AND to_regclass('login_sessions') IS NOT NULL
			AND to_regclass('permission_audit') IS NOT NULL AND to_regclass('user_role_settings') IS NOT NULL
			AND to_regclass('approval_queue') IS NOT NULL AND to_regclass('rds_sites') IS NOT NULL AND to_regclass('rds_access') IS NOT NULL
			AND to_regclass('rds_drafts') IS NOT NULL AND to_regclass('material_units') IS NOT NULL
			AND to_regclass('reference_entries') IS NOT NULL AND to_regclass('phone_regions') IS NOT NULL
	`).Scan(&schemaReady)
	if err != nil || !schemaReady {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "unavailable"})
		return
	}
	health(w, r)
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	if w.Header().Get("Content-Type") == "" {
		w.Header().Set("Content-Type", "application/json")
	}
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

type identity struct {
	Username      string `json:"username,omitempty"`
	ExpiresAt     int64  `json:"expiresAt,omitempty"`
	Authenticated bool   `json:"authenticated"`
	IsAdmin       bool   `json:"isAdmin"`
}

func (a auth) session(w http.ResponseWriter, r *http.Request) {
	user, err := a.currentIdentity(r)
	if err != nil {
		http.Error(w, "Session unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(w, http.StatusOK, user)
}

func (a auth) currentIdentity(r *http.Request) (identity, error) {
	var user identity
	if digest := sessionDigest(r); digest != nil {
		err := a.db.QueryRowContext(r.Context(), `
			SELECT s.username, extract(epoch from s.expires_at)::bigint, u.is_admin
			FROM login_sessions s JOIN app_users u USING (username)
			WHERE s.token_digest = $1 AND s.expires_at > now()
		`, digest).Scan(&user.Username, &user.ExpiresAt, &user.IsAdmin)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return identity{}, err
		}
		user.Authenticated = err == nil
	}
	return user, nil
}

func (a auth) login(w http.ResponseWriter, r *http.Request) {
	mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if mediaType != "application/json" {
		http.Error(w, "Expected JSON", http.StatusUnsupportedMediaType)
		return
	}
	var credentials struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&credentials)
	if err != nil || len(credentials.Username) == 0 || len(credentials.Username) > 128 ||
		len(credentials.Password) == 0 || len(credentials.Password) > 1024 {
		http.Error(w, "Invalid login request", http.StatusBadRequest)
		return
	}
	select {
	case a.hashes <- struct{}{}:
		defer func() { <-a.hashes }()
	default:
		http.Error(w, "Too many login requests", http.StatusTooManyRequests)
		return
	}

	var admin bool
	var salt, expected []byte
	err = a.db.QueryRowContext(r.Context(), `
		SELECT password_salt, password_hash, is_admin FROM app_users u WHERE username = $1
	`, credentials.Username).Scan(&salt, &expected, &admin)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		http.Error(w, "Login unavailable", http.StatusServiceUnavailable)
		return
	}
	if errors.Is(err, sql.ErrNoRows) {
		salt, expected = make([]byte, 16), make([]byte, 32)
	}
	matches := subtle.ConstantTimeCompare(passwordHash(credentials.Password, salt), expected)
	if err != nil || matches != 1 {
		http.Error(w, "Invalid username or password", http.StatusUnauthorized)
		return
	}

	token := make([]byte, 32)
	_, _ = rand.Read(token)
	digest := sha256.Sum256(token)
	expires := time.Now().Add(sessionLifetime)
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		http.Error(w, "Login unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback()
	_, err = tx.ExecContext(r.Context(), "DELETE FROM login_sessions WHERE expires_at <= now() OR token_digest = $1", sessionDigest(r))
	if err == nil {
		_, err = tx.ExecContext(r.Context(), "INSERT INTO login_sessions VALUES ($1, $2, $3)", digest[:], credentials.Username, expires)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		http.Error(w, "Login unavailable", http.StatusServiceUnavailable)
		return
	}
	a.setCookie(w, base64.RawURLEncoding.EncodeToString(token), int(sessionLifetime.Seconds()))
	writeJSON(w, http.StatusOK, identity{Authenticated: true, IsAdmin: admin, Username: credentials.Username, ExpiresAt: expires.Unix()})
}

func (a auth) logout(w http.ResponseWriter, r *http.Request) {
	if digest := sessionDigest(r); digest != nil {
		if _, err := a.db.ExecContext(r.Context(), "DELETE FROM login_sessions WHERE token_digest = $1", digest); err != nil {
			http.Error(w, "Logout unavailable", http.StatusServiceUnavailable)
			return
		}
	}
	a.setCookie(w, "", -1)
	writeJSON(w, http.StatusOK, identity{})
}

func (a auth) setCookie(w http.ResponseWriter, value string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name: sessionCookie, Value: value, Path: "/api", MaxAge: maxAge,
		HttpOnly: true, Secure: a.secure, SameSite: http.SameSiteLaxMode,
	})
}

func sessionDigest(r *http.Request) []byte {
	cookie, err := r.Cookie(sessionCookie)
	if err != nil {
		return nil
	}
	token, err := base64.RawURLEncoding.DecodeString(cookie.Value)
	if err != nil || len(token) != 32 {
		return nil
	}
	digest := sha256.Sum256(token)
	return digest[:]
}

func passwordHash(password string, salt []byte) []byte {
	return argon2.IDKey([]byte(password), salt, 2, 19*1024, 1, 32)
}

func seedAdmin(ctx context.Context, db *sql.DB, password string) error {
	if len(password) == 0 || len(password) > 1024 {
		return errors.New("OSIRIS_ADMIN_PASSWORD must contain 1 to 1024 bytes")
	}
	salt := make([]byte, 16)
	_, _ = rand.Read(salt)
	_, err := db.ExecContext(ctx, `
		INSERT INTO app_users (username, password_salt, password_hash, is_admin)
		VALUES ('admin', $1, $2, true) ON CONFLICT (username) DO NOTHING
	`, salt, passwordHash(password, salt))
	return err
}
