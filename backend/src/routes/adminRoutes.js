const display = require('../services/christmasDisplay');
const fs = require('fs');
const config = require('../config');
const { db } = require('../db/database');
const { hashSecret, verifySecret } = require('../db/seed');
const { projectReleaseForViewer, sanitizePlainText } = require('../models/schemas');
const { issueAdminToken, verifyAdminRequest, revokeAdminSession, parseCookies, isSecureRequest, appendSetCookie } = require('../middleware/auth');
const { rateLimiter } = require('../middleware/rateLimiter');
const { getAvatarFilePath, deleteAvatarAsset } = require('../services/imageService');
const { socketService } = require('../services/socketService');
const {
  FESTIVAL_IDS, resolveManagementContext, assertExpectedEvent, matchesFestival, festivalFilter,
} = require('../services/eventContextService');
const { closeFestivalIfDue } = require('../services/festivalScheduleService');
const {
  ACTIVE_EVENTS, configuredEvents,
  getActiveEventId,
  setActiveEventId,
} = require('../services/eventPageService');
const {
  escapeRegex, validDateOnly,
  parseParticipationFilters,
  buildSummaryPipeline,
  buildParticipantPipeline,
  guestReference,
  csvRow,
  formatBkkDate,
} = require('../services/participationReportService');

const { christmasStats } = require('../services/christmasStats');
const { sceneDefaults, patchChristmasSettings, templatePatch } = require('../services/christmasConfig');
const christmasTypes = ['ORNAMENT', 'FIREWORK'];

const { catalogPath, storeCatalogImage } = require('../services/catalogImage');
function christmasAdminSettings(festival) {
  const { eventCodeHash, eventCodeSalt, requireEmployeeId, maxReleasesPerTypePerEmployee, ...settings } = festival.settings;
  if (settings.avatars) settings.avatars = settings.avatars.map(({retained,...a}) =>
    !festival.avatarDefaults?.includes(a.id) && fs.existsSync(catalogPath(a.id,festival.id)) ? { ...a, hasImage: true } : a);
  const { id, eventId, title, description, welcomeMessage, preOpeningMessage, closingMessage,
    startAt, endAt, timezone, status, statusSource } = festival;
  if (settings.presetWishes) settings.presetWishes = settings.presetWishes.map(row=>({...row,wishText:display.preset(row)}));
  return { id, eventId, title:display.legacy(title,display.title), description,
    welcomeMessage:display.legacy(welcomeMessage,display.defaults.heroSubtitleTh), preOpeningMessage, closingMessage,
    startAt, endAt, timezone, status, statusSource,
    settings: { ...sceneDefaults, ...settings, ...display.templates(festival), maxReleasesPerTypePerGuest:1, hasEventCodeConfigured: Boolean(eventCodeHash) } };
}

function adminWish(release) {
  const item = projectReleaseForViewer(release, null, true);
  if (item.adminAvatarPreviewUrl) item.adminAvatarPreviewUrl += '?eventId=xmas-2027';
  return item;
}

async function christmasReleaseList(query, festivalId, sendJson, res) {
  const filter = { festivalId, type: { $in: christmasTypes }, moderationStatus: { $ne: 'DELETED' } };
  const type = query.get('type')?.toUpperCase();
  const status = query.get('status')?.toUpperCase();
  const details = query.get('include') === 'details';
  const photo = query.get('avatarModerationStatus') || (query.get('pendingAvatar') === 'true' ? 'PENDING' : '');
  const from = query.get('from');
  const to = query.get('to');
  if ((from && !validDateOnly(from)) || (to && !validDateOnly(to)) || (from && to && from > to)
    || (photo && !['PENDING', 'REJECTED', 'APPROVED'].includes(photo))
    || (type && !christmasTypes.includes(type)) || (status && !['VISIBLE', 'APPROVED', 'HIDDEN', 'PENDING', 'DELETED'].includes(status))) {
    return sendJson(res, 400, { ok: false, code: 'INVALID_FILTER' });
  }
  if (type) filter.type = type;
  if (status === 'VISIBLE') {
    filter.moderationStatus = 'APPROVED';
    filter.visibility = { $in: ['PUBLIC', 'ANONYMOUS', 'AVATAR_ONLY'] };
  } else if (status) filter.moderationStatus = status;
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from + 'T00:00:00+07:00').toISOString();
    if (to) filter.createdAt.$lt = new Date(Date.parse(to + 'T00:00:00+07:00') + 86400000).toISOString();
  }
  for (const [key, field] of [['employeeId', 'employeeId'], ['nickname', 'nickname'], ['code', 'lookupCode']]) {
    const value = query.get(key)?.trim().slice(0, 80);
    if (value) filter[field] = { $regex: escapeRegex(value), $options: 'i' };
  }
  if (query.get('reported') === 'true') filter.reportCount = { $gt: 0 };
  if (photo) {
    filter.avatarModerationStatus = photo;
    filter.avatarConsent = true;
    filter.avatarAssetId = { $type: 'string', $ne: '' };
  }
  const search = query.get('q')?.trim().slice(0, 80);
  if (search) {
    const pattern = { $regex: escapeRegex(search), $options: 'i' };
    filter.$or = ['nickname', 'wishText', 'id', 'employeeId', 'lookupCode'].map(key => ({ [key]: pattern }));
  }
  const page = Math.min(1000000, Math.max(1, parseInt(query.get('page'), 10) || 1));
  const pageSize = Math.min(200, Math.max(1, parseInt(query.get('pageSize'), 10) || 50));
  const releases = db.collection('releases');
  const [rows, total] = await Promise.all([
    releases.find(filter, { projection: { ...(details ? {} : { employeeId: 0, lookupCode: 0 }), normalizedEmployeeId: 0, idempotencyKey: 0 } })
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * pageSize).limit(pageSize).toArray(),
    releases.countDocuments(filter),
  ]);
  const reportReasons = new Map();
  const reportedIds = details ? rows.filter(row => row.reportCount > 0).map(row => row.id) : [];
  if (reportedIds.length) {
    const reports = await db.collection('reports').aggregate([
      { $match: { festivalId, status: 'OPEN', releaseId: { $in: reportedIds } } },
      { $sort: { createdAt: -1, _id: -1 } },
      { $group: { _id: '$releaseId', reasons: { $push: '$reason' } } },
      { $project: { reasons: { $slice: ['$reasons', 5] } } },
    ]).toArray();
    for (const report of reports) reportReasons.set(report._id, report.reasons);
  }
  return sendJson(res, 200, { ok: true, total, page, pageSize, releases: rows.map(row => ({
    ...adminWish(row),
    ...(details ? {
      employeeId: typeof row.employeeId === 'string' ? row.employeeId : null,
      reportReasons: reportReasons.get(row.id) || [],
      lookupCode: typeof row.lookupCode === 'string' ? row.lookupCode : null,
    } : {}),
  })) });
}

function getParticipationFilters(query, festival) {
  return parseParticipationFilters(query, festival.id, festival.startAt);
}

function participationSubmission(release) {
  return {
    createdAt: release.createdAt,
    releaseId: release.id || String(release._id),
    employeeId: typeof release.employeeId === 'string' && release.employeeId.trim() ? release.employeeId.trim() : null,
    nickname: release.nickname || 'ผู้ร่วมเทศกาล',
    type: release.type,
    templateId: release.templateId,
    visibility: release.visibility,
    moderationStatus: release.moderationStatus,
    avatarPresent: Boolean(release.avatarAssetId && release.avatarConsent),
    heartCount: Number(release.heartCount) || 0,
    guestReference: guestReference(release.guestId, config.adminTokenSecret),
  };
}

function participationGroup(group, groupBy) {
  const employeeIds = [...new Set((group.employeeIds || []).filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim()))];
  const guestIds = (group.guestIds || []).filter((id) => typeof id === 'string' && id);
  return {
    employeeId: groupBy === 'employee' ? String(group._id) : (employeeIds.length ? employeeIds.join(', ') : null),
    guestReference: groupBy === 'guest' ? guestReference(group._id, config.adminTokenSecret) : null,
    guestCount: groupBy === 'employee' ? guestIds.length : 1,
    nickname: group.nickname || 'ผู้ร่วมเทศกาล',
    krathongCount: group.krathongCount || 0,
    lanternCount: group.lanternCount || 0,
    totalSubmissions: group.totalSubmissions || 0,
    firstSubmissionAt: group.firstSubmissionAt,
    latestSubmissionAt: group.latestSubmissionAt,
  };
}

async function writeParticipationCsv(res, filename, headers, cursor, mapRow, employeeIdColumns = []) {
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  try {
    const write = async (chunk) => {
      if (res.write(chunk)) return;
      await new Promise((resolve, reject) => {
        const cleanup = () => {
          res.removeListener('drain', onDrain);
          res.removeListener('close', onClose);
          res.removeListener('error', onError);
        };
        const onDrain = () => { cleanup(); resolve(); };
        const onClose = () => { cleanup(); reject(new Error('Client disconnected during CSV export')); };
        const onError = (error) => { cleanup(); reject(error); };
        res.once('drain', onDrain);
        res.once('close', onClose);
        res.once('error', onError);
      });
    };
    await write(`\uFEFF${csvRow(headers)}`);
    for await (const item of cursor) await write(csvRow(mapRow(item), employeeIdColumns));
    res.end();
  } catch (error) {
    res.destroy(error);
  }
}

const SUBMISSION_CSV_HEADERS = ['วันที่/เวลา', 'Release ID', 'Employee ID', 'ชื่อเล่น', 'ประเภท', 'Template', 'ความเป็นส่วนตัว', 'สถานะตรวจสอบ', 'มี Avatar', 'จำนวนหัวใจ', 'Guest reference'];
const GROUP_CSV_HEADERS = ['จัดกลุ่มตาม', 'Employee ID', 'Guest reference', 'ชื่อเล่น', 'จำนวนกระทง', 'จำนวนโคม', 'จำนวนการส่ง', 'ส่งครั้งแรก', 'ส่งล่าสุด'];

async function recordAuditLog(admin, action, targetType, targetId, details, context) {
  await db.insert(
    'audit_logs',
    {
      ...(context.adminChange ? { adminChange: safeChange(context.adminChange) } : {}),
      adminId: admin.id,
      adminUsername: admin.username,
      action,
      targetType,
      targetId,
      details,
      scope: context.scope,
      eventId: context.eventId || null,
      ...(context.festivalId ? { festivalId: context.festivalId } : {}),
      ...(process.env.NODE_ENV === 'test' && process.env.LK_TEST_RUN_ID
        ? { testRunId: process.env.LK_TEST_RUN_ID }
        : {}),
    },
  );
}

const LEGACY_CANONICAL_FESTIVAL_IDS = new Map(Object.entries(FESTIVAL_IDS).map(([eventId, id]) => [id, eventId]));
const AUDIT_SCOPES = new Set(['all', 'global', 'event', 'unclassified']);

async function findAuditTarget(collection, targetId, cache) {
  const key = `${collection}:${String(targetId || '')}`;
  if (!cache.has(key)) cache.set(key, db.findById(collection, String(targetId || '')));
  return cache.get(key);
}

async function classifyAuditLog(log, lookupCache = new Map()) {
  if (log.scope === 'global') return { eventScope: 'global', eventId: null, classification: 'explicit' };
  const knownEventId = ACTIVE_EVENTS.some((event) => event.id === log.eventId) ? log.eventId : null;
  if (log.scope === 'festival' && knownEventId) {
    return { eventScope: 'event', eventId: knownEventId, classification: 'explicit' };
  }
  if (knownEventId) return { eventScope: 'event', eventId: knownEventId, classification: 'explicit' };

  if (log.action === 'ADMIN_LOGIN' || log.action === 'ADMIN_LOGOUT') {
    if (log.targetType === 'admin') return { eventScope: 'global', eventId: null, classification: 'legacy_verified' };
  }
  if (log.targetType === 'festival') {
    const eventId = LEGACY_CANONICAL_FESTIVAL_IDS.get(String(log.targetId || ''));
    if (eventId) return { eventScope: 'event', eventId, classification: 'legacy_verified' };
  }
  if (log.targetType === 'release') {
    const release = await findAuditTarget('releases', log.targetId, lookupCache);
    const eventId = LEGACY_CANONICAL_FESTIVAL_IDS.get(String(release?.festivalId || ''));
    if (eventId) return { eventScope: 'event', eventId, classification: 'legacy_verified' };
  }
  if (log.targetType === 'template') {
    const template = await findAuditTarget('templates', log.targetId, lookupCache);
    const eventId = LEGACY_CANONICAL_FESTIVAL_IDS.get(String(template?.festivalId || ''));
    if (eventId) return { eventScope: 'event', eventId, classification: 'legacy_verified' };
  }
  return { eventScope: 'unclassified_legacy', eventId: null, classification: 'unclassified_legacy' };
}

// Only fixed labels and status enums may appear in the Admin timeline.
function safeChange(change) {
  const states = ['OPEN','CLOSED','AUTO','MANUAL','PENDING','APPROVED','REJECTED','HIDDEN','DELETED','NONE'];
  return {
    areas: Array.isArray(change.areas) ? change.areas.filter(k =>
      ['schedule','activities','avatars','presetWishes','moderationStatus','avatarModerationStatus','reports', ...Object.keys(sceneDefaults)].includes(k)) : [],
    before: states.includes(change.before) ? change.before : null,
    after: states.includes(change.after) ? change.after : null,
  };
}

async function projectAuditLog(log, lookupCache = new Map()) {
  const category = await classifyAuditLog(log, lookupCache);
  return {
    id: log.id,
    adminUsername: log.adminUsername || 'admin',
    action: log.action,
    targetType: log.targetType,
    targetId: log.targetId,
    createdAt: log.createdAt,
    ...category,
    ...(category.eventId === 'xmas-2027' && log.adminChange ? { adminChange: safeChange(log.adminChange) } : {}),
    ...(log.scope === 'global' && log.action === 'PUBLISH_EVENT' ? {
      details: {
        previousActiveEventId: log.details?.previousActiveEventId ?? null,
        activeEventId: log.details?.activeEventId ?? null,
      },
    } : {}),
  };
}

async function getAdminAuditLogs(query, sendJson, res) {
  const scope = query.get('scope') || 'all';
  const requestedEventId = query.get('eventId');
  if (!AUDIT_SCOPES.has(scope)) return sendJson(res, 400, { ok: false, error: 'Audit Log scope ไม่ถูกต้อง' });
  if (scope === 'event' && !ACTIVE_EVENTS.some((event) => event.id === requestedEventId)) {
    return sendJson(res, 400, { ok: false, error: 'Event ID ไม่ถูกต้อง' });
  }
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.get('limit') || '50', 10) || 50));
  const offset = Math.min(10000, Math.max(0, Number.parseInt(query.get('offset') || '0', 10) || 0));
  if (scope === 'event' && requestedEventId === 'xmas-2027') {
    const season=query.get('season') || FESTIVAL_IDS[requestedEventId];
    if(!require('../services/eventContextService').isChristmas(season))return sendJson(res,400,{ok:false,code:'INVALID_SEASON'});
    const filter = { scope: 'festival', eventId: requestedEventId, festivalId: season };
    const audit = db.collection('audit_logs');
    const [rows, total] = await Promise.all([
      audit.find(filter, { projection: { details: 0 } }).sort({ createdAt: -1, id: -1 }).skip(offset).limit(limit).toArray(),
      audit.countDocuments(filter),
    ]);
    const logs = await Promise.all(rows.map(log => projectAuditLog(log)));
    return sendJson(res, 200, { ok: true, logs, total, limit, offset, scope, eventId: requestedEventId });
  }
  const logs = (await db.findAll('audit_logs')).sort((a, b) => {
    const byDate = String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    return byDate || String(b.id || '').localeCompare(String(a.id || ''));
  });
  const projected = [];
  const lookupCache = new Map();
  for (const log of logs) {
    if (scope === 'global' && log.scope !== 'global' && !(['ADMIN_LOGIN', 'ADMIN_LOGOUT'].includes(log.action) && log.targetType === 'admin')) continue;
    const safeLog = await projectAuditLog(log, lookupCache);
    const category = safeLog;
    if (scope === 'global' && category.eventScope !== 'global') continue;
    if (scope === 'event' && !(category.eventScope === 'event' && category.eventId === requestedEventId)) continue;
    if (scope === 'unclassified' && category.eventScope !== 'unclassified_legacy') continue;
    projected.push(safeLog);
  }
  return sendJson(res, 200, { ok: true, logs: projected.slice(offset, offset + limit), total: projected.length, limit, offset, scope, eventId: requestedEventId || null });
}

async function handleAdminRoutes(req, res, pathname, query, sendJson, parseJsonBody) {
  // 1. POST /api/admin/login
  if (req.method === 'POST' && pathname === '/api/admin/login') {
    const rl = rateLimiter.checkRequest(req, 'admin_login', req.guestId, 15, 60000);
    if (!rl.allowed) {
      return sendJson(res, 429, { ok: false, error: 'พยายามเข้าสู่ระบบเกินจำนวนครั้ง กรุณารอสักครู่' });
    }
    const body = await parseJsonBody(req);
    const username = String(body.username || '').trim();
    const password = String(body.password || '');

    const admin = (await db.findAll('admins', (a) => a.username === username))[0];
    if (!admin || !verifySecret(password, admin.passwordSalt, admin.passwordHash)) {
      return sendJson(res, 401, { ok: false, error: 'ชื่อผู้ใช้หรือรหัสผ่านผู้ดูแลระบบไม่ถูกต้อง' });
    }

    const token = await issueAdminToken(admin);
    await recordAuditLog(admin, 'ADMIN_LOGIN', 'admin', admin.id, { username: admin.username }, { scope: 'global', eventId: null });

    appendSetCookie(
      res,
      `lk_admin_token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200${isSecureRequest(req) ? '; Secure' : ''}`
    );

    return sendJson(res, 200, {
      ok: true,
      admin: {
        id: admin.id,
        username: admin.username,
        role: admin.role,
      },
    });
  }

  if (req.method === 'POST' && pathname === '/api/admin/logout') {
    const admin = await verifyAdminRequest(req);
    const cookieToken = parseCookies(req.headers.cookie).lk_admin_token;
    const hasBearer = (req.headers.authorization || '').startsWith('Bearer ');
    const bearerToken = hasBearer ? req.headers.authorization.slice(7).trim() : null;
    const cookieAdmin = hasBearer && cookieToken && bearerToken !== cookieToken
      ? await verifyAdminRequest({ headers: { ...req.headers, authorization: '' } }) : null;
    for (const session of [admin, cookieAdmin]) {
      if (session) {
        await revokeAdminSession(session);
        await recordAuditLog(session, 'ADMIN_LOGOUT', 'admin', session.id, {}, { scope: 'global', eventId: null });
      }
    }
    appendSetCookie(res, `lk_admin_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isSecureRequest(req) ? '; Secure' : ''}`);
    return sendJson(res, 200, { ok: true });
  }

  // Require valid Admin Authentication for all remaining /api/admin/* endpoints
  const admin = await verifyAdminRequest(req);
  if (!admin) {
    return sendJson(res, 401, { ok: false, error: 'กรุณาเข้าสู่ระบบผู้ดูแลระบบ (Admin Authentication Required)' });
  }

  if (pathname === '/api/admin/global-settings' && req.method === 'GET') {
    let activeEventId = null;
    try { activeEventId = await getActiveEventId(); } catch (_) {}
    return sendJson(res, 200, {
      ok: true,
      activeEventId,
      events: await configuredEvents(),
      configurationError: activeEventId ? null : 'ACTIVE_EVENT_UNAVAILABLE',
    });
  }

  if (pathname === '/api/admin/global-settings' && req.method === 'PATCH') {
    const body = await parseJsonBody(req);
    let previousActiveEventId = null;
    try {
      try { previousActiveEventId = await getActiveEventId(); } catch (_) {}
      const saved = await setActiveEventId(body.activeEventId);
      const activeEventId = saved.activeEventId;
      if (previousActiveEventId !== activeEventId) {
        socketService.emit('platform:active-event:updated', { previousActiveEventId, activeEventId });
        await recordAuditLog(admin, 'PUBLISH_EVENT', 'event_platform', activeEventId, {
          previousActiveEventId,
          activeEventId,
        }, { scope: 'global', eventId: null });
      }
      return sendJson(res, 200, { ok: true, activeEventId, events: await configuredEvents() });
    } catch (error) {
      const status = error.code === 'INVALID_ACTIVE_EVENT' ? 400 : 503;
      return sendJson(res, status, { ok: false, code: error.code || 'ACTIVE_EVENT_UPDATE_FAILED', error: error.message });
    }
  }

  if (pathname === '/api/admin/audit-logs' && req.method === 'GET') {
    return getAdminAuditLogs(query, sendJson, res);
  }

  let context;
  let body;
  try {
    context = await resolveManagementContext(req, query);
    if (req.method === 'PATCH' || req.method === 'POST') {
      body = await parseJsonBody(req, pathname === '/api/admin/settings/avatar' ? 8 * 1024 * 1024 : undefined);
      if (context.eventId === 'xmas-2027' && (!body || typeof body !== 'object' || Array.isArray(body))) {
        return sendJson(res,400,{ok:false,code:'INVALID_BODY'});
      }
      assertExpectedEvent(req, query, context.eventId, body,context.festivalId);
    }
  } catch (error) {
    if (!error.statusCode) throw error;
    return sendJson(res, error.statusCode, { ok: false, code: error.code, error: error.message });
  }
  const { eventId, festivalId } = context;
  const christmas = eventId === 'xmas-2027';
  const festival = await closeFestivalIfDue(context.festival);
  const auditContext = { scope: 'festival', eventId, festivalId };
  const findManaged = (name, predicate) => db.findAll(name,
    row => matchesFestival(row, festivalId) && (!predicate || predicate(row)), festivalFilter(festivalId));


  if(christmas && pathname.startsWith('/api/admin/studio')){
    try{
      const file=pathname.match(/^\/api\/admin\/studio\/media\/([a-f0-9-]{36})$/);
      if(file && req.method==='GET')return await require('../services/sceneMedia').serve(res,file[1],query.get('size'));
      if(pathname!=='/api/admin/studio'||!['GET','POST'].includes(req.method))return sendJson(res,404,{ok:false});
      const result=await require('../services/christmasStudio').studio(festival,body,admin);
      if(body && (body.action!=='upload'||result.item)){
        await recordAuditLog(admin,'UPDATE_SETTINGS','festival',festivalId,
          {studio:body.action,revision:result.revision,assetId:result.item?.id||body.id,season:result.id},auditContext);
      }
      return sendJson(res,200,{ok:true,...result});
    }catch(error){
      const messages={MEDIA_IN_USE:'ภาพหรือเพลงนี้ใช้อยู่ในฉาก แบบร่าง หรือประวัติ',STALE_SCENE:'มีการเปลี่ยนแปลงจากหน้าต่างอื่น กรุณาโหลดใหม่',
        SEASON_EXISTS:'ปีนี้มีรอบแล้ว',INVALID_MEDIA:'ไฟล์ไม่ถูกต้อง หรือเกินขนาดที่รองรับ',MISSING_MEDIA:'ไม่พบไฟล์ที่เลือก'};
      return sendJson(res,error.statusCode||500,{ok:false,code:error.code,error:messages[error.code]||'จัดการฉากไม่สำเร็จ กรุณาตรวจสอบข้อมูลและโหลดใหม่'});
    }
  }

  if (christmas && req.method==='POST' && ['/api/admin/settings/avatar/remove','/api/admin/settings/avatar/restore'].includes(pathname)) {
    const restore=pathname.endsWith('/restore'), id=body.id;
    const item=(restore?festival.avatarTrash:festival.settings.avatars)?.find(a=>a.id===id);
    if(!item || !/^item_[0-9]+_[0-9]+_[0-9]+$/.test(id))return sendJson(res,400,{ok:false,error:'เลือก Avatar ที่เพิ่มเองในรอบนี้'});
    const now=new Date().toISOString();
    const filter={_id:festivalId,eventId,'settings.avatars':festival.settings.avatars};
    if(restore){
      filter['avatarTrash.id']=id;
      if(festival.settings.avatars.length>=200 || festival.settings.avatars.some(a=>a.id===id))return sendJson(res,409,{ok:false,error:'ตรวจจำนวนและรายการซ้ำ'});
    }else{
      if(!festival.settings.avatars.some(a=>a.id!==id && a.isActive))return sendJson(res,409,{ok:false,error:'ต้องเหลือ Avatar ที่เปิดใช้งานอย่างน้อย 1 รูป'});
      const count=await db.collection('releases').countDocuments({festivalId,defaultAvatarId:id});
      if(count && body.confirmCount!==count)return sendJson(res,409,{ok:false,error:'จำนวนคำอวยพรเปลี่ยน กรุณารีเฟรชก่อนลบ'});
    }
    const {deletedAt,...entry}=item;
    const change=restore?{$pull:{avatarTrash:{id}},$push:{'settings.avatars':entry}}:
      {$pull:{'settings.avatars':{id}},$push:{avatarTrash:{...entry,deletedAt:now}}};
    const result=await db.collection('festivals').updateOne(filter,{...change,$set:{updatedAt:now}});
    if(!result.matchedCount)return sendJson(res,409,{ok:false,error:'ข้อมูลเปลี่ยน กรุณารีเฟรช'});
    await recordAuditLog(admin,'UPDATE_AVATAR','festival',festivalId,{avatarId:id,action:restore?'RESTORE':'REMOVE'},auditContext);
    socketService.emit('festival:settings:updated',{status:festival.status},festivalId);
    return sendJson(res,200,{ok:true});
  }

  const catalog = pathname.match(/^\/api\/admin\/settings\/avatar(?:\/([A-Za-z0-9_-]{1,80}))?$/);
  if (christmas && catalog) {
    const id = catalog[1] || body?.id;
    if (!festival.settings.avatars.some(a => a.id === id)) return sendJson(res, 404, { ok: false });
    if (req.method === 'POST' && !catalog[1]) {
      try {
        const old=festival.settings.avatars.find(a=>a.id===id);
        const replace=old.isActive || fs.existsSync(catalogPath(id,festivalId)) || !id.startsWith('item_');
        if(replace && festival.settings.avatars.length>=200)return sendJson(res,409,{ok:false,error:'Avatar ครบ 200 รายการแล้ว'});
        const target=replace?'item_'+Array.from({length:3},()=>require('node:crypto').randomInt(2**32)).join('_'):id;
        await storeCatalogImage(target,body.imageBase64,festivalId);
        if(replace){
          const avatars=festival.settings.avatars.map(a=>a.id===id?{...a,isActive:false,retained:true}:a);
          avatars.push({...old,id:target});
          const result=await db.collection('festivals').updateOne({_id:festivalId,eventId,'settings.avatars':festival.settings.avatars},
            {$set:{'settings.avatars':avatars,updatedAt:new Date().toISOString()}});
          if(!result.matchedCount)return sendJson(res,409,{ok:false,error:'ข้อมูลเปลี่ยน กรุณารีเฟรช'});
        }
      } catch {
        return sendJson(res, 400, { ok: false, error: 'บันทึกรูปไม่ได้ ตรวจสอบไฟล์ JPG, PNG หรือ WebP ไม่เกิน 5 MB และ 4 ล้านพิกเซล' });
      }
      socketService.emit('festival:settings:updated',{status:festival.status},festivalId);
      await recordAuditLog(admin, 'UPDATE_AVATAR', 'festival', festivalId, { avatarId: id }, auditContext);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'GET' && catalog[1] && fs.existsSync(catalogPath(id,festivalId))) {
      const bytes = await fs.promises.readFile(catalogPath(id,festivalId), { flag: fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW });
      res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store' });
      res.end(bytes);
      return true;
    }
    return sendJson(res, 404, { ok: false });
  }

  if (christmas && pathname === '/api/admin/settings' && ['GET', 'PATCH'].includes(req.method)) {
    let saved = festival;
    if (req.method === 'PATCH') {
      let patch;
      try {
        patch = patchChristmasSettings(festival, body);
      } catch (error) {
        if (!error.statusCode) throw error;
        return sendJson(res, error.statusCode, { ok: false, code: error.code, error: error.message });
      }
      if(body.settings?.avatars){
        for(const a of patch.settings.avatars){
          const old=festival.settings.avatars?.find(row=>row.id===a.id);
          if(!a.isActive && (old?.isActive || old?.retained))a.retained=true;
        }
      }
      saved = await db.update('festivals', festivalId, patch);
      if (!saved) return sendJson(res, 404, { ok: false, code: 'EVENT_CONFIG_NOT_FOUND' });
      await recordAuditLog(admin, 'UPDATE_SETTINGS', 'festival', festivalId, {
        status: saved.status, statusSource: saved.statusSource,
        fields: Object.keys(body), settings: Object.keys(body.settings || {}),
      }, { ...auditContext, adminChange: {
        areas: [...Object.keys(body.settings || {}), ...(['status','statusSource','startAt','endAt'].some(k => k in body) ? ['schedule'] : [])],
        before: festival.statusSource !== saved.statusSource ? festival.statusSource : festival.status,
        after: festival.statusSource !== saved.statusSource ? saved.statusSource : saved.status,
      } });
      const scheduled = await closeFestivalIfDue(saved);
      if (scheduled.status === saved.status) socketService.emit('festival:settings:updated', { status: saved.status }, festivalId);
      saved = scheduled;
    }
    const avatarInfo={};
    if(req.method==='GET' && query.get('avatarUsage')==='1'){
      avatarInfo.trash=saved.avatarTrash||[];
      const counts=await db.collection('releases').aggregate([{$match:{festivalId}},{$group:{_id:'$defaultAvatarId',count:{$sum:1}}}]).toArray();
      avatarInfo.usage=Object.fromEntries(counts.map(row=>[row._id,row.count]));
    }
    return sendJson(res, 200, { ok: true,...avatarInfo, festival: christmasAdminSettings(saved), displayDefaults: display.defaults, displayLimits: display.limits });
  }

  // 2. GET /api/admin/dashboard
  if (req.method === 'GET' && pathname === '/api/admin/dashboard') {
    if (christmas) {
      if (query.get('summary') === 'photos') {
        const pendingPhotos = await db.collection('releases').countDocuments({
          festivalId, type: { $in: christmasTypes }, avatarModerationStatus: 'PENDING',
        });
        return sendJson(res, 200, { ok: true, dashboard: { pendingPhotos } });
      }
      if (query.get('summary') === '1') return sendJson(res, 200, { ok: true, dashboard: await christmasStats(festivalId, true) });
      const [dashboard, reports, logs] = await Promise.all([
        christmasStats(festivalId, true),
        db.collection('reports').find({ festivalId }).sort({ createdAt: -1 }).limit(50).toArray(),
        db.collection('audit_logs').find(auditContext).sort({ createdAt: -1 }).limit(30).toArray(),
      ]);
      return sendJson(res, 200, { ok: true, dashboard, reports, auditLogs: await Promise.all(logs.map(log => projectAuditLog(log))) });
    }
    const stats = await socketService.buildStatsPayload(festival.id, true);
    const allActiveReleases = await findManaged(
      'releases',
      (r) => r.moderationStatus !== 'DELETED'
    );
    const uniqueParticipants = new Set(allActiveReleases.map((r) => r.guestId)).size;
    const reports = (await findManaged('reports'))
      .sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1))
      .slice(0, 50);
    const recentLogs = (await db.findAll('audit_logs'))
      .sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1))
      .filter(log => !log.eventId || log.eventId === eventId)
      .filter(log => !log.festivalId || log.festivalId === festivalId);
    const safeRecentLogs = [];
    const lookupCache = new Map();
    for (const log of recentLogs) {
      const projected = await projectAuditLog(log, lookupCache);
      if (projected.eventScope === 'event' && projected.eventId !== eventId) continue;
      safeRecentLogs.push(projected);
      if (safeRecentLogs.length === 30) break;
    }
    return sendJson(res, 200, {
      ok: true,
      dashboard: {
        uniqueParticipants,
        krathongCount: stats.krathongCount,
        lanternCount: stats.lanternCount,
        totalReleases: stats.totalReleases,
        onlineViewers: stats.onlineViewers,
        totalHearts: stats.totalHearts,
        pendingModerationCount: stats.pendingModerationCount,
        openReportsCount: stats.openReportsCount,
      },
      reports,
      auditLogs: safeRecentLogs,
    });
  }

  // Participation reports have a dedicated Admin-only allowlist; public release projections stay unchanged.
  if (req.method === 'GET' && pathname.startsWith('/api/admin/participation/')) {
    let report;
    try {
      report = getParticipationFilters(query, festival);
    } catch (error) {
      return sendJson(res, 400, { ok: false, error: error.message });
    }
    const releases = db.collection('releases');
    const reportFilters = { from: report.from, to: report.to, type: report.type, privacy: report.privacy, moderation: report.moderation, testData: report.testData, ...(christmas && {hasEmployeeId:query.get('hasEmployeeId')==='true'}) };

    if (pathname === '/api/admin/participation/summary') {
      if (christmas) {
        const summary = await christmasStats(festivalId, true, report.filter);
        return sendJson(res, 200, { ok: true, filters: reportFilters, summary });
      }
      const [facetsResult, testTaggedCount] = await Promise.all([
        releases.aggregate(buildSummaryPipeline(report.filter), { allowDiskUse: true }).toArray(),
        releases.countDocuments({ ...festivalFilter(festivalId), testRunId: { $type: 'string', $ne: '' } }),
      ]);
      const facet = facetsResult[0] || {};
      const totals = (facet.totals || [])[0] || {};
      const count = (rows) => rows && rows[0] ? rows[0].count : 0;
      const byStatus = (rows) => Object.fromEntries((rows || []).map((row) => [row._id || 'UNKNOWN', row.count]));
      const totalSubmissions = totals.totalSubmissions || 0;
      return sendJson(res, 200, {
        ok: true,
        filters: reportFilters,
        testMetadataAvailable: testTaggedCount > 0,
        summary: {
          totalSubmissions,
          krathongSubmissions: totals.krathongSubmissions || 0,
          lanternSubmissions: totals.lanternSubmissions || 0,
          distinctGuests: count(facet.distinctGuests),
          distinctEmployeeIds: count(facet.distinctEmployeeIds),
          submissionsWithEmployeeId: totals.submissionsWithEmployeeId || 0,
          submissionsWithoutEmployeeId: totalSubmissions - (totals.submissionsWithEmployeeId || 0),
          totalHearts: totals.totalHearts || 0,
          byVisibility: byStatus(facet.byVisibility),
          byModerationStatus: byStatus(facet.byModerationStatus),
        },
      });
    }

    if (pathname === '/api/admin/participation/submissions') {
      const projection = {
        _id: 1, id: 1, guestId: 1, employeeId: 1, nickname: 1, type: 1, templateId: 1,
        visibility: 1, moderationStatus: 1, avatarAssetId: 1, avatarConsent: 1, heartCount: 1, createdAt: 1,
      };
      if (christmas) projection.wishText = 1;
      const [rows, total] = await Promise.all([
        releases.find(report.filter, { projection })
          .sort({ createdAt: -1, _id: -1 })
          .skip((report.page - 1) * report.pageSize)
          .limit(report.pageSize)
          .toArray(),
        releases.countDocuments(report.filter),
      ]);
      const templates = await findManaged('templates');
      const templateNames = new Map(templates.map((template) => [template.id, template.name]));
      return sendJson(res, 200, {
        ok: true,
        page: report.page,
        pageSize: report.pageSize,
        total,
        filters: reportFilters,
        submissions: rows.map((row) => ({ ...participationSubmission(row), ...(christmas ? { employeeId: typeof row.employeeId === 'string' ? row.employeeId : null, wishText: row.wishText } : {}), templateName: templateNames.get(row.templateId) || row.templateId })),
      });
    }

    if (christmas && pathname !== '/api/admin/participation/export/submissions.csv') {
      return sendJson(res, 404, { ok: false, code: 'REPORT_NOT_FOUND' });
    }
    if (pathname === '/api/admin/participation/groups') {
      const groupBy = query.get('groupBy') || 'guest';
      let pipeline;
      try {
        pipeline = buildParticipantPipeline(report.filter, groupBy, report.page, report.pageSize, true);
      } catch (error) {
        return sendJson(res, 400, { ok: false, error: error.message });
      }
      const results = await releases.aggregate(pipeline, { allowDiskUse: true }).toArray();
      const result = results[0] || { items: [], total: [] };
      return sendJson(res, 200, {
        ok: true,
        groupBy,
        page: report.page,
        pageSize: report.pageSize,
        total: result.total && result.total[0] ? result.total[0].count : 0,
        filters: reportFilters,
        groups: (result.items || []).map((group) => participationGroup(group, groupBy)),
      });
    }

    const exportMatch = pathname.match(/^\/api\/admin\/participation\/export\/(submissions|groups)\.csv$/);
    if (exportMatch) {
      const templates = await findManaged('templates');
      const templateNames = new Map(templates.map((template) => [template.id, template.name]));
      if (exportMatch[1] === 'submissions') {
        const projection = {
          _id: 1, id: 1, guestId: 1, employeeId: 1, nickname: 1, type: 1, templateId: 1,
          visibility: 1, moderationStatus: 1, avatarAssetId: 1, avatarConsent: 1, heartCount: 1, createdAt: 1,
        };
        if (christmas) projection.wishText = 1;
        const cursor = releases.find(report.filter, { projection }).sort({ createdAt: -1, _id: -1 }).batchSize(500);
        if (christmas) {
          const headers = ['Festival ID', 'Release ID', 'Employee ID', 'Nickname', 'Activity Type', 'Template ID',
            'Template', 'Wish Message', 'Participation Time (Asia/Bangkok)', 'Moderation Status'];
          return writeParticipationCsv(res, 'christmas-submissions.csv', headers, cursor, row => [
            festivalId, row.id, row.employeeId, row.nickname, row.type, row.templateId,
            templateNames.get(row.templateId) || row.templateId, row.wishText, formatBkkDate(row.createdAt), row.moderationStatus,
          ], [2]);
        }
        return writeParticipationCsv(res, 'participation-submissions.csv', SUBMISSION_CSV_HEADERS, cursor, (row) => {
          const item = participationSubmission(row);
          return [formatBkkDate(item.createdAt), item.releaseId, item.employeeId || '-', item.nickname,
            item.type === 'KRATHONG' ? 'กระทง' : 'โคม', templateNames.get(item.templateId) || item.templateId,
            item.visibility, item.moderationStatus, item.avatarPresent ? 'ใช่' : 'ไม่ใช่', item.heartCount, item.guestReference];
        }, [2]);
      }
      const groupBy = query.get('groupBy') || 'guest';
      let pipeline;
      try {
        pipeline = buildParticipantPipeline(report.filter, groupBy, 1, 1, false);
      } catch (error) {
        return sendJson(res, 400, { ok: false, error: error.message });
      }
      const cursor = releases.aggregate(pipeline, { allowDiskUse: true });
      return writeParticipationCsv(res, 'participation-summary.csv', GROUP_CSV_HEADERS, cursor, (group) => {
        const item = participationGroup(group, groupBy);
        return [groupBy === 'employee' ? 'Employee ID' : 'Guest', item.employeeId || '-', item.guestReference || '-',
          item.nickname, item.krathongCount, item.lanternCount, item.totalSubmissions,
          formatBkkDate(item.firstSubmissionAt), formatBkkDate(item.latestSubmissionAt)];
      }, [1]);
    }
    return sendJson(res, 404, { ok: false, error: 'ไม่พบรายงานที่ร้องขอ' });
  }

  // 3. GET /api/admin/avatars/:assetId/:size (Admin inspection of uploaded avatar regardless of public approval)
  const adminAvatarMatch = pathname.match(/^\/api\/admin\/avatars\/([^/]+)\/(128|256)$/);
  if (req.method === 'GET' && adminAvatarMatch) {
    const [, assetId, size] = adminAvatarMatch;
    const filePath = await getAvatarFilePath(assetId, size, festivalId);
    if (!filePath) return sendJson(res, 404, { ok: false, error: 'ไม่พบไฟล์รูปภาพ' });
    res.writeHead(200, {
      'Content-Type': 'image/webp',
      'Cache-Control': christmas ? 'private, no-store' : 'private, no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    return fs.createReadStream(filePath).pipe(res);
  }

  // 4. GET /api/admin/releases
  if (req.method === 'GET' && pathname === '/api/admin/releases') {
    if (christmas) return christmasReleaseList(query, festivalId, sendJson, res);
    const statusFilter = query.get('status') ? query.get('status').toUpperCase() : null;
    const typeFilter = query.get('type') ? query.get('type').toUpperCase() : null;
    const reportedOnly = query.get('reported') === 'true';
    const pendingAvatarOnly = query.get('pendingAvatar') === 'true';
    const search = (query.get('q') || '').trim().toLowerCase();

    const list = (await findManaged('releases', (r) => {
        if (r.moderationStatus === 'DELETED' && statusFilter !== 'DELETED') return false;
        if (statusFilter && r.moderationStatus !== statusFilter) return false;
        if (typeFilter && r.type !== typeFilter) return false;
        if (reportedOnly && !(r.reportCount > 0)) return false;
        if (pendingAvatarOnly && r.avatarModerationStatus !== 'PENDING') return false;
        if (search) {
          const hay = `${r.nickname} ${r.wishText} ${r.id}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      }))
      .sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));

    const page = Math.max(1, parseInt(query.get('page') || '1', 10));
    const pageSize = Math.min(200, Math.max(10, parseInt(query.get('pageSize') || '50', 10)));
    const slice = list.slice((page - 1) * pageSize, page * pageSize);

    const projected = slice.map((r) =>
      projectReleaseForViewer(r, null, true, false, Boolean(festival.settings.autoApproveAvatar))
    );

    return sendJson(res, 200, {
      ok: true,
      total: list.length,
      page,
      pageSize,
      releases: projected,
    });
  }

  // 5. PATCH /api/admin/releases/:id (Approve, Hide, Delete, Approve/Reject Avatar, Resolve Reports)
  const modReleaseMatch = pathname.match(/^\/api\/admin\/releases\/([^/]+)$/);
  if (req.method === 'PATCH' && modReleaseMatch) {
    const releaseId = modReleaseMatch[1];
    const release = await db.findById('releases', releaseId, festivalId);
    if (!release) {
      return sendJson(res, 404, { ok: false, error: 'ไม่พบรายการนี้' });
    }
    if (christmas) {
      if (release.ownerDeletedAt || !christmasTypes.includes(release.type)) return sendJson(res, 404, { ok: false, code: 'WISH_UNAVAILABLE' });
      if ((body.type !== undefined && body.type !== release.type)
        || (body.moderationStatus !== undefined && !['APPROVED', 'HIDDEN', 'PENDING', 'DELETED'].includes(body.moderationStatus))
        || (body.avatarModerationStatus !== undefined && (!release.avatarAssetId || !release.avatarConsent
          || !['APPROVED', 'PENDING', 'REJECTED'].includes(body.avatarModerationStatus)))
        || (!body.moderationStatus && !body.avatarModerationStatus && body.dismissReports !== true)) {
        return sendJson(res, 400, { ok: false, code: 'INVALID_MODERATION' });
      }
    }
    const patch = {};

    if (body.moderationStatus && ['APPROVED', 'PENDING', 'HIDDEN', 'DELETED'].includes(body.moderationStatus)) {
      patch.moderationStatus = body.moderationStatus;
    }
    if (body.avatarModerationStatus && ['NONE', 'PENDING', 'APPROVED', 'REJECTED'].includes(body.avatarModerationStatus)) {
      patch.avatarModerationStatus = body.avatarModerationStatus;
    }
    if (body.dismissReports === true) {
      patch.reportCount = 0;
      const openReports = await findManaged('reports', (rep) => rep.releaseId === releaseId && rep.status === 'OPEN');
      for (const rep of openReports) {
        await db.update('reports', rep.id, { status: 'RESOLVED' }, festivalId);
      }
    }

    const deletedAvatarAssetId = patch.moderationStatus === 'DELETED' ? release.avatarAssetId : null;
    if (deletedAvatarAssetId) {
      if (christmas) patch.avatarModerationStatus = 'NONE';
      patch.avatarAssetId = null;
    }

    const updated = await db.updateRelease(releaseId, patch, festivalId);
    if (!updated) return sendJson(res, 404, { ok: false, error: 'ไม่พบรายการนี้' });
    if (deletedAvatarAssetId) await deleteAvatarAsset(deletedAvatarAssetId, festivalId);
    const statusKey = patch.moderationStatus ? 'moderationStatus' : 'avatarModerationStatus';
    await recordAuditLog(admin, 'MODERATE_RELEASE', 'release', releaseId, patch, christmas ? {
      ...auditContext, adminChange: { areas: body.dismissReports ? ['reports'] : [statusKey],
        before: release[statusKey], after: updated[statusKey] },
    } : auditContext);

    // Real-time notify clients so hidden/deleted items are removed immediately (AC14)
    const wasPublic = release.visibility !== 'PRIVATE' && release.moderationStatus === 'APPROVED';
    const isPublic = updated.visibility !== 'PRIVATE' && updated.moderationStatus === 'APPROVED';
    if (christmas) {
      if (wasPublic || isPublic) {
        const action = updated.moderationStatus === 'DELETED' ? 'WISH_DELETED' : isPublic ? 'WISH_UPDATED' : 'WISH_HIDDEN';
        socketService.emit('festival:release:moderated', { releaseId, type: release.type, action }, festivalId);
        await socketService.broadcastStats(festivalId);
      }
      return sendJson(res, 200, { ok: true, release: adminWish(updated) });
    }
    if (wasPublic || isPublic) {
      socketService.emit('festival:release:moderated', {
        releaseId,
        moderationStatus: updated.moderationStatus,
        avatarModerationStatus: updated.avatarModerationStatus,
        release:
          updated.moderationStatus === 'APPROVED' && updated.visibility !== 'PRIVATE'
            ? projectReleaseForViewer(updated, null, false, false, Boolean(festival.settings.autoApproveAvatar))
            : null,
      }, festivalId);
      await socketService.broadcastStats(festival.id);
    }

    return sendJson(res, 200, {
      ok: true,
      release: projectReleaseForViewer(updated, null, true, false, Boolean(festival.settings.autoApproveAvatar)),
    });
  }

  // 6. GET & PATCH /api/admin/settings
  if (req.method === 'GET' && pathname === '/api/admin/settings') {
    return sendJson(res, 200, {
      ok: true,
      festival: {
        id: festival.id,
        title: festival.title,
        subtitle: festival.subtitle,
        startAt: festival.startAt,
        endAt: festival.endAt,
        status: festival.status,
        settings: {
          requireEventCode: Boolean(festival.settings.requireEventCode),
          hasEventCodeConfigured: Boolean(festival.settings.eventCodeHash),
          maxReleasesPerTypePerGuest: festival.settings.maxReleasesPerTypePerGuest,
          maxSceneObjectsDesktop: festival.settings.maxSceneObjectsDesktop,
          maxSceneObjectsMobile: festival.settings.maxSceneObjectsMobile,
          animationDurationSec: festival.settings.animationDurationSec,
          myReleasePrioritySec: festival.settings.myReleasePrioritySec,
          dataRetentionDays: festival.settings.dataRetentionDays,
          autoApproveAvatar: Boolean(festival.settings.autoApproveAvatar),
          privacyNoticeText: festival.settings.privacyNoticeText,
        },
      },
    });
  }

  if (req.method === 'PATCH' && pathname === '/api/admin/settings') {
    if (body.selectedLandingPage !== undefined || body.settings?.selectedLandingPage !== undefined) {
      return sendJson(res, 400, { ok: false, code: 'USE_GLOBAL_SETTINGS_API', error: 'จัดการหน้าเผยแพร่ผ่าน Global Event Management เท่านั้น' });
    }
    const updatedFestival = { settings: { ...festival.settings } };

    if (typeof body.title === 'string' && body.title.trim()) {
      updatedFestival.title = sanitizePlainText(body.title, 100);
    }
    if (typeof body.subtitle === 'string') {
      updatedFestival.subtitle = sanitizePlainText(body.subtitle, 160);
    }
    if (typeof body.startAt === 'string') updatedFestival.startAt = body.startAt;
    if (typeof body.endAt === 'string') updatedFestival.endAt = body.endAt;
    if (body.status && ['OPEN', 'CLOSED', 'SCHEDULED'].includes(body.status)) {
      updatedFestival.status = body.status;
      if (body.status !== festival.status) updatedFestival.statusSource = 'MANUAL';
    }

    const s = body.settings || body;
    if (typeof s.requireEventCode === 'boolean') {
      updatedFestival.settings.requireEventCode = s.requireEventCode;
    }
    if (typeof s.newEventCode === 'string' && s.newEventCode.trim()) {
      const creds = hashSecret(s.newEventCode.trim().toUpperCase());
      updatedFestival.settings.eventCodeSalt = creds.salt;
      updatedFestival.settings.eventCodeHash = creds.hash;
    }
    if (s.maxReleasesPerTypePerGuest !== undefined) {
      updatedFestival.settings.maxReleasesPerTypePerGuest = Math.max(1, Math.min(50, Number(s.maxReleasesPerTypePerGuest) || 1));
    }
    if (s.maxSceneObjectsDesktop !== undefined) {
      updatedFestival.settings.maxSceneObjectsDesktop = Math.max(6, Math.min(60, Number(s.maxSceneObjectsDesktop) || 32));
    }
    if (s.maxSceneObjectsMobile !== undefined) {
      updatedFestival.settings.maxSceneObjectsMobile = Math.max(4, Math.min(30, Number(s.maxSceneObjectsMobile) || 16));
    }
    if (s.animationDurationSec !== undefined) {
      updatedFestival.settings.animationDurationSec = Math.max(20, Math.min(300, Number(s.animationDurationSec) || 90));
    }
    if (s.myReleasePrioritySec !== undefined) {
      updatedFestival.settings.myReleasePrioritySec = Math.max(90, Math.min(300, Number(s.myReleasePrioritySec) || 90));
    }
    if (s.dataRetentionDays !== undefined) {
      updatedFestival.settings.dataRetentionDays = Math.max(1, Math.min(365, Number(s.dataRetentionDays) || 90));
    }
    if (typeof s.autoApproveAvatar === 'boolean') {
      updatedFestival.settings.autoApproveAvatar = s.autoApproveAvatar;
    }

    const saved = await db.update('festivals', festival.id, updatedFestival);
    await recordAuditLog(admin, 'UPDATE_SETTINGS', 'festival', festival.id, {
      status: saved.status,
      requireEventCode: saved.settings.requireEventCode,
      maxReleasesPerTypePerGuest: saved.settings.maxReleasesPerTypePerGuest,
    }, auditContext);

    socketService.emit('festival:settings:updated', {
      status: saved.status,
      title: saved.title,
      settings: {
        requireEventCode: saved.settings.requireEventCode,
        maxReleasesPerTypePerGuest: saved.settings.maxReleasesPerTypePerGuest,
        maxSceneObjectsDesktop: saved.settings.maxSceneObjectsDesktop,
        maxSceneObjectsMobile: saved.settings.maxSceneObjectsMobile,
        animationDurationSec: saved.settings.animationDurationSec,
        myReleasePrioritySec: saved.settings.myReleasePrioritySec,
      },
    }, festivalId);

    return sendJson(res, 200, { ok: true, festival: saved });
  }

  // 7. CRUD /api/admin/templates
  if (req.method === 'GET' && pathname === '/api/admin/templates') {
    if (christmas) {
      const type = query.get('type')?.toUpperCase();
      if (type && !christmasTypes.includes(type)) return sendJson(res, 400, { ok: false, code: 'INVALID_ACTIVITY' });
      const templates = await findManaged('templates', t => christmasTypes.includes(t.type) && (!type || type === t.type));
      templates.sort((a, b) => a.type.localeCompare(b.type) || a.sortOrder - b.sortOrder);
      return sendJson(res, 200, { ok: true, templates });
    }
    const list = (await findManaged('templates'))
      .sort((a, b) => (a.type === b.type ? (a.sortOrder || 99) - (b.sortOrder || 99) : a.type.localeCompare(b.type)));
    return sendJson(res, 200, { ok: true, templates: list });
  }

  const tplMatch = pathname.match(/^\/api\/admin\/templates\/([^/]+)$/);
  if (christmas && ((req.method === 'POST' && pathname === '/api/admin/templates') || (req.method === 'PATCH' && tplMatch))) {
    const existing = tplMatch && await db.findById('templates', tplMatch[1], festivalId);
    if (tplMatch && (!existing || !christmasTypes.includes(existing.type))) return sendJson(res, 404, { ok: false, code: 'TEMPLATE_NOT_FOUND' });
    if (body.id !== undefined && (typeof body.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(body.id) || (existing && body.id !== existing.id))) {
      return sendJson(res, 400, { ok: false, code: 'INVALID_TEMPLATE_ID' });
    }
    let template;
    try {
      const patch = templatePatch(body, existing || undefined);
      template = existing ? await db.update('templates', existing.id, patch, festivalId)
        : (await db.insert('templates', { ...patch, festivalId, id: body.id })).doc;
    } catch (error) {
      if (error.code === 11000) return sendJson(res, 409, { ok: false, code: 'DUPLICATE_TEMPLATE' });
      if (!error.statusCode) throw error;
      return sendJson(res, error.statusCode, { ok: false, code: error.code, error: error.message });
    }
    if (!template) return sendJson(res, 404, { ok: false, code: 'TEMPLATE_NOT_FOUND' });
    await recordAuditLog(admin, existing ? 'UPDATE_TEMPLATE' : 'CREATE_TEMPLATE', 'template', template.id,
      { type: template.type, isActive: template.isActive, sortOrder: template.sortOrder }, auditContext);
    return sendJson(res, existing ? 200 : 201, { ok: true, template });
  }

  if (req.method === 'POST' && pathname === '/api/admin/templates') {
    const type = String(body.type || 'KRATHONG').toUpperCase();
    const name = sanitizePlainText(body.name || 'แม่แบบใหม่', 60);
    const { doc } = await db.insert(
      'templates',
      {
        festivalId,
        id: body.id || `tpl_${type.toLowerCase()}_${Date.now().toString(36)}`,
        type: type === 'LANTERN' ? 'LANTERN' : 'KRATHONG',
        name,
        nameEn: sanitizePlainText(body.nameEn || name, 60),
        description: sanitizePlainText(body.description || '', 160),
        sortOrder: Number(body.sortOrder) || 10,
        isActive: body.isActive !== false,
        asset: body.asset || { baseStyle: 'banana_leaf_lotus', baseColor: '#1f6f43', rimColor: '#fbbf24' },
        customizationOptions: body.customizationOptions || {
          flowerColors: ['#fbbf24', '#f472b6', '#ffffff'],
          ornamentTypes: ['marigold_garland', 'jasmine_crown'],
          candleColors: ['#fb923c', '#fde047'],
        },
      }
    );
    await recordAuditLog(admin, 'CREATE_TEMPLATE', 'template', doc.id, { name: doc.name, type: doc.type }, auditContext);
    return sendJson(res, 201, { ok: true, template: doc });
  }

  if (req.method === 'PATCH' && tplMatch) {
    const tplId = tplMatch[1];
    const existing = await db.findById('templates', tplId, festivalId);
    if (!existing) return sendJson(res, 404, { ok: false, error: 'ไม่พบ Template' });
    const patch = {};
    if (typeof body.name === 'string') patch.name = sanitizePlainText(body.name, 60);
    if (typeof body.description === 'string') patch.description = sanitizePlainText(body.description, 160);
    if (typeof body.isActive === 'boolean') patch.isActive = body.isActive;
    if (body.sortOrder !== undefined) patch.sortOrder = Number(body.sortOrder);
    if (body.asset && typeof body.asset === 'object') patch.asset = { ...existing.asset, ...body.asset };
    if (body.customizationOptions && typeof body.customizationOptions === 'object') {
      patch.customizationOptions = { ...existing.customizationOptions, ...body.customizationOptions };
    }
    const updated = await db.update('templates', tplId, patch, festivalId);
    if (!updated) return sendJson(res, 404, { ok: false, error: 'ไม่พบ Template' });
    await recordAuditLog(admin, 'UPDATE_TEMPLATE', 'template', tplId, patch, auditContext);
    return sendJson(res, 200, { ok: true, template: updated });
  }

  return null;
}

module.exports = { handleAdminRoutes };
