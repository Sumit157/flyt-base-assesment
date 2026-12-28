import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ANNOTATION_LIMITS, COMMUNICATION_LIMITS, DEVICES_TOPIC, INCIDENT_SOCKET_EVENTS } from '@cockpit/protocol';
import type {
  AnnotationKind,
  CreatedInvite,
  DeviceInfo,
  IncidentMessage,
  IncidentObservation,
  IncidentPresenceEvent,
  IncidentStateEvent,
  Invite,
  ParticipantRole,
} from '@cockpit/protocol';
import { createInvite, endIncident, getIncident, leaveIncident, listInvites, revokeInvite } from '../api/incident';
import { apiFetch } from '../api/client';
import { config } from '../config';
import { useDeviceSubscriptions } from '../hooks/useDeviceSubscriptions';
import { DeviceList } from '../components/DeviceList';
import { SocketBadge } from '../components/SocketBadge';
import { TelemetryPanel } from '../components/TelemetryPanel';
import { VideoGrid } from '../components/VideoGrid';
import { DroneFreshness } from '../incident/DroneFreshness';
import { getIncidentSession } from '../incident/session';
import { useAnnotations } from '../incident/useAnnotations';
import { useIncidentFeed, type FeedSpec } from '../incident/useIncidentFeed';
import { socketClient } from '../socket/socket-client';
import { useTelemetryStore } from '../store/telemetry.store';

const CesiumMap = lazy(() => import('../components/CesiumMap').then((m) => ({ default: m.CesiumMap })));

const ROLE_OPTIONS: ParticipantRole[] = ['operator', 'participant', 'reviewer'];

// Module-level so the specs keep referential identity across renders (see useIncidentFeed).
const MESSAGE_FEED: FeedSpec<IncidentMessage> = {
  path: 'messages',
  socketEvent: INCIDENT_SOCKET_EVENTS.MESSAGE_CHANGED,
  select: (ev) => (ev.type === 'message.sent' ? ev.payload.message : undefined),
};

const OBSERVATION_FEED: FeedSpec<IncidentObservation> = {
  path: 'observations',
  socketEvent: INCIDENT_SOCKET_EVENTS.OBSERVATION_CHANGED,
  select: (ev) => (ev.type === 'observation.created' ? ev.payload.observation : undefined),
};

interface PendingImage {
  name: string;
  dataUrl: string;
}

function inviteLink(code: string): string {
  return `${window.location.origin}/join/${code}`;
}

/** Incident room: live roster, owner invite management, leave/end. */
export function IncidentPage() {
  const { id: incidentId = '' } = useParams();
  const navigate = useNavigate();
  // Parsed once: readAll() would otherwise return a fresh object each render and retrigger effects.
  const [session] = useState(() => getIncidentSession(incidentId));

  const [state, setState] = useState<IncidentStateEvent | null>(null);
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [freshInvite, setFreshInvite] = useState<CreatedInvite | null>(null);
  const [inviteRole, setInviteRole] = useState<ParticipantRole>('participant');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** participantIds with a live incident socket, pushed by `incident:presence`. */
  const [onlineIds, setOnlineIds] = useState<string[]>([]);
  /** Annotation placement flow: kind chosen → map click → label form → save. */
  const [placingKind, setPlacingKind] = useState<AnnotationKind | null>(null);
  const [draftPos, setDraftPos] = useState<{ lon: number; lat: number } | null>(null);
  const [annotationLabel, setAnnotationLabel] = useState('');
  const [annotationRadius, setAnnotationRadius] = useState('200');
  /** Chat + observation compose state. */
  const [chatText, setChatText] = useState('');
  const [obsText, setObsText] = useState('');
  const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);

  const devices = useTelemetryStore((s) => s.devices);
  const setDevices = useTelemetryStore((s) => s.setDevices);
  // Workspace telemetry rides the incident-authenticated socket (D2: client-side scoping).
  useDeviceSubscriptions(devices, config.orgId);

  const incident = state?.incident;
  const participants = state?.participants ?? [];
  const isOwner = !!session && session.participantId === state?.incident.ownerParticipantId;
  const myRole = session ? participants.find((p) => p.id === session.participantId)?.role ?? 'participant' : 'participant';
  const { annotations, canRestrict, create, remove } = useAnnotations(incidentId, session?.credential ?? '', myRole);
  const { items: messages, create: sendMessage } = useIncidentFeed<IncidentMessage>(
    incidentId,
    session?.credential ?? '',
    MESSAGE_FEED,
  );
  const { items: observations, create: saveObservation } = useIncidentFeed<IncidentObservation>(
    incidentId,
    session?.credential ?? '',
    OBSERVATION_FEED,
  );
  const loadInvites = useCallback(() => {
    if (!session) return;
    listInvites(incidentId, session.credential)
      .then((res) => setInvites(res.invites))
      .catch(() => setInvites(null)); // non-owners get 403 here; the panel simply stays hidden
  }, [incidentId, session]);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    getIncident(incidentId, session.credential)
      .then((view) => {
        if (!cancelled) setState({ incident: view.incident, participants: view.participants });
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message); // unauthorized / forbidden / not_found
      });

    socketClient.connect(config.apiUrl, config.orgId, session.credential);
    const offState = socketClient.listen(INCIDENT_SOCKET_EVENTS.STATE, (payload) => setState(payload as IncidentStateEvent));
    const offPresence = socketClient.listen(INCIDENT_SOCKET_EVENTS.PRESENCE, (payload) => {
      setOnlineIds((payload as IncidentPresenceEvent).participantIds);
    });
    const offEnded = socketClient.listen(INCIDENT_SOCKET_EVENTS.ENDED, (payload) => {
      const ended = payload as { incidentId: string; endedAt: string };
      setState((prev) =>
        prev && prev.incident.id === ended.incidentId
          ? { ...prev, incident: { ...prev.incident, status: 'closed', endedAt: ended.endedAt } }
          : prev,
      );
    });
    const offDevices = socketClient.subscribe(DEVICES_TOPIC, (payload) => {
      if (Array.isArray(payload)) setDevices(payload as DeviceInfo[]);
    });
    apiFetch<{ devices: DeviceInfo[] }>('/api/devices')
      .then((res) => {
        if (useTelemetryStore.getState().devices.length === 0) setDevices(res.devices);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      offState();
      offPresence();
      offEnded();
      offDevices();
      socketClient.disconnect();
    };
  }, [incidentId, session, setDevices]);

  useEffect(() => {
    if (isOwner) loadInvites();
  }, [isOwner, loadInvites]);

  if (!session) {
    return (
      <div className="lobby">
        <main className="lobby-main">
          <div className="lobby-card panel">
            <div className="panel-title">
              <h2>No session for this incident</h2>
            </div>
            <p className="muted">This browser holds no credential for this incident. Open the invite link you were sent, or head back to the lobby.</p>
            <Link className="btn btn-primary" to="/lobby">
              Go to lobby
            </Link>
          </div>
        </main>
      </div>
    );
  }

  async function act(fn: () => Promise<unknown>) {
    setError('');
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function onCreateInvite() {
    if (!session) return;
    await act(async () => {
      const res = await createInvite(incidentId, session.credential, { role: inviteRole });
      setFreshInvite(res.invite);
      loadInvites();
    });
  }

  async function onRevoke(inviteId: string) {
    if (!session) return;
    await act(async () => {
      await revokeInvite(incidentId, session.credential, inviteId);
      setFreshInvite((f) => (f && f.id === inviteId ? null : f));
      loadInvites();
    });
  }

  async function onLeave() {
    if (!session) return;
    await act(async () => {
      await leaveIncident(incidentId, session.credential);
      navigate('/lobby');
    });
  }

  async function onEnd() {
    if (!session) return;
    if (!window.confirm(`End incident "${state?.incident.name}"? Everyone's session is revoked.`)) return;
    await act(async () => {
      const res = await endIncident(incidentId, session.credential);
      setState((prev) => (prev ? { ...prev, incident: res.incident } : prev));
    });
  }

  function startPlacing(kind: AnnotationKind) {
    setPlacingKind(kind);
    setDraftPos(null);
    setAnnotationLabel('');
    setAnnotationRadius('200');
  }

  function cancelPlacing() {
    setPlacingKind(null);
    setDraftPos(null);
  }

  function onMapPlaced(lon: number, lat: number) {
    setDraftPos({ lon, lat });
  }

  async function onSaveAnnotation() {
    if (!placingKind || !draftPos) return;
    await act(async () => {
      await create({
        kind: placingKind,
        label: annotationLabel.trim(),
        lon: draftPos.lon,
        lat: draftPos.lat,
        ...(placingKind === 'restricted' ? { radiusM: Number(annotationRadius) } : {}),
      });
      cancelPlacing(); // the list updates from the server's annotation:changed broadcast
    });
  }

  async function onDeleteAnnotation(annotationId: string) {
    await act(() => remove(annotationId));
  }

  async function onSendChat(e: FormEvent) {
    e.preventDefault();
    const text = chatText.trim();
    if (!text) return;
    await act(async () => {
      await sendMessage({ text });
      setChatText(''); // the list updates from the server's message:changed broadcast
    });
  }

  /** Reads picked files as data URLs; the backend re-validates MIME type and size. */
  function onPickImages(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = ''; // allow re-picking the same file
    void Promise.all(
      files.map(
        (file) =>
          new Promise<PendingImage | null>((resolve) => {
            if (file.size > COMMUNICATION_LIMITS.imageMaxBytes) {
              setError(`Image "${file.name}" exceeds ${Math.round(COMMUNICATION_LIMITS.imageMaxBytes / 1024)} KB`);
              resolve(null);
              return;
            }
            const reader = new FileReader();
            reader.onload = () => resolve({ name: file.name, dataUrl: String(reader.result) });
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(file);
          }),
      ),
    ).then((read) => {
      setPendingImages((prev) =>
        [...prev, ...read.filter((img): img is PendingImage => img !== null)].slice(
          0,
          COMMUNICATION_LIMITS.imageMaxCount,
        ),
      );
    });
  }

  async function onCreateObservation() {
    await act(async () => {
      await saveObservation({ text: obsText, images: pendingImages.map((img) => img.dataUrl) });
      setObsText(''); // the list updates from the server's observation:changed broadcast
      setPendingImages([]);
    });
  }

  return (
    <div className="lobby">
      <header className="cockpit-top">
        <div className="brand">FlytBase Cockpit</div>
        <div className="top-right">
          <SocketBadge />
          <Link className="dashboard-link" to="/">
            Cockpit map →
          </Link>
        </div>
      </header>
      <div className="incident-workspace">
        <main className="incident-sidebar">
        {!state && !error && <p className="muted">Loading incident…</p>}
        {error && <div className="form-error">Error: {error}</div>}

        {incident && (
          <>
            <div className="panel incident-header">
              <div className="panel-title">
                <h2>{incident.name}</h2>
                <span className={`pill pill-${incident.status}`}>{incident.status}</span>
              </div>
              <div className="incident-meta muted">
                {incident.location && <span>{incident.location}</span>}
                <span>opened {new Date(incident.createdAt).toLocaleString()}</span>
                {incident.endedAt && <span>ended {new Date(incident.endedAt).toLocaleString()}</span>}
                <span>
                  you: {session.displayName} ({isOwner ? 'owner' : participants.find((p) => p.id === session.participantId)?.role ?? 'participant'})
                </span>
              </div>
              <div className="incident-actions">
                {!isOwner && (
                  <button className="btn" disabled={busy} onClick={onLeave}>
                    Leave incident
                  </button>
                )}
                {isOwner && incident.status === 'open' && (
                  <button className="btn btn-danger" disabled={busy} onClick={onEnd}>
                    End incident
                  </button>
                )}
              </div>
            </div>

            <div className="panel">
              <div className="panel-title">
                <h2>Participants ({participants.length})</h2>
              </div>
              <ul className="roster">
                {participants.map((p) => {
                  const online = !p.leftAt && onlineIds.includes(p.id);
                  return (
                    <li key={p.id} className="roster-row">
                      <span className="device-name">
                        <span
                          className={`presence-dot${online ? ' presence-online' : ''}`}
                          role="img"
                          aria-label={online ? 'online' : 'offline'}
                          title={online ? 'online' : 'offline'}
                        />
                        {p.displayName}
                        {p.id === session.participantId && ' (you)'}
                      </span>
                      <span className="device-pills">
                        <span className="pill">{p.role}</span>
                        {p.leftAt && <span className="pill pill-closed">left</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="panel">
              <div className="panel-title">
                <h2>Chat ({messages.length})</h2>
              </div>
              <ul className="chat-log">
                {messages.map((m) => (
                  <li key={m.id} className={`chat-row${m.authorId === session.participantId ? ' chat-mine' : ''}`}>
                    <span className="chat-head">
                      <span className="chat-author">{m.authorName}</span>
                      <span className="muted chat-time">{new Date(m.createdAt).toLocaleTimeString()}</span>
                    </span>
                    <span className="chat-text">{m.text}</span>
                  </li>
                ))}
                {messages.length === 0 && <li className="muted">No messages yet.</li>}
              </ul>
              <form className="chat-form" onSubmit={onSendChat}>
                <input
                  type="text"
                  maxLength={COMMUNICATION_LIMITS.messageMax}
                  placeholder="Message the incident…"
                  value={chatText}
                  disabled={busy || incident.status !== 'open'}
                  onChange={(e) => setChatText(e.target.value)}
                />
                <button
                  className="btn btn-primary btn-small"
                  type="submit"
                  disabled={busy || !chatText.trim() || incident.status !== 'open'}
                >
                  Send
                </button>
              </form>
            </div>

            {isOwner && (
              <div className="panel">
                <div className="panel-title">
                  <h2>Invitations</h2>
                </div>
                <div className="invite-create">
                  <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as ParticipantRole)} disabled={busy || incident.status !== 'open'}>
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <button className="btn btn-primary btn-small" disabled={busy || incident.status !== 'open'} onClick={onCreateInvite}>
                    Create invite
                  </button>
                </div>

                {freshInvite && (
                  <div className="fresh-invite">
                    <div>
                      Share this link (shown once): <code>{inviteLink(freshInvite.code)}</code>
                    </div>
                    <button className="btn btn-small" onClick={() => navigator.clipboard?.writeText(inviteLink(freshInvite.code))}>
                      Copy link
                    </button>
                  </div>
                )}

                <ul className="roster">
                  {(invites ?? []).map((i) => (
                    <li key={i.id} className="roster-row">
                      <span className="device-name">{i.role}</span>
                      <span className="device-pills">
                        <span className="pill">expires {new Date(i.expiresAt).toLocaleString()}</span>
                        {i.revokedAt ? (
                          <span className="pill pill-closed">revoked</span>
                        ) : (
                          incident.status === 'open' && (
                            <button className="btn btn-small btn-ghost" disabled={busy} onClick={() => onRevoke(i.id)}>
                              Revoke
                            </button>
                          )
                        )}
                      </span>
                    </li>
                  ))}
                  {(invites ?? []).length === 0 && <li className="muted">No invites yet.</li>}
                </ul>
              </div>
            )}

            <div className="panel">
              <div className="panel-title">
                <h2>Annotations ({annotations.length})</h2>
              </div>
              <div className="annotation-actions">
                <button className="btn btn-small" disabled={busy || incident.status !== 'open'} onClick={() => startPlacing('marker')}>
                  Add marker
                </button>
                {canRestrict && (
                  <button className="btn btn-small" disabled={busy || incident.status !== 'open'} onClick={() => startPlacing('restricted')}>
                    Add restricted area
                  </button>
                )}
              </div>

              {placingKind && !draftPos && (
                <p className="muted">
                  Click the map to place the {placingKind === 'marker' ? 'marker' : 'restricted area'}…{' '}
                  <button className="btn btn-small btn-ghost" onClick={cancelPlacing}>
                    Cancel
                  </button>
                </p>
              )}

              {placingKind && draftPos && (
                <div className="annotation-form">
                  <input
                    type="text"
                    maxLength={ANNOTATION_LIMITS.labelMax}
                    placeholder="Label"
                    value={annotationLabel}
                    onChange={(e) => setAnnotationLabel(e.target.value)}
                  />
                  {placingKind === 'restricted' && (
                    <input
                      type="number"
                      min={ANNOTATION_LIMITS.radiusMinM}
                      max={ANNOTATION_LIMITS.radiusMaxM}
                      placeholder="Radius (m)"
                      value={annotationRadius}
                      onChange={(e) => setAnnotationRadius(e.target.value)}
                    />
                  )}
                  <span className="muted">
                    {draftPos.lat.toFixed(5)}, {draftPos.lon.toFixed(5)}
                  </span>
                  <div className="annotation-actions">
                    <button className="btn btn-primary btn-small" disabled={busy || !annotationLabel.trim()} onClick={onSaveAnnotation}>
                      Save
                    </button>
                    <button className="btn btn-small" onClick={cancelPlacing}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <ul className="roster">
                {annotations.map((a) => {
                  const canDelete = a.authorId === session.participantId || isOwner;
                  return (
                    <li key={a.id} className="roster-row">
                      <span className="device-name">
                        <span className={`annotation-dot annotation-${a.kind}`} />
                        {a.label}
                      </span>
                      <span className="device-pills">
                        <span className="pill">{a.kind}</span>
                        {canDelete && (
                          <button
                            className="btn btn-small btn-ghost"
                            disabled={busy || incident.status !== 'open'}
                            onClick={() => onDeleteAnnotation(a.id)}
                          >
                            Delete
                          </button>
                        )}
                      </span>
                    </li>
                  );
                })}
                {annotations.length === 0 && <li className="muted">No annotations yet.</li>}
              </ul>
            </div>

            <div className="panel">
              <div className="panel-title">
                <h2>Observations ({observations.length})</h2>
              </div>
              <ul className="obs-list">
                {observations.map((o) => (
                  <li key={o.id} className="obs-row">
                    <span className="obs-head">
                      <span className="chat-author">{o.authorName}</span>
                      <span className="muted chat-time">{new Date(o.createdAt).toLocaleString()}</span>
                    </span>
                    {o.text && <p className="obs-text">{o.text}</p>}
                    {o.images.length > 0 && (
                      <span className="obs-images">
                        {o.images.map((src, i) => (
                          <a key={i} href={src} target="_blank" rel="noreferrer">
                            <img src={src} alt={`${o.authorName} attachment ${i + 1}`} />
                          </a>
                        ))}
                      </span>
                    )}
                  </li>
                ))}
                {observations.length === 0 && <li className="muted">No observations yet.</li>}
              </ul>

              {incident.status === 'open' && (
                <div className="obs-form">
                  <textarea
                    maxLength={COMMUNICATION_LIMITS.observationTextMax}
                    placeholder="What did you observe? (optional when attaching images)"
                    value={obsText}
                    disabled={busy}
                    onChange={(e) => setObsText(e.target.value)}
                  />
                  <input
                    type="file"
                    accept={COMMUNICATION_LIMITS.imageMimeTypes.join(',')}
                    multiple
                    disabled={busy}
                    onChange={onPickImages}
                  />
                  {pendingImages.length > 0 && (
                    <span className="obs-pending">
                      {pendingImages.map((img, i) => (
                        <img key={i} src={img.dataUrl} alt={img.name} title={img.name} />
                      ))}
                      <span className="muted">
                        {pendingImages.length}/{COMMUNICATION_LIMITS.imageMaxCount} · max{' '}
                        {Math.round(COMMUNICATION_LIMITS.imageMaxBytes / 1024)} KB each
                      </span>
                    </span>
                  )}
                  <button
                    className="btn btn-primary btn-small"
                    disabled={busy || (!obsText.trim() && pendingImages.length === 0)}
                    onClick={onCreateObservation}
                  >
                    Add observation
                  </button>
                </div>
              )}
            </div>

            <DroneFreshness />
            <DeviceList />
            <TelemetryPanel />
          </>
        )}
        </main>
        {incident && (
          <div className="incident-map">
            <Suspense fallback={<div className="map-loading">Loading map…</div>}>
              <CesiumMap annotations={annotations} placing={!!placingKind} onMapClick={onMapPlaced} />
            </Suspense>
            <VideoGrid active={incident.status === 'open'} />
          </div>
        )}
      </div>
    </div>
  );
}
