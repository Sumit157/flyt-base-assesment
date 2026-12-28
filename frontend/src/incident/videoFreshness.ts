import { FRESHNESS_THRESHOLDS } from '@cockpit/protocol';
import type { FreshnessState } from '@cockpit/protocol';
import type { WhepState } from '../components/whep';

export interface VideoFreshnessInput {
  /** Stream never announced or explicitly off for this drone. */
  enabled: boolean;
  /** Local ms receipt of the last `video` payload; null if none arrived. */
  lastReceivedAt: number | null;
  /** False while the (incident) socket is not connected. */
  socketConnected: boolean;
  /** WHEP player state of the tile. */
  whep: WhepState;
  now: number;
}

/**
 * Grid tile state: the five FreshnessState values (Phase 3 Block 4). The `video`
 * attribute is event-driven (announced only on start/stop), so a rendering player is
 * Live regardless of announce age; the D4 age thresholds apply while it is not.
 */
export function videoFreshness(i: VideoFreshnessInput): FreshnessState {
  if (!i.enabled || i.lastReceivedAt === null) return 'unavailable';
  if (!i.socketConnected) return 'disconnected';
  if (i.whep === 'playing') return 'live';
  const age = i.now - i.lastReceivedAt;
  if (age <= FRESHNESS_THRESHOLDS.delayedMs) return 'delayed';
  if (age <= FRESHNESS_THRESHOLDS.disconnectedMs) return 'stale';
  return 'disconnected';
}
