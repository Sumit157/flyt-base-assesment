# Project Charter

## Purpose
Build a live incident response web application on the supplied FlytBase starter kit, plus an independent agentic QA system that tests user-visible behaviour and catches realistic injected defects.

## Problem
During an incident, multiple people and organisations need a shared, current operational picture. Drone telemetry and video are only part of it. Participants also need location, incident context, observations, map annotations, communication and a reliable history.

## Primary outcomes
1. People can create and join an incident quickly through incident-scoped access.
2. Participants share a live map and incident status.
3. Drone data, video and participant information communicate their freshness.
4. Participants can communicate and contribute observations/annotations.
5. Late joiners can catch up.
6. Closed incidents retain a trustworthy, read-only record.
7. A separate QA system tests the running product and detects hidden injected defects with evidence.

## Users and roles
The PRD identifies incident owner, drone operator, field participant, remote participant and reviewer. The implementation may simplify authentication and identity, but role and access behaviour must remain clear.

## In scope
- Incident create, join, leave and end.
- Secure, incident-specific invitation.
- Participant list, presence and location.
- Incident status, duration and location.
- Shared drone picture: state, telemetry, position, video and warnings.
- Flexible telemetry fields.
- Freshness states: Live, Delayed, Stale, Disconnected, Unavailable.
- Chat/direct communication and incident observations.
- Map markers, lines, restricted areas and contextual notes.
- Late-joiner briefing/catch-up.
- Ordered event history and read-only review.
- Network recovery and responsive browser experience.
- Independent black-box and agentic QA, fault injection, bug detection and evidence.

## Out of scope / permitted simplifications
- Native Android/iOS applications.
- Real drone hardware integration.
- Real thermal-camera hardware.
- Replacing emergency-service radio or command systems.
- Full enterprise identity provider unless required by an explicitly approved scope change.
- Production deployment unless requested or required by the final submission.

The assignment allows sensible simplifications such as name-only joining. Record every simplification and its consequence in the design document.

## Technical constraints
- Start from the supplied repository and preserve working infrastructure.
- Existing stack includes React/Vite, Express/Socket.IO, simulator, shared protocol and video streaming services. Verify exact versions during Phase 1.
- Local Docker-based demo is the baseline.
- Do not add infrastructure or packages without a documented reason and approval.

## Definition of success
- Core incident workflows work for multiple browser sessions.
- Users in the same incident see consistent shared state.
- Cross-incident access is denied.
- Old data is never shown as live.
- Incident history is timestamped, ordered and immutable after closure.
- QA tests the running application and distinguishes healthy baseline from injected failures.
- Injected bugs are realistic, independently switchable and detected without the agent being told which is active.
- Submission includes a concise design document and a clear demo video.
