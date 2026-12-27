# Data Flow and Event Model

## Existing flow to verify
1. Simulator advances drone/dock state.
2. Simulator publishes telemetry through the shared protocol.
3. Backend receives and retains/forwards telemetry.
4. Socket.IO distributes updates to browser clients.
5. Frontend state store applies updates.
6. Cockpit renders telemetry, tracks, map markers and video.

## Target incident-scoped flow
- Browser joins with an incident-scoped invitation.
- Backend validates invite and incident status.
- Backend creates participant session and joins the authorised Socket.IO room.
- Presence/location, chat, observations and annotations are accepted only for that incident.
- Simulator telemetry is associated with the incident's connected drone set.
- Backend timestamps accepted events and assigns an increasing sequence within the incident.
- Subscribers receive live events; history readers can request a bounded replay/catch-up.
- Closing an incident revokes live access and freezes its record.

## Event envelope proposal (not an existing contract)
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
- Final thresholds must be justified against simulator cadence and documented centrally.
