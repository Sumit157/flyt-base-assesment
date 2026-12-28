# Independent QA Architecture

> **STATUS: implemented (28 Dec 2026).** The scenario runner, browser executor,
> exploratory/diagnostic agents and reporter all exist under `qa/` and have been run
> end-to-end (healthy baseline, blind injected-bug runs, recovery runs). Results live in
> `qa/evidence/` (`report.md`, `report.json`, `runs/<runId>/`). The product's own suite
> (117 tests) is separate and untouched.

## Principle
Test the application as a user would experience it. The QA system must not simply inspect source code or read the injected-bug configuration.

## Implemented components (`qa/src/`, plain Node ESM — no build step, no framework)

| Role | File | What it does |
|---|---|---|
| Scenario runner | `orchestrator.js`, `scenarios.js`, `run-matrix.js` | Runs one blind round or the whole matrix: lifecycle, presence, freshness, telemetry, annotations, collaboration, image validation, video, reconnect, isolation, environment-honesty scenarios over REST + Socket.IO |
| Browser/API executor | `browser.js` (Playwright, headless Chromium) | Separate browser context per participant; owner creates + invites, guest joins from the link, rosters/presence/chat verified across contexts; screenshots as evidence |
| Oracle engine | `oracles.js` | Pure functions returning `{id, status, expected, actual, evidence}`; verdicts come from these, never from an agent's opinion |
| Exploratory agent | `agents/explorer.js` | Fault-blind probes over the observation book; each probe records steps, observation, expectation match, anomaly flag |
| Diagnostic agent | `agents/diagnostic.js` | Fault-blind independent reproduction; classifies `confirmed-defect` / `environmental` / `inconclusive` with confidence 0–1 and evidence |
| Reporter | `report.js` | Aggregates every run into `evidence/report.json` (machine-readable) + `evidence/report.md` (detection matrix, metrics, FP analysis) |

Support files: `config.js` (URLs, requirements, oracle expectations, run dir, logging), `lib.js` (REST helpers, Socket.IO connect/subscribe, fixtures). Entry points: `node src/orchestrator.js <runId> [--baseline|--bug id|--combo a,b]`, `node src/run-matrix.js`, `node src/report.js`.

## Information boundary

The orchestrator is the **only** component that may know the injected-bug config. Everything else is fault-blind:

**Never given to the scenario runner, browser executor, explorer or diagnostic agent:**
- Bug ID, bug description, `BUG_REGISTRY.md`, or the toggle state (`GET /api/control/bug` is never called by any agent).
- Which scenario/fixture was corrupted, or the toggle→symptom mapping.
- Expected failure outcome tied to the active bug.

**What the agents do receive:** app URL, PRD-derived requirements (`config.js` → `REQUIREMENTS`), permitted credentials, scenario instructions, the observation book (raw API/socket/browser evidence), and oracle expectations that state correct behaviour without revealing faults (`ORACLE_EXPECTATIONS`).

**Enforcement (how it is guaranteed, not just intended):**
1. Module boundary — `agents/*.js`, `scenarios.js`, `browser.js` never import the injection code; only `orchestrator.js` calls `POST /api/control/bug`, and only `run-matrix.js`/`run-bugs.js` choose which bug to run. Injection happens *before* the agents start and is cleared *after* they finish.
2. Prompt boundary — `explorer-prompt.txt` and the diagnostic prompt (saved with each run) contain only permitted information. Evidence paths inside the observation book are redacted to **neutral relative references** by `redactEvidencePaths()` in `agents/explorer.js` (e.g. `screenshots/01-owner-incident.png`), so run-directory names — which encode the injected bug id — never reach an agent; the orchestrator's private records (`result.json`, `observations.json`) keep the original absolute paths, and the redaction builds new containers so nothing else is mutated. Prompt files saved **before** the 28 Dec 2026 redaction still embed absolute paths including their run-directory name; they are historical evidence, left untouched — rebuilding any of them from its paired `observations.json` through the current prompt builder yields a redacted, clean prompt (verified for all 76 runs).
3. Log/evidence boundary — agent-visible logs contain observations and oracle verdicts only; `injectedBugs` is written to `result.json` by the orchestrator *after* the agents have run, and no agent reads `result.json`.
4. Runtime boundary — no environment variable, endpoint response, or browser-visible UI exposes the active toggle: the bug routes are not linked from the control panel, and agents only call `ALLOWED_ENDPOINTS`.
5. Naming boundary — agents run generic scenarios; no scenario is named after, or special-cased for, a bug.

## Verdict model
- `PASS`: expected behaviour verified.
- `FAIL`: deterministic oracle or reproducible user-visible evidence demonstrates a requirement violation.
- `INCONCLUSIVE`: environment or evidence is insufficient. Do not report this as a product defect.
- `BLOCKED`: precondition could not be established.

LLM confidence alone must not turn an observation into a FAIL. The reporter must link evidence and the requirement ID. (In this implementation the agents are deterministic scripts — no LLM calls — so confidence is a scored heuristic, and every FAIL in the report comes from an oracle.)

## Evidence
Every run writes `qa/evidence/runs/<runId>/`:
- `result.json` — run id, mode, injected bugs (orchestrator-private), timestamps, duration, every oracle verdict, explorer probes, diagnoses, false positives, evidence index.
- `runner.log` — timestamped PASS/FAIL per check.
- `observations.json` — the raw API/socket observation book.
- `explorer-prompt.txt`, `diagnosis-*.json` — what the agents were told and answered.
- `screenshots/*.png` — one per browser phase.

**Final-batch suite sizes:** the two final matrix batches differ in size — `B1798432757937` runs recorded **16 checks** each (run before the O11 frame-progression and O12 rendered-coordinates browser phases existed), `B1798434176547` runs recorded **18 checks** each (the current suite). Per-run counts live in each run's `result.json`, and `report.js` counts each run's own recorded checks, so all metrics remain exact; the "18 checks per round" figure describes the current suite.

## Cost and flakiness controls
- Deterministic smoke suite runs in ~10 s; the full round (incl. browser) in ~60–110 s.
- No arbitrary sleeps: every wait polls an observable condition with a timeout.
- Each browser phase is isolated and retried once; a transient failure is recorded as that phase's verdict rather than aborting the run.
- External map tiles and the WHEP endpoint are blocked in QA browser contexts (video is asserted via the API oracle instead) so renderer load cannot cause flakiness.
- False positives are tracked explicitly: every healthy baseline failure is recorded in `falsePositives` and reported.
- `npm test` (product) and the QA suite are independent; a QA run never mutates product state beyond creating/ending its own incidents and toggling bug switches (all OFF by default and cleared after every run).
