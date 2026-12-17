const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const config = require('../config');
const { db } = require('../db/database');
const { assertStillActive, matchesFestival, festivalFilter, FESTIVAL_IDS } = require('./eventContextService');

const PYTHON_PROCESSOR = path.resolve(__dirname, '../../scripts/image_processor.py');

function validateMagicBytesBuffer(buf, declaredMime = null) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) {
    throw new Error('ไฟล์รูปภาพมีขนาดเล็กเกินไปหรือไม่ถูกต้อง');
  }
  if (buf.length > config.maxUploadBytes) {
    throw new Error('ขนาดไฟล์รูปภาพต้องไม่เกิน 5 MB');
  }
  // JPEG: FF D8 FF
  let detectedMime;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    detectedMime = 'image/jpeg';
  } else if (
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    detectedMime = 'image/png';
  } else if (
    // WEBP: RIFF....WEBP
    buf.slice(0, 4).toString('ascii') === 'RIFF' &&
    buf.slice(8, 12).toString('ascii') === 'WEBP'
  ) {
    detectedMime = 'image/webp';
  } else {
    throw new Error('รองรับเฉพาะไฟล์ภาพจริงชนิด JPG, PNG หรือ WebP เท่านั้น');
  }
  if (declaredMime && declaredMime.toLowerCase() !== detectedMime) throw new Error('ชนิด MIME ไม่ตรงกับข้อมูลไฟล์ภาพจริง');
  return detectedMime;
}

/**
 * Processes an uploaded image buffer:
 * 1. Validates magic bytes and <= 5MB limit
 * 2. Strips all EXIF metadata
 * 3. Crops 1:1 with user pan/zoom parameters
 * 4. Generates 128x128 and 256x256 WebP thumbnails in private storage (never stores raw unstripped public original)
 */
async function processAndStoreAvatar({ buffer, guestId, festivalId, eventId, expectedOpenFestival, declaredMime = null, offsetX = 0, offsetY = 0, zoom = 1 }) {
  if (!festivalId || FESTIVAL_IDS[eventId] !== festivalId) throw new Error('Missing avatar event context');
  const detectedMime = validateMagicBytesBuffer(buffer, declaredMime);

  fs.mkdirSync(config.storageDir, { recursive: true });
  fs.mkdirSync(config.tempDir, { recursive: true });

  const assetId = `avt_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
  const tempInputPath = path.join(config.tempDir, `${assetId}.raw`);
  const out128Path = path.join(config.storageDir, `${assetId}_128.webp`);
  const out256Path = path.join(config.storageDir, `${assetId}_256.webp`);

  try {
    fs.writeFileSync(tempInputPath, buffer);
    const payload = JSON.stringify({
      inputPath: tempInputPath,
      out128: out128Path,
      out256: out256Path,
      offsetX: Number(offsetX) || 0,
      offsetY: Number(offsetY) || 0,
      zoom: Number(zoom) || 1,
    });

    const stdout = execFileSync('python3', [PYTHON_PROCESSOR, payload], {
      encoding: 'utf8',
      timeout: 15000,
    });
    const result = JSON.parse(stdout.trim());
    if (!result.ok) {
      throw new Error(result.error || 'ไม่สามารถประมวลผลรูปภาพได้');
    }

    await assertStillActive(eventId, expectedOpenFestival);
    const { doc } = await db.insert(
      'avatars',
      {
        id: assetId,
        festivalId,
        guestId,
        mimeType: detectedMime,
        originalSize: buffer.length,
        cropParams: {
          offsetX: Number(offsetX) || 0,
          offsetY: Number(offsetY) || 0,
          zoom: Number(zoom) || 1,
        },
        thumb128File: `${assetId}_128.webp`,
        thumb256File: `${assetId}_256.webp`,
      },
    );

    return doc;
  } catch (err) {
    // Clean up any partial files
    if (fs.existsSync(out128Path)) fs.unlinkSync(out128Path);
    if (fs.existsSync(out256Path)) fs.unlinkSync(out256Path);
    if (err.statusCode) throw err;
    let msg = err.message || 'Image processing error';
    if (err.stdout) {
      try {
        const parsed = JSON.parse(err.stdout.toString());
        if (parsed.error) msg = parsed.error;
      } catch (_) {}
    }
    throw new Error(msg);
  } finally {
    // Always delete temporary original image immediately after thumbnail generation
    if (fs.existsSync(tempInputPath)) {
      try {
        fs.unlinkSync(tempInputPath);
      } catch (_) {}
    }
  }
}

async function getAvatarFilePath(avatarAssetId, size = '128', festivalId) {
  if (!festivalId) return null;
  const asset = await db.findById('avatars', avatarAssetId, festivalId);
  if (!matchesFestival(asset, festivalId)) return null;
  const filename = size === '256' ? asset.thumb256File : asset.thumb128File;
  if (filename !== `${avatarAssetId}_${size}.webp`) return null;
  if (!/^avt_[a-z0-9]+_[a-f0-9]{12}_(?:128|256)\.webp$/i.test(filename || '')) return null;
  try {
    const storageRoot = fs.realpathSync(config.storageDir);
    const fullPath = fs.realpathSync(path.join(storageRoot, filename));
    if (!fullPath.startsWith(`${storageRoot}${path.sep}`)) return null;
    return fullPath;
  } catch (_) {
    return null;
  }
}

async function deleteAvatarAsset(avatarAssetId, festivalId) {
  if (!avatarAssetId || !festivalId) return false;
  const asset = await db.findById('avatars', avatarAssetId, festivalId);
  if (!matchesFestival(asset, festivalId)) return false;
  // The file can only be removed when no reference, even a malformed foreign one, remains.
  if (await db.collection('releases').countDocuments({ avatarAssetId })) return false;
  const removed = await db.collection('avatars').deleteOne({ _id: avatarAssetId, ...festivalFilter(festivalId) });
  if (!removed.deletedCount) return false;
  for (const f of [asset.thumb128File, asset.thumb256File]) {
    if (f && f.startsWith(`${avatarAssetId}_`) && /^avt_[a-z0-9]+_[a-f0-9]{12}_(?:128|256)\.webp$/i.test(f)) {
      const p = path.join(config.storageDir, f);
      if (fs.existsSync(p) && path.dirname(path.resolve(p)) === path.resolve(config.storageDir)) {
        try {
          fs.unlinkSync(p);
        } catch (_) {}
      }
    }
  }
  return true;
}

module.exports = {
  validateMagicBytesBuffer,
  processAndStoreAvatar,
  getAvatarFilePath,
  deleteAvatarAsset,
};
