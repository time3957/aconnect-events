import { mount } from './scene.js';
import { openCreator } from './creator.js';
import { fallbackImage, setSceneArtwork, avatarUrl, decorationUrl, setAvatarCatalog, souvenir } from './souvenir.js';
import { winterAudio } from './audio.js';

// Use only the public live feed. Keep the viewer's preference across visits.
function wishTicker(parent,signal) {
  const key='xmas.wishTicker';
  let enabled=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  try {
    const saved=localStorage.getItem(key);
    if(saved!==null)enabled=saved==='on';
  } catch {}
  const button=document.createElement('button');
  button.id='winter-ticker';
  button.type='button';
  button.innerHTML='<span aria-hidden="true"><bdi></bdi></span><strong></strong>';
  const track=button.querySelector('bdi'),label=button.querySelector('strong');
  parent.append(button);
  let rows=[],current,animation;
  function show(row) {
    animation?.cancel();
    animation=null;
    current=enabled?row:null;
    button.hidden=!rows.length;
    button.setAttribute('aria-pressed',String(enabled));
    button.setAttribute('aria-label','ข้อความวิ่งคำอวยพร');
    label.textContent=enabled?'ปิด ×':'เปิดคำอวยพรวิ่ง';
    track.textContent=current?current.wishText+'  ·  '+current.nickname:'';
    if(!current)return;
    const distance=track.offsetWidth+track.parentElement.clientWidth;
    animation=track.animate([{transform:'translateX('+track.parentElement.clientWidth+'px)'},{transform:'translateX(-100%)'}],
      {duration:Math.max(6000,distance*20),fill:'both'});
    animation.onfinish=()=>{
      if(signal.aborted || !current)return;
      const index=rows.findIndex(item=>item.id===current.id);
      show(rows[(index+1)%rows.length]);
    };
    if(document.hidden)animation.pause();
  }
  function update(items) {
    rows=items.filter(item=>item.moderationStatus==='APPROVED' && item.visibility!=='PRIVATE' && item.wishText).slice(0,18);
    const match=rows.find(item=>item.id===current?.id);
    if(!match || match.wishText!==current.wishText || match.nickname!==current.nickname)show(match||rows[0]);
  }
  button.onclick=()=>{
    enabled=!enabled;
    try { localStorage.setItem(key,enabled?'on':'off'); } catch {}
    show(rows[0]);
  };
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)animation?.pause();
    else animation?.play();
  },{signal});
  signal.addEventListener('abort',()=>{
    animation?.cancel();
    button.remove();
  },{once:true});
  show();
  return {update,remove:id=>update(rows.filter(item=>item.id!==id))};
}

export async function start({stage,signal,api,base,notice}) {
  const get=id=>document.getElementById('winter-'+id);
  const dialog=get('dialog'), create=get('create');
  const audio=winterAudio(get('audio'),signal,notice);
  let scene,festival,accessGranted,selected,celebrating=false,revision=0;
  const pending=new Set();
  let timer;
  const expiry=new Map();
  const style=document.createElement('link');
  style.rel='stylesheet';
  style.href=new URL('./app.css',import.meta.url);
  document.head.append(style);
  signal.addEventListener('abort',()=>{
    clearTimeout(timer);
    expiry.forEach(clearTimeout);
    dialog.close();
    dialog.replaceChildren();
    create.disabled=get('fire').disabled=true;
    get('count').textContent=get('greeting').textContent='';
    document.querySelectorAll('#xmas-heading em,#xmas-heading span').forEach(el=>{el.textContent='';});
    style.remove();
  },{once:true});

  function stats(data) {
    get('count').textContent=(data.totalWishes||0).toLocaleString('th-TH')+' คำอวยพร';
  }
  const mediaUrl=id=>new URL(base+'/api/scene-media/'+encodeURIComponent(id),location.origin).href;
  let renderer,sceneKey;
  signal.addEventListener('abort',()=>renderer?.abort(),{once:true});
  const actions={ORNAMENT:create,FIREWORK:get('fire')};
  let guestPolicy=false, fireUntil=0, fireTimer;
  const freePlay=()=>festival.settings.fireworkMode!=='WISH';
  signal.addEventListener('abort',()=>clearTimeout(fireTimer),{once:true});
  function freeButton(){
    clearTimeout(fireTimer);
    const wait=Math.ceil((fireUntil-performance.now())/1000);
    const button=actions.FIREWORK;
    const closed=festival.status!=='OPEN' || !festival.settings.activities.FIREWORK.enabled;
    button.disabled=closed || wait>0;
    button.textContent=closed?'ปิดยิงพลุ':wait>0?'รอ '+wait+' วิ':'ยิงพลุ';
    if(wait>0 && !closed)fireTimer=setTimeout(freeButton,Math.min(1000,fireUntil-performance.now()));
  }
  let lastFirework;
  function shootRandom(templates){
    if(performance.now()<fireUntil || actions.FIREWORK.hidden)return;
    const choices=templates.filter(item=>item.id!==lastFirework);
    const pool=choices.length?choices:templates;
    const choice=pool[Math.floor(Math.random()*pool.length)];
    if(!scene.replay(choice.id))return notice('กรุณาเปิดภาพเคลื่อนไหวเพื่อชมพลุ');
    lastFirework=choice.id;
    fireUntil=performance.now()+(festival.settings.fireworkCooldown||3)*1000;
    freeButton();
  }
  function participation(remaining) {
    // A page may be served by the previous process during a rolling restart.
    guestPolicy=Boolean(remaining);
    clearTimeout(fireTimer);
    get('fire').hidden=!guestPolicy || !festival.settings.activities.FIREWORK.enabled;
    if (!remaining) {
      create.disabled=festival.status!=='OPEN'||!festival.settings.activities.ORNAMENT.enabled;
      create.textContent=create.disabled?'ปิดรับคำอวยพร':'แขวนคำอวยพร';
      return;
    }
    for(const [type,button] of Object.entries(actions)){
      const fire=type==='FIREWORK';
      if(fire && freePlay()){freeButton();continue;}
      const used=remaining?.[type]===0;
      const closed=festival.status!=='OPEN'||!festival.settings.activities[type].enabled;
      button.disabled=closed||remaining?.[type]!==1;
      const label=fire?'ยิงพลุ':'แขวนคำอวยพร';
      button.textContent=used?label+'แล้ว':closed?'ปิดรับ'+(fire?'พลุ':'คำอวยพร'):label;
      if (!used) {
        const status=document.createElement('small');
        status.textContent=remaining?.[type]===1?'ยังไม่ได้'+label:'กำลังตรวจสอบสิทธิ์';
        button.append(status);
      }
    }
  }
  async function configure() {
    const token=++revision;
    const data=await api('/festival');
    if (token!==revision) return;
    if (data.festival.eventId!=='xmas-2027') throw Error('ข้อมูลกิจกรรมไม่ถูกต้อง');
    ({festival,accessGranted}=data);
    const settings=festival.settings;
    setAvatarCatalog([...settings.avatars,...(settings.retainedAvatars||[])]);
    setSceneArtwork(settings.scene,mediaUrl);
    audio.update(settings.soundEnabled,settings.scene?.music?mediaUrl(settings.scene.music):null);
    if(renderer && sceneKey!==JSON.stringify(settings.scene))await drawScene();
    else scene?.update(settings);
    stats(data.stats);
    participation(data.remaining);
    // A previous API process may still serve the legacy festival during rollout.
    const heading=document.getElementById('xmas-heading');
    heading.querySelector('em').textContent=settings.heroTitle || festival.title;
    heading.querySelector('span').textContent=settings.heroSubtitleEn || '';
    get('greeting').textContent=[settings.heroSubtitleTh || festival.welcomeMessage,settings.announcement].filter(Boolean).join(' · ');
    document.title=settings.pageTitle || festival.title+' | Events';
  }
  function attempt(fn) {
    return async ()=>{
      if (signal.aborted) return;
      try { await fn(); }
      catch(error) {
        if (signal.aborted || error.name==='AbortError') return;
        if (dialog.open) {
          let message=dialog.querySelector('[role=alert]');
          if (!message) { message=document.createElement('p'); message.role='alert'; dialog.append(message); }
          message.textContent=error.message;
        } else notice(error.message,'error');
      }
    };
  }
  function bind(id,fn) {
    get(id).addEventListener('click',attempt(()=>{if(!celebrating && !dialog.open)return fn();}),{signal});
  }
  function panel(title,html) {
    selected=null;
    dialog.innerHTML='<button class="winter-close" aria-label="ปิด">×</button><h2></h2>'+html;
    dialog.querySelector('h2').textContent=title;
    dialog.querySelector('button').onclick=()=>dialog.close();
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
  }
  function action(label,fn,id) {
    const button=document.createElement('button');
    button.textContent=label;
    if (id) button.id='winter-'+id;
    button.onclick=attempt(async()=>{
      if (button.disabled) return;
      button.disabled=true;
      try { await fn(); } finally { button.disabled=false; }
    });
    dialog.append(button);
  }
  const fetchOne=async id=>(await api('/releases/'+encodeURIComponent(id))).release;
  function expireLocal(row) {
    if(row.type==='FIREWORK')return;
    if(row.visibility!=='PRIVATE' && row.moderationStatus==='APPROVED') return;
    clearTimeout(expiry.get(row.id));
    expiry.set(row.id,setTimeout(()=>{expiry.delete(row.id);scene.remove(row.id);},10000));
  }
  function detail(row,success=false) {
    const fire=row.type==='FIREWORK';
    panel(fire?(success?'ยิงพลุสำเร็จ':'พลุคำอวยพร'):(success?'ขอบคุณที่แขวนคำอวยพร':'คำอวยพรบนต้นคริสต์มาส'),
      '<div class="winter-pair"><img alt=""><img alt=""></div><strong></strong><blockquote></blockquote><time></time><p></p><code></code>');
    selected=row.id;
    const find=q=>dialog.querySelector(q);
    find('img').onerror=e=>fallbackImage(e.target);
    if(find('img+img'))find('img+img').onerror=e=>fallbackImage(e.target,true);
    find('img').src=avatarUrl(row,base);
    if(fire)find('img+img').remove();
    else find('img+img').src=decorationUrl(row.templateId);
    find('strong').textContent=row.nickname||'ผู้ร่วมเทศกาล';
    find('blockquote').textContent=row.wishText;
    find('time').textContent=new Date(row.createdAt).toLocaleString('th-TH');
    find('p').textContent=row.moderationStatus==='PENDING'?'รอตรวจสอบก่อนเผยแพร่':row.visibility==='PRIVATE'?'เฉพาะฉัน':'';
    if (row.lookupCode) find('code').textContent='Wish Code · '+row.lookupCode;
    if(fire) {
      if(festival.settings.activities.FIREWORK.enabled) action('ชมพลุอีกครั้ง',()=>{dialog.close();scene.replay(row.templateId);},'replay');
    } else if(row.moderationStatus==='HIDDEN'){
      find('p').textContent='ผู้ดูแลซ่อนคำอวยพรนี้แล้ว';
    } else action('ดูบนต้นไม้',()=>{dialog.close();scene.highlight(row);expireLocal(row);},'highlight');
    if (row.isMine) {
      action('ดาวน์โหลด PNG',()=>souvenir(row,base,false,festival.settings),'save');
      if (navigator.share) action('แชร์การ์ด',()=>souvenir(row,base,true,festival.settings),'share');
      action('ลบคำอวยพร',async()=>{
        if (!confirm('ยืนยันลบคำอวยพรนี้หรือไม่')) return;
        await api('/me/releases/'+encodeURIComponent(row.id),{method:'DELETE',jsonBody:{type:row.type}});
        scene.remove(row.id);
        ticker.remove(row.id);
        owned.delete(row.id);
        refreshRecent();
        dialog.close();
        notice('ลบคำอวยพรแล้ว');
        await configure();
      },'delete');
    }
  }
  async function mine(cursor='') {
    const page=await api('/me/releases?cursor='+encodeURIComponent(cursor));
    panel('คำอวยพรของฉัน',page.releases.length?'':'<p>ยังไม่มีคำอวยพรจากเบราว์เซอร์นี้</p>');
    for (const row of page.releases) action((row.type==='FIREWORK'?'พลุ · ':'ต้นไม้ · ')+row.wishText,async()=>detail(await fetchOne(row.id)));
    if (page.nextCursor) action('หน้าถัดไป',()=>mine(page.nextCursor));
  }
  const owned=new Set();
  const recent=document.createElement('button');
  recent.id='winter-recent';
  recent.type='button';
  recent.hidden=true;
  recent.setAttribute('aria-haspopup','dialog');
  recent.setAttribute('aria-controls','winter-list');
  recent.innerHTML='<span></span>ล่าสุด: <bdi></bdi> ▾';
  const sheet=document.createElement('dialog');
  sheet.id='winter-list';
  sheet.setAttribute('aria-labelledby','winter-list-title');
  sheet.innerHTML='<header><h2 id="winter-list-title">ผู้ร่วมกิจกรรมล่าสุด</h2><button aria-label="ปิด">×</button></header><div></div>';
  const strip=sheet.lastElementChild;
  create.parentElement.append(recent,sheet);
  const ticker=wishTicker(create.parentElement,signal);
  let cycle,currentId;
  function showParticipant(item){
    recent.hidden=!item;
    currentId=item?.dataset.id;
    if(!item){
      sheet.close();
      return;
    }
    recent.firstElementChild.textContent=item.firstChild.textContent;
    const label=recent.querySelector('bdi');
    label.textContent=item.querySelector('bdi').textContent;
    recent.title=item.title;
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
      label.animate([{opacity:0,transform:'translateY(65%)'},{opacity:1,transform:'none'}],{duration:320,easing:'ease-out'});
  }
  function scheduleCycle(){
    clearInterval(cycle);
    cycle=null;
    if(signal.aborted || document.hidden || sheet.open || strip.childElementCount<2)return;
    cycle=setInterval(()=>{
      if(dialog.open)return;
      const active=[...strip.children].find(item=>item.dataset.id===currentId);
      showParticipant(active?.nextElementSibling || strip.firstElementChild);
    },3500);
  }
  recent.onclick=()=>{
    if(dialog.open || celebrating)return;
    sheet.showModal();
    strip.scrollTop=0;
    scheduleCycle();
  };
  sheet.querySelector('button').onclick=()=>sheet.close();
  sheet.onclick=e=>{
    if(e.target!==sheet)return;
    const r=sheet.getBoundingClientRect();
    if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)sheet.close();
  };
  sheet.onclose=scheduleCycle;
  document.addEventListener('visibilitychange',scheduleCycle,{signal});
  signal.addEventListener('abort',()=>{
    clearInterval(cycle);
    sheet.close();
    sheet.remove();
    recent.remove();
  },{once:true});
  function renderRecent(rows){
    ticker.update(rows);
    const first=strip.firstElementChild?.dataset.id;
    const buttons=rows.slice(0,18).map(row=>{
      const fire=row.type==='FIREWORK';
      const button=document.createElement('button');
      button.type='button';
      button.dataset.id=row.id;
      const mine=owned.has(row.id);
      button.dataset.mine=String(mine);
      const name=document.createElement('bdi');
      name.textContent=row.nickname || 'ผู้ร่วมเทศกาล';
      const activity=fire?'ยิงพลุ':'แขวนคำอวยพร';
      button.setAttribute('aria-label',name.textContent+' '+activity+(mine?' ของฉัน':''));
      button.title=button.getAttribute('aria-label');
      const caption=document.createElement('small');
      caption.textContent=fire?'ชมพลุ':'ดูบนต้นไม้';
      button.append(fire?'🎆':'🎄',name,caption);
      button.onclick=attempt(async()=>{
        if(celebrating || dialog.open)return;
        const release=await fetchOne(row.id);
        if(signal.aborted || !sheet.open || dialog.open || celebrating || ![...strip.children].some(b=>b.dataset.id===row.id))return;
        sheet.close();
        if(fire)detail(release);
        else scene.highlight(release);
      });
      return button;
    });
    const focused=document.activeElement?.dataset.id;
    strip.replaceChildren(...buttons);
    if(first!==buttons[0]?.dataset.id || !buttons.some(b=>b.dataset.id===currentId)){
      showParticipant(buttons[0]);
      scheduleCycle();
    }else if(buttons.length<2 || !cycle)scheduleCycle();
    if(focused)buttons.find(b=>b.dataset.id===focused)?.focus();
  }
  await configure();
  const initial=await api('/realtime/poll?since=0');
  async function drawScene(){
    renderer?.abort();
    const current=renderer=new AbortController();
    sceneKey=JSON.stringify(festival.settings.scene);
    const next=await mount(stage,current.signal,{
      settings:festival.settings,mediaUrl,onSound:audio.play,
      onSelect:row=>attempt(async()=>{
        if (!celebrating && !dialog.open) detail(await fetchOne(row.id));
      })(),
      loadPage:(cursor,limit)=>api('/releases/live?type=ORNAMENT&limit='+limit+'&cursor='+encodeURIComponent(cursor||'')),
    });
    current.signal.throwIfAborted();
    scene=next;
    await scene.refresh();
    current.signal.throwIfAborted();
  }
  await drawScene();
  bind('mine',()=>mine());
  bind('find',()=>{
    panel('ค้นหาคำอวยพร','<form><label>Wish Code<input required name="code" maxlength="32" pattern="[a-fA-F0-9]{32}" autocomplete="off"></label><button>ค้นหา</button></form>');
    const form=dialog.querySelector('form');
    form.onsubmit=e=>{
      e.preventDefault();
      attempt(async()=>{
        const {release}=await api('/releases/lookup',{method:'POST',jsonBody:{code:form.elements.code.value}});
        if(dialog.open && dialog.contains(form)) detail(release);
      })();
    };
  });
  bind('help',()=>{
    panel('วิธีเข้าร่วมกิจกรรม','<p></p><p>แขวนคำอวยพรและยิงพลุได้อย่างละ 1 ครั้ง เริ่มจากกิจกรรมใดก็ได้ พลุฉลองหลังแขวนไม่ใช้สิทธิ์ยิงพลุ</p><p>เลือกเครื่องประดับหรือพลุและรูปประจำตัว เขียนคำอวยพร เลือกความเป็นส่วนตัว แล้วกดยืนยัน</p><p>เก็บ Wish Code เพื่อค้นหาคำอวยพร การลบทำได้จากเบราว์เซอร์ที่ใช้ส่งเท่านั้น</p><p>แตะเครื่องประดับบนต้นไม้เพื่ออ่านคำอวยพร</p>');
    const paragraphs=dialog.querySelectorAll('p');
    if(actions.FIREWORK.hidden || freePlay()){
      paragraphs[1].textContent='แขวนคำอวยพรได้ 1 ครั้ง'+(actions.FIREWORK.hidden?'':' · แตะยิงพลุเพื่อสุ่มแบบได้ทุก '+(festival.settings.fireworkCooldown||3)+' วินาที เฉพาะจอคุณ ไม่บันทึกคำอวยพร');
      paragraphs[2].textContent='เลือกของแขวนและอวตาร เขียนคำอวยพร เลือกความเป็นส่วนตัว แล้วกดยืนยัน';
    }
    dialog.querySelector('p').textContent=[festival.welcomeMessage,festival.settings.announcement,festival.status!=='OPEN'?festival.closingMessage:''].filter(Boolean).join(' · ');
  });
  for(const [type,button] of Object.entries(actions)) bind(type==='ORNAMENT'?'create':'fire',async()=>{
    await configure();
    if(!guestPolicy && type==='FIREWORK')return;
    if(button.disabled || dialog.open || celebrating)return;
    const data=await api('/templates?type='+type);
    if(button.disabled || dialog.open || celebrating)return;
    if (!data.templates?.length) return notice('ยังไม่มีตัวเลือกสำหรับกิจกรรมนี้');
    if(type==='FIREWORK' && freePlay()){
      if(festival.settings.animationEnabled===false || matchMedia('(prefers-reduced-motion: reduce)').matches)
        return notice('กรุณาเปิดภาพเคลื่อนไหวเพื่อชมพลุ');
      return shootRandom(data.templates);
    }
    openCreator({dialog,festival,type,guestPolicy,templates:data.templates,api,base,signal,notice,accessGranted,
      onQuota:attempt(configure),
      async onSuccess(row) {
        owned.add(row.id);
        refreshRecent();
        pending.delete(row.id);
        celebrating=true;
        selected=row.id;
        try {
          button.disabled=true;
          if(type==='FIREWORK') {
            if(scene.replay(row.templateId)) await new Promise(resolve=>{
              const done=()=>{clearTimeout(delay);signal.removeEventListener('abort',done);resolve();};
              const delay=setTimeout(done,1850);
              signal.addEventListener('abort',done,{once:true});
            });
          } else await scene.celebrate(row);
          if (!signal.aborted && selected===row.id) { expireLocal(row); audio.play('success'); detail(row,true); }
        } finally { celebrating=false; }
        await attempt(configure)();
      }});
  });

  // Poll fills gaps between WebSocket sessions. Use one bounded page for each burst.
  let since=initial.currentSeq,epoch=initial.epoch,polling=false;
  const seen=new Set();
  let fetching,dirty=false;
  async function flush() {
    dirty=false;
    fetching=new Set(pending);
    pending.clear();
    try {
      const {releases}=await api('/releases/live?limit='+(fetching.size?60:18));
      if(signal.aborted)return;
      if(!dirty)renderRecent(releases);
      for (const row of releases.reverse()) if(row.type==='ORNAMENT' && fetching.has(row.id) && (!celebrating || selected!==row.id)) scene.recent(row);
    } catch {} finally {
      fetching=null;
      timer=dirty && !signal.aborted?setTimeout(flush,500):null;
    }
  }
  function refreshRecent(){
    dirty=true;
    if(!timer && !fetching)timer=setTimeout(flush,350);
  }
  if(Object.values(initial.remaining||{}).includes(0)){
    void api('/me/releases?limit=2').then(({releases})=>{
      for(const row of releases)owned.add(row.id);
      for(const button of strip.children)if(owned.has(button.dataset.id))button.dataset.mine='true';
    }).catch(()=>{});
  }
  void flush();
  function receive({festivalId,event,data,seq,epoch:stamp}) {
    if (signal.aborted || festivalId!==festival.id || stamp!==epoch || seq<=since || seen.has(seq)) return;
    seen.add(seq);
    if (seen.size>512) seen.delete(seen.values().next().value);
    if (event==='festival:stats') stats(data);
    if (event==='festival:settings:updated') attempt(configure)();
    if (event==='festival:release:moderated') {
      // A delayed live response must not restore a newly hidden ornament.
      fetching?.delete(data.releaseId);
      pending.delete(data.releaseId);
      ticker.remove(data.releaseId);
      scene.remove(data.releaseId);
      for(const button of [...strip.children])if(button.dataset.id===data.releaseId)button.remove();
      if(currentId===data.releaseId)showParticipant(strip.firstElementChild);
      scheduleCycle();
      refreshRecent();
      if (selected===data.releaseId && (celebrating || dialog.querySelector("#winter-highlight"))){selected=null;dialog.close();}
    }
    if(event==='festival:release:created' || event==='festival:release:reacted')refreshRecent();
    const restored=event==='festival:release:moderated' && data.action==='WISH_UPDATED';
    if ((event==='festival:release:created' || restored) && data.type==='ORNAMENT') {
      pending.add(data.releaseId);
      if (pending.size>60) pending.delete(pending.values().next().value);
    }
  }
  async function poll() {
    if (polling || signal.aborted) return;
    polling=true;
    try {
      const token=revision;
      const batch=await api('/realtime/poll?since='+since);
      if (batch.festivalId!==festival.id) return;
      if (batch.epoch!==epoch) {
        ticker.update([]);
        epoch=batch.epoch;
        seen.clear();
        dialog.close();
        await configure();
        await scene.refresh();
        refreshRecent();
      } else batch.events.forEach(receive);
      if(token===revision && !celebrating && batch.remaining)participation(batch.remaining);
      stats(batch.stats);
      since=batch.currentSeq;
      seen.clear();
    } catch {} finally { polling=false; }
  }
  void poll();
  return {receive,poll};
}
