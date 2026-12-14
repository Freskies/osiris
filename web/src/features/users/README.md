# Utenti e gruppi

[UserManagement](UserManagement.tsx) carica utenti e gruppi tramite Refine. I due moduli hanno azioni indipendenti. Dopo
una creazione riuscita la pagina ricarica la risorsa interessata.

La lista degli utenti è l’esempio minimo di [ListView](../../shared/list/README.md). Riceve i record, la chiave
`username` e due colonne. I filtri sono locali e automatici. La colonna Gruppi usa il testo aggregato ricevuto dall’API
e mostra «Nessuno» se manca.

L’accesso alla pagina `/admin` dipende dall’identità corrente. Il server controlla ogni operazione. Verifica accesso,
ricaricamento e uscita con [smoke.spec.ts](../../../tests/smoke.spec.ts).
