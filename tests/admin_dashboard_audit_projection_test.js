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
const festival = { id: 'fest_loy_krathong_v1', activeEventId: 'xmas-2027', selectedLandingPage: 'xmas', status: 'CLOSED', settings: {} };
const auditLogs = [
  { id: 'dashboard-release-log', action: 'MODERATE_RELEASE', targetType: 'release', targetId: 'verified-release', createdAt: '2026-12-03T12:00:00.000Z' },
  { id: 'dashboard-global-log', action: 'PUBLISH_EVENT', targetType: 'event_platform', targetId: 'loykrathong', scope: 'global', eventId: null, details: { previousActiveEventId: 'xmas-2027', activeEventId: 'loykrathong' }, createdAt: '2026-12-03T11:00:00.000Z' },
  { id: 'dashboard-unclassified-log', action: 'UNKNOWN_ACTION', targetType: 'misc', targetId: 'unknown-target', createdAt: '2026-12-03T10:00:00.000Z' },
];
const original = {
  findById: db.findById,
  findAll: db.findAll,
  buildStatsPayload: socketService.buildStatsPayload,
};

db.findById = async (name, id) => {
  if (name === 'admin_sessions' && id === sessionId) return { adminId: admin.id, expiresAt, revokedAt: null };
  if (name === 'festivals' && id === festival.id) return festival;
  if (name === 'admins' && id === admin.id) return admin;
  if (name === 'releases' && id === 'verified-release') return { id, festivalId: festival.id };
  return null;
};
db.findAll = async (name) => {
  if (name === 'festivals') return [festival];
  if (name === 'audit_logs') return auditLogs;
  return [];
};
socketService.buildStatsPayload = async () => ({
  krathongCount: 0,
  lanternCount: 0,
  totalReleases: 0,
  onlineViewers: 0,
  totalHearts: 0,
  pendingModerationCount: 0,
  openReportsCount: 0,
});

async function run() {
  const response = {
    statusCode: 0,
    writeHead(status) { this.statusCode = status; },
    end(value) { this.body = value ? JSON.parse(value) : null; },
  };
  await handleAdminRoutes(
    { method: 'GET', headers: { cookie }, guestId: 'gst_dashboard_audit_test' },
    response,
    '/api/admin/dashboard',
    new URLSearchParams(),
    (res, status, body) => { res.writeHead(status); res.end(JSON.stringify(body)); },
    async () => ({}),
  );

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.auditLogs.map((log) => log.id), auditLogs.map((log) => log.id));
  assert.equal(response.body.auditLogs[0].eventScope, 'event');
  assert.equal(response.body.auditLogs[0].eventId, 'loykrathong');
  assert.equal(response.body.auditLogs[1].eventScope, 'global');
  assert.deepEqual(response.body.auditLogs[1].details, { previousActiveEventId: 'xmas-2027', activeEventId: 'loykrathong' });
  assert.equal(response.body.auditLogs[2].eventScope, 'unclassified_legacy');
  console.log('PASS Admin Dashboard returns 200 and projects mixed Audit Log scopes');
}

run().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  db.findById = original.findById;
  db.findAll = original.findAll;
  socketService.buildStatsPayload = original.buildStatsPayload;
});
