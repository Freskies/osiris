-- +goose Up
CREATE TABLE reference_entries
(
	kind       text    NOT NULL CHECK (kind IN ('causes', 'locations', 'intrastat', 'notes', 'packaging', 'carriers')),
	direction  text    NOT NULL DEFAULT '',
	code       text    NOT NULL CHECK (btrim(code) <> ''),
	name       text    NOT NULL CHECK (btrim(name) <> ''),
	registry   text    NOT NULL DEFAULT 'Nessuno' CHECK (registry IN ('Nessuno', 'Carico', 'Scarico')),
	is_default boolean NOT NULL DEFAULT false,
	PRIMARY KEY (kind, direction, code),
	CHECK (CASE
			   WHEN kind = 'intrastat' THEN direction IN ('Export', 'Import')
			   ELSE direction = '' AND registry = 'Nessuno' AND NOT is_default END)
);
CREATE UNIQUE INDEX reference_default ON reference_entries (kind, direction) WHERE is_default;

-- +goose Down
DROP TABLE reference_entries;
