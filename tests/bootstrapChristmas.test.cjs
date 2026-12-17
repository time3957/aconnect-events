const {test}=require('node:test');
const assert=require('node:assert/strict');
const {db}=require('../backend/src/db/database');
require('./christmasReplica')(db,async()=>{},async()=>{});
const init=require('../backend/src/db/christmasBootstrap');
test('add only missing Christmas data, preserve existing status and records',async()=>{
  const loy={_id:'fest_loy_krathong_v1',id:'fest_loy_krathong_v1',status:'CLOSED',activeEventId:'xmas-2027'};
  await db.collection('festivals').insertOne(loy);
  await init();
  const f=await db.findById('festivals','fest_xmas_2027');
  assert.equal(f.status,'CLOSED');
  await db.update('festivals',f.id,{title:'keep'});
  await init();
  assert.equal((await db.findById('festivals',f.id)).title,'keep');
  assert.deepEqual(await db.collection('festivals').findOne({_id:loy.id}),loy);
  assert.equal(await db.collection('templates').countDocuments({festivalId:f.id}),16);
});
