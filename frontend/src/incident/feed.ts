import type { IncidentEvent } from '@cockpit/protocol';

/** Client-side state of one ordered event feed (chat, observations). */
export interface FeedState<T> {
  items: T[];
  /** Highest applied event sequence — the client's next `after` for gap recovery. */
  lastSequence: number;
}

export function emptyFeed<T>(): FeedState<T> {
  return { items: [], lastSequence: 0 };
}

/**
 * Appends this feed's entities in order. Stale or replayed sequences (≤ lastSequence) are
 * ignored, so initial load, socket pushes and `?after=` gap fetches can all flow through
 * here without double-appending. Events of other feeds are skipped without advancing the
 * cursor. Returns the same state object when nothing changed (React identity).
 */
export function applyFeedEvents<T>(
  state: FeedState<T>,
  events: IncidentEvent[],
  select: (ev: IncidentEvent) => T | undefined,
): FeedState<T> {
  let items = state.items;
  let lastSequence = state.lastSequence;
  let mutated = false;

  for (const ev of events) {
    if (ev.sequence <= lastSequence) continue;
    const item = select(ev);
    if (item === undefined) continue;
    lastSequence = ev.sequence;
    if (mutated) items.push(item);
    else {
      items = [...items, item]; // copy-on-write: earlier states keep their own array
      mutated = true;
    }
  }

  if (!mutated && lastSequence === state.lastSequence) return state;
  return { items, lastSequence };
}
