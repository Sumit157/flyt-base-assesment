# QA Scenario Catalogue

> **STATUS: executed by the QA runner (28 Dec 2026).** The scenarios below are the
> contract for the QA phase. Product-level automated coverage (unit / integration tests
> over REST + sockets, 117 tests) is separate; the QA runner in `qa/` now executes the
> requirements black-box through `qa/src/scenarios.js` (API + Socket.IO oracles O1–O13)
> and `qa/src/browser.js` (Playwright UI oracles UI1–UI3, O11, O12) on every run.

Scenario IDs below map to oracle IDs as follows: L1-001/002/005 + L2-001 → O1/UI1,
L1-004 + L3-008 → O2/O2b/UI2, L1-007 + L2-002/003 → O4/O12, L2-005 + L3-007 → O3/O13,
L2-006 (video) → O8/O11, L2-007 + L3-002 → O5, L1-008 + L3-001 → O6-collab/UI3,
L2-008 + L3-004/005/009 → O6-wire/O9, L3-003/L3-006 → O10/O1.

## Coverage today (28 Dec 2026)

| Group | Scenarios | Product tests | QA runner (black-box) |
|---|---|---|---|
| Lifecycle + access | L1-001..005, L2-001, L3-003, L3-006 | `incidents.test.ts`, `auth.test.ts` | O1, O10, UI1 (browser contexts) |
| Presence | L1-004, L3-008 | presence/roster tests + live socket checks | O2, O2b, UI2 (multi-browser) |
| Map / telemetry | L2-002, L2-003, L1-007 | API-level | O4, O12 (rendered coordinates) |
| Freshness | L2-005, L3-007 | `freshness.test.ts`, `videoFreshness.test.ts` | O3, O13 (fault-driven walkthrough) |
| Video | L2-006, L3-007 (video) | Player states + fault controls | O8 (availability), O11 (frame progression) |
| Annotations | L2-007, L3-002 | `annotations.test.ts` | O5, O12 |
| Chat / observations | L1-008, L3-001 | `communication.test.ts` | O6-collab, UI3 |
| History / reconnect | L2-008, L3-004, L3-005, L3-009 | store tests + `feed.test.ts` | O6-wire, O9 |
| Unknown fields | L2-004 | product tests only | not covered by QA runner (limitation) |
| Viewports | L1-006 | CSS breakpoint exists | **Not verified** (limitation) |
| Performance | L3-010 | **Not measured** (limitation) | **Not measured** (limitation) |

## Level 1 — User-visible UI and workflows
- L1-001 Create an incident as owner.
- L1-002 Join using a valid invite in a separate browser context.
- L1-003 Reject invalid/expired invite.
- L1-004 Participant list updates after join and leave.
- L1-005 Owner ends incident; participants lose live access.
- L1-006 Core incident workspace works at desktop and mobile viewports.
- L1-007 Drone selection shows the correct device detail.
- L1-008 Chat and observation flows provide clear pending/success/error states.

## Level 2 — API, data, map, video and telemetry
- L2-001 API response and UI agree on incident state.
- L2-002 Drone marker matches known source coordinates.
- L2-003 Telemetry is attributed to the correct drone.
- L2-004 Unknown telemetry field does not crash or disappear silently.
- L2-005 Freshness transitions across all five states.
- L2-006 Frozen video is not labelled Live.
- L2-007 Annotation geometry and metadata match the submitted data.
- L2-008 History events match accepted server actions.

## Level 3 — Multi-user, persistence, network and performance
- L3-001 Two participants see the same chat message once.
- L3-002 Annotation is delivered once to authorised participants.
- L3-003 Two incidents remain isolated.
- L3-004 Disconnect/reconnect resynchronises state without duplicate actions.
- L3-005 Late joiner receives current briefing and relevant history.
- L3-006 Closed incident is read-only.
- L3-007 Delayed/dropped telemetry produces correct freshness state.
- L3-008 Participant presence recovers after reconnect.
- L3-009 Sustained multi-user updates do not corrupt event order.
- L3-010 Core operations remain responsive under agreed test load.

## Environment fault scenarios
Reuse the starter control panel's supported fault controls after verifying their exact behaviour:
- Socket clients disconnected/kicked.
- Connection refusal.
- Simulator offline.
- Telemetry delayed/jittered.
- Telemetry dropped.
- Video frozen.
- Video stuttered/degraded/flickering.

Never assume the button's label proves the fault worked. Verify the resulting user-visible behaviour and clear all faults after each scenario.
