-- +goose Up
ALTER TABLE rds_drafts DROP CONSTRAINT rds_drafts_status_check,
	ADD CONSTRAINT rds_drafts_status_check CHECK (status IN ('Bozza', 'In Firma', 'Autorizzata', 'Rifiutata', 'Annullata'));

-- +goose Down
-- Refuse rollback if it would require reopening cancelled shipments.
ALTER TABLE rds_drafts DROP CONSTRAINT rds_drafts_status_check,
	ADD CONSTRAINT rds_drafts_status_check CHECK (status IN ('Bozza', 'In Firma', 'Autorizzata', 'Rifiutata'));
