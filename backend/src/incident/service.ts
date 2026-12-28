import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { ANNOTATION_LIMITS, COMMUNICATION_LIMITS, INCIDENT_ERRORS } from '@cockpit/protocol';
import { bugs } from '../control/bugs.js';
import type {
  Annotation,
  AnnotationEvent,
  AnnotationKind,
  AnnotationListResponse,
  CommunicationEvent,
  CommunicationEventType,
  CreateAnnotationRequest,
  CreateIncidentRequest,
  CreateIncidentResponse,
  CreateInviteRequest,
  CreateInviteResponse,
  CreateObservationRequest,
  EventListResponse,
  Incident,
  IncidentErrorCode,
  IncidentMessage,
  IncidentObservation,
  IncidentStateEvent,
  IncidentView,
  JoinIncidentRequest,
  JoinIncidentResponse,
  MeResponse,
  Participant,
  ParticipantRole,
  Invite,
  SendMessageRequest,
  UpdateAnnotationRequest,
} from '@cockpit/protocol';
import type { EventStore, IncidentState, SessionRef, StoredInvite, StoredParticipant } from './store.js';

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

interface AnnotationFields {
  label: string;
  lon: number;
  lat: number;
  radiusM: number;
}

/** Validates a complete annotation field set; 400 on any bad value. */
function sanitizeAnnotation(kind: AnnotationKind, fields: AnnotationFields): AnnotationFields {
  const label = typeof fields.label === 'string' ? fields.label.trim() : '';
  if (!label || label.length > ANNOTATION_LIMITS.labelMax) {
    throw new HttpError(400, INCIDENT_ERRORS.INVALID_ANNOTATION);
  }
  const { lon, lat, radiusM } = fields;
  if (!Number.isFinite(lon) || lon < -180 || lon > 180 || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new HttpError(400, INCIDENT_ERRORS.INVALID_ANNOTATION);
  }
  // Markers are points: any supplied radius is forced to 0.
  if (kind === 'restricted') {
    if (!Number.isFinite(radiusM) || radiusM < ANNOTATION_LIMITS.radiusMinM || radiusM > ANNOTATION_LIMITS.radiusMaxM) {
      throw new HttpError(400, INCIDENT_ERRORS.INVALID_ANNOTATION);
    }
    return { label, lon, lat, radiusM };
  }
  return { label, lon, lat, radiusM: 0 };
}

function isAnnotationKind(value: unknown): value is AnnotationKind {
  return value === 'marker' || value === 'restricted';
}

/** Trimmed text within `max`; empty only where the caller allows it (image-only observations). */
function sanitizeText(value: unknown, max: number, allowEmpty = false): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if ((!text && !allowEmpty) || text.length > max) throw new HttpError(400, INCIDENT_ERRORS.INVALID_REQUEST);
  return text;
}

/**
 * Accepts only well-formed `data:<mime>;base64,...` URLs of an allowed image type whose
 * decoded size fits the 700 KB limit — the backend never trusts the client's own checks.
 */
function sanitizeImages(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  const allowed: readonly string[] = COMMUNICATION_LIMITS.imageMimeTypes;
  if (!Array.isArray(value) || value.length > COMMUNICATION_LIMITS.imageMaxCount) {
    throw new HttpError(400, INCIDENT_ERRORS.INVALID_IMAGE);
  }
  return value.map((raw) => {
    const match = typeof raw === 'string' ? /^data:([^;,]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(raw) : null;
    const mime = match?.[1]?.toLowerCase() ?? '';
    if (!match || !allowed.includes(mime)) throw new HttpError(400, INCIDENT_ERRORS.INVALID_IMAGE);
    const payload = match[2];
    const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
    const decodedBytes = (payload.length / 4) * 3 - padding;
    if (!bugs.on('image-size-unchecked') && decodedBytes > COMMUNICATION_LIMITS.imageMaxBytes) {
      throw new HttpError(400, INCIDENT_ERRORS.INVALID_IMAGE);
    }
    return raw as string;
  });
}

export interface IncidentServiceOptions {
  store: EventStore;
  now?: () => number;
  inviteTtlSeconds?: number;
  /** Called after a roster change so the socket hub can broadcast `incident:state`. */
  onChange?: (incidentId: string) => void;
  /** Called after `incident.ended` so the hub can broadcast and clear the room. */
  onEnded?: (incidentId: string, endedAt: string) => void;
  /** Called after an annotation event so the hub can broadcast `annotation:changed`. */
  onAnnotation?: (incidentId: string, event: AnnotationEvent) => void;
  /** Called after a chat/observation event so the hub can broadcast it to the room. */
  onCommunication?: (incidentId: string, event: CommunicationEvent) => void;
}

export class IncidentService {
  private readonly store: EventStore;
  private readonly now: () => number;
  private readonly inviteTtlSeconds: number;
  private readonly onChange?: (incidentId: string) => void;
  private readonly onEnded?: (incidentId: string, endedAt: string) => void;
  private readonly onAnnotation?: (incidentId: string, event: AnnotationEvent) => void;
  private readonly onCommunication?: (incidentId: string, event: CommunicationEvent) => void;

  constructor(opts: IncidentServiceOptions) {
    this.store = opts.store;
    this.now = opts.now ?? Date.now;
    this.inviteTtlSeconds = opts.inviteTtlSeconds ?? 24 * 3600;
    this.onChange = opts.onChange;
    this.onEnded = opts.onEnded;
    this.onAnnotation = opts.onAnnotation;
    this.onCommunication = opts.onCommunication;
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

  // --- Map annotations (Phase 3, Block 2) --------------------------------

  listAnnotations(incidentId: string, participantId: string, afterSeq = 0): AnnotationListResponse {
    const state = this.mustState(incidentId);
    this.requireMember(state, participantId);
    const events = this.store
      .events(incidentId, afterSeq)
      .filter((e): e is AnnotationEvent => e.type.startsWith('annotation.'));
    return { events, lastSequence: state.lastSequence };
  }

  createAnnotation(incidentId: string, participantId: string, body: Partial<CreateAnnotationRequest>): Annotation {
    const state = this.mustState(incidentId);
    const participant = this.requireMember(state, participantId);
    if (state.incident.status !== 'open') throw new HttpError(403, INCIDENT_ERRORS.INCIDENT_CLOSED);
    const kind = body?.kind;
    if (!isAnnotationKind(kind)) throw new HttpError(400, INCIDENT_ERRORS.INVALID_ANNOTATION);
    // Role gate: only owners and operators may draw restricted areas (markers are open to all).
    if (
      !bugs.on('restricted-any-role') &&
      kind === 'restricted' &&
      participant.role !== 'owner' &&
      participant.role !== 'operator'
    ) {
      throw new HttpError(403, INCIDENT_ERRORS.FORBIDDEN);
    }
    const fields = sanitizeAnnotation(kind, {
      label: typeof body?.label === 'string' ? body.label : '',
      lon: Number(body?.lon),
      lat: Number(body?.lat),
      radiusM: Number(body?.radiusM),
    });

    const requestId = typeof body?.requestId === 'string' ? body.requestId : '';
    if (requestId) {
      // Idempotency: a retried create returns the original annotation, never a second one.
      const existing = this.store
        .events(incidentId)
        .find((e) => e.type === 'annotation.created' && e.payload.requestId === requestId);
      if (existing && existing.type === 'annotation.created') return existing.payload.annotation;
    }

    const annotation: Annotation = {
      id: randomUUID(),
      incidentId,
      authorId: participantId,
      authorName: participant.displayName,
      kind,
      ...fields,
      createdAt: new Date(this.now()).toISOString(),
    };
    const ev = this.store.append({
      incidentId,
      type: 'annotation.created',
      payload: { requestId, annotation },
      actorId: participantId,
    });
    this.onAnnotation?.(incidentId, ev as AnnotationEvent);
    return annotation;
  }

  updateAnnotation(
    incidentId: string,
    participantId: string,
    annotationId: string,
    body: Partial<UpdateAnnotationRequest>,
  ): Annotation {
    const state = this.mustState(incidentId);
    this.requireMember(state, participantId);
    if (state.incident.status !== 'open') throw new HttpError(403, INCIDENT_ERRORS.INCIDENT_CLOSED);
    const existing = state.annotations.get(annotationId);
    if (!existing) throw new HttpError(404, INCIDENT_ERRORS.NOT_FOUND);
    this.requireAnnotationEditor(state, existing, participantId);

    const fields = sanitizeAnnotation(existing.kind, {
      label: body?.label !== undefined ? String(body.label) : existing.label,
      lon: body?.lon !== undefined ? Number(body.lon) : existing.lon,
      lat: body?.lat !== undefined ? Number(body.lat) : existing.lat,
      radiusM: body?.radiusM !== undefined ? Number(body.radiusM) : existing.radiusM,
    });
    const annotation: Annotation = { ...existing, ...fields };
    const ev = this.store.append({
      incidentId,
      type: 'annotation.updated',
      payload: { annotation },
      actorId: participantId,
    });
    this.onAnnotation?.(incidentId, ev as AnnotationEvent);
    return annotation;
  }

  deleteAnnotation(incidentId: string, participantId: string, annotationId: string): { id: string } {
    const state = this.mustState(incidentId);
    this.requireMember(state, participantId);
    if (state.incident.status !== 'open') throw new HttpError(403, INCIDENT_ERRORS.INCIDENT_CLOSED);
    const existing = state.annotations.get(annotationId);
    if (!existing) throw new HttpError(404, INCIDENT_ERRORS.NOT_FOUND);
    this.requireAnnotationEditor(state, existing, participantId);

    const ev = this.store.append({
      incidentId,
      type: 'annotation.deleted',
      payload: { id: annotationId },
      actorId: participantId,
    });
    this.onAnnotation?.(incidentId, ev as AnnotationEvent);
    return { id: annotationId };
  }

  /** Authors may edit their own annotation; the owner may edit any (approved permission design). */
  private requireAnnotationEditor(state: IncidentState, annotation: Annotation, participantId: string): void {
    if (annotation.authorId !== participantId && state.incident.ownerParticipantId !== participantId) {
      throw new HttpError(403, INCIDENT_ERRORS.FORBIDDEN);
    }
  }

  /** Active member of the incident; unknown or departed sessions are 401. */
  private requireMember(state: IncidentState, participantId: string): StoredParticipant {
    const participant = state.participants.get(participantId);
    if (!participant || participant.leftAt) throw new HttpError(401, INCIDENT_ERRORS.UNAUTHORIZED);
    return participant;
  }

  // --- Chat & observations (Phase 3, Block 3) ----------------------------

  listMessages(incidentId: string, participantId: string, afterSeq = 0): EventListResponse {
    return this.listCommunication(incidentId, participantId, afterSeq, 'message.sent');
  }

  listObservations(incidentId: string, participantId: string, afterSeq = 0): EventListResponse {
    return this.listCommunication(incidentId, participantId, afterSeq, 'observation.created');
  }

  sendMessage(incidentId: string, participantId: string, body: Partial<SendMessageRequest>): IncidentMessage {
    const state = this.mustState(incidentId);
    const participant = this.requireMember(state, participantId);
    if (!bugs.on('closed-writable') && state.incident.status !== 'open') {
      throw new HttpError(403, INCIDENT_ERRORS.INCIDENT_CLOSED);
    }
    const text = sanitizeText(body?.text, COMMUNICATION_LIMITS.messageMax);
    const requestId = requireString(body?.requestId);

    const existing = this.findRequested(incidentId, 'message.sent', requestId);
    if (existing?.type === 'message.sent') return existing.payload.message; // retry → same message

    const message: IncidentMessage = {
      id: randomUUID(),
      incidentId,
      authorId: participantId,
      authorName: participant.displayName,
      text,
      createdAt: new Date(this.now()).toISOString(),
    };
    const ev = this.store.append({
      incidentId,
      type: 'message.sent',
      payload: { requestId, message },
      actorId: participantId,
    });
    this.onCommunication?.(incidentId, ev as CommunicationEvent);
    return message;
  }

  createObservation(
    incidentId: string,
    participantId: string,
    body: Partial<CreateObservationRequest>,
  ): IncidentObservation {
    const state = this.mustState(incidentId);
    const participant = this.requireMember(state, participantId);
    if (!bugs.on('closed-writable') && state.incident.status !== 'open') {
      throw new HttpError(403, INCIDENT_ERRORS.INCIDENT_CLOSED);
    }
    const images = sanitizeImages(body?.images);
    const text = sanitizeText(body?.text, COMMUNICATION_LIMITS.observationTextMax, true);
    if (!text && images.length === 0) throw new HttpError(400, INCIDENT_ERRORS.INVALID_REQUEST);
    const requestId = requireString(body?.requestId);

    const existing = this.findRequested(incidentId, 'observation.created', requestId);
    if (existing?.type === 'observation.created') return existing.payload.observation; // retry → same one

    const observation: IncidentObservation = {
      id: randomUUID(),
      incidentId,
      authorId: participantId,
      authorName: participant.displayName,
      text,
      images,
      createdAt: new Date(this.now()).toISOString(),
    };
    const ev = this.store.append({
      incidentId,
      type: 'observation.created',
      payload: { requestId, observation },
      actorId: participantId,
    });
    this.onCommunication?.(incidentId, ev as CommunicationEvent);
    return observation;
  }

  /** One feed per entity kind, ordered by the store's gapless sequence. */
  private listCommunication(
    incidentId: string,
    participantId: string,
    afterSeq: number,
    type: CommunicationEventType,
  ): EventListResponse {
    const state = this.mustState(incidentId);
    this.requireMember(state, participantId);
    const events = this.store.events(incidentId, afterSeq).filter((e) => e.type === type);
    // QA defect: a gap fetch silently drops the newest event while still reporting the
    // full cursor, so the client believes it is caught up (default OFF).
    if (bugs.on('gap-loses-latest') && afterSeq > 0 && events.length > 0) {
      return { events: events.slice(0, -1), lastSequence: state.lastSequence };
    }
    return { events, lastSequence: state.lastSequence };
  }

  /** Idempotency: a retried create with the same requestId resolves to its original event. */
  private findRequested(incidentId: string, type: CommunicationEventType, requestId: string): CommunicationEvent | undefined {
    return this.store
      .events(incidentId)
      .find(
        (e): e is CommunicationEvent =>
          e.type === type && (e.payload as { requestId?: string }).requestId === requestId,
      );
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
