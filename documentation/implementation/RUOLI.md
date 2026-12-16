# Ruoli operativi di Osiris

Regole confermate il 15 dicembre 2026. Questa pagina sostituisce le ipotesi su permessi, sedi e deroghe del
[piano iniziale](PERMESSI-UTENTI.md).

## Cosa può fare ogni ruolo

| Ruolo | Sedi | Azioni consentite |
|---|---|---|
| RdS | Tutte, comprese le future | Leggere, creare e modificare le RdS e metterle in firma. |
| Ufficio Ricezione & Spedizione | Solo quelle selezionate | Leggere le RdS e le pratiche import ed export. Gestire gli imballi e consolidare solo le RdS autorizzate. Creare e modificare entrate e uscite merci e gestire le giacenze. |
| Custom & Logistics | Tutte, comprese le future | Creare e modificare le pratiche import ed export. Leggere gli altri documenti, comprese le RdS e le giacenze. |

- Un utente può avere zero, uno o più ruoli. Ogni ruolo si assegna una sola volta. Le autorizzazioni si sommano
	per azione e per sede. Non si configurano livelli di lettura o scrittura né eccezioni per singola pratica.
- I tre ruoli insieme danno tutte le funzioni operative. Per coprire tutte le sedi nelle attività dell’Ufficio
	bisogna selezionarle tutte. «Seleziona tutte» include le sedi attuali. Le nuove sedi vanno aggiunte all’Ufficio.
- **Amministratore** è una spunta separata dell’account. Solo gli amministratori vedono il menu Admin e accedono
	alle pagine e alle API amministrative. La spunta non assegna ruoli operativi.
- I nuovi account partono senza ruoli operativi. L’amministratore li assegna al singolo utente.

## Di competenza

RdS e Custom & Logistics hanno una spunta globale. L’Ufficio ha una spunta per ogni sede abilitata.
Se attiva, l’operatore riceve in Scrivania e
nelle notifiche automatiche le attività pertinenti a quel ruolo. Se disattiva, può svolgerle entrando nel settore.
Nessuna spunta abilita nuove operazioni. Una nomina esplicita come approvatore resta possibile anche per chi
presta assistenza. Mettere in firma e firmare sono due azioni distinte.

**Esempio.** Anna ha RdS senza competenza e Ufficio di competenza a Roma. Può compilare una RdS di Torino,
ma non consolidarla. La sua Scrivania non mostra le bozze personali RdS. Se aggiunge Custom & Logistics può
modificare una pratica import di Torino, senza estendere a Torino le funzioni dell’Ufficio.

## Collegamento con il software

La [migrazione 13](../../db/migrations/00013_operational_roles.sql) definisce la matrice in
`document_permissions`. La vista `rds_access` unisce solo i permessi validi per la sede della pratica.
`rds_workflow_permissions` distingue invio di una bozza e consolidamento di una pratica autorizzata.
Il controllo del ruolo va sempre accompagnato dalla verifica dello stato e dei requisiti dell’azione in transazione.

La [migrazione 23](../../db/migrations/00023_site_responsibility.sql) separa la competenza per sede dell’Ufficio.
La Scrivania mostra bozze e rifiutate personali per il ruolo RdS e consolidamenti per l’Ufficio nelle sedi di competenza.
Per le firme di ruolo verifica la competenza per quel ruolo in almeno una sede richiesta. La [migrazione 24](../../db/migrations/00024_personal_approval_desk.sql)
mostra sempre le nomine personali al proprio turno. In Approvazioni si può firmare anche in assistenza.
