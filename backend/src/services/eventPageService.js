const { FESTIVAL_IDS, GLOBAL_CONFIG_ID } = require('./eventContextService');
const { db } = require('../db/database');

const DEFAULT_LANDING_PAGE = 'loykrathong';
const DEFAULT_ACTIVE_EVENT_ID = 'loykrathong';
const LANDING_PAGES = Object.freeze([
  Object.freeze({ id: 'loykrathong', label: 'Loy Krathong' }),
  Object.freeze({ id: 'xmas', label: 'Xmas' }),
]);
const ACTIVE_EVENTS = Object.freeze([
  Object.freeze({ id: 'loykrathong', label: 'Loy Krathong', moduleStatus: 'READY' }),
  Object.freeze({ id: 'xmas-2027', label: 'Xmas', moduleStatus: 'READY' }),
]);

async function configuredEvents() {
  const id = FESTIVAL_IDS['xmas-2027'];
  let festival = await db.findById('festivals',id);
  if (festival?.id !== id || festival.eventId !== 'xmas-2027') return ACTIVE_EVENTS;
  if(festival.activeSeasonId)festival=await require('./eventContextService').resolveFestival('xmas-2027');
  const label = require('./christmasDisplay').label(festival);
  return ACTIVE_EVENTS.map(event=>event.id===festival.eventId ? {...event,label,seasonId:festival.id} : event);
}

function isLandingPageId(value) {
  return LANDING_PAGES.some((page) => page.id === value);
}

function isActiveEventId(value) {
  return ACTIVE_EVENTS.some((event) => event.id === value);
}

function legacyLandingPageToActiveEventId(value) {
  if (value === 'loykrathong') return 'loykrathong';
  if (value === 'xmas' || value === 'xmas-2027') return 'xmas-2027';
  return null;
}

function activeEventIdToLegacyLandingPage(value) {
  if (value === 'loykrathong') return 'loykrathong';
  if (value === 'xmas-2027') return 'xmas';
  return null;
}

function legacyLandingPageToActiveEvent(value) {
  return legacyLandingPageToActiveEventId(value);
}

async function getFestivalConfig() {
  const config = await db.findById('festivals', GLOBAL_CONFIG_ID);
  return config?.id === GLOBAL_CONFIG_ID && (config.eventId === undefined || config.eventId === 'loykrathong') ? config : null;
}

async function getSelectedLandingPage(festivalOverride = null) {
  const festival = festivalOverride || await getFestivalConfig();
  const mappedActiveId = activeEventIdToLegacyLandingPage(festival?.activeEventId);
  if (mappedActiveId) return mappedActiveId;
  return isLandingPageId(festival?.selectedLandingPage)
    ? festival.selectedLandingPage
    : DEFAULT_LANDING_PAGE;
}

async function setSelectedLandingPage(pageId, festivalToUpdate = null) {
  if (!isLandingPageId(pageId)) {
    const error = new Error('เลือกหน้าเทศกาลไม่ถูกต้อง');
    error.code = 'INVALID_EVENT_PAGE';
    throw error;
  }

  return setActiveEventId(legacyLandingPageToActiveEventId(pageId), festivalToUpdate);
}

async function ensureActiveEventConfig() {
  const festival = await getFestivalConfig();
  if (!festival) {
    const error = new Error('ไม่พบการตั้งค่าเทศกาล');
    error.code = 'EVENT_CONFIG_NOT_FOUND';
    throw error;
  }
  if (festival.activeEventId !== undefined) {
    return festival;
  }

  const activeEventId = legacyLandingPageToActiveEventId(festival.selectedLandingPage) || DEFAULT_ACTIVE_EVENT_ID;
  return db.update('festivals', festival.id, { activeEventId });
}

async function getActiveEventId() {
  const festival = await getFestivalConfig();
  if (!festival || !isActiveEventId(festival.activeEventId)) {
    const error = new Error('ไม่พบค่า Active Event ที่ถูกต้อง');
    error.code = 'ACTIVE_EVENT_NOT_CONFIGURED';
    throw error;
  }
  return festival.activeEventId;
}

async function setActiveEventId(eventId, festivalToUpdate = null) {
  if (!isActiveEventId(eventId)) {
    const error = new Error('เลือกเทศกาลไม่ถูกต้อง');
    error.code = 'INVALID_ACTIVE_EVENT';
    throw error;
  }

  const festival = await getFestivalConfig();
  if (!festival) {
    const error = new Error('ไม่พบการตั้งค่าเทศกาล');
    error.code = 'EVENT_CONFIG_NOT_FOUND';
    throw error;
  }

  const saved = await db.update('festivals', festival.id, { activeEventId: eventId });
  return saved;
}

module.exports = {
  DEFAULT_LANDING_PAGE,
  DEFAULT_ACTIVE_EVENT_ID,
  LANDING_PAGES,
  ACTIVE_EVENTS, configuredEvents,
  isLandingPageId,
  isActiveEventId,
  activeEventIdToLegacyLandingPage,
  legacyLandingPageToActiveEvent,
  getSelectedLandingPage,
  setSelectedLandingPage,
  ensureActiveEventConfig,
  getActiveEventId,
  setActiveEventId,
};
