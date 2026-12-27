# OpenCode Prompt — Phase 1 Repository Audit

Read `MASTER_PROMPT.md` and `current_state.md` first. Follow `docs/planning/WORKFLOW_AND_GATES.md`.

## Mode
Inspection only. Do not modify files, install dependencies, run migrations or implement features.

## Baseline
The user has manually verified:
- Cockpit at `http://localhost:4010`.
- Control panel at `http://localhost:4000/dashboard`.
- `/api/health` reports OK, simulator connected and video up.
- Four drones appear; socket, telemetry and video work.
- All four drones successfully take off and land on their docks.

## Inspect
Read `AGENTS.md`, `CLAUDE.md`, root README, `docs/reference.md`, package manifests, Docker Compose and source in frontend/backend/simulator/protocol/video.

## Report
1. Executive summary.
2. Exact architecture and service communication, with file paths.
3. Frontend entry points, components, state and map/video implementation.
4. Backend routes, socket namespaces/topics, retention and security.
5. Simulator state machine, telemetry cadence and fault controls.
6. Video pipeline and feasibility of a frame-progression oracle.
7. Existing test files, frameworks, commands and coverage.
8. Assignment/PRD gap analysis with requirement IDs.
9. Recommended target architecture and smallest viable implementation plan.
10. QA architecture, three-level coverage and independent correctness oracles.
11. Risks, unknowns and decisions needing owner approval.
12. Proposed Phase 2 scope and acceptance criteria.

Distinguish verified facts, assumptions and recommendations. Do not claim a test exists until you find it. Record exact commands and outputs where possible.

At the end run `git status --short` and confirm the audit left the working tree unchanged. Do not proceed to Phase 2. Present the report and ask the user to approve the next phase.
