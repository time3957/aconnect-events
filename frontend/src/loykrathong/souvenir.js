export function createSouvenir({
  AppState, Artwork, appPath, festivalDisplayTitle, roundRect, showToast, templateDisplayName, on,
}) {
  // ==================== SOUVENIR PNG GENERATOR (SECTION 7) ====================
  function openSouvenirModal(release) {
    if (!release) return;
    AppState.live.souvenirRelease = release;
    const modal = document.getElementById('modal-souvenir');
    if (modal) modal.classList.remove('hidden');
    renderSouvenirCanvas(release);
  }

  function renderSouvenirCanvas(release) {
    const canvas = document.getElementById('souvenir-canvas');
    if (!canvas || !release) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width; // 720
    const H = canvas.height; // 900

    // 1. Night Sky & River Gradient Background
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#05081c');
    bgGrad.addColorStop(0.45, '#1b1145');
    bgGrad.addColorStop(0.75, '#0f173e');
    bgGrad.addColorStop(1, '#040716');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Draw background image softly if loaded
    const bgImg = document.getElementById('festival-bg-asset');
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      ctx.save();
      ctx.globalAlpha = 0.38;
      ctx.drawImage(bgImg, 0, 0, W, H * 0.65);
      ctx.restore();
    }

    // 2. Full Moon & Stars
    const moonGrad = ctx.createRadialGradient(W * 0.78, 130, 10, W * 0.78, 130, 95);
    moonGrad.addColorStop(0, '#fef9c3');
    moonGrad.addColorStop(0.45, 'rgba(253, 224, 71, 0.55)');
    moonGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = moonGrad;
    ctx.beginPath();
    ctx.arc(W * 0.78, 130, 95, 0, Math.PI * 2);
    ctx.fill();

    // Decorative Gold Border Frame
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 28, W - 56, H - 56);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(38, 38, W - 76, H - 76);

    // 3. Festival Title Header
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 28px "Noto Sans Thai", sans-serif';
    ctx.textAlign = 'center';
    const souvenirTitle = festivalDisplayTitle(AppState.festival.title);
    const titleLines = souvenirTitle.includes(' — ') ? souvenirTitle.split(' — ', 2) : [souvenirTitle];
    titleLines.forEach((line, index) => ctx.fillText(line, W / 2, 82 + index * 34, W - 120));

    ctx.fillStyle = '#fbcfe8';
    ctx.font = '500 18px "Noto Sans Thai", sans-serif';
    ctx.fillText('บัตรที่ระลึกคำอธิษฐานในค่ำคืนวันเพ็ญ', W / 2, 148);

    // 4. Center Artwork (Krathong or Lantern)
    const tpl = AppState.templates.find((t) => t.id === release.templateId) || AppState.templates[0];
    if (release.type === 'KRATHONG') {
      Artwork.drawKrathongOnCanvas(ctx, W / 2, 340, 2.7, tpl, release.customization, 1.5, false);
    } else {
      Artwork.drawLanternOnCanvas(ctx, W / 2, 320, 2.6, tpl, release.customization, 1.5, false);
    }

    // 5. Wish Card Panel
    ctx.fillStyle = 'rgba(9, 13, 38, 0.86)';
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
    ctx.lineWidth = 2;
    roundRect(ctx, 68, 490, W - 136, 310, 24);
    ctx.fill();
    ctx.stroke();

    const avatarUrl = release.hasCustomAvatar && (release.avatarThumb128Url || release.avatarThumb256Url);
    if (avatarUrl) {
      const avatar = getCachedAvatarImage(release, avatarUrl);
      if (avatar.complete && avatar.naturalWidth > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(W / 2, 535, 30, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(avatar, W / 2 - 30, 505, 60, 60);
        ctx.restore();
      }
    }

    // Participant Name
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 26px "Noto Sans Thai", sans-serif';
    ctx.fillText(release.nickname || 'ผู้ร่วมเทศกาล', W / 2, avatarUrl ? 585 : 555);

    // Wrapped Wish Text
    ctx.fillStyle = '#f8fafc';
    ctx.font = '22px "Noto Sans Thai", sans-serif';
    wrapCanvasText(ctx, `"${release.wishText || ''}"`, W / 2, avatarUrl ? 635 : 610, W - 200, 34);

    // Company Mascot Seal on Souvenir Card
    const mascotSouvImg = document.getElementById('festival-mascot-asset');
    if (mascotSouvImg && mascotSouvImg.complete && mascotSouvImg.naturalWidth > 0) {
      ctx.save();
      ctx.drawImage(mascotSouvImg, W - 175, 435, 96, 96);
      ctx.restore();
    }

    // Footer Date
    let dateStr = '';
    try {
      dateStr = new Date(release.createdAt || Date.now()).toLocaleDateString('th-TH', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    } catch (_) {
      dateStr = 'วันลอยกระทง 2026';
    }
    ctx.fillStyle = '#94a3b8';
    ctx.font = '16px "Noto Sans Thai", sans-serif';
    ctx.fillText(`${templateDisplayName(tpl)} • ${dateStr}`, W / 2, 770);
  }

  async function downloadSouvenirPng() {
    const canvas = document.getElementById('souvenir-canvas');
    const rel = AppState.live.souvenirRelease;
    if (!canvas || !rel) return;
    const avatarUrl = rel.hasCustomAvatar && (rel.avatarThumb128Url || rel.avatarThumb256Url);
    if (avatarUrl) {
      const avatar = getCachedAvatarImage(rel, avatarUrl);
      if (!avatar.complete) await new Promise((resolve) => {
        avatar.addEventListener('load', resolve, { once: true });
        avatar.addEventListener('error', resolve, { once: true });
      });
      renderSouvenirCanvas(rel);
    }
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `loy-krathong-souvenir-${rel.id}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('ดาวน์โหลดการ์ดที่ระลึก PNG สำเร็จ', 'success');
  }

  function copySouvenirShareLink() {
    const rel = AppState.live.souvenirRelease;
    if (!rel) return;
    if (rel.visibility === 'PRIVATE') {
      showToast('รายการที่ตั้งค่าเป็น Private (ส่วนตัว) ไม่สามารถแชร์ลิงก์สาธารณะได้', 'error');
      return;
    }
    const shareUrl = `${window.location.origin}${window.location.pathname}?release=${encodeURIComponent(rel.id)}`;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl);
      } else {
        const ta = document.createElement('textarea');
        ta.value = shareUrl;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast('คัดลอกลิงก์สำหรับแชร์เรียบร้อยแล้ว', 'success');
    } catch (_) {
      showToast('คัดลอกลิงก์สำเร็จ: ' + shareUrl, 'info');
    }
  }

  function getCachedAvatarImage(release, avatarUrl) {
    let img = AppState.avatarImageCache.get(avatarUrl);
    if (!img) {
      img = new Image();
      img.addEventListener('load', () => {
        if (AppState.live.souvenirRelease && AppState.live.souvenirRelease.id === release.id) renderSouvenirCanvas(release);
      }, { once: true });
      img.src = appPath(avatarUrl);
      AppState.avatarImageCache.set(avatarUrl, img);
    }
    return img;
  }

  function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight) {
    const chars = Array.from(text);
    let line = '';
    let curY = y;
    for (let i = 0; i < chars.length; i++) {
      const testLine = line + chars[i];
      if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
        ctx.fillText(line, x, curY);
        line = chars[i];
        curY += lineHeight;
      } else {
        line = testLine;
      }
    }
    if (line) ctx.fillText(line, x, curY);
  }

  // Souvenir Modal
  on('btn-close-souvenir-modal', 'click', () => {
    document.getElementById('modal-souvenir').classList.add('hidden');
  });
  on('btn-download-souvenir-png', 'click', () => downloadSouvenirPng());
  on('btn-share-souvenir-link', 'click', () => copySouvenirShareLink());

  return { openSouvenirModal, getCachedAvatarImage };
}
