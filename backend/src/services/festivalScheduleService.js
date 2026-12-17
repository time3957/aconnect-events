const { isChristmas, FESTIVAL_IDS } = require('./eventContextService');
const { db } = require('../db/database');
const { socketService } = require('./socketService');

const AUTO_CLOSE_INTERVAL_MS = 60 * 1000;

function isFestivalDueToClose(festival, now = new Date()) {
  if (!festival || festival.status !== 'OPEN' || festival.statusSource === 'MANUAL' || !festival.endAt) return false;
  const endAt = Date.parse(festival.endAt);
  return Number.isFinite(endAt) && endAt <= now.getTime();
}

// Christmas uses a half-open interval. Manual state stays in effect until AUTO is explicitly restored.
function christmasScheduledStatus(festival, now = new Date()) {
  if (festival.statusSource !== 'AUTO') return festival.status;
  const start = Date.parse(festival.startAt);
  const end = Date.parse(festival.endAt);
  return start <= now.getTime() && now.getTime() < end ? 'OPEN' : 'CLOSED';
}

async function applyChristmasSchedule(festival, now) {
  if (festival.eventId !== 'xmas-2027') return festival;
  const status = christmasScheduledStatus(festival, now);
  if (status === festival.status) return festival;

  // Match the observed schedule and override in the same write. A competing scheduler
  // or changed manual state must not produce a second notification or audit record.
  const updatedAt = now.toISOString();
  const session = db.client.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      result = await db.collection('festivals').findOneAndUpdate({
        _id: festival.id, eventId: festival.eventId, statusSource: 'AUTO',
        status: festival.status, startAt: festival.startAt, endAt: festival.endAt,
      }, { $set: { status, updatedAt } }, { returnDocument: 'after', session });
      if (!result) return;
      const id = db.genId('aud');
      await db.collection('audit_logs').insertOne({
        _id: id, id, scope: 'festival', eventId: festival.eventId, festivalId: festival.id,
        adminId: null, adminUsername: 'scheduler', action: 'FESTIVAL_AUTO_' + status,
        targetType: 'festival', targetId: festival.id, details: { from: festival.status, status },
        createdAt: updatedAt, updatedAt, ...db._testRunFields(),
      }, { session });
    });
  } finally {
    await session.endSession();
  }
  if (!result) return db.findById('festivals', festival.id);
  socketService.emit('festival:settings:updated', { status }, festival.id);
  return db._document(result);
}

async function closeFestivalIfDue(festival, now = new Date()) {
  if (isChristmas(festival?.id)) return applyChristmasSchedule(festival, now);
  if (!isFestivalDueToClose(festival, now)) return festival;

  const closedAt = now.toISOString();
  const result = await db.collection('festivals').findOneAndUpdate(
    {
      _id: festival.id,
      status: 'OPEN',
      statusSource: { $ne: 'MANUAL' },
      endAt: { $lte: closedAt },
    },
    { $set: { status: 'CLOSED', statusSource: 'AUTO', updatedAt: closedAt } },
    { returnDocument: 'after' }
  );

  if (!result) return (await db.findById('festivals', festival.id)) || festival;
  const { _id, ...closedFestival } = result;
  socketService.emit('festival:settings:updated', { status: closedFestival.status }, festival.id);
  return { ...closedFestival, id: closedFestival.id || String(_id) };
}

async function closeDueFestivals() {
  const festivals = await db.findAll('festivals');
  const results = await Promise.allSettled(festivals.map(festival => {
    const eventId = isChristmas(festival.id) ? 'xmas-2027' : Object.keys(FESTIVAL_IDS).find(key => FESTIVAL_IDS[key] === festival.id);
    if (eventId && (festival.eventId === undefined || festival.eventId === eventId)) return closeFestivalIfDue(festival);
  }));
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
}

function startFestivalAutoClose() {
  const timer = setInterval(async () => {
    try {
      await closeDueFestivals();
    } catch (error) {
      console.error(`[Festival schedule] Automatic closure failed: ${error.message}`);
    }
  }, AUTO_CLOSE_INTERVAL_MS);
  timer.unref();
  return timer;
}

module.exports = { christmasScheduledStatus, closeDueFestivals, isFestivalDueToClose, closeFestivalIfDue, startFestivalAutoClose };
