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

const runId = `B-bugs-${Date.now()}`;
const results = [];

for (const bug of BUGS) {
  console.log(`\n===== INJECTED BUG: ${bug} =====`);
  const { dir, result } = await runRound(`${runId}-${bug}`, { bug });
  results.push(result);
  console.log(`  oracleFailCount=${result.oracleFailCount} falsePositives=${JSON.stringify(result.falsePositives)}`);
  for (const r of result.oracleResults) {
    if (r.status === 'fail') console.log(`    FAIL ${r.id}: ${r.expected}`);
  }
}

console.log('\n===== SUMMARY =====');
for (const r of results) {
  console.log(`${r.injectedBugs[0]}: fails=${r.oracleFailCount} fps=${r.falsePositives.length}`);
}
