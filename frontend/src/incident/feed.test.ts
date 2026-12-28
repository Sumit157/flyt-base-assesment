import { describe, expect, it } from 'vitest';
import type { IncidentEvent, IncidentMessage, IncidentObservation } from '@cockpit/protocol';
import { applyFeedEvents, emptyFeed } from './feed';

const AT = '2026-12-27T10:00:00.000Z';

function message(seq: number, id: string, text: string): IncidentEvent {
  return {
    incidentId: 'inc-1',
    sequence: seq,
    eventId: `e-${seq}`,
    occurredAt: AT,
    receivedAt: AT,
    type: 'message.sent',
    payload: {
      requestId: `r-${seq}`,
      message: { id, incidentId: 'inc-1', authorId: 'p1', authorName: 'Ana', text, createdAt: AT },
    },
  };
}

function observation(seq: number, id: string): IncidentEvent {
  const obs: IncidentObservation = {
    id,
    incidentId: 'inc-1',
    authorId: 'p2',
    authorName: 'Ben',
    text: 'smoke north',
    images: [],
    createdAt: AT,
  };
  return {
    incidentId: 'inc-1',
    sequence: seq,
    eventId: `e-${seq}`,
    occurredAt: AT,
    receivedAt: AT,
    type: 'observation.created',
    payload: { requestId: `r-${seq}`, observation: obs },
  };
}

const selectMessage = (ev: IncidentEvent) => (ev.type === 'message.sent' ? ev.payload.message : undefined);
const selectObservation = (ev: IncidentEvent) =>
  ev.type === 'observation.created' ? ev.payload.observation : undefined;

describe('applyFeedEvents', () => {
  it('appends in order and advances lastSequence', () => {
    const state = applyFeedEvents(emptyFeed<IncidentMessage>(), [message(3, 'm1', 'a'), message(7, 'm2', 'b')], selectMessage);
    expect(state.items.map((m) => m.text)).toEqual(['a', 'b']);
    expect(state.lastSequence).toBe(7);
  });

  it('ignores stale or replayed sequences so gap refetches never double-append', () => {
    const first = applyFeedEvents(emptyFeed<IncidentMessage>(), [message(4, 'm1', 'a')], selectMessage);
    const replayed = applyFeedEvents(first, [message(4, 'm1', 'a'), message(4, 'm1', 'dup')], selectMessage);
    expect(replayed).toBe(first); // identical events → same state object (no re-render)
    expect(replayed.items).toHaveLength(1);
    expect(replayed.lastSequence).toBe(4);
  });

  it('skips other feeds’ events without advancing the cursor', () => {
    const state = applyFeedEvents(emptyFeed<IncidentMessage>(), [observation(5, 'o1'), message(6, 'm1', 'a')], selectMessage);
    expect(state.items).toHaveLength(1);
    expect(state.lastSequence).toBe(6);
    expect(applyFeedEvents(emptyFeed<IncidentMessage>(), [observation(5, 'o1')], selectMessage).lastSequence).toBe(0);
  });

  it('does not mutate earlier states (copy-on-write)', () => {
    const before = applyFeedEvents(emptyFeed<IncidentMessage>(), [message(1, 'm1', 'a')], selectMessage);
    const after = applyFeedEvents(before, [message(2, 'm2', 'b')], selectMessage);
    expect(before.items).toHaveLength(1);
    expect(after.items).toHaveLength(2);
    expect(before.items).not.toBe(after.items);
  });
});
