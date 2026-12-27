# Independent QA Architecture

## Principle
Test the application as a user would experience it. The QA system must not simply inspect source code or read the injected-bug configuration.

## Proposed components
- **Scenario planner:** selects a requirement-based scenario and preconditions.
- **Browser executor:** Playwright drives one or more real browser contexts.
- **API observer:** checks supported API responses and records relevant event traffic.
- **Correctness oracles:** deterministic checks for measurable facts.
- **Exploratory agent:** proposes additional actions and investigates unexpected states.
- **Diagnostic agent:** explains likely causes using collected evidence, without receiving hidden injector state.
- **Reporter:** emits pass/fail/inconclusive results with reproducible evidence.

## Information boundary
The injector may know which fault it enables. The tester must not receive:
- Bug ID or bug description.
- Injector environment variables or configuration.
- Source-code branch/name that reveals the defect.
- Expected failure outcome tied to the active bug.

The tester may receive product requirements, app URL, user roles/fixtures, generic scenario catalogue and permitted observation tools.

## Verdict model
- `PASS`: expected behaviour verified.
- `FAIL`: deterministic oracle or reproducible user-visible evidence demonstrates a requirement violation.
- `INCONCLUSIVE`: environment or evidence is insufficient. Do not report this as a product defect.
- `BLOCKED`: precondition could not be established.

LLM confidence alone must not turn an observation into a FAIL. The reporter must link evidence and the requirement ID.

## Evidence
For every run capture:
- Run ID and timestamp.
- Build/commit and environment.
- Scenario and requirement IDs.
- Browser version and viewport.
- Screenshots and Playwright trace.
- Relevant API/socket observations.
- Oracle inputs, expected result and actual result.
- Verdict, explanation and reproducibility notes.

## Cost and flakiness controls
- Run fast deterministic smoke tests on every change.
- Run broader Level 2/3 tests at phase gates or scheduled checkpoints.
- Reuse fixtures and avoid arbitrary sleeps; wait for observable conditions.
- Keep LLM calls bounded to exploration/diagnosis, not every assertion.
- Cache static scenario knowledge, not mutable application truth.
- Retry only known transient infrastructure failures; never retry away a product defect.
- Track false positives and flaky tests explicitly.
