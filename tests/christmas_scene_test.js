const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createChristmasFestival, patchChristmasSettings, publicChristmasConfig } = require('../backend/src/services/christmasConfig');

test('scene settings have legacy defaults and strict patch boundaries', () => {
  const f = createChristmasFestival();
  delete f.settings.rotationInterval;
  assert.equal(publicChristmasConfig(f).settings.rotationInterval, 10);
  const patch = settings => patchChristmasSettings(f, { settings });
  for (const settings of [{ snowEnabled: 1 }, { soundEnabled: 'false' }, { rotationInterval: 2 },
    { rotationInterval: 121 }, { maxVisibleDecorations: 0 }, { maxVisibleDecorations: 25 },
    { maxVisibleDecorations: 1.5 }, { announcement: 'x'.repeat(501) }, { announcement: '<script>alert(1)</script>' }]) {
    assert.throws(() => patch(settings), { statusCode: 400 });
  }
  const settings = { snowEnabled: false, animationEnabled: false, soundEnabled: false, fireworksEnabled: false,
    rotationInterval: 120, maxVisibleDecorations: 1, announcement: 'Happy holidays' };
  Object.assign(f, patch(settings));
  Object.assign(f, patch({ requireNickname: false }));
  for (const [key,value] of Object.entries(settings)) assert.equal(publicChristmasConfig(f).settings[key], value);
  assert.equal(patch({ announcement: '' }).settings.announcement, '');
});

test('public Christmas catalog enforces active membership and rejects symlinks', async t => {
  const config = require('../backend/src/config');
  const { catalogPath } = require('../backend/src/services/catalogImage');
  const { db } = require('../backend/src/db/database');
  const registry = require('../backend/src/services/eventPageService');
  const { socketService } = require('../backend/src/services/socketService');
  const { handlePublicRoutes } = require('../backend/src/routes/publicRoutes');
  const original = config.storageDir;
  const events = registry.ACTIVE_EVENTS;
  const dir = fs.mkdtempSync(__dirname + '/.catalog-test-');
  t.after(() => {
    registry.ACTIVE_EVENTS = events;
    config.storageDir = original;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  config.storageDir = dir;
  const f = createChristmasFestival();
  registry.ACTIVE_EVENTS = events.map(e => ({ ...e, moduleStatus: 'READY' }));
  t.mock.method(registry, 'getActiveEventId', async () => f.eventId);
  t.mock.method(db,'christmasQuota',async()=>({ORNAMENT:1,FIREWORK:1}));
  t.mock.method(db, 'findById', async () => f);
  t.mock.method(socketService, 'touchGuestPresence', () => {});
  t.mock.method(socketService, 'buildStatsPayload', async () => ({}));
  const avatar = f.settings.avatars[0];
  const path = catalogPath(avatar.id);
  fs.writeFileSync(path, 'catalog');
  const request = (url, method = 'GET') => {
    const { pathname, searchParams } = new URL(url, 'http://localhost');
    const res = { writeHead(status, headers) { this.status = status; this.headers = headers; },
      end(bytes) { return { status: this.status, headers: this.headers, bytes }; } };
    return handlePublicRoutes({ method, headers: {} }, res, pathname, searchParams, (_,status,data) => ({ status, data }));
  };
  const { data } = await request('/api/festival');
  assert.equal(data.accessGranted, true);
  const url = data.festival.settings.avatars[0].imageUrl;
  assert.equal(url, '/api/catalog-avatars/' + avatar.id + '?eventId=xmas-2027');
  const image = await request(url);
  assert.equal(image.bytes.toString(), 'catalog');
  assert.equal(image.headers['Cache-Control'], 'private, no-store');
  avatar.isActive = false;
  assert.equal((await request(url)).status, 404);
  avatar.isActive = true;
  fs.unlinkSync(path);
  fs.symlinkSync(__filename, path);
  assert.equal((await request(url)).status, 404);
  assert.equal((await request('/api/festival')).data.festival.settings.avatars[0].imageUrl, undefined);
  for (const route of ['/api/uploads/avatar', '/api/releases']) {
    const result = await request(route, 'POST');
    assert.equal(result.status, 403);
    assert.equal(result.data.error, f.closingMessage);
  }
});
