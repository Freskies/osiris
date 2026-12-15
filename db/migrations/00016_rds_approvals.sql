-- +goose Up
ALTER TABLE rds_drafts DROP CONSTRAINT rds_drafts_status_check,
	ADD CONSTRAINT rds_drafts_status_check CHECK (status IN ('Bozza', 'In Firma', 'Autorizzata', 'Rifiutata'));

CREATE TABLE rds_approvals
(
	draft_id  uuid REFERENCES rds_drafts ON DELETE CASCADE,
	position  integer CHECK (position > 0),
	stage     integer NOT NULL CHECK (stage > 0),
	assignee  text REFERENCES app_users,
	division  text REFERENCES rds_sites,
	role_code text    NOT NULL,
	signer    text REFERENCES app_users,
	signed_at timestamptz,
	rejection text CHECK (btrim(rejection) <> ''),
	PRIMARY KEY (draft_id, position),
	CHECK (assignee IS NOT NULL OR (division IS NOT NULL AND role_code IN ('rds', 'urs', 'customs'))),
	CHECK ((signer IS NULL) = (signed_at IS NULL)),
	CHECK (signer IS NOT NULL OR rejection IS NULL),
	CHECK (assignee IS NULL OR signer = assignee)
);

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

-- +goose Down
DROP VIEW pending_approvals;
DROP TABLE rds_approvals;
ALTER TABLE rds_drafts DROP CONSTRAINT rds_drafts_status_check,
	ADD CONSTRAINT rds_drafts_status_check CHECK (status IN ('Bozza', 'Rifiutata'));
