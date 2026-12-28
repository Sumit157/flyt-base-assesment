# System Overview

## Existing starter architecture (confirmed against the local checkout)
- `frontend/`: React/Vite cockpit, device selection, telemetry, Cesium map and video view.
- `backend/`: Express API, Socket.IO server, simulator connection, control routes and fault controls.
- `simulator/`: deterministic simulated drone/dock world and telemetry.
- `protocol/`: shared topics, types, payloads and commands.
- `video/`: MediaMTX and sample video streams.
- Docker Compose: local orchestration.

All four services run in Docker (`docker compose up -d --build`); the frontend is served
by the Vite dev target on :4010 in dev mode and by nginx in the production-style image.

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

## Phase 3 as-built (Blocks 1–4, implemented and tested)
- **Block 1 — freshness and presence:** `frontend/src/incident/freshness.ts` evaluates
  Unavailable → Disconnected → Live/Delayed/Stale per attribute from local receipt times
  (`D-011`); `DroneFreshness.tsx` panel. Presence is socket-derived
  (`broadcastPresence` intersects live sockets with the roster minus `leftAt`).
- **Block 2 — annotations:** `Annotation`/`AnnotationKind` in `protocol`,
  `annotation.created|updated|deleted` events with a materialised `state.annotations`
  index, REST `GET/POST/PATCH/DELETE /api/incidents/:id/annotations` with role checks,
  Cesium marker + circle rendering (`CesiumMap.tsx`).
- **Block 3 — chat and observations:** `IncidentMessage`/`IncidentObservation`,
  `message.sent`/`observation.created` events, `GET/POST …/messages` and `…/observations`
  with `?after=<seq>` feeds, `sanitizeImages()` server-side validation
  (data-URL shape, MIME allowlist, decoded ≤ 700 KB), `express.json({limit:'4mb'})`,
  socket `message:changed` / `observation:changed`.
- **Block 4 — video grid:** `components/VideoGrid.tsx` overlays one `playWhep` tile per
  drone on the incident map (cockpit `VideoTile` untouched), states from
  `incident/videoFreshness.ts`; peer connections close on unmount and on incident close.
- **Shared client feed:** `incident/feed.ts` reducer + `useIncidentFeed.ts` —
  initial load → gap fetch → live pushes → `?after=` gap fetch on every reconnect.

## As-built logical architecture
```text
Browser clients
  ├── Cockpit at / (starter: map, telemetry, FPV video) — unchanged
  └── Incident workspace /lobby, /join/:token, /incident/:id (React)
      ├── Roster + presence, freshness panel
      ├── Shared map: markers, restricted circles, multi-drone video grid
      └── Chat / observations (images) panels
          │ HTTPS REST + Socket.IO
          ▼
Application backend (Express + Socket.IO)
  ├── Incident lifecycle and invite access      (incident/service.ts, auth.ts)
  ├── Event store: append-only JSONL + replay   (incident/store.ts, ADR-001)
  ├── Collaboration: annotations, chat, observations (incident/service.ts, router.ts)
  ├── Presence broadcast, incident rooms        (socket/server.ts)
  ├── Simulator adapter + retained telemetry    (socket fan-out, unchanged)
  ├── Control API: sim/video/faults             (control/, unchanged)
  └── Freshness thresholds in protocol          (FRESHNESS_THRESHOLDS)
       │                │
       ▼                ▼
JSONL under ./data     Existing simulator + MediaMTX/WHEP video
(bind-mounted, git-ignored)
          │
          ▼
Independent QA runner   — DESIGNED ONLY, NOT IMPLEMENTED (docs/qa/)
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

## Resolved architecture questions (Phase 1–3)
- Runtime: Node 20 Alpine images; `.node-version` pins local Node 20.20.2.
- Persistence: the starter backend had none; incident state is append-only JSONL (ADR-001).
- Socket design: incidents use room `incident:{id}` on the existing `/` namespace, with an
  optional `incident_token` validated at handshake (ADR-004). Telemetry topics unchanged.
- Video: WebRTC/WHEP via MediaMTX; the frame-progression oracle is deferred to the QA phase.
- SQLite: incompatible with the Node 20 Alpine base without a build toolchain (D-005/D-007).
- Multiple participant locations: not simulated — participant GPS/location tracking is
  out of scope (PRD FR-2.2 deferred); presence is socket-derived only.
