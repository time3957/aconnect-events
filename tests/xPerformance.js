const test=require('node:test');
const assert=require('node:assert/strict');
const ctx=require('./xFixture')();
test('Christmas Admin API • isolated 5000 rows, authorization, aggregates, reports, CSV',async()=>{
  let cookie='', calls=0;
  const api=async(path,status=200,body,method='GET',extra={})=>{
    const start=performance.now();
    const res=await fetch(ctx.base+'/api/admin/'+path,{method,headers:{cookie,'Content-Type':'application/json',
      'X-Management-Event-Id':'xmas-2027','X-Expected-Event-Id':'xmas-2027',...extra},body:JSON.stringify(body)});
    calls++;
    if(path==='login')cookie=res.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
    const bytes=Buffer.from(await res.arrayBuffer());
    console.log(path,status,res.status,Math.round(performance.now()-start)+'ms',bytes.length+'B');
    assert.equal(res.status,status);
    if(path.includes('.csv')){
      assert.equal(bytes.subarray(0,3).toString('hex'),'efbbbf');
      return bytes.toString();
    }
    if(res.headers.get('content-type')?.startsWith('image/'))return bytes;
    return JSON.parse(bytes);
  };
  await ctx.seed();
  await api('dashboard',401);
  await api('settings',401,undefined,'GET',{cookie:'lk_admin_token=invalid'});
  const img='avatars/avt_fixture_000000000000/256?eventId=xmas-2027';
  await api(img,401);
  await api('login',200,{username:ctx.username,password:ctx.password},'POST');
  const global=await api('global-settings');
  assert.equal(global.activeEventId,'loykrathong');
  assert.equal(global.events.find(e=>e.id==='xmas-2027').moduleStatus,'READY');
  assert.deepEqual((await api('dashboard?summary=photos')).dashboard,{pendingPhotos:2});
  await api('templates/ornament_red_christmas_ball',400,{type:'FIREWORK'},'PATCH');
  await api('releases/loy-only',404,{moderationStatus:'HIDDEN'},'PATCH');
  await api('settings',409,{eventId:'loykrathong',title:'invalid'},'PATCH');
  await api('settings/avatar',400,{id:'avatar_cat',imageBase64:'data:image/png;base64,invalid'},'POST');
  await api('settings/avatar',409,{id:'avatar_cat',eventId:'loykrathong'},'POST');
  assert.ok((await api(img)).length);
  const d=(await api('dashboard?summary=1')).dashboard;
  assert.deepEqual([d.totalWishes,d.uniqueEmployeeIds,d.uniqueGuestSessions,d.ornamentCount,d.fireworkCount,d.pendingPhotos,d.hiddenWishes,d.deletedWishes,d.visibleWishes],[5000,2500,5000,2500,2500,2,50,50,4350]);
  assert.deepEqual(d.participants,{ORNAMENT:2500,FIREWORK:2500});
  assert.equal(d.templateUsage.reduce((a,v)=>a+v.count,0),5000);
  for(const [query,total] of [['page=100',4950],['type=ORNAMENT',2500],['type=FIREWORK',2450],['q=XMAS0000',1],['employeeId=000001',2],['from='+ctx.today+'&to='+ctx.today,2475],['avatarModerationStatus=PENDING',2],['avatarModerationStatus=APPROVED',1],['avatarModerationStatus=REJECTED',1],['status=DELETED',50]]){
    const result=await api('releases?include=details&pageSize=25&'+query);
    assert.equal(result.total,total);assert.equal(result.releases.length,Math.min(25,total));
    assert.ok(!JSON.stringify(result).includes('LOY_ONLY'));
  }
  for(const type of ['ORNAMENT','FIREWORK'])assert.equal((await api('templates?type='+type)).templates.length,8);
  for(const [key,n] of [['',5000],['&type=ORNAMENT',2500],['&type=FIREWORK',2500],['&moderation=HIDDEN',50],['&type=ORNAMENT&moderation=DELETED',0],['&type=FIREWORK&moderation=DELETED',50],['&type=&moderation=',2500]]){
    const date=key==='&type=&moderation='?ctx.today:ctx.yesterday;
    const csv=await api('participation/export/submissions.csv?managementEventId=xmas-2027&from='+date+'&to='+ctx.today+key);
    assert.equal(csv.trim().split('\r\n').length,n+1);
    assert.ok(!csv.includes('LOY_ONLY'));
    if(!key)for(const part of ["'000001","'=1+1",'สุขสันต์วันคริสต์มาส'])assert.ok(csv.includes(part));
  }
  const history=await api('audit-logs?scope=event&eventId=xmas-2027');
  assert.equal(history.logs.some(l=>l.action.includes('EXPORT')),false);
  await api('logout',200,{},'POST');
  await api('settings',401);
  const plan=await ctx.db.collection('releases').find({festivalId:ctx.festivalId,type:'ORNAMENT'}).sort({createdAt:-1,_id:-1}).limit(25).explain('executionStats');
  const {totalDocsExamined,totalKeysExamined,nReturned,executionTimeMillis}=plan.executionStats;
  console.log({calls,totalDocsExamined,totalKeysExamined,nReturned,executionTimeMillis});
});
