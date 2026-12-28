import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { CLIENT_EVENTS, INCIDENT_SOCKET_EVENTS, SIM_EVENTS } from '@cockpit/protocol';
import type { AnnotationChangedEvent, Command, CommandAck, CommunicationEvent, IncidentStateEvent, PublishMessage, VideoPayload } from '@cockpit/protocol';
import { bugs } from '../control/bugs.js';
import type { RetainedStore } from './retained.js';
import type { FaultController } from '../control/faults.js';

export interface IncidentSocketBinding {
  incidentId: string;
  participantId: string;
}

export interface SocketDeps {
  simSharedSecret: string;
  corsOrigin: string[];
  retained: RetainedStore;
  onCommand: (cmd: Command) => Promise<CommandAck>;
  onSimStatus: (connected: boolean) => void;
  /** Set after construction so the controller can kick sockets through the hub. */
  faults?: () => FaultController | undefined;
  /** Late-bound incident lookup for handshake auth and state broadcasts (ADR-004). */
  incidents?: () => {
    validateToken: (token: string) => IncidentSocketBinding | undefined;
    view: (incidentId: string) => IncidentStateEvent | undefined;
  } | undefined;
}

export interface SocketHub {
  io: Server;
  publish: (msg: PublishMessage) => void;
  kickClients: () => void;
  kickSimulator: () => void;
  broadcastIncidentState: (incidentId: string) => void;
  broadcastIncidentEnded: (incidentId: string, endedAt: string) => void;
  broadcastAnnotation: (incidentId: string, event: AnnotationChangedEvent) => void;
  broadcastCommunication: (incidentId: string, event: CommunicationEvent) => void;
}

export function attachSocket(httpServer: HttpServer, deps: SocketDeps): SocketHub {
  const origin = deps.corsOrigin.includes('*') ? '*' : deps.corsOrigin;
  const io = new Server(httpServer, { cors: { origin } });

  const faults = () => deps.faults?.();
  const incidentRoom = (incidentId: string) => `incident:${incidentId}`;

  // Derived from live sockets at emit time (no bookkeeping to drift out of sync).
  const broadcastPresence = (incidentId: string) => {
    // Roster is the source of truth: a participant who left via REST must not show as
    // online even while their socket stays connected (Phase 3 Block 1 correction).
    const view = deps.incidents?.()?.view(incidentId);
    const active = view ? new Set(view.participants.filter((p) => !p.leftAt).map((p) => p.id)) : null;
    const ids = new Set<string>();
    for (const s of io.of('/').sockets.values()) {
      if (
        s.data.incidentId === incidentId &&
        typeof s.data.participantId === 'string' &&
        (!active || active.has(s.data.participantId))
      ) {
        ids.add(s.data.participantId);
      }
    }
    io.of('/').to(incidentRoom(incidentId)).emit(INCIDENT_SOCKET_EVENTS.PRESENCE, {
      incidentId,
      participantIds: [...ids],
    });
  };

  const publish = (msg: PublishMessage) => {
    const f = faults();
    if (f?.shouldDrop(msg.topic)) return;
    // QA defect toggles (default OFF): silently discard one attribute, or lie about video.
    if (bugs.on('battery-drop') && msg.topic.endsWith('/battery')) return;
    let payload = msg.payload;
    if (bugs.on('video-says-off') && msg.topic.endsWith('/video') && (payload as VideoPayload)?.enabled) {
      payload = { enabled: false, url: null } satisfies VideoPayload;
    }
    if (!msg.topic.endsWith('/alerts')) deps.retained.set(msg.topic, payload);
    const emit = () => io.of('/').to(msg.topic).emit(msg.topic, payload);
    const delay = f?.delayFor() ?? 0;
    if (delay > 0) setTimeout(emit, delay);
    else emit();
  };

  io.of('/').use((socket, next) => {
    if (faults()?.socketRefused()) return next(new Error('unavailable'));
    // Optional incident credential: present ⇒ must be valid and unrevoked, else the
    // connection is rejected (revoked sessions cannot reconnect, ADR-004).
    const token = socket.handshake.auth?.incident_token;
    if (typeof token === 'string' && token.length > 0) {
      const binding = deps.incidents?.()?.validateToken(token);
      if (!binding) return next(new Error('unauthorized'));
      socket.data.incidentId = binding.incidentId;
      socket.data.participantId = binding.participantId;
    }
    next();
  });

  io.of('/').on('connection', (socket) => {
    const incidentId = socket.data.incidentId as string | undefined;
    if (incidentId) {
      // Room join happens only after handshake validation; membership is a broadcast
      // filter, never authorisation (ADR-004).
      socket.join(incidentRoom(incidentId));
      const view = deps.incidents?.()?.view(incidentId);
      if (view) socket.emit(INCIDENT_SOCKET_EVENTS.STATE, view);
      // A newly connected participant must be announced as online to the room.
      if (!bugs.on('presence-on-join')) broadcastPresence(incidentId);
      socket.on('disconnect', () => broadcastPresence(incidentId));
    }

    socket.on(CLIENT_EVENTS.SUBSCRIBE, ({ topic }: { topic: string }) => {
      if (typeof topic !== 'string') return;
      socket.join(topic);
      const last = deps.retained.get(topic);
      if (last !== undefined) socket.emit(topic, last);
    });

    socket.on(CLIENT_EVENTS.UNSUBSCRIBE, ({ topic }: { topic: string }) => {
      if (typeof topic === 'string') socket.leave(topic);
    });

    socket.on(CLIENT_EVENTS.COMMAND, async (cmd: Command, ack?: (a: CommandAck) => void) => {
      const reply = (a: CommandAck) => ack?.(a);
      if (!cmd || typeof cmd.deviceId !== 'string' || typeof cmd.type !== 'string') {
        return reply({ ok: false, error: 'invalid command' });
      }
      reply(await deps.onCommand(cmd));
    });
  });

  const sim = io.of('/sim');
  sim.use((socket, next) => {
    if (socket.handshake.auth?.secret !== deps.simSharedSecret) return next(new Error('unauthorized'));
    if (faults()?.simRefused()) return next(new Error('unavailable'));
    next();
  });
  sim.on('connection', (socket) => {
    deps.onSimStatus(true);
    socket.on(SIM_EVENTS.PUBLISH, (msg: PublishMessage) => {
      if (msg && typeof msg.topic === 'string') publish(msg);
    });
    socket.on('disconnect', () => deps.onSimStatus(sim.sockets.size > 0));
  });

  return {
    io,
    publish,
    kickClients: () => io.of('/').disconnectSockets(true),
    kickSimulator: () => sim.disconnectSockets(true),
    broadcastIncidentState: (incidentId: string) => {
      const view = deps.incidents?.()?.view(incidentId);
      if (view) io.of('/').to(incidentRoom(incidentId)).emit(INCIDENT_SOCKET_EVENTS.STATE, view);
      // Any roster change (join/leave/end) also refreshes presence for the room.
      if (!bugs.on('presence-on-join')) broadcastPresence(incidentId);
    },
    broadcastIncidentEnded: (incidentId: string, endedAt: string) => {
      const room = incidentRoom(incidentId);
      io.of('/').to(room).emit(INCIDENT_SOCKET_EVENTS.ENDED, { incidentId, endedAt });
      // Sessions are already invalid; drop room membership so no further state reaches them.
      for (const s of io.of('/').sockets.values()) s.leave(room);
    },
    broadcastAnnotation: (incidentId: string, event: AnnotationChangedEvent) => {
      const wire = bugs.on('live-seq-regression') ? { ...event, sequence: Math.max(0, event.sequence - 1) } : event;
      const target = bugs.on('collab-cross-incident') ? io.of('/') : io.of('/').to(incidentRoom(incidentId));
      target.emit(INCIDENT_SOCKET_EVENTS.ANNOTATION_CHANGED, wire);
    },
    broadcastCommunication: (incidentId: string, event: CommunicationEvent) => {
      const name =
        event.type === 'message.sent'
          ? INCIDENT_SOCKET_EVENTS.MESSAGE_CHANGED
          : INCIDENT_SOCKET_EVENTS.OBSERVATION_CHANGED;
      const wire = bugs.on('live-seq-regression') ? { ...event, sequence: Math.max(0, event.sequence - 1) } : event;
      if (bugs.on('collab-cross-incident')) return void io.of('/').emit(name, wire);
      if (bugs.on('chat-to-sender-only')) {
        const authorId =
          event.type === 'message.sent' ? event.payload.message.authorId : event.payload.observation.authorId;
        for (const s of io.of('/').sockets.values()) {
          if (s.data.incidentId === incidentId && s.data.participantId === authorId) s.emit(name, wire);
        }
        return;
      }
      io.of('/').to(incidentRoom(incidentId)).emit(name, wire);
    },
  };
}
