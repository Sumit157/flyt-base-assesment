/**
 * Orchestrator: runs one blind QA round.
 *
 * It is the ONLY component allowed to know the injected-bug config (§5/§7). It
 * toggles bugs via POST /api/control/bug, runs the deterministic suite + exploratory
 * agent (both fault-blind), then hands anomalies to the diagnostic agent, and writes
 * machine-readable results under evidence/runs/<runId>/.
 *
 * Usage: node src/orchestrator.js <runId> [--bug <bugId>] [--combo id1,id2] [--baseline]
 */
import { runSuite } from './scenarios.js';
import { explore } from './agents/explorer.js';
import { diagnose } from './agents/diagnostic.js';
import { runDir, logger, writeJson, ObservationBook, API } from './config.js';

async function setBug(id, on) {
  return fetch(`${API}/api/control/bug`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id, on }),
  }).then((r) => r.json());
}
async function clearBugs() {
  return fetch(`${API}/api/control/bug`, { method: 'DELETE' }).then((r) => r.json());
}

export async function runRound(runId, opts = {}) {
  const dir = runDir(runId);
  const log = logger(dir);
  const obs = new ObservationBook();
  const startedAt = Date.now();

  // --- injection (orchestrator-private; never passed to agents) ------------
  const injected = [];
  if (opts.baseline) {
    await clearBugs();
    log(`baseline: all toggles OFF`);
  } else if (opts.combo?.length) {
    for (const id of opts.combo) await setBug(id, true);
    injected.push(...opts.combo);
    log(`injected combo: ${injected.join(' + ')}`);
  } else if (opts.bug) {
    await setBug(opts.bug, true);
    injected.push(opts.bug);
    log(`injected bug: ${opts.bug}`);
  }

  // --- deterministic suite (fault-blind) -----------------------------------
  log('running deterministic suite');
  const checks = await runSuite({ dir, log, obs, health: null });

  // --- browser suite (Playwright, separate contexts per participant) ------
  if (!opts.fast) {
    log('running browser suite');
    try {
      const { runBrowserSuite } = await import('./browser.js');
      const browserChecks = await runBrowserSuite(dir, log);
      checks.push(...browserChecks);
      for (const c of browserChecks) obs.add(c.id, c);
    } catch (e) {
      log(`browser suite error: ${e.message}`);
      checks.push({ id: 'UI-suite', status: 'fail', expected: 'browser suite runs', actual: String(e.message), evidence: [] });
      obs.add('UI-suite', checks.at(-1));
    }
  }

  const falsePositives = checks.filter((c) => opts.baseline && c.status === 'fail');
  const detectedByOracle = checks.filter((c) => c.status === 'fail');

  // --- exploratory agent (fault-blind) -------------------------------------
  log('running exploratory agent');
  const exploration = await explore(obs.toJSON(), log);

  // --- diagnostic agent on each anomaly ------------------------------------
  const diagnoses = [];
  for (const probe of exploration.probes.filter((p) => p.anomaly)) {
    diagnoses.push(await diagnose(probe, log));
  }

  // --- results --------------------------------------------------------------
  const result = {
    runId,
    mode: opts.baseline ? 'baseline' : opts.combo ? 'combo' : opts.bug ? 'single' : 'unknown',
    injectedBugs: injected, // orchestrator-private record (§5)
    startedAt: new Date(startedAt).toISOString(),
    durationMs: Date.now() - startedAt,
    oracleResults: checks,
    oracleFailCount: detectedByOracle.length,
    explorerProbes: exploration.probes,
    explorerAnomalies: exploration.probes.filter((p) => p.anomaly).length,
    diagnoses,
    falsePositives: falsePositives.map((f) => f.id),
    evidenceFiles: ['result.json', 'runner.log', 'observations.json', 'screenshots/'],
  };
  writeJson(dir, 'result.json', result);
  writeJson(dir, 'observations.json', obs.toJSON());
  writeJson(dir, 'explorer-prompt.txt', exploration.agentPrompt);
  for (const d of diagnoses) writeJson(dir, `diagnosis-${d.anomaly}.json`, d);

  // clear injection so the next run starts healthy (C recovery = same as baseline re-run)
  if (!opts.baseline) await clearBugs();
  log(`round complete: ${detectedByOracle.length} oracle failures, ${result.explorerAnomalies} explorer anomalies`);
  return { dir, result };
}

// CLI entry
if (process.argv[1] && process.argv[1].endsWith('orchestrator.js')) {
  const args = process.argv.slice(2);
  const runId = args[0] ?? `run-${Date.now()}`;
  const opts = { baseline: args.includes('--baseline') };
  const bugIdx = args.indexOf('--bug');
  if (bugIdx > -1) opts.bug = args[bugIdx + 1];
  const comboIdx = args.indexOf('--combo');
  if (comboIdx > -1) opts.combo = args[comboIdx + 1].split(',');
  runRound(runId, opts)
    .then(({ dir, result }) => {
      console.log(`\n=== ${runId} → ${dir}`);
      console.log(JSON.stringify({ oracleFailCount: result.oracleFailCount, explorerAnomalies: result.explorerAnomalies, falsePositives: result.falsePositives }, null, 2));
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
