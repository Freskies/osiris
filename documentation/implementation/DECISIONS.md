# Osiris decisions

Fill in the **Answer** under each heading. An empty answer is open. Agents can add questions here as they encounter choices that affect operator workflow, permissions or data. Reference the decision ID from the affected checklist item. After an answer is accepted, update the contract and acceptance checks in the linked slice.

## D01 · Effective permissions (S1)

Should an explicit user denial override all ordinary role grants within that scope, as proposed in the frontend README? Which actions may RDS requesters take against stock at another site? Confirm the initial role/action matrix, including External users, centralized customs, and the scope of Admin override.

**Answer**

Yes, one explicit user denial overrides all ordinary role grants within that scope.

## D02 · Creating and identifying material (S2, S3, S5)

RDS can pick from `Giacenze`, and the warehouse needs to enter receipt material. Does Osiris also need a dedicated `Anagrafica materiali` screen to create and maintain reusable material codes? If so, who owns it and which attributes are reusable? Can operators add free-text or non-stock lines to RDS, CMR, IM or EX, and can those lines proceed to dispatch? Which fields copied from a stock selection can the requester edit? Should an RDS line split across several lots or show separate rows per selected lot?

**Answer**

yes, an anagrafica materiali screen is needed to create and maintain reusable material codes. The screen is owned by the warehouse and the attributes that are reusable are the material code, description, and unit of measure. Operators can add free-text or non-stock lines to RDS, CMR, IM or EX, and those lines can proceed to dispatch. The fields copied from a stock selection that the requester can edit are the quantity and lot number. An RDS line should show separate rows per selected lot.

## D03 · Reservation, deduction and fulfillment (S2, S4, S6)

RDS may draw from multiple sites. Should stock be reserved, and at which event (save, submit, authorization, consolidation, DDC draft or another event)? If reserved, when is it released after edits, rejection or cancellation? Which DDC action deducts stock? Can one RDS produce multiple or partial DDCs, and what closes the RDS when some quantities remain? For international shipments, can a single EX cover multiple dispatches or source sites? Confirm the expected response to stock changes between draft, approval and dispatch.

**Answer**

RDS is from one site. If you need to draw from multiple sites, you can create multiple RDSs.

## D04 · Document numbering and revisions (S4, S5, S6)

A rejected RDS gets a new draft with an incremented revision, such as `000005-2`. Confirm how the revision appears alongside the mockup's year/site/type/sequence format. Confirm numbering scope and assignment timing for RDS, CMR, DDC, IM and EX.

**Answer**

Every pratica has its own scope of progressive numbers.

## D05 · Approver defaults and notifications (S4)

Rejection closes the request immediately. Notify the named user or eligible people in the assigned role, according to the existing operating notes. What supplies `Carica Approvatori`, which sequence and scope rules apply, and which notification channels and events are required for the first release? Is a rejection reason mandatory?

**Answer**

a rejection reason is mandatory. it notifies all the approvers and the ones with the role to continue the process. It 
appears in the desk.

## D06 · Packaging and consolidation (S4, S6)

Can one material line be packed across several packages? Are unpacked quantities allowed at consolidation? Confirm MEM requirements, nested tare/net/gross formulas, rounding and the checks that enable `Consolida` and DDC `Completa`.

**Answer**

unpacked quantities are not allowed at consolidation. Every line must be packed in a package.

## D07 · Required fields, quantities and commercial rules (S2–S6)

Which fields are required for a draft versus submission or confirmation in each document type? Confirm header/line Trade Compliance behavior, progression gates, UM precision, serial and lot constraints, and currency/exchange-rate and rounding rules. Should the header apply action overwrite populated line references or ask the operator first? Which activities, if any, gate progression?

**Answer**

It's different but generally speaking most of the are required. But in Bozza there is no restriction.

## D08 · Customs scope and financial details (S5)

Confirm required export declaration, invoice and cost fields, permitted original charge matches (including cross-site selection), and workflows for cancellations and historical corrections. Which customs register fields or balances may operators correct through Admin override?

**Answer**

Admin can correct every field.

## D09 · Supporting features and release scope (S1, S7)

Which of Agenda, help chat, print/email, list exports, messaging and standalone Shipping List screens ship in the first release? For each included feature, specify data source and actions. If CSV import ships, supply a fictitious example for Packing List and Shipping List, with duplicate, update, and validation rules. Confirm permitted attachment types/limits and the private storage target. Should go-live import legacy open cases, historical balances and attachments? If yes, specify source and reconciliation requirements.

**Answer**

Are all first release but at the moment o don't have it.
You can ask each of them separately when it's time to implement those.