const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { db } = require('../backend/src/db/database');
const config = require('../backend/src/config');
const { signValue } = require('../backend/src/middleware/auth');
const { handleAdminRoutes } = require('../backend/src/routes/adminRoutes');

config.adminTokenSecret = 'unit-test-admin-report-secret-with-enough-entropy';
const admin = { id: 'admin_report_test', username: 'report-admin', role: 'ADMIN' };
const jti = Buffer.alloc(32, 11).toString('base64url');
const expiresAt = Date.now() + 60_000;
const sessionId = crypto.createHash('sha256').update(jti).digest('hex');
const tokenPayload = Buffer.from(JSON.stringify({ sub: admin.id, username: admin.username, role: admin.role, exp: expiresAt, jti })).toString('base64url');
const adminCookie = `lk_admin_token=${encodeURIComponent(signValue(tokenPayload, config.adminTokenSecret))}`;
const fixture = {
  id: 'rel_report_1', _id: 'rel_report_1', guestId: 'gst_secret_internal_123456',
  employeeId: '0012345', nickname: '=1+1', type: 'KRATHONG', templateId: 'krathong_fixture',
  visibility: 'PRIVATE', moderationStatus: 'APPROVED', avatarAssetId: 'avt_secret', avatarConsent: true,
  heartCount: 2, createdAt: '2026-11-06T01:00:00.000Z', wishText: 'must not export', lookupCode: 'must-not-export',
};
const festival = { id: 'fest_loy_krathong_v1', startAt: '2026-11-01T00:00:00.000Z', settings: {} };
let summaryFacet;
let findQuery;
let cursorConfig;
let activeRows = [fixture];

function fakeCursor(rows) {
  return {
    sort(value) { cursorConfig = { ...cursorConfig, sort: value }; return this; },
    skip(value) { cursorConfig = { ...cursorConfig, skip: value }; return this; },
    limit(value) { cursorConfig = { ...cursorConfig, limit: value }; return this; },
    batchSize() { return this; },
    async toArray() { return rows; },
    async *[Symbol.asyncIterator]() { yield* rows; },
  };
}

const templates = [
  { id: fixture.templateId, festivalId: 'fest_xmas_2027', name: 'Foreign template' },
  { id: 'legacy_template', name: 'Legacy template' },
];
db.findAll = async (name, predicate = () => true) => {
  if (name === 'festivals') return [festival];
  return name === 'templates' ? templates.filter(predicate) : [];
};
db.findById = async (name, id) => name === 'admin_sessions' && id === sessionId
  ? { adminId: admin.id, expiresAt, revokedAt: null }
  : name === 'festivals' && id === festival.id ? festival
  : name === 'admins' && id === admin.id ? admin : null;
db.collection = () => ({
  countDocuments: async (filter) => { if (filter.testRunId) return 1; return 1; },
  aggregate: () => ({ toArray: async () => [{
    totals: [{ totalSubmissions: 1, krathongSubmissions: 1, lanternSubmissions: 0, submissionsWithEmployeeId: 1, totalHearts: 2 }],
    distinctGuests: [{ count: 1 }], distinctEmployeeIds: [{ count: 1 }],
    byVisibility: [{ _id: 'PRIVATE', count: 1 }], byModerationStatus: [{ _id: 'APPROVED', count: 1 }],
    items: [fixture], total: [{ count: 1 }],
  }] }),
  find: (filter, options) => { findQuery = { filter, options }; return fakeCursor(activeRows); },
});

async function call(pathname, { cookie = adminCookie, query = '', method = 'GET', simulateBackpressure = false } = {}) {
  const events = new EventEmitter();
  let blocked = false;
  let wroteWhileBlocked = false;
  const res = Object.assign(events, {
    statusCode: 0, headers: {}, chunks: [], headersSent: false,
    writeHead(status, headers) { this.statusCode = status; this.headers = headers; this.headersSent = true; },
    write(chunk) {
      if (blocked) wroteWhileBlocked = true;
      this.chunks.push(Buffer.from(chunk));
      if (simulateBackpressure && this.chunks.length === 2) {
        blocked = true;
        setTimeout(() => { blocked = false; this.emit('drain'); }, 20);
        return false;
      }
      return true;
    },
    end(chunk) { if (chunk) this.write(chunk); this.ended = true; },
    destroy(error) { this.error = error; this.ended = true; },
  });
  activeRows = simulateBackpressure ? [fixture, { ...fixture, id: 'rel_report_2', _id: 'rel_report_2', employeeId: '002' }] : [fixture];
  const result = await handleAdminRoutes(
    { method, headers: { ...(cookie ? { cookie } : {}) }, guestId: 'gst_request_test' },
    res, pathname, new URLSearchParams(query), (response, status, body) => {
      response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(body)); return true;
    }, async () => ({}),
  );
  activeRows = [fixture];
  return { ...res, result, body: Buffer.concat(res.chunks).toString('utf8'), wroteWhileBlocked };
}

async function run() {
  const unauthorized = await call('/api/admin/participation/summary', { cookie: null });
  assert.equal(unauthorized.statusCode, 401);

  const summary = await call('/api/admin/participation/summary', { query: 'from=2026-11-06&to=2026-11-06' });
  assert.equal(summary.statusCode, 200);
  const data = JSON.parse(summary.body);
  assert.equal(data.summary.totalSubmissions, 1);
  assert.equal(data.summary.distinctGuests, 1);
  assert.equal(data.summary.distinctEmployeeIds, 1);
  assert.equal(data.summary.submissionsWithoutEmployeeId, 0);
  assert.equal(data.testMetadataAvailable, true);

  const submissions = await call('/api/admin/participation/submissions', { query: 'page=2&pageSize=10&type=KRATHONG' });
  assert.equal(submissions.statusCode, 200);
  assert.equal(findQuery.options.projection.wishText, undefined, 'wish text must not be fetched for reporting');
  assert.equal(cursorConfig.skip, 10);
  assert.equal(cursorConfig.limit, 10);
  const row = JSON.parse(submissions.body).submissions[0];
  assert.equal(row.templateName, fixture.templateId, 'foreign template name stays private');
  assert.equal(row.employeeId, '0012345');
  assert.match(row.guestReference, /^guest-[a-f0-9]{16}$/);
  assert.equal(row.guestId, undefined);
  assert.equal(row.lookupCode, undefined);
  assert.equal(row.avatarAssetId, undefined);
  assert.equal(row.wishText, undefined);

  const guestGroup = await call('/api/admin/participation/groups', { query: 'groupBy=guest&page=1&pageSize=25' });
  assert.equal(guestGroup.statusCode, 200);
  const employeeGroup = await call('/api/admin/participation/groups', { query: 'groupBy=employee' });
  assert.equal(employeeGroup.statusCode, 200);

  const csv = await call('/api/admin/participation/export/submissions.csv');
  assert.equal(csv.statusCode, 200);
  assert.ok(!csv.body.includes('Foreign template'));
  assert.deepEqual(findQuery.filter.$or, [
    { festivalId: 'fest_loy_krathong_v1' },
    { festivalId: { $exists: false }, eventId: { $exists: false } },
  ], 'CSV only accepts Loy releases and untagged legacy data');
  assert.match(csv.body, /^\uFEFF/);
  assert.match(csv.body, /"'0012345"/);
  assert.match(csv.body, /"'=1\+1"/);
  assert.ok(!csv.body.includes('gst_secret_internal_123456'));
  assert.ok(!csv.body.includes('must-not-export'));
  assert.ok(!csv.body.includes('must not export'));
  assert.ok(csv.headers['Content-Disposition'].includes('participation-submissions.csv'));
  const throttledCsv = await call('/api/admin/participation/export/submissions.csv', { simulateBackpressure: true });
  assert.equal(throttledCsv.wroteWhileBlocked, false, 'CSV must wait for HTTP drain before advancing the cursor');
  console.log('PASS Admin report authorization, server paging, grouping, allowlists and CSV export');
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
