# Scrivania e lista RDS

[App](../../App.tsx) carica siti e conteggi con `GET /api/rds`. [Desk](Desk.tsx) mostra solo il lavoro in sospeso.

- All’apertura ha precedenza **RdS in attesa della tua firma**, poi vengono bozze, rifiutate e richieste da consolidare.
	L’operatore può cambiare blocco senza uscire dalla Scrivania. Il blocco appena completato resta a zero fino alla
	scelta di un altro blocco. Se non ci sono attività all’ingresso, la Scrivania mostra un messaggio senza contatori.
- La fila riserva un quarto dello spazio a ogni blocco anche quando ne compaiono meno di quattro. Sotto i 224 px
	per blocco o dalla quinta attività si scorre in orizzontale con la barra, il tocco o il tasto Tab.
- Le firme usano lo stesso [pannello delle approvazioni](../rds/Approvals.tsx) della pagina dedicata. Un clic sulla
	riga apre la RdS in sola lettura. **Approva** e **Rifiuta** sono disponibili solo in **Azioni** nel dettaglio.
	La Scrivania conta solo le richieste ancora da firmare. Per cambiare una decisione vai in **Tutte le approvazioni**.
- Chi ha RdS di competenza può alternare le proprie bozze e le proprie richieste rifiutate. Chi ha URS di competenza
	vede le richieste autorizzate delle proprie sedi finché restano da consolidare.
	Le RDS consolidate restano consultabili nella lista RDS. `GET /api/desk` applica le stesse condizioni
	del contatore. I filtri agiscono in locale. L’agenda segue la categoria scelta senza applicare i filtri di colonna.
- **Uscite merce da fare** e **Le mie DDC in bozza** usano la [lista DDC](../ddc/README.md).
	`GET /api/ddc?desk=true` seleziona le sedi URS di competenza. Ogni RDS nazionale consolidata con colli
	liberi conta una volta, ogni bozza conta solo per il creatore. `dispatchCount` aggiunge entrambe al badge.
- In `/rds` sono visibili le RdS consentite dai [ruoli](../../../../documentation/implementation/RUOLI.md), anche in
	assistenza. `POST /api/rds/query` riceve ricerca e cursore
	nell’URL e i filtri nel corpo. PostgreSQL applica i permessi e i filtri prima di restituire il totale e fino a 25
	righe ordinate per ultima modifica e ID. [ListView](../../shared/list/README.md) carica altri blocchi scorrendo.
	Accanto al titolo compare il totale restituito dal server per la ricerca e i filtri attivi, comprese le RDS
	ancora da caricare. Con `distinct` il server calcola le opzioni della colonna anche per le righe ancora da scaricare.

Quando apri una RdS dalla tabella o tramite agenda, la freccia e il tasto Indietro del browser ripristinano
il blocco di partenza. La Scrivania registra la categoria nella voce corrente della cronologia con `replace`,
così cambiare blocco non aggiunge passaggi. Le firme si aprono in una finestra sulla stessa pagina.

In `/rds` la X di [SearchField](../../shared/SearchField.tsx) azzera la ricerca e mantiene i filtri di colonna.
Invio avvia la ricerca subito, altrimenti si attende una pausa di 300 ms. La prima pagina contiene il totale.
Il cursore conserva istante di modifica con microsecondi e ID per distinguere le richieste aggiornate insieme.
Ogni pagina e ogni filtro controllano di nuovo l’accesso. Se un collega modifica una pratica durante lo scorrimento,
la lista evita duplicati per ID. Aggiorna la vista per riallineare ordine e totale. La Scrivania resta locale.

Il badge della Scrivania somma i conteggi di tutti i blocchi prima dei filtri. `deskCount` comprende bozze,
richieste rifiutate e richieste da consolidare. `approvalCount` aggiunge le RdS in attesa della propria firma.

Il conteggio `approvalCount` collega la Scrivania alle [approvazioni](../rds/README.md#approvazioni).
Conta ogni RdS una sola volta. Al proprio turno una nomina personale appare sempre, anche senza ruoli.
Per le firme URS serve la competenza in almeno una delle sedi richieste. Anche il consolidamento compare solo nelle sedi
di competenza. In Approvazioni restano le firme in assistenza.

Per modificare la visualizzazione di Consegna cambia `render`. Mantieni in `value` la data civile per i confronti. Il
collegamento alla pratica usa `self` restituito dall’API. Il comando **Nuova RDS** appare solo nella lista
`/rds` quando almeno un sito consente la creazione.
