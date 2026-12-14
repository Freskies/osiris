-- +goose Up
CREATE TABLE countries
(
	code text PRIMARY KEY,
	name text NOT NULL
);
CREATE TABLE localities
(
	id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	country_code text REFERENCES countries,
	postal_code  text,
	province     text,
	name         text    NOT NULL,
	needs_review boolean NOT NULL DEFAULT false
);
CREATE INDEX localities_lookup ON localities (country_code, postal_code, name);
-- Keep the source address even when several spellings resolve to the same locality.
CREATE TABLE locality_aliases
(
	id           text PRIMARY KEY,
	locality_id  bigint NOT NULL REFERENCES localities,
	name         text   NOT NULL,
	province     text,
	postal_code  text,
	country_code text REFERENCES countries
);
CREATE INDEX locality_aliases_locality ON locality_aliases (locality_id);
CREATE TABLE site_addresses
(
	id               text PRIMARY KEY,
	site_id          text    NOT NULL REFERENCES rds_sites,
	legacy_site_code text    NOT NULL,
	label            text    NOT NULL,
	street           text    NOT NULL,
	locality_id      bigint REFERENCES localities,
	phone            text,
	is_primary       boolean NOT NULL,
	needs_review     boolean NOT NULL,
	source_address   text    NOT NULL,
	CHECK (needs_review OR locality_id IS NOT NULL)
);
CREATE UNIQUE INDEX site_primary_address ON site_addresses (site_id) WHERE is_primary;

CREATE TABLE parties
(
	id                text PRIMARY KEY,
	code              text UNIQUE NOT NULL,
	name              text,
	name2             text,
	category          text,
	tax_code          text,
	vat_number        text,
	eori              text,
	street            text,
	street2           text,
	street_number     text,
	city              text,
	postal_code       text,
	province          text,
	country_code      text REFERENCES countries,
	locality_alias_id text REFERENCES locality_aliases,
	phone             text,
	other_phone       text,
	email             text,
	pec               text,
	website           text,
	obsolete_on       date
);
CREATE INDEX parties_name ON parties (lower(name));
CREATE TABLE party_addresses
(
	id                text PRIMARY KEY,
	party_id          text NOT NULL REFERENCES parties,
	name              text,
	name2             text,
	attention         text,
	street            text,
	street2           text,
	street_number     text,
	city              text,
	postal_code       text,
	province          text,
	country_code      text REFERENCES countries,
	locality_alias_id text REFERENCES locality_aliases,
	phone             text
);
CREATE INDEX party_addresses_party ON party_addresses (party_id);

CREATE TABLE materials
(
	code           text PRIMARY KEY,
	legacy_id      bigint UNIQUE,
	description    text NOT NULL,
	unit           text REFERENCES material_units,
	source_unit    text,
	material_group text,
	status         text,
	print_flag     text
);
CREATE TABLE customs_codes
(
	code                text PRIMARY KEY,
	legacy_id           text UNIQUE,
	taric               text,
	description         text,
	short_description   text,
	english_description text,
	notes               text,
	is_default          boolean,
	obsolete            boolean
);
CREATE TABLE service_nomenclature
(
	code        text PRIMARY KEY,
	legacy_id   text UNIQUE,
	description text
);
CREATE TABLE programs
(
	id            text PRIMARY KEY,
	code          text UNIQUE NOT NULL,
	description   text,
	profit_center text,
	macro         text,
	program_type  text,
	manager_code  text,
	manager_name  text,
	closed        boolean
);
CREATE TABLE projects
(
	id            text PRIMARY KEY,
	code          text UNIQUE NOT NULL,
	description   text,
	number        text,
	program_id    text REFERENCES programs,
	profit_center text,
	macro         text,
	project_type  text,
	manager_code  text,
	manager_name  text,
	closed        boolean,
	valid_from    date,
	valid_to      date
);
CREATE INDEX projects_program ON projects (program_id);
CREATE TABLE project_cig_cup
(
	id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	project_id     text NOT NULL REFERENCES projects,
	cig            text,
	cup            text,
	legacy_pair_id bigint UNIQUE,
	CHECK (cig IS NOT NULL OR cup IS NOT NULL),
	UNIQUE NULLS NOT DISTINCT (project_id, cig, cup)
);
CREATE TABLE macro_cost_centers
(
	code         text PRIMARY KEY,
	description  text,
	manager_code text,
	manager_name text,
	closed       boolean,
	code1        text,
	code2        text
);
CREATE TABLE cost_centers
(
	code          text PRIMARY KEY,
	description   text,
	manager_code  text,
	manager_name  text,
	closed        boolean,
	center_type   text,
	object_type   text,
	department    text,
	plant         text,
	macro_code    text REFERENCES macro_cost_centers,
	import_export text
);

-- +goose Down
DROP TABLE cost_centers, macro_cost_centers, project_cig_cup, projects, programs,
	service_nomenclature, customs_codes, materials, party_addresses, parties,
	site_addresses, locality_aliases, localities, countries;
