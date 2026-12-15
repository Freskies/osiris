-- +goose Up
-- The old login checked membership, even if the cached flag disagreed.
UPDATE app_users u
SET is_admin = EXISTS (
	SELECT 1
	FROM user_group_memberships m
	JOIN user_groups g ON g.id = m.group_id
	WHERE m.username = u.username AND g.is_admin
);

CREATE TABLE permission_templates (
	id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	name text NOT NULL UNIQUE CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
	version bigint NOT NULL DEFAULT 1,
	updated_by text,
	updated_at timestamptz NOT NULL DEFAULT now()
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

-- Old names are useful starting points. Membership never implied a site grant.
INSERT INTO permission_templates (name)
SELECT name FROM user_groups WHERE NOT is_admin;

ALTER TABLE permission_audit
	ADD COLUMN before_admin boolean,
	ADD COLUMN after_admin boolean,
	ADD COLUMN source_template text;

DROP TABLE user_group_memberships;
DROP TABLE user_groups;

-- +goose Down
-- Restore effective administrators. Discarded non-admin memberships cannot be reconstructed.
CREATE TABLE user_groups (
	id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	name text NOT NULL UNIQUE CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
	is_admin boolean NOT NULL DEFAULT false
);

CREATE UNIQUE INDEX user_groups_single_admin ON user_groups (is_admin) WHERE is_admin;
CREATE TABLE user_group_memberships (
	username text REFERENCES app_users ON DELETE CASCADE,
	group_id integer REFERENCES user_groups ON DELETE RESTRICT,
	PRIMARY KEY (username, group_id)
);

INSERT INTO user_groups (name, is_admin) VALUES ('Admin', true);
INSERT INTO user_groups (name) SELECT name FROM permission_templates ON CONFLICT DO NOTHING;
INSERT INTO user_group_memberships
SELECT username, id FROM app_users u CROSS JOIN user_groups g WHERE u.is_admin AND g.is_admin;

ALTER TABLE permission_audit DROP COLUMN before_admin, DROP COLUMN after_admin, DROP COLUMN source_template;
DROP TABLE template_site_roles;
DROP TABLE permission_templates;
