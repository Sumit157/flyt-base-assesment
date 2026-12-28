import { EXPECTED_INTERVAL_MS, FRESHNESS_THRESHOLDS } from '@cockpit/protocol';
import type { FreshnessState, TelemetryAttribute } from '@cockpit/protocol';

export interface FreshnessInput {
  attribute: TelemetryAttribute;
  /** Local ms timestamp of the last received payload; null if never received. */
  lastReceivedAt: number | null;
  /** False while the (incident) socket is not connected. */
  socketConnected: boolean;
  /** Explicitly disabled (e.g. video off): Unavailable regardless of receipt. */
  disabled?: boolean;
  now: number;
}

/**
 * Deterministic precedence (Phase 3, decision D4):
 * Unavailable > socket Disconnected > Live > Delayed > Stale > age > 60 s Disconnected.
 * Overlapping conditions resolve by this order, so tests can pin every boundary.
 */
export function freshness(i: FreshnessInput): FreshnessState {
  const expected = EXPECTED_INTERVAL_MS[i.attribute];
  // Never received, explicitly disabled, or an event-driven attribute with no cadence.
  if (i.disabled || i.lastReceivedAt === null || expected === undefined) return 'unavailable';
  if (!i.socketConnected) return 'disconnected';
  const age = i.now - i.lastReceivedAt;
  if (age <= expected * 2) return 'live';
  if (age <= FRESHNESS_THRESHOLDS.delayedMs) return 'delayed';
  if (age <= FRESHNESS_THRESHOLDS.disconnectedMs) return 'stale';
  return 'disconnected';
}
