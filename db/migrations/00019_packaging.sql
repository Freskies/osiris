-- +goose Up
-- Osiris_20261113.bak, dbo.imballi (imb_id, imb_des).
INSERT INTO reference_entries (kind, code, name)
VALUES ('packaging', 'BAG', 'BAG'),
		 ('packaging', 'BAGS', 'BAGS'),
		 ('packaging', 'BDL', 'BUNDLE'),
		 ('packaging', 'BDLS', 'BUNDLES'),
		 ('packaging', 'BLC', 'BLOCK'),
		 ('packaging', 'BLCS', 'BLOCKS'),
		 ('packaging', 'BOX', 'BOX'),
		 ('packaging', 'BOXS', 'BOXES'),
		 ('packaging', 'BUL', 'BULK'),
		 ('packaging', 'CAS', 'CASE'),
		 ('packaging', 'CASS', 'CASES'),
		 ('packaging', 'COI', 'COIL'),
		 ('packaging', 'COIS', 'COILS'),
		 ('packaging', 'CRA', 'CRATE'),
		 ('packaging', 'CRAS', 'CRATES'),
		 ('packaging', 'CRT', 'CARTON'),
		 ('packaging', 'CRTS', 'CARTONS'),
		 ('packaging', 'LUM', 'LUMP'),
		 ('packaging', 'LUMS', 'LUMPS'),
		 ('packaging', 'PAIR', 'PAIRS'),
		 ('packaging', 'PC', 'PIECE'),
		 ('packaging', 'PCS', 'PIECES'),
		 ('packaging', 'PKG', 'PACKAGE'),
		 ('packaging', 'PKGS', 'PACKAGES'),
		 ('packaging', 'PLT', 'PALLET'),
		 ('packaging', 'PLTS', 'PALLETS'),
		 ('packaging', 'REE', 'REELS'),
		 ('packaging', 'SLA', 'SLAB'),
		 ('packaging', 'SLAS', 'SLABS'),
		 ('packaging', 'TRA', 'TRANCHE'),
		 ('packaging', 'TRAS', 'TRANCHES') ON CONFLICT DO NOTHING;

-- +goose Down
-- Keep the shared catalog intact. Existing drafts and manually added entries can use these codes.
SELECT 1;
