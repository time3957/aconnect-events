const { db } = require('../db/database');
const { projectReleaseForViewer } = require('../models/schemas');
const { contextError } = require('./eventContextService');

const TYPES = ['ORNAMENT', 'FIREWORK'];
function requireActivity(release, query, body) {
  if (!release) return;
  if (!TYPES.includes(release.type)) throw contextError(404, 'WISH_NOT_FOUND');
  for (const type of [...query.getAll('type'), body?.type, body?.activityType]) {
    if (type !== undefined && type !== release.type) throw contextError(409, 'ACTIVITY_MISMATCH');
  }
}

// Only the signed guest cookie determines whose reservations can be read.
async function participation(festivalId, guestId, query) {
  if (query.has('releaseId')) {
    const release = await db.collection('releases').findOne(
      { _id: query.get('releaseId'), festivalId, guestId }, { projection: { type: 1 } });
    if (!release) throw contextError(404, 'WISH_NOT_FOUND');
    requireActivity(release, query);
  }
  return { remaining: await db.christmasQuota(festivalId, guestId) };
}

async function wishPage(festivalId, guestId, query, mine = false) {
  const type = query.get('type');
  if (type !== null && !TYPES.includes(type)) throw contextError(400, 'INVALID_ACTIVITY');
  const limit = Math.min(60, Math.max(1, Number.parseInt(query.get('limit'), 10) || 24));
  const filter = { festivalId, type: type || { $in: TYPES } };
  if (mine) Object.assign(filter, { guestId, moderationStatus: { $ne: 'DELETED' } });
  else Object.assign(filter, { moderationStatus: 'APPROVED', visibility: { $in: ['PUBLIC','AVATAR_ONLY','ANONYMOUS'] } });
  const cursor = query.get('cursor');
  if (cursor) {
    if (cursor.length > 320) throw contextError(400, 'INVALID_CURSOR');
    let date, id;
    try { [date, id] = JSON.parse(Buffer.from(cursor, 'base64url').toString()); }
    catch { throw contextError(400, 'INVALID_CURSOR'); }
    if (typeof date !== 'string' || !Number.isFinite(Date.parse(date)) || typeof id !== 'string' || !id) {
      throw contextError(400, 'INVALID_CURSOR');
    }
    filter.$or = [{ createdAt: { $lt: date } }, { createdAt: date, _id: { $lt: id } }];
  }
  const projection = { id:1, festivalId:1, type:1, templateId:1, nickname:1, wishText:1, visibility:1,
    moderationStatus:1, avatarAssetId:1, avatarModerationStatus:1, avatarConsent:1, defaultAvatarId:1,
    createdAt:1, updatedAt:1, heartCount:1, ...(mine ? { guestId:1, lookupCode:1 } : {}) };
  const rows = await db.collection('releases').find(filter,{projection}).sort({createdAt:-1,_id:-1}).limit(limit+1).toArray();
  const hasMore = rows.length > limit;
  if (hasMore) rows.pop();
  const last = rows.at(-1);
  const nextCursor = hasMore ? Buffer.from(JSON.stringify([last.createdAt,last._id])).toString('base64url') : null;
  return { releases: rows.map(row => projectReleaseForViewer(row, mine ? guestId : null)), nextCursor };
}
module.exports = { TYPES, requireActivity, participation, wishPage };
