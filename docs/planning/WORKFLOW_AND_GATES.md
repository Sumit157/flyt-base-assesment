# Development Workflow and Phase Gates

## Before each phase
The agent must:
1. Read `MASTER_PROMPT.md` and `current_state.md`.
2. Check branch, working tree and latest commit.
3. Re-read relevant source and existing tests.
4. State the objective and explicit exclusions.
5. List intended files/modules to change.
6. Describe API/data changes and migration/rollback implications.
7. List acceptance tests and manual verification.
8. Identify risks and unresolved decisions.
9. Ask the user to approve the plan.

No implementation before approval.

## During a phase
- Work in small coherent steps.
- Run targeted tests after each meaningful change.
- Keep a change log.
- Do not rewrite unrelated code.
- Do not hide or skip failing tests.
- Ask before adding dependencies, services, external accounts or paid APIs.
- If a test fails, investigate and report before broadening scope.

## At phase end
- Run targeted tests and relevant full regression.
- Inspect `git diff` and `git status`.
- Check for secrets, accidental generated files and unrelated changes.
- Update traceability and relevant docs.
- Update `current_state.md` with actual evidence and next action.
- Present a concise completion report.

## Mandatory approval question
End the report with this exact question, replacing N:
**“Phase N is complete. Do you approve moving to Phase N+1?”**

Wait. Do not interpret silence, a green test suite or a vague acknowledgement as approval.

## User approval vocabulary
Explicit approval includes: “Approved, proceed to Phase 2” or “Yes, start Phase 2.”
If the user requests revisions, remain in the current phase.
