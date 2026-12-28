-- +goose Up
CREATE
EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX materials_search_trgm ON materials USING gin
	(lower (code || ' ' || description || coalesce (' ' || status, '') ||
	coalesce (' ' || source_unit, '')) gin_trgm_ops);

CREATE INDEX rds_drafts_list_order ON rds_drafts (updated_at DESC, id);

-- +goose Down
DROP INDEX rds_drafts_list_order;
DROP INDEX materials_search_trgm;
-- pg_trgm may already be in use by other indexes.
