# Tabelle di base

[Tables](Tables.tsx) legge `tabella` dalla URL e mantiene montati intestazione e menu. Cambiando tabella,
la ricerca e la posizione di scorrimento del menu restano invariate. Solo il pannello dati `CatalogView`
ha una chiave per catalogo. Scorre solo l’elenco dei pulsanti. Il titolo e la ricerca rimangono visibili
sopra la lista e la barra di scorrimento lascia liberi gli angoli del riquadro.
Il menu apre Nominativi e mostra i cataloghi usati in RDS. Ogni voce ha un’icona distinta.
La stretta di mano identifica gli Incoterms. Il documento identifica le RDS nel menu e in Scrivania.
Intrastat resta disponibile dal collegamento diretto `/admin/tabelle?tabella=intrastat`. Le altre tabelle
non ancora utilizzate conservano i dati in PostgreSQL.
Su schermi piccoli cerca la tabella digitando una parte del nome. In Intrastat puoi cercare anche il Registro.
Entrambi usano [CatalogPicker](../../shared/catalog/README.md). Il modulo salva il registro selezionato anche
quando la ricerca viene annullata.

Il cambio di catalogo crea uno stato nuovo. Intrastat riutilizza [Tabs](../../shared/tabs/README.md) per Export e Import
e riporta l’offset a zero al cambio di direzione.

```mermaid
flowchart TD
	Q[Ricerca, direzione e filtri] --> P[Pagina di 25 righe]
	Q --> CSV[Esportazione a blocchi]
	Q --> O[Escludi il filtro della colonna aperta]
	O --> V[Valori distinti autorizzati]
	P --> L[ListView]
	V --> L
```

La definizione delle colonne alimenta la lista e le intestazioni del CSV. Per i nominativi il file comprende anche i
campi di dettaglio. `EntryDialog` gestisce inserimento e modifica, poi ricarica la pagina corrente.
In Obsoleto dal, Invio apre il calendario e Tab passa al controllo successivo saltando l’icona.

Con il modulo aperto la rotella scorre solo il modulo. Clic fuori, Esc e Annulla chiudono subito se i valori
coincidono con quelli iniziali. Altrimenti puoi salvare, annullare le modifiche o continuare a modificare.
La conferma usa lo stesso invio del pulsante Salva per mantenere i controlli sui campi e la bozza in caso di errore.

Senza selezioni l’adattatore Simple REST riceve i parametri GET in `query`. Con selezioni la richiesta POST usa
`/api/tables/{kind}/query`, parametri nell’URL e array di valori nel corpo. Il parametro `distinct` richiede al server i
valori disponibili oltre la pagina visibile. Questo evita di perdere valori quando il risultato supera le 25 righe.

## Gestire i menu RDS

Usa Cerca tabella per trovare anche i cataloghi fuori dalla parte visibile del menu. Dopo il salvataggio,
la schermata aggiorna la lista e invalida le letture RDS nella cache, incluse quelle di nominativi e contabilità.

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

Per un altro catalogo aggiorna menu, colonne e modulo. Verifica proiezione e autorizzazioni
nell’[handler Go](../../../../api/cmd/osiris/tables.go). Prova selezioni successive ed esportazione
in [tables.spec.ts](../../../tests/tables.spec.ts).
