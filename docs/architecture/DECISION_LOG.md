# Architecture Decision Log

Record decisions here. Detailed ADRs live in `docs/architecture/adr/` (ADR-001..004 cover Phase 2). D-011..D-015 cover Phase 3.

| ID | Decision | Status | Reason / evidence |
|---|---|---|---|
| D-001 | Preserve existing starter services and contracts where practical | Accepted | Cockpit, simulator, control API and video plumbing unchanged and re-verified after every block (`git diff` empty on `VideoTile.tsx`, `whep.ts`, `CockpitPage.tsx`) |
| D-002 | Responsive web application, not native mobile apps | Accepted | Assignment permits browser experience; native apps are not required |
| D-003 | Use Playwright for black-box browser automation | Accepted | Supports multiple browser contexts, screenshots and traces — used by `qa/src/browser.js` (separate context per participant) |
| D-004 | Use deterministic oracles alongside LLM exploration | Accepted (design) | Prevents LLM-only subjective correctness decisions — oracles exercised manually in the Block 5 audit; agent runner still to be built |
| D-005 | Evaluate embedded SQLite for durable history | Superseded by D-007 | Node 20 Alpine lacks `node:sqlite`; native drivers need a build toolchain. SQLite remains the documented future option behind the store interface |
| D-006 | Define freshness thresholds centrally after measuring update cadence | Accepted | PRD requires consistent thresholds; arbitrary values risk incorrect states |
| D-007 | JSONL append-only event store for incident state | Accepted | ADR-001: zero new dependencies, restart-safe, ordered sequences, SQLite swappable later |
| D-008 | Anonymous session identity with client-generated credentials and requestId idempotency | Accepted | ADR-002: retry-safe create/join, hash-only server storage, server-generated participant IDs |
| D-009 | Opaque invitation tokens (`randomBytes(24)`→base64url, hash-only, 24 h TTL, owner-revocable) | Accepted | ADR-003: secure shareable invite without accounts; no rate limiting (risk register) |
| D-010 | Incident-scoped authorization on existing REST routes and `/` Socket.IO namespace | Accepted | ADR-004: 401/403 chain + handshake token validation; starter telemetry paths unchanged |
| D-011 | Evaluate freshness on the client from local socket receipt times | Accepted | `incident/freshness.ts`: no server-clock skew, truthful "last seen" per attribute; five states boundary-tested |
| D-012 | Materialise only annotations (`state.annotations`); chat/observations stay append-only | Accepted | Annotations need update/delete events; chat and observations are create+read only, so reads come from the event log with no derived state to keep consistent |
| D-013 | Image attachments stored inline as data URLs, server-validated (MIME allowlist, base64 shape, decoded ≤ 700 KB ×4) | Accepted | No external storage or new dependencies; the server is the authority and the JSON body limit was raised to 4 MB to carry a valid image |
| D-014 | One generic client feed (`useIncidentFeed` + `feed.ts` reducer) for chat, observations and annotations | Accepted | Single ordering/duplicate/gap-recovery path, one reducer to test; socket pushes, initial load and reconnect gap fetches all flow through it |
| D-015 | Video grid reuses `playWhep` with lifecycle tied to incident status; states from announce age + player state | Accepted | No new WebRTC code; `active` prop tears the peer connection down on unmount and on incident close, disabled streams never start a session |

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
