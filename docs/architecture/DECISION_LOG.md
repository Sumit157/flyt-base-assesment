# Architecture Decision Log

Record decisions here. Detailed ADRs live in `docs/architecture/adr/` (ADR-001..004 cover Phase 2).

| ID | Decision | Status | Reason / evidence |
|---|---|---|---|
| D-001 | Preserve existing starter services and contracts where practical | Proposed | Avoid destabilising working simulator, cockpit and video plumbing |
| D-002 | Responsive web application, not native mobile apps | Accepted | Assignment permits browser experience; native apps are not required |
| D-003 | Use Playwright for black-box browser automation | Proposed | Supports multiple browser contexts, screenshots and traces |
| D-004 | Use deterministic oracles alongside LLM exploration | Accepted | Prevents LLM-only subjective correctness decisions |
| D-005 | Evaluate embedded SQLite for durable history | Superseded by D-007 | Node 20 Alpine lacks `node:sqlite`; native drivers need a build toolchain. SQLite remains the documented future option behind the store interface |
| D-006 | Define freshness thresholds centrally after measuring update cadence | Accepted | PRD requires consistent thresholds; arbitrary values risk incorrect states |
| D-007 | JSONL append-only event store for incident state | Accepted | ADR-001: zero new dependencies, restart-safe, ordered sequences, SQLite swappable later |
| D-008 | Anonymous session identity with client-generated credentials and requestId idempotency | Accepted | ADR-002: retry-safe create/join, hash-only server storage, server-generated participant IDs |
| D-009 | Opaque invitation tokens (`randomBytes(24)`→base64url, hash-only, 24 h TTL, owner-revocable) | Accepted | ADR-003: secure shareable invite without accounts; no rate limiting (risk register) |
| D-010 | Incident-scoped authorization on existing REST routes and `/` Socket.IO namespace | Accepted | ADR-004: 401/403 chain + handshake token validation; starter telemetry paths unchanged |

## ADR template
For each material decision, create `ADR-NNN-short-title.md` with:
- Status: Proposed / Accepted / Superseded / Rejected
- Context
- Decision
- Alternatives considered
- Consequences and trade-offs
- Security/reliability implications
- Verification plan
- Date and approver
