# Design Document — FlytBase Live Incident Response

**Status:** product blocks implemented and verified (117/117 tests, typecheck clean — exit 0 re-verified 28 Dec 2026 — Docker stack live); **independent QA system implemented and evaluated** — ten injected bugs detected blind, 0 false positives, recovery green (`qa/evidence/report.md`). The fresh validation batch `F1798447912067` independently detected 20/20 single-bug runs and 2/2 combinations, recorded 0 false positives across 36 healthy checks, and passed the saved-prompt boundary scan in 24/24 runs (`qa/evidence/report-fresh-F1798447912067.md`). 28 Dec 2026.

## 1. Problem and solution

Drone incident responders need one shared, trustworthy view of an evolving event: who is there, where the drones are and what they see, what has been observed, and what is safe. We built that workspace on the FlytBase starter kit — create an incident, invite responders by link, collaborate live — while the original cockpit stays untouched at `/`.

## 2. Architecture and key components

```text
Browser ── React (Vite): cockpit / (starter) · /lobby · /join/:token · /incident/:id
   │  REST (Bearer session) + Socket.IO (incident_token handshake → room incident:{id})
   ▼
Express backend ── incident/ store (append-only JSONL + replay indexes) · service (lifecycle,
   invites, annotations, chat, observations, validation, idempotency) · auth (401/403 chain)
   ── socket/ hub (retain + fan-out, room broadcasts) · control/ (sim, video, faults — starter)
   ▼
./data/incidents/{id}/events.jsonl   ←── simulator (deterministic drones/docks) · MediaMTX/WHEP
```

Shared contract lives only in `protocol/` (topics, event envelope, limits, thresholds). Key decisions: **JSONL append-only store** (ADR-001, zero new dependencies, restart-safe, ordered sequences); **session identity with hash-only credentials** (ADR-002); **opaque 192-bit invites** (ADR-003); **incident-scoped authorisation on the existing REST routes and `/` namespace** (ADR-004); **client-side freshness from local receipt times** (D-011); **annotations materialised, chat/observations append-only** (D-012); **inline data-URL images validated server-side** (D-013); **one generic client feed reducer for all three collaboration streams** (D-014); **video grid reusing `playWhep` with lifecycle tied to incident status** (D-015).

## 3. Incident and collaboration data flow

Create → `incident.created`; invite → `incident.invite_created` (raw code shown once); join → `participant.joined` + session credential. Every accepted write (message, observation, annotation, roster change) is validated (membership → open incident → role → limits), appended as **one JSONL line with a server-assigned gapless `sequence` and server `occurredAt`**, then broadcast to room `incident:{id}` only: `message:changed`, `observation:changed`, `annotation:changed`, `incident:state`. Clients read `GET …?after=<seq>` and re-fetch the delta on every socket reconnect; the `feed.ts` reducer drops replayed/out-of-order sequences, so initial load, live push and gap recovery share one path and can never double-append. `requestId` makes every create idempotent. Ending an incident revokes all sessions and invites and freezes the record. Telemetry keeps the starter path (simulator → retained fan-out → subscribers); freshness is computed per attribute from local receipt times: Unavailable → Disconnected → Live ≤2×interval → Delayed ≤10 s → Stale ≤60 s → Disconnected.

## 4. Agent orchestration and QA architecture

Development was agent-directed (OpenCode) through phase prompts with review gates: each block shipped with tests, typecheck and a live API/socket audit before reporting; no block was marked complete without evidence. Tooling is stated honestly in `current_state.md`.

The **QA system is built** (`qa/`, plain Node ESM outside the product runtime; spec in `docs/qa/QA_ARCHITECTURE.md`): an orchestrator runs one blind round — deterministic REST/Socket.IO scenarios (oracles O1–O13), a Playwright browser executor (separate context per participant; UI1–UI3 plus O11 frame-progression and O12 rendered-coordinates), then a fault-blind exploratory agent (4 probes) and a diagnostic agent that classifies each anomaly `confirmed-defect`/`environmental`/`inconclusive` with confidence and evidence; a reporter emits `qa/evidence/report.{json,md}`. **Information boundary:** only the orchestrator ever calls `POST /api/control/bug`; agents receive requirements, URL, credentials and raw observations only — never bug IDs, registry, toggle state or expected symptoms (enforcement documented in `QA_ARCHITECTURE.md`: module, prompt, log, runtime and naming boundaries; evidence paths inside prompts are redacted to neutral relative references such as `screenshots/…` so run-directory names cannot reach an agent; saved prompts are auditable per run).

## 5. Testing strategy, categories and oracles

Categories and coverage: **unit** (freshness, video freshness, feed reducer, store integrity); **integration** (REST + sockets: lifecycle, invites, auth matrix, annotations, chat/observations incl. the image validation matrix, presence); **contract** (protocol types shared by all four services); **QA black-box** (`qa/`: 18 checks per round — lifecycle, presence, freshness, telemetry flow, annotations, collaboration delivery, wire sequence, image limits, video availability, reconnect recovery, cross-incident isolation, environment self-report, three browser walkthroughs, **frame progression**, **rendered coordinates**). Oracles are deterministic and independent: sequence/order from the JSONL log, cross-incident isolation via room observation, freshness by controlled receipt times, idempotency by retried `requestId`, image limits by exactly-700 KB vs +1 byte, rendered coordinates from an API-submitted fixture read back out of the map, frame progression from `video.currentTime` samples. **Not covered:** viewport and performance scenarios (documented limitation).

## 6. Fault injection and bug-detection approach

Two distinct mechanisms. (a) **Environmental faults:** the starter control API injects `socket-kick/refuse/delay/drop`, `sim-offline`, `video-freeze/stutter/degrade/flicker` with timed recovery; oracle O13 verifies `/api/health` reports `simulator: disconnected` while the fault is active and recovers after — environment is never mistaken for a product defect. (b) **Product-bug injection:** ten independent, reversible, default-OFF toggles (`backend/src/control/bugs.ts`, `docs/qa/BUG_REGISTRY.md`; not linked from any UI) covering presence-on-join, sender-only chat, cross-incident collaboration leaks, wire-sequence regression, gap-fetch loss, closed-incident writes, restricted-area permissions, image-size enforcement, video availability announcements and silent battery dropout. Historical matrix batches recorded **24/24 bug-containing runs detected**, 0 false positives on healthy baselines, 0 false negatives, green recovery rounds, and ~10 s average time to first detection (`qa/evidence/report.md`). The separate fresh batch `F1798447912067` detected **20/20 individual bug runs and 2/2 combinations**, with 0/36 false-positive healthy checks, green baseline and recovery, 24/24 clean saved explorer prompts, and 10.1 s average time to first detection (`qa/evidence/report-fresh-F1798447912067.md`). Agents are deterministic scripts (0 LLM calls; ≈$0 model cost). Evidence per run: `qa/evidence/runs/<runId>/` (result.json, runner.log, observations, saved agent prompts, screenshots); historical summary in `qa/evidence/report.md` and fresh independent validation in `qa/evidence/report-fresh-F1798447912067.md`.

## 7. Simplifications, limitations and future work

**Simplified:** session (not verified) identity, no rate limiting, unauthenticated starter control API, telemetry topics not authorisation-restricted (D2/D-010), chat/observations append-only (no edit/delete), annotations editable but with no edit UI, images inline in JSONL (≤700 KB ×4, MIME allowlist without byte sniffing), global JSON body limit 4 MB, closed incidents unreadable after revocation (read-only history deferred), departed sockets keep room broadcasts until disconnect (ADR-004), map placement on the ellipsoid not terrain, no fsync on JSONL appends (torn-line recovery tested).

**Next:** ① viewport and performance scenarios (the two remaining uncovered catalogue rows); ② record the ≤10-minute demo with `docs/submission/DEMO_SCRIPT.md`; ③ commit the working tree (Blocks 1–5 + QA system) — pending explicit permission; no push without separate permission.
