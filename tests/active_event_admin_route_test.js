const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { db } = require('../backend/src/db/database');
const config = require('../backend/src/config');
const { signValue } = require('../backend/src/middleware/auth');
const { socketService } = require('../backend/src/services/socketService');
const { handleAdminRoutes } = require('../backend/src/routes/adminRoutes');

config.adminTokenSecret = 'active-event-admin-route-test-secret-with-enough-entropy';
const admin = { id: 'admin_active_event_test', username: 'event-admin', role: 'ADMIN' };
const jti = Buffer.alloc(32, 10).toString('base64url');
const expiresAt = Date.now() + 60_000;
const sessionId = crypto.createHash('sha256').update(jti).digest('hex');
const tokenPayload = Buffer.from(JSON.stringify({ sub: admin.id, username: admin.username, role: admin.role, exp: expiresAt, jti })).toString('base64url');
const cookie = `lk_admin_token=${encodeURIComponent(signValue(tokenPayload, config.adminTokenSecret))}`;
let festival = {
  id: 'fest_loy_krathong_v1',
  activeEventId: 'loykrathong',
  selectedLandingPage: 'xmas',
  status: 'CLOSED',
  settings: { requireEventCode: true, maxReleasesPerTypePerGuest: 7 },
};
const emitted = [];
const original = { findById: db.findById, findAll: db.findAll, update: db.update, insert: db.insert, emit: socketService.emit };

db.findById = async (name, id) => {
  if (name === 'admin_sessions' && id === sessionId) return { adminId: admin.id, expiresAt, revokedAt: null };
  if (name === 'admins' && id === admin.id) return admin;
  if (name === 'festivals' && id === festival.id) return structuredClone(festival);
  return null;
};
db.findAll = async (name) => name === 'festivals' ? [structuredClone(festival)] : [];
db.update = async (name, id, patch) => {
  assert.equal(name, 'festivals');
  assert.equal(id, festival.id);
  festival = { ...festival, ...structuredClone(patch) };
  return structuredClone(festival);
};
db.insert = async (name, record) => ({ doc: { id: `${name}_fixture`, ...record } });
socketService.emit = (event, data) => emitted.push({ event, data });

async function call(method, body = {}, authenticated = true) {
  const response = { statusCode: 0, writeHead(status, headers) { this.statusCode = status; this.headers = headers; }, end(value) { this.body = value ? JSON.parse(value) : null; } };
  await handleAdminRoutes(
    { method, headers: authenticated ? { cookie } : {}, guestId: 'gst_active_event_admin_1234' },
    response,
    '/api/admin/global-settings',
    new URLSearchParams(),
    (res, status, payload) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(payload)); },
    async () => body,
  );
  return response;
}

async function run() {
  let response = await call('GET');
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.activeEventId, 'loykrathong');

  response = await call('PATCH', { activeEventId: 'xmas-2027' });
  assert.equal(response.statusCode, 200);
  assert.equal(festival.activeEventId, 'xmas-2027');
  assert.equal(festival.selectedLandingPage, 'xmas', 'migration source is preserved');
  assert.equal(festival.status, 'CLOSED', 'publication switch does not change operational status');
  assert.deepEqual(festival.settings, { requireEventCode: true, maxReleasesPerTypePerGuest: 7 });
  assert.equal(emitted.at(-1).event, 'platform:active-event:updated');

  response = await call('PATCH', { activeEventId: 'unsupported' });
  assert.equal(response.statusCode, 400);
  assert.equal(festival.activeEventId, 'xmas-2027');

  festival.activeEventId = 'corrupt-value';
  response = await call('GET');
  assert.equal(response.statusCode, 200, 'Admin can load choices even if persisted active value needs repair');
  assert.equal(response.body.activeEventId, null);
  assert.equal(response.body.events.length, 2);
  response = await call('PATCH', { activeEventId: 'loykrathong' });
  assert.equal(response.statusCode, 200);
  assert.equal(festival.activeEventId, 'loykrathong');

  response = await call('PATCH', { activeEventId: 'loykrathong' }, false);
  assert.equal(response.statusCode, 401);
  assert.equal(festival.activeEventId, 'loykrathong');
  console.log('PASS Admin Global Event API persists independently and preserves Festival settings/status');
}

run().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  db.findById = original.findById;
  db.findAll = original.findAll;
  db.update = original.update;
  db.insert = original.insert;
  socketService.emit = original.emit;
});
