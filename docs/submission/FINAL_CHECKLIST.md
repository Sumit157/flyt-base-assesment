# Final Submission Checklist

## Product
- [ ] Fresh clone can be set up using documented commands.
- [ ] Docker services start reliably.
- [ ] Incident create/join/leave/end verified.
- [ ] Incident-scoped access and closure revocation verified.
- [ ] Multiple browser users share state.
- [ ] Map and drone data are correct.
- [ ] All five freshness states are represented and tested.
- [ ] Video freshness checks frame progression.
- [ ] Chat, observations and annotations work.
- [ ] History, late joining and read-only review work.
- [ ] Responsive mobile experience checked.

## QA system
- [ ] Tests interact with the running product.
- [ ] Level 1, 2 and 3 scenarios included.
- [ ] Correctness oracles have independent inputs.
- [ ] Healthy baseline passes repeatedly.
- [ ] Tester is blind to active bug identity.
- [ ] Each injected bug is independently switchable.
- [ ] Each injected bug has reproducible evidence.
- [ ] Recovery after disabling each bug is verified.
- [ ] False positives and inconclusive runs are reported honestly.

## Engineering
- [ ] Relevant tests pass.
- [ ] No secrets committed.
- [ ] No unrelated changes.
- [ ] Documentation and `current_state.md` are current.
- [ ] Known limitations are documented.
- [ ] Git working tree and commit state reviewed.

## Submission
- [ ] Design document is two pages maximum.
- [ ] Demo video is ten minutes maximum.
- [ ] Demo shows product architecture and agentic testing.
- [ ] Demo includes a bug detection example.
- [ ] Tools/models and simplifications are accurately described.
- [ ] Links/files are accessible to the evaluator.
