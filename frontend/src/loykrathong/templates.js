/**
 * Detailed 2D Canvas & SVG Vector Artwork Renderer for:
 * - 6 Krathong Templates (with customizable flower color, ornament style, and candle glow)
 * - 5 Lantern Templates (with customizable shape, body color, inner light color, and traditional pattern)
 * - 6 Default Illustrated Avatars
 */
(function (root) {
  const DEFAULT_AVATAR_META = {
    avatar_mascot: { label: 'น้อง Aconnii', bg: '#1e3a8a', accent: '#ef4444', icon: '🎧', isMascotImage: true },
    avatar_lotus: { label: 'บัวทิพย์', bg: '#4c1d95', accent: '#f472b6', icon: '🪷' },
    avatar_moon: { label: 'จันทร์เพ็ญ', bg: '#1e3a8a', accent: '#fde047', icon: '🌕' },
    avatar_lantern: { label: 'โคมทอง', bg: '#7c2d12', accent: '#fb923c', icon: '🏮' },
    avatar_star: { label: 'ดาราพราย', bg: '#312e81', accent: '#38bdf8', icon: '✨' },
    avatar_water: { label: 'สายชล', bg: '#064e3b', accent: '#34d399', icon: '🌊' },
    avatar_cat: { label: 'วิฬาร์มงคล', bg: '#581c87', accent: '#fbbf24', icon: '🐱' },
  };

  const ORNAMENT_LABELS = {
    mascot_topper: '🎧 น้อง Aconnii (เอ-คอน-นิ)',
    marigold_garland: 'มาลัยดาวเรืองมงคล',
    jasmine_crown: 'มาลัยมะลิซ้อน',
    gold_chada: 'ยอดชฎาทองคำ',
    swan_prow: 'หัวหงส์สุพรรณ',
    pearl_ring: 'สังวาลไข่มุกจันทรา',
    lotus_bud: 'บัวตูมสัตตบงกช',
    naga_crest: 'กนกนาคราช',
    orchid_spray: 'ช่อกล้วยไม้ป่า',
    starlight_gems: 'มณีดาราพราย',
    carp_charm: 'ปลาตะเพียนสานมงคล',
  };

  const LANTERN_SHAPES = {
    cylinder_tall: 'ทรงกระบอกยี่เป็งล้านนา',
    balloon_round: 'ทรงบอลลูนจันทรา',
    diamond_lanna: 'ทรงเพชรโคมผัดล้านนา',
    lotus_lantern: 'ทรงดอกบัวสวรรค์',
    octagon_pavilion: 'ทรงมณฑปแปดเหลี่ยม',
  };

  const LANTERN_PATTERNS = {
    company_mascot: '🎧 ลายน้อง Aconnii (เอ-คอน-นิ)',
    lanna_floral: 'ลายดอกไม้ล้านนาโบราณ',
    full_moon_crane: 'ลายนกกระเรียนชมจันทร์',
    thai_kanok: 'ลายกนกเปลวทอง',
    constellation: 'ลายกลุ่มดาวราตรี',
    minimal_gold: 'ลายขอบทองมินิมอล',
  };

  /**
   * Renders a customized Krathong onto a 2D Canvas context centered at (cx, cy) with given radius scale.
   */
  function drawKrathongOnCanvas(ctx, cx, cy, scale, template, customization, timeSec, lowFx) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    const asset = (template && template.asset) || {};
    const baseColor = asset.baseColor || '#1f6f43';
    const rimColor = asset.rimColor || '#2ea362';
    const petalCount = asset.petalCount || 12;
    const flowerColor = (customization && customization.flowerColor) || '#fbbf24';
    const candleColor = (customization && customization.candleColor) || '#fb923c';
    const ornamentType = (customization && customization.ornamentType) || 'marigold_garland';

    const flicker = lowFx ? 1 : 0.92 + Math.sin(timeSec * 8 + cx * 0.1) * 0.08;

    // 1. Water reflection glow beneath Krathong
    if (!lowFx) {
      const reflGrad = ctx.createRadialGradient(0, 18, 4, 0, 22, 54);
      reflGrad.addColorStop(0, hexWithAlpha(candleColor, 0.45 * flicker));
      reflGrad.addColorStop(0.5, hexWithAlpha(flowerColor, 0.22));
      reflGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = reflGrad;
      ctx.beginPath();
      ctx.ellipse(0, 20, 52, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Water ripples
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.28)';
    ctx.lineWidth = 1.4;
    const rippleExpand = lowFx ? 0 : (timeSec * 12) % 14;
    ctx.beginPath();
    ctx.ellipse(0, 14, 38 + rippleExpand, 10 + rippleExpand * 0.25, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 3. Base banana-trunk / coconut / bread vessel
    ctx.fillStyle = baseColor;
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 10, 34, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 4. Outer & inner lotus petals (Krathong folded leaves)
    for (let layer = 0; layer < 2; layer++) {
      const count = layer === 0 ? petalCount : Math.max(6, Math.floor(petalCount * 0.75));
      const rx = layer === 0 ? 34 : 25;
      const ry = layer === 0 ? 11 : 8;
      const petalH = layer === 0 ? 18 : 15;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (layer * Math.PI) / count;
        const px = Math.cos(angle) * rx;
        const py = Math.sin(angle) * ry + (layer === 0 ? 4 : 1);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(angle * 0.18);
        ctx.fillStyle = layer === 0 ? baseColor : rimColor;
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(-7, 4);
        ctx.quadraticCurveTo(0, -petalH, 7, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. Flower ring topping
    const flowerDots = 10;
    for (let i = 0; i < flowerDots; i++) {
      const a = (i / flowerDots) * Math.PI * 2;
      const fx = Math.cos(a) * 20;
      const fy = Math.sin(a) * 6 + 1;
      ctx.fillStyle = i % 2 === 0 ? flowerColor : '#ffffff';
      ctx.beginPath();
      ctx.arc(fx, fy, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(fx, fy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    const showMascot = ornamentType === 'mascot_topper';
    const mascotImg = typeof document !== 'undefined' ? document.getElementById('festival-mascot-asset') : null;
    if (ornamentType === 'swan_prow') {
      // Golden swan prow.
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-28, 6);
      ctx.bezierCurveTo(-48, -6, -44, -28, -28, -30);
      ctx.quadraticCurveTo(-20, -30, -22, -22);
      ctx.stroke();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.moveTo(-22, -26);
      ctx.lineTo(-13, -24);
      ctx.lineTo(-22, -21);
      ctx.closePath();
      ctx.fill();
    } else if (ornamentType === 'gold_chada') {
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-14, 2);
      ctx.lineTo(-10, -8);
      ctx.lineTo(-6, -16);
      ctx.lineTo(0, -30);
      ctx.lineTo(6, -16);
      ctx.lineTo(10, -8);
      ctx.lineTo(14, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, -8, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (ornamentType === 'marigold_garland') {
      for (const [gx, gy] of [[-22, 4], [-15, 8], [-8, 10], [0, 11], [8, 10], [15, 8], [22, 4]]) {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(gx, gy, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(gx, gy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.2;
      for (const dx of [-5, 0, 5]) {
        ctx.beginPath();
        ctx.moveTo(dx, 11);
        ctx.lineTo(dx, 18);
        ctx.stroke();
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.arc(dx, 19, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (ornamentType === 'jasmine_crown') {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const jx = Math.cos(a) * 16;
        const jy = 2 + Math.sin(a) * 6;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(jx, jy, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(jx, jy, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (ornamentType === 'pearl_ring') {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const px = Math.cos(a) * 24;
        const py = 4 + Math.sin(a) * 8;
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(px, py, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px - 0.8, py - 0.8, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (ornamentType === 'lotus_bud') {
      ctx.fillStyle = '#f472b6';
      ctx.strokeStyle = '#fce7f3';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.quadraticCurveTo(-15, -10, 0, -30);
      ctx.quadraticCurveTo(15, -10, 0, 4);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.quadraticCurveTo(-7, -12, 0, -26);
      ctx.quadraticCurveTo(7, -12, 0, 2);
      ctx.fillStyle = '#fbcfe8';
      ctx.fill();
      ctx.stroke();
    } else if (ornamentType === 'naga_crest') {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-25, 5);
      ctx.quadraticCurveTo(-12, -4, -18, -17);
      ctx.quadraticCurveTo(-24, -30, -8, -28);
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(-8, -28, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(-12, -30);
      ctx.lineTo(-15, -37);
      ctx.lineTo(-7, -32);
      ctx.lineTo(-2, -37);
      ctx.lineTo(-4, -29);
      ctx.closePath();
      ctx.fill();
    } else if (ornamentType === 'orchid_spray') {
      for (const [ox, oy] of [[-20, -6], [-14, -12], [-10, -4], [20, -6], [14, -12], [10, -4]]) {
        ctx.fillStyle = '#d946ef';
        ctx.beginPath();
        ctx.arc(ox, oy, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fae8ff';
        ctx.beginPath();
        ctx.arc(ox, oy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (ornamentType === 'starlight_gems') {
      for (const [gx, gy, color] of [[-22, -4, '#38bdf8'], [-12, 6, '#c084fc'], [12, 6, '#f472b6'], [22, -4, '#38bdf8']]) {
        ctx.fillStyle = color;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(gx, gy - 5);
        ctx.lineTo(gx + 4, gy);
        ctx.lineTo(gx, gy + 5);
        ctx.lineTo(gx - 4, gy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (ornamentType === 'carp_charm') {
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.ellipse(-15, -3, 8, 4.5, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-22, -4);
      ctx.lineTo(-27, -8);
      ctx.lineTo(-26, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.ellipse(15, -3, 8, 4.5, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(22, -4);
      ctx.lineTo(27, -8);
      ctx.lineTo(26, 0);
      ctx.closePath();
      ctx.fill();
    }

    // 7. Incense and candle sit to the right when a mascot is present.
    ctx.save();
    if (showMascot) ctx.translate(21, 0);
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1.3;
    for (const dx of [-5, -2, 3]) {
      ctx.beginPath();
      ctx.moveTo(dx, 0);
      ctx.lineTo(dx * 1.4, -24);
      ctx.stroke();
      // Tiny glowing incense tip
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(dx * 1.4, -24, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Candle body
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(-3.2, -20, 6.4, 20);

    // Candle halo & flame
    if (!lowFx) {
      const halo = ctx.createRadialGradient(0, -28, 2, 0, -28, 26);
      halo.addColorStop(0, hexWithAlpha('#ffffff', 0.95));
      halo.addColorStop(0.35, hexWithAlpha(candleColor, 0.75 * flicker));
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, -28, 26, 0, Math.PI * 2);
      ctx.fill();
    }

    const flameSway = lowFx ? 0 : Math.sin(timeSec * 10 + cx) * 1.8;
    ctx.fillStyle = candleColor;
    ctx.beginPath();
    ctx.moveTo(0, -21);
    ctx.quadraticCurveTo(-5, -28, flameSway, -36 * flicker);
    ctx.quadraticCurveTo(5, -28, 0, -21);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(flameSway * 0.4, -26, 1.8, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Keep the mascot in front of the shifted incense and candle.
    if (showMascot && mascotImg && mascotImg.complete && mascotImg.naturalWidth > 0) {
      const mBob = lowFx ? 0 : Math.sin(timeSec * 4 + cx * 0.1) * 1.5;
      ctx.drawImage(mascotImg, -24, -52 + mBob, 48, 48);
    }

    ctx.restore();
  }

  /**
   * Renders a customized Sky Lantern onto a 2D Canvas context centered at (cx, cy) with given scale.
   */
  function drawLanternOnCanvas(ctx, cx, cy, scale, template, customization, timeSec, lowFx) {
    ctx.save();
    ctx.translate(cx, cy);
    const sway = lowFx ? 0 : Math.sin(timeSec * 1.8 + cx * 0.05) * 0.055;
    ctx.rotate(sway);
    ctx.scale(scale, scale);

    const asset = (template && template.asset) || {};
    const shape = (customization && customization.shape) || asset.shape || 'cylinder_tall';
    const bodyColor = (customization && customization.bodyColor) || asset.defaultBodyColor || '#f59e0b';
    const lightColor = (customization && customization.innerLightColor) || asset.defaultLightColor || '#fef08a';
    const pattern = (customization && customization.pattern) || 'lanna_floral';

    const pulse = lowFx ? 1 : 0.92 + Math.sin(timeSec * 5 + cy * 0.04) * 0.08;

    // 1. Outer atmospheric aura
    if (!lowFx) {
      const aura = ctx.createRadialGradient(0, 0, 6, 0, 0, 48);
      aura.addColorStop(0, hexWithAlpha(lightColor, 0.65 * pulse));
      aura.addColorStop(0.5, hexWithAlpha(bodyColor, 0.28));
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Lantern paper silhouette path by shape
    const grad = ctx.createLinearGradient(0, -30, 0, 26);
    grad.addColorStop(0, bodyColor);
    grad.addColorStop(0.65, hexWithAlpha(bodyColor, 0.92));
    grad.addColorStop(1, lightColor);

    ctx.fillStyle = grad;
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    if (shape === 'diamond_lanna') {
      ctx.moveTo(0, -32);
      ctx.lineTo(24, -4);
      ctx.lineTo(14, 24);
      ctx.lineTo(-14, 24);
      ctx.lineTo(-24, -4);
      ctx.closePath();
    } else if (shape === 'balloon_round') {
      ctx.moveTo(-14, 22);
      ctx.bezierCurveTo(-28, 6, -26, -28, 0, -30);
      ctx.bezierCurveTo(26, -28, 28, 6, 14, 22);
      ctx.closePath();
    } else if (shape === 'lotus_lantern') {
      ctx.moveTo(-15, 22);
      ctx.quadraticCurveTo(-28, 4, -18, -22);
      ctx.quadraticCurveTo(0, -34, 18, -22);
      ctx.quadraticCurveTo(28, 4, 15, 22);
      ctx.closePath();
    } else if (shape === 'octagon_pavilion') {
      ctx.moveTo(-12, -28);
      ctx.lineTo(12, -28);
      ctx.lineTo(22, -12);
      ctx.lineTo(18, 14);
      ctx.lineTo(12, 24);
      ctx.lineTo(-12, 24);
      ctx.lineTo(-18, 14);
      ctx.lineTo(-22, -12);
      ctx.closePath();
    } else {
      // cylinder_tall (Classic Yi Peng)
      ctx.moveTo(-16, -26);
      ctx.quadraticCurveTo(0, -32, 16, -26);
      ctx.lineTo(14, 22);
      ctx.quadraticCurveTo(0, 26, -14, 22);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();

    // 3. Structural ribs & Decorative pattern overlay
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-14, -10);
    ctx.lineTo(14, -10);
    ctx.moveTo(-14, 6);
    ctx.lineTo(14, 6);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    const mascotLanternImg = typeof document !== 'undefined' ? document.getElementById('festival-mascot-asset') : null;
    if (pattern === 'company_mascot' && mascotLanternImg && mascotLanternImg.complete && mascotLanternImg.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, -4, 13, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fill();
      ctx.drawImage(mascotLanternImg, -13, -17, 26, 26);
      ctx.restore();
    } else if (pattern === 'lanna_floral') {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 5, -2 + Math.sin(a) * 5, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (pattern === 'constellation') {
      ctx.fillRect(-6, -8, 2, 2);
      ctx.fillRect(5, -12, 2, 2);
      ctx.fillRect(0, -2, 2.5, 2.5);
      ctx.fillRect(-4, 4, 2, 2);
    } else if (pattern === 'full_moon_crane') {
      ctx.beginPath();
      ctx.arc(0, -4, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (pattern === 'thai_kanok') {
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.quadraticCurveTo(7, -2, 0, 5);
      ctx.quadraticCurveTo(-7, -2, 0, -12);
      ctx.fill();
    }

    // 4. Hanging Lanna gold tassels
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-10, 23);
    ctx.lineTo(-12, 33);
    ctx.moveTo(10, 23);
    ctx.lineTo(12, 33);
    ctx.stroke();

    // 5. Inner burner core flame at base rim
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 18, 5 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = lightColor;
    ctx.beginPath();
    ctx.arc(0, 15, 9 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function hexWithAlpha(hex, alpha) {
    const clean = String(hex || '#fbbf24').replace('#', '');
    if (clean.length !== 6) return `rgba(251, 191, 36, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16) || 251;
    const g = parseInt(clean.slice(2, 4), 16) || 191;
    const b = parseInt(clean.slice(4, 6), 16) || 36;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  const SPECIAL_TEMPLATE_NAMES = {
    krathong_company_mascot: 'กระทงน้อง Aconnii (เอ-คอน-นิ)',
    lantern_company_mascot: 'โคมลอยน้อง Aconnii (เอ-คอน-นิ) ส่งสุข',
  };
  const templateDisplayName = (tpl) => SPECIAL_TEMPLATE_NAMES[tpl?.id] || tpl?.name || '';

  // Static art defaults support canvas rendering before the API returns; writes always use the backend.
  const DEFAULT_TEMPLATES = [
  {
    id: 'krathong_company_mascot',
    type: 'KRATHONG',
    name: 'กระทงน้อง Aconnii (เอ-คอน-นิ)',
    nameEn: 'Aconnii Mascot Special Krathong',
    description: 'กระทงรุ่นพิเศษประดับตุ๊กตามาสคอตประจำองค์กรสุดน่ารัก พร้อมกลีบบัวเรืองแสงและเทียนมงคล',
    sortOrder: 0,
    isActive: true,
    asset: {
      baseStyle: 'mascot_special',
      baseColor: '#1d4ed8',
      rimColor: '#ef4444',
      petalCount: 14,
    },
    customizationOptions: {
      flowerColors: ['#fbbf24', '#ef4444', '#60a5fa', '#ffffff', '#f472b6'],
      ornamentTypes: ['mascot_topper', 'marigold_garland', 'jasmine_crown', 'starlight_gems'],
      candleColors: ['#fde047', '#fb923c', '#60a5fa'],
    },
  },
  {
    id: 'lantern_company_mascot',
    type: 'LANTERN',
    name: 'โคมลอยน้อง Aconnii (เอ-คอน-นิ) ส่งสุข',
    nameEn: 'Aconnii Mascot Sky Lantern',
    description: 'โคมลอยรุ่นพิเศษสกรีนลายมาสคอตประจำองค์กร ส่องแสงแห่งรอยยิ้มและความสามัคคีขึ้นสู่ท้องฟ้า',
    sortOrder: 0,
    isActive: true,
    asset: {
      shape: 'balloon_round',
      defaultBodyColor: '#2563eb',
      defaultLightColor: '#fef08a',
    },
    customizationOptions: {
      shapes: ['balloon_round', 'cylinder_tall', 'diamond_lanna', 'lotus_lantern'],
      bodyColors: ['#2563eb', '#ef4444', '#f59e0b', '#ec4899', '#7c3aed'],
      innerLightColors: ['#fef08a', '#ffffff', '#fb923c'],
      patterns: ['company_mascot', 'lanna_floral', 'constellation', 'thai_kanok'],
    },
  },
    {
      id: 'krathong_banana_classic',
      type: 'KRATHONG',
      name: 'กระทงใบตองกลีบบัวโบราณ',
      nameEn: 'Classic Banana Leaf Lotus',
      description: 'กระทงใบตองพับกลีบบัวประณีต ประดับดอกดาวเรืองและธูปเทียนหอมมงคล',
      sortOrder: 1,
      isActive: true,
      asset: { baseStyle: 'banana_leaf_lotus', baseColor: '#1f6f43', rimColor: '#2ea362', petalCount: 12 },
      customizationOptions: {
        flowerColors: ['#f59e0b', '#f472b6', '#ffffff', '#a855f7', '#ef4444'],
        ornamentTypes: ['marigold_garland', 'jasmine_crown', 'gold_chada', 'swan_prow'],
        candleColors: ['#fb923c', '#fde047', '#f472b6', '#60a5fa'],
      },
    },
    {
      id: 'krathong_pink_lotus',
      type: 'KRATHONG',
      name: 'กระทงบัวหลวงสีชมพูทิพย์',
      nameEn: 'Celestial Pink Lotus',
      description: 'กระทงกลีบบัวหลวงสีชมพูอ่อน เรืองแสงนวลตาบนผืนน้ำยามค่ำคืน',
      sortOrder: 2,
      isActive: true,
      asset: { baseStyle: 'blooming_lotus', baseColor: '#db2777', rimColor: '#f9a8d4', petalCount: 16 },
      customizationOptions: {
        flowerColors: ['#f472b6', '#ffffff', '#fbbf24', '#c084fc'],
        ornamentTypes: ['jasmine_crown', 'pearl_ring', 'gold_chada', 'lotus_bud'],
        candleColors: ['#fde047', '#fb923c', '#f472b6'],
      },
    },
    {
      id: 'krathong_royal_gold',
      type: 'KRATHONG',
      name: 'กระทงสุพรรณหงส์ทองคำ',
      nameEn: 'Golden Royal Kinnaree',
      description: 'กระทงทรงเครื่องลายไทยสีทองอร่าม ส่องประกายระยิบระยับดั่งงานศิลป์ราชสำนัก',
      sortOrder: 3,
      isActive: true,
      asset: { baseStyle: 'royal_gold_boat', baseColor: '#b45309', rimColor: '#fbbf24', petalCount: 14 },
      customizationOptions: {
        flowerColors: ['#fbbf24', '#ffffff', '#ef4444', '#f472b6'],
        ornamentTypes: ['swan_prow', 'gold_chada', 'marigold_garland', 'naga_crest'],
        candleColors: ['#fde047', '#fb923c', '#ffffff'],
      },
    },
    {
      id: 'krathong_coconut_shell',
      type: 'KRATHONG',
      name: 'กระทงกะลามะพร้าวสายรักษ์โลก',
      nameEn: 'Eco Coconut Shell',
      description: 'กระทงกะลาขัดเงาแกะสลักลายดาว ประดับดอกกล้วยไม้ป่าและเทียนขี้ผึ้งแท้',
      sortOrder: 4,
      isActive: true,
      asset: { baseStyle: 'coconut_bowl', baseColor: '#78350f', rimColor: '#d97706', petalCount: 8 },
      customizationOptions: {
        flowerColors: ['#a855f7', '#fbbf24', '#ffffff', '#f472b6'],
        ornamentTypes: ['orchid_spray', 'jasmine_crown', 'marigold_garland'],
        candleColors: ['#fb923c', '#fde047', '#34d399'],
      },
    },
    {
      id: 'krathong_crystal_moon',
      type: 'KRATHONG',
      name: 'กระทงแก้วจันทราเวทมนตร์',
      nameEn: 'Moonlight Crystal Lotus',
      description: 'กระทงกลีบแก้วใสสะท้อนแสงจันทร์วันเพ็ญ เปล่งประกายสีฟ้าม่วงแฟนตาซี',
      sortOrder: 5,
      isActive: true,
      asset: { baseStyle: 'crystal_lotus', baseColor: '#4338ca', rimColor: '#818cf8', petalCount: 16 },
      customizationOptions: {
        flowerColors: ['#60a5fa', '#c084fc', '#ffffff', '#f472b6'],
        ornamentTypes: ['starlight_gems', 'pearl_ring', 'jasmine_crown'],
        candleColors: ['#60a5fa', '#fde047', '#c084fc', '#fb923c'],
      },
    },
    {
      id: 'krathong_bread_carp',
      type: 'KRATHONG',
      name: 'กระทงขนมปังปลาตะเพียนมงคล',
      nameEn: 'Lucky Carp Bread Krathong',
      description: 'กระทงขนมปังอบหอมปั้นลายเกล็ดปลาตะเพียนและดอกไม้มงคล เป็นมิตรต่อสายน้ำ',
      sortOrder: 6,
      isActive: true,
      asset: { baseStyle: 'bread_carp', baseColor: '#d97706', rimColor: '#fcd34d', petalCount: 10 },
      customizationOptions: {
        flowerColors: ['#fbbf24', '#f472b6', '#ef4444', '#ffffff'],
        ornamentTypes: ['carp_charm', 'marigold_garland', 'jasmine_crown'],
        candleColors: ['#fb923c', '#fde047'],
      },
    },
    {
      id: 'lantern_yipeng_classic',
      type: 'LANTERN',
      name: 'โคมยี่เป็งล้านนาคลาสสิก',
      nameEn: 'Classic Lanna Yi Peng',
      description: 'โคมกระดาษสาทรงกระบอกสูงแบบล้านนาดั้งเดิม ส่องแสงสีทองอบอุ่นสู่ฟากฟ้า',
      sortOrder: 1,
      isActive: true,
      asset: { shape: 'cylinder_tall', defaultBodyColor: '#f59e0b', defaultLightColor: '#fef08a' },
      customizationOptions: {
        shapes: ['cylinder_tall', 'balloon_round', 'diamond_lanna', 'lotus_lantern'],
        bodyColors: ['#f59e0b', '#fb923c', '#f472b6', '#fef3c7', '#a855f7'],
        innerLightColors: ['#fef08a', '#fb923c', '#fbcfe8', '#ffffff'],
        patterns: ['lanna_floral', 'full_moon_crane', 'thai_kanok', 'constellation', 'minimal_gold'],
      },
    },
    {
      id: 'lantern_celestial_lotus',
      type: 'LANTERN',
      name: 'โคมบัวสวรรค์ชมพูพาสเทล',
      nameEn: 'Celestial Pink Lotus Lantern',
      description: 'โคมลอยทรงกลีบบัวสีชมพูละมุน ประดับลวดลายดอกไม้สวรรค์และพู่ห้อยสีทอง',
      sortOrder: 2,
      isActive: true,
      asset: { shape: 'lotus_lantern', defaultBodyColor: '#ec4899', defaultLightColor: '#fce7f3' },
      customizationOptions: {
        shapes: ['lotus_lantern', 'balloon_round', 'cylinder_tall'],
        bodyColors: ['#ec4899', '#f472b6', '#c084fc', '#fb923c', '#fde047'],
        innerLightColors: ['#fef08a', '#fce7f3', '#fb923c'],
        patterns: ['lanna_floral', 'thai_kanok', 'minimal_gold', 'constellation'],
      },
    },
    {
      id: 'lantern_diamond_royal',
      type: 'LANTERN',
      name: 'โคมผัดล้านนาทรงเพชรทองคำ',
      nameEn: 'Royal Diamond Lanna Lantern',
      description: 'โคมทรงเหลี่ยมเพชรประดับฉลุลายคำล้านนา ส่องประกายโดดเด่นกลางหมู่ดาว',
      sortOrder: 3,
      isActive: true,
      asset: { shape: 'diamond_lanna', defaultBodyColor: '#d97706', defaultLightColor: '#fde047' },
      customizationOptions: {
        shapes: ['diamond_lanna', 'cylinder_tall', 'octagon_pavilion'],
        bodyColors: ['#d97706', '#b45309', '#ef4444', '#7c3aed', '#f59e0b'],
        innerLightColors: ['#fde047', '#fb923c', '#ffffff'],
        patterns: ['thai_kanok', 'lanna_floral', 'full_moon_crane', 'minimal_gold'],
      },
    },
    {
      id: 'lantern_starlight_nebula',
      type: 'LANTERN',
      name: 'โคมดาราจักรราตรีสีม่วงคราม',
      nameEn: 'Starlight Nebula Lantern',
      description: 'โคมทรงบอลลูนโค้งมนไล่เฉดสีม่วงครามและทอง สลักลายกลุ่มดาวแห่งความหวัง',
      sortOrder: 4,
      isActive: true,
      asset: { shape: 'balloon_round', defaultBodyColor: '#7c3aed', defaultLightColor: '#fde047' },
      customizationOptions: {
        shapes: ['balloon_round', 'cylinder_tall', 'diamond_lanna'],
        bodyColors: ['#7c3aed', '#4f46e5', '#db2777', '#f59e0b'],
        innerLightColors: ['#fde047', '#c4b5fd', '#fb923c', '#ffffff'],
        patterns: ['constellation', 'full_moon_crane', 'lanna_floral', 'minimal_gold'],
      },
    },
    {
      id: 'lantern_octagon_Auspicious',
      type: 'LANTERN',
      name: 'โคมแปดเหลี่ยมมงคลแปดทิศ',
      nameEn: 'Auspicious Octagon Lantern',
      description: 'โคมทรงมณฑปแปดเหลี่ยม สื่อถึงความเจริญรุ่งเรืองและความร่มเย็นเป็นสุขทั้งแปดทิศ',
      sortOrder: 5,
      isActive: true,
      asset: { shape: 'octagon_pavilion', defaultBodyColor: '#ea580c', defaultLightColor: '#fef08a' },
      customizationOptions: {
        shapes: ['octagon_pavilion', 'cylinder_tall', 'diamond_lanna'],
        bodyColors: ['#ea580c', '#f59e0b', '#dc2626', '#db2777'],
        innerLightColors: ['#fef08a', '#fb923c', '#ffffff'],
        patterns: ['thai_kanok', 'full_moon_crane', 'lanna_floral', 'minimal_gold'],
      },
    },
  ];


  root.LKArtwork = {
    templateDisplayName,
    getDefaultTemplates: () => DEFAULT_TEMPLATES.map(template => ({...template})),
    DEFAULT_AVATAR_META,
    ORNAMENT_LABELS,
    LANTERN_SHAPES,
    LANTERN_PATTERNS,
    drawKrathongOnCanvas,
    drawLanternOnCanvas,
    hexWithAlpha,
  };
})(typeof window !== 'undefined' ? window : globalThis);
