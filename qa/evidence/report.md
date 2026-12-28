# QA Evaluation Report

Generated: 2026-12-28T05:25:51.330Z  
Final bug batches: `B1798432757937`, `B1798434176547` · runs: 28 final / 48 development

## Metrics (final evaluation set)

| Metric | Value |
|---|---|
| Single-bug detection rate | 100.0% (20/20) |
| Overall bug-run detection rate | 100.0% (24/24) |
| False-positive rate (baseline checks) | 0.0% (0/68) |
| Explorer false positives | 0 |
| False-negative rate | 0.0% |
| Diagnostic reproduction success | 100.0% (2/2 confirmed-defect) |
| Evidence completeness | 100.0% (28/28 runs) |
| Run-to-run consistency (bug detected in every run) | 100.0% |
| Avg. time to first detection | 10.2s |
| Model usage / approx. cost | 0 LLM calls · $0.00 (deterministic agents) |

## Bug-by-bug detection matrix (final batch)

| Injected bug | Runs | Detected | Oracles that caught it | Avg time to detection | Diagnostic agent | Explorer anomalies |
|---|---|---|---|---|---|---|
| `battery-drop` | 2 | 2/2 | O3-freshness-live(2/2), O4-telemetry-flow(2/2), O13-environment-self-report(2/2) | 8.5s | 2/2 confirmed-defect (max confidence 0.70) | 2 |
| `chat-to-sender-only` | 2 | 2/2 | O6-collab-delivery(2/2), UI3-chat-cross-browser(2/2) | 11.7s | no anomaly surfaced to diagnostic agent | 0 |
| `closed-writable` | 2 | 2/2 | O1-lifecycle(2/2) | 0.1s | no anomaly surfaced to diagnostic agent | 0 |
| `collab-cross-incident` | 2 | 2/2 | O10-cross-incident-isolation(2/2) | 17.6s | no anomaly surfaced to diagnostic agent | 0 |
| `gap-loses-latest` | 2 | 2/2 | O9-reconnect-recovery(2/2) | 15.0s | no anomaly surfaced to diagnostic agent | 0 |
| `image-size-unchecked` | 2 | 2/2 | O7-image-validation(2/2) | 11.9s | no anomaly surfaced to diagnostic agent | 0 |
| `live-seq-regression` | 2 | 2/2 | O6-wire-sequence(2/2) | 11.5s | no anomaly surfaced to diagnostic agent | 0 |
| `presence-on-join` | 2 | 2/2 | O2b-join-presence(2/2), UI2-presence(2/2) | 3.3s | no anomaly surfaced to diagnostic agent | 0 |
| `restricted-any-role` | 2 | 2/2 | O5-annotations(2/2) | 7.8s | no anomaly surfaced to diagnostic agent | 0 |
| `video-says-off` | 2 | 2/2 | O8-video-availability(2/2), O11-frame-progression(1/2) | 14.1s | no anomaly surfaced to diagnostic agent | 0 |

## Combination runs

| Run | Injected | Detected | Oracles that caught it |
|---|---|---|---|
| `B1798432757937-combo-chat-to-sender-only+presence-on-join` | chat-to-sender-only + presence-on-join | yes | O2b-join-presence, O6-collab-delivery, UI2-presence, UI3-chat-cross-browser |
| `B1798432757937-combo-live-seq-regression+gap-loses-latest` | live-seq-regression + gap-loses-latest | yes | O6-wire-sequence, O9-reconnect-recovery |
| `B1798434176547-combo-chat-to-sender-only+presence-on-join` | chat-to-sender-only + presence-on-join | yes | O2b-join-presence, O6-collab-delivery, UI2-presence, UI3-chat-cross-browser |
| `B1798434176547-combo-live-seq-regression+gap-loses-latest` | live-seq-regression + gap-loses-latest | yes | O6-wire-sequence, O9-reconnect-recovery |

## Healthy baselines (false-positive check)

| Run | Stage | Oracle fails | Explorer anomalies | FP list |
|---|---|---|---|---|
| `A-baseline` | development | 0 | 0 | — |
| `A-baseline2` | development | 1 | 0 | O2b-join-presence |
| `A-baseline3` | development | 0 | 0 | — |
| `A-baseline4` | development | 0 | 0 | — |
| `C1798428271649-recovery` | development | 1 | 0 | UI-suite |
| `A-baseline5` | development | 1 | 0 | UI3-chat-cross-browser |
| `A-baseline6` | development | 1 | 0 | UI3-chat-cross-browser |
| `A-baseline7` | development | 1 | 0 | UI3-chat-cross-browser |
| `A-baseline8` | development | 1 | 0 | UI3-chat-cross-browser |
| `A-baseline9` | development | 1 | 0 | UI3-chat-cross-browser |
| `A-baseline10` | development | 0 | 0 | — |
| `C1798431283390-recovery` | development | 0 | 0 | — |
| `A-baseline11` | final | 0 | 0 | — |
| `C1798432757937-recovery` | final | 0 | 0 | — |
| `A-baseline12` | final | 0 | 0 | — |
| `C1798434176547-recovery` | final | 0 | 0 | — |

## All bug runs

| Run | Stage | Injected | Fails | Failed oracles | First fail | Evidence |
|---|---|---|---|---|---|---|
| `B-bugs-1798392280300-presence-on-join` | development | presence-on-join | 0 | — | n/a | 3/3, 0 shots |
| `B-bugs-1798392280300-chat-to-sender-only` | development | chat-to-sender-only | 1 | O6-collab-delivery | 10.4s | 3/3, 0 shots |
| `B-bugs-1798392280300-collab-cross-incident` | development | collab-cross-incident | 1 | O10-cross-incident-isolation | 15.3s | 3/3, 0 shots |
| `B-bugs-1798392280300-live-seq-regression` | development | live-seq-regression | 1 | O6-wire-sequence | 10.5s | 3/3, 0 shots |
| `B-bugs-1798392280300-gap-loses-latest` | development | gap-loses-latest | 1 | O9-reconnect-recovery | 13.3s | 3/3, 0 shots |
| `B-bugs-1798392280300-closed-writable` | development | closed-writable | 1 | O1-lifecycle | 0.2s | 3/3, 0 shots |
| `B-bugs-1798392280300-restricted-any-role` | development | restricted-any-role | 1 | O5-annotations | 6.4s | 3/3, 0 shots |
| `B-bugs-1798392280300-image-size-unchecked` | development | image-size-unchecked | 1 | O7-image-validation | 11.6s | 3/3, 0 shots |
| `B-bugs-1798392280300-video-says-off` | development | video-says-off | 0 | — | n/a | 3/3, 0 shots |
| `B-bugs-1798392280300-battery-drop` | development | battery-drop | 3 | O3-freshness-live, O4-telemetry-flow, O13-environment-self-report | 6.4s | 3/3, 0 shots |
| `B-video-recheck` | development | video-says-off | 1 | O8-video-availability | 13.5s | 3/3, 0 shots |
| `B-presence-recheck` | development | presence-on-join | 1 | O2b-join-presence | 3.4s | 3/3, 0 shots |
| `B1798428271649-presence-on-join` | development | presence-on-join | 3 | O2b-join-presence, UI2-presence, UI3-chat-cross-browser | 3.1s | 3/3, 4 shots |
| `B1798428271649-chat-to-sender-only` | development | chat-to-sender-only | 2 | O6-collab-delivery, UI3-chat-cross-browser | 11.3s | 3/3, 5 shots |
| `B1798428271649-collab-cross-incident` | development | collab-cross-incident | 2 | O10-cross-incident-isolation, UI-suite | 15.5s | 3/3, 4 shots |
| `B1798428271649-live-seq-regression` | development | live-seq-regression | 1 | O6-wire-sequence | 11.3s | 3/3, 6 shots |
| `B1798428271649-gap-loses-latest` | development | gap-loses-latest | 2 | O9-reconnect-recovery, UI-suite | 14.2s | 3/3, 4 shots |
| `B1798428271649-closed-writable` | development | closed-writable | 2 | O1-lifecycle, UI-suite | 0.1s | 3/3, 4 shots |
| `B1798428271649-restricted-any-role` | development | restricted-any-role | 1 | O5-annotations | 7.8s | 3/3, 6 shots |
| `B1798428271649-image-size-unchecked` | development | image-size-unchecked | 2 | O7-image-validation, UI-suite | 11.9s | 3/3, 4 shots |
| `B1798428271649-video-says-off` | development | video-says-off | 2 | O8-video-availability, UI-suite | 13.6s | 3/3, 4 shots |
| `B1798428271649-battery-drop` | development | battery-drop | 4 | O3-freshness-live, O4-telemetry-flow, O13-environment-self-report, UI-suite | 7.6s | 3/3, 3 shots |
| `B1798428271649-combo-chat-to-sender-only+presence-on-join` | development | chat-to-sender-only+presence-on-join | 3 | O2b-join-presence, O6-collab-delivery, UI-suite | 3.1s | 3/3, 4 shots |
| `B1798428271649-combo-live-seq-regression+gap-loses-latest` | development | live-seq-regression+gap-loses-latest | 3 | O6-wire-sequence, O9-reconnect-recovery, UI-suite | 11.2s | 3/3, 4 shots |
| `B1798431283390-presence-on-join` | development | presence-on-join | 2 | O2b-join-presence, UI2-presence | 3.1s | 3/3, 4 shots |
| `B1798431283390-chat-to-sender-only` | development | chat-to-sender-only | 2 | O6-collab-delivery, UI3-chat-cross-browser | 11.5s | 3/3, 4 shots |
| `B1798431283390-collab-cross-incident` | development | collab-cross-incident | 1 | O10-cross-incident-isolation | 15.5s | 3/3, 5 shots |
| `B1798431283390-live-seq-regression` | development | live-seq-regression | 2 | O6-wire-sequence, UI3-chat-cross-browser | 11.6s | 3/3, 3 shots |
| `B1798431283390-gap-loses-latest` | development | gap-loses-latest | 1 | O9-reconnect-recovery | 14.4s | 3/3, 3 shots |
| `B1798431283390-closed-writable` | development | closed-writable | 2 | O1-lifecycle, UI3-chat-cross-browser | 0.1s | 3/3, 4 shots |
| `B1798431283390-restricted-any-role` | development | restricted-any-role | 1 | O5-annotations | 7.7s | 3/3, 4 shots |
| `B1798431283390-image-size-unchecked` | development | image-size-unchecked | 2 | O7-image-validation, UI3-chat-cross-browser | 11.9s | 3/3, 3 shots |
| `B1798431283390-video-says-off` | development | video-says-off | 1 | O8-video-availability | 13.8s | 3/3, 6 shots |
| `B1798431283390-battery-drop` | development | battery-drop | 3 | O3-freshness-live, O4-telemetry-flow, O13-environment-self-report | 7.7s | 3/3, 6 shots |
| `B1798431283390-combo-chat-to-sender-only+presence-on-join` | development | chat-to-sender-only+presence-on-join | 4 | O2b-join-presence, O6-collab-delivery, UI2-presence, UI3-chat-cross-browser | 3.1s | 3/3, 4 shots |
| `B1798431283390-combo-live-seq-regression+gap-loses-latest` | development | live-seq-regression+gap-loses-latest | 2 | O6-wire-sequence, O9-reconnect-recovery | 11.7s | 3/3, 5 shots |
| `B1798432757937-presence-on-join` | final | presence-on-join | 2 | O2b-join-presence, UI2-presence | 3.2s | 3/3, 6 shots |
| `B1798432757937-chat-to-sender-only` | final | chat-to-sender-only | 2 | O6-collab-delivery, UI3-chat-cross-browser | 11.3s | 3/3, 6 shots |
| `B1798432757937-collab-cross-incident` | final | collab-cross-incident | 1 | O10-cross-incident-isolation | 15.8s | 3/3, 6 shots |
| `B1798432757937-live-seq-regression` | final | live-seq-regression | 1 | O6-wire-sequence | 11.2s | 3/3, 6 shots |
| `B1798432757937-gap-loses-latest` | final | gap-loses-latest | 1 | O9-reconnect-recovery | 14.2s | 3/3, 6 shots |
| `B1798432757937-closed-writable` | final | closed-writable | 1 | O1-lifecycle | 0.1s | 3/3, 6 shots |
| `B1798432757937-restricted-any-role` | final | restricted-any-role | 1 | O5-annotations | 7.8s | 3/3, 6 shots |
| `B1798432757937-image-size-unchecked` | final | image-size-unchecked | 1 | O7-image-validation | 11.5s | 3/3, 6 shots |
| `B1798432757937-video-says-off` | final | video-says-off | 1 | O8-video-availability | 13.7s | 3/3, 6 shots |
| `B1798432757937-battery-drop` | final | battery-drop | 3 | O3-freshness-live, O4-telemetry-flow, O13-environment-self-report | 7.5s | 3/3, 6 shots |
| `B1798432757937-combo-chat-to-sender-only+presence-on-join` | final | chat-to-sender-only+presence-on-join | 4 | O2b-join-presence, O6-collab-delivery, UI2-presence, UI3-chat-cross-browser | 3.3s | 3/3, 6 shots |
| `B1798432757937-combo-live-seq-regression+gap-loses-latest` | final | live-seq-regression+gap-loses-latest | 2 | O6-wire-sequence, O9-reconnect-recovery | 11.2s | 3/3, 6 shots |
| `B1798434176547-presence-on-join` | final | presence-on-join | 2 | O2b-join-presence, UI2-presence | 3.4s | 3/3, 8 shots |
| `B1798434176547-chat-to-sender-only` | final | chat-to-sender-only | 2 | O6-collab-delivery, UI3-chat-cross-browser | 12.2s | 3/3, 8 shots |
| `B1798434176547-collab-cross-incident` | final | collab-cross-incident | 1 | O10-cross-incident-isolation | 19.4s | 3/3, 8 shots |
| `B1798434176547-live-seq-regression` | final | live-seq-regression | 1 | O6-wire-sequence | 11.7s | 3/3, 8 shots |
| `B1798434176547-gap-loses-latest` | final | gap-loses-latest | 1 | O9-reconnect-recovery | 15.8s | 3/3, 8 shots |
| `B1798434176547-closed-writable` | final | closed-writable | 1 | O1-lifecycle | 0.2s | 3/3, 8 shots |
| `B1798434176547-restricted-any-role` | final | restricted-any-role | 1 | O5-annotations | 7.9s | 3/3, 8 shots |
| `B1798434176547-image-size-unchecked` | final | image-size-unchecked | 1 | O7-image-validation | 12.4s | 3/3, 8 shots |
| `B1798434176547-video-says-off` | final | video-says-off | 2 | O8-video-availability, O11-frame-progression | 14.5s | 3/3, 7 shots |
| `B1798434176547-battery-drop` | final | battery-drop | 3 | O3-freshness-live, O4-telemetry-flow, O13-environment-self-report | 9.4s | 3/3, 8 shots |
| `B1798434176547-combo-chat-to-sender-only+presence-on-join` | final | chat-to-sender-only+presence-on-join | 4 | O2b-join-presence, O6-collab-delivery, UI2-presence, UI3-chat-cross-browser | 3.5s | 3/3, 8 shots |
| `B1798434176547-combo-live-seq-regression+gap-loses-latest` | final | live-seq-regression+gap-loses-latest | 2 | O6-wire-sequence, O9-reconnect-recovery | 12.0s | 3/3, 8 shots |

## False-positive analysis

- **Final evaluation set: 0 false positive in 68 baseline checks** — the four final healthy runs (A-baseline11, A-baseline12 and the two recovery rounds) are all fully green.
- Development-stage FPs (O2b once, UI3-chat-cross-browser five times, plus grouped `UI-suite` entries) were **harness flakiness, not oracle error**: external map tiles + WHEP decode saturating the Playwright renderer, animated screenshots timing out, chat submit timing, and roster rows miscounted as presence. Fixed in the harness (origin blocking, `animations:"disabled"` screenshots, Enter-key chat submit, per-phase isolation + one retry, `.presence-dot` counting) — no oracle was weakened to remove a false positive.
- No explorer false positive occurred in any run (0 across all baselines and bug runs).

## Evidence and reproduction

- **Per-run evidence:** `qa/evidence/runs/<runId>/` — `result.json` (every oracle verdict with expected/actual/evidence), `runner.log`, `observations.json`, `explorer-prompt.txt` (auditable agent input), `diagnosis-*.json`, `screenshots/*.png`.
- **Machine-readable summary:** `qa/evidence/report.json` (this report as JSON).
- **Reproduce one blind round** (stack running, all toggles OFF first: `curl -X DELETE localhost:4000/api/control/bug`): `cd qa && node src/orchestrator.js <runId> --bug <bug-id>`; healthy round: `--baseline`; full matrix: `node src/run-matrix.js`; regenerate this report: `node src/report.js`.

## Limitations and future improvements

- **Scope gaps:** viewport/responsive (L1-006) and performance (L3-010) catalogue rows are untested; unknown-field handling (L2-004) is covered by product tests only.
- **Agents are deterministic scripts (0 LLM calls, $0):** no model-driven exploration — the diagnostic reproduction metric rests on the single anomaly battery-drop surfaced (2/2 confirmed-defect, n=2). Confidence scores are heuristics.
- **Development-stage false positives** (table above) are kept in the record, labelled `development`; only the two latest batches and four healthy runs count toward the final metrics.
- **Browser phases block external map tiles and idle WHEP** except in the frame-progression phase, to keep the renderer responsive; full visual fidelity of tiles is therefore not asserted.
- **Future:** viewport + performance scenarios, more bug combinations, evidence upload pipeline.
