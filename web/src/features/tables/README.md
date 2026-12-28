# Tabelle di base

[Tables](Tables.tsx) legge `tabella` dalla URL e mantiene montati intestazione e menu. Cambiando tabella,
la ricerca e la posizione di scorrimento del menu restano invariate. Solo il pannello dati `CatalogView`
ha una chiave per catalogo. Scorre solo l’elenco dei pulsanti. Il titolo e la ricerca rimangono visibili
sopra la lista e la barra di scorrimento lascia liberi gli angoli del riquadro.
Il menu desktop e la ricerca nei dati usano [SearchField](../../shared/SearchField.tsx). La X cancella solo
la ricerca corrispondente e riporta il cursore nel campo senza cambiare la tabella aperta.
Il menu apre Nominativi e mostra i cataloghi usati in RDS. Ogni voce ha un’icona distinta.
La stretta di mano identifica gli Incoterms. Il documento identifica le RDS nel menu e in Scrivania.
Intrastat resta disponibile dal collegamento diretto `/admin/tabelle?tabella=intrastat`. Le altre tabelle
non ancora utilizzate conservano i dati in PostgreSQL.
Su schermi piccoli cerca la tabella digitando una parte del nome. In Intrastat puoi cercare anche il Registro.
Entrambi usano [CatalogPicker](../../shared/catalog/README.md). Il modulo salva il registro selezionato anche
quando la ricerca viene annullata.

Il cambio di catalogo crea uno stato nuovo. Intrastat riutilizza [Tabs](../../shared/tabs/README.md) per Export e Import
e mantiene separati i risultati per direzione, ricerca e filtri con [useListPages](../../shared/list/useListPages.ts).
Avvicinandoti al conteggio in
fondo alla tabella carichi altre 25 righe. I blocchi restano in memoria finché la vista è attiva.
Se la richiesta fallisce, Riprova conserva le righe già visibili.

```mermaid
flowchart TD
	Q[Ricerca, direzione e filtri] --> P[Blocchi di 25 righe]
	Q --> CSV[Esportazione da un solo snapshot]
	Q --> O[Escludi il filtro della colonna aperta]
	O --> V[Valori distinti autorizzati]
	P --> L[ListView]
	V --> L
```

La definizione delle colonne alimenta la lista e le intestazioni del CSV. Per i nominativi il file comprende anche i
campi di dettaglio. `EntryDialog` gestisce inserimento e modifica, poi aggiorna i blocchi caricati.
In Obsoleto dal, Invio apre il calendario e Tab passa al controllo successivo saltando l’icona.

Con il modulo aperto la rotella scorre solo il modulo. Clic fuori, Esc e Annulla chiudono subito se i valori
coincidono con quelli iniziali. Altrimenti puoi salvare, annullare le modifiche o continuare a modificare.
La conferma usa lo stesso invio del pulsante Salva per mantenere i controlli sui campi e la bozza in caso di errore.

Senza selezioni l’adattatore Simple REST riceve i parametri GET in `query`. Con selezioni la richiesta POST usa
`/api/tables/{kind}/query`, parametri nell’URL e array di valori nel corpo. Il parametro `distinct` richiede al server i
valori disponibili oltre le righe caricate. Questo evita di perdere valori quando il risultato supera le 25 righe.

## Ricerca e scorrimento

Il testo passa al server dopo 300 ms di pausa. Invio e cancellazione sono immediati. L’esportazione aspetta
che il termine sia applicato. La lista riceve 25 voci per volta e riparte dal codice dell’ultima riga ricevuta.
Il totale e i conteggi Intrastat arrivano alla prima pagina.

**Esporta** invia una sola richiesta amministrativa `POST /api/tables/{kind}/export` con ricerca e direzione
nell’URL, filtri e colonne ordinate nel corpo. Il [server](../../../../api/cmd/osiris/catalog_csv.go) applica le
condizioni della lista e legge tutte le righe in una transazione di sola lettura `REPEATABLE READ`. Il file riflette
i dati visibili alla prima lettura, anche se qualcuno li modifica durante il download. Il browser riceve il CSV
tramite il dataProvider e lo salva solo dopo aver ricevuto la risposta completa.

La [migrazione 27](../../../../db/migrations/00027_catalog_search.sql) estende gli indici a tutte le altre
anagrafiche. Per campi collegati, la [ricerca](../../../../api/cmd/osiris/catalog_search.go) unisce gli ID
trovati nei campi locali e nei codici collegati, poi verifica l’intera frase. Cambiando le proiezioni aggiornare
insieme espressioni SQL, indici tramite nuova migrazione e [test](../../../../api/cmd/osiris/catalog_test.go).

Su Materiali la [migrazione 26](../../../../db/migrations/00026_list_search.sql) indicizza codice, descrizione,
stato e unità con trigrammi. Mantenere identici ordine, spazi e trattamento dei null nel SQL e nell’indice.
Solo il menu Stato di Materiali senza altre condizioni riusa per dieci secondi le opzioni dello stesso utente.
I cataloghi modificabili ricaricano le opzioni alla riapertura. Per le regole di selezione vedi i
[filtri collegati](../../shared/list/FILTERS.md).

## Cataloghi merce

**Materiali SAP** e **Tipologie materiale** permettono di consultare, filtrare ed esportare i dati
[importati dal backup](../../../../db/import-master-data.md) da SAPMATERIALI e Tabmercdog.
Sono in sola lettura. La colonna Obsoleto distingue le tipologie storiche da quelle selezionabili in Merce.
La [versione del menu](../../../../db/migrations/00015_customs_catalog_version.sql) cambia anche dopo un import.

## Gestire i menu RDS

Usa Cerca tabella per trovare anche i cataloghi fuori dalla parte visibile del menu. Dopo il salvataggio,
la schermata aggiorna la lista e invalida le letture RDS nella cache locale. Le altre sessioni rilevano la modifica
al [controllo delle versioni dei menu](../rds/README.md#origine-dei-menu), anche con una pratica già aperta.

| Tabella                                     | Come intervenire                                                                                                                          |
|---------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------|
| Tipi causali                                | La descrizione è il testo salvato nella pratica.                                                                                          |
| Tipologie spedizione, Porto, Risposte Sì/No | Il codice è stabile. La descrizione compare nel menu.                                                                                     |
| Incoterms, Valute, Unità di misura          | Inserisci sigla e descrizione.                                                                                                            |
| Paesi, Prefissi telefonici                  | Usa il codice ISO. Il prefisso senza + deve corrispondere al paese.                                                                       |
| Nominativi, Sedi destinatari                | Modifica la sede principale nel nominativo. Per le altre sedi indica il codice nominativo.                                                |
| Programmi, Commesse, Centri di costo        | Indica il codice programma nella commessa. Chiuso esclude la voce dalle nuove scelte, salvo programmi ancora collegati a commesse aperte. |
| CIG e CUP                                   | Indica il codice commessa e almeno uno tra CIG e CUP. Ogni riga rappresenta una combinazione consentita.                                  |
| Siti                                        | Puoi cambiare il nome solo nei siti per cui hai il permesso di modifica.                                                                  |

**Tipi imballo** gestisce i codici e le descrizioni del menu in Colli / Imballi. La migrazione
[00019](../../../../db/migrations/00019_packaging.sql) importa le 31 coppie `imb_id` e `imb_des` di
`dbo.imballi` senza sovrascrivere i codici già presenti. Singolare e plurale hanno codici distinti.

**Licenze** usa il protocollo come codice e mostra programma, tipo e scadenza nella descrizione.
In **Note Export Controlled** gestisci codice, descrizione, documento di riferimento, modello e nota aggiuntiva.
Solo il modello viene copiato nella RDS. Entrambi i cataloghi aggiornano la versione dei menu.

Dopo la migrazione [00020](../../../../db/migrations/00020_trade_compliance.sql), dal ripristino LocalDB
di Osiris_20261113.bak puoi caricare solo LICENZE (2 voci) e NOTEEXPOCONT (11 voci). Dalla radice esegui
`./scripts/import-master-data.ps1 -SourceDatabase OsirisRipristinato -TargetDatabase osiris -TradeOnly`
sostituendo i nomi dei database. L’importazione ignora i codici già presenti.

Per un altro catalogo aggiorna menu, colonne e modulo. Verifica proiezione e autorizzazioni
nell’[handler Go](../../../../api/cmd/osiris/tables.go). Prova selezioni successive ed esportazione
in [tables.spec.ts](../../../tests/tables.spec.ts).
