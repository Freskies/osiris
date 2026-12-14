# Liste

[ListView](ListView.tsx) costruisce intestazioni, [filtri](FILTERS.md), celle, scorrimento e paginazione dalla stessa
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
- `rowKey` identifica il record. Il secondo argomento di `render` è l’indice originale prima dei filtri e della
	paginazione. Usalo per aprire il dettaglio corretto di un array del modulo.
- Ogni colonna dati ha il filtro. `actions` aggiunge una colonna separata per i comandi. Usa `openRow` quando la riga ha
	un solo collegamento o pulsante principale. Per le righe con input, `keepVisible` protegge il campo in modifica o con
	errore.
- `page` riceve un offset a partire da zero, la dimensione della pagina, l’unità del conteggio e la funzione di cambio
	pagina. In locale la lista filtra prima di paginare. Con `remote` il server restituisce la pagina e il totale. La
	vista riporta l’offset a zero quando cambia un filtro.

La lista mantiene autonomamente i filtri. Se deve sopravvivere al passaggio al dettaglio, crea `useColumnFilters()` nel
genitore e passa `filters`. Per una lista remota usa lo stesso stato per costruire la richiesta e l’esportazione.
Vedi [Tabelle](../../features/tables/Tables.tsx).
