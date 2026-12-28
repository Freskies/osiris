# Ricerca e filtri di Osiris

L’obiettivo è trovare un materiale per codice o descrizione, restringere la lista con i filtri collegati e scorrere
senza perdere la selezione. Le sezioni 1–3 documentano la revisione iniziale `9dcdbb1` e il piano originale.
La sezione 4 riporta l’implementazione e i risultati sul catalogo Materiali.
La sezione 5 copre le altre anagrafiche, i selettori RdS e il CSV con snapshot transazionale.

## 1. Interventi in ordine di priorità

| Priorità | Intervento                                                                          | Come verificarlo                                                               |
|----------|-------------------------------------------------------------------------------------|--------------------------------------------------------------------------------|
| P0       | Limitare le opzioni dei filtri grandi e cercare sul server                          | Il primo blocco contiene al massimo 100 opzioni anche con un milione di codici |
| P0       | Esprimere inclusioni ed esclusioni senza enumerare il catalogo                      | Togliere una spunta invia un solo codice                                       |
| P0       | Ritardare di 300 ms la ricerca durante la digitazione e scartare risposte superate  | Scrivere rapidamente “valvola” genera una sola ricerca utile                   |
| P0       | Cercare sui campi tipizzati con indici mirati, costruire il JSON solo per la pagina | Confrontare ID, ordine e tempi con la ricerca attuale                          |
| P1       | Separare il totale esatto dal caricamento delle pagine successive                   | Una sola conta per ricerca, nessuna durante lo scroll                          |
| P1       | Usare un cursore stabile nelle liste profonde                                       | Nessun doppione con inserimenti prima del cursore                              |
| P1       | Misurare i piani con dati realistici, permessi e più operatori                      | Registrare p50, p95, buffer, scritture temporanee e dimensioni delle risposte  |
| P2       | Virtualizzare le righe se il rendering rallenta                                     | Scorrere 10.000 righe mantenendo focus, tastiera e modifiche locali            |
| P2       | Valutare una cache breve per opzioni stabili                                        | Invalidare su modifiche e cambi di utente, sito o permessi                     |

## 2. Risultati dei test del 28 dicembre 2026

### Metodo

PostgreSQL 17.2 su Windows x64, cluster dedicato su loopback, UTF-8, locale C, `work_mem` 4 MB e
`shared_buffers` 128 MB. Un client SQL alla volta, dati fittizi, nessun accesso al database aziendale.
La tabella [materials](../db/migrations/00006_master_data.sql) usa il DDL della migrazione, con una tabella
minima per la chiave esterna delle unità. Ogni volume è stato caricato da zero e seguito da `VACUUM ANALYZE`.

Per riprodurre i dati, sostituire `:n` con 10000, 100000 o 1000000 in un database di prova vuoto.

```sql
INSERT INTO materials (code, description, source_unit, status)
SELECT 'MAT' || lpad(i::text, 7, '0'),
	CASE WHEN i % 1000 = 0 THEN 'Valvola' ELSE 'Componente' END || ' serie ' || i,
	'PZ',
	'S' || (i % 8)
FROM generate_series(1, :n) AS g(i);
```

Le prime sei prove eseguono il SQL estratto da [tables.go](../api/cmd/osiris/tables.go), con i parametri
sostituiti da costanti. I tempi sono mediane di tre esecuzioni dopo una di riscaldamento per ciascun caso,
misurate con `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`. Una quinta esecuzione ha verificato quantità e dimensione
dell’output. I tempi includono la strumentazione del piano ed escludono pianificazione, trasmissione, Go e React.
I valori sono indicativi per questa macchina. Tre campioni non bastano per stimare un p95.

### Query attuali in millisecondi

| Operazione                      | 10.000 | 100.000 | 1.000.000 | 1.000.000 ripetizione |
|---------------------------------|-------:|--------:|----------:|----------------------:|
| Prima pagina, 25 righe e totale |   12,9 |   166,3 |   5.231,2 |               1.954,9 |
| Pagina al 90% con totale        |   14,5 |   209,2 |  10.564,8 |              10.061,8 |
| Ricerca generale “valvola”      |   26,4 |   310,8 |   3.052,6 |               2.642,9 |
| Filtro Stato, 8 opzioni         |    9,8 |    96,8 |   1.210,5 |               1.109,5 |
| Filtro Codice, tutti i valori   |   12,8 |   126,0 |   1.376,0 |               1.340,3 |
| Filtro Codice con stato S0      |   10,2 |   102,8 |     551,4 |                 482,8 |

Su un milione di righe la prima serie si è sovrapposta in parte alle prove browser. La ripetizione ha usato un
nuovo cluster identico con il browser di prova chiuso. La pagina profonda varia da 2,62 a 22,27 s nella prima
serie e da 2,82 a 11,04 s nella seconda. I piani mostrano un ordinamento esterno su disco. La causa esatta
della variabilità resta da isolare. Sarebbe fuorviante attribuire tutta la differenza al browser o a OFFSET.

**Prima pagina.** Il piano della ripetizione su un milione di materiali legge un milione di righe e registra
26.584 blocchi temporanei scritti, circa 208 MiB con blocchi da 8 KiB. Al client arrivano 25 righe in 2.336 byte.
Il totale e i conteggi per direzione riutilizzano risultati intermedi voluminosi anche se Materiali non ha direzioni.

**Ricerca.** “Valvola” trova 10, 100 e 1.000 record. Il piano su un milione esegue un milione di volte la
sottoquery sui valori JSON e scarta 999.000 righe. Ridurre il numero di richieste durante la digitazione aiuta
il carico complessivo. Per ridurre il tempo della singola ricerca occorre cambiare il percorso SQL.

**Filtri.** Stato restituisce sempre 61 byte, ma richiede oltre un secondo su un milione di righe.
Codice restituisce 10.000, 100.000 e 1.000.000 di valori. Il vincolo S0 li riduce esattamente a 1.250, 12.500
e 125.000. Anche l’ultimo menu filtrato pesa 1.750.013 byte. Servono sia query più efficienti sia risposte limitate.

### Costo nel browser del filtro Codice

| Codici    | JSON in byte | Download locale e parsing, ms | Preparazione opzioni, ms | Heap JS trattenuto, MiB |
|-----------|-------------:|------------------------------:|-------------------------:|------------------------:|
| 10.000    |      140.013 |                           3,2 |                     13,2 |                    0,51 |
| 100.000   |    1.400.013 |                          11,2 |                     47,8 |                    4,35 |
| 1.000.000 |   14.000.013 |                          84,8 |                    483,3 |                   40,52 |

Edge 159 headless tramite Playwright ha scaricato via HTTP locale senza compressione il JSON effettivo di
PostgreSQL salvato da psql. Mediana di tre prove dopo una di riscaldamento. La prova riproduce deduplicazione,
ordinamento italiano numerico e insieme dei selezionati di [ColumnFilters](../web/src/shared/list/ColumnFilters.tsx).
La memoria è la differenza di heap dopo garbage collection mantenendo array e selezione. Per i primi due volumi
si apre una pagina per prova, per il milione si riusa la pagina liberando il modello precedente.

I codici arrivavano già ordinati. Il costo può cambiare per testi reali. Il test esclude rendering React, DOM,
picco di memoria e rete aziendale. Mostrare 100 opzioni alla volta lascia comunque quasi mezzo secondo di lavoro
JavaScript su un milione di codici. Inoltre, escluderne uno genera oggi un elenco di 999.999 codici.
Anche in JSON compatto supererebbe il limite di 8 MiB del POST Tabelle. È una previsione dal formato del corpo,
non una prova di invio HTTP.

### Prototipi SQL in millisecondi

| Operazione isolata                           | 10.000 | 100.000 | 1.000.000 |
|----------------------------------------------|-------:|--------:|----------:|
| 25 codici con OFFSET al 90%                  |  0,846 |   6,795 |    90,147 |
| Stessi 25 codici con cursore                 |  0,120 |   0,118 |     0,138 |
| Primi 101 codici ordinati                    |  0,151 |   0,157 |     0,185 |
| “valvola” sulla descrizione con GIN e totale |  0,533 |   0,804 |     3,675 |

Per isolare il costo dello scorrimento si è letto solo `code` ordinato, senza conteggi o JSON, prima saltando il
90% delle righe, poi cercando i codici maggiori dell’ultimo saltato. A un milione il cursore è `MAT0900000`.
Il confronto fra queste due righe misura l’effetto del cursore. I 90 ms di OFFSET da soli non spiegano i secondi
della query completa. Il prototipo del popup legge la chiave primaria già univoca con `LIMIT 101`.

La quarta prova, eseguita dopo le altre per ciascun volume, usa il seguente indice temporaneo di laboratorio.

```sql
CREATE INDEX search_gin ON materials USING gin (lower(description) gin_trgm_ops);
ANALYZE materials;

SELECT code, description AS name, source_unit, status, count(*) OVER ()
FROM materials
WHERE lower(description) LIKE '%valvola%'
ORDER BY code
LIMIT 25;
```

Il piano usa `search_gin` e trova i 1.000 candidati sul milione. Il risultato è promettente per questo termine raro.
La prova riguarda solo la descrizione, senza aggregazione JSON. Non quantifica il guadagno della ricerca generale
completa, che copre anche codice, unità e stato.

## 3. Piano di implementazione originale

### Fase 1. Definire cosa deve trovare l’operatore

Conservare la ricerca per sottostringa senza distinzione di maiuscole e il comportamento dei filtri collegati.
Oggi la ricerca libera di Materiali concatena i valori JSON di codice, descrizione, unità e stato. Confrontare
i risultati su un campione di riferimento prima di cambiare questa regola. Una frase che attraversa due campi può
sparire con un semplice OR fra colonne. Decidere esplicitamente se conservarla. Per la prima versione mantenere
il percorso precedente nei casi non coperti. Nessuna correzione automatica dei codici o rimozione degli zeri iniziali.

```mermaid
flowchart TD
	A[Operatore digita] --> B[Attendi 300 ms oppure Invio]
	B --> C[Nuova ricerca e azzeramento cursore]
	C --> D[Go verifica accesso e campi ammessi]
	D --> E[Perimetro autorizzato e ricerca]
	E --> F[Tutti i filtri attivi]
	E --> G[Filtri tranne la colonna aperta]
	F --> H[26 righe ordinate]
	F --> I[Totale esatto alla prima pagina]
	G --> J[Ricerca nel filtro e 101 valori distinti]
	H --> K[Mostra 25 righe e conserva il cursore]
	J --> L[Mostra 100 opzioni e conserva il cursore]
```

In [SearchField](../web/src/shared/SearchField.tsx) mantenere il testo immediato. Applicare l’attesa nel chiamante
della lista remota. Invio e azzeramento agiscono subito. Passare il segnale di cancellazione attraverso il
`dataProvider` fino alla richiesta HTTP e usare il contesto della richiesta in Go. Ignorare le risposte obsolete
anche se la cancellazione arriva tardi. La chiave della cache comprende utente, ambito, risorsa, direzione, testo
e filtri normalizzati. Una risposta tardiva al termine “val” non deve sostituire i risultati di “valvola”.

### Fase 2. Limitare le opzioni senza perdere i filtri collegati

Estendere insieme [Tabelle](../web/src/features/tables/Tables.tsx), [Desk](../web/src/features/desk/Desk.tsx),
[ListView](../web/src/shared/list/ListView.tsx), [ColumnFilters](../web/src/shared/list/ColumnFilters.tsx)
e i rispettivi gestori Go. Conservare le rotte esistenti e introdurre la nuova modalità solo per i client aggiornati.

```mermaid
sequenceDiagram
	participant U as Operatore
	participant R as React
	participant G as Go
	participant P as PostgreSQL
	U->>R: Apre Codice con stato S0
	R->>G: distinct=code, stato S0, limite 100
	G->>P: Cerca 101 codici autorizzati ordinati
	P-->>G: Fino a 101 valori
	G-->>R: Fino a 100 valori e cursore eventuale
	U->>R: Digita MAT0007
	R->>G: Nuovo testo opzioni, stesso stato, cursore vuoto
	G->>P: Applica il testo prima del limite
	G-->>R: Opzioni compatibili
	U->>R: Esclude un codice
	R->>G: Stato S0 ed esclusione singola, prima pagina
	G-->>R: Righe filtrate e totale
```

- Usare `q` per la ricerca generale e `optionQuery` soltanto per il popup. Se tutte le opzioni stanno nel primo
	blocco, la ricerca nel popup può restare locale. Per le altre, ordinamento e cursore devono usare la stessa
	regola sul server. Testare numeri, accenti, vuoti e l’attuale ordine italiano di `Intl.Collator`.
- Sul server escludere il filtro della colonna richiesta, mantenendo autorizzazioni, direzione e altre condizioni.
	Applicare `DISTINCT` prima del limite per colonne ripetute. Sul codice univoco basta la chiave primaria.
- Conservare la selezione indipendentemente dal blocco visibile. Senza filtro valgono tutti i valori.
	`include: []` esclude tutto. `exclude: ["MAT0000008"]` esclude un solo codice. Trattare il vuoto come oggi.
	Unire con OR nella stessa colonna e con AND fra colonne. Conservare gli intervalli inclusivi di date e numeri.
- “Solo risultati” deve comprendere anche le pagine mai aperte. Per mantenere la selezione al cambiare degli
	altri filtri, salvare sul server l’insieme risultante al clic con un identificatore legato all’utente e una
	scadenza esplicita. Rivalidare i permessi a ogni uso. Se scade, chiedere di ricreare la selezione.
	Applicare la stessa regola al CSV. Il contatore delle selezioni non deve usare la lunghezza della sola pagina.

### Fase 3. Scegliere l’indice in base alla richiesta

| Intento                  | Percorso proposto                                                                          | Controllo                                                           |
|--------------------------|--------------------------------------------------------------------------------------------|---------------------------------------------------------------------|
| Codice esatto            | Uguaglianza sulla chiave primaria in una ricerca esplicita per codice                      | Preservare zeri e separatori                                        |
| Inizio codice            | Prefisso ancorato con B-tree compatibile con la collation                                  | Verificare il piano con la collation di destinazione                |
| Frammento di descrizione | GIN con trigrammi su `lower(description)`                                                  | Cercare “valvola” e “lvol”                                          |
| Testo libero             | Espressione indicizzata coerente con i campi ricercabili o unione di candidati deduplicati | Nessun risultato perso su unità e stato                             |
| Stato o sito             | Uguaglianza su colonna tipizzata e indice composto se selettivo                            | Verificare i siti autorizzati senza mostrare opzioni prive di righe |
| Uno o due caratteri      | Conservare la ricerca esistente con attesa e misurarla separatamente                       | Nessun requisito arbitrario di tre caratteri                        |

Non interrompere una ricerca libera al primo codice esatto. Potrebbero esserci descrizioni compatibili.
Usare parametri SQL e una lista di colonne ammesse. Se si passa da `strpos` a `LIKE`, trattare `%`, `_` e
il carattere di escape come testo letterale. Limitare il JSON alle righe della pagina. Separare i conteggi
per direzione di Intrastat dalle query di Materiali. Aggiungere solo gli indici verificati tramite nuova migrazione
Goose, misurando spazio, costo di aggiornamento e disponibilità di `pg_trgm` nell’ambiente di destinazione.

### Fase 4. Scorrere senza ricontare tutto

Per Materiali usare `WHERE code > $1 ORDER BY code LIMIT 26` dopo la prima pagina. Se arriva la ventiseiesima riga,
restituire come cursore il codice della venticinquesima. Per le [RdS](../api/cmd/osiris/rds_list.go) rispettare
`ORDER BY updated_at DESC, id ASC`. La pagina seguente usa la condizione sotto, aggiunta agli altri vincoli.

```sql
AND (updated_at < $1 OR (updated_at = $1 AND id > $2))
```

Legare il cursore alla ricerca e ai filtri. In [useListPages](../web/src/shared/list/useListPages.ts)
usare `nextCursor` per proseguire anche se il totale iniziale diventa obsoleto. Un aggiornamento può spostare
una RdS già vista. Deduplicare per ID e offrire un aggiornamento dalla prima pagina che conservi i filtri.
Per esportazioni coerenti durante scritture concorrenti usare una vista transazionale stabile lato server.

### Fase 5. Verifica e rilascio

1. Ripetere i tre volumi con dati sbilanciati, descrizioni lunghe, termini comuni, rari e assenti, campi vuoti,
	siti consentiti e vietati. Verificare anche la Scrivania e le liste locali, che seguono percorsi diversi.
2. Confrontare vecchio e nuovo percorso sugli stessi ID, ordine, totali, opzioni e CSV. Provare due operatori,
	inserimenti tra pagine, cambi di filtro durante la richiesta e perdita dei permessi con popup aperto.
3. Estendere [filters.spec.ts](../web/tests/filters.spec.ts) e [tables.spec.ts](../web/tests/tables.spec.ts).
	Misurare dal browser fino al rendering con API reale, cache fredda e calda e 1, 5 e 20 operatori simultanei.
	Raccogliere almeno 100 osservazioni per scenario e distinguere attesa di digitazione e latenza della risposta.
4. Come obiettivo iniziale da validare, puntare a p95 sotto 300 ms per la prima pagina di una ricerca selettiva e
	150 ms per la successiva, dalla partenza HTTP al rendering. Richiedere zero differenze funzionali non approvate.
5. Attivare prima su Materiali con un interruttore per tornare al percorso precedente. Estendere a Nominativi
	e RdS solo dopo prove specifiche per dimensione delle righe, autorizzazioni e concorrenza.

## 4. Implementazione e verifiche

Tabelle ed elenco RdS usano richieste cancellabili, cursori e un solo conteggio all’apertura di ogni ricerca.
I popup paginati leggono 100 opzioni per volta. Le esclusioni e il testo di “Solo risultati” occupano spazio
proporzionale alle eccezioni selezionate. Per le righe remote oltre quota 250, la lista sostituisce i blocchi
lontani con segnaposto misurati e conserva il blocco con il focus. La cache di dieci secondi è limitata allo
stato dei materiali senza ricerca o altri filtri e separata per utente. I dati modificabili vengono riletti.

La [migrazione 26](../db/migrations/00026_list_search.sql) richiede che PostgreSQL disponga di `pg_trgm` e
che il ruolo di migrazione possa abilitarlo. L’indice GIN include anche codice, stato e unità per mantenere la
ricerca trasversale. Il secondo indice supporta l’ordine delle RdS. Pianificare la creazione in una finestra
adatta al volume del catalogo, perché la creazione ordinaria degli indici può bloccare le scritture.

### Nuova API, millisecondi via HTTP locale

| Operazione                   | 10.000 | 100.000 | 1.000.000 |
|------------------------------|-------:|--------:|----------:|
| Prima pagina con totale      |   4,16 |    5,66 |     61,23 |
| Pagina dopo il codice al 90% |   3,43 |    3,45 |      2,96 |
| Ricerca “valvola” con totale |   7,65 |    3,24 |      4,72 |
| Filtro Stato                 |   4,41 |   15,38 |    118,26 |
| Primi 100 codici             |   2,23 |    2,19 |      2,31 |

Mediana di cinque richieste dopo una di riscaldamento. Cluster dedicato con tutte le migrazioni applicate,
stesse formule dei dati iniziali, caricamento incrementale e `VACUUM ANALYZE` dopo ogni volume. Il client Node
ha aperto una connessione HTTP locale per richiesta, usando una sessione amministrativa di prova. Il tempo
comprende API Go, PostgreSQL, trasferimento e parsing JSON, senza rendering. Le misure della sezione 2 usano
EXPLAIN e un diverso perimetro di misura. Evitare rapporti di accelerazione diretti fra le due serie.

Il primo blocco di codici misura 1.329 byte a tutti i volumi. Prima si trasferivano 14.000.013 byte al milione.
Il cursore evita di ripetere il conteggio e di attraversare le 900.000 chiavi precedenti. Il menu Stato resta
il caso più costoso fra quelli provati, perché determinare gli otto stati distinti richiede ancora di esaminare
il catalogo. Il test di ricerca trova esattamente 10, 100 e 1.000 materiali.

### Concorrenza sulla ricerca “valvola” al milione

| Richieste simultanee | p50 in ms | p95 in ms |
|----------------------|----------:|----------:|
| 1                    |      4,88 |      6,95 |
| 5                    |     10,13 |    111,92 |
| 20                   |     17,69 |    263,76 |

Ogni livello comprende 100 richieste con la stessa sessione. Restano da misurare il rendering su rete aziendale,
sessioni con autorizzazioni diverse in parallelo e ricerche comuni su dati sbilanciati. I test funzionali coprono
accessi permessi e negati, cursori, caratteri letterali, filtri collegati, esportazione e ripristino del focus.

Su PostgreSQL 17 sono passati `go test -count=1 ./...` con `TEST_DATABASE_URL` e la sequenza Goose
`up`, `down`, `up`. La build web e gli 11 test Playwright di filtri e tabelle sono passati in Edge.
Impostando `LONG_LIST_TEST=1`, la prova di scorrimento usa 10.000 righe simulate e verifica tutti i 400 cursori
di partenza, il focus, meno di 350 righe nel DOM a fondo lista e il ritorno alla prima riga senza altre richieste.
Le prove di modifica dei nominativi, CSV e salvataggio RdS usano l’API e un database di prova reali.

### Differenze rispetto al piano originale

- “Solo risultati” memorizza una regola dinamica. Un nuovo valore compatibile può entrare nella selezione anche
	dopo il clic. Il CSV valuta la regola al momento della lettura e mantiene lo stesso snapshot fino alla fine.
- I popup remoti grandi mantengono l’ordine di PostgreSQL per attraversare le pagine. L’ordinamento italiano
	numerico rimane per le liste complete.
- I parametri `paging=cursor` e `optionLimit=100` attivano i nuovi percorsi. I client precedenti possono
	continuare a usare gli offset e la risposta completa per i valori distinti.

## 5. Altre anagrafiche ed esportazione transazionale

### Ricerca

La [migrazione 27](../db/migrations/00027_catalog_search.sql) aggiunge 14 indici GIN sulle espressioni di
ricerca delle tabelle fisiche e tre sui codici collegati di nominativi, commesse e programmi. Più cataloghi,
fra cui Intrastat, condividono `reference_entries`. La migrazione usa `pg_trgm` abilitato dalla 26.
Applicare le migrazioni prima di aggiornare l’API. La creazione degli indici può bloccare le scritture.

La [ricerca generale](../api/cmd/osiris/catalog_search.go) mantiene l’ordine dei valori della precedente proiezione
JSON, salta i null e conserva le date ISO e la ricerca letterale di percentuali e trattini bassi. Per le sedi
destinatario, la ricerca di “Filiale ZXPARENT” può coinvolgere sia il nome della sede sia il codice nominativo.

```mermaid
flowchart TD
	A[Parola più lunga della frase] --> B[Indice dei campi della sede]
	A --> C[Indice del codice nominativo]
	C --> D[Sedi collegate al nominativo]
	B --> E[Unione degli ID senza duplicati]
	D --> E
	E --> F[Verifica della frase completa sui dati aggiornati]
	F --> G[Permessi e filtri della vista]
	G --> H[Lista oppure CSV]
```

Il codice collegato viene letto direttamente dalla tabella di origine. Una sua modifica è quindi visibile alla
ricerca successiva. I selettori RdS riusano gli indici di Materiali e Nominativi e ricontrollano i campi ammessi
prima di ordinare i risultati. Per parole brevi, frequenti o prive di trigrammi utili PostgreSQL può scegliere
una scansione. Gli indici della ricerca generale non garantiscono gli stessi tempi per ogni filtro di colonna.

### Prove su Nominativi e Sedi destinatari

PostgreSQL 17.2 locale, dati fittizi, migrazioni fino alla 27, una sede per nominativo. Ogni millesima riga ha
ragione sociale contenente “Officina”, indirizzo “Via Quarzo” e codice nominativo che inizia con “RIFX”.
Le altre righe usano “Impresa”, “Via Roma” e “CLIE”. Caricamento incrementale e `VACUUM ANALYZE` di entrambe
le tabelle a ogni volume. Mediana di cinque richieste HTTP locali autenticate dopo una di riscaldamento,
dal client Node fino al parsing JSON della prima pagina con totale. Ogni ricerca ha trovato 10, 100 e 1.000 righe.

| Ricerca in millisecondi           | 10.000 per tabella | 100.000 per tabella | 1.000.000 per tabella |
|-----------------------------------|-------------------:|--------------------:|----------------------:|
| Nominativi, “officina”            |               5,82 |                6,31 |                  8,56 |
| Sedi, “quarzo” nell’indirizzo     |              10,27 |                6,90 |                 15,54 |
| Sedi, “rifx” nel codice collegato |               6,61 |                6,77 |                 18,61 |

Al milione, due conteggi isolati con `EXPLAIN (ANALYZE, BUFFERS)` hanno usato `Bitmap Index Scan` su
`parties_search_trgm` e `parties_code_trgm` in 4,46 e 3,53 ms complessivi rispettivamente. Questi due indici e
`party_addresses_search_trgm` occupavano insieme circa 158,5 MiB. Le misure riguardano termini selettivi e
cache calda. Le altre anagrafiche sono state verificate funzionalmente senza estendere a esse questi tempi.

### CSV coerente durante le modifiche

Il pulsante invia una sola richiesta `POST /api/tables/{kind}/export`. Il [gestore Go](../api/cmd/osiris/catalog_csv.go)
condivide ricerca, filtri, direzione Intrastat e perimetro dei siti con la lista. Verifica le colonne rispetto
alla proiezione consentita e scrive le righe ordinate per codice con un buffer di 64 KiB. Il formato mantiene
BOM UTF-8, separatore punto e virgola, terminatori CRLF, virgolette e protezione dai valori simili a formule.

```mermaid
sequenceDiagram
	participant U as Operatore
	participant A as API
	participant P as PostgreSQL
	participant C as Collega
	U->>A: Esporta con i filtri correnti
	A->>P: Transazione READ ONLY REPEATABLE READ
	A->>P: SELECT ordinata delle righe autorizzate
	P-->>A: Prime righe dello snapshot
	A-->>U: Inizio del CSV
	C->>P: Modifica, elimina, inserisce e conferma
	P-->>A: Righe rimanenti dello stesso snapshot
	A->>P: COMMIT
	A-->>U: Fine della risposta e salvataggio
```

Lo snapshot parte dalla prima lettura dell’esportazione. Il file può quindi differire da una lista aperta prima.
Il limite è di cinque minuti per contenere la durata della transazione e delle connessioni lente. Se la risposta
si interrompe, il frontend segnala l’errore. Il browser attende il file completo come Blob prima del salvataggio.
Il vecchio parametro `export=true` resta disponibile per i client che chiedono pagine JSON, senza garanzia
di uno snapshot condiviso fra richieste distinte.

| Nominativi esportati | Byte ricevuti | Tempo HTTP locale |
|----------------------|--------------:|------------------:|
| 10.000               |       655.629 |             25 ms |
| 100.000              |     6.755.921 |             84 ms |
| 1.000.000            |    69.558.823 |          3.197 ms |

Una singola esportazione per volume, quattro colonne (codice, ragione sociale, città ed email). Il client Node
ha letto tutto il flusso e contato le righe, senza scrittura su disco. Il CSV completo dell’interfaccia include
più colonne. Rete, dimensione dei campi e velocità del client incidono sulla durata.

### Esito delle verifiche

- [Test di concorrenza](../api/cmd/osiris/catalog_test.go) superato. Dopo il primo blocco di un CSV da 4.000
	righe, una seconda connessione ha modificato la riga 3.999, eliminato la 4.000 e inserito la 4.001.
	Il primo CSV ha conservato i dati iniziali. Il secondo ha mostrato tutte e tre le modifiche.
- Superati `go test -count=1 ./...` con database dedicato e Goose `up`, `down`, `up` sulla migrazione 27.
	Verificati accesso amministrativo, siti esclusi, direzione, colonne non ammesse, filtri, date e valori vuoti.
- Superati `npm run build` e 11 test Playwright in Edge su [filtri](../web/tests/filters.spec.ts) e
	[tabelle](../web/tests/tables.spec.ts), senza test saltati. Il test di download verifica la ricerca inviata,
	il nome del file, le intestazioni, il numero di righe e il contenuto dopo la modifica del nominativo.
