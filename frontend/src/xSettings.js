(function () {
  'use strict';
  const types = ['ORNAMENT', 'FIREWORK'];
  const zone = 7 * 3600000;
  const localTime = value => value ? new Date(Date.parse(value) + zone).toISOString().slice(0, 23) : '';

  function schedule(source, status, start, end) {
    const date = value => {
      if (!value) return null;
      const parsed = new Date(value + '+07:00');
      if (!Number.isFinite(parsed.getTime()) || !localTime(parsed.toISOString()).startsWith(value)) {
        throw Error('กรุณาตรวจสอบวันที่และเวลา');
      }
      return parsed.toISOString();
    };
    const startAt = date(start), endAt = date(end);
    if (startAt || endAt || source === 'AUTO') {
      if (!startAt || !endAt || startAt >= endAt) throw Error('กรุณาระบุเวลาทั้งสองช่อง โดยเวลาสิ้นสุดต้องหลังเวลาเริ่ม');
    }
    return { statusSource: source, startAt, endAt, timezone: 'Asia/Bangkok', ...(source === 'MANUAL' ? { status } : {}) };
  }

  function forecast({ statusSource, status, startAt, endAt }, now = Date.now()) {
    if (statusSource === 'MANUAL') return 'Manual Override · ' + (status === 'OPEN' ? 'เปิด' : 'ปิด') + ' จนกว่าจะเปลี่ยนโหมด';
    if (now < Date.parse(startAt)) return 'ปิดอยู่ · จะเปิด ' + localTime(startAt).slice(0,16).replace('T',' ');
    if (now < Date.parse(endAt)) return 'เปิดอยู่ · จะปิด ' + localTime(endAt).slice(0,16).replace('T',' ');
    return 'ปิดแล้ว · สิ้นสุดช่วงกิจกรรม';
  }

  function validateWish(text) {
    if (!text.trim() || Array.from(text).length > 200) throw Error('กรอกคำอวยพร 1–200 ตัวอักษร');
    if (/<script\b|javascript:|on(?:error|load)\s*=|\b(?:fuck|shit|bitch|asshole|ค*วย|สัส|เหี้ย|พ่อง|แม่ง|เย็ด)\b|(.)\1{24,}/i.test(text)) {
      throw Error('คำอวยพรมีคำหรือรูปแบบที่ไม่อนุญาต');
    }
  }

  if (typeof window === 'undefined') {
    module.exports = { localTime, schedule, forecast, validateWish };
    return;
  }
  window.xSettings = async function ({ root, tab, get, save, esc, dirty, signal, base, season, addOrnament }) {
    const template = types.includes(tab.toUpperCase());
    const preset = tab === 'presets', avatar = tab === 'avatars';
    const type = template ? tab.toUpperCase() : null;
    const [data,art,fx] = await Promise.all([
      get(template ? '/templates?type=' + type : avatar?'/settings?avatarUsage=1':'/settings'),
      avatar || type==='ORNAMENT' ? import(base+'/src/xmas/souvenir.js') : null,
      type==='FIREWORK' ? import(base+'/src/xmas/fireworks.js') : null,
    ]);
    if (signal.aborted) return;
    const f = data.festival, s = f?.settings;
    if (template ? data.templates.some(t => t.type !== type || t.festivalId !== (season || 'fest_xmas_2027'))
      : f?.eventId !== 'xmas-2027' || f.id !== (season || 'fest_xmas_2027')) throw Error('ข้อมูลไม่ตรงกับเทศกาลหรือกิจกรรมที่เลือก');
    const find = selector => root.querySelector(selector);
    const field = (key, label, value, attrs = '') => '<label>' + label + '<input name="' + key + '" value="' + esc(value ?? '') + '" ' + attrs + '></label>';
    const toggle = (key, label, on) => '<label><input type="checkbox" name="' + key + '" ' + (on ? 'checked' : '') + '> ' + label + '</label>';
    const options = (values, selected) => values.map(([value, label]) =>
      '<option value="' + value + '"' + (value === selected ? ' selected' : '') + '>' + label + '</option>').join('');
    const rules = !s?.maxReleasesPerTypePerGuest ? '<p>รอ Backend รุ่นใหม่เพื่อใช้สิทธิ์ตาม Guest</p>' : '<p>Guest แต่ละรายแขวนคำอวยพรได้ 1 ครั้ง และส่งคำอวยพรพลุได้ 1 ครั้งใน Wish Mode ใช้สิทธิ์ใดก่อนก็ได้ ระบบตรวจจากคุกกี้ของเบราว์เซอร์</p><p>รหัสพนักงานไม่บังคับและซ้ำได้ ใช้ประกอบการจับรางวัลเท่านั้น ผู้จัดตรวจรหัสซ้ำก่อนจับรางวัล</p>';
    let changed = false;
    function editor(host, content, submit) {
      host.innerHTML = '<form id="x-editor" class="x-card">' + content +
        '<p role="alert"></p><button class="x-btn x-primary" type="submit">บันทึก</button></form>';
      const form = find('#x-editor');
      form.oninput = () => { changed = true; dirty(true); form.querySelector('[role=alert]').textContent = ''; };
      form.onsubmit = async event => {
        event.preventDefault();
        if (signal.aborted) return;
        try { await submit(form.elements); }
        catch (error) { form.querySelector('[role=alert]').textContent = error.message; }
      };
      return form;
    }
    if (tab === 'settings') {
      const messages = { description:'รายละเอียดเทศกาล', welcomeMessage:'ข้อความต้อนรับ', preOpeningMessage:'ข้อความก่อนเปิด', closingMessage:'ข้อความหลังปิด' };
      const flags = { requireNickname:'บังคับชื่อเล่น', allowPhotoUpload:'อัปโหลดรูปได้',
        allowCustomWish:'เขียนคำอวยพรเองได้', allowPresetWish:'ใช้คำอวยพรสำเร็จรูปได้', autoApproveAvatar:'อนุมัติรูปอัตโนมัติ',
        autoApproveText:'อนุมัติข้อความอัตโนมัติ', restoreQuotaOnDelete:'คืนสิทธิ์เมื่อเจ้าของลบรายการ' };
      const effects = { snowEnabled:'แสดงหิมะ', fireworksEnabled:'พลุอัตโนมัติและพลุฉลองหลังแขวน', animationEnabled:'เปิดภาพเคลื่อนไหว', soundEnabled:'อนุญาตให้เปิดเสียง' };
      const privacy = { PUBLIC:'สาธารณะ', AVATAR_ONLY:'เฉพาะ Avatar', ANONYMOUS:'ไม่ระบุตัวตน', PRIVATE:'ส่วนตัว' };
      const labels = {eventYear:'ปีของกิจกรรม (Event Year)',heroTitle:'หัวเรื่องหลัก',
        heroSubtitleEn:'คำโปรยภาษาอังกฤษ',heroSubtitleTh:'คำโปรยภาษาไทย',pageTitle:'ชื่อแท็บเบราว์เซอร์'};
      const defaults = data.displayDefaults;
      const display = defaults ? '<details open><summary>ตั้งค่าข้อความแสดงผลและปี</summary>' +
        '<p>ใช้ {year} แทนปีของกิจกรรม เว้นว่างเพื่อใช้ค่าเริ่มต้น การเปลี่ยนปีไม่รีเซ็ตสิทธิ์หรือคำอวยพร</p>' +
        '<div class="x-pair"><div class="x-display-fields">' +
        Object.entries(labels).map(([key,label])=>field(key,label,s[key],
          'maxlength="'+data.displayLimits[key]+'" placeholder="'+esc(defaults[key])+'" '+
          (key==='eventYear'?'inputmode="numeric" pattern="[0-9]{4}" title="ระบุปี 4 หลัก"':''))).join('') +
        '</div><div class="x-display-preview"><p>ตัวอย่างก่อนบันทึก</p><div><em></em><span></span><p></p></div>' +
        '<small>ชื่อแท็บเบราว์เซอร์</small><output></output></div></div></details>' : '';
      const form = editor(root, display + '<details open><summary>ข้อมูลทั่วไปและรหัสกิจกรรม</summary><div class="x-form">' +
        field('title','ชื่อเทศกาล', f.title,'required maxlength="100"') +
        Object.entries(messages).map(([key,label]) => '<label>' + label + '<textarea name="' + key + '" maxlength="500">' + esc(f[key] || '') + '</textarea></label>').join('') +
        field('newEventCode', s.hasEventCodeConfigured ? 'รหัสใหม่ (เว้นว่างเพื่อคงเดิม)' : 'รหัสกิจกรรม (ยังไม่ได้ตั้ง)', '', 'type="password" autocomplete="new-password" maxlength="100"') +
        toggle('requireEventCode','บังคับใช้รหัสกิจกรรม',s.requireEventCode) + '</div></details>' +
        '<details open><summary>ฉากคริสต์มาสและประกาศ</summary><div class="x-form">' +
        Object.entries(effects).map(([key,label]) => toggle(key,label,s[key])).join('') +
        field('maxVisibleDecorations','จำนวนเครื่องประดับ (1–23 จำกัดจำนวน, 24 ปรับตามหน้าจอ)',s.maxVisibleDecorations,'type="number" required min="1" max="24"') +
        field('rotationInterval','รอบแสดงเครื่องประดับ (20–30 วินาที ค่าอื่นใช้ 25 วินาที)',s.rotationInterval,'type="number" required min="3" max="120"') +
        '<label>ประกาศ<textarea name="announcement" maxlength="500">' + esc(s.announcement || '') + '</textarea></label></div></details>' +
        '<details open><summary>ผู้เข้าร่วมและสิทธิ์</summary>' + rules +
        '<div class="x-form">' + Object.entries(flags).map(([key,label]) => toggle(key,label,s[key])).join('') +
        '</div>' +
        '<p>ต้องยินยอมก่อนใช้รูปส่วนตัวเสมอ หากไม่ได้อนุมัติรูปอัตโนมัติ ผู้ดูแลต้องตรวจรูปก่อนเผยแพร่ เจ้าของลบรายการของตนได้</p></details>' +
        '<details open><summary>ความเป็นส่วนตัวที่อนุญาต</summary><div class="x-form">' +
        Object.entries(privacy).map(([key,label]) => toggle(key,label,s.allowedVisibilities.includes(key))).join('') + '</div></details>', e => {
          const settings = Object.fromEntries([...Object.keys(flags),...Object.keys(effects),'requireEventCode'].map(key => [key,e[key].checked]));
          if(defaults) for(const key of Object.keys(labels)) settings[key]=e[key].value.trim();
          settings.announcement = e.announcement.value;
          settings.maxVisibleDecorations = e.maxVisibleDecorations.valueAsNumber;
          settings.rotationInterval = e.rotationInterval.valueAsNumber;
          settings.allowedVisibilities = Object.keys(privacy).filter(k => e[k].checked);
          if (!settings.allowedVisibilities.length) throw Error('เลือกความเป็นส่วนตัวอย่างน้อยหนึ่งแบบ');
          if (e.newEventCode.value.trim()) settings.newEventCode = e.newEventCode.value.trim();
          if (settings.requireEventCode && !settings.newEventCode && !s.hasEventCodeConfigured) throw Error('กรุณาตั้งรหัสกิจกรรม');
          const body = Object.fromEntries(['title',...Object.keys(messages)].map(key => [key,e[key].value]));
          return save('/settings', { ...body, settings });
        });
      if(defaults){
        const preview=find('.x-display-preview');
        const update=()=>{
          const text=key=>form.elements[key].value.trim() || defaults[key];
          const year=text('eventYear');
          for(const [selector,key] of [['em','heroTitle'],['span','heroSubtitleEn'],[':scope > div > p','heroSubtitleTh'],['output','pageTitle']]){
            preview.querySelector(selector).textContent=text(key).replaceAll('{year}',year);
          }
        };
        form.addEventListener('input',update);
        update();
      }
      return;
    }
    if (tab === 'activities') {
      const mode=s.activities.FIREWORK.enabled?(s.fireworkMode||'FREE'):'OFF';
      const form=editor(root, rules + '<div class="x-form"><div class="x-card"><h3>Christmas Tree</h3>'+
        toggle('ORNAMENT','เปิดให้แขวนคำอวยพร',s.activities.ORNAMENT.enabled)+'</div>'+
        '<div class="x-card"><h3>พลุปีใหม่</h3><label>โหมดการยิงพลุ<select name="mode">'+
        options([['FREE','Free Play · ยิงเล่น'],['WISH','Wish Mode · ส่งคำอวยพร'],['OFF','ปิดปุ่มยิงพลุ']],mode)+
        '</select></label><label>เวลารอยิงซ้ำ<select name="cooldown">'+
        options(['3','4','5'].map(n=>[n,n+' วินาที']),String(s.fireworkCooldown||3))+
        '</select></label><p>Free Play แสดงเฉพาะจอผู้ยิง ไม่บันทึกสถิติหรือใช้สิทธิ์</p>'+
        '<p>ตั้งค่าพลุอัตโนมัติแยกในรอบกิจกรรมและตกแต่งฉาก</p></div></div>', e=>{
          const settings={activities:{ORNAMENT:{enabled:e.ORNAMENT.checked},FIREWORK:{enabled:e.mode.value!=='OFF'}},
            fireworkCooldown:Number(e.cooldown.value)};
          if(e.mode.value!=='OFF')settings.fireworkMode=e.mode.value;
          return save('/settings',{settings});
        });
      const sync=()=>{form.elements.cooldown.parentElement.hidden=form.elements.mode.value!=='FREE';};
      form.elements.mode.onchange=sync;sync();
      return;
    }
    if (tab === 'schedule') {
      const read = e => schedule(e.statusSource.value,e.status.value,e.startAt.value,e.endAt.value);
      const form = editor(root, '<h3>สถานะเทศกาล · ' + f.status + ' (' + f.statusSource + ')</h3>' +
        '<p>เวลา Asia/Bangkok · การบันทึกไม่มีผลต่อ Active Event หรือสถานะโมดูล PLACEHOLDER</p>' +
        '<div class="x-form"><label>โหมด<select name="statusSource">' + options([['MANUAL','Manual Override'],['AUTO','เปิดและปิดอัตโนมัติ']],f.statusSource) +
        '</select></label><label>กำหนดเอง<select name="status">' + options([['OPEN','เปิด'],['CLOSED','ปิด']],f.status) + '</select></label>' +
        field('startAt','วันเวลาเริ่ม',localTime(f.startAt),'type="datetime-local" step="any"') +
        field('endAt','วันเวลาสิ้นสุด',localTime(f.endAt),'type="datetime-local" step="any"') +
        '</div><p>ผลที่คาดเมื่อบันทึก · <strong role="status"></strong></p>', e => save('/settings',read(e)));
      const refresh = () => {
        form.elements.status.disabled = form.elements.statusSource.value === 'AUTO';
        try { find('[role=status]').textContent = forecast(read(form.elements)); }
        catch (error) { find('[role=status]').textContent = error.message; }
      };
      form.addEventListener('input', refresh);
      refresh();
      return;
    }
    const records = template ? data.templates : preset ? s.presetWishes : s.avatars;
    const sky = fx?.fireworks({preview:true});
    const preview = (item,index) => {
      if (preset) return esc(item.type);
      const label=esc('ตัวอย่าง '+item.name);
      let src;
      if (avatar) {
        src=item.hasImage
          ? base+'/api/admin/settings/avatar/'+encodeURIComponent(item.id)+'?managementEventId=xmas-2027&season='+encodeURIComponent(f.id)
          : art.adminThumbnail(art.avatarUrl({defaultAvatarId:item.id},base));
      } else if (/^[a-zA-Z0-9_/-]+\.(png|jpe?g|webp)$/i.test(item.preview) && !item.preview.startsWith('/')) {
        src=base+'/'+item.preview;
      } else if (sky) {
        return `<button type="button" class="x-art" data-burst="${index}" aria-label="เล่น${label}" title="กดเพื่อชมพลุ"><canvas width="216" height="216"></canvas></button>`;
      } else {
        src=art.adminThumbnail(art.decorationUrl(item.id));
      }
      return `<img class="x-art" src="${esc(src)}" alt="${label}">`;
    };
    const canUpload=tab==='ornament' && season && addOrnament;
    root.innerHTML = `${canUpload?`<section class="x-card">
      <h3>ของแขวนต้นคริสต์มาส</h3>
      <p>เพิ่มรูปให้ผู้เล่นเลือกตอนแขวนคำอวยพร ใช้ภาพ PNG หรือ WebP พื้นโปร่งใสทรงสี่เหลี่ยมจัตุรัส</p>
      <button type="button" class="x-btn x-primary" id="x-add-ornament">+ เพิ่มของแขวนจากรูปภาพ</button>
      <p>เลือกไฟล์หรือรูปจากคลังใน Studio ตั้งชื่อ ปรับขนาด แล้วเผยแพร่ฉาก</p>
    </section>`:''}<div class="x-card"><button class="x-btn ${canUpload?'':'x-primary'}" id="x-new">${canUpload?'เพิ่ม Template ด้วย Reference (ขั้นสูง)':avatar?'+ เพิ่ม Avatar จากรูปภาพ':'+ เพิ่มรายการ'}</button>
      ${preset ? '<label>ประเภท<select id="x-filter"><option value="ALL">ทั้งหมด</option><option>ORNAMENT</option><option>FIREWORK</option></select></label>' : ''}
      <div id="x-edit"></div><div class="x-scroll"><table><thead><tr><th>ลำดับ</th><th>${preset?'ประเภท':'ตัวอย่าง'}</th><th>${preset?'คำอวยพร':'ชื่อ'}</th><th>สถานะ</th><th>จัดการ</th></tr></thead><tbody></tbody></table></div></div>`;
    function list() {
      const filter = find('#x-filter')?.value;
      find('tbody').innerHTML = records.map((a,i)=>filter && filter!=='ALL' && filter!==a.type ? '' :
        `<tr><td>${a.sortOrder}</td><td>${preview(a,i)}</td><td>${esc(a.name ?? a.wishText)}</td><td>${a.isActive?'เปิด':'ปิด'}</td><td><button class="x-btn" data-edit="${i}">แก้ไข</button>${avatar && /^item_[0-9]+_[0-9]+_[0-9]+$/.test(a.id)
          ? ` <button type="button" class="x-btn" data-remove-avatar="${i}" aria-label="ลบ Avatar ${esc(a.name)}">ลบ</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5">ยังไม่มีรายการ</td></tr>';
    }
    if(avatar && data.trash){
      const bin=document.createElement('details');
      bin.className='x-card';
      bin.innerHTML='<summary>ถังขยะ Avatar ('+data.trash.length+')</summary>'+data.trash.map((a,i)=>
        `<p>${esc(a.name)} · ${esc(a.deletedAt.slice(0,10))} <button type="button" class="x-btn" data-restore="${i}">กู้คืน</button></p>`).join('');
      bin.onclick=e=>{
        const row=data.trash[e.target.dataset.restore];
        if(row && (!changed || confirm('ละทิ้งข้อมูลที่ยังไม่ได้บันทึก?')))save('/settings/avatar/restore',{id:row.id},'POST','กู้คืน Avatar '+row.name+' ในรอบนี้?');
      };
      root.append(bin);
    }
    if(canUpload)find('#x-add-ornament').onclick=addOrnament;
    if (preset) find('#x-filter').onchange = list;
    list();
    if(sky){
      let frame, previous;
      function draw(button,dt){
        const ctx=button.firstElementChild.getContext('2d');
        ctx.clearRect(0,0,216,216);
        sky.draw(ctx,dt,216,216);
      }
      function still(button){
        sky.clear();
        sky.launch(records[button.dataset.burst].id);
        draw(button,1.02);
      }
      for(const button of root.querySelectorAll('[data-burst]')){
        still(button);
        button.onclick=()=>{
          cancelAnimationFrame(frame);
          if(previous)still(previous);
          previous=button;
          sky.clear();
          sky.launch(records[button.dataset.burst].id);
          let last=performance.now(),start=last;
          function step(now){
            if(now-start>=2600){still(button);return;}
            draw(button,Math.max(0,now-last)/1000);
            last=now;
            frame=requestAnimationFrame(step);
          }
          frame=requestAnimationFrame(step);
        };
      }
      signal.addEventListener('abort',()=>cancelAnimationFrame(frame),{once:true});
    }
    function edit(index) {
      if (changed && !confirm('ละทิ้งการแก้ไขหรือไม่?')) return;
      dirty(changed=false);
      const old=records[index], item=old || {isActive:true,sortOrder:records.length};
      let imageBase64='';
      const form=editor(find('#x-edit'),`<h3>${old?'แก้ไข':'เพิ่มรายการ'} · ${type || (avatar?'Avatar':'คำอวยพร')}</h3><div class="x-form">`+
        (preset ? '<label>กิจกรรม<select name="type">'+options(types.map(t=>[t,t]),item.type || find('#x-filter').value)+'</select></label>'+field('wishText','ข้อความ',item.wishText,'required maxlength="200"') :
          field('name','ชื่อที่แสดง',item.name,'required maxlength="60"'))+
        field('sortOrder','ลำดับ',item.sortOrder,'type="number" required min="0"')+toggle('isActive','เปิดใช้งาน',item.isActive)+
        (template ? field('asset','Asset Reference',item.asset,'maxlength="180"')+field('preview','Preview Reference',item.preview,'maxlength="180"')+
          field('color','สี #RRGGBB',item.rendering?.color,'pattern="#[a-fA-F0-9]{6}"')+field('style','รูปแบบ',item.rendering?.style,'maxlength="80"'):'')+'</div>',e=>{
          const patch={sortOrder:Number(e.sortOrder.value),isActive:e.isActive.checked};
          if (preset) {
            validateWish(e.wishText.value);
            Object.assign(patch,{type:e.type.value,wishText:e.wishText.value});
          } else patch.name=e.namedItem('name').value;
          if(template) {
            const rendering={};
            for(const k of ['color','style']) if(e[k].value) rendering[k]=e[k].value;
            return save(old?'/templates/'+encodeURIComponent(old.id):'/templates',{...patch,type,asset:e.asset.value,preview:e.preview.value,rendering},old?'PATCH':'POST');
          }
          const next=records.map(({hasImage,...entry})=>entry);
          next[old?index:next.length]={...patch,id:old?.id || 'item_'+crypto.getRandomValues(new Uint32Array(3)).join('_')};
          if(avatar && !old){
            if(!imageBase64)throw Error('กรุณาเลือกรูป Avatar ก่อนบันทึก');
            const entry=next[next.length-1];
            return save(async request=>{
              const read=async()=> (await request('/settings')).festival.settings.avatars.map(({hasImage,...row})=>row);
              const write=avatars=>request('/settings',{method:'PATCH',jsonBody:{settings:{avatars}}});
              const rows=await read();
              await write([...rows,{...entry,isActive:false}]);
              try{
                await request('/settings/avatar',{method:'POST',jsonBody:{id:entry.id,imageBase64}});
                if(entry.isActive){
                  const latest=await read();
                  await write(latest.map(row=>row.id===entry.id?{...row,isActive:true}:row));
                }
              }catch(error){
                if(!signal.aborted){
                  dirty(false);
                  find('#x-edit').innerHTML='<p role="alert">สร้างรายการแล้ว แต่บันทึกไม่ครบ กรุณารีเฟรชแล้วแก้ไขรายการเดิมเพื่อป้องกันรายการซ้ำ</p>';
                }
                throw error;
              }
              return {};
            });
          }
          return save('/settings',{settings:{[preset?'presetWishes':'avatars']:next}});
        });
      const close=document.createElement('button');
      close.type='button';close.className='x-btn';close.textContent='ยกเลิก';
      close.onclick=()=>{if(!changed||confirm('ละทิ้งการแก้ไข?')){dirty(changed=false);find('#x-edit').replaceChildren();}};
      form.append(close);
      if(avatar){
        const box=document.createElement('div');
        box.className='x-card';
        box.innerHTML=`<label>${old?'เปลี่ยนรูป':'เลือกรูป Avatar'} · PNG, WebP หรือ JPG ไม่เกิน 5 MB
          <input type="file" accept="image/jpeg,image/png,image/webp"></label>
          <p>แนะนำภาพสี่เหลี่ยมจัตุรัส วางใบหน้าไว้ตรงกลาง ระบบย่อภาพให้อัตโนมัติ</p>
          <img hidden width="96" height="96" style="border-radius:50%;object-fit:cover" alt="ตัวอย่าง Avatar">
          <p role="alert"></p>${old?'<button type="button" class="x-btn" id="x-upload" disabled>อัปโหลดภาพ</button>':''}`;
        if(old)form.after(box);else form.querySelector('h3').after(box);
        const input=box.querySelector('input'),img=box.querySelector('img');
        const submit=old?box.querySelector('button'):form.querySelector('[type=submit]');
        if(!old)submit.disabled=true;
        input.onchange=async()=>{
          const file=input.files[0];
          imageBase64='';img.hidden=true;submit.disabled=true;
          const alert=box.querySelector('[role=alert]');
          alert.textContent='';
          if(!file)return;
          input.disabled=true;
          try{
            if(!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size>5242880)throw Error('เลือกไฟล์ภาพที่รองรับไม่เกิน 5 MB');
            const {prepareImage}=await import(base+'/src/xmas/studio.js');
            const resized=await prepareImage(file,'avatar');
            const bitmap=await createImageBitmap(resized);
            const valid=Math.min(bitmap.width,bitmap.height)>=16 && bitmap.width*bitmap.height<=4000000;
            bitmap.close();
            if(!valid)throw Error('ภาพต้องมีขนาดอย่างน้อย 16 × 16 px และไม่เกิน 4 ล้านพิกเซลหลังย่อ');
            imageBase64=await new Promise((resolve,reject)=>{
              const reader=new FileReader();
              reader.onload=()=>resolve(reader.result);
              reader.onerror=()=>reject(Error('อ่านไฟล์ไม่ได้'));
              reader.readAsDataURL(resized);
            });
            img.src=imageBase64;img.hidden=false;submit.disabled=false;
            const name=form.elements.namedItem('name');
            if(!old && !name.value.trim())name.value=file.name.replace(/\.[^.]+$/,'').slice(0,60);
          }catch(error){alert.textContent=error.message;input.value='';}
          finally{input.disabled=false;}
        };
        if(old)submit.onclick=()=>{
          if(changed){box.querySelector('[role=alert]').textContent='บันทึกชื่อและลำดับก่อนเปลี่ยนรูป';return;}
          if(imageBase64)save('/settings/avatar',{id:old.id,imageBase64},'POST','บันทึกรูปใหม่สำหรับรอบนี้? คำอวยพรเดิมจะเก็บภาพที่เคยเลือกไว้');
        };
      }
      form.scrollIntoView({block:'nearest'});
    }
    find('#x-new').onclick=()=>edit();
    find('tbody').onclick=e=>{
      const {edit:index,removeAvatar}=e.target.dataset;
      if(index!==undefined)return edit(Number(index));
      if(!avatar || removeAvatar===undefined)return;
      const item=records[Number(removeAvatar)];
      if(changed && !confirm('หากลบสำเร็จ การแก้ไขที่ยังไม่ได้บันทึกจะหายไป ดำเนินการต่อหรือไม่?'))return;
      const count=data.usage?.[item.id]||0;
      return save('/settings/avatar/remove',{id:item.id,confirmCount:count},'POST',
        'ลบ Avatar “'+item.name+'” ออกจากตัวเลือกในรอบ '+f.id.slice(-4)+' หรือไม่? คำอวยพร '+count+' รายการจะใช้ Aconnii มาตรฐานแทน กู้คืนได้จากถังขยะ');
    };
  };
})();
