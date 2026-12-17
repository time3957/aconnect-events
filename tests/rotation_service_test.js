const { afterEach, beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { db } = require('../backend/src/db/database');
const { RotationService } = require('../backend/src/services/rotationService');

const RECENT_MS = 15 * 60 * 1000;
const NOW = Date.parse('2026-11-06T12:00:00.000Z');
const festival = {
  id: 'fest_rotation_test',
  settings: { maxSceneObjectsDesktop: 32, maxSceneObjectsMobile: 16, myReleasePrioritySec: 90 },
};

let releases;
let originals;
let realDateNow;

function makeRelease(id, type, ageMs, options = {}) {
  const createdAt = new Date(NOW - ageMs).toISOString();
  return {
    id,
    festivalId: festival.id,
    guestId: options.guestId || `gst_other_${id}`,
    type,
    templateId: type === 'KRATHONG' ? 'krathong_banana_classic' : 'lantern_yipeng_classic',
    createdAt,
    updatedAt: createdAt,
    nickname: `แขก ${id}`,
    wishText: `คำอธิษฐาน ${id}`,
    visibility: options.visibility || 'PUBLIC',
    moderationStatus: options.moderationStatus || 'APPROVED',
    avatarAssetId: null,
    avatarConsent: false,
    defaultAvatarId: 'avatar_lotus',
    heartCount: 0,
    ...(options.extra || {}),
  };
}

function mixedPools(recentPerType = 20, olderPerType = 20) {
  const rows = [];
  for (let i = 0; i < recentPerType; i++) {
    rows.push(makeRelease(`rk_${i}`, 'KRATHONG', (i + 1) * 10_000));
    rows.push(makeRelease(`rl_${i}`, 'LANTERN', (i + 1) * 10_000 + 100));
  }
  for (let i = 0; i < olderPerType; i++) {
    rows.push(makeRelease(`ok_${i}`, 'KRATHONG', RECENT_MS + (i + 1) * 10_000));
    rows.push(makeRelease(`ol_${i}`, 'LANTERN', RECENT_MS + (i + 1) * 10_000 + 100));
  }
  return rows;
}

async function batch(service, guestId = 'gst_rotation_viewer_0001', limit = 10, extra = {}) {
  return service.getLiveBatch({ festivalId: festival.id, viewerGuestId: guestId, limit, ...extra });
}

beforeEach(() => {
  releases = [];
  originals = { findById: db.findById, findAll: db.findAll, hasReaction: db.hasReaction };
  realDateNow = Date.now;
  Date.now = () => NOW;
  db.findById = async (name, id) => (name === 'festivals' && id === festival.id ? festival : null);
  db.findAll = async (name, predicate) => (name === 'releases' ? releases.filter(predicate).slice() : []);
  db.hasReaction = async () => false;
});

afterEach(() => {
  db.findById = originals.findById;
  db.findAll = originals.findAll;
  db.hasReaction = originals.hasReaction;
  Date.now = realDateNow;
});

test('allocates approximately 60% recent and 40% older when both pools are sufficient', async () => {
  releases = mixedPools(30, 30);
  const result = await batch(new RotationService());
  const recent = result.items.filter((x) => NOW - Date.parse(x.createdAt) <= RECENT_MS);
  assert.equal(result.items.length, 10);
  assert.equal(recent.length, 6);
  assert.equal(result.items.length - recent.length, 4);
  assert.ok(recent.every((x) => x.priorityReason === 'NEW_FIRST'));
  assert.ok(result.items.filter((x) => NOW - Date.parse(x.createdAt) > RECENT_MS).every((x) => x.priorityReason === 'FAIR_ROTATION'));
});

test('fills from older releases when the recent pool is smaller than its reservation', async () => {
  releases = [makeRelease('recent-k', 'KRATHONG', 1_000), makeRelease('recent-l', 'LANTERN', 2_000), ...mixedPools(0, 20)];
  const result = await batch(new RotationService());
  assert.equal(result.items.length, 10);
  assert.equal(result.items.filter((x) => NOW - Date.parse(x.createdAt) <= RECENT_MS).length, 2);
});

test('fills from recent releases when the older pool is smaller than its reservation', async () => {
  releases = [...mixedPools(20, 0), makeRelease('older-k', 'KRATHONG', RECENT_MS + 1), makeRelease('older-l', 'LANTERN', RECENT_MS + 2)];
  const result = await batch(new RotationService());
  assert.equal(result.items.length, 10);
  assert.equal(result.items.filter((x) => NOW - Date.parse(x.createdAt) > RECENT_MS).length, 2);
});

test('never returns the same release more than once in a batch', async () => {
  releases = mixedPools(20, 20);
  const result = await batch(new RotationService(), 'gst_rotation_viewer_0001', 32);
  assert.equal(new Set(result.items.map((x) => x.id)).size, result.items.length);
});

test('avoids the immediately displayed IDs when each age pool has alternatives', async () => {
  releases = mixedPools(30, 30);
  const service = new RotationService();
  const first = await batch(service, 'gst_exclude_viewer_0001', 10);
  const next = await batch(service, 'gst_exclude_viewer_0001', 10, { excludeIds: first.items.map((x) => x.id) });
  const firstIds = new Set(first.items.map((x) => x.id));
  assert.equal(next.items.filter((x) => firstIds.has(x.id)).length, 0);
});

test('rotates through the recent pool across repeated requests', async () => {
  releases = mixedPools(18, 0);
  const service = new RotationService();
  const seen = new Set();
  for (let i = 0; i < 6; i++) for (const item of (await batch(service, 'gst_recent_fair_0001', 4)).items) seen.add(item.id);
  assert.ok(seen.size > 4);
});

test('continues returning older releases during sustained recent activity', async () => {
  releases = mixedPools(100, 40);
  const service = new RotationService();
  const olderSeen = new Set();
  for (let i = 0; i < 10; i++) {
    const result = await batch(service, 'gst_older_fair_0001', 10);
    for (const item of result.items) if (NOW - Date.parse(item.createdAt) > RECENT_MS) olderSeen.add(item.id);
  }
  assert.ok(olderSeen.size >= 20);
});

test('keeps Krathong and Lantern slots balanced when both pools have enough releases', async () => {
  releases = mixedPools(20, 20);
  const result = await batch(new RotationService(), 'gst_type_balance_0001', 10);
  assert.equal(result.items.filter((x) => x.type === 'KRATHONG').length, 5);
  assert.equal(result.items.filter((x) => x.type === 'LANTERN').length, 5);
});

test('respects the configured mobile scene cap', async () => {
  releases = mixedPools(20, 20);
  const result = await new RotationService().getLiveBatch({
    festivalId: festival.id,
    viewerGuestId: 'gst_mobile_viewer_0001',
    deviceType: 'mobile',
  });
  assert.equal(result.meta.maxSceneObjects, festival.settings.maxSceneObjectsMobile);
  assert.equal(result.items.length, festival.settings.maxSceneObjectsMobile);
});

test('keeps the owner release visible and marks the 90-second priority window', async () => {
  const own = makeRelease('own-recent', 'KRATHONG', 80_000, { guestId: 'gst_owner_00000001' });
  releases = [own, ...mixedPools(8, 8)];
  const result = await batch(new RotationService(), own.guestId, 10);
  const ownItem = result.items.find((x) => x.id === own.id);
  assert.ok(ownItem);
  assert.equal(ownItem.priorityReason, 'MY_RELEASE_PRIORITY');
  assert.equal(ownItem.myReleasePrioritySec, 90);
});

test('includes releases submitted near the owner release for two independent guests', async () => {
  const releaseA = makeRelease('nearby-a', 'KRATHONG', 40_000, { guestId: 'gst_nearby_guest_a' });
  const releaseB = makeRelease('nearby-b', 'LANTERN', 55_000, { guestId: 'gst_nearby_guest_b' });
  releases = [releaseA, releaseB, ...mixedPools(0, 20)];
  const service = new RotationService();
  const guestA = await batch(service, releaseA.guestId, 10);
  const guestB = await batch(service, releaseB.guestId, 10);
  assert.ok(guestA.items.some((x) => x.id === releaseB.id));
  assert.ok(guestB.items.some((x) => x.id === releaseA.id));
});

test('excludes other guests’ Private, Hidden, and Deleted releases while preserving allowed projections', async () => {
  const viewerId = 'gst_privacy_viewer_0001';
  releases = [
    makeRelease('private-other', 'KRATHONG', 1_000, { visibility: 'PRIVATE' }),
    makeRelease('private-owner', 'LANTERN', 1_500, { guestId: viewerId, visibility: 'PRIVATE' }),
    makeRelease('hidden-other', 'LANTERN', 2_000, { moderationStatus: 'HIDDEN' }),
    makeRelease('pending-other', 'KRATHONG', 2_500, { moderationStatus: 'PENDING' }),
    makeRelease('deleted-other', 'KRATHONG', 3_000, { moderationStatus: 'DELETED' }),
    makeRelease('anonymous-other', 'LANTERN', 4_000, { visibility: 'ANONYMOUS' }),
    makeRelease('avatar-only-other', 'KRATHONG', 5_000, { visibility: 'AVATAR_ONLY' }),
  ];
  const result = await batch(new RotationService(), viewerId, 10);
  const ids = new Set(result.items.map((x) => x.id));
  assert.equal(ids.has('private-other'), false);
  assert.equal(ids.has('private-owner'), true);
  assert.equal(ids.has('hidden-other'), false);
  assert.equal(ids.has('pending-other'), false);
  assert.equal(ids.has('deleted-other'), false);
  assert.equal(ids.has('anonymous-other'), true);
  assert.equal(ids.has('avatar-only-other'), true);
  assert.equal(Object.hasOwn(result.items.find((x) => x.id === 'anonymous-other'), 'guestId'), false);
});

test('reconnect-like repeated batches have unique IDs and do not mutate release statistics', async () => {
  releases = mixedPools(20, 20);
  const before = releases.map((r) => ({ id: r.id, heartCount: r.heartCount }));
  const service = new RotationService();
  for (let i = 0; i < 3; i++) {
    const result = await batch(service, 'gst_reconnect_viewer_0001', 10);
    assert.equal(new Set(result.items.map((x) => x.id)).size, result.items.length);
  }
  assert.deepEqual(releases.map((r) => ({ id: r.id, heartCount: r.heartCount })), before);
});
