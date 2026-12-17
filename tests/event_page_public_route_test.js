const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const { db } = require('../backend/src/db/database');
const { socketService } = require('../backend/src/services/socketService');
const { handlePublicRoutes } = require('../backend/src/routes/publicRoutes');

const festival = {
  id: 'fest_loy_krathong_v1',
  title: 'Loy Krathong Online',
  status: 'OPEN',
  settings: { requireEventCode: false, maxReleasesPerTypePerGuest: 1 },
  activeEventId: 'xmas-2027',
  selectedLandingPage: 'xmas',
};
const original = {
  findById: db.findById,
  findAll: db.findAll,
  findByGuestId: db.findByGuestId,
  touchGuestPresence: socketService.touchGuestPresence,
  buildStatsPayload: socketService.buildStatsPayload,
};
db.findById = async (name, id) => name === 'festivals' && id === festival.id ? structuredClone(festival) : null;
db.findAll = async (name) => name === 'festivals' ? [festival] : [];
db.findByGuestId = async () => [];
socketService.touchGuestPresence = () => {};
socketService.buildStatsPayload = async () => ({});

async function getFestival() {
  const response = new PassThrough();
  const chunks = [];
  response.writeHead = (status, headers) => { response.statusCode = status; response.headers = headers; };
  response.on('data', (chunk) => chunks.push(chunk));
  const finished = new Promise((resolve) => response.on('end', resolve));
  const handled = await handlePublicRoutes(
    { method: 'GET', guestId: 'gst_event_page_public_1234', headers: {} },
    response,
    '/api/festival',
    new URLSearchParams(),
    (res, status, payload) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(payload)); },
    async () => Buffer.alloc(0),
    async () => ({}),
  );
  assert.notEqual(handled, null);
  await finished;
  return { status: response.statusCode, body: JSON.parse(Buffer.concat(chunks).toString()) };
}

getFestival().then(({ status, body }) => {
  assert.equal(status, 409);
  assert.equal(body.code, 'EVENT_MODULE_INACTIVE');
  assert.equal(body.activeEventId, 'xmas-2027');
  assert.equal('festival' in body, false);
  console.log('PASS public Loy Krathong API does not return inactive Festival data while Xmas is active');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  db.findById = original.findById;
  db.findAll = original.findAll;
  db.findByGuestId = original.findByGuestId;
  socketService.touchGuestPresence = original.touchGuestPresence;
  socketService.buildStatsPayload = original.buildStatsPayload;
});
