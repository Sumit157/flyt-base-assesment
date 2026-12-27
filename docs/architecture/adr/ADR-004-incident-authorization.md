# ADR-004 — Incident-scoped REST and Socket.IO authorization

- **Status:** Accepted (approved in Phase 2 plan, 2026-12-27)
- **Date:** 2026-12-27
- **Approver:** Project owner

## Context

The starter has no authentication anywhere: the browser Socket.IO `/` namespace and all
REST routes are open, and telemetry topics are globally subscribable. FR-1.5 (end incident
stops live access), FR-1.6 (access limited to one incident) and NFR-8.4 (incident-scoped
server-side authorization) require an access boundary for incident data, while the existing
cockpit, telemetry, drone commands and reconnect logic must keep working unchanged.

## Decision

**REST** — all incident operations live under `/api/incidents` behind a middleware chain:

`resolveSession` (Bearer credential → sha256 → active-session lookup; missing/invalid/
revoked ⇒ **401 `unauthorized`**) → `requireMember` (participant must belong to the
incident ID **in the request path**; never trust the path alone ⇒ **403 `forbidden`**) →
`requireOpen` (writes on a closed incident ⇒ **403 `incident_closed`**, covering the race
window before sessions observe closure) → `requireOwner` (non-owner on owner-only routes
⇒ **403 `owner_required`**). Join authenticates via invite token, not session; joining a
closed incident ⇒ 403 `incident_closed`. Unknown incident ⇒ 404.

**Socket.IO** — the existing `/` namespace and the frontend's ref-counted reconnect logic
are preserved exactly:

- Handshake auth gains an optional `incident_token`. Present ⇒ validated
  (invalid/revoked ⇒ `next(new Error('unauthorized'))` — **revoked credentials are rejected
  on reconnect**); absent ⇒ exact starter behavior (cockpit telemetry unaffected).
- Only after successful validation: `socket.data = { participantId, incidentId }` and
  `socket.join('incident:{id}')`.
- Server → client events only in Phase 2: `incident:state {incident, participants}`
  (on join and every roster change) and `incident:ended` (closure). The frontend drops the
  stored session and reconnects tokenless when a handshake is rejected as unauthorized.
- **Closure revocation:** `incident.ended` committed → emit `incident:ended` to the room →
  remove every socket from the room → sessions and invites invalid by derivation.
- **Room membership is never authorization:** every future client→server incident event
  must re-validate participant ∧ membership ∧ incident status from `socket.data` before
  processing (Phase 2 has no client→server incident events; the pattern applies from Phase 3).

**Untouched:** `Subscribe`/`Unsubscribe`/`command`, retained topics, `/sim` namespace,
drone commands, simulator communication, telemetry fan-out, all existing `/api/*` routes.

**Known limitation (accepted):** `/api/control/*` and the dashboard remain unauthenticated
to preserve the working starter control surface — documented in the risk register and the
design doc, no unrelated authentication changes in Phase 2. Telemetry topics remain
globally subscribable until Phase 3; cross-incident isolation in Phase 2 covers incident
data (participants, invites, lifecycle, room events).

## Alternatives considered

- **Separate authenticated namespace:** rejected — would split the connection and force a
  second reconnect path, contradicting the preserve-the-starter requirement.
- **Room membership as authorization:** rejected — rooms are broadcast filters only; a bug
  joining the wrong room would otherwise grant access.
- **Auth on the starter control API now:** rejected — breaks the dashboard; assessment
  limitation instead.

## Consequences and trade-offs

- One connection carries both starter telemetry and incident events; incident auth is
  opt-in per connection via the handshake token.
- Cross-incident isolation for incident data is structural (path-membership checks +
  room binding), but telemetry isolation is not yet incident-scoped (Phase 3).
- Frontend `connect_error` handling grows one branch (drop incident session, reconnect
  tokenless) layered on top of — not replacing — the existing kick/retry logic.

## Verification plan

Tests 4 (401s), 6 (owner-only 403s), 8 (cross-incident REST 403/404), 9 (cross-incident
Socket.IO: token for A cannot enter room B; tokenless telemetry unaffected), 10 (closure:
sessions 401, store guard, 403 `incident_closed` race window, revoked-credential reconnect
rejected + client recovery), 12 (full regression of the 36 starter tests).
