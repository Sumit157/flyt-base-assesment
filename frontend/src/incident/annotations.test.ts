import { describe, expect, it } from 'vitest';
import type { Annotation, AnnotationEvent, IncidentEvent, ParticipantJoinedPayload } from '@cockpit/protocol';
import { applyAnnotationEvents, emptyAnnotations } from './annotations';

const AT = '2026-12-27T10:00:00.000Z';

function annotation(id: string, label: string): Annotation {
  return {
    id,
    incidentId: 'inc-1',
    authorId: 'p1',
    authorName: 'Ana',
    kind: 'marker',
    label,
    lon: 73.85,
    lat: 18.52,
    radiusM: 0,
    createdAt: AT,
  };
}

function created(seq: number, id: string, label = `label-${id}`): AnnotationEvent {
  return {
    incidentId: 'inc-1',
    sequence: seq,
    eventId: `e-${seq}`,
    occurredAt: AT,
    receivedAt: AT,
    type: 'annotation.created',
    payload: { requestId: `r-${seq}`, annotation: annotation(id, label) },
  };
}

function updated(seq: number, id: string, label: string): AnnotationEvent {
  return {
    incidentId: 'inc-1',
    sequence: seq,
    eventId: `e-${seq}`,
    occurredAt: AT,
    receivedAt: AT,
    type: 'annotation.updated',
    payload: { annotation: { ...annotation(id, label) } },
  };
}

function deleted(seq: number, id: string): AnnotationEvent {
  return {
    incidentId: 'inc-1',
    sequence: seq,
    eventId: `e-${seq}`,
    occurredAt: AT,
    receivedAt: AT,
    type: 'annotation.deleted',
    payload: { id },
  };
}

describe('applyAnnotationEvents', () => {
  it('applies created events in order and advances lastSequence', () => {
    const state = applyAnnotationEvents(emptyAnnotations(), [created(4, 'a'), created(9, 'b')]);
    expect([...state.byId.keys()]).toEqual(['a', 'b']);
    expect(state.byId.get('a')!.label).toBe('label-a');
    expect(state.lastSequence).toBe(9);
  });

  it('ignores stale or replayed sequences so gap refetches never double-apply', () => {
    const first = applyAnnotationEvents(emptyAnnotations(), [created(4, 'a')]);
    const replayed = applyAnnotationEvents(first, [created(4, 'a'), created(4, 'a', 'dup')]);
    expect(replayed).toBe(first); // identical events → same state object (no re-render)
    expect(replayed.byId.get('a')!.label).toBe('label-a');
    expect(replayed.lastSequence).toBe(4);
  });

  it('applies updates and deletes on top of existing state', () => {
    let state = applyAnnotationEvents(emptyAnnotations(), [created(1, 'a'), created(2, 'b')]);
    state = applyAnnotationEvents(state, [updated(3, 'a', 'renamed'), deleted(4, 'b')]);
    expect(state.byId.has('b')).toBe(false);
    expect(state.byId.get('a')!.label).toBe('renamed');
    expect(state.lastSequence).toBe(4);
  });

  it('skips non-annotation events without advancing lastSequence', () => {
    const join: IncidentEvent = {
      incidentId: 'inc-1',
      sequence: 5,
      eventId: 'e-5',
      occurredAt: AT,
      receivedAt: AT,
      type: 'participant.joined',
      payload: { requestId: 'r', participantId: 'p9', displayName: 'Zed', role: 'participant', sessionHash: 'h', inviteId: 'i' } satisfies ParticipantJoinedPayload,
    };
    const state = applyAnnotationEvents(emptyAnnotations(), [join]);
    expect(state.lastSequence).toBe(0);
    expect(state.byId.size).toBe(0);
  });

  it('does not mutate earlier states (copy-on-write)', () => {
    const before = applyAnnotationEvents(emptyAnnotations(), [created(1, 'a')]);
    const after = applyAnnotationEvents(before, [deleted(2, 'a')]);
    expect(before.byId.has('a')).toBe(true);
    expect(after.byId.has('a')).toBe(false);
  });
});
