# Uscita Merce nazionale

Apri **Uscite merce da fare** dalla Scrivania o **Uscita Merce → RDS consolidate**. La lista propone una riga
per RDS nazionale consolidata con almeno un collo esterno libero. Puoi anche scegliere **Crea DDC** nel dettaglio
della RDS. Ogni DDC nasce da una sola RDS. Una RDS può alimentare più DDC.

1. In **Colli / Imballi** seleziona almeno un collo di livello zero. Apri la scheda per consultarlo. I colli
	interni viaggiano con il contenitore. Il loro contenuto si somma alla merce diretta del contenitore.
2. In **Merce** controlla le quantità della selezione. Se due colli contengono 4 e 6 pezzi della stessa riga,
	selezionando solo il secondo leggi 6. Selezionandoli entrambi leggi 10. Merce e imballi sono in sola lettura.
3. In **Dati Principali** modifica la copia della testata e compila il trasporto. Le correzioni rimangono nella
	DDC. Per confermare servono **Data ritiro**, **Vettore**, **Documento trasportatore** e **Aspetto colli**.
	Gli altri campi di trasporto sono facoltativi. Il numero viene assegnato alla prima scrittura con anno italiano,
	sigla della sede e progressivo globale.
4. **Salva bozza** o Ctrl/Cmd+S riserva i colli. Per cambiare la selezione modifica la bozza e salva di nuovo. **Annulla
	DDC** libera tutti i colli della bozza. **Conferma DDC** salva anche le modifiche in corso e blocca
	la pratica. La conferma è definitiva.

Qualunque operatore dell’Ufficio Ricezione e Spedizione abilitato sulla sede può creare, aggiornare, confermare
e annullare una bozza. In Scrivania compaiono solo le sedi di competenza e le proprie bozze. Per lavorare su una
bozza di un collega o in assistenza usa la lista DDC. Custom & Logistics può consultare i documenti.

## Annullamento amministrativo

Un amministratore può annullare una RDS consolidata finché almeno un collo esterno è libero o in bozza.
L’annullamento blocca nuove uscite e annulla insieme le DDC in bozza. Le DDC confermate conservano validità
e collegamento alla RDS. Se tutti i colli sono in DDC confermate il server rifiuta l’annullamento.
Il ruolo Admin da solo non consente di confermare una DDC.

## Implementazione e verifiche

[DispatchPage](DispatchPage.tsx) apre la lista o l’editor. [DispatchList](DispatchList.tsx) usa ListView
anche in Scrivania. [DispatchEditor](DispatchEditor.tsx) riusa PracticeForm, PracticeLayout, i gruppi di campi RDS
e [PackingSection](../../shared/packing/README.md) in lettura con selezione separata.

La [migrazione 25](../../../../db/migrations/00025_domestic_dispatch.sql) registra testata, ID dei colli esterni,
stato, versione e audit. [Go](../../../../api/cmd/osiris/dispatch.go) ricava merce e imballi dalla RDS immutabile.
Il client invia solo testata, selezione, versione e intenzione di confermare. Ogni scrittura blocca prima la RDS,
poi verifica disponibilità e versione nella transazione. Due bozze concorrenti non possono riservare lo stesso collo.
La versione iniziale è quella della RDS. Dopo la creazione si usa la versione della DDC.

Il percorso internazionale tramite Export e i movimenti di giacenza restano fuori dal flusso nazionale attuale.
La conferma registra l’uscita documentale. Non esiste ancora un registro di magazzino collegato alle righe.

Esegui i [test Go](../../../../api/cmd/osiris/dispatch_test.go) con `TEST_DATABASE_URL` su PostgreSQL di prova.
Per [Playwright](../../../tests/ddc.spec.ts) usa un database isolato con migrazioni, amministratore di prova,
[dev-rds.sql](../../../../db/dev-rds.sql) e poi [dev-ddc.sql](../../../../db/dev-ddc.sql). L’ultimo script
assegna il ruolo URS a Roma e crea una RDS fittizia. Imposta `DDC_TEST_URL` e `SMOKE_PASSWORD` e avvia
`npx playwright test tests/ddc.spec.ts` da `web/`.
