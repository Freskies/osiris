-- +goose Up
ALTER TABLE app_users ADD COLUMN permission_version bigint NOT NULL DEFAULT 1;

ALTER TABLE rds_draft_access RENAME TO user_site_roles;
ALTER TABLE user_site_roles
	DROP CONSTRAINT rds_draft_access_pkey,
	ADD COLUMN role_code text NOT NULL DEFAULT 'rds' CHECK (role_code IN ('rds', 'urs', 'customs')),
	ADD COLUMN is_responsible boolean NOT NULL DEFAULT false,
	ADD PRIMARY KEY (username, site_id, role_code),
	ADD CHECK (role_code = 'rds' OR NOT can_create);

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

CREATE TABLE permission_audit (
	id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	username text NOT NULL,
	actor text NOT NULL,
	changed_at timestamptz NOT NULL DEFAULT now(),
	version bigint NOT NULL,
	before_roles jsonb NOT NULL,
	after_roles jsonb NOT NULL
);

-- +goose Down
DROP TABLE permission_audit;
DROP VIEW rds_access;
DROP VIEW document_permissions;
DROP VIEW rds_draft_access;
DELETE FROM user_site_roles WHERE role_code <> 'rds';
ALTER TABLE user_site_roles
	DROP CONSTRAINT user_site_roles_pkey,
	DROP COLUMN role_code,
	DROP COLUMN is_responsible,
	ADD CONSTRAINT rds_draft_access_pkey PRIMARY KEY (username, site_id);
ALTER TABLE user_site_roles RENAME TO rds_draft_access;
ALTER TABLE app_users DROP COLUMN permission_version;
