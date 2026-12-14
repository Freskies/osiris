-- Input tables are temporary and belong to the import transaction.
-- Reverse a decoding error only if the resulting bytes form valid UTF-8.
CREATE FUNCTION pg_temp.recover_name(original text) RETURNS text
LANGUAGE plpgsql IMMUTABLE STRICT AS $$
BEGIN
	IF original NOT LIKE '%Ã%' AND original NOT LIKE '%Â%' THEN RETURN original; END IF;
	BEGIN
		RETURN convert_from(convert_to(original,'WIN1252'),'UTF8');
	EXCEPTION WHEN character_not_in_repertoire OR untranslatable_character THEN
		RETURN convert_from(convert_to(original,'LATIN1'),'UTF8');
	END;
EXCEPTION WHEN character_not_in_repertoire OR untranslatable_character THEN
	RETURN original;
END $$;

-- Include the primary site localities even when the old list only has a suburb.
CREATE TEMP TABLE normalized AS
WITH cleaned AS (
	SELECT id, upper(country) AS country, upper(postal) AS postal, upper(province) AS province,
		   upper(regexp_replace(replace(replace(pg_temp.recover_name(name),'’',''''),'‘',''''),'[[:space:]]+', ' ', 'g')) AS city
	FROM raw_places
	UNION ALL
	SELECT NULL, 'IT', postal, province, city FROM raw_sites WHERE NOT review
), corrected AS (
	SELECT id, country, postal,
		CASE WHEN country='IT' AND postal='67100'
				  AND city IN ('AQUILA','L'' AQUILA','LAQUILA','LÌAQUILA','L''AQUILA')
			 THEN 'L''AQUILA' ELSE city END AS city,
		CASE WHEN country='IT' AND postal='67100' AND city='L'' AQUILA' AND province='RM'
			 THEN 'AQ' ELSE province END AS province
	FROM cleaned
), candidates AS (
	SELECT *, min(province) OVER w AS first_province, max(province) OVER w AS last_province
	FROM corrected WINDOW w AS (PARTITION BY country, postal, city)
), consensus AS (
	-- Require at least two different towns agreeing on the province for this CAP.
	SELECT postal, min(province) AS inferred FROM corrected
	WHERE country='IT' AND postal ~ '^[0-9]{5}$' AND province IS NOT NULL
	GROUP BY postal
	HAVING count(DISTINCT city)>=2 AND count(DISTINCT province)=1 AND min(province) ~ '^[A-Z]{2}$'
), enriched AS (
	SELECT id, country, postal, city, first_province, last_province,
		   CASE WHEN country='IT' AND postal IS NOT NULL THEN
			  coalesce(province, CASE WHEN first_province=last_province THEN first_province END, inferred)
		   ELSE province END AS province
	FROM candidates LEFT JOIN consensus USING(postal)
)
SELECT id,country,postal,city,province,
	   country IS NULL OR city ~ 'Ã[^A-Z]|�' OR
	   EXISTS (SELECT FROM countries WHERE code=country AND (name LIKE '%CODIFICARE%' OR name=code)) OR
	   (country='IT' AND (coalesce(postal,'') !~ '^[0-9]{5}$' OR coalesce(province,'') !~ '^[A-Z]{2}$'
		OR first_province IS DISTINCT FROM last_province)) AS review
FROM enriched;

-- Allocate one key per exact normalized tuple, including NULLs.
CREATE TEMP TABLE resolved AS
SELECT *, dense_rank() OVER (ORDER BY country,postal,province,city) AS place_id FROM normalized;
INSERT INTO localities (id,country_code,postal_code,province,name,needs_review)
OVERRIDING SYSTEM VALUE
SELECT place_id,country,postal,province,city,bool_or(review)
FROM resolved GROUP BY place_id,country,postal,province,city;
SELECT setval(pg_get_serial_sequence('localities','id'),max(id)) FROM localities;

INSERT INTO locality_aliases (id,locality_id,name,province,postal_code,country_code)
SELECT p.id,r.place_id,p.name,p.province,p.postal,p.country
FROM raw_places p JOIN resolved r USING(id);

INSERT INTO site_addresses (id,site_id,legacy_site_code,label,street,locality_id,phone,is_primary,needs_review,source_address)
SELECT s.id, CASE s.code WHEN '10' THEN 'gorgonzola' WHEN '23' THEN 'roma'
						  WHEN '25' THEN 'aquila' WHEN '57' THEN 'torino' END,
	   s.code,s.label,s.street,l.id,s.phone,s.main,s.review,s.original
FROM raw_sites s LEFT JOIN localities l ON NOT s.review AND l.country_code='IT'
	AND l.name=s.city AND l.province=s.province AND l.postal_code=s.postal;
