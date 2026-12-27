import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

let clock = Date.now();
const dataDir = mkdtempSync(join(tmpdir(), 'cockpit-incidents-test-'));
let app: ReturnType<typeof createApp>;

const cred = () => randomBytes(32).toString('base64url');
const rid = () => randomUUID();
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const auth = (c: string) => ['Authorization', `Bearer ${c}`] as const;

beforeAll(() => {
  app = createApp({
    simSharedSecret: 'sim-secret',
    simUrl: 'http://127.0.0.1:1',
    corsOrigin: ['*'],
    orgId: 'flytbase',
    videoApiUrl: 'http://127.0.0.1:1',
    videoRtspInternal: 'rtsp://localhost:8554',
    videoWhepPublicUrl: 'http://localhost:8889',
    videoSampleFiles: ['/samples/sample-1.mp4'],
    dataDir,
    now: () => clock,
    inviteTtlSeconds: 60, // keeps the expiry-boundary test fast
  });
});

afterAll(() => {
  rmSync(dataDir, { recursive: true, force: true });
});

async function createIncident(over: Record<string, unknown> = {}) {
  const body = { name: 'Fire', displayName: 'Ana', credential: cred(), requestId: rid(), ...over };
  const res = await request(app.app).post('/api/incidents').send(body);
  return { res, id: res.body?.incident?.id as string, credential: body.credential as string, body };
}

async function makeInvite(incidentId: string, ownerCred: string, body: Record<string, unknown> = {}) {
  return request(app.app).post(`/api/incidents/${incidentId}/invites`).set(...auth(ownerCred)).send(body);
}

async function joinWith(incidentId: string, token: string, over: Record<string, unknown> = {}) {
  void incidentId; // join is token-addressed; the id documents which incident the token should belong to
  const body = { displayName: 'Ben', credential: cred(), requestId: rid(), token, ...over };
  const res = await request(app.app).post('/api/incidents/join').send(body);
  return { res, id: res.body?.participant?.id as string, credential: body.credential as string, body };
}

function incidentDirs(): string[] {
  const root = join(dataDir, 'incidents');
  return existsSync(root) ? readdirSync(root) : [];
}

describe('incident creation (FR-1.1)', () => {
  it('creates an incident with the creator as owner', async () => {
    const { res, credential } = await createIncident();
    expect(res.status).toBe(201);
    expect(res.body.incident).toMatchObject({ name: 'Fire', status: 'open' });
    expect(res.body.incident.ownerParticipantId).toBe(res.body.participant.id);
    expect(res.body.participant).toMatchObject({ displayName: 'Ana', role: 'owner' });
    expect(res.body).not.toHaveProperty('invite'); // no embedded invite (S2 simplification)

    const view = await request(app.app).get(`/api/incidents/${res.body.incident.id}`).set(...auth(credential));
    expect(view.status).toBe(200);
    expect(view.body.participants).toHaveLength(1);
  });

  it('rejects malformed create bodies', async () => {
    expect((await request(app.app).post('/api/incidents').send({ displayName: 'Ana', credential: cred(), requestId: rid() })).status).toBe(400);
    expect((await request(app.app).post('/api/incidents').send({ name: 'X', displayName: 'Ana', credential: 'short', requestId: rid() })).status).toBe(400);
    expect((await request(app.app).post('/api/incidents').send({ name: 'X', displayName: 'Ana', credential: cred() })).status).toBe(400);
  });
});

describe('joining (FR-1.2, FR-1.3)', () => {
  it('joins through an invite code with the role from the invite', async () => {
    const owner = await createIncident();
    const invite = await makeInvite(owner.id, owner.credential);
    expect(invite.status).toBe(201);

    const joiner = await joinWith(owner.id, invite.body.invite.code);
    expect(joiner.res.status).toBe(201);
    expect(joiner.res.body.participant).toMatchObject({ displayName: 'Ben', role: 'participant' });

    const roster = await request(app.app).get(`/api/incidents/${owner.id}`).set(...auth(joiner.credential));
    expect(roster.status).toBe(200);
    expect(roster.body.participants).toHaveLength(2);
    expect(roster.body.participants.map((p: { displayName: string }) => p.displayName)).toEqual(['Ana', 'Ben']);
  });

  it('propagates a non-default invite role', async () => {
    const owner = await createIncident();
    const invite = await makeInvite(owner.id, owner.credential, { role: 'operator' });
    const joiner = await joinWith(owner.id, invite.body.invite.code);
    expect(joiner.res.body.participant.role).toBe('operator');
  });

  it('rejects an invalid invite token', async () => {
    const owner = await createIncident();
    const bad = await joinWith(owner.id, 'not-a-real-token');
    expect(bad.res.status).toBe(403);
    expect(bad.res.body).toEqual({ error: 'invite_invalid' });

    const missing = await joinWith(owner.id, randomUUID());
    expect(missing.res.status).toBe(403);
    expect(missing.res.body).toEqual({ error: 'invite_invalid' });
  });

  it('is idempotent for a retried join (same requestId and credential)', async () => {
    const owner = await createIncident();
    const invite = await makeInvite(owner.id, owner.credential);
    const first = await joinWith(owner.id, invite.body.invite.code);
    const retry = await request(app.app).post('/api/incidents/join').send(first.body);
    expect(retry.status).toBe(201);
    expect(retry.body.participant.id).toBe(first.id);

    const roster = await request(app.app).get(`/api/incidents/${owner.id}`).set(...auth(owner.credential));
    expect(roster.body.participants).toHaveLength(2); // no duplicate roster row
  });

  it('does not duplicate a participant when the same credential re-joins with a new requestId', async () => {
    const owner = await createIncident();
    const invite = await makeInvite(owner.id, owner.credential);
    const first = await joinWith(owner.id, invite.body.invite.code);
    const again = await joinWith(owner.id, invite.body.invite.code, { credential: first.credential });
    expect(again.res.status).toBe(201);
    expect(again.res.body.participant.id).toBe(first.id);

    const roster = await request(app.app).get(`/api/incidents/${owner.id}`).set(...auth(owner.credential));
    expect(roster.body.participants).toHaveLength(2);
  });
});

describe('create idempotency (ADR-002)', () => {
  it('returns the same incident for a retried create', async () => {
    const before = incidentDirs().length;
    const first = await createIncident();
    const retry = await request(app.app).post('/api/incidents').send(first.body);
    expect(retry.status).toBe(201);
    expect(retry.body.incident.id).toBe(first.id);
    expect(incidentDirs()).toHaveLength(before + 1); // still exactly one new incident
  });

  it('rejects the same requestId with a different credential', async () => {
    const before = incidentDirs().length;
    const first = await createIncident();
    const conflict = await request(app.app)
      .post('/api/incidents')
      .send({ ...first.body, credential: cred() });
    expect(conflict.status).toBe(409);
    expect(conflict.body).toEqual({ error: 'idempotency_conflict' });
    expect(incidentDirs()).toHaveLength(before + 1); // no second incident
  });

  it('handles concurrent duplicate creates without minting a second incident', async () => {
    const before = incidentDirs().length;
    const first = await createIncident();
    const [a, b] = await Promise.all([
      request(app.app).post('/api/incidents').send(first.body),
      request(app.app).post('/api/incidents').send(first.body),
    ]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(a.body.incident.id).toBe(first.id);
    expect(b.body.incident.id).toBe(first.id);
    expect(incidentDirs()).toHaveLength(before + 1);
  });

  it('rejects a new create with an already-active creation credential', async () => {
    const before = incidentDirs().length;
    const owner = await createIncident();
    const second = await request(app.app)
      .post('/api/incidents')
      .send({ name: 'Another', displayName: 'Ana', credential: owner.credential, requestId: rid() });
    expect(second.status).toBe(409);
    expect(incidentDirs()).toHaveLength(before + 1);
  });
});

describe('session credentials (NFR-8.4)', () => {
  it('accepts the right credential and rejects missing, wrong or malformed ones', async () => {
    const owner = await createIncident();
    const ok = await request(app.app).get(`/api/incidents/${owner.id}/me`).set(...auth(owner.credential));
    expect(ok.status).toBe(200);
    expect(ok.body.participant.role).toBe('owner');

    expect((await request(app.app).get(`/api/incidents/${owner.id}/me`)).status).toBe(401);
    expect((await request(app.app).get(`/api/incidents/${owner.id}/me`).set(...auth(cred()))).status).toBe(401);
    expect((await request(app.app).get(`/api/incidents/${owner.id}/me`).set('Authorization', 'Bearer nope')).status).toBe(401);
  });

  it('stores only hashes — raw credential and invite token never hit disk', async () => {
    const owner = await createIncident();
    const invite = await makeInvite(owner.id, owner.credential);
    const token = invite.body.invite.code as string;
    await joinWith(owner.id, token);

    const dump = incidentDirs()
      .map((d) => readFileSync(join(dataDir, 'incidents', d, 'events.jsonl'), 'utf8'))
      .join('\n');
    expect(dump).not.toContain(owner.credential);
    expect(dump).not.toContain(token);
    expect(dump).toContain(sha(owner.credential));
    expect(dump).toContain(sha(token));
  });
});

describe('invitations (FR-1.2)', () => {
  it('generates opaque 192-bit tokens and lists metadata only', async () => {
    const owner = await createIncident();
    const invite = await makeInvite(owner.id, owner.credential);
    expect(invite.body.invite.code).toMatch(/^[A-Za-z0-9_-]{32}$/);

    const list = await request(app.app).get(`/api/incidents/${owner.id}/invites`).set(...auth(owner.credential));
    expect(list.status).toBe(200);
    expect(list.body.invites).toHaveLength(1);
    for (const i of list.body.invites) {
      expect(Object.keys(i).sort()).toEqual(['createdAt', 'expiresAt', 'id', 'incidentId', 'role']);
    }
  });

  it('supports multiple invites with individual revocation', async () => {
    const owner = await createIncident();
    const i1 = await makeInvite(owner.id, owner.credential);
    const i2 = await makeInvite(owner.id, owner.credential);
    const i3 = await makeInvite(owner.id, owner.credential);

    const revoke = await request(app.app)
      .delete(`/api/incidents/${owner.id}/invites/${i1.body.invite.id}`)
      .set(...auth(owner.credential));
    expect(revoke.status).toBe(200);

    const list = await request(app.app).get(`/api/incidents/${owner.id}/invites`).set(...auth(owner.credential));
    expect(list.body.invites).toHaveLength(3);
    expect(list.body.invites.filter((i: { revokedAt?: string }) => i.revokedAt)).toHaveLength(1);

    const bad = await joinWith(owner.id, i1.body.invite.code, { displayName: 'Eve' });
    expect(bad.res.status).toBe(403);
    expect(bad.res.body).toEqual({ error: 'invite_revoked' });

    expect((await joinWith(owner.id, i2.body.invite.code, { displayName: 'Fay' })).res.status).toBe(201);
    expect((await joinWith(owner.id, i3.body.invite.code, { displayName: 'Gil' })).res.status).toBe(201);
  });

  it('expires invitations at the TTL boundary', async () => {
    const owner = await createIncident();
    const invite = await makeInvite(owner.id, owner.credential);
    const token = invite.body.invite.code as string;

    clock += 59_999; // one millisecond before expiry
    expect((await joinWith(owner.id, token, { displayName: 'Hal' })).res.status).toBe(201);

    clock += 1_001; // past the 60 s TTL
    const expired = await joinWith(owner.id, token, { displayName: 'Ida' });
    expect(expired.res.status).toBe(403);
    expect(expired.res.body).toEqual({ error: 'invite_expired' });
    clock -= 61_000; // rewind for the remaining tests
  });

  it('restricts invite management to the owner and rejects the owner role', async () => {
    const owner = await createIncident();
    const invite = await makeInvite(owner.id, owner.credential);
    const joiner = await joinWith(owner.id, invite.body.invite.code);

    expect((await request(app.app).get(`/api/incidents/${owner.id}/invites`).set(...auth(joiner.credential))).status).toBe(403);
    expect((await request(app.app).post(`/api/incidents/${owner.id}/invites`).set(...auth(joiner.credential)).send({})).status).toBe(403);
    expect(
      (await request(app.app).delete(`/api/incidents/${owner.id}/invites/${invite.body.invite.id}`).set(...auth(joiner.credential)))
        .status,
    ).toBe(403);

    const asOwner = await makeInvite(owner.id, owner.credential, { role: 'owner' });
    expect(asOwner.status).toBe(400);

    // unknown invite id on revoke → 404 (unknown incidents stay indistinguishable from
    // unauthorised access: an authenticated read of a missing incident returns 401/403)
    const gone = await request(app.app)
      .delete(`/api/incidents/${owner.id}/invites/${randomUUID()}`)
      .set(...auth(owner.credential));
    expect(gone.status).toBe(404);
    expect(gone.body).toEqual({ error: 'not_found' });
  });
});

describe('leaving (FR-1.4)', () => {
  it('lets a participant leave and revokes their session', async () => {
    const owner = await createIncident();
    const invite = await makeInvite(owner.id, owner.credential);
    const joiner = await joinWith(owner.id, invite.body.invite.code);

    const left = await request(app.app).post(`/api/incidents/${owner.id}/leave`).set(...auth(joiner.credential));
    expect(left.status).toBe(200);

    expect((await request(app.app).get(`/api/incidents/${owner.id}`).set(...auth(joiner.credential))).status).toBe(401);

    const roster = await request(app.app).get(`/api/incidents/${owner.id}`).set(...auth(owner.credential));
    const row = roster.body.participants.find((p: { id: string }) => p.id === joiner.id);
    expect(row.leftAt).toBeTruthy();

    // revoking twice: the session is already gone
    expect((await request(app.app).post(`/api/incidents/${owner.id}/leave`).set(...auth(joiner.credential))).status).toBe(401);
  });

  it('does not let the owner leave (the incident would become unmanageable)', async () => {
    const owner = await createIncident();
    const res = await request(app.app).post(`/api/incidents/${owner.id}/leave`).set(...auth(owner.credential));
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'forbidden' });
  });
});

describe('cross-incident isolation (FR-1.6)', () => {
  it('rejects a valid session from another incident on read and write routes', async () => {
    const a = await createIncident({ name: 'Incident A' });
    const b = await createIncident({ name: 'Incident B' });

    expect((await request(app.app).get(`/api/incidents/${b.id}`).set(...auth(a.credential))).status).toBe(403);
    expect((await request(app.app).get(`/api/incidents/${b.id}/me`).set(...auth(a.credential))).status).toBe(403);
    expect((await request(app.app).post(`/api/incidents/${b.id}/leave`).set(...auth(a.credential))).status).toBe(403);
    expect((await request(app.app).post(`/api/incidents/${b.id}/end`).set(...auth(a.credential))).status).toBe(403);
    expect((await request(app.app).get(`/api/incidents/${b.id}/invites`).set(...auth(a.credential))).status).toBe(403);

    const res = await request(app.app).get(`/api/incidents/${b.id}`).set(...auth(a.credential));
    expect(res.body).toEqual({ error: 'forbidden' });
  });
});

describe('incident closure (FR-1.5)', () => {
  it('rejects ending by a non-owner', async () => {
    const owner = await createIncident();
    const invite = await makeInvite(owner.id, owner.credential);
    const joiner = await joinWith(owner.id, invite.body.invite.code);

    const res = await request(app.app).post(`/api/incidents/${owner.id}/end`).set(...auth(joiner.credential));
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'owner_required' });
  });

  it('ends as the owner and revokes every session and invitation', async () => {
    const owner = await createIncident();
    const invite = await makeInvite(owner.id, owner.credential);
    const joiner = await joinWith(owner.id, invite.body.invite.code);

    const ended = await request(app.app).post(`/api/incidents/${owner.id}/end`).set(...auth(owner.credential));
    expect(ended.status).toBe(200);
    expect(ended.body.incident).toMatchObject({ status: 'closed' });
    expect(ended.body.incident.endedAt).toBeTruthy();

    // every session is revoked → 401
    expect((await request(app.app).get(`/api/incidents/${owner.id}`).set(...auth(owner.credential))).status).toBe(401);
    expect((await request(app.app).get(`/api/incidents/${owner.id}`).set(...auth(joiner.credential))).status).toBe(401);
    expect((await request(app.app).post(`/api/incidents/${owner.id}/invites`).set(...auth(owner.credential)).send({})).status).toBe(401);
    expect((await request(app.app).post(`/api/incidents/${owner.id}/end`).set(...auth(owner.credential))).status).toBe(401);

    // a still-valid invite cannot join a closed incident
    const late = await joinWith(owner.id, invite.body.invite.code, { displayName: 'Late' });
    expect(late.res.status).toBe(403);
    expect(late.res.body).toEqual({ error: 'incident_closed' });
  });
});
