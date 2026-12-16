# Schermate di Osiris

Chi passa da una RDS a un’entrata o a un’uscita merce deve ritrovare gli stessi comandi nello stesso posto.
In particolare **Colli / Imballi è una sola schermata per tutte e tre le pratiche**. Una correzione al calcolo
del peso o alla finestra di assegnazione deve raggiungerle tutte con una sola modifica.

Il riferimento per le nuove schermate è l’interfaccia in uso, descritta qui e nelle guide collegate.
Il mockup iniziale è superato. I numeri di pagina nel piano hanno solo valore storico.
Per stabilire chi può agire e con quali conseguenze consulta
i [flussi operativi](../../documentation/project_structure.md),
i [ruoli](../../documentation/implementation/RUOLI.md) e le decisioni della singola pratica.

## Prima di scrivere un componente

1. Descrivi da dove arriva l’operatore, cosa deve vedere o cambiare, quale azione conclude il lavoro e dove torna.
2. Cerca lo stesso gesto nelle [schermate esistenti](README.md). Se esiste già in `shared/`, usa il componente
	ed estendilo lì per tutti. Se esiste solo dentro una pratica, estrailo con gli stili e le prove prima di riusarlo.
3. Per una sezione identica condividi l’intera sezione. Per sezioni simili condividi i gruppi di campi e le
	interazioni comuni. Componi le differenze nella pagina della pratica. Evita copie di JSX, CSS, calcoli e controlli.
4. In `features/<nome>/` tieni pagina, tipi, regole di dominio e raccordo con le API. Collega percorso e menu in
	[App](App.tsx). Documenta nel README della funzione solo il flusso, le scelte specifiche e le prove pertinenti.
	Collegalo dall’[indice](README.md). Se cambia una convenzione comune aggiorna questa guida e quella del componente.

## Dove inizia il lavoro

- **Scrivania** raccoglie le attività in sospeso di competenza. La lista di reparto permette di consultare anche
	le pratiche accessibili in assistenza e quelle concluse. Usa la stessa azione e lo stesso dettaglio da entrambi
	gli ingressi. I contatori corrispondono alla coda prima dei filtri locali. Mantieni selezionato il blocco anche
	quando si svuota. Vedi [Scrivania e lista RDS](features/desk/README.md).
- **Lista** con titolo, ricerca, comando di creazione se consentito e risultati. Apri la pratica dalla riga o dal
	suo collegamento. Usa un URL stabile. La freccia torna alla provenienza, anche dopo il primo salvataggio.
	Da un collegamento diretto torna alla lista del tipo di pratica.
- **Consultazione in finestra** per decidere senza perdere la lista. Riusa la pratica in sola lettura senza freccia.
	Metti le decisioni in **Azioni**. X, Esc e clic esterno chiudono senza decidere. In caso di errore consenti
	di riprovare sul posto. Vedi [Approvazioni](features/rds/Approvals.tsx).
- **Amministrazione** con elenco e modifica mirata. Mantieni ricerca e posizione del menu quando cambi catalogo,
	rinnova solo il pannello dati. Mantieni i filtri al ritorno dai permessi di un utente.
	Vedi [Tabelle](features/tables/README.md) e [Utenti](features/users/README.md).

## Aspetto e disposizione

Usa testi, etichette ed errori in italiano. Riprendi le parole già usate per la stessa operazione.
Il pulsante dice cosa succede, per esempio **Aggiungi collo**, **Salva colli** o **Conferma consolidamento**.
Per i pulsanti con sola icona assegna un nome accessibile che identifichi anche l’oggetto dell’azione.

- [App.module.css](App.module.css) definisce Inter a 14 px, titoli, fondo chiaro, pannelli bianchi, bordi,
	colori e focus. Usa `primary` per l’azione principale, `outline` per le altre, le icone Lucide già associate
	alla funzione e le variabili `--blue`, `--line`, `--muted`. Cambia lo stile comune alla fonte.
- Mostra lo stato accanto al numero e in lista con lo stesso `badge` e `data-status`. Mantieni il testo visibile.
	Bozza è grigia, In Firma ambra, Autorizzata verde, Consolidata blu, Rifiutata rossa e Annullata viola.
	Evita avvisi fissi che ripetono stato o ruolo. Mostra motivi di rifiuto, conflitti ed errori su cui intervenire.
- Nel [modulo della pratica](shared/practice/README.md) metti freccia, titolo e stato in alto, schede e pannello
	attivo a sinistra, riepilogo e **Azioni** a destra. Nel piè di pagina mostra lo stato del salvataggio e
	i comandi rapidi della sezione. Il riepilogo usa l’intera bozza, inclusi i dati fuori filtro.
- Mantieni le soglie dei fogli di stile comuni. Fino a 1180 px il riepilogo passa sotto il contenuto, fino a
	850 px si usa il menu mobile, fino a 620 px la testata della pratica scorre con la pagina. Lascia scorrere
	orizzontalmente le barre di schede e le liste larghe dentro i rispettivi contenitori.
- Raggruppa i campi con titolo ed etichette visibili. La [griglia RDS](shared/practice/Fields.module.css)
	usa tre colonne, intervalli di 14 px e una colonna su schermi piccoli. Affianca quantità e UM, prefisso e
	telefono, spunta e dettaglio. Riserva la larghezza intera alle coppie estese e alle note lunghe.

## Struttura di una pratica

La [pagina](features/rds/Editor.tsx) possiede un solo `FormProvider` di React Hook Form. La bozza resta sopra
le schede. [PracticeForm](shared/practice/PracticeForm.tsx) gestisce invio, uscita e azioni globali.
[PracticeLayout](shared/practice/PracticeLayout.tsx) dispone contenuto, avviso, riepilogo e comandi.
Passa le azioni della pratica in `actions`, quelle rapide in `footerActions`. Usa `type="button"` per i comandi
che non devono inviare il modulo.

Segui l’ordine di [Shipment](features/rds/Shipment.tsx) per le sezioni pertinenti al flusso.

1. **Dati Principali** per identificazione, soggetti e gruppi di dati di testata.
2. **Merce** con numero di righe, lista e dettaglio. **Aggiungi merce** apre la nuova riga. Torna alla lista
	con i filtri intatti. Identifica le righe con ID locali stabili anche prima del salvataggio.
3. **Colli / Imballi** con numero di colli, compresi quelli interni.
4. Separa con `separatorBefore` le sezioni successive, come **Allegati**, **Trade Compliance** e **Approvazione**.
	Conta solo gli approvatori effettivi. In RDS Allegati è ancora un pannello vuoto.

Usa [Tabs](shared/tabs/README.md) con ID stabili. Al cambio scheda chiudi il dettaglio e conserva bozza e filtri
nel genitore. Le frecce orizzontali, Home e Fine spostano il focus. Invio o Spazio attivano la scheda.
Usa React Router per spostarti tra pagine.

## Liste e filtri

- Usa [ListView](shared/list/README.md) per ogni elenco di dati, anche in una finestra. Definisci `rowKey`
	e per colonna chiave stabile, etichetta, larghezza, valore e tipo. Separa `value` da `render` per filtrare
	numeri senza unità, date civili e codici con zeri iniziali. Mantieni le larghezze anche a zero risultati.
- Riserva `actions` ai comandi di riga. Collega `openRow` e il comando principale alla stessa funzione.
	Apri il record originale anche dopo un filtro. Usa `keepVisible` per una riga in modifica o con errore.
- I [filtri collegati](shared/list/FILTERS.md) accettano qualsiasi valore selezionato nella stessa colonna e
	richiedono tutte le condizioni tra colonne. Ogni menu applica gli altri filtri e la ricerca. Gli intervalli
	sono inclusivi. Chiudere il menu conserva le scelte. La X della ricerca cancella solo il testo.
- In remoto applica permessi, ricerca e filtri prima di paginare. Calcola totale, opzioni ed esportazione
	sull’intero insieme pertinente. Con `useListPages` separa le richieste per contesto, ricerca e filtri.
	Carica altri blocchi allo scorrimento. Distingui attesa, elenco vuoto ed errore. **Riprova** mantiene le righe
	già ricevute.

## Compilazione e tastiera

- Mantieni il focus visibile e l’ordine di Tab coerente con la lettura. Invio nei campi non salva la pratica.
	Sulle caselle cambia la spunta una volta. Per le date usa `input type="date"` e [dateKeyDown](shared/dateKeyDown.ts).
	Le frecce cambiano segmento, Invio apre il calendario, Tab e Maiusc+Tab attraversano la data in un passo.
- Per testo libero usa [SearchField](shared/SearchField.tsx). La X restituisce il focus. Per rimuovere una
	selezione usa `ClearButton`. Distingui i comandi con etichette accessibili.
- Per scegliere usa [CatalogPicker](shared/catalog/README.md). Cerca per parole anche parziali, senza distinguere
	accenti o maiuscole. La spunta mostra la scelta confermata, il bordo blu segue le frecce. Invio seleziona,
	Esc chiude. Nei campi vincolati Tab può confermare la voce evidenziata o univoca. Per una scelta esplicita
	come Causale imposta `confirmOnBlur={false}`. Solo clic o Invio cambiano la scelta.
- Salva il valore confermato. Se il documento conserva anche una descrizione storica, aggiornala insieme al
	codice solo alla nuova scelta. Rinnova i cataloghi senza riscrivere la bozza. Mantieni leggibili le voci ritirate.
- Mostra le unità anche a campo vuoto. Accetta virgola o punto con [numberOf](shared/decimal.ts).
	Calcola i totali in sola lettura su tutte le righe. Quando una spunta rende inapplicabile un dettaglio,
	svuotalo e disabilitalo. Conserva invece i valori dei campi bloccati per permessi o stato.
- Se un modello sostituisce testo personalizzato, chiedi conferma. Se una riga eredita valori dalla testata,
	lascia modificabile la copia. In RDS le differenze contabili si possono mantenere o uniformare esplicitamente
	al salvataggio. Vedi le [regole specifiche RDS](features/rds/README.md).

## Salvataggio, errori e uscita

1. Mostra **Salva bozza** nelle Azioni quando la pratica è modificabile e ci sono variazioni. Usa `saveLabel`
	per un salvataggio parziale. Ctrl/Cmd+S e pulsante devono acquisire anche l’ultimo campo attivo e seguire
	lo stesso percorso. Blocca invii ripetuti durante l’attesa.
2. Il grigio indica sola lettura o disabilitazione. L’arancione (`data-pending`) indica dati richiesti più avanti
	e consente la bozza. Il rosso (`aria-invalid`) ha precedenza e blocca l’azione corrente. Aggiorna mentre si
	digita. Distingui gli obblighi della bozza da quelli di firma o conferma.
3. Per gli errori di campo apri scheda e dettaglio corretti, porta il focus sul primo errore e collega la
	descrizione accessibile. Per più righe indica codici o numeri nell’ordine della pratica. La X nasconde solo
	l’avviso. Un altro tentativo deve poterlo mostrare di nuovo.
4. Usa il [dataProvider](dataProvider.ts) di Refine. Invia la versione letta. Go ricontrolla azione, sede,
	reparto, stato e versione alla scrittura. Su conflitto 409 conserva i valori locali. La versione tecnica
	resta distinta dalla revisione visibile. Solo dopo il successo riallinea bozza e cache, aggiorna liste e
	contatori e sostituisci l’URL di creazione con quello del record.
5. Se ci sono modifiche, offri **Salva ed esci**, uscita senza salvare e permanenza nella pratica. Esc lascia
	aperta la pratica. Esci dopo il salvataggio solo se riuscito. In una finestra di modifica limita lo scorrimento
	alla finestra e proteggi le modifiche anche con Esc e clic esterno. Senza variazioni chiudi subito.
6. Un aggiornamento remoto non deve cancellare modifiche locali. Alla scadenza della [sessione](features/auth/README.md)
	blocca la schermata e proteggi la bozza in memoria. Non mostrarla a un altro utente.

## Colli / Imballi condivisi

Usa [PackingSection](shared/packing/README.md) per RDS, Entrata Merce e Uscita Merce. RDS
e [DDC](features/ddc/README.md) la usano già.
La sezione include schede, dettaglio, icone, stili, assegnazioni, pesi e gerarchia.
Il [modello](shared/packing/model.ts)
fornisce anche i controlli e la preparazione dei colli per il salvataggio.

La pagina passa il catalogo, i permessi distinti per colli e MEM, lo stato di attesa, gli errori e la verifica
dell’ingombro. Mantieni nella pratica URL, ruoli, firme, consolidamento e movimenti di magazzino. In RDS chi può
solo imballare usa **Salva colli** in firma e dopo l’autorizzazione. **Consolida** richiede una RDS autorizzata,
permesso sulla sede, tutta la merce assegnata e MEM su ogni collo. Le transizioni di entrata e uscita seguono
i rispettivi flussi.

### Comportamento da conservare

1. **Aggiungi collo** crea al livello principale. La scheda mostra icona del tipo, Box ID e MEM se presente.
	Aprila per modificare. L’icona arancione mostra la sola merce diretta in lettura con il netto totale disponibile.
2. Nel dettaglio mantieni **Contenuto**, **Identificazione collo** (MEM, tipo, Box ID, note), **Dimensioni e pesi** (tre
	misure in cm, tara, netto e lordo in kg) e **Movimentazione** (sovrapponibilità,
	Shock Recorder e rispettive note). Cerca il tipo per codice o descrizione, mostra il nome e salva il codice.
3. **Gestisci merce** ripartisce una riga su più colli entro la disponibilità. Impedisci di eliminare merce
	assegnata. Nella finestra **Conferma** o Ctrl/Cmd+S aggiorna solo la bozza locale. Il salvataggio della
	pratica registra le assegnazioni sul server.
4. Trascina un collo sul contenitore per annidarlo o sullo sfondo per estrarlo. Sposta insieme i discendenti.
	Impedisci cicli. Prima di annidare verifica tre misure positive di padre e figli e la disposizione sul server.
	Se fallisce, indica il Box ID o il progressivo e lascia invariata la gerarchia. Ripeti il controllo al cambio
	misure e al salvataggio. Eliminando un collo libera le assegnazioni dirette e promuovi i figli al suo livello.
5. Per un collo senza figli somma quantità assegnata per peso unitario di ogni riga. Per un contenitore somma
	solo i lordi dei figli diretti. Se mancano pesi necessari o il collo è vuoto lascia vuoto il netto.
	Calcola il lordo dalla tara o viceversa. Alla riapertura mantieni fissa la tara se entrambi sono presenti.
	Tara negativa o lordo inferiore al netto bloccano il salvataggio.

## Prove prima di consegnare

- [ ] Aprire dalla Scrivania e dalla lista, tornare al punto di partenza e riaprire dall’URL diretto.
- [ ] Provare tastiera e schermo stretto, filtri combinati, zero risultati, dettaglio e ritorno alla stessa lista.
- [ ] Salvare dall’ultimo campo con pulsante e scorciatoia. Cambiare scheda, aggiornare i cataloghi, simulare
	un errore di campo e un conflitto fra operatori. Verificare che nessuna modifica vada persa.
- [ ] Provare sola lettura, modifica parziale e completa, sede consentita ed esclusa, anche via URL e API.
- [ ] Ripetere le stesse prove degli imballi in ogni pratica collegata. Dividere 10 pezzi da 2 kg in 4 e 6.
	Con tare di 1 kg e 2 kg ottenere lordi di 9 e 14 kg. Annidare entrambi e verificare 23 kg netti nel padre
	anche dopo filtro, salvataggio e riapertura. Provare anche un ingombro impossibile e la rimozione del padre.
- [ ] Per conferme che muovono stock, ripetere la richiesta e verificare un solo effetto sulle giacenze.

Usa dati fittizi. Da `web/` esegui `npm run build` e le [prove Playwright](../tests) pertinenti.
Controlla quali test sono stati effettivamente eseguiti seguendo le [istruzioni di verifica](README.md#verifiche).
