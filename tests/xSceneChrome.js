const fs=require('node:fs');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
require('node:test')('Christmas scene standalone Chrome',async t=>{
  const dir=fs.mkdtempSync(__dirname+'/xTemp-');
  fs.writeFileSync(dir+'/test.html','<!doctype html><body style="margin:0"><div id="view-xmas"><div id="x-stage"></div></div></body>');
  const base=require('node:url').pathToFileURL(dir+'/test.html').href;
  t.after(()=>{fs.rmSync(dir,{recursive:true,force:true});});
  const chrome = spawn('google-chrome', ['--headless','--allow-file-access-from-files','--disable-dev-shm-usage','--disable-extensions','--disable-component-update','--disable-sync','--disable-gpu','--no-proxy-server','--enable-features=NetworkServiceInProcess','--disable-search-engine-choice-screen','--disable-features=HttpsUpgrades','--disable-background-networking',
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
      const timer = setTimeout(()=>reject(new Error('Chrome timeout '+method)),35000);
      waiting.set(id, reply => {
        clearTimeout(timer);
        if (reply.error) reject(new Error(reply.error.message));
        else resolve(reply.result);
      });
      chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
    });
  }
  try {
    const {targetId} = await send('Target.createTarget',{url:base});
    const {sessionId} = await send('Target.attachToTarget',{targetId,flatten:true});
    await send('Target.activateTarget',{targetId});

    const evaluate = async expression => (await send('Runtime.evaluate',{expression,returnByValue:true},sessionId)).result?.value;
    for(let i=0;i<100;i++){
      if(await evaluate("!!document.getElementById('x-stage')"))break;
      await delay(100);
    }
    const result=await send('Runtime.evaluate',{expression:`(async()=>{
      const {mount}=await import('../../frontend/src/xmas/scene.js');
      const controller=new AbortController(),sounds=[];
      const stage=document.getElementById('x-stage');
      let selected;
      const timers=new Set(),start=window.setInterval,stop=window.clearInterval;
      window.setInterval=(fn,ms)=>{const id=start(fn,ms);if(ms===25000)timers.add(id);return id;};
      window.clearInterval=id=>{timers.delete(id);stop(id);};
      const view=await mount(stage,controller.signal,{onSound:n=>sounds.push(n),onSelect:r=>selected=r.id,
        loadPage:async()=>({releases:Array.from({length:24},(_,i)=>({id:'a'+i,templateId:'ornament_christmas_star'}))})});
      await view.refresh();
      const canvas=document.getElementById('x-weather'),scene=document.getElementById('x-scene');
      const count=scene.dataset.count;
      for(const hidden of [false,true,false]){
        Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
        document.dispatchEvent(new Event('visibilitychange'));
        if(timers.size!==Number(!hidden))throw Error('rotation timer visibility');
      }
      const ctx=canvas.getContext('2d'),fill=ctx.fillRect;
      const sides=new Set();
      ctx.fillRect=function(x,y,w,h){
        if(w===2.4 && h===2.4)sides.add(x<innerWidth/2?'left':'right');
        return fill.call(this,x,y,w,h);
      };
      const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
      await wait(10000);
      if(sides.size!==2 || sounds.length)throw Error('expected silent alternating fireworks');
      view.update({fireworksEnabled:false});
      sides.clear();
      await wait(6500);
      if(sides.size)throw Error('disabled fireworks still running');
      view.update({fireworksEnabled:true});
      ctx.fillRect=fill;
      for(let x=0;x<innerWidth&&!selected;x+=10)for(let y=0;y<innerHeight&&!selected;y+=10)
        canvas.dispatchEvent(new MouseEvent('click',{clientX:x,clientY:y}));
      await view.celebrate({id:'a25',templateId:'ornament_christmas_bell'});
      view.update({animationEnabled:false});
      view.remove('a25');
      const after=scene.dataset.count;
      controller.abort();
      return [count,selected,sounds,after,stage.children.length];
    })()`,awaitPromise:true,returnByValue:true},sessionId);
    assert.ok(!result.exceptionDetails,result.exceptionDetails?.exception?.description);
    const [count,selected,sounds,after,nodes]=result.result.value;
    assert.match(selected,/^a\d+$/);
    assert.deepEqual(sounds,['bell','hang','fireworks']);
    assert.equal(+count,24);
    assert.equal(+after,24);
    assert.equal(nodes,0);
  }finally{chrome.kill();await once(chrome,'exit');}
});
