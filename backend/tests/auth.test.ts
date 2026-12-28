import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { io as ioc, type Socket } from 'socket.io-client';
import { createApp } from '../src/app';
import { topic } from '@cockpit/protocol';
import type { IncidentEndedEvent, IncidentPresenceEvent, IncidentStateEvent } from '@cockpit/protocol';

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
  presences: IncidentPresenceEvent[];
}

function connectSocket(authPayload: Record<string, unknown>, ns = '/'): Promise<TestSocket> {
  return new Promise((resolve, reject) => {
    const s = ioc(`${baseUrl}${ns}`, { auth: authPayload, transports: ['websocket'], reconnection: false });
    const states: IncidentStateEvent[] = [];
    const ended: IncidentEndedEvent[] = [];
    const presences: IncidentPresenceEvent[] = [];
    s.on('incident:state', (e: IncidentStateEvent) => states.push(e));
    s.on('incident:ended', (e: IncidentEndedEvent) => ended.push(e));
    s.on('incident:presence', (e: IncidentPresenceEvent) => presences.push(e));
    s.on('connect', () => resolve({ socket: s, states, ended, presences }));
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

  it('broadcasts participant presence to the incident room only', async () => {
    const inc = await setupIncident('Room P');
    const ownerSock = await connectSocket({ incident_token: inc.credential });
    await wait(60);
    // initial presence covers the connecting participant itself
    expect(ownerSock.presences.at(-1)?.participantIds).toHaveLength(1);

    const joiner = await joinIncident(inc.id, inc.invite);
    const joinerSock = await connectSocket({ incident_token: joiner.credential });
    await wait(60);
    expect(ownerSock.presences.at(-1)?.participantIds).toContain(joiner.id);
    expect(ownerSock.presences.at(-1)?.participantIds).toHaveLength(2);
    expect(joinerSock.presences.at(-1)?.participantIds).toHaveLength(2);

    // another incident's presence never leaks into this room
    await setupIncident('Room Q');
    await wait(60);
    expect(ownerSock.presences.every((p) => p.incidentId === inc.id)).toBe(true);

    // disconnect removes the participant from the room's presence
    joinerSock.socket.close();
    await wait(80);
    const last = ownerSock.presences.at(-1)!;
    expect(last.participantIds).not.toContain(joiner.id);
    expect(last.participantIds).toHaveLength(1);

    ownerSock.socket.close();
  });

  it('excludes participants who left via REST while their socket stays connected', async () => {
    const inc = await setupIncident('Room L');
    const joiner = await joinIncident(inc.id, inc.invite);

    const ownerSock = await connectSocket({ incident_token: inc.credential });
    const joinerSock = await connectSocket({ incident_token: joiner.credential });
    await wait(60);
    expect(ownerSock.presences.at(-1)?.participantIds).toHaveLength(2);

    // REST leave while the socket is deliberately kept open (Block 1 correction): the
    // roster change itself must push presence without the leaver.
    const leave = await request(app.app).post(`/api/incidents/${inc.id}/leave`).set(...auth(joiner.credential));
    expect(leave.status).toBe(200);
    await wait(80);
    const afterLeave = ownerSock.presences.at(-1)!;
    expect(afterLeave.incidentId).toBe(inc.id);
    expect(afterLeave.participantIds).not.toContain(joiner.id);
    expect(afterLeave.participantIds).toHaveLength(1);
    // No socket kick: room broadcast access continues until disconnect (ADR-004 limitation).
    expect(joinerSock.socket.connected).toBe(true);

    // normal disconnect after the leave keeps presence accurate for everyone
    joinerSock.socket.close();
    await wait(80);
    expect(ownerSock.presences.at(-1)?.participantIds).toHaveLength(1);

    // cross-incident isolation: a foreign roster change never reaches this room
    const before = ownerSock.presences.length;
    const other = await setupIncident('Room M');
    await joinIncident(other.id, other.invite);
    await wait(80);
    expect(ownerSock.presences.length).toBe(before);
    expect(ownerSock.presences.every((p) => p.incidentId === inc.id)).toBe(true);

    ownerSock.socket.close();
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
