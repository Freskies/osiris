# Next planning session

**Status:** Waiting for answers

Planning review is complete. The remaining work depends on the operator's answers; do not choose behavior by inference.

For the user panel, review [P1–P3](PERMESSI-UTENTI.md) with the operator before implementing S1, S4 and S7.
Record the answers there and reconcile named assignments with D05.

1. Reconcile D03: the accepted answer says one site per RDS and multiple RDSs, while the latest operating-workflow note
	says an RDS can draw from multiple sites. This governs reservation, dispatch deduction/release, partial fulfilment
	and EX source scope.
2. Complete D07 with document-specific submission/confirmation fields, quantities, commercial rules and activity gates;
	complete D08 with customs cancellation, financial and correction rules; and split D09 into first-release feature,
	attachment/storage and legacy-import decisions when implementation is scheduled.
3. Answer Q01 (whether a lot edit changes allocation and how unavailable entered lots behave), Q02 (the
	`Carica Approvatori` source/scope/editability and delivery beyond `Scrivania`) and Q03 (number allocation point, base
	scope and cancelled-draft consumption). The confirmed desk notification and `000005-2` display parts are already
	recorded under the correct questions.

Subsequent sessions should take the first ready item below and update this file after each run.

- [x] Material entry and stock picker.
- [x] Draft, permissions and error contracts with example cases.
- [x] Approval and packaging transition and test matrix.
- [x] Domestic and international handoff and customs register test matrix.
- [x] Review slice dependencies, fixtures, and migration and release readiness.
- [x] Global review against the mockup and source docs. Planning is **Waiting for answers**; implementation and
	verification remain pending.
