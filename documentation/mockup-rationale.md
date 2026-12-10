# Osiris desktop UX mockup

Open [the interactive prototype](mockup/index.html) in Edge or Chrome. It runs locally with Italian UI copy and
fictitious records. Aim for a desktop window at least 1,100 pixels wide. Use the site selector to compare Torino and
Genova.

## Review these flows

| Task                                | Where to start                              | What to look for                                                                                                                           |
|-------------------------------------|---------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------|
| Resume a shipment draft             | La mia scrivania → Bozze da riprendere → Materiali      | Change the quantity, press Ctrl+S with the cursor still in the field, then reload the same URL.                                            |
| Review parallel approval            | Approvazioni → 26-RDS-GE-0081 → Approvatori | Maria completes the current three-person group. Anna's named assignment becomes active and the request stays In Firma.                     |
| Correct a rejected request          | La mia scrivania → RDS da correggere | Read the reviewer and reason, create the correction draft, and open Materiali to fill in the missing serial number. |
| Finish an international receipt     | Entrata merce → 26-GE-0051                  | Follow the linked draft Import, confirm it, then return to the existing CMR and complete the receipt.                                      |
| Hand off an international shipment  | La mia scrivania → Ruolo demo Magazzino → RDS da consolidare | Inspect the packaging, consolidate, follow the linked Export example, confirm it, and create the DDC draft.                                |
| Discharge a temporary customs entry | Merce in temporanea → Prepara un rientro    | Try 9 against 8 outstanding. Then discharge 3, check that 5 remain, discharge the rest, and use Mostra anche righe a 0 to see the history. |
| Ask for help while editing | Question mark in the top bar | Ask how to correct an RDS or how to sign. Keep the current case open. |

## Design rationale

### Start with the operator’s own work

La mia scrivania opens with active approvals, then rejected requests that need correction, then drafts and requests waiting for another signer. A rejection includes its reason, reviewer, and a direct action to create the correction draft. After opening a correction, the new draft takes over as the actionable item and the original stays in the RDS archive. Drafts are separated from time-sensitive work. The Magazzino example shows ready receipts and dispatches, authorized RDS consolidation, and a lower-priority group for pending customs cases. The customs example highlights confirmable cases. Quick-start actions follow the active working role.

The demo role selector is for comparing views. In production, the desk should combine work across the operator’s authorized roles by default, with optional role and site filters. Prioritize eligible signatures and rejected work, then sort each group by real deadlines and age. Document lists still provide access by case type and identifier.

### Put guidance behind the help button

The question mark opens a non-modal assistant so an operator can ask for help while keeping the current record visible. The mockup answers common questions locally with sample responses. Use the record banner for an actual blocker or rejection, and keep the case links near the data. This leaves the desk focused on work and moves general instructions to the place operators ask for them. A production assistant should answer from approved operating guidance and should use workspace context only within the operator’s scope.
### Keep the site and the document in view

The top bar holds the site filter, while each record shows its own site. The profile and record header retain Divisione
as a separate value. This matters when an operator works across sites or centralized Customs hands a case back to a
warehouse. The prototype uses an example multi-site persona. In the application, the site picker, counts, queues,
related links, and files must all reflect Go authorization by action, site, and department. Read-only and
administrator-override states should be explicit in the record. The precedence of user adjustments and role grants is an
open policy decision.

### Use a consistent editor across case types

The editor keeps identity, status, and the next workflow action above the sections. Frequent work goes in Dati
principali and Materiali. Trade Compliance gets a visible section on every case, with case and line data presented
separately. Customs cases add declaration and invoice sections. A desktop table keeps quantities and line references
easy to compare, and the side panel keeps related processes one click away. The visual system uses a dark navigation
column, a quiet neutral working area, and a single accent for primary actions. Status text and keyboard focus remain
visible independently of color.

For shared accounting references, propose an explicit preview before applying common values to lines with existing
exceptions. Show each effective value on its material line so the authoritative reference is visible before saving. The
current mockup uses representative fields and shows the placement of these controls. Required compliance fields,
inheritance, and progression gates still need agreement.

### Protect the work between saves

The prototype keeps edits in memory when changing sections and sends Ctrl+S through the same form action as Salva bozza.
A saved draft can be reopened in the same browser. In production, the editable state must also survive cache refreshes.
If the record version changes on the server, keep the operator's draft and offer a comparison with the latest saved
data. At rejection, make the correction action easy to find. The production copy must include header, material lines,
attachments, activities, approver assignments, and packaging, with fresh signatures and an auditable link back to the
original.

### Explain the gate at the point of action

For a receipt-led import, the existing CMR stays visible while Customs works on its linked case. For international
dispatch, the packaging handoff precedes Export confirmation and DDC creation. Keep the outstanding prerequisite and the
responsible department beside the action. The production editor also needs import-led receipt, domestic CMR completion,
direct domestic DDC issuance after consolidation, and permission-scoped alternatives. The prototype uses a seeded Export
and an outbound queue example to demonstrate the gates. The final EX must carry the consolidated package tree, its
material assignments, and Bollini MEM.

### Show physical stock and customs balances in their own views

Stock starts with the physical site and CMR line so a shipment can retain its receipt provenance. The temporary register
starts with the original Carico and shows every linked Scarico and the outstanding quantity. The distinction matters
because a temporary customs discharge can occur independently of a physical stock movement. The return preview shows the
selected source, requested quantity, and projected residual. At IM or EX confirmation, production must recheck the
balance in the same transaction that posts the register movement. Physical stock confirmation also requires
transactional status and quantity checks and idempotent movements. Agree on DDC stock timing and packaging split and
weight rules before using the mockup to define validation.

## Prototype limits and review decisions

This is a walkthrough using sample data. The backup was consulted to refine field selection, including material identity, delivery and transport, and customs declaration data. The prototype uses no backup records. See the [database schema proposal](database-schema-proposal.md) for the mapping and coverage limitations. Saved draft fields use browser storage. Workflow transitions and temporary
movements reset on reload. Approval assignments and nested package contents are illustrative. Attachments, activities,
invoices, and costs show placement with representative or placeholder content. The demo has no login, service
integration, file transfer, or production permission enforcement.

Before implementation, review the queue labels and reachability with each department, then resolve the workflow
questions in the [operating specification](project_structure.md). In particular, review signature rejection timing and
notification, the rejected RDS progressive segment, outbound stock timing, packaging splits, and edit permissions for
RDS-derived Export fields.


