-- +goose Up
ALTER TABLE rds_drafts DROP CONSTRAINT rds_drafts_status_check;
ALTER TABLE rds_drafts
	ADD CONSTRAINT rds_drafts_status_check CHECK (
		status IN ('Bozza', 'In Firma', 'Autorizzata', 'Consolidata', 'Rifiutata', 'Annullata')
			AND (status = 'Annullata' OR (status = 'Consolidata') = (consolidated_at IS NOT NULL))
		);

CREATE TABLE dispatches
(
	id            uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
	serial_number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
	rds_id        uuid        NOT NULL REFERENCES rds_drafts,
	status        text        NOT NULL CHECK (status IN ('Bozza', 'Confermata', 'Annullata')),
	version       bigint      NOT NULL DEFAULT 1,
	header        jsonb       NOT NULL CHECK (jsonb_typeof(header) = 'object'),
	roots         text[] NOT NULL CHECK (cardinality(roots) > 0),
	created_at    timestamptz NOT NULL DEFAULT now(),
	created_by    text        NOT NULL REFERENCES app_users (username),
	updated_at    timestamptz NOT NULL DEFAULT now(),
	updated_by    text        NOT NULL REFERENCES app_users (username)
);
CREATE INDEX dispatches_source ON dispatches (rds_id);

-- Writers serialize on the source RDS. Cancelled documents retain their original selection.
CREATE VIEW dispatch_roots AS
SELECT d.id AS rds_id, jsonb_extract_path_text(b, 'id') AS box_id, x.id AS dispatch_id, x.status
FROM rds_drafts d
		  CROSS JOIN LATERAL jsonb_array_elements(jsonb_extract_path(d.body,'boxes')) b
	LEFT JOIN dispatches x ON x.rds_id=d.id AND x.status <> 'Annullata' AND jsonb_extract_path_text(b,'id')= ANY (x.roots)
	WHERE coalesce (jsonb_extract_path_text(b,'parentId'),'')='';

CREATE VIEW dispatch_access AS
SELECT username,
		 site_id,
		 bool_or(can_edit)                             AS writable,
		 bool_or(role_code = 'urs' AND is_responsible) AS on_desk
FROM document_permissions
WHERE resource = 'ddc'
GROUP BY username, site_id;

CREATE VIEW dispatch_queue AS
SELECT d.id                                                                         AS rds_id,
		 d.site_id,
		 d.base_number || CASE WHEN d.revision > 1 THEN '-' || d.revision ELSE '' END AS source,
		 jsonb_extract_path_text(d.body, 'recipient')                                 AS recipient,
		 d.updated_at,
		 count(*)                                                                     AS available
FROM rds_drafts d
	     JOIN dispatch_roots b ON b.rds_id = d.id
WHERE d.status = 'Consolidata'
	AND jsonb_extract_path_text(d.body, 'kind') = 'Nazionale'
	AND b.dispatch_id IS NULL
GROUP BY d.id;

-- Administrator access outside an operational site is restricted to consolidated RDS records.
CREATE VIEW rds_read_scope AS
SELECT a.*, false AS consolidated_only
FROM rds_access a
UNION ALL
SELECT u.username,
		 s.site_id,
		 false,
		 false,
		 false,
		 false,
		 false,
		 false,
		 false,
		 true
FROM app_users u
		  CROSS JOIN (SELECT DISTINCT site_id FROM rds_drafts WHERE consolidated_at IS NOT NULL) s
WHERE u.is_admin
	AND NOT EXISTS (SELECT FROM rds_access a WHERE a.username = u.username AND a.site_id = s.site_id);

-- +goose Down
DROP VIEW rds_read_scope, dispatch_queue, dispatch_access;
DROP VIEW dispatch_roots;
DROP TABLE dispatches;
ALTER TABLE rds_drafts DROP CONSTRAINT rds_drafts_status_check;
UPDATE rds_drafts
SET consolidated_at=NULL
WHERE status = 'Annullata';
ALTER TABLE rds_drafts
	ADD CONSTRAINT rds_drafts_status_check CHECK (
		status IN ('Bozza', 'In Firma', 'Autorizzata', 'Consolidata', 'Rifiutata', 'Annullata')
			AND (status = 'Consolidata') = (consolidated_at IS NOT NULL)
		);
