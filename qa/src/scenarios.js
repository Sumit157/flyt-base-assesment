import { createIncident, createInvite, joinIncident, connectSocket, imageDataUrl, wait } from './lib.js';
import * as O from './oracles.js';

const API = process.env.QA_API ?? 'http://localhost:4000';
const DEVICE = process.env.QA_DEVICE ?? 'drone-1';
const POSITION = 'global_position';

// ---- API helpers (shapes mirror backend/tests) ---------------------------
const auth = (t) => ({ authorization: `Bearer ${t}`, 'content-type': 'application/json' });
const rid = () => `qa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

async function http(method, path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method, headers: token ? auth(token) : { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}
const get = (p, t) => http('GET', p, t);
const post = (p, t, b) => http('POST', p, t, b);
const del = (p, t) => http('DELETE', p, t);

async function openIncident(name) {
  const inc = await createIncident(name);
  const invite = await createInvite(inc);
  const member = await joinIncident(inc.id, invite, 'QA-Guest');
  return { inc, member };
}

async function listMessages(id, token, after = 0) {
  return (await get(`/api/incidents/${id}/messages?after=${after}`, token)).json.events ?? [];
}
async function listObservations(id, token, after = 0) {
  return (await get(`/api/incidents/${id}/observations?after=${after}`, token)).json.events ?? [];
}
async function allEvents(id, token, after = 0) {
  const [m, o] = await Promise.all([listMessages(id, token, after), listObservations(id, token, after)]);
  return [...m, ...o].sort((a, b) => a.sequence - b.sequence);
}
const eventIdOf = (e) =>
  e?.eventId ?? e?.payload?.eventId ?? e?.payload?.message?.eventId ?? e?.payload?.observation?.eventId ?? null;

/** A + B: full deterministic scenario suite. Pure API/Socket.IO observation. */
export async function runSuite(ctx) {
  const { log, obs } = ctx;
  const checks = [];
  const record = (v) => { checks.push(v); log(`${v.status === 'pass' ? 'PASS' : 'FAIL'} ${v.id}`); obs.add(v.id, v); };

  // ---- O1 lifecycle ------------------------------------------------------
  {
    const inc = await createIncident('QA lifecycle');
    const invite = await createInvite(inc);
    const member = await joinIncident(inc.id, invite, 'QA-Guest');
    const third = await joinIncident(inc.id, invite, 'QA-Third');
    const view = (await get(`/api/incidents/${inc.id}`, inc.credential)).json;
    const rosterNames = (view.participants ?? []).map((p) => p.displayName);
    // Owner cannot leave by design (403); a participant leaving is the leave path.
    const leave = (await post(`/api/incidents/${inc.id}/leave`, member.credential, {})).status;
    const end = (await post(`/api/incidents/${inc.id}/end`, inc.credential, {})).status;
    const postEndRead = (await get(`/api/incidents/${inc.id}`, third.credential)).status;
    const postEndWrite = (await post(`/api/incidents/${inc.id}/messages`, third.credential, { text: 'late', requestId: rid() })).status;
    const eventsAfterEnd = (await allEvents(inc.id, third.credential)).length;
    record(O.o1Lifecycle({
      created: 201, invite: 201, joined: 201, rosterNames,
      leave, end, postEndRead, postEndWrite, eventsAfterEnd,
    }));
  }

  // ---- O2 presence -------------------------------------------------------
  {
    const { inc, member } = await openIncident('QA presence');
    const ownerSock = await connectSocket({ incident_token: inc.credential });
    const memberSock = await connectSocket({ incident_token: member.credential });
    await wait(500);
    const presencePayloads = ownerSock.events.filter((e) => e.name === 'incident:presence').map((e) => e.payload);
    const leaveAt = Date.now();
    await post(`/api/incidents/${inc.id}/leave`, member.credential, {});
    await wait(800);
    record(O.o2Presence({
      presenceEvents: ownerSock.events.filter((e) => e.name === 'incident:presence'),
      leaveAt, memberId: member.participantId, ownerId: inc.participantId,
      presenceBeforeLeave: presencePayloads.length,
    }));
    ownerSock.socket.close(); memberSock.socket.close();

    // Join presence: a new participant must appear online to others (presence-on-join guard).
    {
      const inc2 = await createIncident('QA join-presence');
      const invite2 = await createInvite(inc2);
      const j1 = await joinIncident(inc2.id, invite2, 'QA-Joiner1');
      const j1sock = await connectSocket({ incident_token: j1.credential });
      const observer = await connectSocket({ incident_token: inc2.credential });
      await wait(600);
      const before = observer.events.filter((e) => e.name === 'incident:presence').map((e) => e.payload);
      const j2 = await joinIncident(inc2.id, invite2, 'QA-Joiner2');
      const j2sock = await connectSocket({ incident_token: j2.credential });
      await wait(800);
      const after = observer.events.filter((e) => e.name === 'incident:presence').map((e) => e.payload);
      const lastAfter = after.at(-1);
      const joinDetected = !!lastAfter && lastAfter.participantIds.includes(j2.participantId);
      record({
        id: 'O2b-join-presence',
        status: joinDetected ? 'pass' : 'fail',
        expected: 'a presence event arrives after a join and includes the new participant',
        actual: { before: before.length, after: after.length, lastAfter, joinerId: j2.participantId },
        evidence: [],
      });
      j1sock.socket.close(); j2sock.socket.close(); observer.socket.close();
    }
  }

  // ---- O3/O4 telemetry ---------------------------------------------------
  {
    const s = await connectSocket({});
    const battery = `flytbase/${DEVICE}/telemetry/battery`;
    const position = `flytbase/${DEVICE}/telemetry/${POSITION}`;
    s.socket.emit('Subscribe', { topic: battery });
    s.socket.emit('Subscribe', { topic: position });
    const windowMs = 4500;
    const started = Date.now();
    await wait(windowMs);
    const count = (t) => (s.telemetry.get(t) ?? []).filter((x) => x.at > started).length;
    const health = (await get('/api/health')).json;
    const batteryUpdates = count(battery);
    const positionUpdates = count(position);
    record(O.o3FreshnessLive({ health, batteryUpdates, windowMs }));
    record(O.o4TelemetryFlow({ positionUpdates, batteryUpdates, windowMs }));
    s.socket.close();
  }

  // ---- O5 annotations ----------------------------------------------------
  {
    const { inc, member } = await openIncident('QA annotations');
    const submitted = { kind: 'marker', label: 'QA marker', lon: -0.1276, lat: 51.5072, requestId: rid() };
    const marker = await post(`/api/incidents/${inc.id}/annotations`, inc.credential, submitted);
    const list = (await get(`/api/incidents/${inc.id}/annotations`, inc.credential)).json;
    const stored = (list.events ?? [])
      .filter((e) => e.type === 'annotation.created')
      .map((e) => e.payload?.annotation)
      .find((a) => a?.label === 'QA marker');
    const participantRestricted = await post(`/api/incidents/${inc.id}/annotations`, member.credential,
      { kind: 'restricted', label: 'blocked', lon: 1, lat: 2, radiusM: 50, requestId: rid() });
    const ownerRestricted = await post(`/api/incidents/${inc.id}/annotations`, inc.credential,
      { kind: 'restricted', label: 'zone', lon: 3, lat: 4, radiusM: 50, requestId: rid() });
    record(O.o5Annotations({
      marker: marker.status, submitted: { lon: submitted.lon, lat: submitted.lat, label: submitted.label },
      stored: stored ? { lon: stored.lon, lat: stored.lat, label: stored.label } : null,
      participantRestricted: participantRestricted.status, ownerRestricted: ownerRestricted.status,
    }));
  }

  // ---- O6 collaboration delivery + wire sequence --------------------------
  {
    const { inc, member } = await openIncident('QA collab');
    const s1 = await connectSocket({ incident_token: inc.credential });
    const s2 = await connectSocket({ incident_token: member.credential });
    await wait(500);
    for (let i = 0; i < 3; i++) {
      await post(`/api/incidents/${inc.id}/messages`, inc.credential, { text: `qa-msg-${i}`, requestId: rid() });
      await post(`/api/incidents/${inc.id}/observations`, inc.credential, { text: `qa-obs-${i}`, requestId: rid() });
    }
    await wait(3000);
    const allS1 = s1.events
      .filter((e) => e.name === 'message:changed' || e.name === 'observation:changed');
    const sentIds = allS1.map((e) => e.payload.eventId).filter(Boolean);
    const collect = (sock) =>
      sock.events.filter((e) => e.name === 'message:changed' || e.name === 'observation:changed').map((e) => e.payload.eventId).filter(Boolean);
    const wire = allS1.map((e) => ({ eventId: e.payload.eventId, sequence: e.payload.sequence }));
    const history = (await allEvents(inc.id, inc.credential)).map((e) => ({ eventId: eventIdOf(e), sequence: e.sequence }));
    const perSocket = { owner: collect(s1), member: collect(s2) };
    const lateArrivals = [];
    for (const [who, ids] of Object.entries(perSocket)) for (const id of sentIds) if (!ids.includes(id)) lateArrivals.push(`${who}:${id}`);
    record(O.o6CollabDelivery({ sentIds, received: perSocket, lateArrivals }));
    record(O.o6WireSequence({ wire, history }));
    s1.socket.close(); s2.socket.close();
  }

  // ---- O7 image validation ----------------------------------------------
  {
    const { inc } = await openIncident('QA images');
    const obs = (body) => post(`/api/incidents/${inc.id}/observations`, inc.credential, { requestId: rid(), ...body });
    const oversized = await obs({ text: 'big', images: [imageDataUrl(700 * 1024 + 1)] });
    const exactLimit = await obs({ text: 'exact', images: [imageDataUrl(700 * 1024)] });
    const badMime = await obs({ text: 'badmime', images: ['data:text/plain;base64,aGVsbG8='] });
    const notDataUrl = await obs({ text: 'noturl', images: ['https://example.com/x.png'] });
    const tooMany = await obs({ text: 'toomany', images: Array.from({ length: 5 }, () => imageDataUrl(10)) });
    const s = (r) => ({ status: r.status, error: r.json.error });
    record(O.o7Images({
      oversized: s(oversized), exactLimit: s(exactLimit), badMime: s(badMime), notDataUrl: s(notDataUrl), tooMany: s(tooMany),
    }));
  }

  // ---- O8 video availability --------------------------------------------
  {
    // Video is announced on the device topic; the control API has no list endpoint,
    // so probe the retained announcement for each advertised drone.
    const devices = (await get('/api/devices')).json.devices ?? [];
    const drones = devices.filter((d) => d.type === 'drone').slice(0, 2);
    // Stop stale streams from prior runs, then start fresh so the announce
    // reflects the current bug state.
    for (const d of drones) await http('POST', '/api/control/video', undefined, { action: 'stop', deviceId: d.id });
    await wait(500);
    const startRes = await http('POST', '/api/control/video', undefined, { action: 'start', deviceId: drones[0]?.id });
    await wait(1500);
    const { subscribeTopic } = await import('./lib.js');
    let enabledAnnounce = null;
    let announceDevice = null;
    for (const d of drones) {
      const a = await subscribeTopic(`flytbase/${d.id}/telemetry/video`, 2500);
      if (a?.enabled) { enabledAnnounce = a; announceDevice = d.id; break; }
    }
    if (enabledAnnounce) {
      const whep = await fetch(`http://localhost:8889/${announceDevice}/whep`, { method: 'OPTIONS' }).catch(() => ({ status: 0 }));
      record(O.o8Video({ controlEnabled: true, announce: enabledAnnounce, whepStatus: whep.status }));
    } else {
      record(O.o8Video({ controlEnabled: false, announce: null, whepStatus: 0, startStatus: startRes.status }));
    }
  }

  // ---- O9 reconnect gap recovery -----------------------------------------
  {
    const { inc, member } = await openIncident('QA reconnect');
    const s = await connectSocket({ incident_token: inc.credential });
    await wait(400);
    await post(`/api/incidents/${inc.id}/messages`, inc.credential, { text: 'before drop', requestId: rid() });
    const cursor = (await allEvents(inc.id, inc.credential)).at(-1)?.sequence ?? 0;
    s.socket.close(); // simulated disconnect
    await post(`/api/incidents/${inc.id}/messages`, inc.credential, { text: 'while offline-1', requestId: rid() });
    await post(`/api/incidents/${inc.id}/messages`, inc.credential, { text: 'while offline-2', requestId: rid() });
    const fetched = (await allEvents(inc.id, inc.credential, cursor)).map(eventIdOf);
    const finalFeed = (await allEvents(inc.id, inc.credential)).map(eventIdOf);
    const history = (await allEvents(inc.id, inc.credential)).map(eventIdOf);
    const missed = finalFeed.filter((id) => !history.slice(0, history.indexOf(id)).includes(id) && id !== eventIdOf(finalFeed[0]));
    // missed = events after the cursor that the socket never saw
    const beforeCursor = new Set((await allEvents(inc.id, inc.credential, 0)).filter((e) => e.sequence <= cursor).map(eventIdOf));
    const missedIds = finalFeed.filter((id) => !beforeCursor.has(id));
    void member;
    record(O.o9Reconnect({ missed: missedIds, fetched, finalFeed, history }));
  }

  // ---- O10 cross-incident isolation --------------------------------------
  {
    const a = await openIncident('QA iso A');
    const b = await openIncident('QA iso B');
    const foreign = await connectSocket({ incident_token: b.inc.credential });
    await wait(400);
    const beforeCount = foreign.events.length;
    await post(`/api/incidents/${a.inc.id}/messages`, a.inc.credential, { text: 'secret for A', requestId: rid() });
    await wait(800);
    const foreignSocketEvents = foreign.events.length - beforeCount;
    const foreignRead = (await get(`/api/incidents/${a.inc.id}`, b.inc.credential)).status;
    const foreignWrite = (await post(`/api/incidents/${a.inc.id}/messages`, b.inc.credential, { text: 'cross', requestId: rid() })).status;
    record(O.o10Isolation({ foreignSocketEvents, foreignRead, foreignWrite }));
    foreign.socket.close();
  }

  // ---- O13 environment self-report ---------------------------------------
  {
    const healthDuring = (await get('/api/health')).json;
    const s = await connectSocket({});
    s.socket.emit('Subscribe', { topic: `flytbase/${DEVICE}/telemetry/battery` });
    await wait(600);
    const before = (s.telemetry.get(`flytbase/${DEVICE}/telemetry/battery`) ?? []).length;
    await http('POST', '/api/control/fault', undefined, { kind: 'sim-offline', seconds: 20 });
    await wait(3000);
    const during = (s.telemetry.get(`flytbase/${DEVICE}/telemetry/battery`) ?? []).length;
    const healthAfterFault = (await get('/api/health')).json;
    await del('/api/control/fault');
    await wait(4000);
    const after = (s.telemetry.get(`flytbase/${DEVICE}/telemetry/battery`) ?? []).length;
    const healthAfter = (await get('/api/health')).json;
    // sim-offline must be visible in /api/health, stop telemetry, and recover when cleared.
    const telemetryStopped = during <= before && after > during;
    const reportedDuring = healthAfterFault.simulator === 'disconnected';
    record({
      ...O.o13EnvironmentSelfReport({ healthDuring, healthAfter, telemetryStopped }),
      status: telemetryStopped && reportedDuring && healthAfter.simulator === 'connected' ? 'pass' : 'fail',
      actual: { healthDuring, healthDuringFault: healthAfterFault, healthAfter, telemetryStopped, reportedDuring },
    });
    s.socket.close();
  }

  return checks;
}
