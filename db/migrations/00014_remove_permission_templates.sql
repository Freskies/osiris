-- +goose Up
-- Account roles and office sites are independent. Retain the source name in historical audit records.
DROP VIEW template_role_settings;
DROP TABLE template_urs_sites;
DROP TABLE template_roles;
DROP TABLE permission_templates;

-- +goose Down
-- Restore only the empty schema. Deleted templates cannot be reconstructed from user assignments.
CREATE TABLE permission_templates (
	id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	name text NOT NULL UNIQUE CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
	version bigint NOT NULL DEFAULT 1,
	updated_by text,
	updated_at timestamptz NOT NULL DEFAULT now()
);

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

CREATE VIEW template_role_settings AS
SELECT r.*, ARRAY(
	SELECT site_id FROM template_urs_sites s WHERE s.template_id = r.template_id AND r.role_code = 'urs' ORDER BY site_id
) AS sites
FROM template_roles r;
