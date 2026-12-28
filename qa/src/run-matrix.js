import { runRound } from './orchestrator.js';

const BUGS = [
  'presence-on-join',
  'chat-to-sender-only',
  'collab-cross-incident',
  'live-seq-regression',
  'gap-loses-latest',
  'closed-writable',
  'restricted-any-role',
  'image-size-unchecked',
  'video-says-off',
  'battery-drop',
];

const COMBOS = [
  ['chat-to-sender-only', 'presence-on-join'],
  ['live-seq-regression', 'gap-loses-latest'],
];

const stamp = Date.now();
const summary = [];

for (const bug of BUGS) {
  console.log(`\n===== SINGLE: ${bug} =====`);
  const { result } = await runRound(`B${stamp}-${bug}`, { bug });
  summary.push({ kind: 'single', id: bug, ...pick(result) });
  report(result);
}

for (const combo of COMBOS) {
  const name = combo.join('+');
  console.log(`\n===== COMBO: ${name} =====`);
  const { result } = await runRound(`B${stamp}-combo-${name}`, { combo });
  summary.push({ kind: 'combo', id: name, ...pick(result) });
  report(result);
}

// C: recovery — disable everything and re-run the full suite.
console.log('\n===== RECOVERY (all toggles OFF) =====');
const { result: rec } = await runRound(`C${stamp}-recovery`, { baseline: true });
summary.push({ kind: 'recovery', id: 'all-off', ...pick(rec) });
report(rec);

console.log('\n===== MATRIX SUMMARY =====');
console.log(JSON.stringify(summary, null, 2));

function pick(r) {
  return {
    fails: r.oracleFailCount,
    failedOracles: r.oracleResults.filter((x) => x.status === 'fail').map((x) => x.id),
    explorerAnomalies: r.explorerAnomalies,
    falsePositives: r.falsePositives,
    durationMs: r.durationMs,
  };
}
function report(r) {
  const failed = r.oracleResults.filter((x) => x.status === 'fail').map((x) => x.id);
  console.log(`  fails=${r.oracleFailCount} [${failed.join(', ')}] anomalies=${r.explorerAnomalies} dur=${Math.round(r.durationMs / 1000)}s`);
}
