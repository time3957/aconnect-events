// Chrome DevTools pipe only. Called by the disposable replica-set integration test.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');

module.exports = async function checkBrowser({base, dir, admin, config, hub}) {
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
    const {targetId} = await send('Target.createTarget',{url:base+'/'});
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
    await visible('x-weather');
    for (let i=0;i<100 && !hub.wsClients.size;i++) await delay(50);
    assert.equal([...hub.wsClients.values()][0]?.festivalId,'fest_xmas_2027');
    assert.equal((await admin('admin/global-settings','PATCH',{activeEventId:'loykrathong'})).status,200);
    await visible('view-home');
    for (let n=0;n<150 && !hub.wsClients.size;n++) await delay(100);
    assert.equal(hub.wsClients.size,1,'Loy WebSocket did not connect');
    assert.equal((await admin('admin/global-settings','PATCH',{activeEventId:'xmas-2027'})).status,200);
    await visible('x-weather');
    for (let i=0;i<100 && !hub.wsClients.size;i++) await delay(50);
    assert.equal([...hub.wsClients.values()][0]?.festivalId,'fest_xmas_2027');
    await send('Page.navigate',{url:base+'/admin'},sessionId);
    await visible('input-admin-password');
    await evaluate('document.getElementById("input-admin-username").value='+JSON.stringify(config.adminUsername));
    await evaluate('document.getElementById("input-admin-password").value='+JSON.stringify(config.adminInitialPassword));
    await evaluate('document.getElementById("btn-admin-login-submit").click()');
    await visible('btn-admin-manage-loykrathong');
    await evaluate('document.getElementById("btn-admin-manage-loykrathong").click()');
    await visible('admin-loy-management');
    assert.equal(await evaluate('document.getElementById("adm-management-event").value'),'loykrathong');
    assert.equal((await admin('admin/global-settings')).data.activeEventId,'xmas-2027');
  } finally {
    if (chrome.exitCode === null && chrome.pid) {
      const exited = once(chrome,'exit');
      chrome.kill();
      await exited;
    }
  }
};
