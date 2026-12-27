# Risk Register

| Risk | Impact | Mitigation / evidence required | Status |
|---|---|---|---|
| Starter behaviour changes during extension | Baseline regressions | Capture baseline tests and preserve existing contracts | Mitigated — 36 baseline tests still green; live telemetry/video/control-panel checks after Phase 2 |
| Incident access leaks across incidents | Severe privacy/security issue | Server-side REST and socket authorization; cross-incident tests | Mitigated — `auth.test.ts`, `incidents.test.ts`, live curl 403 |
| Stale telemetry appears live | Unsafe operational decisions | Per-field freshness model and time-controlled tests | Open |
| Video player exists but frames are frozen | False confidence in live view | Frame progression oracle, not player/URL presence | Open |
| Multi-user state diverges | Conflicting operational picture | Multi-context tests and server-authoritative events | Partially mitigated — roster/state is server-authoritative with socket broadcasts; multi-browser UI walkthrough still required in QA phase |
| Reconnect duplicates actions/events | Corrupt state/history | Idempotency keys, event IDs and deduplication tests | Mitigated — requestId + active-session dedup tests (create, join, concurrent retry, restart) |
| Event ordering is unreliable | Untrustworthy incident record | Server sequence and replay integrity tests | Mitigated — gapless-sequence, torn-line and gap-detection tests |
| SQLite native dependency incompatible with container | Build/runtime failure | Inspect runtime/base image and prototype before ADR-001 defers SQLite | Deferred by decision (ADR-001, JSONL store) |
| LLM tester creates false positives | Unreliable submission | Deterministic oracles, baseline calibration and evidence requirement | Open |
| QA agent learns active bug identity | Invalid blind testing | Separate injector controls from tester inputs and logs | Open |
| External map/video services unavailable | Demo failure | Document network dependency and prepare local fallback where possible | Open |
| Scope exceeds available time | Incomplete product/testing | Prioritise core workflows and phase gates | Open |
| Session credential lives in localStorage | XSS or shared-machine session theft for that incident | Hash-only server storage, owner can end (revokes all), invite TTL; document in limitations | Accepted for Phase 2 |
| JSONL appends are synchronous without fsync | Event loss on OS/power crash at the write boundary | Torn-final-line recovery on replay (tested); no fsync — `shortcut:` noted in `store.ts` | Accepted for Phase 2 |
| No rate limiting on incident endpoints | Credential/invite guessing at scale | 192-bit invite tokens, 256-bit credentials; rate limiting deferred out of scope | Accepted for Phase 2 (documented) |
| Control API remains unauthenticated | Anyone can fly drones / inject faults | Pre-existing starter property, unchanged; incident API is separately authorised | Accepted (documented limitation) |
