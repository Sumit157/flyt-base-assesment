# Demo Video Script — Maximum 10 Minutes

> **STATUS: script ready, recording pending.** Only narrate what runs in front of the camera.
> The **QA system exists** (`qa/`) — section 8 is a real blind detection run: baseline →
> inject one bug behind the tester's back → the suite fails with evidence → disable →
> recovery passes. Pre-record that run if live timing is tight. **Never claim a QA run
> that did not happen; point at `qa/evidence/report.md` for the full matrix.**

Use your own voice. Demonstrate the actual running build (`docker compose up -d --build`).

| # | Time | What to show | What to say / prove |
|---|---|---|---|
| 1 | 0:00–0:40 | **Context** | The problem: responders need one shared, trustworthy live view. One laptop, four Docker services, no accounts. |
| 2 | 0:40–1:30 | **Architecture** | Diagram from `DESIGN_DOCUMENT.md` §2: React workspace → Express incident service → append-only JSONL, simulator + MediaMTX on the side. Mention `protocol/` as the single shared contract. |
| 3 | 1:30–3:00 | **Create and join** | `/lobby` → create incident (owner) → copy invite link → second browser (or private window) opens `/join/<code>` → both rosters show two participants with online dots. Prove the invite is shown once and the join needs only a name. |
| 4 | 3:00–5:30 | **Collaborate on live data** | Side by side: telemetry streaming with freshness badges (mention the five states); drop a marker and a restricted circle on the map → they appear in the other browser; send a chat message → arrives live; create an observation with an image; point at the multi-drone video grid with per-drone state pills. |
| 5 | 5:30–6:15 | **Resilience** | Kill the second browser's socket (close tab), send more messages, reopen → history is complete with no duplicates (gap recovery). Show the JSONL file growing under `data/incidents/<id>/events.jsonl`. |
| 6 | 6:15–7:15 | **Access control** | Foreign session → 403; after `end`, every session gets 401 and the workspace locks. One line: the record is frozen. |
| 7 | 7:15–8:45 | **Fault → oracle → recovery (real, run live)** | Control panel: inject `socket-drop 100%` → telemetry badge turns **stale** (not live) → clear fault → returns to **live**. This is the deterministic-oracle half of the QA loop, executed by the audit script. |
| 8 | 8:45–9:40 | **Blind bug detection (run it live)** | Terminal: `cd qa && node src/orchestrator.js demo-baseline --baseline` → all checks PASS. Then inject **one** bug (`POST /api/control/bug {"id":"chat-to-sender-only","on":true}`) *without telling the viewer which* → `node src/orchestrator.js demo-bug --bug chat-to-sender-only` → **FAIL with evidence** (which oracle, expected vs actual, screenshots). Disable (`DELETE /api/control/bug`) → recovery round passes. One line: the tester never sees `docs/qa/BUG_REGISTRY.md`; the orchestrator is the only component that knows. Full historical matrix: `qa/evidence/report.md`. Fresh independent validation (20/20 singles, 2/2 combinations, 0/36 healthy false positives, 24/24 clean prompts): `qa/evidence/report-fresh-F1798447912067.md`. |
| 9 | 9:40–9:55 | **Decisions and limits** | JSONL over SQLite, append-only feeds, inline images, client-side freshness, no rate limiting, closed incidents unreadable. QA agents are deterministic scripts (no LLM calls); performance/viewport scenarios still open. |
| 10 | 9:55–10:00 | **Close** | Product 117/117 tests, typecheck clean (exit 0 re-verified 28 Dec 2026), Docker healthy; QA: ten injected bugs detected blind, healthy baselines with zero false positives, recovery green. |

### Pre-flight checklist
- [ ] `docker compose up -d --build` green; `curl localhost:4000/api/health` → `simulator: connected`, `video: up`.
- [ ] Two browser contexts ready; map tiles loading (internet needed).
- [ ] `drone-1` video started from the control panel (`POST /api/control/video` or the panel button).
- [ ] Faults cleared before recording (`Clear all faults`).
- [ ] Bug toggles cleared before recording (`curl -X DELETE localhost:4000/api/control/bug`) so the baseline in section 8 is genuinely healthy.
- [ ] A scratch incident created for the demo (history lands in git-ignored `data/`).
