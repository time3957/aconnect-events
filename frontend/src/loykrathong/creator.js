export function createCreator({
  AppState, Artwork, apiRequest, escapeHtml, getGeneration, renderStatsEverywhere,
  showLookupModal, showToast, switchView, syncFestivalHeader, templateDisplayName,
  activateMyReleasePriorityInLive, on,
}) {
  function showReleaseQuotaModal(type) {
    const guestSession = AppState.guestSession || {};
    const krathong = type === 'KRATHONG';
    const label = krathong ? 'กระทง' : 'โคมลอย';
    const count = krathong ? guestSession.myKrathongCount : guestSession.myLanternCount;
    const max = Number(AppState.festival?.settings?.maxReleasesPerTypePerGuest) || 1;
    const summary = document.getElementById('release-quota-summary');
    if (summary) summary.textContent = `Browser Profile นี้ปล่อย${label}แล้ว ${Number(count) || 0}/${max} รายการ`;
    document.getElementById('modal-release-quota')?.classList.remove('hidden');
  }

  async function openCreatorForType(type) {
    let festivalState;
    try {
      festivalState = await apiRequest('/api/festival');
    } catch (err) {
      showToast(err.message || 'ตรวจสอบสิทธิ์การปล่อยไม่สำเร็จ', 'error');
      return;
    }
    if (festivalState.festival) AppState.festival = festivalState.festival;
    AppState.accessGranted = Boolean(festivalState.accessGranted);
    if (festivalState.guestSession) AppState.guestSession = festivalState.guestSession;
    syncFestivalHeader();
    renderStatsEverywhere(festivalState.stats);

    if (AppState.festival && AppState.festival.status !== 'OPEN') {
      showToast('ขณะนี้กิจกรรมปิดรับการปล่อยกระทงและโคมชั่วคราว แต่ยังเข้าชมเทศกาลได้', 'error');
      return;
    }
    if (AppState.festival && AppState.festival.settings.requireEventCode && !AppState.accessGranted) {
      const modal = document.getElementById('modal-event-code');
      if (modal) modal.classList.remove('hidden');
      AppState.creator.type = type;
      return;
    }
    const canRelease = type === 'KRATHONG'
      ? AppState.guestSession.canReleaseKrathong
      : AppState.guestSession.canReleaseLantern;
    if (!canRelease) {
      showReleaseQuotaModal(type);
      return;
    }
    document.getElementById('creator-preview-panel')?.classList.remove('is-editing');
    AppState.creator.type = type;
    const firstTpl = AppState.templates.find((t) => t.type === type && t.isActive);
    if (firstTpl) {
      AppState.creator.templateId = firstTpl.id;
      applyDefaultCustomizationForTemplate(firstTpl);
    }
    switchView('creator');
  }

  function applyDefaultCustomizationForTemplate(tpl) {
    if (!tpl) return;
    const opts = tpl.customizationOptions || {};
    if (tpl.type === 'KRATHONG') {
      AppState.creator.customization.flowerColor = (opts.flowerColors && opts.flowerColors[0]) || '#fbbf24';
      AppState.creator.customization.ornamentType =
        tpl.id === 'krathong_company_mascot'
          ? 'mascot_topper'
          : (opts.ornamentTypes || []).find((ornament) => ornament !== 'mascot_topper') || 'marigold_garland';
      AppState.creator.customization.candleColor = (opts.candleColors && opts.candleColors[0]) || '#fb923c';
    } else {
      AppState.creator.customization.shape = (opts.shapes && opts.shapes[0]) || (tpl.asset && tpl.asset.shape) || 'cylinder_tall';
      AppState.creator.customization.bodyColor = (opts.bodyColors && opts.bodyColors[0]) || (tpl.asset && tpl.asset.defaultBodyColor) || '#f59e0b';
      AppState.creator.customization.innerLightColor =
        (opts.innerLightColors && opts.innerLightColors[0]) || (tpl.asset && tpl.asset.defaultLightColor) || '#fef08a';
      AppState.creator.customization.pattern =
        tpl.id === 'lantern_company_mascot'
          ? 'company_mascot'
          : (opts.patterns || []).find((pattern) => pattern !== 'company_mascot') || 'lanna_floral';
    }
  }

  // ==================== CREATOR STUDIO UI (F02, F03, F04, F05) ====================
  function renderCreatorUI() {
    const type = AppState.creator.type;
    const employeeIdInput = document.getElementById('input-employee-id');
    if (employeeIdInput && employeeIdInput.value !== AppState.creator.employeeId) {
      employeeIdInput.value = AppState.creator.employeeId;
    }
    const heading = document.getElementById('creator-heading');
    const tabK = document.getElementById('btn-tab-krathong');
    const tabL = document.getElementById('btn-tab-lantern');

    if (heading) {
      heading.textContent =
        type === 'KRATHONG' ? '🪷 สร้างและตกแต่งกระทงของคุณ' : '🏮 สร้างและตกแต่งโคมลอยของคุณ';
    }
    if (tabK && tabL) {
      if (type === 'KRATHONG') {
        tabK.className = 'px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold bg-amber-400 text-slate-950 transition';
        tabL.className = 'px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold text-slate-200 hover:text-amber-300 transition';
      } else {
        tabL.className = 'px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold bg-pink-400 text-slate-950 transition';
        tabK.className = 'px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold text-slate-200 hover:text-amber-300 transition';
      }
    }

    // 1. Render Template Grid
    const tplGrid = document.getElementById('creator-templates-grid');
    const filteredTemplates = AppState.templates.filter((t) => t.type === type && t.isActive);
    if (tplGrid) {
      tplGrid.innerHTML = '';
      filteredTemplates.forEach((tpl) => {
        const selected = tpl.id === AppState.creator.templateId;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `festival-card p-3.5 text-left flex flex-col justify-between gap-1 ${selected ? 'selected' : ''}`;
        btn.innerHTML = `
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-sm text-amber-300">${escapeHtml(templateDisplayName(tpl))}</span>
            <span class="text-xs px-2 py-0.5 rounded-full ${selected ? 'bg-amber-400 text-slate-950 font-bold' : 'bg-white/10 text-slate-300'}">${selected ? 'เลือกอยู่' : 'เลือก'}</span>
          </div>
          <p class="text-xs text-slate-300 leading-relaxed">${escapeHtml(tpl.description || '')}</p>
        `;
        btn.addEventListener('click', () => {
          AppState.creator.templateId = tpl.id;
          applyDefaultCustomizationForTemplate(tpl);
          renderCreatorUI();
        });
        tplGrid.appendChild(btn);
      });
    }

    // 2. Render Customization Controls
    const currentTpl = AppState.templates.find((t) => t.id === AppState.creator.templateId) || filteredTemplates[0];
    const customBox = document.getElementById('creator-custom-options');
    if (customBox && currentTpl) {
      customBox.innerHTML = '';
      const opts = currentTpl.customizationOptions || {};
      const c = AppState.creator.customization;

      if (type === 'KRATHONG') {
        // Flower colors
        customBox.appendChild(
          buildColorSwatchSection('สีดอกไม้ประดับ (Flower Color)', opts.flowerColors || ['#fbbf24', '#f472b6', '#ffffff'], c.flowerColor, (val) => {
            c.flowerColor = val;
            renderCreatorUI();
          })
        );
        // Ornament style
        customBox.appendChild(
          buildChipSelectorSection(
            'ของตกแต่งมงคล (Ornament)',
            Object.entries(Artwork.ORNAMENT_LABELS).map(([value, label]) => ({ value, label })),
            c.ornamentType,
            (val) => {
              c.ornamentType = val;
              renderCreatorUI();
            }
          )
        );
        // Candle glow color
        customBox.appendChild(
          buildColorSwatchSection('สีแสงเทียนอธิษฐาน (Candle Glow)', opts.candleColors || ['#fb923c', '#fde047'], c.candleColor, (val) => {
            c.candleColor = val;
            renderCreatorUI();
          })
        );
      } else {
        // Lantern shapes
        customBox.appendChild(
          buildChipSelectorSection(
            'รูปทรงโคมลอย (Lantern Shape)',
            (opts.shapes || ['cylinder_tall', 'balloon_round']).map((k) => ({
              value: k,
              label: Artwork.LANTERN_SHAPES[k] || k,
            })),
            c.shape,
            (val) => {
              c.shape = val;
              renderCreatorUI();
            }
          )
        );
        // Body color
        customBox.appendChild(
          buildColorSwatchSection('สีกระดาษโคม (Lantern Color)', opts.bodyColors || ['#f59e0b', '#ec4899'], c.bodyColor, (val) => {
            c.bodyColor = val;
            renderCreatorUI();
          })
        );
        // Inner light color
        customBox.appendChild(
          buildColorSwatchSection('สีแสงไฟภายในโคม (Inner Light)', opts.innerLightColors || ['#fef08a', '#fb923c'], c.innerLightColor, (val) => {
            c.innerLightColor = val;
            renderCreatorUI();
          })
        );
        // Pattern
        customBox.appendChild(
          buildChipSelectorSection(
            'ลวดลายมงคลบนโคม (Pattern)',
            (opts.patterns || ['lanna_floral', 'thai_kanok']).map((k) => ({
              value: k,
              label: Artwork.LANTERN_PATTERNS[k] || k,
            })),
            c.pattern,
            (val) => {
              c.pattern = val;
              renderCreatorUI();
            }
          )
        );
      }
    }

    // 3. Render Default Avatar Grid
    const avGrid = document.getElementById('default-avatar-grid');
    if (avGrid) {
      avGrid.innerHTML = '';
      for (const [avId, meta] of Object.entries(Artwork.DEFAULT_AVATAR_META)) {
        const selected = AppState.creator.defaultAvatarId === avId;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `p-2 rounded-xl border text-center flex flex-col items-center gap-1 transition ${
          selected ? 'border-amber-400 bg-amber-400/20' : 'border-white/10 bg-slate-900/70 hover:border-white/30'
        }`;
        const mascotEl = document.getElementById('festival-mascot-asset');
        const iconMarkup = meta.isMascotImage && mascotEl && mascotEl.src
          ? `<img src="${mascotEl.src}" alt="${escapeHtml(meta.label)}" class="w-7 h-7 rounded-full object-contain bg-white/90 p-0.5" />`
          : `<span class="text-xl">${meta.icon}</span>`;
        btn.innerHTML = `
          ${iconMarkup}
          <span class="text-[11px] text-slate-200">${meta.label}</span>
        `;
        btn.addEventListener('click', () => {
          AppState.creator.defaultAvatarId = avId;
          renderCreatorUI();
        });
        avGrid.appendChild(btn);
      }
    }

    updateCreatorSummaryCard();
  }

  function buildColorSwatchSection(title, colors, currentVal, onSelect) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `<div class="text-xs text-slate-300 mb-2">${escapeHtml(title)}</div>`;
    const row = document.createElement('div');
    row.className = 'flex flex-wrap items-center gap-2.5';
    colors.forEach((hex) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `swatch-btn ${currentVal === hex ? 'active' : ''}`;
      btn.style.backgroundColor = hex;
      btn.title = hex;
      btn.addEventListener('click', () => onSelect(hex));
      row.appendChild(btn);
    });
    wrap.appendChild(row);
    return wrap;
  }

  function buildChipSelectorSection(title, items, currentVal, onSelect) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `<div class="text-xs text-slate-300 mb-2">${escapeHtml(title)}</div>`;
    const row = document.createElement('div');
    row.className = 'flex flex-wrap gap-2';
    items.forEach((item) => {
      const active = currentVal === item.value;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `px-3 py-1.5 rounded-full text-xs font-medium border transition ${
        active
          ? 'bg-amber-400 text-slate-950 border-amber-300 font-bold'
          : 'bg-slate-900/80 text-slate-200 border-white/15 hover:border-amber-400/50'
      }`;
      btn.textContent = item.label;
      btn.addEventListener('click', () => onSelect(item.value));
      row.appendChild(btn);
    });
    wrap.appendChild(row);
    return wrap;
  }

  function updateCreatorSummaryCard() {
    const c = AppState.creator;
    const tpl = AppState.templates.find((t) => t.id === c.templateId);
    const nickEl = document.getElementById('preview-nickname-display');
    const wishEl = document.getElementById('preview-wish-display');
    const tplEl = document.getElementById('preview-template-label');
    const privEl = document.getElementById('preview-privacy-badge');
    const avEl = document.getElementById('preview-avatar-circle');
    const charEl = document.getElementById('wish-char-count');

    const cleanNick = (c.nickname || '').trim() || 'ผู้ร่วมเทศกาล';
    if (nickEl) {
      nickEl.textContent = c.visibility === 'ANONYMOUS' ? 'ผู้ร่วมเทศกาล (ไม่ระบุตัวตน)' : cleanNick;
    }
    if (wishEl) {
      wishEl.textContent = c.wishText || 'ตัวอย่างคำอธิษฐานจะแสดงที่นี่';
      wishEl.classList.toggle('creator-preview-placeholder', !c.wishText);
    }
    if (tplEl && tpl) tplEl.textContent = templateDisplayName(tpl);
    if (charEl) charEl.textContent = `${Array.from(c.wishText || '').length} / 200 ตัวอักษร`;

    const privMap = {
      PUBLIC: 'Public (สาธารณะ)',
      AVATAR_ONLY: 'Avatar Only (ไม่แสดงรูปจริง)',
      ANONYMOUS: 'Anonymous (ไม่ระบุตัวตน)',
      PRIVATE: 'Private (เห็นเฉพาะฉัน)',
    };
    if (privEl) privEl.textContent = privMap[c.visibility] || c.visibility;

    if (avEl) {
      if (c.uploadedAvatarDataUrl && c.avatarConsent && c.visibility === 'PUBLIC') {
        avEl.innerHTML = `<img src="${c.uploadedAvatarDataUrl}" alt="Avatar" class="w-full h-full object-cover" />`;
      } else {
        const meta = Artwork.DEFAULT_AVATAR_META[c.defaultAvatarId] || Artwork.DEFAULT_AVATAR_META.avatar_lotus;
        const mascotEl = document.getElementById('festival-mascot-asset');
        avEl.style.backgroundColor = meta.bg;
        if (meta.isMascotImage && mascotEl && mascotEl.src) {
          avEl.innerHTML = `<img src="${mascotEl.src}" alt="${escapeHtml(meta.label)}" class="w-full h-full object-contain bg-white/95 p-0.5" />`;
        } else {
          avEl.innerHTML = `<span>${meta.icon}</span>`;
        }
      }
    }
  }

  // ==================== AVATAR 1:1 CROPPER & UPLOAD (F04) ====================
  function renderAvatarCropCanvas() {
    const canvas = document.getElementById('avatar-crop-canvas');
    const img = AppState.creator.rawUploadImageElement;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const zoom = Math.max(1, Math.min(3, Number(AppState.creator.cropZoom) || 1));
    const ox = Math.max(-1, Math.min(1, Number(AppState.creator.cropX) || 0));
    const oy = Math.max(-1, Math.min(1, Number(AppState.creator.cropY) || 0));

    const baseSide = Math.min(w, h);
    const cropSide = Math.max(16, Math.round(baseSide / zoom));
    const maxDx = (w - cropSide) / 2;
    const maxDy = (h - cropSide) / 2;
    const cx = w / 2 - ox * maxDx;
    const cy = h / 2 - oy * maxDy;
    const sx = Math.max(0, Math.min(w - cropSide, cx - cropSide / 2));
    const sy = Math.max(0, Math.min(h - cropSide, cy - cropSide / 2));

    ctx.clearRect(0, 0, 256, 256);
    ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, 256, 256);
  }

  async function confirmAndUploadCroppedAvatar() {
    const canvas = document.getElementById('avatar-crop-canvas');
    if (!canvas || !AppState.creator.rawUploadImageElement) return;
    renderAvatarCropCanvas();

    try {
      // Upload the cropped 256px preview instead of the potentially 5MB original.
      const dataUrl = canvas.toDataURL('image/webp', 0.9);
      const res = await apiRequest('/api/uploads/avatar', {
        method: 'POST',
        jsonBody: {
          imageBase64: dataUrl,
          offsetX: 0,
          offsetY: 0,
          zoom: 1,
        },
      });
      AppState.creator.uploadedAvatarAssetId = res.avatarAsset.id;
      AppState.creator.uploadedAvatarDataUrl = dataUrl;
      updateCreatorSummaryCard();
      showToast('บันทึกรูปโปรไฟล์ 1:1 และสร้าง Thumbnail เรียบร้อยแล้ว', 'success');
    } catch (err) {
      showToast(err.message || 'อัปโหลดรูปภาพไม่สำเร็จ', 'error');
      throw err;
    }
  }

  // ==================== INTERACTIVE RELEASE ANIMATION & SUBMISSION (F06) ====================
  let releaseStageProgress = 0;
  let releaseStageLaunching = false;

  function openReleaseStageModal() {
    const wish = (AppState.creator.wishText || '').trim();
    if (!wish) {
      showToast('กรุณาเขียนคำอธิษฐานก่อนปล่อย', 'error');
      return;
    }
    if (Array.from(wish).length > 200) {
      showToast('คำอธิษฐานต้องไม่เกิน 200 ตัวอักษร', 'error');
      return;
    }

    releaseStageProgress = 0;
    releaseStageLaunching = false;

    const titleEl = document.getElementById('release-stage-title');
    const instrEl = document.getElementById('release-stage-instruction');
    if (AppState.creator.type === 'KRATHONG') {
      if (titleEl) titleEl.textContent = '🪷 ตั้งจิตอธิษฐานและปล่อยกระทงลงสู่สายน้ำ';
      if (instrEl) instrEl.textContent = 'แตะหรือลากกระทงลงสู่ผืนน้ำ หรือกดปุ่มด้านล่างเพื่อส่งคำอธิษฐานเข้าสู่ Live Festival';
    } else {
      if (titleEl) titleEl.textContent = '🏮 ตั้งจิตอธิษฐานและปล่อยโคมลอยขึ้นสู่ฟากฟ้า';
      if (instrEl) instrEl.textContent = 'แตะค้างที่โคมเพื่อจุดไฟให้สว่าง หรือกดปุ่มด้านล่างเพื่อปล่อยขึ้นสู่ท้องฟ้า';
    }

    const modal = document.getElementById('release-stage-modal');
    if (modal) modal.classList.remove('hidden');
  }

  async function executeReleaseSubmission() {
    if (AppState.creator.submitting || releaseStageLaunching) return;
    const generation = getGeneration();
    AppState.creator.submitting = true;
    releaseStageLaunching = true;

    const btnTrigger = document.getElementById('btn-trigger-release');
    if (btnTrigger) {
      btnTrigger.disabled = true;
      btnTrigger.textContent = 'กำลังปล่อยคำอธิษฐาน...';
    }

    // Play release motion animation for 900ms while saving to backend
    const animPromise = new Promise((resolve) => {
      const start = performance.now();
      function step(now) {
        if (generation !== getGeneration()) return resolve();
        releaseStageProgress = Math.min(1, (now - start) / 900);
        if (releaseStageProgress < 1) {
          requestAnimationFrame(step);
        } else {
          resolve();
        }
      }
      requestAnimationFrame(step);
    });

    try {
      // If consented image has not been uploaded yet, finish that request before submitting the release.
      if (AppState.creator.rawUploadImageElement && AppState.creator.avatarConsent && !AppState.creator.uploadedAvatarAssetId) {
        await confirmAndUploadCroppedAvatar();
        if (generation !== getGeneration()) return;
      }
      const payload = {
        type: AppState.creator.type,
        templateId: AppState.creator.templateId,
        customization: AppState.creator.customization,
        nickname: AppState.creator.nickname,
        employeeId: AppState.creator.employeeId,
        avatarAssetId: AppState.creator.avatarConsent ? AppState.creator.uploadedAvatarAssetId : null,
        avatarConsent: Boolean(AppState.creator.avatarConsent),
        defaultAvatarId: AppState.creator.defaultAvatarId,
        wishText: AppState.creator.wishText,
        visibility: AppState.creator.visibility,
      };
      const signature = JSON.stringify(payload);
      if (!AppState.creator.pendingIdempotencyKey || AppState.creator.pendingSubmissionSignature !== signature) {
        AppState.creator.pendingIdempotencyKey =
          'idem_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
        AppState.creator.pendingSubmissionSignature = signature;
      }
      payload.idempotencyKey = AppState.creator.pendingIdempotencyKey;

      const [res] = await Promise.all([
        apiRequest('/api/releases', { method: 'POST', jsonBody: payload }),
        animPromise,
      ]);
      if (generation !== getGeneration()) return;

      const modal = document.getElementById('release-stage-modal');
      if (modal) modal.classList.add('hidden');

      if (res && res.release) {
        AppState.creator.pendingIdempotencyKey = null;
        AppState.creator.pendingSubmissionSignature = null;
        if (res.stats) renderStatsEverywhere(res.stats);
        // Critical Requirement 5.3 (AC04 & AC05):
        // Immediately inject owner's release into Live Festival with 90s lock & camera focus!
        activateMyReleasePriorityInLive(res.release);
        switchView('live');
        if (res.release.lookupCode) showLookupModal(res.release.lookupCode, res.release, true);
        showToast(
          res.release.type === 'KRATHONG'
            ? '🪷 ปล่อยกระทงสำเร็จ! กระทงของคุณกำลังลอยเด่นอยู่ในสายน้ำ'
            : '🏮 ปล่อยโคมลอยสำเร็จ! โคมของคุณกำลังลอยขึ้นสู่ท้องฟ้า',
          'success'
        );
      }
    } catch (err) {
      releaseStageLaunching = false;
      releaseStageProgress = 0;
      if (generation !== getGeneration()) return;
      if (err.status === 429 && /ครบสิทธิ์ที่กำหนดแล้ว/.test(err.message)) {
        document.getElementById('release-stage-modal')?.classList.add('hidden');
        showReleaseQuotaModal(AppState.creator.type);
      } else {
        showToast(err.message || 'ไม่สามารถบันทึกข้อมูลได้ กรุณาลองอีกครั้ง (AC17)', 'error');
      }
    } finally {
      AppState.creator.submitting = false;
      if (btnTrigger) {
        btnTrigger.disabled = false;
        btnTrigger.textContent = '✨ ปล่อยคำอธิษฐานเลย';
      }
    }
  }

  const creatorView = document.getElementById('view-creator');
  const compactCreatorPreview = (event) => {
    const control = event.target.closest('button, input, select, textarea');
    if (control?.closest('.creator-layout') && !control.closest('.creator-preview-panel')) {
      document.getElementById('creator-preview-panel')?.classList.add('is-editing');
    }
  };
  creatorView?.addEventListener('pointerdown', compactCreatorPreview, true);
  creatorView?.addEventListener('focusin', compactCreatorPreview, true);
  window.matchMedia('(min-width: 900px)').addEventListener('change', (event) => {
    if (event.matches && document.getElementById('creator-preview-panel')?.classList.contains('is-expanded')) {
      document.getElementById('btn-toggle-creator-preview')?.click();
    }
  });

  // Creator Studio Tabs & Inputs
  on('btn-tab-krathong', 'click', () => openCreatorForType('KRATHONG'));
  on('btn-tab-lantern', 'click', () => openCreatorForType('LANTERN'));

  on('input-nickname', 'input', (e) => {
    AppState.creator.nickname = e.target.value;
    updateCreatorSummaryCard();
  });

  on('input-employee-id', 'input', (e) => {
    AppState.creator.employeeId = e.target.value;
  });

  on('input-wish-text', 'input', (e) => {
    AppState.creator.wishText = e.target.value;
    updateCreatorSummaryCard();
  });

  document.querySelectorAll('[data-wish-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.getAttribute('data-wish-preset') || '';
      const input = document.getElementById('input-wish-text');
      if (input) input.value = preset;
      AppState.creator.wishText = preset;
      updateCreatorSummaryCard();
    });
  });

  on('select-visibility', 'change', (e) => {
    AppState.creator.visibility = e.target.value;
    updateCreatorSummaryCard();
  });

  // Avatar File Selection & Cropper
  on('input-avatar-file', 'change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('ขนาดไฟล์รูปภาพต้องไม่เกิน 5 MB', 'error');
      e.target.value = '';
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('รองรับเฉพาะไฟล์ภาพ JPG, PNG หรือ WebP เท่านั้น', 'error');
      e.target.value = '';
      return;
    }
    AppState.creator.avatarConsent = true;
    AppState.creator.uploadedAvatarAssetId = null;
    AppState.creator.uploadedAvatarDataUrl = null;
    AppState.creator.rawUploadImageElement = null;
    updateCreatorSummaryCard();
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        AppState.creator.rawUploadImageElement = img;
        AppState.creator.cropZoom = 1;
        AppState.creator.cropX = 0;
        AppState.creator.cropY = 0;
        const panel = document.getElementById('avatar-cropper-panel');
        const clearBtn = document.getElementById('btn-clear-avatar');
        if (panel) panel.classList.remove('hidden');
        if (clearBtn) clearBtn.classList.remove('hidden');
        renderAvatarCropCanvas();
        confirmAndUploadCroppedAvatar();
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });

  on('btn-clear-avatar', 'click', () => {
    AppState.creator.rawUploadImageElement = null;
    AppState.creator.uploadedAvatarAssetId = null;
    AppState.creator.uploadedAvatarDataUrl = null;
    AppState.creator.avatarConsent = false;
    const fileInput = document.getElementById('input-avatar-file');
    const panel = document.getElementById('avatar-cropper-panel');
    const clearBtn = document.getElementById('btn-clear-avatar');
    if (fileInput) fileInput.value = '';
    if (panel) panel.classList.add('hidden');
    if (clearBtn) clearBtn.classList.add('hidden');
    updateCreatorSummaryCard();
  });

  on('input-crop-zoom', 'input', (e) => {
    AppState.creator.cropZoom = parseFloat(e.target.value) || 1;
    const lbl = document.getElementById('crop-zoom-val');
    if (lbl) lbl.textContent = AppState.creator.cropZoom.toFixed(2) + 'x';
    renderAvatarCropCanvas();
  });
  on('input-crop-x', 'input', (e) => {
    AppState.creator.cropX = parseFloat(e.target.value) || 0;
    renderAvatarCropCanvas();
  });
  on('input-crop-y', 'input', (e) => {
    AppState.creator.cropY = parseFloat(e.target.value) || 0;
    renderAvatarCropCanvas();
  });
  on('btn-confirm-crop', 'click', () => confirmAndUploadCroppedAvatar());

  // Release Stage Modal
  const closeReleaseQuotaModal = () => document.getElementById('modal-release-quota')?.classList.add('hidden');
  on('btn-close-release-quota', 'click', closeReleaseQuotaModal);
  on('btn-close-release-quota-secondary', 'click', closeReleaseQuotaModal);
  on('btn-quota-go-wishes', 'click', () => {
    closeReleaseQuotaModal();
    switchView('my-wishes');
  });
  on('btn-toggle-creator-preview', 'click', (e) => {
    const panel = document.getElementById('creator-preview-panel');
    const expanded = panel?.classList.toggle('is-expanded');
    const mobile = window.matchMedia('(max-width: 899px)').matches;
    document.body.classList.toggle('creator-preview-open', Boolean(expanded && mobile));
    e.currentTarget.setAttribute('aria-expanded', String(Boolean(expanded)));
    e.currentTarget.textContent = expanded && mobile ? '✕' : expanded ? 'ย่อตัวอย่าง' : 'ขยายตัวอย่าง';
    e.currentTarget.setAttribute('aria-label', expanded ? 'ปิดตัวอย่างขนาดใหญ่' : 'ขยายตัวอย่างขนาดใหญ่');
  });
  on('btn-open-release-stage-final', 'click', () => openReleaseStageModal());
  on('btn-cancel-release-stage', 'click', () => {
    const m = document.getElementById('release-stage-modal');
    if (m) m.classList.add('hidden');
  });
  on('btn-trigger-release', 'click', () => executeReleaseSubmission());
  on('release-stage-canvas', 'click', () => executeReleaseSubmission());

  // Event Code Gate Modal
  on('btn-cancel-event-code', 'click', () => {
    document.getElementById('modal-event-code').classList.add('hidden');
    switchView('live');
  });
  on('btn-verify-event-code', 'click', async () => {
    const input = document.getElementById('input-event-code');
    const code = input ? input.value.trim() : '';
    try {
      const res = await apiRequest('/api/festival/verify-code', {
        method: 'POST',
        jsonBody: { eventCode: code },
      });
      AppState.accessGranted = true;
      document.getElementById('modal-event-code').classList.add('hidden');
      showToast('ยืนยันรหัสเข้าร่วมกิจกรรมสำเร็จ!', 'success');
      openCreatorForType(AppState.creator.type);
    } catch (err) {
      showToast(err.message || 'รหัสกิจกรรมไม่ถูกต้อง', 'error');
    }
  });

  return { openCreatorForType, renderCreatorUI, getReleaseProgress: () => releaseStageProgress };
}
