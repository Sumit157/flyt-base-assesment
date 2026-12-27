# Security and Incident Access

## Security objectives
- Invitations are hard to guess and scoped to one incident.
- Joining an incident grants no access to other incidents.
- Ending an incident revokes live access.
- Server enforces permissions for REST and Socket.IO.
- Secrets and invitation tokens are not written to logs.

## Invitation design to evaluate
- Generate cryptographically random opaque tokens.
- Store a hash of the token rather than the raw token.
- Scope token to one incident and intended permission/role.
- Support expiry and revocation if scope permits.
- Compare tokens safely and rate-limit repeated invalid attempts.
- Avoid exposing tokens in analytics, logs or error messages.

## Participant identity simplification
The assignment permits simple onboarding, such as name-only join. If used:
- Clearly label identity as a session identity, not verified real-world identity.
- Generate an opaque participant/session ID server-side.
- Do not let a client choose another participant's ID or role.
- Document the limitation in the design document.

## Authorization checks
- Check incident status and membership on every protected API operation.
- Authorize Socket.IO room join on the server.
- Re-check or revoke socket membership when an incident ends.
- Reject cross-incident reads, writes and subscriptions.
- Do not trust a client-supplied incident ID without membership validation.

## Security tests
- Invalid and expired invitation rejected.
- Invite for incident A cannot access incident B.
- Non-owner cannot end an incident unless explicitly authorised.
- Closed incident rejects live writes and subscriptions.
- Revoked participant cannot continue receiving live updates.
- Tokens do not appear in logs or evidence artefacts.
