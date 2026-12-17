export function createScene({
  AppState, Artwork, apiRequest, escapeHtml, exitLiveFullscreen, openReleaseDetailModal,
  renderStatsEverywhere, roundRect, showToast, switchView, getCachedAvatarImage, getReleaseProgress, on,
}) {
  let canvasFrame = null;
  function startFestivalCanvasLoop() {
    if (canvasFrame === null) canvasFrame = requestAnimationFrame(renderAllCanvasesLoop);
  }

  function stopFestivalCanvasLoop() {
    if (canvasFrame !== null) cancelAnimationFrame(canvasFrame);
    canvasFrame = null;
    for (const id of ['home-hero-canvas', 'creator-preview-canvas', 'release-stage-canvas', 'live-festival-canvas']) {
      const canvas = document.getElementById(id);
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }
  // ==================== LIVE FESTIVAL SCENE & PRIORITY ENGINE (SECTION 5) ====================
  function activateMyReleasePriorityInLive(release) {
    if (!release) return;
    const durationSec = Math.max(90, Number(AppState.festival && AppState.festival.settings && AppState.festival.settings.myReleasePrioritySec) || 90);
    const now = Date.now();
    AppState.live.priorityReleaseId = release.id;
    AppState.live.priorityExpiresAt = now + durationSec * 1000;
    AppState.live.cameraFocusId = release.id;
    AppState.live.cameraFocusUntil = now + 12000;

    upsertSceneObject(release, true);
    updatePriorityBanner();
  }

  function upsertSceneObject(release, forceMinePriority = false, fresh = false) {
    if (!release || !release.id) return;
    const existing = AppState.live.itemsMap.get(release.id);
    const seed = hashStringToFloat(release.id);
    const now = Date.now();

    if (existing) {
      existing.release = { ...existing.release, ...release };
      if (forceMinePriority) {
        existing.lockedUntil = Math.max(existing.lockedUntil || 0, AppState.live.priorityExpiresAt);
        existing.spawnAt = now;
      }
      if (fresh) { existing.spawnAt = now; renderLiveQuickStrip(); }
      return existing;
    }

    // Enforce max scene objects while NEVER evicting the owner's priority item (Section 5.3)
    const isMobile = window.innerWidth < 768;
    const maxObjects = isMobile
      ? (AppState.festival.settings && AppState.festival.settings.maxSceneObjectsMobile) || 16
      : (AppState.festival.settings && AppState.festival.settings.maxSceneObjectsDesktop) || 32;

    if (AppState.live.itemsMap.size >= maxObjects) {
      let oldestId = null;
      let oldestSpawn = Infinity;
      for (const [id, obj] of AppState.live.itemsMap.entries()) {
        if (id === AppState.live.priorityReleaseId) continue;
        if (obj.lockedUntil && obj.lockedUntil > now) continue;
        if (obj.spawnAt < oldestSpawn) {
          oldestSpawn = obj.spawnAt;
          oldestId = id;
        }
      }
      if (oldestId) {
        AppState.live.itemsMap.delete(oldestId);
      }
    }

    const laneSeed = hashStringToFloat(release.id + '_lane');
    const obj = {
      id: release.id,
      release,
      seed,
      laneSeed,
      spawnAt: forceMinePriority || fresh ? now : now - Math.floor(seed * 35000),
      lockedUntil: forceMinePriority ? AppState.live.priorityExpiresAt : 0,
      screenX: 0,
      screenY: 0,
      hitRadius: 42,
    };
    AppState.live.itemsMap.set(release.id, obj);
    renderLiveQuickStrip();
    return obj;
  }

  async function refreshLiveFestivalBatch(focusReleaseId = null) {
    try {
      const isMobile = window.innerWidth < 768 ? 'mobile' : 'desktop';
      const excludeIds = Array.from(AppState.live.itemsMap.keys()).slice(0, 20).join(',');
      const q = new URLSearchParams({
        device: isMobile,
        ...(focusReleaseId ? { focusReleaseId } : {}),
        ...(excludeIds ? { excludeIds } : {}),
      });
      const res = await apiRequest(`/api/releases/live?${q.toString()}`);
      if (res.stats) renderStatsEverywhere(res.stats);
      if (Array.isArray(res.items)) {
        for (const item of res.items) {
          const isPriority = item.id === AppState.live.priorityReleaseId || item.id === focusReleaseId;
          upsertSceneObject(item, isPriority);
        }
      }
      renderLiveQuickStrip();
      renderStatsEverywhere(AppState.stats);
    } catch (err) {
      showToast('ไม่สามารถซิงค์ข้อมูล Live Festival ได้ กำลังลองใหม่อัตโนมัติ', 'error');
    }
  }

  function renderLiveQuickStrip() {
    const strip = document.getElementById('live-quick-strip');
    if (!strip) return;
    strip.innerHTML = '';
    const items = Array.from(AppState.live.itemsMap.values()).sort((a, b) => {
      if (a.id === AppState.live.priorityReleaseId) return -1;
      if (b.id === AppState.live.priorityReleaseId) return 1;
      return b.spawnAt - a.spawnAt;
    });

    items.slice(0, 18).forEach((obj) => {
      const r = obj.release;
      const isMine = r.isMine || r.id === AppState.live.priorityReleaseId;
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `shrink-0 px-3 py-1.5 rounded-full text-xs flex items-center gap-1.5 border transition ${
        isMine
          ? 'bg-amber-400/90 text-slate-950 border-white font-bold shadow-lg shadow-amber-400/30'
          : 'festival-glass text-slate-100 border-amber-400/30 hover:border-amber-300'
      }`;
      const icon = r.type === 'KRATHONG' ? '🪷' : '🏮';
      pill.innerHTML = `
        <span>${icon}</span>
        <span class="max-w-[100px] truncate">${escapeHtml(r.nickname)}</span>
        <span class="text-[10px] opacity-80">❤️${r.heartCount || 0}</span>
      `;
      pill.addEventListener('click', () => {
        AppState.live.cameraFocusId = r.id;
        AppState.live.cameraFocusUntil = Date.now() + 8000;
        openReleaseDetailModal(r);
      });
      strip.appendChild(pill);
    });
  }

  function updatePriorityBanner() {
    const banner = document.getElementById('my-priority-banner');
    const txt = document.getElementById('my-priority-text');
    const timer = document.getElementById('my-priority-timer');
    if (!banner) return;

    const pid = AppState.live.priorityReleaseId;
    const obj = pid ? AppState.live.itemsMap.get(pid) : null;
    const remSec = Math.ceil((AppState.live.priorityExpiresAt - Date.now()) / 1000);

    if (!obj || remSec <= 0) {
      banner.classList.add('hidden');
      return;
    }

    banner.classList.remove('hidden');
    if (txt) {
      txt.textContent =
        obj.release.type === 'KRATHONG' ? '✨ กระทงของคุณกำลังลอยเด่นในสายน้ำ' : '✨ โคมของคุณกำลังส่องสว่างบนท้องฟ้า';
    }
    if (timer) timer.textContent = `${remSec}s`;
  }

  // ==================== "ดูของฉัน" (MY RELEASE BUTTON — SECTION 5.5 & AC10) ====================
  async function handleMyReleaseButtonClick() {
    try {
      const res = await apiRequest('/api/me/releases');
      const list = (res && res.releases) || [];
      AppState.myReleases = list;

      if (list.length === 0) {
        showToast('คุณยังไม่ได้ปล่อยกระทงหรือโคมในกิจกรรมนี้ มาร่วมสร้างกันเลย!', 'info');
        return;
      }

      if (list.length === 1) {
        focusAndHighlightMyRelease(list[0]);
      } else {
        // User has both Krathong and Lantern (or multiple items): let them pick which one to focus (Section 5.5)
        const modal = document.getElementById('modal-my-selector');
        const box = document.getElementById('my-selector-list');
        if (modal && box) {
          box.innerHTML = '';
          list.forEach((r) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'w-full p-3 rounded-xl bg-slate-900/90 hover:bg-amber-400/20 border border-amber-400/30 flex items-center justify-between text-left transition';
            btn.innerHTML = `
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="text-2xl">${r.type === 'KRATHONG' ? '🪷' : '🏮'}</span>
                <div class="min-w-0">
                  <div class="font-bold text-xs sm:text-sm text-amber-300 truncate">${escapeHtml(r.nickname)} (${r.type === 'KRATHONG' ? 'กระทง' : 'โคมลอย'})</div>
                  <div class="text-xs text-slate-300 truncate">${escapeHtml(r.wishText)}</div>
                </div>
              </div>
              <span class="text-xs font-semibold text-amber-300 shrink-0 ml-2">โฟกัส →</span>
            `;
            btn.addEventListener('click', () => {
              modal.classList.add('hidden');
              focusAndHighlightMyRelease(r);
            });
            box.appendChild(btn);
          });
          exitLiveFullscreen();
          modal.classList.remove('hidden');
        }
      }
    } catch (err) {
      showToast('ไม่สามารถดึงข้อมูลรายการของคุณได้', 'error');
    }
  }

  function focusAndHighlightMyRelease(release) {
    if (!release) return;
    if (AppState.currentView !== 'live') {
      switchView('live');
    }
    activateMyReleasePriorityInLive(release);
    showToast(
      `🎯 โฟกัสไปที่${release.type === 'KRATHONG' ? 'กระทง' : 'โคมลอย'}ของคุณแล้ว กดที่วัตถุเพื่อดูรายละเอียด`,
      'success'
    );
  }

  const fireflies = Array.from({ length: 38 }, (_, i) => ({
    x: (i * 73) % 100,
    y: (i * 41) % 100,
    speedX: (i % 2 === 0 ? 1 : -1) * (0.015 + (i % 5) * 0.004),
    speedY: -0.01 - (i % 4) * 0.005,
    size: 1.5 + (i % 3),
    phase: i * 0.7,
  }));

  function resizeLiveCanvas() {
    const container = document.getElementById('live-scene-container');
    const canvas = document.getElementById('live-festival-canvas');
    if (container && canvas) {
      canvas.width = Math.max(320, container.clientWidth);
      canvas.height = Math.max(480, container.clientHeight);
    }
    const heroCanvas = document.getElementById('home-hero-canvas');
    if (heroCanvas && heroCanvas.parentElement) {
      heroCanvas.width = Math.max(320, heroCanvas.parentElement.clientWidth);
      heroCanvas.height = Math.max(480, heroCanvas.parentElement.clientHeight);
    }
  }

  function renderAllCanvasesLoop(nowMs) {
    canvasFrame = null;
    if (!AppState.festivalModuleActive || !Artwork) return;
    const timeSec = nowMs / 1000;
    const lowFx = AppState.live.lowFx;

    if (AppState.currentView === 'home') {
      renderHomeHeroCanvas(timeSec, lowFx);
    } else if (AppState.currentView === 'creator') {
      renderCreatorPreviewCanvas(timeSec, lowFx);
      const stageModal = document.getElementById('release-stage-modal');
      if (stageModal && !stageModal.classList.contains('hidden')) {
        renderReleaseStageCanvas(timeSec, lowFx);
      }
    } else if (AppState.currentView === 'live') {
      renderCombinedLiveFestivalCanvas(timeSec, lowFx);
      updatePriorityBanner();
    }

    canvasFrame = requestAnimationFrame(renderAllCanvasesLoop);
  }

  function drawBackdropScene(ctx, W, H, timeSec, lowFx) {
    // 1. Night Sky & River Gradient
    const skyRatio = 0.56; // Top 56% Sky, Bottom 44% River
    const riverY = H * skyRatio;

    const skyGrad = ctx.createLinearGradient(0, 0, 0, riverY);
    skyGrad.addColorStop(0, '#04071a');
    skyGrad.addColorStop(0.55, '#130d38');
    skyGrad.addColorStop(1, '#251652');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, riverY);

    const riverGrad = ctx.createLinearGradient(0, riverY, 0, H);
    riverGrad.addColorStop(0, '#121842');
    riverGrad.addColorStop(0.35, '#0b1336');
    riverGrad.addColorStop(1, '#04081c');
    ctx.fillStyle = riverGrad;
    ctx.fillRect(0, riverY, W, H - riverY);

    // 2. Blend AI-generated Thai Magical Night Festival panoramic artwork
    const bgImg = document.getElementById('festival-bg-asset');
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      ctx.save();
      ctx.globalAlpha = 0.78;
      // Cover-fit image
      const imgAspect = bgImg.naturalWidth / bgImg.naturalHeight;
      const canvasAspect = W / H;
      let dw = W;
      let dh = H;
      let dx = 0;
      let dy = 0;
      if (canvasAspect > imgAspect) {
        dh = W / imgAspect;
        dy = (H - dh) * 0.4;
      } else {
        dw = H * imgAspect;
        dx = (W - dw) * 0.5;
      }
      ctx.drawImage(bgImg, dx, dy, dw, dh);
      ctx.restore();
    }

    // 3. Moon shimmer on river
    const moonX = W * 0.76;
    if (!lowFx) {
      ctx.fillStyle = 'rgba(253, 224, 71, 0.12)';
      for (let i = 0; i < 9; i++) {
        const ry = riverY + 18 + i * ((H - riverY) / 10);
        const rw = 26 + i * 11 + Math.sin(timeSec * 2 + i) * 8;
        ctx.fillRect(moonX - rw / 2, ry, rw, 3);
      }
    }

    // 4. Fireflies & Starlight Particles
    if (!lowFx) {
      for (const f of fireflies) {
        const fx = ((f.x + timeSec * f.speedX * 60) % 100 + 100) % 100;
        const fy = ((f.y + timeSec * f.speedY * 60) % 100 + 100) % 100;
        const alpha = 0.35 + Math.sin(timeSec * 3 + f.phase) * 0.35;
        ctx.fillStyle = `rgba(253, 224, 71, ${alpha})`;
        ctx.beginPath();
        ctx.arc((fx / 100) * W, (fy / 100) * H, f.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    return { riverY };
  }

  function renderHomeHeroCanvas(timeSec, lowFx) {
    const canvas = document.getElementById('home-hero-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const { riverY } = drawBackdropScene(ctx, W, H, timeSec, lowFx);

    // Decorative ambient floating lanterns & krathongs on Home hero backdrop
    const kTpl = AppState.templates[0];
    const lTpl = AppState.templates[6] || AppState.templates[0];
    Artwork.drawLanternOnCanvas(ctx, W * 0.2, H * 0.28 + Math.sin(timeSec) * 8, 0.85, lTpl, {}, timeSec, lowFx);
    Artwork.drawLanternOnCanvas(ctx, W * 0.82, H * 0.34 + Math.cos(timeSec) * 8, 0.75, lTpl, { bodyColor: '#ec4899' }, timeSec, lowFx);
    Artwork.drawKrathongOnCanvas(ctx, W * 0.25, riverY + (H - riverY) * 0.45, 0.95, kTpl, {}, timeSec, lowFx);
    Artwork.drawKrathongOnCanvas(ctx, W * 0.72, riverY + (H - riverY) * 0.62, 1.05, AppState.templates[1] || kTpl, {}, timeSec, lowFx);
  }

  function renderCreatorPreviewCanvas(timeSec, lowFx) {
    const canvas = document.getElementById('creator-preview-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    drawBackdropScene(ctx, W, H, timeSec, lowFx);

    const tpl = AppState.templates.find((t) => t.id === AppState.creator.templateId) || AppState.templates[0];
    if (AppState.creator.type === 'KRATHONG') {
      const bobY = lowFx ? 0 : Math.sin(timeSec * 2.6) * 5;
      Artwork.drawKrathongOnCanvas(ctx, W / 2, H * 0.66 + bobY, 2.2, tpl, AppState.creator.customization, timeSec, lowFx);
    } else {
      const floatY = lowFx ? 0 : Math.sin(timeSec * 2.0) * 10;
      Artwork.drawLanternOnCanvas(ctx, W / 2, H * 0.44 + floatY, 2.15, tpl, AppState.creator.customization, timeSec, lowFx);
    }
  }

  function renderReleaseStageCanvas(timeSec, lowFx) {
    const canvas = document.getElementById('release-stage-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    drawBackdropScene(ctx, W, H, timeSec, lowFx);

    const tpl = AppState.templates.find((t) => t.id === AppState.creator.templateId) || AppState.templates[0];
    const p = getReleaseProgress();
    if (AppState.creator.type === 'KRATHONG') {
      // Float forward and slightly down into the river stream with expanding water ripples
      const cx = W * 0.5 + p * 65;
      const cy = H * 0.72 - p * 35;
      const sc = 1.9 - p * 0.35;
      Artwork.drawKrathongOnCanvas(ctx, cx, cy, sc, tpl, AppState.creator.customization, timeSec, lowFx);
    } else {
      // Ascend gracefully into the night sky
      const cx = W * 0.5 + Math.sin(p * Math.PI * 2) * 14;
      const cy = H * 0.68 - p * 170;
      const sc = 1.9 - p * 0.4;
      Artwork.drawLanternOnCanvas(ctx, cx, cy, sc, tpl, AppState.creator.customization, timeSec, lowFx);
    }
  }

  // ==================== COMBINED LIVE FESTIVAL SCENE RENDERER (SECTION 5.1 - 5.8) ====================
  function renderCombinedLiveFestivalCanvas(timeSec, lowFx) {
    const canvas = document.getElementById('live-festival-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const isMobile = W < 640;

    const { riverY } = drawBackdropScene(ctx, W, H, timeSec, lowFx);

    const now = Date.now();
    const animDurationMs = ((AppState.festival && AppState.festival.settings && AppState.festival.settings.animationDurationSec) || 90) * 1000;
    const items = Array.from(AppState.live.itemsMap.values());
    const crowded = items.length > (isMobile ? 12 : 24);

    // Draw items (back-to-front by vertical Y)
    items.forEach((obj) => {
      const r = obj.release;
      const isPriorityMine = r.id === AppState.live.priorityReleaseId && now < AppState.live.priorityExpiresAt;
      const isCameraFocused = r.id === AppState.live.cameraFocusId && now < AppState.live.cameraFocusUntil;
      const elapsed = Math.max(0, now - obj.spawnAt);
      const t = (elapsed % animDurationMs) / animDurationMs; // 0.0 -> 1.0 over 90s cycle

      if (r.type === 'LANTERN') {
        // Sky zone: Y moves upward from riverY - 30 to 55
        if (isPriorityMine || isCameraFocused) {
          // Keep owner's priority lantern prominently visible in the upper-middle sky for the full 90 seconds (AC04 & AC05)
          const gentleDriftX = Math.sin(timeSec * 0.6 + obj.seed * 6) * (W * 0.12);
          const gentleDriftY = Math.cos(timeSec * 0.5 + obj.seed * 4) * (riverY * 0.08);
          obj.screenX = W * 0.5 + gentleDriftX;
          obj.screenY = riverY * 0.45 + gentleDriftY;
        } else {
          const baseX = W * (0.1 + obj.laneSeed * 0.8);
          const swayX = Math.sin(timeSec * 0.7 + obj.seed * 10) * 28;
          obj.screenX = Math.max(45, Math.min(W - 45, baseX + swayX));
          obj.screenY = riverY - 35 - t * (riverY - 95);
        }
      } else {
        // River zone: Krathongs float horizontally across the river surface
        const riverH = H - riverY;
        if (isPriorityMine || isCameraFocused) {
          // Keep owner's priority Krathong prominently visible in the center foreground river for the full 90 seconds (AC04 & AC05)
          const gentleFlowX = Math.sin(timeSec * 0.45 + obj.seed * 5) * (W * 0.16);
          const gentleBobY = Math.sin(timeSec * 1.8 + obj.seed * 8) * 6;
          obj.screenX = W * 0.5 + gentleFlowX;
          obj.screenY = riverY + riverH * 0.52 + gentleBobY;
        } else {
          const laneY = riverY + 38 + obj.laneSeed * (riverH - 85);
          const bobY = lowFx ? 0 : Math.sin(timeSec * 2.1 + obj.seed * 12) * 4;
          obj.screenX = ((t + obj.seed) % 1) * (W + 120) - 60;
          obj.screenY = laneY + bobY;
        }
      }
    });

    items.sort((a, b) => a.screenY - b.screenY);

    items.forEach((obj) => {
      const r = obj.release;
      const tpl = AppState.templates.find((t) => t.id === r.templateId) || AppState.templates[0];
      const isPriorityMine = r.id === AppState.live.priorityReleaseId && now < AppState.live.priorityExpiresAt;
      const isCameraFocused = r.id === AppState.live.cameraFocusId && now < AppState.live.cameraFocusUntil;
      const highlighted = isPriorityMine || isCameraFocused || r.isMine;

      const baseScale = isMobile ? 0.82 : 0.96;
      const scale = highlighted ? baseScale * 1.25 : baseScale;
      obj.hitRadius = 40 * scale;

      // 1. Highlight / Priority Golden Ring (Section 5.3)
      if (highlighted) {
        ctx.save();
        const ringPulse = 1 + Math.sin(timeSec * 5) * 0.08;
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.5;
        ctx.shadowColor = '#fbbf24';
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.arc(obj.screenX, obj.screenY, 44 * scale * ringPulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 2. Draw Krathong or Lantern
      if (r.type === 'KRATHONG') {
        Artwork.drawKrathongOnCanvas(ctx, obj.screenX, obj.screenY, scale, tpl, r.customization, timeSec, lowFx);
      } else {
        Artwork.drawLanternOnCanvas(ctx, obj.screenX, obj.screenY, scale, tpl, r.customization, timeSec, lowFx);
      }

      // 3. Draw Participant Circular Avatar & Nickname Badge (Section 5.2 & AC07)
      if (AppState.live.showLabels || highlighted) {
        drawAvatarAndLabelOnScene(ctx, obj, highlighted, isPriorityMine, crowded && !highlighted, isMobile);
      }

      // 4. Floating Heart Reaction Burst Animation
      if (obj.heartBurstAt && now - obj.heartBurstAt < 1400) {
        const hp = (now - obj.heartBurstAt) / 1400;
        ctx.save();
        ctx.globalAlpha = 1 - hp;
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('❤️ +1', obj.screenX, obj.screenY - 45 - hp * 40);
        ctx.restore();
      }
    });
  }

  function drawAvatarAndLabelOnScene(ctx, obj, highlighted, isPriorityMine, hideTextForCrowding, isMobile) {
    const r = obj.release;
    const x = obj.screenX;
    const y = obj.screenY + (r.type === 'KRATHONG' ? 30 : 38);
    const avRadius = isMobile ? 13 : 15;

    ctx.save();

    // Priority Owner Banner ("กระทงของคุณ" / "โคมของคุณ" - Section 5.3)
    if (isPriorityMine || r.isMine) {
      const ownerTag = r.type === 'KRATHONG' ? '✨ กระทงของคุณ' : '✨ โคมของคุณ';
      ctx.font = 'bold 11px "Noto Sans Thai", sans-serif';
      const tw = ctx.measureText(ownerTag).width + 16;
      ctx.fillStyle = '#fbbf24';
      roundRect(ctx, x - tw / 2, obj.screenY - 58, tw, 20, 10);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.fillText(ownerTag, x, obj.screenY - 44);
    }

    // Pill background if showing nickname
    const nick = (r.nickname || 'ผู้ร่วมเทศกาล').slice(0, 16);
    if (!hideTextForCrowding) {
      ctx.font = `${highlighted ? 'bold ' : ''}12px "Noto Sans Thai", sans-serif`;
      const textW = ctx.measureText(nick).width;
      const totalW = avRadius * 2 + textW + 18;
      const pillX = x - totalW / 2;
      const pillY = y - avRadius;

      ctx.fillStyle = highlighted ? 'rgba(15, 23, 42, 0.92)' : 'rgba(9, 13, 36, 0.78)';
      ctx.strokeStyle = highlighted ? '#fbbf24' : 'rgba(251, 191, 36, 0.35)';
      ctx.lineWidth = highlighted ? 1.8 : 1;
      roundRect(ctx, pillX, pillY, totalW, avRadius * 2, avRadius);
      ctx.fill();
      ctx.stroke();

      // Avatar circle on left side of pill
      const avCenterX = pillX + avRadius;
      const avCenterY = y;
      drawCircularAvatarInCanvas(ctx, r, avCenterX, avCenterY, avRadius);

      // Nickname text
      ctx.fillStyle = highlighted ? '#fde047' : '#f8fafc';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(nick, pillX + avRadius * 2 + 6, y);
    } else {
      // Compact avatar-only badge when scene is crowded
      drawCircularAvatarInCanvas(ctx, r, x, y, avRadius);
    }

    ctx.restore();
  }

  function drawCircularAvatarInCanvas(ctx, release, cx, cy, radius) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    const avatarUrl = release.hasCustomAvatar && (release.avatarThumb128Url || release.avatarThumb256Url);
    if (avatarUrl) {
      const img = getCachedAvatarImage(release, avatarUrl);
      if (img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, cx - radius, cy - radius, radius * 2, radius * 2);
        ctx.restore();
        return;
      }
    }

    const meta = Artwork.DEFAULT_AVATAR_META[release.defaultAvatarId] || Artwork.DEFAULT_AVATAR_META.avatar_lotus;
    const mascotImg = document.getElementById('festival-mascot-asset');
    if (meta.isMascotImage && mascotImg && mascotImg.complete && mascotImg.naturalWidth > 0) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      ctx.drawImage(mascotImg, cx - radius, cy - radius, radius * 2, radius * 2);
    } else {
      ctx.fillStyle = meta.bg;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      ctx.font = `${Math.round(radius * 1.15)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.icon, cx, cy + 1);
    }
    ctx.restore();
  }

  function hashStringToFloat(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 10000) / 10000;
  }

  // Live Festival Canvas Click Hit-Testing (Section 5.7)
  on('live-festival-canvas', 'click', (e) => {
    const canvas = document.getElementById('live-festival-canvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    let hit = null;
    let minDist = Infinity;
    for (const obj of AppState.live.itemsMap.values()) {
      const dx = x - obj.screenX;
      const dy = y - obj.screenY;
      const dist = Math.hypot(dx, dy);
      if (dist <= (obj.hitRadius || 45) && dist < minDist) {
        minDist = dist;
        hit = obj.release;
      }
    }
    if (hit) {
      openReleaseDetailModal(hit);
    }
  });

  // Live Controls (Section 5.9)
  on('btn-live-my-release', 'click', () => handleMyReleaseButtonClick());
  on('btn-focus-my-priority', 'click', () => {
    const pid = AppState.live.priorityReleaseId;
    const obj = pid ? AppState.live.itemsMap.get(pid) : null;
    if (obj) openReleaseDetailModal(obj.release);
  });
  on('btn-live-latest', 'click', async () => {
    await refreshLiveFestivalBatch();
    const newest = Array.from(AppState.live.itemsMap.values()).sort((a, b) =>
      b.release.createdAt > a.release.createdAt ? 1 : -1
    )[0];
    if (newest) {
      AppState.live.cameraFocusId = newest.id;
      AppState.live.cameraFocusUntil = Date.now() + 8000;
      openReleaseDetailModal(newest.release);
    } else {
      showToast('ยังไม่มีรายการในฉากขณะนี้', 'info');
    }
  });
  on('btn-live-labels', 'click', (e) => {
    AppState.live.showLabels = !AppState.live.showLabels;
    e.currentTarget.textContent = AppState.live.showLabels ? '🏷️ ป้ายชื่อ: เปิด' : '🏷️ ป้ายชื่อ: ปิด';
  });
  on('btn-live-fx', 'click', (e) => {
    AppState.live.lowFx = !AppState.live.lowFx;
    e.currentTarget.textContent = AppState.live.lowFx ? '✨ Effects: ประหยัดพลังงาน' : '✨ Effects: สูง';
  });
  on('btn-live-fullscreen', 'click', () => {
    const container = document.getElementById('view-live');
    if (!document.fullscreenElement && container && container.requestFullscreen) {
      container.requestFullscreen().catch(() => {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  });
  // My Selector Modal
  on('btn-close-my-selector', 'click', () => {
    document.getElementById('modal-my-selector').classList.add('hidden');
  });

  return {
    activateMyReleasePriorityInLive, drawBackdropScene, focusAndHighlightMyRelease,
    refreshLiveFestivalBatch, renderLiveQuickStrip, renderReleaseStageCanvas,
    resizeLiveCanvas, startFestivalCanvasLoop, stopFestivalCanvasLoop, upsertSceneObject,
  };
}
