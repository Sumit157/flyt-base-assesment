# Architecture Decision Log

Record decisions here. Detailed ADRs belong in `docs/architecture/adr/` (create that directory when the first ADR is approved).

| ID | Decision | Status | Reason / evidence |
|---|---|---|---|
| D-001 | Preserve existing starter services and contracts where practical | Proposed | Avoid destabilising working simulator, cockpit and video plumbing |
| D-002 | Responsive web application, not native mobile apps | Accepted | Assignment permits browser experience; native apps are not required |
| D-003 | Use Playwright for black-box browser automation | Proposed | Supports multiple browser contexts, screenshots and traces |
| D-004 | Use deterministic oracles alongside LLM exploration | Accepted | Prevents LLM-only subjective correctness decisions |
| D-005 | Evaluate embedded SQLite for durable history | Proposed | Durable local history without a separate DB service; compatibility must be verified |
| D-006 | Define freshness thresholds centrally after measuring update cadence | Accepted | PRD requires consistent thresholds; arbitrary values risk incorrect states |

## ADR template
For each material decision, create `ADR-NNN-short-title.md` with:
- Status: Proposed / Accepted / Superseded / Rejected
- Context
- Decision
- Alternatives considered
- Consequences and trade-offs
- Security/reliability implications
- Verification plan
- Date and approver
