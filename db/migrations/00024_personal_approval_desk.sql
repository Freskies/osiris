-- +goose Up
-- pending_approvals already limits each nomination to its active stage.
CREATE OR REPLACE VIEW approval_queue AS
SELECT a.*, (a.assignee IS NOT NULL OR EXISTS (
	SELECT FROM document_permissions p
	WHERE p.username = a.username AND p.resource = 'rds' AND p.is_responsible
		AND p.role_code = a.role_code AND p.site_id = ANY(a.sites)
)) AS on_desk
FROM pending_approvals a;

-- +goose Down
CREATE OR REPLACE VIEW approval_queue AS
SELECT a.*, EXISTS (
	SELECT FROM document_permissions p
	WHERE p.username = a.username AND p.resource = 'rds' AND p.is_responsible
		AND CASE WHEN a.assignee IS NOT NULL THEN p.site_id = d.site_id
			ELSE p.role_code = a.role_code AND p.site_id = ANY(a.sites)
		END
) AS on_desk
FROM pending_approvals a
JOIN rds_drafts d ON d.id = a.draft_id;
