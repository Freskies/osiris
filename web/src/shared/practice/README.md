# Comporre una pratica

Una pratica ha un solo modulo, un’intestazione con la freccia di ritorno, una sezione attiva, un riepilogo, le azioni e
lo stato di
salvataggio. La pagina mantiene la bozza sopra le sezioni, così cambiare scheda può smontare i campi senza perderne i
valori. [Practice.module.css](Practice.module.css) gestisce il comportamento dell’intestazione, il riepilogo laterale e
la resa degli errori. I campi disabilitati e in sola lettura condividono uno sfondo grigio chiaro. Gli errori hanno
la precedenza e restano evidenziati in rosso.
Per un campo vuoto da completare in una fase successiva imposta `data-pending="true"` sul controllo.
La pratica lo evidenzia in arancione. Riserva `aria-invalid="true"` agli errori della fase corrente.

```mermaid
flowchart TD
	Page[Pagina della pratica] --> Provider[FormProvider]
	Provider --> Form[PracticeForm]
	Form --> H[Freccia, titolo, stato e avvisi]
	Form --> L[PracticeLayout]
	L --> Tabs
	Tabs --> Main[Dati principali]
	Tabs --> Lines[Lista o dettaglio]
	L --> S[Riepilogo e pannello Azioni]
	L --> F[Stato di salvataggio e azioni rapide]
	Lines --> ListView
```

## Responsabilità

Il badge di stato usa l’attributo `data-status` e i colori di [App.module.css](../../App.module.css)
anche nelle liste. Bozza mantiene lo sfondo grigio. In Firma usa ambra, Autorizzata verde, Consolidata blu,
Rifiutata rosso e Annullata viola. La prop facoltativa `saveLabel` di PracticeForm sostituisce “Salva bozza” quando
l’operatore può salvare solo una parte della pratica, per esempio “Salva colli”.

| Componente                           | Cosa decide                                                                                       |
|--------------------------------------|---------------------------------------------------------------------------------------------------|
| Pagina della pratica                 | URL, lettura tramite Refine, permessi, validazione, payload, versione, gestione dei conflitti     |
| [PracticeForm](PracticeForm.tsx)     | Un unico submit, pulsante Salva bozza, Ctrl/Cmd+S, ritorno alla lista, spazio per azioni e avvisi |
| [PracticeLayout](PracticeLayout.tsx) | Posizione di schede, errore, riepilogo e stato della bozza                                        |
| Componenti di sezione                | Campi, elenchi, calcoli e azioni propri della pratica                                             |

## Esempio di composizione

Questo frammento mostra il corpo della pagina. `methods` proviene da React Hook Form. `save`, `record` e i componenti
delle due sezioni appartengono alla nuova feature.

```tsx
const [section, select] = useState<"main" | "lines">("main");
const filters = useColumnFilters();
const tabs = [
	{ id: "main", label: "Dati principali" },
	{ id: "lines", label: "Righe" },
] as const;

return (
	<FormProvider {...methods}>
		<PracticeForm title={record.number} status={record.status}
		              subtitle="Pratica" back={{ label: "Torna alla lista", go: () => navigate("/pratiche") }}
		              editable={canEdit}
		              busy={methods.formState.isSubmitting} onSave={save}
		              alerts={conflictMessage}>
			<PracticeLayout tabs={tabs} active={section} onChange={select}
			                dirty={methods.formState.isDirty} updatedAt={record.updatedAt}
			                error={issue?.message} summary={<Riepilogo/>}>
				{section === "main"
					? <DatiPrincipali/>
					: <Righe filters={filters}/>}
			</PracticeLayout>
		</PracticeForm>
	</FormProvider>
);
```

Per aggiungere un comando sotto il riepilogo passa `actions` a `PracticeForm`. Il contesto `PracticeActions` lo porta
a `PracticeLayout` insieme a Salva bozza quando il modulo è modificabile e ha variazioni. Per un comando di sezione
passa
`footerActions` a `PracticeLayout`. Usa `type="button"` per i comandi secondari.

## Quando si salva

Nei campi della pratica Invio non salva la bozza. Sulle caselle di controllo cambia la spunta una sola volta per
pressione. Le date e i selettori gestiscono Invio prima del modulo. Per salvare usa Salva bozza o Ctrl/Cmd+S.

Ometti `back` nella consultazione modale per nascondere la freccia e la conferma di uscita.
La freccia usa `back.label` ed esegue `back.go()` oppure, se ci sono modifiche, apre una conferma. Esc lascia aperta la
pratica.
Per Salva ed esci, `onSave(afterSave)` riceve `back.go`. La pagina esegue `handleSubmit` e naviga solo dopo
il salvataggio riuscito. Per un salvataggio normale `afterSave` è assente.

La scorciatoia chiama `requestSubmit()` sullo stesso modulo del pulsante. La pagina legge gli ultimi valori, convalida i
campi e invia la versione corrente. Dopo una risposta positiva riallinea il modulo alla risposta. Se la versione è
superata conserva la bozza e mostra il conflitto. Con un errore di campo apre la sezione corretta e porta il focus sul
controllo collegato a `draft-error`. La X di `PracticeLayout` nasconde il messaggio senza rimuovere la descrizione
accessibile del campo. Un messaggio diverso o un nuovo tentativo di salvataggio riapre l’avviso.

Vedi [Editor RDS](../../features/rds/Editor.tsx) e [composizione delle sezioni](../../features/rds/Shipment.tsx). Prima
di aggiungere una pratica verifica salvataggio dall’ultimo campo attivo, riapertura dall’URL, cambio scheda e modifica
concorrente.

## Campi e sezioni condivise

[Fields](Fields.tsx) usa lo stesso FormProvider della pagina. Passa a `BasicField` il percorso del campo,
etichetta, tipo, eventuale unità e gli insiemi `missing` e `pending` con i percorsi completi. `issue` collega
il messaggio al controllo. Per una spunta o scelta che abilita un dettaglio usa `PairedField` con `detailName`
e la definizione del dettaglio. Togliendo la spunta o scegliendo No si cancella il valore associato.
Con `showDetailFor` il dettaglio compare solo per il codice indicato e si svuota scegliendo un altro valore.
[Fields.module.css](Fields.module.css) definisce la griglia, le coppie, le misure e lo [storico](Audit.tsx).
Per orari locali usa il tipo `time` di `BasicField`, come in Ora ritiro della [DDC](../../features/ddc/README.md).
Usa [PackingSection](../packing/README.md) per la gestione completa degli imballi.
