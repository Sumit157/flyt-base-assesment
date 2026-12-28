import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { io as ioc, type Socket } from 'socket.io-client';
import { createApp } from '../src/app';
import type { AnnotationChangedEvent } from '@cockpit/protocol';

const dataDir = mkdtempSync(join(tmpdir(), 'cockpit-annotations-test-'));
let app: ReturnType<typeof createApp>;
let baseUrl = '';

const cred = () => randomBytes(32).toString('base64url');
const rid = () => randomUUID();
const auth = (c: string) => ['Authorization', `Bearer ${c}`] as const;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface TestSocket {
  socket: Socket;
  annotations: AnnotationChangedEvent[];
}

function connectSocket(authPayload: Record<string, unknown>): Promise<TestSocket> {
  return new Promise((resolve, reject) => {
    const s = ioc(baseUrl, { auth: authPayload, transports: ['websocket'], reconnection: false });
    const annotations: AnnotationChangedEvent[] = [];
    s.on('annotation:changed', (e: AnnotationChangedEvent) => annotations.push(e));
    s.on('connect', () => resolve({ socket: s, annotations }));
    s.on('connect_error', (e: Error) => reject(e));
  });
}

async function createIncident(name: string, displayName = 'Ana') {
  const credential = cred();
  const res = await request(app.app)
    .post('/api/incidents')
    .send({ name, displayName, credential, requestId: rid() });
  return { id: res.body.incident.id as string, credential };
}

async function createInvite(incident: { id: string; credential: string }, role?: string) {
  const res = await request(app.app)
    .post(`/api/incidents/${incident.id}/invites`)
    .set(...auth(incident.credential))
    .send(role ? { role } : {});
  return res.body.invite.code as string;
}

async function joinIncident(incidentId: string, token: string, displayName = 'Ben') {
  const credential = cred();
  const res = await request(app.app)
    .post('/api/incidents/join')
    .send({ token, displayName, credential, requestId: rid() });
  return { id: res.body.participant.id as string, credential };
}

function markerBody(label: string, extra: Record<string, unknown> = {}) {
  return { kind: 'marker', label, lon: 73.85, lat: 18.52, requestId: rid(), ...extra };
}

function postAnnotation(incidentId: string, credential: string, body: Record<string, unknown>) {
  return request(app.app).post(`/api/incidents/${incidentId}/annotations`).set(...auth(credential)).send(body);
}

function listAnnotations(incidentId: string, credential: string, after: number | string = 0) {
  return request(app.app).get(`/api/incidents/${incidentId}/annotations?after=${after}`).set(...auth(credential));
}

beforeAll(async () => {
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
  });
  await new Promise<void>((r) => app.httpServer.listen(0, r));
  const addr = app.httpServer.address();
  baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
});

afterAll(() => {
  app.io.close();
  app.httpServer.close();
  rmSync(dataDir, { recursive: true, force: true });
});

describe('map annotations (Phase 3 Block 2)', () => {
  it('persists marker creation and serves it on initial load', async () => {
    const inc = await createIncident('Ann Persist');
    const res = await postAnnotation(inc.id, inc.credential, markerBody('Landing zone'));
    expect(res.status).toBe(201);
    expect(res.body.annotation).toMatchObject({
      kind: 'marker',
      label: 'Landing zone',
      lon: 73.85,
      lat: 18.52,
      radiusM: 0,
      authorName: 'Ana',
      incidentId: inc.id,
    });
    expect(res.body.annotation.id).toBeTruthy();

    const list = await listAnnotations(inc.id, inc.credential);
    expect(list.status).toBe(200);
    expect(list.body.events).toHaveLength(1);
    expect(list.body.events[0].type).toBe('annotation.created');
    expect(list.body.events[0].sequence).toBeGreaterThan(0);
    expect(list.body.lastSequence).toBeGreaterThanOrEqual(list.body.events[0].sequence);

    // The event really is in the append-only JSONL log (ADR-001).
    const file = join(dataDir, 'incidents', inc.id, 'events.jsonl');
    const lines = readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { type: string });
    expect(lines.some((e) => e.type === 'annotation.created')).toBe(true);
  });

  it('allows only owners and operators to create restricted areas', async () => {
    const inc = await createIncident('Ann Roles');
    const participant = await joinIncident(inc.id, await createInvite(inc, 'participant'), 'Pete');
    const operator = await joinIncident(inc.id, await createInvite(inc, 'operator'), 'Olga');

    const forbidden = await postAnnotation(inc.id, participant.credential, {
      ...markerBody('No-fly'),
      kind: 'restricted',
      radiusM: 250,
    });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error).toBe('forbidden');

    const byOperator = await postAnnotation(inc.id, operator.credential, {
      ...markerBody('No-fly'),
      kind: 'restricted',
      radiusM: 250,
    });
    expect(byOperator.status).toBe(201);
    expect(byOperator.body.annotation).toMatchObject({ kind: 'restricted', radiusM: 250 });

    const byOwner = await postAnnotation(inc.id, inc.credential, {
      ...markerBody('Owner zone'),
      kind: 'restricted',
      radiusM: 1000,
    });
    expect(byOwner.status).toBe(201);
  });

  it('rejects unauthenticated, foreign and departed sessions', async () => {
    const inc = await createIncident('Ann Auth');
    const member = await joinIncident(inc.id, await createInvite(inc));

    const anonymous = await request(app.app)
      .post(`/api/incidents/${inc.id}/annotations`)
      .send(markerBody('anon'));
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.error).toBe('unauthorized');

    const other = await createIncident('Ann Other');
    const foreign = await postAnnotation(inc.id, other.credential, markerBody('foreign'));
    expect(foreign.status).toBe(403);
    expect(foreign.body.error).toBe('forbidden');

    await request(app.app).post(`/api/incidents/${inc.id}/leave`).set(...auth(member.credential));
    const departed = await postAnnotation(inc.id, member.credential, markerBody('gone'));
    expect(departed.status).toBe(401);
  });

  it('rejects invalid annotation input with 400', async () => {
    const inc = await createIncident('Ann Valid');

    const badKind = await postAnnotation(inc.id, inc.credential, { ...markerBody('x'), kind: 'polygon' });
    expect(badKind.status).toBe(400);
    expect(badKind.body.error).toBe('invalid_annotation');

    const badLon = await postAnnotation(inc.id, inc.credential, markerBody('x', { lon: 200 }));
    expect(badLon.status).toBe(400);

    const emptyLabel = await postAnnotation(inc.id, inc.credential, markerBody('   '));
    expect(emptyLabel.status).toBe(400);

    const longLabel = await postAnnotation(inc.id, inc.credential, markerBody('x'.repeat(121)));
    expect(longLabel.status).toBe(400);

    const noRadius = await postAnnotation(inc.id, inc.credential, { ...markerBody('x'), kind: 'restricted' });
    expect(noRadius.status).toBe(400);

    const zeroRadius = await postAnnotation(inc.id, inc.credential, {
      ...markerBody('x'),
      kind: 'restricted',
      radiusM: 0,
    });
    expect(zeroRadius.status).toBe(400);

    // a rejected create appends nothing
    const list = await listAnnotations(inc.id, inc.credential);
    expect(list.body.events).toHaveLength(0);
  });

  it('lets authors edit their own annotation and owners edit any; others get 403', async () => {
    const inc = await createIncident('Ann Edit');
    const member = await joinIncident(inc.id, await createInvite(inc), 'Ben');
    const bystander = await joinIncident(inc.id, await createInvite(inc), 'Cy');

    const mine = (await postAnnotation(inc.id, member.credential, markerBody('Ben marker'))).body.annotation;

    const byBystander = await request(app.app)
      .patch(`/api/incidents/${inc.id}/annotations/${mine.id}`)
      .set(...auth(bystander.credential))
      .send({ label: 'hijacked' });
    expect(byBystander.status).toBe(403);

    const byAuthor = await request(app.app)
      .patch(`/api/incidents/${inc.id}/annotations/${mine.id}`)
      .set(...auth(member.credential))
      .send({ label: 'Ben marker renamed' });
    expect(byAuthor.status).toBe(200);
    expect(byAuthor.body.annotation.label).toBe('Ben marker renamed');

    const events = (await listAnnotations(inc.id, inc.credential)).body.events as { type: string }[];
    expect(events.map((e) => e.type)).toEqual(['annotation.created', 'annotation.updated']);

    // bystander still cannot delete it
    const delForbidden = await request(app.app)
      .delete(`/api/incidents/${inc.id}/annotations/${mine.id}`)
      .set(...auth(bystander.credential));
    expect(delForbidden.status).toBe(403);

    // the owner may delete anyone's annotation
    const delByOwner = await request(app.app)
      .delete(`/api/incidents/${inc.id}/annotations/${mine.id}`)
      .set(...auth(inc.credential));
    expect(delByOwner.status).toBe(200);
    expect(delByOwner.body.id).toBe(mine.id);

    // materialised state dropped it: a follow-up write is 404
    const afterDelete = await request(app.app)
      .patch(`/api/incidents/${inc.id}/annotations/${mine.id}`)
      .set(...auth(inc.credential))
      .send({ label: 'ghost' });
    expect(afterDelete.status).toBe(404);
  });

  it('serves ?after=<seq> gap recovery and filters non-annotation events', async () => {
    const inc = await createIncident('Ann Gap');
    await postAnnotation(inc.id, inc.credential, markerBody('one'));
    const second = await postAnnotation(inc.id, inc.credential, markerBody('two'));
    await postAnnotation(inc.id, inc.credential, markerBody('three'));

    const all = await listAnnotations(inc.id, inc.credential, 0);
    expect(all.body.events).toHaveLength(3);
    // join/invite/lifecycle events exist in the log but never appear here
    expect(all.body.events.every((e: { type: string }) => e.type.startsWith('annotation.'))).toBe(true);
    const sequences = all.body.events.map((e: { sequence: number }) => e.sequence);
    expect([...sequences].sort((a, b) => a - b)).toEqual(sequences);

    const firstSeq = sequences[0] as number;
    const gap = await listAnnotations(inc.id, inc.credential, firstSeq);
    expect(gap.body.events).toHaveLength(2);
    expect(gap.body.events.every((e: { sequence: number }) => e.sequence > firstSeq)).toBe(true);

    const beyond = await listAnnotations(inc.id, inc.credential, all.body.lastSequence);
    expect(beyond.body.events).toHaveLength(0);
    expect(beyond.body.lastSequence).toBe(all.body.lastSequence);
    expect(second.status).toBe(201);
  });

  it('deduplicates retried creates by requestId', async () => {
    const inc = await createIncident('Ann Idem');
    const body = { ...markerBody('once'), requestId: rid() };

    const first = await postAnnotation(inc.id, inc.credential, body);
    const retry = await postAnnotation(inc.id, inc.credential, body);
    expect(first.status).toBe(201);
    expect(retry.status).toBe(201);
    expect(retry.body.annotation.id).toBe(first.body.annotation.id);

    const list = await listAnnotations(inc.id, inc.credential);
    expect(list.body.events).toHaveLength(1);
  });

  it('broadcasts annotation:changed to the incident room only', async () => {
    const inc = await createIncident('Ann Sock');
    const member = await joinIncident(inc.id, await createInvite(inc), 'Ben');
    const other = await createIncident('Ann Sock B');
    await postAnnotation(other.id, other.credential, markerBody('elsewhere'));

    const ownerSock = await connectSocket({ incident_token: inc.credential });
    const memberSock = await connectSocket({ incident_token: member.credential });
    const outsiderSock = await connectSocket({ incident_token: other.credential });
    await wait(60);

    const created = await postAnnotation(inc.id, member.credential, markerBody('shared'));
    await wait(80);
    expect(ownerSock.annotations).toHaveLength(1);
    expect(memberSock.annotations).toHaveLength(1);
    expect(ownerSock.annotations[0]).toMatchObject({ incidentId: inc.id, type: 'annotation.created' });
    const firstEvent = ownerSock.annotations[0]!;
    expect(firstEvent.type === 'annotation.created' && firstEvent.payload.annotation.id).toBe(created.body.annotation.id);

    const updated = await request(app.app)
      .patch(`/api/incidents/${inc.id}/annotations/${created.body.annotation.id}`)
      .set(...auth(inc.credential))
      .send({ label: 'shared v2' });
    expect(updated.status).toBe(200);
    await wait(80);
    const lastEvent = ownerSock.annotations.at(-1)!;
    expect(lastEvent.type).toBe('annotation.updated');
    expect(lastEvent.type === 'annotation.updated' && lastEvent.payload.annotation.label).toBe('shared v2');
    expect(memberSock.annotations).toHaveLength(2);

    const deleted = await request(app.app)
      .delete(`/api/incidents/${inc.id}/annotations/${created.body.annotation.id}`)
      .set(...auth(member.credential));
    expect(deleted.status).toBe(200);
    await wait(80);
    expect(ownerSock.annotations.at(-1)).toMatchObject({ type: 'annotation.deleted' });
    expect(memberSock.annotations).toHaveLength(3);
    expect(ownerSock.annotations.every((e) => e.incidentId === inc.id)).toBe(true);

    // another incident's annotation never reaches this room (the outsider sees only its own)
    await postAnnotation(other.id, other.credential, markerBody('elsewhere 2'));
    await wait(80);
    expect(ownerSock.annotations).toHaveLength(3);
    expect(outsiderSock.annotations).toHaveLength(1);
    expect(outsiderSock.annotations[0].incidentId).toBe(other.id);

    ownerSock.socket.close();
    memberSock.socket.close();
    outsiderSock.socket.close();
  });

  it('rejects writes once the incident has ended', async () => {
    const inc = await createIncident('Ann Closed');
    const ended = await request(app.app).post(`/api/incidents/${inc.id}/end`).set(...auth(inc.credential));
    expect(ended.status).toBe(200);
    // ending revokes every session (Phase 2): the write never reaches the service
    const res = await postAnnotation(inc.id, inc.credential, markerBody('too late'));
    expect(res.status).toBe(401);
  });
});
