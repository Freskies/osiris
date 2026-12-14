# Osiris project structure and operating workflows

Osiris supports internal logistics across multiple operating sites and departments. This document records the business
data and workflows to carry into a rebuild. The application UI is in Italian. Documentation and code are in English,
with Italian UI terms shown in backticks.

Preserve the work operators need to complete, including handoffs, permissions, and records. The legacy screenshots
supply field and action references. The following navigation defines the layout of the new application after login.

## Application layout and navigation

After each login, the operator lands on `Scrivania`. A sidebar on the left provides navigation, and the selected
page occupies the remaining space.

| Sidebar entry                    | Pages                                       |
|----------------------------------|---------------------------------------------|
| `Scrivania`                      |                                             |
| `RDS`                            | `Approvazioni`, `Richieste di Spedizione`   |
| `UFFICIO RICEZIONE & SPEDIZIONE` | `Entrata Merce`, `Uscita Merce`, `Giacenze` |
| `CUSTOM & LOGISTICS`             | `Pratiche Import`, `Pratiche Export`        |
| `ADMIN`                          | `Tabelle`, `Utenti`                         |

At the bottom of the sidebar, `Profilo` opens a small menu with settings and sign-out. A robot icon labeled
`Aiuto` or `HELP` opens the help chat.

Each screen applies the operator's permissions to page visibility, visible records, and available actions.
Hide the entire `ADMIN` section for operators without the `Admin` role. Within that section, `Tabelle`
is the back office for maintaining reference tables such as reason codes and locations. `Utenti` has a
dedicated panel for managing users and their related roles, sites, and permissions.

### Scrivania

Show pending work and available actions according to the operator's roles and access scope. Warehouse operators
can complete all of their pending work starting from `Scrivania`, including opening the relevant record and
performing the permitted action. They can also perform the same operations through the corresponding sidebar pages.

## Users, sites, and permissions

- An operator can work at one or more sites and hold multiple roles. Existing areas include
	`Ufficio Ricezione & Spedizione`, `Custom & Logistics`, `External`, and `Admin`.
- `Divisione` identifies the operator's organizational site. `Sito` identifies the document's site. Keep both concepts
	available when determining access or routing work.
- Apply the same permission model across Osiris. Grant read-only access, ordinary editing within workflow rules, and
	administrative override rights that allow authorized users to edit otherwise locked records.
- Support user-specific permission adjustments, including access at additional sites. Evaluate permissions by action,
	site, and department in Go, including list results and attachment downloads. Define the precedence between role grants
	and user-specific adjustments before implementing access rules.

## Accounting and project references across documents

Every Osiris case has `Commessa`, `CIG`, `CUP`, `Programma`, and `CdC` at both header and material-line level in the
legacy application. The line values are authoritative. Header entry serves as a shortcut for applying common values to
all lines. In the rebuild, let operators enter identical values once for the whole case and still set different values
on individual lines. The interface and storage can change while preserving that behavior.

## Trade Compliance across documents

Every Osiris case must provide a `Trade Compliance` section. The reference fields visible in the legacy import case
include `Licenza`, `PECP/CECC`, the `Export Controlled`, `Ex Art. 28`, and `Legge 185/90` flags, and a
`Note Export Controlled` selection with text. Case-level compliance and material-line compliance information both
need to be available. Which fields are required for each case type, how header and line values interact, and which
rules gate progression still need confirmation.

## RDS — Richiesta di spedizione

Provide a dedicated `RDS` area. The legacy entry points show `Nuova RDS`, `Lista RDS`, `Approvazioni`, and
`Shipping List`, with another `RDS` entry under `Uscita Merce`. Operators need to create and find requests, act on
assigned approvals, and take approved requests into warehouse work. The exact role of the standalone `Shipping List`
entry is open.

An RDS is a shipment request with one header and multiple material lines. A request can also carry attachments,
activities, approver assignments, and packaging records. Packaging can contain material quantities and other packages.

### Request lifecycle

1. Create an RDS in `Bozza`. Enter the header, add the requested material lines, upload supporting attachments, and
	enter packaging if it is already known.
2. Select the approvers and their sequence numbers, then submit the request `In Firma`. Each approver assignment records
	`Sequenza`, `Divisione`, `Ruolo`, and `Utente`. Approval proceeds in sequence. Assignments with the same sequence
	number are active in parallel. Every assignment must be satisfied before the next stage opens. A named assignment
	requires the selected user to sign. Leave `Utente` blank to allow any eligible user in the selected role to sign. If
	three signatures are required from a role, create three assignments for the role at the same sequence with `Utente`
	blank. Three distinct eligible users must sign. The legacy `Carica Approvatori` action indicates that approvers can
	also be loaded through a shortcut. Its source and selection rules are open.
3. A rejection moves the request to `Rifiutata`. The operator can create a new RDS from the rejected one with the next
	progressive number. Copy the entire request into the new `Bozza`, including its header, material lines,
	attachments, activities, approver assignments, and packaging. The original retains its rejected state. Operators
	correct the error in the new draft before submitting it for fresh signatures. This is the routine correction workflow
	and requires no administrator intervention.
4. An approved request goes to the `Ufficio Ricezione & Spedizione` for consolidation. `Autorizzata` is visible in the
	legacy status field. See the warehouse workflow below for consolidation and DDC issuance.
	During consolidation, warehouse operators can add packaging, adjust packaging entered by the requester, and place
	packages inside other packages.

### Header and related actions

| Area                            | Data and actions shown in the legacy RDS                                                                                                                                                                                                                                   |
|---------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Identity and progress           | `Pratica` as a four-part identifier, `Data Apertura` and time, `Richiedente`, `Compilatore`, `Divisione`, `Sito`, `Avanzamento`, completion percentage, and shipment classification such as `Nazionale`.                                                                   |
| Shipment and commercial details | Notes and additional notes, material location, packing date, `Causale`, purchase order, sales contract, `RDA`, `Incoterms`, `Commessa`, `CIG`, `CUP`, `Programma`, `CdC`, currency and total value, inspection requirement (`Obbligo Collaudo`), and `Altro` with details. |
| Parties and delivery            | `Destinatario` with name, address, country, point of contact, email, phone, delivery date and receiving hours. `Proprietario` and `Cessionario` each have a name and attention field. The customs broker has a name, attention field, email and phone.                     |
| References                      | Linked `CMR` and `BEM` references and separately entered manual `CMR` and `BEM` numbers and dates. The legacy record provides `Vedi Processi Correlati` and `Email` actions.                                                                                               |
| Compliance and audit            | A `Trade Compliance` area and creation and last-modification timestamps and operators. The contents of the compliance area and the triggers for the related actions still need confirmation.                                                                               |

### Material lines (`RDS Merce`)

- Capture the material code and description, part number, serial number, batch, material type, country of origin, and
	whether the information is partial (`Informazioni Parziali`).
- Capture export-control flags (`Export Controlled`, `Ex Art. 28`, `Dual Use`, `Legge 185/90`), export code, and
	security classification. Line-level accounting and project references include `Commessa`, `CIG`, `CUP`, `Programma`,
	and `CdC`.
- Record `UM`, quantity, unit net weight, and unit value. The legacy example shows total net weight and total value as
	the respective unit amounts multiplied by quantity. The example displays values in EUR. Currency handling and rounding
	rules are open.
- Capture transport requirements and associated details for refrigeration, hydraulic tail lift, dangerous goods, and
	X-ray suitability. Capture the `Capex/Cespite` flag and CAPEX code for company assets.
- The legacy editor can read both Packing List and Shipping List CSV files. Their formats, validation, and rules for
	adding or updating lines need confirmation. Material lines display creation and last-modification details.

### Activities (`Attività`)

Each activity has a date, an activity selected from a catalog, notes, a completion checkbox, and a sequence. Visible
catalog examples cover invoice issuance and checks, receipt of customer documents, cargo release, sending drafts and
shipping documents, EUR1 issuance, VGM entry, customs declaration and approval, vessel documents, and export booking.
Confirm how activities are assigned, what the sequence controls, and whether any activities gate progression.

### Attachments (`Allegati`)

Operators can upload files against the request. The legacy attachment register shows `Sigla Causale`,
`Descrizione Causale`, `Interlocutore`, `Note`, and creation date and time. Store file contents in private storage and
metadata in PostgreSQL. Authorize uploads and downloads against the associated request and the operator's scope.

### Packages (`Colli/Imballi`)

- A package has `Bollini MEM`, box type and description, `Box ID`, length, width and height in centimeters, and tare,
	net and gross weight in kilograms. It also records stackability and shock-recorder flags with associated details, plus
	creation and last-modification information.
- In `Dettaglio Contenuto`, operators can associate or dissociate material and see the material code, description, unit
	net weight, and quantity packed. The legacy `Calcola da contenuto` action derives weight from contents.
- The requester can propose the packaging before warehouse handoff. At consolidation, the warehouse can revise the
	proposal or place one package inside another. Confirm the rules for splitting a material line across packages,
	treating unpacked quantities, calculating nested weights, and completing consolidation.

## Ufficio Ricezione & Spedizione (warehouse)

The warehouse owns inbound receipts (`Entrata Merce (CMR)`), outbound dispatches (`Uscita Merce (DDC)`), and RDS
consolidation. `Custom & Logistics` owns the import (`IM`) and export (`EX`) cases that the warehouse uses for
international movements.

### Inbound goods (`Entrata Merce (CMR)`)

1. **Domestic receipt.** The warehouse can create a CMR from scratch. When it confirms the receipt through
	`Completa`, book the quantities into inventory at the receipt's site. Keep each received quantity traceable to
	the CMR and material line that brought it in.
2. **International receipt with an import case.** An international CMR requires a linked, confirmed `Pratica Import`
	before warehouse confirmation. The usual path starts from an import case managed by `Custom & Logistics`. The
	warehouse creates
	the CMR from that case and confirms it to close the receipt procedure.
3. **International goods arrive before the import case exists.** The warehouse can record the physical arrival as
	a draft CMR. CMR confirmation stays unavailable until a linked import case has been confirmed. Once the draft receipt
	is ready,
	the warehouse uses `Invia a Custom & Logistics` to request the import case for that CMR. Once `Custom & Logistics`
	confirms the linked import case, the warehouse can confirm the receipt and close the procedure.

### Site inventory and traceability

Maintain inventory by physical site. The legacy workflow accounts for remaining quantities by consuming CMR lines.
The rebuild maintains site stock and preserves the link from stock to the inbound CMR and its material lines. When
preparing an RDS, the operator can select stock and see which site holds it. Preserve its source link through the
shipment so operators can trace dispatched material back to the receipt. The timing of outbound reservation and
stock deduction still needs confirmation.

### RDS consolidation and outbound goods (`Uscita Merce (DDC)`)

Within their authorized scope, warehouse operators can open RDS records in read-only mode. Their editing access
on an approved RDS is limited to `Colli/Imballi` during consolidation.

1. The warehouse takes an approved RDS, enters the `Bollini MEM`, and creates or adjusts the packaging. It can revise
	the requester's package assignments and nest packages. The legacy `Colli/Imballi` area exposes `Consolida` to
	finish this work.
2. For a domestic RDS, the warehouse can issue the DDC directly from the consolidated RDS.
3. For an international RDS, `Custom & Logistics` continues the process by creating the `Pratica Export` from the
	consolidated RDS. The warehouse can create the DDC from the export case after `Custom & Logistics` confirms the
	export case. Keep the DDC traceable to the original
	RDS and the export case.
4. The legacy DDC shows `Bozza` and a `Completa` action. The checks required to complete the DDC and the timing of
	any stock changes still need confirmation.

### CMR and DDC data visible in the legacy application

Both records show a header, material lines, `Attività`, `Allegati`, and `Colli/Imballi`. Both headers show a
three-part document number, opening date and time, requester, compiler, `Sito`, `Divisione`, reason code and
description, workflow and internal statuses, completion percentage, domestic or international classification, notes,
inspection flag, shared accounting and project references, and creation and last-modification details. Both show a
print control and `Email` action.

| Area                  | CMR                                                                                                                                                 | DDC                                                                                                                                                                                                                                                              |
|-----------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Related documents     | Import case and DDC references, supplier shipping list and invoice references.                                                                      | RDS number and compiler, export case and invoice references.                                                                                                                                                                                                     |
| Parties and shipment  | Supplier name, address and phone. Carrier name, carrier document reference, AWB and HAWB. Destination recipient, address, and `Bollini MEM`.        | Material owner, transferee and attention contact, recipient name, address, attention contact, email and phone. Transport details include collection date, AWB, HAWB, carrier document, carrier, and package appearance.                                          |
| Commercial details    | Shared header references and line-level `Ordine/Contratto`.                                                                                         | Header order or contract default, `RDA`, `Incoterms`, transport, currency, and `Scarico`.                                                                                                                                                                        |
| Material lines        | Material code and description, part number, serial number, batch, country of origin, shared references, and `Informazioni Parziali`.                | Material code, type and description, part number, serial number, batch, country of origin, shared references, export code, and security classification. Transport requirements cover refrigeration, hydraulic tail lift, dangerous goods, and X-ray suitability. |
| Values and compliance | Unit of measure, quantity, currency, unit and total values, unit and total net weights, export-control flags, and company asset flag and reference. | Unit of measure, quantity, unit and total values shown in EUR, unit and total net weights, export-control flags, and `Capex/Cespite` with CAPEX code.                                                                                                            |

CMR and DDC material lines display creation and last-modification details. The CMR packaging screen shows the packaging
fields described for RDS, including `Bollini MEM`, box type and ID, dimensions, tare, net and gross weights,
stackability,
and shock recorder. It shows the quantities assigned to each package, with `Associa`, `Dissocia`, and
`Calcola da contenuto` actions.

## Custom & Logistics

One centralized `Custom & Logistics` department currently serves all operating sites. It owns `Pratiche Import`
(`IM`) and `Pratiche Export` (`EX`). The case remains associated with the relevant operating site for the
warehouse handoff. Import and export cases are distinct business entities with separate identifiers and workflows.
They share data and interaction patterns. The new export editor should follow the RDS editor's organization where
the work overlaps and include the customs information specific to export.

### Import cases (`Pratiche Import`)

- **Import-led receipt.** Create an import case from scratch in `Bozza`. Use `Conferma` to confirm it and send it
	to the relevant warehouse. The warehouse can then create the linked `Entrata Merce (CMR)` from the import case.
- **Receipt-led import.** Take an existing international CMR from `CMR Attesa Pratica` after the warehouse requests
	an import case. Create and link the import case to that receipt. The warehouse continues with the existing CMR and
	can confirm it after `Custom & Logistics` confirms the linked import case.
- The legacy import header includes an identifier made up of year, `IM`, and sequence, opening date and time,
	`Comunitario`, case status, completion percentage, compiler, `Divisione`, RDS reference, and creation and
	modification details. The destination records the site, address, recipient, email, and phone. The
	`Cliente / Fornitore` section records name, address, and `Provenienza`.

### Export cases (`Pratiche Export`)

- Take a consolidated international RDS from `RDS Estere` and create the linked export case. Carry over the
	consolidated RDS data, including material lines and the final packaging structure, with its material assignments,
	nested packages, and `Bollini MEM`. Keep the RDS reference visible. `Custom & Logistics` must confirm the export
	case before the warehouse can create the `Uscita Merce (DDC)` from it.
- The legacy export header shows year, `EX`, and sequence, requester, opening date and time, `Comunitario`, case
	status, completion percentage, compiler, `Divisione`, and creation and modification details. It shows
	`Conferma` on a draft. The customer or supplier has name, address, `Provenienza`, point of contact, email, and
	phone. The transferee has name and attention contact. The customs broker has name, phone, attention contact, and
	email.
- The legacy search supports year, site, date, export number, compiler, party name and role, customs declaration
	number and date, partial MRN, case status (`Bozza`, `Completata`, `Annullata`), and internal status. Party
	roles include customer or supplier, carrier, transferee, and notifying party.

### Customs case data and related work

Both legacy case editors show `Dati Principali`, `Trade Compliance`, and `Dati Bolla`, along with
`Fatture`, `Attività`, `Allegati`, and `Costi`. They also show print, `Email`, and
`Vedi Processi Correlati` actions.

- **Customs operator data.** The IM and EX headers show Intrastat type, reason, transport mode, transaction nature,
	case type, shared accounting and project references, courier, customs agent, transporter, notes, AWB, HAWB,
	carrier document number and date, ESA form, Incoterms, customs restriction flag, T1, EUR1, and T2L. The import
	screen also shows `Dichiarazione di Intenti`.
- **Declaration data.** The import `Dati Bolla` screen shows declaration number and date, MRN, duty deadline,
	payment date, net weight, statistical value, `Ammontare Op.`, charges, duty, VAT, total, and residual amount.
	Charges, duty, and VAT have rate and amount fields.
- **Import invoices.** The `Fatture` screen shows a Packing List reference, supplier invoice number and date, currency,
	exchange rate, invoice totals in transaction currency and euros, and total net and gross weights. Package rows
	show type, description, box ID, dimensions, tare, net and gross weights, and creation and modification users.
- **Import invoice lines.** The `Righe Fattura` screen shows material code and description, order or contract, part and
	serial numbers, origin country, shared accounting and project references, customs code, export-control flags,
	export code, security classification, unit of measure, quantity, unit and total values, unit and total net
	weights, `Reso`, `Residuo`, and `Informazioni Parziali`. Transport details cover refrigeration, hydraulic
	tail lift, dangerous goods, and X-ray suitability. Lines also store `Capex/Cespite`, CAPEX code, and audit details.

The legacy menu also exposes `Shipping List Import`, `Shipping List Export`, and `Tabelle Base`. Their operating rules,
cost tracking, and the details of export invoices and declarations need
further documentation.

### Intrastat types and temporary customs register (`Merce In Temporanea`)

The selected `Tipo Intrastat` on an IM or EX case determines whether it adds quantities to or clears quantities
from the temporary customs register. The `Tipologie Intrastat` reference table records the case direction, the
default for that direction, and the `Carico registro temporaneo` and `Scarico registro temporaneo` flags.

| Code | Italian UI description                    | Direction | Default | Temporary register effect |
|------|-------------------------------------------|-----------|---------|---------------------------|
| `1`  | `Esportazione Definitiva S/regolamento`   | Export    | Yes     | None                      |
| `1R` | `Esportazione Definitiva con regolamento` | Export    |         | None                      |
| `2`  | `Esportazione Temporanea S/regolamento`   | Export    |         | `Carico`                  |
| `2R` | `Esportazione Temporanea con regolamento` | Export    |         | `Carico`                  |
| `3`  | `Restituzione S/regolamento`              | Export    |         | `Scarico`                 |
| `3R` | `Restituzione con regolamento`            | Export    |         | `Scarico`                 |
| `4`  | `Importazione Definitiva S/regolamento`   | Import    | Yes     | None                      |
| `4R` | `Importazione Definitiva con regolamento` | Import    |         | None                      |
| `5`  | `Importazione Temporanea S/regolamento`   | Import    |         | `Carico`                  |
| `5R` | `Importazione Temporanea con regolamento` | Import    |         | `Carico`                  |
| `6`  | `Rientro S/regolamento`                   | Import    |         | `Scarico`                 |
| `6R` | `Rientro con regolamento`                 | Import    |         | `Scarico`                 |

`Carico` and `Scarico` describe changes to the customs register. Temporary exports and temporary imports both
add to the register. Export restitutions and import returns clear it. Physical site inventory follows the CMR
and DDC workflows. Post the register movement when the IM or EX case is confirmed. Each `Scarico` must reference the
original
`Carico` entry. A partial discharge reduces that entry's outstanding quantity by the discharged amount and
leaves the remaining quantity on the register for later discharge. A full discharge leaves a zero balance.

When preparing a `Rientro` (IM) or `Restituzione` (EX), the operator selects the original `Carico` lines and
enters the quantity to discharge for each selected line. Show each line's outstanding quantity during selection.
An operator cannot discharge more than the outstanding quantity. At confirmation, recheck the current balance
of each original line in the same transaction that posts the discharge, so concurrent confirmations cannot
exceed the available balance.

#### Temporary customs register overview (`Temporanea Doganale`)

Provide a dedicated overview under `Merce In Temporanea` so operators can monitor all temporary customs entries
within their authorized scope. Show the original `Carico`, its outstanding quantity, and the linked `Scarico`
movements. Operators must be able to follow links to the originating and discharging IM or EX cases. Include
filters for `Sigla Pratica` and `Codice Programma`, and an option such as `Mostra anche Righe a 0` to include
fully discharged entries and review their history.

The legacy view exposes the customs declaration date and number, MRN, duties, VAT, amount, total, and deadline.
It also shows program code and description, case number, material code and description, customs code and
description, order or contract, serial number, and part number where available. Keep this information accessible
from the register and its movement details. The redesigned view can use a different layout for
`Merce in entrata in Temporanea` and `Merce in uscita da Temporanea` as long as operators can trace the
movements and see what remains outstanding.

## Other operating areas identified so far

| Legacy area                                        | Visible entries                                                 |
|----------------------------------------------------|-----------------------------------------------------------------|
| `Ufficio Ricezione & Spedizione` → `Entrata Merce` | `Entrata Merce (CMR)`, `Pratiche Import`, `Attesa Pratica`      |
| `Ufficio Ricezione & Spedizione` → `Uscita Merce`  | `Uscita Merce (DDC)`, `RDS`, `Pratiche Export`                  |
| `Ufficio Ricezione & Spedizione` → `Tabelle`       | `Tipi Causali`, `Note Export Controlled`                        |
| `Custom & Logistics` → `Import`                    | `Shipping List Import`, `Pratiche Import`, `CMR Attesa Pratica` |
| `Custom & Logistics` → `Export`                    | `Shipping List Export`, `Pratiche Export`, `RDS Estere`         |
| `Custom & Logistics`                               | `Merce In Temporanea`, `Tabelle Base`                           |
| `Messaggi`                                         | Visible navigation entry                                        |

The table records legacy entry points. The warehouse section above describes the confirmed workflows. The remaining
queues, reference tables, messaging, and open workflow details still need further documentation.

## Repository and workflow safeguards

The checked-in code provides the application scaffold and authentication. See the [repository README](../README.md) for
runtime and development setup. `web/` contains the React, TypeScript, Refine and Vite application. `api/` contains the
Go API. `db/migrations/` contains Goose migrations for PostgreSQL.

- Route resource operations through Refine's `dataProvider` and update the TypeScript caller and Go contract together.
	Add a Goose migration for deployed schema changes and account for existing records.
- Preserve the local draft through typing and cache refreshes. Give keyboard shortcuts and their corresponding buttons
	the same behavior. Capture the current cell's value before saving and verify the saved draft can be reopened from its
	URL.
- Check the server-side version when multiple operators can edit a shipment. Return a conflict the frontend can
	recognize and preserve the operator's local edits.
- For confirmations that change stock, validate shipment status and affected quantities within the transaction that
	records the stock movements. Repeating the same confirmation must affect stock only once.
- Verify permissions with both in-scope and out-of-scope sites. Use fictitious data for tests and trial migrations.

## Open workflow questions

1. Does a rejection immediately close the RDS while parallel signatures are pending? Who receives approval
	notifications? yes. All the peaple with a certian role or the user specified.
2. Which segment of `Pratica` is incremented when a new draft is created from a rejected request? there is the revision
	number. prat: 000005-2 for example.
3. When do confirmed international CMR receipts become available in site inventory? Do any receipt reasons or customs
	statuses affect availability? when the receipt is confirmed.
4. When does an RDS reserve stock, if at all, and when does the DDC deduct it? Can one RDS draw from multiple sites
	or be fulfilled through multiple DDCs? yes. it can draw from multiple sites.
