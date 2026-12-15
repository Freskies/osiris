package main

import (
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"io"
	"mime"
	"net/http"
	"strings"
	"unicode/utf8"
)

func (a auth) requireAdmin(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, err := a.currentIdentity(r)
		switch {
		case err != nil:
			http.Error(w, "Session unavailable", http.StatusServiceUnavailable)
		case !user.Authenticated:
			http.Error(w, "Sign in required", http.StatusUnauthorized)
		case !user.IsAdmin:
			http.Error(w, "Admin required", http.StatusForbidden)
		default:
			next(w, r)
		}
	}
}

type account struct {
	Username string   `json:"username"`
	IsAdmin  bool     `json:"isAdmin"`
	Roles    []string `json:"roles"`
	Sites    string   `json:"sites"`
}

func (a auth) listUsers(w http.ResponseWriter, r *http.Request) {
	users, err := listRows(r, a.db, `
		SELECT u.username, u.is_admin,
			array_to_json(ARRAY(SELECT role_code FROM user_roles WHERE username=u.username ORDER BY role_code)),
			COALESCE((SELECT string_agg(name, ', ' ORDER BY name) FROM rds_sites s
				WHERE EXISTS (SELECT FROM user_urs_sites a WHERE a.username=u.username AND a.site_id=s.id)), '')
		FROM app_users u ORDER BY u.username
	`, func(rows *sql.Rows, user *account) error {
		var roles []byte
		if err := rows.Scan(&user.Username, &user.IsAdmin, &roles, &user.Sites); err != nil {
			return err
		}
		return json.Unmarshal(roles, &user.Roles)
	})
	if err != nil {
		http.Error(w, "Users unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(w, http.StatusOK, users)
}

func listRows[T any](r *http.Request, db *sql.DB, query string, scan func(*sql.Rows, *T) error) ([]T, error) {
	rows, err := db.QueryContext(r.Context(), query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]T, 0)
	for rows.Next() {
		var item T
		if err := scan(rows, &item); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func readManagementJSON(w http.ResponseWriter, r *http.Request, payload any) bool {
	mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if mediaType != "application/json" {
		http.Error(w, "Expected JSON", http.StatusUnsupportedMediaType)
		return false
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(payload); err != nil {
		http.Error(w, "Invalid request", http.StatusBadRequest)
		return false
	}
	return true
}

func strictInput(w http.ResponseWriter, r *http.Request, payload any) bool {
	media, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
	decoder.DisallowUnknownFields()
	if media != "application/json" || decoder.Decode(payload) != nil || decoder.Decode(new(any)) != io.EOF {
		problem(w, 400, "invalid", "Configurazione non valida.")
		return false
	}
	return true
}

// Recheck the actor under a row lock so a concurrent revocation cannot authorize a later write.
func (a auth) adminWrite(w http.ResponseWriter, r *http.Request) (*sql.Tx, string) {
	actor, err := a.currentIdentity(r)
	if err != nil || !actor.IsAdmin {
		http.Error(w, "Admin required", 403)
		return nil, ""
	}
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		http.Error(w, "Database unavailable", 503)
		return nil, ""
	}
	var admin bool
	err = tx.QueryRowContext(r.Context(), "SELECT is_admin FROM app_users WHERE username=$1 FOR SHARE", actor.Username).Scan(&admin)
	if err != nil || !admin {
		tx.Rollback()
		http.Error(w, "Admin required", 403)
		return nil, ""
	}
	return tx, actor.Username
}

func (a auth) createUser(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Username string `json:"username"`
		Password string `json:"password"`
		IsAdmin  bool   `json:"isAdmin"`
	}
	if !strictInput(w, r, &input) {
		return
	}
	input.Username = strings.TrimSpace(input.Username)
	if input.Username == "" || len(input.Username) > 128 || strings.ContainsRune(input.Username, 0) ||
		utf8.RuneCountInString(input.Password) < 8 || len(input.Password) > 1024 {
		http.Error(w, "Invalid user data", http.StatusBadRequest)
		return
	}
	select {
	case a.hashes <- struct{}{}:
		defer func() { <-a.hashes }()
	default:
		http.Error(w, "Too many requests", http.StatusTooManyRequests)
		return
	}

	salt := make([]byte, 16)
	_, _ = rand.Read(salt)
	hash := passwordHash(input.Password, salt)
	ctx := r.Context()
	tx, actor := a.adminWrite(w, r)
	if tx == nil {
		return
	}
	defer tx.Rollback()
	unavailable := func() { http.Error(w, "User creation unavailable", 503) }
	result, err := tx.ExecContext(ctx, `INSERT INTO app_users(username,password_salt,password_hash,is_admin)
		VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`, input.Username, salt, hash, input.IsAdmin)
	if err != nil {
		unavailable()
		return
	}
	if n, _ := result.RowsAffected(); n == 0 {
		http.Error(w, "Username already exists", 409)
		return
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO permission_audit(username,actor,version,before_roles,after_roles,after_admin)
		SELECT username,$2,permission_version,'[]','[]',is_admin FROM app_users WHERE username=$1`, input.Username, actor)
	if err != nil || tx.Commit() != nil {
		unavailable()
		return
	}
	writeJSON(w, 201, map[string]string{"username": input.Username})
}
