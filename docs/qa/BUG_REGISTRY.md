# Injected Bug Registry

> **STATUS: all ten product-bug toggles implemented and evaluated (28 Dec 2026).** This
> registry is **private during blind runs**: it is never passed to the scenario runner,
> browser executor, exploratory agent or diagnostic agent, and no route, log line, env var
> or UI element exposes which toggle is active. Only `qa/src/orchestrator.js` /
> `run-matrix.js` read the bug ids, through `POST /api/control/bug`.
>
> This is unrelated to the **environmental** fault surface (`POST /api/control/fault`:
> socket-kick/refuse/delay/drop, sim-offline, video-freeze/stutter/degrade/flicker), which
> the QA system treats as environment, not product defect (oracle O13).

Bugs are realistic, independently switchable and reversible. Every toggle defaults **OFF**
(in-memory; a backend restart clears it), and the orchestrator clears all toggles after
each run, so the shipped product behaves exactly as before with none active.

| Bug ID (toggle) | Defect | User impact | Observable evidence (private) | QA oracle that catches it | Status |
|---|---|---|---|---|---|
| `presence-on-join` | A participant who joins never gets a presence announcement to others | Roster shows the new participant offline; team thinks nobody joined | Join via REST+socket; other participant's roster has no `online` event | O2b-join-presence, UI2-presence | Injected + detected |
| `chat-to-sender-only` | Collaboration events are delivered only to their author's socket | Recipient never sees the message; sender sees it (so the UI looks fine to them) | Guest sends; owner's `.chat-text` never shows the marker; O6 delivery check fails | O6-collab-delivery, UI3-chat-cross-browser | Injected + detected |
| `collab-cross-incident` | Collaboration events are broadcast to the whole namespace instead of the incident room | Cross-incident information leak | Participant in incident B receives incident A's message/observation | O10-cross-incident-isolation | Injected + detected |
| `live-seq-regression` | Wire sequence is one behind the stored sequence | Client drops live events as out-of-order; gaps appear in the feed | Published `sequence` < previously seen; O6 wire-sequence fails | O6-wire-sequence, UI3-chat-cross-browser | Injected + detected |
| `gap-loses-latest` | `?after=` gap fetch omits the newest event but reports caught up | Reconnecting client silently loses the latest message/annotation | After reconnect, last event id absent from the gap response | O9-reconnect-recovery | Injected + detected |
| `closed-writable` | Closed incidents still accept collaboration writes | Historical record can be altered after closure | POST message/observation/annotation to a closed incident returns 200 and persists | O1-lifecycle, UI3-chat-cross-browser | Injected + detected |
| `restricted-any-role` | Any member may create restricted areas | Permission model broken; members override owner-only zones | Member creates annotation with `radiusM` in the restricted band → accepted | O5-annotations | Injected + detected |
| `image-size-unchecked` | Decoded image size limit is not enforced | Oversized attachment accepted; storage/UI strain | Payload over `IMAGE_LIMITS` accepted with 2xx instead of 413 | O7-image-validation, UI3-chat-cross-browser | Injected + detected |
| `video-says-off` | Running streams are announced as disabled | Operator sees "no video" while the stream plays | `/api/devices` (or video topic) says off while MediaMTX serves the stream | O8-video-availability | Injected + detected |
| `battery-drop` | Battery telemetry is silently discarded while the system is healthy | Dashboard battery goes dark/stale with no honest health signal | Battery updates stop; freshness degrades; health still reports healthy | O3-freshness-live, O4-telemetry-flow, O13-environment-self-report | Injected + detected |

## Injection rules (as implemented)
- One switch per bug, `backend/src/control/bugs.ts` (`BugController`), exposed only via `POST|GET|DELETE /api/control/bug` — not linked from the control panel dashboard.
- Default state OFF; `DELETE /api/control/bug` clears everything (used after every run = the C recovery path).
- Each bug validated with a known-good baseline run, a bug-enabled blind run and a bug-disabled recovery run (`qa/evidence/report.md`).
- The tester never receives the active bug identity (see `QA_ARCHITECTURE.md` → Information boundary).
- No destructive, unsafe or externally visible behaviour; no product/simulator state is damaged (product suite: 117/117 with all toggles OFF).
