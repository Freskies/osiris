# Selezione da catalogo

[CatalogPicker](CatalogPicker.tsx) cerca tutte le parole digitate in qualsiasi posizione di codice, etichetta,
descrizione e parole chiave. Ignora accenti e maiuscole. Usa le frecce per scorrere i risultati e Invio per
scegliere. Esc chiude la lista. Tab e Ctrl+S confermano la voce evidenziata o una corrispondenza univoca
nei campi vincolati. Con `confirmOnBlur={false}` solo Invio o un clic confermano una voce. Uscire dal campo
o salvare scarta la ricerca. Se il campo è cancellabile, svuotarlo rimuove la selezione.
Tab passa al campo successivo anche quando i risultati sono scorrevoli. Il contenitore con `tabIndex={-1}`
rimane fuori dall’ordine di tabulazione.

Passa il codice selezionato in `value` e aggiornalo con `onSelect`. Usa il codice confermato nel salvataggio,
perché il campo visibile può contenere una ricerca ancora in corso. In ogni voce `label` sostituisce il codice
visibile e `keywords` aggiunge sinonimi alla ricerca. Imposta `clearable={false}` quando deve restare una voce
selezionata e `allowText` solo se il campo accetta anche testo libero.

Per la ricerca sul server passa `onSearch`. Riceve il testo senza spazi esterni e una stringa vuota alla chiusura.
Fornisci in `entries` solo i risultati della ricerca corrente. Usa `emptyMessage` per distinguere l’attesa,
gli errori e l’assenza di risultati. Vedi [MaterialPicker](../../features/rds/MaterialPicker.tsx).
