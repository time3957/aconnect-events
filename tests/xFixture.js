// Shared by the Phase 3 API and browser suites. No environment file or live connection.
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { once } = require('node:events');
const config = require('../backend/src/config');
const { db } = require('../backend/src/db/database');
const { createChristmasFestival, initialTemplates } = require('../backend/src/services/christmasConfig');
const { GLOBAL_CONFIG_ID } = require('../backend/src/services/eventContextService');
const isolatedReplica = require('./christmasReplica');

module.exports = function setup() {
  const festival = createChristmasFestival();
  const festivalId = festival.id;
  const templates = initialTemplates();
  const bangkokDay = time => new Date(time + 7 * 3600000).toISOString().slice(0, 10);
  const now = Date.now();
  const ctx = { db, festivalId, username: 'isolated', password: randomUUID(),
    today: bangkokDay(now), yesterday: bangkokDay(now - 86400000), seed };
  let server;
  isolatedReplica(db, async dir => {
    ctx.dir = dir;
    Object.assign(config, { env: 'test', mongodbUri: '', adminUsername: ctx.username, adminInitialPassword: ctx.password,
      appBasePath: '/events', initialEventCode: '', cookieSecret: randomUUID(), adminTokenSecret: randomUUID(),
      storageDir: join(dir, 'avatars'), tempDir: join(dir, 'temp') });
    server = await require('../backend/src/server').createFestivalServer();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    ctx.base = 'http://127.0.0.1:' + server.address().port + '/events';
    await db.ensureChristmasIndexes();
    await db.insert('festivals', festival);
    for (const template of templates) await db.insert('templates', template);
  }, async () => {
    if (server?.listening) {
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    }
  });
  return ctx;

  async function seed() {
    mkdirSync(config.storageDir, { recursive: true });
    const rows = [];
    for (let i = 0; i < 5000; i++) {
      const id = 'wish-' + i;
      const guestId = 'guest-' + i;
      const employeeId = String(1 + Math.floor(i / 2)).padStart(6, '0');
      const template = templates[(i % 2) * 8 + Math.floor(i / 2) % 8];
      const date = i < 2500 ? ctx.today : ctx.yesterday;
      const createdAt = new Date(Date.parse(date + 'T00:00:00+07:00') + 2499 - i % 2500).toISOString();
      const avatarAssetId = i < 4 ? 'avt_fixture_' + String(i).padStart(12, '0') : null;
      if (avatarAssetId) {
        const asset = { id: avatarAssetId, guestId, festivalId };
        for (const size of [128, 256]) {
          const name = avatarAssetId + '_' + size + '.webp';
          asset['thumb' + size + 'File'] = name;
          writeFileSync(join(config.storageDir, name), execFileSync('python3', ['-c',
            `from PIL import Image; import sys; Image.new('RGB',(${size},${size}),(25,${90+i*30},175)).save(sys.stdout.buffer,'WEBP')`]));
        }
        await db.insert('avatars', asset);
      }
      rows.push({ _id: id, id, festivalId, guestId, employeeId, normalizedEmployeeId: employeeId,
        christmasQuotaHeld: true, christmasQuotaSubject: 'employee:' + employeeId,
        type: template.type, templateId: template.id, createdAt, updatedAt: createdAt,
        lookupCode: 'XMAS' + String(i).padStart(4, '0'), nickname: i === 5 ? '=1+1' : 'ทดสอบ' + i,
        wishText: i === 4 ? '<img src=x onerror=alert(1)>' : 'สุขสันต์วันคริสต์มาส ' + i,
        visibility: i % 10 === 9 ? 'PRIVATE' : 'PUBLIC', defaultAvatarId: 'avatar_star',
        moderationStatus: ({ 6: 'HIDDEN', 7: 'DELETED', 8: 'PENDING' })[i % 100] || 'APPROVED',
        avatarAssetId, avatarConsent: !!avatarAssetId, reportCount: i === 0 ? 1 : 0,
        avatarModerationStatus: ['PENDING', 'PENDING', 'APPROVED', 'REJECTED'][i] || 'NONE' });
    }
    await db.collection('releases').insertMany(rows);
    await db.insert('reports', { festivalId, releaseId: 'wish-0', reporterGuestId: 'guest-8', status: 'OPEN', reason: 'ตรวจสอบข้อความ' });
    await db.insert('releases', { id: 'loy-only', festivalId: GLOBAL_CONFIG_ID, type: 'KRATHONG',
      nickname: 'LOY_ONLY', wishText: 'LOY_ONLY', visibility: 'PUBLIC', moderationStatus: 'APPROVED' });
  }
};
