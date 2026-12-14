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
