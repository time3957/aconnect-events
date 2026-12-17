const { isChristmas, FESTIVAL_IDS } = require('../services/eventContextService');
const VALID_TYPES = new Set(['KRATHONG', 'LANTERN']);
const VALID_VISIBILITIES = new Set(['PUBLIC', 'AVATAR_ONLY', 'ANONYMOUS']);
const VALID_MODERATION_STATUSES = new Set(['APPROVED', 'PENDING', 'HIDDEN', 'DELETED']);
const VALID_AVATAR_MOD_STATUSES = new Set(['NONE', 'PENDING', 'APPROVED', 'REJECTED']);
const DEFAULT_AVATARS = ['avatar_mascot', 'avatar_lotus', 'avatar_moon', 'avatar_lantern', 'avatar_star', 'avatar_water', 'avatar_cat'];

// Blocked profanity/spam patterns for automatic moderation check
const INAPPROPRIATE_PATTERNS = [
  /<script\b/i,
  /javascript:/i,
  /onerror\s*=/i,
  /onload\s*=/i,
  /\b(?:fuck|shit|bitch|asshole|ค*วย|สัส|เหี้ย|พ่อง|แม่ง|เย็ด)\b/i,
];

/**
 * Strips HTML tags, control characters, and normalizes whitespace to prevent XSS & HTML injection.
 */
function sanitizePlainText(input, maxLength = 200) {
  if (typeof input !== 'string') return '';
  let text = input
    // Remove zero-width / control chars except newline
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    // Strip any HTML tags completely
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    // Encode dangerous angle brackets if left raw
    .replace(/</g, '‹')
    .replace(/>/g, '›')
    .trim();

  // Collapse excessive repeated characters/newlines (spam guard)
  text = text.replace(/\n{3,}/g, '\n\n');
  if (text.length > maxLength) {
    text = Array.from(text).slice(0, maxLength).join('');
  }
  return text;
}

function checkTextSafety(rawInput) {
  if (typeof rawInput !== 'string') return { safe: false, reason: 'Invalid text format' };
  for (const regex of INAPPROPRIATE_PATTERNS) {
    if (regex.test(rawInput)) {
      return { safe: false, reason: 'ข้อความมีคำไม่เหมาะสมหรือรูปแบบที่ไม่อนุญาต' };
    }
  }
  // Check excessive repetitive spam characters (e.g. 25 identical chars in a row)
  if (/(.)\1{24,}/.test(rawInput)) {
    return { safe: false, reason: 'ข้อความมีลักษณะเป็นสแปม' };
  }
  return { safe: true };
}

function validateReleasePayload(body, templatesMap) {
  const errors = [];
  const type = String(body.type || '').toUpperCase();
  if (!VALID_TYPES.has(type)) {
    errors.push('ประเภทกิจกรรมไม่ถูกต้อง (ต้องเป็น KRATHONG หรือ LANTERN)');
  }

  const templateId = String(body.templateId || '').trim();
  const template = templatesMap.get(templateId);
  if (!template || !template.isActive || template.type !== type) {
    errors.push('รูปแบบกระทงหรือโคมที่เลือกไม่ถูกต้องหรือปิดใช้งานแล้ว');
  }

  const rawWish = String(body.wishText || '');
  if (!rawWish.trim()) {
    errors.push('กรุณากรอกคำอธิษฐาน');
  }
  if (Array.from(rawWish.trim()).length > 200) {
    errors.push('คำอธิษฐานต้องไม่เกิน 200 ตัวอักษร');
  }
  const safety = checkTextSafety(rawWish);
  if (!safety.safe) {
    errors.push(safety.reason);
  }

  const rawNickname = String(body.nickname || '').trim();
  if (Array.from(rawNickname).length > 30) {
    errors.push('ชื่อเล่นต้องไม่เกิน 30 ตัวอักษร');
  }
  const nickSafety = checkTextSafety(rawNickname);
  if (rawNickname && !nickSafety.safe) {
    errors.push('ชื่อเล่นมีคำไม่เหมาะสม');
  }

  let employeeId = null;
  if (body.employeeId !== undefined && body.employeeId !== null) {
    if (typeof body.employeeId !== 'string') {
      errors.push('รหัสพนักงานต้องเป็นข้อความ');
    } else {
      employeeId = body.employeeId.trim();
      if (Array.from(employeeId).length > 50 || /[\u0000-\u001f\u007f-\u009f]/u.test(employeeId)) {
        errors.push('รหัสพนักงานต้องไม่เกิน 50 ตัวอักษรและไม่มีอักขระควบคุม');
      }
      if (!employeeId) employeeId = null;
    }
  }

  const visibility = String(body.visibility || 'PUBLIC').toUpperCase();
  if (!VALID_VISIBILITIES.has(visibility)) {
    errors.push('ตัวเลือกความเป็นส่วนตัวไม่ถูกต้อง');
  }

  const sanitizedNickname = sanitizePlainText(rawNickname, 30) || 'ผู้ร่วมเทศกาล';
  const sanitizedWish = sanitizePlainText(rawWish, 200);

  const defaultAvatarId = DEFAULT_AVATARS.includes(body.defaultAvatarId)
    ? body.defaultAvatarId
    : DEFAULT_AVATARS[0];

  const customization = typeof body.customization === 'object' && body.customization !== null
    ? {
        flowerColor: String(body.customization.flowerColor || '').slice(0, 32),
        ornamentType: String(body.customization.ornamentType || '').slice(0, 40),
        candleColor: String(body.customization.candleColor || '').slice(0, 32),
        shape: String(body.customization.shape || '').slice(0, 40),
        bodyColor: String(body.customization.bodyColor || '').slice(0, 32),
        innerLightColor: String(body.customization.innerLightColor || '').slice(0, 32),
        pattern: String(body.customization.pattern || '').slice(0, 40),
      }
    : {};

  return {
    valid: errors.length === 0,
    errors,
    sanitized: {
      type,
      templateId,
      customization,
      nickname: sanitizedNickname,
      employeeId,
      wishText: sanitizedWish,
      visibility,
      avatarAssetId: body.avatarAssetId ? String(body.avatarAssetId).trim() : null,
      avatarConsent: Boolean(body.avatarConsent === true), // Choosing an uploaded photo is the explicit opt-in.
      defaultAvatarId,
      idempotencyKey: body.idempotencyKey ? String(body.idempotencyKey).trim().slice(0, 80) : null,
    },
  };
}

/**
 * Projects a Release record for a specific viewer (`viewerGuestId`), strictly enforcing:
 * - AC08 / F05 Privacy Options (PUBLIC, AVATAR_ONLY, ANONYMOUS)
 * - Legacy PRIVATE records remain restricted to their owner or Admin.
 * - Explicit photo consent (`avatarConsent === true`)
 * - Avatar Moderation Status (Unapproved photos only visible to owner or Admin; public sees Default Avatar)
 * - Never leaks raw `guestId` to other users
 */
function projectReleaseForViewer(release, viewerGuestId = null, isAdmin = false, hasLiked = false, autoApproveAvatar = false) {
  if (!release) return null;
  const isOwner = Boolean(viewerGuestId && release.guestId === viewerGuestId);

  if (!isAdmin && !isOwner) {
    if (release.visibility === 'PRIVATE') return null;
    if (release.moderationStatus !== 'APPROVED') return null;
  }

  // Determine whether real uploaded avatar can be displayed
  const canShowRealAvatar = (() => {
    if (!release.avatarAssetId || !release.avatarConsent) return false;
    if (isAdmin) return true;
    if (isOwner) return true;
    if (release.visibility !== 'PUBLIC') return false;
    if (release.avatarModerationStatus === 'APPROVED') return true;
    if (!isChristmas(release.festivalId) && autoApproveAvatar && release.avatarModerationStatus !== 'REJECTED') return true;
    return false;
  })();

  // Determine displayed nickname
  let displayNickname = release.nickname || 'ผู้ร่วมเทศกาล';
  if (!isAdmin && !isOwner && release.visibility === 'ANONYMOUS') {
    displayNickname = 'ผู้ร่วมเทศกาล (ไม่ประสงค์ออกนาม)';
  }

  return {
    id: release.id,
    festivalId: release.festivalId,
    type: release.type,
    templateId: release.templateId,
    customization: release.customization || {},
    nickname: displayNickname,
    defaultAvatarId: release.defaultAvatarId || 'avatar_lotus',
    hasCustomAvatar: canShowRealAvatar,
    avatarThumb128Url: canShowRealAvatar ? `/api/avatars/${release.id}/128` : null,
    avatarThumb256Url: canShowRealAvatar ? `/api/avatars/${release.id}/256` : null,
    wishText: release.wishText,
    visibility: release.visibility,
    moderationStatus: release.moderationStatus,
    avatarModerationStatus: isOwner || isAdmin ? release.avatarModerationStatus : undefined,
    heartCount: release.heartCount || 0,
    hasLiked: Boolean(hasLiked),
    isMine: isOwner,
    ...(isOwner && release.lookupCode ? { lookupCode: release.lookupCode } : {}),
    createdAt: release.createdAt,
    updatedAt: release.updatedAt,
    ...(isAdmin
      ? {
          rawNickname: release.nickname,
          rawAvatarAssetId: release.avatarAssetId,
          avatarConsent: release.avatarConsent,
          reportCount: release.reportCount || 0,
          adminAvatarPreviewUrl: release.avatarAssetId ? `/api/admin/avatars/${release.avatarAssetId}/256` : null,
        }
      : {}),
  };
}

module.exports = {
  VALID_TYPES,
  VALID_VISIBILITIES,
  VALID_MODERATION_STATUSES,
  VALID_AVATAR_MOD_STATUSES,
  DEFAULT_AVATARS,
  sanitizePlainText,
  checkTextSafety,
  validateReleasePayload,
  projectReleaseForViewer,
};
