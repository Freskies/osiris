# Schede

[Tabs](Tabs.tsx) mostra una barra scorrevole e il pannello attivo. Il genitore decide quale sezione mostrare. Gli
identificativi sono stabili anche se si riordinano le schede, si traduce il titolo o cambia il conteggio.

```tsx
const [active, select] = useState<"open" | "closed">("open");
const tabs = [
	{ id: "open", label: "Aperte", count: aperte.length },
	{ id: "closed", label: "Chiuse", count: chiuse.length },
] as const;

<Tabs label="Stato pratiche" items={tabs} active={active} onChange={select}>
	{active === "open" ? <Aperte /> : <Chiuse />}
</Tabs>
```

Imposta `separatorBefore: true` sulla prima scheda di un nuovo gruppo per mostrare una linea verticale.
Il separatore è decorativo e non riceve il focus.

Tab porta alla scheda selezionata. Le frecce orizzontali, Home e Fine spostano il focus. Invio o Spazio attivano la
scheda. L’attivazione esplicita evita di interrogare il server mentre si attraversano le schede. Il pulsante è sempre di
tipo `button`, anche dentro un modulo.

Mantieni nel genitore lo stato che deve sopravvivere al cambio di
pannello. [Intrastat](../../features/tables/Tables.tsx) azzera la pagina al cambio di direzione.
La [RDS](../../features/rds/Shipment.tsx) chiude il dettaglio e conserva la bozza. I collegamenti fra pagine restano in
React Router.
