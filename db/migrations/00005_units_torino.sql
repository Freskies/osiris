-- +goose Up
INSERT INTO rds_sites (id,name) VALUES ('torino','Torino')
ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name;
INSERT INTO rds_draft_access (username,site_id,can_create,can_edit)
SELECT username,'torino',can_create,can_edit FROM rds_draft_access WHERE site_id='tornio'
ON CONFLICT DO NOTHING;
UPDATE rds_drafts SET site_id='torino' WHERE site_id='tornio';
DELETE FROM rds_draft_access WHERE site_id='tornio';
DELETE FROM rds_sites WHERE id='tornio';
UPDATE rds_drafts SET body=jsonb_set(body,'{division}','"torino"')
WHERE body->>'division'='tornio';
UPDATE rds_drafts SET body=jsonb_set(body,'{approvers}',(
	SELECT jsonb_agg(CASE WHEN a->>'division'='tornio' THEN jsonb_set(a,'{division}','"torino"') ELSE a END ORDER BY n)
	FROM jsonb_array_elements(body->'approvers') WITH ORDINALITY AS rows(a,n)
)) WHERE body @> '{"approvers":[{"division":"tornio"}]}';

CREATE TABLE material_units (
	code text PRIMARY KEY CHECK (btrim(code) <> ''),
	label text NOT NULL,
	position integer NOT NULL
);
INSERT INTO material_units (code,label,position) VALUES
	('NR','Numero',1),('kg','Chilogrammi',2),('g','Grammi',3),('t','Tonnellate',4),
	('m','Metri',5),('cm','Centimetri',6),('mm','Millimetri',7),
	('m²','Metri quadrati',8),('m³','Metri cubi',9),('L','Litri',10),
	('mL','Millilitri',11),('vol','Volumi',12),('PZ','Pezzi',13),('CF','Confezioni',14);

-- Missing historical timestamps cannot be recovered. Mark inherited values explicitly.
ALTER TABLE rds_drafts ADD COLUMN creation_estimated boolean NOT NULL DEFAULT false;
UPDATE rds_drafts SET created_at=updated_at, creation_estimated=true WHERE created_at IS NULL;
ALTER TABLE rds_drafts ALTER COLUMN created_at SET NOT NULL;

-- +goose StatementBegin
DO $$
DECLARE section text;
BEGIN
	FOREACH section IN ARRAY ARRAY['lines','boxes'] LOOP
		UPDATE rds_drafts d SET body=jsonb_set(body,ARRAY[section],(
			SELECT jsonb_agg(
				item || CASE WHEN coalesce(item->>'createdAt','')='' THEN
					jsonb_build_object('createdAt',d.created_at,'createdBy',d.requester,'inherited',true)
					ELSE '{}'::jsonb END
				|| CASE WHEN coalesce(item->>'updatedAt','')='' THEN
					jsonb_build_object('updatedAt',d.updated_at,'updatedBy',d.updated_by)
					ELSE '{}'::jsonb END
				|| CASE WHEN section='lines' THEN jsonb_build_object('unit',
					CASE lower(btrim(coalesce(item->>'unit','')))
					WHEN '' THEN 'NR' WHEN 'm2' THEN 'm²' WHEN 'm3' THEN 'm³'
					ELSE coalesce((SELECT code FROM material_units WHERE lower(code)=lower(btrim(item->>'unit'))),item->>'unit') END)
					ELSE '{}'::jsonb END ORDER BY n)
			FROM jsonb_array_elements(d.body->section) WITH ORDINALITY AS rows(item,n)
		)) WHERE jsonb_typeof(body->section)='array' AND body->section <> '[]'::jsonb;
	END LOOP;
END $$;
-- +goose StatementEnd

-- +goose Down
-- Preserve corrected site references and existing unit codes inside saved drafts.
ALTER TABLE rds_drafts ALTER COLUMN created_at DROP NOT NULL;
UPDATE rds_drafts SET created_at=NULL WHERE creation_estimated;
ALTER TABLE rds_drafts DROP COLUMN creation_estimated;
DROP TABLE material_units;
