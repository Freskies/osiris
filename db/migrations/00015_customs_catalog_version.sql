-- +goose Up
CREATE TRIGGER rds_catalog_changed
	AFTER INSERT OR
UPDATE OR
DELETE OR TRUNCATE
ON customs_codes
	FOR EACH STATEMENT EXECUTE FUNCTION bump_rds_catalog_version();

UPDATE rds_catalog_versions
SET menus = menus + 1;

-- +goose Down
DROP TRIGGER rds_catalog_changed ON customs_codes;
