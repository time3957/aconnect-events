// Run directly with node. Only the disposable loopback replica is used.
if(process.env.NODE_TEST_CONTEXT)return;
const ctx=require('./xFixture')();
require('node:test')('Christmas shared tree preview',async()=>{
  const run='TREE'+Date.now();
  const fixture=require('./treeData.cjs')(ctx,run);
  await ctx.db.update('festivals','fest_loy_krathong_v1',{activeEventId:'xmas-2027'});
  await ctx.db.update('festivals',ctx.festivalId,{status:'OPEN',statusSource:'MANUAL'});
  try{
    await fixture.add(0,300);
    console.log(run,ctx.base+'/','Ctrl+C to clean up');
    await new Promise(resolve=>{
      process.once('SIGINT',resolve);
      process.once('SIGTERM',resolve);
    });
  }finally{
    await fixture.cleanup();
  }
});
