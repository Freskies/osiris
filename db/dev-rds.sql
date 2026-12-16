-- Local development only. Preserve existing demo drafts and grants.
BEGIN;
CREATE TEMP TABLE demo_sites (old_id text, new_id text) ON COMMIT DROP;
INSERT INTO demo_sites VALUES ('demo-to','torino'), ('demo-mi','gorgonzola');
UPDATE rds_drafts SET site_id=new_id FROM demo_sites WHERE site_id=old_id;
INSERT INTO user_urs_sites (username, site_id, is_responsible)
SELECT username, new_id, is_responsible FROM user_urs_sites JOIN demo_sites ON site_id=old_id ON CONFLICT DO NOTHING;
DELETE FROM user_urs_sites USING demo_sites WHERE site_id=old_id;
DELETE FROM rds_sites USING demo_sites WHERE id=old_id;

WITH new_role AS (
	INSERT INTO user_roles (username, role_code, is_responsible)
	SELECT username, 'rds', true FROM app_users WHERE username = 'admin' AND permission_version = 1
	ON CONFLICT DO NOTHING RETURNING username
), grants AS (
	SELECT id AS site_id FROM rds_sites WHERE EXISTS (SELECT FROM new_role)
)
INSERT INTO rds_drafts (site_id, requester, updated_by, body)
SELECT site_id, 'admin', 'admin', jsonb_build_object(
	'kind', 'Nazionale', 'division', '', 'reason', '', 'address', '', 'country', 'Italia',
	'recipient', company, 'email', '', 'contact', '', 'hours', '',
	'delivery', CASE WHEN days IS NULL THEN '' ELSE (current_date + days)::text END,
	'lines', CASE WHEN days IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(
		jsonb_build_object('id', gen_random_uuid(), 'description', 'Materiale dimostrativo',
						   'code', '', 'lot', '', 'quantity', '2', 'unit', 'NR','createdAt',now(),'updatedAt',now(),'createdBy','admin','updatedBy','admin')) END
)
FROM grants JOIN (VALUES
	('torino', 'Alpina Sistemi S.r.l.', 0),
	('torino', 'Vela Tecnologie S.p.A.', 0),
	('gorgonzola', 'Nordline GmbH', 1),
	('torino', 'Metrica Italia S.r.l.', 0),
	('gorgonzola', 'Linea Verde S.p.A.', 3),
	('torino', 'Elios Service S.r.l.', NULL)
) AS samples(site, company, days) ON site = site_id;
-- Sample reference data for the Admin screen, only on an empty catalog.
INSERT INTO reference_entries(kind,direction,code,name,registry,is_default)
SELECT 'intrastat',direction,code,operation || suffix,registry,code='1'
FROM (VALUES ('Export','Esportazione','Restituzione'), ('Import','Importazione','Rientro'))
	AS flows(direction,shipment,return_name)
CROSS JOIN LATERAL (VALUES ('1',shipment || ' definitiva','Nessuno'),
						   ('2',shipment || ' temporanea','Carico'),
						   ('3',return_name,'Scarico')) AS types(prefix,operation,registry)
CROSS JOIN LATERAL (VALUES (prefix,' s/regolamento'),(prefix || 'R',' con regolamento')) AS modes(code,suffix)
WHERE NOT EXISTS (SELECT FROM reference_entries WHERE kind='intrastat')
ON CONFLICT DO NOTHING;
COMMIT;
