-- +goose Up
ALTER TABLE rds_drafts DROP CONSTRAINT rds_drafts_status_check;

UPDATE rds_drafts
SET status = 'Consolidata', version = version + 1
WHERE status = 'Autorizzata' AND consolidated_at IS NOT NULL;

ALTER TABLE rds_drafts ADD CONSTRAINT rds_drafts_status_check CHECK (
	status IN ('Bozza', 'In Firma', 'Autorizzata', 'Consolidata', 'Rifiutata', 'Annullata')
	AND (status = 'Consolidata') = (consolidated_at IS NOT NULL)
);

-- +goose Down
ALTER TABLE rds_drafts DROP CONSTRAINT rds_drafts_status_check;

UPDATE rds_drafts
SET status = 'Autorizzata', version = version + 1
WHERE status = 'Consolidata';

ALTER TABLE rds_drafts ADD CONSTRAINT rds_drafts_status_check
	CHECK (status IN ('Bozza', 'In Firma', 'Autorizzata', 'Rifiutata', 'Annullata'));
