# OpenCode Prompt — Phase [N]: [Name]

Read `MASTER_PROMPT.md`, `current_state.md`, `docs/planning/PHASE_PLAN.md` and `docs/planning/WORKFLOW_AND_GATES.md`.

## Step 1 — Plan and approval
Do not edit files yet. Inspect current code and tests relevant to this phase. Present:
- Objective and scope.
- Explicit exclusions.
- Requirements covered (IDs).
- Proposed implementation sequence.
- Exact files/modules likely to change.
- Data/API/socket contract changes.
- Dependencies or infrastructure changes (if any).
- Security and migration risks.
- Acceptance tests and manual checks.
- Rollback approach.

Ask the user to approve this plan. Wait.

## Step 2 — Implement only after approval
Implement the approved scope in small steps. Add or update tests with each behaviour. Do not start another phase.

## Step 3 — Verify
Run targeted tests and relevant regression. Report exact commands and results. Inspect the diff and check for secrets/unrelated files.

## Step 4 — Documentation and handover
Update:
- `docs/PRD_TRACEABILITY.md`
- Relevant architecture/QA documents
- `current_state.md`
- Decision log/ADR if needed

Present the phase completion report using the required format in `MASTER_PROMPT.md`.

End with:
**“Phase [N] is complete. Do you approve moving to Phase [N+1]?”**

Wait for explicit approval.
