package main

import (
	"context"
	"database/sql"
)

// The accounting tables are shared by all RDS sites.
const accountingCatalog = `SELECT jsonb_build_object(
 'projects', coalesce((SELECT jsonb_agg(jsonb_build_object('code',p.code,'description',p.description,
 'program',g.code,'pairs',coalesce(c.pairs,'[]')) ORDER BY p.code)
 FROM projects p LEFT JOIN programs g ON g.id=p.program_id
 LEFT JOIN (SELECT project_id,jsonb_agg(jsonb_build_object('cig',cig,'cup',cup) ORDER BY cig,cup) pairs
 FROM project_cig_cup GROUP BY project_id) c ON c.project_id=p.id
 WHERE p.closed IS NOT TRUE),'[]'),
 'programs',coalesce((SELECT jsonb_agg(jsonb_build_object('code',code,'description',description) ORDER BY code)
 FROM programs WHERE closed IS NOT TRUE OR id IN (SELECT program_id FROM projects WHERE closed IS NOT TRUE)),'[]'),
 'centers',coalesce((SELECT jsonb_agg(jsonb_build_object('code',code,'description',description) ORDER BY code)
 FROM cost_centers WHERE closed IS NOT TRUE),'[]'))
 WHERE EXISTS(SELECT FROM rds_access WHERE username=$1)`

func (b draftBody) validateAccounts(ctx context.Context, tx *sql.Tx, previous draftBody) (*invalidField, error) {
	old := map[string]accounting{}
	for _, line := range previous.Lines {
		old[line.ID] = line.accounting
	}
	checked := map[[2]accounting]bool{}
	check := func(a, prior accounting, prefix string) (*invalidField, error) {
		// Preserve unchanged historical codes even after the catalog changes.
		key := [2]accounting{a, prior}
		if a == prior || checked[key] {
			return nil, nil
		}
		if a.Project != "" && a.CostCenter != "" {
			return &invalidField{prefix + "costCenter", "Seleziona una commessa oppure un CdC."}, nil
		}
		if a.Cig != "" || a.Cup != "" {
			var valid bool
			err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT FROM project_cig_cup c JOIN projects p ON p.id=c.project_id
 WHERE p.code=$1 AND ($2='' OR c.cig=$2) AND ($3='' OR c.cup=$3))`, a.Project, a.Cig, a.Cup).Scan(&valid)
			if err != nil {
				return nil, err
			}
			if !valid {
				return &invalidField{prefix + "cig", "Scegli CIG e CUP associati alla commessa."}, nil
			}
		}
		if a.Program != "" && a.Program != prior.Program {
			var valid bool
			err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT FROM programs WHERE code=$1 AND (closed IS NOT TRUE OR id IN (SELECT program_id FROM projects WHERE closed IS NOT TRUE)))`, a.Program).Scan(&valid)
			if err != nil {
				return nil, err
			}
			if !valid {
				return &invalidField{prefix + "program", "Seleziona un programma dall’elenco."}, nil
			}
		}
		checked[key] = true
		return nil, nil
	}
	if issue, err := check(b.accounting, previous.accounting, ""); issue != nil || err != nil {
		return issue, err
	}
	for _, line := range b.Lines {
		if issue, err := check(line.accounting, old[line.ID], "lines."+line.ID+"."); issue != nil || err != nil {
			return issue, err
		}
	}
	return nil, nil
}

// Include delivery details only for the recipient picker.
const partySearch = `SELECT jsonb_build_object('items',coalesce((
 SELECT jsonb_agg(matches) FROM (
   SELECT code, btrim(concat_ws(' ',name,name2)) AS name, city,
          CASE WHEN $5 THEN p.email END AS email,
          CASE WHEN $5 THEN coalesce(p.phone,p.other_phone) END AS phone,
          CASE WHEN $5 THEN (
            SELECT coalesce(jsonb_agg(jsonb_build_object(
              'id',d.id,'label',d.label,'address',concat_ws(', ',
                 nullif(btrim(concat_ws(' ',d.street,d.street_number)),''), d.street2,
                 nullif(btrim(concat_ws(' ',d.postal_code,d.city,d.province)),'')),
              'countryCode',d.country_code,'country',c.name,'contact',d.attention,'phone',d.phone
            ) ORDER BY d.main DESC,d.id),'[]')
            FROM (
              SELECT true AS main,'main' AS id,'Sede principale' AS label,
                     p.street,p.street_number,p.street2,p.postal_code,p.city,p.province,p.country_code,
                     NULL::text AS attention,coalesce(p.phone,p.other_phone) AS phone
              WHERE nullif(btrim(concat_ws(' ',p.street,p.street2,p.postal_code,p.city,p.province)),'') IS NOT NULL
              UNION ALL
              SELECT false,'address:'||a.id,btrim(concat_ws(' ',a.name,a.name2)),
                     a.street,a.street_number,a.street2,a.postal_code,a.city,a.province,a.country_code,
                     a.attention,a.phone
              FROM party_addresses a WHERE a.party_id=p.id
            ) d LEFT JOIN countries c ON c.code=d.country_code
          ) END AS addresses,
          CASE WHEN $5 THEN country_code END AS "countryCode",
          CASE WHEN $5 THEN (SELECT c.name FROM countries c WHERE c.code=p.country_code) END AS country
   FROM parties p
   WHERE (obsolete_on IS NULL OR obsolete_on > current_date)
     AND ($6 = '' OR code=$6)
	AND ($7::text IS NULL OR lower(catalog_text(` + partySearchFields + `)) LIKE lower($7) ESCAPE chr(92))
     AND (strpos(lower(concat_ws(' ',name,name2)),lower($2)) > 0
          OR strpos(lower(code),lower($2)) > 0)
   ORDER BY ($3 <> '' AND btrim(concat_ws(' ',name,name2))=$3) DESC,
            lower(code)=lower($2) DESC, lower(name), code
   LIMIT 25 OFFSET $4
 ) matches
),'[]')) WHERE EXISTS(SELECT FROM rds_access WHERE username=$1)`
