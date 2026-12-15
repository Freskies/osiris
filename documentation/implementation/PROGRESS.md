# Planning progress

This log tracks design work. Implementation and test execution are tracked in [PLAN.md](PLAN.md).

| Date (Europe/Rome) | Planning work                                                                                | Evidence and follow-up                                                                                                  |
|--------------------|----------------------------------------------------------------------------------------------|-------------------------------------------------------------------------------------------------------------------------|
| 2026-12-11         | Reviewed the mockup and repository documentation and drafted slices S0–S7.                   | Each slice assigns Web, API and DB work and defines an integration gate. Nine decision topics are recorded separately.  |
| 2026-12-11         | Prepared the handoff for independent planning sessions and reconciled the one-site RDS rule. | Start with [NEXT.md](NEXT.md). The warehouse-owned material master is confirmed. Reservation and deduction remain open. |

| 2026-12-11 17:53 | Detailed the S2/S3 material-entry flow and fixtures in PLAN.md, recorded Q01 in QUESTIONS.md and
advanced NEXT.md. | Checked mockup pages 9, 24 and 40 for Giacenze fields, RDS entry and lot history. Compared receipt
entry and CMR provenance with the operating workflows, and checked Refine scope, dirty edits and version conflicts
against the frontend README. Traced material identity through S1, CMR confirmation and the S2/S3 gates, packaging in S4,
international CMR in S5 and dispatch in S6. Q01 and D03 remain open. Documentation review only. |
| 2026-12-12 00:03 | Specified the S0–S3 draft, permission and error contract plus fictitious RDS/CMR examples in
PLAN.md; advanced the next planning handoff. | Checked the mockup's stable RDS/CMR editing entry points and
`Salva bozza`, the operating workflows for one-site RDS, draft CMR and site stock provenance, and the frontend README
for Refine, active-cell saves, reauthentication, dirty-state recovery, scoped pagination and `409` handling. D01 denial
precedence and D07 permissive `Bozza` behavior are represented; D03, Q01, the full role/action matrix and progression
requirements remain open. Documentation review only; no implementation or tests run. |
| 2026-12-12 01:05 | Specified the S4 approval, rejected-revision and consolidation transition contract and its
fictitious concurrency/package matrix in PLAN.md; added Q02–Q03. | Checked mockup page 12 for `Autorizzata`
consolidation, MEM labels, nested packages, content quantities and `Consolida`; checked operating workflows for
sequential/parallel assignments, immediate rejection, full rejected-request copy, packaging-only warehouse access and
domestic/international handoffs; checked the frontend README for scoped queue visibility, transactionally rechecked
actions, idempotency and Refine invalidation. D05 supplies mandatory rejection reason and desk notification; D06
requires all material packed. Approver shortcut source, revision numbering timing/scope, nested-weight formulas and
progression requirements remain open. Documentation review only; no implementation or tests run. |
| 2026-12-12 01:59 | Specified the S5–S6 domestic/international handoff and temporary-register transition contract with
compact concurrency, discharge and provenance fixtures in PLAN.md; advanced NEXT.md. | Checked mockup pages 15–23 for
domestic DDC creation, international CMR waiting/unlock, IM confirmation, EX-to-DDC handoff, EX temporary charge and
partial return; checked operating workflows for the two inbound paths, consolidation gate, register effects/locks/zero
history; checked S3–S6 gates and frontend cache/action safeguards. D03 stock reservation/deduction, D07 progression
requirements and D08 financial/correction rules remain open. Documentation review only; no implementation or tests
run. |
| 2026-12-12 02:59 | Reviewed S0–S7 dependencies, fixture lineage, migration order and release handoffs in PLAN.md;
recorded the confirmed portions of Q02 and Q03. | Checked the mockup's workflow entry points and S2–S6 lineage against
the operating workflows; checked Web's Refine scopes, invalidation, drafts and transaction requirements against
`web/README.md`; checked the repository's Go/Node/Compose/Goose setup. Identified the unresolved D03 conflict between
one-site RDSs and the later multi-site workflow note, plus D07–D09 and Q01–Q03 limits. Documentation review only; no
implementation or tests run. |
| 2026-12-12 03:12 | Completed the global S0–S7 planning review and corrected the misplaced Q02/Q03 confirmed-answer
records in QUESTIONS.md. | Checked the mockup's RDS, inbound/outbound, Giacenze, consolidation, IM/EX,
temporary-register and desk entry points; traced each slice to its operator workflow, gate and handoff in PLAN.md;
rechecked the operating-workflow conflict, frontend draft/cache safeguards and repository verification setup. Planning
is waiting for D03, D07–D09 and Q01–Q03. Documentation review only; no implementation or tests run. |

After each session, add the completed planning task, changed paths, verification performed and blockers. Use the actual
date and time for unattended runs.

## 2026-12-15 · User permissions

Added [the user panel plan](PERMESSI-UTENTI.md) and linked the next review in NEXT.md. Checked migrations
00001–00003 and the RDS read/write and division checks in Go against S1, S4, S7, D01 and D05. Walked through
Rome ownership, two support sites and a single DDC denial. P1–P3 remain open. Documentation review only.
