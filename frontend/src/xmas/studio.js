import {mount} from './scene.js';
import {companyLogo,backgrounds,catalog} from './assets.js';

const devices={desktop:[1366,768],tablet:[768,1024],mobile:[390,844]};
const slots={logo:'โลโก้บริษัท',desktop:'พื้นหลังแนวนอน',mobile:'พื้นหลังแนวตั้ง',tree:'ต้นคริสต์มาส',topper:'ดาวยอดต้น',gifts:'กล่องของขวัญ',snowman:'มนุษย์หิมะ',music:'เพลงประกอบ'};
const builtin=new URL('../../assets/events/xmas/',import.meta.url);
const fallback={...catalog,...backgrounds,music:'audio/christmas-music.mp3'};
const uid=()=>'art_'+crypto.randomUUID();
const pct=value=>Math.max(0,Math.min(100,Math.round(value*10)/10));
const size=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.ceil(n/1024)+' KB';
const button=(id,text,primary=false)=>`<button type="button" class="x-btn ${primary?'x-primary':''}" data-do="${id}">${text}</button>`;
const range=(key,label,value,min=0,max=100)=>`<label>${label} <output>${value}%</output><input type="range" min="${min}" max="${max}" value="${value}" data-field="${key}"></label>`;
const toggle=(key,label,checked)=>`<label><input type="checkbox" data-field="${key}" ${checked?'checked':''}> ${label}</label>`;

// The selected slot determines the useful resolution of a new library image.
const limits={avatar:512,logo:512,desktop:2560,mobile:1920,tree:2048,topper:512,gifts:1024,snowman:768,add:1024,ornament:256};
export async function prepareImage(file,slot){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('เลือกภาพ PNG, JPG หรือ WebP');
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();
    await new Promise((resolve,reject)=>{
      image.onload=resolve;
      image.onerror=()=>reject(Error('อ่านไฟล์ภาพไม่ได้'));
      image.src=url;
    });
    const w=image.naturalWidth,h=image.naturalHeight;
    if(w*h>24000000 || Math.max(w,h)>12000)throw Error('ภาพต้องไม่เกิน 24 ล้านพิกเซล และด้านยาวไม่เกิน 12000 px');
    const ratio=Math.min(1,(limits[slot]||2560)/Math.max(w,h));
    if(ratio===1 && file.size<=1024*1024)return file;
    // Leave animated files to the server's existing format validation.
    if(file.type!=='image/jpeg'){
      const header=new Uint8Array(await file.slice(0,32).arrayBuffer());
      if(file.type==='image/webp' && header[12]===86 && (header[20]&2))return file;
      if(file.type==='image/png'){
        const data=new DataView(await file.arrayBuffer());
        for(let i=8;i+12<=data.byteLength;i+=12+data.getUint32(i)){
          const type=data.getUint32(i+4);
          if(type===0x6163544c)return file; // acTL
          if(type===0x49444154)break; // IDAT
        }
      }
    }
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(w*ratio));
    canvas.height=Math.max(1,Math.round(h*ratio));
    const ctx=canvas.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const encode=(type)=>new Promise(resolve=>canvas.toBlob(resolve,type,.95));
    // Prefer a lossless intermediate when it already fits in one request.
    let blob=ratio<1 && canvas.width*canvas.height<=512*512 ? await encode('image/png') : null;
    if(!blob || blob.size>524288)blob=await encode('image/webp');
    canvas.width=canvas.height=0;
    if(!blob || blob.size>20*1024*1024)throw Error('ไม่สามารถย่อภาพได้');
    return ratio===1 && blob.size>=file.size ? file : blob;
  }finally{URL.revokeObjectURL(url);}
}

export async function studio({root,signal,base,request,esc,season,dirty,choose,addOrnament=false}){
  const [data,templates]=await Promise.all([request('/studio'),request('/templates?type=ORNAMENT')]);
  if(signal.aborted)return;
  const scene=structuredClone(data.draft||data.published);
  scene.layers??=[];
  scene.ornaments??=[];
  const mediaUrl=(id,thumb=false)=>new URL(base+'/api/admin/studio/media/'+id+'?eventId=xmas-2027&season='+season+(thumb?'&size=thumb':''),location.origin).href;
  const slotUrl=key=>scene[key]?mediaUrl(scene[key]):key==='logo'?companyLogo:new URL((key==='music'?'':'preview/')+fallback[key],builtin).href;
  const get=q=>root.querySelector(q);
  let selected=addOrnament?'ornament':'desktop',device='desktop',count=10,renderer,view,changed=false,busy=false;
  const selectedLayer=()=>scene.layers.find(l=>l.id===selected);
  const ornament=()=>scene.ornaments.find(o=>o.id===selected);
  const mark=()=>{changed=true;dirty(true);get('#xs-status').textContent='มีการแก้ไขที่ยังไม่บันทึก';};
  const confirmLeave=()=>!changed||confirm('ละทิ้งการแก้ไขที่ยังไม่ได้บันทึก?');
  const post=(action,args={})=>request('/studio',{method:'POST',jsonBody:{action,revision:data.revision,...args}});
  root.innerHTML=`<section class="xs">
    <div class="x-card xs-row">
      <label>รอบที่จัดการ<select id="xs-season">${data.seasons.map(s=>`<option value="${s.id}" ${season===s.id?'selected':''}>${s.id.slice(-4)} · ${esc(s.label)} · ${esc(s.status)} ${s.id===data.active?'(รอบหลัก)':''}</option>`).join('')}</select></label>
      <label>สร้างรอบปีใหม่<input id="xs-year" inputmode="numeric" maxlength="4" value="${Number(season.slice(-4))+1}"></label>
      ${button('copy','คัดลอกรอบนี้') }${season===data.active?'':button('activate','ใช้รอบนี้เป็นรอบหลัก')}
    </div>
    <div class="xs-row xs-actions"><span id="xs-status" role="status">${data.draft?'โหลดฉบับที่บันทึกไว้':'ใช้ฉากที่เผยแพร่'} · รุ่น ${data.revision}</span>
      ${button('reset','คืนค่าที่เผยแพร่')}${data.trash?button('defaults','คืนภาพและเสียงมาตรฐาน'):''}${button('draft','บันทึกแบบร่าง')}${button('publish','เผยแพร่ฉาก',true)}
    </div>
    <div class="xs-grid">
      <div class="xs-left">
        <div class="x-card">
          <div class="xs-row"><strong>ตัวอย่างฉาก</strong><select aria-label="อุปกรณ์" id="xs-device"><option value="desktop">Desktop</option><option value="tablet">Tablet</option><option value="mobile">Mobile</option></select>
          <select id="xs-count" aria-label="จำลองผู้ร่วมกิจกรรม">${[0,10,50,100,300].map(n=>`<option ${n===count?'selected':''} value="${n}">${n} รายการ</option>`).join('')}</select></div>
          <div id="xs-frame"><div id="xs-screen"><div id="xs-stage"></div><div class="xs-title"><em>${esc(data.settings.heroTitle)}</em><span>${esc(data.settings.heroSubtitleEn)}</span><small>${esc(data.settings.heroSubtitleTh)}</small></div><div id="xs-handles"></div><div class="winter-actions xs-clearance"></div></div></div>
          <div class="xs-row"><small id="xs-hint">ลากของตกแต่งบนฉากเพื่อย้ายตำแหน่ง</small>${button('fire','ชมพลุ')}${button('full','ขยายตัวอย่าง')}</div>
        </div>
        <details class="x-card"><summary>ประวัติฉากที่เผยแพร่</summary>${data.history.map(v=>`<div class="xs-row">รุ่น ${v.revision} · ก่อน ${new Date(v.at).toLocaleString('th-TH')} ${button('rollback-'+v.revision,'ย้อนกลับ')}</div>`).join('')||'ยังไม่มีรุ่นก่อนหน้า'}</details>
      </div>
      <aside class="x-card xs-panel">
        <h3>ภาพและเสียง</h3><div class="xs-slots"></div>
        <div class="xs-row">${button('add','+ ของตกแต่งฉาก')}${button('ornament','+ เครื่องประดับผู้เล่น')}</div>
        <div id="xs-layers"></div>
        <section id="xs-controls"></section>
        <details open><summary>คลังสื่อ Xmas</summary>
          <label class="xs-drop">วางไฟล์ที่นี่ หรือเลือก PNG, WebP, JPG, MP3 ไม่เกิน 20 MB · ย่อภาพตามช่องที่เลือกอัตโนมัติ (WebP ไม่เกิน 1 MiB)<input id="xs-upload" type="file" accept="image/png,image/jpeg,image/webp,audio/mpeg" multiple></label>
          <p id="xs-budget"></p>
          <select id="xs-filter" aria-label="กรองสื่อ"><option value="all">สื่อที่อัปโหลดทั้งหมด</option><option value="used">มีการอ้างอิง</option><option value="free">ไม่มีการอ้างอิง</option><option value="duplicate">ไฟล์ซ้ำ</option><option value="audio">เพลง</option></select>
          <input id="xs-search"  type="search" placeholder="ค้นหาไฟล์" aria-label="ค้นหาไฟล์">
          <div id="xs-library"></div>
          <details><summary>ถังขยะคลังสื่อ</summary><div id="xs-trash"></div></details>
        </details>
        <details><summary>เอฟเฟกต์และเสียง</summary>
          ${[['snow','หิมะ'],['fireworks','พลุอัตโนมัติและพลุฉลองหลังแขวน'],['sound','เสียง']].map(([key,name])=>`<label>${name}<select data-effect="${key}"><option value="">ตามการตั้งค่าเทศกาล</option><option value="true">เปิด</option><option value="false">ปิด</option></select></label>`).join('')}
          ${data.supportsFireworkRhythm?`<label>จังหวะพลุอัตโนมัติ<select id="xs-rhythm">
            <option value="mixed">สลับเดี่ยวและคู่ (แนะนำ)</option>
            <option value="continuous">ไล่ต่อเนื่อง ทุก 1.35–1.65 วินาที</option>
            <option value="pairs">ยิงคู่ ห่างกัน 0.28–0.42 วินาที</option>
            <option value="classic">แบบเดิม ทุก 6 วินาที</option>
          </select></label>`:''}
        </details>
      </aside>
    </div></section>`;
  const frame=get('#xs-frame'),screen=get('#xs-screen'),stage=get('#xs-stage'),handles=get('#xs-handles');
  function fit(){
    const [w,h]=devices[device];
    const scale=Math.min(frame.clientWidth/w,(frame.matches(':fullscreen')?innerHeight:Math.max(320,innerHeight*.63))/h);
    screen.style.width=w+'px';screen.style.height=h+'px';
    frame.style.height=h*scale+'px';
    screen.style.transform=`translateX(-50%) scale(${scale})`;
  }
  const observer=new ResizeObserver(fit);
  observer.observe(frame);
  signal.addEventListener('abort',()=>{observer.disconnect();renderer?.abort();},{once:true});
  frame.addEventListener('fullscreenchange',fit,{signal});
  function position(node,layer){
    const pos=layer[device];
    Object.assign(node.style,{left:pos.x+'%',top:pos.y+'%',width:pos.size+'%',aspectRatio:String(1/(view?.bounds(layer.id)||1))});
  }
  function drawHandles(){
    handles.replaceChildren();
    for(const layer of scene.layers){
      if(layer[device].hidden||layer.locked)continue;
      const node=document.createElement('button');
      node.type='button';node.title=layer.name;node.className=layer.id===selected?'chosen':'';
      position(node,layer);
      node.onpointerdown=e=>{
        selected=layer.id;
        controls();
        handles.querySelector('.chosen')?.classList.remove('chosen');
        node.className='chosen';
        node.setPointerCapture(e.pointerId);
        const area=handles.getBoundingClientRect(),pos=layer[device],x=pos.x,y=pos.y;
        node.onpointermove=event=>{
          pos.x=pct(x+100*(event.clientX-e.clientX)/area.width);
          pos.y=pct(y+100*(event.clientY-e.clientY)/area.height);
          position(node,layer);view?.repaint();mark();
        };
        node.onlostpointercapture=()=>{node.onpointermove=null;controls();};
      };
      handles.append(node);
    }
  }
  function options(){
    const settings={...data.settings,scene};
    for(const key of ['snow','fireworks','sound'])if(key in scene)settings[key+'Enabled']=scene[key];
    return settings;
  }
  async function preview(){
    renderer?.abort();view=null;
    const active=renderer=new AbortController();
    screen.dataset.device=device;
    handles.replaceChildren();
    fit();
    const ids=[...scene.ornaments.filter(o=>o.enabled),...templates.templates.filter(o=>o.isActive)].map(o=>o.id);
    const focus=ids.indexOf(selected);
    if(focus>0)ids.unshift(...ids.splice(focus,1));
    const rows=ids.length?Array.from({length:count},(_,i)=>({id:'preview-'+i,templateId:ids[i%ids.length]})):[];
    try{
      const instance=await mount(stage,active.signal,{settings:options(),device,mediaUrl,preview:true,
        loadPage:async(cursor,limit)=>{const start=Number(cursor)||0;return {releases:rows.slice(start,start+limit),nextCursor:start+limit<rows.length?start+limit:null};}});
      if(active.signal.aborted)return;
      view=instance;
      await view.refresh();
      drawHandles();
      get('#xs-hint').textContent=devices[device].join(' × ')+' · จำลอง '+rows.length+' รายการ · ลากเพื่อย้ายของตกแต่ง';
    }catch(e){if(!active.signal.aborted)get('#xs-hint').textContent='โหลดภาพตัวอย่างไม่สำเร็จ โปรดตรวจไฟล์';}
  }
  function library(){
    get('#xs-budget').textContent=data.library.length+' ไฟล์ · '+size(data.library.reduce((n,f)=>n+f.size,0))+' หลังปรับขนาด';
    get('#xs-trash').innerHTML=(data.trash||[]).map(f=>`<p>${esc(f.name)} · ${esc(f.deletedAt.slice(0,10))} <button type="button" class="x-btn" data-restore="${f.id}">กู้คืน</button></p>`).join('')||'ไม่มีไฟล์ในถังขยะ';
    const q=get('#xs-search').value.trim().toLowerCase();
    const filter=get('#xs-filter').value;
    get('#xs-library').innerHTML=data.library.filter(file=>file.name.toLowerCase().includes(q) &&
      (filter==='all' || (filter==='used' && file.usage?.length) || (filter==='free' && !file.usage?.length) ||
       (filter==='duplicate' && file.duplicate) || (filter==='audio' && file.audio))).map(file=>`
      <div><button type="button" data-use="${file.id}" title="${esc(file.name)}">
        ${file.audio?'♫ MP3':`<img loading="lazy" src="${mediaUrl(file.id,true)}" alt="">`}
        <bdi>${esc(file.name)}</bdi><small>${file.audio?'':file.width+'×'+file.height+' · '}${size(file.size)}<br>${esc(file.usage?.join(' · ')||'ยังไม่พบการอ้างอิง')}<br>${esc(file.date?.slice(0,10)||'')} ${esc(file.owner||'')}</small>
      </button><button data-remove="${file.id}" aria-label="ลบไฟล์ ${esc(file.name)}">×</button></div>`).join('')||'<p>ยังไม่มีไฟล์ที่ตรงกัน</p>';
  }
  function controls(){
    get('.xs-slots').innerHTML=Object.entries(slots).filter(([key])=>key!=='logo'||data.supportsCompanyLogo).map(([id,name])=>`<button data-select="${id}" aria-pressed="${selected===id}">${id==='music'?'♫':`<img src="${scene[id]?mediaUrl(scene[id],true):slotUrl(id)}" alt="">`}${name}</button>`).join('');
    get('#xs-layers').innerHTML=[...scene.layers,...scene.ornaments].map(item=>`<button data-select="${item.id}" aria-pressed="${selected===item.id}"><img src="${mediaUrl(item.asset,true)}" alt="">${item.desktop?'ฉาก':'ผู้เล่น'} · ${esc(item.name)}</button>`).join('');
    const layer=selectedLayer(),orn=ornament(),item=layer||orn;
    let html='';
    if(item){
      html=`<label>ชื่อ<input data-field="name" maxlength="60" value="${esc(item.name)}"></label>`;
      if(layer){
        const pos=layer[device];
        html+=`<p>ตำแหน่งเฉพาะ ${device}</p>${toggle('locked','ล็อกตำแหน่ง',layer.locked)} ${toggle('hidden','ซ่อน',pos.hidden)} ${toggle('behind','หลังต้นไม้',layer.behind)}
          ${range('x','แนวนอน',pos.x)}${range('y','แนวตั้ง',pos.y)}${range('size','ขนาด',pos.size,2)}${range('opacity','ความทึบ',pos.opacity)}
          <div class="xs-row">${button('up','ไว้ด้านหน้า')}${button('down','ไว้ด้านหลัง')}${button('duplicate','ทำสำเนา')}${button('all','ใช้ทุกจอ')}${button('drop','นำออก')}</div>`;
      }else html+=toggle('enabled','ให้ผู้เล่นเลือกได้',orn.enabled)+range('scale','ขนาด',orn.scale,50,150)+'<p>ปิดใช้งานเพื่อเก็บรูปเดิมของผู้เล่นไว้</p>'+button('drop','ลบของแขวน');
    }else if(slots[selected]){
      html=`<h3>${slots[selected]}</h3>`;
      if(selected==='music')html+=`<audio controls preload="none" src="${slotUrl(selected)}"></audio>`;
      if(['desktop','mobile'].includes(selected)){
        const f=scene[selected+'Focus']||{x:50,y:50};
        html+=range(selected+'Zoom','ซูมภาพ',scene[selected+'Zoom']||100,100,200)+range('x','จุดโฟกัสแนวนอน',f.x)+range('y','จุดโฟกัสแนวตั้ง',f.y);
      }
      if(selected==='tree'){
        const pos=scene.treePosition||{x:50,y:50};
        html+=range('treeScale','ขนาด',scene.treeScale||100,50,115)+range('x','แนวนอน',pos.x)+range('y','แนวตั้ง',pos.y);
      }
      html+=button('default','ใช้ค่าเริ่มต้น');
    }
    if(selected==='ornament'){
      html+=`<h3>เพิ่มของแขวนต้นไม้</h3>
        <p>เลือกรูปจากเครื่องหรือคลังด้านล่าง จากนั้นตั้งชื่อและปรับขนาด</p>
        <label class="x-btn x-primary">เลือกรูปของแขวน<input type="file" accept="image/png,image/webp,image/jpeg" id="xs-ornament-file" hidden multiple></label>`;
    }
    if(orn)html=`<img class="x-art" src="${mediaUrl(orn.asset,true)}" alt="ตัวอย่างของแขวน">`+html;
    html+=`<p class="xs-target">${selected==='add'?'เพิ่มของตกแต่งฉาก':selected==='ornament'?'เพิ่มเครื่องประดับให้ผู้เล่นเลือก':'เปลี่ยน'+(selected==='music'?'เพลง':'ภาพ')} · เลือกจากคลังหรืออัปโหลดด้านล่าง</p>`;
    get('#xs-controls').innerHTML=html;
    if(selected==='ornament')get('#xs-ornament-file').onchange=e=>{
      const files=[...e.target.files];e.target.value='';
      if(files.length)perform(()=>upload(files));
    };
    if(layer?.locked)get('#xs-controls').querySelectorAll('input[type=range]').forEach(el=>el.disabled=true);
  }
  function select(id){
    selected=id;
    if((id==='mobile'||id==='desktop') && device!==id){
      get('#xs-device').value=device=id;preview();
    }
    controls();drawHandles();
  }
  function apply(file){
    if(file.audio!==(selected==='music'))throw Error('เลือกชนิดไฟล์ให้ตรงกับช่องที่กำลังแก้ไข');
    const item=selectedLayer()||ornament();
    if(selected==='add'||selected==='ornament'){
      const layer=selected==='add',list=layer?scene.layers:scene.ornaments;
      if(list.length>=32)throw Error('เพิ่มได้สูงสุด 32 ภาพต่อประเภท');
      const pos={x:25,y:60,size:18,opacity:100,hidden:false};
      const record={id:uid(),asset:file.id,name:file.name.replace(/\.[^.]+$/,'').replace(/[<>]/g,'').slice(0,60)||'ภาพใหม่'};
      if(layer)Object.assign(record,{desktop:{...pos},tablet:{...pos},mobile:{...pos},locked:false,behind:false});
      else Object.assign(record,{enabled:true,scale:100});
      list.push(record);selected=record.id;
    }else if(ornament() && item.asset!==file.id && data.published.ornaments?.some(o=>o.id===item.id)){
      // Preserve the published ID for existing wishes.
      item.id=selected=uid();
      item.asset=file.id;
    }else if(item)item.asset=file.id;
    else scene[selected]=file.id;
    mark();controls();preview();
  }
  async function upload(files){
    const target=selected;
    const slot=ornament()?'ornament':selectedLayer()?'add':target;
    for(const source of files){
      if(!source.size || source.size>20*1024*1024)throw Error('ขนาดไฟล์ต้องไม่เกิน 20 MB');
      const audio=/\.mp3$/i.test(source.name);
      get('#xs-status').textContent='กำลังเตรียมไฟล์ '+source.name;
      const file=audio?source:await prepareImage(source,slot);
      if(signal.aborted)return;
      let id,offset=0;
      while(offset<file.size){
        const end=Math.min(file.size,offset+512*1024);
        const chunk=await new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;
          reader.readAsDataURL(file.slice(offset,end));
        });
        get('#xs-status').textContent='อัปโหลด '+Math.round(end/file.size*100)+'%';
        const result=await post('upload',{chunk,id,offset,final:end===file.size,name:source.name,audio});
        offset=end;id=result.id;
        if(result.item){
          data.library.unshift(result.item);get('#xs-filter').value='all';get('#xs-search').value='';library();
          if(files.length===1 || ['add','ornament'].includes(target)){selected=target;apply(result.item);}
          get('#xs-status').textContent='บันทึกในคลังแล้ว · '+(audio?size(file.size):
            size(source.size)+' → '+size(result.item.size)+' · '+result.item.width+'×'+result.item.height+' px')+
            (changed?' · ยังไม่ได้บันทึกฉาก':'');
        }
      }
    }
  }
  async function perform(fn){
    if(busy)return;
    busy=true;root.inert=true;
    try{await fn();}catch(error){if(!signal.aborted)get('#xs-status').textContent=error.message;}
    finally{root.inert=false;busy=false;}
  }
  async function run(action){
    const layer=selectedLayer();
    if(action==='copy'){
      if(!confirmLeave()||!confirm('คัดลอกการตั้งค่าและฉากที่เผยแพร่ไปยังรอบใหม่? รอบใหม่จะปิดรับและไม่คัดลอกผู้เล่น เวลา หรือรหัสเข้าร่วม'))return;
      const result=await post('copy',{year:get('#xs-year').value.trim()});
      return choose(result.id);
    }
    if(action==='activate'){
      if(!confirmLeave()||!confirm('เปลี่ยนรอบหลักของ Xmas เป็นปี '+season.slice(-4)+'? หาก Xmas กำลังเผยแพร่ ทุกคนจะเห็นรอบนี้ทันที'))return;
      await post(action,{previous:data.active});return choose(season,true);
    }
    if(action==='defaults'){
      if(!confirm('คืนภาพ โลโก้ เพลง ของแขวน และ Avatar มาตรฐานของรอบ '+season.slice(-4)+' ทันที? แบบร่างจะถูกแทนที่ ภาพเดิมของผู้เล่นจะใช้ภาพสำรอง และ Avatar ที่เพิ่มเองจะอยู่ในถังขยะ'))return;
      await post('defaults');return choose(season);
    }
    if(action==='draft'||action==='publish'||action.startsWith('rollback-')){
      if(action!=='draft'&&!confirm(action==='publish'?'เผยแพร่ทั้งฉากในรอบนี้ รวมของแขวนและการแก้ไขอื่นในแบบร่างทันที?':'ย้อนฉากและแทนที่แบบร่างในรอบนี้ทันที?'))return;
      if(action.startsWith('rollback-'))await post('rollback',{version:Number(action.split('-')[1])});
      else await post(action,{scene});
      return choose(season);
    }
    if(action==='reset'){
      if(!confirmLeave())return;
      Object.keys(scene).forEach(key=>delete scene[key]);
      Object.assign(scene,{layers:[],ornaments:[]},structuredClone(data.published));
      selected='desktop';syncEffects();
    }else if(action==='fire')return view?.replay();
    else if(action==='full')return frame.requestFullscreen();
    else if(['add','ornament'].includes(action)){select(action);get('#xs-search').scrollIntoView({block:'nearest'});return;}
    else if(action==='default'){
      delete scene[selected];delete scene[selected+'Focus'];delete scene[selected+'Zoom'];
      if(selected==='tree'){delete scene.treeScale;delete scene.treePosition;}
    }else if(action==='drop'){
      if(!layer && !confirm('ลบของแขวน “'+ornament().name+'” จากแบบร่างหรือไม่? เมื่อเผยแพร่ ระบบจะเก็บรูปที่มีคำอวยพรใช้อยู่และปิดไม่ให้เลือกใหม่'))return;
      const list=layer?scene.layers:scene.ornaments;
      list.splice(list.indexOf(layer||ornament()),1);selected='desktop';
    }else if(layer){
      if(action==='duplicate'){
        if(scene.layers.length>=32)throw Error('เพิ่มได้สูงสุด 32 ภาพ');
        const copy=structuredClone(layer);selected=copy.id=uid();copy.locked=false;
        copy[device].x=pct(copy[device].x+6);scene.layers.push(copy);
      }else if(action==='all'){
        for(const key in devices)layer[key]={...layer[device]};
      }else{
        scene.layers.splice(scene.layers.indexOf(layer),1);
        if(action==='up')scene.layers.push(layer);else scene.layers.unshift(layer);
      }
    }
    mark();controls();await preview();
  }
  get('.xs').onclick=e=>{
    const b=e.target.closest('button');
    if(!b)return;
    const {select:id,do:action,use,remove}=b.dataset;
    if(id)return select(id);
    if(action)return perform(()=>run(action));
    if(use)return perform(()=>apply(data.library.find(f=>f.id===use)));
    if(b.dataset.restore)return perform(async()=>{
      const result=await post('restore',{id:b.dataset.restore});
      const file=result.library.find(f=>f.id===b.dataset.restore);
      data.library.unshift(file);data.trash=data.trash.filter(f=>f.id!==file.id);library();
    });
    if(remove && confirm(data.trash?'ย้ายไฟล์นี้ไปถังขยะ?':'ลบไฟล์นี้ออกจากคลังถาวร?'))perform(async()=>{
      if(JSON.stringify(scene).includes(remove))throw Error('ไฟล์นี้ยังใช้ในตัวอย่าง');
      const result=await post('remove',{id:remove});data.trash=result.trash;data.library=data.library.filter(f=>f.id!==remove);library();
    });
  };
  get('#xs-controls').oninput=e=>{
    const el=e.target,key=el.dataset.field,layer=selectedLayer(),orn=ornament();
    if(!key)return;
    const value=el.type==='checkbox'?el.checked:el.type==='range'?el.valueAsNumber:el.value;
    if(layer)(key in layer?layer:layer[device])[key]=value;
    else if(orn)orn[key]=value;
    else if(key==='treeScale'||key.endsWith('Zoom'))scene.treeScale=value;
    else (scene[selected==='tree'?'treePosition':selected+'Focus']??={x:50,y:50})[key]=value;
    if(el.type==='range')el.previousElementSibling.textContent=value+'%';
    mark();
    if(key==='locked')controls();
    if(key==='enabled')preview();
    else {view?.repaint();drawHandles();}
  };
  get('#xs-controls').onchange=e=>{if(e.target.dataset.field==='name')controls();};
  get('#xs-device').onchange=e=>{device=e.target.value;controls();preview();};
  get('#xs-count').onchange=e=>{count=Number(e.target.value);preview();};
  get('#xs-season').onchange=e=>{if(confirmLeave())choose(e.target.value);else e.target.value=season;};
  get('#xs-filter').onchange=library;
  get('#xs-search').oninput=library;
  get('#xs-upload').onchange=e=>perform(async()=>{const files=[...e.target.files];e.target.value='';await upload(files);});
  const drop=get('.xs-drop');
  drop.ondragover=e=>e.preventDefault();
  drop.ondrop=e=>{e.preventDefault();const files=[...e.dataTransfer.files];if(files.length)perform(()=>upload(files));};
  function syncEffects(){
    const rhythm=get('#xs-rhythm');
    if(rhythm){
      rhythm.value=scene.fireworkRhythm||'mixed';
      rhythm.onchange=()=>{
        scene.fireworkRhythm=rhythm.value;
        mark();view?.update(options());
      };
    }
    root.querySelectorAll('[data-effect]').forEach(el=>{
      const key=el.dataset.effect;
      el.value=String(scene[key]??'');
      el.onchange=()=>{
        if(!el.value)delete scene[key];else scene[key]=el.value==='true';
        mark();view?.update(options());
      };
    });
  }
  syncEffects();controls();library();
  if(addOrnament)get('#xs-controls').scrollIntoView({block:'center'});
  await preview();
}
