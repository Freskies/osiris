# Comporre una pratica

Una pratica ha un solo modulo, un’intestazione con le azioni consentite, una sezione attiva, un riepilogo e lo stato di
salvataggio. La pagina mantiene la bozza sopra le sezioni, così cambiare scheda può smontare i campi senza perderne i
valori. [Practice.module.css](Practice.module.css) gestisce il comportamento dell’intestazione, il riepilogo laterale e
la resa degli errori. I campi disabilitati e in sola lettura condividono uno sfondo grigio chiaro. Gli errori hanno
la precedenza e restano evidenziati in rosso.

```mermaid
flowchart TD
	Page[Pagina della pratica] --> Provider[FormProvider]
	Provider --> Form[PracticeForm]
	Form --> H[Titolo, stato, azioni e avvisi]
	Form --> L[PracticeLayout]
	L --> Tabs
	Tabs --> Main[Dati principali]
	Tabs --> Lines[Lista o dettaglio]
	L --> S[Riepilogo]
	L --> F[Stato di salvataggio e azioni rapide]
	Lines --> ListView
```

## Responsabilità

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
		              subtitle="Pratica" backTo="/pratiche" editable={canEdit}
		              busy={methods.formState.isSubmitting} onSave={methods.handleSubmit(save)}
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

Per aggiungere un comando di intestazione passa `actions` a `PracticeForm`. Per un comando di sezione passa
`footerActions` a `PracticeLayout`. Usa `type="button"` per i comandi secondari.

## Quando si salva

La scorciatoia chiama `requestSubmit()` sullo stesso modulo del pulsante. La pagina legge gli ultimi valori, convalida i
campi e invia la versione corrente. Dopo una risposta positiva riallinea il modulo alla risposta. Se la versione è
superata conserva la bozza e mostra il conflitto. Con un errore di campo apre la sezione corretta e porta il focus sul
controllo collegato a `draft-error`.

Vedi [Editor RDS](../../features/rds/Editor.tsx) e [composizione delle sezioni](../../features/rds/Shipment.tsx). Prima
di aggiungere una pratica verifica salvataggio dall’ultimo campo attivo, riapertura dall’URL, cambio scheda e modifica
concorrente.
