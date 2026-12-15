-- +goose Up
DROP VIEW pending_approvals;
DROP INDEX distinct_role_signers;
ALTER TABLE rds_approvals
	ADD COLUMN sites text[] NOT NULL DEFAULT '{}';
UPDATE rds_approvals
SET sites = ARRAY[division]
WHERE division IS NOT NULL;
ALTER TABLE rds_approvals
	ADD CONSTRAINT approval_scope CHECK (assignee IS NOT NULL OR cardinality(sites) > 0);

CREATE UNIQUE INDEX distinct_role_signers ON rds_approvals (draft_id, stage, sites, role_code, signer) WHERE assignee IS NULL;

CREATE VIEW pending_approvals AS
SELECT a.*, u.username
FROM rds_approvals a
JOIN rds_drafts d ON d.id = a.draft_id AND d.status = 'In Firma'
JOIN LATERAL (
	SELECT a.assignee AS username WHERE a.assignee IS NOT NULL
	UNION ALL
	SELECT DISTINCT p.username
	FROM document_permissions p
	WHERE a.assignee IS NULL AND p.resource = 'rds'
		AND p.site_id = ANY(a.sites) AND p.role_code = a.role_code
		AND NOT EXISTS (
			SELECT FROM rds_approvals b
			WHERE b.draft_id = a.draft_id AND b.stage = a.stage AND b.assignee IS NULL
				AND b.role_code = a.role_code AND b.sites = a.sites AND b.signer = p.username
		)
) u ON true
WHERE a.signer IS NULL AND NOT EXISTS (
	SELECT FROM rds_approvals b WHERE b.draft_id = a.draft_id AND b.signer IS NULL AND b.stage < a.stage
);

-- +goose Down
DROP VIEW pending_approvals;
DROP INDEX distinct_role_signers;
ALTER TABLE rds_approvals DROP COLUMN sites;

CREATE UNIQUE INDEX distinct_role_signers ON rds_approvals (draft_id, stage, division, role_code, signer) WHERE assignee IS NULL;

CREATE VIEW pending_approvals AS
SELECT a.*, u.username
FROM rds_approvals a
JOIN rds_drafts d ON d.id = a.draft_id AND d.status = 'In Firma'
JOIN LATERAL (
	SELECT a.assignee AS username WHERE a.assignee IS NOT NULL
	UNION ALL
	SELECT p.username
	FROM document_permissions p
	WHERE a.assignee IS NULL AND p.resource = 'rds'
		AND p.site_id = a.division AND p.role_code = a.role_code
		AND NOT EXISTS (
			SELECT FROM rds_approvals b
			WHERE b.draft_id = a.draft_id AND b.stage = a.stage AND b.assignee IS NULL
				AND b.role_code = a.role_code AND b.division = a.division AND b.signer = p.username
		)
) u ON true
WHERE a.signer IS NULL AND NOT EXISTS (
	SELECT FROM rds_approvals b WHERE b.draft_id = a.draft_id AND b.signer IS NULL AND b.stage < a.stage
);
