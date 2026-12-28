# Liste

[ListView](ListView.tsx) costruisce intestazioni, [filtri](FILTERS.md), celle, scorrimento e conteggio dalla stessa
descrizione delle colonne. Per aggiungere una colonna si modifica un solo oggetto. L’ordine dell’array stabilisce
l’ordine visivo.

```tsx
type Riga = { id: string; articolo: string; kg: string; arrivo: string };

function Elenco({ righe }: { righe: Riga[] }) {
	return (
		<ListView label="Arrivi" rows={righe} rowKey={(r) => r.id}
			columns={[
				{ key: "articolo", label: "Articolo", width: 220, value: r => r.articolo },
				{ key: "kg", label: "Peso", width: 120, kind: "number",
					value: r => r.kg, render: r => r.kg + " kg" },
				{ key: "arrivo", label: "Arrivo", width: 150, kind: "date", value: r => r.arrivo },
			]} />
	);
}
```

- `key` è stabile anche se cambia l’etichetta. `value` restituisce il dato da filtrare. `render` personalizza il
	contenuto della cella. Con `rowHeader` la cella identifica la riga.
- `width` è il peso in pixel alla larghezza minima. La somma determina quando scorrere in orizzontale. Con più spazio,
	le proporzioni restano le stesse. Una ricerca che restituisce zero righe lascia ferme le intestazioni.
- `rowKey` identifica il record. Il secondo argomento di `render` è l’indice originale prima dei filtri. Usalo per
	aprire il dettaglio corretto di un array del modulo.
- Ogni colonna dati ha il filtro. `actions` aggiunge una colonna separata per i comandi. Usa `openRow` quando la riga ha
	un solo collegamento o pulsante principale. Con più comandi passa a `openRow` una funzione che riceve la riga.
	Collegala anche al pulsante principale per chi usa la tastiera. Il clic sui pulsanti non richiama la funzione di
	riga. Usa `actionsWidth` per dimensionare la colonna azioni (72 px di base).
	Per le righe con input, `keepVisible` protegge il campo in modifica o con
	errore.
- In locale la lista mostra tutte le righe filtrate. Passa `unit` per visualizzare il totale in fondo alla lista.
- Con `remote` passa anche `unit` e accumula in `rows` i blocchi ricevuti per la ricerca e i filtri correnti.
	`ListView` osserva il conteggio con `IntersectionObserver` e chiama `remote.loadMore` quando mancano meno di 250 px.
	Ometti la funzione durante il caricamento, in caso di errore o quando i risultati sono esauriti.

[useListPages](useListPages.ts) passa al caricatore la posizione e un AbortSignal da inoltrare come
`meta.signal` del dataProvider. Passa anche una chiave univoca di riga per eliminare i duplicati.
Con `paging=cursor` usa `nextCursor` come `after`. Un cursore nullo indica la fine, un cursore assente conserva
il comportamento a offset dei client precedenti. Il totale della prima pagina resta valido per la vista.
Per più di 250 righe remote, blocchi di 50 righe lontani oltre 1.000 px dal viewport lasciano un segnaposto
dell’altezza misurata. Il blocco con il focus resta montato. Le liste locali modificabili restano intere.

Includi nella chiave della query la ricerca,
i filtri e il contesto di accesso. Il cambio di chiave libera i blocchi inutilizzati. In caso di errore collega
`retry` al comando Riprova per mantenere le righe già caricate.

La lista mantiene autonomamente i filtri. Se deve sopravvivere al passaggio al dettaglio, crea `useColumnFilters()` nel
genitore e passa `filters`. Per una lista remota usa lo stesso stato per costruire la richiesta e l’esportazione.
Vedi [Tabelle](../../features/tables/Tables.tsx).
