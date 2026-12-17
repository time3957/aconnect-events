const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const { db } = require('../backend/src/db/database');
const { socketService } = require('../backend/src/services/socketService');
const { handlePublicRoutes } = require('../backend/src/routes/publicRoutes');

const festival = { id: 'fest_loy_krathong_v1', activeEventId: 'xmas-2027', title: 'Loy settings must not leak', status: 'CLOSED', settings: {} };
const original = {
  findById: db.findById,
  findAll: db.findAll,
  touchGuestPresence: socketService.touchGuestPresence,
  buildStatsPayload: socketService.buildStatsPayload,
};
let touched = 0;
db.findById = async (name, id) => name === 'festivals' && id === festival.id ? structuredClone(festival) : null;
db.findAll = async (name) => name === 'festivals' ? [structuredClone(festival)] : [];
socketService.touchGuestPresence = () => { touched += 1; };
socketService.buildStatsPayload = async () => { throw new Error('resolver must not load Festival stats'); };

async function call(pathname) {
  const response = new PassThrough();
  const chunks = [];
  response.writeHead = (status, headers = {}) => { response.statusCode = status; response.headers = headers; };
  response.on('data', (chunk) => chunks.push(chunk));
  const finished = new Promise((resolve) => response.on('end', resolve));
  const handled = await handlePublicRoutes(
    { method: 'GET', guestId: 'gst_active_event_public_1234', headers: {} },
    response,
    pathname,
    new URLSearchParams(),
    (res, status, payload) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(payload)); },
    async () => Buffer.alloc(0),
    async () => ({}),
  );
  assert.notEqual(handled, null, `route ${pathname} must be handled`);
  await finished;
  return { status: response.statusCode, headers: response.headers, body: JSON.parse(Buffer.concat(chunks).toString()) };
}

async function run() {
  const active = await call('/api/events/active');
  assert.equal(active.status, 200);
  assert.equal(active.body.activeEventId, 'xmas-2027');
  assert.equal(active.headers['Cache-Control'], 'no-store');
  assert.equal('festival' in active.body, false, 'resolver must not expose unrelated Festival settings');
  assert.equal(touched, 0, 'resolver is not a Festival visitor subscription');

  const inactiveModule = await call('/api/festival');
  assert.equal(inactiveModule.status, 409);
  assert.equal(inactiveModule.body.code, 'EVENT_MODULE_INACTIVE');
  assert.equal(touched, 0, 'Xmas must not start Loy visitor presence');
  console.log('PASS Active Event resolver is cache-free and does not load or expose inactive Loy data');
}

run().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  db.findById = original.findById;
  db.findAll = original.findAll;
  socketService.touchGuestPresence = original.touchGuestPresence;
  socketService.buildStatsPayload = original.buildStatsPayload;
});
