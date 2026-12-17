const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lk-avatar-storage-'));
process.env.STORAGE_DIR = path.join(root, 'avatars');
process.env.TEMP_DIR = path.join(root, 'temp');

const { db } = require('../backend/src/db/database');
const { processAndStoreAvatar, deleteAvatarAsset } = require('../backend/src/services/imageService');

async function run() {
  const inputPath = path.join(root, 'source.png');
  execFileSync('python3', ['-c', [
    'from PIL import Image',
    `Image.new('RGBA',(320,240),(255,30,80,128)).save(${JSON.stringify(inputPath)})`,
  ].join(';')]);
  const source = fs.readFileSync(inputPath);
  fs.unlinkSync(inputPath);

  const context = { eventId: 'loykrathong', festivalId: 'fest_loy_krathong_v1' };
  const festival = { id: context.festivalId, activeEventId: context.eventId };
  db.findById = async (name, id) => name === 'festivals' && id === festival.id ? festival : null;
  let inserted;
  db.insert = async (_collection, doc) => ({ doc: (inserted = doc) });
  const asset = await processAndStoreAvatar({ ...context, buffer: source, guestId: 'gst_fixture_owner' });
  assert.equal(asset.id, inserted.id);
  assert.equal(asset.festivalId, context.festivalId);
  assert.equal(asset.mimeType, 'image/png');
  assert.equal(fs.readdirSync(process.env.TEMP_DIR).length, 0, 'raw upload must be removed after processing');
  for (const suffix of ['128', '256']) {
    const filename = asset[`thumb${suffix}File`];
    const file = fs.readFileSync(path.join(process.env.STORAGE_DIR, filename));
    assert.equal(file.subarray(0, 4).toString(), 'RIFF');
    assert.equal(file.subarray(8, 12).toString(), 'WEBP');
  }
  const successFiles = fs.readdirSync(process.env.STORAGE_DIR);
  assert.equal(successFiles.length, 2);

  db.insert = async (_collection, doc) => { inserted = doc; throw new Error('fixture persistence failure'); };
  await assert.rejects(processAndStoreAvatar({ ...context, buffer: source, guestId: 'gst_fixture_owner' }), /fixture persistence failure/);
  assert.equal(fs.readdirSync(process.env.TEMP_DIR).length, 0, 'raw upload must be removed after persistence failure');
  assert.deepEqual(fs.readdirSync(process.env.STORAGE_DIR), successFiles, 'partial derivatives must be removed on persistence failure');
  festival.activeEventId = 'xmas-2027';
  await assert.rejects(processAndStoreAvatar({ ...context, buffer: source, guestId: 'gst_fixture_owner' }),
    { code: 'EVENT_MODULE_INACTIVE', statusCode: 409 });
  assert.deepEqual(fs.readdirSync(process.env.STORAGE_DIR), successFiles, 'stale upload must remove both thumbnails');
  assert.deepEqual(fs.readdirSync(process.env.TEMP_DIR), []);
  db.findById = async () => asset;
  assert.equal(await deleteAvatarAsset(asset.id, 'fest_other'), false);
  assert.deepEqual(fs.readdirSync(process.env.STORAGE_DIR), successFiles);
  db.collection = (name) => name === 'releases' ? { countDocuments: async () => 0 } : {
    deleteOne: async (filter) => {
      assert.equal(filter._id, asset.id);
      assert.ok(filter.$or.some((condition) => condition.festivalId === asset.festivalId));
      return { deletedCount: 1 };
    },
  };
  assert.equal(await deleteAvatarAsset(asset.id, context.festivalId), true);
  assert.deepEqual(fs.readdirSync(process.env.STORAGE_DIR), []);
  console.log('PASS private WebP storage, raw input cleanup and persistence-failure cleanup');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => fs.rmSync(root, { recursive: true, force: true }));
