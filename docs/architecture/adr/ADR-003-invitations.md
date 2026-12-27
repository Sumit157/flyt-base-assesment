# ADR-003 — Opaque invitation tokens

- **Status:** Accepted (approved in Phase 2 plan, 2026-12-27)
- **Date:** 2026-12-27
- **Approver:** Project owner

## Context

FR-1.2 requires a secure shareable invitation: a participant joins with a link/code and no
account (FR-1.3). The raw token can be shown exactly once (hash-only storage), so a lost
create response must not leak or resurrect secrets.

## Decision

- **Generation:** `crypto.randomBytes(24)` → `base64url` (192-bit, opaque — no decodable payload).
- **Storage:** only `sha256(token)` inside the `invite.created` event payload, scoped to
  `{inviteId, incidentId, role}`. The raw token is returned **only** in the create response.
- **Transport:** deep link `/join/<token>` (or paste-code at the lobby).
- **Expiry:** `expiresAt = createdAt + 24 h` (`INVITE_TTL_SECONDS` env-overridable);
  expired → join rejected with `invite_expired`.
- **Revocation:** owner `DELETE /api/incidents/:id/invites/:inviteId` appends
  `invite.revoked`; listing shows revoked entries with `revokedAt` so owners see history.
- **Incident end invalidates all invites** derivably (closed ⇒ unusable) — no per-invite
  events needed at closure.
- **Reusable** until expiry/revocation (shareable-link design; `maxUses` not needed).
- **Validation is server-side only:** hash lookup → scope → not revoked → not expired →
  incident open, before any join is accepted.
- **No reissue mechanism (simplification approved 2026-12-27):** invite creation is
  deliberately non-idempotent — a lost `POST /invites` response is retried by the owner and
  simply creates another invite; the orphan is hash-only, its raw was never delivered,
  it expires in 24 h and is owner-revocable. Duplicate live invites are cosmetically
  untidy, never a security or assessment issue (L1-003 tests invalid invites, not
  idempotent creation).
- **No rate limiting** (assessment decision) — brute force is unmitigated beyond 192-bit
  entropy; risk-register entry for future production hardening.

## Alternatives considered

- **Structured/decodable tokens:** rejected — opaque tokens reveal nothing to tamper with.
- **Persisting raws for re-delivery:** rejected — violates hash-only storage.
- **Atomic `invite.reissued` event (Amendment 2):** rejected in simplification review —
  the reissue problem existed only because creation embedded the first invite raw;
  creating the incident without an embedded invite removes the problem entirely.
- **Rate limiting / per-token failure counters:** excluded by assessment decision.

## Consequences and trade-offs

- Owner may accumulate duplicate invites after retries — all listed, all individually revocable.
- A crash before any reissue is impossible (no reissue); a lost create response leaves an
  active invite whose raw was never delivered — harmless, TTL-bounded.

## Security / reliability implications

- Listing endpoint returns metadata only `{id, role, expiresAt, revokedAt?, createdAt}` —
  never hashes or tokens; error bodies contain error codes only; tests assert tokens never
  appear in responses, error bodies or logs.
- `incident.ended` revokes everything at once by derivation.

## Verification plan

Tests 2 (join via link and pasted code, role propagation), 5 (format, hash-only, raw-once,
expiry boundary, owner revocation, ended→rejected, no leaks), 6 (owner-only invite actions).
