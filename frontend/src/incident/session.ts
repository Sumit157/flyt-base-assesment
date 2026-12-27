/** Per-incident session storage: one credential per incident, kept in localStorage (Phase 2 shortcut: localStorage only — a stolen tab gets that incident's session until it ends). */

const STORAGE_KEY = 'cockpit.incident.sessions.v1';

export interface IncidentSession {
  credential: string;
  participantId: string;
  displayName: string;
}

type SessionMap = Record<string, IncidentSession>;

function readAll(): SessionMap {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as SessionMap;
  } catch {
    return {};
  }
}

export function saveIncidentSession(incidentId: string, session: IncidentSession): void {
  const all = readAll();
  all[incidentId] = session;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}

export function getIncidentSession(incidentId: string): IncidentSession | undefined {
  return readAll()[incidentId];
}

/** 256-bit base64url credential, generated client-side; only its hash ever reaches the server. */
export function newCredential(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function newRequestId(): string {
  return crypto.randomUUID();
}
