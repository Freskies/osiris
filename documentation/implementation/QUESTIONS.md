# Questions for the operator

Enter answers below. Keep the decision ID so later sessions can link the accepted answer and rationale
in [DECISIONS.md](DECISIONS.md). The detailed questions and existing answer fields are in [DECISIONS.md](DECISIONS.md).
Answers entered there are valid as well.

| Decision | Topic                                             |
|----------|---------------------------------------------------|
| D01      | Effective permissions                             |
| D02      | Material master, manual lines and stock selection |
| D03      | Reservation, deduction and partial fulfillment    |
| D04      | Numbering and revisions                           |
| D05      | Approvers and notifications                       |
| D06      | Packaging and consolidation                       |
| D07      | Required fields, quantities and commercial rules  |
| D08      | Customs scope and financial details               |
| D09      | Supporting features and release scope             |

## New questions and answers

Add a heading with an ID, the affected slice, the specific question and an **Answer** field. Check the existing
questions before adding one.

## Q01 · Lot edits on stock-backed RDS lines (D02, D03, S2, S6)

When a requester edits the lot shown on a stock-backed RDS line, should the edit change only the shipment's displayed
lot, or should the requester reselect a stock lot at the same site so the allocation changes? If the entered lot has no
matching eligible stock, what should happen at submission and dispatch? Preserve the original CMR provenance in either
case.

**Answer**

## Q02 · Carica Approvatori source and notification delivery (D05, S4)

What source supplies `Carica Approvatori` for an RDS (for example, a site/division workflow template, a
requester-selected sequence, or another rule), and may the requester alter its generated assignments before submission?
Besides the required `Scrivania` entries for assigned approvers and subsequent eligible role holders, which
first-release delivery channels and events require notifications?

**Answer**

Confirmed: the `Scrivania` notifies named approvers and eligible people with the role that must continue the process.
The source, scope/filtering and editability of `Carica Approvatori`, and any delivery channel beyond `Scrivania`, remain
unanswered.

## Q03 · RDS revision number scope and assignment timing (D04, S4)

For a rejected RDS copied to a new revision, does the new `Pratica` retain the base progressive with a `-2` style
revision suffix, and when is that number assigned (draft creation, submission, approval, or another point)? Confirm the
site/year/type scope used to allocate the progressive and whether a cancelled draft consumes a number.

**Answer**

Confirmed: a rejected revision is displayed with a suffix such as `000005-2`. The point at which the number is
allocated, the precise base-progressive scope, and whether cancelled drafts consume it remain unanswered.

**Pending operator response for the remaining points.**

