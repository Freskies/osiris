# Sessione

[Session](Session.tsx) contiene il provider di autenticazione di Refine, la chiamata a `/api/session` e il modulo di
accesso. [App](../../App.tsx) coordina il blocco della schermata, la scadenza e il ritorno al lavoro.

Un errore 401 o 403 richiede una verifica della sessione. Se la sessione scade durante la compilazione, l’editor resta
montato dietro al blocco. Al nuovo accesso con la stessa identità la bozza in memoria è ancora disponibile. Il cambio di
identità richiede di separare i dati dei due operatori.

La gestione delle autorizzazioni resta nell’API Go. Le prove sono in [smoke.spec.ts](../../../tests/smoke.spec.ts)
e [draft.spec.ts](../../../tests/draft.spec.ts).
