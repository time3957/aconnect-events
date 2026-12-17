// Start a disposable local replica set. Never use the application's URI or credentials.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { once } = require('node:events');
const { MongoClient } = require('mongodb');
const { DocumentStore } = require('../backend/src/db/database');
const { GLOBAL_CONFIG_ID: loy, FESTIVAL_IDS } = require('../backend/src/services/eventContextService');
const other = FESTIVAL_IDS['xmas-2027'];
const db = new DocumentStore();
let child, dir;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'festival-rs-'));
  const listener = require('node:net').createServer().listen(0,'127.0.0.1');
  await once(listener,'listening');
  const host = '127.0.0.1:' + listener.address().port;
  listener.close();
  await once(listener,'close');
  child = spawn('mongod',['--dbpath',dir,'--port',host.split(':')[1],'--bind_ip','127.0.0.1','--nounixsocket','--replSet','phase1','--oplogSize','50','--wiredTigerCacheSizeGB','0.25'],{stdio:['ignore','pipe','inherit']});
  await new Promise((resolve,reject) => {
    child.once('error',reject);
    child.once('exit',()=>reject(new Error('isolated mongod exited')));
    child.stdout.on('data',chunk => { if (chunk.includes('Waiting for connections')) resolve(); });
  });
  db.client = await new MongoClient('mongodb://'+host+'/?directConnection=true',{serverSelectionTimeoutMS:5000}).connect();
  const admin = db.client.db('admin');
  const info = await admin.command({getCmdLineOpts:1});
  assert.equal(info.parsed.storage.dbPath,dir);
  await admin.command({replSetInitiate:{_id:'phase1',members:[{_id:0,host}]}});
  for (let n=0; !(await admin.command({hello:1})).isWritablePrimary; n++) {
    assert.ok(n<100);
    await new Promise(done=>setTimeout(done,100));
  }
  db.database = db.client.db('phase1_isolated');
  await db._ensureIndexes();
  for (const id of [other,loy]) await db.insert('festivals',{id,activeEventId:'loykrathong'});
}, {timeout:20000});
after(async () => {
  await db.close();
  if (child?.pid && child.exitCode === null) { const exit = once(child,'exit'); child.kill(); await exit; }
  if (dir) rmSync(dir,{recursive:true,force:true});
});
const row = (id,festivalId,key='same') => ({id,festivalId,guestId:'guest',type:'KRATHONG',idempotencyKey:key,moderationStatus:'APPROVED'});
test('same guest and key, two festivals, concurrent retries, quota and ownership', async () => {
  const results = await Promise.all([loy,other].flatMap(f => Array.from({length:4},(_,i)=>db.createRelease(row(f+i,f),1))));
  assert.equal(results.filter(r=>!r.deduplicated).length,2);
  for (const f of [loy,other]) {
    const mine = await db.findByGuestId('guest',f);
    assert.equal(mine.length,1);
    assert.equal(mine[0].festivalId,f);
    assert.equal((await db.createRelease(row('retry',f),1)).doc.id,mine[0].id);
    await assert.rejects(db.createRelease(row('over',f,'new'),1),{code:'RELEASE_QUOTA_EXCEEDED'});
    assert.equal(await db.deleteRelease(mine[0].id,f,'foreign'),false);
    const foreign = f===loy ? other : loy;
    assert.equal(await db.deleteRelease(mine[0].id,foreign,'guest'),false);
    assert.equal(await db.updateRelease(mine[0].id,{moderationStatus:'HIDDEN'},foreign),null);
    await assert.rejects(db.addReaction(mine[0].id,'viewer',foreign),/RELEASE_NOT_FOUND/);
    await assert.rejects(db.addReport({id:'rep',releaseId:mine[0].id,reporterGuestId:'viewer'},foreign),/RELEASE_NOT_FOUND/);
  }
  assert.equal(await db.collection('reactions').countDocuments(),0);
  assert.equal(await db.collection('reports').countDocuments(),0);
  const [mine] = await db.findByGuestId('guest',loy);
  assert.equal(await db.deleteRelease(mine.id,loy,'guest'),true);
  assert.equal((await db.findByGuestId('guest',other)).length,1);
  assert.equal((await db.createRelease(row('again',loy,'new'),1)).deduplicated,false);
});
test('switch before transaction prevents an old submit',async()=>{
  await db.update('festivals',loy,{activeEventId:'xmas-2027'});
  await assert.rejects(db.createRelease(row('stale',loy,'stale'),9,'loykrathong'),{code:'EVENT_MODULE_INACTIVE'});
  assert.equal(await db.findById('releases','stale'),null);
});

test('switch while reserving quota rolls back both insert and reservation', async t => {
  await db.update('festivals',loy,{activeEventId:'loykrathong'});
  const original = db.collection.bind(db);
  const quotas = original('release_quotas');
  const reserve = quotas.findOneAndUpdate.bind(quotas);
  t.mock.method(db,'collection', name => name === 'release_quotas' ? quotas : original(name));
  t.mock.method(quotas,'findOneAndUpdate', async (...args) => {
    const value = await reserve(...args);
    await db.update('festivals',loy,{activeEventId:'xmas-2027'});
    return value;
  });
  const doc = {...row('during',loy,'during'),guestId:'during'};
  await assert.rejects(db.createRelease(doc,1,'loykrathong'),{code:'EVENT_MODULE_INACTIVE'});
  assert.equal(await db.findById('releases','during'),null);
  assert.equal(await quotas.countDocuments({_id:loy+':during:KRATHONG'}),0);
});

test('local HTTP: signed admin session, independent management, concurrent release, lookup, privacy, switch and export', async t => {
  const config = require('../backend/src/config');
  const { randomUUID } = require('node:crypto');
  Object.assign(config, {cookieSecret:randomUUID(), adminTokenSecret:randomUUID(), adminInitialPassword:randomUUID(),
    adminUsername:'fixture-admin', appBasePath:'/events', storageDir:join(dir,'avatars'), tempDir:join(dir,'temp')});
  const store = require('../backend/src/db/database').db;
  store.client = db.client;
  store.database = db.client.db('phase1_http_isolated');
  await store._ensureIndexes();
  const { createFestivalServer } = require('../backend/src/server');
  const server = await createFestivalServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  const base = 'http://127.0.0.1:' + server.address().port + '/events';
  await store.insert('festivals',{id:other,eventId:'xmas-2027',status:'CLOSED',settings:{}});
  await store.update('festivals',loy,{status:'OPEN',statusSource:'MANUAL',startAt:'2020-01-01T00:00:00.000Z'});
  const foreign = {...row('foreign',other),lookupCode:'d'.repeat(32),visibility:'PUBLIC'};
  await store.insert('releases',foreign);
  function session() {
    const cookies = new Map();
    return async (path,method='GET',body,headers={}) => {
      const response = await fetch(base+'/api/'+path, {method,headers:{cookie:[...cookies.values()].join('; '),'content-type':'application/json',...headers},body:JSON.stringify(body)});
      for (const raw of response.headers.getSetCookie()) cookies.set(raw.split('=')[0],raw.split(';')[0]);
      return {status:response.status,data:path.endsWith('.csv') ? await response.text() : await response.json()};
    };
  }
  const admin = session(), owner = session(), viewer = session();
  assert.equal((await admin('admin/dashboard')).status,401);
  assert.equal((await admin('admin/login','POST',{username:config.adminUsername,password:config.adminInitialPassword})).status,200);
  assert.equal((await owner('festival')).data.festival.id,loy);
  const payload = {type:'KRATHONG',templateId:'krathong_company_mascot',wishText:'isolated',idempotencyKey:'same',expectedEventId:'loykrathong'};
  const results = await Promise.all(Array.from({length:4},()=>owner('releases','POST',payload)));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,200,200,201]);
  const {id,lookupCode} = results[0].data.release;
  assert.ok(id && lookupCode);
  assert.equal((await viewer('releases/lookup','POST',{code:lookupCode})).status,200);
  assert.equal((await viewer('me/releases/'+id,'DELETE',{code:lookupCode})).status,403);
  assert.equal((await viewer('releases/foreign')).status,404);
  assert.equal((await viewer('releases/lookup','POST',{code:foreign.lookupCode})).status,404);
  assert.equal((await viewer('releases/'+id+'/reactions','POST')).status,201);
  assert.equal((await viewer('releases/'+id+'/report','POST',{})).status,201);
  const poll = await viewer('realtime/poll');
  assert.equal(poll.data.festivalId,loy);
  assert.ok(poll.data.events.length && poll.data.events.every(e=>e.festivalId===loy));
  const stream = await fetch(base+'/api/realtime/stream',{signal:AbortSignal.timeout(5000)});
  assert.equal(stream.status,200);
  assert.equal((await admin('admin/global-settings','PATCH',{activeEventId:'xmas-2027'})).status,200);
  const frames = await stream.text();
  assert.ok(frames.includes('festival:stats') && frames.includes('platform:active-event:updated'));
  assert.equal((await owner('releases','POST',payload)).status,409);
  assert.equal((await admin('admin/settings?eventId=loykrathong','PATCH',{title:'local-only'})).status,200);
  assert.equal((await admin('admin/settings?eventId=xmas-2027','PATCH',{})).status,409);
  assert.equal((await owner('events/active')).data.activeEventId,'xmas-2027');
  const csv = await admin('admin/participation/export/submissions.csv');
  assert.equal(csv.status,200);
  assert.ok(csv.data.includes(id) && !csv.data.includes('foreign'));
  assert.equal(await store.collection('audit_logs').countDocuments({action:'UPDATE_SETTINGS',eventId:'loykrathong',festivalId:loy}),1);
  assert.equal((await store.findById('festivals',other)).title,undefined);
  if (process.env.PHASE1_BROWSER === "1") await t.test("Chrome: Christmas, WS switch, cleanup and authenticated management", async () => {
    await store.update("festivals",other,require("../backend/src/services/christmasConfig").createChristmasFestival());
    await require("./phase1_browser")({base,dir,admin,config,hub:require("../backend/src/services/socketService").socketService});
  });
});
