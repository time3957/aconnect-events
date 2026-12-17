const assert = require('node:assert/strict');
const test = require('node:test');
const { db } = require('../backend/src/db/database');
const { getSelectedLandingPage, setSelectedLandingPage } = require('../backend/src/services/eventPageService');
const { getLegacyEventsRedirect } = require('../backend/src/utils/eventRoutes');

const festival = { id: 'fest_loy_krathong_v1', settings: {} };
const originalFindById = db.findById;
const originalFindAll = db.findAll;
const originalUpdate = db.update;

db.findById = async (name, id) => name === 'festivals' && id === festival.id ? structuredClone(festival) : null;
db.findAll = async (name) => name === 'festivals' ? [structuredClone(festival)] : [];
db.update = async (name, id, patch) => {
  assert.equal(name, 'festivals');
  assert.equal(id, festival.id);
  Object.assign(festival, structuredClone(patch));
  return structuredClone(festival);
};

test('defaults to the existing Loy Krathong page when no page is saved', async () => {
  assert.equal(await getSelectedLandingPage(), 'loykrathong');
});

test('maps the legacy page selection to Active Event without overwriting the migration source', async () => {
  await setSelectedLandingPage('xmas');
  assert.equal(festival.activeEventId, 'xmas-2027');
  assert.equal(festival.selectedLandingPage, undefined);
  assert.equal(await getSelectedLandingPage(), 'xmas');
});

test('rejects unsupported landing pages without changing the saved choice', async () => {
  await assert.rejects(setSelectedLandingPage('unknown'), { code: 'INVALID_EVENT_PAGE' });
  assert.equal(await getSelectedLandingPage(), 'xmas');
  assert.equal(festival.activeEventId, 'xmas-2027');
});

test('redirects the legacy application path to the new events URL while preserving the query string', () => {
  assert.equal(getLegacyEventsRedirect('/loykrathong/', '?release=release_123', '/events'), '/events/?release=release_123');
});

test('does not redirect unrelated paths or the configured events path', () => {
  assert.equal(getLegacyEventsRedirect('/api/health', '', '/events'), null);
  assert.equal(getLegacyEventsRedirect('/events/', '', '/events'), null);
});

test.after(() => {
  db.findById = originalFindById;
  db.findAll = originalFindAll;
  db.update = originalUpdate;
});
