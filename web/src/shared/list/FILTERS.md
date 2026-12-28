# Filtri collegati

[ColumnFilters](ColumnFilters.tsx) gestisce il popup e i controlli. [useColumnFilters](useColumnFilters.ts) conserva le
condizioni attive per chiave di colonna. La tabella cambia a ogni selezione valida. Un clic esterno, un altro clic
sull’intestazione o Esc chiude il popup lasciando i filtri attivi.
Nei filtri data, Invio apre il calendario e Tab passa da Data inizio a Data fine senza fermarsi sull’icona.

```mermaid
flowchart LR
	A[Righe nel perimetro della ricerca] --> B[Tutti i filtri]
	B --> C[Totale e righe visibili]
	A --> D[Filtri tranne quello di Città]
	D --> E[Città disponibili nel popup]
```

Una colonna usa l’unione dei valori selezionati. Fra colonne vale l’intersezione. Se il sito scelto è Roma e il
richiedente è Anna, il menu dei richiedenti offre anche gli altri nomi presenti a Roma. Rimuovere il filtro sul sito
rende di nuovo disponibili gli altri siti.

| Tipo               | Dato da fornire                         | Comportamento                                                                    |
|--------------------|-----------------------------------------|----------------------------------------------------------------------------------|
| Testo, predefinito | Codice o testo, anche con zeri iniziali | Valori distinti ordinati, ricerca nella lista, selezione multipla e comando Solo |
| `number`           | Numero o stringa decimale senza unità   | Estremi inclusivi e facoltativi, virgola o punto, confronto con Big.js           |
| `date`             | Data civile `YYYY-MM-DD`                | Confronto inclusivo senza conversioni di fuso orario                             |

Una chiave assente include tutti i valori. Un array vuoto esclude tutte le righe. La stringa vuota rappresenta una cella
vuota. Se gli estremi sono invertiti rimane valido l’ultimo intervallo corretto.

Per le liste remote `remote.options` riceve la chiave e gli altri filtri. L’API calcola i valori distinti
sull’intero insieme autorizzato prima della paginazione. Il contratto attuale delle tabelle accetta selezioni testuali.
La lista RDS accetta anche intervalli inclusivi per Righe e Consegna. Una consegna mancante non rientra in un
intervallo attivo.

Le richieste remote includono l’utente nella chiave della cache e inviano `optionLimit=100`. Con `hasMore`
il popup chiede i valori dopo `optionAfter` in ordine PostgreSQL e cerca con `optionQuery` prima del limite.
Per un elenco completo la ricerca resta locale e usa l’etichetta visualizzata e l’ordine numerico italiano.

Per una selezione ampia, `{contains, exclude, include}` rappresenta i valori contenenti il testo meno le
esclusioni, più le inclusioni esplicite. Un testo vuoto parte da tutti i valori. “Solo risultati” su un filtro
paginato segue il termine anche sulle pagine non caricate e sui nuovi dati compatibili. Il contatore nel menu
si riferisce alle opzioni caricate. Il totale della lista proviene dal server. Le selezioni esplicite continuano
a usare array. Con filtri locali, date e numeri il comportamento resta invariato.

Verifica [filters.spec.ts](../../../tests/filters.spec.ts) e [tables.spec.ts](../../../tests/tables.spec.ts) anche
quando modifichi soltanto la resa di una cella.
