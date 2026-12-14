# Scrivania e lista RDS

[Desk](Desk.tsx) riceve la directory autorizzata caricata in [App](../../App.tsx). La scrivania mostra le bozze
personali, le categorie e l’agenda. Il percorso `/rds` mostra la lista completa, la ricerca e le colonne Richiedente e
Righe.

La categoria o la ricerca determina l’insieme di partenza. [ListView](../../shared/list/README.md) applica i filtri
collegati e poi mostra sei pratiche per pagina. L’agenda usa le bozze personali del giorno scelto, indipendentemente
dalla paginazione della lista.

Per modificare la visualizzazione di Consegna cambia `render`. Mantieni in `value` la data civile per i confronti. Il
collegamento alla pratica usa `self` restituito dall’API. Il comando Nuova RDS appare quando almeno un sito consente la
creazione.
