// Chrome DevTools pipe only. Called by the disposable replica-set integration test.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');

const ctx=require('./xFixture')();
require('node:test')('Christmas Admin Chrome',async()=>{
  const {base,dir}=ctx;
  require('fs').mkdirSync('phase3-screenshots',{recursive:true});
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+\/events$/);
  const chrome = spawn('google-chrome', ['--headless','--disable-dev-shm-usage','--disable-extensions','--disable-component-update','--disable-sync','--disable-gpu','--no-proxy-server','--enable-features=NetworkServiceInProcess','--disable-search-engine-choice-screen','--disable-features=HttpsUpgrades','--disable-background-networking',
    '--no-first-run','--no-default-browser-check','--remote-debugging-pipe','--user-data-dir='+dir+'/chrome'],
    {stdio:['ignore','ignore','ignore','pipe','pipe']});
  const waiting = new Map();
  let seq = 0, buffer = '';
  chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
    const messages = (buffer+chunk).split('\0');
    buffer = messages.pop();
    for (const raw of messages) {
      const reply = JSON.parse(raw);
      waiting.get(reply.id)?.(reply);
      waiting.delete(reply.id);
    }
  });
  function send(method,params={},sessionId) {
    return new Promise((resolve,reject) => {
      const id = ++seq;
      const timer = setTimeout(()=>reject(new Error('Chrome timeout '+method)),20000);
      waiting.set(id, reply => {
        clearTimeout(timer);
        if (reply.error) reject(new Error(reply.error.message));
        else resolve(reply.result);
      });
      chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
    });
  }
  try {
    const {targetId} = await send('Target.createTarget',{url:base+'/admin'});
    const {sessionId} = await send('Target.attachToTarget',{targetId,flatten:true});
    await send('Target.activateTarget',{targetId});
    const evaluate = async expression => (await send('Runtime.evaluate',{expression,returnByValue:true},sessionId)).result?.value;
    const visible = async id => {
      for (let n=0;n<400;n++) {
        if (await evaluate('!!document.getElementById('+JSON.stringify(id)+')?.getClientRects().length')) return;
        await delay(100);
      }
      assert.fail('Expected visible '+id);
    };
    const wait=async expr=>{
      for(let i=0;i<100;i++){if(await evaluate(expr))return;await delay(50);}
      throw Error(expr+' '+await evaluate('document.body.innerText.slice(-450)'));
    };
    const click=async selector=>{
      await wait(`document.querySelector('${selector}')?.getClientRects().length`);
      await evaluate(`document.querySelector('${selector}').click()`);
    };
    const size=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false},sessionId);
    const shot=async name=>{
      await evaluate("window.scrollTo(0,0)");
      await delay(150);
      const {data}=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:await evaluate('({x:0,y:0,width:innerWidth,height:Math.min(document.body.scrollHeight,3200),scale:1})')},sessionId);
      require('fs').writeFileSync('phase3-screenshots/'+name+'.png',Buffer.from(data,'base64'));
    };
    const tab=async name=>{
      await click('[data-xt='+name+']');
      await wait(`document.querySelector('#x-content')?.dataset.loaded==='${name}'`);
    };
    await size(1366,768);
    await visible('input-admin-password');
    await evaluate(`document.querySelector('#input-admin-username').value=${JSON.stringify(ctx.username)};document.querySelector('#input-admin-password').value=${JSON.stringify(ctx.password)}`);
    await click('#btn-admin-login-submit');
    await click('#btn-admin-manage-xmas');
    await wait("document.querySelector('#x-total')?.textContent==='0'");
    if(process.env.TEST_PREVIEW_SPEED==='1'){
      await send('Network.enable',{},sessionId);
      await send('Network.emulateNetworkConditions',{offline:false,latency:100,downloadThroughput:625000,uploadThroughput:250000},sessionId);
      for(const name of ['ornament','firework','avatars','ornament','firework','avatars','studio','ornament','studio']){
        const result=await send('Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression:`(async()=>{
          performance.clearResourceTimings();
          const start=performance.now();
          document.querySelector('[data-xt="${name}"]').click();
          const ready=()=>document.querySelector('#x-content')?.dataset.loaded==='${name}';
          while(!ready() && performance.now()-start<15000)await new Promise(requestAnimationFrame);
          if(!ready())throw Error('timeout');
          const render=Math.round(performance.now()-start);
          await Promise.all([...document.querySelectorAll('#x-content img.x-art')].map(i=>i.decode()));
          await new Promise(requestAnimationFrame);
          const resources=performance.getEntriesByType('resource');
          return [render,Math.round(performance.now()-start),resources.length,Math.round(resources.reduce((n,r)=>n+r.transferSize,0)/1024)]
        })()`},sessionId);
        assert.ok(result.result.value);
        console.log(name,result.result.value);
      }
      return;
    }
    if(process.env.TEST_STUDIO==='1'){
      await require('./studioBrowser.cjs')({ctx,send,sessionId,click,tab,wait,evaluate,size,delay});
      return;
    }
    await ctx.seed();
    await click('#x-refresh');
    await wait("document.querySelector('#x-total')?.textContent==='5,000'");
    console.log('empty and seeded dashboard PASS');
    // ACTIONS
    const field=async (name,value)=>evaluate(`(()=>{const el=document.querySelector('#x-content [name="${name}"]');el[typeof ${JSON.stringify(value)}==='boolean'?'checked':'value']=${JSON.stringify(value)};el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    const act=async selector=>{
      await evaluate("window.previous=document.querySelector('#x-content')");
      await click(selector);
      await wait("!previous.isConnected && document.querySelector('#x-content')?.dataset.loaded");
    };
    const submit=()=>act('#x-editor [type=submit]');
    const switchTo=async key=>evaluate(`(()=>{const s=document.querySelector('#adm-management-event');s.value='${key}';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await evaluate("window.confirm=()=>true");
    await shot('01-dashboard');
    const labels=['dashboard','settings','schedule','activities','ornament','firework','avatars','presets','wishes','photos','export'];
    for(const [i,name] of labels.entries()){
      if(!i)continue;
      await tab(name);
      if(['ornament','firework'].includes(name)) assert.equal(await evaluate("document.querySelectorAll('#x-content tbody tr').length"),8);
      if(['ornament','avatars'].includes(name)){
        await wait("document.querySelectorAll('#x-content tbody img.x-art').length===document.querySelectorAll('#x-content tbody tr').length && [...document.querySelectorAll('#x-content tbody img.x-art')].every(i=>i.naturalWidth>0)");
      }
      if(name==='firework'){
        await wait("document.querySelectorAll('[data-burst] canvas').length===8 && [...document.querySelectorAll('[data-burst] canvas')].every(c=>c.getContext('2d').getImageData(0,0,216,216).data.some(Boolean))");
        const first=await evaluate("document.querySelector('[data-burst] canvas').toDataURL()");
        await click('[data-burst]');
        await delay(350);
        assert.notEqual(await evaluate("document.querySelector('[data-burst] canvas').toDataURL()"),first);
        await delay(2400);
      }
      if(['wishes','photos','export'].includes(name)) await wait("!!document.querySelector('#x-results tbody tr')");
      if(name==='export'){
        await field('hasEmployeeId','true');
        await click('#x-filter [type=submit]');
        await wait("document.querySelector('#x-csv')?.href.includes('hasEmployeeId=true')");
      }
      if(name==='photos'){
        await click('[data-x-action=detail]');
        await wait("document.querySelector('#x-detail img')?.naturalWidth===256");
      }
      await shot(String(i+1).padStart(2,'0')+'-'+name);
      console.log('loaded',name);
    }
    await tab('settings');
    assert.equal(await evaluate("!!document.querySelector('[name=requireEmployeeId]')"),false);
    await field('eventYear','2031');
    await field('heroTitle','Winter {year}');
    await field('heroSubtitleEn','Welcome {year}');
    await field('heroSubtitleTh','สวัสดีปีใหม่ {year}');
    await field('pageTitle','ACONNECT {year} | Events');
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.x-display-preview em,.x-display-preview span,.x-display-preview div p,.x-display-preview output'),el=>el.textContent)"),
      ['Winter 2031','Welcome 2031','สวัสดีปีใหม่ 2031','ACONNECT 2031 | Events']);
    await field('title','ปีใหม่ {year}');
    await evaluate("window.confirm=()=>false");
    await switchTo('loykrathong');
    assert.equal(await evaluate("document.querySelector('#adm-management-event').value"),'xmas-2027');
    await evaluate("window.confirm=()=>true;window.calls=[];window.realFetch=fetch;window.fetch=(url,opts)=>{calls.push([url,opts?.method]);return realFetch(url,opts)}");
    await field('allowPhotoUpload',false);
    await field('ANONYMOUS',false);
    await evaluate("document.querySelector('#x-editor').requestSubmit(); document.querySelector('#x-editor').requestSubmit()");
    await wait("calls.length>=3 && document.querySelector('#x-editor') && !document.querySelector('#x-content').inert");
    assert.equal(await evaluate("calls.filter(c=>c[1]==='PATCH').length"),1);
    assert.equal(await evaluate("document.querySelector('#x-editor [name=title]').value"),'ปีใหม่ {year}');
    assert.equal(await evaluate("document.querySelector('#x-editor [name=eventYear]').value"),'2031');
    assert.equal(await evaluate("document.querySelector('#adm-management-event option:checked').textContent"),'ปีใหม่ 2031');
    for(const k of ['allowPhotoUpload','ANONYMOUS'])assert.equal(await evaluate("document.querySelector('#x-editor [name="+k+"]').checked"),false);
    await tab('schedule');
    await field('status','OPEN');await submit();
    assert.equal(await evaluate("document.querySelector('#x-editor [name=status]').value"),'OPEN');
    await field('status','CLOSED');await submit();
    assert.equal(await evaluate("document.querySelector('#x-editor [name=status]').value"),'CLOSED');
    await field('statusSource','AUTO');await field('startAt','2027-01-02T10:00');await field('endAt','2027-01-01T10:00');
    await click('#x-editor [type=submit]');
    await wait("document.querySelector('#x-editor [role=alert]').textContent.length>0");
    await field('startAt','2026-01-01T10:00');await submit();
    assert.equal(await evaluate("document.querySelector('#x-editor [name=statusSource]').value"),'AUTO');
    await field('statusSource','MANUAL');await field('status','CLOSED');await submit();
    await tab('activities');await field('ORNAMENT',false);await submit();
    assert.equal(await evaluate("document.querySelector('[name=ORNAMENT]').checked"),false);
    console.log('settings, schedule, guard, duplicate, activity PASS');
    for(const name of ['ornament','firework','avatars','presets']){
      await tab(name);
      await click('#x-new');
      await field(name==='presets'?'wishText':'name','เทศกาลทดสอบ');
      await submit();
      await click('[data-edit="0"]');
      await field('sortOrder','99'); await field('isActive',false); await submit();
      await wait("document.querySelector('#x-content tbody').innerText.includes('99')");
      if(name==='avatars'){
        await click('[data-edit="0"]');
        await evaluate(`(()=>{const c=document.createElement('canvas');c.width=c.height=80;const t=new DataTransfer();t.items.add(new File([Uint8Array.from(atob(c.toDataURL().split(',')[1]),s=>s.charCodeAt(0))],'test.png',{type:'image/png'}));document.querySelector('#x-edit input[type=file]').files=t.files})()`);
        await act('#x-upload');await wait("document.querySelector('#x-content img')?.naturalWidth===80");
      }
      if(name==='presets')await evaluate("document.querySelector('#x-filter').value='FIREWORK';document.querySelector('#x-filter').dispatchEvent(new Event('change'))");
      if(name==='presets')assert.equal(await evaluate("document.querySelector('#x-content tbody').innerText.includes('ORNAMENT')"),false);
      console.log('edited',name);
    }
    await tab('wishes');
    assert.equal(await evaluate("document.querySelectorAll('#x-results tbody tr').length"),25);
    assert.equal(await evaluate("document.querySelectorAll('#x-results img').length"),0);
    await click('[data-x-action=next]');await wait("document.querySelector('#x-results').innerText.includes('หน้า 2')");
    for(const type of ['ORNAMENT','FIREWORK']){
      await field('type',type);await click('#x-filter [type=submit]');
      await wait(`document.querySelector('#x-results tbody tr')?.innerText.includes('${type}')`);
    }
    await field('type','');await field('code','XMAS0000');await click('#x-filter [type=submit]');
    await wait("document.querySelectorAll('#x-results tbody tr').length===1");
    for(const op of ['resolve','hide','unhide']){
      await click('[data-x-action=detail]');await act('[data-x-action='+op+']');
    }
    await tab('photos');
    for(const op of ['approve','reject']){
      await click('[data-x-action=detail]');await act('[data-x-action='+op+']');
    }
    await tab('wishes');await click('[data-x-action=detail]');await act('[data-x-action=delete]');
    const row=await ctx.db.findById('releases','wish-0',ctx.festivalId);
    assert.equal(row.moderationStatus,'DELETED');assert.equal(row.christmasQuotaHeld,true);
    console.log('wish and photo actions PASS');
    await click('#btn-admin-nav-audit');
    await evaluate("document.querySelector('#adm-audit-scope').value='event:xmas-2027';document.querySelector('#adm-audit-scope').dispatchEvent(new Event('change'))");
    await wait("document.querySelector('#adm-audit-logs-list').innerText.includes('UPDATE_SETTINGS')");
    for(const key of ['UPDATE_AVATAR','MODERATE_RELEASE','UPDATE_TEMPLATE','CREATE_TEMPLATE'])assert.ok(await evaluate("document.querySelector('#adm-audit-logs-list').innerText.includes('"+key+"')"));
    const logs=await ctx.db.collection('audit_logs').find({festivalId:ctx.festivalId}).toArray();
    for(const key of ['activities','avatars','presetWishes'])assert.ok(logs.some(log=>log.details.settings?.includes(key)));
    for(const key of ['APPROVED','REJECTED'])assert.ok(logs.some(log=>log.details.avatarModerationStatus===key));
    assert.ok(await evaluate("document.querySelector('#adm-audit-logs-list').innerText.includes('PENDING → REJECTED')"));
    await shot('12-audit');
    await click('#btn-admin-nav-management');
    // RESPONSIVE
    await tab('dashboard');
    const heap=async()=>{
      await send('HeapProfiler.collectGarbage',{},sessionId);
      const {usedSize}=await send('Runtime.getHeapUsage',{},sessionId);
      const {nodes,jsEventListeners}=await send('Memory.getDOMCounters',{},sessionId);
      return {usedSize,nodes,jsEventListeners};
    };
    await evaluate('window.previous=null;calls.length=0');
    console.log('before switches',await heap());
    for(let i=0;i<10;i++){
      await switchTo('loykrathong');
      await visible('admin-loy-management');
      assert.equal(await evaluate("document.querySelector('#x-admin').childElementCount"),0);
      await switchTo('xmas-2027');
      await wait("document.querySelector('#x-total')?.textContent==='5,000'");
    }
    console.log('after switches',await heap(),'requests',await evaluate('calls.length'));
    await evaluate(`window.fetch=async(url,opts)=>{if(url.includes('/admin/settings')){const result=await realFetch(url,{...opts,signal:undefined});await new Promise(resolve=>setTimeout(resolve,550));return result;}return realFetch(url,opts)}`);
    await click('[data-xt=settings]');await switchTo('loykrathong');await delay(750);
    assert.equal(await evaluate("document.querySelector('#x-admin').childElementCount"),0);
    await evaluate("window.fetch=(url,opts)=>url.includes('dashboard?summary')?Promise.resolve(new Response('{}',{status:503})):realFetch(url,opts)");
    await switchTo('xmas-2027');await wait("document.querySelector('#x-content')?.textContent.includes('503')");
    await evaluate('window.fetch=realFetch');await click('#x-refresh');await visible('x-total');
    for(const [w,h] of [[1920,1080],[1366,768],[768,1024],[430,932],[390,844],[360,800]]){
      await size(w,h);
      for(const name of labels){
        const coords=await evaluate(`(()=>{const b=document.querySelector('[data-xt=${name}]');b.scrollIntoView({block:'center',behavior:'instant'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
        for(const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent',{type,...coords,button:'left',clickCount:1},sessionId);
        await wait(`document.querySelector('#x-content')?.dataset.loaded==='${name}'`);
        if(name==='photos'){await field('avatarModerationStatus','REJECTED');await click('#x-filter [type=submit]');}
        if(name==='wishes'||name==='photos')await click('[data-x-action=detail]');
        if(name==='ornament'||name==='avatars')await click('[data-edit="0"]');
        const bad=await evaluate(`[document.documentElement.scrollWidth>innerWidth,...Array.from(document.querySelectorAll('#x-admin button,#x-admin label,#x-admin summary,#x-admin h3')).filter(e=>e.getClientRects().length && !e.closest('.x-scroll') && (e.scrollWidth>e.clientWidth+2 && e.clientWidth || e.getBoundingClientRect().right>innerWidth+1)).map(e=>e.innerText.slice(0,30))]`);
        assert.deepEqual(bad,[false],w+' '+name+JSON.stringify(bad));
        if(name==='dashboard'||name==='settings')await shot('admin-'+name+'-'+w);
        if(w===390 && ['dashboard','settings','wishes'].includes(name))await shot(({dashboard:'13',settings:'14',wishes:'15'})[name]+'-mobile-'+name);
      }
      console.log('responsive PASS',w,h);
    }
    assert.equal(await evaluate("document.querySelector('#adm-management-active-label').innerText.includes('loykrathong')"),true);
    const global=await ctx.db.findById('festivals','fest_loy_krathong_v1');
    assert.equal(global.activeEventId,'loykrathong');
    await click('#btn-admin-logout');await visible('input-admin-password');
  } finally {
    if(chrome.exitCode===null && chrome.pid){const exited=once(chrome,'exit');chrome.kill();await exited;}
  }
});
