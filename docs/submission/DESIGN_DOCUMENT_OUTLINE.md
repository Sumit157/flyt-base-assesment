# Submission Design Document — Two-Page Outline

> **Superseded:** the final document is written at [`DESIGN_DOCUMENT.md`](DESIGN_DOCUMENT.md)
> (two pages, verified facts only, QA system implemented and evaluated with evidence). This
> outline is kept as the planning template.

Keep the final document to two pages maximum. Replace all placeholders with verified project facts.

## Page 1 — Product and engineering
### Problem and solution
Describe the shared live incident workspace and primary users.

### Product architecture
Show frontend, backend, incident services, persistence, simulator/video integration and real-time event flow.

### Main decisions and simplifications
Explain what was reused from the starter kit, what was added, why persistence was selected, how invitations/identity were simplified and what was intentionally out of scope.

### Agent-assisted development
Explain how OpenCode was directed through phase prompts, review gates, tests and documentation. State which tools/models were actually used. Do not claim unperformed agent orchestration.

## Page 2 — QA and evidence
### Testing architecture
Explain Playwright/browser sessions, API observation, deterministic oracles, exploratory agent and evidence reporter.

### Coverage
Summarise Level 1, Level 2 and Level 3 coverage.

### Correctness oracles
Explain the hard problems: map coordinates, telemetry attribution/freshness, video frame progression, collaboration delivery, access isolation and event history.

### Injected defects
List only defects actually implemented and independently detected, with evidence.

### Cost, flakiness and limitations
Explain bounded LLM use, deterministic checks, retries, known simplifications and remaining risks.

### Next two weeks
Prioritise the most valuable follow-up work.

## Final checks
- Two pages maximum.
- Publicly accessible link or PDF as required.
- Every metric and claim backed by evidence.
- Clearly separate implemented, tested and future work.
