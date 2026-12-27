# Current State

> This is the authoritative handover file. Update it at the end of every approved phase. Never mark work complete without evidence.

## Project
FlytBase Live Incident Response + independent agentic QA assignment.

## Environment
- OS: Windows 11
- Editor: VS Code
- Primary coding agent: OpenCode
- Docker: installed (server 29.9.3), stack running
- Repository: `https://github.com/FlytBaseAILabs/flytbase-ahc-swe-qa-hackathon`
- Local clone: completed by user
- Local deployment: Docker Compose (backend, simulator, frontend, video) on `localhost:4010` / `:4000`
- Current branch / commit: `main` @ **`fa8020f`** — Phase 2 implementation reviewed and accepted; committed locally, **not pushed**. Message: `feat(incident): Phase 2 incident foundation — JSONL event store, lifecycle/invites, scoped REST+socket auth, lobby/join/room UI` (parent `1b489b0`, "Updated Phase 1 with all docs").
- Node/npm versions: Node **v20.20.2** via fnm (installed this phase; `.node-version` pins it), npm from Node 20
- Docker Compose service/container status: backend, simulator, frontend, video all built and running with Phase 2 code (backend rebuilt after `docker compose restart backend` persistence check)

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
- [x] Git working tree baseline recorded (HEAD `1b489b0`).
- [x] Docker Compose service list captured.
- [x] OpenCode Phase 1 audit completed.
- [x] Audit reviewed and accepted by user.

## Phase
**Phase 2 — Domain model and incident foundation** — implementation complete, reviewed and accepted; committed locally as `fa8020f` (not pushed).

Status: Complete within the approved simplified plan. Delivered:

- **Protocol** (`protocol/src/index.ts`): incident domain types, event envelope + `IncidentEvent` union, REST DTOs, `INCIDENT_ERRORS`, `INCIDENT_SOCKET_EVENTS`.
- **Event store** (`backend/src/incident/store.ts`): append-only JSONL, one `data/incidents/{id}/events.jsonl`, gapless server sequences, replay-derived session/invite/request indexes, torn-final-line recovery, mid-file corruption and sequence-gap startup failures, closed-incident write guard. `EventStore` interface keeps a future SQLite swap behind one type (ADR-001).
- **Service** (`backend/src/incident/service.ts`): create/join/leave/end, invites (create/list/revoke, 24 h TTL, hash-only, owner-only), idempotency (stable `requestId` + one active session per credential), session resolution (401 unknown/revoked, 403 foreign incident), join addressed by token alone.
- **Auth + REST** (`backend/src/incident/auth.ts`, `router.ts`): 9 routes under `/api/incidents`, middleware chain, error mapping to the `{ error: code` contract.
- **Socket.IO** (`backend/src/socket/server.ts`): optional `incident_token` handshake (invalid/revoked → reject), room `incident:{id}`, `incident:state` initial snapshot + roster-change broadcasts, `incident:ended` + room teardown; telemetry paths untouched (ADR-004).
- **Frontend**: `/lobby` (create + paste-code), `/join/:token`, `/incident/:id` (roster, owner invites with copy-once link, leave, end, live socket state); per-incident credential in localStorage; cockpit at `/` links to the lobby; `socket-client.ts` gained `incident_token` auth, `listen()`, and no-retry on `unauthorized`.
- **Infra**: `docker-compose.yml` binds `./data:/app/data`; `.gitignore` ignores `data/`.
- **Tests**: 35 new Vitest tests in `backend/tests/` (`store`, `incidents`, `auth`, `persistence`) + `api.test.ts` temp-dir wiring.
- **Docs**: ADR-001..004, DECISION_LOG D-005 superseded + D-007..D-010, `docs/reference.md` (Incident API + socket + settings + where-to-add), `PRD_TRACEABILITY.md`, `RISK_REGISTER.md`, `SYSTEM_OVERVIEW.md` as-built, README Incidents section, AGENTS.md notes.

### Phase 2 evidence (27 Dec 2026)
- `npm run typecheck` — clean across protocol, backend, simulator, frontend.
- `npm test` — **71/71 pass** (backend 44, protocol 13, simulator 12, frontend 2). Baseline was 36/36; all baseline tests still green.
- Live API flow against the running Docker stack: create 201 → invite 201 (32-char code) → join 201 → both sessions read 200 → cross-incident 403 `forbidden` → non-owner end 403 `owner_required` → owner end 200 `closed` → all sessions 401 → late join 403 `incident_closed` → invite create after close 401.
- `docker compose restart backend`: incident, roster, invite metadata and both sessions intact afterwards (uptime reset confirmed restart).
- Socket handshake (live): valid credential → connected + initial `incident:state`; garbage → rejected `unauthorized`; no token → telemetry connection unaffected; `devices` subscription returns 8 devices.
- UI routes `/`, `/lobby`, `/join/:token`, `/incident/:id` serve the SPA; container serves the new `App.tsx`/`IncidentPage.tsx`/`socket-client.ts` sources; health `simulator: connected`, `video: up`.

## Last confirmed working behaviour
Starter cockpit (map, telemetry, video, control panel, faults) works as before. New: incident lobby/join/room flows verified at API and socket level; incident state persists across backend restarts via `data/incidents/*/events.jsonl`.

## Known Phase 2 limitations (documented, approved scope)
- Control API (`/api/control/*`) remains unauthenticated (starter property).
- No rate limiting on incident endpoints (out of scope).
- Session credential stored in localStorage; server keeps only SHA-256.
- JSONL appends are synchronous, no fsync (torn-line recovery covers the crash window; `shortcut:` comment in `store.ts`).
- Real two-browser UI walkthrough and screenshots not yet done (no Playwright in Phase 2) — covered by socket/REST tests; belongs to the QA phase.
- Excluded from Phase 2 per plan: chat, observations, annotations, presence/locations, incident drone lists, freshness states, history UI, late-join briefing, closed-review UI.

## Decisions already proposed (not yet implementation-approved)
- Phase 3 scope (collaboration: chat, observations, map annotations, presence) — **requires explicit user approval before starting.**

## Current next action
1. User reviews the Phase 2 diff, test results and this file.
2. User grants or denies permission to commit (suggested message in the Phase 2 report; no push without separate permission).
3. Plan Phase 3 explicitly before any further feature work.

## Session log
| Date | Phase | Outcome |
|---|---|---|
| 2026-12-27 | Baseline | User cloned and manually verified starter app, including take-off and landing for all four drones. |
| 2026-12-27 | Phase 1 | Repository audit delivered and accepted; ADRs/planning docs committed by user at `1b489b0`. |
| 2026-12-27 | Phase 2 | Incident foundation implemented and verified (71/71 tests, live API/socket checks, restart persistence). Uncommitted, awaiting review. |
