const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const run=require('node:util').promisify(require('node:child_process').execFile);
const config=require('../config');
const {contextError}=require('./eventContextService');

const legacy=()=>path.join(config.storageDir,'xmas-media');
const root=()=>path.join(config.storageDir,'events','xmas','shared');
const trash=()=>path.join(root(),'.trash');
async function locate(id){
  const dir=path.join(root(),id);
  try{await fs.access(dir);return dir;}
  catch(error){if(error.code!=='ENOENT')throw error;return path.join(legacy(),id);}
}
const valid=id=>typeof id==='string' && /^[0-9a-f-]{36}$/.test(id) && id.length===36;
const check=ok=>{if(!ok)throw contextError(400,'INVALID_MEDIA');};
async function library(deleted=false){
  const items=new Map();
  for(const folder of deleted?[trash()]:[root(),legacy()]){
    const dirs=await fs.readdir(folder).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
    for(const id of dirs.filter(valid)){
      if(items.has(id))continue;
      const dir=path.join(folder,id);
      try{
        const item=JSON.parse(await fs.readFile(path.join(dir,'meta.json'),'utf8'));
        if(item.id!==id)continue;
        if(deleted)item.deletedAt=(await fs.stat(dir)).ctime.toISOString();
        items.set(id,item);
      }catch(e){if(e.code!=='ENOENT' && !(e instanceof SyntaxError))throw e;}
    }
  }
  return [...items.values()].sort((a,b)=>b.date.localeCompare(a.date));
}

// Small authenticated chunks keep large backgrounds below the reverse proxy request limit.
async function upload(body,owner){
  const {offset,chunk}=body;
  check(Number.isInteger(offset) && offset>=0 && typeof chunk==='string' && /^[a-zA-Z0-9+/]+={0,2}$/.test(chunk));
  const bytes=Buffer.from(chunk,'base64');
  check(bytes.length<=524288 && offset+bytes.length<=20*1024*1024);
  await fs.mkdir(root(),{recursive:true});
  const id=offset?body.id:randomUUID();
  check(valid(id));
  const dir=path.join(root(),'.part-'+id);
  const file=path.join(dir,'source');
  if(!offset){
    check(typeof body.name==='string' && body.name.trim() && body.name.length<=160);
    await fs.mkdir(dir);
    await fs.writeFile(path.join(dir,'info'),JSON.stringify({owner,name:body.name.trim(),audio:body.audio===true}));
  }
  const info=JSON.parse(await fs.readFile(path.join(dir,'info'),'utf8'));
  check(owner===info.owner);
  if(offset)check((await fs.stat(file)).size===offset);
  await fs.appendFile(file,bytes,{mode:0o600});
  if(!body.final)return {id,offset:offset+bytes.length};
  try{
    const item={id,owner,name:info.name,audio:info.audio,date:new Date().toISOString(),originalSize:offset+bytes.length};
    if(info.audio){
      const data=await fs.readFile(file);
      const start=data.toString('ascii',0,3)==='ID3'?10+data.subarray(6,10).reduce((n,b)=>n*128+(b&127),0):0;
      check(data[start]===255 && (data[start+1]&230)===226 && data.length>256);
      item.size=data.length;
    }else{
      const {stdout}=await run('python3',[path.resolve(__dirname,'../../scripts/scene_media.py'),dir],{timeout:30000});
      Object.assign(item,JSON.parse(stdout));
      item.size=(await fs.stat(path.join(dir,'image.webp'))).size;
    }
    item.hash=createHash('sha256').update(await fs.readFile(info.audio?file:path.join(dir,'image.webp'))).digest('hex');
    await fs.unlink(path.join(dir,'info'));
    await fs.writeFile(path.join(dir,'meta.json'),JSON.stringify(item));
    await fs.rename(dir,path.join(root(),id));
    return {item};
  }catch{
    await fs.rm(dir,{recursive:true,force:true});
    throw contextError(400,'INVALID_MEDIA');
  }
}

async function serve(res,id,variant){
  check(valid(id));
  const dir=await locate(id);
  let bytes,audio;
  try{
    ({audio}=JSON.parse(await fs.readFile(path.join(dir,'meta.json'),'utf8')));
    bytes=await fs.readFile(path.join(dir,audio?'source':variant==='thumb'?'thumb.webp':'image.webp'));
  }catch{throw contextError(404,'MEDIA_NOT_FOUND');}
  res.writeHead(200,{'Content-Type':audio?'audio/mpeg':'image/webp','Content-Length':bytes.length,
    'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
  res.end(bytes);
  return true;
}
async function remove(id){
  check(valid(id));
  await fs.mkdir(trash(),{recursive:true});
  await fs.rename(await locate(id),path.join(trash(),id));
}
async function restore(id){
  check(valid(id));
  await fs.rename(path.join(trash(),id),path.join(root(),id));
}
module.exports={upload,serve,remove,restore,library,valid};
