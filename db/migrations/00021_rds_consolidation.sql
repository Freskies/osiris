-- +goose Up
ALTER TABLE rds_drafts ADD COLUMN consolidated_at timestamptz;

CREATE OR REPLACE VIEW rds_workflow_permissions AS
SELECT a.username, d.id AS draft_id,
	a.can_submit AND d.status = 'Bozza' AS can_submit,
	a.can_consolidate AND d.status = 'Autorizzata' AND d.consolidated_at IS NULL AS can_consolidate,
	a.urs_responsible AND d.status = 'Autorizzata' AND d.consolidated_at IS NULL AS consolidation_on_desk
FROM rds_drafts d JOIN rds_access a USING (site_id);

-- +goose Down
CREATE OR REPLACE VIEW rds_workflow_permissions AS
SELECT a.username, d.id AS draft_id,
	a.can_submit AND d.status = 'Bozza' AS can_submit,
	a.can_consolidate AND d.status = 'Autorizzata' AS can_consolidate,
	a.urs_responsible AND d.status = 'Autorizzata' AS consolidation_on_desk
FROM rds_drafts d JOIN rds_access a USING (site_id);

ALTER TABLE rds_drafts DROP COLUMN consolidated_at;
