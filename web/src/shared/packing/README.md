# Colli / Imballi

[PackingSection](PackingSection.tsx) gestisce l’intera scheda di RDS, Entrata Merce e Uscita Merce.
L’operatore crea i colli, distribuisce quantità, imposta misure e pesi e trascina un collo dentro un altro.
La conferma in **Gestisci merce** aggiorna la bozza. Solo il salvataggio della pratica scrive sul server.
Le [regole delle schermate](../../SCHERMATE.md) descrivono il comportamento comune.

## Collegare una pratica

1. Il modulo React Hook Form della pagina deve includere [PackingDraft](model.ts). Inizializza `lines` e `boxes`
	anche quando sono vuoti. Ogni riga fornisce ID stabile, codice, descrizione, quantità, UM e peso unitario in kg.
	I campi aggiuntivi della pratica restano sulla riga. `contents` associa gli ID alle quantità decimali in stringa.
	Usa `normalizeBoxes` in lettura per i colli storici senza padre o contenuto.
2. Mantieni scheda e indice del dettaglio nella pagina. Passa `detail` e `open` per aprire anche il collo segnalato
	da un errore. Con `null` appare la gerarchia. Usa un solo FormProvider e conserva i valori al cambio scheda.
3. Passa il catalogo `packaging` con codice e nome, `editable` per i colli, `canEditMem` per i bollini e `busy`
	durante il salvataggio. Il MEM vuoto modificabile è arancione. La pratica decide a quale fase richiederlo.
4. Fornisci una funzione stabile `checkFit` che riceve la geometria proposta e restituisce una promessa con
	stringa vuota per l’esito positivo o un messaggio italiano anche in caso di rete non disponibile.
	Collega `setFitError` all’avviso di PracticeLayout. La sezione verifica prima di annidare e dopo le modifiche
	alle misure. Il server ripete la verifica alla scrittura.
5. Anche a scheda chiusa applica `dimensionErrors(boxes)`, `weightError(draft)` e `allocationError(draft)`.
	Passa i percorsi non validi in `missing` e l’errore attivo in `issue`. Un errore di disponibilità può riguardare
	la quantità nella scheda Merce. Blocca la rimozione di righe assegnate.
6. Usa `boxesForSave(draft)` per ricalcolare i pesi dai valori correnti e omettere i dati di audit.
	La pagina gestisce versione, permessi, destinazione della richiesta e azioni di processo.

Vedi [Shipment](../../features/rds/Shipment.tsx) per il collegamento e [Editor](../../features/rds/Editor.tsx)
per il salvataggio. Evita dipendenze dalla RDS dentro questa cartella.

## Dove intervenire

- [Packages](Packages.tsx) mostra gerarchia e anteprima. [Contents](Contents.tsx) gestisce la ripartizione.
- [BoxFields](BoxFields.tsx) usa i [campi comuni](../practice/README.md) e le [icone](PackagingIcon.tsx).
- [model](model.ts) contiene definizioni, pesi, residui e controlli indipendenti dalla pratica.

Esegui le [prove degli imballi](../../../tests/packing.spec.ts) con i dati di sviluppo e ripeti il percorso
in ciascuna pratica collegata. Il test di salvataggio parziale simula le risposte API per controllare i dati inviati.

## Selezionare imballi già definiti

Per [Uscita Merce](../../features/ddc/README.md) passa `editable={false}` e ometti `checkFit` e `setFitError`.
La sezione mostra i pesi registrati, senza ricostruire il netto dalla merce dei sottoimballi.
Con `selection={{ids, toggle}}` la pagina controlla le caselle di selezione e aggiorna le quantità mostrate.
La selezione non consente di spostare, modificare o eliminare colli. Omettila per consultare una DDC chiusa.
