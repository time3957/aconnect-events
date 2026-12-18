// Chrome DevTools pipe only. Called by the disposable replica-set integration test.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');

const ctx=require('./xFixture')();
const loadMode=process.env.TREE_LOAD==='1';
const out=loadMode?'evidence/tree-display':'evidence/tree';
require('node:test')('Christmas Shared Tree',async()=>{
  const {base,dir}=ctx;
  require('fs').mkdirSync(out,{recursive:true});
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+\/events$/);
  const chrome = spawn('google-chrome', ['--headless','--disable-dev-shm-usage','--disable-extensions','--disable-component-update','--disable-sync','--disable-gpu','--no-proxy-server','--enable-features=NetworkServiceInProcess','--disable-search-engine-choice-screen','--disable-features=HttpsUpgrades','--disable-background-networking',
    '--no-first-run','--no-default-browser-check','--remote-debugging-pipe','--user-data-dir='+dir+'/chrome'],
    {stdio:['ignore','ignore','ignore','pipe','pipe']});
  const frames=[],errors=[];
  const waiting = new Map();
  let seq = 0, buffer = '';
  chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
    const messages = (buffer+chunk).split('\0');
    buffer = messages.pop();
    for (const raw of messages) {
      const reply = JSON.parse(raw);
      if(reply.method==='Network.webSocketFrameReceived'){const msg=JSON.parse(reply.params.response.payloadData);if(msg.event==='festival:release:created')frames.push([reply.sessionId,msg.data.releaseId]);}
      if(reply.method==='Runtime.exceptionThrown') errors.push(reply.params.exceptionDetails.text);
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
    const {db,festivalId}=ctx,loy='fest_loy_krathong_v1',run='TREE'+Date.now();
    console.log('Run',run);
    assert.equal(db.database.databaseName,'phase2_isolated');
    await db.update('festivals',loy,{activeEventId:'xmas-2027'});
    await db.update('festivals',festivalId,{status:'OPEN',statusSource:'MANUAL','settings.fireworkMode':'WISH'});
    const seed={type:'ORNAMENT',moderationStatus:'APPROVED',visibility:'PUBLIC',createdAt:new Date().toISOString(),testRunId:run,festivalId};
    if(!loadMode)for(const [id,patch] of [['foreign',{festivalId:loy,type:'KRATHONG'}],['private',{visibility:'PRIVATE'}],['pending',{moderationStatus:'PENDING'}],['deleted',{moderationStatus:'DELETED'}],['hidden',{moderationStatus:'HIDDEN'}]]){
      await db.insert('releases',{...seed,id,guestId:id,wishText:id,...patch});
    }
    const auth=await fetch(base+'/api/admin/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:ctx.username,password:ctx.password})});
    assert.equal(auth.status,200);
    const cookie=auth.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
    async function moderate(id,moderationStatus){
      const res=await fetch(base+'/api/admin/releases/'+id,{method:'PATCH',headers:{cookie,'content-type':'application/json','x-management-event-id':'xmas-2027'},body:JSON.stringify({moderationStatus})});
      assert.equal(res.status,200);
    }
    async function guest(name,width,height){
      const {browserContextId}=await send('Target.createBrowserContext');
      const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId});
      const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
      const call=(method,params={})=>send(method,params,sessionId);
      const activate=()=>send('Target.activateTarget',{targetId});
      await activate();
      await call('Network.enable');await call('Runtime.enable');await call('Page.enable');
      await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
      if(width<600)await call('Emulation.setTouchEmulationEnabled',{enabled:true});
      // Observe the positions of real ornament bitmaps without changing the renderer.
      await call('Page.addScriptToEvaluateOnNewDocument',{source:`
        window.dots=[];window.framesDrawn=0;const kinds=new Map();
        const proto=CanvasRenderingContext2D.prototype,draw=proto.drawImage,clear=proto.clearRect;
        proto.clearRect=function(...args){if(this.canvas.id==='x-weather'){dots=[];framesDrawn++;}return clear.apply(this,args)};
        proto.drawImage=function(img,x,y,w,h){
          if(this.canvas.id==='x-weather' && img instanceof ImageBitmap && img.width===144) {if(!kinds.has(img))kinds.set(img,kinds.size);dots.push([x+w/2,y+h/2,w,kinds.get(img)]);}
          return draw.apply(this,arguments);
        };`});
      const evaluate=async expression=>{
        const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
        if(r.exceptionDetails)throw Error(r.exceptionDetails.text);
        return r.result.value;
      };
      async function wait(expr,timeout=9600){
        for(let n=0;n<timeout/60;n++){if(await evaluate(expr))return;await delay(60);}
        throw Error(name+' timeout '+expr);
      }
      const count=async n=>{await activate();await wait(`document.querySelector('#x-scene')?.dataset.count==='${n}' && dots.length===${n}`);await delay(650);};
      const shot=async label=>{
        const {data}=await call('Page.captureScreenshot',{format:'png'});
        require('node:fs').writeFileSync(out+'/'+name+'-'+label+'.png',Buffer.from(data,'base64'));
      };
      const click=selector=>evaluate(`document.querySelector('${selector}').click()`);
      async function hang(i){
        await activate();
        await click('#winter-create');
        await wait("document.querySelectorAll('.wc [name=templateId]').length===8");
        await evaluate(`(()=>{
          const f=document.querySelector('.wc').elements;
          f.templateId[${i}].click(); f.nickname.value='Guest ${name}';
          f.employeeId.value='${name==='A'?run:''}';
          f.preset.value=''; f.visibility.value='PUBLIC';
          f.wishText.value='Happy 2027 from ${name}';f.wishText.dispatchEvent(new Event('input',{bubbles:true}));

        })()`);
        await click('.wc button[type=submit]');
        await wait("!!document.querySelector('#winter-save')");
        await click('.winter-close');
        return db.collection('releases').findOne({nickname:'Guest '+name});
      }
      const live=async()=>{
        const page=await evaluate("fetch('/events/api/releases/live?type=ORNAMENT').then(r=>r.json())");
        assert.doesNotMatch(JSON.stringify(page),/employeeId|guestId|lookupCode|TREE\d+/i);
        return page.releases.map(r=>r.id).sort();
      };
      async function read(label){
        const dots=await evaluate('dots'),found={};
        for(const [x,y,w] of dots){
          assert.ok(x>0 && x<width && y>0 && y<height);
          for(const [xx,yy,ww] of dots) if(x!==xx||y!==yy)assert.ok(Math.hypot(x-xx,y-yy)>(w+ww)/2);
          if(width<600){
            await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
            await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
          }else for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
          await wait("!!document.querySelector('dialog[open] blockquote')");
          const text=await evaluate("document.querySelector('blockquote').textContent");
          assert.ok(!found[text]);
          found[text]=[x,y];
          if(label && text.endsWith(name==='A'?'B':'A'))await shot(label);
          await click('.winter-close');await delay(50);
        }
        return found;
      }
      await call('Page.navigate',{url:base+'/'});
      await wait("document.querySelector('#x-weather')?.dataset.running==='true'");
      return {count,evaluate,wait,click,shot,hang,read,live,sessionId,activate,close:()=>send('Target.disposeBrowserContext',{browserContextId}),reload:async()=>{
        await call('Page.reload',{ignoreCache:true});await delay(450);
        await wait("document.querySelector('#x-weather')?.dataset.running==='true'");
      }};
    }
    if(loadMode){
      await require('./treeLoad.cjs')(ctx,run,guest);
      assert.deepEqual(errors,[]);
      return;
    }
    const A=await guest('A',1366,768);
    await A.count(0);
    const displayPatch=async settings=>{
      const response=await fetch(base+'/api/admin/settings',{method:'PATCH',headers:{cookie,'content-type':'application/json','x-management-event-id':'xmas-2027'},body:JSON.stringify({settings})});
      assert.equal(response.status,200);
    };
    assert.equal(await A.evaluate('document.title'),'Christmas & New Year 2027 | Events');
    await displayPatch({eventYear:'2031',heroTitle:'Winter {year}',heroSubtitleEn:'Welcome {year}',
      heroSubtitleTh:'สวัสดีปีใหม่ {year}',pageTitle:'ACONNECT {year} | Events'});
    await A.wait("document.title==='ACONNECT 2031 | Events'");
    assert.deepEqual(await A.evaluate("Array.from(document.querySelectorAll('#xmas-heading em,#xmas-heading span,#winter-greeting'),e=>e.textContent)"),
      ['Winter 2031','Welcome 2031','สวัสดีปีใหม่ 2031']);
    await A.shot('display-2031');
    await A.reload();
    assert.equal(await A.evaluate('document.title'),'ACONNECT 2031 | Events');
    await displayPatch({eventYear:'',heroTitle:'',heroSubtitleEn:'',heroSubtitleTh:'',pageTitle:''});
    await A.wait("document.title==='Christmas & New Year 2027 | Events'");
    console.log('PASS year, hero, title, realtime, reload and empty defaults');
    const a=await A.hang(0);
    assert.equal(a.employeeId,run);
    await A.count(1);
    const B=await guest('B',390,844);
    await B.count(1);assert.deepEqual(await B.live(),[a.id]);
    await B.shot('sees-A');assert.ok((await B.read('reads-A'))[a.wishText]);
    const tickerText="document.querySelector('#winter-ticker bdi')?.textContent";
    await B.wait(tickerText+".includes('Happy 2027 from A')");
    assert.ok(!(await B.evaluate(tickerText)).includes(run));
    await B.click('#winter-ticker');
    await B.reload();
    await B.wait("document.querySelector('#winter-ticker')?.getAttribute('aria-pressed')==='false' && !document.querySelector('#winter-ticker').hidden");
    assert.equal(await B.evaluate(tickerText),'');
    await B.click('#winter-ticker');
    await B.wait(tickerText+".includes('Happy 2027 from A')");
    const b=await B.hang(4);
    assert.notEqual(a.guestId,b.guestId);assert.ok(!b.employeeId);
    await B.count(2);await B.shot('both');
    await B.wait("document.querySelectorAll('#winter-list bdi').length===2");
    await B.evaluate("document.querySelector('#winter-ticker bdi').getAnimations()[0].finish()");
    await B.wait(tickerText+".includes('Happy 2027 from B')");
    const expected=[a.id,b.id].sort();
    await A.count(2);
    assert.ok(frames.some(([session,id])=>session===A.sessionId && id===b.id));
    await A.shot('realtime');assert.ok((await A.read('reads-B'))[b.wishText]);
    console.log('PASS A/B separate guests, realtime WS, touch and mouse');
    const first='#winter-list>div button:first-child';
    await A.wait("document.querySelector('#winter-list bdi')?.textContent==='Guest B'");
    await A.click('#winter-recent');
    await A.wait("document.querySelector('#winter-list').open");
    await A.click(first);
    await A.wait("!document.querySelector('#winter-list').open");
    assert.equal(await A.evaluate("document.querySelector('#winter-dialog').open"),false);
    await B.activate();
    await B.click('#winter-recent');
    await B.wait("document.querySelector('#winter-list').open");
    await B.click('#winter-list header button');
    await B.click('#winter-fire');
    await B.wait("document.querySelectorAll('.wc [name=templateId]').length===8");
    await B.evaluate(`(()=>{
      const f=document.querySelector('.wc').elements;
      f.templateId[2].click();f.nickname.value='Star B';f.preset.value='';f.visibility.value='PUBLIC';
      f.wishText.value='Firework test';f.wishText.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    await B.click('.wc button[type=submit]');
    await B.wait("!!document.querySelector('#winter-replay')");
    await B.click('.winter-close');
    for(const actor of [B,A]){
      await actor.activate();
      await actor.wait("document.querySelector('#winter-list bdi')?.textContent==='Star B'");
      assert.equal(await actor.evaluate("document.querySelectorAll('#winter-list>div button').length"),3);
      assert.equal(await actor.evaluate("document.querySelector('#winter-list>div button').dataset.mine"),String(actor===B));
      await actor.shot('recent');
    }
    await A.click('#winter-recent');
    await A.wait("document.querySelector('#winter-list').open");
    await A.click(first);
    await A.wait("document.querySelector('dialog[open] blockquote')?.textContent==='Firework test'");
    await A.click('#winter-replay');
    console.log('PASS latest ornament + firework, owner highlight, public details and replay');
    const C=await guest('C',430,932);
    await C.count(2);assert.deepEqual(await C.live(),expected);
    const before=await C.read();await C.shot('before');
    await C.reload();await C.count(2);assert.deepEqual(await C.live(),expected);
    const after=await C.read();await C.shot('after');
    console.log('C before/after',before,after);
    assert.deepEqual(after,before);
    await B.activate();
    assert.equal(await B.evaluate(`fetch('/events/api/me/releases/${a.id}',{method:'DELETE',headers:{'Content-Type':'application/json','X-Expected-Event-Id':'xmas-2027'},body:'{"type":"ORNAMENT"}'}).then(r=>r.status)`),403);
    console.log('PASS C new context and refresh, B cannot delete A');
    const templates=await db.collection('templates').find({festivalId,type:'ORNAMENT'}).toArray();
    assert.equal(templates.length,8);
    for(const [i,t] of templates.filter(t=>![a.templateId,b.templateId].includes(t.id)).entries()){
      const id='extra'+i;
      await db.insert('releases',{...seed,id,templateId:t.id,guestId:id,nickname:id,wishText:id});
    }
    for(const actor of [A,B]){
      await actor.activate();await actor.reload();await actor.count(8);
      assert.equal(Object.keys(await actor.read()).length,8);await actor.shot('eight');
    }
    console.log('PASS all 8 types readable, no overlap or foreign/private records');
    await C.activate();await C.reload();await C.count(8);
    await moderate(a.id,'HIDDEN');
    for(const actor of [A,B,C]){
      await actor.wait("!document.querySelector('#winter-list').textContent.includes('Guest A')");
      await actor.wait("!"+tickerText+".includes('Happy 2027 from A')");
      await actor.count(7);assert.ok(!(await actor.live()).includes(a.id));
    }
    await A.activate();
    await A.click('#winter-mine');
    await A.wait("!!document.querySelector('dialog[open] button:nth-of-type(2)')");
    await A.click('dialog[open] button:nth-of-type(2)');
    await A.wait("!!document.querySelector('#winter-save')");
    assert.equal(await A.evaluate("!!document.querySelector('#winter-highlight')"),false,'hidden wish cannot be returned to tree by owner');
    await A.click('.winter-close');
    await moderate(b.id,'DELETED');
    for(const actor of [A,B,C]){
      await actor.count(6);assert.ok(!(await actor.live()).includes(b.id));
    }
    await B.shot('moderated');
    await moderate(a.id,'APPROVED');
    await B.count(7);
    assert.ok((await B.read())[a.wishText]);
    assert.deepEqual(errors,[]);
    console.log('PASS moderation hide + delete, privacy, isolation');
  } finally {
    if(chrome.exitCode===null){const exit=once(chrome,'exit');chrome.kill();await exit;}
  }
});
