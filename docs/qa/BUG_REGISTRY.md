# Injected Bug Registry

Bugs must be realistic, independently switchable and reversible. This registry is for the project owner/developer and injector, not the blind QA agent. Do not expose this file or injector configuration to the tester at runtime.

| Bug ID | Candidate defect | User impact | Observable evidence | QA oracle | Status |
|---|---|---|---|---|---|
| BUG-001 | Double-click Join creates duplicate participant | Confusing roster/presence | Same session appears twice | Presence/idempotency | Planned |
| BUG-002 | Drone telemetry routed to wrong drone | Incorrect operational decisions | Selected drone displays another drone's values | Telemetry attribution | Planned |
| BUG-003 | Stale GPS remains labelled Live | User trusts old position | Timestamp exceeds threshold but badge says Live | Freshness | Planned |
| BUG-004 | Frozen video remains labelled Live | User believes view is current | Frames do not progress while UI says Live | Video progression | Planned |
| BUG-005 | Chat event dropped for one participant | Team misses information | Sender sees message, recipient does not | Collaboration | Planned |
| BUG-006 | Annotation duplicated on reconnect | Map becomes misleading | Same annotation appears twice | Event deduplication | Planned |
| BUG-007 | Closed incident still accepts live writes | Closed record can be altered | New event appears after closure | Authorization/history | Planned |
| BUG-008 | Cross-incident data leak | Sensitive information exposed | Participant A can read incident B | Access control | Planned |
| BUG-009 | Reconnect replays an action twice | Duplicate operational event | Same action/event represented twice | Idempotency/replay | Planned |
| BUG-010 | Event history order/timestamp incorrect | Review record unreliable | Sequence contradicts accepted server order | Audit integrity | Planned |

## Injection rules
- Implement only after baseline QA is stable.
- Each bug must have an isolated switch or deterministic injection mechanism.
- Default state must be OFF.
- The tester must not receive the active bug identity.
- Validate each bug with a known-good run, bug-enabled run and bug-disabled recovery run.
- Capture evidence and ensure no unrelated scenario is broken.
- Do not inject destructive, unsafe or externally visible behaviour.
