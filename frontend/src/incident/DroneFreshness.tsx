import { useEffect, useState } from 'react';
import type { FreshnessState } from '@cockpit/protocol';
import { useNow } from '../hooks/useNow';
import { socketClient, type SocketStatus } from '../socket/socket-client';
import { useTelemetryStore } from '../store/telemetry.store';
import { freshness } from './freshness';

function ageLabel(now: number, last: number | null): string {
  if (last === null) return 'no data';
  return `${Math.max(0, (now - last) / 1000).toFixed(1)}s ago`;
}

/**
 * Workspace panel: per-drone freshness of the position feed plus last-update age,
 * so every drone's live/stale state is visible without selecting it (requirement C).
 */
export function DroneFreshness() {
  const now = useNow(1000);
  const devices = useTelemetryStore((s) => s.devices);
  const receivedAt = useTelemetryStore((s) => s.receivedAt);
  const [socketStatus, setSocketStatus] = useState<SocketStatus>(socketClient.status);
  useEffect(() => socketClient.onStatus(setSocketStatus), []);

  const drones = devices.filter((d) => d.type === 'drone');
  const connected = socketStatus === 'connected';

  return (
    <section className="panel">
      <h2>Live status</h2>
      <ul className="device-list">
        {drones.map((d) => {
          const rec = receivedAt[d.id];
          const state: FreshnessState = freshness({
            attribute: 'global_position',
            lastReceivedAt: rec?.global_position ?? null,
            socketConnected: connected,
            now,
          });
          const stamps = rec ? Object.values(rec) : [];
          const last = stamps.length > 0 ? Math.max(...stamps) : null;
          return (
            <li key={d.id} className="roster-row" data-testid={`freshness-${d.id}`}>
              <span className="device-name">{d.name}</span>
              <span className="device-pills">
                <span className={`pill pill-freshness pill-${state}`}>{state}</span>
                <span className="pill">{ageLabel(now, last)}</span>
              </span>
            </li>
          );
        })}
        {drones.length === 0 && <li className="muted">Waiting for devices…</li>}
      </ul>
    </section>
  );
}
