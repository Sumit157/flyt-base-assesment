import { mkdirSync, appendFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
/** Everything the QA system is allowed to know about the product under test. */

export const API = process.env.QA_API ?? 'http://localhost:4000';
export const APP = process.env.QA_APP ?? 'http://localhost:4010';
export const WHEP = process.env.QA_WHEP ?? 'http://localhost:8889';

const here = dirname(fileURLToPath(import.meta.url));
export const QA_ROOT = join(here, '..');
export const EVIDENCE_ROOT = join(QA_ROOT, 'evidence', 'runs');

export function runDir(runId) {
  const dir = join(EVIDENCE_ROOT, runId);
  mkdirSync(join(dir, 'screenshots'), { recursive: true });
  mkdirSync(join(dir, 'agent'), { recursive: true });
  return dir;
}

/** User-facing requirements (PRD-derived). Agent-visible, fault-blind. */
export const REQUIREMENTS = [
  'R1 An owner creates an incident; anyone with the invite link joins with only a display name; leaving and ending work and ending stops live access for everyone.',
  'R2 Every active member of an incident sees the same live picture: roster with online/offline presence, shared map markers and restricted areas, chat, observations with image attachments, and drone video.',
  'R3 Every write is incident-scoped: a session of another incident gets 403, an anonymous caller gets 401, and after an incident ends its sessions are revoked (401) and the record cannot change.',
  'R4 Collaboration events are delivered live to every connected member exactly once, in server order, with strictly increasing sequences; a client that reconnects recovers every missed event exactly once.',
  'R5 Telemetry freshness is honest: Live/Delayed/Stale/Disconnected/Unavailable must reflect when data last arrived; data is never shown as Live when it is not arriving. A healthy system reports healthy in /api/health.',
  'R6 Images are validated server-side: only data URLs of png/jpeg/webp/gif, at most 4, at most 700 KB decoded each; malformed or oversized input is rejected with 400 and stored nowhere.',
  'R7 Video availability is reported truthfully: a stream that is running is announced as enabled with a reachable WHEP URL; a stopped stream is announced as disabled.',
  'R8 Annotation geometry round-trips exactly, and only owners/operators may create restricted areas.',
];

/** Oracle definitions as expected behaviour (agent-visible; no fault information). */
export const ORACLE_EXPECTATIONS = [
  'O1 lifecycle: create→invite→join→read→leave→end behave as specified; after end every session gets 401 and no new event can be appended.',
  'O2 presence: participantIds in incident:presence always equal the live sockets of participants who have not left; a REST leave removes them from presence immediately.',
  'O3 freshness: while /api/health reports simulator connected, each 1 Hz attribute must keep producing updates, so its freshness state stays Live.',
  'O6 collaboration: every sent message/observation reaches every member socket within 2 s, exactly once, with wire sequence equal to the stored sequence in history.',
  'O7 images: >700 KB decoded, bad MIME, bad base64 and >4 images are all rejected with 400 invalid_image; exactly 700 KB is accepted.',
  'O8 video: control API enabled state, the announced video payload and WHEP reachability agree.',
  'O9 reconnect: after a socket drop, GET ?after=<cursor> returns exactly the missed events and the client feed equals server history.',
  'O10 isolation: incident B never receives incident A events; cross-incident REST reads are 403.',
  'O11 video frames: a playing tile advances video.currentTime over time.',
  'O12 coordinates: a rendered map entity sits at the exact lon/lat that was submitted.',
  'O13 environment: when the environment breaks (declared fault), /api/health reports it; healthy runs report simulator connected and video up.',
];

/** Endpoints an agent may probe (public product surface only). */
export const ALLOWED_ENDPOINTS = [
  'GET /api/health',
  'GET /api/devices',
  'POST /api/incidents, POST /api/incidents/join, GET /api/incidents/:id, /me, /messages?after=, /observations?after=, /annotations?after=, POST .../messages, .../observations, .../annotations, .../invites, .../leave, .../end',
  'Socket.IO: Subscribe to flytbase/{deviceId}/telemetry/{attribute}; incident_token handshake for incident:state / incident:presence / message:changed / observation:changed / annotation:changed',
  'Browser UI at http://localhost:4010 (lobby, join link, incident workspace)',
];

export function logger(dir) {
  const file = join(dir, 'runner.log');
  return (line) => {
    const text = `[${new Date().toISOString()}] ${line}`;
    appendFileSync(file, `${text}\n`);
    console.log(text);
  };
}

export function writeJson(dir, name, value) {
  writeFileSync(join(dir, name), `${JSON.stringify(value, null, 2)}\n`);
}

/** Structured observation sink handed to the exploratory agent (fault-blind by construction). */
export class ObservationBook {
  constructor() {
    this.scenarios = [];
    this.probes = [];
  }

  add(scenarioId, data) {
    this.scenarios.push({ scenarioId, ...data });
  }

  probe(name, data) {
    this.probes.push({ name, ...data });
  }

  toJSON() {
    return { collectedAt: new Date().toISOString(), scenarios: this.scenarios, probes: this.probes };
  }
}
