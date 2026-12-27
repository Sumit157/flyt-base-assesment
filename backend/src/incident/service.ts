import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { INCIDENT_ERRORS } from '@cockpit/protocol';
import type {
  CreateIncidentRequest,
  CreateIncidentResponse,
  CreateInviteRequest,
  CreateInviteResponse,
  Incident,
  IncidentErrorCode,
  IncidentStateEvent,
  IncidentView,
  JoinIncidentRequest,
  JoinIncidentResponse,
  MeResponse,
  Participant,
  ParticipantRole,
  Invite,
} from '@cockpit/protocol';
import type { EventStore, SessionRef, StoredInvite, StoredParticipant } from './store.js';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: IncidentErrorCode,
  ) {
    super(code);
  }
}

export function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Roles an invite may carry; `owner` is assigned only to the creator (ADR-002). */
const INVITE_ROLES: ParticipantRole[] = ['operator', 'participant', 'reviewer'];
const MIN_CREDENTIAL_LENGTH = 32;

function requireString(value: unknown, min = 1): string {
  if (typeof value !== 'string' || value.length < min || value.trim().length === 0) {
    throw new HttpError(400, INCIDENT_ERRORS.INVALID_REQUEST);
  }
  return value;
}

function publicParticipant(p: StoredParticipant): Participant {
  const { sessionHash: _sessionHash, ...rest } = p;
  return rest;
}

function publicInvite(i: StoredInvite): Invite {
  const { tokenHash: _tokenHash, ...rest } = i;
  return rest;
}

export interface IncidentServiceOptions {
  store: EventStore;
  now?: () => number;
  inviteTtlSeconds?: number;
  /** Called after a roster change so the socket hub can broadcast `incident:state`. */
  onChange?: (incidentId: string) => void;
  /** Called after `incident.ended` so the hub can broadcast and clear the room. */
  onEnded?: (incidentId: string, endedAt: string) => void;
}

export class IncidentService {
  private readonly store: EventStore;
  private readonly now: () => number;
  private readonly inviteTtlSeconds: number;
  private readonly onChange?: (incidentId: string) => void;
  private readonly onEnded?: (incidentId: string, endedAt: string) => void;

  constructor(opts: IncidentServiceOptions) {
    this.store = opts.store;
    this.now = opts.now ?? Date.now;
    this.inviteTtlSeconds = opts.inviteTtlSeconds ?? 24 * 3600;
    this.onChange = opts.onChange;
    this.onEnded = opts.onEnded;
  }

  // --- Lifecycle ---------------------------------------------------------

  create(body: Partial<CreateIncidentRequest>): CreateIncidentResponse {
    const name = requireString(body?.name);
    const displayName = requireString(body?.displayName);
    const credential = requireString(body?.credential, MIN_CREDENTIAL_LENGTH);
    const requestId = requireString(body?.requestId);
    const location = typeof body?.location === 'string' && body.location.trim() ? body.location : undefined;
    const sessionHash = sha256(credential);

    // Idempotency L1 (ADR-002): same requestId → same incident, never a second one.
    const existing = this.store.findRequest(requestId);
    if (existing) {
      const participant = this.store.state(existing.incidentId)?.participants.get(existing.participantId);
      if (!participant || participant.sessionHash !== sessionHash) {
        throw new HttpError(409, INCIDENT_ERRORS.IDEMPOTENCY_CONFLICT);
      }
      return { incident: this.mustState(existing.incidentId).incident, participant: publicParticipant(participant) };
    }
    // A credential already active as a session elsewhere must not steal the session index.
    if (this.store.findSession(sessionHash)) throw new HttpError(409, INCIDENT_ERRORS.IDEMPOTENCY_CONFLICT);

    const incidentId = randomUUID();
    const participantId = randomUUID();
    this.store.append({
      incidentId,
      type: 'incident.created',
      payload: {
        requestId,
        name,
        ...(location ? { location } : {}),
        owner: { participantId, displayName, role: 'owner', sessionHash },
      },
    });
    const state = this.mustState(incidentId);
    return { incident: state.incident, participant: publicParticipant(state.participants.get(participantId)!) };
  }

  join(incidentId: string, body: Partial<JoinIncidentRequest>): JoinIncidentResponse {
    requireString(incidentId);
    const token = requireString(body?.token);
    const displayName = requireString(body?.displayName);
    const credential = requireString(body?.credential, MIN_CREDENTIAL_LENGTH);
    const requestId = requireString(body?.requestId);
    const sessionHash = sha256(credential);
    const state = this.mustState(incidentId);

    // Idempotency L1: a retried join returns the original participant.
    const existing = this.store.findRequest(requestId);
    if (existing) {
      if (existing.incidentId !== incidentId) throw new HttpError(409, INCIDENT_ERRORS.IDEMPOTENCY_CONFLICT);
      const participant = state.participants.get(existing.participantId);
      if (!participant || participant.sessionHash !== sessionHash) {
        throw new HttpError(409, INCIDENT_ERRORS.IDEMPOTENCY_CONFLICT);
      }
      return { incident: state.incident, participant: publicParticipant(participant) };
    }

    // Idempotency L2: one active session per (incident, credential) — no duplicate roster rows.
    const active = this.store.findSession(sessionHash);
    if (active) {
      if (active.incidentId !== incidentId) throw new HttpError(409, INCIDENT_ERRORS.IDEMPOTENCY_CONFLICT);
      const participant = state.participants.get(active.participantId);
      if (participant) return { incident: state.incident, participant: publicParticipant(participant) };
    }

    const inviteRef = this.store.findInvite(sha256(token));
    if (!inviteRef || inviteRef.incidentId !== incidentId) throw new HttpError(403, INCIDENT_ERRORS.INVITE_INVALID);
    const invite = state.invites.get(inviteRef.inviteId);
    if (!invite) throw new HttpError(403, INCIDENT_ERRORS.INVITE_INVALID);
    if (invite.revokedAt) throw new HttpError(403, INCIDENT_ERRORS.INVITE_REVOKED);
    if (this.now() >= Date.parse(invite.expiresAt)) throw new HttpError(403, INCIDENT_ERRORS.INVITE_EXPIRED);
    if (state.incident.status !== 'open') throw new HttpError(403, INCIDENT_ERRORS.INCIDENT_CLOSED);

    const participantId = randomUUID();
    this.store.append({
      incidentId,
      type: 'participant.joined',
      payload: { requestId, participantId, displayName, role: invite.role, sessionHash, inviteId: invite.id },
      actorId: participantId,
    });
    this.onChange?.(incidentId);
    return { incident: state.incident, participant: publicParticipant(state.participants.get(participantId)!) };
  }

  /** Join addressed by the invite token alone — the link and paste-code flows have no incident id yet. */
  joinByToken(body: Partial<JoinIncidentRequest>): JoinIncidentResponse {
    const token = requireString(body?.token);
    const ref = this.store.findInvite(sha256(token));
    if (!ref) throw new HttpError(403, INCIDENT_ERRORS.INVITE_INVALID);
    return this.join(ref.incidentId, body);
  }

  leave(incidentId: string, participantId: string): void {
    const state = this.mustState(incidentId);
    // The owner stays until they end the incident — leaving would orphan it unmanageable.
    if (state.incident.ownerParticipantId === participantId) {
      throw new HttpError(403, INCIDENT_ERRORS.FORBIDDEN);
    }
    const participant = state.participants.get(participantId);
    if (!participant || participant.leftAt) return; // leaving twice is a no-op
    this.store.append({ incidentId, type: 'participant.left', payload: { participantId }, actorId: participantId });
    this.onChange?.(incidentId);
  }

  end(incidentId: string, participantId: string): Incident {
    const state = this.mustState(incidentId);
    if (state.incident.ownerParticipantId !== participantId) throw new HttpError(403, INCIDENT_ERRORS.OWNER_REQUIRED);
    if (state.incident.status !== 'open') throw new HttpError(403, INCIDENT_ERRORS.INCIDENT_CLOSED);
    const ev = this.store.append({
      incidentId,
      type: 'incident.ended',
      payload: { endedBy: participantId },
      actorId: participantId,
    });
    this.onEnded?.(incidentId, ev.occurredAt);
    return state.incident;
  }

  // --- Invitations -------------------------------------------------------

  createInvite(incidentId: string, participantId: string, body: Partial<CreateInviteRequest>): CreateInviteResponse {
    const state = this.mustState(incidentId);
    this.requireOwner(state.incident, participantId);
    if (state.incident.status !== 'open') throw new HttpError(403, INCIDENT_ERRORS.INCIDENT_CLOSED);
    const role = (body?.role ?? 'participant') as ParticipantRole;
    if (!INVITE_ROLES.includes(role)) throw new HttpError(400, INCIDENT_ERRORS.INVALID_REQUEST);

    const inviteId = randomUUID();
    const token = randomBytes(24).toString('base64url');
    const expiresAt = new Date(this.now() + this.inviteTtlSeconds * 1000).toISOString();
    const ev = this.store.append({
      incidentId,
      type: 'invite.created',
      payload: { inviteId, role, tokenHash: sha256(token), expiresAt },
      actorId: participantId,
    });
    return {
      invite: {
        id: inviteId,
        incidentId,
        role,
        createdAt: ev.occurredAt,
        expiresAt,
        code: token, // raw token, returned exactly once (ADR-003)
      },
    };
  }

  listInvites(incidentId: string, participantId: string): Invite[] {
    const state = this.mustState(incidentId);
    this.requireOwner(state.incident, participantId);
    return [...state.invites.values()].map(publicInvite);
  }

  revokeInvite(incidentId: string, participantId: string, inviteId: string): void {
    const state = this.mustState(incidentId);
    this.requireOwner(state.incident, participantId);
    if (state.incident.status !== 'open') throw new HttpError(403, INCIDENT_ERRORS.INCIDENT_CLOSED);
    const invite = state.invites.get(inviteId);
    if (!invite) throw new HttpError(404, INCIDENT_ERRORS.NOT_FOUND);
    if (invite.revokedAt) return; // revoking twice is a no-op
    this.store.append({
      incidentId,
      type: 'invite.revoked',
      payload: { inviteId, reason: 'owner_revoked' },
      actorId: participantId,
    });
  }

  // --- Reads -------------------------------------------------------------

  get(incidentId: string): IncidentView {
    const state = this.mustState(incidentId);
    return { incident: state.incident, participants: [...state.participants.values()].map(publicParticipant) };
  }

  me(incidentId: string, participantId: string): MeResponse {
    const state = this.mustState(incidentId);
    const participant = state.participants.get(participantId);
    if (!participant) throw new HttpError(401, INCIDENT_ERRORS.UNAUTHORIZED);
    return { incident: state.incident, participant: publicParticipant(participant) };
  }

  // --- Session resolution (REST auth + Socket.IO handshake) --------------

  /** 401 when the credential is unknown/revoked; 403 when it belongs to another incident. */
  resolveSession(incidentId: string, credential: string): SessionRef {
    const ref = credential ? this.store.findSession(sha256(credential)) : undefined;
    if (!ref) throw new HttpError(401, INCIDENT_ERRORS.UNAUTHORIZED);
    if (ref.incidentId !== incidentId) throw new HttpError(403, INCIDENT_ERRORS.FORBIDDEN);
    return ref;
  }

  /** Socket handshake: undefined → reject the connection (`unauthorized`). */
  validateToken(token: string): SessionRef | undefined {
    return token ? this.store.findSession(sha256(token)) : undefined;
  }

  isOwner(incidentId: string, participantId: string): boolean {
    return this.store.state(incidentId)?.incident.ownerParticipantId === participantId;
  }

  /** Snapshot for `incident:state` broadcasts; undefined when the incident is unknown. */
  view(incidentId: string): IncidentStateEvent | undefined {
    const state = this.store.state(incidentId);
    if (!state) return undefined;
    return { incident: state.incident, participants: [...state.participants.values()].map(publicParticipant) };
  }

  private mustState(incidentId: string) {
    const state = this.store.state(incidentId);
    if (!state) throw new HttpError(404, INCIDENT_ERRORS.NOT_FOUND);
    return state;
  }

  private requireOwner(incident: Incident, participantId: string): void {
    if (incident.ownerParticipantId !== participantId) throw new HttpError(403, INCIDENT_ERRORS.OWNER_REQUIRED);
  }
}
