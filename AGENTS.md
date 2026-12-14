# Working on Osiris

These instructions apply throughout the repository. For the business context, repository layout, and development setup,
see [README.md](README.md).

## Formatting every file

- Before handing off any new or edited text file, apply GoLand's **Use Project Line Separators** and **Reformat Code**
  (`Ctrl+Alt+L`) to the whole file using the active project code style. Preserve unrelated edits.
- Use real tabs for every indentation level, even when existing code uses spaces. Follow GoLand's Default scheme with
  indent detection off. A tab displays as 3 columns in JS, TS, TSX, HTML, XML, CSS and JSON. Continuations use one tab
  in those languages except CSS and JSON, which use two. With Smart Tabs, reserve spaces for alignment after tabs.
- Respect formats that require spaces for indentation, such as YAML. Preserve meaningful whitespace in strings,
  templates, fixtures and Markdown. Never replace whitespace blindly across a file.
- If GoLand is unavailable, use the same style settings and a compatible formatter (`gofmt` for Go). Match the
  project line separator on disk (CRLF on this Windows setup unless overridden). Git may store LF in the index.
- After all tools have run, check each file on disk for incorrect or mixed line endings, space indentation and
  trailing whitespace. Fix any issues and run `git diff --check`. Report if GoLand formatting could not be verified.

## Changing a feature

- Start with what the operator needs to do. A single change may touch a form in `web/`, an endpoint in `api/`, and a
  migration in `db/migrations/`. A purely visual change belongs in the frontend.
- Use Refine's `dataProvider` for resource operations. When the HTTP contract changes, update the TypeScript caller and
  the Go code that reads the request or returns the response in the same change.
- To change a deployed schema, add a new Goose SQL migration. Account for existing records, especially when introducing
  a required field, a unique constraint, or a new relationship.

## Adding or changing a frontend screen

- Read the [frontend guide](web/src/README.md) and the existing feature README first. Group the screen, its components,
  styles, and domain rules in `web/src/features/<feature>/`.
- Use [ListView](web/src/shared/list/README.md) for every data list. Declare each column's stable key, width, value,
  and data type so it gets the shared [filters](web/src/shared/list/FILTERS.md). Keep row actions separate. Preserve
  linked filter options, stable column widths, and filtering before pagination for both local and remote data.
- Use [Tabs](web/src/shared/tabs/README.md) for tabbed sections. Compose every practice editor from
  [PracticeForm and PracticeLayout](web/src/shared/practice/README.md), following
  the [RDS example](web/src/features/rds/README.md).
  Keep the draft and any filters that must survive section changes above the panels.
- Extend the shared components in `web/src/shared/` when a common interaction is missing. Avoid screen-specific copies.
  Keep business rules in the feature and pass its content and actions to the shared components.
- In the same change, create or update `web/src/features/<feature>/README.md`. Describe the operator workflow, how the
  screen is composed, the reasons for key decisions, and important implementation details. Include a Mermaid diagram
  when it clarifies the flow. Link new features from [the frontend index](web/src/README.md) and update the relevant
  shared guide whenever a shared component's behavior or API changes.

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
  [QUESTIONS](documentation/implementation/QUESTIONS.md), and [NEXT](documentation/implementation/NEXT.md) before
  editing.
- Check recent changes and new answers. Choose one unfinished, independent planning task. Keep open product choices
  explicit and record questions with an answer field. Preserve approved decisions and record the reason for any proposed
  change.
- During planning-only runs, edit planning Markdown files only. Verify each change against the operating workflows and
  related slices. Record the evidence in PROGRESS and leave the next actionable task in NEXT.
- Stop the run when NEXT records completion or when all remaining work depends on unanswered questions.
