# Correctness Oracles

An oracle defines how the QA system knows behaviour is correct. Final implementation must align with observed contracts and approved product decisions.

| Oracle | What it verifies | Example method |
|---|---|---|
| Incident lifecycle | Create/join/leave/end transitions | Compare UI state with API and persisted event |
| Authorization | Incident-scoped access | Attempt cross-incident REST and socket access |
| Presence | Participants join/leave/connect/disconnect correctly | Compare independent browser sessions with participant list |
| Geospatial | Marker corresponds to source coordinates | Compare rendered map entity position with known fixture/API coordinate |
| Telemetry | Displayed values belong to the correct drone | Correlate source device ID, payload and selected device |
| Freshness | Live/Delayed/Stale/Disconnected/Unavailable is correct | Controlled update timestamps and connection state |
| Video | Actual frames progress | Sample video frames or inspect frame-change signal over interval |
| Collaboration | Chat/observations/annotations arrive exactly once to intended recipients | Multi-context event and persistence comparison |
| Event history | Sequence and timestamps preserve order | Compare accepted actions to ordered history |
| Reconnection | State resynchronises without duplicate actions | Disconnect/reconnect and compare event IDs/state |
| Responsive UI | Core actions remain usable at mobile viewport | Playwright viewport and interaction checks |
| Performance | Critical workflows stay within agreed limits | Measure response/update latency under controlled load |

## Freshness model
The product must expose exactly these states:
- `Live`: updates are arriving within the agreed live threshold.
- `Delayed`: updates are arriving but exceed the live threshold.
- `Stale`: no recent update; last known value remains visible and is marked old.
- `Disconnected`: source or viewer connection is lost.
- `Unavailable`: source never existed, was removed or does not provide the field.

Do not finalise numeric thresholds until simulator cadence and update behaviour are measured. Define one shared policy and test boundaries (just below, exactly at and just above each threshold). Track freshness per attribute/source where necessary.

## Oracle quality rules
- Independent input source: expected coordinates/time/event should not be read from the same UI value being tested.
- Deterministic setup: control timestamps, fixtures and fault duration.
- Explainable verdict: include expected, actual and evidence.
- Avoid pixel-only assertions for semantic behaviour.
