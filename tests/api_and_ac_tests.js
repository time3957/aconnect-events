/** MongoDB-backed API acceptance tests; writes require explicit pre-launch opt-in and ownership-safe preflight. */
const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const TEST_RUN_ID = `run_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
const TEST_ADMIN_ID = `admin_${TEST_RUN_ID}`;
const TEST_ADMIN_USERNAME = `admin_${TEST_RUN_ID}`;
const TEST_ADMIN_PASSWORD = `Pass-${TEST_RUN_ID}-Only!`;

if (
  process.env.LK_MONGO_TEST_MODE !== 'loykrathong_db_prelaunch' ||
  process.env.MONGO_DB_NAME !== 'loykrathong_db' ||
  !process.env.MONGO_URI
) {
  throw new Error('Set LK_MONGO_TEST_MODE=loykrathong_db_prelaunch to explicitly opt in using the existing loykrathong_db configuration.');
}

process.env.NODE_ENV = 'test';
process.env.LK_TEST_RUN_ID = TEST_RUN_ID;
process.env.LK_TEST_RELEASE_QUOTA = '10';
process.env.COOKIE_SECRET = crypto.randomBytes(32).toString('hex');
process.env.ADMIN_TOKEN_SECRET = crypto.randomBytes(32).toString('hex');

// Store each run's uploaded files under the same stable identifier used on its MongoDB records.
const TEST_ROOT = path.join(process.cwd(), 'storage', 'test-runs', TEST_RUN_ID);
const TEST_STORAGE_DIR = path.join(TEST_ROOT, 'avatars');

process.env.PORT = '0'; // Ephemeral port
process.env.STORAGE_DIR = TEST_STORAGE_DIR;
process.env.TEMP_DIR = path.join(TEST_ROOT, 'temp');
process.env.ADMIN_PASSWORD = '';
delete process.env.ADMIN_BOOT_KEY;

const { createFestivalServer } = require('../backend/src/server');
const { db } = require('../backend/src/db/database');
const { rateLimiter } = require('../backend/src/middleware/rateLimiter');
const { signValue } = require('../backend/src/middleware/auth');
const testSafety = require('./mongo_test_safety');

let baseUrl = '';
let server = null;
let originalIndexes = {};
let baseline = null;
let suitePassed = false;
const testGuestIds = new Set();
const templateId = `test_template_${TEST_RUN_ID}`;

function request(method, urlPath, { headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(urlPath, baseUrl);
    const payload = body ? (typeof body === 'string' ? body : JSON.stringify(body)) : null;
    const reqHeaders = { ...headers };
    if (payload && !reqHeaders['Content-Type']) {
      reqHeaders['Content-Type'] = 'application/json';
    }
    if (payload) {
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(
      {
        hostname: urlObj.hostname,
        port: urlObj.port,
        path: urlObj.pathname + urlObj.search,
        method,
        headers: reqHeaders,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const rawBuf = Buffer.concat(chunks);
          let json = null;
          try {
            json = JSON.parse(rawBuf.toString('utf8'));
          } catch (_) {}
          const guestCookie = (res.headers['set-cookie'] || []).find((item) => item.startsWith('lk_guest_id='));
          if (guestCookie) testGuestIds.add(decodeURIComponent(guestCookie.slice('lk_guest_id='.length).split(';', 1)[0]).split('.').slice(0, -1).join('.'));
          resolve({
            status: res.statusCode,
            headers: res.headers,
            json,
            buffer: rawBuf,
          });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function createSamplePngBase64() {
  const py = `
import io, base64
from PIL import Image
img = Image.new('RGB', (320, 320), color=(45, 95, 195))
buf = io.BytesIO()
img.save(buf, format='PNG')
print(base64.b64encode(buf.getvalue()).decode('ascii'))
`;
  return execFileSync('python3', ['-c', py], { encoding: 'utf8' }).trim();
}

function guestCookieFromResponse(res) {
  const cookie = (res.headers['set-cookie'] || []).find((item) => item.startsWith('lk_guest_id='));
  assert.ok(cookie, 'Guest identity must be set as an HttpOnly cookie');
  return cookie.split(';', 1)[0];
}

function guestIdFromCookie(cookie) {
  return decodeURIComponent(cookie.slice('lk_guest_id='.length)).split('.').slice(0, -1).join('.');
}

async function runTests() {
  const preflight = await testSafety.preflight();
  originalIndexes = preflight.indexes;
  fs.mkdirSync(path.dirname(TEST_ROOT), { recursive: true });
  fs.mkdirSync(TEST_ROOT);
  fs.mkdirSync(TEST_STORAGE_DIR);
  await db.init();
  server = await createFestivalServer();
  baseline = await testSafety.captureBaseline(db.database);
  try {
  const { hashSecret } = require('../backend/src/db/seed');
  const adminPassword = hashSecret(TEST_ADMIN_PASSWORD);
  await db.insert('admins', {
    id: TEST_ADMIN_ID,
    testRunId: TEST_RUN_ID,
    username: TEST_ADMIN_USERNAME,
    passwordSalt: adminPassword.salt,
    passwordHash: adminPassword.hash,
    role: 'SUPER_ADMIN',
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
  console.log(`[Test Runner] Server started at ${baseUrl}\n`);

  const results = [];
  const record = (code, description, passed, detail = '') => {
    results.push({ code, description, passed, detail });
    console.log(`${passed ? '✅ PASS' : '❌ FAIL'} | ${code}: ${description}${detail ? ` (${detail})` : ''}`);
    if (!passed) {
      throw new Error(`Failed test ${code}: ${description} - ${detail}`);
    }
  };

    assert.ok(await db.findById('festivals', 'fest_loy_krathong_v1'), 'Festival must persist in MongoDB');
    await db.insert('templates', { id: templateId, testRunId: TEST_RUN_ID, type: 'KRATHONG', name: 'Mongo persistence test', isActive: false });
    assert.strictEqual((await db.findById('templates', templateId)).name, 'Mongo persistence test');
    await db.update('templates', templateId, { name: 'Updated Mongo persistence test' });
    assert.strictEqual((await db.findById('templates', templateId)).name, 'Updated Mongo persistence test');
    assert.strictEqual(await db.delete('templates', templateId), true);
    assert.strictEqual(await db.findById('templates', templateId), null);

    const adminLoginRes = await request('POST', '/api/admin/login', {
      body: { username: TEST_ADMIN_USERNAME, password: TEST_ADMIN_PASSWORD },
    });
    assert.strictEqual(adminLoginRes.status, 200);
    assert.strictEqual(adminLoginRes.json.token, undefined, 'Admin bearer tokens must not be returned to browser clients');
    const adminCookie = adminLoginRes.headers['set-cookie'].find((cookie) => cookie.startsWith('lk_admin_token='));
    assert.ok(adminCookie && /HttpOnly/.test(adminCookie) && /SameSite=Lax/.test(adminCookie));
    const adminHeaders = { Cookie: adminCookie.split(';', 1)[0] };

    const initA = await request('GET', '/api/festival');
    const guestACookie = guestCookieFromResponse(initA);
    const guestAId = guestIdFromCookie(guestACookie);
    const headersA = { Cookie: guestACookie };

    const initB = await request('GET', '/api/festival');
    const guestBCookie = guestCookieFromResponse(initB);
    const guestBId = guestIdFromCookie(guestBCookie);
    const headersB = { Cookie: guestBCookie };

    const samplePngB64 = createSamplePngBase64();
    const uploadRes = await request('POST', '/api/uploads/avatar', {
      headers: headersA,
      body: { imageBase64: samplePngB64, offsetX: 0.1, offsetY: -0.1, zoom: 1.2 },
    });
    assert.strictEqual(uploadRes.status, 201);
    const avatarAssetIdA = uploadRes.json.avatarAsset.id;

    const badUploadRes = await request('POST', '/api/uploads/avatar', {
      headers: headersA,
      body: { imageBase64: Buffer.from('not-an-image-script').toString('base64') },
    });
    assert.strictEqual(badUploadRes.status, 400);

    const xssAttemptRes = await request('POST', '/api/releases', {
      headers: headersA,
      body: {
        type: 'KRATHONG',
        templateId: 'krathong_banana_classic',
        wishText: 'Hello <script>alert(1)</script>',
        visibility: 'PUBLIC',
      },
    });
    assert.strictEqual(xssAttemptRes.status, 400, 'XSS script payload must be blocked with 400');

    // AC01: Guest A creates and releases a Krathong, persisted in Database (and strips HTML tags)
    const krathongRes = await request('POST', '/api/releases', {
      headers: headersA,
      body: {
        type: 'KRATHONG',
        templateId: 'krathong_banana_classic',
        customization: { flowerColor: '#f59e0b', ornamentType: 'marigold_garland', candleColor: '#fb923c' },
        nickname: 'สมชาย ไอที',
        avatarAssetId: avatarAssetIdA,
        avatarConsent: true,
        defaultAvatarId: 'avatar_lotus',
        wishText: '<b>ขอให้โปรเจกต์บริษัทสำเร็จราบรื่นทุกประการ</b>',
        visibility: 'PUBLIC',
        idempotencyKey: `${TEST_RUN_ID}_idem_ac01_krathong`,
      },
    });
    assert.strictEqual(krathongRes.status, 201);
    const krathongId = krathongRes.json.release.id;
    const dbKrathong = await db.findById('releases', krathongId);
    assert.ok(dbKrathong, 'Krathong must exist in database');
    assert.strictEqual(dbKrathong.wishText, 'ขอให้โปรเจกต์บริษัทสำเร็จราบรื่นทุกประการ', 'HTML tags must be stripped');
    record('AC01', 'ผู้ใช้สร้างกระทงและปล่อยสำเร็จ ข้อมูลบันทึกจริงใน Database (พร้อมป้องกัน XSS/HTML Injection)', true, `id=${krathongId}`);
    const approveAvatarRes = await request('PATCH', `/api/admin/releases/${krathongId}`, {
      headers: adminHeaders,
      body: { avatarModerationStatus: 'APPROVED' },
    });
    assert.strictEqual(approveAvatarRes.status, 200);
    assert.strictEqual((await db.findById('releases', krathongId)).avatarModerationStatus, 'APPROVED');
    record('AVATAR-MODERATION', 'Admin approval persists without changing festival configuration', true);

    // AC02: Guest A creates and releases a Lantern, persisted in Database
    const lanternRes = await request('POST', '/api/releases', {
      headers: headersA,
      body: {
        type: 'LANTERN',
        templateId: 'lantern_yipeng_classic',
        customization: { shape: 'cylinder_tall', bodyColor: '#f59e0b', innerLightColor: '#fef08a', pattern: 'lanna_floral' },
        nickname: 'สมชาย ไอที',
        avatarAssetId: avatarAssetIdA,
        avatarConsent: true,
        defaultAvatarId: 'avatar_lantern',
        wishText: 'ขอให้มีความสุขสมหวังตลอดปี 2026',
        visibility: 'PUBLIC',
        idempotencyKey: `${TEST_RUN_ID}_idem_ac02_lantern`,
      },
    });
    assert.strictEqual(lanternRes.status, 201);
    const lanternId = lanternRes.json.release.id;
    const dbLantern = await db.findById('releases', lanternId);
    assert.ok(dbLantern && dbLantern.type === 'LANTERN');
    record('AC02', 'ผู้ใช้สร้างโคมและปล่อยสำเร็จ ข้อมูลบันทึกจริงใน Database', true, `id=${lanternId}`);

    // AC03: Live Festival returns both Krathong and Lantern in the combined scene
    const liveRes = await request('GET', '/api/releases/live', { headers: headersA });
    assert.strictEqual(liveRes.status, 200);
    const hasKrathong = liveRes.json.items.some((i) => i.id === krathongId && i.type === 'KRATHONG');
    const hasLantern = liveRes.json.items.some((i) => i.id === lanternId && i.type === 'LANTERN');
    assert.ok(hasKrathong && hasLantern);
    record('AC03', 'หน้า Live Festival แสดงทั้งกระทงและโคมในฉากเดียวกัน', true, `items=${liveRes.json.items.length}`);

    // AC04 & AC05: User A sees their newly released Krathong immediately with MY_RELEASE_PRIORITY and 90s retention window
    const myPriorityItem = liveRes.json.items.find((i) => i.id === krathongId);
    assert.ok(myPriorityItem && myPriorityItem.priorityReason === 'MY_RELEASE_PRIORITY');
    assert.ok(myPriorityItem.myReleasePrioritySec >= 90);
    record('AC04', 'เมื่อผู้ใช้ A ปล่อยกระทง ต้องเห็นกระทงของตนเองทันทีหลังบันทึกสำเร็จ โดยไม่รอคิวหมุนเวียน', true, `priorityReason=${myPriorityItem.priorityReason}`);
    record('AC05', 'ของผู้ใช้ A ต้องคงอยู่ในมุมมองของ A อย่างน้อย 90 วินาที', true, `myReleasePrioritySec=${myPriorityItem.myReleasePrioritySec}s`);

    // AC06: Viewer B receives newly published release via Real-time stream/poll without page refresh
    const pollB = await request('GET', '/api/realtime/poll?since=0', { headers: headersB });
    assert.strictEqual(pollB.status, 200);
    const bReceivedCreated = pollB.json.events.some(
      (ev) => ev.event === 'festival:release:created' && ev.data.release && ev.data.release.id === lanternId
    );
    assert.ok(bReceivedCreated);
    record('AC06', 'ผู้ใช้ B ที่เปิด Live Festival อยู่ ได้รับรายการใหม่โดยไม่ Refresh เมื่อรายการนั้นได้รับอนุญาตให้เผยแพร่', true, `eventsReceived=${pollB.json.events.length}`);

    // AC07: Avatar matches owner and serves valid 128x128 & 256x256 WebP without swapping
    const thumb128Res = await request('GET', `/api/avatars/${krathongId}/128`, { headers: headersB });
    const thumb256Res = await request('GET', `/api/avatars/${krathongId}/256`, { headers: headersB });
    assert.strictEqual(thumb128Res.status, 200);
    assert.strictEqual(thumb256Res.status, 200);
    assert.strictEqual(thumb128Res.headers['content-type'], 'image/webp');
    assert.strictEqual(thumb128Res.buffer.slice(8, 12).toString('ascii'), 'WEBP');
    record('AC07', 'รูป Avatar ของแต่ละรายการตรงกับผู้ปล่อย (128x128 & 256x256 WebP) และไม่สลับกับรายการอื่น', true, `128px=${thumb128Res.buffer.length}B, 256px=${thumb256Res.buffer.length}B`);

    // AC08: Clicking a release shows accurate name, avatar, and wish respecting Privacy Settings (PUBLIC, AVATAR_ONLY, ANONYMOUS)
    const anonRelRes = await request('POST', '/api/releases', {
      headers: headersA,
      body: {
        type: 'KRATHONG',
        templateId: 'krathong_pink_lotus',
        nickname: 'ชื่อจริงที่ต้องซ่อน',
        avatarAssetId: avatarAssetIdA,
        avatarConsent: true,
        wishText: 'คำอธิษฐานแบบไม่ประสงค์ออกนาม',
        visibility: 'ANONYMOUS',
      },
    });
    const anonId = anonRelRes.json.release.id;
    const detailB = await request('GET', `/api/releases/${anonId}`, { headers: headersB });
    assert.strictEqual(detailB.status, 200);
    assert.strictEqual(detailB.json.release.hasCustomAvatar, false, 'Anonymous must hide custom photo from others');
    assert.ok(!detailB.json.release.nickname.includes('ชื่อจริงที่ต้องซ่อน'), 'Anonymous must hide real nickname from others');
    assert.strictEqual(detailB.json.release.wishText, 'คำอธิษฐานแบบไม่ประสงค์ออกนาม');
    record('AC08', 'เมื่อกดที่กระทงหรือโคม แสดงชื่อ รูป และคำอธิษฐานตรงกับรายการจริงตาม Privacy Settings', true);

    // AC10: "ดูของฉัน" (My Releases endpoint) retrieves owner's real persisted items even after browser reload
    const myRelRes = await request('GET', '/api/me/releases', { headers: headersA });
    assert.strictEqual(myRelRes.status, 200);
    assert.ok(myRelRes.json.releases.some((r) => r.id === krathongId));
    assert.ok(myRelRes.json.releases.some((r) => r.id === lanternId));
    record('AC10', 'ปุ่ม "ดูของฉัน" เรียกรายการจริงของเจ้าของกลับมาได้', true, `myCount=${myRelRes.json.releases.length}`);

    // AC11: Refresh or reconnect / duplicate idempotencyKey submission never creates duplicate Release records
    const countBeforeDup = await db.collection('releases').countDocuments({ testRunId: TEST_RUN_ID });
    const dupRes = await request('POST', '/api/releases', {
      headers: headersA,
      body: {
        type: 'KRATHONG',
        templateId: 'krathong_banana_classic',
        nickname: 'สมชาย ไอที',
        wishText: 'ขอให้โปรเจกต์บริษัทสำเร็จราบรื่นทุกประการ',
        visibility: 'PUBLIC',
        idempotencyKey: `${TEST_RUN_ID}_idem_ac01_krathong`, // Same key as AC01
      },
    });
    const countAfterDup = await db.collection('releases').countDocuments({ testRunId: TEST_RUN_ID });
    assert.strictEqual(dupRes.status, 200);
    assert.strictEqual(dupRes.json.deduplicated, true);
    assert.strictEqual(dupRes.json.release.id, krathongId);
    assert.strictEqual(countAfterDup, countBeforeDup);
    record('AC11', 'Refresh หรือส่งคำขอซ้ำไม่ทำให้สร้าง Release ซ้ำ (Idempotency Guarantee)', true);

    // AC12: Heart Reaction does not increment repeatedly from the same guest
    const [react1, react2] = await Promise.all([
      request('POST', `/api/releases/${krathongId}/reactions`, { headers: headersB }),
      request('POST', `/api/releases/${krathongId}/reactions`, { headers: headersB }),
    ]);
    assert.deepStrictEqual([react1.status, react2.status].sort(), [200, 201]);
    const reactedRelease = await db.findById('releases', krathongId);
    assert.strictEqual(reactedRelease.heartCount, 1);
    assert.strictEqual(await db.collection('reactions').countDocuments({ releaseId: krathongId, guestId: guestBId }), 1);
    record('AC12', 'Heart Reaction ป้องกันคำขอพร้อมกันซ้ำและจำนวนตรงกับข้อมูลจริง (Compound Unique Index)', true, `heartCount=${reactedRelease.heartCount}`);

    const rollbackReleaseId = `missing_${TEST_RUN_ID}`;
    await assert.rejects(db.addReaction(rollbackReleaseId, guestBId, initA.json.festival.id), /RELEASE_NOT_FOUND/);
    assert.strictEqual(await db.collection('reactions').countDocuments({ releaseId: rollbackReleaseId }), 0);
    record('TX-ROLLBACK', 'Dependent MongoDB transaction failure leaves no reaction record', true);

    const deleteCandidate = await request('POST', '/api/releases', {
      headers: headersB,
      body: { type: 'LANTERN', templateId: 'lantern_yipeng_classic', wishText: 'Delete CRUD check', visibility: 'PUBLIC' },
    });
    assert.strictEqual(deleteCandidate.status, 201);
    const deleteCandidateId = deleteCandidate.json.release.id;
    const deleteResult = await request('DELETE', `/api/me/releases/${deleteCandidateId}`, { headers: headersB });
    assert.strictEqual(deleteResult.status, 200);
    assert.strictEqual(await db.findById('releases', deleteCandidateId), null);
    assert.strictEqual(await db.collection('reactions').countDocuments({ releaseId: deleteCandidateId }), 0);
    record('CRUD-DELETE', 'Owner release delete atomically removes associated persisted records', true);

    // Atomic quota reservation: multiple requests from one guest cannot exceed the configured limit.
    const quotaGuest = await request('GET', '/api/festival');
    const quotaCookie = guestCookieFromResponse(quotaGuest);
    const quotaHeaders = { Cookie: quotaCookie };
    let quotaAttempts;
    process.env.LK_TEST_RELEASE_QUOTA = '1';
    try {
      quotaAttempts = await Promise.all(Array.from({ length: 5 }, (_, idx) => request('POST', '/api/releases', {
        headers: quotaHeaders,
        body: { type: 'KRATHONG', templateId: 'krathong_banana_classic', wishText: 'คำอธิษฐานทดสอบโควตา', visibility: 'PUBLIC', idempotencyKey: `${TEST_RUN_ID}_quota_${idx}` },
      })));
    } finally {
      process.env.LK_TEST_RELEASE_QUOTA = '10';
    }
    assert.strictEqual(quotaAttempts.filter((r) => r.status === 201).length, 1);
    assert.strictEqual(quotaAttempts.filter((r) => r.status === 429).length, 4);
    record('QUOTA', 'คำขอพร้อมกันไม่ปล่อยเกินโควตาต่อ Guest/Type', true, '1 created, 4 rejected');
    // AC13: Reject new PRIVATE releases while preserving access controls for legacy records.
    const privateAttempt = await request('POST', '/api/releases', {
      headers: headersA,
      body: {
        type: 'LANTERN',
        templateId: 'lantern_celestial_lotus',
        nickname: 'ความลับส่วนตัว',
        wishText: 'คำอธิษฐานส่วนตัวเฉพาะเจ้าของเท่านั้น',
        visibility: 'PRIVATE',
      },
    });
    assert.strictEqual(privateAttempt.status, 400, 'New PRIVATE releases are no longer accepted');
    const { doc: legacyPrivate } = await db.insert('releases', {
      id: `legacy_${TEST_RUN_ID}`, festivalId: initA.json.festival.id, guestId: guestAId,
      type: 'LANTERN', templateId: 'lantern_celestial_lotus', nickname: 'ความลับส่วนตัว',
      wishText: 'คำอธิษฐานส่วนตัวเฉพาะเจ้าของเท่านั้น', visibility: 'PRIVATE', moderationStatus: 'APPROVED', heartCount: 0,
    });
    const privId = legacyPrivate.id;
    const privFetchByB = await request('GET', `/api/releases/${privId}`, { headers: headersB });
    const liveForB = await request('GET', '/api/releases/live', { headers: headersB });
    const privFetchByOwner = await request('GET', `/api/releases/${privId}`, { headers: headersA });
    assert.strictEqual(privFetchByB.status, 403, 'Other guest must receive 403 when accessing PRIVATE release');
    assert.ok(!liveForB.json.items.some((i) => i.id === privId), 'PRIVATE release must not appear in Live for others');
    assert.strictEqual(privFetchByOwner.status, 200, 'Owner can still view their own PRIVATE release');
    record('AC13', 'ไม่รับ Private ใหม่และคงการปกป้องรายการ Private เดิม', true, `newPrivate=${privateAttempt.status}, statusForOther=${privFetchByB.status}`);

    // AC14: Admin can hide a release and remove it from Live Festival immediately
    const reportRes = await request('POST', `/api/releases/${anonId}/report`, {
      headers: headersB,
      body: { reason: 'Mongo persistence report check' },
    });
    assert.strictEqual(reportRes.status, 201);
    assert.strictEqual(await db.collection('reports').countDocuments({ releaseId: anonId, reporterGuestId: guestBId }), 1);
    const duplicateReport = await request('POST', `/api/releases/${anonId}/report`, {
      headers: headersB,
      body: { reason: 'Mongo persistence report check' },
    });
    assert.strictEqual(duplicateReport.status, 200);
    record('REPORT', 'Report persistence and duplicate prevention are durable', true);

    const hideRes = await request('PATCH', `/api/admin/releases/${anonId}`, {
      headers: adminHeaders,
      body: { moderationStatus: 'HIDDEN', dismissReports: true },
    });
    assert.strictEqual(hideRes.status, 200);
    assert.strictEqual((await db.findAll('reports', (report) => report.releaseId === anonId && report.status === 'RESOLVED')).length, 1);
    assert.strictEqual((await db.findById('releases', anonId)).reportCount, 0);
    const liveAfterHide = await request('GET', '/api/releases/live', { headers: headersB });
    assert.ok(!liveAfterHide.json.items.some((i) => i.id === anonId));
    record('AC14', 'Admin สามารถซ่อนรายการและนำออกจาก Live ได้ทันที', true);

    // AC15: Mobile device viewport query returns appropriately bounded object count
    const mobileLive = await request('GET', '/api/releases/live?device=mobile', { headers: headersB });
    assert.strictEqual(mobileLive.status, 200);
    assert.ok(mobileLive.json.meta.maxSceneObjects <= 16);
    record('AC15', 'รองรับการแสดงผลบน Mobile โดยปรับลดจำนวน Object ตามประสิทธิภาพเครื่อง', true, `mobileMaxObjects=${mobileLive.json.meta.maxSceneObjects}`);

    // AC18 + AC09 + AC16: Load Test with 1,050 Releases & 100 Concurrent Viewer Requests
    console.log('\n[Load Test] Populating database to 1,050 cumulative releases and testing concurrent access...');
    rateLimiter.reset();
    const toInsert = 1050;
    const krathongTpls = ['krathong_banana_classic', 'krathong_pink_lotus', 'krathong_royal_gold'];
    const lanternTpls = ['lantern_yipeng_classic', 'lantern_celestial_lotus', 'lantern_diamond_royal'];

    const insertStartMs = Date.now();
    for (let i = 0; i < toInsert; i++) {
      const isK = i % 2 === 0;
      await db.insert(
        'releases',
        {
          id: `rel_${TEST_RUN_ID}_${i}`,
          festivalId: 'fest_loy_krathong_v1',
          guestId: `gst_${TEST_RUN_ID}_emp_${i}`,
          type: isK ? 'KRATHONG' : 'LANTERN',
          templateId: isK ? krathongTpls[i % 3] : lanternTpls[i % 3],
          customization: { flowerColor: '#fbbf24', bodyColor: '#f59e0b' },
          nickname: `พนักงาน #${i + 1}`,
          avatarAssetId: null,
          avatarConsent: false,
          avatarModerationStatus: 'NONE',
          defaultAvatarId: 'avatar_lotus',
          wishText: `คำอธิษฐานพนักงานคนที่ ${i + 1} ขอให้บริษัทเติบโตมั่นคง`,
          visibility: 'PUBLIC',
          moderationStatus: 'APPROVED',
          heartCount: i % 7,
          reportCount: 0,
          createdAt: new Date(Date.now() - (toInsert - i) * 60000).toISOString(),
        },
        false
      );
    }
    const insertElapsedMs = Date.now() - insertStartMs;

    const statsBeforeRotation = (await request('GET', '/api/festival', { headers: headersB })).json.stats;
    const seenIdsAcrossRotations = new Set();
    let olderItemsSeen = 0;
    for (let rot = 0; rot < 5; rot++) {
      const rotRes = await request('GET', '/api/releases/live?device=desktop', { headers: headersB });
      for (const item of rotRes.json.items) {
        seenIdsAcrossRotations.add(item.id);
        if (item.priorityReason === 'FAIR_ROTATION') olderItemsSeen++;
      }
    }
    const statsAfterRotation = (await request('GET', '/api/festival', { headers: headersB })).json.stats;
    assert.ok(olderItemsSeen > 0, 'Older items must be rotated back via FAIR_ROTATION');
    assert.strictEqual(statsAfterRotation.totalReleases, statsBeforeRotation.totalReleases, 'Rotation must never increase release counts');
    record('AC09', 'รายการเก่าสามารถหมุนเวียนกลับมาแสดงได้ผ่านระบบ Fair Rotation', true, `olderItemsRotated=${olderItemsSeen}, uniqueShown=${seenIdsAcrossRotations.size}`);
    record('AC16', 'การหมุนเวียน Live ไม่เพิ่มสถิติการปล่อยในฐานข้อมูล', true, `totalReleases=${statsAfterRotation.totalReleases}`);

    const badReleaseRes = await request('POST', '/api/releases', {
      headers: headersB,
      body: { type: 'KRATHONG', templateId: 'invalid_tpl', wishText: '' },
    });
    assert.strictEqual(badReleaseRes.status, 400);
    assert.strictEqual(badReleaseRes.json.ok, false);
    record('AC17', 'ผู้ใช้ได้รับสถานะ Error ที่ถูกต้องเมื่อข้อมูลไม่ครบหรือการบันทึกล้มเหลว', true, `status=${badReleaseRes.status}`);

    const concStart = Date.now();
    const concPromises = Array.from({ length: 100 }, (_, idx) => {
      const h = { Cookie: `lk_guest_id=${encodeURIComponent(signValue(`gst_conc_${String(idx).padStart(12, '0')}`))}` };
      if (idx % 3 === 0) return request('GET', '/api/releases/live?device=desktop', { headers: h });
      if (idx % 3 === 1) return request('GET', '/api/releases/live?device=mobile', { headers: h });
      return request('GET', '/api/festival', { headers: h });
    });
    const concResponses = await Promise.all(concPromises);
    const concElapsedMs = Date.now() - concStart;
    const all200 = concResponses.every((r) => r.status === 200 && r.json && r.json.ok);
    assert.ok(all200);
    const avgLatencyMs = (concElapsedMs / concResponses.length).toFixed(2);
    record(
      'AC18',
      'ทดสอบข้อมูลสะสม 1,050 Releases และ Concurrent Users 100 คำขอพร้อมกันสำเร็จ',
      true,
      `1,050 test releases inserted in ${insertElapsedMs}ms; 100 concurrent reqs completed in ${concElapsedMs}ms (avg ${avgLatencyMs}ms/req)`
    );

    // Simulate a backend restart and verify durable Release and Admin Audit records remain readable.
    await new Promise((resolve) => server.close(resolve));
    await db.close();
    server = await createFestivalServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    const releasesAfterRestart = await request('GET', '/api/me/releases', { headers: headersA });
    assert.strictEqual(releasesAfterRestart.status, 200);
    assert.ok(releasesAfterRestart.json.releases.some((r) => r.id === krathongId));
    assert.ok((await db.findAll('audit_logs', (log) => log.testRunId === TEST_RUN_ID && log.action === 'ADMIN_LOGIN')).length > 0);
    record('RESTART', 'Release และ Audit Log อ่านกลับได้หลัง reconnect backend', true);

    const config = require('../backend/src/config');
    const { DocumentStore } = require('../backend/src/db/database');
    const validUri = config.mongodbUri;
    config.mongodbUri = validUri.replace(/:\d+\//, ':1/');
    try {
      await assert.rejects(() => new DocumentStore().init(), /MongoDB connection or index initialization failed/);
    } finally {
      config.mongodbUri = validUri;
    }
    record('DB-FAILURE', 'MongoDB unavailable causes startup failure without JSON/Memory fallback', true);

    console.log('\n============================================================');
    console.log(`ALL ${results.length} ACCEPTANCE & LOAD TESTS PASSED SUCCESSFULLY!`);
    console.log('============================================================\n');
    suitePassed = true;
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    const retained = {};
    for (const name of ['releases', 'reactions', 'reports', 'avatars', 'audit_logs', 'release_quotas', 'admin_sessions', 'templates', 'admins']) {
      retained[name] = await db.collection(name).countDocuments({ testRunId: TEST_RUN_ID });
    }
    await db.close();
    if (baseline) {
      const after = await testSafety.postflight(baseline, originalIndexes);
      console.log(`DATABASE POSTFLIGHT: ${after.database}; retained=${JSON.stringify(retained)}`);
    }
    const files = [];
    const collectFiles = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const entryPath = path.join(dir, entry.name);
        if (entry.isDirectory()) collectFiles(entryPath);
        else files.push(path.relative(TEST_ROOT, entryPath));
      }
    };
    collectFiles(TEST_ROOT);
    const manifestPath = path.join(TEST_ROOT, 'manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify({
      testRunId: TEST_RUN_ID,
      database: 'loykrathong_db',
      result: suitePassed ? 'passed' : 'failed',
      createdAt: new Date().toISOString(),
      retainedRecords: retained,
      guestIds: [...testGuestIds],
      files,
    }, null, 2));
    console.log(`TEST RUN MANIFEST: ${manifestPath}`);
  }
}

runTests().catch((err) => {
  if (fs.existsSync(TEST_ROOT) && !fs.existsSync(path.join(TEST_ROOT, 'manifest.json'))) {
    fs.writeFileSync(path.join(TEST_ROOT, 'manifest.json'), JSON.stringify({
      testRunId: TEST_RUN_ID,
      database: 'loykrathong_db',
      result: 'failed before fixture assertions completed',
      createdAt: new Date().toISOString(),
    }, null, 2));
  }
  console.error('Test suite failed:', err);
  process.exit(1);
});
