# Osiris | Revisione backend e imballi RDS del 15 e 16 dicembre 2026

Orari di Roma. Priorità alla correttezza del backend. Lavora sul checkout locale secondo AGENTS.md e LOCAL_TESTING.md.
Leggi il diario e il diff prima di iniziare. Registra fase, ora di inizio e fine, problemi riprodotti, file modificati,
comandi, esiti, limiti e prossimi passi. Spunta le fasi verificate. Se un'altra fase è ancora attiva, evita scritture
concorrenti. Recupera eventuali ritardi in ordine di priorità. Chiudi entro le 06:00, riservando tempo al riepilogo.

## Sessioni

- [ ] 20:10 — Rileva lo stato iniziale di Git e dei test. Rileggi i blocchi della notte precedente e riprova Go,
	PostgreSQL di test, build web e Playwright. Verifica prima gli strumenti locali senza svuotare node_modules.
	Cerca refusi nei messaggi, nei nomi e nei contratti Go, SQL e TypeScript. Correggi quelli verificati.
- [ ] 21:10 — Rimuovi codice obsoleto e duplicazioni nel backend. Verifica riferimenti da route, JSON, SQL, build tag,
	script, test e migrazioni prima di rimuovere simboli. Controlla errori ignorati, risorse aperte e uso del contesto.
- [ ] 22:10 — Esamina autorizzazioni per azione, sede e reparto, transazioni, scritture contemporanee, audit e versioni.
	Prova accessi consentiti e negati, retry, annullamento, approvazioni e salvataggi concorrenti. Correggi con test.
- [ ] 23:10 — Prova input limite e incoerenti per righe, quantità decimali, identificativi, campi mancanti e stati RDS.
	Riesegui i controlli pertinenti. Registra la decisione motivata sul passaggio agli imballi.
- [ ] 00:10 — Se pronti, estendi il modello esistente dei colli e la validazione Go con test. Allinea i tipi TS,
	verifica la persistenza e la compatibilità delle bozze esistenti. Copri sia salvataggio completo sia solo colli.
- [ ] 01:10 — Costruisci la vista gerarchica in Colli / Imballi con rettangoli, Box ID, MEM e creazione guidata.
	Conserva i dati e i comandi già presenti, inclusi misure, pesi e sovrapponibilità.
- [ ] 02:10 — Implementa il popup della merce con selezione dalle righe della RDS, quantità, residui, modifica,
	rimozione, conferma e annullamento. Verifica ripartizioni fra più colli e salvataggio dalla cella attiva.
- [ ] 03:10 — Completa trascinamento, annidamento, estrazione e spostamento tra contenitori. Prova anche tastiera,
	destinazioni vietate, annullamento e spostamento di un intero sottoalbero.
- [ ] 04:10 — Prova il flusso completo in Playwright e con API su dati fittizi. Verifica firma, permessi, conflitti,
	salvataggio e riapertura da URL. Correggi le regressioni e aggiorna le guide interessate.
- [ ] 05:10 — Verifica il diff cumulativo, go test -count=1 ./..., go vet ./..., build Go, npm.cmd run build e test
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
