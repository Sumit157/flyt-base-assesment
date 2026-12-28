# Demo Video Script — Maximum 10 Minutes

> **STATUS: script ready, recording pending.** Only narrate what runs in front of the camera.
> The **QA system exists** (`qa/`) — section 8 is a real blind detection run: baseline →
> the orchestrator injects one bug → the suite fails with evidence → the orchestrator clears it →
> a healthy recovery round passes. Pre-record this sequence because each browser-backed round takes roughly 60–110 seconds. **Never claim a QA run
> that did not happen; point at `qa/evidence/report.md` for the full matrix.**

Use your own voice. Demonstrate the actual running build (`docker compose up -d --build`). The QA section must use a genuine pre-recorded run and its unmodified evidence because a complete baseline, injected-bug and recovery sequence can exceed the available slot.

| # | Time | What to show | What to say / prove |
|---|---|---|---|
| 1 | 0:00–0:25 | **Context** | The problem: responders need one shared, trustworthy live view. One laptop, four Docker services, no accounts. |
| 2 | 0:25–0:55 | **Architecture** | Diagram from `DESIGN_DOCUMENT.md` §2: React workspace → Express incident service → append-only JSONL, simulator + MediaMTX on the side. Mention `protocol/` as the single shared contract. |
| 3 | 0:55–2:10 | **Create and join** | `/lobby` → create incident (owner) → copy invite link → second browser (or private window) opens `/join/<code>` → both rosters show two participants with online dots. Prove the invite is shown once and the join needs only a name. |
| 4 | 2:10–3:55 | **Collaborate on live data** | Side by side: telemetry streaming with freshness badges (mention the five states); drop a marker and a restricted circle on the map → they appear in the other browser; send a chat message → arrives live; create an observation with an image; point at the multi-drone video grid with per-drone state pills. |
| 5 | 3:55–4:20 | **Resilience** | Kill the second browser's socket (close tab), send more messages, reopen → history is complete with no duplicates (gap recovery). Show the JSONL file growing under `data/incidents/<id>/events.jsonl`. |
| 6 | 4:20–4:55 | **Access control** | Foreign session → 403; after `end`, every session gets 401 and the workspace locks. One line: the record is frozen. |
| 7 | 4:55–5:45 | **Environmental fault and recovery** | Use the prepared local stack to demonstrate a `socket-drop` environmental fault, show telemetry freshness degrade, then clear the fault and show it recover. Keep this short; do not claim this is the product-bug blind run. |
| 8 | 5:45–9:15 | **Blind bug detection (recorded execution)** | Show a genuine, pre-recorded sequence using three saved rounds: `node src/orchestrator.js demo-baseline --baseline`; `node src/orchestrator.js demo-bug --bug chat-to-sender-only`; then `node src/orchestrator.js demo-recovery --baseline`. The orchestrator turns the bug ON for the injected run and clears it automatically afterwards; **do not send a separate manual POST or DELETE**. Show the failed oracle(s), expected versus actual values and screenshots, then the green recovery result. The explorer and diagnostic agents do not receive the active bug ID. Full historical matrix: `qa/evidence/report.md`. Fresh independent validation (20/20 singles, 2/2 combinations, 0/36 healthy false positives, 24/24 clean prompts): `qa/evidence/report-fresh-F1798447912067.md`. |
| 9 | 9:15–9:40 | **Decisions and limits** | JSONL over SQLite, append-only feeds, inline images, client-side freshness, no rate limiting, closed incidents unreadable. QA agents are deterministic scripts (no LLM calls); performance/viewport scenarios still open. |
| 10 | 9:40–10:00 | **Close** | Product 117/117 tests, typecheck clean (exit 0 re-verified 28 Dec 2026), Docker healthy; QA: ten injected bugs detected blind, healthy baselines with zero false positives, recovery green. |

### Pre-flight checklist
- [ ] `docker compose up -d --build` green; `curl localhost:4000/api/health` → `simulator: connected`, `video: up`.
- [ ] Two browser contexts ready; map tiles loading (internet needed).
- [ ] `drone-1` video started from the control panel (`POST /api/control/video` or the panel button).
- [ ] Faults cleared before recording (`Clear all faults`).
- [ ] Bug toggles cleared before recording (`curl -X DELETE localhost:4000/api/control/bug`) so the baseline in section 8 is genuinely healthy.
- [ ] A scratch incident created for the demo (history lands in git-ignored `data/`).
