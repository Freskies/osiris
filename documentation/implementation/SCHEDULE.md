# Osiris overnight planning

Schedule a standalone local automation in the Codex desktop app. Select the local Osiris folder `C:\Users\porta\Documents\osiris` in the Local environment. Use a new chat for each run, starting December 12, 2026 at 00:00 in Europe/Rome. Run hourly through 07:00 inclusive and stop after eight occurrences. Before enabling it, check the project path, the first and last occurrence, and the standalone setting in Scheduled.

## Automation prompt

> In the local Osiris checkout, continue application planning from the current Markdown files. Read the root AGENTS.md and all six planning files in documentation/implementation. Inspect recent changes and the latest answers in DECISIONS.md and QUESTIONS.md. Follow NEXT.md and complete one ready planning task. If another run is still editing the planning files, skip this occurrence to avoid overlapping changes.
>
> Edit only planning Markdown. Preserve approved decisions, record open product questions with an answer field, and proceed with independent tasks. Check the work against the mockup, operating workflows, frontend README and affected slices. Add verification evidence to PROGRESS.md and update NEXT.md with a precise handoff. Leave implementation and test execution checkboxes pending until actual implementation and verification occur.
>
> If NEXT.md already marks planning complete, end the run. If it says Waiting for answers, check for newly recorded answers and end the run if there is no newly available work. After the final planning item, review the entire plan and record either completion or the specific decisions still needed.
