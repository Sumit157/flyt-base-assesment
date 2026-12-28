export const ORG_ID = 'flytbase';

export type FlightStatus = 'standby' | 'taking_off' | 'in_flight' | 'landing';

export type DroneAttribute =
  | 'heartbeat'
  | 'global_position'
  | 'attitude'
  | 'battery'
  | 'flight_status'
  | 'alerts'
  | 'video';

export type DockAttribute = 'heartbeat' | 'dock';

export type TelemetryAttribute = DroneAttribute | DockAttribute;

export const DRONE_ATTRIBUTES: DroneAttribute[] = [
  'heartbeat',
  'global_position',
  'attitude',
  'battery',
  'flight_status',
  'alerts',
  'video',
];

export const DOCK_ATTRIBUTES: DockAttribute[] = ['heartbeat', 'dock'];

// --- Telemetry freshness (Phase 3, decision D4) ---

export type FreshnessState = 'live' | 'delayed' | 'stale' | 'disconnected' | 'unavailable';

/**
 * Expected update interval per attribute, measured from the simulator: tick is 500 ms
 * and world.ts publishes position/attitude every tick (2 Hz), heartbeat/battery/
 * flight_status/dock on every 2nd tick (1 Hz). Event-driven attributes (alerts, video)
 * are intentionally absent — they have no cadence, so freshness does not apply.
 */
export const EXPECTED_INTERVAL_MS: Partial<Record<TelemetryAttribute, number>> = {
  global_position: 500,
  attitude: 500,
  heartbeat: 1000,
  battery: 1000,
  flight_status: 1000,
  dock: 1000,
};

/**
 * Age thresholds beyond the Live window (D4): ≤ 10 s Delayed (covers the default
 * socket-delay fault of 1500 ms plus jitter), ≤ 60 s Stale (sim paused), older counts
 * as Disconnected. Freshness always uses local receipt time, never payload timestamps
 * (browser/container clock skew).
 */
export const FRESHNESS_THRESHOLDS = {
  delayedMs: 10_000,
  disconnectedMs: 60_000,
} as const;

export function topic(orgId: string, deviceId: string, attribute: TelemetryAttribute): string {
  return `${orgId}/${deviceId}/telemetry/${attribute}`;
}

export interface ParsedTopic {
  orgId: string;
  deviceId: string;
  attribute: TelemetryAttribute;
}

export function parseTopic(t: string): ParsedTopic | null {
  const parts = t.split('/');
  if (parts.length !== 4 || parts[2] !== 'telemetry') return null;
  return { orgId: parts[0], deviceId: parts[1], attribute: parts[3] as TelemetryAttribute };
}

export interface HeartbeatPayload {
  connected: boolean;
  system_time: number;
  device_heartbeat_timestamp: number;
}

export interface GlobalPositionPayload {
  position: {
    latitude: number;
    longitude: number;
    height: number;
    elevation: number;
    gps_satellites: number;
  };
  speed: { horizontal: number; vertical: number };
  home_position: { latitude: number; longitude: number; distance: number };
  timestamp: number;
}

export interface AttitudePayload {
  roll: number;
  pitch: number;
  yaw: number;
}

export interface BatteryPayload {
  percent: number;
  voltage: number;
  temperature: number;
  remaining_flight_time: number;
}

export interface FlightStatusPayload {
  flight_status: FlightStatus;
  mode: 'auto' | 'manual';
  in_air: boolean;
  armed: boolean;
}

export interface AlertPayload {
  level: 'info' | 'warning' | 'error';
  code: string;
  message: string;
  timestamp: number;
}

export interface VideoPayload {
  enabled: boolean;
  url: string | null;
}

export type DockStatus = 'closed' | 'opening' | 'open' | 'closing';

export interface DockPayload {
  status: DockStatus;
  dock_location: { latitude: number; longitude: number; altitude: number };
  weather: {
    temperature: number;
    humidity: number;
    rainfall: number;
    wind: { speed: number; direction: number };
  };
}

export type CommandType = 'takeoff' | 'land';

export interface Command {
  deviceId: string;
  type: CommandType;
}

export interface CommandAck {
  ok: boolean;
  error?: string;
}

export interface SimControl {
  action: 'start' | 'stop' | 'reset';
  speed?: number;
}

export interface VideoControl {
  action: 'start' | 'stop';
  deviceId?: string;
}

export interface DeviceInfo {
  id: string;
  type: 'drone' | 'dock';
  name: string;
  dockId?: string;
  droneId?: string;
}

export interface DroneSnapshot {
  id: string;
  status: FlightStatus;
  latitude: number;
  longitude: number;
  height: number;
  heading: number;
  battery: number;
}

export interface SimSnapshot {
  running: boolean;
  speed: number;
  tick: number;
  drones: Record<string, DroneSnapshot>;
}

export const DEVICES_TOPIC = 'devices';

export interface AddDroneRequest {
  name?: string;
  latitude?: number;
  longitude?: number;
}

export interface PublishMessage {
  topic: string;
  payload: unknown;
}

export const CLIENT_EVENTS = {
  SUBSCRIBE: 'Subscribe',
  UNSUBSCRIBE: 'Unsubscribe',
  COMMAND: 'command',
} as const;

export const SIM_EVENTS = {
  PUBLISH: 'publish',
} as const;

export type FaultKind =
  | 'socket-kick'
  | 'socket-refuse'
  | 'socket-delay'
  | 'socket-drop'
  | 'sim-offline'
  | 'video-freeze'
  | 'video-stutter'
  | 'video-degrade'
  | 'video-flicker';

export const FAULT_KINDS: FaultKind[] = [
  'socket-kick',
  'socket-refuse',
  'socket-delay',
  'socket-drop',
  'sim-offline',
  'video-freeze',
  'video-stutter',
  'video-degrade',
  'video-flicker',
];

export interface FaultRequest {
  kind: FaultKind;
  /** Video faults only: one drone, or every drone when omitted. */
  deviceId?: string;
  /** How long the fault stays active. Omitted = until cleared (kick is instantaneous). */
  seconds?: number;
  /** socket-delay: milliseconds; socket-drop: percent 0..100; video-flicker: restart period in seconds. */
  value?: number;
}

export interface ActiveFault {
  kind: FaultKind;
  deviceId?: string;
  /** Epoch ms when it clears itself, or null when it stays until cleared. */
  until: number | null;
  value?: number;
}

// ---------------------------------------------------------------------------
// Incident domain (Phase 2) — see docs/architecture/adr/ADR-001..004

export type IncidentStatus = 'open' | 'closed';

export type ParticipantRole = 'owner' | 'operator' | 'participant' | 'reviewer';

/** Incident as exposed over REST/socket. No hashes, no secrets. */
export interface Incident {
  id: string;
  name: string;
  status: IncidentStatus;
  location?: string;
  createdAt: string;
  endedAt?: string;
  ownerParticipantId: string;
}

export interface Participant {
  id: string;
  incidentId: string;
  displayName: string;
  role: ParticipantRole;
  joinedAt: string;
  leftAt?: string;
}

/** Invite metadata safe to expose; the raw token exists only in the create response. */
export interface Invite {
  id: string;
  incidentId: string;
  role: ParticipantRole;
  createdAt: string;
  expiresAt: string;
  revokedAt?: string;
}

export interface CreatedInvite extends Invite {
  /** Raw token — returned exactly once, never stored or re-readable. */
  code: string;
}

// --- Event log envelope (one JSONL line per event, see ADR-001) ---

export type AnnotationEventType = 'annotation.created' | 'annotation.updated' | 'annotation.deleted';

export type CommunicationEventType = 'message.sent' | 'observation.created';

export type IncidentEventType =
  | 'incident.created'
  | 'participant.joined'
  | 'participant.left'
  | 'invite.created'
  | 'invite.revoked'
  | 'incident.ended'
  | AnnotationEventType
  | CommunicationEventType;

export interface IncidentEventBase {
  incidentId: string;
  /** Monotonic and gapless per incident; assigned inside the synchronous append. */
  sequence: number;
  eventId: string;
  /** Server ISO timestamps; client timestamps are informational only. */
  occurredAt: string;
  receivedAt: string;
  actorId?: string;
}

export interface IncidentCreatedPayload {
  requestId: string;
  name: string;
  location?: string;
  owner: {
    participantId: string;
    displayName: string;
    role: ParticipantRole;
    sessionHash: string;
  };
}

export interface ParticipantJoinedPayload {
  requestId: string;
  participantId: string;
  displayName: string;
  role: ParticipantRole;
  sessionHash: string;
  inviteId: string;
}

export interface ParticipantLeftPayload {
  participantId: string;
}

export interface InviteCreatedPayload {
  inviteId: string;
  role: ParticipantRole;
  tokenHash: string;
  expiresAt: string;
}

export interface InviteRevokedPayload {
  inviteId: string;
  reason: 'owner_revoked' | 'incident_ended';
}

export interface IncidentEndedPayload {
  endedBy: string;
}

export type IncidentEvent =
  | (IncidentEventBase & { type: 'incident.created'; payload: IncidentCreatedPayload })
  | (IncidentEventBase & { type: 'participant.joined'; payload: ParticipantJoinedPayload })
  | (IncidentEventBase & { type: 'participant.left'; payload: ParticipantLeftPayload })
  | (IncidentEventBase & { type: 'invite.created'; payload: InviteCreatedPayload })
  | (IncidentEventBase & { type: 'invite.revoked'; payload: InviteRevokedPayload })
  | (IncidentEventBase & { type: 'incident.ended'; payload: IncidentEndedPayload })
  | (IncidentEventBase & { type: 'annotation.created'; payload: AnnotationCreatedPayload })
  | (IncidentEventBase & { type: 'annotation.updated'; payload: AnnotationUpdatedPayload })
  | (IncidentEventBase & { type: 'annotation.deleted'; payload: AnnotationDeletedPayload })
  | (IncidentEventBase & { type: 'message.sent'; payload: MessageSentPayload })
  | (IncidentEventBase & { type: 'observation.created'; payload: ObservationCreatedPayload });

// --- Map annotations (Phase 3, Block 2) ---

export type AnnotationKind = 'marker' | 'restricted';

/** Shared map annotation. Sequence/timestamps live on the event envelope, not here. */
export interface Annotation {
  id: string;
  incidentId: string;
  authorId: string;
  authorName: string;
  kind: AnnotationKind;
  label: string;
  lon: number;
  lat: number;
  /** Circle radius in metres; markers are always 0. */
  radiusM: number;
  /** Server timestamp of the event that created this annotation. */
  createdAt: string;
}

export interface AnnotationCreatedPayload {
  requestId: string;
  annotation: Annotation;
}

export interface AnnotationUpdatedPayload {
  annotation: Annotation;
}

export interface AnnotationDeletedPayload {
  id: string;
}

// --- Chat & observations (Phase 3, Block 3) ---

/** One chat line. Sequence/timestamps live on the event envelope. */
export interface IncidentMessage {
  id: string;
  incidentId: string;
  authorId: string;
  authorName: string;
  text: string;
  /** Server timestamp of the event that created this message. */
  createdAt: string;
}

export interface IncidentObservation {
  id: string;
  incidentId: string;
  authorId: string;
  authorName: string;
  text: string;
  /** Data URLs (`data:<mime>;base64,...`) validated server-side: MIME type and decoded size. */
  images: string[];
  /** Server timestamp of the event that created this observation. */
  createdAt: string;
}

export interface MessageSentPayload {
  requestId: string;
  message: IncidentMessage;
}

export interface ObservationCreatedPayload {
  requestId: string;
  observation: IncidentObservation;
}

/** Validation bounds shared by the server and the workspace forms. */
export const COMMUNICATION_LIMITS = {
  /** Hard cap on a chat message (assessment requirement). */
  messageMax: 2000,
  observationTextMax: 4000,
  /** Decoded (pre-base64) bytes per image — the approved 700 KB limit. */
  imageMaxBytes: 700 * 1024,
  imageMaxCount: 4,
  imageMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
} as const;

/** The annotation events only, as served by `GET /annotations?after=` and `annotation:changed`. */
export type AnnotationEvent = Extract<IncidentEvent, { type: AnnotationEventType }>;
export type CommunicationEvent = Extract<IncidentEvent, { type: CommunicationEventType }>;

/** Validation bounds shared by the server and the workspace form. */
export const ANNOTATION_LIMITS = {
  labelMax: 120,
  radiusMinM: 1,
  radiusMaxM: 100_000,
} as const;

// --- REST DTOs (/api/incidents) ---

export interface CreateIncidentRequest {
  name: string;
  displayName: string;
  /** Client-generated 256-bit credential; only its SHA-256 hash is stored server-side. */
  credential: string;
  /** One uuid per logical form submission, reused on retry (idempotency key). */
  requestId: string;
  location?: string;
}

export interface JoinIncidentRequest {
  token: string;
  displayName: string;
  credential: string;
  requestId: string;
}

export interface CreateInviteRequest {
  role?: ParticipantRole;
}

export interface IncidentView {
  incident: Incident;
  participants: Participant[];
}

export interface IncidentResponse {
  incident: Incident;
  participants: Participant[];
}

export interface MeResponse {
  incident: Incident;
  participant: Participant;
}

export interface CreateIncidentResponse {
  incident: Incident;
  participant: Participant;
}

export interface JoinIncidentResponse {
  incident: Incident;
  participant: Participant;
}

export interface CreateInviteResponse {
  invite: CreatedInvite;
}

export interface InviteListResponse {
  invites: Invite[];
}

export interface CreateAnnotationRequest {
  kind: AnnotationKind;
  label: string;
  lon: number;
  lat: number;
  /** Required for `restricted`; ignored for `marker`. */
  radiusM?: number;
  /** One uuid per logical form submission, reused on retry (idempotency key). */
  requestId: string;
}

export interface UpdateAnnotationRequest {
  label?: string;
  lon?: number;
  lat?: number;
  radiusM?: number;
}

export interface AnnotationListResponse {
  /** Annotation events with sequence > `after`, in order — initial load uses `after=0`. */
  events: IncidentEvent[];
  /** Highest sequence in the incident; the client's next `after` for gap recovery. */
  lastSequence: number;
}

/** Shared shape of every `?after=<seq>` event feed (annotations, messages, observations). */
export type EventListResponse = AnnotationListResponse;

export interface SendMessageRequest {
  text: string;
  /** One uuid per logical form submission, reused on retry (idempotency key). */
  requestId: string;
}

export interface CreateObservationRequest {
  text: string;
  /** Optional data URLs; each validated for MIME type and decoded size. */
  images?: string[];
  /** One uuid per logical form submission, reused on retry (idempotency key). */
  requestId: string;
}

export const INCIDENT_ERRORS = {
  INVALID_REQUEST: 'invalid_request',
  INVALID_ANNOTATION: 'invalid_annotation',
  INVALID_IMAGE: 'invalid_image',
  UNAUTHORIZED: 'unauthorized',
  FORBIDDEN: 'forbidden',
  INCIDENT_CLOSED: 'incident_closed',
  OWNER_REQUIRED: 'owner_required',
  INVITE_INVALID: 'invite_invalid',
  INVITE_EXPIRED: 'invite_expired',
  INVITE_REVOKED: 'invite_revoked',
  NOT_FOUND: 'not_found',
  IDEMPOTENCY_CONFLICT: 'idempotency_conflict',
  STORE_ERROR: 'store_error',
} as const;

export type IncidentErrorCode = (typeof INCIDENT_ERRORS)[keyof typeof INCIDENT_ERRORS];

export interface IncidentErrorResponse {
  error: IncidentErrorCode | string;
}

// --- Socket.IO incident events (Phase 2: server → client only) ---

export const INCIDENT_SOCKET_EVENTS = {
  STATE: 'incident:state',
  ENDED: 'incident:ended',
  PRESENCE: 'incident:presence',
  ANNOTATION_CHANGED: 'annotation:changed',
  MESSAGE_CHANGED: 'message:changed',
  OBSERVATION_CHANGED: 'observation:changed',
} as const;

export interface IncidentStateEvent {
  incident: Incident;
  participants: Participant[];
}

/** Derived from live incident sockets at emit time; never persisted. */
export interface IncidentPresenceEvent {
  incidentId: string;
  participantIds: string[];
}

export interface IncidentEndedEvent {
  incidentId: string;
  endedAt: string;
}

/** Payload of `annotation:changed`: the single annotation event just appended. */
export type AnnotationChangedEvent = AnnotationEvent;

/** Payload of `message:changed`: the single chat event just appended. */
export type MessageChangedEvent = Extract<CommunicationEvent, { type: 'message.sent' }>;

/** Payload of `observation:changed`: the single observation event just appended. */
export type ObservationChangedEvent = Extract<CommunicationEvent, { type: 'observation.created' }>;
