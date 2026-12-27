import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { io as ioc, type Socket } from 'socket.io-client';
import { createApp } from '../src/app';
import { topic } from '@cockpit/protocol';
import type { IncidentEndedEvent, IncidentStateEvent } from '@cockpit/protocol';

const dataDir = mkdtempSync(join(tmpdir(), 'cockpit-socket-test-'));
let app: ReturnType<typeof createApp>;
let baseUrl = '';

const cred = () => randomBytes(32).toString('base64url');
const rid = () => randomUUID();
const auth = (c: string) => ['Authorization', `Bearer ${c}`] as const;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface TestSocket {
  socket: Socket;
  states: IncidentStateEvent[];
  ended: IncidentEndedEvent[];
}

function connectSocket(authPayload: Record<string, unknown>, ns = '/'): Promise<TestSocket> {
  return new Promise((resolve, reject) => {
    const s = ioc(`${baseUrl}${ns}`, { auth: authPayload, transports: ['websocket'], reconnection: false });
    const states: IncidentStateEvent[] = [];
    const ended: IncidentEndedEvent[] = [];
    s.on('incident:state', (e: IncidentStateEvent) => states.push(e));
    s.on('incident:ended', (e: IncidentEndedEvent) => ended.push(e));
    s.on('connect', () => resolve({ socket: s, states, ended }));
    s.on('connect_error', (e: Error) => reject(e));
  });
}

async function setupIncident(name: string) {
  const credential = cred();
  const created = await request(app.app)
    .post('/api/incidents')
    .send({ name, displayName: 'Ana', credential, requestId: rid() });
  const invite = await request(app.app)
    .post(`/api/incidents/${created.body.incident.id}/invites`)
    .set(...auth(credential))
    .send({});
  return {
    id: created.body.incident.id as string,
    credential,
    invite: invite.body.invite.code as string,
  };
}

async function joinIncident(incidentId: string, token: string) {
  const credential = cred();
  const res = await request(app.app)
    .post('/api/incidents/join')
    .send({ displayName: 'Ben', credential, requestId: rid(), token });
  return { id: res.body.participant.id as string, credential };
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

describe('Socket.IO incident authorisation (FR-1.4, FR-1.5, FR-1.6, ADR-004)', () => {
  it('delivers incident:state on connect and on roster changes, only to that incident room', async () => {
    const inc = await setupIncident('Room A');
    const joiner = await joinIncident(inc.id, inc.invite);

    const ownerSock = await connectSocket({ incident_token: inc.credential });
    await wait(60);
    expect(ownerSock.states).toHaveLength(1); // initial snapshot on connect
    expect(ownerSock.states[0].incident.id).toBe(inc.id);
    expect(ownerSock.states[0].participants.map((p) => p.displayName)).toEqual(['Ana', 'Ben']);

    // roster change → broadcast to the room
    const second = await joinIncident(inc.id, inc.invite);
    await wait(60);
    expect(ownerSock.states.at(-1)!.participants).toHaveLength(3);

    // leave → broadcast with leftAt
    await request(app.app).post(`/api/incidents/${inc.id}/leave`).set(...auth(second.credential));
    await wait(60);
    const last = ownerSock.states.at(-1)!;
    expect(last.participants.find((p) => p.id === second.id)!.leftAt).toBeTruthy();

    // another incident's roster changes never reach this socket
    const other = await setupIncident('Room B');
    await joinIncident(other.id, other.invite);
    await wait(80);
    expect(ownerSock.states.every((s) => s.incident.id === inc.id)).toBe(true);
    expect(ownerSock.ended).toHaveLength(0);

    ownerSock.socket.close();
    expect(joiner.id).toBeTruthy();
  });

  it('keeps tokenless telemetry subscriptions working exactly as before', async () => {
    const sim = await connectSocket({ secret: 'sim-secret' }, '/sim');
    const client = await connectSocket({});
    const t = topic('flytbase', 'drone-1', 'battery');

    const got = new Promise<unknown>((r) => client.socket.once(t, r));
    client.socket.emit('Subscribe', { topic: t });
    sim.socket.emit('publish', { topic: t, payload: { percent: 42 } });
    expect(await got).toEqual({ percent: 42 });

    sim.socket.close();
    client.socket.close();
  });

  it('rejects handshakes with invalid, revoked or foreign credentials', async () => {
    await expect(connectSocket({ incident_token: 'garbage-token' })).rejects.toThrow('unauthorized');

    const inc = await setupIncident('Room D');
    const joiner = await joinIncident(inc.id, inc.invite);
    await request(app.app).post(`/api/incidents/${inc.id}/leave`).set(...auth(joiner.credential));
    await expect(connectSocket({ incident_token: joiner.credential })).rejects.toThrow('unauthorized');

    // a plain connection (no incident token) is never affected
    const plain = await connectSocket({});
    expect(plain.socket.connected).toBe(true);
    plain.socket.close();
  });

  it('broadcasts incident:ended on closure and rejects reconnections with revoked credentials', async () => {
    const inc = await setupIncident('Room C');
    const sock = await connectSocket({ incident_token: inc.credential });
    await wait(50);

    const ended = await request(app.app).post(`/api/incidents/${inc.id}/end`).set(...auth(inc.credential));
    expect(ended.status).toBe(200);

    await wait(80);
    expect(sock.ended).toHaveLength(1);
    expect(sock.ended[0].incidentId).toBe(inc.id);
    expect(sock.ended[0].endedAt).toBeTruthy();

    // revoked credential cannot reconnect
    await expect(connectSocket({ incident_token: inc.credential })).rejects.toThrow('unauthorized');

    // starter telemetry connection still works after closure
    const plain = await connectSocket({});
    expect(plain.socket.connected).toBe(true);

    sock.socket.close();
    plain.socket.close();
  });
});
