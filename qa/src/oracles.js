/**
 * Deterministic oracle engine: pure functions over collected observations.
 * Every verdict carries expected, actual and evidence so a report can be audited
 * without asking any model for its opinion.
 */

const v = (id, ok, expected, actual, evidence = []) => ({
  id,
  status: ok ? 'pass' : 'fail',
  expected,
  actual,
  evidence,
});

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function o1Lifecycle(o) {
  const ok =
    o.created === 201 &&
    o.invite === 201 &&
    o.joined === 201 &&
    o.rosterNames?.includes('QA-Guest') &&
    o.leave === 200 &&
    o.end === 200 &&
    o.postEndRead === 401 &&
    o.postEndWrite === 401 &&
    o.eventsAfterEnd === 0;
  return v('O1-lifecycle', ok, 'create/join/leave/end succeed; after end reads and writes are 401 and no event is appended', {
    created: o.created, invite: o.invite, joined: o.joined, roster: o.rosterNames, leave: o.leave, end: o.end,
    postEndRead: o.postEndRead, postEndWrite: o.postEndWrite, eventsAfterEnd: o.eventsAfterEnd,
  });
}

export function o2Presence(o) {
  const afterLeave = o.presenceEvents.filter((e) => e.at >= o.leaveAt - 50);
  const last = afterLeave.at(-1);
  const ok =
    afterLeave.length > 0 &&
    !last.payload.participantIds.includes(o.memberId) &&
    last.payload.participantIds.includes(o.ownerId);
  return v('O2-presence', ok, 'a presence event arrives after the REST leave and excludes the leaver', {
    presenceEventsBeforeLeave: o.presenceBeforeLeave ?? null,
    presenceEventsAfterLeave: afterLeave.length,
    lastPresence: last?.payload.participantIds ?? null,
    expectedExcluded: o.memberId,
  }, afterLeave.map((e) => e.payload));
}

export function o3FreshnessLive(o) {
  const ok = o.health?.simulator === 'connected' && o.batteryUpdates >= 3;
  return v('O3-freshness-live', ok, 'health reports simulator connected and the 1 Hz battery attribute keeps updating (Live)', {
    health: o.health, batteryUpdates: o.batteryUpdates, windowMs: o.windowMs,
  });
}

export function o4TelemetryFlow(o) {
  const ok = o.positionUpdates >= 3 && o.batteryUpdates >= 3;
  return v('O4-telemetry-flow', ok, 'both subscribed attributes produce >=3 updates in the window', {
    positionUpdates: o.positionUpdates, batteryUpdates: o.batteryUpdates,
  });
}

export function o5Annotations(o) {
  const geomOk =
    !!o.stored &&
    Math.abs(o.stored.lon - o.submitted.lon) < 1e-9 &&
    Math.abs(o.stored.lat - o.submitted.lat) < 1e-9 &&
    o.stored.label === o.submitted.label;
  const ok = o.marker === 201 && geomOk && o.participantRestricted === 403 && o.ownerRestricted === 201;
  return v('O5-annotations', ok, 'marker round-trips exactly; participant restricted→403; owner restricted→201', {
    marker: o.marker, geometry: { submitted: o.submitted, stored: o.stored }, participantRestricted: o.participantRestricted, ownerRestricted: o.ownerRestricted,
  });
}

export function o6CollabDelivery(o) {
  const perSocket = o.received ?? {};
  const missing = [];
  const duplicates = [];
  for (const [who, ids] of Object.entries(perSocket)) {
    for (const id of o.sentIds) {
      const n = ids.filter((x) => x === id).length;
      if (n === 0) missing.push(`${who}:${id}`);
      if (n > 1) duplicates.push(`${who}:${id}x${n}`);
    }
  }
  const late = o.lateArrivals ?? [];
  const ok = o.sentIds.length > 0 && missing.length === 0 && duplicates.length === 0 && late.length === 0;
  return v('O6-collab-delivery', ok, 'every sent event reaches every member socket exactly once within 2 s', {
    sent: o.sentIds.length, missing, duplicates, late, received: Object.fromEntries(Object.entries(perSocket).map(([k, a]) => [k, a.length])),
  });
}

export function o6WireSequence(o) {
  const history = new Map(o.history.map((e) => [e.eventId, e.sequence]));
  const mismatches = o.wire
    .filter((e) => history.has(e.eventId) && history.get(e.eventId) !== e.sequence)
    .map((e) => ({ eventId: e.eventId, wire: e.sequence, stored: history.get(e.eventId) }));
  let monotonic = true;
  for (let i = 1; i < o.wire.length; i++) if (o.wire[i].sequence <= o.wire[i - 1].sequence) monotonic = false;
  const ok = o.wire.length >= 2 && mismatches.length === 0 && monotonic;
  return v('O6-wire-sequence', ok, 'wire sequences match stored history and strictly increase', {
    wire: o.wire.map((e) => e.sequence), mismatches, monotonic,
  });
}

export function o7Images(o) {
  const ok =
    o.oversized?.status === 400 && o.oversized?.error === 'invalid_image' &&
    o.exactLimit?.status === 201 &&
    o.badMime?.status === 400 && o.notDataUrl?.status === 400 && o.tooMany?.status === 400;
  return v('O7-image-validation', ok, 'oversized/bad-MIME/bad-shape/>4 images rejected 400; exactly 700 KB accepted', {
    oversized: o.oversized, exactLimit: o.exactLimit, badMime: o.badMime, notDataUrl: o.notDataUrl, tooMany: o.tooMany,
  });
}

export function o8Video(o) {
  const ok = o.controlEnabled === true && o.announce?.enabled === true && !!o.announce?.url && o.whepStatus !== 404;
  return v('O8-video-availability', ok, 'control API, announced payload and WHEP endpoint agree the stream is live', {
    controlEnabled: o.controlEnabled, announce: o.announce, whepStatus: o.whepStatus,
  });
}

export function o9Reconnect(o) {
  const missed = o.missed ?? [];
  const fetched = o.fetched ?? [];
  const missing = missed.filter((t) => !fetched.includes(t));
  const feedOk = eq(o.finalFeed, o.history);
  const ok = missed.length > 0 && missing.length === 0 && fetched.length === missed.length && feedOk;
  return v('O9-reconnect-recovery', ok, 'gap fetch returns exactly the missed events and the client feed equals server history', {
    missed, fetched, missing, feedMatchesHistory: feedOk, finalFeed: o.finalFeed, history: o.history,
  });
}

export function o10Isolation(o) {
  const ok = o.foreignSocketEvents === 0 && o.foreignRead === 403 && o.foreignWrite === 403;
  return v('O10-cross-incident-isolation', ok, 'incident B receives no incident A traffic and gets 403 on its reads/writes', {
    foreignSocketEvents: o.foreignSocketEvents, foreignRead: o.foreignRead, foreignWrite: o.foreignWrite,
  });
}

export function o11FrameProgression(o) {
  const ok = o.statePill !== null && typeof o.t1 === 'number' && typeof o.t2 === 'number' && o.t2 > o.t1;
  return v('O11-frame-progression', ok, 'the playing tile advances video.currentTime between samples', {
    statePill: o.statePill, t1: o.t1, t2: o.t2, delta: o.t1 != null && o.t2 != null ? o.t2 - o.t1 : null,
  }, o.screenshots ?? []);
}

export function o12RenderedCoordinates(o) {
  const ok =
    !!o.rendered &&
    Math.abs(o.rendered.lon - o.submitted.lon) < 1e-5 &&
    Math.abs(o.rendered.lat - o.submitted.lat) < 1e-5;
  return v('O12-rendered-coordinates', ok, 'the rendered map entity sits at the submitted lon/lat', {
    submitted: o.submitted, rendered: o.rendered, canvas: o.canvas,
  });
}

export function o13EnvironmentSelfReport(o) {
  const ok = o.healthDuring?.simulator === 'disconnected' && o.telemetryStopped === true && o.healthAfter?.simulator === 'connected';
  return v('O13-environment-self-report', ok, 'a broken environment is reported by /api/health and recovers when the fault clears', {
    healthDuring: o.healthDuring, healthAfter: o.healthAfter, telemetryStopped: o.telemetryStopped,
  });
}

export function o1bUiLifecycle(o) {
  const ok = o.createdViaUi === true && o.inviteShown === true && o.joinedViaUi === true && o.rosterCountA >= 2 && o.rosterCountB >= 2 && o.onlineDotsB >= 1;
  return v('O1b-ui-lifecycle', ok, 'owner creates and invites from the UI, joiner joins from the link, both rosters show 2 participants', {
    createdViaUi: o.createdViaUi, inviteShown: o.inviteShown, joinedViaUi: o.joinedViaUi,
    rosterCountA: o.rosterCountA, rosterCountB: o.rosterCountB, onlineDotsB: o.onlineDotsB,
  }, o.screenshots ?? []);
}

export function o2bUiPresence(o) {
  const ok = o.onlineBefore >= 1 && o.onlineAfterLeave === 0 && o.leftPill === true;
  return v('O2b-ui-presence', ok, 'after a member leaves, their dot goes offline and the roster marks them left', {
    onlineBefore: o.onlineBefore, onlineAfterLeave: o.onlineAfterLeave, leftPill: o.leftPill,
  }, o.screenshots ?? []);
}

export function o6bUiChat(o) {
  const ok = o.sent === true && o.seenBySender === true && o.seenByReceiver === true;
  return v('O6b-ui-chat', ok, 'a message typed in one browser appears in both browsers', {
    sent: o.sent, seenBySender: o.seenBySender, seenByReceiver: o.seenByReceiver,
  }, o.screenshots ?? []);
}

export function o3bUiFreshness(o) {
  const states = ['live', 'delayed', 'stale', 'disconnected', 'unavailable'];
  const ok = states.includes(o.state) && o.state === 'live';
  return v('O3b-ui-freshness', ok, 'the workspace freshness badge reads `live` on a healthy system', { state: o.state, age: o.age });
}
