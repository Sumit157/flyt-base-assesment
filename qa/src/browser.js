/**
 * Browser/API executor (Playwright): drives the real UI in separate browser
 * contexts — one per participant — and captures screenshots as evidence.
 *
 * Fault-blind: it receives only the app URL, scenario instructions and the
 * evidence directory. No bug ids, toggles or registry contents ever reach it.
 *
 * Each phase is isolated and retried once: a transient failure is recorded as
 * that phase's verdict instead of aborting the whole suite.
 */
import { chromium } from 'playwright';
import { o11FrameProgression, o12RenderedCoordinates } from './oracles.js';

const APP = process.env.QA_APP ?? 'http://localhost:4010';
const API = process.env.QA_API ?? 'http://localhost:4000';

const videoCtl = (body) => fetch(`${API}/api/control/video`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
}).then((r) => r.json()).catch(() => null);

const shot = async (page, dir, name) => {
  const file = `${dir}/screenshots/${name}.png`;
  await page
    .screenshot({ path: file, animations: 'disabled', timeout: 10000 })
    .catch(() => {});
  return file;
};

const v = (id, ok, expected, actual, evidence = []) => ({ id, status: ok ? 'pass' : 'fail', expected, actual, evidence });

async function waitFor(fn, timeout = 10000, interval = 250) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const r = await fn();
      if (r) return r;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, interval));
  }
  return null;
}

/** Click a submit button inside the chat form, waiting for it to enable. */
async function sendChat(page, text) {
  const input = page.locator('.chat-form input[type="text"]');
  let visible = await input.waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
  if (!visible) {
    // The page can be left in a stale state after the earlier phases; the session
    // lives in localStorage, so a reload restores the workspace.
    await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
    visible = await input.waitFor({ state: 'visible', timeout: 15000 }).then(() => true).catch(() => false);
    if (!visible) {
      const diag = {
        url: page.url(),
        chatForms: await page.locator('.chat-form').count().catch(() => -1),
        inputs: await page.locator('input').count().catch(() => -1),
        body: (await page.locator('body').innerText().catch(() => '')).slice(0, 200),
      };
      throw new Error(`chat input not found: ${JSON.stringify(diag)}`);
    }
  }
  const enabled = await waitFor(async () => (await input.isEnabled().catch(() => false)) ? true : false, 8000);
  if (!enabled) {
    const pill = await page.locator('.incident-header .pill').first().innerText().catch(() => '?');
    const err = await page.locator('.form-error').first().innerText().catch(() => '');
    throw new Error(`chat input disabled (status=${pill}, error=${err.slice(0, 120)})`);
  }
  await input.fill(text, { timeout: 10000 });
  // Submit via Enter in the field: the form has onSubmit, and this sidesteps any
  // actionability wait on the button (layout shifts while the map loads).
  await input.press('Enter', { timeout: 10000 });
}

/** Run fn up to 2 attempts; returns { ok, value|error }. */
async function attempt(fn) {
  let lastErr;
  for (let i = 0; i < 2; i++) {
    try {
      return { ok: true, value: await fn() };
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  return { ok: false, error: String(lastErr?.message ?? lastErr).slice(0, 800) };
}

export async function runBrowserSuite(dir, log) {
  const checks = [];
  const record = (c) => { checks.push(c); log(`${c.status === 'pass' ? 'PASS' : 'FAIL'} ${c.id}`); };
  const shots = [];

  const browser = await chromium.launch({ headless: true });
  try {
    // No stream may be playing during phases 1-3: WebRTC decode saturates the
    // renderer and makes actionability checks time out. Phase 5 starts its own.
    const devices = await fetch(`${API}/api/devices`).then((r) => r.json()).catch(() => ({}));
    for (const d of (devices.devices ?? []).filter((x) => x.type === 'drone')) {
      await videoCtl({ action: 'stop', deviceId: d.id });
    }

    const ownerCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const guestCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    // Only the app (:4010), API (:4000) and WHEP signalling (:8889) may load.
    // External map tiles are blocked so the renderer stays responsive; WHEP is
    // idle until phase 5 deliberately starts a stream.
    for (const ctx of [ownerCtx, guestCtx]) {
      await ctx.route(/^https?:\/\//, (r) => {
        const u = r.request().url();
        const ok = u.startsWith(`${APP}/`) || u === APP
          || u.startsWith('http://localhost:4000/') || u.startsWith('http://127.0.0.1:4000/')
          || u.startsWith('http://localhost:8889/') || u.startsWith('http://127.0.0.1:8889/');
        if (ok) r.continue().catch(() => {});
        else r.abort().catch(() => {});
      });
    }
    const owner = await ownerCtx.newPage();
    const guest = await guestCtx.newPage();
    let inviteUrl = '';

    // ---- Phase 1: owner creates + invites --------------------------------
    {
      const r = await attempt(async () => {
        await owner.goto(`${APP}/lobby`, { waitUntil: 'domcontentloaded' });
        await owner.getByPlaceholder('Warehouse fire').fill(`QA UI ${Date.now()}`, { timeout: 15000 });
        await owner.getByPlaceholder('Ana').fill('UI-Owner', { timeout: 15000 });
        await owner.getByRole('button', { name: 'Create incident' }).click({ timeout: 15000 });
        await owner.waitForURL(/\/incident\//, { timeout: 15000 });
        shots.push(await shot(owner, dir, '01-owner-incident'));
        await owner.getByRole('button', { name: 'Create invite' }).click({ timeout: 15000 });
        await owner.locator('.fresh-invite code').first().waitFor({ timeout: 15000 });
        const url = (await owner.locator('.fresh-invite code').first().textContent())?.trim() ?? '';
        shots.push(await shot(owner, dir, '02-owner-invite'));
        return url;
      });
      inviteUrl = r.ok ? r.value : '';
      record(v('UI1-create-join', r.ok && inviteUrl.includes('/join/'),
        'owner creates an incident and generates an invite link from the UI',
        r.ok ? { inviteUrl: inviteUrl.slice(0, 70) } : { error: r.error }, shots.slice()));
    }

    // ---- Phase 2: guest joins, both rosters show 2, guest online ----------
    {
      const flow = await attempt(async () => {
        if (!inviteUrl) throw new Error('no invite link from phase 1');
        await guest.goto(inviteUrl, { waitUntil: 'domcontentloaded' });
        await guest.getByPlaceholder('Ben').fill('UI-Guest', { timeout: 15000 });
        await guest.getByRole('button', { name: 'Join incident' }).click({ timeout: 15000 });
        await guest.waitForURL(/\/incident\//, { timeout: 15000 });
        shots.push(await shot(guest, dir, '03-guest-joined'));
      });
      let rosterA = null, rosterB = null, onlineB = null;
      if (flow.ok) {
        // Each participant row carries exactly one presence dot — this scopes the
        // count to the participant roster (freshness/invite/annotation lists also
        // use .roster-row).
        rosterA = await waitFor(async () => {
          const n = await owner.locator('.presence-dot').count();
          return n >= 2 ? n : null;
        }, 12000);
        rosterB = await waitFor(async () => {
          const n = await guest.locator('.presence-dot').count();
          return n >= 2 ? n : null;
        }, 12000);
        onlineB = await waitFor(async () => {
          const n = await guest.locator('.presence-dot[aria-label="online"]').count();
          return n >= 1 ? n : null;
        }, 12000);
      }
      shots.push(await shot(owner, dir, '04-owner-roster'));
      const ok = flow.ok && !!rosterA && !!rosterB && !!onlineB;
      record(v('UI2-presence', ok, 'both rosters list 2 participants and the guest shows an online presence dot',
        flow.ok ? { rosterA, rosterB, onlineB } : { error: flow.error }, shots.slice(-1)));
    }

    // ---- Phase 3: chat crosses between the two browsers -------------------
    {
      const marker = `ui-chat-${Date.now()}`;
      const flow = await attempt(() => sendChat(guest, marker));
      let seenByGuest = false;
      let seenByOwner = false;
      if (flow.ok) {
        seenByGuest = !!(await waitFor(async () =>
          (await guest.locator('.chat-text', { hasText: marker }).count()) > 0, 25000));
        seenByOwner = !!(await waitFor(async () =>
          (await owner.locator('.chat-text', { hasText: marker }).count()) > 0, 25000));
      }
      shots.push(await shot(owner, dir, '05-owner-chat'));
      shots.push(await shot(guest, dir, '06-guest-chat'));
      const ok = flow.ok && seenByGuest && seenByOwner;
      record(v('UI3-chat-cross-browser', ok, 'a message typed in the guest browser appears in both browsers',
        flow.ok ? { seenByGuest, seenByOwner, marker } : { error: flow.error }, shots.slice(-2)));
    }

    // ---- Phase 4: an API-created annotation renders at its coordinates -----
    {
      const flow = await attempt(async () => {
        const incidentId = owner.url().split('/incident/')[1];
        const sessions = await owner.evaluate(() => JSON.parse(localStorage.getItem('cockpit.incident.sessions.v1') ?? '{}'));
        const credential = sessions[incidentId]?.credential;
        if (!credential) throw new Error('no incident session in localStorage');
        const submitted = { lon: -0.1276, lat: 51.5072, kind: 'marker', label: 'qa-render' };
        const res = await fetch(`${API}/api/incidents/${incidentId}/annotations`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${credential}` },
          body: JSON.stringify({ ...submitted, requestId: crypto.randomUUID() }),
        });
        const body = await res.json().catch(() => ({}));
        if (res.status >= 300) throw new Error(`annotation POST ${res.status} ${JSON.stringify(body).slice(0, 120)}`);
        // Black-box render check: read the entity position back out of the map.
        const rendered = await waitFor(async () => owner.evaluate((id) => {
          const viewer = window.__mapViewer;
          if (!viewer) return null;
          const entity = viewer.entities.values.find((x) => String(x.id) === `annotation:${id}`);
          const p = entity?.position?.getValue(viewer.clock.currentTime);
          if (!p) return null;
          const c = viewer.scene.globe.ellipsoid.cartesianToCartographic(p);
          return { lon: (c.longitude * 180) / Math.PI, lat: (c.latitude * 180) / Math.PI };
        }, body.annotation?.id), 15000, 500);
        if (!rendered) throw new Error('annotation entity never appeared on the map');
        return { submitted, rendered };
      });
      shots.push(await shot(owner, dir, '07-rendered-annotation'));
      const verdict = flow.ok
        ? o12RenderedCoordinates(flow.value)
        : { id: 'O12-rendered-coordinates', status: 'fail', expected: 'the rendered map entity sits at the submitted lon/lat', actual: { error: flow.error }, evidence: [] };
      record({ ...verdict, evidence: shots.slice(-1) });
    }

    // ---- Phase 5: video frames actually progress on a playing tile ---------
    {
      const flow = await attempt(async () => {
        const devices = await fetch(`${API}/api/devices`).then((r) => r.json()).catch(() => ({}));
        const drones = (devices.devices ?? []).filter((x) => x.type === 'drone');
        // Fresh stream so the announcement reflects the current state.
        for (const d of drones) await videoCtl({ action: 'stop', deviceId: d.id });
        if (!drones.length) throw new Error('no drones advertised');
        await videoCtl({ action: 'start', deviceId: drones[0].id });
        await owner.reload({ waitUntil: 'domcontentloaded' });
        const sample = () => owner.evaluate(() => [...document.querySelectorAll('.video-tile')].map((t) => {
          const video = t.querySelector('video');
          return {
            state: t.querySelector('.video-state')?.textContent?.trim() ?? null,
            ready: video?.readyState ?? -1,
            time: video?.currentTime ?? -1,
          };
        }));
        const playing = await waitFor(async () => {
          const tiles = await sample();
          return tiles.find((t) => t.ready >= 2 && t.time > 0) ?? null;
        }, 25000, 500);
        if (!playing) throw new Error(`no playing tile: ${JSON.stringify(await sample())}`);
        const t1 = playing.time;
        await new Promise((r) => setTimeout(r, 2500));
        const tiles2 = await sample();
        const after = tiles2.find((t) => t.ready >= 2) ?? null;
        shots.push(await shot(owner, dir, '08-video-playing'));
        return { statePill: playing.state, t1, t2: after?.time ?? null };
      });
      // Leave the environment as we found it.
      const devices = await fetch(`${API}/api/devices`).then((r) => r.json()).catch(() => ({}));
      for (const d of (devices.devices ?? []).filter((x) => x.type === 'drone')) await videoCtl({ action: 'stop', deviceId: d.id });
      const verdict = flow.ok
        ? o11FrameProgression({ ...flow.value, screenshots: shots.slice(-1) })
        : { id: 'O11-frame-progression', status: 'fail', expected: 'the playing tile advances video.currentTime between samples', actual: { error: flow.error }, evidence: shots.slice(-1) };
      record(verdict);
    }

    await ownerCtx.close().catch(() => {});
    await guestCtx.close().catch(() => {});
  } finally {
    await browser.close().catch(() => {});
  }
  return checks;
}
