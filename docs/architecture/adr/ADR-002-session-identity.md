# ADR-002 — Anonymous session identity with client-generated credentials

- **Status:** Accepted (approved in Phase 2 plan, 2026-12-27)
- **Date:** 2026-12-27
- **Approver:** Project owner

## Context

The assessment requires join-without-onboarding (FR-1.3), participant rosters (FR-1.4) and
server-side authorization (NFR-8.4), with no auth provider in scope. A server-generated
session token cannot be re-delivered after only its hash is stored: a lost response would
either lock the client out or duplicate the participant on retry. Double-click/retry on
create or join must not duplicate incidents or participants (BUG-001 class).

## Decision

**Anonymous session-based identity — these are session identities, not verified accounts
(UI and design docs state this explicitly).**

- The **client mints the session credential before the request**: 32 bytes from
  `crypto.getRandomValues()` → base64url (256-bit). The server computes
  `sha256(credential)` immediately and **stores only the hash** inside the event payload;
  the raw value is never persisted or logged.
- The **server generates `participantId`** (`crypto.randomUUID()`) — clients can never
  choose or alter an identity. A credential maps only to the participant created for that
  request, so changing it cannot impersonate another participant (mismatch → 401/409).
- Roles: `owner | operator | participant | reviewer`. The incident creator is `owner`;
  invites carry a role. Phase 2 enforces **owner-only** actions (end incident, manage
  invites); `operator`/`reviewer` are stored and reserved for later phases.
- Credentials are stored client-side in `localStorage` scoped per incident
  (`incident-session:{incidentId}`), presented as `Authorization: Bearer …` on REST and
  `auth.incident_token` on the Socket.IO handshake.
- Session validity is **derived** from the event log: valid ⇔ `participant.joined` exists ∧
  no `participant.left` ∧ no `incident.ended` ∧ hash matches.

**Idempotency (two layers, no global creation index):**

- **L1 — `requestId`:** one uuid per logical form submission, reused on retry/double-click.
  The `requestId` is stored in `incident.created` / `participant.joined`, and the
  `requestId → outcome` index is **derived during replay**, so retries are idempotent even
  across backend restarts. Same requestId + different credential hash → `409 idempotency_conflict`.
- **L2 — one active session per `(incidentId, credentialHash)`:** a repeated join (e.g.
  double-click with a regenerated requestId but the same credential) returns the existing
  participant — no duplicate roster rows.
- Index checks are synchronous before any `await`; appends are synchronous, so concurrent
  duplicate requests serialise without a promise registry.

**Deliberately removed (simplification approved 2026-12-27):** a global creation-credential
index (Layer 0) — the frontend generates one stable `requestId` per form session, so a
same-credential/different-requestId retry cannot occur with our own client; the replayed
`requestId` index already covers restart safety. A hypothetical misbehaving client could
create two incidents with one credential; no assessment requirement depends on that case.

## Alternatives considered

- **Server-generated token (raw returned once):** rejected — lost response = permanent
  lockout or duplicate participant on retry (the defect this design fixes).
- **Global creation-credential index (Amendment 1, Layer 0):** rejected in simplification
  review — third index, extra 409 path, three tests, defends only against our own client bug.
- **Verified accounts / auth provider:** out of assessment scope.

## Consequences and trade-offs

- Standard SPA bearer trade-off: the raw credential sits in `localStorage` until leave/end
  (readable by XSS or physical access). Accepted for a localhost assessment: no sensitive
  data, revocable via leave/end, server-side hash-only storage. Documented in the design doc.
- Creating a second incident requires a fresh form credential — the Lobby form generates
  its credential once per form session and clears it only after success.
- Raw credential transients in memory during a request; never written to disk or logs.

## Security / reliability implications

- Raw never logged (existing middleware logs method+path only) and never returned again —
  asserted by tests (raw absent from `data/`, responses and captured logs).
- 409 on requestId/credential mismatch fails fast on broken clients.
- No rate limiting (assessment decision); token security rests on 256-bit entropy —
  recorded in the risk register as future production hardening.

## Verification plan

Tests 1–4, 6–8: creation/join flows, retry idempotency (incl. after restart), session
validation and 401s, hash-only storage assertion, owner-only enforcement, leave revocation.
