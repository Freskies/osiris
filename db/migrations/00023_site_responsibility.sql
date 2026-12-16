-- +goose Up
ALTER TABLE user_urs_sites ADD COLUMN is_responsible boolean NOT NULL DEFAULT false;
UPDATE user_urs_sites s
SET is_responsible = r.is_responsible
FROM user_roles r
WHERE r.username = s.username AND r.role_code = 'urs';

UPDATE user_roles SET is_responsible = false WHERE role_code = 'urs';
ALTER TABLE user_roles ADD CONSTRAINT urs_site_only CHECK (role_code <> 'urs' OR NOT is_responsible);

CREATE OR REPLACE VIEW document_permissions AS
WITH scope AS (
	SELECT r.username, s.id AS site_id, r.role_code, r.is_responsible
	FROM user_roles r CROSS JOIN rds_sites s WHERE r.role_code IN ('rds', 'customs')
	UNION ALL
	SELECT r.username, s.site_id, r.role_code, s.is_responsible
	FROM user_roles r JOIN user_urs_sites s USING (username, role_code)
)
SELECT username, site_id, role_code, resource, is_responsible,
	writable AS can_create, writable AS can_edit,
	resource = 'rds' AND role_code = 'rds' AS can_submit,
	resource = 'rds' AND role_code = 'urs' AS can_pack,
	resource = 'rds' AND role_code = 'urs' AS can_consolidate
FROM scope
JOIN (VALUES
	('rds', 'rds', true),
	('urs', 'rds', false),
	('urs', 'cmr', true),
	('urs', 'ddc', true),
	('urs', 'stock', true),
	('urs', 'im', false),
	('urs', 'ex', false),
	('customs', 'rds', false),
	('customs', 'cmr', false),
	('customs', 'ddc', false),
	('customs', 'stock', false),
	('customs', 'im', true),
	('customs', 'ex', true)
) AS matrix(role_code, resource, writable) USING (role_code);

CREATE VIEW approval_queue AS
SELECT a.*, EXISTS (
	SELECT FROM document_permissions p
	WHERE p.username = a.username AND p.resource = 'rds' AND p.is_responsible
		AND CASE WHEN a.assignee IS NOT NULL THEN p.site_id = d.site_id
			ELSE p.role_code = a.role_code AND p.site_id = ANY(a.sites)
		END
) AS on_desk
FROM pending_approvals a
JOIN rds_drafts d ON d.id = a.draft_id;

-- +goose Down
DROP VIEW approval_queue;
ALTER TABLE user_roles DROP CONSTRAINT urs_site_only;
-- Mixed assignments revert to support.
UPDATE user_roles r
SET is_responsible = coalesce((
	SELECT bool_and(s.is_responsible) FROM user_urs_sites s WHERE s.username = r.username
), false)
WHERE role_code = 'urs';

CREATE OR REPLACE VIEW document_permissions AS
WITH scope AS (
	SELECT r.username, s.id AS site_id, r.role_code, r.is_responsible
	FROM user_roles r CROSS JOIN rds_sites s WHERE r.role_code IN ('rds', 'customs')
	UNION ALL
	SELECT r.username, s.site_id, r.role_code, r.is_responsible
	FROM user_roles r JOIN user_urs_sites s USING (username, role_code)
)
SELECT username, site_id, role_code, resource, is_responsible,
	writable AS can_create, writable AS can_edit,
	resource = 'rds' AND role_code = 'rds' AS can_submit,
	resource = 'rds' AND role_code = 'urs' AS can_pack,
	resource = 'rds' AND role_code = 'urs' AS can_consolidate
FROM scope
JOIN (VALUES
	('rds', 'rds', true),
	('urs', 'rds', false),
	('urs', 'cmr', true),
	('urs', 'ddc', true),
	('urs', 'stock', true),
	('urs', 'im', false),
	('urs', 'ex', false),
	('customs', 'rds', false),
	('customs', 'cmr', false),
	('customs', 'ddc', false),
	('customs', 'stock', false),
	('customs', 'im', true),
	('customs', 'ex', true)
) AS matrix(role_code, resource, writable) USING (role_code);

ALTER TABLE user_urs_sites DROP COLUMN is_responsible;
