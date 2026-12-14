# Anagrafiche Osiris del 13 novembre 2026

Il caricamento è dedicato allo schema SQL Server di questo backup. Usare PowerShell 7,
un ripristino isolato in LocalDB e un database PostgreSQL locale di Compose con le
migrazioni Goose fino alla 6. Dalla radice del progetto, sostituire i nomi di esempio.

```powershell
./scripts/import-master-data.ps1 -SourceDatabase OsirisRipristinato -TargetDatabase osiris_vuoto
```

Lo script legge solo le colonne selezionate e invia i dati direttamente a psql.
Richiede anagrafiche vuote e non esegue aggiornamenti incrementali. Non ripeterlo sul
database già popolato. I codici delle sedi e la correzione di Pile dipendono da questo
backup. Conservare ripristini e copie di sicurezza fuori dal controllo versione.

| Origine                            | Destinazione         |   Righe |
|------------------------------------|----------------------|--------:|
| soggetti                           | parties              |  28.748 |
| sog_dest                           | party_addresses      |   8.117 |
| SAPMATERIALI                       | materials            | 242.534 |
| tabmercdog                         | customs_codes        |   1.466 |
| tabnomencla                        | service_nomenclature |   1.492 |
| PROGRAMMI                          | programs             |   2.446 |
| commesse                           | projects             |  26.575 |
| CIGCUP e campi diretti di commesse | project_cig_cup      |   5.642 |
| tabCentridicosto                   | cost_centers         |   1.638 |
| SAPMACROCDC                        | macro_cost_centers   |     466 |
| nazioni                            | countries            |     287 |
| localita                           | locality_aliases     |  23.715 |
| sedi e sedi_indiri                 | site_addresses       |       8 |

Le unità SAP originali restano in `materials.source_unit`. Le 1.260 voci doganali
obsolete sono identificabili da `obsolete`. Tre coppie CIG/CUP di esempio hanno
`legacy_pair_id IS NULL`. I codici plant dei CDC sono conservati come in origine.

Le località sono raggruppate per paese, CAP, provincia e nome normalizzato.
Per i CAP italiani una provincia mancante viene completata quando il comune
ha una sola provincia nota o almeno due località dello stesso CAP concordano
senza eccezioni. La tabella `locality_aliases` conserva la provenienza.
I valori normalizzati non sono convalidati con un registro postale esterno.

```sql
SELECT * FROM localities WHERE needs_review ORDER BY country_code, postal_code;
SELECT * FROM site_addresses WHERE needs_review;
SELECT code FROM parties WHERE name IS NULL;
SELECT p.code, c.cig, c.cup FROM projects p
JOIN project_cig_cup c ON c.project_id=p.id WHERE c.legacy_pair_id IS NULL;
```
