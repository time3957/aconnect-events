const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {tmpdir}=require('node:os');

function fixture(t,expr) {
  const dir=fs.mkdtempSync(path.join(tmpdir(),'xmas-budget-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  execFileSync('python3',['-c',`from PIL import Image
import random,sys
img=${expr}
img.save(sys.argv[1],format="PNG",compress_level=1)`,path.join(dir,'source')]);
  return dir;
}
function encode(dir) {
  return JSON.parse(execFileSync('python3',['backend/scripts/scene_media.py',dir],{timeout:30000,stdio:'pipe'}));
}
test('server caps noisy RGBA without relying on browser resizing',t=>{
  const dir=fixture(t,"Image.frombytes('RGBA',(3000,1400),random.Random(42).randbytes(3000*1400*4))");
  const input=fs.statSync(path.join(dir,'source')).size;
  assert.ok(input>1024*1024 && input<20*1024*1024);
  const {width,height}=encode(dir);
  const bytes=fs.statSync(path.join(dir,'image.webp')).size;
  console.log({input,width,height,bytes});
  assert.ok(bytes<=1024*1024 && width<=2560 && Math.abs(height-width*1400/3000)<=1);
  execFileSync('python3',['-c',`from PIL import Image
for name in ('image.webp','thumb.webp'):
    im=Image.open(name)
    assert im.format=='WEBP' and im.mode=='RGBA'
    if name=='thumb.webp': assert max(im.size)<=240`,],{cwd:dir});
});
test('server preserves small dimensions',t=>{
  assert.deepEqual(encode(fixture(t,"Image.new('RGBA',(80,45),(200,10,50,128))")),{width:80,height:45});
});
test('server refuses excessive pixels and extreme long edges',t=>{
  for(const dims of ['6000,4001','12001,10']){
    const dir=fixture(t,`Image.new('L',(${dims}))`);
    assert.throws(()=>encode(dir),/Too large/);
    assert.ok(!fs.existsSync(path.join(dir,'image.webp')));
  }
});
