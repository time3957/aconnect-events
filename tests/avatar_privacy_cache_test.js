const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PassThrough } = require('node:stream');

const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lk-avatar-cache-'));
process.env.STORAGE_DIR = storageDir;

const { db } = require('../backend/src/db/database');
const { handlePublicRoutes } = require('../backend/src/routes/publicRoutes');
const { projectReleaseForViewer } = require('../backend/src/models/schemas');

const festival = { id: 'fest_loy_krathong_v1', activeEventId: 'loykrathong', settings: { autoApproveAvatar: false } };
const release = {
  id: 'release_test',
  guestId: 'gst_owner_123456789012',
  visibility: 'PUBLIC',
  moderationStatus: 'APPROVED',
  avatarAssetId: 'avt_test_0123456789ab',
  avatarConsent: true,
  avatarModerationStatus: 'APPROVED',
  lookupCode: '0123456789abcdef0123456789abcdef',
};
const asset = {
  id: release.avatarAssetId,
  guestId: release.guestId,
  thumb128File: `${release.avatarAssetId}_128.webp`,
  thumb256File: `${release.avatarAssetId}_256.webp`,
};

async function run() {
  fs.writeFileSync(path.join(storageDir, asset.thumb128File), Buffer.from('test image'));
  let currentRelease = release;
  db.findById = async (name, id) => name === 'festivals' && id === festival.id ? festival :
    name === 'releases' && id === release.id ? currentRelease :
    name === 'avatars' && id === asset.id ? asset : null;
  db.hasReaction = async () => false;
  db.collection = () => ({ findOne: async () => release });

  async function request(path, guestId = 'gst_viewer_123456789012', method = 'GET', requestBody = {}) {
    const response = new PassThrough();
    response.writeHead = (status, headers) => { response.statusCode = status; response.headers = headers; };
    const chunks = [];
    response.on('data', (chunk) => chunks.push(chunk));
    const finished = new Promise((resolve, reject) => { response.on('end', resolve); response.on('error', reject); });
    await handlePublicRoutes(
      { method, guestId, headers: {} }, response, path, new URLSearchParams(),
      (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); },
      async () => Buffer.alloc(0), async () => requestBody,
    );
    await finished;
    return { ...response, body: Buffer.concat(chunks) };
  }

  const publicAvatar = await request(`/api/avatars/${release.id}/128`);
  assert.equal(publicAvatar.statusCode, 200);
  assert.equal(publicAvatar.headers['Content-Type'], 'image/webp');
  assert.equal(publicAvatar.headers['Cache-Control'], 'private, no-store');
  assert.ok(publicAvatar.body.length > 0);
  assert.equal((await request(`/api/my-avatar-preview/${asset.id}/128`)).statusCode, 404, 'another guest cannot fetch owner preview URL');
  assert.equal((await request(`/api/my-avatar-preview/${asset.id}/128`, release.guestId)).statusCode, 200, 'owner can fetch own preview URL');
  asset.festivalId = 'other_festival';
  assert.equal((await request(`/api/my-avatar-preview/${asset.id}/128`, release.guestId)).statusCode, 404);
  assert.equal((await request(`/api/avatars/${release.id}/128`)).statusCode, 404, 'foreign file linked from a local release is denied');
  delete asset.festivalId;
  const lookup = await request('/api/releases/lookup', 'gst_viewer_123456789012', 'POST', { code: release.lookupCode });
  assert.equal(lookup.statusCode, 200);
  assert.equal(JSON.parse(lookup.body.toString()).release.avatarAssetId, undefined, 'lookup projection must not expose asset references');

  const viewerProjection = (visibility) => projectReleaseForViewer({ ...release, visibility }, 'gst_viewer_123456789012');
  assert.equal(viewerProjection('PUBLIC').hasCustomAvatar, true);
  assert.equal(projectReleaseForViewer({ ...release, avatarConsent: false }, 'gst_viewer_123456789012').hasCustomAvatar, false);
  assert.equal(projectReleaseForViewer({ ...release, avatarModerationStatus: 'PENDING' }, 'gst_viewer_123456789012').hasCustomAvatar, false);
  for (const visibility of ['AVATAR_ONLY', 'ANONYMOUS']) {
    assert.equal(viewerProjection(visibility).hasCustomAvatar, false, `${visibility} must hide the personal avatar`);
    assert.equal(viewerProjection(visibility).avatarThumb128Url, null);
    currentRelease = { ...release, visibility };
    assert.equal((await request(`/api/avatars/${release.id}/128`)).statusCode, 403, `${visibility} direct URL must be denied`);
  }
  assert.equal(viewerProjection('PRIVATE'), null, 'Private release is absent from guest projection');
  currentRelease = { ...release, visibility: 'PRIVATE' };
  assert.equal((await request(`/api/avatars/${release.id}/128`)).statusCode, 403, 'Private direct URL must be denied');
  db.collection = () => ({ findOne: async () => ({ ...release, visibility: 'PRIVATE' }) });
  assert.equal((await request('/api/releases/lookup', 'gst_viewer_123456789012', 'POST', { code: release.lookupCode })).statusCode, 404, 'Private lookup code must not reveal release data');
  db.collection = () => ({ findOne: async () => release });
  currentRelease = { ...release, moderationStatus: 'HIDDEN' };
  assert.equal((await request(`/api/avatars/${release.id}/128`)).statusCode, 403, 'Admin hidden release avatar must be denied');
  currentRelease = { ...release, moderationStatus: 'DELETED' };
  assert.equal((await request(`/api/avatars/${release.id}/128`)).statusCode, 404, 'Admin deleted release avatar must be absent');
  console.log('PASS avatar cache, projection privacy and direct URL authorization');
}

run().finally(() => fs.rmSync(storageDir, { recursive: true, force: true })).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
