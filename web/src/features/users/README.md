# Gestione utenti

**Admin → Utenti** apre l’elenco degli account. Per modificare i ruoli di un utente, apri i permessi dalla sua riga.

1. Seleziona **Aggiungi utente** e inserisci nome utente e password. Spunta **Amministratore** solo per chi
	deve gestire utenti e tabelle.
2. **Crea utente e assegna ruoli** registra l’account senza ruoli operativi e apre la configurazione individuale.
3. Abilita i ruoli. Per l’Ufficio Ricezione & Spedizione seleziona almeno una sede e spunta **Di competenza**
	solo nelle sedi in cui l’operatore deve ricevere attività in Scrivania. Le altre sedi abilitate restano disponibili
	per l’assistenza. Per RdS e Custom & Logistics la spunta vale per tutte le sedi. Premi **Salva permessi**.

[UserManagement](UserManagement.tsx) carica gli utenti con Refine e mantiene i filtri di
[ListView](../../shared/list/README.md) quando si torna all’elenco. [Permissions](Permissions.tsx) gestisce
i ruoli del singolo account. Disabilitare l’Ufficio rimuove le sue sedi. La revoca del proprio privilegio
amministrativo richiede un altro amministratore.

Le [regole operative](../../../../documentation/implementation/RUOLI.md) descrivono le azioni di ciascun ruolo,
l’ambito delle sedi e la distinzione tra accesso manuale e competenza.

## Persistenza e verifiche

La [migrazione 13](../../../../db/migrations/00013_operational_roles.sql) raggruppa le assegnazioni per ruolo.
Conserva la competenza se era attiva per tutte le sedi precedenti del ruolo. In caso di valori misti la disattiva.
Ogni ruolo migrato riceve le sue capacità complete, anche se prima era in sola lettura. Il rollback ricostruisce
le righe per sede a partire dai ruoli attuali e non può ripristinare differenze storiche tra le sedi.

La [migrazione 23](../../../../db/migrations/00023_site_responsibility.sql) copia la competenza URS su ogni sede
già abilitata. Il campo `responsibleSites` contiene solo sedi presenti in `sites`. Togliere una sede rimuove anche
la sua competenza. Il rollback conserva la competenza globale solo se tutte le sedi sono di competenza.

`POST /api/users` crea l’utente e registra l’operazione in audit nella stessa transazione.
`GET` e `PUT /api/users/permissions?username=…` sono riservati ad Admin. La scrittura sostituisce le assegnazioni
in una transazione con versione e audit. Un conflitto restituisce 409 e conserva le scelte locali.
Le scritture RdS condividono il blocco sull’utente per rispettare le revoche.

Eseguire [permissions.spec.ts](../../../tests/permissions.spec.ts) con `PERMISSIONS_TEST_URL` e
`SMOKE_PASSWORD` su un server isolato con Roma e Torino. Il test crea un utente e due pratiche fittizie.
I controlli API in [auth_test.go](../../../../api/cmd/osiris/auth_test.go) richiedono `TEST_DATABASE_URL`.
