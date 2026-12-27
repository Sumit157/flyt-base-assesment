# Risk Register

| Risk | Impact | Mitigation / evidence required | Status |
|---|---|---|---|
| Starter behaviour changes during extension | Baseline regressions | Capture baseline tests and preserve existing contracts | Open |
| Incident access leaks across incidents | Severe privacy/security issue | Server-side REST and socket authorization; cross-incident tests | Open |
| Stale telemetry appears live | Unsafe operational decisions | Per-field freshness model and time-controlled tests | Open |
| Video player exists but frames are frozen | False confidence in live view | Frame progression oracle, not player/URL presence | Open |
| Multi-user state diverges | Conflicting operational picture | Multi-context tests and server-authoritative events | Open |
| Reconnect duplicates actions/events | Corrupt state/history | Idempotency keys, event IDs and deduplication tests | Open |
| Event ordering is unreliable | Untrustworthy incident record | Server sequence and replay integrity tests | Open |
| SQLite native dependency incompatible with container | Build/runtime failure | Inspect runtime/base image and prototype before ADR approval | Open |
| LLM tester creates false positives | Unreliable submission | Deterministic oracles, baseline calibration and evidence requirement | Open |
| QA agent learns active bug identity | Invalid blind testing | Separate injector controls from tester inputs and logs | Open |
| External map/video services unavailable | Demo failure | Document network dependency and prepare local fallback where possible | Open |
| Scope exceeds available time | Incomplete product/testing | Prioritise core workflows and phase gates | Open |
