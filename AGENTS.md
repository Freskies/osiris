# Working on Osiris

These instructions apply throughout the repository. For the business context, repository layout, and development setup,
see [README.md](README.md).

## Changing a feature

- Start with what the operator needs to do. A single change may touch a form in `web/`, an endpoint in `api/`, and a
  migration in `db/migrations/`. A purely visual change belongs in the frontend.
- Use Refine's `dataProvider` for resource operations. When the HTTP contract changes, update the TypeScript caller and
  the Go code that reads the request or returns the response in the same change.
- To change a deployed schema, add a new Goose SQL migration. Account for existing records, especially when introducing
  a required field, a unique constraint, or a new relationship.

## Preserving the operator's workflow

- Preserve the local draft while the operator types and when the cache refreshes. Keyboard shortcuts and buttons must
  trigger the same action. Before saving, capture the value in the cell being edited.
- When several operators can edit a shipment, check its version on the server at the time of the write. If there is a
  conflict, return an error the frontend can recognize and preserve the operator's edits.
- Enforce permissions in Go for each action, site, and department, including list requests and file downloads. Keep
  attachment contents in private storage and their metadata in PostgreSQL.
- When a confirmation changes stock levels, check the shipment status and the affected quantities in the same
  transaction that records the stock movements. Retrying the same request must affect stock only once.

## Verifying a change

Use the commands defined in the project configuration, including `web/package.json`, the Go module in `api/`, and
`compose.yaml`. Run tests and trial migrations against a development or test PostgreSQL database with fictitious data.
Keep credentials and company documents out of Git.

Choose checks that match the change. For a shipment form, save while the cursor is still in the last cell, then reopen
the draft from its URL. For an outbound shipment confirmation, send the request twice and check the resulting stock
movements. For site permissions, test access to both an authorized site and one outside the operator's scope. Report
which checks you ran and anything that still needs verification.

## Resuming a planning session

- Read [VISION](documentation/implementation/VISION.md), [PLAN](documentation/implementation/PLAN.md),
  [PROGRESS](documentation/implementation/PROGRESS.md), [DECISIONS](documentation/implementation/DECISIONS.md),
  [QUESTIONS](documentation/implementation/QUESTIONS.md), and [NEXT](documentation/implementation/NEXT.md) before editing.
- Check recent changes and new answers. Choose one unfinished, independent planning task. Keep open product choices
  explicit and record questions with an answer field. Preserve approved decisions and record the reason for any proposed change.
- During planning-only runs, edit planning Markdown files only. Verify each change against the operating workflows and
  related slices. Record the evidence in PROGRESS and leave the next actionable task in NEXT.
- Stop the run when NEXT records completion or when all remaining work depends on unanswered questions.
