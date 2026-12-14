# Tabelle di base

[Tables](Tables.tsx) legge `tabella` dalla URL, sceglie il catalogo e monta `CatalogView` con una chiave per catalogo.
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

Senza selezioni l’adattatore Simple REST riceve i parametri GET in `query`. Con selezioni la richiesta POST usa
`/api/tables/{kind}/query`, parametri nell’URL e array di valori nel corpo. Il parametro `distinct` richiede al server i
valori disponibili oltre la pagina visibile. Questo evita di perdere valori quando il risultato supera le 25 righe.

Per un altro catalogo aggiorna menu, colonne e modulo. Verifica proiezione e autorizzazioni
nell’[handler Go](../../../../api/cmd/osiris/tables.go). Prova selezioni successive ed esportazione
in [tables.spec.ts](../../../tests/tables.spec.ts).
