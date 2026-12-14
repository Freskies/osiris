-- +goose Up
ALTER TABLE rds_drafts
	ADD COLUMN created_at timestamptz;
-- Only the original update timestamp is available for unedited drafts.
UPDATE rds_drafts
SET created_at = updated_at
WHERE version = 1;
ALTER TABLE rds_drafts
	ALTER COLUMN created_at SET DEFAULT now();

INSERT INTO rds_sites (id, name)
VALUES ('gorgonzola', 'Gorgonzola'),
	   ('roma', 'Roma'),
	   ('aquila', 'Aquila'),
	   ('tornio', 'Tornio') ON CONFLICT DO NOTHING;

-- +goose Down
-- Keep catalog entries, grants and drafts that may have been created since deployment.
ALTER TABLE rds_drafts DROP COLUMN created_at;
