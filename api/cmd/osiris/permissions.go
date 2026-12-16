package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
)

type roleGrant struct {
	Role             string   `json:"role"`
	Responsible      bool     `json:"responsible"`
	ResponsibleSites []string `json:"responsibleSites"`
	Sites            []string `json:"sites"`
}

const sitesJSON = `COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name,id)
	FROM rds_sites),'[]')`

const rolesJSON = `COALESCE((SELECT jsonb_agg(jsonb_build_object(
	'role', role_code, 'sites', sites, 'responsible', is_responsible,
	'responsibleSites', ARRAY(SELECT site_id FROM user_urs_sites s
		WHERE s.username=u.username AND s.is_responsible AND user_role_settings.role_code='urs'
		ORDER BY site_id)) ORDER BY role_code)
	FROM user_role_settings WHERE username=u.username), '[]')`

func (a auth) permissions(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	username := r.URL.Query().Get("username")
	unavailable := func() { problem(w, 503, "unavailable", "Permessi non disponibili.") }
	if r.Method == "GET" {
		var result json.RawMessage
		err := a.db.QueryRowContext(ctx, `SELECT jsonb_build_object(
			'isAdmin',is_admin,'version', permission_version, 'roles', `+rolesJSON+`,
			'sites', `+sitesJSON+`)
			FROM app_users u WHERE username=$1`, username).Scan(&result)
		switch {
		case errors.Is(err, sql.ErrNoRows):
			http.NotFound(w, r)
		case err != nil:
			unavailable()
		default:
			writeJSON(w, 200, result)
		}
		return
	}
	var input struct {
		Version int64       `json:"version"`
		IsAdmin *bool       `json:"isAdmin"`
		Roles   []roleGrant `json:"roles"`
	}
	if !strictInput(w, r, &input) {
		return
	}
	if input.Roles == nil || input.Version < 1 {
		problem(w, 400, "invalid", "Configurazione non valida.")
		return
	}
	tx, actor := a.adminWrite(w, r)
	if tx == nil {
		return
	}
	defer tx.Rollback()
	var version int64
	var wasAdmin bool
	err := tx.QueryRowContext(ctx, "SELECT permission_version,is_admin FROM app_users WHERE username=$1 FOR UPDATE", username).Scan(&version, &wasAdmin)
	if errors.Is(err, sql.ErrNoRows) {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		unavailable()
		return
	}
	if version != input.Version {
		problem(w, 409, "version_conflict", "Permessi modificati da un altro amministratore.")
		return
	}
	isAdmin := wasAdmin
	if input.IsAdmin != nil {
		isAdmin = *input.IsAdmin
	}
	if wasAdmin && !isAdmin && actor == username {
		problem(w, 400, "self_demotion", "Chiedi a un altro amministratore di revocare il tuo accesso.")
		return
	}
	var before json.RawMessage
	if err = tx.QueryRowContext(ctx, "SELECT "+rolesJSON+" FROM app_users u WHERE username=$1", username).Scan(&before); err != nil {
		unavailable()
		return
	}
	after, err := json.Marshal(input.Roles)
	if err != nil {
		unavailable()
		return
	}
	if !replaceRoles(w, ctx, tx, username, input.Roles) {
		return
	}
	version++
	if _, err = tx.ExecContext(ctx, "UPDATE app_users SET permission_version=$2,is_admin=$3 WHERE username=$1", username, version, isAdmin); err != nil {
		unavailable()
		return
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO permission_audit(username,actor,version,before_roles,after_roles,before_admin,after_admin)
		VALUES($1,$2,$3,$4,$5,$6,$7)`, username, actor, version, before, after, wasAdmin, isAdmin)
	if err != nil || tx.Commit() != nil {
		unavailable()
		return
	}
	writeJSON(w, 200, map[string]int64{"version": version})
}

// Only the receiving and shipping office has an explicit set of sites.
func replaceRoles(w http.ResponseWriter, ctx context.Context, tx *sql.Tx, username string, grants []roleGrant) bool {
	const remove = "DELETE FROM user_roles WHERE username=$1"
	const add = "INSERT INTO user_roles(username,role_code,is_responsible) VALUES($1,$2,$3)"
	const sites = `INSERT INTO user_urs_sites(username,site_id,is_responsible)
		SELECT $1,id,id=ANY(coalesce($3::text[],'{}')) FROM rds_sites WHERE id=ANY($2::text[])`
	invalid := func() bool { problem(w, 400, "invalid_role", "Verifica ruoli e sedi dell’ufficio."); return false }
	failure := func() bool { problem(w, 503, "unavailable", "Permessi non disponibili."); return false }
	seen := map[string]bool{}
	if _, err := tx.ExecContext(ctx, remove, username); err != nil {
		return failure()
	}
	for _, grant := range grants {
		if seen[grant.Role] {
			return invalid()
		}
		seen[grant.Role] = true
		switch grant.Role {
		case "urs":
			if len(grant.Sites) == 0 || grant.Responsible {
				return invalid()
			}
		case "rds", "customs":
			if len(grant.Sites) != 0 || len(grant.ResponsibleSites) != 0 {
				return invalid()
			}
		default:
			return invalid()
		}
		if _, err := tx.ExecContext(ctx, add, username, grant.Role, grant.Responsible); err != nil {
			return failure()
		}
		if grant.Role == "urs" {
			responsible := make(map[string]bool)
			for _, site := range grant.ResponsibleSites {
				if responsible[site] || !slices.Contains(grant.Sites, site) {
					return invalid()
				}
				responsible[site] = true
			}
			res, err := tx.ExecContext(ctx, sites, username, grant.Sites, grant.ResponsibleSites)
			if err != nil {
				return failure()
			}
			if count, err := res.RowsAffected(); err != nil || count != int64(len(grant.Sites)) {
				return invalid()
			}
		}
	}
	return true
}
