import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { CLIENT_EVENTS, INCIDENT_SOCKET_EVENTS, SIM_EVENTS } from '@cockpit/protocol';
import type { Command, CommandAck, IncidentStateEvent, PublishMessage } from '@cockpit/protocol';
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
}

export function attachSocket(httpServer: HttpServer, deps: SocketDeps): SocketHub {
  const origin = deps.corsOrigin.includes('*') ? '*' : deps.corsOrigin;
  const io = new Server(httpServer, { cors: { origin } });

  const faults = () => deps.faults?.();
  const incidentRoom = (incidentId: string) => `incident:${incidentId}`;

  const publish = (msg: PublishMessage) => {
    const f = faults();
    if (f?.shouldDrop(msg.topic)) return;
    if (!msg.topic.endsWith('/alerts')) deps.retained.set(msg.topic, msg.payload);
    const emit = () => io.of('/').to(msg.topic).emit(msg.topic, msg.payload);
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
    },
    broadcastIncidentEnded: (incidentId: string, endedAt: string) => {
      const room = incidentRoom(incidentId);
      io.of('/').to(room).emit(INCIDENT_SOCKET_EVENTS.ENDED, { incidentId, endedAt });
      // Sessions are already invalid; drop room membership so no further state reaches them.
      for (const s of io.of('/').sockets.values()) s.leave(room);
    },
  };
}
