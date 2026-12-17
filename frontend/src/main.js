(function () {
  'use strict';

  let Artwork = window.LKArtwork || null;
  const appBase = document.querySelector('meta[name="app-base-path"]')?.content || '';
  const platformTitle = document.title;
  const originalPageTitle = 'Loy Krathong Online — Aconnect คืนแห่งคำอธิษฐาน | Virtual Festival';
  const appPath = (path) => path.startsWith('/api/') ? appBase + path : path;
  const staticPath = (path) => appBase + path;
  const SPECIAL_TEMPLATE_NAMES = {
    krathong_company_mascot: 'กระทงน้อง Aconnii (เอ-คอน-นิ)',
    lantern_company_mascot: 'โคมลอยน้อง Aconnii (เอ-คอน-นิ) ส่งสุข',
  };
  const templateDisplayName = (tpl) => SPECIAL_TEMPLATE_NAMES[tpl?.id] || tpl?.name || '';

  // Static art defaults support canvas rendering before the API returns; writes always use the backend.
  const getDefaultTemplates = () => [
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

  const DEFAULT_FESTIVAL = {
    id: 'fest_loy_krathong_v1',
    title: 'Loy Krathong Online — Aconnect คืนแห่งคำอธิษฐาน',
    subtitle: 'เทศกาลลอยกระทงและปล่อยโคมลอยออนไลน์ภายในองค์กร',
    status: 'OPEN',
    settings: { maxSceneObjectsDesktop: 32, maxSceneObjectsMobile: 16, animationDurationSec: 90, myReleasePrioritySec: 90 },
  };
  const LEGACY_FESTIVAL_TITLE = 'Loy Krathong Online — คืนแห่งคำอธิษฐาน';

  function festivalDisplayTitle(title) {
    return !title || title === LEGACY_FESTIVAL_TITLE ? DEFAULT_FESTIVAL.title : title;
  }

  // ==================== APPLICATION STATE ====================
  const AppState = {
    backendOnline: false,
    currentView: 'loading', // 'loading' | 'home' | 'creator' | 'live' | 'my-wishes' | 'admin' | 'xmas'
    activeEventId: null,
    selectedLandingPage: null,
    festivalModuleActive: false,
    festival: null,
    accessGranted: true,
    guestSession: {
      myKrathongCount: 0,
      myLanternCount: 0,
      canReleaseKrathong: true,
      canReleaseLantern: true,
    },
    stats: {},
    templates: [],
    creator: {
      type: 'KRATHONG',
      templateId: 'krathong_company_mascot',
      customization: {
        flowerColor: '#f59e0b',
        ornamentType: 'mascot_topper',
        candleColor: '#fb923c',
        shape: 'cylinder_tall',
        bodyColor: '#f59e0b',
        innerLightColor: '#fef08a',
        pattern: 'company_mascot',
      },
      nickname: '',
      employeeId: '',
      defaultAvatarId: 'avatar_mascot',
      uploadedAvatarAssetId: null,
      uploadedAvatarDataUrl: null,
      rawUploadImageElement: null,
      cropZoom: 1,
      cropX: 0,
      cropY: 0,
      avatarConsent: false,
      wishText: '',
      visibility: 'PUBLIC',
      submitting: false,
      pendingIdempotencyKey: null,
      pendingSubmissionSignature: null,
    },
    live: {
      itemsMap: new Map(), // releaseId -> sceneObject
      showLabels: true,
      lowFx: window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      audioEnabled: false,
      priorityReleaseId: null,
      priorityExpiresAt: 0,
      cameraFocusId: null,
      cameraFocusUntil: 0,
      selectedRelease: null,
      souvenirRelease: null,
      lastPollSeq: 0,
      realtimeEpoch: null,
      seenRealtimeSeq: new Set(),
      lastReleaseSeq: new Map(),
    },
    myReleases: [],
    avatarImageCache: new Map(), // url -> HTMLImageElement
  };

  let activeResolverTimer = null;
  let resolverInFlight = false;
  let moduleGeneration = 0;
  let moduleAbortController = null;
  let moduleLoadPromise = null;
  let moduleLoadingEventId = null;
  let canvasFrame = null;
  let artworkScriptPromise = null;
  let activeLoadError = false;

  const AdminReportState = { view: 'submissions', groupBy: 'guest', submissionsPage: 1, groupsPage: 1, pageSize: 25 };
  const AdminState = { activeEventId: null, selectedManagementEventId: 'loykrathong', section: 'overview', managementPanel: 'dashboard', loaded: new Set(), events: [], moderationPage: 1, moderationPageSize: 50, requestController: null, routeRequestId: 0, moderationRequestId: 0, reportRequestId: 0, auditRequestId: 0, globalSettingsRequestId: 0 };
  const AdminAuditState = { scope: 'all', eventId: null, offset: 0, limit: 50, total: 0 };

  // ==================== TOAST NOTIFICATIONS ====================
  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    const colorClasses =
      type === 'error'
        ? 'border-rose-400/60 bg-rose-950/95 text-rose-100'
        : type === 'success'
        ? 'border-emerald-400/60 bg-emerald-950/95 text-emerald-100'
        : 'border-amber-400/60 bg-slate-900/95 text-amber-100';
    el.className = `pointer-events-auto px-4 py-3 rounded-2xl border shadow-xl text-xs sm:text-sm font-medium transition-all duration-300 ${colorClasses}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 300);
    }, 3600);
  }

  // ==================== WEB AUDIO SYNTHESIZER (F01 / 5.9) ====================
  const SoundEngine = {
    ctx: null,
    music: null,
    pending: false,
    toggle() {
      if (AppState.live.audioEnabled) {
        AppState.live.audioEnabled = false;
        this.stop();
        this.syncButtons();
        return;
      }
      if (this.pending) return;
      this.pending = true;
      this.start().then((playing) => {
        if (!this.pending) return;
        this.pending = false;
        AppState.live.audioEnabled = playing;
        this.syncButtons();
        if (playing) showToast('🔔 เปิดเสียงดนตรีบรรยากาศคืนวันเพ็ญ', 'info');
      });
    },
    syncButtons() {
      const label = AppState.live.audioEnabled ? '🔊 เปิดเสียง' : '🔇 ปิดเสียง';
      const liveLabel = AppState.live.audioEnabled ? '🔊 เสียง: เปิด' : '🔇 เสียง: ปิด';
      const btnTop = document.getElementById('btn-toggle-audio');
      const btnLive = document.getElementById('btn-live-audio');
      if (btnTop) {
        const icon = btnTop.querySelector('.header-audio-icon');
        const text = btnTop.querySelector('.header-audio-label');
        if (icon && text) {
          icon.textContent = AppState.live.audioEnabled ? '🔊' : '🔇';
          text.textContent = AppState.live.audioEnabled ? 'เปิดเสียง' : 'ปิดเสียง';
          btnTop.setAttribute('aria-label', AppState.live.audioEnabled ? 'เปิดเสียง' : 'ปิดเสียง');
        } else {
          btnTop.textContent = label;
        }
      }
      if (btnLive) btnLive.textContent = liveLabel;
    },
    start() {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx && !this.ctx) this.ctx = new AudioCtx();
        if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        if (!this.music) {
          this.music = new Audio(`${appBase}/assets/events/loykrathong/audio/loykrathong-bgm.mp3`);
          this.music.loop = true;
          this.music.volume = 0.3;
          this.music.preload = 'none';
          this.music.addEventListener('error', () => this.handlePlaybackFailure());
        }
        return this.music.play().then(() => true, () => {
          this.handlePlaybackFailure();
          return false;
        });
      } catch (_) {
        this.handlePlaybackFailure();
        return Promise.resolve(false);
      }
    },
    playChimeNote(freq, gainLevel = 0.06) {
      if (!this.ctx || !AppState.live.audioEnabled) return;
      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(gainLevel, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 2.2);
      } catch (_) {}
    },
    stop() {
      if (this.music) this.music.pause();
    },
    handlePlaybackFailure() {
      const shouldNotify = this.pending || AppState.live.audioEnabled;
      this.pending = false;
      AppState.live.audioEnabled = false;
      this.stop();
      this.syncButtons();
      if (shouldNotify) showToast('ไม่สามารถเล่นไฟล์เพลงพื้นหลังได้', 'error');
    },
  };

  // ==================== BACKEND API CLIENT ====================
  async function apiRequest(endpoint, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = {
      ...(options.headers || {}),
    };
    if (options.jsonBody !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    try {
      const targetUrl = appPath(endpoint);
      const isFestivalModuleRequest = /^\/api\/(festival|templates|releases|me\/releases|uploads|realtime)(\/|\?|$)/.test(endpoint);
      const resp = await window.fetch(targetUrl, {
        method,
        headers,
        body: options.jsonBody !== undefined ? JSON.stringify(options.jsonBody) : options.body,
        credentials: 'same-origin',
        signal: options.signal || (isFestivalModuleRequest && AppState.festivalModuleActive ? moduleAbortController?.signal : undefined),
      });
      let data;
      try {
        data = await resp.json();
      } catch (_) {
        AppState.backendOnline = resp.status < 500;
        updateConnectionBadge(AppState.backendOnline);
        const message = resp.status === 413
          ? 'คำขอมีขนาดใหญ่เกินกว่าระบบรับได้ (HTTP 413)'
          : resp.ok ? 'ระบบตอบกลับข้อมูลไม่ถูกต้อง กรุณาลองอีกครั้ง' : `ระบบตอบกลับ HTTP ${resp.status}`;
        const err = new Error(message);
        err.status = resp.status || 502;
        throw err;
      }
      AppState.backendOnline = true;
      updateConnectionBadge(true);
      if (!resp.ok) {
        const err = new Error(data.error || `HTTP ${resp.status}`);
        err.status = resp.status;
        err.payload = data;
        throw err;
      }
      return data;
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      if (err.status) throw err;
      AppState.backendOnline = false;
      updateConnectionBadge(false);
      throw new Error('ไม่สามารถเชื่อมต่อระบบได้ กรุณาตรวจสอบเครือข่ายแล้วลองอีกครั้ง');
    }
  }

  function updateConnectionBadge(online) {
    const el = document.getElementById('nav-connection-status');
    if (!el) return;
    if (online) {
      el.textContent = '● เชื่อมต่อระบบสด';
      el.className = 'text-emerald-300/90';
    } else {
      el.textContent = '● ไม่สามารถเชื่อมต่อระบบได้';
      el.className = 'text-amber-300/90';
    }
  }

  // ==================== VIEW SWITCHING & NAVIGATION ====================
  function exitLiveFullscreen() {
    const liveView = document.getElementById('view-live');
    if (document.fullscreenElement === liveView) document.exitFullscreen?.().catch(() => {});
  }

  function switchView(viewName) {
    if (viewName === 'home' && AppState.activeEventId === 'xmas-2027') viewName = 'xmas';
    if (viewName !== 'admin' && AppState.currentView === 'admin') cancelAdminRouteRequest();
    if (viewName !== 'live') exitLiveFullscreen();
    window.scrollTo(0, 0);
    document.getElementById('nav-more-group')?.classList.remove('is-open');
    document.getElementById('btn-nav-more')?.setAttribute('aria-expanded', 'false');
    AppState.currentView = viewName;
    const views = {
      home: 'view-home',
      creator: 'view-creator',
      live: 'view-live',
      'my-wishes': 'view-my-wishes',
      admin: 'view-admin',
      xmas: 'view-xmas',
    };
    for (const [k, id] of Object.entries(views)) {
      const el = document.getElementById(id);
      if (el) {
        if (k === viewName) el.classList.remove('hidden');
        else el.classList.add('hidden');
      }
    }
    document.getElementById('site-header')?.classList.toggle('hidden', viewName === 'xmas');
    document.title = viewName === 'xmas' ? platformTitle
      : viewName === 'admin' ? 'Event Admin | Aconnect' : originalPageTitle;

    // Highlight active nav button
    const navMap = {
      home: 'btn-nav-home',
      live: 'btn-nav-live',
      'my-wishes': 'btn-nav-my-wishes',
      admin: 'btn-nav-admin',
    };
    for (const [k, btnId] of Object.entries(navMap)) {
      const btn = document.getElementById(btnId);
      if (!btn) continue;
      const active = k === viewName;
      for (const className of ['bg-amber-400/20', 'text-amber-300', 'border', 'border-amber-400/40']) {
        btn.classList.toggle(className, active);
      }
      btn.classList.toggle('hover:bg-white/10', !active);
      btn.classList.toggle(btnId === 'btn-nav-admin' ? 'text-slate-300' : 'text-slate-200', !active);
    }

    if (viewName === 'live') {
      resizeLiveCanvas();
      refreshLiveFestivalBatch();
    } else if (viewName === 'my-wishes') {
      loadMyWishes();
    } else if (viewName === 'admin') {
      initAdminView();
    } else if (viewName === 'creator') {
      renderCreatorUI();
    }
  }

  function showResolverLoading(message = 'กำลังเข้าสู่กิจกรรม...') {
    activeLoadError = false;
    document.documentElement.classList.add('app-initializing');
    document.getElementById('app-loading-message').textContent = message;
    document.getElementById('app-loading-indicator')?.classList.remove('hidden');
    document.getElementById('app-loading-error')?.classList.add('hidden');
    document.getElementById('app-loading-retry')?.classList.add('hidden');
  }

  function showResolverError(err) {
    activeLoadError = true;
    document.documentElement.classList.add('app-initializing');
    document.getElementById('app-loading-message').textContent = 'ไม่สามารถโหลดกิจกรรมได้';
    document.getElementById('app-loading-indicator')?.classList.add('hidden');
    const error = document.getElementById('app-loading-error');
    if (error) {
      error.textContent = err?.message || 'กรุณาตรวจสอบการเชื่อมต่อ แล้วลองอีกครั้ง';
      error.classList.remove('hidden');
    }
    document.getElementById('app-loading-retry')?.classList.remove('hidden');
  }

  function hideResolverLoading() {
    document.documentElement.classList.remove('app-initializing');
  }

  function loadFestivalArtwork() {
    if (window.LKArtwork) {
      Artwork = window.LKArtwork;
      return Promise.resolve();
    }
    if (!artworkScriptPromise) {
      artworkScriptPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = staticPath('/src/loykrathong/templates.js?v=event-resolver-1');
        script.onload = () => {
          if (!window.LKArtwork) {
            artworkScriptPromise = null;
            return reject(new Error('โหลดส่วนแสดงผลเทศกาลไม่สำเร็จ'));
          }
          Artwork = window.LKArtwork;
          resolve();
        };
        script.onerror = () => {
          artworkScriptPromise = null;
          reject(new Error('โหลดส่วนแสดงผลเทศกาลไม่สำเร็จ'));
        };
        document.head.appendChild(script);
      });
    }
    return artworkScriptPromise;
  }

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

  function stopFestivalRealtimeEngine() {
    realtimeStopped = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (realtimePollTimer) clearInterval(realtimePollTimer);
    if (liveRefreshTimer) clearInterval(liveRefreshTimer);
    reconnectTimer = realtimePollTimer = liveRefreshTimer = null;
    const socket = realtimeSocket;
    realtimeSocket = null;
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
  }

  function clearFestivalModuleState() {
    moduleGeneration += 1;
    moduleAbortController?.abort();
    moduleAbortController = null;
    moduleLoadPromise = null;
    moduleLoadingEventId = null;
    AppState.festivalModuleActive = false;
    AppState.festival = null;
    AppState.templates = [];
    AppState.stats = {};
    AppState.myReleases = [];
    AppState.live.itemsMap.clear();
    AppState.live.selectedRelease = null;
    AppState.live.souvenirRelease = null;
    AppState.live.priorityReleaseId = null;
    AppState.live.priorityExpiresAt = 0;
    AppState.live.lastPollSeq = 0;
    AppState.live.realtimeEpoch = null;
    AppState.live.seenRealtimeSeq.clear();
    AppState.live.lastReleaseSeq.clear();
    AppState.accessGranted = false;
    AppState.guestSession = null;
    stopFestivalRealtimeEngine();
    stopFestivalCanvasLoop();
    SoundEngine.stop();
    document.querySelectorAll('[data-festival-src]').forEach((img) => img.removeAttribute('src'));
  }

  async function loadLoyKrathongModule(generation) {
    const controller = new AbortController();
    moduleAbortController = controller;
    await loadFestivalArtwork();
    if (generation !== moduleGeneration || controller.signal.aborted) return;
    const eventAssets = document.querySelectorAll('[data-festival-src]');
    eventAssets.forEach((img) => { img.src = staticPath(`/${img.dataset.festivalSrc}`); });
    const [festRes, tplRes] = await Promise.all([
      apiRequest('/api/festival', { signal: controller.signal }),
      apiRequest('/api/templates', { signal: controller.signal }),
    ]);
    if (generation !== moduleGeneration || controller.signal.aborted) return;
    AppState.festival = festRes.festival || DEFAULT_FESTIVAL;
    AppState.selectedLandingPage = 'loykrathong';
    AppState.accessGranted = Boolean(festRes.accessGranted);
    AppState.guestSession = festRes.guestSession || AppState.guestSession;
    AppState.stats = festRes.stats || {};
    AppState.templates = Array.isArray(tplRes.templates) && tplRes.templates.length
      ? tplRes.templates : getDefaultTemplates();
    AppState.festivalModuleActive = true;
    syncFestivalHeader();
    renderStatsEverywhere(AppState.stats);
    renderCreatorUI();
    const params = new URLSearchParams(window.location.search);
    const sharedId = params.get('release');
    switchView(sharedId ? 'live' : 'home');
    hideResolverLoading();
    startFestivalCanvasLoop();
    connectRealtimeEngine();
    if (sharedId) {
      try {
        const res = await apiRequest(`/api/releases/${sharedId}`, { signal: controller.signal });
        if (generation === moduleGeneration && res.release) {
          upsertSceneObject(res.release, false);
          openReleaseDetailModal(res.release);
        }
      } catch (_) {}
    }
  }

  async function resolveActiveEvent({ showLoading = false } = {}) {
    if (resolverInFlight) return;
    resolverInFlight = true;
    let pendingModuleLoad = null;
    try {
      if (showLoading || !AppState.activeEventId || AppState.activeEventId !== 'loykrathong') showResolverLoading();
      const result = await apiRequest('/api/events/active');
      const activeEventId = result.activeEventId;
      if (!['loykrathong', 'xmas-2027'].includes(activeEventId)) throw new Error('ไม่มีหน้ากิจกรรมที่ใช้งานได้');
      if (activeEventId !== AppState.activeEventId) {
        showResolverLoading();
        clearFestivalModuleState();
        AppState.activeEventId = activeEventId;
        AppState.selectedLandingPage = activeEventId === 'loykrathong' ? 'loykrathong' : 'xmas';
      }
      if (activeEventId === 'xmas-2027') {
        AppState.activeEventId = activeEventId;
        AppState.selectedLandingPage = 'xmas';
        if (AppState.currentView !== 'xmas') switchView('xmas');
        const label=result.events?.find(e=>e.id===activeEventId)?.label;
        if(label){
          document.title=label;
          document.querySelectorAll('[data-xmas-label]').forEach(el=>{el.textContent=label;});
        }
        hideResolverLoading();
      } else if (!AppState.festivalModuleActive) {
        if (!moduleLoadPromise || moduleLoadingEventId !== activeEventId) {
          const generation = moduleGeneration;
          const promise = loadLoyKrathongModule(generation);
          moduleLoadingEventId = activeEventId;
          moduleLoadPromise = promise;
          pendingModuleLoad = { promise, generation };
        }
      } else {
        hideResolverLoading();
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        clearFestivalModuleState();
        showResolverError(err);
      }
    } finally {
      resolverInFlight = false;
    }
    if (!pendingModuleLoad) return;
    try {
      await pendingModuleLoad.promise;
    } catch (err) {
      if (err.name !== 'AbortError' && pendingModuleLoad.generation === moduleGeneration) {
        clearFestivalModuleState();
        showResolverError(err);
      }
    } finally {
      if (moduleLoadPromise === pendingModuleLoad.promise) {
        moduleLoadPromise = null;
        moduleLoadingEventId = null;
      }
    }
  }

  function startActiveEventResolver() {
    void resolveActiveEvent({ showLoading: true });
    if (activeResolverTimer) clearInterval(activeResolverTimer);
    activeResolverTimer = setInterval(() => { void resolveActiveEvent(); }, 5000);
  }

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

  // ==================== STATS & FESTIVAL HEADER SYNC ====================
  function renderStatsEverywhere(stats) {
    if (!stats) return;
    AppState.stats = { ...AppState.stats, ...stats };
    const map = {
      'stat-krathong-count': AppState.stats.krathongCount,
      'stat-lantern-count': AppState.stats.lanternCount,
      'stat-online-count': AppState.stats.onlineViewers,
      'stat-heart-count': AppState.stats.totalHearts,
      'live-stat-krathong': AppState.stats.krathongCount,
      'live-stat-lantern': AppState.stats.lanternCount,
      'live-stat-online': AppState.stats.onlineViewers,
      'live-stat-pool': AppState.live.itemsMap.size,
    };
    for (const [id, val] of Object.entries(map)) {
      const el = document.getElementById(id);
      if (el) el.textContent = val === undefined || val === null ? '—' : Number(val).toLocaleString('th-TH');
    }
  }

  function syncFestivalHeader() {
    const f = AppState.festival;
    if (!f) return;
    const navTitle = document.getElementById('nav-festival-title');
    if (navTitle) navTitle.textContent = festivalDisplayTitle(f.title);
    const statusPill = document.getElementById('nav-status-pill');
    if (statusPill) {
      if (f.status === 'OPEN') {
        statusPill.textContent = '● เปิดกิจกรรม';
        statusPill.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 font-medium';
      } else {
        statusPill.textContent = '● ปิดรับชั่วคราว';
        statusPill.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-400/30 font-medium';
      }
    }
    const privacyNotice = document.getElementById('privacy-notice-box');
    if (privacyNotice && f.settings && f.settings.privacyNoticeText) {
      privacyNotice.textContent = '🔒 ' + f.settings.privacyNoticeText;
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

  // ==================== RELEASE DETAIL POPUP & HEART REACTION (5.7 & 5.8) ====================
  async function openReleaseDetailModal(releaseSummary) {
    if (!releaseSummary) return;
    exitLiveFullscreen();
    let release = releaseSummary;
    try {
      const fresh = await apiRequest(`/api/releases/${releaseSummary.id}`);
      if (fresh && fresh.release) {
        release = fresh.release;
        upsertSceneObject(release, false);
      }
    } catch (err) {
      showToast(err.message || 'ไม่สามารถเชื่อมต่อระบบได้', 'error');
      return;
    }

    AppState.live.selectedRelease = release;

    const modal = document.getElementById('modal-release-detail');
    const avBox = document.getElementById('detail-avatar-box');
    const typeBadge = document.getElementById('detail-type-badge');
    const mineBadge = document.getElementById('detail-mine-badge');
    const nickEl = document.getElementById('detail-nickname');
    const tplEl = document.getElementById('detail-template-name');
    const wishEl = document.getElementById('detail-wish-text');
    const timeEl = document.getElementById('detail-created-at');
    const heartCountEl = document.getElementById('detail-heart-count');
    const btnHeart = document.getElementById('btn-detail-heart');

    const tpl = AppState.templates.find((t) => t.id === release.templateId);

    if (avBox) {
      if (release.hasCustomAvatar && release.avatarThumb256Url) {
        avBox.innerHTML = `<img src="${escapeHtml(appPath(release.avatarThumb256Url))}" alt="Avatar" class="w-full h-full object-cover" />`;
      } else {
        const meta = Artwork.DEFAULT_AVATAR_META[release.defaultAvatarId] || Artwork.DEFAULT_AVATAR_META.avatar_lotus;
        const mascotEl = document.getElementById('festival-mascot-asset');
        avBox.style.backgroundColor = meta.bg;
        if (meta.isMascotImage && mascotEl && mascotEl.src) {
          avBox.innerHTML = `<img src="${mascotEl.src}" alt="${escapeHtml(meta.label)}" class="w-full h-full object-contain bg-white/95 p-1" />`;
        } else {
          avBox.innerHTML = `<span>${meta.icon}</span>`;
        }
      }
    }
    if (typeBadge) {
      typeBadge.textContent = release.type === 'KRATHONG' ? '🪷 ลอยกระทง' : '🏮 ปล่อยโคมลอย';
    }
    if (mineBadge) {
      if (release.isMine) mineBadge.classList.remove('hidden');
      else mineBadge.classList.add('hidden');
    }
    if (nickEl) nickEl.textContent = release.nickname || 'ผู้ร่วมเทศกาล';
    if (tplEl) tplEl.textContent = tpl ? templateDisplayName(tpl) : release.templateId;
    if (wishEl) wishEl.textContent = release.wishText || '';
    if (timeEl) {
      try {
        timeEl.textContent = new Date(release.createdAt).toLocaleString('th-TH', {
          dateStyle: 'medium',
          timeStyle: 'short',
        });
      } catch (_) {
        timeEl.textContent = release.createdAt;
      }
    }
    if (heartCountEl) heartCountEl.textContent = release.heartCount || 0;
    if (btnHeart) {
      btnHeart.className = release.hasLiked
        ? 'flex-1 py-2.5 px-4 rounded-full font-bold text-sm bg-rose-500 text-white border border-rose-300 transition flex items-center justify-center gap-2'
        : 'flex-1 py-2.5 px-4 rounded-full font-bold text-sm bg-rose-500/25 text-rose-200 border border-rose-400/40 hover:bg-rose-500/40 transition flex items-center justify-center gap-2';
    }

    if (modal) modal.classList.remove('hidden');
  }

  async function handleSendHeartReaction() {
    const rel = AppState.live.selectedRelease;
    if (!rel) return;
    try {
      const res = await apiRequest(`/api/releases/${rel.id}/reactions`, { method: 'POST' });
      rel.heartCount = res.heartCount;
      rel.hasLiked = true;
      const obj = AppState.live.itemsMap.get(rel.id);
      if (obj) {
        obj.release.heartCount = res.heartCount;
        obj.release.hasLiked = true;
        obj.heartBurstAt = Date.now();
      }
      const heartCountEl = document.getElementById('detail-heart-count');
      if (heartCountEl) heartCountEl.textContent = res.heartCount;
      renderLiveQuickStrip();
      if (res.alreadyReacted) {
        showToast('คุณได้ส่งหัวใจให้รายการนี้แล้ว ❤️', 'info');
      } else {
        SoundEngine.playChimeNote(880, 0.07);
        showToast('ส่งหัวใจและคำอวยพรสำเร็จ ❤️', 'success');
      }
    } catch (err) {
      showToast(err.message || 'ไม่สามารถส่งหัวใจได้', 'error');
    }
  }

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

  let lookupResult = null;

  function renderLookupReleasePreview(release, isNewRelease) {
    const canvas = document.getElementById('lookup-release-preview');
    if (!canvas || !release) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    if (isNewRelease) {
      renderReleaseStageCanvas(0, true);
      const stageCanvas = document.getElementById('release-stage-canvas');
      if (stageCanvas) ctx.drawImage(stageCanvas, 0, 0, W, H);
      return;
    }

    drawBackdropScene(ctx, W, H, 0, true);
    const tpl = AppState.templates.find((t) => t.id === release.templateId) || AppState.templates[0];
    if (release.type === 'KRATHONG') {
      Artwork.drawKrathongOnCanvas(ctx, W * 0.62, H * 0.72, 2.1, tpl, release.customization, 0, true);
    } else {
      Artwork.drawLanternOnCanvas(ctx, W * 0.58, H * 0.32, 2.15, tpl, release.customization, 0, true);
    }
  }

  function showLookupModal(code = '', release = null, isNewRelease = false) {
    const hasCode = Boolean(code);
    document.getElementById('lookup-code-display').textContent = code;
    document.getElementById('lookup-own-code').classList.toggle('hidden', !hasCode);
    document.getElementById('form-lookup').classList.toggle('hidden', hasCode);
    document.getElementById('lookup-release-title').textContent = release
      ? isNewRelease
        ? (release.type === 'KRATHONG' ? 'กระทงของคุณลอยแล้ว!' : 'โคมของคุณลอยขึ้นแล้ว!')
        : 'ภาพและรหัสค้นหาของคุณ'
      : '';
    document.getElementById('lookup-release-preview').classList.toggle('hidden', !release);
    if (release) renderLookupReleasePreview(release, isNewRelease);
    document.getElementById('lookup-title').textContent = hasCode ? 'ปล่อยเข้าสู่เทศกาลแล้ว' : 'ค้นหากระทง/โคม';
    document.getElementById('input-lookup').value = '';
    document.getElementById('lookup-error').textContent = '';
    document.getElementById('lookup-result').classList.add('hidden');
    lookupResult = null;
    document.getElementById('modal-lookup').classList.remove('hidden');
  }

  async function copyLookupCode() {
    const code = document.getElementById('lookup-code-display').textContent;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(code);
      else {
        const field = document.createElement('textarea');
        field.value = code;
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand('copy');
        field.remove();
        if (!copied) throw new Error('copy failed');
      }
      showToast('คัดลอกรหัสค้นหาแล้ว', 'success');
    } catch (_) { showToast('คัดลอกไม่สำเร็จ กรุณาเลือกรหัสเพื่อคัดลอก', 'error'); }
  }

  // ==================== MY WISHES VIEW (SECTION 6) ====================
  async function loadMyWishes() {
    const krathongButton = document.getElementById('btn-mywishes-new-krathong');
    const lanternButton = document.getElementById('btn-mywishes-new-lantern');
    krathongButton.classList.add('hidden');
    lanternButton.classList.add('hidden');
    try {
      const [res, festivalState] = await Promise.all([
        apiRequest('/api/me/releases'),
        apiRequest('/api/festival'),
      ]);
      AppState.guestSession = festivalState.guestSession || {};
      AppState.myReleases = (res && res.releases) || [];
      renderMyWishesGrid();
      krathongButton.classList.toggle('hidden', AppState.guestSession.canReleaseKrathong !== true);
      lanternButton.classList.toggle('hidden', AppState.guestSession.canReleaseLantern !== true);
    } catch (err) {
      showToast(err.message || 'ไม่สามารถดึงข้อมูลรายการของคุณได้', 'error');
    }
  }

  function renderMyWishesGrid() {
    const emptyEl = document.getElementById('my-wishes-empty');
    const gridEl = document.getElementById('my-wishes-grid');
    if (!emptyEl || !gridEl) return;

    if (AppState.myReleases.length === 0) {
      emptyEl.classList.remove('hidden');
      gridEl.innerHTML = '';
      return;
    }
    emptyEl.classList.add('hidden');
    gridEl.innerHTML = '';

    AppState.myReleases.forEach((r) => {
      const tpl = AppState.templates.find((t) => t.id === r.templateId);
      const card = document.createElement('div');
      card.className = 'festival-glass rounded-2xl p-5 flex flex-col justify-between gap-4 border border-amber-400/30';
      card.innerHTML = `
        <div class="flex items-start gap-3.5">
          <div class="w-12 h-12 rounded-full border border-amber-400 bg-indigo-950 flex items-center justify-center text-2xl shrink-0 relative">
            ${r.type === 'KRATHONG' ? '🪷' : '🏮'}
            ${r.hasCustomAvatar && (r.avatarThumb128Url || r.avatarThumb256Url) ? `<img src="${escapeHtml(appPath(r.avatarThumb128Url || r.avatarThumb256Url))}" alt="Avatar" class="absolute inset-0 w-full h-full rounded-full object-cover" />` : ''}
          </div>
          <div class="flex-1 min-w-0">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-base text-amber-300 truncate">${escapeHtml(r.nickname)}</span>
              <span class="text-xs px-2.5 py-0.5 rounded-full bg-white/10 text-slate-300">${escapeHtml(r.visibility)}</span>
            </div>
            <div class="text-xs text-slate-400">${escapeHtml(tpl ? templateDisplayName(tpl) : r.templateId)} • ❤️ ${r.heartCount || 0} • ${escapeHtml(new Date(r.createdAt).toLocaleString('th-TH'))}</div>
            <p class="text-sm text-slate-100 mt-2 leading-relaxed break-words">"${escapeHtml(r.wishText)}"</p>
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
          <div class="flex gap-2">
            <button type="button" data-action="view-live" class="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-amber-400 text-slate-950 hover:bg-amber-300">🎯 ดูใน Live</button>
            <button type="button" data-action="souvenir" class="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-white/10 text-amber-200 hover:bg-white/20">🖼️ ภาพที่ระลึก</button>
            ${r.lookupCode ? '<button type="button" data-action="lookup-code" class="px-3 py-1.5 rounded-full text-xs bg-white/10">รหัสค้นหา</button>' : ''}
          </div>
          <button type="button" data-action="delete" class="px-3 py-1.5 rounded-full text-xs font-semibold bg-rose-500/20 text-rose-300 hover:bg-rose-500/35">🗑️ ลบรายการ</button>
        </div>
      `;

      card.querySelector('img[alt="Avatar"]')?.addEventListener('error', (event) => event.currentTarget.remove());

      card.querySelector('[data-action="view-live"]').addEventListener('click', () => {
        focusAndHighlightMyRelease(r);
      });
      card.querySelector('[data-action="souvenir"]').addEventListener('click', () => {
        openSouvenirModal(r);
      });
      if (r.lookupCode) card.querySelector('[data-action="lookup-code"]').addEventListener('click', () => showLookupModal(r.lookupCode, r));
      card.querySelector('[data-action="delete"]').addEventListener('click', async () => {
        try {
          await apiRequest(`/api/me/releases/${r.id}`, { method: 'DELETE' });
          AppState.live.itemsMap.delete(r.id);
          showToast('ลบรายการของคุณเรียบร้อยแล้ว', 'success');
          loadMyWishes();
        } catch (err) {
          showToast(err.message || 'ลบรายการไม่สำเร็จ', 'error');
        }
      });

      gridEl.appendChild(card);
    });
  }

  // ==================== ADMIN PANEL (SECTION 8) ====================
  async function initAdminView() {
    cancelAdminRouteRequest();
    const loginPanel = document.getElementById('admin-login-panel');
    const workPanel = document.getElementById('admin-workspace-panel');
    try {
      const globalSettings = await loadAdminGlobalSettings();
      if (!globalSettings) return;
      if (loginPanel) loginPanel.classList.add('hidden');
      if (workPanel) workPanel.classList.remove('hidden');
      applyAdminRoute();
      await loadAdminCurrentRoute();
    } catch (err) {
      if (err.name === 'AbortError') return;
      if (err.status === 401) {
        if (loginPanel) loginPanel.classList.remove('hidden');
        if (workPanel) workPanel.classList.add('hidden');
      } else {
        showToast(err.message || 'ไม่สามารถเชื่อมต่อระบบผู้ดูแลได้', 'error');
      }
    }
  }

  async function loadAdminGlobalSettings() {
    const requestId = ++AdminState.globalSettingsRequestId;
    const result = await apiRequest('/api/admin/global-settings');
    if (requestId !== AdminState.globalSettingsRequestId) return null;
    applyAdminGlobalSettings(result);
    return result;
  }

  function adminEventLabel(id) {
    return AdminState.events.find(event=>event.id===id)?.label || id || 'ยังไม่ได้กำหนด';
  }

  function applyAdminGlobalSettings(result) {
    AdminState.activeEventId = result.activeEventId || null;
    AdminState.events = Array.isArray(result.events) ? result.events.map((event) => ({ ...event })) : [];
    const christmasLabel=adminEventLabel('xmas-2027');
    document.querySelectorAll('[data-xmas-label],option[value="xmas-2027"],option[value="event:xmas-2027"]').forEach(el=>{el.textContent=christmasLabel;});
    const select = document.getElementById('adm-active-event');
    if (select && AdminState.activeEventId) select.value = AdminState.activeEventId;
    const status = document.getElementById('adm-active-event-status');
    if (status) {
      status.textContent = result.configurationError
        ? 'ยังไม่มีหน้าสาธารณะที่ใช้งานได้ กรุณาเลือกกิจกรรมและบันทึก'
        : `หน้าที่เผยแพร่ปัจจุบัน: ${result.events?.find((event) => event.id === result.activeEventId)?.label || result.activeEventId}`;
    }
    for (const id of ['loykrathong', 'xmas-2027']) {
      const target = document.getElementById(`adm-event-active-${id}`);
      if (target) target.textContent = AdminState.activeEventId === id ? 'กำลังเผยแพร่บน /events' : '';
      const eventConfig = AdminState.events.find((event) => event.id === id);
      const status = String(eventConfig?.moduleStatus || '').toUpperCase();
      const statusElement = document.getElementById(`adm-event-status-${id}`);
      if (statusElement) {
        const supportedStatus = ['READY', 'PLACEHOLDER'].includes(status) ? status : 'UNAVAILABLE';
        statusElement.textContent = supportedStatus;
        statusElement.className = supportedStatus === 'READY'
          ? 'rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-200'
          : supportedStatus === 'PLACEHOLDER'
            ? 'rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-200'
            : 'rounded-full border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-200';
      }
    }
  }

  function applyAdminManagementEvent() {
    const isLoy = AdminState.selectedManagementEventId === 'loykrathong';
    const select = document.getElementById('adm-management-event');
    if (select) select.value = AdminState.selectedManagementEventId;
    const label = document.getElementById('adm-management-active-label');
    if (label) label.textContent = `กำลังจัดการ: ${adminEventLabel(AdminState.selectedManagementEventId)} · Active Event ที่เผยแพร่: ${AdminState.activeEventId==='xmas-2027' ? adminEventLabel(AdminState.activeEventId) : AdminState.activeEventId || 'ยังไม่ได้กำหนด'}`;
    document.getElementById('admin-loy-management')?.classList.toggle('hidden', !isLoy);
    document.getElementById('adm-xmas-placeholder')?.classList.toggle('hidden', isLoy);
    document.getElementById('admin-loy-tabs')?.classList.toggle('hidden', !isLoy);
    for (const id of ['adm-panel-dashboard', 'adm-panel-settings', 'adm-panel-templates', 'adm-panel-moderation', 'adm-panel-participation']) {
      document.getElementById(id)?.classList.toggle('hidden', !isLoy || id !== `adm-panel-${AdminState.managementPanel}`);
    }
    document.querySelectorAll('#admin-loy-tabs [id^="btn-adm-tab-"]').forEach((button) => {
      button.setAttribute('aria-current', button.id === `btn-adm-tab-${AdminState.managementPanel}` ? 'page' : 'false');
    });
  }

  function applyAdminRoute() {
    const panel = document.getElementById('admin-overview-panel');
    const management = document.getElementById('admin-festival-management-panel');
    const audit = document.getElementById('admin-audit-panel');
    panel?.classList.toggle('hidden', AdminState.section !== 'overview');
    management?.classList.toggle('hidden', AdminState.section !== 'management');
    audit?.classList.toggle('hidden', AdminState.section !== 'audit');
    document.querySelectorAll('#admin-main-navigation [id^="btn-admin-nav-"]').forEach((button) => {
      button.setAttribute('aria-current', button.id === `btn-admin-nav-${AdminState.section}` ? 'page' : 'false');
    });
    applyAdminManagementEvent();
  }

  function readAdminRoute() {
    const params = new URLSearchParams(window.location.search);
    AdminState.section = ['overview', 'management', 'audit'].includes(params.get('section'))
      ? params.get('section') : (params.has('manage') ? 'management' : 'overview');
    AdminState.selectedManagementEventId = params.get('manage') === 'xmas-2027' ? 'xmas-2027' : 'loykrathong';
    AdminState.managementPanel = ['dashboard', 'settings', 'templates', 'moderation', 'participation'].includes(params.get('panel')) ? params.get('panel') : 'dashboard';
    const select = document.getElementById('adm-management-event');
    if (select) select.value = AdminState.selectedManagementEventId;
  }

  function updateAdminUrl({ push = true } = {}) {
    const url = new URL(window.location.href);
    url.searchParams.set('section', AdminState.section);
    if (AdminState.section === 'management') {
      url.searchParams.set('manage', AdminState.selectedManagementEventId);
      url.searchParams.set('panel', AdminState.managementPanel);
    } else {
      url.searchParams.delete('manage');
      url.searchParams.delete('panel');
    }
    const method = push ? 'pushState' : 'replaceState';
    window.history[method]({ view: 'admin' }, '', `${url.pathname}${url.search}${url.hash}`);
  }

  function cancelAdminRouteRequest() {
    if (AdminState.requestController) AdminState.requestController.abort();
    AdminState.requestController = null;
  }

  function isCurrentAdminRouteRequest(signal, requestId) {
    return !signal?.aborted && requestId === AdminState.routeRequestId;
  }

  function isActiveLoyManagementPanel(panel) {
    return AdminState.section === 'management'
      && AdminState.selectedManagementEventId === 'loykrathong'
      && AdminState.managementPanel === panel;
  }

  async function loadAdminCurrentRoute() {
    cancelAdminRouteRequest();
    const controller = new AbortController();
    const requestId = ++AdminState.routeRequestId;
    AdminState.requestController = controller;
    try {
      if (AdminState.section === 'audit') return await loadAdminAuditLogs({ signal: controller.signal, requestId });
      if (AdminState.section === 'management' && AdminState.selectedManagementEventId === 'loykrathong') {
        return await loadAdminManagementPanel(false, controller.signal, requestId);
      }
    } catch (err) {
      if (err.name !== 'AbortError' && isCurrentAdminRouteRequest(controller.signal, requestId)) {
        showToast(err.message || 'โหลดข้อมูล Admin ไม่สำเร็จ', 'error');
      }
    }
  }

  function isAdminPath(pathname = window.location.pathname) {
    const normalized = pathname.replace(/\/+$/, '');
    return normalized === `${appBase}/admin` || normalized === '/events/admin' || normalized.endsWith('/events/admin');
  }

  function navigateAdmin({ push = true } = {}) {
    const adminPath = `${appBase}/admin` || '/events/admin';
    if (push && window.location.pathname !== adminPath) window.history.pushState({ view: 'admin' }, '', adminPath);
    if (activeResolverTimer) clearInterval(activeResolverTimer);
    activeResolverTimer = null;
    clearFestivalModuleState();
    switchView('admin');
  }

  function navigateEventsHome({ push = true } = {}) {
    const eventsPath = `${appBase}/` || '/events/';
    if (push && window.location.pathname !== eventsPath) window.history.pushState({ view: 'events' }, '', eventsPath);
    cancelAdminRouteRequest();
    AdminState.selectedManagementEventId = 'loykrathong';
    startActiveEventResolver();
  }

  async function loadAdminManagementPanel(force = false, signal = AdminState.requestController?.signal, requestId = AdminState.routeRequestId) {
    const key = `loykrathong:${AdminState.managementPanel}`;
    if (!force && AdminState.loaded.has(key)) return;
    if (AdminState.selectedManagementEventId !== 'loykrathong') return;
    if (AdminState.managementPanel === 'dashboard') {
      const dashRes = await apiRequest('/api/admin/dashboard', { signal });
      if (!isCurrentAdminRouteRequest(signal, requestId)) return;
      const d = dashRes?.dashboard;
      if (d) {
      const kpis = {
        'adm-stat-participants': d.uniqueParticipants,
        'adm-stat-krathongs': d.krathongCount,
        'adm-stat-lanterns': d.lanternCount,
        'adm-stat-total': d.totalReleases,
        'adm-stat-online': d.onlineViewers,
        'adm-stat-hearts': d.totalHearts,
        'adm-stat-pending': d.pendingModerationCount,
        'adm-stat-reports': d.openReportsCount,
      };
      for (const [id, val] of Object.entries(kpis)) {
        const el = document.getElementById(id);
        if (el) el.textContent = Number(val || 0).toLocaleString('th-TH');
      }
      }
    } else if (AdminState.managementPanel === 'settings') {
      const settingsRes = await apiRequest('/api/admin/settings', { signal });
      if (!isCurrentAdminRouteRequest(signal, requestId)) return;
      const f = settingsRes?.festival;
      if (f) {
      const setVal = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.value = v !== undefined && v !== null ? v : '';
      };
      setVal('adm-set-title', f.title);
      setVal('adm-set-status', f.status);
      setVal('adm-set-start', f.startAt);
      setVal('adm-set-end', f.endAt);
      setVal('adm-set-max-per-type', f.settings.maxReleasesPerTypePerGuest);
      setVal('adm-set-max-desktop', f.settings.maxSceneObjectsDesktop);
      setVal('adm-set-max-mobile', f.settings.maxSceneObjectsMobile);
      setVal('adm-set-anim-sec', f.settings.animationDurationSec);
      setVal('adm-set-retention-days', f.settings.dataRetentionDays);
      const reqCode = document.getElementById('adm-set-require-code');
      if (reqCode) reqCode.checked = Boolean(f.settings.requireEventCode);
      const autoAv = document.getElementById('adm-set-auto-avatar');
      if (autoAv) autoAv.checked = Boolean(f.settings.autoApproveAvatar);
      }
    } else if (AdminState.managementPanel === 'templates') {
      const tplRes = await apiRequest('/api/admin/templates', { signal });
      if (!isCurrentAdminRouteRequest(signal, requestId)) return;
      if (tplRes?.templates) renderAdminTemplatesList(tplRes.templates, { signal, requestId });
    } else if (AdminState.managementPanel === 'moderation') {
      await loadAdminModerationTable({ signal, requestId });
    } else if (AdminState.managementPanel === 'participation') {
      await loadAdminParticipationReport({ signal, requestId });
    }
    if (isCurrentAdminRouteRequest(signal, requestId)) AdminState.loaded.add(key);
  }

  async function loadAdminModerationTable({ signal = AdminState.requestController?.signal, requestId = AdminState.routeRequestId } = {}) {
    if (!isActiveLoyManagementPanel('moderation')) return;
    const moderationRequestId = ++AdminState.moderationRequestId;
    const statusFilterEl = document.getElementById('adm-filter-status');
    const typeFilterEl = document.getElementById('adm-filter-type');
    const searchEl = document.getElementById('adm-search-input');

    const rawStatus = statusFilterEl ? statusFilterEl.value : '';
    const q = new URLSearchParams();
    if (rawStatus === 'PENDING_AVATAR') q.set('pendingAvatar', 'true');
    else if (rawStatus === 'REPORTED') q.set('reported', 'true');
    else if (rawStatus) q.set('status', rawStatus);

    if (typeFilterEl && typeFilterEl.value) q.set('type', typeFilterEl.value);
    if (searchEl && searchEl.value.trim()) q.set('q', searchEl.value.trim());
    q.set('page', String(AdminState.moderationPage));
    q.set('pageSize', String(AdminState.moderationPageSize));

    let res;
    try {
      res = await apiRequest(`/api/admin/releases?${q.toString()}`, { signal });
    } catch (err) {
      if (err.name !== 'AbortError') showToast(err.message || 'โหลดรายการ Moderation ไม่สำเร็จ', 'error');
      return;
    }
    if (!isCurrentAdminRouteRequest(signal, requestId) || moderationRequestId !== AdminState.moderationRequestId) return;
    const tbody = document.getElementById('adm-releases-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    const list = (res && res.releases) || [];
    const pageLabel = document.getElementById('adm-moderation-page');
    if (pageLabel) pageLabel.textContent = `หน้า ${AdminState.moderationPage}${res?.total != null ? ` · ${Number(res.total).toLocaleString('th-TH')} รายการ` : ''}`;
    const prev = document.getElementById('btn-adm-moderation-prev');
    const next = document.getElementById('btn-adm-moderation-next');
    if (prev) prev.disabled = AdminState.moderationPage <= 1;
    if (next) next.disabled = res?.total != null
      ? AdminState.moderationPage * AdminState.moderationPageSize >= res.total
      : list.length < AdminState.moderationPageSize;
    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-slate-400">ไม่พบรายการที่ตรงกับเงื่อนไข</td></tr>`;
      return;
    }

    list.forEach((r) => {
      const tr = document.createElement('tr');
      tr.className = 'hover:bg-white/5';
      const statusBadge =
        r.moderationStatus === 'APPROVED'
          ? '<span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">APPROVED</span>'
          : '<span class="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300">' + escapeHtml(r.moderationStatus) + '</span>';

      const avatarStatusText = r.rawAvatarAssetId
        ? `รูปจริง: <strong>${escapeHtml(r.avatarModerationStatus || 'PENDING')}</strong>`
        : 'Default Avatar';

      tr.innerHTML = `
        <td class="py-2.5 px-2">
          <div class="font-bold text-amber-200">${escapeHtml(r.rawNickname || r.nickname)}</div>
          <div class="text-[10px] text-slate-400">${escapeHtml(r.id)}</div>
        </td>
        <td class="py-2.5 px-2">${r.type === 'KRATHONG' ? '🪷 กระทง' : '🏮 โคม'}</td>
        <td class="py-2.5 px-2 max-w-xs truncate" title="${escapeHtml(r.wishText)}">${escapeHtml(r.wishText)}</td>
        <td class="py-2.5 px-2">${escapeHtml(r.visibility)}</td>
        <td class="py-2.5 px-2">
          <div>${statusBadge}</div>
          <div class="text-[11px] text-slate-300 mt-0.5">${avatarStatusText}</div>
        </td>
        <td class="py-2.5 px-2">❤️ ${r.heartCount || 0} / 🚩 ${r.reportCount || 0}</td>
        <td class="py-2.5 px-2 text-right space-x-1 whitespace-nowrap">
          ${
            r.rawAvatarAssetId && r.avatarModerationStatus !== 'APPROVED'
              ? `<button type="button" data-adm-act="approve-avatar" class="px-2 py-1 rounded bg-indigo-500/30 text-indigo-200 hover:bg-indigo-500/50">อนุมัติรูป</button>`
              : ''
          }
          ${
            r.moderationStatus !== 'APPROVED'
              ? `<button type="button" data-adm-act="approve" class="px-2 py-1 rounded bg-emerald-500/30 text-emerald-200 hover:bg-emerald-500/50">แสดง (Approve)</button>`
              : `<button type="button" data-adm-act="hide" class="px-2 py-1 rounded bg-amber-500/30 text-amber-200 hover:bg-amber-500/50">ซ่อน (Hide)</button>`
          }
          <button type="button" data-adm-act="delete" class="px-2 py-1 rounded bg-rose-500/30 text-rose-200 hover:bg-rose-500/50">ลบ</button>
        </td>
      `;

      const bindAct = (sel, patch, msg) => {
        const b = tr.querySelector(sel);
        if (!b) return;
        b.addEventListener('click', async () => {
          try {
            await apiRequest(`/api/admin/releases/${r.id}`, { method: 'PATCH', jsonBody: patch });
            if (patch.moderationStatus === 'HIDDEN' || patch.moderationStatus === 'DELETED') {
              AppState.live.itemsMap.delete(r.id);
            }
            showToast(msg, 'success');
            await loadAdminModerationTable();
          } catch (err) {
            showToast(err.message || 'ดำเนินการไม่สำเร็จ', 'error');
          }
        });
      };

      bindAct('[data-adm-act="approve-avatar"]', { avatarModerationStatus: 'APPROVED' }, 'อนุมัติรูปโปรไฟล์เรียบร้อย');
      bindAct('[data-adm-act="approve"]', { moderationStatus: 'APPROVED', dismissReports: true }, 'อนุมัติรายการเข้าสู่ Live แล้ว');
      bindAct('[data-adm-act="hide"]', { moderationStatus: 'HIDDEN' }, 'ซ่อนรายการออกจาก Live Festival ทันทีแล้ว');
      bindAct('[data-adm-act="delete"]', { moderationStatus: 'DELETED' }, 'ลบรายการและไฟล์รูปภาพเรียบร้อยแล้ว');

      tbody.appendChild(tr);
    });
  }

  function participationFilterQuery() {
    const q = new URLSearchParams();
    const fields = [
      ['adm-report-from', 'from'], ['adm-report-to', 'to'], ['adm-report-type', 'type'],
      ['adm-report-privacy', 'privacy'], ['adm-report-moderation', 'moderation'],
      ['adm-report-employee', 'employeeId'], ['adm-report-nickname', 'nickname'],
    ];
    for (const [id, name] of fields) {
      const value = document.getElementById(id)?.value.trim();
      if (value) q.set(name, value);
    }
    const testWrap = document.getElementById('adm-report-test-filter-wrap');
    if (testWrap && !testWrap.classList.contains('hidden')) {
      const testData = document.getElementById('adm-report-test-data')?.value;
      if (testData && testData !== 'all') q.set('testData', testData);
    }
    return q;
  }

  function reportNumber(value) {
    return Number(value || 0).toLocaleString('th-TH');
  }

  function reportDate(value) {
    if (!value) return '-';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'short' });
  }

  function renderParticipationSummary(summary) {
    const values = {
      'adm-report-krathongs': summary.krathongSubmissions,
      'adm-report-lanterns': summary.lanternSubmissions,
      'adm-report-total': summary.totalSubmissions,
      'adm-report-guests': summary.distinctGuests,
      'adm-report-employee-count': summary.distinctEmployeeIds,
      'adm-report-with-employee': summary.submissionsWithEmployeeId,
      'adm-report-without-employee': summary.submissionsWithoutEmployeeId,
      'adm-report-hearts': summary.totalHearts,
    };
    for (const [id, value] of Object.entries(values)) {
      const element = document.getElementById(id);
      if (element) element.textContent = reportNumber(value);
    }
    const privacy = Object.entries(summary.byVisibility || {}).map(([key, count]) => `${key}: ${reportNumber(count)}`).join(' • ') || '—';
    const moderation = Object.entries(summary.byModerationStatus || {}).map(([key, count]) => `${key}: ${reportNumber(count)}`).join(' • ') || '—';
    const breakdown = document.getElementById('adm-report-breakdown');
    if (breakdown) breakdown.textContent = `ความเป็นส่วนตัว — ${privacy}　|　สถานะตรวจสอบ — ${moderation}`;
  }

  function renderParticipationSubmissions(data) {
    const tbody = document.getElementById('adm-report-submissions-tbody');
    if (!tbody) return;
    const rows = data.submissions || [];
    tbody.innerHTML = rows.length ? rows.map((row) => `
      <tr>
        <td class="p-2 whitespace-nowrap">${escapeHtml(reportDate(row.createdAt))}</td>
        <td class="p-2 font-mono">${escapeHtml(row.releaseId)}</td>
        <td class="p-2">${escapeHtml(row.employeeId || '-')}</td>
        <td class="p-2">${escapeHtml(row.nickname)}</td>
        <td class="p-2">${row.type === 'KRATHONG' ? 'กระทง' : 'โคม'}</td>
        <td class="p-2">${escapeHtml(row.templateName)}</td>
        <td class="p-2">${escapeHtml(row.visibility)}</td>
        <td class="p-2">${escapeHtml(row.moderationStatus)}</td>
        <td class="p-2">${row.avatarPresent ? 'ใช่' : 'ไม่ใช่'}</td>
        <td class="p-2">${reportNumber(row.heartCount)}</td>
        <td class="p-2 font-mono">${escapeHtml(row.guestReference)}</td>
      </tr>`).join('') : '<tr><td colspan="11" class="p-6 text-center text-slate-400">ไม่พบรายการในช่วงเวลาหรือตัวกรองนี้</td></tr>';
    const pageLabel = document.getElementById('adm-report-submissions-page');
    if (pageLabel) pageLabel.textContent = `หน้า ${data.page} • ${reportNumber(data.total)} รายการ`;
    document.getElementById('btn-adm-report-submissions-prev').disabled = data.page <= 1;
    document.getElementById('btn-adm-report-submissions-next').disabled = data.page * data.pageSize >= data.total;
  }

  function renderParticipationGroups(data) {
    const tbody = document.getElementById('adm-report-groups-tbody');
    if (!tbody) return;
    const rows = data.groups || [];
    tbody.innerHTML = rows.length ? rows.map((row) => `
      <tr>
        <td class="p-2">${escapeHtml(row.employeeId || '-')}</td>
        <td class="p-2 font-mono">${escapeHtml(row.guestReference || `${reportNumber(row.guestCount)} Guest identities`)}</td>
        <td class="p-2">${escapeHtml(row.nickname)}</td>
        <td class="p-2">${reportNumber(row.krathongCount)}</td>
        <td class="p-2">${reportNumber(row.lanternCount)}</td>
        <td class="p-2 font-semibold">${reportNumber(row.totalSubmissions)}</td>
        <td class="p-2 whitespace-nowrap">${escapeHtml(reportDate(row.firstSubmissionAt))}</td>
        <td class="p-2 whitespace-nowrap">${escapeHtml(reportDate(row.latestSubmissionAt))}</td>
      </tr>`).join('') : '<tr><td colspan="8" class="p-6 text-center text-slate-400">ไม่พบผู้เข้าร่วมในช่วงเวลาหรือตัวกรองนี้</td></tr>';
    const pageLabel = document.getElementById('adm-report-groups-page');
    if (pageLabel) pageLabel.textContent = `หน้า ${data.page} • ${reportNumber(data.total)} กลุ่ม`;
    document.getElementById('btn-adm-report-groups-prev').disabled = data.page <= 1;
    document.getElementById('btn-adm-report-groups-next').disabled = data.page * data.pageSize >= data.total;
  }

  async function loadAdminParticipationReport({ signal = AdminState.requestController?.signal, requestId = AdminState.routeRequestId } = {}) {
    if (!isActiveLoyManagementPanel('participation')) return;
    const reportRequestId = ++AdminState.reportRequestId;
    const state = document.getElementById('adm-report-state');
    const error = document.getElementById('adm-report-error');
    if (state) state.textContent = 'กำลังโหลดรายงาน…';
    if (error) { error.classList.add('hidden'); error.textContent = ''; }
    try {
      const filters = participationFilterQuery();
      const summary = await apiRequest(`/api/admin/participation/summary?${filters.toString()}`, { signal });
      if (!isCurrentAdminRouteRequest(signal, requestId) || reportRequestId !== AdminState.reportRequestId) return;
      for (const [id, key] of [['adm-report-from', 'from'], ['adm-report-to', 'to']]) {
        const element = document.getElementById(id);
        if (element && !element.value && summary.filters[key]) element.value = summary.filters[key];
      }
      const testWrap = document.getElementById('adm-report-test-filter-wrap');
      if (testWrap) testWrap.classList.toggle('hidden', !summary.testMetadataAvailable);
      renderParticipationSummary(summary.summary || {});

      const q = participationFilterQuery();
      let response;
      if (AdminReportState.view === 'participants') {
        q.set('groupBy', AdminReportState.groupBy);
        q.set('page', String(AdminReportState.groupsPage));
        q.set('pageSize', String(AdminReportState.pageSize));
        response = await apiRequest(`/api/admin/participation/groups?${q.toString()}`, { signal });
        if (!isCurrentAdminRouteRequest(signal, requestId) || reportRequestId !== AdminState.reportRequestId) return;
        renderParticipationGroups(response);
      } else {
        q.set('page', String(AdminReportState.submissionsPage));
        q.set('pageSize', String(AdminReportState.pageSize));
        response = await apiRequest(`/api/admin/participation/submissions?${q.toString()}`, { signal });
        if (!isCurrentAdminRouteRequest(signal, requestId) || reportRequestId !== AdminState.reportRequestId) return;
        renderParticipationSubmissions(response);
      }
      if (state) state.textContent = `แสดงข้อมูล ${summary.filters.from} ถึง ${summary.filters.to} (Asia/Bangkok)`;
    } catch (err) {
      if (err.name === 'AbortError' || !isCurrentAdminRouteRequest(signal, requestId) || reportRequestId !== AdminState.reportRequestId) return;
      if (state) state.textContent = '';
      if (error) { error.textContent = err.message || 'โหลดรายงานไม่สำเร็จ'; error.classList.remove('hidden'); }
    }
  }

  function downloadAdminParticipationReport(kind) {
    const q = participationFilterQuery();
    if (kind === 'groups') q.set('groupBy', AdminReportState.groupBy);
    window.location.href = appPath(`/api/admin/participation/export/${kind === 'groups' ? 'groups' : 'submissions'}.csv?${q.toString()}`);
  }

  function renderAdminTemplatesList(templates, { signal = AdminState.requestController?.signal, requestId = AdminState.routeRequestId } = {}) {
    const box = document.getElementById('adm-templates-list');
    if (!box) return;
    box.innerHTML = '';
    templates.forEach((t) => {
      const card = document.createElement('div');
      card.className = 'p-3.5 rounded-xl bg-slate-900/90 border border-white/10 flex flex-col justify-between gap-2 text-xs';
      card.innerHTML = `
        <div>
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-amber-300">${escapeHtml(templateDisplayName(t))}</span>
            <span class="px-2 py-0.5 rounded-full ${t.isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}">${t.isActive ? 'เปิดใช้' : 'ปิดใช้'}</span>
          </div>
          <div class="text-slate-400 mt-0.5">${t.type} • ลำดับ #${t.sortOrder || 1}</div>
          <p class="text-slate-300 mt-1">${escapeHtml(t.description || '')}</p>
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t border-white/10">
          <button type="button" data-tpl-toggle class="px-3 py-1 rounded-lg bg-white/10 text-slate-200 hover:bg-white/20">${t.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}</button>
        </div>
      `;
      card.querySelector('[data-tpl-toggle]').addEventListener('click', async () => {
        try {
          await apiRequest(`/api/admin/templates/${t.id}`, {
            method: 'PATCH',
            jsonBody: { isActive: !t.isActive },
          });
          if (!isCurrentAdminRouteRequest(signal, requestId) || !isActiveLoyManagementPanel('templates')) return;
          const fresh = await apiRequest('/api/admin/templates', { signal });
          if (!isCurrentAdminRouteRequest(signal, requestId) || !isActiveLoyManagementPanel('templates')) return;
          if (fresh && fresh.templates) AppState.templates = fresh.templates;
          if (fresh?.templates) renderAdminTemplatesList(fresh.templates);
          showToast('อัปเดตสถานะ Template สำเร็จ', 'success');
        } catch (err) {
          if (err.name !== 'AbortError') showToast(err.message, 'error');
        }
      });
      box.appendChild(card);
    });
  }

  function renderAdminAuditLogs(logs) {
    const box = document.getElementById('adm-audit-logs-list');
    if (!box) return;
    if (!logs || logs.length === 0) {
      box.innerHTML = '<div class="text-slate-400">ยังไม่มีประวัติการดำเนินการ</div>';
      return;
    }
    box.innerHTML = logs
      .map((l) => {
        const scopeLabel = l.eventScope === 'global' ? 'Global'
          : l.eventScope === 'event' ? l.eventId === 'xmas-2027' ? 'Xmas' : 'Loy Krathong'
            : 'Unclassified Legacy';
        const transition = l.details?.previousActiveEventId !== undefined
          ? `<span class="block text-slate-400">${escapeHtml(l.details.previousActiveEventId || 'ไม่ทราบ')} → ${escapeHtml(l.details.activeEventId || 'ไม่ทราบ')}</span>` : '';
        return `
      <div class="p-2.5 rounded-lg bg-slate-900/80 border border-white/10 flex items-center justify-between gap-2">
        <div>
          <span class="text-[10px] rounded-full border border-white/15 px-2 py-0.5 text-slate-300">${scopeLabel}</span>
          <span class="font-semibold text-amber-300">${escapeHtml(l.action)}</span>
          <span class="text-slate-300 ml-1">(${escapeHtml(l.targetId || '')})</span>
          <span class="text-slate-400 ml-1">โดย ${escapeHtml(l.adminUsername || 'admin')}</span>
          ${transition}
        </div>
        <span class="text-slate-500 text-[11px]">${escapeHtml(l.createdAt || '')}</span>
      </div>`
      })
      .join('');
  }

  async function loadAdminAuditLogs({ reset = true, signal = AdminState.requestController?.signal, requestId = AdminState.routeRequestId } = {}) {
    const auditRequestId = ++AdminState.auditRequestId;
    const select = document.getElementById('adm-audit-scope');
    if (select) {
      const value = select.value || 'all';
      if (value.startsWith('event:')) {
        AdminAuditState.scope = 'event';
        AdminAuditState.eventId = value.slice('event:'.length);
      } else {
        AdminAuditState.scope = value;
        AdminAuditState.eventId = null;
      }
    }
    if (reset) AdminAuditState.offset = 0;
    const query = new URLSearchParams({ scope: AdminAuditState.scope, limit: String(AdminAuditState.limit), offset: String(AdminAuditState.offset) });
    if (AdminAuditState.eventId) query.set('eventId', AdminAuditState.eventId);
    try {
      const response = await apiRequest(`/api/admin/audit-logs?${query.toString()}`, { signal });
      if (!isCurrentAdminRouteRequest(signal, requestId) || auditRequestId !== AdminState.auditRequestId) return;
      AdminAuditState.total = response.total || 0;
      renderAdminAuditLogs(response.logs || []);
      const pagination = document.getElementById('adm-audit-pagination');
      if (pagination) pagination.textContent = AdminAuditState.total
        ? `${AdminAuditState.offset + 1}–${AdminAuditState.offset + response.logs.length} / ${AdminAuditState.total}`
        : 'ไม่มีประวัติในขอบเขตนี้';
      const next = document.getElementById('btn-adm-audit-next');
      if (next) next.disabled = AdminAuditState.offset + AdminAuditState.limit >= AdminAuditState.total;
    } catch (err) {
      if (err.name === 'AbortError' || !isCurrentAdminRouteRequest(signal, requestId) || auditRequestId !== AdminState.auditRequestId) return;
      showToast(err.message || 'โหลด Audit Log ไม่สำเร็จ', 'error');
    }
  }

  // ==================== REAL-TIME WEBSOCKET & POLLING ENGINE (SECTION 5.6) ====================
  let realtimeSocket = null;
  let realtimeStopped = false;
  let reconnectDelayMs = 1000;
  let reconnectTimer = null;
  let realtimePollTimer = null;
  let liveRefreshTimer = null;

  function connectRealtimeSocket() {
    if (realtimeStopped || !window.location.host || realtimeSocket) return;
    try {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}${appBase}/ws`);
      realtimeSocket = ws;
      ws.addEventListener('open', () => { reconnectDelayMs = 1000; });
      ws.addEventListener('message', (ev) => {
        try { handleRealtimeEvent(JSON.parse(ev.data)); } catch (_) {}
      });
      ws.addEventListener('close', () => {
        if (realtimeSocket === ws) realtimeSocket = null;
        if (!realtimeStopped && AppState.festivalModuleActive) void pollRealtimeEvents();
        if (!realtimeStopped && !reconnectTimer) {
          const delay = reconnectDelayMs + Math.floor(Math.random() * 250);
          reconnectDelayMs = Math.min(30000, reconnectDelayMs * 2);
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connectRealtimeSocket();
          }, delay);
        }
      });
      ws.addEventListener('error', () => ws.close());
    } catch (_) {
      if (!reconnectTimer && !realtimeStopped) {
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          connectRealtimeSocket();
        }, reconnectDelayMs);
        reconnectDelayMs = Math.min(30000, reconnectDelayMs * 2);
      }
    }
  }

  function connectRealtimeEngine() {
    realtimeStopped = false;
    connectRealtimeSocket();
    realtimePollTimer = setInterval(() => { void pollRealtimeEvents(); }, 4500);
    liveRefreshTimer = setInterval(() => {
      if (AppState.currentView === 'live') void refreshLiveFestivalBatch(AppState.live.priorityReleaseId);
    }, 18000);
  }

  async function pollRealtimeEvents() {
    if (realtimeStopped || !AppState.festivalModuleActive) return;
    try {
      const since = AppState.live.lastPollSeq || 0;
      const res = await apiRequest(`/api/realtime/poll?since=${since}`);
      if (realtimeStopped || !AppState.festivalModuleActive) return;
      if (syncRealtimeEpoch(res.epoch) && since) return pollRealtimeEvents();
      if (res.stats) renderStatsEverywhere(res.stats);
      if (Array.isArray(res.events)) {
        res.events.forEach(handleRealtimeEvent);
      }
      if (Number.isInteger(res.currentSeq)) AppState.live.lastPollSeq = Math.max(AppState.live.lastPollSeq, res.currentSeq);
    } catch (_) {}
  }

  function syncRealtimeEpoch(epoch) {
    if (!epoch || epoch === AppState.live.realtimeEpoch) return false;
    const restarted = Boolean(AppState.live.realtimeEpoch);
    AppState.live.realtimeEpoch = epoch;
    AppState.live.lastPollSeq = 0;
    AppState.live.seenRealtimeSeq.clear();
    AppState.live.lastReleaseSeq.clear();
    if (restarted && AppState.currentView === 'live') {
      AppState.live.itemsMap.clear();
      renderLiveQuickStrip();
      void refreshLiveFestivalBatch(AppState.live.priorityReleaseId);
    }
    return restarted;
  }

  function handleRealtimeEvent(envelope) {
    if (!envelope || !envelope.event) return;
    if (envelope.event === 'platform:active-event:updated') {
      void resolveActiveEvent({ showLoading: true });
      return;
    }
    if (!AppState.festivalModuleActive) return;
    syncRealtimeEpoch(envelope.epoch);
    if (Number.isInteger(envelope.seq)) {
      if (envelope.event !== 'festival:stats' && envelope.event !== 'pong') {
        if (AppState.live.seenRealtimeSeq.has(envelope.seq)) return;
        AppState.live.seenRealtimeSeq.add(envelope.seq);
        if (AppState.live.seenRealtimeSeq.size > 256) AppState.live.seenRealtimeSeq.delete(AppState.live.seenRealtimeSeq.values().next().value);
      }
      AppState.live.lastPollSeq = Math.max(AppState.live.lastPollSeq, envelope.seq);
    }
    const { event, data } = envelope;
    const releaseId = data && (data.releaseId || (data.release && data.release.id));
    if (releaseId && Number.isInteger(envelope.seq)) {
      if (envelope.seq <= (AppState.live.lastReleaseSeq.get(releaseId) || 0)) return;
      AppState.live.lastReleaseSeq.set(releaseId, envelope.seq);
      if (AppState.live.lastReleaseSeq.size > 512) AppState.live.lastReleaseSeq.delete(AppState.live.lastReleaseSeq.keys().next().value);
    }

    if (event === 'festival:stats' && data) {
      renderStatsEverywhere(data);
    } else if (event === 'festival:release:created' && data && data.release) {
      // AC06: Viewer B receives newly published release without refresh!
      upsertSceneObject(data.release, false, true);
      renderStatsEverywhere(AppState.stats);
    } else if (event === 'festival:release:reacted' && data) {
      const obj = AppState.live.itemsMap.get(data.releaseId);
      if (obj) {
        obj.release.heartCount = data.heartCount;
        obj.heartBurstAt = Date.now();
        renderLiveQuickStrip();
      } else {
        const seq = envelope.seq;
        void apiRequest(`/api/releases/${data.releaseId}`).then((res) => {
          if (res.release && AppState.live.lastReleaseSeq.get(data.releaseId) === seq) upsertSceneObject(res.release, false, true);
        }).catch(() => {});
      }
      if (AppState.live.selectedRelease && AppState.live.selectedRelease.id === data.releaseId) {
        const hc = document.getElementById('detail-heart-count');
        if (hc) hc.textContent = data.heartCount;
      }
    } else if (event === 'festival:release:moderated' && data) {
      // AC14: Immediately remove hidden/deleted release from Live scene
      if (data.action === 'DELETED' || data.moderationStatus === 'HIDDEN' || data.moderationStatus === 'DELETED') {
        AppState.live.itemsMap.delete(data.releaseId);
        renderLiveQuickStrip();
      } else if (data.release) {
        upsertSceneObject(data.release, false, true);
      }
    } else if (event === 'festival:settings:updated' && data) {
      AppState.festival = { ...AppState.festival, ...data, settings: { ...AppState.festival.settings, ...(data.settings || {}) } };
      syncFestivalHeader();
      if (data.activeEventId || data.selectedLandingPage) void resolveActiveEvent({ showLoading: true });
    }
  }

  // ==================== 60FPS ANIMATION LOOP (HOME, CREATOR, RELEASE STAGE, LIVE FESTIVAL) ====================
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
    const p = releaseStageProgress;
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

  // ==================== UTILITIES ====================
  function hashStringToFloat(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 10000) / 10000;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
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

  // ==================== EVENT LISTENERS WIRING ====================
  function wireEventListeners() {
    const on = (id, ev, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener(ev, fn);
    };

    on('app-loading-retry', 'click', () => {
      showResolverLoading();
      void resolveActiveEvent({ showLoading: true });
    });

    const headerShell = document.getElementById('site-header-shell');
    const mobileMenuButton = document.getElementById('btn-nav-menu');
    const moreGroup = document.getElementById('nav-more-group');
    const moreButton = document.getElementById('btn-nav-more');
    const setMobileMenuOpen = (open, restoreFocus = false) => {
      headerShell?.classList.toggle('is-mobile-menu-open', open);
      mobileMenuButton?.setAttribute('aria-expanded', String(open));
      mobileMenuButton?.setAttribute('aria-label', open ? 'ปิดเมนู' : 'เปิดเมนู');
      const icon = mobileMenuButton?.querySelector('path');
      if (icon) icon.setAttribute('d', open ? 'M18 6 6 18M6 6l12 12' : 'M4 6h16M4 12h16M4 18h16');
      if (!open && restoreFocus) mobileMenuButton?.focus();
    };
    const setMoreMenuOpen = (open, restoreFocus = false) => {
      moreGroup?.classList.toggle('is-open', open);
      moreButton?.setAttribute('aria-expanded', String(open));
      if (!open && restoreFocus) moreButton?.focus();
    };

    on('btn-nav-menu', 'click', () => {
      setMobileMenuOpen(mobileMenuButton.getAttribute('aria-expanded') !== 'true');
    });
    on('btn-nav-more', 'click', () => {
      setMoreMenuOpen(moreButton.getAttribute('aria-expanded') !== 'true');
    });
    document.getElementById('site-navigation')?.addEventListener('click', (event) => {
      if (!event.target.closest('[data-nav-action]')) return;
      const mobileWasOpen = headerShell?.classList.contains('is-mobile-menu-open');
      const moreWasOpen = moreGroup?.classList.contains('is-open');
      setMobileMenuOpen(false, mobileWasOpen);
      setMoreMenuOpen(false, moreWasOpen);
    });
    document.addEventListener('pointerdown', (event) => {
      if (headerShell?.classList.contains('is-mobile-menu-open') && !headerShell.contains(event.target)) {
        setMobileMenuOpen(false);
      }
      if (moreGroup?.classList.contains('is-open') && !moreGroup.contains(event.target)) {
        setMoreMenuOpen(false);
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (headerShell?.classList.contains('is-mobile-menu-open')) {
        event.preventDefault();
        setMobileMenuOpen(false, true);
      } else if (moreGroup?.classList.contains('is-open')) {
        event.preventDefault();
        setMoreMenuOpen(false, true);
      } else if (!document.getElementById('modal-release-quota')?.classList.contains('hidden')) {
        event.preventDefault();
        document.getElementById('modal-release-quota')?.classList.add('hidden');
      } else if (document.getElementById('creator-preview-panel')?.classList.contains('is-expanded')) {
        event.preventDefault();
        document.getElementById('btn-toggle-creator-preview')?.click();
      }
    });
    window.matchMedia('(min-width: 1200px)').addEventListener('change', () => {
      setMobileMenuOpen(false);
      setMoreMenuOpen(false);
    });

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

    // Top Navigation
    on('btn-nav-brand', 'click', () => switchView('home'));
    on('btn-nav-home', 'click', () => switchView('home'));
    on('btn-nav-create-krathong', 'click', () => openCreatorForType('KRATHONG'));
    on('btn-nav-create-lantern', 'click', () => openCreatorForType('LANTERN'));
    on('btn-nav-live', 'click', () => switchView('live'));
    on('btn-nav-my-wishes', 'click', () => switchView('my-wishes'));
    on('btn-nav-lookup', 'click', () => showLookupModal());
    on('btn-close-lookup', 'click', () => document.getElementById('modal-lookup').classList.add('hidden'));
    on('btn-copy-lookup', 'click', () => { void copyLookupCode(); });
    on('form-lookup', 'submit', async (event) => {
      event.preventDefault();
      const error = document.getElementById('lookup-error');
      error.textContent = '';
      document.getElementById('lookup-result').classList.add('hidden');
      try {
        const res = await apiRequest('/api/releases/lookup', { method: 'POST', jsonBody: { code: document.getElementById('input-lookup').value } });
        lookupResult = res.release;
        document.getElementById('lookup-summary').textContent = `${lookupResult.nickname} — ${lookupResult.wishText}`;
        document.getElementById('btn-lookup-live').classList.toggle('hidden', lookupResult.visibility === 'PRIVATE');
        document.getElementById('lookup-result').classList.remove('hidden');
      } catch (err) { lookupResult = null; error.textContent = err.message || 'ไม่สามารถค้นหารายการได้'; }
    });
    on('btn-lookup-detail', 'click', () => {
      if (!lookupResult) return;
      document.getElementById('modal-lookup').classList.add('hidden');
      void openReleaseDetailModal(lookupResult);
    });
    on('btn-lookup-live', 'click', async () => {
      try {
        const res = await apiRequest('/api/releases/lookup', { method: 'POST', jsonBody: { code: document.getElementById('input-lookup').value } });
        if (res.release.visibility === 'PRIVATE') throw new Error('รายการส่วนตัวไม่แสดงใน Live สาธารณะ');
        document.getElementById('modal-lookup').classList.add('hidden');
        switchView('live');
        upsertSceneObject(res.release, false);
        AppState.live.cameraFocusId = res.release.id;
        AppState.live.cameraFocusUntil = Date.now() + 10000;
      } catch (err) { document.getElementById('lookup-error').textContent = err.message || 'ไม่สามารถเปิด Live ได้'; }
    });
    on('btn-nav-admin', 'click', () => navigateAdmin());
    on('btn-xmas-admin', 'click', () => navigateAdmin());
    on('btn-admin-home', 'click', () => navigateEventsHome());
    const goAdminSection = (section, push = true) => {
      AdminState.section = section;
      updateAdminUrl({ push });
      applyAdminRoute();
      void loadAdminCurrentRoute();
    };
    on('btn-admin-nav-overview', 'click', () => goAdminSection('overview'));
    on('btn-admin-nav-management', 'click', () => goAdminSection('management'));
    on('btn-admin-nav-audit', 'click', () => goAdminSection('audit'));
    on('btn-admin-manage-loykrathong', 'click', () => {
      AdminState.selectedManagementEventId = 'loykrathong';
      AdminState.managementPanel = 'dashboard';
      goAdminSection('management');
    });
    on('btn-admin-manage-xmas', 'click', () => {
      AdminState.selectedManagementEventId = 'xmas-2027';
      AdminState.managementPanel = 'dashboard';
      goAdminSection('management');
    });
    on('adm-management-event', 'change', (event) => {
      AdminState.selectedManagementEventId = event.target.value === 'xmas-2027' ? 'xmas-2027' : 'loykrathong';
      AdminState.section = 'management';
      updateAdminUrl();
      applyAdminManagementEvent();
      void loadAdminCurrentRoute();
    });
    on('btn-admin-save-active-event', 'click', async () => {
      const select = document.getElementById('adm-active-event');
      const button = document.getElementById('btn-admin-save-active-event');
      if (!select || !button) return;
      const requestedEventId = select.value;
      if (!requestedEventId || requestedEventId === AdminState.activeEventId) return;
      const confirmed = window.confirm(`ยืนยันเปลี่ยน Active Event บน /events จาก ${AdminState.activeEventId==='xmas-2027' ? adminEventLabel(AdminState.activeEventId) : AdminState.activeEventId || 'ยังไม่ได้กำหนด'} เป็น ${adminEventLabel(requestedEventId)} หรือไม่?`);
      if (!confirmed) {
        select.value = AdminState.activeEventId || '';
        return;
      }
      button.disabled = true;
      try {
        const result = await apiRequest('/api/admin/global-settings', {
          method: 'PATCH', jsonBody: { activeEventId: requestedEventId },
        });
        if (result.activeEventId !== requestedEventId) throw new Error('Backend ยังไม่ยืนยัน Active Event ตามค่าที่เลือก');
        const verified = await loadAdminGlobalSettings();
        if (!verified || verified.activeEventId !== requestedEventId) {
          throw new Error('บันทึกแล้วแต่ตรวจสอบ Active Event จาก Backend ไม่ตรงกับค่าที่เลือก');
        }
        showToast('บันทึกหน้าที่เผยแพร่เรียบร้อยแล้ว', 'success');
      } catch (err) {
        select.value = AdminState.activeEventId || '';
        showToast(err.message || 'บันทึกหน้าที่เผยแพร่ไม่สำเร็จ', 'error');
      } finally {
        button.disabled = false;
      }
    });
    on('btn-admin-global-audit', 'click', () => {
      const auditScope = document.getElementById('adm-audit-scope');
      if (auditScope) auditScope.value = 'global';
      goAdminSection('audit');
    });
    on('btn-toggle-audio', 'click', () => SoundEngine.toggle());

    // Home Page CTA Buttons
    on('btn-home-krathong', 'click', () => openCreatorForType('KRATHONG'));
    on('btn-home-lantern', 'click', () => openCreatorForType('LANTERN'));
    on('btn-home-live', 'click', () => switchView('live'));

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
    on('btn-live-audio', 'click', () => SoundEngine.toggle());
    on('btn-live-fullscreen', 'click', () => {
      const container = document.getElementById('view-live');
      if (!document.fullscreenElement && container && container.requestFullscreen) {
        container.requestFullscreen().catch(() => {});
      } else if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    });
    on('btn-live-create-krathong', 'click', () => openCreatorForType('KRATHONG'));
    on('btn-live-create-lantern', 'click', () => openCreatorForType('LANTERN'));

    // My Wishes CTA
    on('btn-mywishes-new-krathong', 'click', () => openCreatorForType('KRATHONG'));
    on('btn-mywishes-new-lantern', 'click', () => openCreatorForType('LANTERN'));

    // Detail Modal & Reactions & Reports
    on('btn-close-detail-modal', 'click', () => {
      document.getElementById('modal-release-detail').classList.add('hidden');
    });
    on('btn-detail-heart', 'click', () => handleSendHeartReaction());
    on('btn-detail-souvenir', 'click', () => {
      document.getElementById('modal-release-detail').classList.add('hidden');
      openSouvenirModal(AppState.live.selectedRelease);
    });
    on('btn-detail-report', 'click', () => {
      document.getElementById('modal-report').classList.remove('hidden');
    });

    // Souvenir Modal
    on('btn-close-souvenir-modal', 'click', () => {
      document.getElementById('modal-souvenir').classList.add('hidden');
    });
    on('btn-download-souvenir-png', 'click', () => downloadSouvenirPng());
    on('btn-share-souvenir-link', 'click', () => copySouvenirShareLink());

    // Report Modal
    on('btn-cancel-report', 'click', () => {
      document.getElementById('modal-report').classList.add('hidden');
    });
    on('btn-submit-report', 'click', async () => {
      const rel = AppState.live.selectedRelease;
      const reasonInput = document.getElementById('input-report-reason');
      if (!rel) return;
      try {
        await apiRequest(`/api/releases/${rel.id}/report`, {
          method: 'POST',
          jsonBody: { reason: reasonInput ? reasonInput.value : 'ข้อความไม่เหมาะสม' },
        });
        document.getElementById('modal-report').classList.add('hidden');
        showToast('ส่งรายงานให้ผู้ดูแลระบบตรวจสอบเรียบร้อยแล้ว', 'success');
      } catch (err) {
        showToast(err.message || 'ส่งรายงานไม่สำเร็จ', 'error');
      }
    });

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

    // My Selector Modal
    on('btn-close-my-selector', 'click', () => {
      document.getElementById('modal-my-selector').classList.add('hidden');
    });

    // Admin Panel Events
    on('form-admin-login', 'submit', async (e) => {
      e.preventDefault();
      const username = document.getElementById('input-admin-username').value;
      const password = document.getElementById('input-admin-password').value;
      try {
        const res = await apiRequest('/api/admin/login', {
          method: 'POST',
          jsonBody: { username, password },
        });
        showToast('เข้าสู่ระบบผู้ดูแลสำเร็จ', 'success');
        initAdminView();
      } catch (err) {
        showToast(err.message || 'เข้าสู่ระบบไม่สำเร็จ', 'error');
      }
    });

    on('btn-admin-logout', 'click', async () => {
      cancelAdminRouteRequest();
      AdminState.loaded.clear();
      try {
        await apiRequest('/api/admin/logout', { method: 'POST' });
        initAdminView();
      } catch (err) {
        showToast(err.message || 'ออกจากระบบไม่สำเร็จ', 'error');
      }
    });

    const selectAdminPanel = (panel) => {
      AdminState.section = 'management';
      AdminState.managementPanel = panel;
      updateAdminUrl();
      applyAdminRoute();
      void loadAdminCurrentRoute();
    };
    on('btn-adm-tab-dashboard', 'click', () => selectAdminPanel('dashboard'));
    on('btn-adm-tab-moderation', 'click', () => selectAdminPanel('moderation'));
    on('btn-adm-tab-settings', 'click', () => selectAdminPanel('settings'));
    on('btn-adm-tab-templates', 'click', () => selectAdminPanel('templates'));
    on('adm-audit-scope', 'change', () => { void loadAdminAuditLogs(); });
    on('btn-adm-audit-next', 'click', () => {
      if (AdminAuditState.offset + AdminAuditState.limit >= AdminAuditState.total) return;
      AdminAuditState.offset += AdminAuditState.limit;
      void loadAdminAuditLogs({ reset: false });
    });
    on('btn-adm-tab-participation', 'click', () => selectAdminPanel('participation'));

    on('btn-adm-report-apply', 'click', () => {
      AdminReportState.submissionsPage = 1;
      AdminReportState.groupsPage = 1;
      loadAdminParticipationReport();
    });
    on('btn-adm-report-submissions', 'click', () => {
      AdminReportState.view = 'submissions';
      document.getElementById('adm-report-submissions-view').classList.remove('hidden');
      document.getElementById('adm-report-participants-view').classList.add('hidden');
      document.getElementById('adm-report-group-mode-wrap').classList.add('hidden');
      loadAdminParticipationReport();
    });
    on('btn-adm-report-participants', 'click', () => {
      AdminReportState.view = 'participants';
      document.getElementById('adm-report-submissions-view').classList.add('hidden');
      document.getElementById('adm-report-participants-view').classList.remove('hidden');
      document.getElementById('adm-report-group-mode-wrap').classList.remove('hidden');
      loadAdminParticipationReport();
    });
    on('adm-report-group-mode', 'change', (e) => {
      AdminReportState.groupBy = e.target.value;
      AdminReportState.groupsPage = 1;
      if (AdminReportState.view === 'participants') loadAdminParticipationReport();
    });
    on('btn-adm-report-submissions-prev', 'click', () => {
      AdminReportState.submissionsPage = Math.max(1, AdminReportState.submissionsPage - 1);
      loadAdminParticipationReport();
    });
    on('btn-adm-report-submissions-next', 'click', () => {
      AdminReportState.submissionsPage += 1;
      loadAdminParticipationReport();
    });
    on('btn-adm-report-groups-prev', 'click', () => {
      AdminReportState.groupsPage = Math.max(1, AdminReportState.groupsPage - 1);
      loadAdminParticipationReport();
    });
    on('btn-adm-report-groups-next', 'click', () => {
      AdminReportState.groupsPage += 1;
      loadAdminParticipationReport();
    });
    on('btn-adm-export-submissions', 'click', () => downloadAdminParticipationReport('submissions'));
    on('btn-adm-export-groups', 'click', () => downloadAdminParticipationReport('groups'));

    const refreshModeration = () => { AdminState.moderationPage = 1; void loadAdminModerationTable(); };
    on('btn-adm-refresh-list', 'click', refreshModeration);
    on('adm-filter-status', 'change', refreshModeration);
    on('adm-filter-type', 'change', refreshModeration);
    on('adm-search-input', 'input', refreshModeration);
    on('btn-adm-moderation-prev', 'click', () => { AdminState.moderationPage = Math.max(1, AdminState.moderationPage - 1); void loadAdminModerationTable(); });
    on('btn-adm-moderation-next', 'click', () => { AdminState.moderationPage += 1; void loadAdminModerationTable(); });

    on('form-admin-settings', 'submit', async (e) => {
      e.preventDefault();
      try {
        const payload = {
          title: document.getElementById('adm-set-title').value,
          status: document.getElementById('adm-set-status').value,
          startAt: document.getElementById('adm-set-start').value,
          endAt: document.getElementById('adm-set-end').value,
          settings: {
            requireEventCode: document.getElementById('adm-set-require-code').checked,
            newEventCode: document.getElementById('adm-set-event-code').value.trim(),
            maxReleasesPerTypePerGuest: Number(document.getElementById('adm-set-max-per-type').value),
            maxSceneObjectsDesktop: Number(document.getElementById('adm-set-max-desktop').value),
            maxSceneObjectsMobile: Number(document.getElementById('adm-set-max-mobile').value),
            animationDurationSec: Number(document.getElementById('adm-set-anim-sec').value),
            dataRetentionDays: Number(document.getElementById('adm-set-retention-days').value),
            autoApproveAvatar: document.getElementById('adm-set-auto-avatar').checked,
          },
        };
        const res = await apiRequest('/api/admin/settings', { method: 'PATCH', jsonBody: payload });
        if (res.festival) {
          AppState.festival = res.festival;
          syncFestivalHeader();
        }
        document.getElementById('adm-set-event-code').value = '';
        showToast('บันทึกการตั้งค่าเทศกาลเรียบร้อยแล้ว', 'success');
      } catch (err) {
        showToast(err.message || 'บันทึกการตั้งค่าไม่สำเร็จ', 'error');
      }
    });

    on('form-adm-new-template', 'submit', async (e) => {
      e.preventDefault();
      const type = document.getElementById('adm-tpl-type').value;
      const name = document.getElementById('adm-tpl-name').value.trim();
      const description = document.getElementById('adm-tpl-desc').value.trim();
      if (!name) return;
      try {
        await apiRequest('/api/admin/templates', {
          method: 'POST',
          jsonBody: { type, name, description },
        });
        if (!isActiveLoyManagementPanel('templates')) return;
        document.getElementById('adm-tpl-name').value = '';
        document.getElementById('adm-tpl-desc').value = '';
        const fresh = await apiRequest('/api/admin/templates');
        if (fresh && fresh.templates) AppState.templates = fresh.templates;
        AdminState.loaded.delete('loykrathong:templates');
        void loadAdminManagementPanel(true);
        showToast('เพิ่ม Template ใหม่เรียบร้อยแล้ว', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    window.addEventListener('resize', () => {
      if (AppState.festivalModuleActive) resizeLiveCanvas();
    });
  }

  // ==================== INITIALIZATION ====================
  async function bootstrapApp() {
    wireEventListeners();
    window.addEventListener('pagehide', () => {
      if (activeResolverTimer) clearInterval(activeResolverTimer);
      activeResolverTimer = null;
      cancelAdminRouteRequest();
      clearFestivalModuleState();
    });
    window.addEventListener('popstate', () => {
      if (isAdminPath()) {
        readAdminRoute();
        navigateAdmin({ push: false });
      } else navigateEventsHome({ push: false });
    });
    window.addEventListener('pageshow', (event) => {
      if (!event.persisted) return;
      if (isAdminPath()) navigateAdmin({ push: false });
      else startActiveEventResolver();
    });
    if (isAdminPath()) {
      readAdminRoute();
      navigateAdmin({ push: false });
      hideResolverLoading();
      return;
    }
    startActiveEventResolver();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrapApp);
  } else {
    bootstrapApp();
  }
})();
