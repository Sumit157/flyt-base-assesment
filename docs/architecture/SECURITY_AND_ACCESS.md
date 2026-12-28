# Security and Incident Access

## Security objectives
- Invitations are hard to guess and scoped to one incident.
- Joining an incident grants no access to other incidents.
- Ending an incident revokes live access.
- Server enforces permissions for REST and Socket.IO.
- Secrets and invitation tokens are not written to logs.

## As-built controls (Phase 2–3, verified by tests)
- **Invitations:** `randomBytes(24)` → base64url, stored **hash-only**, 24 h TTL, owner
  revoke; the raw code is returned exactly once (ADR-003). No rate limiting (documented risk).
- **Sessions:** client-generated 256-bit credential; server stores SHA-256 only; the
  credential lives in `localStorage` and is sent as `Authorization: Bearer` on REST and as
  `incident_token` in the socket handshake (ADR-002).
- **Identity:** session identity (display name chosen by the joiner), not verified identity;
  participant IDs are server-generated; a client can never address another participant's ID/role.
- **Authorization chain:** every `/api/incidents/*` route runs `authenticate` (401 for
  missing/unknown/departed sessions) then `requireOpen` (403 `incident_closed`) and any
  role check (restricted areas: owner/operator only; annotation edit: author or owner).
- **Socket scope:** a valid handshake joins only `incident:{id}`; broadcasts go to that room
  only. Cross-incident reads are 403, cross-incident broadcasts never arrive (tested in
  `auth.test.ts`, `communication.test.ts`, `annotations.test.ts` and live checks).
- **Closure:** `end` revokes every session and invite in the incident and emits
  `incident:ended`; subsequent REST reads and writes return 401.
- **Secrets:** tokens/credentials are never logged; `data/` (incident JSONL) is git-ignored.
- **Out of scope (documented):** the starter `/api/control/*` API is unauthenticated, there is
  no rate limiting, and telemetry topics are not authorisation-restricted (D2/D-010).

## Known simplifications
- Session identity is not real-world identity; there is no password or MFA.
- Departed/closed revocation applies to sessions, not to a departed participant's open
  socket — a socket that already joined the room keeps receiving broadcasts until it
  disconnects (ADR-004 limitation, tested and documented).
- Closed incidents are not readable after revocation; read-only history review is deferred
  (documented in the design document).

## Authorization checks (all implemented)
- Check incident status and membership on every protected API operation (`authenticate` →
  `requireOpen` → role check).
- Authorize Socket.IO room join on the server (handshake token → room only).
- Re-check or revoke socket membership when an incident ends (`incident.ended`, sessions revoked).
- Reject cross-incident reads, writes and subscriptions (403 / never broadcast).
- Never trust a client-supplied incident ID or participant ID without membership validation.

## Security tests (green in `npm test`)
- Invalid/expired/revoked invitation rejected; invite for incident A cannot access incident B.
- Only the owner can end an incident; non-owner `end` → 403.
- Closed incident rejects live reads and writes (`incident_closed` / 401 after revocation).
- Departed participant cannot continue reading or writing (401).
- Cross-incident chat/observation/annotation broadcasts never reach the wrong room.
- Tokens do not appear in logs or evidence artefacts (verification scripts live outside the repo).
