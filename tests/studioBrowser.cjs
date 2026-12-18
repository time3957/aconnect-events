const assert=require('node:assert/strict');
const fs=require('node:fs');
module.exports=async({ctx,send,sessionId,click,tab,wait,evaluate,size,delay})=>{
  assert.equal(ctx.db.database.databaseName,'phase2_isolated');
  fs.mkdirSync('evidence/studio',{recursive:true});
  await evaluate('window.confirm=()=>true');
  await tab('studio');
  const shot=async name=>{
    await evaluate("document.querySelector('.xs').scrollIntoView()");
    await delay(350);
    const {data}=await send('Page.captureScreenshot',{format:'png'},sessionId);
    fs.writeFileSync('evidence/studio/'+name+'.png',Buffer.from(data,'base64'));
  };
  await wait("!!document.querySelector('#studio-art')?.dataset.viewport");
  await wait("document.querySelector('#xs-stage .x-company-logo')?.naturalWidth>0");
  await shot('default');
  await click('[data-do=add]');
  const {root}=await send('DOM.getDocument',{},sessionId);
  const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#xs-upload'},sessionId);
  await send('DOM.setFileInputFiles',{nodeId,files:[process.cwd()+'/frontend/assets/events/xmas/decorations/ornament-snowflake.png']},sessionId);
  await wait("!!document.querySelector('#xs-handles button')");
  await wait("document.querySelector('#xs-status').textContent.includes('1024×1024 px')");
  assert.ok(await evaluate("document.querySelector('#xs-status').textContent.includes('→')"));
  const coords=await evaluate("(()=>{const r=document.querySelector('#xs-handles button').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
  for(const [type,dx] of [['mousePressed',0],['mouseMoved',45],['mouseReleased',45]]){
    await send('Input.dispatchMouseEvent',{type,x:coords.x+dx,y:coords.y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1},sessionId);
  }
  assert.ok(await evaluate("Number(document.querySelector('[data-field=x]').value)>25"));
  await click('[data-select=logo]');
  await click('#xs-library [data-use]');
  await wait("document.querySelector('#xs-stage .x-company-logo')?.src.includes('/admin/studio/media/') && document.querySelector('#xs-stage .x-company-logo').naturalWidth>0");
  await click('[data-do=ornament]');
  await send('DOM.setFileInputFiles',{nodeId,files:[process.cwd()+'/frontend/assets/events/xmas/decorations/ornament-bell.png']},sessionId);
  await wait("document.querySelector('#xs-status').textContent.includes('256×256 px')");
  await wait("!!document.querySelector('[data-field=scale]')");
  await evaluate("document.querySelector('#xs-count').value='300';document.querySelector('#xs-count').dispatchEvent(new Event('change'))");
  await wait("document.querySelector('#studio-art')?.dataset.count==='60'");
  await shot('desktop');
  await evaluate("document.querySelector('#xs-device').value='mobile';document.querySelector('#xs-device').dispatchEvent(new Event('change'))");
  await wait("document.querySelector('#studio-art')?.dataset.viewport==='390x844'");
  await size(390,844);
  await shot('mobile');
  assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth'),false);
  await size(1366,768);
  for(const mode of ['continuous','classic','mixed','pairs']){
    await evaluate(`document.querySelector('#xs-rhythm').value='${mode}';document.querySelector('#xs-rhythm').dispatchEvent(new Event('change'))`);
    await wait(`document.querySelector('#studio-effects')?.dataset.rhythm==='${mode}'`);
  }
  await click('[data-do=draft]');
  await wait("document.querySelector('#xs-status')?.textContent.includes('รุ่น 1')");
  await ctx.db.update('festivals','fest_loy_krathong_v1',{activeEventId:'xmas-2027'});
  await ctx.db.update('festivals',ctx.festivalId,{status:'OPEN',statusSource:'MANUAL'});
  const {browserContextId}=await send('Target.createBrowserContext');
  const {targetId}=await send('Target.createTarget',{url:ctx.base+'/',browserContextId});
  const visitor=(await send('Target.attachToTarget',{targetId,flatten:true})).sessionId;
  const check=async expression=>(await send('Runtime.evaluate',{expression,returnByValue:true},visitor)).result?.value;
  const until=async expr=>{
    for(let n=0;n<180;n++){if(await check(expr))return;await delay(80)}
    throw Error(expr+' '+await check('document.title'));
  };
  await until("!!document.querySelector('#x-scene')?.dataset.viewport");
  await until("document.querySelector('#x-weather')?.dataset.rhythm==='mixed'");
  await check("window.startScene=document.querySelector('#x-scene');true");
  await click('[data-do=publish]');
  await until("document.querySelector('#x-weather')?.dataset.rhythm==='pairs'");
  await until("!window.startScene?.isConnected && !!document.querySelector('#x-scene')?.dataset.viewport");
  await until("document.querySelector('#x-stage .x-company-logo')?.src.includes('/scene-media/') && document.querySelector('#x-stage .x-company-logo').naturalWidth>0");
  const {data}=await send('Page.captureScreenshot',{format:'png'},visitor);
  fs.writeFileSync('evidence/studio/guest.png',Buffer.from(data,'base64'));
  await send('Page.bringToFront',{},sessionId);
  await wait("document.querySelector('#xs-status')?.textContent.includes('รุ่น 2')");
  await click('[data-do=copy]');
  await wait("document.querySelector('#xs-season')?.value==='fest_xmas_2028'");
  await shot('season');
  await tab('settings');
  await wait("document.querySelector('[name=eventYear]')?.value==='2028'");
  await tab('studio');
  await click('[data-do=activate]');
  await wait("document.querySelector('#xs-season')?.selectedOptions[0].textContent.includes('รอบหลัก')");
  assert.equal((await ctx.db.findById('festivals',ctx.festivalId)).activeSeasonId,'fest_xmas_2028');
  await until("document.title.includes('2028')");
  console.log('PASS studio upload, drag, preview, responsive, draft, publish, copy, settings and activate');
};
