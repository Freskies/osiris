-- +goose Up
-- Explicit grants for the RDS department only. No implicit access via Admin.
CREATE TABLE rds_sites
(
	id   text PRIMARY KEY CHECK (btrim(id) <> ''),
	name text NOT NULL
);
CREATE TABLE rds_draft_access
(
	username   text REFERENCES app_users (username) ON DELETE CASCADE,
	site_id    text REFERENCES rds_sites (id),
	can_create boolean NOT NULL DEFAULT false,
	can_edit   boolean NOT NULL DEFAULT false,
	PRIMARY KEY (username, site_id)
);
CREATE TABLE rds_drafts
(
	id         uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
	site_id    text        NOT NULL REFERENCES rds_sites (id),
	requester  text        NOT NULL REFERENCES app_users (username),
	version    bigint      NOT NULL DEFAULT 1 CHECK (version > 0),
	updated_at timestamptz NOT NULL DEFAULT now(),
	updated_by text        NOT NULL REFERENCES app_users (username),
	body       jsonb       NOT NULL CHECK (jsonb_typeof(body) = 'object')
);
CREATE INDEX rds_drafts_site_updated ON rds_drafts (site_id, updated_at DESC);

-- +goose Down
DROP TABLE rds_drafts;
DROP TABLE rds_draft_access;
DROP TABLE rds_sites;
