const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { db } = require('../backend/src/db/database');
const config = require('../backend/src/config');
const { signValue } = require('../backend/src/middleware/auth');
const { socketService } = require('../backend/src/services/socketService');
const { handleAdminRoutes } = require('../backend/src/routes/adminRoutes');

config.adminTokenSecret = 'admin-audit-event-context-test-secret-with-enough-entropy';
const admin = { id: 'admin_audit_context', username: 'audit-admin', role: 'ADMIN' };
const jti = Buffer.alloc(32, 41).toString('base64url');
const expiresAt = Date.now() + 60_000;
const sessionId = crypto.createHash('sha256').update(jti).digest('hex');
const tokenPayload = Buffer.from(JSON.stringify({ sub: admin.id, username: admin.username, role: admin.role, exp: expiresAt, jti })).toString('base64url');
const cookie = `lk_admin_token=${encodeURIComponent(signValue(tokenPayload, config.adminTokenSecret))}`;
let festival = { id: 'fest_loy_krathong_v1', activeEventId: 'loykrathong', selectedLandingPage: 'xmas', status: 'CLOSED', settings: { requireEventCode: false, maxReleasesPerTypePerGuest: 1 } };
const newLogs = [];
const legacyLogs = [
  { id: 'legacy-login', action: 'ADMIN_LOGIN', targetType: 'admin', targetId: 'old-admin', createdAt: '2026-11-20T12:00:00.000Z', adminUsername: 'old' },
  { id: 'legacy-logout', action: 'ADMIN_LOGOUT', targetType: 'admin', targetId: 'old-admin', createdAt: '2026-11-19T12:00:00.000Z' },
  { id: 'legacy-festival', action: 'UPDATE_SETTINGS', targetType: 'festival', targetId: 'fest_loy_krathong_v1', createdAt: '2026-11-18T12:00:00.000Z' },
  { id: 'legacy-release', action: 'MODERATE_RELEASE', targetType: 'release', targetId: 'verified-release', createdAt: '2026-11-17T12:00:00.000Z' },
  { id: 'legacy-template-no-owner', action: 'UPDATE_TEMPLATE', targetType: 'template', targetId: 'unknown-template', createdAt: '2026-11-16T12:00:00.000Z', details: { password: 'must-not-leak' } },
  { id: 'legacy-other', action: 'UNKNOWN_ACTION', targetType: 'misc', targetId: 'legacy-target', createdAt: '2026-11-15T12:00:00.000Z' },
  { id: 'legacy-template-owner', action: 'CREATE_TEMPLATE', targetType: 'template', targetId: 'owned-template', createdAt: '2026-11-14T12:00:00.000Z' },
];
const original = { findById: db.findById, findAll: db.findAll, update: db.update, insert: db.insert, emit: socketService.emit };

db.findAll = async (name) => name === 'festivals' ? [structuredClone(festival)] : name === 'audit_logs' ? [...structuredClone(legacyLogs), ...structuredClone(newLogs)] : [];
db.findById = async (name, id) => {
  if (name === 'admin_sessions' && id === sessionId) return { adminId: admin.id, expiresAt, revokedAt: null };
  if (name === 'admins' && id === admin.id) return admin;
  if (name === 'festivals' && id === festival.id) return structuredClone(festival);
  if (name === 'releases' && id === 'verified-release') return { id, festivalId: 'fest_loy_krathong_v1' };
  if (name === 'templates' && id === 'owned-template') return { id, festivalId: 'fest_loy_krathong_v1' };
  return null;
};
db.update = async (name, id, patch) => { assert.equal(name, 'festivals'); festival = { ...festival, ...structuredClone(patch) }; return structuredClone(festival); };
db.insert = async (name, doc) => {
  if (name === 'audit_logs') { const saved = { ...structuredClone(doc), id: `new-${newLogs.length + 1}`, createdAt: new Date().toISOString() }; newLogs.push(saved); return { doc: saved }; }
  if (name === 'templates') return { doc: { id: 'new-template', ...structuredClone(doc) } };
  throw new Error(`unexpected insert collection ${name}`);
};
socketService.emit = () => {};

async function call(method, pathname, body = {}, query = new URLSearchParams(), authenticated = true) {
  const response = { statusCode: 0, writeHead(status) { this.statusCode = status; }, end(value) { this.body = value ? JSON.parse(value) : null; } };
  await handleAdminRoutes({ method, headers: authenticated ? { cookie } : {}, guestId: 'gst_admin_audit_context' }, response, pathname, query,
    (res, status, payload) => { res.writeHead(status); res.end(JSON.stringify(payload)); }, async () => body);
  return response;
}

async function run() {
  let response = await call('PATCH', '/api/admin/global-settings', { activeEventId: 'xmas-2027' });
  assert.equal(response.statusCode, 200);
  const globalRecord = newLogs.find((log) => log.action === 'PUBLISH_EVENT');
  assert.equal(globalRecord.scope, 'global');
  assert.equal(globalRecord.eventId, null);
  assert.equal(globalRecord.adminId, admin.id);
  assert.equal(globalRecord.details.previousActiveEventId, 'loykrathong');
  assert.equal(globalRecord.details.activeEventId, 'xmas-2027');
  assert.ok(globalRecord.createdAt, 'inserted audit entry has a timestamp');

  response = await call('PATCH', '/api/admin/settings', { title: 'Updated Loy', settings: { maxReleasesPerTypePerGuest: 2 } });
  assert.equal(response.statusCode, 200);
  assert.equal(newLogs.at(-1).scope, 'festival');
  assert.equal(newLogs.at(-1).eventId, 'loykrathong');

  response = await call('POST', '/api/admin/templates', { type: 'KRATHONG', name: 'Audit Context Template' });
  assert.equal(response.statusCode, 201);
  assert.equal(newLogs.at(-1).action, 'CREATE_TEMPLATE');
  assert.equal(newLogs.at(-1).scope, 'festival');
  assert.equal(newLogs.at(-1).eventId, 'loykrathong');

  response = await call('GET', '/api/admin/audit-logs', {}, new URLSearchParams('scope=global'));
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.logs.map((log) => log.id), [globalRecord.id, 'legacy-login', 'legacy-logout']);
  assert.equal(response.body.logs[0].details.previousActiveEventId, 'loykrathong');

  response = await call('GET', '/api/admin/audit-logs', {}, new URLSearchParams('scope=event&eventId=loykrathong'));
  assert.equal(response.statusCode, 200);
  const loyIds = response.body.logs.map((log) => log.id);
  for (const id of ['legacy-festival', 'legacy-release', 'legacy-template-owner']) assert.ok(loyIds.includes(id), `verified legacy event evidence includes ${id}`);
  for (const id of ['legacy-template-no-owner', 'legacy-other']) assert.equal(loyIds.includes(id), false, `ambiguous legacy ${id} is not assigned to Loy`);

  response = await call('GET', '/api/admin/audit-logs', {}, new URLSearchParams('scope=unclassified'));
  assert.deepEqual(new Set(response.body.logs.map((log) => log.id)), new Set(['legacy-template-no-owner', 'legacy-other']));
  assert.equal(JSON.stringify(response.body).includes('must-not-leak'), false, 'sensitive legacy details are not projected');
  assert.equal(legacyLogs[4].details.password, 'must-not-leak', 'legacy rows remain unchanged');

  response = await call('GET', '/api/admin/audit-logs', {}, new URLSearchParams('scope=all&limit=2&offset=0'));
  assert.equal(response.body.logs.length, 2);
  assert.equal(response.body.total, legacyLogs.length + newLogs.length);
  assert.equal(response.body.limit, 2);
  assert.equal(response.body.offset, 0);
  response = await call('GET', '/api/admin/audit-logs', {}, new URLSearchParams('scope=event&eventId=unsupported'));
  assert.equal(response.statusCode, 400);
  response = await call('GET', '/api/admin/audit-logs', {}, new URLSearchParams('scope=secret'));
  assert.equal(response.statusCode, 400);
  response = await call('GET', '/api/admin/audit-logs', {}, new URLSearchParams('scope=event&eventId=xmas-2027'), false);
  assert.equal(response.statusCode, 401);
  console.log('PASS new audit context, global before/after, evidence-based legacy classification, safe projection, sorting, pagination, and Admin auth');
}

run().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  db.findById = original.findById; db.findAll = original.findAll; db.update = original.update; db.insert = original.insert; socketService.emit = original.emit;
});
