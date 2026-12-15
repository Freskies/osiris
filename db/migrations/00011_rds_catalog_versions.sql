-- +goose Up
CREATE TABLE rds_catalog_versions
(
	singleton  boolean PRIMARY KEY DEFAULT true CHECK (singleton),
	menus      bigint NOT NULL     DEFAULT 1,
	accounting bigint NOT NULL     DEFAULT 1,
	parties    bigint NOT NULL     DEFAULT 1,
	sites      bigint NOT NULL     DEFAULT 1
);

INSERT INTO rds_catalog_versions DEFAULT VALUES;

-- Statement triggers also cover imports. A rollback undoes the version change.
-- +goose StatementBegin
CREATE FUNCTION bump_rds_catalog_version() RETURNS trigger
	LANGUAGE plpgsql AS $$
BEGIN
	CASE
		WHEN TG_TABLE_NAME = 'rds_sites' THEN
			UPDATE rds_catalog_versions SET sites = sites + 1;
		WHEN TG_TABLE_NAME IN ('projects', 'programs', 'project_cig_cup', 'cost_centers') THEN
			UPDATE rds_catalog_versions SET accounting = accounting + 1;
		WHEN TG_TABLE_NAME IN ('parties', 'party_addresses') THEN
			UPDATE rds_catalog_versions SET parties = parties + 1;
		WHEN TG_TABLE_NAME = 'countries' THEN
			-- Address labels also use the country name.
			UPDATE rds_catalog_versions SET menus = menus + 1, parties = parties + 1;
		ELSE
			UPDATE rds_catalog_versions SET menus = menus + 1;
	END CASE;
	RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER rds_catalog_changed
	AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON reference_entries
	FOR EACH STATEMENT EXECUTE FUNCTION bump_rds_catalog_version();
CREATE TRIGGER rds_catalog_changed
	AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON material_units
	FOR EACH STATEMENT EXECUTE FUNCTION bump_rds_catalog_version();
CREATE TRIGGER rds_catalog_changed
	AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON phone_regions
	FOR EACH STATEMENT EXECUTE FUNCTION bump_rds_catalog_version();
CREATE TRIGGER rds_catalog_changed
	AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON countries
	FOR EACH STATEMENT EXECUTE FUNCTION bump_rds_catalog_version();
CREATE TRIGGER rds_catalog_changed
	AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON projects
	FOR EACH STATEMENT EXECUTE FUNCTION bump_rds_catalog_version();
CREATE TRIGGER rds_catalog_changed
	AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON programs
	FOR EACH STATEMENT EXECUTE FUNCTION bump_rds_catalog_version();
CREATE TRIGGER rds_catalog_changed
	AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON project_cig_cup
	FOR EACH STATEMENT EXECUTE FUNCTION bump_rds_catalog_version();
CREATE TRIGGER rds_catalog_changed
	AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON cost_centers
	FOR EACH STATEMENT EXECUTE FUNCTION bump_rds_catalog_version();
CREATE TRIGGER rds_catalog_changed
	AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON parties
	FOR EACH STATEMENT EXECUTE FUNCTION bump_rds_catalog_version();
CREATE TRIGGER rds_catalog_changed
	AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON party_addresses
	FOR EACH STATEMENT EXECUTE FUNCTION bump_rds_catalog_version();
CREATE TRIGGER rds_catalog_changed
	AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON rds_sites
	FOR EACH STATEMENT EXECUTE FUNCTION bump_rds_catalog_version();

-- +goose Down
DROP TRIGGER rds_catalog_changed ON reference_entries;
DROP TRIGGER rds_catalog_changed ON material_units;
DROP TRIGGER rds_catalog_changed ON phone_regions;
DROP TRIGGER rds_catalog_changed ON countries;
DROP TRIGGER rds_catalog_changed ON projects;
DROP TRIGGER rds_catalog_changed ON programs;
DROP TRIGGER rds_catalog_changed ON project_cig_cup;
DROP TRIGGER rds_catalog_changed ON cost_centers;
DROP TRIGGER rds_catalog_changed ON parties;
DROP TRIGGER rds_catalog_changed ON party_addresses;
DROP TRIGGER rds_catalog_changed ON rds_sites;
DROP FUNCTION bump_rds_catalog_version();
DROP TABLE rds_catalog_versions;
