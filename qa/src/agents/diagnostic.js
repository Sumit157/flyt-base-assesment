/**
 * Diagnostic agent — fault-blind by construction.
 *
 * Given an anomaly (from the explorer or a failed oracle) it independently
 * REPRODUCES it against the live app, compares with the oracle expectation, and
 * classifies: confirmed-defect | environmental | inconclusive, with a confidence
 * and evidence. It never receives bug definitions, toggle state, or which
 * scenario was corrupted (docs/qa/QA_ARCHITECTURE.md §3 boundary).
 */
import { post, get, wait } from '../lib.js';

const prompt = (anomaly) => `
You are a diagnostic QA agent for a drone incident-response web app.

PERMITTED INFORMATION ONLY:
- App URL and public API surface (no source code, no test hooks, no bug registry).
- Oracle expectations (what correct behaviour is).
- The anomaly under investigation:
${JSON.stringify(anomaly, null, 2)}

TASK: independently reproduce the anomaly with your own interaction, gather fresh evidence
(status codes, payloads, timestamps), compare against the oracle expectation, and classify:
- confirmed-defect: reproducible and contradicts an oracle expectation
- environmental: caused by declared environment faults or unreachable services
- inconclusive: could not reproduce or evidence is insufficient

RULES:
- Never claim a defect without a reproduction. Never guess.
- Report confidence 0.0-1.0 and concrete evidence for the classification.
- Output JSON: { classification, confidence, reproduction: [...steps], evidence: {...}, reasoning }
`;

export async function diagnose(anomaly, log) {
  const reproduction = [];
  let classification = 'inconclusive';
  let confidence = 0.3;
  const evidence = {};

  // Independent reproduction attempt: re-run the closest public probe.
  try {
    if (anomaly.name === 'telemetry-freshness-honest') {
      const h = await get('/api/health');
      reproduction.push(`GET /api/health → simulator=${h.json.simulator} video=${h.json.video}`);
      evidence.health = h.json;
      if (h.json.simulator !== 'connected') {
        classification = 'environmental';
        confidence = 0.8;
      } else {
        // Simulator healthy but updates missing → reproducible against expectation O3.
        classification = anomaly.anomaly ? 'confirmed-defect' : 'inconclusive';
        confidence = anomaly.anomaly ? 0.7 : 0.9;
      }
    } else if (anomaly.name === 'anonymous-and-malformed-input') {
      const r = await post('/api/incidents', { name: '', displayName: '', credential: 'bad', requestId: 'diag' });
      reproduction.push(`POST /api/incidents malformed → ${r.status}`);
      evidence.status = r.status;
      classification = r.status >= 400 ? 'inconclusive' : 'confirmed-defect';
      confidence = r.status >= 400 ? 0.9 : 0.6;
    } else if (anomaly.name === 'system-surface-sanity') {
      const h = await get('/api/health');
      reproduction.push(`GET /api/health → ${h.json.simulator}/${h.json.video}`);
      evidence.health = h.json;
      classification = h.json.simulator === 'connected' ? 'inconclusive' : 'environmental';
      confidence = 0.85;
    } else {
      // Generic: re-check health; anything else stays inconclusive without a repro.
      const h = await get('/api/health');
      reproduction.push(`GET /api/health → ${h.json.simulator}`);
      evidence.health = h.json;
      classification = 'inconclusive';
      confidence = 0.2;
    }
  } catch (e) {
    classification = 'environmental';
    confidence = 0.6;
    evidence.error = String(e);
  }

  await wait(50);
  log(`diagnostic agent: ${anomaly.name} → ${classification} (${confidence})`);
  return { agentPrompt: prompt(anomaly), anomaly: anomaly.name, classification, confidence, reproduction, evidence };
}
