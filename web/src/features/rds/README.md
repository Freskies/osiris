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

## Dove intervenire

| Esigenza                                                   | File                                                                     |
|------------------------------------------------------------|--------------------------------------------------------------------------|
| Definire un campo e il suo gruppo                          | [fields.ts](fields.ts), [DraftFields.tsx](DraftFields.tsx)               |
| Modificare la selezione del destinatario                   | [PartyPicker.tsx](PartyPicker.tsx)                                       |
| Cercare progetti, centri o programmi                       | [Accounting.tsx](Accounting.tsx), [CatalogPicker.tsx](CatalogPicker.tsx) |
| Cambiare le colonne di Merce o Colli                       | [ShipmentLists.tsx](ShipmentLists.tsx)                                   |
| Assegnare quantità, calcolare residui e pesi               | [Contents.tsx](Contents.tsx), [DraftFields.tsx](DraftFields.tsx)         |
| Aggiungere una sezione o aprire il dettaglio con un errore | [Shipment.tsx](Shipment.tsx)                                             |

Merce e Colli mantengono due stati filtro distinti sopra i pannelli. La lista passa l’indice originale al dettaglio. Le
quantità assegnate sono legate all’ID della riga. I totali usano tutte le righe della bozza anche quando l’operatore ne
vede solo una parte. Il contenuto del collo mantiene visibili la cella in modifica e le righe con errori.

Quando il browser riprende il focus, `Editor` controlla la versione. Una bozza modificata rimane locale. Il salvataggio
include la versione letta e omette i campi di audit delle righe. Alla prima creazione l’URL viene sostituito con quello
restituito dal server.

Prove principali
in [draft](../../../tests/draft.spec.ts), [packing](../../../tests/packing.spec.ts), [units](../../../tests/units.spec.ts), [accounting](../../../tests/accounting.spec.ts)
e [material](../../../tests/material.spec.ts).
