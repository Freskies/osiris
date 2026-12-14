-- +goose Up
ALTER TABLE rds_sites ADD COLUMN short_code text UNIQUE;
UPDATE rds_sites SET short_code = CASE id
	WHEN 'torino' THEN 'TO' WHEN 'roma' THEN 'RM'
	WHEN 'aquila' THEN 'AQ' WHEN 'gorgonzola' THEN 'MI' END;

CREATE TABLE rds_counters (
	prefix text PRIMARY KEY,
	last_number bigint NOT NULL
);
ALTER TABLE rds_drafts
	ADD COLUMN base_number text,
	ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
	ADD COLUMN predecessor uuid UNIQUE REFERENCES rds_drafts(id),
	ADD COLUMN status text NOT NULL DEFAULT 'Bozza' CHECK (status IN ('Bozza','Rifiutata')),
	ADD CONSTRAINT revision_origin CHECK ((revision = 1) = (predecessor IS NULL)),
	ADD UNIQUE (base_number, revision);

-- Use the earliest available timestamp for legacy drafts.
WITH dated AS (
	SELECT d.id, coalesce(created_at,updated_at) AS opened,
		(coalesce(created_at,updated_at) AT TIME ZONE 'Europe/Rome')::date AS day,
		coalesce(short_code,upper(site_id)) AS code
	FROM rds_drafts d JOIN rds_sites s ON s.id=d.site_id
), numbered AS (
	SELECT id, day, 'RDS'||extract(year FROM day)||code AS prefix,
		row_number() OVER (PARTITION BY extract(year FROM day),code ORDER BY opened,id) AS n
	FROM dated
), counters AS (
	INSERT INTO rds_counters SELECT prefix,max(n) FROM numbered GROUP BY prefix
)
UPDATE rds_drafts d SET base_number=prefix||n,
	body=jsonb_set(body,'{openingDate}',to_jsonb(day))
FROM numbered WHERE d.id=numbered.id;
ALTER TABLE rds_drafts ALTER COLUMN base_number SET NOT NULL;

-- +goose StatementBegin
CREATE FUNCTION assign_rds_number() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	p text;
	n bigint;
	day date;
BEGIN
	day := coalesce(nullif(NEW.body->>'openingDate','')::date, (now() AT TIME ZONE 'Europe/Rome')::date);
	NEW.body := jsonb_set(NEW.body,'{openingDate}',to_jsonb(day));
	IF NEW.predecessor IS NULL THEN
		SELECT 'RDS'||extract(year FROM day)||coalesce(short_code,upper(id))
			INTO p FROM rds_sites WHERE id=NEW.site_id;
		INSERT INTO rds_counters VALUES (p,1)
			ON CONFLICT (prefix) DO UPDATE SET last_number=rds_counters.last_number+1
			RETURNING last_number INTO n;
		NEW.base_number := p||n;
	ELSE
		SELECT base_number,revision+1 INTO STRICT NEW.base_number,NEW.revision
			FROM rds_drafts WHERE id=NEW.predecessor AND site_id=NEW.site_id AND status='Rifiutata';
	END IF;
	RETURN NEW;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER number_rds BEFORE INSERT ON rds_drafts
	FOR EACH ROW EXECUTE FUNCTION assign_rds_number();

-- +goose Down
DROP TRIGGER number_rds ON rds_drafts;
DROP FUNCTION assign_rds_number();
UPDATE rds_drafts SET body=body-'openingDate';
ALTER TABLE rds_drafts DROP COLUMN predecessor, DROP COLUMN revision, DROP COLUMN base_number, DROP COLUMN status;
DROP TABLE rds_counters;
ALTER TABLE rds_sites DROP COLUMN short_code;
