# FlytBase Live Incident Response

Project documentation and agent operating instructions for the FlytBase SWE + QA assignment.

## Start here
1. Read `MASTER_PROMPT.md` before asking a coding agent to work.
2. Read `current_state.md` at the start and end of every work session.
3. Follow `docs/planning/PHASE_PLAN.md` in order.
4. Use the phase prompt in `prompts/` for the active phase.
5. Stop at every phase gate and wait for the user's explicit approval.

## Documentation map
- `MASTER_PROMPT.md` — non-negotiable project and agent rules.
- `current_state.md` — authoritative snapshot of progress and next action.
- `docs/PROJECT_CHARTER.md` — scope, goals, constraints and success criteria.
- `docs/PRD_TRACEABILITY.md` — assignment/PRD requirements mapped to implementation and tests.
- `docs/architecture/` — architecture, data flow, security and decisions.
- `docs/planning/` — phases, workflow, acceptance criteria and risks.
- `docs/qa/` — testing architecture, oracles, scenarios and bug registry.
- `docs/submission/` — design document and demo preparation.
- `prompts/` — reusable OpenCode prompts.

## Repository integration
Place these files in the root of the cloned starter repository, preserving its existing files. Do not replace or overwrite `AGENTS.md`, `CLAUDE.md`, `README.md`, package files, Docker files or source code. Merge documentation carefully if a target filename already exists.
