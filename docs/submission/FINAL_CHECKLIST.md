# Final Submission Checklist

Legend: `[x]` done and evidenced · `[~]` partially done (note says what remains) · `[ ]` outstanding.

## Product
- [x] Fresh clone can be set up using documented commands (`docker compose up -d --build`, README §3).
- [x] Docker services start reliably (`docker compose up -d --build` exit 0; health `simulator: connected`, `video: up`).
- [x] Incident create/join/leave/end verified (tests + live audit script 11/11).
- [x] Incident-scoped access and closure revocation verified (`auth.test.ts`, cross-incident live 403, post-closure 401).
- [x] Multiple browser users share state — QA browser suite drives owner + guest in separate Playwright contexts (rosters, presence dots, cross-browser chat) every round.
- [x] Map and drone data are correct (starter cockpit untouched; annotation geometry API-tested; telemetry/video live-checked).
- [x] All five freshness states are represented and tested (`freshness.test.ts`, `videoFreshness.test.ts` boundary tests).
- [x] Video freshness checks frame progression — QA oracle O11 samples `video.currentTime` on a live WHEP tile (plus player states).
- [x] Chat, observations and annotations work (117-test suite + live 34/34 checks incl. image validation matrix).
- [~] History, late joining and read-only review work — history and late join verified (`?after=` gap recovery); **read-only review after closure is deferred** (sessions are revoked).
- [ ] Responsive mobile experience checked — CSS breakpoint exists, **no browser verification yet** (documented limitation).

## QA system
- [x] Tests interact with the running product — `qa/` drives the live Docker stack over REST, Socket.IO and Playwright (18 checks/round).
- [x] Level 1, 2 and 3 scenarios included — catalogue (`docs/qa/SCENARIO_CATALOGUE.md`) mapped to executed oracle IDs.
- [x] Correctness oracles have independent inputs — `qa/src/oracles.js` (pure functions; fixture coordinates vs rendered entity, sampled media time, server history vs wire sequence).
- [x] Healthy baseline passes repeatedly — historical baselines and recovery rounds green (`qa/evidence/report.md`); fresh batch `F1798447912067` also passed both 18-check healthy rounds with **0/36 false-positive checks** (`qa/evidence/report-fresh-F1798447912067.md`).
- [x] Tester is blind to active bug identity — only the orchestrator toggles bugs; agents get requirements/observations only; evidence paths in prompts are redacted to neutral relative references (run-directory names, which encode the bug id, never reach an agent); saved prompts auditable per run (pre-redaction prompts from earlier runs retain absolute paths — documented in `QA_ARCHITECTURE.md`).
- [x] Each injected bug is independently switchable — ten toggles in `backend/src/control/bugs.ts`, default OFF, `docs/qa/BUG_REGISTRY.md`.
- [x] Each injected bug has reproducible evidence — per-run `result.json`, `runner.log`, screenshots, oracle expected/actual.
- [x] Recovery after disabling each bug is verified — recovery rounds after every matrix: 0 failures.
- [x] False positives and inconclusive runs are reported honestly — FP analysis in `qa/evidence/report.md`; development-run flakiness documented, not hidden.

## Engineering
- [x] Relevant tests pass — `npm test` **117/117**, `npm run typecheck` exit 0 (re-verified 28 Dec 2026 after the pre-submission audit corrected an invalid bug-id reference at `backend/src/socket/server.ts:155`); QA suite green (baseline + full matrix, `qa/evidence/report.md`).
- [x] No secrets committed — `data/` git-ignored, credentials/tokens hashed server-side, verification scripts kept outside the repo.
- [~] No unrelated changes — working tree is Blocks 1–5 + the QA system (`qa/`, `backend/src/control/bugs.ts`); upstream remote untouched.
- [x] Documentation and `current_state.md` are current (updated with the QA phase).
- [x] Known limitations are documented (`current_state.md`, risk register, design document).
- [~] Git working tree and commit state must be checked again immediately before final submission; repository edits are being prepared on `submission/final-polish`.

## Submission
- [~] Design document content is drafted in `docs/submission/DESIGN_DOCUMENT.md`; the two-page limit remains **unverified until the exported PDF is rendered and checked**.
- [ ] Demo video is ten minutes maximum — script ready (`docs/submission/DEMO_SCRIPT.md`, now with a pre-recorded blind-detection sequence), **recording pending**.
- [~] Demo shows product architecture and agentic testing — architecture documented; agentic testing is now demonstrable live (`DEMO_SCRIPT.md` §8) — **recording still pending**.
- [~] Demo includes a bug detection example — the script's §8 is a real blind run (baseline → inject → FAIL with evidence → disable → recovery); **to be recorded**.
- [x] Tools/models and simplifications are accurately described (design document §simplifications; QA agents are deterministic scripts — 0 LLM calls, stated honestly).
- [ ] Links/files are accessible to the evaluator — pending final PDF export, demo recording and upload. Fresh QA report: `qa/evidence/report-fresh-F1798447912067.md`.
