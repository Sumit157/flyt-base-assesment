/**
 * Exploratory agent — fault-blind by construction.
 *
 * It is handed ONLY: the app URL, REQUIREMENTS, ALLOWED_ENDPOINTS, ORACLE_EXPECTATIONS
 * and the structured observation book from the deterministic run. It never receives
 * BUG_REGISTRY.md, active bug ids, injection config, toggle→symptom mapping, or which
 * scenario was corrupted (docs/qa/QA_ARCHITECTURE.md §3 boundary). It picks its own
 * probes, gathers evidence, and reports anomalies as observations — not verdicts.
 */
import { get, post, connectSocket, wait } from '../lib.js';
import { APP, REQUIREMENTS, ALLOWED_ENDPOINTS, ORACLE_EXPECTATIONS } from '../config.js';

/**
 * Agent-visible evidence references must stay neutral: absolute paths under
 * evidence/runs/<runId>/ carry the run-directory name, which encodes the
 * orchestrator-private injected bug id. Keep only the tail after the run
 * directory (e.g. `screenshots/01-owner-incident.png`). Builds new
 * containers — never mutates the caller's book, so the orchestrator's private
 * records (result.json, observations.json) keep the original paths.
 */
export const redactEvidencePaths = (value) => {
  if (typeof value === 'string') return value.replace(/.*runs[\\/][^\\/]+(?:[\\/]|$)/, '');
  if (Array.isArray(value)) return value.map(redactEvidencePaths);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactEvidencePaths(v)]));
  }
  return value;
};

export const prompt = (observationBook) => `
You are an exploratory QA agent for a drone incident-response web app at ${APP}.

PERMITTED INFORMATION (this is all you get):
- Requirements: ${JSON.stringify(REQUIREMENTS)}
- Endpoints you may probe: ${JSON.stringify(ALLOWED_ENDPOINTS)}
- Oracle expectations (what "correct" means): ${JSON.stringify(ORACLE_EXPECTATIONS)}
- Structured observations already collected by the deterministic runner:
${JSON.stringify(redactEvidencePaths(observationBook), null, 2)}

TASK: choose your own interactions beyond the structured run. Probe edge cases a real
operator would hit: unusual inputs, concurrent sessions, rapid reconnects, empty states,
permission boundaries. For each probe record: what you did, what you observed, and whether
it matches an oracle expectation. Flag anything anomalous with a short evidence note.

RULES:
- Never invent behaviour you did not observe. Mark anything you could not verify as
  "inconclusive" — never guess a defect.
- Do not speculate about internal implementation, source code, or hidden test hooks.
- Output JSON: { probes: [{ name, steps, observed, matchesExpectation, anomaly, evidence }] }
`;

/** Run probes against the live app. Kept small and deterministic enough to replay. */
export async function explore(observationBook, log) {
  const probes = [];

  // Probe 1: anonymous incident creation with junk inputs.
  {
    const steps = [];
    const r1 = await post('/api/incidents', { name: '', displayName: '', credential: 'x'.repeat(10), requestId: 'probe-1' });
    steps.push(`POST /api/incidents empty name → ${r1.status}`);
    const r2 = await post('/api/incidents', { name: 'probe', displayName: 'p', credential: 'not-base64!!', requestId: 'probe-1b' });
    steps.push(`POST /api/incidents bad credential → ${r2.status}`);
    probes.push({
      name: 'anonymous-and-malformed-input',
      steps, observed: `statuses ${r1.status}, ${r2.status}`,
      matchesExpectation: r1.status >= 400 && r2.status >= 400, anomaly: r1.status < 400 || r2.status < 400,
      evidence: JSON.stringify({ r1: r1.json, r2: r2.json }),
    });
  }

  // Probe 2: health + device surface sanity.
  {
    const h = await get('/api/health');
    const d = await get('/api/devices');
    const ok = h.json.simulator === 'connected' && Array.isArray(d.json.devices) && d.json.devices.length > 0;
    probes.push({
      name: 'system-surface-sanity', steps: ['GET /api/health', 'GET /api/devices'],
      observed: `simulator=${h.json.simulator} video=${h.json.video} devices=${d.json.devices?.length ?? 0}`,
      matchesExpectation: ok, anomaly: !ok, evidence: JSON.stringify({ health: h.json, devices: d.json.devices?.length }),
    });
  }

  // Probe 3: telemetry topics for every advertised device (freshness honesty).
  {
    const d = await get('/api/devices');
    const devices = (d.json.devices ?? []).filter((x) => x.type === 'drone').slice(0, 2);
    let total = 0;
    const s = await connectSocket({});
    for (const dev of devices) s.socket.emit('Subscribe', { topic: `flytbase/${dev.id}/telemetry/battery` });
    await wait(3500);
    for (const dev of devices) total += (s.telemetry.get(`flytbase/${dev.id}/telemetry/battery`) ?? []).length;
    s.socket.close();
    const ok = devices.length === 0 || total / devices.length >= 2;
    probes.push({
      name: 'telemetry-freshness-honest', steps: ['subscribe battery for advertised drones', 'sample 3.5 s'],
      observed: `${total} battery updates over advertised drones`, matchesExpectation: ok, anomaly: !ok,
      evidence: JSON.stringify({ devices: devices.map((x) => x.id), total }),
    });
  }

  // Probe 4: rapid reconnect / duplicate session handling.
  {
    const c1 = 'probe-rapid-' + Date.now();
    const r1 = await post('/api/incidents', { name: 'probe-rapid', displayName: 'rapid', credential: c1, requestId: c1 });
    const again = await post('/api/incidents', { name: 'probe-rapid', displayName: 'rapid', credential: c1, requestId: c1 });
    probes.push({
      name: 'idempotent-recreate', steps: ['POST same requestId twice'],
      observed: `first=${r1.status} second=${again.status}`,
      matchesExpectation: r1.status === 201 && (again.status === 201 || again.status === 409),
      anomaly: r1.status === 201 && again.status === 201 && again.json.incident?.id !== r1.json.incident?.id,
      evidence: JSON.stringify({ first: r1.json.incident?.id, second: again.json.incident?.id }),
    });
  }

  log(`exploratory agent ran ${probes.length} probes`);
  return { agentPrompt: prompt(observationBook), probes };
}
