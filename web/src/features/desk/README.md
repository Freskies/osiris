# Scrivania e lista RDS

[App](../../App.tsx) carica siti e conteggio della Scrivania con `GET /api/rds`. Questa risposta non contiene
pratiche. [Desk](Desk.tsx) richiede le righe solo quando l’operatore apre una delle due viste.

- In Scrivania `GET /api/desk` restituisce tutte le bozze personali di tutte le sedi se RdS è di competenza. Go usa la sessione
	e la stessa condizione SQL del contatore. Le categorie e i filtri agiscono in locale. L’agenda usa tutte le bozze
	del giorno scelto, indipendentemente dai filtri.
- In `/rds` sono visibili le RdS consentite dai [ruoli](../../../../documentation/implementation/RUOLI.md), anche in assistenza. `POST /api/rds/query` riceve ricerca e offset
	nell’URL e i filtri nel corpo. PostgreSQL applica i permessi e i filtri prima di restituire il totale e fino a 25
	righe ordinate per ultima modifica e ID. [ListView](../../shared/list/README.md) carica altri blocchi scorrendo.
	Con `distinct` il server calcola le opzioni della colonna anche per le righe ancora da scaricare.

Per modificare la visualizzazione di Consegna cambia `render`. Mantieni in `value` la data civile per i confronti. Il
collegamento alla pratica usa `self` restituito dall’API. Il comando Nuova RDS appare quando almeno un sito consente la
creazione.
