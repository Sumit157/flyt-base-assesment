import { randomBytes, randomUUID } from 'node:crypto';
import { io as ioc } from 'socket.io-client';
import { API } from './config.js';

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const newCred = () => randomBytes(32).toString('base64url');
export const rid = () => randomUUID();

/** 700 KB decoded as a PNG data URL — the documented ceiling. */
export const imageDataUrl = (bytes) => `data:image/png;base64,${Buffer.alloc(bytes).toString('base64')}`;

export async function req(method, path, body, token) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}
export const post = (p, b, t) => req('POST', p, b, t);
export const get = (p, t) => req('GET', p, undefined, t);
export const patch = (p, b, t) => req('PATCH', p, b, t);
export const del = (p, t) => req('DELETE', p, undefined, t);

/** One incident with an owner session. */
export async function createIncident(name) {
  const credential = newCred();
  const res = await post('/api/incidents', { name, displayName: 'QA-Owner', credential, requestId: rid() });
  if (res.status !== 201) throw new Error(`createIncident failed: ${res.status} ${JSON.stringify(res.json)}`);
  return { id: res.json.incident.id, credential, participantId: res.json.participant.id };
}

export async function joinIncident(incidentId, token, displayName = 'QA-Guest') {
  const credential = newCred();
  const res = await post('/api/incidents/join', { token, displayName, credential, requestId: rid() });
  if (res.status !== 201) throw new Error(`joinIncident failed: ${res.status} ${JSON.stringify(res.json)}`);
  return { incidentId, credential, participantId: res.json.participant.id };
}

export async function createInvite(incident, role) {
  const res = await post(`/api/incidents/${incident.id}/invites`, role ? { role } : {}, incident.credential);
  if (res.status !== 201) throw new Error(`createInvite failed: ${res.status}`);
  return res.json.invite.code;
}

/** Socket that records every incident/telemetry event it receives, with local receive time. */
export function connectSocket(auth) {
  return new Promise((resolve, reject) => {
    const socket = ioc(API, { auth, transports: ['websocket'], reconnection: false, timeout: 5000 });
    const events = [];
    const telemetry = new Map();
    socket.onAny((name, payload) => {
      if (name.startsWith('flytbase/')) {
        if (!telemetry.has(name)) telemetry.set(name, []);
        telemetry.get(name).push({ payload, at: Date.now() });
      } else if (['incident:state', 'incident:presence', 'incident:ended', 'message:changed', 'observation:changed', 'annotation:changed'].includes(name)) {
        events.push({ name, payload, at: Date.now() });
      }
    });
    socket.on('connect', () => resolve({ socket, events, telemetry, connectedAt: Date.now() }));
    socket.on('connect_error', (e) => { socket.close(); reject(e); });
  });
}

/** First retained payload on a topic (used for video announcements). */
export function subscribeTopic(topic, ms = 3000) {
  return new Promise((resolve) => {
    const s = ioc(API, { transports: ['websocket'], reconnection: false });
    const timer = setTimeout(() => { s.close(); resolve(null); }, ms);
    s.on('connect', () => s.emit('Subscribe', { topic }));
    s.on(topic, (p) => { clearTimeout(timer); s.close(); resolve(p); });
    s.on('connect_error', () => { clearTimeout(timer); s.close(); resolve(null); });
  });
}
