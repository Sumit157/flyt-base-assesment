import { describe, expect, it } from 'vitest';
import { videoFreshness } from './videoFreshness';

const NOW = 1_000_000;
const base = { enabled: true, lastReceivedAt: NOW, socketConnected: true, whep: 'playing' as const, now: NOW };

describe('videoFreshness', () => {
  it('reports unavailable when the stream is off or never announced', () => {
    expect(videoFreshness({ ...base, enabled: false })).toBe('unavailable');
    expect(videoFreshness({ ...base, lastReceivedAt: null })).toBe('unavailable');
    expect(videoFreshness({ ...base, enabled: false, whep: 'playing' })).toBe('unavailable');
  });

  it('reports disconnected when the incident socket is down', () => {
    expect(videoFreshness({ ...base, socketConnected: false })).toBe('disconnected');
    // socket precedence beats a rendering player (D4 order)
    expect(videoFreshness({ ...base, socketConnected: false, whep: 'playing' })).toBe('disconnected');
  });

  it('reports live while the player renders, even with an old announce', () => {
    expect(videoFreshness({ ...base, lastReceivedAt: NOW - 120_000 })).toBe('live');
    expect(videoFreshness({ ...base, whep: 'playing' })).toBe('live');
  });

  it('applies the D4 age thresholds while the player is not rendering', () => {
    expect(videoFreshness({ ...base, whep: 'connecting', lastReceivedAt: NOW })).toBe('delayed');
    expect(videoFreshness({ ...base, whep: 'reconnecting', lastReceivedAt: NOW - 10_000 })).toBe('delayed');
    expect(videoFreshness({ ...base, whep: 'reconnecting', lastReceivedAt: NOW - 10_001 })).toBe('stale');
    expect(videoFreshness({ ...base, whep: 'reconnecting', lastReceivedAt: NOW - 60_000 })).toBe('stale');
    expect(videoFreshness({ ...base, whep: 'reconnecting', lastReceivedAt: NOW - 60_001 })).toBe('disconnected');
  });
});
