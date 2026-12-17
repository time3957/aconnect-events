const { test } = require('node:test');
const assert = require('node:assert/strict');
const { db } = require('../backend/src/db/database');
const { socketService } = require('../backend/src/services/socketService');
const { handlePublicRoutes } = require('../backend/src/routes/publicRoutes');

const loy = { id: 'fest_loy_krathong_v1', activeEventId: 'loykrathong', status: 'OPEN', settings: {} };
const other = { id: 'fest_other', status: 'OPEN', settings: {} };
const guestId = 'gst_same_guest_fixture';
const wish = { guestId, type: 'KRATHONG', moderationStatus: 'APPROVED', visibility: 'PUBLIC', lookupCode: 'a'.repeat(32) };
const rows = {
  festivals: [other, loy],
  releases: [
    { ...wish, id: 'foreign', festivalId: other.id, idempotencyKey: 'same' },
    { ...wish, id: 'legacy', type: 'LANTERN', lookupCode: 'b'.repeat(32) },
    { ...wish, id: 'local', festivalId: loy.id, guestId: 'someone_else', lookupCode: 'c'.repeat(32) },
  ],
  templates: [
    { id: 'other', festivalId: other.id, isActive: true, type: 'KRATHONG' },
    { id: 'legacy', isActive: true, type: 'KRATHONG' },
  ],
  avatars: [{ id: 'other_photo', festivalId: other.id, guestId }],
  reactions: [], reports: [],
};

// Exercise the real DocumentStore read methods against in-memory rows only.
function matches(row, filter) {
  return Object.entries(filter).every(([key, value]) => {
    if (key === '$or') return value.some((part) => matches(row, part));
    const field = key === '_id' ? row.id : row[key];
    if (value && typeof value === 'object') {
      if ('$ne' in value) return field !== value.$ne;
      if ('$exists' in value) return Object.hasOwn(row, key) === value.$exists;
      throw new Error('Unsupported fixture predicate ' + JSON.stringify(value));
    }
    return value === null ? field == null : field === value;
  });
}
db.collection = (name) => ({
  findOne: async (filter) => rows[name].find((row) => matches(row, filter)) || null,
  find: (filter) => ({ sort() { return this; }, toArray: async () => rows[name].filter((row) => matches(row, filter)) }),
});
socketService.touchGuestPresence = () => {};
socketService.buildStatsPayload = async () => ({});
socketService.broadcastStats = async () => {};
socketService.emit = () => {};
const submitted = [];
db.createRelease = async (doc) => { submitted.push(doc); return { doc, deduplicated: false }; };
const payload = { type: 'KRATHONG', templateId: 'legacy', wishText: 'Hello', idempotencyKey: 'same' };
function request(path, method = 'GET', body = {}) {
  return handlePublicRoutes({ guestId, headers: { 'content-type': 'application/json' }, method }, {}, path,
    new URLSearchParams(), (_, status, data) => ({ status, data }), null, async () => body);
}

test('same guest sees only Loy wishes, quota and templates including legacy data', async () => {
  const festival = (await request('/api/festival')).data;
  assert.equal(festival.festival.id, loy.id);
  assert.equal(festival.guestSession.canReleaseKrathong, true);
  assert.equal(festival.guestSession.canReleaseLantern, false);
  assert.deepEqual((await request('/api/me/releases')).data.releases.map((r) => r.id), ['legacy']);
  assert.deepEqual((await request('/api/templates')).data.templates.map((t) => t.id), ['legacy']);
});

test('foreign direct ID, lookup, own delete, reaction and report are absent', async () => {
  for (const [path, method, body] of [
    ['/api/releases/foreign'], ['/api/releases/lookup', 'POST', { code: wish.lookupCode }],
    ['/api/me/releases/foreign', 'DELETE'], ['/api/releases/foreign/reactions', 'POST'],
    ['/api/releases/foreign/report', 'POST'], ['/api/avatars/foreign/128'],
    ['/api/my-avatar-preview/other_photo/128'],
  ]) assert.equal((await request(path, method, body)).status, 404, path);
  assert.equal((await request('/api/releases/lookup', 'POST', { code: 'c'.repeat(32) })).status, 200);
  assert.equal((await request('/api/me/releases/local', 'DELETE', { code: 'c'.repeat(32) })).status, 403);
});

test('foreign template and avatar rejected, foreign key and quota do not block local submission', async () => {
  assert.equal((await request('/api/releases', 'POST', { ...payload, templateId: 'other' })).status, 400);
  assert.equal((await request('/api/releases', 'POST', { ...payload, avatarConsent: true, avatarAssetId: 'other_photo' })).status, 400);
  assert.equal((await request('/api/releases', 'POST', payload)).status, 201);
  assert.deepEqual(submitted.map((r) => r.festivalId), [loy.id]);
});

test('stale expected event is rejected for each write before persistence', async () => {
  for (const [path, method] of [
    ['/api/releases', 'POST'], ['/api/uploads/avatar', 'POST'], ['/api/me/releases/legacy', 'DELETE'],
    ['/api/releases/local/reactions', 'POST'], ['/api/releases/local/report', 'POST'],
  ]) {
    const result = await request(path, method, { ...payload, expectedEventId: 'xmas-2027' });
    assert.equal(result.status, 409, path);
    assert.equal(result.data.code, 'EVENT_MODULE_INACTIVE');
  }
});

test('active event changing during quota read prevents submit', async () => {
  const before = submitted.length;
  const read = db.findByGuestId.bind(db);
  db.findByGuestId = async (...args) => {
    const result = await read(...args);
    loy.activeEventId = 'xmas-2027';
    return result;
  };
  try {
    const result = await request('/api/releases', 'POST', payload);
    assert.equal(result.status, 409);
    assert.equal(result.data.code, 'EVENT_MODULE_INACTIVE');
    assert.equal(submitted.length, before);
  } finally {
    loy.activeEventId = 'loykrathong';
    db.findByGuestId = read;
  }
});

test('owner delete, reaction and report carry the resolved festival to persistence and broadcast', async (t) => {
  const calls = [];
  t.mock.method(db, 'deleteRelease', async (...args) => { calls.push(['delete', ...args]); return true; });
  t.mock.method(db, 'addReaction', async (...args) => {
    calls.push(['react', ...args]);
    return { release: { heartCount: 1 } };
  });
  t.mock.method(db, 'addReport', async (doc, festivalId) => {
    calls.push(['report', doc.releaseId, doc.reporterGuestId, doc.festivalId, festivalId]);
    return {};
  });
  t.mock.method(socketService, 'emit', (event, data, festivalId) => calls.push([event, festivalId]));
  assert.equal((await request('/api/releases/local/reactions', 'POST')).status, 201);
  assert.equal((await request('/api/releases/local/report', 'POST')).status, 201);
  assert.equal((await request('/api/me/releases/legacy', 'DELETE')).status, 200);
  assert.deepEqual(calls, [
    ['react', 'local', guestId, loy.id], ['festival:release:reacted', loy.id],
    ['report', 'local', guestId, loy.id, loy.id],
    ['delete', 'legacy', loy.id, guestId], ['festival:release:moderated', loy.id],
  ]);
});

test('retry in the same festival returns original wish even after quota is reached', async () => {
  const saved = { ...wish, id: 'mine', festivalId: loy.id, lookupCode: 'e'.repeat(32), idempotencyKey: 'same' };
  rows.releases.push(saved);
  try {
    const result = await request('/api/releases', 'POST', payload);
    assert.equal(result.status, 200);
    assert.equal(result.data.deduplicated, true);
    assert.equal(result.data.release.id, saved.id);
  } finally {
    rows.releases.pop();
  }
});

test('poll discards replay collected before a switch during stats calculation', async t => {
  t.mock.method(socketService, 'getEventsSince', () => ({festivalId:loy.id, events:[{event:'old'}]}));
  t.mock.method(socketService, 'buildStatsPayload', async () => {
    socketService.generation++;
    return {};
  });
  const response = await request('/api/realtime/poll');
  assert.equal(response.status,409);
  assert.equal(response.data.events,undefined);
});
