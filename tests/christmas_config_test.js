const assert = require('node:assert/strict');
const test = require('node:test');
const { createChristmasFestival, initialTemplates, normalizeEmployeeId, validateChristmasRelease,
  publicChristmasConfig, patchChristmasSettings, templatePatch } = require('../backend/src/services/christmasConfig');
const { christmasScheduledStatus } = require('../backend/src/services/festivalScheduleService');

const invalid = { statusCode: 400 };
test('Christmas fixtures are independent, scoped and closed with separate catalogs', () => {
  const festival = createChristmasFestival();
  assert.equal(festival.status, 'CLOSED');
  assert.equal(festival.id, 'fest_xmas_2027');
  assert.equal(festival.settings.autoApproveAvatar, false);
  assert.equal(festival.settings.autoApproveText, true);
  for (const type of ['ORNAMENT', 'FIREWORK']) {
    const templates = initialTemplates().filter(t => t.type === type);
    assert.equal(templates.length, 8);
    assert.ok(templates.every(t => t.festivalId === festival.id && t.isActive && t.asset && t.preview));
    assert.equal(new Set(templates.map(t => t.id)).size, 8);
    festival.settings.activities[type].enabled = false;
    assert.equal(createChristmasFestival().settings.activities[type].enabled, true);
  }
});

test('employee IDs preserve leading zeros and distinct separators and reject unsafe types', () => {
  assert.equal(normalizeEmployeeId('  hr/0001  '), 'HR/0001');
  assert.equal(new Set(['HR-56163','hr/56163','HR_56163','HR 56163','HR56163'].map(normalizeEmployeeId)).size, 5);
  for (const value of [123, {}, 'HR\n123', '', '...', 'ß', 'a'.repeat(51)]) {
    assert.throws(() => normalizeEmployeeId(value), invalid);
  }
});

test('release checks activity, catalog scope, moderation, consent, privacy and preserves original ID', () => {
  const f = createChristmasFestival();
  const templates = new Map(initialTemplates().map(t => [t.id,t]));
  const body = { type: 'ORNAMENT', templateId: 'ornament_red_christmas_ball', nickname: 'Mae',
    employeeId: '  hr-003  ', wishText: 'Happy holidays!', visibility: 'PRIVATE' };
  const validate = patch => validateChristmasRelease({ ...body, ...patch }, templates, f);
  const result = validate({});
  assert.equal(result.valid, true);
  assert.equal(result.sanitized.employeeId, body.employeeId);
  assert.equal(result.sanitized.normalizedEmployeeId, 'HR-003');
  for (const bad of [{ type: 'FIREWORK' }, { nickname: '<b></b>' },
    { wishText: '<script>1</script>' }, { avatarAssetId: 'img' }, { visibility: 'INVALID' },
    { defaultAvatarId: 'unknown' }, { idempotencyKey: {} }]) assert.equal(validate(bad).valid, false);
  f.settings.requireEmployeeId = true; // Ignore obsolete stored settings.
  assert.equal(validate({employeeId:null}).valid,true);
  assert.equal(validate({ employeeId: undefined }).valid, true);
  assert.equal(validate({ employeeId: '  ' }).valid, true);
  f.settings.allowCustomWish = false;
  assert.equal(validate({}).valid, false);
  const preset = { presetWishId: f.settings.presetWishes.find(p => p.type === body.type).id, wishText: undefined };
  assert.equal(validate(preset).valid, true);
  templates.get(body.templateId).festivalId = 'other';
  assert.equal(validate(preset).valid, false);
});

test('settings validate code and catalogs, isolate credentials and reject arbitrary fields', () => {
  const f = createChristmasFestival();
  for (const settings of [{ requireEventCode: true }, { requireNickname: 0 }, { avatars: [] },
    { presetWishes: [{ id: 'a', type: 'ORNAMENT', wishText: '<script>' }] },
    { activities: { KRATHONG: { enabled: true } } }, { maxReleasesPerTypePerEmployee: 2 }]) {
    assert.throws(() => patchChristmasSettings(f, { settings }), invalid);
  }
  const patch = patchChristmasSettings(f, { settings: { newEventCode: 'test-code', requireEventCode: true,
    activities: { FIREWORK: { enabled: false } } } });
  assert.ok(patch.settings.eventCodeHash);
  assert.equal(f.settings.requireEventCode, false);
  const safe = publicChristmasConfig({ ...f, ...patch, activeEventId: 'other' });
  assert.equal(safe.settings.requireEventCode, true);
  assert.doesNotMatch(JSON.stringify(safe), /eventCodeHash|eventCodeSalt|test-code|activeEventId/);
  assert.ok(safe.settings.presetWishes.every(p => p.type === 'ORNAMENT'));
  assert.throws(() => templatePatch({ name: 'Ok', type: 'ORNAMENT', asset: '../other' }), invalid);
  assert.throws(() => templatePatch({ type: 'FIREWORK' }, initialTemplates()[0]), invalid);
});

test('schedule honors Bangkok offsets, boundaries, manual override and explicit return to AUTO', () => {
  const f = createChristmasFestival();
  const apply = body => Object.assign(f, patchChristmasSettings(f, body));
  for (const bad of [{ timezone: 'UTC' }, { startAt: '2026-02-30T00:00:00Z' }, { startAt: '2026-12-20' },
    { startAt: '2026-12-20T00:00:00Z', endAt: '2026-12-19T00:00:00Z' }]) {
    assert.throws(() => apply(bad), invalid);
  }
  apply({ startAt: '2026-12-25T00:00:00+07:00', endAt: '2027-01-01T00:00:00+07:00', statusSource: 'AUTO' });
  const due = iso => christmasScheduledStatus(f, new Date(iso));
  assert.equal(due('2026-12-24T16:59:59Z'), 'CLOSED');
  assert.equal(due(f.startAt), 'OPEN');
  apply({ status: 'CLOSED' });
  assert.equal(due(f.startAt), 'CLOSED');
  apply({ status: 'OPEN' });
  assert.equal(due(f.endAt), 'OPEN');
  apply({ statusSource: 'AUTO' });
  assert.equal(due(f.endAt), 'CLOSED');
  assert.equal(due('2026-12-24T16:59:59Z'), 'CLOSED');
});

test('scheduled transition compares exact event and schedule, audits once, ignores a concurrent override', async t => {
  const { db } = require('../backend/src/db/database');
  const { socketService } = require('../backend/src/services/socketService');
  const { closeFestivalIfDue } = require('../backend/src/services/festivalScheduleService');
  const f = { ...createChristmasFestival(), statusSource: 'AUTO',
    startAt: '2026-12-20T00:00:00.000Z', endAt: '2027-01-01T00:00:00.000Z' };
  const now = new Date(f.startAt);
  const audits = [];
  const events = [];
  const session = { withTransaction: async callback => callback(), endSession: async () => {} };
  db.client = { startSession: () => session };
  t.after(() => { db.client = null; });
  let stored = { ...f };
  t.mock.method(db, 'collection', name => {
    if (name === 'audit_logs') return { insertOne: async (doc, options) => {
      assert.equal(options.session, session);
      audits.push(doc);
    }};
    assert.equal(name, 'festivals');
    return { findOneAndUpdate: async (filter, update, options) => {
      assert.equal(options.session, session);
      assert.equal(filter._id, f.id);
      assert.equal(filter.eventId, f.eventId);
      assert.equal(filter.startAt, f.startAt);
      assert.equal(filter.endAt, f.endAt);
      if (stored.statusSource !== filter.statusSource || stored.status !== filter.status) return null;
      stored = { ...stored, ...update.$set };
      return stored;
    }};
  });
  t.mock.method(db, 'findById', async () => stored);
  t.mock.method(socketService, 'emit', (...args) => events.push(args));
  assert.equal((await closeFestivalIfDue(f, now)).status, 'OPEN');
  await closeFestivalIfDue(stored, now);
  stored = { ...stored, status: 'CLOSED', statusSource: 'MANUAL' };
  assert.equal((await closeFestivalIfDue(f, now)).status, 'CLOSED');
  assert.equal(audits.length, 1);
  assert.equal(audits[0].festivalId, f.id);
  assert.deepEqual(events, [['festival:settings:updated', { status: 'OPEN' }, f.id]]);
});

test('Christmas year changes display and preset templates without rewriting submitted wishes',()=>{
  const f=createChristmasFestival();
  f.title='Christmas & New Year 2027';
  f.welcomeMessage='สุขสันต์วันคริสต์มาสและสวัสดีปีใหม่ 2027';
  f.settings.presetWishes[1].wishText='สวัสดีปีใหม่ 2027 ขอให้สมหวังทุกประการ';
  delete f.settings.heroTitle;
  f.settings.eventYear='';
  assert.equal(publicChristmasConfig(f).settings.heroTitle,'Merry Christmas');
  assert.equal(publicChristmasConfig(f).settings.pageTitle,'Christmas & New Year 2027 | Events');
  for(const eventYear of [2031,'20','20ab','20311',null])assert.throws(()=>patchChristmasSettings(f,{settings:{eventYear}}),invalid);
  assert.throws(()=>patchChristmasSettings(f,{settings:{heroTitle:'a'.repeat(61)}}),invalid);
  Object.assign(f,patchChristmasSettings(f,{settings:{eventYear:'2031',heroTitle:' ',heroSubtitleEn:'{year} · {year}',announcement:'Fest {year}'}}));
  const view=publicChristmasConfig(f);
  assert.equal(view.title,'Christmas & New Year 2031');
  assert.equal(view.settings.heroSubtitleEn,'2031 · 2031');
  assert.equal(view.settings.heroTitle,'Merry Christmas');
  assert.equal(view.settings.heroSubtitleTh,view.welcomeMessage);
  assert.equal(view.settings.announcement,'Fest 2031');
  assert.equal(view.settings.presetWishes[1].wishText,'สวัสดีปีใหม่ 2031 ขอให้สมหวังทุกประการ');
  const templates=new Map(initialTemplates().map(t=>[t.id,t]));
  const body={type:'FIREWORK',templateId:'firework_blue_star',nickname:'Guest',visibility:'PUBLIC'};
  const submit=fields=>validateChristmasRelease({...body,...fields},templates,f).sanitized.wishText;
  assert.equal(submit({presetWishId:'new_year'}),view.settings.presetWishes[1].wishText);
  assert.equal(submit({wishText:'My 2027 {year}'}),'My 2027 {year}');
  assert.equal(f.settings.heroSubtitleEn,'{year} · {year}');
});
