const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const config=require('../backend/src/config');
const {studio}=require('../backend/src/services/christmasStudio');
const media=require('../backend/src/services/sceneMedia');
const {db}=require('../backend/src/db/database');
const {socketService}=require('../backend/src/services/socketService');
const {createChristmasFestival}=require('../backend/src/services/christmasConfig');

test('season history protects legacy media, trash restores the same ID and defaults retain history',async t=>{
  const dir=await fs.mkdtemp('/tmp/xmas-media-test-');
  const original=config.storageDir;
  config.storageDir=dir;
  t.after(async()=>{config.storageDir=original;await fs.rm(dir,{recursive:true,force:true});});
  const id=require('node:crypto').randomUUID();
  const legacy=path.join(dir,'xmas-media',id);
  await fs.mkdir(legacy,{recursive:true});
  await fs.writeFile(path.join(legacy,'meta.json'),JSON.stringify({id,audio:false,date:'2026-12-01'}));
  const f=createChristmasFestival();
  const avatar={id:'item_11_12_13',name:'Santa',isActive:true,sortOrder:4};
  f.settings.avatars.push(avatar);
  f.scenePublished={tree:id,fireworks:false,fireworkRhythm:'pairs'};
  const rows=[{sceneHistory:[{scene:{tree:id}}]}];
  let update;
  t.mock.method(db,'collection',name=>{
    assert.equal(name,'festivals');
    return {find:()=>({toArray:async()=>rows}),updateOne:async(filter,patch)=>{
      assert.equal(filter._id,f.id);update=patch;return {matchedCount:1};
    }};
  });
  t.mock.method(socketService,'emit',()=>{});
  await assert.rejects(studio(f,{action:'remove',id}),e=>e.code==='MEDIA_IN_USE');
  rows.length=0;
  await studio(f,{action:'remove',id});
  assert.equal((await media.library()).length,0);
  assert.equal((await media.library(true))[0].id,id);
  await studio(f,{action:'restore',id});
  assert.equal((await media.library())[0].id,id);
  await assert.rejects(studio(f,{action:'defaults',revision:3}));
  await studio(f,{action:'defaults',revision:0});
  assert.deepEqual(update.$set.scenePublished,{layers:[],ornaments:[],fireworks:false,fireworkRhythm:'pairs'});
  assert.equal(update.$set.avatarTrash[0].id,avatar.id);
  assert.equal(update.$push.sceneHistory.$each[0].scene.tree,id);
  assert.deepEqual(update.$set['settings.avatars'],createChristmasFestival().settings.avatars);
});
