import { fallbackImage, avatarUrl, decorationUrl, setAvatarCatalog } from './souvenir.js';

// Match the centered cover preview and the server's largest avatar variant.
async function avatarBlob(url) {
  const image = new Image();
  image.src = url;
  try { await image.decode(); }
  catch { throw Error('อ่านรูปไม่ได้ กรุณาเลือกรูปใหม่'); }
  const w = image.naturalWidth, h = image.naturalHeight;
  const side = Math.min(w,h);
  if (side < 16) throw Error('กรุณาเลือกรูปขนาดอย่างน้อย 16 × 16 พิกเซล');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(side,256);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image,(w-side)/2,(h-side)/2,side,side,0,0,canvas.width,canvas.height);
  const blob = await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.92));
  if (!blob) throw Error('ย่อรูปไม่สำเร็จ กรุณาเลือกรูปใหม่');
  return blob;
}

const privacy = {
  PUBLIC:'สาธารณะ • แสดงชื่อและรูปที่อนุมัติแล้ว',
  AVATAR_ONLY:'แสดงชื่อและอวตารสำเร็จรูป',
  ANONYMOUS:'ไม่เปิดเผยชื่อและรูปจริง',
  PRIVATE:'เฉพาะฉัน',
};

export function openCreator({type="ORNAMENT",guestPolicy=true,onQuota,dialog,festival,templates,api,signal,onSuccess,base,notice,accessGranted}) {
  const fire = type === 'FIREWORK';
  const verb = fire ? 'ยิงพลุ' : 'แขวนคำอวยพร';
  const settings = festival.settings;
  const items = templates.filter(t => t.type === type && t.isActive !== false);
  const presets = settings.presetWishes.filter(p => p.type === type);
  if (festival.status !== 'OPEN' || !settings.activities[type].enabled || !items.length ||
      !settings.avatars.length || (!settings.allowCustomWish && !presets.length)) {
    return notice('ขณะนี้ยังไม่เปิดให้'+verb);
  }
  setAvatarCatalog([...settings.avatars,...(settings.retainedAvatars||[])]);
  dialog.innerHTML = `<form class="wc" autocomplete="off">
    <header><h2>${verb}</h2><button type="button" aria-label="ปิด">×</button></header>
    <fieldset>
      <h3>1 · เลือก${fire?"รูปแบบพลุ":"เครื่องประดับ"}</h3><div class="wc-options"></div>
      <h3>2 · เลือกอวตาร</h3><div class="wc-faces"></div>
      <div class="wc-upload">
        <label for="wc-photo">หรือใช้รูปของคุณ · JPG, PNG, WebP ไม่เกิน 5 MB</label>
        <small id="wc-photo-note">เมื่อส่งพร้อมรูป คุณยืนยันว่ามีสิทธิ์ใช้รูปและยินยอมให้อัปโหลดและแสดงตามความเป็นส่วนตัวที่เลือก</small>
        <input id="wc-photo" type="file" name="photo" accept="image/png,image/jpeg,image/webp" aria-describedby="wc-photo-note">
        <button type="button" class="wc-remove-photo" hidden>เอารูปออก</button>
      </div>
      <h3>3 · ข้อมูลผู้ส่ง</h3>
      <div class="wc-pair"><label>ชื่อที่แสดง<input name="nickname" maxlength="30"></label>
        <label>รหัสพนักงาน (ไม่บังคับ ใช้สำหรับจับรางวัลเท่านั้น)<input name="employeeId" maxlength="50"></label></div>
      <label>รหัสกิจกรรม<input name="eventCode" type="password" maxlength="80"></label>
      <h3>4 · เขียนคำอวยพร</h3>
      <select name="preset" aria-label="คำอวยพรสำเร็จรูป"></select>
      <textarea name="wishText" aria-label="คำอวยพร" rows="3" maxlength="200" placeholder="ขอให้ปีใหม่นี้…"></textarea>
      <label>5 · ใครเห็นคำอวยพรนี้ได้บ้าง<select name="visibility"></select></label>
      <section aria-label="ตัวอย่างคำอวยพร"><img alt="" class="wc-item"><img alt="" class="wc-face"><strong></strong><p></p></section>
    </fieldset>
    <footer><div role="alert"></div><button type="submit">ยืนยัน${verb}</button></footer>
  </form>`;
  const form = dialog.querySelector('form');
  const find = selector => form.querySelector(selector);
  const f = form.elements;
  const submit = find('[type=submit]');
  const errorBox = find('[role=alert]');
  let busy = false, preview, uploaded;
  const key = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  const cleanup = () => {
    if (preview) URL.revokeObjectURL(preview);
    signal?.removeEventListener('abort',cleanup);
    dialog.removeEventListener('cancel',cancel);
    dialog.removeEventListener('close',cleanup);
  };
  function cancel(e) { if (busy) e.preventDefault(); }
  dialog.addEventListener('cancel',cancel);
  dialog.addEventListener('close',cleanup);
  signal?.addEventListener('abort',cleanup,{once:true});
  find('header button').onclick = () => { if (!busy) dialog.close(); };
  function options(container,name,rows,source) {
    rows.forEach((row,i) => {
      const label = document.createElement('label');
      label.innerHTML = '<input type="radio"><span><img></span>';
      const radio = label.firstChild;
      radio.name = name;
      radio.value = row.id;
      radio.checked = !i;
      const img = label.querySelector('img');
      if (fire && name==='templateId') {
        img.parentElement.textContent=row.name;
      } else {
        img.onerror=()=>fallbackImage(img,name==='templateId');
        img.src = source(row.id);
        img.alt = row.name;
      }
      label.title = row.name;
      find(container).append(label);
      if (name === 'defaultAvatarId') radio.onclick = () => {
        f.photo.value = '';
        updatePhoto();
      };
    });
  }
  options('.wc-options','templateId',items,decorationUrl);
  options('.wc-faces','defaultAvatarId',settings.avatars,id => avatarUrl({defaultAvatarId:id},base));
  find('.wc-upload').hidden = !settings.allowPhotoUpload;
  if (!guestPolicy && settings.requireEmployeeId) {
    f.employeeId.parentElement.firstChild.textContent='รหัสพนักงาน (ระบบเดิมกำลังอัปเดต)';
  }
  f.nickname.required = settings.requireNickname;
  f.eventCode.required = settings.requireEventCode && !accessGranted;
  f.eventCode.parentElement.hidden = !f.eventCode.required;
  if (settings.allowCustomWish) {
    const prompt = new Option('เลือกคำอวยพรสำเร็จรูป (แก้ไขได้)', '', true, true);
    prompt.disabled = true;
    f.preset.add(prompt);
  }
  presets.forEach(p => f.preset.add(new Option(p.wishText,p.id)));
  f.preset.hidden = !presets.length;
  f.wishText.required = settings.allowCustomWish;
  f.wishText.readOnly = !settings.allowCustomWish;
  const selectedWish = () => presets.find(p => p.id === f.preset.value)?.wishText;
  f.wishText.value = selectedWish() || '';
  f.preset.onchange = () => {
    f.wishText.value = selectedWish() || '';
    render();
  };
  f.wishText.oninput = () => {
    if (settings.allowCustomWish && f.preset.value) f.preset.value = '';
  };
  settings.allowedVisibilities.forEach(v => f.visibility.add(new Option(privacy[v],v)));
  function updatePhoto() {
    if (preview) URL.revokeObjectURL(preview);
    uploaded = null;
    const file = f.photo.files[0];
    const valid = settings.allowPhotoUpload && file && ['image/jpeg','image/png','image/webp'].includes(file.type) && file.size <= 5*1024*1024;
    preview = valid ? URL.createObjectURL(file) : null;
    f.photo.setCustomValidity(file && !valid ? 'เลือก JPG, PNG หรือ WebP ไม่เกิน 5 MB' : '');
    find('.wc-remove-photo').hidden = !file;
    render();
  }
  f.photo.onchange = updatePhoto;
  find('.wc-remove-photo').onclick = () => {
    f.photo.value = '';
    updatePhoto();
    f.photo.focus();
  };
  find('.wc-item').onerror=e=>fallbackImage(e.target,true);
  find('.wc-face').onerror=e=>fallbackImage(e.target);
  function render() {
    if(fire) find('.wc-item').hidden=true;
    else find('.wc-item').src = decorationUrl(f.templateId.value);
    find('.wc-face').src = (f.visibility.value === 'PUBLIC' && preview) ||
      avatarUrl({defaultAvatarId:f.defaultAvatarId.value},base);
    find('strong').textContent = f.visibility.value === 'ANONYMOUS' ? 'ไม่ประสงค์ออกนาม' : f.nickname.value.trim() || 'ผู้ร่วมเทศกาล';
    find('section p').textContent = f.wishText.value.trim() || 'ตัวอย่างคำอวยพร';
  }
  form.oninput = render;
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy || !form.reportValidity()) return;
    const employeeId = f.employeeId.value.trim();
    const nickname = f.nickname.value.trim();
    if (employeeId && !/^[a-zA-Z0-9]+(?:[-_/ ]+[a-zA-Z0-9]+)*$/.test(employeeId)) {
      errorBox.textContent = 'ตรวจสอบรหัสพนักงาน ใช้ตัวอักษรภาษาอังกฤษหรือตัวเลข';
      return;
    }
    const wishText = f.wishText.value.trim();
    if ((!nickname && settings.requireNickname) || !wishText) {
      errorBox.textContent = 'กรุณากรอกชื่อและคำอวยพร';
      return;
    }
    busy = true;
    errorBox.textContent = '';
    submit.textContent = 'กำลังส่ง…';
    find('fieldset').disabled = submit.disabled = true;
    let release;
    try {
      if (f.eventCode.required) {
        const auth = await api('/festival/verify-code',{method:'POST',jsonBody:{eventCode:f.eventCode.value}});
        if (!auth.accessGranted) throw new Error('รหัสกิจกรรมไม่ถูกต้อง');
        f.eventCode.required = false;
        f.eventCode.parentElement.hidden = true;
        f.eventCode.value = '';
      }
      if (preview && !uploaded) {
        submit.textContent = 'กำลังเตรียมรูป…';
        const file = await avatarBlob(preview);
        if (signal?.aborted || !dialog.open) return;
        submit.textContent = 'กำลังส่ง…';
        const result = await api('/uploads/avatar',{method:'POST',body:file,headers:{'Content-Type':file.type}});
        uploaded = result.avatarAsset?.id;
        if (!uploaded) throw new Error('อัปโหลดรูปไม่สำเร็จ');
      }
      const result = await api('/releases',{method:'POST',jsonBody:{
        type,templateId:f.templateId.value,defaultAvatarId:f.defaultAvatarId.value,
        nickname,employeeId:employeeId || null,visibility:f.visibility.value,idempotencyKey:key,
        ...(uploaded && {avatarAssetId:uploaded,avatarConsent:true}),
        ...(f.preset.value && selectedWish() === wishText ? {presetWishId:f.preset.value} : {wishText}),
      }});
      if (!result.ok || !result.release?.id) throw new Error('ยังไม่ได้รับการยืนยัน กรุณาลองอีกครั้ง');
      release = result.release;
    } catch(error) {
      errorBox.textContent = error.message || 'ส่งไม่สำเร็จ กรุณาลองอีกครั้ง';
      if (error.payload?.code==='RELEASE_QUOTA_EXCEEDED') {
        await onQuota?.();
        busy=false;
        return;
      }
      busy = false;
      find('fieldset').disabled = submit.disabled = false;
      submit.textContent = 'ยืนยัน'+verb;
      return;
    }
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && form.animate) {
      await form.animate([{opacity:1},{opacity:0,transform:'translateY(12px)'}],160).finished.catch(()=>{});
    }
    if (signal?.aborted || !dialog.contains(form)) return;
    dialog.close();
    await onSuccess(release);
  };
  render();
  dialog.showModal();
  dialog.scrollTop = 0;
}
