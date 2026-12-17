const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { db } = require('../backend/src/db/database');
const config = require('../backend/src/config');
const { signValue } = require('../backend/src/middleware/auth');
const { socketService } = require('../backend/src/services/socketService');
const { handleAdminRoutes } = require('../backend/src/routes/adminRoutes');

config.adminTokenSecret = 'event-page-admin-route-test-secret-with-enough-entropy';
const admin = { id: 'admin_event_page_test', username: 'event-admin', role: 'ADMIN' };
const jti = Buffer.alloc(32, 9).toString('base64url');
const expiresAt = Date.now() + 60_000;
const sessionId = crypto.createHash('sha256').update(jti).digest('hex');
const tokenPayload = Buffer.from(JSON.stringify({ sub: admin.id, username: admin.username, role: admin.role, exp: expiresAt, jti })).toString('base64url');
const cookie = `lk_admin_token=${encodeURIComponent(signValue(tokenPayload, config.adminTokenSecret))}`;
let festival = {
  id: 'fest_loy_krathong_v1', activeEventId: 'xmas-2027', selectedLandingPage: 'xmas',
  title: 'Loy Krathong Online', startAt: '2026-11-01T00:00:00.000Z', endAt: '2027-12-31T23:59:59.000Z',
  status: 'CLOSED', settings: { requireEventCode: false, maxReleasesPerTypePerGuest: 1 },
};
const emitted = [];
const originalMethods = { findAll: db.findAll, findById: db.findById, update: db.update, insert: db.insert, emit: socketService.emit };

db.findAll = async (name) => name === 'festivals' ? [structuredClone(festival)] : [];
db.findById = async (name, id) => {
  if (name === 'admin_sessions' && id === sessionId) return { adminId: admin.id, expiresAt, revokedAt: null };
  if (name === 'admins' && id === admin.id) return admin;
  if (name === 'festivals' && id === festival.id) return structuredClone(festival);
  return null;
};
db.update = async (name, id, patch) => {
  assert.equal(name, 'festivals'); assert.equal(id, festival.id);
  festival = { ...festival, ...structuredClone(patch) };
  return structuredClone(festival);
};
db.insert = async (name, record) => ({ doc: { id: `${name}_fixture`, ...record } });
socketService.emit = (event, data) => emitted.push({ event, data });

async function call(method, body = {}) {
  const response = { statusCode: 0, writeHead(status) { this.statusCode = status; }, end(value) { this.body = value ? JSON.parse(value) : null; } };
  await handleAdminRoutes(
    { method, headers: { cookie }, guestId: 'gst_event_page_test_1234' }, response, '/api/admin/settings',
    new URLSearchParams(), (res, status, payload) => { res.writeHead(status); res.end(JSON.stringify(payload)); }, async () => body,
  );
  return response;
}

async function run() {
  const settings = await call('GET');
  assert.equal(settings.statusCode, 200, 'Admin can access Loy management APIs while Xmas is published');
  assert.equal(settings.body.festival.status, 'CLOSED');
  assert.equal(Object.hasOwn(settings.body.festival, 'selectedLandingPage'), false, 'publication state belongs to Global Settings API');

  const updated = await call('PATCH', { title: 'Loy Krathong Admin Edit', settings: { maxReleasesPerTypePerGuest: 3 } });
  assert.equal(updated.statusCode, 200);
  assert.equal(festival.title, 'Loy Krathong Admin Edit');
  assert.equal(festival.activeEventId, 'xmas-2027');
  assert.equal(festival.selectedLandingPage, 'xmas', 'legacy migration source remains unchanged');
  assert.equal(festival.status, 'CLOSED', 'festival operational status remains unchanged');
  assert.equal(festival.settings.maxReleasesPerTypePerGuest, 3);
  assert.equal(emitted.some((event) => event.event === 'platform:active-event:updated'), false);

  const mixed = await call('PATCH', { settings: { selectedLandingPage: 'loykrathong' } });
  assert.equal(mixed.statusCode, 400, 'Festival settings cannot mutate global publication selection');
  assert.equal(festival.activeEventId, 'xmas-2027');
  assert.equal(festival.selectedLandingPage, 'xmas');
  console.log('PASS Admin Festival API remains available while Xmas is public and cannot change global selection');
}

run().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  db.findAll = originalMethods.findAll; db.findById = originalMethods.findById; db.update = originalMethods.update;
  db.insert = originalMethods.insert; socketService.emit = originalMethods.emit;
});
