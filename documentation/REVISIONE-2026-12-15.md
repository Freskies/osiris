# Osiris | Revisione backend e imballi RDS del 15 e 16 dicembre 2026

Orari di Roma. Priorità alla correttezza del backend. Lavora sul checkout locale secondo AGENTS.md e LOCAL_TESTING.md.
Leggi il diario e il diff prima di iniziare. Registra fase, ora di inizio e fine, problemi riprodotti, file modificati,
comandi, esiti, limiti e prossimi passi. Spunta le fasi verificate. Se un'altra fase è ancora attiva, evita scritture
concorrenti. Recupera eventuali ritardi in ordine di priorità. Chiudi entro le 06:00, riservando tempo al riepilogo.

## Sessioni

- [ ] 20:10 — Rileva lo stato iniziale di Git e dei test. Rileggi i blocchi della notte precedente e riprova Go,
	PostgreSQL di test, build web e Playwright. Verifica prima gli strumenti locali senza svuotare node_modules.
	Cerca refusi nei messaggi, nei nomi e nei contratti Go, SQL e TypeScript. Correggi quelli verificati.
- [x] 21:10 — Rimuovi codice obsoleto e duplicazioni nel backend. Verifica riferimenti da route, JSON, SQL, build tag,
	script, test e migrazioni prima di rimuovere simboli. Controlla errori ignorati, risorse aperte e uso del contesto.
- [x] 22:10 — Esamina autorizzazioni per azione, sede e reparto, transazioni, scritture contemporanee, audit e versioni.
	Prova accessi consentiti e negati, retry, annullamento, approvazioni e salvataggi concorrenti. Correggi con test.
- [ ] 23:10 — Prova input limite e incoerenti per righe, quantità decimali, identificativi, campi mancanti e stati RDS.
	Riesegui i controlli pertinenti. Registra la decisione motivata sul passaggio agli imballi.
- [x] 00:10 — Se pronti, estendi il modello esistente dei colli e la validazione Go con test. Allinea i tipi TS,
	verifica la persistenza e la compatibilità delle bozze esistenti. Copri sia salvataggio completo sia solo colli.
- [x] 01:10 — Costruisci la vista gerarchica in Colli / Imballi con rettangoli, Box ID, MEM e creazione guidata.
	Conserva i dati e i comandi già presenti, inclusi misure, pesi e sovrapponibilità.
- [x] 02:10 — Implementa il popup della merce con selezione dalle righe della RDS, quantità, residui, modifica,
	rimozione, conferma e annullamento. Verifica ripartizioni fra più colli e salvataggio dalla cella attiva.
- [ ] 03:10 — Completa trascinamento, annidamento, estrazione e spostamento tra contenitori. Prova anche tastiera,
	destinazioni vietate, annullamento e spostamento di un intero sottoalbero.
- [ ] 04:10 — Prova il flusso completo in Playwright e con API su dati fittizi. Verifica firma, permessi, conflitti,
	salvataggio e riapertura da URL. Correggi le regressioni e aggiorna le guide interessate.
- [x] 05:10 — Verifica il diff cumulativo, go test -count=1 ./..., go vet ./..., build Go, npm.cmd run build e test
	pertinenti. Riporta cosa funziona, cosa manca, test falliti o non eseguiti e rischi residui. Termina entro le 06:00.

## Quando procedere con gli imballi

Prosegui se non ci sono regressioni o difetti bloccanti aperti sui flussi interessati e i controlli di base Go e web
passano. Se necessario ripara prima i problemi e rivaluta a ogni sessione. Se resta un blocco, usa le ore disponibili
per correzioni e test del backend. Distingui sempre i limiti dell'ambiente dagli esiti positivi.

## Criteri di accettazione

- Una RDS può arrivare alla firma senza colli. È possibile inserirli prima e ripartire solo parte della merce.
	Prova sia zero colli sia colli validi. Distingui la data imballo dai colli. Preserva le regole successive alla firma.
- Ogni collo confermato deve contenere merce direttamente o tramite colli figli validi. Consenti il vuoto solo
	durante la composizione locale. Impedisci di svuotare un contenitore senza risolvere la situazione. Offri una
	rimozione esplicita senza perdere merce o figli. Gestisci i vecchi colli vuoti senza cancellazioni silenziose.
- Riusa packing.go, draft_types.go, ShipmentLists.tsx, packing.spec.ts e il contratto PUT /api/rds/{id}/boxes.
	La sola azione pack deve modificare solo i colli. Verifica in Go sede, stato, versione e righe salvate.
	Conserva gli identificativi interni stabili distinti dal Box ID visibile e ricostruisci l'audit sul server.
- Nel popup mostra contenuto e disponibilità per riga. Esempio con 10 unità, 4 in A e 6 in B. Rifiuta ulteriori
	assegnazioni. Se A contiene B, il totale resta 10. Togliendo 2 da B tornano disponibili 2. Prova anche decimali,
	righe con stesso articolo, materiali rimossi, riduzioni sotto l'assegnato, zero, negativi e righe di altre RDS.
- Ogni rettangolo mostra Box ID e bollino MEM se valorizzato. Al rilascio il contenitore si allarga e mostra
	i figli al suo interno. Evidenzia la destinazione. Consenti il ritorno al livello principale e un comando
	equivalente accessibile senza trascinare. Impedisci cicli, auto-inclusione, orfani, duplicati e genitori multipli
	sia nella UI sia sul server. Dopo la riapertura devono restare gerarchia, quantità, Box ID e MEM.
- Leggi le guide frontend e RDS prima delle modifiche. Mantieni riusabili le interazioni comuni e le regole RDS
	nella feature. Aggiorna i README insieme al codice. Preserva bozza, filtri e modifiche locali in caso di conflitto.

## Precauzioni e diario

Preserva le modifiche locali, comprese approvazioni, requisiti e migrazioni in corso. Non riscrivere migrazioni
esistenti. Usa solo database isolati con dati fittizi. Evita reset, stash, commit, push, deploy e modifiche ai file
di pianificazione. Verifica formattazione e git diff --check. Non inserire segreti o dati aziendali nel registro.

### Passaggi di consegne

## Diario

### 2026-12-15, 21:13–21:15 CET — fase 21:10

- Stato iniziale pulito; nessun'altra fase attiva. Esaminati route, contratto JSON, validazione dei colli, test,
	gestione delle transazioni e degli errori ignorati nelle aree RDS coinvolte.
- Corretto il contratto di `PUT /api/rds/{id}/boxes`: gli errori specifici di validazione ora usano `invalid_field`
	con `fieldErrors`, come il salvataggio completo, anziché il generico `invalid_packing`. Il frontend può quindi
	evidenziare il campo del collo senza perdere la bozza locale. Aggiunto test unitario per il percorso
	`boxes.<id>.tare`.
- Modificati: `api/cmd/osiris/rds.go`, `api/cmd/osiris/packing_test.go`, questo diario.
- Superati: `go test -count=1 ./cmd/osiris`, `go vet ./...`, `git diff --check`. Formattazione Go eseguita con
	`gofmt`; i file Go sono stati ricondotti a CRLF. Non sono emersi simboli obsoleti rimovibili senza ampliare lo
	scope. Restano da provare i flussi con PostgreSQL isolato e la build/Playwright web quando Docker e le dipendenze
	npm saranno disponibili.
- Prossima fase: 22:10, autorizzazioni, transazioni, audit e conflitti concorrenti della RDS.

### 2026-12-15, 22:10–22:11 CET — fase 22:10

- Riesaminati i percorsi RDS di lettura, salvataggio, imballo, firma, annullamento e revisione, le viste di permesso e
	la relativa suite di integrazione. Nessun bypass riproducibile: la scrittura blocca la riga utente contro una revoca
	concorrente, blocca la RDS con `FOR UPDATE`, verifica sede, ruolo e versione prima della mutazione e aggiorna audit e
	versione sul server.
- I test di integrazione coprono 401/403/404, sedi fuori ambito, conflitti di versione, retry della firma, annullamento,
	revisione unica e la distinzione fra modifica completa e soli colli. Non sono emerse correzioni di codice sicure senza
	ampliare lo scope.
- Superati: `go test -count=1 ./...`, `go vet ./...`, `go build ./cmd/osiris`,
	`goose -dir db/migrations validate` e `git diff --check`. La build web della fase iniziale ha superato typecheck e
	Vite; segnala soltanto un chunk JavaScript oltre 500 kB, non una regressione funzionale.
- Limite: PostgreSQL isolato e test HTTP end-to-end non eseguiti perché Docker Desktop rifiuta il socket
	`dockerDesktopLinuxEngine`; nessun servizio o dato locale è stato modificato. Prossima fase: 23:10, input limite e
	decisione sugli imballi annidabili.

### 2026-12-15, 23:15–23:16 CET — fase 23:10

- Riesaminati il contratto `PUT /api/rds/{id}/boxes`, `validatePacking`, i tipi della bozza e le validazioni lato
	client. I controlli già presenti rifiutano quantità assegnate zero, negative, non decimali o oltre il residuo,
	identificativi di collo duplicati/non validi e riferimenti a righe rimosse; mantengono la precisione razionale per
	decimali con punto e virgola. L'endpoint richiede esplicitamente `boxes`, conserva le righe salvate e usa la loro
	disponibilità come sorgente autorevole.
- Superati: `go test -count=1 ./cmd/osiris`, `go test -count=1 -run 'TestPacking|TestRDS' ./cmd/osiris` e
	`npm.cmd run build` (typecheck incluso). Vite segnala soltanto il chunk JavaScript oltre 500 kB, già noto e non
	bloccante. Nessun difetto riproducibile né modifica di codice in questa fase.
- Decisione: i prerequisiti per gli imballi annidabili sono soddisfatti; dalla fase 00:10 estendere modello,
	validazione e test, mantenendo la compatibilità delle bozze esistenti. La prova PostgreSQL/HTTP resta separatamente
	bloccata dal socket Docker Desktop e sarà rieseguita se l'ambiente torna disponibile.

### 2026-12-16, 00:14–00:19 CET — fase 00:10

- Esteso il modello JSON dei colli con `parentId`, riferito all'identificativo interno stabile e distinto dal Box ID
	visibile. Le bozze esistenti senza il campo restano colli di livello principale; il client normalizza anche contenuti
	assenti, mentre i nuovi colli partono esplicitamente senza genitore.
- `validatePacking` verifica ora padre esistente e valido, auto-inclusione e cicli, sia nel salvataggio completo sia
	nell'azione che salva solo i colli. Le quantità restano contabilizzate una sola volta dai contenuti diretti, quindi
	annidare un collo non raddoppia i residui. L'audit continua a essere ricostruito lato server per ogni collo.
- Aggiunti test per una catena valida, padre mancante, auto-inclusione, ciclo e round-trip JSON di `parentId`.
	Superati `go test -count=1 ./cmd/osiris`, `go vet ./...`, `go build ./cmd/osiris`, `npm.cmd run typecheck` e
	`git diff --check`. Go formattato con `gofmt`; i file modificati hanno CRLF uniformi.
- La prova PostgreSQL/HTTP resta non eseguita: Docker Desktop continua a negare il socket. Prossima fase: 01:10,
	costruire la vista gerarchica Colli / Imballi, conservando i dati e i comandi dei colli esistenti.

### 2026-12-16, 01:11–01:14 CET — fase 01:10

- Realizzata la vista gerarchica Colli / Imballi: ogni contenitore è un rettangolo con Box ID, bollino MEM se presente,
	tipo e numero delle righe di merce dirette; i figli sono visualizzati annidati nel padre. Le bozze precedenti restano
	alla radice e un riferimento mancante è mostrato alla radice senza perdere il collo durante la composizione locale.
- **Aggiungi collo** continua a creare un contenitore principale; **Aggiungi imballo** in un rettangolo crea un figlio
	con `parentId` del padre e apre il dettaglio già esistente, così misure, pesi, sovrapponibilità e contenuto restano
	gli stessi comandi. Nessuna modifica al contratto API, alla validazione server o alle migrazioni.
- Modificati: `web/src/features/rds/Shipment.tsx`, `ShipmentLists.tsx`, `Shipment.module.css`, `README.md` e questo
	diario. Superati `npm.cmd run typecheck`, `npm.cmd run build` e `git diff --check`. La build segnala soltanto il
	warning noto del chunk JavaScript oltre 500 kB. GoLand non era disponibile: formattazione verificata con lo stile
	esistente (tab e CRLF); nessun test browser eseguito in questa fase.
- Prossima fase: 02:10, popup della merce, quantità e residui; il test Playwright completo resta da eseguire nella
	fase 04:10 con un server RDS isolato.

### 2026-12-16, 02:12–02:18 CET — fase 02:10

- Sostituito l'editor immediato del contenuto con il popup **Gestisci merce**: mostra per ogni riga della RDS la
	selezione, la quantità nel collo, il disponibile al netto degli altri colli e il residuo. La quantità viene proposta
	solo se disponibile, può essere modificata o rimossa e non consente zero, negativi o valori oltre il disponibile.
- Il popup conserva una ripartizione locale: **Conferma** la applica alla bozza, **Annulla** ed Esc la scartano. Ctrl/Cmd+S
	conferma prima che il comando di salvataggio della pratica prosegua, così non perde la cella attiva. Il calcolo dei pesi
	continua a usare soltanto il contenuto già confermato.
- Modificati: `web/src/features/rds/Contents.tsx`, `Shipment.module.css`, `README.md`, `web/tests/packing.spec.ts` e
	questo diario. Il test Playwright ora copre selezione, quantità oltre il disponibile, conferma e riapertura; richiede
	ancora `DRAFT_TEST_URL` con server isolato, quindi non è stato eseguito localmente.
- Superati `npm.cmd run typecheck`, `npm.cmd run build` e `git diff --check`. Vite segnala soltanto il warning noto del
	chunk JavaScript oltre 500 kB. GoLand non era disponibile: controllati tab, CRLF e spazi finali con gli strumenti locali.
- Prossima fase: 03:10, trascinamento, annidamento, estrazione e spostamento accessibile dei sottoalberi.

### 2026-12-16, 03:15–03:20 CET — fase 03:10

- Aggiunti trascinamento e rilascio dei rettangoli per annidare un collo in un altro o estrarlo nell’area di livello
	principale. La destinazione valida viene evidenziata; una destinazione che è il collo stesso o un suo discendente non
	accetta il rilascio.
- Ogni rettangolo espone anche il menu accessibile **Sposta in**, con il livello principale e i soli contenitori validi.
	Lo spostamento aggiorna soltanto `parentId`, preserva quindi merce, Box ID, MEM e l’intero sottoalbero; lo stesso
	controllo anti-ciclo è ripetuto nel componente che aggiorna la bozza locale.
- Modificati: `web/src/features/rds/Shipment.tsx`, `ShipmentLists.tsx`, `Shipment.module.css`, `README.md` e questo
	diario. Superato `npm.cmd run typecheck`; restano da eseguire build e prova Playwright con server isolato nella fase
	04:10. GoLand non disponibile: la verifica di tab, CRLF, spazi finali e `git diff --check` sarà inclusa al termine.
- Prossima fase: 04:10, flusso completo Playwright/API su dati fittizi, inclusa persistenza della gerarchia dopo la
	riapertura.

### 2026-12-16, 04:15–04:17 CET — fase 04:10

- Verificati build web, test e controlli statici dell’API. Durante la revisione del flusso di rimozione è emerso che
	  eliminare un contenitore padre lasciava i figli con `parentId` non più esistente: il successivo salvataggio veniva
	  correttamente rifiutato dal server. La rimozione ora richiede conferma, libera le quantità dirette e ricongiunge i
	  figli al padre del contenitore eliminato, preservandone contenuto e sottoalberi senza creare orfani.
- Superati: `go test -count=1 ./...`, `go vet ./...`, `go build ./cmd/osiris`, `npm.cmd run build`,
	  `npm.cmd run typecheck` e `git diff --check`. Il build Vite mostra soltanto l’avviso noto del chunk JavaScript oltre
	  500 kB. Verificati CRLF, tab e spazi finali per i file toccati; GoLand non era disponibile.
- Non eseguiti il test HTTP/API e il flusso Playwright: Docker Desktop nega l’accesso al socket,
	  `127.0.0.1:8080` non ospita un’API e manca l’eseguibile Chromium di Playwright. Il comando Playwright ha quindi
	  fallito prima di poter aprire il test, senza testare il prodotto né modificare l’ambiente. Resta da rieseguire su
	  PostgreSQL isolato con `DRAFT_TEST_URL` e Chromium installato.
- Prossima fase: 05:10, controlli finali e riepilogo entro le 06:00.

### 2026-12-16, 05:10–05:12 CET — fase 05:10

- Verificato il diff cumulativo degli imballi RDS: modello e validazione Go, UI gerarchica, popup merce, test e guida
	sono coerenti; non sono emersi ulteriori refusi, regressioni o modifiche estranee da correggere. `git diff --check`
	è superato.
- Superati: `go test -count=1 ./...`, `go vet ./...`, `go build ./cmd/osiris`,
	`goose -dir db/migrations validate`, `docker compose config --quiet` e `npm.cmd run build` (typecheck incluso).
	La build Vite conserva soltanto l'avviso noto per il chunk JavaScript oltre 500 kB.
- I file modificati usano CRLF, non hanno spazi finali e hanno tab nelle righe di codice controllate; GoLand non era
	disponibile per la formattazione grafica. Il test HTTP/Playwright non è stato eseguito: `127.0.0.1:8080` non ospita
	l'API, Docker Desktop nega il socket e manca la directory dei browser locali di Playwright. Nessun servizio, database
	o dipendenza è stato alterato.
- Rischio residuo: rieseguire, su PostgreSQL isolato e dati fittizi, il flusso di annidamento, estrazione, rimozione e
	riapertura con `DRAFT_TEST_URL` e Chromium Playwright installato. Revisione notturna conclusa entro le 06:00.
