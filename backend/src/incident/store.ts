import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, truncateSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type {
  Annotation,
  AnnotationCreatedPayload,
  AnnotationDeletedPayload,
  AnnotationUpdatedPayload,
  Incident,
  IncidentCreatedPayload,
  IncidentEndedPayload,
  IncidentEvent,
  IncidentEventType,
  Invite,
  InviteCreatedPayload,
  InviteRevokedPayload,
  MessageSentPayload,
  ObservationCreatedPayload,
  Participant,
  ParticipantJoinedPayload,
  ParticipantLeftPayload,
} from '@cockpit/protocol';
import { bugs } from '../control/bugs.js';

/** Thrown when appending to an incident that has ended (store-level guard, ADR-001). */
export class IncidentClosedError extends Error {
  constructor(public readonly incidentId: string) {
    super(`incident ${incidentId} is closed`);
  }
}

export interface StoredParticipant extends Participant {
  sessionHash: string;
}

export interface StoredInvite extends Invite {
  tokenHash: string;
}

export interface IncidentState {
  incident: Incident;
  participants: Map<string, StoredParticipant>;
  invites: Map<string, StoredInvite>;
  /** Materialised annotation state (Block 2); events remain the source of truth. */
  annotations: Map<string, Annotation>;
  lastSequence: number;
}

export interface SessionRef {
  incidentId: string;
  participantId: string;
}

export interface InviteRef {
  incidentId: string;
  inviteId: string;
}

type PayloadByType = {
  'incident.created': IncidentCreatedPayload;
  'participant.joined': ParticipantJoinedPayload;
  'participant.left': ParticipantLeftPayload;
  'invite.created': InviteCreatedPayload;
  'invite.revoked': InviteRevokedPayload;
  'incident.ended': IncidentEndedPayload;
  'annotation.created': AnnotationCreatedPayload;
  'annotation.updated': AnnotationUpdatedPayload;
  'annotation.deleted': AnnotationDeletedPayload;
  'message.sent': MessageSentPayload;
  'observation.created': ObservationCreatedPayload;
};

export type AppendInput = {
  [K in IncidentEventType]: {
    incidentId: string;
    type: K;
    payload: PayloadByType[K];
    actorId?: string;
  };
}[IncidentEventType];

/** The surface incident services depend on; JsonlEventStore is swappable (ADR-001). */
export interface EventStore {
  append(input: AppendInput): IncidentEvent;
  state(incidentId: string): IncidentState | undefined;
  /** Events with sequence > afterSeq, in order (annotation/chat/observation gap recovery). */
  events(incidentId: string, afterSeq?: number): IncidentEvent[];
  /** Active session by credential hash, any incident (socket handshake + REST auth). */
  findSession(sessionHash: string): SessionRef | undefined;
  findInvite(tokenHash: string): InviteRef | undefined;
  findRequest(requestId: string): SessionRef | undefined;
}

export class JsonlEventStore implements EventStore {
  private states = new Map<string, IncidentState>();
  // shortcut: full event logs kept in memory only for `events()` gap reads —
  // replay re-reads the JSONL files, so a restart rebuilds them from disk.
  private logs = new Map<string, IncidentEvent[]>();
  private sessionIndex = new Map<string, SessionRef>();
  private inviteIndex = new Map<string, InviteRef>();
  private requestIndex = new Map<string, SessionRef>();

  constructor(
    private readonly dataDir: string,
    private readonly now: () => number = Date.now,
  ) {
    this.replay();
  }

  append(input: AppendInput): IncidentEvent {
    const existing = this.states.get(input.incidentId);
    if (existing && existing.incident.status === 'closed') throw new IncidentClosedError(input.incidentId);
    if (existing && input.type === 'incident.created') throw new Error(`incident ${input.incidentId} already exists`);
    if (!existing && input.type !== 'incident.created') throw new Error(`unknown incident ${input.incidentId}`);

    const iso = new Date(this.now()).toISOString();
    const ev = {
      incidentId: input.incidentId,
      sequence: existing ? existing.lastSequence + 1 : 1,
      eventId: randomUUID(),
      type: input.type,
      occurredAt: iso,
      receivedAt: iso,
      ...(input.actorId ? { actorId: input.actorId } : {}),
      payload: input.payload,
    } as IncidentEvent;

    const dir = join(this.dataDir, 'incidents', input.incidentId);
    if (!existing) mkdirSync(dir, { recursive: true });
    // shortcut: one synchronous append, no fsync — process/container restarts are covered
    // by the page cache; add a write queue + fsync if Phase 3 event volume ever grows.
    appendFileSync(join(dir, 'events.jsonl'), `${JSON.stringify(ev)}\n`);

    const log = this.logs.get(input.incidentId);
    if (log) log.push(ev);
    else this.logs.set(input.incidentId, [ev]);

    const state = this.applyEvent(existing ?? null, ev);
    if (!existing) this.states.set(ev.incidentId, state);
    return ev;
  }

  state(incidentId: string): IncidentState | undefined {
    return this.states.get(incidentId);
  }

  events(incidentId: string, afterSeq = 0): IncidentEvent[] {
    return (this.logs.get(incidentId) ?? []).filter((e) => e.sequence > afterSeq);
  }

  findSession(sessionHash: string): SessionRef | undefined {
    return this.sessionIndex.get(sessionHash);
  }

  findInvite(tokenHash: string): InviteRef | undefined {
    return this.inviteIndex.get(tokenHash);
  }

  findRequest(requestId: string): SessionRef | undefined {
    return this.requestIndex.get(requestId);
  }

  /** Rebuilds all state and indexes from the per-incident events.jsonl files. */
  private replay(): void {
    const root = join(this.dataDir, 'incidents');
    if (!existsSync(root)) return;
    for (const dir of readdirSync(root)) {
      const file = join(root, dir, 'events.jsonl');
      if (!existsSync(file)) continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      let offset = 0;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const start = offset;
        offset += Buffer.byteLength(line, 'utf8') + 1;
        if (line === '') continue;

        let ev: IncidentEvent | null = null;
        try {
          const parsed = JSON.parse(line) as IncidentEvent;
          if (parsed && parsed.incidentId === dir && typeof parsed.sequence === 'number' && typeof parsed.type === 'string') {
            ev = parsed;
          }
        } catch {
          // handled below
        }
        if (!ev) {
          // An unparsable final line is a torn write from a crash: drop the tail, keep
          // every valid event. Anywhere else the file is corrupt — fail startup loudly.
          if (lines.slice(i + 1).every((l) => l === '')) {
            truncateSync(file, start);
            break;
          }
          throw new Error(`corrupt event log ${file} at line ${i + 1}`);
        }

        const current = this.states.get(dir);
        const expected = current ? current.lastSequence + 1 : 1;
        if (ev.sequence !== expected) {
          throw new Error(`sequence gap in ${file} at line ${i + 1}: expected ${expected}, got ${ev.sequence}`);
        }
        const log = this.logs.get(dir);
        if (log) log.push(ev);
        else this.logs.set(dir, [ev]);
        const next = this.applyEvent(current ?? null, ev);
        if (!current) this.states.set(dir, next);
      }
    }
  }

  private applyEvent(state: IncidentState | null, ev: IncidentEvent): IncidentState {
    const { incidentId, occurredAt } = ev;

    if (ev.type === 'incident.created') {
      const p = ev.payload;
      const created: IncidentState = {
        incident: {
          id: incidentId,
          name: p.name,
          status: 'open',
          ...(p.location ? { location: p.location } : {}),
          createdAt: occurredAt,
          ownerParticipantId: p.owner.participantId,
        },
        participants: new Map(),
        invites: new Map(),
        annotations: new Map(),
        lastSequence: ev.sequence,
      };
      created.participants.set(p.owner.participantId, {
        id: p.owner.participantId,
        incidentId,
        displayName: p.owner.displayName,
        role: p.owner.role,
        joinedAt: occurredAt,
        sessionHash: p.owner.sessionHash,
      });
      this.sessionIndex.set(p.owner.sessionHash, { incidentId, participantId: p.owner.participantId });
      this.requestIndex.set(p.requestId, { incidentId, participantId: p.owner.participantId });
      return created;
    }

    if (!state) throw new Error(`event log for ${incidentId} does not start with incident.created`);
    state.lastSequence = ev.sequence;

    switch (ev.type) {
      case 'participant.joined': {
        const p = ev.payload;
        state.participants.set(p.participantId, {
          id: p.participantId,
          incidentId,
          displayName: p.displayName,
          role: p.role,
          joinedAt: occurredAt,
          sessionHash: p.sessionHash,
        });
        this.sessionIndex.set(p.sessionHash, { incidentId, participantId: p.participantId });
        this.requestIndex.set(p.requestId, { incidentId, participantId: p.participantId });
        break;
      }
      case 'participant.left': {
        const participant = state.participants.get(ev.payload.participantId);
        if (participant) {
          participant.leftAt = occurredAt;
          this.sessionIndex.delete(participant.sessionHash);
        }
        break;
      }
      case 'invite.created': {
        const p = ev.payload;
        state.invites.set(p.inviteId, {
          id: p.inviteId,
          incidentId,
          role: p.role,
          createdAt: occurredAt,
          expiresAt: p.expiresAt,
          tokenHash: p.tokenHash,
        });
        this.inviteIndex.set(p.tokenHash, { incidentId, inviteId: p.inviteId });
        break;
      }
      case 'invite.revoked': {
        const invite = state.invites.get(ev.payload.inviteId);
        if (invite) invite.revokedAt = occurredAt;
        break;
      }
      case 'incident.ended': {
        state.incident.status = 'closed';
        state.incident.endedAt = occurredAt;
        // Closure revokes every session (ADR-002/004); the QA defect toggle skips it.
        if (!bugs.on('closed-writable')) {
          for (const participant of state.participants.values()) {
            this.sessionIndex.delete(participant.sessionHash);
          }
        }
        break;
      }
      case 'annotation.created':
      case 'annotation.updated': {
        const a = ev.payload.annotation;
        state.annotations.set(a.id, a);
        break;
      }
      case 'annotation.deleted': {
        state.annotations.delete(ev.payload.id);
        break;
      }
    }
    return state;
  }
}
