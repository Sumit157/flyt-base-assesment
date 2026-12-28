# Correctness Oracles

An oracle defines how the QA system knows behaviour is correct. **All oracles below are
implemented in `qa/src/oracles.js` (pure functions: input → `{id, status, expected, actual,
evidence}`) and executed by the QA runner** (`qa/src/scenarios.js` over REST + Socket.IO,
`qa/src/browser.js` over Playwright). Verdicts come from these functions only — an agent's
opinion never decides pass/fail.

| Oracle ID | What it verifies | How it is executed | Status |
|---|---|---|---|
| O1-lifecycle | Create/join/leave/end transitions; closed incidents are read-only | REST: create → join → end → write attempts must 403/409 | Executed every run |
| O2-presence | Join/leave events reach the other participant's socket | Two sockets in one incident; assert presence events | Executed |
| O2b-join-presence | A joining participant is announced online to others | Socket joins via REST+socket; other session must receive `presence` | Executed (bug toggle target) |
| O3-freshness-live | Live telemetry stays within the live threshold | Sample battery/position updates over a window; age ≤ threshold | Executed |
| O4-telemetry-flow | Updates keep arriving for advertised drones | Count updates per drone over the window | Executed |
| O5-annotations | Roles, geometry, restricted areas, dedupe, isolation | REST: marker + restricted submissions incl. member role and duplicate requestId | Executed |
| O6-collab-delivery | Chat/observations reach every participant exactly once | Sender + receiver sockets; compare event ids | Executed |
| O6-wire-sequence | Wire sequence is monotonic and matches stored order | Compare published `sequence` against history sequence | Executed |
| O7-image-validation | Oversized/invalid image attachments are rejected | REST: payload over `IMAGE_LIMITS` must 413 | Executed |
| O8-video-availability | Availability announcements match the running stream | Start/stop via `/api/control/video`, read retained `video` topic, probe WHEP | Executed |
| O9-reconnect-recovery | Gap fetch (`?after=`) recovers every missed event | Disconnect, post while offline, reconnect, compare ids | Executed |
| O10-cross-incident-isolation | No traffic or readable/writable path crosses incidents | Foreign socket must receive 0 events; foreign REST must 403 | Executed |
| O11-frame-progression | A playing video tile actually advances frames | Playwright: sample `video.currentTime` twice ≥2.5 s apart on a live WHEP tile | Executed (browser) |
| O12-rendered-coordinates | The rendered map entity sits at the submitted lon/lat | Playwright: create annotation via API with fixture coordinates, read entity position back out of `window.__mapViewer` | Executed (browser) |
| O13-environment-self-report | Environment faults are reported as environment, not health | Inject `sim-offline`: `/api/health` must say `simulator: disconnected`, telemetry stops, health recovers | Executed |
| UI1-create-join | Owner creates + invites from the UI; joiner joins from the link | Playwright, separate context per participant | Executed (browser) |
| UI2-presence | Both rosters list both participants; joiner shows an online dot | Playwright presence-dot counts | Executed (browser) |
| UI3-chat-cross-browser | A message typed in one browser appears in both | Playwright: send from guest, assert in both contexts | Executed (browser) |

Defined but intentionally not executed: `O1b/O2b-ui/O3b/O6b-ui` legacy UI verdict helpers
(superseded by UI1–UI3 above), and performance/responsive-UI oracles (see limitations —
not part of this evaluation's scope).

## Freshness model (implemented — `frontend/src/incident/freshness.ts`)
The product exposes exactly these states:
- `Live`: updates are arriving within the agreed live threshold (≤ 2× nominal interval, or the player is rendering for video).
- `Delayed`: updates are arriving but exceed the live threshold (≤ 10 s).
- `Stale`: no recent update (≤ 60 s); last known value remains visible and is marked old.
- `Disconnected`: source or viewer connection is lost (socket down, or > 60 s silent).
- `Unavailable`: source never existed, was removed or does not provide the field.

Thresholds are defined once in `FRESHNESS_THRESHOLDS` (`protocol/src/index.ts`) and tested at
just below, exactly at and just above each boundary. Freshness is tracked per attribute.

## Oracle quality rules
- Independent input source: expected coordinates/time/event are never read from the same UI value being tested (O12 compares an API-submitted fixture coordinate against the rendered entity; O11 samples the media element directly).
- Deterministic setup: control timestamps, fixtures and fault duration.
- Explainable verdict: every result carries expected, actual and evidence (screenshots for browser oracles).
- Avoid pixel-only assertions for semantic behaviour.
