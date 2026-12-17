(function () {
  'use strict';

  let Artwork = window.LKArtwork || null;
  const appBase = document.querySelector('meta[name="app-base-path"]')?.content || '';
  const platformTitle = document.title;
  const originalPageTitle = 'Loy Krathong Online — Aconnect คืนแห่งคำอธิษฐาน | Virtual Festival';
  const appPath = (path) => path.startsWith('/api/') ? appBase + path : path;
  const staticPath = (path) => appBase + path;
  const templateDisplayName = (tpl) => Artwork?.templateDisplayName?.(tpl) || tpl?.name || '';
  const getDefaultTemplates = () => Artwork?.getDefaultTemplates?.() || [];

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
      if (options.christmas) headers['X-Expected-Event-Id'] = 'xmas-2027';
      const isFestivalModuleRequest = !options.christmas && /^\/api\/(festival|templates|releases|me\/releases|uploads|realtime)(\/|\?|$)/.test(endpoint);
      const generation = moduleGeneration;
      if (isFestivalModuleRequest) {
        // Only the Loy module owns these calls, including deferred upload callbacks.
        headers['X-Expected-Event-Id'] = 'loykrathong';
      } else if (/^\/api\/admin\/(dashboard|settings|templates|releases|participation|studio)(\/|\?|$)/.test(endpoint)) {
        headers['X-Management-Event-Id'] = AdminState.selectedManagementEventId;
        headers['X-Expected-Event-Id'] = AdminState.selectedManagementEventId;
      }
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
      if (isFestivalModuleRequest && generation !== moduleGeneration) {
        throw new DOMException('Festival changed', 'AbortError');
      }
      if (options.christmas) options.signal.throwIfAborted();
      if ((isFestivalModuleRequest || (options.christmas && christmasRealtime)) && resp.status === 409 && data.code === 'EVENT_MODULE_INACTIVE') {
        handleRealtimeEvent({ event: 'platform:active-event:updated' });
        throw new DOMException('Festival changed', 'AbortError');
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
    document.getElementById('site-header')?.classList.toggle('hidden', viewName === 'xmas' || viewName === 'admin');
    document.title = viewName === 'xmas' ? platformTitle
      : viewName === 'admin' ? 'ACONNECT Events | Admin' : originalPageTitle;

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
      loyScene.resizeLiveCanvas();
      loyScene.refreshLiveFestivalBatch();
    } else if (viewName === 'my-wishes') {
      loadMyWishes();
    } else if (viewName === 'admin') {
      initAdminView();
    } else if (viewName === 'creator') {
      loyCreator.renderCreatorUI();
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

  let sceneController = null;
  let christmasRealtime = null;
  let christmasSeason;
  function startChristmasScene() {
    if (sceneController) return;
    const controller = sceneController = new AbortController();
    const note = document.getElementById('x-note');
    note.textContent = 'กำลังโหลดฉาก…';
    const { signal } = controller;
    import(staticPath('/src/xmas/app.js')).then(async ({ start }) => {
      signal.throwIfAborted();
      const api = async (path, options = {}) => {
        signal.throwIfAborted();
        const data = await apiRequest('/api' + path, { ...options, signal, christmas:true,
          headers:{...options.headers,...(christmasSeason?{'X-Expected-Season':christmasSeason}:{})} });
        signal.throwIfAborted();
        return data;
      };
      const channel = await start({stage:document.getElementById('x-stage'),signal,base:appBase,notice:showToast,api});
      signal.throwIfAborted();
      christmasRealtime = channel;
      connectRealtimeEngine();
    }).catch(() => {
      if (controller.signal.aborted) return;
      clearFestivalModuleState();
      showResolverError({});
    });
  }

  function clearFestivalModuleState() {
    christmasRealtime = null;
    sceneController?.abort();
    sceneController = null;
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
    document.querySelectorAll('[id^="modal-"], #release-stage-modal').forEach(el => el.classList.add('hidden'));
    stopFestivalRealtimeEngine();
    loyScene?.stopFestivalCanvasLoop();
    loyAudio?.stop();
    document.querySelectorAll('[data-festival-src]').forEach((img) => img.removeAttribute('src'));
  }

  // One set of controls per document. Event changes stop playback and the frame loop.
  let loyAudio, loyCreator, loySouvenir, loyScene;

  async function loadLoyCode(generation) {
    if (loyScene) return;
    const [{ createAudio }, { createCreator }, { createSouvenir }, { createScene }] = await Promise.all([
      import(staticPath('/src/loykrathong/audio.js')),
      import(staticPath('/src/loykrathong/creator.js')),
      import(staticPath('/src/loykrathong/souvenir.js')),
      import(staticPath('/src/loykrathong/scene.js')),
      loadFestivalArtwork(),
    ]);
    if (loyScene || generation !== moduleGeneration) return;
    const common = { AppState, Artwork, showToast, on };
    loyAudio = createAudio({ AppState, appBase, showToast, on });
    loySouvenir = createSouvenir({ ...common, appPath, festivalDisplayTitle, roundRect, templateDisplayName });
    loyScene = createScene({
      ...common, apiRequest, escapeHtml, exitLiveFullscreen, openReleaseDetailModal,
      renderStatsEverywhere, roundRect, switchView, getCachedAvatarImage: loySouvenir.getCachedAvatarImage,
      getReleaseProgress: () => loyCreator.getReleaseProgress(),
    });
    loyCreator = createCreator({
      ...common, apiRequest, escapeHtml, getGeneration: () => moduleGeneration, renderStatsEverywhere,
      showLookupModal, switchView, syncFestivalHeader, templateDisplayName,
      activateMyReleasePriorityInLive: loyScene.activateMyReleasePriorityInLive,
    });
  }

  async function loadLoyKrathongModule(generation) {
    const controller = new AbortController();
    moduleAbortController = controller;
    await loadLoyCode(generation);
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
    loyCreator.renderCreatorUI();
    const params = new URLSearchParams(window.location.search);
    const sharedId = params.get('release');
    switchView(sharedId ? 'live' : 'home');
    hideResolverLoading();
    loyScene.startFestivalCanvasLoop();
    connectRealtimeEngine();
    if (sharedId) {
      try {
        const res = await apiRequest(`/api/releases/${sharedId}`, { signal: controller.signal });
        if (generation === moduleGeneration && res.release) {
          loyScene.upsertSceneObject(res.release, false);
          openReleaseDetailModal(res.release);
        }
      } catch (_) {}
    }
  }

  async function resolveActiveEvent({ showLoading = false } = {}) {
    if (resolverInFlight) return;
    resolverInFlight = true;
    const requestGeneration = moduleGeneration;
    let retryAfterSwitch = false;
    let pendingModuleLoad = null;
    try {
      if (showLoading || !AppState.activeEventId) showResolverLoading();
      const result = await apiRequest('/api/events/active');
      if (requestGeneration !== moduleGeneration) {
        retryAfterSwitch = true;
        return;
      }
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
        const nextSeason=result.events?.find(e=>e.id===activeEventId)?.seasonId;
        if(sceneController && christmasSeason!==nextSeason){
          clearFestivalModuleState();
          AppState.activeEventId=activeEventId;
        }
        christmasSeason=nextSeason;
        if (AppState.currentView !== 'xmas') switchView('xmas');
        if (!result.events?.some(e => e.id === activeEventId && e.moduleStatus === 'READY')) throw Error('อยู่ระหว่างเตรียมระบบกิจกรรม');
        startChristmasScene();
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
      if (requestGeneration !== moduleGeneration) retryAfterSwitch = true;
      else if (err.name !== 'AbortError') {
        clearFestivalModuleState();
        showResolverError(err);
      }
    } finally {
      resolverInFlight = false;
      if (retryAfterSwitch && !isAdminPath()) void resolveActiveEvent({ showLoading: true });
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

  // ==================== RELEASE DETAIL POPUP & HEART REACTION (5.7 & 5.8) ====================
  async function openReleaseDetailModal(releaseSummary) {
    if (!releaseSummary) return;
    exitLiveFullscreen();
    let release = releaseSummary;
    try {
      const fresh = await apiRequest(`/api/releases/${releaseSummary.id}`);
      if (fresh && fresh.release) {
        release = fresh.release;
        loyScene.upsertSceneObject(release, false);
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
      loyScene.renderLiveQuickStrip();
      if (res.alreadyReacted) {
        showToast('คุณได้ส่งหัวใจให้รายการนี้แล้ว ❤️', 'info');
      } else {
        loyAudio.playChimeNote(880, 0.07);
        showToast('ส่งหัวใจและคำอวยพรสำเร็จ ❤️', 'success');
      }
    } catch (err) {
      showToast(err.message || 'ไม่สามารถส่งหัวใจได้', 'error');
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
      loyScene.renderReleaseStageCanvas(0, true);
      const stageCanvas = document.getElementById('release-stage-canvas');
      if (stageCanvas) ctx.drawImage(stageCanvas, 0, 0, W, H);
      return;
    }

    loyScene.drawBackdropScene(ctx, W, H, 0, true);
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
        loyScene.focusAndHighlightMyRelease(r);
      });
      card.querySelector('[data-action="souvenir"]').addEventListener('click', () => {
        loySouvenir.openSouvenirModal(r);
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
    document.getElementById('x-admin')?.classList.toggle('hidden', isLoy);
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
    AdminState.managementPanel = AdminState.selectedManagementEventId === 'xmas-2027' ? window.xAdmin.panel(params.get('panel')) : ['dashboard', 'settings', 'templates', 'moderation', 'participation'].includes(params.get('panel')) ? params.get('panel') : 'dashboard';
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
    window.xAdmin?.clear();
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
      if (AdminState.section === 'management' && AdminState.selectedManagementEventId === 'xmas-2027') {
        if (!AdminState.events.some(e => e.id === 'xmas-2027' && e.moduleStatus === 'READY')) {
          document.getElementById('x-admin').textContent = 'อยู่ระหว่างเตรียมระบบกิจกรรม';
          return;
        }
        return await window.xAdmin.render({
          state: AdminState, signal: controller.signal, apiRequest, showToast, base: appBase,
          esc: value => escapeHtml(String(value ?? '')), expired: initAdminView,
          open: panel => {
            AdminState.managementPanel = panel;
            updateAdminUrl();
            void loadAdminCurrentRoute();
          },
          refresh: loadAdminCurrentRoute,
          updateLabel: label=>{
            applyAdminGlobalSettings({activeEventId:AdminState.activeEventId,
              events:AdminState.events.map(e=>e.id==='xmas-2027'?{...e,label}:e)});
            applyAdminManagementEvent();
          },
        });
      }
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
    q.set('managementEventId', AdminState.selectedManagementEventId);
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
        const change = l.adminChange;
        const labels = { schedule:'เวลาเปิด–ปิด', activities:'กิจกรรม', avatars:'Avatar', presetWishes:'คำอวยพรสำเร็จรูป',
          moderationStatus:'คำอวยพร', avatarModerationStatus:'รูปภาพ', reports:'รายงาน' };
        const summary = change ? [change.areas.map(k => labels[k]).join(' · '),
          change.before && change.after && change.before !== change.after ? [change.before,change.after].join(' → ') : ''].join(' ') : '';
        const transition = l.details?.previousActiveEventId !== undefined
          ? `<span class="block text-slate-400">${escapeHtml(l.details.previousActiveEventId || 'ไม่ทราบ')} → ${escapeHtml(l.details.activeEventId || 'ไม่ทราบ')}</span>` : '';
        return `
      <div class="p-2.5 rounded-lg bg-slate-900/80 border border-white/10 flex items-center justify-between gap-2">
        <div>
          <span class="text-[10px] rounded-full border border-white/15 px-2 py-0.5 text-slate-300">${scopeLabel}</span>
          <span class="font-semibold text-amber-300">${escapeHtml(l.action)}</span>
          <span class="text-slate-300 ml-1">(${escapeHtml(l.targetId || '')})</span>
          <span class="text-slate-400 ml-1">โดย ${escapeHtml(l.adminUsername || 'admin')}</span>
          ${transition}<span class="block text-slate-300">${escapeHtml(summary)}</span>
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
    if (reset) {
      AdminAuditState.offset = 0;
      document.getElementById('adm-audit-logs-list').textContent = 'กำลังโหลด…';
    }
    const query = new URLSearchParams({ scope: AdminAuditState.scope, limit: String(AdminAuditState.limit), offset: String(AdminAuditState.offset) });
    if (AdminAuditState.eventId) query.set('eventId', AdminAuditState.eventId);
    if(AdminAuditState.eventId==='xmas-2027'){
      const season=AdminState.xSeason||AdminState.events.find(e=>e.id==='xmas-2027')?.seasonId;
      if(season)query.set('season',season);
    }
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
      document.getElementById('adm-audit-logs-list').textContent = 'โหลดประวัติไม่สำเร็จ';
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
      const ws = new WebSocket(`${proto}//${window.location.host}${appBase}/ws?expectedEventId=${encodeURIComponent(AppState.activeEventId)}`);
      realtimeSocket = ws;
      ws.addEventListener('open', () => { reconnectDelayMs = 1000; });
      ws.addEventListener('message', (ev) => {
        if (realtimeSocket !== ws || realtimeStopped) return;
        try { handleRealtimeEvent(JSON.parse(ev.data)); } catch (_) {}
      });
      ws.addEventListener('close', () => {
        if (realtimeSocket !== ws) return;
        realtimeSocket = null;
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
      if (AppState.currentView === 'live') void loyScene.refreshLiveFestivalBatch(AppState.live.priorityReleaseId);
    }, 18000);
  }

  async function pollRealtimeEvents() {
    if (!realtimeStopped && christmasRealtime) return christmasRealtime.poll();
    if (realtimeStopped || !AppState.festivalModuleActive) return;
    try {
      const since = AppState.live.lastPollSeq || 0;
      const res = await apiRequest(`/api/realtime/poll?since=${since}`);
      if (realtimeStopped || !AppState.festivalModuleActive) return;
      if (res.festivalId !== AppState.festival?.id) return;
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
      loyScene.renderLiveQuickStrip();
      void loyScene.refreshLiveFestivalBatch(AppState.live.priorityReleaseId);
    }
    return restarted;
  }

  function handleRealtimeEvent(envelope) {
    if (!envelope || !envelope.event) return;
    if (envelope.event === 'platform:active-event:updated') {
      showResolverLoading();
      clearFestivalModuleState();
      AppState.activeEventId = null;
      void resolveActiveEvent({ showLoading: true });
      return;
    }
    if (christmasRealtime) return christmasRealtime.receive(envelope);
    if (!AppState.festivalModuleActive || envelope.festivalId !== AppState.festival?.id) return;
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
      loyScene.upsertSceneObject(data.release, false, true);
      renderStatsEverywhere(AppState.stats);
    } else if (event === 'festival:release:reacted' && data) {
      const obj = AppState.live.itemsMap.get(data.releaseId);
      if (obj) {
        obj.release.heartCount = data.heartCount;
        obj.heartBurstAt = Date.now();
        loyScene.renderLiveQuickStrip();
      } else {
        const seq = envelope.seq;
        void apiRequest(`/api/releases/${data.releaseId}`).then((res) => {
          if (res.release && AppState.live.lastReleaseSeq.get(data.releaseId) === seq) loyScene.upsertSceneObject(res.release, false, true);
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
        loyScene.renderLiveQuickStrip();
      } else if (data.release) {
        loyScene.upsertSceneObject(data.release, false, true);
      }
    } else if (event === 'festival:settings:updated' && data) {
      AppState.festival = { ...AppState.festival, ...data, settings: { ...AppState.festival.settings, ...(data.settings || {}) } };
      syncFestivalHeader();
      if (data.activeEventId || data.selectedLandingPage) void resolveActiveEvent({ showLoading: true });
    }
  }

  // ==================== 60FPS rendering lives in loykrathong/scene.js ====================
  // ==================== UTILITIES ====================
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

  // ==================== EVENT LISTENERS WIRING ====================
  const on = (id, ev, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(ev, fn);
  };

  function wireEventListeners() {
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

    // Top Navigation
    on('btn-nav-brand', 'click', () => switchView('home'));
    on('btn-nav-home', 'click', () => switchView('home'));
    on('btn-nav-create-krathong', 'click', () => loyCreator.openCreatorForType('KRATHONG'));
    on('btn-nav-create-lantern', 'click', () => loyCreator.openCreatorForType('LANTERN'));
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
        loyScene.upsertSceneObject(res.release, false);
        AppState.live.cameraFocusId = res.release.id;
        AppState.live.cameraFocusUntil = Date.now() + 10000;
      } catch (err) { document.getElementById('lookup-error').textContent = err.message || 'ไม่สามารถเปิด Live ได้'; }
    });
    on('btn-nav-admin', 'click', () => navigateAdmin());
    on('btn-xmas-admin', 'click', () => navigateAdmin());
    for (const id of ['btn-admin-home','btn-admin-logout','admin-main-navigation']) {
      document.getElementById(id)?.addEventListener('click', event => {
        if (event.target.closest('button') && !window.xAdmin.leave()) event.stopImmediatePropagation();
      }, true);
    }
    on('btn-admin-login-home', 'click', () => navigateEventsHome());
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
      if (!window.xAdmin.leave()) { event.target.value = AdminState.selectedManagementEventId; return; }
      AdminState.managementPanel = 'dashboard';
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

    // Home Page CTA Buttons
    on('btn-home-krathong', 'click', () => loyCreator.openCreatorForType('KRATHONG'));
    on('btn-home-lantern', 'click', () => loyCreator.openCreatorForType('LANTERN'));
    on('btn-home-live', 'click', () => switchView('live'));

    on('btn-live-create-krathong', 'click', () => loyCreator.openCreatorForType('KRATHONG'));
    on('btn-live-create-lantern', 'click', () => loyCreator.openCreatorForType('LANTERN'));

    // My Wishes CTA
    on('btn-mywishes-new-krathong', 'click', () => loyCreator.openCreatorForType('KRATHONG'));
    on('btn-mywishes-new-lantern', 'click', () => loyCreator.openCreatorForType('LANTERN'));

    // Detail Modal & Reactions & Reports
    on('btn-close-detail-modal', 'click', () => {
      document.getElementById('modal-release-detail').classList.add('hidden');
    });
    on('btn-detail-heart', 'click', () => handleSendHeartReaction());
    on('btn-detail-souvenir', 'click', () => {
      document.getElementById('modal-release-detail').classList.add('hidden');
      loySouvenir.openSouvenirModal(AppState.live.selectedRelease);
    });
    on('btn-detail-report', 'click', () => {
      document.getElementById('modal-report').classList.remove('hidden');
    });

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
      if (AppState.festivalModuleActive) loyScene.resizeLiveCanvas();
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
      if (!window.xAdmin.leave()) { updateAdminUrl(); return; }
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
