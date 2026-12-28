import type { Annotation, AnnotationEvent, IncidentEvent } from '@cockpit/protocol';

/** Client-side annotation state: materialised by applying server events in order. */
export interface AnnotationState {
  byId: Map<string, Annotation>;
  /** Highest applied event sequence — the client's next `after` for gap recovery. */
  lastSequence: number;
}

export function emptyAnnotations(): AnnotationState {
  return { byId: new Map(), lastSequence: 0 };
}

function isAnnotationEvent(ev: IncidentEvent): ev is AnnotationEvent {
  return ev.type === 'annotation.created' || ev.type === 'annotation.updated' || ev.type === 'annotation.deleted';
}

/**
 * Applies annotation events in order. Stale or replayed sequences (≤ lastSequence) are
 * ignored, so initial load, socket pushes and `?after=` gap fetches can all flow through
 * here. Returns the same state object when nothing changed (React identity).
 */
export function applyAnnotationEvents(state: AnnotationState, events: IncidentEvent[]): AnnotationState {
  let byId = state.byId;
  let lastSequence = state.lastSequence;
  let mutated = false;
  const mutate = () => {
    if (!mutated) {
      byId = new Map(byId); // copy-on-write: earlier states keep their own map
      mutated = true;
    }
  };

  for (const ev of events) {
    if (!isAnnotationEvent(ev) || ev.sequence <= lastSequence) continue;
    lastSequence = ev.sequence;
    if (ev.type === 'annotation.deleted') {
      mutate();
      byId.delete(ev.payload.id);
    } else {
      mutate();
      byId.set(ev.payload.annotation.id, ev.payload.annotation);
    }
  }

  if (!mutated && lastSequence === state.lastSequence) return state;
  return { byId, lastSequence };
}
