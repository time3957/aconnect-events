const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

if (process.env.LK_MONGO_TEST_MODE !== 'loykrathong_db_prelaunch' || process.env.MONGO_DB_NAME !== 'loykrathong_db') {
  throw new Error('Explicit pre-launch opt-in for loykrathong_db is required.');
}

const runId = `run_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
process.env.NODE_ENV = 'test';
process.env.LK_TEST_RUN_ID = runId;
process.env.PORT = '0';
process.env.STORAGE_DIR = path.resolve(`storage/test-runs/${runId}/avatars`);
process.env.TEMP_DIR = path.resolve(`storage/test-runs/${runId}/temp`);
process.env.ADMIN_PASSWORD = '';
delete process.env.ADMIN_BOOT_KEY;

const safety = require('./mongo_test_safety');
const { createFestivalServer } = require('../backend/src/server');
const { db } = require('../backend/src/db/database');
const { hashSecret, shouldSeedPrimaryAdmin } = require('../backend/src/db/seed');
const { signValue } = require('../backend/src/middleware/auth');
const { RateLimiter } = require('../backend/src/middleware/rateLimiter');
const { validateMagicBytesBuffer } = require('../backend/src/services/imageService');

const root = path.resolve(`storage/test-runs/${runId}`);
const username = `phase3_${runId}`;
const password = `test-only-${runId}`;
let server;
let baseline;

function request(baseUrl, method, pathname, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const req = http.request(new URL(pathname, baseUrl), {
      method,
      headers: { ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}), ...headers },
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        let json;
        try { json = JSON.parse(Buffer.concat(chunks).toString()); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function cookie(res, prefix) {
  const line = (res.headers['set-cookie'] || []).find((value) => value.startsWith(`${prefix}=`));
  assert.ok(line, `${prefix} cookie must be set`);
  return line.split(';', 1)[0];
}

async function run() {
  assert.equal(shouldSeedPrimaryAdmin([{ testRunId: runId }], 'owner-provided-bootstrap'), true);
  assert.equal(shouldSeedPrimaryAdmin([{ id: 'admin_existing' }], 'owner-provided-bootstrap'), false);
  assert.equal(shouldSeedPrimaryAdmin([], ''), false);
  const before = await safety.preflight();
  fs.mkdirSync(path.join(root, 'avatars'), { recursive: true });
  await db.init();
  baseline = await safety.captureBaseline(db.database);
  server = await createFestivalServer();
  const passwordHash = hashSecret(password);
  await db.insert('admins', {
    id: `admin_${runId}`, testRunId: runId, username,
    passwordSalt: passwordHash.salt, passwordHash: passwordHash.hash, role: 'SUPER_ADMIN',
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const guestA = await request(baseUrl, 'GET', '/api/festival');
  const guestACookie = cookie(guestA, 'lk_guest_id');
  assert.match(guestA.headers['set-cookie'].find((x) => x.startsWith('lk_guest_id=')), /HttpOnly/);
  assert.equal(guestA.headers['x-guest-token'], undefined);
  assert.equal(guestA.json.guestSession.guestToken, undefined);
  const guestB = await request(baseUrl, 'GET', '/api/festival');
  const guestBCookie = cookie(guestB, 'lk_guest_id');

  const invalidRelease = await request(baseUrl, 'POST', '/api/releases', {
    headers: { Cookie: guestACookie },
    body: { type: 'KRATHONG', templateId: 'krathong_banana_classic', wishText: '<script>alert(1)</script>', visibility: 'PUBLIC' },
  });
  assert.equal(invalidRelease.status, 400, 'script HTML must not become release text');
  const privateAttempt = await request(baseUrl, 'POST', '/api/releases', {
    headers: { Cookie: guestACookie },
    body: {
      type: 'KRATHONG', templateId: 'krathong_banana_classic', nickname: 'Phase 3 private fixture',
      wishText: 'retained security fixture', visibility: 'PRIVATE', idempotencyKey: `${runId}_private`,
    },
  });
  assert.equal(privateAttempt.status, 400, 'new PRIVATE releases must be rejected');
  const guestAId = decodeURIComponent(guestACookie.split('=', 2)[1].split(';', 1)[0]).split('.').slice(0, -1).join('.');
  const festival = await db.findById('festivals', 'fest_loy_krathong_v1');
  const { doc: legacyPrivate } = await db.insert('releases', {
    id: `legacy_${runId}`, festivalId: festival.id, guestId: guestAId,
    type: 'KRATHONG', templateId: 'krathong_banana_classic', nickname: 'Phase 3 legacy private fixture',
    wishText: 'retained security fixture', visibility: 'PRIVATE', moderationStatus: 'APPROVED', heartCount: 0,
  });
  const releaseId = legacyPrivate.id;
  const stored = await db.findById('releases', releaseId);
  assert.equal(stored.testRunId, runId);
  assert.equal((await request(baseUrl, 'GET', `/api/releases/${releaseId}`, { headers: { Cookie: guestACookie } })).status, 200);
  assert.equal((await request(baseUrl, 'GET', `/api/releases/${releaseId}`, { headers: { Cookie: guestBCookie } })).status, 403);
  assert.equal((await request(baseUrl, 'GET', '/api/me/releases', { headers: { Cookie: guestBCookie } })).json.releases.length, 0);
  assert.equal((await request(baseUrl, 'POST', `/api/releases/${releaseId}/reactions`, { headers: { Cookie: guestBCookie } })).status, 403);
  assert.equal((await request(baseUrl, 'DELETE', `/api/me/releases/${releaseId}`, { headers: { Cookie: guestBCookie } })).status, 403);
  assert.ok(await db.findById('releases', releaseId), 'another guest must not delete a legacy private release');

  assert.equal((await request(baseUrl, 'PATCH', `/api/admin/releases/${releaseId}`, {
    headers: { Cookie: guestACookie }, body: { moderationStatus: 'HIDDEN' },
  })).status, 401);
  assert.equal((await db.findById('releases', releaseId)).moderationStatus, 'APPROVED');
  const login = await request(baseUrl, 'POST', '/api/admin/login', {
    headers: { Cookie: guestACookie }, body: { username, password },
  });
  assert.equal(login.status, 200);
  assert.equal(login.json.token, undefined);
  const adminCookie = cookie(login, 'lk_admin_token');
  assert.match(login.headers['set-cookie'].find((x) => x.startsWith('lk_admin_token=')), /HttpOnly/);
  assert.match(login.headers['set-cookie'].find((x) => x.startsWith('lk_admin_token=')), /SameSite=Lax/);
  assert.equal((await request(baseUrl, 'GET', '/api/admin/dashboard', { headers: { Cookie: adminCookie } })).status, 200);
  const originalFindById = db.findById;
  db.findById = async function (name, id) {
    if (name === 'admin_sessions') throw new Error('injected session database failure');
    return originalFindById.call(this, name, id);
  };
  try {
    assert.equal((await request(baseUrl, 'GET', '/api/admin/dashboard', { headers: { Cookie: adminCookie } })).status, 500);
    const failedLogout = await request(baseUrl, 'POST', '/api/admin/logout', { headers: { Cookie: adminCookie } });
    assert.equal(failedLogout.status, 500);
    assert.ok(!(failedLogout.headers['set-cookie'] || []).some((x) => x.startsWith('lk_admin_token=')));
  } finally {
    db.findById = originalFindById;
  }
  assert.equal((await request(baseUrl, 'GET', '/api/admin/dashboard', { headers: { Cookie: adminCookie } })).status, 200);
  const seqBeforeModeration = require('../backend/src/services/socketService').socketService.getEventsSince(0, festival.id).currentSeq;
  assert.equal((await request(baseUrl, 'PATCH', `/api/admin/releases/${releaseId}`, {
    headers: { Cookie: adminCookie }, body: { moderationStatus: 'HIDDEN' },
  })).status, 200);
  assert.equal((await db.findById('releases', releaseId)).moderationStatus, 'HIDDEN');
  assert.ok(await db.collection('audit_logs').findOne({ testRunId: runId, targetId: releaseId, action: 'MODERATE_RELEASE' }));
  const moderationEvents = require('../backend/src/services/socketService').socketService.getEventsSince(seqBeforeModeration, festival.id).events;
  assert.ok(!moderationEvents.some((item) => JSON.stringify(item).includes(releaseId)), 'Legacy private release IDs must not be broadcast');
  const logout = await request(baseUrl, 'POST', '/api/admin/logout', { headers: { Cookie: adminCookie } });
  assert.match(logout.headers['set-cookie'].find((x) => x.startsWith('lk_admin_token=')), /Max-Age=0/);
  assert.equal((await request(baseUrl, 'GET', '/api/admin/dashboard', { headers: { Cookie: guestACookie } })).status, 401);
  assert.equal((await request(baseUrl, 'GET', '/api/admin/dashboard', { headers: { Cookie: adminCookie } })).status, 401);

  const { adminTokenSecret } = require('../backend/src/config');
  const expiredPayload = Buffer.from(JSON.stringify({ sub: 'admin_primary', exp: Date.now() - 1 })).toString('base64url');
  const expiredCookie = `lk_admin_token=${encodeURIComponent(signValue(expiredPayload, adminTokenSecret))}`;
  assert.equal((await request(baseUrl, 'GET', '/api/admin/dashboard', { headers: { Cookie: expiredCookie } })).status, 401);

  const limiter = new RateLimiter();
  const req = (guestId) => ({ socket: { remoteAddress: '192.0.2.20' }, headers: {}, guestId });
  assert.equal(limiter.checkRequest(req('a'), 'probe', 'a', 1, 60000).allowed, true);
  assert.equal(limiter.checkRequest(req('b'), 'probe', 'b', 1, 60000).allowed, true);
  assert.equal(limiter.checkRequest(req('a'), 'probe', 'a', 1, 60000).allowed, false);
  limiter.reset();
  const pngHeader = Buffer.from('89504e470d0a1a0a0000000049444154', 'hex');
  assert.throws(() => validateMagicBytesBuffer(pngHeader, 'image/jpeg'), /MIME/);
  assert.equal((await request(baseUrl, 'POST', '/api/uploads/avatar', {
    headers: { Cookie: guestACookie },
    body: { imageBase64: `data:image/jpeg;base64,${pngHeader.toString('base64')}` },
  })).status, 400, 'upload endpoint must reject declared MIME that differs from file signature');
  const bombPath = path.join(root, 'oversized-pixel-fixture.png');
  execFileSync('python3', ['-c', [
    'import struct,sys,zlib',
    'w,h=3000,2000',
    'data=struct.pack(">2I5B",w,h,8,2,0,0,0)',
    'part=lambda kind,payload: struct.pack(">I",len(payload))+kind+payload+struct.pack(">I",zlib.crc32(kind+payload)&0xffffffff)',
    'open(sys.argv[1],"wb").write(b"\\x89PNG\\r\\n\\x1a\\n"+part(b"IHDR",data)+part(b"IDAT",b"")+part(b"IEND",b""))',
  ].join(';'), bombPath]);
  try {
    execFileSync('python3', [path.resolve('backend/scripts/image_processor.py'), JSON.stringify({ inputPath: bombPath, out128: path.join(root, 'bomb-128.webp'), out256: path.join(root, 'bomb-256.webp') })]);
    assert.fail('oversized pixel fixture should be rejected');
  } catch (error) {
    assert.match(String(error.stdout), /Invalid image dimensions/);
  }

  const badOrigin = await new Promise((resolve, reject) => {
    const socket = require('node:net').connect(Number(new URL(baseUrl).port), '127.0.0.1');
    let response = '';
    socket.setTimeout(3000);
    socket.on('connect', () => socket.write([
      'GET /ws HTTP/1.1', `Host: 127.0.0.1:${new URL(baseUrl).port}`, 'Upgrade: websocket',
      'Connection: Upgrade', 'Sec-WebSocket-Version: 13', 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
      'Origin: https://attacker.invalid', '', '',
    ].join('\r\n')));
    socket.on('data', (chunk) => { response += chunk.toString(); });
    socket.on('close', () => resolve(response));
    socket.on('error', reject);
    socket.on('timeout', () => socket.destroy());
  });
  assert.match(badOrigin, /^HTTP\/1\.1 403/);

  await db.close();
  await new Promise((resolve) => server.close(resolve));
  server = null;
  const after = await safety.postflight(baseline, before.indexes);
  const retained = Object.fromEntries(Object.entries(after.runCounts).map(([name, counts]) => [name, counts[runId] || 0]));
  assert.equal(retained.admins, 1);
  assert.equal(retained.releases, 1);
  assert.ok(retained.audit_logs >= 2);
  fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify({ testRunId: runId, database: 'loykrathong_db', result: 'passed', retainedRecords: retained, files: ['oversized-pixel-fixture.png'] }, null, 2));
  console.log(JSON.stringify({ status: 'PASSED', testRunId: runId, checks: 18, before: before.counts, after: after.counts, retained }));
}

run().catch(async (error) => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await db.close().catch(() => {});
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify({ testRunId: runId, database: 'loykrathong_db', result: 'failed', error: error.message }, null, 2));
  console.error(`Phase 3 security checks failed: ${error.stack || error.message}`);
  process.exitCode = 1;
});
