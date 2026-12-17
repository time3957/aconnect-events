const test = require('node:test');
const assert = require('node:assert/strict');
const { db } = require('../backend/src/db/database');
const context = require('../backend/src/services/eventContextService');
const eventId = 'xmas-2027';
const festivalId = context.FESTIVAL_IDS[eventId];
const festival = { id: festivalId, eventId, status: 'CLOSED', settings: {} };
require('../backend/src/middleware/auth').verifyAdminRequest = async () => ({ id: 'admin' });
context.resolveManagementContext = async () => ({ eventId, festivalId, festival });
const { handleAdminRoutes } = require('../backend/src/routes/adminRoutes');
let filter, skip, limit;
const row = { id: 'wish', festivalId, type: 'ORNAMENT', employeeId: ' 001 ', lookupCode: 'ab01',
  guestId: 'secret', normalizedEmployeeId: 'secret', wishText: 'สุขสันต์', moderationStatus: 'APPROVED' };
db.collection = () => ({
  countDocuments: async () => 5000,
  find(f) {
    filter = f;
    return { sort() { return this; }, skip(n) { skip=n; return this; }, limit(n) { limit=n; return this; }, toArray: async () => [row] };
  },
});
db.findAll = async () => [];
function call(query, route = 'releases') {
  return handleAdminRoutes({ method:'GET', headers:{} }, {}, '/api/admin/'+route, new URLSearchParams(query),
    (_, status, payload) => ({ status, ...payload }), async () => ({}));
}
test('Christmas admin detail fields are opt-in and bounded', async () => {
  const plain = await call('');
  assert.doesNotMatch(JSON.stringify(plain), /employeeId|lookupCode|secret/);
  const result = await call('include=details&type=ORNAMENT&status=VISIBLE&employeeId=00.&nickname=ab&code=ab01&from=2026-12-24&to=2026-12-25&page=3&pageSize=25');
  assert.equal(result.status,200);
  assert.equal(filter.festivalId,festivalId);
  assert.equal(filter.type,'ORNAMENT');
  assert.equal(filter.employeeId.$regex,'00\\.');
  assert.equal(filter.nickname.$regex,'ab');
  assert.equal(filter.lookupCode.$regex,'ab01');
  assert.equal(filter.moderationStatus,'APPROVED');
  assert.ok(!filter.visibility.$in.includes('PRIVATE'));
  assert.deepEqual(filter.createdAt,{$gte:'2026-12-23T17:00:00.000Z',$lt:'2026-12-25T17:00:00.000Z'});
  assert.equal(skip,50);
  assert.equal(limit,25);
  assert.equal(result.releases[0].employeeId,row.employeeId);
  assert.equal(result.releases[0].lookupCode,row.lookupCode);
  assert.doesNotMatch(JSON.stringify(result),/secret/);
});
test('invalid filters fail closed and photos require consent', async () => {
  for (const query of ['to=2026-02-31','from=2027-01-01&to=2026-12-31','avatarModerationStatus=NONE','type=KRATHONG']) {
    assert.equal((await call(query)).status,400);
  }
  for (const status of ['PENDING','APPROVED','REJECTED']) {
    await call('avatarModerationStatus='+status);
    assert.equal(filter.avatarModerationStatus,status);
    assert.equal(filter.avatarConsent,true);
  }
});
test('Christmas submissions preview preserves text and original ID',async()=>{
  const response=await call('type=ORNAMENT','participation/submissions');
  assert.equal(response.submissions[0].wishText,row.wishText);
  assert.equal(response.submissions[0].employeeId,row.employeeId);
});
test('review only shows scoped open report reasons for this page',async()=>{
  const collection = db.collection;
  row.reportCount = 1;
  db.collection = name => name === 'reports' ? {
    aggregate(pipeline) {
      assert.deepEqual(pipeline[0].$match, {festivalId,status:'OPEN',releaseId:{$in:[row.id]}});
      assert.deepEqual(pipeline.at(-1).$project.reasons.$slice,['$reasons',5]);
      return {toArray:async()=>[{_id:row.id,reasons:['spam'],reporterGuestId:'secret'}]};
    },
  } : collection(name);
  try {
    const result = await call('include=details&reported=true');
    assert.deepEqual(result.releases[0].reportReasons,['spam']);
    assert.doesNotMatch(JSON.stringify(result),/secret/);
  } finally {
    delete row.reportCount;
    db.collection = collection;
  }
});
