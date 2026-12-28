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

Le schede **Dati Principali**, **Merce** e **Colli / Imballi** raccolgono i dati della spedizione.
Un separatore le distingue da **Allegati**, **Trade Compliance** e **Approvazione**. Per ora **Allegati** apre un
pannello vuoto.

## Trade Compliance

In [Trade Compliance](TradeCompliance.tsx) scegli la licenza e inserisci i riferimenti PECP/CECC.
Export Controlled, Ex Art. 28 e Legge 185/90 sono in sola lettura. Ciascuna spunta appare appena almeno una
riga Merce ha il controllo attivo e scompare quando togli o elimini l’ultima riga interessata. Il calcolo usa
tutte le righe della bozza, anche quelle escluse dai filtri.

Scegli una voce in **Note Controlled** per copiare il modello nel testo modificabile. Per sostituire o eliminare
un testo personalizzato serve conferma. La RDS conserva codice e testo separatamente, così un aggiornamento
delle [tabelle di base](../tables/README.md) lascia invariata la nota salvata.

## Tornare alla schermata di partenza

La freccia prima del numero RDS torna indietro nella cronologia alla lista o al blocco della Scrivania
da cui hai aperto la pratica. Il primo salvataggio conserva la provenienza. Per un link diretto la freccia
apre `/rds`. Se ci sono modifiche puoi salvarle e uscire, uscire senza salvarle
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

Per nominativi e materiali il server usa gli indici delle anagrafiche per restringere i candidati se il termine
contiene una parola di almeno tre caratteri. Verifica poi i campi del selettore e i permessi RdS.
Una città da sola non seleziona un nominativo e un’unità di misura da sola non seleziona un materiale.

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

La causale è obbligatoria anche per salvare una bozza. Se manca, il modulo riapre Dati Principali e porta il focus
sul campo. Il server rifiuta anche valori composti da soli spazi. Le vecchie causali a testo libero restano
selezionate nelle rispettive pratiche per evitare di cambiare il significato di una spedizione già registrata.

## Salvataggio e invio in firma

Il rosso indica subito un campo che blocca il salvataggio. L’arancione indica un dato ancora vuoto che servirà
per la firma o, per i bollini MEM modificabili, per il consolidamento. Puoi salvare la bozza con campi arancioni.
Se l’invio in firma fallisce, i campi richiesti dal server diventano rossi finché li completi o torni a salvare
la bozza. La correzione aggiorna il colore mentre scrivi.

[DraftFields](DraftFields.tsx) applica le regole della bozza e della firma anche alle righe appena aggiunte.
Controlla i formati numerici e richiede misure positive per i colli annidati e i loro contenitori.
[Editor](Editor.tsx) ripete i controlli sui valori correnti sia con il pulsante sia con Ctrl/Cmd+S.
Anche email e telefono del broker, se compilati, devono essere validi. Per il broker usa il prefisso
internazionale per i numeri esteri. Senza prefisso il controllo usa l’Italia.

Per salvare una bozza bastano sito e causale. Ogni merce aggiunta richiede codice materiale e tipologia.
Se lasci vuota la data di apertura, alla creazione il database usa la data italiana corrente e nelle modifiche
il server conserva quella registrata. Restano i controlli di formato e di coerenza sui valori inseriti.

Con **Invia in firma** il [server](../../../../api/cmd/osiris/requirements.go) verifica anche la data di apertura,
tipologia, ubicazione, data imballo, destinatario con indirizzo, nazione e telefono, ordini e contratti, Incoterms,
porto, valuta, proprietario e relativa attenzione. Note, contabilità di testata, cessionario, broker, POC, email e tempi
di consegna sono facoltativi.

Per ogni merce completa Identificazione e Dettaglio. Seleziona un programma e una tra commessa e CdC.
CIG e CUP restano facoltativi. Rispondi a Dangerous e raggi X anche in caso negativo. Per la firma indica il peso netto
pericoloso con Dangerous **Sì** e descrivi il motivo con Sottoponibile a raggi X **No**.
Le caselle sono facoltative e richiedono il dettaglio associato solo quando le selezioni.

Una risposta HTTP 422 con codice `required_fields` elenca in `fieldErrors` i campi mancanti di tutte le righe.
L’avviso elenca i codici dei materiali da correggere nell’ordine della pratica. Se manca il codice, indica il numero
della riga. L’editor evidenzia i campi in rosso. Ha precedenza la testata. Dopo averla completata, premi di nuovo
**Invia in firma**
per aprire la prima merce incompleta nell’ordine della pratica. La pratica resta modificabile.
Gli ID locali permettono di distribuire la quantità tra i colli prima del primo salvataggio. Il server salva
il documento JSONB, lo stato e le eventuali firme in una transazione. In firma resta modificabile solo la sezione
imballi per l’ufficio della sede.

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

Il telefono è obbligatorio per la firma. Email e referente sono facoltativi. Un valore errato diventa rosso e impedisce
il salvataggio. Il referente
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

In Dati Principali, subito dopo Ordini e contratti, scegli la commessa, il programma e il centro di costo.
Con Tab passi da Valuta a Commessa e, dopo i dati contabili, prosegui con Altre informazioni.
Su Obbligo collaudo premi Invio per mettere o togliere la spunta senza salvare. Se la togli, Dettagli collaudo
si svuota e si disabilita.

## Merce

Nella lista **Materiali**, il filtro **Materiale** cerca nel codice e nella descrizione mostrata sotto il codice.
Usa **Batch** per filtrare per lotto.

**Aggiungi merce** copia dalla testata commessa, programma, CdC, descrizioni, CIG e CUP. Ogni riga resta indipendente.
Salva bozza, Ctrl/Cmd+S, Salva ed esci e Invia in firma confrontano i cinque codici con quelli della testata.
Una finestra elenca le righe diverse. **Annulla** o Esc conserva la bozza senza salvarla. **Salva comunque**
mantiene le differenze. **Uniforma alla testata e salva** copia su tutte le righe anche le descrizioni e i campi
contabili vuoti. La copia avviene nella bozza locale così resta disponibile se il server rifiuta il salvataggio.
La conferma riprende l’azione scelta, compresa l’uscita o l’invio in firma. Chi modifica solo i colli salta il
controllo.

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
La stessa regola vale per le note di sovrapposizione e Shock Recorder nei colli. Con Dangerous **No** il peso
netto pericoloso si svuota e si disabilita. Se la merce non è sottoponibile a raggi X, scegli **No** e descrivi
il motivo nel campo accanto. Passando a **Sì** il campo si svuota e scompare.

In **Dettaglio**, quantità e UM condividono una colonna. Cerca per sigla o nome e conferma per vedere solo la sigla.
Inserisci il peso netto unitario in kg e il valore unitario nella valuta della testata, di default in euro.
Le unità restano visibili a destra anche nei campi vuoti. Peso netto totale e valore totale sono in sola lettura.
Il modulo li calcola dalla quantità e dai valori unitari senza salvarli come campi aggiuntivi.

## Approvazioni

In **Approvazione** usa **Aggiungi approvatore**. Cerca un nome utente nella tendina, eventualmente filtrando
per ruolo. Solo per Ufficio Ricezione & Spedizione compaiono le sedi. La ricerca include chi è abilitato in almeno
una delle sedi spuntate. La scelta di un utente disabilita ruolo e sedi. **Cancella utente** riattiva i filtri.
La nomina personale salva solo il nome utente. Senza utente, la richiesta è per ruolo e richiede una sola firma,
anche con più sedi. Per l’Ufficio occorre almeno una sede. RdS e Custom & Logistics valgono per tutte le sedi.

Il popup usa CatalogPicker e [ClearButton](../../shared/SearchField.tsx) per rimuovere la selezione.
`GET /api/rds/approvers` verifica il permesso di invio e restituisce solo i nomi
utente, filtrati per `role` e parametri `site` ripetuti. Le vecchie assegnazioni all’Ufficio conservano come
sede la divisione salvata. La migrazione 17 estende le firme già in corso senza duplicarle.

Trascina le righe con la maniglia o usa le frecce. Sposta anche il separatore per cambiare gruppo.
Solo gli approvatori hanno la matita per la modifica. Le frecce e il cestino restano allineati a destra su tutte le
righe.

[Approvers](Approvers.tsx) modifica l’ordine nella bozza. Il popup conferma una sola riga. Al salvataggio
[assignments](DraftFields.tsx) numera i gruppi non vuoti e scarta i separatori iniziali, ripetuti e finali.
La riapertura ricostruisce un separatore a ogni cambio di gruppo.

Con almeno una merce e un approvatore, **Invia in firma** salva anche le modifiche locali e blocca i dati da approvare.
Il server verifica permessi, versione e assegnazioni nella stessa transazione. Solo la Scrivania mostra
il numero di firme attive. Il comando **Aggiungi separatore** inserisce una riga trascinabile.
La pagina distingue una coda vuota da un errore del servizio. In caso di errore mostra subito **Riprova**.
In [Approvazioni](Approvals.tsx) consulta le RdS inviate in firma delle sedi accessibili e le richieste assegnate
a te. **In attesa della tua firma** restringe la lista alle azioni disponibili. Seleziona la riga per consultare la RdS
in una finestra di sola lettura. Usa la **X**, premi Esc o fai clic fuori dalla finestra per tornare alla lista
senza registrare una decisione né perdere i filtri.
Il dettaglio usa `PracticeForm` e `Shipment` in sola lettura. `GET /api/approvals/{id}` verifica lo stesso accesso
della lista anche per chi ha una nomina personale senza permessi sulla sede. Se il caricamento fallisce, **Riprova**
richiede di nuovo il dettaglio senza chiudere la finestra.

**Approva** e **Rifiuta** compaiono solo nel pannello **Azioni** del dettaglio. Il rifiuto richiede una motivazione.
Finché la RdS è **In Firma**, in **Tutte le approvazioni** puoi invertire la tua decisione. Se hai più incarichi sulla
stessa RdS
ogni firma modificabile ha una riga. Il server ricontrolla firmatario, eventuale ruolo e sedi, stato e versione sotto
blocco della pratica. Ogni decisione aggiorna la versione. Il gruppo successivo si apre dopo tutte le risposte del
precedente. All’ultima firma basta un rifiuto per chiudere la RdS come **Rifiutata**, altrimenti diventa
**Autorizzata**.

Il filtro personale usa `GET /api/approvals?firma=mia` e include le firme in assistenza.
La Scrivania usa `firma=scrivania` e mostra la prima firma pertinente per pratica nel turno attivo.
Una nomina personale compare anche senza ruoli. Per una firma di ruolo serve la competenza per quel ruolo
in almeno una delle sedi della firma. Le liste si aggiornano ogni 30 secondi a finestra
attiva.

Da una RdS rifiutata, **Crea nuova RdS in bozza** copia i dati e l’ordine degli approvatori nella revisione
successiva. Il motivo e le firme rimangono sulla richiesta precedente. È possibile creare una sola copia per revisione.

Il richiedente con permesso di modifica può usare **Annulla RdS** su una bozza o una richiesta in firma o autorizzata.
Dopo la conferma, `POST /api/rds/{id}/cancel` controlla sede, versione e stato sotto blocco della riga.
Lo stato Annullata è definitivo. Esclude la pratica dalle firme pendenti e dal consolidamento. Le firme già
registrate rimangono consultabili nello storico e perdono validità.

```mermaid
flowchart LR
	Bozza -->|Invia in firma| Gruppo[Firme in parallelo]
	Gruppo -->|Tutti approvano e restano gruppi| Successivo[Attiva il gruppo successivo]
	Successivo --> Gruppo
	Gruppo -->|Ultima firma| Autorizzata
	Gruppo -->|Un rifiuto motivato| Rifiutata
	Rifiutata -->|Nuova revisione| Bozza
```

[Il server](../../../../api/cmd/osiris/approvals.go) blocca la RDS per ogni decisione. Ogni firma e ogni
salvataggio dei colli incrementano la versione della pratica. La vista `pending_approvals`
seleziona solo il primo gruppo incompleto e verifica i ruoli correnti anche quando arriva la decisione.
I test sono in [approvals.spec.ts](../../../tests/approvals.spec.ts)
e [auth_test.go](../../../../api/cmd/osiris/auth_test.go).

## Dove intervenire

| Esigenza                                                   | File                                                                                          |
|------------------------------------------------------------|-----------------------------------------------------------------------------------------------|
| Definire un campo e il suo gruppo                          | [fields.ts](fields.ts), [DraftFields.tsx](DraftFields.tsx)                                    |
| Modificare la selezione del destinatario                   | [PartyPicker.tsx](PartyPicker.tsx)                                                            |
| Cercare progetti, centri o programmi                       | [Accounting.tsx](Accounting.tsx), [CatalogPicker.tsx](../../shared/catalog/CatalogPicker.tsx) |
| Cambiare le colonne di Merce                               | [ShipmentLists.tsx](ShipmentLists.tsx)                                                        |
| Assegnare quantità, calcolare residui e pesi               | [Colli / Imballi](../../shared/packing/README.md)                                             |
| Aggiungere una sezione o aprire il dettaglio con un errore | [Shipment.tsx](Shipment.tsx)                                                                  |

[Shipment](Shipment.tsx) monta [PackingSection](../../shared/packing/PackingSection.tsx) nella bozza RDS.
La pagina passa la verifica di ingombro, il catalogo dei tipi e i permessi. L’editor usa `boxesForSave` sia per
la pratica completa sia per il solo imballaggio. Il riepilogo, i requisiti MEM per il consolidamento e la scelta
dell’endpoint restano nella RDS.

Merce conserva i filtri sopra il pannello. In **Colli / Imballi** ogni scheda mostra Box ID e, se presente, il
bollino MEM. Apri la scheda per modificare il collo. L’icona arancione apre la tabella della merce diretta in sola
lettura. Il titolo mostra il Box ID e, se disponibile, il peso netto totale in kg, anche quando filtri la tabella.
Con **Aggiungi collo** crea ogni imballo al livello principale. Per raggruppare più colli già pronti, crea
un altro collo e trascina le loro schede al suo interno. Per estrarre un collo trascinalo sullo sfondo.
Lo spostamento avviene solo tramite trascinamento e include tutti i figli.
Eliminare un collo libera le quantità dirette e sposta i figli al livello del collo eliminato.

Prima di spostare un collo in un altro, [Shipment](Shipment.tsx) invia identificativi, Box ID, relazioni e misure
a `POST /api/rds/boxes/fit`. Gli errori mostrano il Box ID della scheda interessata. Se manca, usano
«Collo» e il numero progressivo. Se la verifica fallisce, lo spostamento non viene applicato. Chiudi l’avviso con la X a
destra. Se riprovi lo stesso spostamento, la verifica si ripete.
Le modifiche alle misure
avviano una nuova verifica. Il [server](../../../../api/cmd/osiris/fit.go) ripete il controllo al salvataggio.
Per annidare servono tre misure positive in cm sia sul padre sia su ciascun figlio. Il calcolo considera i colli
come parallelepipedi, usa tutto lo spazio dichiarato dal padre e prova le rotazioni ortogonali. Per ogni coppia che
si sovrappone prova a separarla lungo ciascun asse nei due versi. Il controllo riguarda i figli diretti a ogni
livello. La merce sfusa non ha dimensioni. Se la ricerca supera il limite di lavoro, un errore specifico blocca il
salvataggio senza dichiarare impossibile la disposizione.

In **Tipo imballo** cerca per codice o descrizione, anche per gli imballi interni. Il menu usa
[Tipi imballo](../tables/README.md) e mostra il nome completo. Salva il codice in `boxType`.
[PackagingIcon](../../shared/packing/PackagingIcon.tsx) associa la stessa icona al singolare e al plurale nel menu, nel
campo
e sulla scheda del collo. Per i tipi aggiunti al catalogo usa un pacco generico.
In **Identificazione collo**, **Note** usa `boxDescription` per conservare le descrizioni delle bozze esistenti.
Il server verifica i nuovi codici anche quando salvi solo i colli. Confronta gli ID dei colli per conservare
i valori storici a testo libero finché non cambi tipo.

Nel dettaglio del collo, **Contenuto** elenca materiali, descrizioni, quantità assegnate e pesi. Con **Gestisci merce**
seleziona le righe e ripartisci le quantità disponibili. **Conferma** o Ctrl/Cmd+S applica le modifiche alla bozza
locale. Con Annulla, Esc o un clic fuori dalla finestra puoi salvare le modifiche nella bozza, scartarle o continuare
a modificare. Se nulla è cambiato la finestra si chiude subito. **Salva bozza** registra la pratica sul server.

Nei campi e nelle tabelle leggi l’unità accanto al valore, per esempio **45 kg** o **120 cm**.
Digita solo il numero. I filtri e i calcoli usano il valore senza suffisso.

Il peso netto è in sola lettura. Per un contenitore il netto è la somma dei lordi dei figli diretti, senza aggiungere
la merce sfusa. Se manca un lordo, il netto resta vuoto. Per un collo senza figli il calcolo usa la quantità
assegnata a ogni riga diretta per il peso unitario,
anche per le righe escluse dai filtri. Se manca un peso o il collo è vuoto, il netto resta vuoto.
Il lordo inferiore al netto e la tara negativa producono subito un errore e bloccano il salvataggio.
Il server ricalcola il netto dalle assegnazioni quando i pesi sono disponibili e controlla i valori ricevuti.
Inserisci la tara per ottenere il lordo o il lordo per ottenere la tara. Il form e il salvataggio usano
`boxWeights` anche quando il peso unitario cambia nella scheda Merce. Alla riapertura, se entrambi i valori
sono presenti, la tara resta fissa perché dipende dall’imballo.

La versione serve a rilevare modifiche simultanee e resta interna per evitare confusione con le revisioni della RDS.
Quando il browser riprende il focus, `Editor` controlla la versione. Una bozza modificata rimane locale. Il salvataggio
include la versione letta e omette i campi di audit delle righe. Alla prima creazione l’URL viene sostituito con quello
restituito dal server.

Prove principali
in [draft](../../../tests/draft.spec.ts), [packing](../../../tests/packing.spec.ts), [units](../../../tests/units.spec.ts), [accounting](../../../tests/accounting.spec.ts)
e [material](../../../tests/material.spec.ts).

## Permessi per sede

Il badge indica lo stato della pratica. I comandi disponibili e i campi abilitati riflettono i permessi
dell’operatore. Evita avvisi fissi che ripetono lo stato o spiegano il ruolo. Mantieni le conferme,
i motivi di rifiuto e gli errori che richiedono un intervento.

La vista `rds_access` determina le azioni lato server. RdS permette la compilazione in tutte le sedi e
Custom & Logistics consente la lettura globale. Nelle sedi selezionate l’Ufficio Ricezione & Spedizione può
modificare i colli in **Bozza**, **In Firma** e **Autorizzata**. Solo questo ruolo nella sede della RDS può inserire o
modificare i bollini
MEM (`canPack`). Gli altri operatori li vedono in sola lettura. Con la sola azione `pack`, l’editor abilita la
sezione Colli / Imballi e invia sito, versione e colli a `PUT /api/rds/{id}/boxes`. Il server valida le quantità contro
le righe salvate e aggiorna solo i colli. La competenza riguarda la Scrivania e non cambia i permessi di accesso
manuale.

## Consolidamento

Apri la RDS dalla Scrivania o dalla lista. In **Colli / Imballi** puoi creare, eliminare e annidare i colli,
ridistribuire la merce e cambiare i bollini. In firma e dopo l’autorizzazione usa **Salva colli** o Ctrl/Cmd+S
anche per un imballaggio parziale. Testata, righe e firme restano invariate.

**Consolida** compare per l’Ufficio della sede su una RDS autorizzata quando hai assegnato tutta la quantità
di ogni riga e ogni collo, compresi contenitori e colli interni, ha un MEM. La finestra di conferma avvisa che
non potrai più modificare nemmeno i colli e gli imballi. **Torna alla RDS** o Esc chiude la finestra
e conserva le modifiche locali senza salvarle.

**Conferma consolidamento** invia anche le modifiche in corso con `consolidate: true`. Il server ricontrolla
permessi, stato, versione, quantità e MEM nella stessa transazione. La RDS esce dalle richieste da consolidare.
Puoi consultarla dalla lista RDS. Il badge **Consolidata** accanto al numero indica lo stato della pratica.
Tutte le sezioni sono in sola lettura anche per l’Ufficio della sede. Se la RDS è nazionale e ha colli esterni
liberi, **Crea DDC** apre [Uscita Merce](../ddc/README.md). La RDS compare nelle uscite da fare delle sedi di
competenza.

Dopo il consolidamento solo Admin può annullare la RDS e solo finché almeno un collo esterno non è in una DDC
confermata. Le DDC in bozza vengono annullate nella stessa transazione. Quelle confermate rimangono valide.
La data di consolidamento rimane nello storico.
