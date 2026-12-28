-- +goose Up
-- Match jsonb_each_text order and skip nulls. The text[] overload has no
-- locale-dependent casts, unlike array_to_string(anyarray, text).
CREATE FUNCTION catalog_text(VARIADIC fields text[]) RETURNS text
	LANGUAGE sql IMMUTABLE PARALLEL SAFE
	RETURN array_to_string(fields, ' ');

-- JSON uses ISO dates regardless of the connection's DateStyle.
CREATE FUNCTION catalog_date(value date) RETURNS text
	LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
	RETURN to_jsonb(value) #>> '{}';

CREATE INDEX trade_licenses_search_trgm ON trade_licenses USING gin
	(lower (catalog_text(code, name)) gin_trgm_ops);
CREATE INDEX export_notes_search_trgm ON export_notes USING gin
	(lower (catalog_text(code, name, document, template, secondary)) gin_trgm_ops);
CREATE INDEX rds_sites_search_trgm ON rds_sites USING gin
	(lower (catalog_text(id, name, short_code)) gin_trgm_ops);
CREATE INDEX customs_codes_search_trgm ON customs_codes USING gin
	(lower (catalog_text(code, description, coalesce (obsolete, false)::text)) gin_trgm_ops);
CREATE INDEX countries_search_trgm ON countries USING gin
	(lower (catalog_text(code, name)) gin_trgm_ops);
CREATE INDEX parties_search_trgm ON parties USING gin
	(lower (catalog_text(pec, city, code, eori, name, email, name2, phone, street, street2, website,
	category, province, tax_code, vat_number, catalog_date(obsolete_on), other_phone,
	postal_code, country_code, street_number)) gin_trgm_ops);
CREATE INDEX material_units_search_trgm ON material_units USING gin
	(lower (catalog_text(code, label)) gin_trgm_ops);
CREATE INDEX phone_regions_search_trgm ON phone_regions USING gin
	(lower (catalog_text(code, name, prefix)) gin_trgm_ops);
CREATE INDEX programs_search_trgm ON programs USING gin
	(lower (catalog_text(code, description, coalesce (closed, false)::text)) gin_trgm_ops);
CREATE INDEX cost_centers_search_trgm ON cost_centers USING gin
	(lower (catalog_text(code, description, coalesce (closed, false)::text)) gin_trgm_ops);
CREATE INDEX projects_search_trgm ON projects USING gin
	(lower (catalog_text(code, description, coalesce (closed, false)::text)) gin_trgm_ops);
CREATE INDEX project_cig_cup_search_trgm ON project_cig_cup USING gin
	(lower (catalog_text(cig, cup, id::text)) gin_trgm_ops);
CREATE INDEX party_addresses_search_trgm ON party_addresses USING gin
	(lower (catalog_text(city, id, name, name2, phone, street, street2, province, attention,
	postal_code, country_code, street_number)) gin_trgm_ops);
CREATE INDEX reference_entries_search_trgm ON reference_entries USING gin
	(lower (catalog_text(code, name, registry, direction, is_default::text)) gin_trgm_ops);
CREATE INDEX parties_code_trgm ON parties USING gin
	(lower (code) gin_trgm_ops);
CREATE INDEX projects_code_trgm ON projects USING gin
	(lower (code) gin_trgm_ops);
CREATE INDEX programs_code_trgm ON programs USING gin
	(lower (code) gin_trgm_ops);

-- +goose Down
DROP INDEX programs_code_trgm;
DROP INDEX projects_code_trgm;
DROP INDEX parties_code_trgm;
DROP INDEX reference_entries_search_trgm;
DROP INDEX party_addresses_search_trgm;
DROP INDEX project_cig_cup_search_trgm;
DROP INDEX projects_search_trgm;
DROP INDEX cost_centers_search_trgm;
DROP INDEX programs_search_trgm;
DROP INDEX phone_regions_search_trgm;
DROP INDEX material_units_search_trgm;
DROP INDEX parties_search_trgm;
DROP INDEX countries_search_trgm;
DROP INDEX customs_codes_search_trgm;
DROP INDEX rds_sites_search_trgm;
DROP INDEX export_notes_search_trgm;
DROP INDEX trade_licenses_search_trgm;
DROP FUNCTION catalog_date(date);
DROP FUNCTION catalog_text(text[]);
