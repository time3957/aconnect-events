const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { db } = require('../backend/src/db/database');
const config = require('../backend/src/config');
const { signValue } = require('../backend/src/middleware/auth');
const { socketService } = require('../backend/src/services/socketService');
const { handleAdminRoutes } = require('../backend/src/routes/adminRoutes');

config.adminTokenSecret = 'admin-dashboard-audit-projection-test-secret-with-entropy';
const admin = { id: 'admin_dashboard_audit_test', username: 'dashboard-test', role: 'ADMIN' };
const jti = Buffer.alloc(32, 53).toString('base64url');
const expiresAt = Date.now() + 60_000;
const sessionId = crypto.createHash('sha256').update(jti).digest('hex');
const payload = Buffer.from(JSON.stringify({ sub: admin.id, username: admin.username, role: admin.role, exp: expiresAt, jti })).toString('base64url');
const cookie = `lk_admin_token=${encodeURIComponent(signValue(payload, config.adminTokenSecret))}`;
const test = require('node:test');
const loy = { id: 'fest_loy_krathong_v1', activeEventId: 'xmas-2027', status: 'CLOSED', settings: {} };
const other = { id: 'fest_xmas_2027', status: 'CLOSED', settings: {} };
const rows = [
  { id: 'foreign', festivalId: other.id, guestId: 'foreign', type: 'KRATHONG' },
  { id: 'local', festivalId: loy.id, guestId: 'local', type: 'KRATHONG' },
  { id: 'legacy', guestId: 'legacy', type: 'KRATHONG' },
];
const fixtures = {
  festivals: [other, loy], templates: rows, reports: rows, releases: rows,
  audit_logs: [
    { id: 'foreign-log', scope: 'festival', eventId: 'xmas-2027' },
    { id: 'foreign-legacy-log', targetType: 'release', targetId: 'foreign' },
  ],
};
const writes = [];
db.findById = async (name, id, festivalId) => {
  if (name === 'admin_sessions' && id === sessionId) return { adminId: admin.id, expiresAt, revokedAt: null };
  if (name === 'admins' && id === admin.id) return admin;
  return fixtures[name]?.find(row => row.id === id && (!festivalId || row.festivalId === festivalId));
};
db.findAll = async (name, predicate = () => true) => fixtures[name].filter(predicate);
db.insert = async (name, doc) => { writes.push({ name, doc }); return { doc }; };
db.update = async (name, id, patch) => { writes.push({ name, patch }); return { ...loy, ...patch }; };
db.updateRelease = async (id, patch) => { writes.push({ id, patch }); return { id, ...patch }; };
socketService.buildStatsPayload = async () => ({});
socketService.emit = (name, data, festivalId) => writes.push({ name, festivalId });

async function call(path, method = 'GET', body = {}, headers = {}) {
  const req = { method, headers: { cookie, 'x-management-event-id': 'loykrathong', ...headers } };
  return handleAdminRoutes(req, {}, '/api/admin/' + path, new URLSearchParams(),
    (_, status, payload) => ({ status, ...payload }), async () => body);
}

test('management is independent of publication and festival ordering', async () => {
  assert.equal((await call('settings')).festival.id, loy.id);
  assert.deepEqual((await call('templates')).templates.map(t => t.id), ['local', 'legacy']);
  assert.equal((await call('releases')).total, 2);
  const dashboard = await call('dashboard');
  assert.equal(dashboard.dashboard.uniqueParticipants, 2);
  assert.equal(dashboard.reports.length, 2);
  assert.deepEqual(dashboard.auditLogs, []);
});

test('foreign IDs, mismatched mutation and placeholder cannot write or audit', async () => {
  writes.length = 0;
  assert.equal((await call('templates/foreign', 'PATCH')).status, 404);
  assert.equal((await call('releases/foreign', 'PATCH')).status, 404);
  assert.equal((await call('settings', 'PATCH', { expectedEventId: 'xmas-2027' })).status, 409);
  assert.equal((await call('templates', 'POST', {}, { 'x-management-event-id': 'xmas-2027' })).status, 409);
  assert.deepEqual(writes, []);
});

test('settings cannot overwrite publication and new records carry management identity', async () => {
  writes.length = 0;
  assert.equal((await call('settings', 'PATCH', { title: 'updated' })).status, 200);
  assert.equal(Object.hasOwn(writes[0].patch, 'activeEventId'), false);
  assert.equal(writes[1].doc.eventId, 'loykrathong');
  assert.equal(writes[2].festivalId, loy.id);
  const result = await call('templates', 'POST', { name: 'new' });
  assert.equal(result.template.festivalId, loy.id);
  assert.equal(writes.at(-1).doc.eventId, 'loykrathong');
});
