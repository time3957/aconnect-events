window.xWishes = async function ({ root, tab, get, save, esc, signal, base, eventLabel, season }) {
  const report = tab === 'export', photos = tab === 'photos';
  const field = (label, name, type = 'search') =>
    `<label>${label}<input type="${type}" name="${name}" maxlength="80"></label>`;
  const select = (label, name, options) =>
    `<label>${label}<select name="${name}">${options.map(([value, text]) =>
      `<option value="${value}">${text}</option>`).join('')}</select></label>`;
  const activities = [['', 'ทุกกิจกรรม'], ['ORNAMENT', 'ORNAMENT'], ['FIREWORK', 'FIREWORK']];
  const statuses = [['', 'ทุกสถานะ'], [report ? 'APPROVED' : 'VISIBLE', report ? 'อนุมัติแล้ว' : 'แสดงสาธารณะ'],
    ['HIDDEN', 'ซ่อน'], ['DELETED', 'ลบแล้ว'], ['PENDING', 'รอตรวจสอบ']];
  root.innerHTML = `<form id="x-filter" class="x-card x-form">
    ${report ? select('เทศกาล', 'managementEventId', [['xmas-2027', esc(eventLabel)]]) : ''}
    ${select('กิจกรรม', 'type', activities)}
    ${photos ? select('สถานะภาพ', 'avatarModerationStatus',
      [['PENDING', 'รอตรวจสอบ'], ['APPROVED', 'อนุมัติแล้ว'], ['REJECTED', 'ปฏิเสธแล้ว']]) : select('สถานะคำอวยพร', 'moderation', statuses)}
    ${field('ตั้งแต่วันที่ (ไทย)', 'from', 'date')}${field('ถึงวันที่ (ไทย)', 'to', 'date')}
    ${field('Employee ID', 'employeeId')}${field('ชื่อเล่น', 'nickname')}
    ${report ? select('ข้อมูลรหัสพนักงาน','hasEmployeeId',[['','ทุกรายการ'],['true','เฉพาะที่มีรหัสพนักงาน']]) : field('My Wish Code', 'code') + field('ค้นหาข้อความ ชื่อ หรือรหัส', 'q') +
      select('รายงาน', 'reported', [['', 'ทั้งหมด'], ['true', 'มีผู้รายงาน']])}
    <div><button class="x-btn x-primary" type="submit">ค้นหา</button>
    <button class="x-btn" type="reset">ล้างตัวกรอง</button></div>
  </form><section class="x-card" id="x-results" aria-live="polite"></section>
  <section class="x-card" id="x-detail" hidden tabindex="-1"></section>`;
  const form = root.querySelector('#x-filter'), results = root.querySelector('#x-results'), detail = root.querySelector('#x-detail');
  const text = value => esc(String(value ?? '—'));
  const time = value => value ? new Date(value).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }) : '—';
  const button = (action, label, disabled = false) =>
    `<button type="button" class="x-btn" data-x-action="${action}" ${disabled ? 'disabled' : ''}>${label}</button>`;
  const actions = {
    hide: [{ moderationStatus: 'HIDDEN' }, 'ซ่อนคำอวยพรจากหน้าสาธารณะ โดยไม่คืนโควตา'],
    unhide: [{ moderationStatus: 'APPROVED' }, 'อนุมัติคำอวยพรให้แสดงตามสิทธิ์ความเป็นส่วนตัว'],
    delete: [{ moderationStatus: 'DELETED' }, 'ลบคำอวยพรและรูปที่แนบ โดยไม่คืนโควตา'],
    approve: [{ avatarModerationStatus: 'APPROVED' }, 'อนุมัติรูปให้แสดงตามสิทธิ์ความเป็นส่วนตัว'],
    reject: [{ avatarModerationStatus: 'REJECTED' }, 'ปฏิเสธรูป ใช้ Avatar เริ่มต้น และเก็บข้อความอวยพรไว้'],
    resolve: [{ dismissReports: true }, 'ปิดรายงานที่เปิดอยู่ทั้งหมดของคำอวยพรนี้'],
  };
  function showDetail(row) {
    const photo = row.avatarConsent && row.adminAvatarPreviewUrl;
    const current = row.moderationStatus;
    const avatar = window.LKArtwork?.DEFAULT_AVATAR_META?.[row.defaultAvatarId];
    const fields = [['Employee ID', row.employeeId], ['ชื่อเล่น', row.rawNickname ?? row.nickname], ['กิจกรรม', row.type],
      ['Template', row.templateId], ['คำอวยพร', row.wishText], ['ความเป็นส่วนตัว', row.visibility],
      ['สถานะคำอวยพร', current], ['My Wish Code', row.lookupCode], ['เวลาไทย', time(row.createdAt)],
      ['Avatar เริ่มต้น', window.xAdmin.avatarIcon(row.defaultAvatarId) + ' ' + (avatar?.label || row.defaultAvatarId)], ['สถานะรูป', row.avatarModerationStatus], ['รายงานที่เปิดอยู่', row.reportCount]];
    detail.innerHTML = `<h3>รายละเอียดคำอวยพร</h3>
      ${fields.map(([name, value]) => `<p><strong>${name}</strong> ${text(value)}</p>`).join('')}
      ${row.reportCount > 5 ? '<p>แสดง 5 เหตุผลล่าสุด</p>' : ''}
      ${(row.reportReasons || []).map(reason => `<p>เหตุผลที่รายงาน · ${text(reason)}</p>`).join('')}
      ${photo ? `<p>ภาพตัวอย่างสำหรับผู้ดูแล</p><img width="256" height="256" src="${esc(base + photo + (season?'&season='+encodeURIComponent(season):''))}" alt="รูปสำหรับผู้ดูแลตรวจสอบ">` : ''}
      <div>${current === 'DELETED' ? '' : photos ?
        (photo ? button('approve', 'อนุมัติรูป', row.avatarModerationStatus === 'APPROVED') +
          button('reject', 'ปฏิเสธรูป', row.avatarModerationStatus === 'REJECTED') : '') :
        (current === 'APPROVED' ? button('hide', 'ซ่อน') : button('unhide', current === 'PENDING' ? 'อนุมัติ' : 'เลิกซ่อน')) +
          button('delete', 'ลบ') + (row.reportCount ? button('resolve', 'ปิดรายงาน') : '')}
      ${button('close', 'ปิดรายละเอียด')}</div>`;
    detail.hidden = false;
    detail.focus({preventScroll:true});
    detail.scrollIntoView({block:'start'});
    detail.onclick = event => {
      const action = event.target.closest('button')?.dataset.xAction;
      if (action === 'close') { detail.hidden = true; detail.replaceChildren(); return; }
      if (!Object.hasOwn(actions, action)) return;
      const [patch, message] = actions[action];
      save('/releases/' + encodeURIComponent(row.id), { type: row.type, ...patch }, 'PATCH', message + ' ใช่หรือไม่?');
    };
  }

  let sequence = 0;
  async function load(page = 1, query = new URLSearchParams(new FormData(form))) {
    if(season)query.set('season',season);
    const ticket = ++sequence;
    detail.hidden = true;
    detail.replaceChildren();
    detail.onclick = results.onclick = null;
    results.textContent = 'กำลังโหลด…';
    if (query.get('from') && query.get('to') && query.get('from') > query.get('to')) {
      results.textContent = 'วันเริ่มต้นต้องไม่เกินวันสิ้นสุด';
      return;
    }
    if (!report && !query.has('include')) {
      query.set('include', 'details');
      query.set('status', query.get('moderation') || '');
      query.delete('moderation');
    }
    try {
      const data = await get((report ? '/participation/submissions?' : '/releases?') + query + '&page=' + page + '&pageSize=25');
      if (signal.aborted || ticket !== sequence) return;
      const rows = report ? data.submissions : data.releases;
      if (report) {
        const supported=typeof data.filters.hasEmployeeId==='boolean';
        form.elements.hasEmployeeId.disabled=!supported;
        if(query.get('hasEmployeeId')==='true' && !data.filters.hasEmployeeId) throw Error('Backend ยังไม่รองรับตัวกรองนี้');
        for (const key of ['from', 'to']) {
          form.elements[key].value = data.filters[key];
          query.set(key, data.filters[key]);
        }
      }
      const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
      results.innerHTML = `<p>${data.total} รายการ · หน้า ${page} / ${pages}</p>
        ${report ? `<a class="x-btn x-primary" id="x-csv" href="${esc(base + '/api/admin/participation/export/submissions.csv?' + query)}">ดาวน์โหลด CSV ตามผลค้นหา</a>` : ''}
        ${rows.length ? `<div class="x-scroll"><table><thead><tr>
          ${report ? '' : '<th>ตรวจสอบ</th>'}<th>Employee ID</th><th>ชื่อเล่น</th><th>กิจกรรม</th><th>Template</th>
          <th>คำอวยพร</th><th>สถานะ</th><th>เวลาไทย</th></tr></thead><tbody>
          ${rows.map((row, index) => `<tr data-index="${index}">
            ${report ? '' : '<td>' + button('detail', photos ? 'ดูรูปและคำอวยพร' : 'รายละเอียด') + '</td>'}
            <td>${text(row.employeeId)}</td><td>${text(row.rawNickname ?? row.nickname)}</td>
            <td>${text(row.type)}</td><td>${text(row.templateName || row.templateId)}</td>
            <td>${text(row.wishText)}</td><td>${text(photos ? row.avatarModerationStatus : row.moderationStatus)}</td>
            <td>${text(time(row.createdAt))}</td></tr>`).join('')}
        </tbody></table></div>` : '<p>ไม่พบรายการตามตัวกรอง</p>'}
        ${button('prev', 'ก่อนหน้า', page <= 1)} ${button('next', 'ถัดไป', page >= pages)}`;
      results.onclick = event => {
        const action = event.target.closest('button')?.dataset.xAction;
        if (action === 'detail') showDetail(rows[event.target.closest('tr').dataset.index]);
        if (action === 'next' || action === 'prev') load(page + (action === 'next' ? 1 : -1), new URLSearchParams(query));
      };
    } catch (error) {
      if (!signal.aborted && ticket === sequence) results.textContent = error.message || 'โหลดไม่สำเร็จ กรุณากดค้นหาอีกครั้ง';
    }
  }
  form.onsubmit = event => { event.preventDefault(); load(); };
  form.onreset = () => queueMicrotask(() => { if (!signal.aborted) load(); });
  await load();
};
