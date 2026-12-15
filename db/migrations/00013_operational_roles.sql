-- +goose Up
-- Mixed responsibility defaults to support until the administrator opts in for the whole role.
CREATE TABLE user_roles (
	username text REFERENCES app_users ON DELETE CASCADE,
	role_code text CHECK (role_code IN ('rds', 'urs', 'customs')),
	is_responsible boolean NOT NULL DEFAULT false,
	PRIMARY KEY (username, role_code)
);

CREATE TABLE user_urs_sites (
	username text NOT NULL,
	role_code text NOT NULL DEFAULT 'urs' CHECK (role_code = 'urs'),
	site_id text REFERENCES rds_sites,
	PRIMARY KEY (username, site_id),
	FOREIGN KEY (username, role_code) REFERENCES user_roles ON DELETE CASCADE
);

INSERT INTO user_roles
SELECT username, role_code, bool_and(is_responsible)
FROM user_site_roles
GROUP BY username, role_code;

INSERT INTO user_urs_sites (username, site_id)
SELECT username, site_id FROM user_site_roles WHERE role_code = 'urs';

CREATE VIEW user_role_settings AS
SELECT r.*, ARRAY(
	SELECT site_id FROM user_urs_sites s WHERE s.username = r.username AND r.role_code = 'urs' ORDER BY site_id
) AS sites
FROM user_roles r;

CREATE TABLE template_roles (
	template_id integer REFERENCES permission_templates ON DELETE CASCADE,
	role_code text CHECK (role_code IN ('rds', 'urs', 'customs')),
	is_responsible boolean NOT NULL DEFAULT false,
	PRIMARY KEY (template_id, role_code)
);

CREATE TABLE template_urs_sites (
	template_id integer NOT NULL,
	role_code text NOT NULL DEFAULT 'urs' CHECK (role_code = 'urs'),
	site_id text REFERENCES rds_sites,
	PRIMARY KEY (template_id, site_id),
	FOREIGN KEY (template_id, role_code) REFERENCES template_roles ON DELETE CASCADE
);

INSERT INTO template_roles
SELECT template_id, role_code, bool_and(is_responsible)
FROM template_site_roles
GROUP BY template_id, role_code;

INSERT INTO template_urs_sites (template_id, site_id)
SELECT template_id, site_id FROM template_site_roles WHERE role_code = 'urs';

CREATE VIEW template_role_settings AS
SELECT r.*, ARRAY(
	SELECT site_id FROM template_urs_sites s WHERE s.template_id = r.template_id AND r.role_code = 'urs' ORDER BY site_id
) AS sites
FROM template_roles r;

UPDATE app_users SET permission_version = permission_version + 1
WHERE EXISTS (SELECT FROM user_roles r WHERE r.username = app_users.username);
UPDATE permission_templates SET version = version + 1;

DROP VIEW rds_access;
DROP VIEW document_permissions;
DROP VIEW rds_draft_access;
DROP TABLE user_site_roles;
DROP TABLE template_site_roles;

CREATE VIEW document_permissions AS
WITH scope AS (
	SELECT r.username, s.id AS site_id, r.role_code, r.is_responsible
	FROM user_roles r CROSS JOIN rds_sites s WHERE r.role_code IN ('rds', 'customs')
	UNION ALL
	SELECT r.username, s.site_id, r.role_code, r.is_responsible
	FROM user_roles r JOIN user_urs_sites s USING (username, role_code)
)
SELECT username, site_id, role_code, resource, is_responsible,
	writable AS can_create, writable AS can_edit,
	resource = 'rds' AND role_code = 'rds' AS can_submit,
	resource = 'rds' AND role_code = 'urs' AS can_pack,
	resource = 'rds' AND role_code = 'urs' AS can_consolidate
FROM scope
JOIN (VALUES
	('rds', 'rds', true),
	('urs', 'rds', false),
	('urs', 'cmr', true),
	('urs', 'ddc', true),
	('urs', 'stock', true),
	('urs', 'im', false),
	('urs', 'ex', false),
	('customs', 'rds', false),
	('customs', 'cmr', false),
	('customs', 'ddc', false),
	('customs', 'stock', false),
	('customs', 'im', true),
	('customs', 'ex', true)
) AS matrix(role_code, resource, writable) USING (role_code);

CREATE VIEW rds_access AS
SELECT username, site_id,
	bool_or(can_create) AS can_create,
	bool_or(can_edit) AS can_edit,
	bool_or(can_pack) AS can_pack,
	bool_or(can_submit) AS can_submit,
	bool_or(can_consolidate) AS can_consolidate,
	bool_or(role_code = 'urs' AND is_responsible) AS urs_responsible,
	bool_or(role_code = 'rds' AND is_responsible) AS responsible
FROM document_permissions
WHERE resource = 'rds'
GROUP BY username, site_id;

-- A role grants a capability. A particular request must also be in the right state.
CREATE VIEW rds_workflow_permissions AS
SELECT a.username, d.id AS draft_id,
	a.can_submit AND d.status = 'Bozza' AS can_submit,
	a.can_consolidate AND d.status = 'Autorizzata' AS can_consolidate,
	a.urs_responsible AND d.status = 'Autorizzata' AS consolidation_on_desk
FROM rds_drafts d JOIN rds_access a USING (site_id);

-- +goose Down
DROP VIEW rds_workflow_permissions;
DROP VIEW rds_access;
DROP VIEW document_permissions;

CREATE TABLE user_site_roles (
	username text REFERENCES app_users ON DELETE CASCADE,
	site_id text REFERENCES rds_sites,
	can_create boolean NOT NULL DEFAULT false,
	can_edit boolean NOT NULL DEFAULT false,
	role_code text NOT NULL DEFAULT 'rds' CHECK (role_code IN ('rds', 'urs', 'customs')),
	is_responsible boolean NOT NULL DEFAULT false,
	PRIMARY KEY (username, site_id, role_code),
	CHECK (role_code = 'rds' OR NOT can_create)
);

CREATE TABLE template_site_roles (
	template_id integer REFERENCES permission_templates ON DELETE CASCADE,
	site_id text REFERENCES rds_sites,
	role_code text CHECK (role_code IN ('rds', 'urs', 'customs')),
	can_create boolean NOT NULL DEFAULT false,
	can_edit boolean NOT NULL DEFAULT false,
	is_responsible boolean NOT NULL DEFAULT false,
	PRIMARY KEY (template_id, site_id, role_code),
	CHECK (role_code = 'rds' OR NOT can_create)
);

INSERT INTO user_site_roles (username, site_id, role_code, can_create, can_edit, is_responsible)
SELECT username, s.id, role_code, role_code = 'rds', true, is_responsible
FROM user_role_settings r JOIN rds_sites s ON r.role_code <> 'urs' OR s.id = ANY (r.sites);

DROP VIEW user_role_settings;
DROP TABLE user_urs_sites;
DROP TABLE user_roles;

INSERT INTO template_site_roles (template_id, site_id, role_code, can_create, can_edit, is_responsible)
SELECT template_id, s.id, role_code, role_code = 'rds', true, is_responsible
FROM template_role_settings r JOIN rds_sites s ON r.role_code <> 'urs' OR s.id = ANY (r.sites);

DROP VIEW template_role_settings;
DROP TABLE template_urs_sites;
DROP TABLE template_roles;

CREATE INDEX responsible_by_site_role ON user_site_roles (site_id, role_code, username) WHERE is_responsible;

-- Preserve the existing four-column interface for RdS grants and fixtures.
CREATE VIEW rds_draft_access AS
SELECT username, site_id, can_create, can_edit
FROM user_site_roles
WHERE role_code = 'rds'
WITH LOCAL CHECK OPTION;

-- One row per authorized resource. Keep responsibility on the granting role.
CREATE VIEW document_permissions AS
SELECT username, site_id, role_code, resource, is_responsible,
	CASE WHEN resource = 'rds' THEN role_code = 'rds' AND can_create
		ELSE writable AND can_edit END AS can_create,
	writable AND can_edit AS can_edit,
	resource = 'rds' AND role_code = 'urs' AND can_edit AS can_pack,
	resource = 'rds' AND role_code = 'urs' AND can_edit AS can_consolidate
FROM user_site_roles
JOIN (VALUES
	('rds', 'rds', true),
	('urs', 'rds', false),
	('urs', 'cmr', true),
	('urs', 'ddc', true),
	('urs', 'stock', true),
	('urs', 'im', false),
	('urs', 'ex', false),
	('customs', 'rds', false),
	('customs', 'cmr', false),
	('customs', 'ddc', false),
	('customs', 'stock', false),
	('customs', 'im', true),
	('customs', 'ex', true)
) AS matrix(role_code, resource, writable) USING (role_code);

CREATE VIEW rds_access AS
SELECT username, site_id,
	bool_or(can_create) AS can_create,
	bool_or(can_edit) AS can_edit,
	bool_or(can_pack) AS can_pack,
	bool_or(role_code = 'rds' AND is_responsible) AS responsible
FROM document_permissions
WHERE resource = 'rds'
GROUP BY username, site_id;
