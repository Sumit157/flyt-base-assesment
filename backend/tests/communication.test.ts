import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { io as ioc, type Socket } from 'socket.io-client';
import { createApp } from '../src/app';
import type { CommunicationEvent, MessageChangedEvent, ObservationChangedEvent } from '@cockpit/protocol';

const dataDir = mkdtempSync(join(tmpdir(), 'cockpit-comm-test-'));
let app: ReturnType<typeof createApp>;
let baseUrl = '';

const cred = () => randomBytes(32).toString('base64url');
const rid = () => randomUUID();
const auth = (c: string) => ['Authorization', `Bearer ${c}`] as const;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface TestSocket {
  socket: Socket;
  messages: MessageChangedEvent[];
  observations: ObservationChangedEvent[];
}

function connectSocket(authPayload: Record<string, unknown>): Promise<TestSocket> {
  return new Promise((resolve, reject) => {
    const s = ioc(baseUrl, { auth: authPayload, transports: ['websocket'], reconnection: false });
    const messages: MessageChangedEvent[] = [];
    const observations: ObservationChangedEvent[] = [];
    s.on('message:changed', (e: MessageChangedEvent) => messages.push(e));
    s.on('observation:changed', (e: ObservationChangedEvent) => observations.push(e));
    s.on('connect', () => resolve({ socket: s, messages, observations }));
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

const postMessage = (incidentId: string, credential: string, body: Record<string, unknown>) =>
  request(app.app).post(`/api/incidents/${incidentId}/messages`).set(...auth(credential)).send(body);

const postObservation = (incidentId: string, credential: string, body: Record<string, unknown>) =>
  request(app.app).post(`/api/incidents/${incidentId}/observations`).set(...auth(credential)).send(body);

const listMessages = (incidentId: string, credential: string, after: number | string = 0) =>
  request(app.app).get(`/api/incidents/${incidentId}/messages?after=${after}`).set(...auth(credential));

const listObservations = (incidentId: string, credential: string, after: number | string = 0) =>
  request(app.app).get(`/api/incidents/${incidentId}/observations?after=${after}`).set(...auth(credential));

const msgBody = (text: string, extra: Record<string, unknown> = {}) => ({ text, requestId: rid(), ...extra });
const obsBody = (text: string, images?: string[], extra: Record<string, unknown> = {}) => ({
  text,
  requestId: rid(),
  ...(images ? { images } : {}),
  ...extra,
});

/** Exactly `bytes` decoded bytes as a PNG data URL (the allowed 700 KB ceiling). */
const imageDataUrl = (bytes: number) => `data:image/png;base64,${Buffer.alloc(bytes).toString('base64')}`;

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

describe('chat messages (Phase 3 Block 3)', () => {
  it('persists messages with server sequence and serves them in order', async () => {
    const inc = await createIncident('Chat Persist');
    const first = await postMessage(inc.id, inc.credential, msgBody('first'));
    const second = await postMessage(inc.id, inc.credential, msgBody('second'));
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(first.body.message).toMatchObject({
      incidentId: inc.id,
      authorId: expect.any(String) as unknown as string,
      authorName: 'Ana',
      text: 'first',
    });

    const list = await listMessages(inc.id, inc.credential);
    expect(list.status).toBe(200);
    expect(list.body.events.map((e: { payload: { message: { text: string } } }) => e.payload.message.text)).toEqual([
      'first',
      'second',
    ]);
    const seqs = list.body.events.map((e: { sequence: number }) => e.sequence);
    expect([...seqs].sort((a, b) => a - b)).toEqual(seqs);
    expect(list.body.lastSequence).toBeGreaterThanOrEqual(seqs.at(-1));

    // The event really is in the append-only JSONL log (ADR-001).
    const file = join(dataDir, 'incidents', inc.id, 'events.jsonl');
    const lines = readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { type: string });
    expect(lines.some((e) => e.type === 'message.sent')).toBe(true);
  });

  it('deduplicates retried sends by requestId', async () => {
    const inc = await createIncident('Chat Idem');
    const body = msgBody('once only');
    const first = await postMessage(inc.id, inc.credential, body);
    const retry = await postMessage(inc.id, inc.credential, body);
    expect(first.status).toBe(201);
    expect(retry.status).toBe(201);
    expect(retry.body.message.id).toBe(first.body.message.id);
    expect((await listMessages(inc.id, inc.credential)).body.events).toHaveLength(1);
  });

  it('enforces the 2000-character cap and required fields with 400', async () => {
    const inc = await createIncident('Chat Valid');
    expect((await postMessage(inc.id, inc.credential, msgBody('x'.repeat(2000)))).status).toBe(201);

    const tooLong = await postMessage(inc.id, inc.credential, msgBody('x'.repeat(2001)));
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.error).toBe('invalid_request');

    expect((await postMessage(inc.id, inc.credential, msgBody('   '))).status).toBe(400);
    expect((await postMessage(inc.id, inc.credential, { requestId: rid() })).status).toBe(400);
    // a message without a requestId cannot be de-duplicated
    expect((await postMessage(inc.id, inc.credential, { text: 'no id' })).status).toBe(400);
    // rejected sends append nothing
    expect((await listMessages(inc.id, inc.credential)).body.events).toHaveLength(1);
  });

  it('serves ?after=<seq> gap recovery', async () => {
    const inc = await createIncident('Chat Gap');
    await postMessage(inc.id, inc.credential, msgBody('one'));
    const second = await postMessage(inc.id, inc.credential, msgBody('two'));
    await postMessage(inc.id, inc.credential, msgBody('three'));

    const all = await listMessages(inc.id, inc.credential, 0);
    expect(all.body.events).toHaveLength(3);
    const firstSeq = all.body.events[0].sequence as number;
    const gap = await listMessages(inc.id, inc.credential, firstSeq);
    expect(gap.body.events).toHaveLength(2);
    expect(gap.body.events.every((e: { sequence: number }) => e.sequence > firstSeq)).toBe(true);
    const beyond = await listMessages(inc.id, inc.credential, all.body.lastSequence);
    expect(beyond.body.events).toHaveLength(0);
    expect(second.status).toBe(201);
  });
});

describe('observations (Phase 3 Block 3)', () => {
  it('stores text and image attachments and serves them to members', async () => {
    const inc = await createIncident('Obs Persist');
    const withImage = await postObservation(inc.id, inc.credential, obsBody('smoke over sector 4', [imageDataUrl(1024)]));
    expect(withImage.status).toBe(201);
    expect(withImage.body.observation).toMatchObject({
      incidentId: inc.id,
      text: 'smoke over sector 4',
      authorName: 'Ana',
      images: [expect.stringMatching(/^data:image\/png;base64,/) as unknown as string],
    });

    // image-only observation (no text) is allowed
    const imageOnly = await postObservation(inc.id, inc.credential, obsBody('', [imageDataUrl(64)]));
    expect(imageOnly.status).toBe(201);
    expect(imageOnly.body.observation.text).toBe('');
    expect(imageOnly.body.observation.images).toHaveLength(1);

    const list = await listObservations(inc.id, inc.credential);
    expect(list.body.events).toHaveLength(2);
    expect(list.body.events.every((e: { type: string }) => e.type === 'observation.created')).toBe(true);

    const member = await joinIncident(inc.id, await createInvite(inc), 'Pete');
    const asMember = await listObservations(inc.id, member.credential);
    expect(asMember.status).toBe(200);
    expect(asMember.body.events).toHaveLength(2);
  });

  it('rejects an observation with neither text nor images', async () => {
    const inc = await createIncident('Obs Empty');
    const res = await postObservation(inc.id, inc.credential, obsBody('   '));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_request');
    expect((await listObservations(inc.id, inc.credential)).body.events).toHaveLength(0);
  });

  it('validates image data URLs: type, shape and decoded size', async () => {
    const inc = await createIncident('Obs Images');
    const post = (images: unknown) => postObservation(inc.id, inc.credential, { text: 'x', images, requestId: rid() });

    // not a data URL at all
    expect((await post(['https://example.com/a.png'])).status).toBe(400);
    // unsupported MIME type
    const bmp = await post([`data:image/bmp;base64,${Buffer.alloc(16).toString('base64')}`]);
    expect(bmp.status).toBe(400);
    expect(bmp.body.error).toBe('invalid_image');
    // malformed base64 payload
    expect((await post(['data:image/png;base64,not base64!!'])).status).toBe(400);
    // missing the base64 marker
    expect((await post(['data:image/png,rawbytes'])).status).toBe(400);
    // empty payload
    expect((await post(['data:image/png;base64,'])).status).toBe(400);
    // too many attachments
    expect((await post(Array.from({ length: 5 }, () => imageDataUrl(8)))).status).toBe(400);
    // over the 700 KB decoded limit
    const oversized = await post([imageDataUrl(700 * 1024 + 1)]);
    expect(oversized.status).toBe(400);
    expect(oversized.body.error).toBe('invalid_image');
    // images must be an array
    expect((await post('data:image/png;base64,AAAA')).status).toBe(400);

    expect((await listObservations(inc.id, inc.credential)).body.events).toHaveLength(0);
  });

  it('accepts an image at exactly the 700 KB limit (JSON body limit included)', async () => {
    const inc = await createIncident('Obs Big');
    const res = await postObservation(inc.id, inc.credential, obsBody('big', [imageDataUrl(700 * 1024)]));
    expect(res.status).toBe(201);
    const stored = res.body.observation.images[0] as string;
    expect(Buffer.from(stored.slice(stored.indexOf(',') + 1), 'base64')).toHaveLength(700 * 1024);
  });

  it('deduplicates retried observations by requestId', async () => {
    const inc = await createIncident('Obs Idem');
    const body = obsBody('once');
    const first = await postObservation(inc.id, inc.credential, body);
    const retry = await postObservation(inc.id, inc.credential, body);
    expect(retry.body.observation.id).toBe(first.body.observation.id);
    expect((await listObservations(inc.id, inc.credential)).body.events).toHaveLength(1);
  });
});

describe('chat/observation access control (Phase 3 Block 3)', () => {
  it('requires an active membership: anonymous, foreign and departed sessions are rejected', async () => {
    const inc = await createIncident('Comm Auth');
    const member = await joinIncident(inc.id, await createInvite(inc), 'Pete');

    const anonMsg = await request(app.app).post(`/api/incidents/${inc.id}/messages`).send(msgBody('anon'));
    expect(anonMsg.status).toBe(401);
    const anonObs = await request(app.app).post(`/api/incidents/${inc.id}/observations`).send(obsBody('anon'));
    expect(anonObs.status).toBe(401);
    expect((await request(app.app).get(`/api/incidents/${inc.id}/messages`)).status).toBe(401);

    const other = await createIncident('Comm Other');
    expect((await postMessage(inc.id, other.credential, msgBody('foreign'))).status).toBe(403);
    expect((await postObservation(inc.id, other.credential, obsBody('foreign'))).status).toBe(403);
    expect((await listMessages(inc.id, other.credential)).status).toBe(403);

    await request(app.app).post(`/api/incidents/${inc.id}/leave`).set(...auth(member.credential));
    expect((await postMessage(inc.id, member.credential, msgBody('gone'))).status).toBe(401);
    expect((await listObservations(inc.id, member.credential)).status).toBe(401);
  });

  it('rejects writes once the incident has ended', async () => {
    const inc = await createIncident('Comm Closed');
    const ended = await request(app.app).post(`/api/incidents/${inc.id}/end`).set(...auth(inc.credential));
    expect(ended.status).toBe(200);
    // ending revokes every session (Phase 2): the write never reaches the service
    expect((await postMessage(inc.id, inc.credential, msgBody('too late'))).status).toBe(401);
    expect((await postObservation(inc.id, inc.credential, obsBody('too late'))).status).toBe(401);
  });
});

describe('chat/observation live sync (Phase 3 Block 3)', () => {
  it('broadcasts to the incident room only, with cross-incident isolation', async () => {
    const inc = await createIncident('Comm Sock');
    const member = await joinIncident(inc.id, await createInvite(inc), 'Pete');
    const other = await createIncident('Comm Sock B');

    const ownerSock = await connectSocket({ incident_token: inc.credential });
    const memberSock = await connectSocket({ incident_token: member.credential });
    const outsiderSock = await connectSocket({ incident_token: other.credential });
    await wait(60);

    const sent = await postMessage(inc.id, member.credential, msgBody('on it'));
    await wait(80);
    expect(ownerSock.messages).toHaveLength(1);
    expect(memberSock.messages).toHaveLength(1);
    const firstEvent = ownerSock.messages[0]!;
    expect(firstEvent.type).toBe('message.sent');
    expect(firstEvent.incidentId).toBe(inc.id);
    expect(firstEvent.sequence).toBeGreaterThan(0);
    expect(firstEvent.type === 'message.sent' && firstEvent.payload.message.id).toBe(sent.body.message.id);
    expect(outsiderSock.messages).toHaveLength(0);

    const obs = await postObservation(inc.id, inc.credential, obsBody('north fence clear', []));
    await wait(80);
    expect(ownerSock.observations).toHaveLength(1);
    expect(memberSock.observations).toHaveLength(1);
    expect(ownerSock.observations[0].type).toBe('observation.created');
    expect(ownerSock.observations[0].type === 'observation.created' && ownerSock.observations[0].payload.observation.id).toBe(
      obs.body.observation.id,
    );
    expect(outsiderSock.observations).toHaveLength(0);

    // another incident's traffic never reaches this room
    await postMessage(other.id, other.credential, msgBody('elsewhere'));
    await postObservation(other.id, other.credential, obsBody('elsewhere', []));
    await wait(80);
    expect(ownerSock.messages).toHaveLength(1);
    expect(ownerSock.observations).toHaveLength(1);
    expect(outsiderSock.messages).toHaveLength(1);
    expect(outsiderSock.observations).toHaveLength(1);
    expect([...ownerSock.messages, ...ownerSock.observations].every((e: CommunicationEvent) => e.incidentId === inc.id)).toBe(
      true,
    );

    ownerSock.socket.close();
    memberSock.socket.close();
    outsiderSock.socket.close();
  });
});
