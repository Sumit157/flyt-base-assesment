import { describe, expect, it } from 'vitest';
import { freshness } from './freshness';

// global_position expected interval = 500 ms → Live window is 1000 ms.
const NOW = 1_000_000;
const base = { attribute: 'global_position' as const, socketConnected: true, now: NOW };

describe('freshness state precedence and boundaries (D4)', () => {
  it('returns unavailable when the attribute was never received', () => {
    expect(freshness({ ...base, lastReceivedAt: null })).toBe('unavailable');
  });

  it('returns unavailable when explicitly disabled, even with fresh data', () => {
    expect(freshness({ ...base, lastReceivedAt: NOW - 10, disabled: true })).toBe('unavailable');
  });

  it('prefers unavailable over a disconnected socket (overlapping conditions)', () => {
    expect(freshness({ ...base, lastReceivedAt: null, socketConnected: false })).toBe('unavailable');
    expect(freshness({ ...base, lastReceivedAt: NOW - 10, disabled: true, socketConnected: false })).toBe('unavailable');
  });

  it('prefers a disconnected socket over live data (overlapping conditions)', () => {
    expect(freshness({ ...base, lastReceivedAt: NOW - 10, socketConnected: false })).toBe('disconnected');
  });

  it('is live at exactly 2× the expected interval, delayed one ms later', () => {
    expect(freshness({ ...base, lastReceivedAt: NOW - 1000 })).toBe('live');
    expect(freshness({ ...base, lastReceivedAt: NOW - 1001 })).toBe('delayed');
  });

  it('is delayed at exactly 10 s, stale one ms later', () => {
    expect(freshness({ ...base, lastReceivedAt: NOW - 10_000 })).toBe('delayed');
    expect(freshness({ ...base, lastReceivedAt: NOW - 10_001 })).toBe('stale');
  });

  it('is stale at exactly 60 s, disconnected one ms later even with the socket up', () => {
    expect(freshness({ ...base, lastReceivedAt: NOW - 60_000 })).toBe('stale');
    expect(freshness({ ...base, lastReceivedAt: NOW - 60_001 })).toBe('disconnected');
  });

  it('uses the per-attribute expected interval (heartbeat live window is 2000 ms)', () => {
    expect(freshness({ ...base, attribute: 'heartbeat', lastReceivedAt: NOW - 1500 })).toBe('live');
    expect(freshness({ ...base, attribute: 'heartbeat', lastReceivedAt: NOW - 2001 })).toBe('delayed');
  });

  it('returns unavailable for event-driven attributes with no cadence (alerts, video)', () => {
    expect(freshness({ ...base, attribute: 'alerts', lastReceivedAt: NOW - 10 })).toBe('unavailable');
    expect(freshness({ ...base, attribute: 'video', lastReceivedAt: NOW - 10 })).toBe('unavailable');
  });
});
