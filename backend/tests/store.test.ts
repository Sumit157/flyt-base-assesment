import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { IncidentClosedError, JsonlEventStore } from '../src/incident/store';

const dirs: string[] = [];
function tempDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'cockpit-store-test-'));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const cred = () => randomBytes(32).toString('base64url');
const expires = () => new Date(Date.now() + 60_000).toISOString();

function createIncident(store: JsonlEventStore, name = 'Fire') {
  const incidentId = randomUUID();
  const ownerCred = cred();
  store.append({
    incidentId,
    type: 'incident.created',
    payload: {
      requestId: randomUUID(),
      name,
      owner: { participantId: randomUUID(), displayName: 'Ana', role: 'owner', sessionHash: sha(ownerCred) },
    },
  });
  return { incidentId, ownerCred };
}

function inviteCreated(store: JsonlEventStore, incidentId: string, tokenHash: string) {
  const inviteId = randomUUID();
  store.append({
    incidentId,
    type: 'invite.created',
    payload: { inviteId, role: 'participant', tokenHash, expiresAt: expires() },
  });
  return inviteId;
}

function eventLines(file: string): { sequence: number; [k: string]: unknown }[] {
  return readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as { sequence: number });
}

describe('JsonlEventStore', () => {
  it('assigns monotonic gapless sequences and rebuilds session/request/invite indexes', () => {
    const dir = tempDir();
    const store = new JsonlEventStore(dir);
    const { incidentId, ownerCred } = createIncident(store);

    const joinCred = cred();
    const requestId = randomUUID();
    store.append({
      incidentId,
      type: 'participant.joined',
      payload: {
        requestId,
        participantId: randomUUID(),
        displayName: 'Ben',
        role: 'participant',
        sessionHash: sha(joinCred),
        inviteId: randomUUID(),
      },
    });
    const inviteId = inviteCreated(store, incidentId, sha('invite-token'));

    const state = store.state(incidentId)!;
    expect(state.lastSequence).toBe(3);
    expect(state.incident.status).toBe('open');
    expect(state.participants.size).toBe(2);
    expect(state.invites.get(inviteId)).toBeDefined();

    expect(store.findSession(sha(ownerCred))?.incidentId).toBe(incidentId);
    expect(store.findSession(sha(joinCred))?.incidentId).toBe(incidentId);
    expect(store.findRequest(requestId)?.incidentId).toBe(incidentId);
    expect(store.findInvite(sha('invite-token'))?.inviteId).toBe(inviteId);

    const file = join(dir, 'incidents', incidentId, 'events.jsonl');
    expect(eventLines(file).map((e) => e.sequence)).toEqual([1, 2, 3]);
  });

  it('serialises concurrent appends into exactly 1..N sequences', async () => {
    const dir = tempDir();
    const store = new JsonlEventStore(dir);
    const { incidentId } = createIncident(store); // sequence 1

    await Promise.all(
      Array.from({ length: 9 }, (_, i) =>
        Promise.resolve().then(() =>
          store.append({
            incidentId,
            type: 'invite.created',
            payload: { inviteId: randomUUID(), role: 'participant', tokenHash: sha(`t${i}`), expiresAt: expires() },
          }),
        ),
      ),
    );

    expect(store.state(incidentId)!.lastSequence).toBe(10);
    const file = join(dir, 'incidents', incidentId, 'events.jsonl');
    expect(eventLines(file).map((e) => e.sequence)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('refuses every append once the incident has ended', () => {
    const dir = tempDir();
    const store = new JsonlEventStore(dir);
    const { incidentId } = createIncident(store);
    store.append({ incidentId, type: 'incident.ended', payload: { endedBy: 'x' } });

    expect(() => inviteCreated(store, incidentId, sha('late'))).toThrow(IncidentClosedError);
    expect(store.state(incidentId)!.incident.status).toBe('closed');
    expect(store.state(incidentId)!.incident.endedAt).toBeTruthy();
  });

  it('drops a torn final line, keeps every valid event and continues the sequence', () => {
    const dir = tempDir();
    let store = new JsonlEventStore(dir);
    const { incidentId } = createIncident(store); // 1
    inviteCreated(store, incidentId, sha('a')); // 2
    const file = join(dir, 'incidents', incidentId, 'events.jsonl');
    appendFileSync(file, '{"incidentId":"torn","sequence":3,"type":"part'); // crash mid-write

    store = new JsonlEventStore(dir);
    expect(store.state(incidentId)!.lastSequence).toBe(2);
    expect(store.state(incidentId)!.invites.size).toBe(1);

    inviteCreated(store, incidentId, sha('b')); // continues at 3
    expect(store.state(incidentId)!.lastSequence).toBe(3);
    const lines = readFileSync(file, 'utf8').trim().split('\n');
    expect(lines).toHaveLength(3);
    for (const line of lines) expect(() => JSON.parse(line)).not.toThrow();
  });

  it('fails startup on a corrupt line in the middle of the file', () => {
    const dir = tempDir();
    const store = new JsonlEventStore(dir);
    const { incidentId } = createIncident(store); // 1
    inviteCreated(store, incidentId, sha('a')); // 2
    const file = join(dir, 'incidents', incidentId, 'events.jsonl');
    const lines = readFileSync(file, 'utf8').trim().split('\n');
    writeFileSync(file, `${lines[0]}\nNOT JSON AT ALL\n${lines[1]}\n`);

    expect(() => new JsonlEventStore(dir)).toThrow(/corrupt/);
  });

  it('fails startup when a line is missing (sequence gap)', () => {
    const dir = tempDir();
    const store = new JsonlEventStore(dir);
    const { incidentId } = createIncident(store); // 1
    inviteCreated(store, incidentId, sha('a')); // 2
    inviteCreated(store, incidentId, sha('b')); // 3
    const file = join(dir, 'incidents', incidentId, 'events.jsonl');
    const lines = readFileSync(file, 'utf8').trim().split('\n');
    writeFileSync(file, `${lines[0]}\n${lines[2]}\n`); // line 2 removed

    expect(() => new JsonlEventStore(dir)).toThrow(/sequence gap/);
  });

  it('surfaces append failures instead of silently dropping events', () => {
    const dir = tempDir();
    const blocker = join(dir, 'not-a-directory');
    writeFileSync(blocker, 'x');
    const store = new JsonlEventStore(blocker); // replay finds nothing
    expect(() => createIncident(store)).toThrow(); // mkdir under a file must fail loudly
  });
});
