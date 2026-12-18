window.xAdmin = (() => {
  'use strict';
  const tabs = {dashboard:'ภาพรวม',studio:'รอบกิจกรรมและตกแต่งฉาก',settings:'ตั้งค่าเทศกาล',schedule:'กำหนดเวลา',activities:'กิจกรรม',
    ornament:'ของตกแต่ง',firework:'พลุปีใหม่',avatars:'Avatar',presets:'คำอวยพรสำเร็จรูป',
    wishes:'จัดการคำอวยพร',photos:'ตรวจรูปภาพ',export:'การเข้าร่วมและส่งออก'};
  const panel = key => Object.hasOwn(tabs,key) ? key : 'dashboard';
  const host = () => document.getElementById('x-admin');
  let changed = false, busy = false;
  const leave = () => !busy && (!changed || confirm('ยังไม่ได้บันทึก ต้องการละทิ้งการแก้ไขหรือไม่?'));
  window.addEventListener('beforeunload', e => {
    if (changed || busy) { e.preventDefault(); e.returnValue = true; }
  });
  function clear() {
    host()?.replaceChildren();
    changed = busy = false;
  }
  async function render({state,signal,apiRequest,showToast,base,esc,expired,open,refresh,updateLabel}) {
    const tab = panel(state.managementPanel);
    if(tab==='dashboard'){
      // Load the preview modules in parallel with dashboard requests.
      for(const file of ['assets','fireworks','rotation','scene','souvenir','studio']){
        import(base+'/src/xmas/'+file+'.js').catch(()=>{});
      }
    }
    const active=state.events.find(e=>e.id==='xmas-2027')?.seasonId;
    const season=state.xSeason || active;
    const addOrnament=tab==='studio' && season && state.addOrnamentSeason===season;
    delete state.addOrnamentSeason;
    const suffix=season?'season='+encodeURIComponent(season):'';
    const current = () => !signal.aborted && state.selectedManagementEventId === 'xmas-2027' && state.section === 'management';
    host().innerHTML = `<nav class="admin-subnav" aria-label="จัดการ Christmas">${Object.entries(tabs).map(([key,label])=>
      `<button class="admin-subnav-button" aria-current="${key===tab?'page':'false'}" data-xt="${key}">${label}</button>`).join('')}</nav>
      <div class="flex items-center justify-between gap-2"><h3>${tabs[tab]}</h3><button class="x-btn" id="x-refresh">รีเฟรช</button></div>
      <div id="x-content" class="space-y-3" aria-live="polite">กำลังโหลด…</div>`;
    const root = host().querySelector('#x-content');
    if(season){
      const note=document.createElement('p');
      note.textContent='รอบ '+season.slice(-4)+(season===active?' · รอบหลักของ Xmas':' · ไม่ใช่รอบหลัก');
      root.before(note);
    }else host().querySelector('[data-xt=studio]').hidden=true;
    host().querySelector('nav').onclick = event => {
      const key = event.target.dataset.xt;
      if (current() && key && leave()) open(key);
    };
    document.getElementById('x-refresh').onclick = () => { if (current() && leave()) refresh(); };
    async function request(path,options={}) {
      if (!current()) throw new DOMException('Changed event','AbortError');
      try {
        if(suffix && path!=='/global-settings')path+=(path.includes('?')?'&':'?')+suffix;
        return await apiRequest('/api/admin'+path,{...options,signal});
      } catch(error) {
        if (current() && error.status===401) { showToast('เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง','error'); void expired(); }
        throw error;
      }
    }
    const eventLabel=()=>state.xSeason && season!==active ? 'Xmas '+season.slice(-4) : state.events.find(e=>e.id==='xmas-2027')?.label || 'Xmas';
    async function save(path,jsonBody,method='PATCH',message='ยืนยันการบันทึกสำหรับ '+eventLabel()+'?') {
      if (!current() || busy || !confirm(message)) return false;
      busy = root.inert = true;
      try {
        const result=typeof path==='function' ? await path(request) : await request(path,{method,jsonBody});
        if (!current()) return false;
        if(season===active && result.festival?.eventId==='xmas-2027')updateLabel?.(result.festival.title.replaceAll('{year}',result.festival.settings.eventYear));
        showToast('บันทึกเรียบร้อยแล้ว','success');
        void refresh();
        return true;
      } catch(error) {
        if (current()) {
          busy = root.inert = false;
          showToast(error.message || 'บันทึกไม่สำเร็จ','error');
        }
        return false;
      }
    }
    try {
      const get = path => request(path);
      const stats = tab==='studio' ? null : get(tab==='dashboard' ? '/dashboard?summary=1' : '/dashboard?summary=photos').then(({dashboard})=>{
        if (current()) host().querySelector('[data-xt=photos]').textContent = tabs.photos+' ('+dashboard.pendingPhotos+')';
        return dashboard;
      });
      if(tab==='studio'){
        const {studio}=await import(base+'/src/xmas/studio.js');
        if(current())await studio({root,signal,base,request,esc,season,addOrnament,dirty:value=>{changed=value;},
          async choose(id,live){
            changed=false;
            state.xSeason=id;
            if(live){
              state.events.find(e=>e.id==='xmas-2027').seasonId=id;
              const {festival}=await get('/settings');
              if(!current())return;
              updateLabel?.(festival.title.replaceAll('{year}',festival.settings.eventYear));
            }
            refresh();
          }});
      }else if (tab==='dashboard') {
        const [counts,{festival},{templates},global] = await Promise.all([stats,get('/settings'),get('/templates'),get('/global-settings')]);
        if (!current()) return;
        dashboard(root,counts,festival,templates,global,esc);
        // Public realtime requires an active READY module. Refresh only this mounted view.
        const timer=setInterval(()=>{if(current() && !document.hidden) refresh();},60000);
        signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
      } else {
        stats.catch(()=>{if(current()) host().querySelector('[data-xt=photos]').textContent=tabs.photos+' (—)';});
        const view = ['wishes','photos','export'].includes(tab) ? window.xWishes : window.xSettings;
        await view({root,tab,get,save,esc,base,signal,season,addOrnament:()=>{
          if(!current() || !leave())return;
          state.addOrnamentSeason=season;
          open('studio');
        },eventLabel:eventLabel(),dirty:value=>{if(current()) changed=value;}});
      }
      if (current()) root.dataset.loaded=tab;
    } catch(error) {
      if (current()) root.textContent='โหลดข้อมูลไม่สำเร็จ กรุณารีเฟรช · '+error.message;
    }
  }
  function dashboard(root,d,f,templates,global,esc) {
    const number = n => n==null?'—':n.toLocaleString('en-US');
    const date = value => value ? new Date(value).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'}) : 'ยังไม่กำหนด';
    const metrics = {totalWishes:'รายการที่ส่งทั้งหมด',uniqueGuestSessions:'ผู้เข้าร่วมไม่ซ้ำ (Guest)',
      guestsCompletedBoth:'Guest ที่ทำครบทั้งสองกิจกรรม',
      visibleWishes:'แสดงสาธารณะ',hiddenWishes:'ซ่อน',deletedWishes:'ลบแล้ว',pendingWishes:'คำอวยพรรอตรวจ',
      pendingPhotos:'รูปรอตรวจ',approvedPhotos:'รูปอนุมัติแล้ว',rejectedPhotos:'รูปถูกปฏิเสธ'};
    const status = global.events.find(e=>e.id==='xmas-2027')?.moduleStatus;
    root.innerHTML = `<div class="x-card"><h3>${esc(f.title.replaceAll('{year}',f.settings.eventYear))}</h3>
      <p>${global.activeEventId==='xmas-2027'?'Active':'Inactive'} · สถานะเทศกาล ${esc(f.status)} (${esc(f.statusSource)}) · Public Module ${esc(status)}</p>
      <p>เริ่ม ${date(f.startAt)} · สิ้นสุด ${date(f.endAt)} · Asia/Bangkok</p></div>
      ${d.totalWishes?'':'<p>ยังไม่มีคำอวยพร</p>'}
      <div class="x-metrics">${Object.entries(metrics).map(([key,label])=>`<div class="x-card">${label}<strong ${key==='totalWishes'?'id="x-total"':''}>${number(d[key])}</strong></div>`).join('')}</div>
      <p>รวมประวัติที่ลบแล้ว · ${d.guestsCompletedBoth==null?'รออัปเดต Backend เป็นสิทธิ์ตาม Guest':'นับผู้เข้าร่วมแยกตาม Guest ไม่ใช้รหัสพนักงานในการนับ'}</p>
      <div class="x-pair">${['ORNAMENT','FIREWORK'].map((type,i)=>{
        const usage=new Map(templates.filter(t=>t.type===type).map(t=>[t.id,{name:t.name,count:0}]));
        for(const item of d.templateUsage.filter(t=>t.type===type)) usage.set(item.templateId,{name:usage.get(item.templateId)?.name || item.templateId,count:item.count});
        return `<section class="x-card"><h3>${i?'New Year Fireworks':'Christmas Tree'} · ${type}</h3>
          <p>${number(i?d.fireworkCount:d.ornamentCount)} รายการ · ผู้เข้าร่วม ${number(d.participants[type] || 0)} คน</p>
          ${Array.from(usage.values(),u=>`<div class="flex justify-between gap-2"><span>${esc(u.name)}</span><b>${number(u.count)}</b></div>`).join('')}</section>`;
      }).join('')}</div>`;
  }
  function avatarIcon(id) {
    return window.LKArtwork?.DEFAULT_AVATAR_META?.[id]?.icon ||
      ({avatar_mascot:'🎧', avatar_star:'✨', avatar_cat:'🐱'})[id] || '';
  }
  return {panel,render,leave,clear,avatarIcon};
})();
