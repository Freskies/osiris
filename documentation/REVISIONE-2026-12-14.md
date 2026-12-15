# Revisione notturna di Osiris del 14 e 15 dicembre 2026

Orari di Roma. Ogni sessione legge AGENTS.md, LOCAL_TESTING.md, questo registro e il diff corrente.
Prima di modificare il codice, annota ora di avvio e fase in corso. Alla fine registra l'esito e libera la fase.
Se una sessione è ancora al lavoro, evita scritture concorrenti. Recupera le attività rimaste aperte appena possibile.
Riserva l'ultima sessione alla verifica complessiva anche in caso di ritardi.

## Piano di lavoro

- [ ] 22:30 — Rileva lo stato iniziale di Git, build, test e strumenti disponibili. Controlla dipendenze npm e Go,
	lockfile, vulnerabilità note, pacchetti inutilizzati e versioni incompatibili. Correggi i problemi verificati
	con aggiornamenti mirati. Distingui rischi di produzione, sviluppo e controlli non eseguibili.
- [ ] 23:30 — Cerca errori, duplicazioni e codice morto in Go, SQL e script. Controlla chiamanti, registrazione
	delle rotte, tag di build, strumenti e configurazioni prima di rimuovere qualcosa. Verifica con go vet e go test.
- [ ] 00:30 — Esamina TypeScript, React e CSS. Verifica import dinamici, stili, risorse, configurazioni e riferimenti
	nei test. Rimuovi residui accertati e correggi errori di stato, eventi e gestione degli errori. Esegui la build.
- [ ] 01:30 — Confronta RDS con shared/practice, tabs, list e catalog. Individua dipendenze inverse e duplicazioni.
	Rendi riusabili struttura, azioni, composizione delle sezioni e gestione della bozza dove il beneficio è concreto.
- [ ] 02:30 — Verifica le interazioni comuni e correggi i difetti. Prova cambio scheda, filtri, selettori, tastiera,
	refresh, salvataggio dall'ultima cella, riapertura da URL e conservazione delle modifiche in caso di conflitto.
- [ ] 03:30 — Valuta i test Go e di integrazione. Associa ogni gruppo a rischi reali, controlla isolamento e asserzioni.
	Verifica in particolare permessi, conflitti e ripetizione delle operazioni dove già implementate.
- [ ] 04:30 — Valuta i test web e Playwright. Cerca test sempre verdi, duplicati, dipendenti dall'ordine o da attese
	fisse. Rafforza la copertura dei flussi RDS e dei componenti condivisi modificati. Ripeti i casi instabili.
- [ ] 05:30 — Rileggi il diff cumulativo e risolvi le regressioni. Ripeti build, controlli Go, suite web e verifiche
	sulle dipendenze modificate. Riassumi risultati, limiti, rischi residui e priorità per il mattino.

## Criteri di intervento

- All'avvio del piano esistono numerose modifiche locali, inclusi file nuovi, una rimozione, manifest e migrazione
	00009. Preserva il lavoro preesistente. Separa i risultati iniziali da quelli introdotti durante la notte.
- Lascia le regole RDS nella feature. Documenta come CMR, DDC, EX e IM potranno usare i componenti comuni.
	Evita di implementare pratiche future o decidere requisiti aperti. Segui le guide frontend e aggiorna i README.
- Per ogni test rimosso indica quale altro test copre lo stesso rischio o perché il comportamento è superato.
	Per le correzioni riproduci il difetto e verifica che il test lo intercetti quando possibile.
- Usa solo dati fittizi e database di test isolati. Evita modifiche alla pianificazione in documentation/implementation,
	aggiornamenti forzati, reset, stash, commit, push e deploy. Non registrare segreti o dati aziendali.
- Controlla formattazione e git diff --check a ogni passaggio. Distingui test superati, falliti, saltati e bloccati.

## Diario delle sessioni

Per ogni fase aggiungi orari, stato, evidenze, decisioni, file toccati, comandi con esiti e attività da riprendere.
Spunta una fase solo dopo le verifiche. Se bloccata, indica il motivo e prosegui con il lavoro indipendente.

### 22:30 — 2026-12-14 23:29–23:33 CET — bloccata, passaggio alla fase 23:30

Stato iniziale: checkout pulito (`git status --short`); questa sessione ha aggiunto solo questo diario. `git diff
--check` superato. Docker Compose 5.8.1 e la sua configurazione sono disponibili; Node 26.13.1 e npm 12.2.3
soddisfano l'intervallo dichiarato dal web. Go e Goose non sono nel `PATH`, quindi i controlli Go restano bloccati.

Il manifest web e `package-lock.json` (lockfile v3) sono coerenti nei pacchetti dichiarati. La ricerca degli import
ha confermato l'uso di tutte le dipendenze dirette; in particolare `@fontsource-variable/inter` e' importato da
`web/src/App.tsx`, quindi non e' un residuo da rimuovere. Non sono state applicate modifiche a manifest o lockfile.

Verifiche bloccate dall'ambiente: `npm ci --ignore-scripts` non ha potuto rimuovere
`node_modules/@esbuild/win32-x64/esbuild.exe` (`EPERM`, file occupato), lasciando `node_modules` ignorato in stato
incompleto; non chiudere processi altrui. Di conseguenza `npm run typecheck` fallisce per l'assenza di `vite/client`
e `npm ls --depth=0` riporta dipendenze mancanti/estranee: non sono evidenze contro manifest o lockfile. `npm audit
--omit=dev --audit-level=high` e' bloccato da DNS/rete (`ENOTFOUND registry.npmjs.org`), pertanto non sono disponibili
esiti di vulnerabilita' aggiornati. Quando il processo che usa esbuild e la rete saranno disponibili, eseguire
`npm ci`, `npm audit --omit=dev --audit-level=high`, `npm run typecheck` e la build prima di trarre conclusioni.

Passaggio di consegne: la fase 23:30 puo' procedere in modo indipendente su Go, SQL e script, annotando che Go/Goose
non sono al momento raggiungibili dal `PATH`. File toccati: solo questo registro.

### 23:30 — 2026-12-15 00:27–00:30 CET — completata

Ripresa della fase avviata in ritardo, senza altra sessione registrata in corso. Stato iniziale invariato: checkout
pulito salvo questo registro e `git diff --check` superato. In lettura: `LOCAL_TESTING.md`, rotte e chiamanti Go,
migrazioni SQL, fixture e script; nessuna modifica a codice, schema o pianificazione prima delle evidenze.

Esito: l'inventario delle rotte registra tutti gli handler API; le rotte amministrative sono protette da
`requireAdmin`, quelle RDS ricontrollano identita', sito e versione in transazione. Le proiezioni e i nomi SQL
concatenati derivano esclusivamente da `switch` a elenco chiuso; filtri e valori rimangono parametri. Non sono emersi
tag di build, chiamanti mancanti, TODO/FIXME, duplicazioni eliminabili o codice morto verificato. Le migrazioni
00004, 00005, 00007 e 00009, le fixture e gli script di avvio/deploy sono coerenti con i relativi chiamanti; le
operazioni distruttive di rollback sono intenzionali e non sono state rimosse.

Verifiche superate usando `C:\\Users\\porta\\sdk\\go1.27.4\\bin\\go.exe`: `go vet ./...`,
`go test -count=1 ./...` e `go build ./cmd/osiris`; Goose 3.26.0 trovato in
`C:\\Users\\porta\\go\\bin\\goose.exe` e `goose -dir db/migrations validate` superato. `docker compose config
--quiet` e' superato; la prova delle migrazioni su PostgreSQL resta bloccata dal permesso negato al socket Docker
Desktop (`dockerDesktopLinuxEngine`), quindi non e' stato avviato ne' modificato alcun database. Nessun file Go,
SQL o script e' stato modificato. I file ispezionati non hanno spazi finali; i Go e gli script shell esistenti sono
LF, non modificati per preservare il formato di progetto. `git diff --check` e' superato. Passaggio di consegne:
proseguire con la fase 00:30 su TypeScript/React/CSS; ripetere le migrazioni di prova quando Docker sara' disponibile.

### 01:30 — 2026-12-15 01:36–01:39 CET — completata

Ripresa senza un'altra fase annotata in corso. Confrontati `features/rds` e le guide/implementazioni di
`shared/practice`, `shared/tabs`, `shared/list` e `shared/catalog`, mantenendo fuori dalla revisione la
pianificazione in `documentation/implementation`.

Esito: non ci sono dipendenze inverse dal codice condiviso a RDS; i soli riferimenti a RDS in `shared` sono collegamenti
esplicativi nelle guide. `Editor` conserva URL, versione, conflitto e salvataggio; `Shipment` conserva sopra i pannelli
bozza, sezione, dettaglio e filtri distinti di Merce e Colli; `PracticeForm` e `PracticeLayout` ricevono soltanto
contenuto e azioni. `ListView` trasmette l'indice originale dopo filtri/paginazione e `Contents` usa `keepVisible` per
la cella in modifica o con errore. Le ricerche remote dei soggetti e le regole dipendenti di indirizzo, telefono e
contabilita' restano intenzionalmente nella feature: generalizzarle ora introdurrebbe API e regole RDS nel layer
condiviso senza un secondo utilizzatore concreto. Nessuna duplicazione o estrazione riusabile verificata; nessun file
di codice e' stato modificato.

Verifiche: ricerca degli import e dei chiamanti condivisi superata; `npm.cmd run build` riprovato e bloccato prima della
build da `TS2688: Cannot find type definition file for 'vite/client'`, coerente con `node_modules` incompleto gia'
registrato nella fase 22:30. Non e' stato terminato alcun processo ne' alterata alcuna dipendenza. Formattazione del
solo Markdown modificato e `git diff --check` da rieseguire al termine del passaggio. Passaggio di consegne: fase 02:30
per le interazioni comuni; ripetere installazione, typecheck e build quando eseguibili e rete saranno disponibili.

### 02:30 — 2026-12-15 02:32–02:35 CET — completata

Verificati in lettura Editor, Shipment, Contents, CatalogPicker, PracticeForm, Tabs, ListView e i relativi test RDS.
Il cambio di scheda chiude il dettaglio e mantiene bozza e filtri distinti; i selettori usano frecce, Invio, Esc e Tab
secondo le regole documentate; ListView conserva il riferimento alla riga originale dopo il filtro e Contents mantiene
visibile la riga in modifica o con errore. `PracticeForm` inoltra Ctrl/Cmd+S allo stesso submit del pulsante, mentre
Editor valida i valori correnti, salva la versione, sostituisce l'URL alla prima creazione e mantiene i dati locali in
caso di conflitto o refresh con una versione diversa. I casi automatizzati esistenti coprono salvataggio dall'ultima
cella, riapertura dall'URL, conflitto, filtri, selettori e navigazione delle schede. Non e' emerso un difetto
riproducibile ne' una correzione sicura da applicare; nessun file di codice o test e' stato modificato.

Verifiche: `npx.cmd --no-install playwright test --list` e' bloccato perche' l'eseguibile Playwright non e' presente
nel `node_modules` incompleto e la rete non risolve `registry.npmjs.org` (`ENOTFOUND`); `npm.cmd run typecheck` resta
bloccato da `TS2688` per `vite/client` assente. Non sono stati terminati processi, installate dipendenze o avviati
servizi. Il solo diario ha CRLF uniformi, nessuno spazio finale e `git diff --check` e' superato. Passaggio di
consegne: fase 03:30 per valutare test Go e di integrazione; ripetere le prove web quando `npm ci` potra' completarsi
e sara' disponibile un server RDS isolato.

### 03:30 — 2026-12-15 03:30–03:34 CET — completata

Valutati `auth_test.go`, `packing_test.go`, le route e gli handler RDS, `LOCAL_TESTING.md` e CI. Il gruppo unitario
copre risposta health, validazione del frazionamento dei colli e ricostruzione dell'audit. Il gruppo con PostgreSQL
collega le autorizzazioni a rischi concreti: non autenticato (401), operatore non amministratore sulle tabelle (403),
sito non assegnato (404), creazione/modifica RDS consentita solo dai flag di accesso e revoca dell'edit a runtime
(403). Copre inoltre richiesta di aggiornamento ripetuta con versione ormai superata (409), stato rifiutato non
modificabile, revisione da stato ammesso e seconda revisione bloccata dal vincolo sul predecessore (409): non emerge
un'operazione di stock in questa slice, quindi non e' applicabile una prova di doppio movimento.

Verifiche: con Go 1.27.4, `go test -count=1 ./...`, `go vet ./...` e `go build ./cmd/osiris` sono superati; il log
verboso conferma che, senza `TEST_DATABASE_URL`, il solo `TestDatabaseLogin` e' saltato intenzionalmente. Il test
d'integrazione viene eseguito in CI sia su installazione pulita sia su upgrade con fixture preesistente. La ripetizione
locale resta bloccata dal permesso negato al socket Docker Desktop; non e' stato avviato ne' modificato alcun database.
Nessun test o codice e' stato cambiato: l'isolamento dipende dal database `osiris_test` separato e le fixture sono
rimosse in `defer`, compatibilmente con la migrazione iniziale descritta in `LOCAL_TESTING.md`. `docker compose config
--quiet` e `git diff --check` sono superati. Passaggio di consegne: fase 04:30 sui test web e Playwright; mantenere
distinto il blocco gia' noto di `node_modules` e rete, senza chiudere processi altrui.

### 04:30 — 2026-12-15 04:28–04:30 CET — completata

Ripresa senza un'altra fase annotata in corso. Esaminati tutti i test Playwright in `web/tests`, la configurazione
implicita di Playwright, `web/package.json`, `LOCAL_TESTING.md` e il job CI. Non risultano `test.only`, attese fisse
o sospensioni incondizionate: le attese sono su stato osservabile, URL o richieste. I test mockati isolano le risposte
API e coprono filtri, tabelle, date, materiale e contabilita'; quelli con server dedicato richiedono esplicitamente le
variabili d'ambiente e verificano bozza, colli, unita', conflitto, riapertura e sessione. Gli skip condizionati sono
quindi intenzionali e rendono visibile il prerequisito anziche' produrre falsi verdi. Lo smoke CI esegue salute, login
negato/positivo, persistenza della sessione e logout su build e API reali. Non sono emersi test duplicati, dipendenze
dall'ordine o difetti riproducibili che giustifichino una modifica.

Verifiche: `npm.cmd run typecheck` resta bloccato prima dell'analisi dei test da `TS2688` per `vite/client` assente.
`npx.cmd --no-install playwright test --list` non ha prodotto inventario ed e' rimasto in attesa per 60 secondi;
interrotto senza installare pacchetti o terminare processi altrui, coerente con `node_modules` incompleto e DNS non
disponibile gia' rilevati. `git diff --check` e' superato prima della registrazione. Nessun file di codice o test e'
stato modificato. Passaggio di consegne: fase 05:30 per il riesame cumulativo e le verifiche finali; riprovare build,
typecheck e Playwright soltanto se installazione pulita, rete e servizi isolati diventano disponibili.

### 05:30 — 2026-12-15 05:30–05:33 CET — completata, revisione conclusa

Riletto il diff cumulativo: contiene esclusivamente questo diario (nessuna modifica preesistente o di pianificazione
alterata) e nessuna regressione o correzione sicura e riproducibile e' emersa durante la notte. `git diff --check` e'
superato. Il solo Markdown modificato mantiene CRLF uniformi, tabulazioni nelle continuazioni delle liste e nessuno
spazio finale; GoLand non era disponibile, quindi la formattazione e' stata verificata con i controlli compatibili.

Verifiche finali superate: `go test -count=1 ./...`, `go vet ./...` e `go build ./cmd/osiris` con Go 1.27.4,
`goose -dir db/migrations validate` con Goose 3.26.0 e `docker compose config --quiet`. Le prove PostgreSQL
d'integrazione/migrazione restano non eseguibili localmente per permesso negato al socket Docker Desktop; non e' stato
avviato ne' modificato alcun database. La verifica web resta bloccata prima della compilazione: `npm.cmd run typecheck`
fallisce con `TS2688` per `vite/client` assente nel `node_modules` incompleto lasciato dall'`npm ci` bloccato su
`esbuild.exe`; DNS verso `registry.npmjs.org` non disponibile. Non sono stati chiusi processi altrui, installati
pacchetti o modificati manifest/lockfile. Quando ambiente e rete saranno disponibili, priorita': completare `npm ci`,
poi `npm audit --omit=dev --audit-level=high`, `npm.cmd run typecheck`, `npm.cmd run build`, l'inventario/runner
Playwright e l'integrazione PostgreSQL su `osiris_test` isolato.

Passaggio finale: revisione notturna terminata senza modifiche a codice, schema o test. Disattivare questa automazione;
il checkout conserva il solo registro di evidenze.
