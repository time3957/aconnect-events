const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const config = require('../backend/src/config');
const dir = fs.mkdtempSync('/tmp/x-catalog-');
config.storageDir = config.tempDir = dir;
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
const { storeCatalogImage, catalogPath } = require('../backend/src/services/catalogImage');
test('Christmas catalog validates ID, MIME, size and decoded image before replacing preview', async()=>{
  assert.throws(()=>catalogPath('../bad'));
  const png = 'data:image/png;base64,'+require('node:child_process').execFileSync('python3',['-c','from PIL import Image;import sys;Image.new("RGB",(256,256),"red").save(sys.stdout.buffer,"PNG")']).toString('base64');
  await storeCatalogImage('star',png);
  const good = fs.readFileSync(catalogPath('star'));
  assert.equal(good.toString('ascii',8,12),'WEBP');
  for(const bad of [png.replace('png','jpeg'),png.slice(0,70),'data:image/png;base64,'+'a'.repeat(7100000)]) await assert.rejects(storeCatalogImage('star',bad));
  assert.deepEqual(fs.readFileSync(catalogPath('star')),good);
  assert.equal(fs.readdirSync(dir).length,1);
});
