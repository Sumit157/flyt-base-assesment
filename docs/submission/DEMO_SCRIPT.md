# Demo Video Plan — Maximum 10 Minutes

Use your own voice. Demonstrate the actual running build. Do not narrate features that are not implemented.

Suggested sequence:
1. **0:00–0:45 — Context:** Explain the incident response problem and what the application solves.
2. **0:45–2:00 — Architecture:** Show the main architecture and how the starter simulator feeds the product.
3. **2:00–4:30 — Product workflow:** Create an incident, join from another browser, show participants, map, drone telemetry/video and collaboration.
4. **4:30–5:45 — History and resilience:** Demonstrate late joining, reconnect or closed incident review, depending on what is implemented.
5. **5:45–6:45 — QA architecture:** Explain how the independent tester interacts with the running app and how correctness is judged.
6. **6:45–8:45 — Bug detection:** Show healthy baseline, enable one injected defect without telling the tester which one, run the same QA system and inspect its evidence.
7. **8:45–9:30 — Engineering decisions:** Explain key trade-offs, simplifications and limitations.
8. **9:30–10:00 — Close:** Summarise what is verified and what would be improved next.

## Recording checklist
- Clean browser profile and readable viewport.
- Close unrelated tabs and notifications.
- Confirm Docker services and map/video connectivity.
- Reset simulator and clear all faults.
- Run healthy baseline first.
- Have a known-good recovery path.
- Show actual evidence/report, not only terminal output.
- Keep the final video within the required duration.
