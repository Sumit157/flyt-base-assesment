# ADR-001 — JSONL append-only event store

- **Status:** Accepted (approved in Phase 2 plan, 2026-12-27)
- **Date:** 2026-12-27
- **Approver:** Project owner

## Context

Phase 2 needs durable incident state that survives backend restarts, ordered per-incident
event sequences, safe handling of incomplete writes, and no new runtime dependencies or
services. The backend runs Node 20.20.2 on `node:20-alpine` (musl), where the built-in
`node:sqlite` module is unavailable (Node ≥ 22.5), and native SQLite drivers would require
a build toolchain in the Docker image.

## Decision

Store all incident state as an **append-only JSONL event log**, one file per incident:

```text
data/incidents/{incidentId}/events.jsonl   # git-ignored, bind-mounted ./data:/app/backend/data
```

- Each logical operation appends exactly one JSON line using the shared event envelope
  (`incidentId`, `sequence`, `eventId`, `type`, `occurredAt`, `receivedAt`, `actorId?`, `payload`).
- `sequence` is assigned inside a **synchronous** append (`appendFileSync`), so concurrent
  requests serialise naturally in Node's single thread; sequences are monotonic and gapless.
- **No mutex, no fsync** — process/container restart durability comes from the OS page cache.
  `shortcut:` at the write site records the upgrade path (queue + fsync) if Phase 3 event
  volume (chat) ever needs it.
- **Replay at startup** scans every `events.jsonl`, rebuilds all state in memory
  (incidents, participants, invites, session-hash index, requestId index, lastSequence),
  tolerates a **torn final line** (truncated away; prior valid events preserved), and
  **fails startup** on a corrupt line in the middle of a file.
- A failed append is surfaced as an error (`500 store_error`), never silently ignored;
  the torn-tail handler cleans any partial line on the next replay.
- Once `incident.ended` is committed, `append()` rejects further writes for that incident
  (store-level guard beneath the API check).
- Storage is hidden behind one small interface (`append`, `replay`, `isClosed`) with a single
  `JsonlEventStore` implementation, so SQLite can be substituted later without touching services.

## Alternatives considered

- **`better-sqlite3` (native):** rejected — musl has no prebuilt binary; needs
  `python3/make/g++` build stage, larger image, longer rebuilds.
- **WASM SQLite (`node-sqlite3-wasm`):** viable fallback — real SQL, one pure-JS dep —
  but rejected for Phase 2: a new runtime dependency with no query need at demo scale.
- **`lowdb`/generic JSON file store:** rejected — rewrite-in-place conflicts with
  append-only immutability and crash safety.
- **External DB (Postgres/Redis):** rejected — new service, violates assessment scope.

## Consequences and trade-offs

- Zero new dependencies; state is inspectable (`type data/incidents/*/events.jsonl`) and
  backed up by copying `data/`.
- Full replay at boot is O(total events) — fine below ~10⁵ events; `shortcut:` marks the
  snapshot upgrade path if history grows.
- Single-process assumption: one backend instance owns all writes; multi-replica would need
  the SQLite escape hatch.
- No ad-hoc cross-incident queries in memory; add them only when a requirement needs them.

## Security / reliability implications

- `data/` is git-ignored — session/invite hashes never enter the repository.
- No fsync: power-loss durability is out of scope (accepted assessment trade-off);
  process restarts are fully covered.

## Verification plan

Test 11 (restart restores full state incl. requestId index; torn final line tolerated;
mid-file corruption fails startup; append to bad path throws; N concurrent appends →
sequences exactly 1..N) plus test 3 (create-retry after restart).
