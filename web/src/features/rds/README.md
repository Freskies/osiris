# Richieste di spedizione

[Editor](Editor.tsx) gestisce l’URL `/rds/:id`, incluso `nuova`. Crea un solo `FormProvider` e passa
a [PracticeForm](../../shared/practice/README.md) il titolo, le azioni e il salvataggio. [Shipment](Shipment.tsx)
compone le sezioni in `PracticeLayout`. I dati della lista e i tipi dei siti sono in [types.ts](types.ts).

```mermaid
flowchart LR
	A[Nuova RDS] --> B[Bozza locale]
	E[Apertura da URL] --> B
	B --> V{Validazione}
	V -->|Errore| D[Sezione e campo interessati]
	D --> B
	V -->|Valida| W[Invio al server]
	W -->|Successo| R[Record e versione restituiti]
	W -->|409| C[Conserva i valori e mostra il conflitto]
```

## Tornare alla lista

La freccia prima del numero RDS torna a `/rds`. Se ci sono modifiche puoi salvarle e uscire, uscire senza salvarle
o restare nella pratica. Con **Salva ed esci** l’editor attende la conferma del server. Un errore di validazione
o un conflitto lascia la bozza aperta. Per salvare e continuare usa **Salva bozza** nel pannello **Azioni** sotto
il riepilogo, oppure Ctrl/Cmd+S. Il pulsante compare solo se la pratica è modificabile e ci sono variazioni.

## Origine dei menu

[App](../../App.tsx) carica siti e conteggio della Scrivania da `GET /api/rds`. Il salvataggio e la revisione
aggiornano solo questi dati. Le richieste della [Scrivania e della lista RDS](../desk/README.md) sono separate.

Alla prima apertura di una pratica [useRdsCatalogs](useRdsCatalogs.ts) carica `GET /api/rds/catalogs` e conserva
in memoria per utente le unità di misura e i [cataloghi](../../../../db/migrations/00009_rds_catalogs.sql)
con causali, tipologie, Incoterms, porto,
valute, paesi, prefissi e risposte per Dangerous e raggi X. Tipologia, Porto e risposte salvano il codice stabile.
Il server verifica tipologia e porto quando cambiano. Le descrizioni di valuta e Incoterms già salvate restano
nella bozza. La libreria telefonica valida e formatta il numero scelto.

Con una pratica aperta e la scheda visibile, ogni 30 secondi il client invia `?version=...`. Verifica anche al
rientro nell’editor e quando la scheda torna visibile. Il server controlla l’accesso e legge le
[versioni](../../../../db/migrations/00011_rds_catalog_versions.sql) nella stessa query degli elenchi.
Se la versione dei menu coincide, la risposta contiene solo le versioni. Altrimenti include anche i nuovi menu
e le unità. L’editor aggiorna le opzioni e mantiene la bozza. Un errore temporaneo lascia disponibili gli ultimi
dati ricevuti. Il controllo riprende al ciclo successivo.

I trigger PostgreSQL aggiornano i contatori nella transazione di scrittura. Contabilità, nominativi e siti hanno
versioni separate. Al cambio di una versione React Query invalida le letture corrispondenti. Quelle attive si
aggiornano subito, le altre alla riapertura. Per aggiungere una fonte dati aggiorna anche i trigger.

Le ricerche dei nominativi e delle sedi usano `/api/rds/parties`. Commesse, programmi, centri di costo e coppie
CIG/CUP arrivano da `/api/rds/accounting`. Per modificare i dati vedi [Tabelle](../tables/README.md).

## Ricerca nei menu

[CatalogPicker](../../shared/catalog/CatalogPicker.tsx) filtra le voci mentre scrivi. Cerca ogni parola in qualsiasi
posizione, senza distinguere maiuscole e accenti. Usa le frecce per scorrere i risultati, Invio per confermare ed Esc
per chiudere. Nei campi a scelta vincolata diversi da Causale, Tab conferma una corrispondenza univoca.
La spunta indica la scelta salvata nel modulo. Il contorno blu segue la voce evidenziata con le frecce.
Il testo mostrato può differire dal valore salvato. Per esempio, cercando “vettore” trovi “FCA · Franco Vettore”
e la bozza conserva sigla e descrizione separate. Puoi cercare una sede per indirizzo e un prefisso per paese
o numero. La scelta di CIG e CUP mantiene i collegamenti della commessa.

## Causale

Nelle nuove RDS la causale è vuota. Conferma la voce con Invio o con un clic. Tab passa a Tipologia senza
scegliere la voce evidenziata, anche se la ricerca ha un solo risultato. Se avevi già confermato una causale,
rimane quella finché non la cancelli o ne confermi un’altra.

Le causali arrivano da Admin → Tabelle → Tipi causali. La migrazione iniziale ne aggiunge 55 dal backup del
13 novembre 2026. La bozza salva la descrizione, così una rinomina vale solo per le nuove selezioni.
Digita anche solo una parte della causale, per esempio `libraz` per trovare sia la calibrazione sia il relativo reso.

La causale è obbligatoria anche per salvare una bozza. Se manca, il modulo riapre Dati principali e porta il focus
sul campo. Il server rifiuta anche valori composti da soli spazi. Le vecchie causali a testo libero restano
selezionate nelle rispettive pratiche per evitare di cambiare il significato di una spedizione già registrata.

## Date

In Data apertura, Data imballo e Data consegna usa le frecce destra e sinistra per spostarti tra giorno, mese e anno.
Da ciascuna parte, Invio apre il calendario senza salvare la bozza. Tab passa direttamente al campo successivo,
per esempio da Data apertura a Causale. Con Maiusc+Tab da Causale puoi subito modificare Data apertura.
La [gestione dei tasti](../../shared/dateKeyDown.ts) è comune a tutte le schermate.

## Destinatario

Sede di consegna parte vuota anche quando il destinatario ha una sola sede. Senza sedi il selettore è disabilitato.
Scrivi l’indirizzo e scegli la nazione tra i Paesi di Admin → Tabelle, oppure seleziona una sede per compilare
entrambi i campi in sola lettura. Per sbloccarli cancella la selezione o scegli Inserimento manuale.
La bozza conserva la sede confermata e i valori salvati. La voce mostra nome e codice insieme, per esempio `ITALY (IT)`.
Il server riceve i due valori separatamente.

Telefono, email e referente sono facoltativi. Un valore errato diventa rosso e impedisce il salvataggio. Il referente
può essere un nome singolo, anche con accenti, apostrofi o trattini. Il controllo verifica la forma dei dati.
[RecipientFields](RecipientFields.tsx) propone il paese della sede o, in mancanza di un codice riconosciuto, l’Italia.
L’operatore può cambiare il prefisso senza cambiare la destinazione. [contacts.ts](contacts.ts) usa libphonenumber-js
per mostrare il formato nazionale e salvare il numero internazionale E.164, così il prefisso si recupera alla
riapertura.

## Ordini e contratti

Seleziona l’Incoterm per sigla e descrizione. Le 11 voci iniziali provengono dal backup del 13 novembre 2026. La scelta
aggiorna insieme sigla e descrizione nella bozza.
Le sigle precedenti fuori elenco restano visibili fino alla sostituzione. Porto è facoltativo e indipendente
dall’Incoterm. Puoi scegliere Porto Franco o Porto Assegnato.

Valuta propone **EUR · Euro** nelle nuove bozze e in quelle senza valuta. Cerca per codice o nome italiano
nel catalogo Valute di Admin. La scelta aggiorna insieme codice e descrizione.
Le bozze esistenti conservano la valuta scelta e l’eventuale luogo Incoterms, che non compare più nel modulo.

## Dati contabili

In Dati principali, subito dopo Ordini e contratti, scegli la commessa, il programma e il centro di costo.
Con Tab passi da Valuta a Commessa e, dopo i dati contabili, prosegui con Altre informazioni.
Su Obbligo collaudo premi Invio per mettere o togliere la spunta senza salvare. Se la togli, Dettagli collaudo
si svuota e si disabilita.

## Merce

**Aggiungi merce** copia dalla testata commessa, programma, CdC, descrizioni, CIG e CUP. Ogni riga resta indipendente.
Salva bozza, Ctrl/Cmd+S e Salva ed esci confrontano i cinque codici con quelli attuali della testata e chiedono
una sola conferma per le righe diverse. Annulla conserva la bozza. Chi può modificare solo i colli non riceve la
domanda.

In **Codice materiale** digita parte del codice SAP o della descrizione. [MaterialPicker](MaterialPicker.tsx)
interroga `GET /api/rds/materials?q=…` e mostra fino a 60 risultati, con precedenza al codice esatto.
Conferma la voce con Invio o un clic. La selezione aggiorna insieme codice, descrizione e UM da SAPMATERIALI.
La UM usa la sigla normalizzata durante l’importazione. Puoi correggere entrambi i campi. La riapertura conserva
le modifiche e una nuova selezione applica i dati del nuovo materiale.

**Tipologia
materiale** propone i codici doganali non obsoleti. Le vecchie selezioni restano nella bozza. **Paese di origine** usa
lo stesso elenco del destinatario e salva codice e nome senza cambiare la destinazione.
Spunta **Export Controlled** per inserire il codice export. Come per il collaudo, seleziona **Classificazione
sicurezza**, **Refrigerato**, **Sponda idraulica** o **Capex /
Cespite** per abilitare il campo accanto. Se togli la spunta, il campo si svuota e si disabilita.
La stessa regola vale per le note di sovrapposizione e Shock Recorder nei colli. Con **No** in Dangerous o
Sottoponibile a raggi X si svuotano e si disabilitano rispettivamente il peso netto pericoloso e le note raggi X.

In **Dettaglio**, quantità e UM condividono una colonna. Cerca per sigla o nome e conferma per vedere solo la sigla.
Inserisci il peso netto unitario in kg e il valore unitario nella valuta della testata, di default in euro.
Le unità restano visibili a destra anche nei campi vuoti. Peso netto totale e valore totale sono in sola lettura.
Il modulo li calcola dalla quantità e dai valori unitari senza salvarli come campi aggiuntivi.

## Dove intervenire

| Esigenza                                                   | File                                                                                          |
|------------------------------------------------------------|-----------------------------------------------------------------------------------------------|
| Definire un campo e il suo gruppo                          | [fields.ts](fields.ts), [DraftFields.tsx](DraftFields.tsx)                                    |
| Modificare la selezione del destinatario                   | [PartyPicker.tsx](PartyPicker.tsx)                                                            |
| Cercare progetti, centri o programmi                       | [Accounting.tsx](Accounting.tsx), [CatalogPicker.tsx](../../shared/catalog/CatalogPicker.tsx) |
| Cambiare le colonne di Merce o Colli                       | [ShipmentLists.tsx](ShipmentLists.tsx)                                                        |
| Assegnare quantità, calcolare residui e pesi               | [Contents.tsx](Contents.tsx), [DraftFields.tsx](DraftFields.tsx)                              |
| Aggiungere una sezione o aprire il dettaglio con un errore | [Shipment.tsx](Shipment.tsx)                                                                  |

Merce e Colli mantengono due stati filtro distinti sopra i pannelli. La lista passa l’indice originale al dettaglio. Le
quantità assegnate sono legate all’ID della riga. I totali usano tutte le righe della bozza anche quando l’operatore ne
vede solo una parte. Il contenuto del collo mantiene visibili la cella in modifica e le righe con errori.

La versione serve a rilevare modifiche simultanee e resta interna per evitare confusione con le revisioni della RDS.
Quando il browser riprende il focus, `Editor` controlla la versione. Una bozza modificata rimane locale. Il salvataggio
include la versione letta e omette i campi di audit delle righe. Alla prima creazione l’URL viene sostituito con quello
restituito dal server.

Prove principali
in [draft](../../../tests/draft.spec.ts), [packing](../../../tests/packing.spec.ts), [units](../../../tests/units.spec.ts), [accounting](../../../tests/accounting.spec.ts)
e [material](../../../tests/material.spec.ts).

## Permessi per sede

La vista `rds_access` determina le azioni lato server. RdS permette la compilazione in tutte le sedi e
Custom & Logistics consente la lettura globale. Nelle sedi selezionate l’Ufficio Ricezione & Spedizione può
modificare i colli di una bozza. Con la sola azione `pack`, l’editor abilita la sezione Colli / Imballi e invia
sito, versione e colli a `PUT /api/rds/{id}/boxes`. Il server valida le quantità contro le righe salvate e
aggiorna solo i colli. La competenza riguarda la Scrivania e non cambia i permessi di accesso manuale.
