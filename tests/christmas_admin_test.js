const test = require('node:test');
const assert = require('node:assert/strict');
const { db } = require('../backend/src/db/database');
const context = require('../backend/src/services/eventContextService');
const { socketService } = require('../backend/src/services/socketService');
const eventId = 'xmas-2027';
const festivalId = context.FESTIVAL_IDS[eventId];
const festival = { id: festivalId, eventId, title: 'Christmas', status: 'CLOSED', statusSource: 'MANUAL',
  settings: { eventCodeHash: 'test-hash', eventCodeSalt: 'test-salt' } };
const releases = ['ORNAMENT', 'FIREWORK'].map((type, i) => ({
  id: 'wish' + i, type, festivalId, employeeId: ' 001a ', normalizedEmployeeId: '001A',
  nickname: '=test', wishText: 'Celebrate', moderationStatus: 'APPROVED', visibility: 'PUBLIC',
  avatarAssetId: 'photo', avatarConsent: true, avatarModerationStatus: 'PENDING', templateId: 'star',
}));
const logs = [];
const events = [];
const templates = [];
require('../backend/src/middleware/auth').verifyAdminRequest = async () => ({ id: 'admin', username: 'test' });
context.resolveManagementContext = async () => ({ eventId, festivalId, festival });
db.findAll = async (name, predicate) => ({ templates, reports: [] })[name].filter(predicate);
db.findById = async (name, id, scope) => ({ releases, templates })[name].find(r => r.id === id && r.festivalId === scope);
db.insert = async (name, doc) => {
  ({ audit_logs: logs, templates })[name].push(doc);
  return { doc };
};
db.update = async (name, id, patch, scope) => Object.assign(name === 'festivals' ? festival : await db.findById(name, id, scope), patch);
db.updateRelease = (id, patch, scope) => db.update('releases', id, patch, scope);
socketService.emit = (...args) => events.push(args);
socketService.broadcastStats = async id => assert.equal(id, festivalId);
const { handleAdminRoutes } = require('../backend/src/routes/adminRoutes');
function call(path, method = 'GET', body = {}, res = {}) {
  const [route, query] = path.split('?');
  return handleAdminRoutes({ method, headers: {} }, res, '/api/admin/' + route, new URLSearchParams(query),
    (_, status, payload) => ({ status, ...payload }), async () => body);
}

test('admin settings redact secrets', async () => {
  const response = await call('settings');
  assert.equal(response.festival.settings.hasEventCodeConfigured, true);
  assert.doesNotMatch(JSON.stringify(response), /test-(hash|salt)/);
  assert.equal(response.festival.eventId, eventId);
});

test('settings manage messages, avatars and presets through one audited event mutation', async () => {
  const body = { title: 'New year', welcomeMessage: 'Welcome', settings: {
    avatars: [{ id: 'avatar_star', name: 'Star', isActive: true, sortOrder: 1 }],
    presetWishes: [{ id: 'happy', type: 'FIREWORK', wishText: 'Happy New Year', sortOrder: 0, isActive: true }],
  } };
  const result = await call('settings', 'PATCH', body);
  assert.equal(result.status, 200);
  assert.equal(result.festival.title, body.title);
  assert.equal(result.festival.welcomeMessage, body.welcomeMessage);
  assert.deepEqual(result.festival.settings.avatars, body.settings.avatars);
  assert.deepEqual(result.festival.settings.presetWishes, body.settings.presetWishes);
  assert.equal(logs.at(-1).action, 'UPDATE_SETTINGS');
  assert.doesNotMatch(JSON.stringify([logs, result]), /test-(hash|salt)/);
});

test('both activities support create, reorder, disable and scoped audit', async () => {
  for (const type of ['ORNAMENT', 'FIREWORK']) {
    const id = type.toLowerCase() + '_star';
    const created = await call('templates', 'POST', { id, type, name: 'Star', asset: 'star', preview: 'star' });
    assert.equal(created.template.type, type);
    assert.equal(created.template.festivalId, festivalId);
    const edited = await call('templates/' + id, 'PATCH', { sortOrder: 0, isActive: false });
    assert.equal(edited.template.sortOrder, 0);
    assert.equal(edited.template.isActive, false);
    assert.equal(logs.at(-1).eventId, eventId);
    assert.equal(logs.at(-1).festivalId, festivalId);
  }
  assert.equal((await call('templates?type=FIREWORK')).templates.length, 1);
  assert.equal((await call('templates', 'POST', { type: 'LANTERN' })).status, 400);
});

test('moderation validates activity and only broadcasts safe identifiers', async () => {
  assert.equal((await call('releases/wish0', 'PATCH', { type: 'FIREWORK', moderationStatus: 'HIDDEN' })).status, 400);
  const response = await call('releases/wish0', 'PATCH', { avatarModerationStatus: 'REJECTED' });
  assert.equal(response.release.moderationStatus, 'APPROVED');
  assert.equal(response.release.avatarModerationStatus, 'REJECTED');
  assert.deepEqual(events.at(-1), ['festival:release:moderated', { releaseId: 'wish0', type: 'ORNAMENT', action: 'WISH_UPDATED' }, festivalId]);
  assert.equal(logs.at(-1).action, 'MODERATE_RELEASE');
});

test('participation export keeps raw rows, guards formulas, scopes activity and Bangkok dates', async () => {
  let output = '';
  const res = { writeHead() {}, write(chunk) { output += chunk; return true; }, end() {}, destroy(error) { throw error; } };
  db.collection = () => ({ find(filter, { projection }) {
    assert.equal(filter.festivalId, festivalId);
    assert.equal(filter.type, 'ORNAMENT');
    assert.equal(filter.createdAt.$gte, '2026-12-23T17:00:00.000Z');
    assert.equal(projection.wishText, 1);
    return { sort() { return this; }, batchSize() { return [releases[0]]; } };
  } });
  await call('participation/export/submissions.csv?type=ORNAMENT&from=2026-12-24&to=2026-12-25', 'GET', {}, res);
  assert.match(output, /"' 001a "/);
  assert.match(output, /"'=test"/);
  assert.match(output, /"ORNAMENT"/);
  assert.match(output, /"Celebrate"/);
  assert.equal((await call('participation/export/submissions.csv?type=KRATHONG')).status, 400);
});

test('public stats restrict visibility and admin aggregates use normalized IDs', async () => {
  const { christmasStats } = require('../backend/src/services/christmasStats');
  let pipeline;
  db.collection = () => ({ aggregate(p) { pipeline = p; return { toArray: async () => [] }; } });
  assert.deepEqual(await christmasStats(festivalId), { totalWishes: 0, ornamentCount: 0, fireworkCount: 0 });
  assert.equal(pipeline[0].$match.festivalId, festivalId);
  assert.equal(pipeline[0].$match.moderationStatus, 'APPROVED');
  assert.deepEqual(pipeline[0].$match.visibility.$in.sort(), ['ANONYMOUS', 'AVATAR_ONLY', 'PUBLIC']);
  assert.doesNotMatch(JSON.stringify(pipeline), /guestId|employeeId/i);
  const stats = await christmasStats(festivalId, true);
  assert.equal(stats.uniqueEmployeeIds, 0);
  assert.match(JSON.stringify(pipeline), /normalizedEmployeeId/);
});

test('Christmas audit query is bounded, explicitly scoped and omits private details', async () => {
  const expected = { scope: 'festival', eventId, festivalId };
  db.collection = name => {
    assert.equal(name, 'audit_logs');
    return {
      countDocuments: async filter => { assert.deepEqual(filter, expected); return 2; },
      find(filter) {
        assert.deepEqual(filter, expected);
        return {
          sort() { return this; },
          skip(n) { assert.equal(n, 1); return this; },
          limit(n) { assert.equal(n, 1); return this; },
          toArray: async () => [{ ...expected, action: 'UPDATE_SETTINGS', details: { private: 'secret' } }],
        };
      },
    };
  };
  const result = await call('audit-logs?scope=event&eventId=xmas-2027&limit=1&offset=1');
  assert.equal(result.total, 2);
  assert.equal(result.logs[0].eventId, eventId);
  assert.doesNotMatch(JSON.stringify(result), /secret/);
});

test('private moderation never broadcasts and owner deletions cannot be undone', async () => {
  const before = events.length;
  releases[1].visibility = 'PRIVATE';
  const hidden = await call('releases/wish1', 'PATCH', { moderationStatus: 'HIDDEN' });
  assert.equal(hidden.release.moderationStatus, 'HIDDEN');
  assert.equal(events.length, before);
  releases[1].ownerDeletedAt = new Date().toISOString();
  assert.equal((await call('releases/wish1', 'PATCH', { moderationStatus: 'APPROVED' })).status, 404);
  assert.equal(events.length, before);
});

test('admin releases use scoped pagination, escaped search and preview link', async () => {
  db.collection = name => {
    assert.equal(name, 'releases');
    return {
      countDocuments: async filter => { assert.equal(filter.festivalId, festivalId); return 5; },
      find(filter, options) {
        assert.equal(filter.festivalId, festivalId);
        assert.equal(filter.type, 'ORNAMENT');
        assert.equal(filter.avatarModerationStatus, 'PENDING');
        assert.equal(filter.$or[0].nickname.$regex, '\\.\\*');
        assert.equal(options.projection.normalizedEmployeeId, 0);
        return {
          sort() { return this; },
          skip(n) { assert.equal(n, 2); return this; },
          limit(n) { assert.equal(n, 2); return this; },
          toArray: async () => [{ ...releases[0], avatarModerationStatus: 'PENDING' }],
        };
      },
    };
  };
  const result = await call('releases?type=ORNAMENT&page=2&pageSize=2&pendingAvatar=true&q=.*');
  assert.equal(result.total, 5);
  assert.equal(result.releases[0].adminAvatarPreviewUrl, '/api/admin/avatars/photo/256?eventId=xmas-2027');
  assert.equal((await call('releases?type=LANTERN')).status, 400);
});

test('Avatar trash requires current usage confirmation and protects the last active choice', async t=>{
  const id='item_11_22_33', row={id,name:'Santa',isActive:true,sortOrder:2};
  const previous=festival.settings.avatars;
  t.after(()=>{festival.settings.avatars=previous;delete festival.avatarTrash;});
  festival.settings.avatars=[row];
  const writes=[];
  t.mock.method(db,'collection',name=>({
    async countDocuments(filter){
      assert.equal(name,'releases');
      assert.deepEqual(filter,{festivalId,defaultAvatarId:id});
      return 2;
    },
    async updateOne(filter,update){
      assert.equal(name,'festivals');
      assert.equal(filter._id,festivalId);
      assert.equal(filter.eventId,eventId);
      writes.push(update);
      return {matchedCount:1};
    }
  }));
  const remove=confirmCount=>call('settings/avatar/remove','POST',{id,confirmCount});
  assert.equal((await remove(2)).status,409);
  const builtin={id:'avatar_cat',isActive:true};
  festival.settings.avatars.push(builtin);
  assert.equal((await call('settings/avatar/remove','POST',{id:builtin.id})).status,400);
  assert.equal((await remove(1)).status,409);
  assert.equal(writes.length,0);
  assert.equal((await remove(2)).status,200);
  festival.avatarTrash=[writes[0].$push.avatarTrash];
  festival.settings.avatars=[builtin];
  assert.equal((await call('settings/avatar/restore','POST',{id})).status,200);
  assert.deepEqual(writes[1].$push['settings.avatars'],row);
});
