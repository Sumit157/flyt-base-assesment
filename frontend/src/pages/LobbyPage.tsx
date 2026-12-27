import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createIncident } from '../api/incident';
import { newCredential, newRequestId, saveIncidentSession } from '../incident/session';

/** Landing page: create an incident (creator becomes owner) or paste an invite code. */
export function LobbyPage() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      // Fresh credential per incident: a credential is bound to one active session (ADR-002).
      const credential = newCredential();
      const res = await createIncident({ name, displayName, credential, requestId: newRequestId() });
      saveIncidentSession(res.incident.id, { credential, participantId: res.participant.id, displayName });
      navigate(`/incident/${res.incident.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function onJoin(e: FormEvent) {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) return setError('Paste an invite code first');
    navigate(`/join/${encodeURIComponent(trimmed)}`);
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
            <h2>New incident</h2>
          </div>
          <form onSubmit={onCreate} className="lobby-form">
            <label className="field">
              <span>Incident name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Warehouse fire" required />
            </label>
            <label className="field">
              <span>Your name</span>
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Ana" required />
            </label>
            <button className="btn btn-primary" disabled={busy || !name || !displayName}>
              {busy ? 'Creating…' : 'Create incident'}
            </button>
          </form>
        </div>

        <div className="lobby-card panel">
          <div className="panel-title">
            <h2>Join with a code</h2>
          </div>
          <form onSubmit={onJoin} className="lobby-form">
            <label className="field">
              <span>Invite code or link</span>
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="paste the invite code" />
            </label>
            <button className="btn">Continue</button>
          </form>
        </div>

        {error && <div className="form-error">{error}</div>}
      </main>
    </div>
  );
}
