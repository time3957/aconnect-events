// The global selector still lives on the original Loy festival document.
const FESTIVAL_IDS = Object.freeze({ loykrathong: 'fest_loy_krathong_v1', 'xmas-2027': 'fest_xmas_2027' });
const GLOBAL_CONFIG_ID = FESTIVAL_IDS.loykrathong;

function contextError(statusCode, code, activeEventId) {
  return Object.assign(new Error(code), { statusCode, code, activeEventId });
}

function festivalFilter(festivalId) {
  if (typeof festivalId !== 'string' || !festivalId) throw contextError(400, 'INVALID_FESTIVAL');
  if (festivalId !== GLOBAL_CONFIG_ID) return { festivalId };
  return { $or: [
    { festivalId },
    { festivalId: { $exists: false }, eventId: { $exists: false } },
  ] };
}

function matchesFestival(doc, festivalId) {
  if (!doc || !festivalId) return false;
  return doc.festivalId === festivalId ||
    (festivalId === GLOBAL_CONFIG_ID && !Object.hasOwn(doc, 'festivalId') && !Object.hasOwn(doc, 'eventId'));
}

// Legacy client keys are at most 80 characters. A longer namespace is disjoint
// from every legacy key, including keys that resemble the new prefix.
function scopedKey(festivalId, key) {
  if (!key || festivalId === GLOBAL_CONFIG_ID) return key;
  return 'festival:' + require('node:crypto').createHash('sha512').update(JSON.stringify([festivalId, key])).digest('hex');
}

function isChristmas(id) {
  return typeof id === 'string' && /^fest_xmas_[0-9]{4}$/.test(id);
}

async function resolveFestival(eventId, selected) {
  if (!Object.hasOwn(FESTIVAL_IDS, eventId)) throw contextError(400, 'INVALID_EVENT');
  const {db}=require('../db/database');
  let festivalId = FESTIVAL_IDS[eventId];
  let festival = await db.findById('festivals', festivalId);
  if(eventId==='xmas-2027' && festival?.id===festivalId){
    const next=selected ?? festival.activeSeasonId ?? festivalId;
    if(!isChristmas(next))throw contextError(400,'INVALID_SEASON');
    if(next!==festivalId){
      festivalId=next;
      festival=await db.findById('festivals',festivalId);
    }
  }
  if (!festival || festival.id !== festivalId || (festival.eventId !== undefined && festival.eventId !== eventId)) {
    throw contextError(503, 'EVENT_CONFIG_NOT_FOUND');
  }
  return festival;
}

function assertExpectedEvent(req, query, eventId, body, resolvedId) {
  const headers = req?.headers || {};
  for (const key of ['eventId', 'expectedEventId', 'managementEventId', 'festivalId']) {
    const expected = key === 'festivalId' ? (resolvedId || FESTIVAL_IDS[eventId]) : eventId;
    const values = query?.getAll?.(key) || [];
    if (body && Object.hasOwn(body, key)) values.push(body[key]);
    if (values.some(value => value !== expected)) throw contextError(409, 'EVENT_MODULE_INACTIVE', eventId);
  }
  for (const name of ['x-expected-event-id','x-management-event-id','x-event-id']) {
    if (headers[name] !== undefined && headers[name] !== eventId) throw contextError(409, 'EVENT_MODULE_INACTIVE', eventId);
  }
}

async function resolveContext(eventId, req, query, management = false) {
  const event = require('./eventPageService').ACTIVE_EVENTS.find(item => item.id === eventId);
  if (!event) throw contextError(400, 'INVALID_EVENT');

  // Administration may prepare a configured Christmas festival without publishing it.
  if (event.moduleStatus !== 'READY' && !(management && eventId === 'xmas-2027')) {
    throw contextError(409, 'EVENT_MODULE_INACTIVE', eventId);
  }
  let festival;
  try {
    const selected=management && eventId==='xmas-2027' ? query?.get('season') : undefined;
    festival=await resolveFestival(eventId,selected);
    assertExpectedEvent(req,query,eventId,undefined,festival.id);
    const expected=req?.headers?.['x-expected-season'];
    if(expected && expected!==festival.id)throw contextError(409,'EVENT_MODULE_INACTIVE',eventId);
  }
  catch (error) {
    if (!management && eventId === 'xmas-2027' && error.code === 'EVENT_CONFIG_NOT_FOUND')
      throw contextError(409, 'EVENT_MODULE_INACTIVE', eventId);
    throw error;
  }
  if (eventId === 'xmas-2027' && (festival.eventId !== eventId ||
      !festival.settings?.activities?.ORNAMENT || !festival.settings?.activities?.FIREWORK)) {
    throw contextError(409, 'EVENT_MODULE_INACTIVE', eventId);
  }
  return { eventId, festivalId: festival.id, festival };
}

async function resolveActiveContext(req, query) {
  let eventId;
  try { eventId = await require('./eventPageService').getActiveEventId(); }
  catch { throw contextError(503, 'ACTIVE_EVENT_UNAVAILABLE'); }
  return resolveContext(eventId, req, query);
}

async function assertStillActive(eventId, expectedOpenFestival) {
  const current = await resolveActiveContext();
  if (current.eventId !== eventId) throw contextError(409, 'EVENT_MODULE_INACTIVE', current.eventId);
  if (expectedOpenFestival && eventId === 'xmas-2027') {
    const { festival } = current;
    const { christmasScheduledStatus } = require('./festivalScheduleService');
    if (festival.id !== expectedOpenFestival.id || festival.status !== 'OPEN' || christmasScheduledStatus(festival) !== 'OPEN' ||
        festival.updatedAt !== expectedOpenFestival.updatedAt) {
      throw contextError(409, 'FESTIVAL_SETTINGS_CHANGED', eventId);
    }
  }
}

// Call only after verifyAdminRequest. The original admin API manages Loy by default.
function resolveManagementContext(req, query) {
  const eventId = query?.get('eventId') ?? query?.get('managementEventId') ?? req?.headers?.['x-management-event-id'] ?? 'loykrathong';
  return resolveContext(eventId, req, query, true);
}

module.exports = { isChristmas, FESTIVAL_IDS, GLOBAL_CONFIG_ID, festivalFilter, matchesFestival, scopedKey,
  resolveFestival, resolveActiveContext, resolveManagementContext, assertExpectedEvent, assertStillActive, contextError };
