# System Overview

## Existing starter architecture (verify in Phase 1)
The starter kit is understood to contain:
- `frontend/`: React/Vite cockpit, device selection, telemetry, Cesium map and video view.
- `backend/`: Express API, Socket.IO server, simulator connection, control routes and fault controls.
- `simulator/`: deterministic simulated drone/dock world and telemetry.
- `protocol/`: shared topics, types, payloads and commands.
- `video/`: MediaMTX and sample video streams.
- Docker Compose: local orchestration.

Do not assume exact implementation details until confirmed against the local checkout.

## Phase 2 as-built (incident foundation)
- `backend/src/incident/`: `store.ts` (append-only JSONL event store + replay-derived
  indexes, `data/incidents/{id}/events.jsonl`), `service.ts` (lifecycle, invites,
  idempotency, session resolution), `auth.ts` (401/403 middleware), `router.ts`
  (`/api/incidents` routes). See ADR-001..004.
- `protocol/src/index.ts` gained the incident types, REST DTOs, error codes and the
  `incident:state` / `incident:ended` socket events (server → client only).
- Socket.IO: the existing `/` namespace validates an optional `incident_token` at the
  handshake and joins valid sessions to room `incident:{id}`; telemetry paths are
  unchanged and room membership is broadcast filtering only, never authorisation.
- Frontend: `/lobby`, `/join/:token`, `/incident/:id` pages plus a per-incident
  session helper (`frontend/src/incident/session.ts`); the cockpit stays at `/`.
- Persistence: JSONL only (ADR-001), bind-mounted as `./data` in Docker, git-ignored.

## Target logical architecture
```text
Browser clients
  ├── Incident workspace (React)
  ├── Map / participant presence / drone details
  ├── Chat / observations / annotations
  └── History / briefing
          │ HTTPS + Socket.IO
          ▼
Application backend
  ├── Incident lifecycle and invite access
  ├── Participant and presence service
  ├── Incident collaboration service
  ├── Drone/simulator adapter
  ├── Freshness evaluation
  ├── Event history and replay
  └── Authorization and validation
       │                │
       ▼                ▼
Embedded persistence   Existing simulator + video infrastructure
(technology TBD)       (preserve common interface)
          │
          ▼
Independent QA runner
  ├── Playwright user sessions
  ├── API probes
  ├── deterministic correctness oracles
  ├── exploratory/diagnostic agent
  └── evidence and report output
```

## Architectural principles
- Keep incident domain logic separate from simulator-specific details.
- Treat simulator telemetry as an external source behind an adapter.
- Scope all live subscriptions and data access to an incident.
- Use server-authoritative timestamps and event ordering.
- Keep event history append-only; closed incident review is read-only.
- Reuse existing Socket.IO and video paths unless audit evidence justifies change.
- Keep QA orchestration outside the product runtime so the tester can observe the product independently.

## Open architecture questions
Resolve in Phase 1 or a recorded ADR:
- Exact runtime and Docker base versions.
- Whether the backend already has persistence and what it retains.
- Socket topic design and whether incident rooms can be added cleanly.
- Video transport details and a reliable frame-progression oracle.
- Whether SQLite is compatible with the backend container/runtime and test setup.
- How to simulate multiple participant locations safely and repeatably.
