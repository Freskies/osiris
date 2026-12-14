# Osiris frontend

See the [frontend implementation guide](src/README.md) for the current component structure, reusable lists, tabs and
practice forms. The sections below also describe planned capabilities.

Osiris supports logistics operators across sites and departments. This plan covers the frontend and its contract with
the Go API. See the [operating workflows](../documentation/project_structure.md) for business rules and
the [repository README](../README.md) for development setup.

## Architecture and libraries

| Library                                                                 | Responsibility                                                                                                                                         |
|-------------------------------------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------|
| React, React Router and Refine                                          | Application shell, protected routes, resources and data operations through `dataProvider`. Extend the existing REST adapter as the API contract grows. |
| TanStack Query through Refine                                           | Cache API responses, refetch active views and invalidate affected queries after writes.                                                                |
| React Hook Form                                                         | Manage local drafts, field arrays, field errors and dirty state in document editors.                                                                   |
| [ListView](src/shared/list/README.md)                                   | Render filterable columns and paginate local or server-backed records.                                                                                 |
| [Tabs](src/shared/tabs/README.md), native HTML controls and CSS Modules | Share section navigation, popovers and presentation across features.                                                                                   |
| OpenAPI, openapi-typescript and oapi-codegen                            | Generate TypeScript types and gradually adopt generated Go DTOs and interfaces for new resources.                                                      |
| Playwright and Go tests                                                 | Verify operator workflows in the browser and enforce service rules in API tests.                                                                       |

Go owns authentication, authorization and workflow decisions. PostgreSQL stores records, catalog data and session
digests. React tracks interaction state and unsaved edits. UI labels and operator-facing messages are in Italian.

## Sessions and user tokens

- Keep the existing opaque token in the `HttpOnly`, `SameSite=Lax` session cookie, with `Secure` in production. Go
  stores the digest in PostgreSQL. Start with the existing eight-hour lifetime. Keep frontend and API on the same origin
  and verify cross-origin protection for mutations, including uploads.
- Implement Refine's `authProvider` over `POST`, `GET` and `DELETE /api/session`. Extend the session response with
  identity, expiry, authorized scopes and a permission revision. Send operators to `Scrivania` after login and check
  both session and access on direct URLs.
- On `401`, suspend protected requests and prompt for login. On `403`, keep the session, refresh permissions and update
  the affected view. Revoke sessions when an account is disabled and evaluate current permissions on subsequent requests
  after role or scope changes.
- On logout or account change, cancel protected requests, close live connections, clear the protected cache and discard
  user-specific drafts. Synchronize logout across tabs. Keep credentials and session tokens out of browser storage.
- If a session expires during editing, lock the editor. Restore its in-memory draft only after the same user signs in
  and Go confirms access to the record. After a reload, recover the last saved server draft from its URL.

## Permissions and visibility

Model grants by action, site and department. Support multiple roles, multiple sites and per-user adjustments. Keep the
operator's `Divisione` and the document's `Sito` distinct. Give centralized `Custom & Logistics` explicit cross-site
scope.

Proposed precedence for ordinary access is an explicit user denial within scope, followed by applicable role and user
grants, followed by denial when no grant applies. Confirm this precedence before implementing the policy. Show the
source of effective permissions in `Utenti`.

| Surface                       | Enforcement and UI behavior                                                                                                                                                |
|-------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Sidebar and routes            | Drive both from the same resource configuration. Restrict the entire `ADMIN` section to the Admin role and check direct routes.                                            |
| Lists, search and work queues | Apply scope in Go before pagination, counts, aggregates and exports. Use the same policy for `Scrivania` and department pages.                                             |
| Record actions                | Return available actions with details or list rows. Go reevaluates role, scope, record state and assignment when an action is requested.                                   |
| Sections and fields           | Omit confidential fields from API responses and reject unauthorized writes. For example, warehouse operators can edit `Colli/Imballi` during authorized RDS consolidation. |
| Attachments                   | Authorize upload and download against the associated record. Keep contents in private storage and metadata in PostgreSQL.                                                  |

Use Refine's `accessControlProvider` and `CanAccess` to consume Go's decisions. Hide out-of-scope features. For
authorized actions blocked by workflow state, show the reason where it helps the operator proceed. An international CMR
can show that `Completa` is waiting for a confirmed import case.

### Administrative override and Audit

`ADMIN` includes `Tabelle`, `Utenti` and `Audit`. Every screen gives Admins a control to activate override for that
screen. Show when override is active and reset it when the Admin leaves the screen. In override mode an Admin can edit
any application record, including historical, completed and otherwise locked cases. Go verifies the Admin role and
explicit override on every override request.

Every override write requires a non-blank note explaining the reason. Prompt for it at save time and preserve edits if
validation fails. Go records the change and its audit entry in the same transaction. Each entry captures the
administrator, server timestamp, action, affected record and site where applicable, before-and-after values, and the
reason. Keep credentials and session tokens out of audit records.

The `Audit` panel lets Admins filter by actor, date, action, site and record, then inspect the reason and the recorded
changes. Audit entries are append-only, including in override mode. For historical corrections that affect site
inventory or the temporary customs register, post linked corrective movements and retain the original movements.

## Enums, catalogs and API compatibility

| Data                                                                                          | Source and update behavior                                                                                                                           |
|-----------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------|
| Domain codes such as RDS states and action identifiers                                        | Version them in OpenAPI. Generate types and keep allowed transitions in Go. Map public codes explicitly to storage values.                           |
| Editable catalog entries such as `Causali`, locations and Intrastat types                     | Serve stable codes, labels, display order and availability through catalog APIs backed by PostgreSQL. Refresh options without a frontend deployment. |
| Contextual options such as eligible approvers and customs entries with an outstanding balance | Search through scoped Go endpoints and revalidate the selected values at confirmation.                                                               |

Keep the OpenAPI contract in the repository. Update Go and TypeScript in the same change when a request or response
changes. Translate pagination, filters, payloads and errors at the Refine `dataProvider` boundary. In CI, check that
generated files match the contract and exercise actual API responses against it. An older client should still display an
unknown record status and block actions that depend on understanding that status.

Use conditional catalog requests with `ETag` and server-side search for large lists. Keep retired entries readable on
existing records and exclude them from new selections. At IM or EX confirmation, Go applies the Intrastat catalog rules
and records the resulting movement, so later catalog changes preserve the historical effect.

## Remote state, drafts and concurrent writes

- Keep remote lists, details, catalogs and work queues in the Refine cache. Include filters and relevant scope in query
  keys. Store list filters, sort and page in the URL. When permission revisions change, cancel affected requests, remove
  data for lost scopes and refetch authorized views.
- Invalidate related queries after successful writes. An RDS signature refreshes the record, `Approvazioni` and
  `Scrivania`. CMR confirmation also refreshes site inventory. Display completed workflow actions and stock movements
  after server confirmation.
- Start with refetch on window focus and polling every 30–60 seconds as a starting point for active work queues. Measure
  handoff latency. If operators need faster updates, introduce scoped server-sent events emitted after commit. Use
  events to invalidate affected queries and refetch active views after reconnecting.
- Initialize the editor from the server record and keep its editable copy in React Hook Form. A remote update can
  refresh a clean editor. On a dirty editor, show that the server changed and preserve the operator's edits.
- Send a record version with each save. Go checks the version during the write and returns `409 Conflict` for concurrent
  changes. Keep the draft and let the operator compare it with the latest version before retrying.
- For CMR and DDC confirmations and IM and EX registry movements, verify status and quantities inside the transaction
  that records the movement. Check available stock or outstanding balances where applicable. A repeated confirmation
  must produce a single movement.

## Operator interface

Open `Scrivania` after login. Let operators act on pending work from the dashboard or the corresponding resource page
using the same API operation. Keep stable detail and draft URLs.

Reuse shared editor sections where the workflows overlap, including `Dati Principali`, `Trade Compliance`, material
lines, packaging and attachments. Each document type defines its own fields and actions. Offer an explicit
`Applica alle righe` action for shared `Commessa`, `CIG`, `CUP`, `Programma` and `CdC` values. Individual line values
remain authoritative.

Prototype the material grid with representative volumes and fictitious data. Verify keyboard navigation, paste from
spreadsheets, inline errors and focus behavior. Route the keyboard shortcut and `Salva` button through the same save
function and capture the active cell value before sending the request. Use the prototype to decide whether more
specialized grid behavior is needed.

## Implementation phases and verification

| Phase                              | Deliverables                                                                                               | Acceptance checks                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
|------------------------------------|------------------------------------------------------------------------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| 1. Session and API contract        | Refine authentication, protected shell and initial OpenAPI generation.                                     | Login opens `Scrivania`. Direct routes check session state. Expiry triggers login and `403` preserves the session. Logout across tabs clears protected data. CI detects stale generated types.                                                                                                                                                                                                                                                                    |
| 2. Permissions, audit and catalogs | First permission matrix, scoped reads and writes, per-screen Admin override, Audit panel and catalog APIs. | Check authorized and out-of-scope sites, including direct routes, counts and downloads. Deny override to operators without the Admin role. Edit a completed case as Admin, reject a save without a reason, then save with a reason and verify the actor, timestamp, record and before-and-after values in Audit. Verify audit entries are immutable and a failed audit write rolls back the edit. Check role changes during a session and retired catalog values. |
| 3. RDS vertical slice              | Draft editor, material lines, attachments, submission and assigned approvals.                              | Save with the cursor in the last cell and reopen the saved URL. Refresh while editing and verify draft preservation. Trigger a two-operator conflict. Verify sequential and parallel approvals, including distinct eligible signers for unassigned role slots.                                                                                                                                                                                                    |
| 4. Warehouse and customs           | RDS consolidation, CMR and IM linkage, EX and DDC linkage, inventory and temporary customs register.       | Verify packaging-only edits during consolidation and blocked confirmations when prerequisites are missing. Confirm twice and inspect resulting movements. Run concurrent discharges and verify the outstanding balance and traceability. Correct a historical case in override mode and verify the audit entry and linked corrective movement.                                                                                                                    |
| 5. Cross-department updates        | Query invalidation, active queue refresh and SSE if the measured latency warrants it.                      | Measure the delay from a confirmed action to its appearance in the other department's queue. Verify recovery after a connection loss and confirm that refreshes preserve active drafts.                                                                                                                                                                                                                                                                           |

Run `npm run build` from `web/`, `go test ./...` from `api/` and `docker compose config --quiet` from the repository
root as applicable. Run browser workflows and trial Goose migrations against development or test PostgreSQL with
fictitious records, including records that predate each migration.
