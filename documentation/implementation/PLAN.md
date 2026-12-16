# Osiris implementation plan

Use this file to coordinate work in `web/`, `api/`, and `db/`. Record product decisions in [DECISIONS.md](DECISIONS.md).
Keep operator-facing labels and errors in Italian.

## Reference and starting point

- [Operating workflows](../project_structure.md) define business behavior and legacy
	fields. [Frontend README](../../web/README.md) defines frontend architecture and interaction
	safeguards. [Repository README](../../README.md) defines local setup and commands.
- Use the [screen and reuse guidelines](../../web/src/SCHERMATE.md) and current shared components for UI decisions.
	The original mockup was retired. All PDF page references below are historical context only.
- The current repo has a Vite/Refine shell and admin UI, a Go service with auth and user/group code, and Goose
	migrations `00001_login.sql` and `00002_user_groups.sql`. Playwright is a web dev dependency. Confirm the baseline at
	kickoff and reuse the working auth and admin code.

| PDF pages              | Screen and implementation implications                                                                                                                |
|------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------|
| 1–8                    | `Scrivania`, RDS list, inbound, outbound, import, export, approvals, and temporary customs overview. Counts and actions use scoped API results.       |
| 9, 40                  | `Giacenze` list, selected lot, CMR source, movement history and corrective movement.                                                                  |
| 12                     | Consolidation with nested packages, MEM labels, material assignment and totals.                                                                       |
| 15–23                  | CMR/DDC and IM/EX examples, linked international handoffs, and a partial customs discharge.                                                           |
| 24–25                  | New and existing RDS. Page 24 has a `Merce` tab and `Aggiungi merce` entry point. The material entry and stock picker need design and implementation. |
| 10, 39, 51–53, 154–156 | Audit, calendar, users, catalogs and examples of screen-local Admin override. Calendar behavior is tracked in the decision log.                       |

## How to run the work in parallel

1. Claim a slice and lane in the tracker before editing. Give each lane its own branch or worktree. Keep shared contract
	edits with one named slice owner and assign Goose migration numbers centrally at merge time.
2. Within each slice, agree on the OpenAPI shapes and examples, permissions, lifecycle transitions, data constraints,
	and acceptance fixtures first. Agree on shared schema keys with DB. Commit contract examples with fictitious data
	early so Web can build through Refine against fixtures, API can write handler and service tests, and DB can trial
	migrations independently.
3. Integrate in dependency order. Apply the migration to the shared test database, connect Go to it, regenerate API
	types as applicable, and run browser tests through Vite's normal API proxy. Merge Go and TypeScript contract changes
	together. Review additive migrations against existing records and exercise fresh and upgrade paths.
4. Update each checkbox only after its deliverable and checks pass. Record the PR/commit and a test result in the
	tracker. If a decision is needed, add an entry to [DECISIONS.md](DECISIONS.md), mark only the affected item blocked
	and continue independent work. Carry the accepted answer into contract examples and tests.

**Dependency order.** S0 starts first. S1 starts once the shell and API conventions exist. Draft and grid work in S2 and
receipt work in S3 can proceed together after scoped contract fixtures are available. S3 supplies real stock for the S2
picker integration. S4 uses S2. S5 and S6 can share customs primitives and proceed in parallel, with S5 requiring S3 for
live inbound handoffs and S6 requiring S4 for live outbound handoffs. S7 can start from agreed queue fixtures and
completes after the underlying workflows are wired.

## S0 · Baseline, contract and test harness

- [ ] **Web** — Wire Refine auth to the existing session endpoints and land signed-in users on `Scrivania`. Add
	protected deep links, shared list/query conventions, Italian UI errors, and a Playwright setup with test actors.
	Implement session expiry, same-user draft restoration after reauthentication, and logout cache clearing across tabs.
- [ ] **API** — Establish repository OpenAPI ownership, generation/check commands, agreed error envelopes and
	version/precondition conventions. Expose session identity, expiry, scoped grants and permission revision as agreed
	with Web.
- [ ] **DB** — Establish repeatable fictitious fixture loading and isolated test databases. Baseline the current Goose
	migrations. Seed two sites, warehouse staff, requesters, customs staff, an Admin, and multiple eligible approvers.
- [ ] **Gate** — Log in from a deep link and verify permissions, expiry and cross-tab logout. Assert a `403` preserves
	the session. CI detects stale generated contracts. Baseline build, Go tests and Compose validation pass.

## S1 · Permissions, catalogs, attachments and audit

- [ ] **Web** — Wire resource visibility, route guards and available actions through Refine. Build `Utenti`, `Tabelle`
	and `Audit`, including effective permission origin, screen-local override and required reason on save. Reuse scoped
	attachment controls in editors.
- [ ] **API** — Apply action/site/department checks to every read and write, including before counts, pagination and
	exports. Keep `Divisione` distinct from document `Sito`. Serve searchable, stable catalog codes with retired values
	readable on old records. Authorize uploads and downloads against their case. Commit override edits with before/after
	audit and reason in one transaction. See D01 and D09.
- [ ] **DB** — Add scoped grants and user adjustments, reference catalogs, private-file metadata, and append-only audit.
	Preserve existing users and group membership during updates. Reserve corrective movement links for stock and customs
	slices.
- [ ] **Gate** — Verify authorized and out-of-scope detail, list totals, export and attachment paths. Test role changes
	during a session, retired values, failed audit insert rollback, missing override reason, non-Admin denial and
	immutable audit. Check override resets on leaving the screen.

## S2 · RDS draft and material entry

- [ ] **Web** — Build the RDS list and versioned draft editor, with reusable material editor, attachments, activities,
	common references and Trade Compliance. Route `Merce` and `Aggiungi merce` to the same editing flow. Support inline
	errors, keyboard navigation, and draft recovery from a stable URL. Prototype spreadsheet paste with representative
	volumes.
- [ ] **Web** — Add `Da giacenza` within `Aggiungi merce`. Show an authorized, searchable list with code/description,
	site, location, lot, source CMR line, UM and current availability. Let the operator choose quantities from the current
	RDS site and review the resulting lines before applying them to the draft. Show selected source and quantity beside
	the saved line and keep the draft available on stale stock, validation or save conflict. Provide clear loading, empty
	and unavailable states. Support manual free-text and non-stock lines and a warehouse-maintained material master with
	reusable code, description and UM. See D02 and D07 for entry rules. Preserve original provenance when quantity or lot
	is edited and clarify how lot edits affect allocation before implementing that behavior.
- [ ] **API** — Implement create/load/versioned save, line validation, scoped inventory queries and validation of source
	IDs, permitted sites and quantities. Preserve source lineage separately from editable shipment attributes. Define when
	availability is advisory and when it is enforced based on D03. Map error responses to draft fields.
- [ ] **DB** — Add RDS headers, versioned draft data, lines and source allocations. Keep a separate row per selected lot
	and preserve the original receipt-line ID and site through dispatch. Add shared line references, compliance data and
	audit stamps with stable keys and decimal quantities.
- [ ] **Gate** — Use stock posted from a CMR at each of two authorized sites. Create one RDS per site and reject a stock
	selection from the other site even when the operator can access both. Edit the last quantity cell and save using both
	keyboard and button in separate runs. Reopen the URL and check quantity, site and receipt lineage. Revoke a
	source-site grant and verify filtered results and rejected save/action where applicable. Test out-of-scope source IDs,
	bad quantities, stale available stock and two operators saving the same draft. Prove a refresh preserves dirty edits.
	Check `Applica alle righe` and subsequent individual edits.

## S3 · Receive goods and populate Giacenze

- [ ] **Web** — Build `Entrata Merce` list and CMR draft editor with manual receipt-line entry, lot/serial, location,
	UM, quantities and source details. Reuse the shared line-editor interaction. Add draft, `Completa`, and international
	waiting states. Build `Giacenze` and lot movement detail from page 9 and page 40.
- [ ] **API** — Implement domestic CMR draft and confirmation. Confirm within a transaction that revalidates status and
	quantities and posts exactly one stock receipt effect. Add scoped inventory balances, lot history, CMR provenance, and
	linked stock adjustments for historical override. International CMR confirmation depends on S5.
- [ ] **DB** — Add receipt headers/lines and site stock movements with receipt-line references, uniqueness for original
	confirmation effects, corrective movement links, and indexes for site/material/lot lookup. Serialize balance-affecting
	actions consistently with S6.
- [ ] **Gate** — Confirm a fictitious domestic receipt with multiple lines twice, including concurrent requests, and
	verify one receipt effect per line and exact balances. Force rollback on a failed movement and verify draft and stock
	remain consistent. Verify a historical correction preserves the original and links to Audit. Check that the received
	lots appear in the S2 picker within scope.

### S0–S3 draft, permission and error contract

Use the same resource shape for RDS and CMR drafts: `POST /api/rds` and `POST /api/cmr` create a `Bozza`;
`GET /api/{resource}/{id}` loads the document, its stable opaque ID, current `version`, permitted `actions`, and only
the fields the caller may read; `PUT /api/{resource}/{id}` saves the whole editable draft with its `version`. The UI
routes are `/rds/:id` and `/entrata-merce/:id`; they must remain valid after a reload, reauthentication, or a list
refresh. A successful mutation returns the canonical record and incremented version, which Refine writes to its cache
before invalidating related lists.

The web client keeps the React Hook Form copy separate from the Refine record. Both `Salva bozza` and its keyboard
shortcut first commit the active grid cell, then call the same save function. A clean editor can accept a refetch; a
dirty editor instead shows a server-change notice and preserves local values. On `401`, lock the editor and retain its
in-memory draft only until the same identity signs in again and Go confirms record access; after a reload, load the
saved server draft from the route. On `403`, keep the session, refresh grants and remove inaccessible data. Do not put
the draft, token, or a lost-scope record in browser storage.

Go applies the current action/site/department grant before loading a record, calculating list `total`, searching
inventory, paginating, or saving. Per D01, an explicit user denial wins over an otherwise applicable ordinary role or
user grant. Go checks the submitted `version` in the document write transaction; the database persists a monotonically
increasing version with the header and lines. S2 source allocation checks are repeated on save, while final availability
enforcement, reservation, release, partial fulfilment, and lot-reallocation behavior remain open under D03
and [Q01](QUESTIONS.md#q01--lot-edits-on-stock-backed-rds-lines-d02-d03-s2-s6). The complete role/action matrix and
non-draft progression profiles also remain open; they must not be inferred from a successful draft save.

All unsuccessful API responses use `application/problem+json` with `code`, Italian `message`, optional `fieldErrors`
keyed by stable field paths, and optional `currentVersion`/`record` for conflict recovery. `401` means authentication is
required, `403` means access has changed or is absent, `404` does not reveal an out-of-scope resource, `409` means a
version conflict, and `422` means an editable validation error. A `Bozza` accepts incomplete business fields under D07,
but still rejects malformed IDs, non-decimal quantities, invalid enum values, impossible structural payloads, and
inaccessible source IDs. Confirmation and submission requirements are deliberately not encoded by this draft contract.

| Fictitious request / condition                                                                             | Expected response and operator result                                                                                                                                                                          |
|------------------------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `POST /api/rds` with `siteId: "torino"`, a manual line and a valid decimal quantity                        | `201` with ID, `Bozza`, `version: 1`, canonical line IDs and `self: "/rds/{id}"`; navigate to that stable route.                                                                                               |
| `PUT /api/cmr/{id}` with `version: 4` and an otherwise empty `Bozza`                                       | `200`, `version: 5`; incomplete commercial and receipt fields remain draft data, not confirmation errors.                                                                                                      |
| `PUT /api/rds/{id}` with `lines[0].quantity: "many"`                                                       | `422` / `invalid_decimal` with `fieldErrors: {"lines.{lineId}.quantity": "Inserire una quantità decimale valida."}`; retain the unsaved grid and focus the row.                                                |
| Save at version 4 after another operator has saved version 5                                               | `409` / `version_conflict` with the current version and safe latest representation; keep local edits and offer comparison/retry.                                                                               |
| A Torino RDS posts a Genova `sourceReceiptLineId`, or the operator loses the Torino grant after opening it | `404` for the direct inaccessible source ID, or `403` / `scope_changed` for an already open draft save; neither source details nor list counts leak. Preserve the local draft for an authorized recovery path. |
| `GET /api/inventory?siteId=padova&page=2` for an operator without Padova scope                             | Apply scope before search, total and pagination; return no Padova records or aggregate, not a post-filtered page.                                                                                              |

**Contract examples for OpenAPI fixtures.** Keep IDs and amounts fictitious. The eventual schema may generate types, but
it must preserve these semantics.

```json
{
  "id": "rds_01JTORINO", "state": "Bozza", "version": 3, "siteId": "torino",
  "lines": [{"id": "rdsl_01", "description": "Guarnizione", "quantity": "2.500", "unit": "PZ",
    "sourceAllocation": {"receiptLineId": "cmrl_01", "siteId": "torino"}}],
  "actions": ["draft.save"], "self": "/rds/rds_01JTORINO"
}
```

```json
{
  "code": "version_conflict", "message": "La bozza è stata modificata da un altro operatore.",
  "currentVersion": 4, "record": {"id": "rds_01JTORINO", "version": 4}
}
```

### Material entry and stock selection (S2–S3)

The RDS mockup supplies the `Merce` tab, `Aggiungi merce` and `Salva bozza` on page 24. Use `Giacenze` on pages 9 and 40
for the stock fields and provenance display. The chooser and review steps below are proposed interactions.

| Operator step              | Web                                                                                                                                                                                                                                                                                                                                                                                                        | API                                                                                                                                                                                                                                                                                                   | DB                                                                                                                                                                                                                                                       |
|----------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Maintain reusable material | Give the warehouse an `Anagrafica materiali` screen. Offer code, description and UM in material lookup. Keep manual entry available.                                                                                                                                                                                                                                                                       | Authorize maintenance and lookup separately under S1. Return retired entries on existing records and exclude them from new lookup results.                                                                                                                                                            | Store stable material identities and reusable codes, descriptions and UM. Preserve document line values after catalog edits.                                                                                                                             |
| Enter receipt lines        | From `Entrata Merce`, open the CMR in `Bozza` and add rows in `Merce`. Pick material defaults or enter free text. Capture quantity, UM, lot/serial, location and the receipt material fields from the operating workflows.                                                                                                                                                                                 | Check CMR write scope and version, and validate submitted values and references. Accept incomplete draft lines under D07. At `Completa`, enforce progression rules and the confirmed IM prerequisite for international receipts.                                                                      | Give each receipt row a stable ID. Post physical receipt movements for received stock at the CMR site in the confirmation transaction. Record each effect once, with its receipt-line ID.                                                                |
| Choose stock for an RDS    | In `Aggiungi merce`, open `Da giacenza` after choosing the RDS site. Search code or description and show site, location, lot, CMR line, UM and current availability. Show loading, empty and unavailable states in Italian.                                                                                                                                                                                | Serve picker results through the Refine data provider. Scope search and totals to the selected RDS site and the current grants before pagination. Check source access again on save and subsequent actions.                                                                                           | Query posted stock by site and source receipt line. Keep separately identifiable sources even when material codes or lot labels match.                                                                                                                   |
| Review and apply           | Let the requester enter quantities and review one row per selected lot, with the source and quantity visible. Returning to the picker preserves selections. Applying adds rows to the local draft. Manual free-text and non-stock rows use the same grid and can proceed to dispatch under D02.                                                                                                            | Validate selected source IDs against the RDS site and the operator's scope when written. Derive provenance from those IDs. Return row-level errors for invalid values and identify stale availability when checked. D03 determines the stock enforcement points.                                      | Store source allocations separately from editable shipment fields. Keep manual lines independent of stock allocations. Preserve the selected receipt-line ID and site through S4–S6.                                                                     |
| Edit, save and reopen      | Show source and quantity beside the row. Quantity and lot are the editable stock-derived fields under D02. Keep source fields read-only and preserve the original source through edits. Route keyboard and button saves through one handler that captures the active cell. Map validation to the affected rows, keep dirty edits during refresh or conflict, and reopen the saved draft by its stable URL. | Check version and permissions during the write. Reject invalid references and malformed values while allowing incomplete `Bozza` fields under D07. On a version conflict return `409` so Web can preserve edits and let the operator compare versions. Enforce scope before returning source details. | Commit header, lines and allocations together. Keep the original receipt provenance separate from the editable lot value. Final allocation behavior for lot edits depends on [Q01](QUESTIONS.md#q01--lot-edits-on-stock-backed-rds-lines-d02-d03-s2-s6). |

**Gate fixtures for S2 and S3.** Give the requester access to Torino and Genova with a third site, Padova, outside
scope. Use the same catalog material at all three sites, with two distinct confirmed CMR lots in Torino, including a
decimal quantity, and one confirmed lot at each other site. Add a serialized receipt line and a CMR still in `Bozza`.
Confirm that draft stock is absent, repeat receipt confirmation and check exact posted balances and CMR lineage. Apply
the two Torino lots to a Torino RDS as separate rows and use another RDS for Genova. In the Torino draft, try a Genova
source ID directly and check that Padova is absent from search results and totals and unavailable by direct ID. Include
one manual free-text non-stock row. Save from the last quantity cell by keyboard and button in separate runs, reopen
each URL, and compare the saved quantity, site and receipt lineage. Refresh and simulate a concurrent save while dirty,
then revoke access and verify protected source visibility and write denial. Repeat the lineage check at DDC in S6. Cover
lot-change allocation behavior once Q01 is answered and availability enforcement once D03 is resolved.

## S4 · Approvals, rejected revisions and consolidation

- [ ] **Web** — Build `Approvatori`, `In Firma` submission and `Approvazioni` review. Provide a rejected-request copy
	action and warehouse consolidation with package nesting, assignments and MEM labels. Keep warehouse edits limited to
	packaging at consolidation.
- [ ] **API** — Advance approval sequences only after every active assignment is satisfied. Enforce named assignments
	and distinct eligible signers for unassigned role slots. Rejection closes approval immediately. Copy the full rejected
	request into a new revision with fresh signatures and an unchanged original. Validate package structure and
	consolidation readiness. See D04, D05 and D06.
- [ ] **DB** — Add revision lineage, approval assignments/decisions and constraints for concurrent signatures. Add
	package nesting and line quantity associations. Store revisions and signatures transactionally. Preserve approver
	assignments, attachments, activities, packaging and material links when copying.
- [ ] **Gate** — Test named and role approvals, parallel slots, repeated and concurrent signing, ineligible users,
	future-sequence attempts and rejection racing a signature. Reopen a copied draft and verify full content and zero
	carried signatures. Verify the warehouse cannot edit protected fields. Exercise nested totals, cycles, and
	over-packing against the agreed rules.

### Approval, rejected-revision and consolidation contract (S4)

An RDS remains editable in `Bozza`. Submitting it to `In Firma` validates the progression requirements once D07 is
resolved, snapshots the submitted approver assignments, and returns the current active sequence. An assignment contains
a stable ID, `sequence`, `divisionId`, `roleId`, optional `userId`, and its decision metadata. Only assignments in the
lowest incomplete sequence are active. Same-sequence assignments are active in parallel; every active assignment must be
approved before the next sequence opens. A named assignment can be decided only by its selected user. An assignment with
no user may be decided by an eligible user with the specified role and division at decision time. Multiple unassigned
slots for the same role and sequence require distinct eligible signers, so one person cannot satisfy all three slots.

The `Approvazioni` list and the `Scrivania` show the caller only the assignments and actions they may read or decide.
Submission makes the first sequence available on the assignees' desks. When a sequence completes, make the next sequence
available; a rejection with a non-empty Italian reason immediately moves the RDS to `Rifiutata`, closes all
still-pending assignments, and prevents a racing or later signature from changing the result. Show the rejection reason
and the resulting state to all assigned approvers and to the eligible role holders who must continue the process, as
required by D05. The exact `Carica Approvatori` source, its scope/filtering rules, and notification delivery beyond the
desk remain open in [Q02](QUESTIONS.md#q02--carica-approvatori-source-and-notification-delivery-d05-s4).

Each decision is an idempotent, versioned server action. Go rechecks the RDS state, active sequence, assignment
eligibility, signer uniqueness for unassigned slots, and submitted record version in one transaction. A repeated
decision by the same actor for the same assignment returns its existing result without advancing a second time. If
rejection and approval race, the transaction that establishes the terminal `Rifiutata` result wins; the other action
returns a recognizable `409` workflow conflict and Web preserves the current page state before refetching. The last
required approval advances the RDS to `Autorizzata` and invalidates its detail, `Approvazioni`, consolidation list, and
desk queues.

`Crea nuova revisione` is available only from `Rifiutata`. It creates a different opaque RDS identity in `Bozza`,
records immutable predecessor/revision lineage, and copies header values, material lines and provenance, attachments,
activities, approver assignments, and package proposal/contents. It begins at `version: 1` with no decisions,
signatures, or active approval work; the rejected original remains unchanged and readable. The new `Pratica`
progressive/revision display, number scope, and assignment time remain open
under [Q03](QUESTIONS.md#q03--rds-revision-number-scope-and-assignment-timing-d04-s4). Do not reuse the original
document ID or mutate its audit trail.

Warehouse consolidation is available only to a scoped warehouse operator on an `Autorizzata` RDS. The RDS header,
material, source allocations, approvals, and requester-owned data are read-only; the only ordinary warehouse writes are
package creation/editing, package nesting, MEM labels, and package-to-material quantities. `Consolida` requires every
RDS material quantity to be packed, permits no quantity above its line total, and rejects a package as its own ancestor.
It records a completed consolidation that S6 can require before creating a DDC, while preserving the RDS and package
lineage. The exact nested tare/net/gross formulas, `Calcola da contenuto` rounding, and whether package splitting is
permitted remain open under D06; do not infer them from the mockup's displayed totals.

| Fictitious condition                                                                         | Required server result                                                                                                                                     | Operator result                                                                        |
|----------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------|
| Two `sequence: 1` role slots and one named slot                                              | All three assignments are active; the two unassigned slots require two distinct eligible role holders and the named signer may decide only the named slot. | Each eligible approver sees only their available action on `Scrivania`/`Approvazioni`. |
| Duplicate click or retry of an already recorded approval                                     | Return the existing decision without a second transition or notification.                                                                                  | Refresh the same completed state; do not show a second signature.                      |
| Approval and a reasoned rejection race                                                       | One transactional terminal outcome; after rejection, later/pending signatures receive `409` / `approval_closed`.                                           | Preserve the reason and refetch the record; no downstream sequence opens.              |
| Copy rejected `rds_01`                                                                       | New `rds_02` is `Bozza`, version 1, with recorded predecessor `rds_01`, copied request/package content and zero decisions.                                 | Open the new stable draft URL; correct and submit it for fresh signatures.             |
| A package graph includes `BOX-01 → PLT-01 → BOX-01`, or packed quantity exceeds a line total | Reject consolidation with stable package/line field errors; write no completed consolidation.                                                              | Keep the package edits and identify the cycle or over-packed line.                     |
| Any RDS quantity is unpacked                                                                 | Reject consolidation under D06; a successful response proves every line quantity is fully assigned.                                                        | Show the remaining quantity and keep `Consolida` unavailable until resolved.           |

### S5–S6 handoff and temporary-register transition contract

Copying data into a successor creates a distinct draft and immutable predecessor link; it does not confirm either
document, post physical stock, or post a customs-register movement. The successor carries stable line IDs/lineage
references as well as the operator-facing material, package and MEM data. Go must check the predecessor's state, the
caller's site/department action, and the submitted version in the action transaction. A failed check returns a
recognizable workflow `409` (or `403`/non-revealing `404` for scope), leaves all drafts and ledgers unchanged, and Web
preserves current edits before refetching. The detailed confirmation requirements and commercial/financial fields remain
governed by D07 and D08.

| Path                                       | Create gate and copied links                                                                                                                                                                                                                                           | Confirmation effect and next gate                                                                                                                                                                                                                                                           |
|--------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Consolidated domestic RDS → DDC            | A scoped warehouse operator can create one or more DDC drafts only from its `Autorizzata`, completed-consolidation RDS. The DDC links its RDS, source allocations/CMR lines, final packages and MEM labels.                                                            | `Completa` rechecks DDC status, RDS/source allocation and physical balance in one transaction. The exact reservation, deduction, release and partial-fulfilment event is deliberately open under D03; regardless, a retry must not duplicate any stock effect.                              |
| Consolidated international RDS → EX → DDC  | Only `Custom & Logistics` can create an EX draft from an `Autorizzata`, completed-consolidation international RDS. EX retains the RDS, line/allocation, package and MEM lineage. The warehouse cannot create a DDC until that exact EX is `Confermata`.                | EX `Conferma` applies its selected Intrastat `Carico`/`Scarico`/none effect atomically, then makes `Crea DDC` available. DDC confirmation follows the same D03-open physical-stock rule as domestic dispatch; it does not repeat the EX register effect.                                    |
| Confirmed IM → CMR                         | A scoped warehouse operator can create an international CMR draft from a confirmed IM at the IM site. The CMR links the IM and preserves its supplied material/source data.                                                                                            | IM confirmation never books physical stock. The linked CMR becomes confirmable only after that IM is confirmed; CMR `Completa` is the single operation that posts the physical receipt effect.                                                                                              |
| International CMR → receipt-led IM → CMR   | Warehouse saves the arrived international CMR as `Bozza`, then requests an IM. `Custom & Logistics` alone creates/links the IM draft from the waiting CMR; preserve the CMR ID, site and receipt-line identity.                                                        | Before IM confirmation, CMR `Completa` returns `409` / `import_not_confirmed`. A confirmed linked IM unlocks the existing CMR; it does not create a second CMR or receipt effect.                                                                                                           |
| IM/EX temporary `Carico` → IM/EX `Scarico` | For Intrastat types with `Scarico`, the draft selects original, in-scope `Carico` line IDs and quantities; the editor shows current outstanding and projected residual. A `Scarico` cannot use an unrelated case, wrong direction, or an already zeroed original line. | Confirmation locks/rechecks every selected original balance and inserts the discharge and its linked historical movement atomically. A partial discharge retains the original with its residual; a full discharge retains a zero-balance history row visible with `Mostra anche Righe a 0`. |

The temporary register is independent of Giacenze: confirmation of IM/EX posts at most its Intrastat effect, while
CMR/DDC follow the physical inventory workflow. Keep original charge IDs and source CMR→RDS→DDC allocation references
rather than reconstructing provenance from editable descriptions or lot display values. Corrections remain an
Admin-override/audit decision under D08 and must be linked corrective movements, never edits to confirmed ledger rows.

| Fictitious condition                                                                        | Required server result                                                                                                                                                                 | Operator result                                                                                           |
|---------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------------------------------------------------------------------------------------------------------|
| Confirm `ddc_01` twice, or race two requests for the same DDC                               | One terminal DDC and, at the eventual D03-selected event, at most one physical stock movement per source allocation; the retry returns the established outcome.                        | Show the completed DDC and a single movement/history result.                                              |
| Create a DDC from an unconsolidated/unauthorized RDS, or before linked `ex_01` is confirmed | Deny creation with `409` / `predecessor_not_ready`; write no DDC, allocation, stock or register movement.                                                                              | Keep the source page and identify the missing consolidation, authorization or EX confirmation.            |
| Confirm `im_01` twice, then confirm its linked `cmr_01` twice                               | IM inserts one configured register movement at most; CMR inserts one receipt movement at most, and only after IM is confirmed.                                                         | The same IM/CMR links remain visible without duplicated inventory or register rows.                       |
| Original temporary `Carico` is 20 pz; a prior discharge is 12 pz; confirm a 3 pz `Rientro`  | Lock/recheck 8 pz outstanding, insert one 3 pz linked `Scarico`, and retain 5 pz outstanding.                                                                                          | Show 5 of 20 pz remaining and links to the originating EX and new IM.                                     |
| Two 5 pz discharges race against a 5 pz residual, or one asks for 6 pz                      | Exactly one 5 pz transaction may succeed; the other and the 6 pz request return `422` / `temporary_balance_exceeded` (or a retry-safe existing result). No negative balance is stored. | Retain the unsaved losing draft and refresh the displayed residual.                                       |
| Fully discharge `charge_01` and open `Merce in Temporanea`                                  | Default results omit its zero balance; `Mostra anche Righe a 0` returns the original, every linked discharge, and its zero residual.                                                   | Follow links to both IM/EX cases and review the preserved history.                                        |
| A CMR line `cmrline_01` feeds `rdsline_01`, then `ddcline_01`                               | The DDC allocation references both the RDS line/allocation and original CMR receipt line/site; copying through EX cannot replace those IDs.                                            | The DDC shows its RDS and material origin, and history traces back to the CMR without cross-site leakage. |

## S5 · Customs cases, international receipts and temporary register

- [ ] **Web** — Build IM/EX list and editors around `Dati Principali`, `Trade Compliance`, `Dati Bolla`, `Fatture`,
	`Attività`, `Allegati` and `Costi` as specified. Implement import-led and receipt-led queues. Build
	`Merce in Temporanea` with originating/discharging case links, filters by `Sigla Pratica` and `Codice Programma`, and
	zero-balance history. Show per-line remaining quantities and projected balance in the discharge editor.
- [ ] **API** — Allow a confirmed IM to seed a warehouse CMR. Allow a draft international CMR to request and link an IM,
	and block CMR confirmation until that IM is confirmed. Confirm IM/EX with the configured Intrastat effect in the same
	transaction. Validate direction and recheck each linked original charge balance on discharge. See D07 and D08.
- [ ] **DB** — Add separate case identities, links to receipt/RDS, case details and the Intrastat catalog. Persist
	applied effects as historical movements. Use original charge IDs, atomic balance checks and unique confirmation
	effects for the register. Keep physical stock and temporary customs effects in their respective ledgers.
- [ ] **Gate** — Exercise both international inbound paths and verify physical stock appears only after CMR
	confirmation. Table-test all 12 Intrastat codes. Test partial and full discharge, double confirmation, two concurrent
	discharges over the same remaining balance, wrong origin/direction, zero-balance filters and historical correction
	traceability.

## S6 · Domestic and international dispatch

- [ ] **Web** — Add domestic DDC creation from a consolidated RDS, international EX creation from a consolidated RDS,
	and DDC creation from confirmed EX with correlated record links. Build the DDC editor and confirmation feedback,
	showing material origins and outstanding quantities where applicable.
- [ ] **API** — Carry the final nested packaging, MEM labels and material provenance through the international handoff.
	Enforce predecessor statuses and permitted scopes. At the agreed dispatch operation, recheck status, physical balance
	and allocations transactionally. Handle retries safely. Implement reservations, release paths and partial fulfillment
	according to D03.
- [ ] **DB** — Add DDC headers and lines, source-allocation references to RDS/CMR, stock movement uniqueness, and
	reservation tables only if called for by D03. Record corrective movements with links to the original and Audit.
- [ ] **Gate** — Run domestic CMR → Giacenze → RDS → approval → consolidation → DDC. Run the international outbound path
	through EX, and assert the DDC creation gate before EX confirmation. Verify stock and customs effects at each state.
	Confirm a DDC twice and race two dispatches against the same source. Assert no negative balance, no duplicate
	deduction, and intact source traceability within the source site and across partial dispatches where approved.

## S7 · Scrivania handoffs and release checks

- [ ] **Web** — Wire queue cards and actionable rows to the same records and actions as sidebar pages. Invalidate
	affected Refine queries and measure cross-department latency with focus refresh and active queue polling. Add
	confirmed agenda/help behavior under D09.
- [ ] **API** — Supply scoped actionable queues and counts. Keep related process links permission-aware. Record the
	chosen refresh interval and measure commit-to-visibility with two operator sessions.
- [ ] **DB** — Check representative queue, site/lot and movement-history queries with fictitious volume. Add indexes
	where query plans demonstrate a need. Trial all migrations from empty DB and from the prior schema with existing
	records.
- [ ] **Gate** — Complete both full shipment paths from `Scrivania` or the sidebar as different operators. Test
	cross-site denial, stable URLs, refresh during editing, keyboard behavior, and accurate lists/counts after status
	changes. Verify jobs pending at go-live appear in the correct queues, if legacy data import is approved.

## Dependency, fixture, migration and release-readiness handoff

This is the integration order, not a claim that any slice has been implemented or verified. Slice owners must keep its
contract examples and fictitious fixtures versioned with the Web/API/DB change, and record actual commands, database
migration results and browser evidence in the tracker below.

| Handoff         | Required upstream deliverable                                                                                                                                           | Downstream use and release evidence                                                                                                                                                                                                                              |
|-----------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| S0 → S1–S7      | Session identity, permission revision, `application/problem+json`, version/precondition convention, OpenAPI generation check and isolated fictitious database baseline. | Every slice uses the same scoped `dataProvider` and error/retry behavior; release cannot accept a route, queue, count or export that bypasses it. Prove deep-link login, expiry, `403` session preservation and cross-tab logout before joining workflow slices. |
| S1 → S2–S7      | Action/site/department grants, catalog API, private attachments and append-only Audit, including Admin override.                                                        | S2 inventory lookup, S3 receipts, S4 approval queues, S5 customs cases/register and S6 dispatch must scope reads before totals and writes before effects. Link every historical stock/customs correction to its Audit record.                                    |
| S2 + S3 → S4/S6 | Versioned RDS source allocations and confirmed CMR receipt lines/site-stock movements.                                                                                  | S4 preserves RDS/CMR lineage through revisions and packages. S6 must consume stable allocation and receipt-line IDs, never displayed lot/description values. Exercise both authorized sites and the inaccessible Padova fixture.                                 |
| S4 → S5/S6      | `Autorizzata` RDS, immutable approval/revision history and completed package/MEM consolidation.                                                                         | S5 creates EX only from the eligible international RDS. S6 creates domestic DDC only after consolidation, and international DDC only from the corresponding confirmed EX.                                                                                        |
| S5 + S3 → S6    | Confirmed IM/EX state, temporary-register movement history, and confirmed-IM gate for international CMR.                                                                | CMR remains the sole physical-receipt event; IM/EX remain customs-register events. Release evidence must show no duplicate or cross-ledger effect across both inbound paths.                                                                                     |
| S0–S6 → S7      | Scoped queue contracts, stable record URLs and committed workflow effects.                                                                                              | `Scrivania` and sidebar paths must expose the same actions/counts after cache invalidation or measured polling. Complete end-to-end domestic and international fixtures as different operators before release.                                                   |

**Fixture and migration sequence.** Seed the S0 actors/sites first (Torino, Genova and inaccessible Padova), then S1
grants, catalog values, attachments and audit actor. Apply additive migrations in dependency order:
permissions/catalogs/audit; RDS headers, lines and allocations; CMRs and physical stock movements;
approvals/revisions/packages; IM/EX and temporary-register movements; DDCs and any D03-approved reservation structures;
finally only query-plan-proven indexes. Each migration must be trialled on an empty database and an upgrade fixture
containing a pre-existing user/group and the earlier slice's records. Maintain a single fixture lineage: confirmed CMR
line → RDS allocation → approved/consolidated RDS → EX where international → DDC, plus an IM-led and receipt-led
international CMR and a temporary `Carico` with partial and full `Scarico` cases.

**Release blockers to resolve before workflow implementation is declared ready.** D03 conflicts with the later
operating-workflow note that says an RDS may draw from multiple sites, while its accepted decision says one site and
multiple RDSs; reconcile this before designing reservations, partial DDCs or EX source scope. D07 still needs
document-specific submission/confirmation requirements; D08 needs customs cancellation/financial and correction rules;
Q01 needs lot-edit allocation behavior; Q02 needs the `Carica Approvatori` source; Q03 needs numbering allocation time
and cancelled-draft behavior; and D09 leaves first-release supporting-feature and legacy-import scope unspecified. The
confirmed parts of D05 notifications and D04 revision display are reflected in S4, but they do not close those remaining
questions.

### Global planning review

The visual paths in the mockup, the operating workflows, frontend safeguards and repository setup all have a planned
operator path and a corresponding verification path. This review records planning coverage only: no slice has been
implemented or tested.

| Slice | Operator workflow accounted for                                                                                        | Verification path and unresolved boundary                                                                                                               |
|-------|------------------------------------------------------------------------------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------|
| S0    | Sign in to `Scrivania`, follow a protected deep link, recover an eligible draft after expiry, and log out across tabs. | Deep-link, expiry, `403`, cross-tab and generated-contract checks; actual command evidence remains pending.                                             |
| S1    | Work only within action/site/department scope; administer catalogs, attachments and audited override.                  | In/out-of-scope list/detail/export/download, session role change and atomic Audit checks; full role matrix and D09 attachment scope remain open.        |
| S2    | Create/reopen an RDS, add manual or stock material, and save from a grid cell.                                         | Two-site plus inaccessible-site fixture, conflict, dirty-refresh and provenance checks; Q01 and D03 govern allocation/enforcement.                      |
| S3    | Receive a domestic CMR and inspect resulting lot stock/history.                                                        | Idempotent/concurrent confirmation, rollback and corrective-movement scenarios; international receipt is handed to S5.                                  |
| S4    | Submit, sign/reject, copy a rejected RDS, then consolidate every material line.                                        | Parallel/racing signature, immutable revision and package completeness/cycle cases; D07, Q02 and Q03 remain open.                                       |
| S5    | Follow IM-led or receipt-led international intake and manage temporary-charge discharge.                               | Both inbound paths, all Intrastat codes, concurrent partial/full discharge and zero-history cases; D07/D08 remain open.                                 |
| S6    | Create domestic or EX-backed DDC from a consolidated RDS and confirm dispatch once.                                    | End-to-end domestic/international paths, predecessor gate and stock race/idempotency cases; D03 controls reservation, deduction and partial fulfilment. |
| S7    | Use the same pending work/action from `Scrivania` or the department page.                                              | Cross-department queue/count visibility and draft-safe refresh checks; D09 determines the remaining first-release features and legacy migration.        |

The mockup confirms the planned entry points and handoffs (`RDS`, `Entrata Merce`, `Giacenze`, consolidation, IM/EX,
DDC, temporary goods and desk queues). The repository provides the planned Vite/Refine, Go, Goose, PostgreSQL and
Playwright starting points. No independent design gap remains beyond D03, D07–D09 and Q01–Q03; planning is therefore
waiting for answers rather than complete.

## Verification and progress

Start fixed-data tests with at least two authorized source sites and a third inaccessible site. Include a stock lot
originating on a CMR, a serialized item, a decimal UM quantity, an RDS with parallel signatures, a nested package, a
temporarily charged customs line, and an existing account created before workflow migrations. Use PostgreSQL integration
tests for locks, constraints, retries and rollback. Use Go unit tests for transitions and validation, contract checks
for response shapes, and Playwright for operator paths.

Run `npm run build` from `web/`, `go test ./...` from `api/`, and `docker compose config --quiet` from the root as
applicable. Use the repository README and Goose against disposable development or test PostgreSQL. Record the actual
Playwright invocation after S0 sets up the suite. Every integrated gate should include the test command or scenario,
environment, result and PR or commit.

| Slice | Web owner / status | API owner / status | DB owner / status | Gate evidence / blockers |
|-------|--------------------|--------------------|-------------------|--------------------------|
| S0    | Unclaimed          | Unclaimed          | Unclaimed         | Pending                  |
| S1    | Unclaimed          | Unclaimed          | Unclaimed         | Pending                  |
| S2    | Unclaimed          | Unclaimed          | Unclaimed         | Pending                  |
| S3    | Unclaimed          | Unclaimed          | Unclaimed         | Pending                  |
| S4    | Unclaimed          | Unclaimed          | Unclaimed         | Pending                  |
| S5    | Unclaimed          | Unclaimed          | Unclaimed         | Pending                  |
| S6    | Unclaimed          | Unclaimed          | Unclaimed         | Pending                  |
| S7    | Unclaimed          | Unclaimed          | Unclaimed         | Pending                  |
