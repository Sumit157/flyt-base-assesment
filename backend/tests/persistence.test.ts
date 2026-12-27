import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

const dataDir = mkdtempSync(join(tmpdir(), 'cockpit-persistence-test-'));
let app: ReturnType<typeof createApp>;
let baseUrl = '';

const cred = () => randomBytes(32).toString('base64url');
const rid = () => randomUUID();
const bearer = (c: string) => ({ Authorization: `Bearer ${c}` });

function appOptions() {
  return {
    simSharedSecret: 'sim-secret',
    simUrl: 'http://127.0.0.1:1',
    corsOrigin: ['*'],
    orgId: 'flytbase',
    videoApiUrl: 'http://127.0.0.1:1',
    videoRtspInternal: 'rtsp://localhost:8554',
    videoWhepPublicUrl: 'http://localhost:8889',
    videoSampleFiles: ['/samples/sample-1.mp4'],
    dataDir,
  };
}

async function startApp() {
  app = createApp(appOptions());
  await new Promise<void>((r) => app.httpServer.listen(0, r));
  const addr = app.httpServer.address();
  baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
}

async function stopApp() {
  app.io.close();
  app.httpServer.close();
  await new Promise((r) => setTimeout(r, 30));
}

afterAll(() => {
  rmSync(dataDir, { recursive: true, force: true });
});

describe('persistence across backend restarts', () => {
  let incidentId = '';
  let ownerCred = '';
  let createRequestId = '';
  let revokedCode = '';
  let workingCode = '';

  it('creates incidents, invites and joins, then survives a restart with identical state', async () => {
    await startApp();

    ownerCred = cred();
    createRequestId = rid();
    const created = await request(app.app)
      .post('/api/incidents')
      .send({ name: 'Fire', displayName: 'Ana', credential: ownerCred, requestId: createRequestId });
    expect(created.status).toBe(201);
    incidentId = created.body.incident.id;

    const inv1 = await request(app.app)
      .post(`/api/incidents/${incidentId}/invites`)
      .set(bearer(ownerCred))
      .send({});
    const inv2 = await request(app.app)
      .post(`/api/incidents/${incidentId}/invites`)
      .set(bearer(ownerCred))
      .send({});
    expect(inv1.status).toBe(201);
    expect(inv2.status).toBe(201);
    revokedCode = inv1.body.invite.code;
    workingCode = inv2.body.invite.code;

    const revoke = await request(app.app)
      .delete(`/api/incidents/${incidentId}/invites/${inv1.body.invite.id}`)
      .set(bearer(ownerCred));
    expect(revoke.status).toBe(200);

    const joined = await request(app.app)
      .post('/api/incidents/join')
      .send({ token: workingCode, displayName: 'Ben', credential: cred(), requestId: rid() });
    expect(joined.status).toBe(201);

    await stopApp();

    // --- restart on the same dataDir ---
    await startApp();

    const view = await request(app.app).get(`/api/incidents/${incidentId}`).set(bearer(ownerCred));
    expect(view.status).toBe(200);
    expect(view.body.incident.status).toBe('open');
    expect(view.body.participants.map((p: { displayName: string }) => p.displayName)).toEqual(['Ana', 'Ben']);

    const invites = await request(app.app).get(`/api/incidents/${incidentId}/invites`).set(bearer(ownerCred));
    expect(invites.status).toBe(200);
    expect(invites.body.invites).toHaveLength(2);
    expect(invites.body.invites.filter((i: { revokedAt?: string }) => i.revokedAt)).toHaveLength(1);

    // Revoked invite stays rejected, working invite still joins after restart.
    const bad = await request(app.app)
      .post('/api/incidents/join')
      .send({ token: revokedCode, displayName: 'Eve', credential: cred(), requestId: rid() });
    expect(bad.status).toBe(403);
    expect(bad.body.error).toBe('invite_revoked');
    const good = await request(app.app)
      .post('/api/incidents/join')
      .send({ token: workingCode, displayName: 'Fay', credential: cred(), requestId: rid() });
    expect(good.status).toBe(201);

    // Event file: sequences stay gapless across the restart.
    const file = join(dataDir, 'incidents', incidentId, 'events.jsonl');
    const sequences = readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((l) => (JSON.parse(l) as { sequence: number }).sequence);
    expect(sequences).toEqual(sequences.map((_, i) => i + 1));

    // requestId index was rebuilt: the original create retried returns the SAME incident.
    const retry = await request(app.app)
      .post('/api/incidents')
      .send({ name: 'Fire', displayName: 'Ana', credential: ownerCred, requestId: createRequestId });
    expect(retry.status).toBe(201);
    expect(retry.body.incident.id).toBe(incidentId);

    // session index was rebuilt: the same creation credential cannot mint a second incident.
    const guard = await request(app.app)
      .post('/api/incidents')
      .send({ name: 'Other', displayName: 'Ana', credential: ownerCred, requestId: rid() });
    expect(guard.status).toBe(409);
    expect(readdirSync(join(dataDir, 'incidents'))).toHaveLength(1);

    await stopApp();
  });

  it('recovers from a torn final line without losing valid events', async () => {
    const file = join(dataDir, 'incidents', incidentId, 'events.jsonl');
    appendFileSync(file, '{"incidentId":"torn-mid-'); // simulate a crash mid-append

    await startApp();

    const view = await request(app.app).get(`/api/incidents/${incidentId}`).set(bearer(ownerCred));
    expect(view.status).toBe(200);
    expect(view.body.participants).toHaveLength(3); // Ana, Ben, Fay all intact

    // Appends continue at the next sequence and rewrite a clean file tail.
    const invite = await request(app.app)
      .post(`/api/incidents/${incidentId}/invites`)
      .set(bearer(ownerCred))
      .send({});
    expect(invite.status).toBe(201);

    const lines = readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { sequence: number });
    expect(lines.map((e) => e.sequence)).toEqual(lines.map((_, i) => i + 1));

    await stopApp();
  });
});
