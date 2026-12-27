# Current State

> This is the authoritative handover file. Update it at the end of every approved phase. Never mark work complete without evidence.

## Project
FlytBase Live Incident Response + independent agentic QA assignment.

## Environment
- OS: Windows 11
- Editor: VS Code
- Primary coding agent: OpenCode
- Docker: installed
- Repository: `https://github.com/FlytBaseAILabs/flytbase-ahc-swe-qa-hackathon`
- Local clone: completed by user
- Local deployment: manually started by user and working
- Current branch / commit: **Not yet recorded**
- Node/npm versions: **Not yet recorded**
- Docker Compose service/container status: **Not yet recorded**

## Verified baseline (user-reported and screenshot-supported, 27 Dec 2026)
- [x] Cockpit opens at `http://localhost:4010`.
- [x] Control panel opens at `http://localhost:4000/dashboard`.
- [x] Backend health endpoint `http://localhost:4000/api/health` returns `status: ok`, simulator connected and video up.
- [x] Socket connection displays connected.
- [x] Four drones and docks appear on the map.
- [x] Drone telemetry is visible.
- [x] Video playback works.
- [x] User manually tested all four drones: take-off works and landing returns each drone to its dock.
- [x] User has not yet started OpenCode.
- [ ] Git working tree baseline recorded.
- [ ] Docker Compose service list captured.
- [ ] OpenCode Phase 1 audit completed.
- [ ] Audit reviewed and accepted by user.

## Phase
**Phase 1 — Repository and baseline audit**

Status: Ready to start. No OpenCode audit has been run yet.

## Last confirmed working behaviour
The starter cockpit, control panel, simulator, Socket.IO connection, telemetry and video work locally. All four drones successfully take off and land on their docks.

## Known starter-kit boundaries
The starter kit provides the cockpit/map, simulated drones and docks, live telemetry, looping video, control panel and environmental fault controls. It does not provide the complete incident product: incidents, participants, invitation-based access, collaboration, annotations, durable incident history, late-joiner briefing or the independent QA system.

These are initial known boundaries from the supplied assignment materials and prior repository inspection. Phase 1 must verify them against the checked-out code.

## Decisions already proposed (not yet implementation-approved)
- Preserve the existing frontend/backend/simulator/protocol/video architecture where possible.
- Build a responsive browser-based application.
- Evaluate embedded SQLite for durable incident history; do not add it until runtime compatibility and a migration/testing strategy are checked and the user approves an ADR.
- Use Playwright for black-box browser workflows.
- Use deterministic correctness oracles plus LLM-assisted exploration/diagnostics.
- Keep the QA agent blind to which injected defect is active.
- Proposed freshness thresholds are not final. Define and document them after examining update cadence and PRD needs.

## Current next action
1. User starts OpenCode from the repository root.
2. OpenCode reads `MASTER_PROMPT.md`, `current_state.md`, and `prompts/PHASE_1_AUDIT.md`.
3. OpenCode performs inspection only. No file changes, installs or feature work.
4. User shares the report with ChatGPT for review.
5. Wait for explicit approval before Phase 2.

## Session log
| Date | Phase | Outcome |
|---|---|---|
| 2026-12-27 | Baseline | User cloned and manually verified starter app, including take-off and landing for all four drones. |
