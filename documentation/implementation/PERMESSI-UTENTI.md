# Pannello utenti e permessi sui documenti

> Piano storico. Per le regole in vigore consulta [Ruoli operativi di Osiris](RUOLI.md).

Proposta per [S1, S4 e S7](PLAN.md) · 15 dicembre 2026 · [Flussi operativi](../project_structure.md)

**Posso lavorare su questa pratica?** Dipende da sede, ruolo, reparto, documento, azione e stato.
**È lavoro mio?** Per gli incarichi di reparto conta anche la spunta **Ruolo di competenza**.
Chi presta assistenza entra manualmente nel settore e trova le pratiche autorizzate. La sola abilitazione
non aggiunge attività, contatori o notifiche alla sua Scrivania.

## Come lo configura l’amministratore

In **Admin → Utenti**, selezionare la persona e aprire **Sedi e ruoli**. Esempio fittizio per Anna.

| Sede | Ruolo abilitato | Lettura | Scrittura | Ruolo di competenza | Scrivania di reparto |
|---|---|---|---|---|---|
| Roma | Ufficio Ricezione & Spedizione | Sì | Sì | ☑ | Lavoro di Roma |
| Torino | Ufficio Ricezione & Spedizione | Sì | Sì | ☐ | Nessuna attività |
| Genova | Ufficio Ricezione & Spedizione | Sì | Sì | ☐ | Nessuna attività |
| Genova | RdS | Sì | No | ☐ | Nessuna attività |

1. Aggiungere una sede dalla lista. Mostrare sempre le tre righe **RdS**, **Ufficio Ricezione & Spedizione**
	e **Custom & Logistics** (nome già a catalogo). I ruoli assenti dall’esempio sono disabilitati.
2. Abilitare il ruolo, scegliere lettura o lettura e scrittura e spuntare **Ruolo di competenza** se la persona
	deve ricevere il lavoro di quel ruolo in quella sede. Il valore iniziale è spento. Sono possibili più spunte.
	Mostrare sotto la casella «Se disattivata, puoi operare dal settore senza riceverne le attività automatiche».
3. Espandere **Documenti** per configurare ogni tipo. Mostrare per azione il valore ereditato, l’eventuale eccezione
	e il risultato effettivo. In **Singola pratica** cercare per numero e confermare sito, tipo e revisione.
	Usare tre scelte per ogni azione, «Eredita», «Consenti» e «Nega». Chiedere il motivo delle eccezioni.
4. Prima di salvare mostrare le differenze, le attività che cambieranno destinatario e gli incarichi rimasti
	senza titolare. Mostrare chi riceverà il lavoro e chi potrà solo intervenire dal settore.
	Salvare insieme tutte le modifiche con controllo di versione. In caso di conflitto conservare le scelte locali.

**Esempio di eccezione.** Anna può modificare i DDC in bozza di Torino. Per il solo DDC T-42 si nega
`edit`. Anna legge T-42, modifica T-43 e non riceve attività torinesi. Rimuovere la deroga ripristina
l’eredità. Se si vuole impedire ogni intervento su T-42, negare anche le altre azioni operative
oppure negare la lettura per nascondere completamente la pratica.

## Modello relazionale proposto per PostgreSQL

Riutilizzare `app_users(username text)` e `rds_sites(id text)` anche per le altre aree. Tenere separati
i gruppi globali `user_groups` e `user_group_memberships` usati per Admin e per la compatibilità.
Nessun gruppo globale assegna automaticamente le sedi. Nessuna copia dei permessi nel JSON della bozza.

### Sedi e ruoli

Estratto indicativo della futura migrazione Goose. Una sede senza ruoli non dà accesso.
Disabilitare un ruolo significa rimuovere la riga, dopo averne registrato lo storico.

```sql
CREATE TABLE user_sites (
	username text REFERENCES app_users (username),
	site_id text REFERENCES rds_sites (id),
	PRIMARY KEY (username, site_id)
);

CREATE TABLE operational_roles (
	code text PRIMARY KEY,
	label text NOT NULL UNIQUE
);

CREATE TABLE user_site_roles (
	username text NOT NULL,
	site_id text NOT NULL,
	role_code text REFERENCES operational_roles (code),
	can_read boolean NOT NULL DEFAULT true,
	can_write boolean NOT NULL DEFAULT false,
	is_responsible boolean NOT NULL DEFAULT false,
	PRIMARY KEY (username, site_id, role_code),
	FOREIGN KEY (username, site_id) REFERENCES user_sites ON DELETE CASCADE,
	CHECK (can_read)
);

CREATE INDEX responsible_by_site_role
	ON user_site_roles (site_id, role_code, username)
	WHERE is_responsible;
```

Codici stabili dei ruoli `rds`, `urs`, `customs`. La lettura è il minimo per un ruolo attivo.
Scrittura abilita le azioni ordinarie previste per quel ruolo. Per la dogana centralizzata prevedere la selezione
multipla delle sedi, salvando una riga per ciascuna. Una nuova sede richiede un’abilitazione esplicita.

### Tipi, azioni e pratiche

Nella seguente specifica le chiavi sono composte nell’ordine indicato. Colonne obbligatorie salvo dove specificato.
Codici e nomi utente sono `text`, identificativi delle pratiche `uuid`.

| Tabella | Chiave primaria | Altri dati e vincoli |
|---|---|---|
| `document_types` | `kind` | Etichetta. RDS, CMR, DDC, IM, EX |
| `departments` | `dept` | Settore operativo che esegue l’azione |
| `document_actions` | `kind, dept, action` | FK ai due cataloghi. Classe `read`, `write` o `special` |
| `role_actions` | `role_code, kind, dept, action` | FK a ruolo e azione. `by_default boolean` falso per azioni speciali |
| `documents` | `id` | `site_id` FK a sede, `kind` FK a tipo. UNIQUE su `(id, site_id, kind)` |
| `user_type_rules` | `username, site_id, role_code, kind, dept, action` | `effect`, `reason`, `changed_by`, `changed_at` |
| `user_document_rules` | Come sopra più `document_id` | Stessi dati. FK `(document_id, site_id, kind)` a `documents` |

Entrambe le tabelle di regole hanno FK a `user_site_roles` e `role_actions` sulle rispettive chiavi complete.
La revoca del ruolo elimina le sue eccezioni con `ON DELETE CASCADE`, così una successiva riabilitazione
non le riattiva. `effect` ammette solo `allow` o `deny`. Eredita equivale all’assenza di riga.
Indicizzare anche `user_document_rules(document_id, username)` e `documents(site_id, kind, id)`.

Creare il registro `documents` nella stessa transazione della pratica. Per gli RdS esistenti riusare
`rds_drafts.id` e `site_id`, aggiungere una colonna tipo vincolata a RDS e la FK composta al registro.
Applicare lo stesso schema alle altre testate. Ogni revisione ha un proprio ID. Prima di copiarla verificare
lettura dell’originale e diritto di creazione, riportare i divieti specifici sulla nuova revisione e richiedere
conferma amministrativa per nuovi consensi puntuali. Non propagare accessi da RdS a DDC o EX collegati.

### Matrice iniziale da validare

| Ruolo | Tipo e settore | Lettura | Scrittura ordinaria | Azioni da concedere separatamente |
|---|---|---|---|---|
| RdS | RDS · Richieste | Consultare | Creare, modificare bozze | Inviare, approvare, rifiutare |
| Ufficio Ricezione & Spedizione | RDS · Magazzino | Consultare autorizzate | Preparare colli | Consolidare |
| Ufficio Ricezione & Spedizione | CMR, DDC · Magazzino | Consultare | Creare, modificare bozze | Confermare ricezione o uscita |
| Custom & Logistics | IM, EX · Dogana | Consultare | Creare, modificare bozze | Confermare, annullare |

Separare `create` da `edit`. La creazione si decide solo per tipo perché manca ancora l’ID.
Prevedere azioni esplicite per download, esportazione e caricamento. Giacenze e registri richiedono
controlli propri per sede e reparto. Eventuali altri ruoli firmatari richiedono una voce in `role_actions`.

### Come si calcola il risultato

1. Go ricava dal DB sede e tipo della pratica, dal percorso l’azione e il reparto. Per la creazione verifica
	la sede richiesta. Scarta ruoli non abilitati o privi della combinazione in `role_actions`.
2. Cercare i divieti dell’utente per la stessa sede, tipo, reparto e azione, su tutti i ruoli applicabili.
	Un divieto per tipo o sulla pratica prevale su ogni consenso ordinario, anche più specifico
	([D01](DECISIONS.md)). Negare la lettura blocca anche le operazioni dipendenti in quel settore.
3. In assenza di divieti serve almeno un ruolo con livello sufficiente e azione predefinita oppure
	consenso esplicito sul tipo o sulla pratica. Come criterio prudenziale, la sola lettura impedisce modifiche
	anche con una deroga. Le firme richiedono un’autorizzazione specifica e un incarico valido.
	Se nessuna regola autorizza, negare. Verificare sempre lo stato della pratica.
4. Restituire al pannello anche il motivo, ad esempio «Modifica negata su T-42 per eccezione personale».
	L’override Admin resta un percorso separato, limitato alla schermata, con motivo e audit atomico.

## Scrivania, notifiche e approvatori

Calcolare due insiemi distinti. Nel settore compaiono le pratiche leggibili con le sole azioni consentite.
In Scrivania compaiono le attività aperte di competenza e gli incarichi nominativi previsti da D05.
Un’attività automatica richiede che **lo stesso ruolo** autorizzi l’azione e abbia la spunta in quella sede.
Evitare di combinare la spunta RdS con la scrittura Magazzino.

| Caso | Nel settore | In Scrivania e nelle notifiche |
|---|---|---|
| DDC Roma da completare | Anna opera se abilitata a completare | Sì, se l’attività è aperta e può completarla |
| Stesso caso a Torino | Stessa operatività | No, neppure nel totale |
| Firma per ruolo a Torino | Anna può firmare se idonea e autorizzata | Solo ai titolari idonei |
| Firma assegnata espressamente ad Anna | Firma riservata ad Anna se ancora idonea | Avvisare Anna secondo D05, anche se di supporto |
| Sede non abilitata | Nessuna pratica | Nessun dato |

**Assegnazione nominativa.** Per evitare notifiche inattese, proporre solo i titolari nella ricerca iniziale.
Mostrare gli assistenti su richiesta con un avviso prima della scelta. Se si vuole silenzio assoluto anche
per le nomine esplicite, occorre decidere come evitare firme bloccate e aggiornare D05.

- `workflow_tasks(id, document_id, dept, action, target_role, division_id, assigned_username, sequence, status)`
	con FK alla pratica, al ruolo, alla sede organizzativa e all’eventuale utente. Una riga per incarico.
	Il **Sito** della pratica governa i permessi. La **Divisione** identifica la sede organizzativa richiesta
	per la firma. Se diverse, verificare sia l’idoneità nel ruolo della divisione sia l’accesso alla pratica
	nel suo sito. Per la coda di firma usare la competenza nella divisione assegnata.
- Attivare solo la prima sequenza incompleta. Richiedere firmatari distinti per gli incarichi paralleli
	dello stesso ruolo. Bloccare la riga durante la decisione e ricontrollare idoneità, versione e stato.
	Prima dell’invio segnalare eventuali posti senza sufficienti titolari. In caso di revoca successiva
	segnalare l’incarico scoperto al gestore del flusso senza promuovere automaticamente gli assistenti.
- `workflow_events(id, task_id, event_type, occurred_at)` e `notification_recipients(event_id, username, read_at)`
	con chiave primaria della seconda tabella su evento e utente. Registrare evento e destinatari insieme al
	cambio di stato. Identificare univocamente la transizione per evitare duplicati al nuovo tentativo.
	Al rifiuto richiedere il motivo, chiudere la sequenza e avvisare tutti gli approvatori assegnati e i
	titolari idonei che devono proseguire, come da [D05](DECISIONS.md). Separare l’avviso dall’attività chiusa.
- Usare la stessa selezione per elenco, contatori e notifiche di reparto. Ricalcolare le attività aperte
	al cambio di competenza, senza reinviare eventi storici. Ricontrollare visibilità e competenza prima
	della consegna e della visualizzazione. La revoca dell’accesso nasconde anche le notifiche pregresse.

## Piano di introduzione

1. **Dati.** Aggiungere nuove migrazioni Goose senza modificare quelle applicate. Popolare i cataloghi,
	il registro e le abilitazioni da [rds_draft_access](../../db/migrations/00003_rds_drafts.sql).
	Ogni riga attuale dà lettura. Impostare scrittura se `can_create OR can_edit` e negare individualmente
	l’azione mancante. Non concedere azioni speciali. Lasciare la competenza spenta fino alla verifica
	dei responsabili di sede e completare tale verifica prima di attivare le code.
2. **Autorizzazioni.** Centralizzare in Go il calcolo e il filtro SQL prima di totali, ricerca e paginazione.
	Confrontare in parallelo i risultati con [rds.go](../../api/cmd/osiris/rds.go), incluse le divisioni
	selezionabili. Verificare anche URL diretti, export, allegati privati e documenti correlati.
	Usare 404 per ID fuori ambito, 403 per revoca durante la modifica e 409 per versione superata.
3. **Pannello.** Aggiungere `permission_version bigint` a `app_users`. Esporre lettura, anteprima e
	salvataggio tramite Refine e API Go riservate agli amministratori. Bloccare la riga utente durante
	la modifica, verificare la versione e incrementarla. Registrare attore, destinatario, data, motivo,
	prima e dopo in un audit di sola aggiunta. Se l’audit fallisce annullare tutto.
	Per scrivere una pratica prendere un blocco condiviso sulla versione dei permessi e verificare
	autorizzazione e versione del documento nella stessa transazione. Aggiornare le sessioni e le cache
	senza perdere le modifiche locali ancora recuperabili.
4. **Attivazione.** Provare con dati fittizi, correggere le differenze di accesso e verificare le code.
	Passare al nuovo modello con un solo punto di scrittura. Conservare il vecchio schema per confronto.
	Dopo le prime deroghe evitare un ritorno automatico al vecchio modello, che ignorerebbe i divieti.

### Criteri di accettazione

- [ ] Riprodurre il caso di Anna. Togliere solo la spunta a Roma e verificare che la coda sparisca
	mentre le azioni manuali restano disponibili. Riattivarla senza duplicare le notifiche.
- [ ] Provare T-42 e T-43, un secondo ruolo con consenso, un divieto per tipo e una deroga sulla singola
	pratica. Verificare la precedenza del divieto e il rifiuto di una regola con sito o tipo errato.
- [ ] Per Padova senza accesso verificare elenco, conteggi, dettaglio, download ed export.
	Revocare Torino a bozza aperta e verificare che il salvataggio non alteri dati o movimenti.
- [ ] Confrontare prima e dopo tutte le quattro combinazioni di creazione e modifica degli RdS.
	Provare due amministratori concorrenti e un errore di audit.
- [ ] Provare firma per ruolo, nomina diretta, divisione diversa dal sito, tre firme parallele, rifiuto
	e revoca dell’ultimo titolare. Nessun assistente riceve automaticamente l’incarico di reparto.

## Decisioni da confermare prima dello sviluppo

**P1 · Nomina diretta.** Mantenere l’avviso nominativo previsto da D05 anche per un assistente,
oppure impedire di selezionarlo finché non diventa titolare?

**Risposta**

gli utenti possono sempre essere richiesti come approvatori.

**P2 · Matrice.** Quali azioni speciali spettano a ciascun ruolo? Chi può firmare per divisione?
Quali accessi assegnare agli External? Restano aperti anche i punti di [Q02](QUESTIONS.md).

**Risposta**
il ruolo rds può compilare le rds e basta. non gli serve vedere o scrivere altro.
il ruolo ufficio ricezione e spedizione deve poter leggere e scrivere entrata, uscita merce e giacenze. deve poter
leggere pratiche import e export. deve poter leggere, non creare gli rds. gli rds però deve poter modificare la sezione
degli imballi e sono loro che lo consolideranno. il ruolo C&L legge e scrive pratiche import e export e possono leggere
qualsiasi cosa.
gli external per ora li lasciamo un attimo in hold.

**P3 · Deroghe.** Confermare il limite della sola lettura e il riporto dei soli divieti sulle revisioni?
Una deroga positiva deve poter autorizzare la modifica di una singola pratica a chi normalmente legge soltanto?

**Risposta**

non ci sono deroghe. se vuoi che qualcuno possa modificare puoi dargli i permessi e poi toglierli.
