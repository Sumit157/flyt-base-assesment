import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { CreatedInvite, IncidentStateEvent, Invite, ParticipantRole } from '@cockpit/protocol';
import { INCIDENT_SOCKET_EVENTS } from '@cockpit/protocol';
import { createInvite, endIncident, getIncident, leaveIncident, listInvites, revokeInvite } from '../api/incident';
import { config } from '../config';
import { getIncidentSession } from '../incident/session';
import { socketClient } from '../socket/socket-client';

const ROLE_OPTIONS: ParticipantRole[] = ['operator', 'participant', 'reviewer'];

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

  const isOwner = !!session && session.participantId === state?.incident.ownerParticipantId;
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
    const offEnded = socketClient.listen(INCIDENT_SOCKET_EVENTS.ENDED, (payload) => {
      const ended = payload as { incidentId: string; endedAt: string };
      setState((prev) =>
        prev && prev.incident.id === ended.incidentId
          ? { ...prev, incident: { ...prev.incident, status: 'closed', endedAt: ended.endedAt } }
          : prev,
      );
    });
    return () => {
      cancelled = true;
      offState();
      offEnded();
      socketClient.disconnect();
    };
  }, [incidentId, session]);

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

  const incident = state?.incident;
  const participants = state?.participants ?? [];

  return (
    <div className="lobby">
      <header className="cockpit-top">
        <div className="brand">FlytBase Cockpit</div>
        <div className="top-right">
          <Link className="dashboard-link" to="/">
            Cockpit map →
          </Link>
        </div>
      </header>
      <main className="lobby-main incident-main">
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
                {participants.map((p) => (
                  <li key={p.id} className="roster-row">
                    <span className="device-name">
                      {p.displayName}
                      {p.id === session.participantId && ' (you)'}
                    </span>
                    <span className="device-pills">
                      <span className="pill">{p.role}</span>
                      {p.leftAt && <span className="pill pill-closed">left</span>}
                    </span>
                  </li>
                ))}
              </ul>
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
          </>
        )}
      </main>
    </div>
  );
}
