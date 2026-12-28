import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { INCIDENT_SOCKET_EVENTS } from '@cockpit/protocol';
import type { AnnotationKind, IncidentEvent, ParticipantRole } from '@cockpit/protocol';
import { createAnnotation, deleteAnnotation, listAnnotations } from '../api/incident';
import { socketClient } from '../socket/socket-client';
import { newRequestId } from './session';
import { applyAnnotationEvents, emptyAnnotations, type AnnotationState } from './annotations';

export interface NewAnnotation {
  kind: AnnotationKind;
  label: string;
  lon: number;
  lat: number;
  radiusM?: number;
}

/**
 * Incident-scoped shared annotations: initial load (`after=0`), live `annotation:changed`
 * pushes, and `?after=<seq>` gap recovery on (re)connect. Events that arrive before the
 * initial load lands are ignored on purpose — the post-load gap fetch recovers them, so
 * every mutation flows through the server events (single source of truth).
 */
export function useAnnotations(incidentId: string, credential: string, role: ParticipantRole) {
  const [state, setState] = useState<AnnotationState>(emptyAnnotations);
  const stateRef = useRef(state);

  const apply = useCallback((events: IncidentEvent[]) => {
    const next = applyAnnotationEvents(stateRef.current, events);
    stateRef.current = next;
    setState(next);
  }, []);

  const fetchAfter = useCallback(
    (after: number) => listAnnotations(incidentId, credential, after).then((res) => apply(res.events)),
    [incidentId, credential, apply],
  );

  useEffect(() => {
    if (!incidentId || !credential) return;
    let cancelled = false;
    let loaded = false;

    // A different incident in the same mounted page: drop the previous one's state.
    if (stateRef.current.lastSequence !== 0) {
      stateRef.current = emptyAnnotations();
      setState(stateRef.current);
    }

    const offChanged = socketClient.listen(INCIDENT_SOCKET_EVENTS.ANNOTATION_CHANGED, (payload) => {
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

  const create = useCallback(
    (input: NewAnnotation) => createAnnotation(incidentId, credential, { ...input, requestId: newRequestId() }),
    [incidentId, credential],
  );
  const remove = useCallback(
    (annotationId: string) => deleteAnnotation(incidentId, credential, annotationId),
    [incidentId, credential],
  );

  return useMemo(
    () => ({ annotations: [...state.byId.values()], canRestrict: role === 'owner' || role === 'operator', create, remove }),
    [state, role, create, remove],
  );
}
