const fs=require('node:fs/promises');
const path=require('node:path');
const {catalogPath}=require('./catalogImage');
const {db}=require('../db/database');
const {FESTIVAL_IDS,GLOBAL_CONFIG_ID,contextError,isChristmas}=require('./eventContextService');
const {socketService}=require('./socketService');
const media=require('./sceneMedia');
const display=require('./christmasDisplay');
const {checkTextSafety}=require('../models/schemas');
const eventId='xmas-2027', baseId=FESTIVAL_IDS[eventId];
const check=(ok,code='INVALID_SCENE')=>{if(!ok)throw contextError(400,code);};
const range=(n,min,max)=>Number.isFinite(n) && n>=min && n<=max;
const validName=s=>typeof s==='string' && s.trim() && s.length<=60 && !/[<>]/.test(s) && checkTextSafety(s).safe;
function references(scene){
  return [scene?.logo,scene?.mobile,scene?.desktop,scene?.tree,scene?.topper,scene?.gifts,scene?.snowman,scene?.music,
    ...(scene?.layers||[]).map(l=>l.asset),...(scene?.ornaments||[]).map(o=>o.asset)].filter(Boolean);
}
function validate(scene,library){
  check(scene && typeof scene==='object' && !Array.isArray(scene));
  const result={};
  for(const key of ['logo','desktop','mobile','music','tree','topper','gifts','snowman']){
    if(scene[key])result[key]=scene[key];
  }
  if(scene.fireworkRhythm!==undefined){
    check(['mixed','continuous','pairs','classic'].includes(scene.fireworkRhythm));
    result.fireworkRhythm=scene.fireworkRhythm;
  }
  for(const key of ['snow','fireworks','sound']){
    if(typeof scene[key]==='boolean')result[key]=scene[key];
  }
  for(const key of ['desktopFocus','mobileFocus','treePosition']){
    if(!scene[key])continue;
    const {x,y}=scene[key];
    check(range(x,0,100)&&range(y,0,100));
    result[key]={x,y};
  }
  for(const key of ['desktopZoom','mobileZoom']){
    if(scene[key]!=null){check(range(scene[key],100,200));result[key]=scene[key];}
  }
  if(scene.treeScale!=null){
    check(range(scene.treeScale,50,115));
    result.treeScale=scene.treeScale;
  }
  const ids=new Set();
  for(const key of ['layers','ornaments']){
    const list=scene[key]??[];
    check(Array.isArray(list)&&list.length<=32);
    result[key]=list.map(item=>{
      check(item && validName(item.name) && typeof item.id==='string' && /^art_[a-z0-9_-]{8,48}$/.test(item.id) && !ids.has(item.id) && media.valid(item.asset));
      ids.add(item.id);
      const {id,name,asset}=item;
      if(key==='ornaments'){
        check(range(item.scale,50,150));
        return {id,name,asset,scale:item.scale,enabled:item.enabled!==false};
      }
      const layer={id,name,asset,locked:!!item.locked,behind:!!item.behind};
      for(const device of ['desktop','tablet','mobile']){
        check(item[device]);
        const {x,y,size,opacity,hidden}=item[device];
        check(range(x,0,100)&&range(y,0,100)&&range(size,2,100)&&range(opacity,0,100));
        layer[device]={x,y,size,opacity,hidden:!!hidden};
      }
      return layer;
    });
  }
  for(const id of references(result))check(library.some(file=>file.id===id && file.audio===(result.music===id)),'MISSING_MEDIA');
  check(!result.music || references(result).filter(id=>id===result.music).length===1);
  return result;
}
function customTemplates(festival){
  return (festival.scenePublished?.ornaments||[]).filter(o=>o.enabled).map((o,i)=>({
    id:o.id,name:o.name,type:'ORNAMENT',festivalId:festival.id,sortOrder:100+i,isActive:true
  }));
}
async function copySeason(source,year){
  check(typeof year==='string' && /^[1-9][0-9]{3}$/.test(year),'INVALID_YEAR');
  const id='fest_xmas_'+year,now=new Date().toISOString();
  const {activeSeasonId,sceneDraft,sceneHistory,sceneRevision,avatarTrash, ...copy}=source;
  Object.assign(copy,{id,_id:id,status:'CLOSED',statusSource:'MANUAL',startAt:null,endAt:null,
    createdAt:now,updatedAt:now,title:display.legacy(source.title,display.title),
    welcomeMessage:display.legacy(source.welcomeMessage,display.defaults.heroSubtitleTh)});
  copy.settings={...source.settings,eventYear:year,requireEventCode:false};
  delete copy.settings.eventCodeHash;
  delete copy.settings.eventCodeSalt;
  const session=db.client.startSession();
  try{
    await session.withTransaction(async()=>{
      await db.collection('festivals').insertOne(copy,{session});
      for(const avatar of source.settings.avatars){
        try{
          await fs.mkdir(path.dirname(catalogPath(avatar.id,id,true)),{recursive:true});
          await fs.copyFile(catalogPath(avatar.id,source.id),catalogPath(avatar.id,id,true),fs.constants.COPYFILE_EXCL);
        }catch(error){if(!['ENOENT','EEXIST'].includes(error.code))throw error;}
      }
      const rows=await db.collection('templates').find({festivalId:source.id},{session}).toArray();
      if(rows.length)await db.collection('templates').insertMany(rows.map(t=>{
        const key='s'+year+'_'+t.id.replace(/^s\d{4}_/,'');
        return {...t,_id:key,id:key,festivalId:id,createdAt:now,updatedAt:now};
      }),{session});
    });
  }catch(e){
    if(e.code===11000)throw contextError(409,'SEASON_EXISTS');
    throw e;
  }finally{await session.endSession();}
  return id;
}
async function seasons(){
  const rows=await db.collection('festivals').find({eventId},{projection:{id:1,status:1,title:1,'settings.eventYear':1,activeSeasonId:1}}).toArray();
  const active=rows.find(r=>r.id===baseId)?.activeSeasonId || baseId;
  return {active,seasons:rows.filter(r=>isChristmas(r.id)).map(r=>({id:r.id,label:display.label(r),status:r.status}))};
}

// Serialize file removal with scene validation and publishing in the UAT process.
let work=Promise.resolve();
async function studio(festival,body,admin){
  if(body?.action==='upload')return media.upload(body,admin.id);
  const task=work.then(()=>manage(festival,body));
  work=task.catch(()=>{});
  return task;
}
async function manage(f,body){
  const id=f.id;
  if(!body){
    const history=f.sceneHistory||[];
    const {settings}=require('./christmasConfig').publicChristmasConfig({...f,scenePublished:undefined});
    const library=await media.library();
    const all=await db.collection('festivals').find({eventId},{projection:{id:1,sceneDraft:1,scenePublished:1,sceneHistory:1}}).toArray();
    for(const file of library){
      file.usage=[];
      file.duplicate=!!file.hash && library.some(other=>other.id!==file.id && other.hash===file.hash);
      for(const row of all){
        const year=row.id.slice(-4);
        if(references(row.sceneDraft).includes(file.id))file.usage.push(year+' แบบร่าง');
        if(references(row.scenePublished).includes(file.id))file.usage.push(year+' เผยแพร่');
        if(row.sceneHistory?.some(v=>references(v.scene).includes(file.id)))file.usage.push(year+' ประวัติ');
      }
    }
    return {...await seasons(),id,supportsCompanyLogo:true,supportsFireworkRhythm:true,revision:f.sceneRevision||0,settings,library,trash:await media.library(true),
      published:f.scenePublished||{},draft:f.sceneDraft,history};
  }
  if(body.action==='copy')return {id:await copySeason(f,body.year)};
  if(body.action==='activate'){
    check((await seasons()).active===body.previous,'STALE_SEASON');
    const result=await db.collection('festivals').updateOne({_id:baseId,eventId,
      $expr:{$eq:[{$ifNull:['$activeSeasonId',baseId]},body.previous]}},
      {$set:{activeSeasonId:id,updatedAt:new Date().toISOString()}});
    if(!result.matchedCount)throw contextError(409,'STALE_SEASON');
    const global=await db.findById('festivals',GLOBAL_CONFIG_ID);
    if(global?.activeEventId===eventId)socketService.emit('platform:active-event:updated',{activeEventId:eventId,previousActiveEventId:eventId});
    return {id};
  }
  if(body.action==='restore'){
    await media.restore(body.id);
    return {library:await media.library()};
  }
  if(body.action==='remove'){
    check(media.valid(body.id));
    const all=await db.collection('festivals').find({eventId},{projection:{sceneDraft:1,scenePublished:1,sceneHistory:1}}).toArray();
    for(const row of all){
      for(const scene of [row.sceneDraft,row.scenePublished,...(row.sceneHistory||[]).map(v=>v.scene)]){
        if(references(scene).includes(body.id))throw contextError(409,'MEDIA_IN_USE');
      }
    }
    await media.remove(body.id);
    return {trash:await media.library(true)};
  }
  check(['draft','publish','rollback','defaults'].includes(body.action));
  if(body.revision!==(f.sceneRevision||0))throw contextError(409,'STALE_SCENE');
  const rollback=body.action==='rollback';
  const defaults=body.action==='defaults';
  const raw=defaults?{snow:f.scenePublished?.snow,sound:f.scenePublished?.sound,fireworks:f.scenePublished?.fireworks,fireworkRhythm:f.scenePublished?.fireworkRhythm}:rollback?f.sceneHistory?.find(v=>v.revision===body.version)?.scene:body.scene;
  const scene=validate(raw,await media.library());
  const now=new Date().toISOString(),publish=body.action!=='draft';
  const update={$inc:{sceneRevision:1},$set:{sceneDraft:scene}};
  if(publish){
    // A disabled ornament remains available to render existing wishes.
    if(defaults){
      const avatars=require('./christmasConfig').createChristmasFestival().settings.avatars;
      update.$set['settings.avatars']=avatars;
      update.$set.avatarDefaults=avatars.map(a=>a.id);
      update.$set.avatarTrash=[...(f.avatarTrash||[]),...f.settings.avatars.filter(a=>a.id.startsWith('item_')).map(a=>({...a,deletedAt:now}))];
    }
    for(const old of defaults?[]:f.scenePublished?.ornaments||[]){
      if(!scene.ornaments.some(o=>o.id===old.id) && await db.collection('releases').findOne({festivalId:id,templateId:old.id}))
        scene.ornaments.push({...old,enabled:false});
    }
    check(scene.ornaments.length<=32);
    update.$set.scenePublished=scene;
    update.$set.updatedAt=now;
    update.$push={sceneHistory:{$each:[{revision:body.revision,at:now,scene:f.scenePublished||{}}],$position:0,$slice:10}};
  }
  const result=await db.collection('festivals').updateOne({_id:id,eventId,
    ...(defaults?{'settings.avatars':f.settings.avatars,avatarTrash:f.avatarTrash||{$exists:false}}:{}),
    $expr:{$eq:[{$ifNull:['$sceneRevision',0]},body.revision]}},update);
  if(!result.matchedCount)throw contextError(409,'STALE_SCENE');
  if(publish)socketService.emit('festival:settings:updated',{status:f.status,sceneChanged:true},id);
  return {revision:body.revision+1};
}
module.exports={studio,references,customTemplates,validate};
