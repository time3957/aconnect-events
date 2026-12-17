/** Focused lookup tests; all database mutations belong to this opted-in run. */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

if (process.env.LK_MONGO_TEST_MODE !== 'loykrathong_db_prelaunch' || process.env.MONGO_DB_NAME !== 'loykrathong_db') {
  throw new Error('Explicit pre-launch MongoDB opt-in required');
}
const runId = `run_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
process.env.NODE_ENV = 'test';
process.env.LK_TEST_RUN_ID = runId;
process.env.ADMIN_PASSWORD = '';
delete process.env.ADMIN_BOOT_KEY;
const root = path.resolve('storage/test-runs', runId);
process.env.STORAGE_DIR = path.join(root, 'avatars');
process.env.TEMP_DIR = path.join(root, 'temp');
const safety = require('./mongo_test_safety');
const { db } = require('../backend/src/db/database');
const { createFestivalServer } = require('../backend/src/server');
let server, baseline, before, base;
const checks = [];

function request(method, pathname, cookie, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const req = http.request(new URL(pathname, base), { method, headers: {
      ...(cookie ? { Cookie: cookie } : {}), ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
    } }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => { let json; try { json = JSON.parse(Buffer.concat(chunks).toString()); } catch (_) {} resolve({ status: res.statusCode, headers: res.headers, json }); });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function guestCookie(res) {
  const cookie = (res.headers['set-cookie'] || []).find((x) => x.startsWith('lk_guest_id='));
  assert.ok(cookie && cookie.includes('HttpOnly'));
  return cookie.split(';', 1)[0];
}

async function run() {
  before = await safety.preflight();
  fs.mkdirSync(root, { recursive: false, mode: 0o700 });
  await db.init();
  baseline = await safety.captureBaseline(db.database);
  server = await createFestivalServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  const a = guestCookie(await request('GET', '/api/festival'));
  const b = guestCookie(await request('GET', '/api/festival'));
  const publicBody = { type: 'KRATHONG', templateId: 'krathong_banana_classic', wishText: 'Lookup test ' + runId, visibility: 'PUBLIC', idempotencyKey: runId + '_public' };
  const first = await request('POST', '/api/releases', a, publicBody);
  assert.equal(first.status, 201);
  const original = first.json.release;
  assert.match(original.lookupCode, /^[a-f0-9]{32}$/);
  const retry = await request('POST', '/api/releases', a, publicBody);
  assert.equal(retry.status, 200);
  assert.equal(retry.json.release.id, original.id);
  assert.equal(retry.json.release.lookupCode, original.lookupCode);
  const found = await request('POST', '/api/releases/lookup', b, { code: original.lookupCode.toUpperCase() });
  assert.equal(found.status, 200);
  assert.equal(found.json.release.isMine, false);
  assert.equal(found.json.release.lookupCode, undefined);
  assert.equal(await request('DELETE', `/api/me/releases/${original.id}`, b).then((r) => r.status), 403);
  checks.push('unique lookup code, idempotency and non-owner lookup');

  const privateAttempt = await request('POST', '/api/releases', a, { type: 'LANTERN', templateId: 'lantern_yipeng_classic', wishText: 'Private ' + runId, visibility: 'PRIVATE', idempotencyKey: runId + '_private' });
  assert.equal(privateAttempt.status, 400);
  const secondary = await request('POST', '/api/releases', a, { type: 'LANTERN', templateId: 'lantern_yipeng_classic', wishText: 'Anonymous ' + runId, visibility: 'ANONYMOUS', idempotencyKey: runId + '_anonymous' });
  assert.equal(secondary.status, 201);
  assert.notEqual(secondary.json.release.lookupCode, original.lookupCode);
  const anonymousLookup = await request('POST', '/api/releases/lookup', b, { code: secondary.json.release.lookupCode });
  assert.equal(anonymousLookup.status, 200);
  assert.equal(anonymousLookup.json.release.isMine, false);
  assert.equal((await request('POST', '/api/releases/lookup', b, { code: 'not-valid' })).status, 404);
  checks.push('Private submissions rejected; anonymous lookup and invalid input');

  const index = (await db.collection('releases').listIndexes().toArray()).find((x) => x.name === 'release_lookup_code_unique');
  assert.ok(index && index.unique && index.partialFilterExpression.lookupCode.$type === 'string');
  const unchanged = await db.findById('releases', secondary.json.release.id);
  await assert.rejects(db.collection('releases').updateOne({ _id: unchanged.id, testRunId: runId }, { $set: { lookupCode: original.lookupCode } }), (error) => error.code === 11000);
  assert.equal((await db.findById('releases', unchanged.id)).lookupCode, unchanged.lookupCode);
  const removed = await db.collection('releases').updateOne({ _id: original.id, testRunId: runId }, { $unset: { lookupCode: '' } });
  assert.equal(removed.modifiedCount, 1);
  const results = await Promise.all(Array.from({ length: 5 }, () => request('GET', '/api/me/releases', a)));
  const codes = results.map((r) => r.json.releases.find((x) => x.id === original.id).lookupCode);
  assert.ok(codes.every((x) => /^[a-f0-9]{32}$/.test(x) && x === codes[0]));
  assert.notEqual(codes[0], unchanged.lookupCode);
  assert.equal((await request('POST', '/api/releases/lookup', b, { code: codes[0] })).status, 200);
  checks.push('partial unique index and concurrent owner-only legacy assignment');

  let limited = false;
  for (let i = 0; i < 35; i++) {
    if ((await request('POST', '/api/releases/lookup', b, { code: 'invalid' })).status === 429) { limited = true; break; }
  }
  assert.ok(limited, 'lookup must enforce rate limit');
  checks.push('lookup request rate limit');
}

run().then(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
  const after = await safety.postflight(baseline, before.indexes);
  const records = Object.fromEntries(Object.entries(after.runCounts).map(([name, runs]) => [name, runs[runId] || 0]));
  fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify({ testRunId: runId, database: 'loykrathong_db', result: 'PASSED', records }, null, 2));
  console.log(JSON.stringify({ status: 'PASSED', testRunId: runId, checks, records }));
}).catch(async (error) => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await db.close().catch(() => {});
  if (fs.existsSync(root)) fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify({ testRunId: runId, result: 'FAILED' }, null, 2));
  console.error(`Lookup test failed: ${error.stack || error.message}`);
  process.exitCode = 1;
});
