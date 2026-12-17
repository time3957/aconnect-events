const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const { db } = require('../backend/src/db/database');
const { socketService } = require('../backend/src/services/socketService');
const { handlePublicRoutes } = require('../backend/src/routes/publicRoutes');

const festival = { id: 'fest_loy_krathong_v1', activeEventId: 'loykrathong', status: 'OPEN', settings: { requireEventCode: false, maxReleasesPerTypePerGuest: 2, autoApproveAvatar: true } };
const templates = [
  { id: 'krathong_test', type: 'KRATHONG', isActive: true },
  { id: 'lantern_test', type: 'LANTERN', isActive: true },
];
const records = [];
const events = [];
let id = 0;
db.findById = async (name, id) => name === 'festivals' && id === festival.id ? festival : null;
db.findAll = async (name) => name === 'festivals' ? [festival] : name === 'templates' ? templates : [];
db.findByGuestId = async (guestId) => records.filter((record) => record.guestId === guestId);
db.createRelease = async (record) => { records.push(record); return { doc: record, deduplicated: false }; };
db.genId = () => `rel_employee_${++id}`;
db.hasReaction = async () => false;
socketService.broadcastStats = async () => {};
socketService.buildStatsPayload = async () => ({});
socketService.emit = (event, data) => events.push({ event, data });

async function release(guestId, body) {
  const response = new PassThrough();
  const chunks = [];
  response.on('data', (chunk) => chunks.push(chunk));
  const finished = new Promise((resolve) => response.on('end', resolve));
  response.writeHead = (status, headers) => { response.statusCode = status; response.headers = headers; };
  await handlePublicRoutes(
    { method: 'POST', guestId, headers: {} }, response, '/api/releases', new URLSearchParams(),
    (res, status, payload) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(payload)); },
    async () => Buffer.alloc(0), async () => body,
  );
  await finished;
  return { status: response.statusCode, json: JSON.parse(Buffer.concat(chunks).toString()) };
}

async function run() {
  const a = await release('gst_employee_guest_123456', {
    type: 'KRATHONG', templateId: 'krathong_test', nickname: 'Public participant', employeeId: '0012345',
    wishText: 'Wish A', visibility: 'PUBLIC', idempotencyKey: 'employee_test_a',
  });
  assert.equal(a.status, 201);
  assert.equal(records[0].employeeId, '0012345');
  assert.equal(a.json.release.employeeId, undefined, 'owner release response remains allowlisted');
  assert.equal(events[0].data.release.employeeId, undefined, 'realtime public projection excludes Employee ID');

  const b = await release('gst_employee_guest_123456', {
    type: 'LANTERN', templateId: 'lantern_test', nickname: 'Lantern participant', employeeId: '',
    wishText: 'Wish B', visibility: 'PUBLIC', idempotencyKey: 'employee_test_b',
  });
  assert.equal(b.status, 201);
  assert.equal(Object.hasOwn(records[1], 'employeeId'), false, 'empty Employee ID is not stored');
  assert.equal(b.json.release.employeeId, undefined);

  const beforeXmas = structuredClone(records);
  festival.activeEventId = 'xmas-2027';
  const xmas = await release('gst_employee_guest_123456', {
    type: 'KRATHONG', templateId: 'krathong_test', nickname: 'No Xmas release',
    wishText: 'No release on the placeholder page', visibility: 'PUBLIC', idempotencyKey: 'employee_test_xmas',
  });
  assert.equal(xmas.status, 409, 'the placeholder page does not accept real festival releases');
  assert.deepEqual(records, beforeXmas, 'switching to the placeholder leaves existing Loy Krathong data unchanged');

  festival.activeEventId = 'loykrathong';
  const backToLoy = await release('gst_employee_guest_123456', {
    type: 'KRATHONG', templateId: 'krathong_test', nickname: 'Back to Loy',
    wishText: 'Loy Krathong is still available', visibility: 'PUBLIC', idempotencyKey: 'employee_test_back_to_loy',
  });
  assert.equal(backToLoy.status, 201, 'switching back restores the existing Loy Krathong release flow');
  console.log('PASS release privacy and Loy Krathong ↔ Xmas page switching');
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
