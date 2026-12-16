-- +goose Up
CREATE TABLE trade_licenses
(
	code text PRIMARY KEY CHECK (btrim(code) <> ''),
	name text NOT NULL CHECK (btrim(name) <> '')
);

CREATE TABLE export_notes
(
	code      text PRIMARY KEY CHECK (btrim(code) <> ''),
	name      text NOT NULL CHECK (btrim(name) <> ''),
	document  text,
	template  text NOT NULL CHECK (btrim(template) <> ''),
	secondary text
);

CREATE TRIGGER rds_catalog_changed
	AFTER INSERT OR
UPDATE OR
DELETE OR TRUNCATE
ON trade_licenses
	FOR EACH STATEMENT EXECUTE FUNCTION bump_rds_catalog_version();

CREATE TRIGGER rds_catalog_changed
	AFTER INSERT OR
UPDATE OR
DELETE OR TRUNCATE
ON export_notes
	FOR EACH STATEMENT EXECUTE FUNCTION bump_rds_catalog_version();

-- +goose Down
DROP TABLE export_notes, trade_licenses;
