/** Restore only manifest-owned public test thumbnails to the configured local storage. */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

if (process.env.LK_MONGO_TEST_MODE !== 'loykrathong_db_prelaunch' || process.env.MONGO_DB_NAME !== 'loykrathong_db') throw Error('Explicit pre-launch opt-in required');
const runId = `run_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
process.env.NODE_ENV = 'test';
process.env.LK_TEST_RUN_ID = runId;
process.env.ADMIN_PASSWORD = '';
delete process.env.ADMIN_BOOT_KEY;
const config = require('../backend/src/config');
const { db } = require('../backend/src/db/database');
const { createFestivalServer } = require('../backend/src/server');
const safety = require('./mongo_test_safety');
const root = path.resolve('storage/test-runs', runId);
const copied = [];
let server, before, baseline;
const digest = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

async function run() {
  before = await safety.preflight();
  fs.mkdirSync(root, { mode: 0o700 });
  await db.init();
  baseline = await safety.captureBaseline(db.database);
  const target = path.resolve('storage/avatars');
  assert.equal(path.resolve(config.storageDir), target);
  assert.equal(fs.realpathSync(path.dirname(target)), path.resolve('storage'));
  if (fs.existsSync(target)) assert.equal(fs.realpathSync(target), target);
  const releases = await db.collection('releases').find({ moderationStatus: 'APPROVED', visibility: 'PUBLIC', avatarConsent: true, avatarModerationStatus: 'APPROVED', avatarAssetId: { $type: 'string' } }).toArray();
  const ids = [...new Set(releases.map((r) => r.avatarAssetId))];
  assert.equal(ids.length, 2, 'unexpected public avatar inventory; stop and review');
  const assets = await db.collection('avatars').find({ _id: { $in: ids } }).toArray();
  assert.equal(assets.length, ids.length);
  const plan = [];
  for (const asset of assets) {
    assert.match(asset.testRunId || '', /^run_[a-z0-9]+_[a-f0-9]{12}$/);
    const sourceRoot = path.resolve('storage/test-runs', asset.testRunId);
    assert.equal(fs.realpathSync(sourceRoot), sourceRoot);
    const manifest = JSON.parse(fs.readFileSync(path.join(sourceRoot, 'manifest.json'), 'utf8'));
    assert.equal(manifest.testRunId, asset.testRunId);
    for (const name of [asset.thumb128File, asset.thumb256File]) {
      assert.match(name || '', /^avt_[a-z0-9]+_[a-f0-9]{12}_(128|256)\.webp$/i);
      const matches = (manifest.files || []).filter((f) => path.basename(f) === name).map((f) => path.resolve(sourceRoot, f)).filter((f) => f.startsWith(sourceRoot + path.sep) && fs.existsSync(f));
      assert.equal(matches.length, 1, 'source must be uniquely attributable to its run manifest');
      const source = fs.realpathSync(matches[0]);
      assert.ok(source.startsWith(fs.realpathSync(sourceRoot) + path.sep));
      const bytes = fs.readFileSync(source);
      assert.equal(bytes.subarray(0, 4).toString(), 'RIFF');
      assert.equal(bytes.subarray(8, 12).toString(), 'WEBP');
      const dest = path.join(target, name);
      if (fs.existsSync(dest)) {
        assert.ok(fs.lstatSync(dest).isFile() && !fs.lstatSync(dest).isSymbolicLink());
        assert.equal(digest(dest), digest(source), 'refusing to overwrite a different file');
      }
      plan.push({ source, dest, sourceRunId: asset.testRunId, filename: name, sha256: digest(source) });
    }
  }
  if (!fs.existsSync(target)) fs.mkdirSync(target, { mode: 0o700 });
  assert.equal(fs.realpathSync(target), target);
  for (const item of plan) {
    if (!fs.existsSync(item.dest)) {
      fs.copyFileSync(item.source, item.dest, fs.constants.COPYFILE_EXCL);
      fs.chmodSync(item.dest, 0o600);
      copied.push({ sourceRunId: item.sourceRunId, filename: item.filename, sha256: item.sha256 });
    }
    assert.equal(digest(item.dest), item.sha256);
  }
  server = await createFestivalServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  for (const release of releases) for (const size of ['128', '256']) {
    const prefix = size === '256' ? '/events' : '';
    await new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${server.address().port}${prefix}/api/avatars/${release.id}/${size}`, (res) => {
        const chunks = []; res.on('data', (chunk) => chunks.push(chunk)); res.on('end', () => {
          try { const bytes = Buffer.concat(chunks); assert.equal(res.statusCode, 200); assert.equal(res.headers['content-type'], 'image/webp'); assert.equal(bytes.subarray(8, 12).toString(), 'WEBP'); resolve(); } catch (error) { reject(error); }
        });
      }).on('error', reject);
    });
  }
}

run().then(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
  await safety.postflight(baseline, before.indexes);
  fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify({ testRunId: runId, result: 'PASSED', sharedCopies: copied }, null, 2));
  console.log(JSON.stringify({ status: 'PASSED', testRunId: runId, publicAvatarsVerified: 2, thumbnailResponses: 4, copiedFiles: copied.length }));
}).catch(async (error) => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await db.close().catch(() => {});
  if (fs.existsSync(root)) fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify({ testRunId: runId, result: 'FAILED', sharedCopies: copied }, null, 2));
  console.error(`Avatar storage check failed: ${error.message}`);
  process.exitCode = 1;
});
