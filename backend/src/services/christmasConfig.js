const display = require('./christmasDisplay');
const { FESTIVAL_IDS } = require('./eventContextService');
const { hashSecret } = require('../db/seed');
const { sanitizePlainText, checkTextSafety, DEFAULT_AVATARS } = require('../models/schemas');

const eventId = 'xmas-2027';
const festivalId = FESTIVAL_IDS[eventId];
const names = {
  ORNAMENT: ['Red Christmas Ball', 'Blue Christmas Ball', 'Gold Christmas Ball', 'Christmas Star',
    'Christmas Bell', 'Gift Box', 'Snowflake', 'Candy Cane'],
  FIREWORK: ['Golden Bloom', 'Rainbow Burst', 'Blue Star', 'Heart Fireworks',
    'Shooting Star', 'Golden Rain', 'Double Ring', 'Snowflake Fireworks'],
};
const types = Object.keys(names);
const visibilities = ['PUBLIC', 'AVATAR_ONLY', 'ANONYMOUS', 'PRIVATE'];
const sceneDefaults = Object.freeze({
  fireworkMode:'FREE', fireworkCooldown:3,
  snowEnabled: true, fireworksEnabled: true, animationEnabled: true, soundEnabled: true,
  maxVisibleDecorations: 24, rotationInterval: 10, announcement: '',
});
const flags = ['snowEnabled', 'fireworksEnabled', 'animationEnabled', 'soundEnabled', 'requireNickname', 'allowPhotoUpload', 'allowCustomWish',
  'allowPresetWish', 'requireEventCode', 'autoApproveAvatar', 'autoApproveText', 'restoreQuotaOnDelete'];
const messages = ['description', 'welcomeMessage', 'preOpeningMessage', 'closingMessage'];

function createChristmasFestival() {
  return {
    id: festivalId, eventId, title: display.title, description: 'Christmas Tree & New Year Fireworks',
    status: 'CLOSED', statusSource: 'MANUAL', timezone: 'Asia/Bangkok', startAt: null, endAt: null,
    welcomeMessage: display.defaults.heroSubtitleTh,
    preOpeningMessage: 'กิจกรรมยังไม่เปิด', closingMessage: 'ปิดรับคำอวยพรแล้ว',
    settings: {
      ...sceneDefaults, ...display.defaults,
      requireNickname: true, allowPhotoUpload: true, allowCustomWish: true,
      allowPresetWish: true, requireEventCode: false, autoApproveAvatar: false, autoApproveText: true,
      restoreQuotaOnDelete: true, maxReleasesPerTypePerGuest: 1,
      allowedVisibilities: [...visibilities], activities: { ORNAMENT: { enabled: true }, FIREWORK: { enabled: true } },
      avatars: DEFAULT_AVATARS.filter(id => ['avatar_mascot', 'avatar_star', 'avatar_cat'].includes(id))
        .map((id, sortOrder) => ({ id, name: id.slice(7), sortOrder, isActive: true })),
      presetWishes: [
        { id: 'christmas', type: 'ORNAMENT', wishText: 'สุขสันต์วันคริสต์มาส ขอให้มีความสุขตลอดปี', sortOrder: 0, isActive: true },
        { id: 'new_year', type: 'FIREWORK', wishText: display.newYearWish, sortOrder: 0, isActive: true },
      ],
    },
  };
}

function initialTemplates() {
  return types.flatMap(type => names[type].map((name, sortOrder) => {
    const id = (type + '_' + name).toLowerCase().replaceAll(' ', '_');
    return { id, festivalId, type, name, sortOrder, isActive: true, asset: id, preview: id + '_preview', rendering: {} };
  }));
}

function check(ok, code = 'INVALID_CHRISTMAS_CONFIG') {
  if (!ok) throw Object.assign(new Error(code), { statusCode: 400, code });
}

function fields(value, allowed) {
  check(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(key => allowed.includes(key)));
}

function plain(value, size, optional = false) {
  check(typeof value === 'string' && Array.from(value).length <= size && checkTextSafety(value).safe, 'INVALID_TEXT');
  const result = sanitizePlainText(value, size);
  check((optional || result) && checkTextSafety(result).safe, 'INVALID_TEXT');
  return result;
}

function identifier(id) {
  check(typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id), 'INVALID_IDENTIFIER');
  return id;
}

function orderAndStatus(item) {
  const { isActive = true, sortOrder = 0 } = item;
  check(typeof isActive === 'boolean' && Number.isSafeInteger(sortOrder) && sortOrder >= 0);
  return { isActive, sortOrder };
}

function templatePatch(body, existing) {
  fields(body, ['id','eventId','managementEventId','expectedEventId','festivalId','type','name','sortOrder','isActive','asset','preview','rendering']);
  const item = { ...existing, ...body };
  check(types.includes(item.type) && (!existing || item.type === existing.type));
  const patch = { type: item.type, name: plain(item.name, 60), ...orderAndStatus(item) };
  for (const key of ['asset', 'preview']) {
    const ref = item[key] ?? '';
    check(typeof ref === 'string' && /^[a-zA-Z0-9_./-]{0,180}$/.test(ref) && !ref.includes('..') && !ref.startsWith('/'));
    patch[key] = ref;
  }
  patch.rendering = {};
  if (item.rendering !== undefined) {
    fields(item.rendering, ['color','style']);
    if ('color' in item.rendering) {
      check(typeof item.rendering.color === 'string' && /^#[0-9a-f]{6}$/i.test(item.rendering.color));
      patch.rendering.color = item.rendering.color;
    }
    if ('style' in item.rendering) patch.rendering.style = identifier(item.rendering.style);
  }
  return patch;
}

function catalog(items, presets) {
  check(Array.isArray(items) && items.length <= 200);
  const seen = new Set();
  const result = items.map(item => {
    fields(item, ['id', 'sortOrder', 'isActive', ...(presets ? ['type', 'wishText'] : ['name'])]);
    const id = identifier(item.id);
    check(!seen.has(id));
    seen.add(id);
    if (presets) check(types.includes(item.type));
    return { id, ...orderAndStatus(item), ...(presets
      ? { type: item.type, wishText: plain(item.wishText, 200) } : { name: plain(item.name, 60) }) };
  });
  check(presets || result.some(item => item.isActive));
  return result.sort((a,b) => a.sortOrder - b.sortOrder);
}

function timestamp(value) {
  check(typeof value === 'string' && /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value.slice(0,10)).toISOString().slice(0,10) === value.slice(0,10),
  'INVALID_SCHEDULE');
  return new Date(value).toISOString();
}

function patchChristmasSettings(festival, body) {
  fields(body, ['eventId','managementEventId','expectedEventId','festivalId','title', ...messages,
    'startAt','endAt','timezone','status','statusSource','settings']);
  const s = body.settings === undefined ? {} : body.settings;
  fields(s, [...Object.keys(display.defaults), ...flags, 'fireworkMode','fireworkCooldown','announcement', 'maxVisibleDecorations', 'rotationInterval', 'activities','avatars','presetWishes','allowedVisibilities','newEventCode','maxReleasesPerTypePerGuest']);
  const settings = { ...sceneDefaults, ...structuredClone(festival.settings) };
  for (const [key, limit] of Object.entries(display.limits)) {
    if (!Object.hasOwn(s,key)) continue;
    check(typeof s[key] === 'string', 'INVALID_TEXT');
    const value = s[key].trim();
    if (key === 'eventYear') check(!value || /^[0-9]{4}$/.test(value), 'INVALID_EVENT_YEAR');
    settings[key] = plain(value,limit,true) || display.defaults[key];
  }
  if ('announcement' in s) settings.announcement = plain(s.announcement, 500, true);
  for (const [key, min, max] of [['maxVisibleDecorations', 1, 24], ['rotationInterval', 3, 120]]) {
    if (!(key in s)) continue;
    check(Number.isInteger(s[key]) && s[key] >= min && s[key] <= max);
    settings[key] = s[key];
  }
  const patch = { settings };
  if ('title' in body) patch.title = plain(body.title, 100);
  for (const key of messages) if (key in body) patch[key] = plain(body[key], 500, true);
  if ('timezone' in body) check(body.timezone === 'Asia/Bangkok', 'INVALID_SCHEDULE');
  for (const key of ['startAt','endAt']) if (key in body) patch[key] = body[key] === null ? null : timestamp(body[key]);
  if ('status' in body) {
    check(['OPEN','CLOSED'].includes(body.status) && (!('statusSource' in body) || body.statusSource === 'MANUAL'));
    patch.status = body.status;
    patch.statusSource = 'MANUAL';
  }
  if ('statusSource' in body) {
    check(['AUTO','MANUAL'].includes(body.statusSource));
    patch.statusSource = body.statusSource;
  }
  const { startAt, endAt, statusSource } = { ...festival, ...patch };
  check((!startAt && !endAt && statusSource === 'MANUAL') ||
    (startAt && endAt && Date.parse(startAt) < Date.parse(endAt)), 'INVALID_SCHEDULE');
  for (const key of flags) if (key in s) {
    check(typeof s[key] === 'boolean');
    settings[key] = s[key];
  }
  if ('maxReleasesPerTypePerGuest' in s) check(s.maxReleasesPerTypePerGuest === 1);
  if ('newEventCode' in s) {
    check(typeof s.newEventCode === 'string' && s.newEventCode.trim() && s.newEventCode.length <= 100);
    const creds = hashSecret(s.newEventCode.trim().toUpperCase());
    settings.eventCodeHash = creds.hash;
    settings.eventCodeSalt = creds.salt;
  }
  check(!settings.requireEventCode || (settings.eventCodeHash && settings.eventCodeSalt), 'EVENT_CODE_REQUIRED');
  if ('fireworkMode' in s) {
    check(['FREE','WISH'].includes(s.fireworkMode));
    settings.fireworkMode=s.fireworkMode;
  }
  if ('fireworkCooldown' in s) {
    check(Number.isInteger(s.fireworkCooldown) && s.fireworkCooldown>=3 && s.fireworkCooldown<=5);
    settings.fireworkCooldown=s.fireworkCooldown;
  }
  if ('activities' in s) {
    fields(s.activities, types);
    for (const [type, activity] of Object.entries(s.activities)) {
      fields(activity, ['enabled']);
      check(typeof activity.enabled === 'boolean');
      settings.activities[type] = { enabled: activity.enabled };
    }
  }
  if ('allowedVisibilities' in s) {
    const values = s.allowedVisibilities;
    check(Array.isArray(values) && values.length && values.every(v => visibilities.includes(v)));
    settings.allowedVisibilities = [...new Set(values)];
  }
  if ('avatars' in s) settings.avatars = catalog(s.avatars, false);
  if ('presetWishes' in s) settings.presetWishes = catalog(s.presetWishes, true);
  return patch;
}

function publicChristmasConfig(festival) {
  const s = { ...sceneDefaults, ...festival.settings, maxReleasesPerTypePerGuest:1 };
  const raw = display.templates(festival);
  const expand = value => display.interpolate(value,raw.eventYear);
  const texts = Object.fromEntries(Object.entries(raw).map(([key,value])=>[key,expand(value)]));
  const pick = (object, keys) => Object.fromEntries(keys.map(key => [key, object[key]]));
  return {
    ...pick(festival, ['id','eventId','status','timezone','startAt','endAt']),
    title:display.label(festival),
    ...Object.fromEntries(messages.map(key=>[key,expand(key==='welcomeMessage'
      ? display.legacy(festival[key],display.defaults.heroSubtitleTh) : festival[key])])),
    settings: {
      ...pick(s, [...flags, 'fireworkMode','fireworkCooldown','maxVisibleDecorations', 'rotationInterval', 'allowedVisibilities','maxReleasesPerTypePerGuest']),
      ...texts, announcement:expand(s.announcement),
      scene:festival.scenePublished || {},
      snowEnabled:festival.scenePublished?.snow ?? s.snowEnabled,
      fireworksEnabled:festival.scenePublished?.fireworks ?? s.fireworksEnabled,
      soundEnabled:festival.scenePublished?.sound ?? s.soundEnabled,
      activities: Object.fromEntries(types.map(type => [type, { enabled: s.activities[type].enabled }])),
      avatars: s.avatars.filter(a => a.isActive).map(a => pick(a, ['id','name','sortOrder','isActive'])),
      presetWishes: s.allowPresetWish ? s.presetWishes.filter(p => p.isActive && s.activities[p.type].enabled)
        .map(p => ({ ...pick(p, ['id','type','sortOrder','isActive']), wishText:expand(display.preset(p)) })) : [],
    },
  };
}

function normalizeEmployeeId(raw) {
  check(typeof raw === 'string' && raw.length <= 50 && !/[\u0000-\u001f\u007f-\u009f]/.test(raw)
    && /^[a-zA-Z0-9]+(?:[-_/ ]+[a-zA-Z0-9]+)*$/.test(raw.trim()), 'INVALID_EMPLOYEE_ID');
  return raw.trim().toUpperCase();
}

function validateChristmasRelease(body, templatesMap, festival) {
  try {
    const s = festival.settings;
    const type = typeof body?.type === 'string' && body.type.toUpperCase();
    check(types.includes(type) && s.activities[type].enabled, 'INVALID_ACTIVITY');
    const template = templatesMap.get(body.templateId);
    check(template && template.isActive && template.type === type && template.festivalId === festival.id, 'INVALID_TEMPLATE');
    const employeeId = typeof body.employeeId === 'string' && !body.employeeId.trim() ? null : body.employeeId ?? null;
    const normalizedEmployeeId = employeeId === null ? null : normalizeEmployeeId(employeeId);
    const nickname = plain(body.nickname ?? '', 30, !s.requireNickname) || 'ผู้ร่วมเทศกาล';
    let wishText;
    if (body.presetWishId !== undefined) {
      const preset = s.presetWishes.find(p => p.id === body.presetWishId && p.type === type && p.isActive);
      check(s.allowPresetWish && preset && !body.wishText, 'INVALID_PRESET');
      wishText = plain(display.interpolate(display.preset(preset),display.templates(festival).eventYear), 200);
    } else {
      check(s.allowCustomWish, 'CUSTOM_WISH_DISABLED');
      wishText = plain(body.wishText, 200);
    }
    const visibility = body.visibility ?? 'PUBLIC';
    check(s.allowedVisibilities.includes(visibility), 'INVALID_VISIBILITY');
    const defaultAvatarId = body.defaultAvatarId ?? s.avatars.find(a => a.isActive)?.id;
    check(s.avatars.some(a => a.id === defaultAvatarId && a.isActive), 'INVALID_AVATAR');
    const avatarAssetId = body.avatarAssetId == null ? null : identifier(body.avatarAssetId);
    check(!avatarAssetId || (s.allowPhotoUpload && body.avatarConsent === true), 'PHOTO_CONSENT_REQUIRED');
    const idempotencyKey = body.idempotencyKey ?? null;
    check(idempotencyKey === null || (typeof idempotencyKey === 'string' && idempotencyKey.trim() &&
      idempotencyKey.length <= 80), 'INVALID_IDEMPOTENCY_KEY');
    return { valid: true, errors: [], sanitized: {
      type, templateId: template.id, customization: {}, employeeId, normalizedEmployeeId, nickname,
      wishText, visibility, defaultAvatarId, avatarAssetId, avatarConsent: body.avatarConsent === true,
      idempotencyKey: idempotencyKey?.trim() ?? null,
    } };
  } catch (err) {
    if (err.statusCode !== 400) throw err;
    return { valid: false, errors: [err.code], sanitized: {} };
  }
}

module.exports = { sceneDefaults, createChristmasFestival, initialTemplates, validateChristmasRelease, normalizeEmployeeId,
  patchChristmasSettings, templatePatch, publicChristmasConfig };
