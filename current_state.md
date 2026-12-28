# Current State

> This is the authoritative handover file. Update it at the end of every approved phase. Never mark work complete without evidence.

## Project
FlytBase Live Incident Response + independent agentic QA assignment.

## Environment
- OS: Windows 11
- Editor: VS Code
- Primary coding agent: OpenCode
- Docker: installed (server 29.9.3), stack running
- Starter repository: `https://github.com/FlytBaseAILabs/flytbase-ahc-swe-qa-hackathon`
- Submission repository: `https://github.com/Sumit157/flyt-base-assesment`
- Local clone: completed by user
- Local deployment: Docker Compose (backend, simulator, frontend, video) on `localhost:4010` / `:4000`
- Historical local working-tree snapshot (before final submission preparation): `main` @ **`ea44f50`**, with 57 uncommitted paths reported (39 modified, 18 new). This is a dated local snapshot, not the current GitHub branch status. Final submission corrections are being prepared separately on GitHub branch `submission/final-polish`; they have not been merged into `main`. **Do not push to `upstream`.**
- Node/npm versions: Node **v20.20.2** via fnm (`.node-version` pins it), npm from Node 20
- Docker Compose service/container status: backend, simulator, frontend, video all built and running with Phase 3 code (full `docker compose up -d --build` re-verified at Block 5)
- Remotes: `origin` (user fork), `upstream` (starter kit). **`upstream` is never touched.**
- GitHub-only submission polish: branch `submission/final-polish`, based on `origin/main` at `5347afc`, contains a series of documentation and configuration commits across README, submission docs, `current_state.md`, and `qa/package.json`. It has not been merged into `main`; the local working copy was not modified by these GitHub edits.

## Verified baseline (user-reported and screenshot-supported, 27 Dec 2026)
- [x] Cockpit opens at `http://localhost:4010`; control panel at `http://localhost:4000/dashboard`.
- [x] Backend health `http://localhost:4000/api/health` → `status: ok`, simulator connected, video up.
- [x] Socket badge connected; four drones and docks on the map; telemetry visible; video plays.
- [x] All four drones take off and land back at their docks (manual).
- [x] OpenCode Phase 1 audit completed and accepted; ADRs/planning docs committed at `1b489b0`.
- [x] Phase 2 committed locally at `fa8020f` (not pushed).

## Phase
**Phase 3 — Blocks 1–5 complete** and **Phase 6 — independent QA system complete** (user-approved cycles, one consolidated delivery each).
Status: complete within approved scope. Blocks 1–4 are implemented **and verified**; Block 5 (integration audit, documentation, design document, demo script, final regression) is complete. Phase 6 implemented the independent QA system (`qa/`) and ran the full blind evaluation. Historical results are in `qa/evidence/report.md`; the fresh, post-redaction validation is separately recorded in `qa/evidence/report-fresh-F1798447912067.md`.

### Block 1 — Telemetry freshness and presence (implemented, tested)
- `frontend/src/incident/freshness.ts`: deterministic precedence Unavailable → socket Disconnected → Live ≤2×interval → Delayed ≤10 s → Stale ≤60 s → Disconnected >60 s; local receipt times only (D4).
- `frontend/src/incident/DroneFreshness.tsx` panel + `hooks/useNow.ts`; `telemetry.store.ts` records `receivedAt` per attribute; `TelemetryPanel`/`testids.ts` expose last-update/connection test hooks.
- Presence correction: `broadcastPresence` intersects live sockets with the roster minus `leftAt` participants, and `broadcastIncidentState` rebroadcasts presence on every roster change. Does **not** revoke room access (ADR-004 limitation, documented and tested).

### Block 2 — Map annotations and restricted areas (implemented, tested)
- Protocol: `Annotation`, `AnnotationKind`, `ANNOTATION_LIMITS`, `INVALID_ANNOTATION`, `annotation:changed`.
- Store: `annotation.created|updated|deleted` events, materialised `state.annotations`, in-memory `events()` gap reads.
- Service/router: `GET/POST/PATCH/DELETE /api/incidents/:id/annotations`, membership + open-incident + role checks (restricted = owner/operator; edit/delete = author or owner), `requestId` idempotency.
- Frontend: `annotations.ts` reducer, `useAnnotations` hook (initial load → gap fetch → live push → reconnect gap fetch), Cesium rendering (clamped marker/ellipse, `requestRender()`), placement click flow, workspace panel.

### Block 3 — Chat, observations, image attachments (implemented, tested)
- Protocol: `IncidentMessage`, `IncidentObservation`, `COMMUNICATION_LIMITS` (2 000 char messages, 4 000 char observations, 700 KB × 4 images, png/jpeg/webp/gif), `message:changed`, `observation:changed`, `invalid_image`.
- Backend: `sendMessage` / `createObservation` / list feeds, `sanitizeText` + `sanitizeImages` (data-URL shape, MIME allowlist, base64 charset, **decoded** size ≤ 700 KB), `requestId` idempotency, `onCommunication` → `hub.broadcastCommunication`; JSON body limit raised 100 KB → 4 MB to carry a 700 KB image.
- Frontend: generic `incident/feed.ts` reducer + `useIncidentFeed` hook (same load/push/gap pattern as annotations), Chat and Observations panels with multi-file picker (client checks are UX only — the server re-validates).

### Block 4 — Multi-drone video grid (implemented, tested)
- `frontend/src/components/VideoGrid.tsx`: one `playWhep` tile per drone over the incident map; cockpit `VideoTile`/`whep.ts`/`CesiumMap` untouched.
- `incident/videoFreshness.ts`: unavailable (off/never announced) → disconnected (socket down) → live (player rendering) → delayed ≤10 s → stale ≤60 s → disconnected >60 s.
- Cleanup: effect teardown on unmount and on `incident.status !== 'open'` closes the peer connection and stops the retry loop; disabled streams never start a session.

### Block 5 — Final integration, documentation, submission prep (complete)
- Integration audit script run against the live stack: 11/11 PASS (create → join → roster → annotations → chat → observation+image → video announce → telemetry → baseline oracle `live` → **fault injected → oracle detects `stale`** → cleared → recovers to `live`).
- Documentation: README, current_state, PRD traceability, system overview, data flow, security, decision log, risk register, QA docs, submission docs updated to as-built.
- `docs/submission/DESIGN_DOCUMENT.md` (two pages) and `docs/submission/DEMO_SCRIPT.md` (≤10 minutes) written.

### Evidence (27 Dec 2026)
- `npm run typecheck` — exit 0 across protocol, backend, simulator, frontend. (Re-verified 28 Dec 2026: the pre-submission audit found a TS2345 at `backend/src/socket/server.ts:155` — an invalid `presence-on-leave` bug id — corrected to the registered `presence-on-join`; typecheck and the 117 tests were re-run green after the fix.)
- `npm test` — **117/117 pass**: backend 67, simulator 13, frontend 35, protocol 2. (Phase 2 baseline 71 → Blocks 1–2 97 → now 117; every earlier test still runs.)
- Docker: `docker compose up -d --build` exit 0; health `simulator: connected`, `video: up`; `/`, `/lobby`, `/incident/:id`, `/dashboard` all 200.
- Live API/socket checks: Block 2 (16/16), Blocks 3–4 (34/34), Block 5 audit (11/11) — scripts live in `%LOCALAPPDATA%\Temp\opencode\`, outside the repo.

## Phase 6 — Independent QA system (implemented, evaluated, 28 Dec 2026)
- **Architecture** (`docs/qa/QA_ARCHITECTURE.md`): six roles outside the product runtime in `qa/` (plain Node ESM, no build) — scenario runner (`orchestrator.js`, `scenarios.js`, `run-matrix.js`), browser executor (`browser.js`, Playwright, separate context per participant), oracle engine (`oracles.js`, pure functions), exploratory agent (`agents/explorer.js`, 4 fault-blind probes), diagnostic agent (`agents/diagnostic.js`, `confirmed-defect`/`environmental`/`inconclusive` + confidence), reporter (`report.js` → `evidence/report.{json,md}`).
- **Oracles**: 18 checks per round (current suite) — O1 lifecycle, O2/O2b presence, O3/O4 freshness+flow, O5 annotations, O6 delivery + wire sequence, O7 image limits, O8 video availability, O9 reconnect recovery, O10 isolation, O13 environment self-report, UI1–UI3 browser walkthroughs, **O11 frame progression** (samples `video.currentTime` on a live WHEP tile), **O12 rendered coordinates** (API fixture coordinate read back out of `window.__mapViewer`). Final-batch sizes differ: the earlier final batch `B1798432757937` recorded **16 checks** per run (O11/O12 did not exist yet), the later `B1798434176547` recorded **18**; per-run counts are in each `result.json` and the report counts each run's own checks.
- **Bug injection**: ten independent default-OFF toggles (`backend/src/control/bugs.ts`, `POST/GET/DELETE /api/control/bug`, not linked from any UI) — registry in `docs/qa/BUG_REGISTRY.md` (private during blind runs).
- **Information boundary**: only `orchestrator.js`/`run-matrix.js` ever toggle bugs; agents receive requirements, URL, credentials and raw observations only. Enforced by module, prompt, log, runtime and naming boundaries; every run saves `explorer-prompt.txt` for audit. Prompt evidence paths are redacted to neutral relative references (`redactEvidencePaths()` in `agents/explorer.js`) so run-directory names never reach an agent; prompts saved before the 28 Dec 2026 redaction retain absolute paths (historical evidence, left untouched — see `QA_ARCHITECTURE.md`).
- **Historical blind evaluation** (two matrix batches + healthy baselines): report metrics are retained in `qa/evidence/report.md`. **Fresh validation batch `F1798447912067`**: 20/20 individual bug runs detected, 2/2 combinations detected, 0/36 false-positive healthy checks, 0 false negatives, pre-baseline and recovery green, 24/24 saved explorer prompts passed the information-boundary scan, 10.1 s average time to first detection, and 0 LLM calls (deterministic agents).
- **Evidence**: historical `qa/evidence/report.md` + `report.json` and fresh independent validation `qa/evidence/report-fresh-F1798447912067.md` + `.json`; per-run evidence under `qa/evidence/runs/<runId>/` (result.json, runner.log, observations.json, saved prompts, diagnosis JSON, screenshots). The evidence directory was measured at **43.2 MB / 943 files** on 28 Dec 2026: 76 historical runs (31.7 MB) plus 24 fresh runs (10.6 MB, 185 screenshots); historical reports were preserved unchanged.
- **Product regression**: `npm run typecheck` exit 0 and `npm test` **117/117** re-verified with all toggles OFF after the QA phase, and again on 28 Dec 2026 during pre-submission audit remediation (typecheck exit 0 after correcting `server.ts:155`; tests 67+13+35+2 = 117); Docker health `simulator: connected`, `video: up`.

## Last confirmed working behaviour
Starter cockpit (map, telemetry, video, control panel, faults) unchanged and verified. Incident workspace: create → invite → join → roster/presence → freshness → markers/restricted areas → chat → observations with images → multi-drone video grid, all server-authoritative and persisted to JSONL, with cross-incident isolation and post-closure revocation.

## Known limitations (documented, approved scope)
- Control API (`/api/control/*`) remains unauthenticated (starter property).
- No rate limiting on incident endpoints; no telemetry authorisation redesign (D2: client-side scoping).
- Session credential in localStorage; server keeps only SHA-256.
- JSONL appends synchronous without fsync (`shortcut:` in `store.ts`); gap reads use an in-memory log rebuilt on replay.
- No chat/observation edit or delete (append-only feeds); no annotation edit UI (API tested).
- Images stored inline in JSONL; MIME allowlist is not byte-sniffed; global JSON body limit is 4 MB.
- Departed sockets keep receiving room broadcasts until disconnect (ADR-004); presence has no idle detection.
- Closed incidents are not readable after `incident.ended` (sessions revoked); read-only history deferred.
- Map placement uses `pickEllipsoid` (exact on the default flat ellipsoid, not world terrain).
- QA suite does not cover viewport/responsive or performance scenarios (catalogue rows L1-006, L3-010 remain open); unknown-field scenario (L2-004) is covered by product tests only.
- QA agents are deterministic scripts (0 LLM calls): no model-based exploration; confidence scores are heuristics, and every FAIL comes from an oracle.
- QA browser runs block external map tiles and idle WHEP during interactive phases (renderer load caused early flakiness); video frames are asserted in a dedicated phase with the stream deliberately started.

## Outstanding work
1. Record the ≤10-minute demo using `docs/submission/DEMO_SCRIPT.md`; QA sequence should be genuinely pre-recorded because a complete set of browser-backed rounds can exceed the allocated slot.
2. Export `docs/submission/DESIGN_DOCUMENT.md` to PDF and visually verify it is no more than two pages.
3. Confirm evaluator upload requirements and upload the repository link, PDF, demo video and requested QA evidence.
4. Review and merge/push the `submission/final-polish` branch to the personal repository's `main` only after final review. Never push to upstream.
5. Optional QA scope still open: viewport/responsive and performance scenarios (documented limitations, not claimed complete).

## Current next action
1. Review the `submission/final-polish` branch and its documentation changes.
2. Render and inspect the two-page design PDF.
3. Record the demo video, then complete the evaluator upload.
4. Merge the final-polish changes into `main` only after review.

## Session log
| Date | Phase | Outcome |
|---|---|---|
| 2026-12-27 | Baseline | User cloned and manually verified starter app, including take-off and landing for all four drones. |
| 2026-12-27 | Phase 1 | Repository audit delivered and accepted; ADRs/planning docs committed by user at `1b489b0`. |
| 2026-12-27 | Phase 2 | Incident foundation implemented and verified (71/71 tests). Committed at `fa8020f`. |
| 2026-12-27 | Phase 3 Blocks 1–2 | Freshness + presence correction, annotations and restricted areas; 97/97 tests; reported and approved. |
| 2026-12-27 | Phase 3 Blocks 3–4 | Chat, observations with validated images, multi-drone video grid; 117/117 tests; 34/34 live checks; reported and approved. |
| 2026-12-27 | Phase 3 Block 5 | Integration audit (11/11), full documentation refresh, design document and demo script, final regression green. Uncommitted, awaiting review. |
| 2026-12-28 | Phase 6 | Independent QA system implemented (`qa/`: runner, Playwright executor, 18 oracles, exploratory/diagnostic agents, reporter) + ten default-OFF bug toggles. Blind evaluation: 24/24 bug runs detected, 0 false positives, recovery green, 117/117 product tests re-verified. Docs refreshed. Uncommitted, awaiting review. |
| 2026-12-28 | Submission documentation polish | Created `submission/final-polish` from `origin/main`; corrected README clone target and QA setup commands, cited fresh QA batch `F1798447912067`, replaced stale QA package scripts with existing entry points, and recorded the 43.2 MB evidence inventory. Changes are on the branch only; `main` and `upstream` were not changed. |
| 2026-12-28 | Submission preparation | Created `submission/final-polish` branch; corrected README clone instructions, cited fresh batch `F1798447912067`, replaced stale QA npm scripts with existing entry points, and corrected demo-run instructions. No merge to main and no upstream changes. |
| 2026-12-28 | Audit remediation | Pre-submission audit findings fixed: TS2345 at `socket/server.ts:155` (`presence-on-leave` → `presence-on-join`), explorer-prompt evidence paths redacted to neutral relative references (all 76 rebuilt prompts verified clean; historical prompt files untouched), docs corrected (typecheck claims, git/origin status, 16- vs 18-check final batches, README frontend server, "intended" heading). Typecheck exit 0, tests 117/117. Uncommitted. |
