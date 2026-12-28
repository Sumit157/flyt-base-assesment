# Development Phase Plan

A phase is a reviewable unit of work. Do not combine phases or advance automatically.

**Progress (27 Dec 2026):** Phase 1 ✅ · Phase 2 ✅ · Phase 3 ✅ (delivered as five approved
blocks: 1 freshness/presence, 2 annotations, 3 chat/observations/images, 4 video grid, 5 final
integration + docs) · Phase 4 ⚠️ partly (ordered history, late join, reconnect/resync done;
closed-incident read-only review and mobile-viewport verification deferred) · Phases 5–7 ⬜ not
started (QA foundation, agentic tester, submission recording).

## Phase 1 — Repository and baseline audit
Goal: understand the actual starter kit and record the verified baseline.
Deliverables: architecture audit, test inventory, fault inventory, PRD gap analysis, risk register, proposed target design.
Acceptance: inspection-only; no source changes; Git tree unchanged; user reviews and approves report.

## Phase 2 — Domain model and incident foundation
Goal: establish incident lifecycle, participant identity, invitation access and persistence foundation.
Deliverables: approved ADRs, data model, migrations/schema, incident create/join/leave/end APIs, server-side access enforcement, initial UI.
Acceptance: owner creates incident; invitee joins without account; participants listed; incident-scoped access enforced; ending incident revokes live access; automated tests pass.

## Phase 3 — Shared live incident workspace
Goal: provide one shared operational picture.
Deliverables: incident status/duration/location, participant presence/location, incident-scoped drone list, drone detail view, flexible telemetry, per-source freshness, video freshness, map layers, observations, chat and annotations.
Acceptance: two or more browser sessions see consistent updates; unknown telemetry fields do not break UI; old/disconnected data is never shown as live; message/annotation delivery is correct.

## Phase 4 — History, catch-up and resilience
Goal: preserve incident context and recover from network disruption.
Deliverables: ordered event history, timeline, late-joiner briefing, read-only closed incident review, reconnect/resync, responsive mobile layouts and permission hardening.
Acceptance: late joiner receives current context; reconnect does not duplicate actions; history order and timestamps are stable; closed record is immutable; phone viewport is usable.

## Phase 5 — Deterministic QA foundation
Goal: test the real running product independently.
Deliverables: Playwright setup, fixtures, multi-user contexts, API helpers, scenario runner, deterministic oracles, evidence storage and baseline report.
Acceptance: all three levels have meaningful scenarios; clean baseline passes repeatedly; evidence is reproducible.

## Phase 6 — Agentic exploration and defect injection
Goal: build a blind tester and demonstrate realistic defect detection.
Deliverables: planner/explorer/diagnostic/reporter roles, bug toggles, fault scenarios, detection/evidence reports, false-positive controls.
Acceptance: tester is not told active bug identity; healthy baseline passes; each injected defect is detected with evidence; faults can be switched off; regression passes.

## Phase 7 — Submission and final validation
Goal: prepare clear, honest submission artefacts.
Deliverables: final regression, two-page design document PDF or accessible link, demo video up to ten minutes, setup instructions, limitations and evidence.
Acceptance: a fresh run follows documented instructions; demo shows product and independent bug detection; no unverified claims; all required submission items are ready.

## Scope rule
If a phase uncovers work that belongs to a later phase, record it as follow-up rather than expanding current scope without approval.
