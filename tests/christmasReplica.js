// Start a disposable local replica set. Never use the application's URI or credentials.
const { before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { once } = require('node:events');
const { MongoClient } = require('mongodb');

module.exports = function isolatedReplica(db, setup, teardown) {
  let child, dir;
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'festival-rs-'));
    const listener = require('node:net').createServer().listen(0,'127.0.0.1');
    await once(listener,'listening');
    const host = '127.0.0.1:' + listener.address().port;
    listener.close();
    await once(listener,'close');
    child = spawn('mongod',['--dbpath',dir,'--port',host.split(':')[1],'--bind_ip','127.0.0.1','--nounixsocket','--replSet','phase2','--oplogSize','50','--wiredTigerCacheSizeGB','0.25'],{stdio:['ignore','pipe','inherit']});
    await new Promise((resolve,reject) => {
      child.once('error',reject);
      child.once('exit',()=>reject(new Error('isolated mongod exited')));
      child.stdout.on('data',chunk => { if (chunk.includes('Waiting for connections')) resolve(); });
    });
    db.client = await new MongoClient('mongodb://'+host+'/?directConnection=true',{serverSelectionTimeoutMS:5000}).connect();
    const admin = db.client.db('admin');
    const info = await admin.command({getCmdLineOpts:1});
    assert.equal(info.parsed.storage.dbPath,dir);
    await admin.command({replSetInitiate:{_id:'phase2',members:[{_id:0,host}]}});
    for (let n=0; !(await admin.command({hello:1})).isWritablePrimary; n++) {
      assert.ok(n<100);
      await new Promise(done=>setTimeout(done,100));
    }
    db.database = db.client.db('phase2_isolated');
    await db._ensureIndexes();
    await setup(dir);
  }, {timeout:20000});
  after(async () => {
    if (teardown) await teardown();
    await db.close();
    if (child?.pid && child.exitCode === null) { const exit = once(child,'exit'); child.kill(); await exit; }
    if (dir) rmSync(dir,{recursive:true,force:true});
  });
};
