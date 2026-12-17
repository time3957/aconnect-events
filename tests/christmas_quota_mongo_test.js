const { test } = require('node:test');
const assert = require('node:assert/strict');
const isolatedReplica = require('./christmasReplica');
const { DocumentStore, christmasKey } = require('../backend/src/db/database');
const { GLOBAL_CONFIG_ID: loy, FESTIVAL_IDS } = require('../backend/src/services/eventContextService');
const other = FESTIVAL_IDS['xmas-2027'];
const db = new DocumentStore();
isolatedReplica(db, async () => {
  for (const id of [other,loy]) await db.insert('festivals',{id,activeEventId:'xmas-2027'});
});
const wish = (id, patch = {}) => ({
  id, festivalId: other, guestId: 'guest', type: 'ORNAMENT', employeeId: ' hr-001 ',
  normalizedEmployeeId: 'HR-001', idempotencyKey: 'same', moderationStatus: 'APPROVED', ...patch,
});
const submit = doc => db.createRelease(doc, 1, 'xmas-2027');
const exhausted = { code: 'RELEASE_QUOTA_EXCEEDED' };

test('Christmas writes fail closed until the unique index exists', async () => {
  const isolated = new DocumentStore();
  isolated.client = db.client;
  isolated.database = db.client.db('phase2_missing_index');
  await isolated._ensureIndexes();
  await assert.rejects(isolated.createRelease(wish('unsafe'), 1), { code: 'CHRISTMAS_QUOTA_UNAVAILABLE' });
  assert.equal(await isolated.collection('releases').countDocuments(), 0);
});
test('concurrent retries, independent activities and shared-device employees', async () => {
  await db.ensureChristmasIndexes();
  const results = await Promise.all(Array.from({length: 10}, (_, i) => submit(wish('retry'+i))));
  assert.equal(results.filter(r => !r.deduplicated).length, 1);
  assert.equal(new Set(results.map(r => r.doc.id)).size, 1);
  assert.equal(results[0].doc.idempotencyKey, christmasKey(wish('retry')));
  assert.equal(results[0].doc.employeeId, ' hr-001 ');
  await submit(wish('foreign', {guestId:'other'}));
  await submit(wish('fire', {type:'FIREWORK'}));
  await assert.rejects(submit(wish('shared', {idempotencyKey:'different',employeeId:'HR/001', normalizedEmployeeId:'HR/001'})),exhausted);
  assert.deepEqual(await db.christmasQuota(other,'guest'), {ORNAMENT:0, FIREWORK:0});
  assert.deepEqual(await db.christmasQuota(other,'other'), {ORNAMENT:0, FIREWORK:1});
});
test('same guest race yields exactly one winner and quota errors', async () => {
  await db.ensureChristmasIndexes();
  const attempts = await Promise.allSettled(Array.from({length:12}, (_, i) =>
    submit(wish('race'+i, {employeeId:'002', normalizedEmployeeId:'002', guestId:'device', idempotencyKey:null}))));
  assert.equal(attempts.filter(a=>a.status==='fulfilled').length, 1);
  for (const a of attempts.filter(a=>a.status==='rejected')) assert.equal(a.reason.code, exhausted.code);
});
test('ownership, activity and festival checked atomically, deletion history and retries preserved', async () => {
  await db.ensureChristmasIndexes();
  const doc = wish('owner', {guestId:'owner',employeeId:'003', normalizedEmployeeId:'003', avatarAssetId:'asset'});
  await submit(doc);
  await submit({...doc,id:'other-activity',type:'FIREWORK'});
  const opts = {type:'ORNAMENT', restoreQuotaOnDelete:true};
  assert.equal(await db.deleteRelease(doc.id, other, 'foreign', opts), false);
  assert.equal(await db.deleteRelease(doc.id, loy, doc.guestId, opts), false);
  assert.equal(await db.deleteRelease(doc.id, other, doc.guestId, {type:'FIREWORK'}), false);
  assert.equal(await db.deleteRelease(doc.id, other, doc.guestId, opts), true);
  assert.equal(await db.deleteRelease(doc.id, other, doc.guestId, opts), false);
  const stored = await db.findById('releases',doc.id,other);
  assert.equal(stored.moderationStatus,'DELETED');
  assert.ok(stored.ownerDeletedAt);
  assert.equal(stored.avatarAssetId,null);
  assert.equal(await db.updateRelease(doc.id,{moderationStatus:'APPROVED'},other),null);
  assert.deepEqual(await db.christmasQuota(other,'owner'), {ORNAMENT:1,FIREWORK:0});
  assert.equal((await submit({...doc,id:'retry-owner'})).deduplicated,true);
  await submit({...doc,id:'fresh',idempotencyKey:'new'});
});
test('admin deletion and configured no-restore owner deletion both retain quota', async () => {
  await db.ensureChristmasIndexes();
  const doc = wish('retain', {guestId:'retain',employeeId:'004', normalizedEmployeeId:'004'});
  await submit(doc);
  await db.updateRelease(doc.id,{moderationStatus:'DELETED'},other);
  assert.equal(await db.deleteRelease(doc.id,other,doc.guestId,{type:doc.type,restoreQuotaOnDelete:true}),false);
  await assert.rejects(submit({...doc,id:'blocked',idempotencyKey:'new'}),exhausted);
  await db.updateRelease(doc.id,{moderationStatus:'APPROVED'},other);
  assert.equal(await db.deleteRelease(doc.id,other,doc.guestId,{type:doc.type,restoreQuotaOnDelete:false}),true);
  await assert.rejects(submit({...doc,id:'still-blocked',idempotencyKey:'new'}),exhausted);
});
test('guest fallback does not collide with an employee identifier', async () => {
  await db.ensureChristmasIndexes();
  const doc = wish('guest-fallback', {employeeId:'',normalizedEmployeeId:'',guestId:'A005'});
  await submit(doc);
  await assert.rejects(submit({...doc,id:'guest-again',idempotencyKey:'different'}),exhausted);
  await submit({...doc,guestId:'A007',id:'employee',employeeId:'A005',normalizedEmployeeId:'A005'});
  assert.deepEqual(await db.christmasQuota(other, 'A005'), {ORNAMENT:0,FIREWORK:1});
  assert.deepEqual(await db.christmasQuota(other, 'A006'), {ORNAMENT:1,FIREWORK:1});
});
test('switch after insert rolls back Christmas wish and quota together', async t => {
  await db.ensureChristmasIndexes();
  const original = db.collection.bind(db);
  const releases = original('releases');
  const insert = releases.insertOne.bind(releases);
  t.mock.method(db,'collection',name=>name==='releases' ? releases : original(name));
  t.mock.method(releases,'insertOne',async (...args)=>{
    const result = await insert(...args);
    await db.update('festivals',loy,{activeEventId:'loykrathong'});
    return result;
  });
  try {
    await assert.rejects(submit(wish('switch',{guestId:'switch',employeeId:'006',normalizedEmployeeId:'006'})),{code:'EVENT_MODULE_INACTIVE'});
    assert.equal(await db.findById('releases','switch',other),null);
    assert.deepEqual(await db.christmasQuota(other,'switch'),{ORNAMENT:1,FIREWORK:1});
  } finally {
    await db.update('festivals',loy,{activeEventId:'xmas-2027'});
  }
});

test('pre-upgrade employee reservation survives guest index rollout',async()=>{
  const releases=db.collection('releases');
  await releases.createIndex({festivalId:1,christmasQuotaSubject:1,type:1},
    {name:'release_christmas_quota_unique',unique:true,partialFilterExpression:{christmasQuotaHeld:true}});
  const doc=wish('legacy',{guestId:'legacy-owner',idempotencyKey:null});
  await releases.insertOne({...doc,_id:doc.id,christmasQuotaHeld:true,christmasQuotaSubject:'employee:HR-001'});
  await db.ensureChristmasIndexes();
  assert.deepEqual(await db.christmasQuota(other,doc.guestId),{ORNAMENT:0,FIREWORK:1});
  await assert.rejects(submit({...doc,id:'changed',employeeId:'XYZ',normalizedEmployeeId:'XYZ'}),exhausted);
  await submit({...doc,id:'different-guest',guestId:'legacy-other'});
});
