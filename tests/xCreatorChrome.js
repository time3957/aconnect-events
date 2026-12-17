const fs=require('node:fs');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
require('node:test')('Christmas creator and souvenir Chrome',async t=>{
  const base=require('node:url').pathToFileURL(__dirname+'/xCreator.html').href,dir=fs.mkdtempSync(__dirname+'/xCreator-');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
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
    const {targetId} = await send('Target.createTarget',{url:base});
    const {sessionId} = await send('Target.attachToTarget',{targetId,flatten:true});
    await send('Target.activateTarget',{targetId});
    const evaluate = async expression => (await send('Runtime.evaluate',{expression,returnByValue:true},sessionId)).result?.value;
    for(let i=0;i<20;i++){
      if(await evaluate("!!window.verify"))break;
      await delay(100);
    }
    await send('Emulation.setDeviceMetricsOverride',{width:360,height:720,deviceScaleFactor:1,mobile:false},sessionId);
    const result=await send('Runtime.evaluate',{expression:'window.verify()',awaitPromise:true,returnByValue:true},sessionId);
    assert.ok(!result.exceptionDetails,result.exceptionDetails?.exception?.description);
    assert.deepEqual(result.result.value,[true,'ornament_christmas_star','image/png',1080,1920]);
  }finally{chrome.kill();await once(chrome,'exit');}
});
