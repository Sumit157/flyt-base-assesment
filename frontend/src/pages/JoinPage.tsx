import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { joinIncident } from '../api/incident';
import { newCredential, newRequestId, saveIncidentSession } from '../incident/session';

/** Deep link target `/join/:token` (ADR-003): exchange the invite for a session. */
export function JoinPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onJoin(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const credential = newCredential();
      const res = await joinIncident({ token, displayName, credential, requestId: newRequestId() });
      saveIncidentSession(res.incident.id, { credential, participantId: res.participant.id, displayName });
      navigate(`/incident/${res.incident.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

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
      <main className="lobby-main">
        <div className="lobby-card panel">
          <div className="panel-title">
            <h2>Join incident</h2>
          </div>
          <p className="muted invite-code-label">
            Invite <code>{token.slice(0, 12)}…</code>
          </p>
          <form onSubmit={onJoin} className="lobby-form">
            <label className="field">
              <span>Your name</span>
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Ben" required autoFocus />
            </label>
            <button className="btn btn-primary" disabled={busy || !displayName}>
              {busy ? 'Joining…' : 'Join incident'}
            </button>
          </form>
          {error && <div className="form-error">{error}</div>}
          <p className="muted">
            No code? <Link to="/lobby">Back to lobby</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
