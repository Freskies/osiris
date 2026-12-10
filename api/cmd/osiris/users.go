package main

import (
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"mime"
	"net/http"
	"strings"
	"unicode/utf8"
)

type userGroup struct {
	ID      int    `json:"id"`
	Name    string `json:"name"`
	IsAdmin bool   `json:"isAdmin"`
}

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

func (a auth) listGroups(w http.ResponseWriter, r *http.Request) {
	groups, err := listRows(r, a.db, "SELECT id, name, is_admin FROM user_groups ORDER BY name",
		func(rows *sql.Rows, group *userGroup) error {
			return rows.Scan(&group.ID, &group.Name, &group.IsAdmin)
		})
	if err != nil {
		http.Error(w, "Groups unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(w, http.StatusOK, groups)
}

type account struct {
	Username string `json:"username"`
	Groups   string `json:"groups"`
}

func (a auth) listUsers(w http.ResponseWriter, r *http.Request) {
	users, err := listRows(r, a.db, `
		SELECT u.username, COALESCE(string_agg(g.name, ', ' ORDER BY g.name), '')
		FROM app_users u LEFT JOIN user_group_memberships m USING (username)
		LEFT JOIN user_groups g ON g.id = m.group_id
		GROUP BY u.username ORDER BY u.username
	`, func(rows *sql.Rows, user *account) error {
		return rows.Scan(&user.Username, &user.Groups)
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

func (a auth) createGroup(w http.ResponseWriter, r *http.Request) {
	var group userGroup
	if !readManagementJSON(w, r, &group) {
		return
	}
	group.Name = strings.TrimSpace(group.Name)
	if group.Name == "" || utf8.RuneCountInString(group.Name) > 100 || strings.ContainsRune(group.Name, 0) {
		http.Error(w, "Invalid group name", http.StatusBadRequest)
		return
	}
	group.IsAdmin = false
	err := a.db.QueryRowContext(r.Context(), `
		INSERT INTO user_groups (name) VALUES ($1) ON CONFLICT (name) DO NOTHING RETURNING id
	`, group.Name).Scan(&group.ID)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		http.Error(w, "Group already exists", http.StatusConflict)
	case err != nil:
		http.Error(w, "Group creation unavailable", http.StatusServiceUnavailable)
	default:
		writeJSON(w, http.StatusCreated, group)
	}
}

func (a auth) createUser(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Username string `json:"username"`
		Password string `json:"password"`
		GroupIDs []int  `json:"groupIds"`
	}
	if !readManagementJSON(w, r, &input) {
		return
	}
	input.Username = strings.TrimSpace(input.Username)
	if input.Username == "" || len(input.Username) > 128 || strings.ContainsRune(input.Username, 0) ||
		utf8.RuneCountInString(input.Password) < 8 || len(input.Password) > 1024 || len(input.GroupIDs) == 0 {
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
	var validGroups, created bool
	err := a.db.QueryRowContext(r.Context(), `
		WITH requested AS (
			SELECT DISTINCT unnest($4::integer[]) AS id
		), selected AS (
			SELECT g.id, g.is_admin FROM user_groups g JOIN requested USING (id)
		), validation AS (
			SELECT count(*) = (SELECT count(*) FROM requested) AS valid,
				COALESCE(bool_or(is_admin), false) AS is_admin FROM selected
		), inserted AS (
			INSERT INTO app_users (username, password_salt, password_hash, is_admin)
			SELECT $1, $2, $3, is_admin FROM validation WHERE valid
			ON CONFLICT (username) DO NOTHING RETURNING username
		), memberships AS (
			INSERT INTO user_group_memberships (username, group_id)
			SELECT inserted.username, selected.id FROM inserted CROSS JOIN selected
		)
		SELECT valid, EXISTS (SELECT 1 FROM inserted) FROM validation
	`, input.Username, salt, hash, input.GroupIDs).Scan(&validGroups, &created)
	switch {
	case err != nil:
		http.Error(w, "User creation unavailable", http.StatusServiceUnavailable)
	case !validGroups:
		http.Error(w, "Unknown group", http.StatusBadRequest)
	case !created:
		http.Error(w, "Username already exists", http.StatusConflict)
	default:
		writeJSON(w, http.StatusCreated, map[string]string{"username": input.Username})
	}
}
