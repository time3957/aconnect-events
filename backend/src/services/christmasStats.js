const { db } = require('../db/database');
const { isChristmas, FESTIVAL_IDS } = require('./eventContextService');

const publicVisibilities = ['PUBLIC', 'AVATAR_ONLY', 'ANONYMOUS'];
const countIf = (field, value) => ({ $sum: { $cond: [{ $eq: ['$' + field, value] }, 1, 0] } });
const distinct = field => [
  { $match: { [field]: { $type: 'string', $ne: '' } } },
  { $group: { _id: '$' + field } },
  { $count: 'count' },
];

// Admin history includes deleted submissions, matching the row-level CSV.
// Public counters aggregate only records that can appear in the public feed.
async function christmasStats(festivalId, isAdmin = false, filters = {}) {
  if (!isChristmas(festivalId)) throw new Error('INVALID_FESTIVAL');
  const match = { ...filters, festivalId, type: { $in: ['ORNAMENT', 'FIREWORK'] } };
  if (['ORNAMENT', 'FIREWORK'].includes(filters.type)) match.type = filters.type;
  const counts = {
    totalWishes: { $sum: 1 },
    ornamentCount: countIf('type', 'ORNAMENT'),
    fireworkCount: countIf('type', 'FIREWORK'),
  };
  if (!isAdmin) {
    match.moderationStatus = 'APPROVED';
    match.visibility = { $in: publicVisibilities };
  } else {
    Object.assign(counts, {
      visibleWishes: { $sum: { $cond: [{ $and: [
        { $eq: ['$moderationStatus', 'APPROVED'] }, { $in: ['$visibility', publicVisibilities] },
      ] }, 1, 0] } },
      hiddenWishes: countIf('moderationStatus', 'HIDDEN'),
      deletedWishes: countIf('moderationStatus', 'DELETED'),
      pendingWishes: countIf('moderationStatus', 'PENDING'),
      pendingPhotos: countIf('avatarModerationStatus', 'PENDING'),
      approvedPhotos: countIf('avatarModerationStatus', 'APPROVED'),
      rejectedPhotos: countIf('avatarModerationStatus', 'REJECTED'),
    });
  }
  const totals = [{ $group: { _id: null, ...counts } }];
  const pipeline = [{ $match: match }, ...(isAdmin ? [{ $facet: {
    totals,
    employees: distinct('normalizedEmployeeId'),
    guests: [
      { $match: { guestId: { $type: 'string', $ne: '' } } },
      { $group: { _id: '$guestId', types: { $addToSet: '$type' } } },
      { $group: {
        _id: null, unique: { $sum: 1 },
        ornament: { $sum: { $cond: [{ $in: ['ORNAMENT', '$types'] }, 1, 0] } },
        firework: { $sum: { $cond: [{ $in: ['FIREWORK', '$types'] }, 1, 0] } },
        both: { $sum: { $cond: [{ $eq: [{ $size: '$types' }, 2] }, 1, 0] } },
      } },
    ],
    templateUsage: [
      { $group: { _id: { templateId: '$templateId', type: '$type' }, count: { $sum: 1 } } },
      { $project: { _id: 0, templateId: '$_id.templateId', type: '$_id.type', count: 1 } },
      { $sort: { type: 1, templateId: 1 } },
    ],
  } }] : totals)];
  const [row] = await db.collection('releases').aggregate(pipeline).toArray();
  const result = isAdmin ? row?.totals?.[0] : row;
  const stats = Object.fromEntries(Object.keys(counts).map(key => [key, result?.[key] ?? 0]));
  if (isAdmin) Object.assign(stats, {
    uniqueEmployeeIds: row?.employees?.[0]?.count ?? 0,
    uniqueGuestSessions: row?.guests?.[0]?.unique ?? 0,
    guestsCompletedBoth: row?.guests?.[0]?.both ?? 0,
    participants: { ORNAMENT: row?.guests?.[0]?.ornament ?? 0, FIREWORK: row?.guests?.[0]?.firework ?? 0 },
    templateUsage: row?.templateUsage ?? [],
  });
  return stats;
}

module.exports = { christmasStats };
