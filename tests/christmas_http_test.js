const { test } = require('node:test');
const assert = require('node:assert/strict');
const isolatedReplica = require('./christmasReplica');
const { once } = require('node:events');
const { join } = require('node:path');
const { db } = require('../backend/src/db/database');
const { GLOBAL_CONFIG_ID: loy, FESTIVAL_IDS } = require('../backend/src/services/eventContextService');
const other = FESTIVAL_IDS['xmas-2027'];

const config = require('../backend/src/config');
const { randomUUID } = require('node:crypto');
const registry = require('../backend/src/services/eventPageService');
const eventId = 'xmas-2027';
let server, base, templates;
function client(isAdmin=false) {
  const jar = new Map();
  return async (path,method='GET',body,extra={}) => {
    const headers = {cookie:[...jar.values()].join('; '),'content-type':'application/json',
      ...(isAdmin ? {'x-management-event-id':eventId} : {'x-expected-event-id':eventId}), ...extra};
    const response = await fetch(base+(isAdmin?'admin/':'')+path,{method,headers,body:JSON.stringify(body)});
    for (const raw of response.headers.getSetCookie()) jar.set(raw.split('=')[0],raw.split(';')[0]);
    const mime = response.headers.get('content-type') || '';
    const data = mime.includes('json') ? await response.json() : mime.includes('csv') ? await response.text() : await response.arrayBuffer();
    return {status:response.status,data,cache:response.headers.get('cache-control')};
  };
}
const admin=client(true), first=client(), second=client();
const settings = body => admin('settings','PATCH',body);
const publish = activeEventId => admin('global-settings','PATCH',{activeEventId});
const expect = (res,status=200) => {
  assert.equal(res.status,status,JSON.stringify([res.status,res.data?.code,res.data?.error]));
  return res.data;
};
isolatedReplica(db, setup, () => {
  if (server) { server.closeAllConnections(); server.close(); }
});
async function setup(dir) {
  Object.assign(config,{cookieSecret:randomUUID(),adminTokenSecret:randomUUID(),adminInitialPassword:randomUUID(),
    adminUsername:'isolated',appBasePath:'/events',storageDir:join(dir,'avatars'),tempDir:join(dir,'temp'),initialEventCode:''});
  const {createChristmasFestival,initialTemplates} = require('../backend/src/services/christmasConfig');
  server = await require('../backend/src/server').createFestivalServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  base='http://127.0.0.1:'+server.address().port+'/events/api/';
  await db.ensureChristmasIndexes();
  await db.insert('festivals',createChristmasFestival());
  templates=initialTemplates();
  for (const item of templates) await db.insert('templates',item);
  expect(await admin('login','POST',{username:config.adminUsername,password:config.adminInitialPassword}));
}
const template = type => templates.find(item=>item.type===type).id;
const wish = (type,employeeId,overrides={}) => ({employeeId,type,templateId:template(type),nickname:'test',wishText:'Happy holidays',visibility:'PUBLIC',idempotencyKey:randomUUID(),...overrides});
const send = (who,body) => who('releases','POST',body);
test('01,02,03,08,37,38,55 | ready registry and closed festival',async()=>{
  assert.equal(expect(await first('events/active')).activeEventId,'loykrathong');
  expect(await settings({title:'Holiday fixture'}));
  assert.notEqual((await db.findById('festivals',loy)).title,'Holiday fixture');
  expect(await publish(eventId));
  assert.equal(registry.ACTIVE_EVENTS.find(e=>e.id===eventId).moduleStatus,'READY');
  const data=expect(await first('festival'));
  assert.equal(data.festival.id,other);
  assert.equal(data.festival.status,'CLOSED');
  assert.doesNotMatch(JSON.stringify(data),/eventCodeHash|eventCodeSalt/);
  expect(await send(first,wish('ORNAMENT','HR-001')),403);
  expect(await settings({status:'OPEN',settings:{fireworkMode:'WISH'}}));
  assert.equal(expect(await second('festival')).festival.status,'OPEN');
  for (const type of ['ORNAMENT','FIREWORK']) {
    const list=expect(await first('templates?type='+type)).templates;
    assert.equal(list.length,8);
    assert.ok(list.every(t=>t.type===type && t.festivalId===other));
  }
});
let ornament, firework;
test('09-16,20,22-25,30 | separate quota, retry, employee and template scope',async()=>{
  const a=wish('ORNAMENT',' hr-001 ');
  expect(await send(first,{...a,templateId:template('FIREWORK')}),400);
  expect(await send(first,{...a,templateId:'krathong_company_mascot'}),400);
  ornament=expect(await send(first,a),201).release;
  assert.equal(expect(await send(first,a)).release.id,ornament.id);
  expect(await send(first,wish('ORNAMENT','CHANGED')),429);
  assert.equal(expect(await send(first,{...a,employeeId:'CHANGED'})).release.id,ornament.id);
  assert.deepEqual(expect(await first('me/participation')).remaining,{ORNAMENT:0,FIREWORK:1});
  assert.doesNotMatch(JSON.stringify(ornament),/employeeId|hr-001/i);
  const b=wish('FIREWORK','HR-001',{idempotencyKey:a.idempotencyKey});
  firework=expect(await send(first,b),201).release;
  expect(await send(first,wish('FIREWORK','HR-001')),429);
  assert.ok(ornament.lookupCode && firework.lookupCode && ornament.lookupCode!==firework.lookupCode);
  assert.equal(expect(await second('releases/lookup','POST',{code:firework.lookupCode})).release.id,firework.id);
  const raw=await db.findById('releases',ornament.id,other);
  assert.equal(raw.employeeId,a.employeeId);
  assert.equal(raw.normalizedEmployeeId,'HR-001');
  assert.deepEqual(expect(await first('me/participation?releaseId='+ornament.id)).remaining,{ORNAMENT:0,FIREWORK:0});
  expect(await second('me/participation?releaseId='+ornament.id),404);
  expect(await second('me/participation?employeeId=HR-001'),400);
  assert.equal(expect(await first('me/releases')).releases.length,2);
  assert.equal(expect(await second('me/releases')).releases.length,0);
  expect(await send(second,wish('FIREWORK','HR/001')),201);
  expect(await send(second,wish('ORNAMENT','HR-001')),201);
  expect(await send(second,wish('ORNAMENT','HR_001')),429);
  expect(await send(client(),wish('ORNAMENT','HR_001')),201);
});
test('45-49 | dashboard unique IDs and actual CSV rows including separators', async()=>{
  const dash=expect(await admin('dashboard')).dashboard;
  assert.deepEqual([dash.totalWishes,dash.ornamentCount,dash.fireworkCount,dash.uniqueEmployeeIds,dash.uniqueGuestSessions],[5,3,2,3,3]);
  assert.equal(dash.guestsCompletedBoth,2);
  assert.deepEqual(dash.participants,{ORNAMENT:3,FIREWORK:2});
  const csv=expect(await admin('participation/export/submissions.csv'));
  assert.equal(csv.trim().split(/\r?\n/).length,6);
  assert.ok(csv.includes(' hr-001 ') && csv.includes('HR/001') && csv.includes('HR_001'));
  const filtered=expect(await admin('participation/export/submissions.csv?type=FIREWORK'));
  assert.equal(filtered.trim().split(/\r?\n/).length,3);
  assert.ok(!filtered.includes('ORNAMENT'));
});
test('50-53 | realtime payload is minimal and replay is read-only',async()=>{
  const poll=expect(await second('realtime/poll'));
  const created=poll.events.filter(e=>e.event==='festival:release:created');
  assert.equal(created.length,5);
  assert.deepEqual(new Set(created.map(e=>e.data.type)),new Set(['ORNAMENT','FIREWORK']));
  assert.ok(created.every(e=>e.festivalId===other));
  assert.doesNotMatch(JSON.stringify(poll),/employeeId|HR-001|guestId|avatarAssetId|lookupCode|wishText/i);
  for (let n=0;n<2;n++) assert.equal(expect(await second('releases/'+firework.id+'?type=FIREWORK')).release.id,firework.id);
  assert.equal(await db.collection('releases').countDocuments({festivalId:other}),5);
  assert.deepEqual(expect(await first('me/participation')).remaining,{ORNAMENT:0,FIREWORK:0});
});
test('26-29,31,32 | only cookie owner can delete the matching activity and recover its quota',async()=>{
  const path='me/releases/'+ornament.id;
  expect(await second(path,'DELETE',{code:ornament.lookupCode,employeeId:'HR-001'}),403);
  expect(await first(path,'DELETE',{type:'FIREWORK'}),409);
  expect(await first(path,'DELETE',{type:'ORNAMENT'}));
  assert.deepEqual(expect(await first('me/participation?releaseId='+firework.id)).remaining,{ORNAMENT:1,FIREWORK:0});
  expect(await second('releases/'+ornament.id),404);
  expect(await send(first,wish('ORNAMENT','HR-001')),201);
  expect(await send(first,wish('FIREWORK','HR-001')),429);
  expect(await second('releases/'+firework.id,'GET',undefined,{'x-expected-event-id':'loykrathong'}),409);
});
test('04-07 | schedule boundaries, manual override and exactly one audit per automatic transition',async()=>{
  const { closeFestivalIfDue }=require('../backend/src/services/festivalScheduleService');
  const startAt='2099-12-23T00:00:00+07:00',endAt='2099-12-26T00:00:00+07:00';
  expect(await settings({status:'CLOSED'}));
  expect(await settings({startAt:endAt,endAt:startAt,statusSource:'AUTO'}),400);
  const auto=expect(await settings({startAt,endAt,statusSource:'AUTO'})).festival;
  assert.equal(auto.status,'CLOSED');
  const get=()=>db.findById('festivals',other);
  const current=await get();
  assert.equal((await closeFestivalIfDue(current,new Date(Date.parse(startAt)-1))).status,'CLOSED');
  await Promise.all([1,2].map(()=>closeFestivalIfDue(current,new Date(startAt))));
  assert.equal((await get()).status,'OPEN');
  assert.equal((await closeFestivalIfDue(await get(),new Date(endAt))).status,'CLOSED');
  for (const status of ['OPEN','CLOSED']) {
    assert.equal(await db.collection('audit_logs').countDocuments({festivalId:other,action:'FESTIVAL_AUTO_'+status}),1);
    expect(await settings({status}));
    const when=new Date(status==='OPEN'?endAt:startAt);
    assert.equal((await closeFestivalIfDue(await get(),when)).status,status);
  }
  assert.equal((await db.findById('festivals',loy)).activeEventId,eventId);
  expect(await settings({status:'OPEN',startAt:null,endAt:null}));
});
test('17-19 | same signed guest races with different IDs then concurrent activity types',async()=>{
  const devices=Array.from({length:6},()=>client());
  await Promise.all(devices.map(c=>c('festival')));
  const race=await Promise.all(devices.map((c,i)=>send(devices[0],wish('ORNAMENT','Race-'+i))));
  assert.deepEqual(race.map(r=>r.status).sort(),[201,429,429,429,429,429]);
  const both=await Promise.all(['ORNAMENT','FIREWORK'].map(type=>send(devices[1],wish(type,'BOTH-0002'))));
  assert.deepEqual(both.map(r=>r.status),[201,201]);
});
test('firework first, optional ID, replay, admin-only CSV presence filter',async()=>{
  const actor=client();
  expect(await actor('festival'));
  const fire=expect(await send(actor,wish('FIREWORK',undefined)),201).release;
  for(let i=0;i<2;i++)expect(await actor('releases/'+fire.id));
  assert.deepEqual(expect(await actor('me/participation')).remaining,{ORNAMENT:1,FIREWORK:0});
  expect(await send(actor,wish('FIREWORK','OTHER')),429);
  const row=expect(await send(actor,wish('ORNAMENT','HR-001')),201).release;
  const csv=expect(await admin('participation/export/submissions.csv?hasEmployeeId=true'));
  assert.ok(csv.includes(row.id)&&!csv.includes(fire.id));
  assert.ok(csv.includes(ornament.id) && csv.includes(firework.id));
  const preview=expect(await admin('participation/submissions?hasEmployeeId=true'));
  assert.equal(preview.filters.hasEmployeeId,true);
  assert.ok(preview.submissions.every(item=>item.employeeId?.trim()));
  assert.ok(expect(await admin('participation/export/submissions.csv')).includes(fire.id));
  assert.doesNotMatch(JSON.stringify(expect(await actor('me/releases'))),/employeeId|HR-001/i);
});
test('21,29,49 | same employee participates in Loy, Christmas export and detail exclude it',async()=>{
  expect(await publish('loykrathong'));
  await db.update('festivals',loy,{status:'OPEN',statusSource:'MANUAL'});
  const released=expect(await first('releases','POST',{type:'KRATHONG',templateId:'krathong_company_mascot',
    employeeId:'HR-001',nickname:'Loy',wishText:'Other festival',idempotencyKey:randomUUID()},{'x-expected-event-id':'loykrathong'}),201).release;
  assert.equal((await db.findById('releases',released.id)).employeeId,'HR-001');
  assert.ok(!expect(await admin('participation/export/submissions.csv')).includes(released.id));
  expect(await publish(eventId));
  expect(await first('releases/'+released.id),404);
  expect(await first('releases/lookup','POST',{code:released.lookupCode}),404);
});
test('33-36,43,44 | real WebP, consent, direct URL, privacy, approval, rejection and moderation audit',async()=>{
  const first=client();
  await first('festival');
  const imageBase64=require('node:child_process').execFileSync('python3',['-c',
    "from PIL import Image; import sys; Image.new('RGB',(180,180),'blue').save(sys.stdout.buffer,'PNG')"]).toString('base64');
  const upload=async()=>first('uploads/avatar','POST',{imageBase64});
  expect(await settings({settings:{allowPhotoUpload:false}}));
  expect(await upload(),403);
  expect(await settings({settings:{allowPhotoUpload:true}}));
  const photo=expect(await upload(),201).avatarAsset;
  expect(await second('my-avatar-preview/'+photo.id+'/256'),404);
  const preview=await first('my-avatar-preview/'+photo.id+'/256');
  assert.equal(preview.status,200);
  assert.match(preview.cache,/no-store/);
  const payload=wish('FIREWORK','PHOTO-01',{avatarAssetId:photo.id});
  expect(await send(first,payload),400);
  payload.avatarConsent=true;
  expect(await send(second,payload),400);
  const release=expect(await send(first,payload),201).release;
  assert.equal(release.avatarModerationStatus,'PENDING');
  const image='avatars/'+release.id+'/128';
  const detail='releases/'+release.id;
  assert.equal(expect(await second(detail)).release.hasCustomAvatar,false);
  expect(await second(image),403);
  expect(await settings({settings:{autoApproveAvatar:true}}));
  expect(await second(image),403);
  expect(await admin(detail,'PATCH',{avatarModerationStatus:'APPROVED'}));
  const approved=await second(image);
  assert.equal(approved.status,200);
  assert.match(approved.cache,/no-store/);
  expect(await admin(detail,'PATCH',{avatarModerationStatus:'REJECTED'}));
  expect(await second(image),403);
  assert.equal(expect(await second(detail)).release.hasCustomAvatar,false);
  expect(await second(detail+'/report','POST',{reason:'Review'}),201);
  expect(await admin(detail,'PATCH',{moderationStatus:'HIDDEN',dismissReports:true}));
  expect(await second(detail),403);
  expect(await second('releases/lookup','POST',{code:release.lookupCode}),404);
  expect(await admin(detail,'PATCH',{moderationStatus:'APPROVED'}));
  expect(await second(detail));
  const priv=expect(await send(first,wish('ORNAMENT','PRIVATE-01',{visibility:'PRIVATE'})),201).release;
  expect(await second('releases/'+priv.id),403);
  expect(await second('releases/lookup','POST',{code:priv.lookupCode}),404);
  for (const path of ['releases/live','realtime/poll']) {
    const data=JSON.stringify(expect(await second(path)));
    assert.ok(!data.includes(priv.id) && !data.includes(photo.id));
    assert.doesNotMatch(data,/employeeId|normalizedEmployeeId|christmasQuotaSubject/i);
  }
  const logs=expect(await admin('audit-logs?scope=event&eventId=xmas-2027')).logs;
  assert.ok(logs.some(row=>row.action==='MODERATE_RELEASE' && row.eventId===eventId));
  const stats=expect(await admin('dashboard')).dashboard;
  assert.equal(stats.rejectedPhotos,1);
  assert.equal(stats.deletedWishes,1);
  assert.equal(stats.templateUsage.reduce((sum,t)=>sum+t.count,0),stats.totalWishes);
});
test('39-42 | disabled catalog preserves history, presets and avatar controls, event code and activity gating',async()=>{
  const actor=client();
  expect(await actor('festival'));
  for (const type of ['ORNAMENT','FIREWORK']) {
    const id=template(type);
    expect(await admin('templates/'+id,'PATCH',{isActive:false}));
    assert.ok(!expect(await actor('templates?type='+type)).templates.some(t=>t.id===id));
    expect(await send(actor,wish(type,'TEST01')),400);
    expect(await admin('templates/'+id,'PATCH',{isActive:true,sortOrder:10}));
  }
  assert.equal(expect(await actor('releases/'+firework.id)).release.templateId,firework.templateId);
  expect(await settings({settings:{activities:{FIREWORK:{enabled:false}}}}));
  expect(await send(actor,wish('FIREWORK','TEST01')),400);
  const code=randomUUID();
  expect(await settings({settings:{activities:{FIREWORK:{enabled:true}},newEventCode:code,requireEventCode:true}}));
  const payload=wish('FIREWORK','TEST01',{presetWishId:'new_year',wishText:undefined,defaultAvatarId:'avatar_star'});
  expect(await send(actor,payload),403);
  expect(await actor('festival/verify-code','POST',{eventCode:code}));
  assert.match(expect(await send(actor,payload),201).release.wishText,/2027/);
  expect(await settings({settings:{requireEventCode:false,allowPresetWish:false,autoApproveText:false}}));
  expect(await send(actor,{...payload,employeeId:'TEST02'}),400);
  const pending=expect(await send(actor,wish('ORNAMENT','TEST02')),201).release;
  assert.equal(pending.moderationStatus,'PENDING');
  expect(await second('releases/'+pending.id),403);
  assert.ok(!JSON.stringify(expect(await second('realtime/poll'))).includes(pending.id));
  expect(await settings({settings:{allowPresetWish:true,autoApproveText:true}}));
});
test('5,000 additional wishes | bounded cursor rotation, no PII, scoped counts, query plan',async()=>{
  const records=Array.from({length:5000},(_,index)=>{
    const id='bulk_'+String(index).padStart(5,'0');
    const type=index%2?'FIREWORK':'ORNAMENT';
    return {_id:id,id,festivalId:other,type,templateId:template(type),createdAt:'2025-12-31T17:00:00.000Z',
      nickname:'Test',wishText:'Batch',visibility:'PUBLIC',moderationStatus:'APPROVED',
      normalizedEmployeeId:id,employeeId:id,guestId:id,christmasQuotaHeld:true,christmasQuotaSubject:'employee:'+id};
  });
  const releases=db.collection('releases');
  await releases.insertMany(records);
  const publicCount=await releases.countDocuments({festivalId:other,moderationStatus:'APPROVED',visibility:{$ne:'PRIVATE'}});
  assert.equal(expect(await first('festival')).stats.totalWishes,publicCount);
  const seen=new Set();
  let cursor=null, pages=0;
  do {
    const page=expect(await second('releases/live?limit=5000'+(cursor?'&cursor='+cursor:'')));
    assert.ok(page.releases.length>0 && page.releases.length<=60);
    assert.doesNotMatch(JSON.stringify(page),/employeeId|guestId|lookupCode|christmasQuotaSubject/i);
    for(const row of page.releases) { assert.ok(!seen.has(row.id)); seen.add(row.id); }
    cursor=page.nextCursor;
    assert.ok(++pages<100);
  } while(cursor);
  assert.equal(seen.size,publicCount);
  assert.equal([...seen].filter(id=>id.startsWith('bulk_')).length,5000);
  const fireworks=expect(await first('releases/live?type=FIREWORK&limit=12'));
  assert.equal(fireworks.releases.length,12);
  assert.ok(fireworks.releases.every(row=>row.type==='FIREWORK'));
  const plan=await releases.find({festivalId:other,type:'FIREWORK',moderationStatus:'APPROVED',
    visibility:{$in:['PUBLIC','AVATAR_ONLY','ANONYMOUS']}}).sort({createdAt:-1,_id:-1}).limit(61).explain('executionStats');
  const {totalDocsExamined,totalKeysExamined,nReturned}=plan.executionStats;
  console.log('5k fixture', {pages,publicCount,nReturned,totalDocsExamined,totalKeysExamined});
  assert.equal(nReturned,61);
  assert.ok(totalDocsExamined<=130);
  const csv=expect(await admin('participation/export/submissions.csv?from=2026-01-01&to=2026-01-01&type=FIREWORK'));
  assert.equal(csv.trim().split(/\r?\n/).length,2501);
});
test('closure while resolving the template cannot admit a late request',async t=>{
  const read = db.findById.bind(db);
  t.mock.method(db,'findById',async (collection,...args)=>{
    const value=await read(collection,...args);
    if (collection==='templates') await db.update('festivals',other,{status:'CLOSED',statusSource:'MANUAL'});
    return value;
  });
  const actor=client();
  expect(await send(actor,wish('FIREWORK','LATE-010')),409);
  assert.equal(await db.collection('releases').countDocuments({normalizedEmployeeId:'LATE-010'}),0);
});
test('Christmas lookup rate is enforced per guest',async()=>{
  const actor=client();
  for(let i=0;i<30;i++) expect(await actor('releases/lookup','POST',{code:'invalid'}),404);
  expect(await actor('releases/lookup','POST',{code:'invalid'}),429);
  expect(await client()('releases/lookup','POST',{code:'invalid'}),404);
});
