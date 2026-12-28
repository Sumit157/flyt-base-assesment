import { useEffect, useRef, useState } from 'react';
import type { VideoPayload } from '@cockpit/protocol';
import { useNow } from '../hooks/useNow';
import { videoFreshness } from '../incident/videoFreshness';
import { socketClient, type SocketStatus } from '../socket/socket-client';
import { useTelemetryStore } from '../store/telemetry.store';
import { videoStateTestId, videoTileTestId } from '../testids';
import { playWhep, type WhepState } from './whep';

interface GridTileProps {
  droneId: string;
  name: string;
  video: VideoPayload | undefined;
  lastReceivedAt: number | null;
  socketConnected: boolean;
  /** False once the incident closes: no stream may keep a peer connection open. */
  active: boolean;
  now: number;
}

function GridTile({ droneId, name, video, lastReceivedAt, socketConnected, active, now }: GridTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [whep, setWhep] = useState<WhepState>('connecting');
  const enabled = video?.enabled === true && !!video.url;

  useEffect(() => {
    const el = videoRef.current;
    // Disabled, closed or unmounted tiles never open (or keep retrying) a WHEP session.
    if (!active || !enabled || !el || !video?.url) return;
    return playWhep(video.url, el, setWhep); // cleanup closes the peer connection and retries
  }, [active, enabled, video?.url]);

  const state = videoFreshness({ enabled, lastReceivedAt, socketConnected, whep, now });

  return (
    <div className="video-tile" data-testid={videoTileTestId(droneId)}>
      <div className="video-header">
        <span>{name}</span>
        <span className={`video-state video-state-${state}`} data-testid={videoStateTestId(droneId)}>
          {state}
        </span>
      </div>
      {enabled && active ? (
        <video ref={videoRef} autoPlay muted playsInline className="video-player" />
      ) : (
        <div className="video-placeholder" data-state={enabled ? 'closed' : 'off'}>
          {enabled ? 'Incident closed' : 'Video off'}
        </div>
      )}
    </div>
  );
}

/**
 * Multi-drone video grid (Phase 3 Block 4): one WHEP tile per drone with video,
 * overlaid on the incident map. The cockpit's single FPV tile is untouched.
 */
export function VideoGrid({ active }: { active: boolean }) {
  const devices = useTelemetryStore((s) => s.devices);
  const data = useTelemetryStore((s) => s.data);
  const receivedAt = useTelemetryStore((s) => s.receivedAt);
  const now = useNow(1000);
  const [socketStatus, setSocketStatus] = useState<SocketStatus>(socketClient.status);
  useEffect(() => socketClient.onStatus(setSocketStatus), []);

  const drones = devices.filter((d) => d.type === 'drone');
  if (drones.length === 0) return null;

  return (
    <div className="video-grid">
      {drones.map((d) => (
        <GridTile
          key={d.id}
          droneId={d.id}
          name={d.name}
          video={data[d.id]?.video}
          lastReceivedAt={receivedAt[d.id]?.video ?? null}
          socketConnected={socketStatus === 'connected'}
          active={active}
          now={now}
        />
      ))}
    </div>
  );
}
