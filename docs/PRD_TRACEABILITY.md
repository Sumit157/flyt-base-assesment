# PRD and Assignment Traceability

This is a living map from requirement to implementation and evidence. Update status only after verification.

Status values: `Not started`, `In progress`, `Implemented`, `Verified`, `Deferred (documented)`.

| ID | Requirement | Planned implementation area | Verification evidence | Status |
|---|---|---|---|---|
| FR-1.1 | Owner starts an incident | `POST /api/incidents`, LobbyPage create form | Backend tests (creation, idempotency) + live curl create | Verified |
| FR-1.2 | Secure shareable invite | 192-bit invite tokens, TTL, owner revoke, JoinPage deep link | Token entropy/expiry/revocation tests + live curl | Verified |
| FR-1.3 | Join without complex onboarding | Join-by-code/name at `/join/:token`, no accounts | Join tests + live curl join | Verified |
| FR-1.4 | Participant list and presence | Incident room roster, live `incident:state` broadcasts | Roster/broadcast tests + live socket check (presence locations deferred with FR-2.2) | Implemented |
| FR-1.5 | Owner ends incident and live access stops | `end` + socket `incident:ended` + global session revocation | Closure tests + live curl (401s, `incident_closed`) | Verified |
| FR-1.6 | Access limited to one incident | Incident-scoped 401/403 chain on REST + socket handshake | Cross-incident tests + live curl 403 | Verified |
| FR-2.1 | Incident status and duration | IncidentPage header: status pill, opened/ended times | API/UI consistency covered by state tests; browser screenshot pending | Implemented |
| FR-2.2 | Participant location updates | Presence/location events + map | Coordinate oracle | Not started |
| FR-2.3 | Drone location and what it sees | Existing simulator/map/video integration | Telemetry-to-map and video checks | Not started |
| FR-2.4 | Incident location and changes | `location` field on create, shown in incident header (no map placement yet) | Create/API tests; map and location changes deferred | In progress |
| FR-3.1 | Common simulator interface | Existing protocol/backend adapter | Contract/integration test | Not started |
| FR-3.2 | Drone state, telemetry, position, video, warnings and freshness | Drone detail panel and freshness service | Independent freshness/video/telemetry oracles | Not started |
| FR-3.3 | Flexible telemetry fields | Schema-tolerant telemetry model/rendering | Unknown-field compatibility test | Not started |
| FR-4 | Sharing, pointing, communication | Chat, observations and map annotation features | Multi-user delivery and persistence tests | Not started |
| FR-5 | History, late joining and review | Event log, briefing and read-only timeline | Replay/order/late-join tests | Not started |
| NFR-8.1 | Five explicit freshness states | Shared freshness model and UI | Threshold-boundary tests | Not started |
| NFR-8.2 | Modern browsers and usable mobile layout | Responsive frontend | Viewport/browser checks | Not started |
| NFR-8.3 | Slow/unstable networks and recovery | Socket reconnect, buffering and resync | Network throttling/disconnect tests | Not started |
| NFR-8.4 | Incident-scoped access and closure revocation | `backend/src/incident/auth.ts` + handshake token validation | Cross-incident and post-closure tests + live curl/socket checks | Verified |
| NFR-8.5 | Ordered timestamps and immutable closed record | Append-only JSONL with gapless sequences, closed-incident write guard | Store tests: sequence/gap/torn-line/closed guard + restart test | Verified |
| QA-1 | Level 1: UI and end-to-end | Playwright browser suite | Screenshots, traces and reports | Not started |
| QA-2 | Level 2: API/data/map/video/telemetry | API checks and independent oracles | Oracle result artefacts | Not started |
| QA-3 | Level 3: multi-user/state/network/performance | Multi-context and resilience suite | Reproducible run evidence | Not started |
| QA-4 | Healthy baseline passes | Baseline profile | Full clean run report | Not started |
| QA-5 | Detect injected bugs without knowing active bug | Blind QA orchestration | Detection report with no bug identity input | Not started |

## Traceability rules
- Add a requirement ID to every major feature and test scenario.
- A feature is not `Verified` because it compiles. Link a test result or manual evidence.
- If scope is simplified, record why, user impact and design-document wording.
- Do not delete a requirement row. Mark it deferred with rationale if not implemented.
