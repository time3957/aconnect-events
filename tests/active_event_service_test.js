const assert = require('node:assert/strict');
const test = require('node:test');
const { db } = require('../backend/src/db/database');
const { ensureActiveEventConfig, getActiveEventId, setActiveEventId } = require('../backend/src/services/eventPageService');

let festival;
const original = { findById: db.findById, findAll: db.findAll, update: db.update };
let updates;

function resetFestival(overrides = {}) {
  festival = {
    id: 'fest_loy_krathong_v1',
    selectedLandingPage: 'xmas',
    status: 'CLOSED',
    settings: { maxReleasesPerTypePerGuest: 3 },
    ...structuredClone(overrides),
  };
  updates = [];
}

db.findById = async (name, id) => name === 'festivals' && id === festival.id ? structuredClone(festival) : null;
db.findAll = async (name) => name === 'festivals' ? [structuredClone(festival)] : [];
db.update = async (name, id, patch) => {
  assert.equal(name, 'festivals');
  assert.equal(id, festival.id);
  updates.push(structuredClone(patch));
  festival = { ...festival, ...structuredClone(patch) };
  return structuredClone(festival);
};

test('migration maps the currently selected Xmas page and preserves operational settings', async () => {
  resetFestival({ selectedLandingPage: 'xmas' });
  await ensureActiveEventConfig();
  assert.equal(festival.activeEventId, 'xmas-2027');
  assert.equal(festival.selectedLandingPage, 'xmas');
  assert.equal(festival.status, 'CLOSED');
  assert.deepEqual(festival.settings, { maxReleasesPerTypePerGuest: 3 });
  assert.deepEqual(Object.keys(updates[0]), ['activeEventId']);
});

test('migration defaults to Loy Krathong only when no saved selection exists', async () => {
  resetFestival({ selectedLandingPage: undefined });
  delete festival.selectedLandingPage;
  await ensureActiveEventConfig();
  assert.equal(festival.activeEventId, 'loykrathong');
});

test('existing Active Event is authoritative and migration is idempotent', async () => {
  resetFestival({ activeEventId: 'xmas-2027', selectedLandingPage: 'loykrathong' });
  await ensureActiveEventConfig();
  assert.equal(await getActiveEventId(), 'xmas-2027');
  assert.equal(updates.length, 0);
});

test('invalid explicit Active Event is not silently replaced by legacy or default values', async () => {
  resetFestival({ activeEventId: 'unsupported', selectedLandingPage: 'xmas' });
  await ensureActiveEventConfig();
  assert.equal(festival.activeEventId, 'unsupported');
  assert.equal(updates.length, 0);
  await assert.rejects(getActiveEventId(), { code: 'ACTIVE_EVENT_NOT_CONFIGURED' });
});

test('Active Event persists independently of legacy page and Festival Operational Status', async () => {
  resetFestival({ activeEventId: 'loykrathong', selectedLandingPage: 'loykrathong', status: 'OPEN' });
  await setActiveEventId('xmas-2027');
  assert.equal(festival.activeEventId, 'xmas-2027');
  assert.equal(festival.selectedLandingPage, 'loykrathong');
  assert.equal(festival.status, 'OPEN');
  assert.equal(await getActiveEventId(), 'xmas-2027');
});

test('unsupported Active Event is rejected without changing persisted state', async () => {
  resetFestival({ activeEventId: 'loykrathong' });
  await assert.rejects(setActiveEventId('unknown'), { code: 'INVALID_ACTIVE_EVENT' });
  assert.equal(festival.activeEventId, 'loykrathong');
  assert.equal(updates.length, 0);
});

test.after(() => {
  db.findById = original.findById;
  db.findAll = original.findAll;
  db.update = original.update;
});
