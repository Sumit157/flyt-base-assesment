# Data Flow and Event Model

## Existing flow to verify
1. Simulator advances drone/dock state.
2. Simulator publishes telemetry through the shared protocol.
3. Backend receives and retains/forwards telemetry.
4. Socket.IO distributes updates to browser clients.
5. Frontend state store applies updates.
6. Cockpit renders telemetry, tracks, map markers and video.

## As-built incident-scoped flow (Phase 2–3, implemented)
1. Owner creates an incident (`POST /api/incidents`); backend appends `incident.created`.
2. Owner creates an invite (`POST …/invites` → `incident.invite_created`); joiner exchanges
   the code at `POST /api/incidents/join` → `participant.joined` + an opaque session credential.
3. Frontend opens Socket.IO with `incident_token`; a valid handshake joins room
   `incident:{id}`; invalid/expired tokens get `connect_error`.
4. Writes (`POST/PATCH/DELETE` on messages, observations, annotations, invites, leave, end)
   require an active membership and an open incident; `requestId` makes retries idempotent.
5. Every accepted write appends one JSONL line with a server `sequence` and `occurredAt`,
   then broadcasts `message:changed` / `observation:changed` / `annotation:changed` /
   `incident:state` to that room only.
6. Clients read history with `GET …?after=<seq>` and refill any gap after reconnect
   (`useIncidentFeed`/`useAnnotations` → `feed.ts` reducer, which ignores replayed sequences).
7. Telemetry still flows starter-style: simulator → backend retain/fan-out → any subscriber;
   freshness is evaluated on the client from local receipt times.
8. Ending the incident revokes every session and invite (`incident.ended`) and freezes the JSONL record.

## Event envelope (implemented contract — `IncidentEvent` in `protocol/src/index.ts`)
```ts
type IncidentEvent<T> = {
  incidentId: string;
  sequence: number;
  eventId: string;
  type: string;
  occurredAt: string;
  receivedAt: string;
  actorId?: string;
  payload: T;
};
```

## Integrity rules
- `sequence` is assigned by the server and monotonically increases per incident.
- `eventId` is unique and supports deduplication.
- Client clocks are informational only; server time is authoritative for ordering.
- Retries must not create duplicate user actions.
- Do not silently reorder events during replay.
- Closed incident records cannot be changed through normal application APIs.

## Telemetry rules
- Preserve raw flexible fields where feasible.
- Store source update time and backend receive time separately.
- Evaluate freshness per field/source, not only with one global drone flag.
- Missing fields are `Unavailable`, not zero.
- Connection loss is `Disconnected`; elapsed update age can become `Delayed` or `Stale`.
- Thresholds are justified against simulator cadence and documented centrally in
  `FRESHNESS_THRESHOLDS` (`protocol/src/index.ts`, decision D4/D-006): Live ≤ 2× nominal
  interval, Delayed ≤ 10 s, Stale ≤ 60 s, then Disconnected; `unavailable` when a field was
  never received or the stream is off.
