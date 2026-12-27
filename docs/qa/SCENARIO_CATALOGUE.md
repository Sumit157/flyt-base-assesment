# QA Scenario Catalogue

Add executable scenario IDs and requirement links as the product is implemented.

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
