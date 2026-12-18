const fs = require('fs');
const crypto = require('crypto');
const { db, christmasKey } = require('../db/database');
const { catalogPath } = require('../services/catalogImage');
const christmasPublic = require('../services/christmasPublic');
const { verifySecret } = require('../db/seed');
const {
  validateReleasePayload,
  projectReleaseForViewer,
  sanitizePlainText,
} = require('../models/schemas');
const {
  checkEventCodeAccess,
  issueEventCodeToken,
  verifyAdminRequest,
  isSecureRequest,
  appendSetCookie,
} = require('../middleware/auth');
const { rateLimiter } = require('../middleware/rateLimiter');
const {
  processAndStoreAvatar,
  getAvatarFilePath,
  deleteAvatarAsset,
} = require('../services/imageService');
const { rotationService } = require('../services/rotationService');
const { socketService } = require('../services/socketService');
const { closeFestivalIfDue } = require('../services/festivalScheduleService');
const {
  DEFAULT_LANDING_PAGE,
  LANDING_PAGES,
  ACTIVE_EVENTS, configuredEvents,
  getSelectedLandingPage,
  getActiveEventId,
} = require('../services/eventPageService');

const {
  resolveActiveContext, assertExpectedEvent, assertStillActive, festivalFilter, scopedKey,
} = require('../services/eventContextService');

async function getTemplatesMap(festivalId) {
  const map = new Map();
  for (const t of await db.findAll('templates', null, festivalFilter(festivalId))) {
    map.set(t.id, t);
  }
  return map;
}

async function ensureLookupCode(release, festivalId, eventId) {
  if (release.lookupCode) return release;
  await assertStillActive(eventId);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const updated = await db.collection('releases').findOneAndUpdate(
        { _id: release.id, lookupCode: null, ...festivalFilter(festivalId) },
        { $set: { lookupCode: crypto.randomBytes(16).toString('hex') } },
        { returnDocument: 'after' }
      );
      return updated || await db.findById('releases', release.id, festivalId);
    } catch (err) {
      if (err.code !== 11000 || attempt === 2) throw err;
    }
  }
}

async function handlePublicRoutes(req, res, pathname, query, sendJson, parseBodyBuffer, parseJsonBody) {
  if (req.method === 'GET' && pathname === '/api/events/active') {
    try {
      const activeEventId = await getActiveEventId();
      return sendJson(res, 200, { ok: true, activeEventId, events: activeEventId==='xmas-2027' ? await configuredEvents() : ACTIVE_EVENTS });
    } catch (error) {
      return sendJson(res, 503, { ok: false, code: 'ACTIVE_EVENT_UNAVAILABLE', error: 'ไม่สามารถโหลดกิจกรรมที่เผยแพร่ได้' });
    }
  }

  try {
    const generation = socketService.generation;
    const context = await resolveActiveContext(req, query);
    context.generation = generation;
    const readBody = async (request, maxBytes) => {
      const body = await parseJsonBody(request, maxBytes);
      if (context.eventId === 'xmas-2027' && (!body || typeof body !== 'object' || Array.isArray(body))) {
        throw Object.assign(new Error('INVALID_BODY'), {statusCode:400,code:'INVALID_BODY'});
      }
      assertExpectedEvent(req, query, context.eventId, body,context.festivalId);
      return body;
    };
    return await handleFestivalRoutes(req, res, pathname, query, sendJson, parseBodyBuffer, readBody, context);
  } catch (error) {
    if (!error.statusCode || !error.code) throw error;
    return sendJson(res, error.statusCode, {
      ok: false, code: error.code, activeEventId: error.activeEventId, error: error.message,
    });
  }
}

async function handleFestivalRoutes(req, res, pathname, query, sendJson, parseBodyBuffer, parseJsonBody, context) {
  const { eventId, festivalId } = context;
  const festival = await closeFestivalIfDue(context.festival);
  const christmas = eventId === 'xmas-2027';
  const christmasConfig = christmas ? require('../services/christmasConfig') : null;
  if (!christmas) festival.selectedLandingPage = await getSelectedLandingPage(festival);
  const guestId = req.guestId;
  socketService.touchGuestPresence(guestId, festivalId);

  if (christmas) {
    if (query.has('employeeId') || query.has('normalizedEmployeeId')) {
      return sendJson(res, 400, { ok: false, code: 'EMPLOYEE_SEARCH_UNAVAILABLE' });
    }
    const media=pathname.match(/^\/api\/scene-media\/([a-f0-9-]{36})$/);
    if(media && req.method==='GET'){
      if(!require('../services/christmasStudio').references(festival.scenePublished).includes(media[1]))return sendJson(res,404,{ok:false});
      return require('../services/sceneMedia').serve(res,media[1]);
    }
    const catalog = pathname.match(/^\/api\/catalog-avatars\/([A-Za-z0-9_-]{1,80})$/);
    if (req.method === 'GET' && catalog) {
      const id = catalog[1];
      if (festival.avatarDefaults?.includes(id) || !festival.settings.avatars.some(a => a.id === id && (a.isActive || a.retained))) return sendJson(res, 404, { ok: false });
      let bytes;
      try {
        bytes = await fs.promises.readFile(catalogPath(id,festivalId), { flag: fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW });
      } catch (error) {
        if (['ENOENT', 'ELOOP'].includes(error.code)) return sendJson(res, 404, { ok: false });
        throw error;
      }
      res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
      return res.end(bytes);
    }
    if (req.method === 'GET' && pathname === '/api/festival') {
      const view = christmasConfig.publicChristmasConfig(festival);
      view.settings.retainedAvatars=festival.settings.avatars.filter(a=>a.retained && !a.isActive).map(({id})=>({id}));
      await Promise.all([...view.settings.avatars,...view.settings.retainedAvatars].map(async avatar => {
        if(festival.avatarDefaults?.includes(avatar.id))return;
        const file = await fs.promises.lstat(catalogPath(avatar.id,festivalId)).catch(error => {
          if (error.code !== 'ENOENT') throw error;
        });
        if (file?.isFile()) avatar.imageUrl = '/api/catalog-avatars/' + avatar.id + '?eventId=xmas-2027';
      }));
      return sendJson(res, 200, { ok:true, festival:view, remaining:await db.christmasQuota(festivalId,guestId),
        accessGranted:checkEventCodeAccess(req,festival), stats:await socketService.buildStatsPayload(festivalId) });
    }
    if (req.method === 'GET' && pathname === '/api/me/participation') {
      const result = await christmasPublic.participation(festivalId, guestId, query);
      return sendJson(res, 200, { ok:true, ...result });
    }
    if (req.method === 'GET' && ['/api/releases/live','/api/me/releases'].includes(pathname)) {
      const result = await christmasPublic.wishPage(festivalId, guestId, query, pathname === '/api/me/releases');
      return sendJson(res, 200, { ok:true, ...result });
    }
  }

  // 1. GET /api/festival
  if (req.method === 'GET' && pathname === '/api/festival') {
    const stats = await socketService.buildStatsPayload(festival.id);
    const hasAccess = checkEventCodeAccess(req, festival);
    const myReleases = await db.findByGuestId(guestId, festivalId);
    const myKrathongCount = myReleases.filter((r) => r.type === 'KRATHONG').length;
    const myLanternCount = myReleases.filter((r) => r.type === 'LANTERN').length;
    const maxPerType = (festival.settings && festival.settings.maxReleasesPerTypePerGuest) || 1;

    return sendJson(res, 200, {
      ok: true,
      festival: {
        id: festival.id,
        title: festival.title,
        subtitle: festival.subtitle,
        startAt: festival.startAt,
        endAt: festival.endAt,
        status: festival.status,
        selectedLandingPage: festival.selectedLandingPage || DEFAULT_LANDING_PAGE,
        landingPages: LANDING_PAGES,
        settings: {
          requireEventCode: Boolean(festival.settings.requireEventCode),
          maxReleasesPerTypePerGuest: maxPerType,
          maxSceneObjectsDesktop: festival.settings.maxSceneObjectsDesktop || 32,
          maxSceneObjectsMobile: festival.settings.maxSceneObjectsMobile || 16,
          animationDurationSec: festival.settings.animationDurationSec || 90,
          myReleasePrioritySec: festival.settings.myReleasePrioritySec || 90,
          dataRetentionDays: festival.settings.dataRetentionDays || 90,
          privacyNoticeText: festival.settings.privacyNoticeText,
        },
      },
      accessGranted: hasAccess,
      guestSession: {
        myKrathongCount,
        myLanternCount,
        canReleaseKrathong: myKrathongCount < maxPerType,
        canReleaseLantern: myLanternCount < maxPerType,
      },
      stats,
    });
  }

  // 2. POST /api/festival/verify-code
  if (req.method === 'POST' && pathname === '/api/festival/verify-code') {
    const rl = rateLimiter.checkRequest(req, 'code', guestId, 15, 60000);
    if (!rl.allowed) {
      return sendJson(res, 429, { ok: false, error: 'พยายามกรอกรหัสเกินจำนวนครั้ง กรุณารอสักครู่' });
    }
    const body = await parseJsonBody(req);
    const code = String(body.eventCode || '').trim().toUpperCase();
    if (!festival.settings.requireEventCode) {
      return sendJson(res, 200, { ok: true, accessGranted: true });
    }
    const isValid = verifySecret(code, festival.settings.eventCodeSalt, festival.settings.eventCodeHash);
    if (!isValid) {
      return sendJson(res, 403, { ok: false, error: 'รหัสเข้าร่วมกิจกรรม (Event Code) ไม่ถูกต้อง' });
    }
    await assertStillActive(eventId);
    const eventToken = issueEventCodeToken(festival);
    appendSetCookie(res, `lk_event_access=${encodeURIComponent(eventToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${isSecureRequest(req) ? '; Secure' : ''}`);
    return sendJson(res, 200, {
      ok: true,
      accessGranted: true,
    });
  }

  // 3. GET /api/templates
  if (req.method === 'GET' && pathname === '/api/templates') {
    const typeFilter = query.get('type') ? query.get('type').toUpperCase() : null;
    if (christmas) {
      const types = christmasPublic.TYPES.filter(t => festival.settings.activities[t].enabled && (!typeFilter || t === typeFilter));
      if (typeFilter && !christmasPublic.TYPES.includes(typeFilter)) return sendJson(res,400,{ok:false,code:'INVALID_ACTIVITY'});
      const templates = await db.collection('templates').find({festivalId,type:{$in:types},isActive:true},
        {projection:{_id:0,id:1,festivalId:1,type:1,name:1,asset:1,preview:1,sortOrder:1,rendering:1,isActive:1}})
        .sort({sortOrder:1,_id:1}).toArray();
      if(types.includes('ORNAMENT'))templates.push(...require('../services/christmasStudio').customTemplates(festival));
      return sendJson(res,200,{ok:true,templates});
    }
    const list = (await db
      .findAll('templates', (t) => t.isActive && (!typeFilter || t.type === typeFilter), festivalFilter(festivalId)))
      .sort((a, b) => (a.sortOrder || 99) - (b.sortOrder || 99));
    return sendJson(res, 200, { ok: true, templates: list });
  }

  // 4. POST /api/uploads/avatar
  if (req.method === 'POST' && pathname === '/api/uploads/avatar') {
    if (christmas && (festival.status !== 'OPEN' || !festival.settings.allowPhotoUpload)) {
      return sendJson(res, 403, { ok: false, code: 'PHOTO_UPLOAD_UNAVAILABLE',
        error: festival.status === 'OPEN' ? 'กิจกรรมนี้ไม่เปิดให้อัปโหลดรูปภาพ' : festival.closingMessage || 'ปิดรับคำอวยพรแล้ว' });
    }
    if (!checkEventCodeAccess(req, festival)) {
      return sendJson(res, 403, { ok: false, error: 'กรุณายืนยันรหัสกิจกรรมก่อนอัปโหลดรูปภาพ' });
    }
    const rl = rateLimiter.checkRequest(req, 'upload', guestId, 12, 60000);
    if (!rl.allowed) {
      return sendJson(res, 429, { ok: false, error: 'อัปโหลดรูปภาพถี่เกินไป กรุณารอสักครู่' });
    }
    try {
      const contentType = req.headers['content-type'] || '';
      let imageBuffer = null;
      let declaredMime = null;
      let offsetX = 0;
      let offsetY = 0;
      let zoom = 1;

      if (contentType.includes('application/json')) {
        const body = await parseJsonBody(req, 8 * 1024 * 1024);
        let b64 = String(body.imageBase64 || '');
        if (b64.startsWith('data:')) {
          const dataUrl = b64.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/i);
          if (!dataUrl) throw new Error('รูปแบบ MIME หรือ Base64 ไม่ถูกต้อง');
          declaredMime = dataUrl[1].toLowerCase();
          b64 = dataUrl[2];
        }
        if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(b64)) {
          throw new Error('รูปแบบ Base64 ไม่ถูกต้อง');
        }
        imageBuffer = Buffer.from(b64, 'base64');
        offsetX = Number(body.offsetX) || 0;
        offsetY = Number(body.offsetY) || 0;
        zoom = Number(body.zoom) || 1;
      } else {
        declaredMime = contentType.split(';', 1)[0].trim().toLowerCase();
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(declaredMime)) {
          throw new Error('รองรับเฉพาะ MIME image/jpeg, image/png หรือ image/webp');
        }
        imageBuffer = await parseBodyBuffer(req, 6 * 1024 * 1024);
        offsetX = Number(query.get('offsetX')) || 0;
        offsetY = Number(query.get('offsetY')) || 0;
        zoom = Number(query.get('zoom')) || 1;
      }

      const asset = await processAndStoreAvatar({
        expectedOpenFestival: christmas ? festival : undefined,
        buffer: imageBuffer,
        festivalId,
        eventId,
        guestId,
        declaredMime,
        offsetX,
        offsetY,
        zoom,
      });

      return sendJson(res, 201, {
        ok: true,
        avatarAsset: {
          id: asset.id,
          mimeType: asset.mimeType,
          cropParams: asset.cropParams,
          previewUrl: `/api/my-avatar-preview/${asset.id}/256`,
        },
      });
    } catch (err) {
      if (err.statusCode) throw err;
      return sendJson(res, 400, { ok: false, error: err.message || 'ไฟล์รูปภาพไม่ถูกต้อง' });
    }
  }

  // 4b. GET /api/my-avatar-preview/:assetId/:size (Owner preview before/after release)
  const myPreviewMatch = pathname.match(/^\/api\/my-avatar-preview\/([^/]+)\/(128|256)$/);
  if (req.method === 'GET' && myPreviewMatch) {
    const [, assetId, size] = myPreviewMatch;
    const asset = await db.findById('avatars', assetId, festivalId);
    const admin = await verifyAdminRequest(req);
    if (!asset || (asset.guestId !== guestId && !admin)) {
      return sendJson(res, 404, { ok: false, error: 'ไม่พบรูปภาพหรือไม่มีสิทธิ์เข้าถึง' });
    }
    const filePath = await getAvatarFilePath(assetId, size, festivalId);
    if (!filePath) return sendJson(res, 404, { ok: false, error: 'ไม่พบไฟล์รูปภาพ' });
    res.writeHead(200, {
      'Content-Type': 'image/webp',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return fs.createReadStream(filePath).pipe(res);
  }

  // 4c. GET /api/avatars/:releaseId/:size (Protected release avatar endpoint enforcing privacy & moderation)
  const avatarMatch = pathname.match(/^\/api\/avatars\/([^/]+)\/(128|256)$/);
  if (req.method === 'GET' && avatarMatch) {
    const [, releaseId, size] = avatarMatch;
    const release = await db.findById('releases', releaseId, festivalId);
    if (christmas) christmasPublic.requireActivity(release, query);
    if (!release || release.moderationStatus === 'DELETED') {
      return sendJson(res, 404, { ok: false, error: 'ไม่พบรายการ' });
    }
    const admin = await verifyAdminRequest(req);
    const projected = projectReleaseForViewer(
      release,
      guestId,
      Boolean(admin),
      false,
      Boolean(festival.settings.autoApproveAvatar)
    );
    if (!projected || !projected.hasCustomAvatar || !release.avatarAssetId) {
      return sendJson(res, 403, { ok: false, error: 'ไม่อนุญาตให้เข้าถึงรูปภาพนี้' });
    }
    const filePath = await getAvatarFilePath(release.avatarAssetId, size, festivalId);
    if (!filePath) {
      return sendJson(res, 404, { ok: false, error: 'ไม่พบไฟล์รูปภาพ' });
    }
    res.writeHead(200, {
      'Content-Type': 'image/webp',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return fs.createReadStream(filePath).pipe(res);
  }

  // 5. POST /api/releases
  if (req.method === 'POST' && pathname === '/api/releases') {
    if (!christmas && (festival.selectedLandingPage || DEFAULT_LANDING_PAGE) !== DEFAULT_LANDING_PAGE) {
      return sendJson(res, 403, { ok: false, error: 'หน้าเทศกาลที่เลือกยังไม่เปิดให้ส่งคำอธิษฐาน' });
    }
    if (festival.status !== 'OPEN') {
      return sendJson(res, 403, { ok: false, error: christmas ? festival.closingMessage || 'ปิดรับคำอวยพรแล้ว' : 'ขณะนี้กิจกรรมปิดรับการปล่อยกระทงและโคมชั่วคราว' });
    }
    if (!checkEventCodeAccess(req, festival)) {
      return sendJson(res, 403, { ok: false, error: 'กรุณากรอกรหัสเข้าร่วมกิจกรรม (Event Code) ก่อนดำเนินการ' });
    }
    const rl = rateLimiter.checkRequest(req, 'release', guestId, 20, 60000);
    if (!rl.allowed) {
      return sendJson(res, 429, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
    }

    const body = await parseJsonBody(req);
    let validation;
    if (christmas) {
      const template = typeof body?.templateId === 'string' &&
        (require('../services/christmasStudio').customTemplates(festival).find(t=>t.id===body.templateId) ||
         await db.findById('templates',body.templateId,festivalId));
      validation = christmasConfig.validateChristmasRelease(body, new Map(template ? [[template.id,template]] : []), festival);
    } else {
      validation = validateReleasePayload(body, await getTemplatesMap(festivalId));
    }
    if (!validation.valid) {
      return sendJson(res, 400, { ok: false, error: validation.errors[0], errors: validation.errors });
    }

    const { sanitized } = validation;

    // Check idempotency key FIRST before checking quota so retries return the original release (AC11)
    if (sanitized.idempotencyKey) {
      const key = christmas ? christmasKey({ ...sanitized, guestId, festivalId }) : scopedKey(festivalId, sanitized.idempotencyKey);
      let existingDoc = (await db.findAll('releases', null, {
        ...festivalFilter(festivalId), guestId, idempotencyKey: key,
      }))[0];
      if (christmas && !existingDoc) {
        // Reconstruct pre-upgrade keys only from this guest's own historical rows.
        const legacy = await db.collection('releases').find({
          festivalId, guestId, type:sanitized.type, christmasQuotaSubject:/^employee:/
        }).toArray();
        existingDoc = legacy.find(row => row.idempotencyKey === scopedKey(festivalId,
          [guestId,row.christmasQuotaSubject,row.type,sanitized.idempotencyKey]));
      }
      if (existingDoc) {
          if (christmas && existingDoc.moderationStatus === 'DELETED') return sendJson(res,409,{ok:false,code:'WISH_DELETED'});
          existingDoc = await ensureLookupCode(existingDoc, festivalId, eventId);
          const projected = projectReleaseForViewer(
            existingDoc,
            guestId,
            false,
            await db.hasReaction(existingDoc.id, guestId, festivalId),
            Boolean(festival.settings.autoApproveAvatar)
          );
          return sendJson(res, 200, {
            ok: true,
            deduplicated: true,
            release: projected,
            stats: await socketService.buildStatsPayload(festival.id),
          });
      }
    }

    if (christmas && sanitized.type==='FIREWORK' && festival.settings.fireworkMode!=='WISH') {
      return sendJson(res,409,{ok:false,code:'FIREWORK_FREE_PLAY',error:'ขณะนี้ยิงพลุเล่นได้โดยไม่ส่งคำอวยพร กรุณาเปิดเมนูยิงพลุอีกครั้ง'});
    }
    // Check release quota per guest per type
    const testQuota = process.env.NODE_ENV === 'test' && process.env.LK_MONGO_TEST_MODE === 'loykrathong_db_prelaunch'
      ? Number(process.env.LK_TEST_RELEASE_QUOTA)
      : 0;
    const maxPerType = christmas ? 1 : testQuota > 0 ? testQuota : Number(festival.settings.maxReleasesPerTypePerGuest) || 1;
    const myExistingOfType = christmas ? [] : (await db
      .findByGuestId(guestId, festivalId))
      .filter((r) => r.type === sanitized.type);
    // Concurrent retries must reach the transactional idempotency check even if
    // another request filled the quota after the first key lookup.
    if (!sanitized.idempotencyKey && myExistingOfType.length >= maxPerType) {
      return sendJson(res, 429, {
        ok: false,
        error: `ท่านได้ปล่อย${sanitized.type === 'KRATHONG' ? 'กระทง' : 'โคมลอย'}ครบสิทธิ์ที่กำหนดแล้ว (${maxPerType} ครั้งต่อกิจกรรม)`,
      });
    }

    // Verify avatar asset ownership if provided
    let avatarAssetId = null;
    let avatarModerationStatus = 'NONE';
    if (sanitized.avatarAssetId && sanitized.avatarConsent) {
      const asset = await db.findById('avatars', sanitized.avatarAssetId, festivalId);
      if (!asset || asset.guestId !== guestId) {
        return sendJson(res, 400, { ok: false, error: 'ข้อมูลรูปโปรไฟล์ไม่ถูกต้องหรือไม่ได้เป็นของท่าน' });
      }
      avatarAssetId = asset.id;
      avatarModerationStatus = festival.settings.autoApproveAvatar ? 'APPROVED' : 'PENDING';
    }

    const releaseDoc = {
        id: db.genId('rel'),
        lookupCode: crypto.randomBytes(16).toString('hex'),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        festivalId: festival.id,
        guestId,
        idempotencyKey: sanitized.idempotencyKey,
        type: sanitized.type,
        templateId: sanitized.templateId,
        customization: sanitized.customization,
        nickname: sanitized.nickname,
        ...(sanitized.employeeId ? { employeeId: sanitized.employeeId } : {}),
        ...(christmas && sanitized.normalizedEmployeeId ? {normalizedEmployeeId:sanitized.normalizedEmployeeId} : {}),
        avatarAssetId,
        avatarConsent: Boolean(avatarAssetId && sanitized.avatarConsent),
        avatarModerationStatus,
        defaultAvatarId: sanitized.defaultAvatarId,
        wishText: sanitized.wishText,
        visibility: sanitized.visibility,
        moderationStatus: christmas && !festival.settings.autoApproveText ? 'PENDING' : 'APPROVED',
        heartCount: 0,
        reportCount: 0,
    };
    let created;
    try {
      await assertStillActive(eventId);
      // A scheduled close or manual override may occur while MongoDB is reserving quota.
      const validateBeforeCommit = christmas ? () => assertStillActive(eventId, festival) : undefined;
      created = await db.createRelease(releaseDoc, maxPerType, eventId, validateBeforeCommit);
    } catch (err) {
      if (err.code === 'RELEASE_QUOTA_EXCEEDED') {
        if (christmas) return sendJson(res,429,{ok:false,code:err.code,error:'ใช้สิทธิ์กิจกรรมนี้แล้ว'});
        return sendJson(res, 429, {
          ok: false,
          error: `ท่านได้ปล่อย${sanitized.type === 'KRATHONG' ? 'กระทง' : 'โคมลอย'}ครบสิทธิ์ที่กำหนดแล้ว (${maxPerType} ครั้งต่อกิจกรรม)`,
        });
      }
      throw err;
    }
    const { doc, deduplicated } = created;
    if (christmas && doc.moderationStatus === 'DELETED') return sendJson(res,409,{ok:false,code:'WISH_DELETED'});

    const projectedOwner = projectReleaseForViewer(
      doc,
      guestId,
      false,
      false,
      Boolean(festival.settings.autoApproveAvatar)
    );

    // Broadcast to Live Festival viewers only if not deduplicated and publicly visible (AC06, AC13)
    if (!deduplicated) {
      if (doc.visibility !== 'PRIVATE' && doc.moderationStatus === 'APPROVED') {
        await socketService.broadcastStats(festival.id);
        const publicProjected = projectReleaseForViewer(
          doc,
          null, // Public viewer projection
          false,
          false,
          Boolean(festival.settings.autoApproveAvatar)
        );
        if (publicProjected) {
          socketService.emit('festival:release:created', christmas
            ? { releaseId:doc.id, type:doc.type, templateId:doc.templateId, createdAt:doc.createdAt }
            : { release:publicProjected }, festivalId);
        }
      }
    }

    return sendJson(res, deduplicated ? 200 : 201, {
      ok: true,
      deduplicated,
      release: projectedOwner,
      stats: await socketService.buildStatsPayload(festival.id),
    });
  }

  // 6. GET /api/releases/live
  if (req.method === 'GET' && pathname === '/api/releases/live') {
    const deviceType = query.get('device') === 'mobile' ? 'mobile' : 'desktop';
    const limit = query.get('limit') ? parseInt(query.get('limit'), 10) : null;
    const focusReleaseId = query.get('focusReleaseId') || null;
    const excludeIds = query.get('excludeIds')
      ? query
          .get('excludeIds')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const batch = await rotationService.getLiveBatch({
      festivalId: festival.id,
      viewerGuestId: guestId,
      deviceType,
      limit,
      focusReleaseId,
      excludeIds,
    });

    return sendJson(res, 200, {
      ok: true,
      ...batch,
      stats: await socketService.buildStatsPayload(festival.id),
    });
  }

  // 7. GET /api/me/releases
  if (req.method === 'GET' && pathname === '/api/me/releases') {
    const mine = await db.findByGuestId(guestId, festivalId);
    const items = await Promise.all(mine.map(async (original) => {
      const r = await ensureLookupCode(original, festivalId, eventId);
      return projectReleaseForViewer(
        r,
        guestId,
        false,
        await db.hasReaction(r.id, guestId, festivalId),
        Boolean(festival.settings.autoApproveAvatar)
      );
    }));
    return sendJson(res, 200, { ok: true, releases: items });
  }

  // 8. DELETE /api/me/releases/:id
  const deleteMineMatch = pathname.match(/^\/api\/me\/releases\/([^/]+)$/);
  if (req.method === 'DELETE' && deleteMineMatch) {
    const body = await parseJsonBody(req);
    const releaseId = deleteMineMatch[1];
    const release = await db.findById('releases', releaseId, festivalId);
    if (christmas) christmasPublic.requireActivity(release, query, body);
    if (!release || release.moderationStatus === 'DELETED') {
      return sendJson(res, 404, { ok: false, error: 'ไม่พบรายการที่ต้องการลบ' });
    }
    if (release.guestId !== guestId) {
      return sendJson(res, 403, { ok: false, error: 'ท่านไม่มีสิทธิ์ลบรายการของผู้อื่น' });
    }
    await assertStillActive(eventId);
    const deleteArgs = christmas ? [{ type:release.type, restoreQuotaOnDelete:festival.settings.restoreQuotaOnDelete }] : [];
    if (!await db.deleteRelease(releaseId, festivalId, guestId, ...deleteArgs)) {
      return sendJson(res, 404, { ok: false, error: 'ไม่พบรายการที่ต้องการลบ' });
    }
    if (release.avatarAssetId) await deleteAvatarAsset(release.avatarAssetId, festivalId);
    if (release.visibility !== 'PRIVATE' && release.moderationStatus === 'APPROVED') {
      socketService.emit('festival:release:moderated', christmas ? {releaseId, type:release.type, action:'WISH_DELETED'} : {releaseId, action:'DELETED'}, festivalId);
      await socketService.broadcastStats(festival.id);
    }
    return sendJson(res, 200, { ok: true, deletedId: releaseId });
  }

  // 9. POST /api/releases/:id/reactions
  const reactionMatch = pathname.match(/^\/api\/releases\/([^/]+)\/reactions$/);
  if (req.method === 'POST' && reactionMatch) {
    const body = await parseJsonBody(req);
    const releaseId = reactionMatch[1];
    const rl = rateLimiter.checkRequest(req, 'react', guestId, 45, 60000);
    if (!rl.allowed) {
      return sendJson(res, 429, { ok: false, error: 'ส่งหัวใจถี่เกินไป กรุณารอสักครู่' });
    }
    const release = await db.findById('releases', releaseId, festivalId);
    if (christmas) christmasPublic.requireActivity(release, query, body);
    if (!release || release.moderationStatus !== 'APPROVED') {
      return sendJson(res, 404, { ok: false, error: 'ไม่พบรายการนี้' });
    }
    if (release.visibility === 'PRIVATE' && release.guestId !== guestId) {
      return sendJson(res, 403, { ok: false, error: 'ไม่สามารถส่งหัวใจให้รายการส่วนตัวของผู้อื่นได้' });
    }

    if (await db.hasReaction(releaseId, guestId, festivalId)) {
      return sendJson(res, 200, {
        ok: true,
        alreadyReacted: true,
        releaseId,
        heartCount: release.heartCount || 0,
      });
    }

    try {
      await assertStillActive(eventId);
      const reaction = await db.addReaction(releaseId, guestId, festivalId);
      if (reaction.alreadyReacted) {
        return sendJson(res, 200, { ok: true, alreadyReacted: true, releaseId, heartCount: reaction.release?.heartCount || 0 });
      }
      const newCount = reaction.release.heartCount || 0;

      if (release.visibility !== 'PRIVATE') {
        socketService.emit('festival:release:reacted', { releaseId, heartCount: newCount }, festivalId);
        await socketService.broadcastStats(festival.id);
      }

      return sendJson(res, 201, {
        ok: true,
        alreadyReacted: false,
        releaseId,
        heartCount: newCount,
      });
    } catch (err) {
      if (err.code === 'DUPLICATE_REACTION') {
        const fresh = await db.findById('releases', releaseId, festivalId);
        return sendJson(res, 200, {
          ok: true,
          alreadyReacted: true,
          releaseId,
          heartCount: (fresh && fresh.heartCount) || 0,
        });
      }
      throw err;
    }
  }

  // 10. POST /api/releases/:id/report
  const reportMatch = pathname.match(/^\/api\/releases\/([^/]+)\/report$/);
  if (req.method === 'POST' && reportMatch) {
    const releaseId = reportMatch[1];
    const rl = rateLimiter.checkRequest(req, 'report', guestId, 10, 60000);
    if (!rl.allowed) {
      return sendJson(res, 429, { ok: false, error: 'ส่งรายงานถี่เกินไป กรุณารอสักครู่' });
    }
    const release = await db.findById('releases', releaseId, festivalId);
    if (christmas) christmasPublic.requireActivity(release, query);
    if (!release || release.moderationStatus !== 'APPROVED' || (release.visibility === 'PRIVATE' && release.guestId !== guestId)) {
      return sendJson(res, 404, { ok: false, error: 'ไม่พบรายการที่ต้องการรายงาน' });
    }
    const body = await parseJsonBody(req);
    if (christmas) christmasPublic.requireActivity(release, query, body);
    const reason = sanitizePlainText(body.reason || 'ข้อความหรือรูปภาพไม่เหมาะสม', 200);

    const existingReport = (await db.findAll(
      'reports',
      null, { ...festivalFilter(festivalId), releaseId, reporterGuestId: guestId }
    ))[0];
    if (existingReport) {
      return sendJson(res, 200, { ok: true, alreadyReported: true });
    }

    await assertStillActive(eventId);
    const report = await db.addReport({
      festivalId,
      id: db.genId('rep'),
      releaseId,
      reporterGuestId: guestId,
      reason,
      status: 'OPEN',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }, festivalId);
    if (report.alreadyReported) return sendJson(res, 200, { ok: true, alreadyReported: true });
    if (release.visibility !== 'PRIVATE') await socketService.broadcastStats(festival.id);

    return sendJson(res, 201, { ok: true, alreadyReported: false });
  }

  // Lookup codes identify a release; the viewer's cookie still controls privacy and ownership.
  if (req.method === 'POST' && pathname === '/api/releases/lookup') {
    const rl = rateLimiter.checkRequest(req, 'lookup', guestId, 30, 60000);
    if (!rl.allowed) return sendJson(res, 429, { ok: false, error: 'ค้นหาถี่เกินไป กรุณารอสักครู่' });
    const body = await parseJsonBody(req);
    const code = typeof body.code === 'string' ? body.code.trim().toLowerCase() : '';
    const missing = () => sendJson(res, 404, { ok: false, error: 'ไม่พบรายการ หรือรายการถูกซ่อน ลบ หรือเป็นส่วนตัว' });
    if (!/^[a-f0-9]{32}$/.test(code)) return missing();
    const release = await db.collection('releases').findOne({ lookupCode: code, ...festivalFilter(festivalId) });
    if (christmas) christmasPublic.requireActivity(release, query, body);
    if (!release || release.moderationStatus !== 'APPROVED') return missing();
    const projected = projectReleaseForViewer(release, guestId, false, await db.hasReaction(release.id, guestId, festivalId), Boolean(festival.settings.autoApproveAvatar));
    if (!projected) return missing();
    return sendJson(res, 200, { ok: true, release: projected });
  }

  // 11. GET /api/releases/:id (Single Release Detail - AC08 & AC13)
  const singleMatch = pathname.match(/^\/api\/releases\/([^/]+)$/);
  if (req.method === 'GET' && singleMatch) {
    const releaseId = singleMatch[1];
    let release = await db.findById('releases', releaseId, festivalId);
    if (christmas) christmasPublic.requireActivity(release, query);
    if (!release || release.moderationStatus === 'DELETED') {
      return sendJson(res, 404, { ok: false, error: 'ไม่พบรายการนี้' });
    }
    if (release.guestId === guestId) release = await ensureLookupCode(release, festivalId, eventId);
    const hasLiked = await db.hasReaction(releaseId, guestId, festivalId);
    const projected = projectReleaseForViewer(
      release,
      guestId,
      false,
      hasLiked,
      Boolean(festival.settings.autoApproveAvatar)
    );
    if (!projected) {
      return sendJson(res, 403, { ok: false, error: 'รายการนี้เป็นส่วนตัวหรือถูกซ่อนโดยผู้ดูแลระบบ' });
    }
    return sendJson(res, 200, { ok: true, release: projected });
  }

  // 12. Real-time SSE & Poll Synchronization
  if (req.method === 'GET' && pathname === '/api/realtime/stream') {
    return socketService.handleSseStream(req, res, guestId, festivalId);
  }
  if (req.method === 'GET' && pathname === '/api/realtime/poll') {
    const since = query.get('since') || '0';
    const syncData = socketService.getEventsSince(since, festivalId);
    const stats = await socketService.buildStatsPayload(festivalId);
    if (context.generation !== socketService.generation) {
      return sendJson(res, 409, { ok: false, code: 'EVENT_MODULE_INACTIVE' });
    }
    const remaining = christmas ? await db.christmasQuota(festivalId, guestId) : undefined;
    return sendJson(res, 200, { ok: true, ...syncData, stats, remaining });
  }

  return null;
}

module.exports = { handlePublicRoutes };
