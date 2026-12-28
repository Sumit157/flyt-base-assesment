import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IncidentEvent } from '@cockpit/protocol';
import { apiFetch } from '../api/client';
import { socketClient } from '../socket/socket-client';
import { newRequestId } from './session';
import { applyFeedEvents, emptyFeed, type FeedState } from './feed';

export interface FeedSpec<T> {
  /** REST segment under `/api/incidents/:id/` (`messages` | `observations`). */
  path: string;
  /** Server-pushed event carrying a single entity of this feed. */
  socketEvent: string;
  /** Extracts the entity from an event; undefined for other feeds' events. */
  select: (ev: IncidentEvent) => T | undefined;
}

/**
 * One incident event feed: initial load (`after=0`), live `<event>` pushes, and
 * `?after=<seq>` gap recovery on (re)connect — the same shape as `useAnnotations`.
 * Events arriving before the initial load lands are ignored on purpose; the post-load
 * gap fetch recovers them, so every mutation flows through the server events.
 */
export function useIncidentFeed<T>(incidentId: string, credential: string, spec: FeedSpec<T>) {
  const [state, setState] = useState<FeedState<T>>(emptyFeed);
  const stateRef = useRef(state);
  // Spec carries caller-supplied functions: read through a ref so inline arrows
  // don't re-run the load/reconnect effect on every render.
  const specRef = useRef(spec);
  specRef.current = spec;

  const apply = useCallback((events: IncidentEvent[]) => {
    const next = applyFeedEvents(stateRef.current, events, (ev) => specRef.current.select(ev));
    stateRef.current = next;
    setState(next);
  }, []);

  const fetchAfter = useCallback(
    (after: number) =>
      apiFetch<{ events: IncidentEvent[] }>(`/api/incidents/${incidentId}/${specRef.current.path}?after=${after}`, {
        token: credential,
      })
        .then((res) => apply(res.events)),
    [incidentId, credential, apply],
  );

  useEffect(() => {
    if (!incidentId || !credential) return;
    let cancelled = false;
    let loaded = false;

    // A different incident in the same mounted page: drop the previous one's state.
    if (stateRef.current.lastSequence !== 0) {
      stateRef.current = emptyFeed<T>();
      setState(stateRef.current);
    }

    const offChanged = socketClient.listen(specRef.current.socketEvent, (payload) => {
      if (loaded) apply([payload as IncidentEvent]);
    });
    const offStatus = socketClient.onStatus((s) => {
      // Reconnected after a dropout: recover anything missed while offline.
      if (s === 'connected' && loaded && !cancelled) void fetchAfter(stateRef.current.lastSequence);
    });

    fetchAfter(0)
      .catch(() => undefined) // a failed load still gets the gap fetch below
      .then(() => {
        if (cancelled) return;
        loaded = true;
        // Closes the window between the snapshot and the socket being live.
        void fetchAfter(stateRef.current.lastSequence);
      });

    return () => {
      cancelled = true;
      offChanged();
      offStatus();
    };
  }, [incidentId, credential, apply, fetchAfter]);

  /** POST; the list itself only ever updates from the server's broadcast. */
  const create = useCallback(
    (body: { text: string; images?: string[] }) =>
      apiFetch<unknown>(`/api/incidents/${incidentId}/${specRef.current.path}`, {
        method: 'POST',
        body: { ...body, requestId: newRequestId() },
        token: credential,
      }),
    [incidentId, credential],
  );

  return useMemo(() => ({ items: state.items, create }), [state, create]);
}
