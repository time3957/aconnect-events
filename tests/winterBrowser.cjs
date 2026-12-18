// Chrome DevTools pipe only. Called by the disposable replica-set integration test.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');

const ctx=require('./xFixture')();
require('node:test')('Christmas Public Chrome',async()=>{
  const {base,dir}=ctx;
  require('fs').mkdirSync('evidence',{recursive:true});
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
      const reply = JSON.parse(raw); if(reply.method==='Runtime.exceptionThrown'||reply.method==='Network.responseReceived'&&reply.params.response.status>=400) console.log('BROWSER ERROR',reply.params.response?.status,reply.params.response?.url?.split('?')[0],reply.params.exceptionDetails?.exception?.description?.slice(0,200));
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
    const {targetId} = await send('Target.createTarget',{url:'about:blank'});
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
      require('fs').writeFileSync('evidence/'+name+'.png',Buffer.from(data,'base64'));
    };
    const fs=require('node:fs');
    const runId='QA'+Date.now();
    console.log('Test Run',runId);
    await ctx.db.update('festivals','fest_loy_krathong_v1',{activeEventId:'xmas-2027'});
    await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:dir});
    await send('Page.enable',{},sessionId);
    await send('Runtime.enable',{},sessionId);
    await send('Network.enable',{},sessionId);
    await send('Network.setCacheDisabled',{cacheDisabled:true},sessionId);
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`
      window.framesDrawn=0;
      const clear=CanvasRenderingContext2D.prototype.clearRect;
      CanvasRenderingContext2D.prototype.clearRect=function(...args){
        if(this.canvas.id==='x-weather')framesDrawn++;
        return clear.apply(this,args);
      }
      window.confirm=()=>true;
    `},sessionId);
    const navigate=async()=>{
      await send('Page.navigate',{url:base+'/'},sessionId);
      await wait('window.framesDrawn>2').catch(async e=>{console.log(await evaluate('[typeof window.framesDrawn,window.framesDrawn,document.hidden,document.querySelector("#x-weather")?.width]'));throw e;});
    };
    await size(390,844);
    await navigate();
    assert.equal(await evaluate("document.querySelector('#winter-create').disabled"),true);
    await shot('closed');
    await ctx.db.update('festivals',ctx.festivalId,{status:'OPEN',statusSource:'MANUAL','settings.fireworkMode':'WISH'});
    const sizes=[[360,800],[390,844],[430,932],[768,1024],[1366,768],[1920,1080]];
    const responsive=async label=>{
      for(const [w,h] of sizes){
        await size(w,h);
        await delay(300);
        assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth && (!document.querySelector("dialog[open]") || document.querySelector("dialog[open]").scrollWidth<=document.querySelector("dialog[open]").clientWidth+1)'),true,label+' '+w);
        await shot(label+'-'+w);
      }
    };
    const perf=async n=>{
      await delay(400);
      const start=await evaluate('[framesDrawn,performance.now()]');
      await delay(2000);
      const shown=Number(await evaluate('document.querySelector("#x-scene").dataset.count'));
      assert.equal(shown,Math.min(n,(await evaluate("innerWidth"))<600?32:60));
      console.log(n,await evaluate(`({width:innerWidth,fps:Math.round((framesDrawn-${start[0]})*10000/(performance.now()-${start[1]}))/10,heap:performance.memory.usedJSHeapSize,bytes:performance.getEntriesByType('resource').concat(performance.getEntriesByType('navigation')).reduce((a,b)=>a+b.transferSize,0),requests:performance.getEntriesByType('resource').length+1,backgrounds:performance.getEntriesByType('resource').filter(e=>e.name.includes('/backgrounds/')).length})`));
    };
    await size(360,800);
    await navigate();
    await perf(0);
    await responsive('public');
    await size(1366,768);
    await navigate();
    await perf(0);
    const second=await send('Target.createTarget',{url:base+'/',background:true});
    const other=(await send('Target.attachToTarget',{targetId:second.targetId,flatten:true})).sessionId;
    const otherCount=async()=> (await send('Runtime.evaluate',{expression:'document.querySelector("#winter-count")?.textContent',returnByValue:true},other)).result.value;
    for(let i=0;i<60 && !await otherCount();i++)await delay(100);
    assert.match(await otherCount(),/^0 /);
    await send('Target.activateTarget',{targetId:second.targetId});
    const hub=require('../backend/src/services/socketService').socketService;
    for(let i=0;i<100 && hub.wsClients.size<2;i++)await delay(80);
    console.log('connected',hub.wsClients.size);
    await send('Target.activateTarget',{targetId});
    await click('#winter-create');
    await wait("document.querySelectorAll('.wc [name=templateId]').length===8");
    await evaluate(`(()=>{
      const f=document.querySelector('.wc').elements;
      f.templateId[2].click(); f.nickname.value='Winter';f.employeeId.value='${runId}';
      f.preset.value='';f.wishText.value='ขอให้ปีใหม่นี้เต็มไปด้วยรอยยิ้ม Happy New Year 2027';f.visibility.value='PUBLIC';
      f.wishText.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    await responsive('creator');
    await click('.wc button[type=submit]');
    await wait('document.querySelector("#winter-save")');
    console.log('counts',await otherCount(),await evaluate('document.querySelector("#winter-count").textContent'),hub.wsClients.size);
    for(let i=0;i<60 && !/^1 /.test(await otherCount());i++)await delay(100);
    assert.match(await otherCount(),/^1 /);
    console.log('Realtime other tab PASS');
    await send('Target.closeTarget',{targetId:second.targetId});
    await responsive('detail');
    const code=await evaluate('document.querySelector("#winter-dialog code").innerText.slice(-32)');
    assert.match(code,/^[a-f0-9]{32}$/);
    await click('#winter-save');
    for(let i=0;i<80&&!fs.readdirSync(dir).some(p=>p.endsWith('.png'));i++)await delay(100);
    const card=fs.readFileSync(dir+'/'+fs.readdirSync(dir).find(p=>p.endsWith('.png')));
    assert.deepEqual([card.readUInt32BE(16),card.readUInt32BE(20)],[1080,1350]);
    fs.writeFileSync('evidence/card.png',card);
    await click('#winter-highlight');
    await wait("document.querySelector('#winter-create').disabled && !document.querySelector('#winter-fire').disabled");
    await shot('ornament-used');
    await click('#winter-find');
    await evaluate(`document.querySelector('[name=code]').value='${code}'`);
    await click('#winter-dialog form button');
    await visible('winter-highlight');
    await click('#winter-highlight');
    await click('#winter-mine');
    await click('#winter-dialog button:nth-of-type(2)');
    await click('#winter-delete');
    await wait('!document.querySelector("dialog[open]")');
    assert.equal(await ctx.db.collection('releases').countDocuments({moderationStatus:'DELETED'}),1);
    console.log('Create, code, card, highlight, mine, delete PASS');
    await wait("!document.querySelector('#winter-create').disabled");
    await size(360,800);
    await click('#winter-fire');
    await wait("document.querySelectorAll('.wc [name=templateId]').length===8");
    await evaluate(`(()=>{
      const f=document.querySelector('.wc').elements;
      f.templateId[2].click(); f.nickname.value='Winter';
      f.wishText.value='Firework test'; f.visibility.value='PUBLIC';
      f.wishText.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    assert.equal(await evaluate("document.querySelector('.wc [name=employeeId]').required"),false);
    await shot('fire-creator');
    await click('.wc button[type=submit]');
    await wait('document.querySelector("#winter-replay")');
    await click('#winter-replay');
    await wait("document.querySelector('#winter-fire').disabled && !document.querySelector('#winter-create').disabled");
    await shot('fire-used');
    await navigate();
    await wait("document.querySelector('#winter-fire').textContent.includes('ยิงพลุแล้ว')");
    assert.equal(await ctx.db.collection('releases').countDocuments({type:'FIREWORK'}),1);
    await click('#winter-mine');
    await click('#winter-dialog button:nth-of-type(2)');
    await click('#winter-delete');
    await wait("!document.querySelector('#winter-fire').disabled");
    console.log('Firework optional employee, replay, reload, quota restoration PASS');
    const decorations=await ctx.db.collection('templates').find({festivalId:ctx.festivalId,type:'ORNAMENT'}).toArray();
    const sample=await ctx.db.collection('releases').findOne({moderationStatus:'DELETED'});
    let prev=0;
    const throttle=()=>send("Network.emulateNetworkConditions",{offline:false,latency:80,downloadThroughput:1250000,uploadThroughput:625000},sessionId);
    for(const n of [10,100,1000,5000]){
      await ctx.db.collection('releases').insertMany(Array.from({length:n-prev},(_,i)=>{
        const j=i+prev,id=runId+'-'+j;
        return {...sample,templateId:decorations[j%8].id,id,_id:id,moderationStatus:'APPROVED',ownerDeletedAt:null,employeeId:id,normalizedEmployeeId:id,guestId:id,idempotencyKey:id,lookupCode:require('node:crypto').randomBytes(16).toString('hex')};
      }));
      prev=n;
      await size(1366,768);
      await navigate();
      await perf(n);
      if(n===5000){
        await shot('loaded');
        await size(390,844);await navigate();await perf(n);
        await shot('loaded-mobile');
        await throttle();await navigate();console.log('10Mbps 80ms ready',await evaluate('performance.now()'));
      }
    }
  } finally {
    if(chrome.exitCode===null && chrome.pid){const exited=once(chrome,'exit');chrome.kill();await exited;}
  }
});
