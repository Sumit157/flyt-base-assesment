# PRD and Assignment Traceability

This is a living map from requirement to implementation and evidence. Update status only after verification.

Status values: `Not started`, `In progress`, `Implemented`, `Verified`, `Deferred (documented)`.

Evidence references (27 Dec 2026): `npm test` = **117/117** (backend 67, simulator 13, frontend 35, protocol 2); `npm run typecheck` = exit 0; live API/socket audit scripts (Block 2: 16/16, Blocks 3–4: 34/34, Block 5: 11/11) run against the Docker stack.

| ID | Requirement | Planned implementation area | Verification evidence | Status |
|---|---|---|---|---|
| FR-1.1 | Owner starts an incident | `POST /api/incidents`, LobbyPage create form | Backend tests (creation, idempotency) + live create checks | Verified |
| FR-1.2 | Secure shareable invite | 192-bit invite tokens, TTL, owner revoke, JoinPage deep link | Token entropy/expiry/revocation tests + live join checks | Verified |
| FR-1.3 | Join without complex onboarding | Join-by-code/name at `/join/:token`, no accounts | Join tests + live join checks | Verified |
| FR-1.4 | Participant list and presence | Incident room roster, live `incident:state` broadcasts, `incident:presence` (online/offline per socket) | Roster/presence tests + live socket checks; leaving via REST drops presence immediately. **Participant location deferred with FR-2.2** | Implemented |
| FR-1.5 | Owner ends incident and live access stops | `end` + socket `incident:ended` + global session revocation | Closure tests + live checks (401s after `incident.ended`) | Verified |
| FR-1.6 | Access limited to one incident | Incident-scoped 401/403 chain on REST + socket handshake | Cross-incident tests (`auth.test.ts`, `communication.test.ts`, `annotations.test.ts`) + live 403/room-isolation checks | Verified |
| FR-2.1 | Incident status and duration | IncidentPage header: status pill, opened/ended times | Service state tests + API/UI state consistency; no browser screenshot yet (QA phase) | Implemented |
| FR-2.2 | Participant location updates | Presence events only; no GPS/position tracking | **Deferred (documented)** — out of scope for this delivery (Phase 3 scope: presence, not location) | Deferred (documented) |
| FR-2.3 | Drone location and what it sees | Existing simulator/map (Cesium markers) + Block 4 multi-drone video grid | Live checks: telemetry → map, `video` announce payloads, WHEP endpoint reachable | Implemented |
| FR-2.4 | Incident location and changes | `location` field on create, shown in incident header | Create/API tests; free-text location only, map placement of the incident itself not implemented (simplification) | Implemented |
| FR-3.1 | Common simulator interface | Existing `protocol/` contract + backend adapter (unchanged) | Simulator unit tests (13) + live health `simulator: connected` | Verified |
| FR-3.2 | Drone state, telemetry, position, video, warnings and freshness | Cockpit telemetry panel (starter) + Block 1 freshness model + Block 4 video states | `freshness.test.ts`, `videoFreshness.test.ts`, `telemetry.store.test.ts` + live telemetry/video checks. Frame-progression oracle deferred to QA phase | Implemented |
| FR-3.3 | Flexible telemetry fields | Store keeps the last payload per `deviceId/attribute`; panel renders known fields | Store tests cover retention; **no dedicated unknown-field compatibility test** (panel ignores fields it does not know rather than crashing) | In progress |
| FR-4 | Sharing, pointing, communication | Chat (2 000 chars), observations with ≤4 validated images (700 KB each), map markers + circular restricted areas | `communication.test.ts` (12), `annotations.test.ts`, live 34/34 checks incl. image rejection matrix and cross-incident isolation | Verified |
| FR-5 | History, late joining and review | Append-only JSONL per incident, `?after=<seq>` gap recovery, late join loads full feed | Store tests (sequence/gap/torn line), `feed.test.ts`, live gap-recovery checks. **Read-only review after closure deferred** (sessions are revoked at `incident.ended`) | Implemented |
| NFR-8.1 | Five explicit freshness states | `incident/freshness.ts` + `videoFreshness.ts`, shared thresholds | `freshness.test.ts` + `videoFreshness.test.ts` boundary tests (all five states) | Verified |
| NFR-8.2 | Modern browsers and usable mobile layout | Responsive CSS (`@media (max-width: 800px)`) in starter styles | CSS breakpoint present; **no browser/viewport verification yet** (QA phase) | In progress |
| NFR-8.3 | Slow/unstable networks and recovery | Socket reconnect, ref-counted subscribe, `?after=` gap fetch on every `connected` status | Live checks: peer socket down → message still delivered live, gap fetch returns exactly the missed event | Verified |
| NFR-8.4 | Incident-scoped access and closure revocation | `backend/src/incident/auth.ts` + handshake token validation | Cross-incident and post-closure tests + live socket checks | Verified |
| NFR-8.5 | Ordered timestamps and immutable closed record | Append-only JSONL with gapless sequences, closed-incident write guard | Store tests: sequence/gap/torn-line/closed guard + restart test | Verified |
| QA-1 | Level 1: UI and end-to-end | Playwright browser suite | Screenshots, traces and reports | Not started |
| QA-2 | Level 2: API/data/map/video/telemetry | API checks and independent oracles | Oracle result artefacts | Not started |
| QA-3 | Level 3: multi-user/state/network/performance | Multi-context and resilience suite | Reproducible run evidence | Not started |
| QA-4 | Healthy baseline passes | Baseline profile | Full clean run report | Not started |
| QA-5 | Detect injected bugs without knowing active bug | Blind QA orchestration | Detection report with no bug identity input | Not started |

> QA-1..QA-5 belong to the **independent QA agent**, which is **implemented** in `qa/`
> (scenario runner, Playwright executor, oracles, exploratory/diagnostic agents, reporter)
> and evaluated against healthy, injected-bug and recovery runs — results in
> `qa/evidence/report.md`.

## Traceability rules
- Add a requirement ID to every major feature and test scenario.
- A feature is not `Verified` because it compiles. Link a test result or manual evidence.
- If scope is simplified, record why, user impact and design-document wording.
- Do not delete a requirement row. Mark it deferred with rationale if not implemented.
