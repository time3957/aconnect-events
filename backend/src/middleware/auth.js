const crypto = require('crypto');
const config = require('../config');
const { db } = require('../db/database');

function signValue(val, secret = config.cookieSecret) {
  const mac = crypto.createHmac('sha256', secret).update(String(val)).digest('base64url');
  return `${val}.${mac}`;
}

function unsignValue(signedVal, secret = config.cookieSecret) {
  if (!signedVal || typeof signedVal !== 'string') return null;
  const idx = signedVal.lastIndexOf('.');
  if (idx <= 0) return null;
  const val = signedVal.slice(0, idx);
  const mac = signedVal.slice(idx + 1);
  const expected = crypto.createHmac('sha256', secret).update(val).digest('base64url');
  try {
    if (
      mac.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))
    ) {
      return val;
    }
  } catch (_) {
    return null;
  }
  return null;
}

function parseCookies(cookieHeader) {
  const list = {};
  if (!cookieHeader) return list;
  cookieHeader.split(';').forEach((cookie) => {
    const parts = cookie.split('=');
    const key = parts.shift().trim();
    if (key) {
      try {
        list[key] = decodeURIComponent(parts.join('=').trim());
      } catch (_) {}
    }
  });
  return list;
}

function isSecureRequest(req) {
  return Boolean(req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https' || config.env === 'production');
}

function appendSetCookie(res, value) {
  const current = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [...(Array.isArray(current) ? current : current ? [current] : []), value]);
}

/**
 * Ensures every request has a cryptographically signed Guest Identity in an HttpOnly cookie.
 */
function ensureGuestIdentity(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  let guestId = unsignValue(cookies.lk_guest_id);
  let isNew = false;

  if (!guestId || !/^gst_[a-zA-Z0-9_-]{12,48}$/.test(guestId)) {
    guestId = `gst_${Date.now().toString(36)}_${crypto.randomBytes(10).toString('hex')}`;
    isNew = true;
  }

  const signedToken = signValue(guestId);
  req.guestId = guestId;

  const isSecure = isSecureRequest(req);
  const cookieAttrs = [
    `lk_guest_id=${encodeURIComponent(signedToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 24 * 90}`,
  ];
  if (isSecure) cookieAttrs.push('Secure');

  res.setHeader('Set-Cookie', cookieAttrs.join('; '));
  return { guestId, isNew };
}

/**
 * Verifies Event Code access when `festival.settings.requireEventCode === true`.
 */
function checkEventCodeAccess(req, festival) {
  if (!festival || !festival.settings || !festival.settings.requireEventCode) {
    return true;
  }
  const cookies = parseCookies(req.headers.cookie);
  const token = req.headers['x-event-access-token'] || cookies.lk_event_access;
  const verifiedPayload = unsignValue(token);
  if (!verifiedPayload) return false;
  return verifiedPayload === `event_ok:${festival.id}:${festival.settings.eventCodeHash.slice(0, 16)}`;
}

function issueEventCodeToken(festival) {
  const payload = `event_ok:${festival.id}:${festival.settings.eventCodeHash.slice(0, 16)}`;
  return signValue(payload);
}

/**
 * Issues and verifies Admin JWT-like HMAC Bearer tokens (separated strictly from Guest cookies).
 */
async function issueAdminToken(admin) {
  const exp = Date.now() + 1000 * 60 * 60 * 12; // 12 hours
  const jti = crypto.randomBytes(32).toString('base64url');
  const sessionId = crypto.createHash('sha256').update(jti).digest('hex');
  await db.insert('admin_sessions', { id: sessionId, adminId: admin.id, expiresAt: exp, revokedAt: null });
  const payloadObj = {
    sub: admin.id,
    username: admin.username,
    role: admin.role,
    exp,
    jti,
  };
  const encoded = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  return signValue(encoded, config.adminTokenSecret);
}

async function verifyAdminRequest(req) {
  const authHeader = req.headers.authorization || '';
  const cookies = parseCookies(req.headers.cookie);
  let rawToken = null;
  if (authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
  } else if (cookies.lk_admin_token) {
    rawToken = cookies.lk_admin_token;
  }
  if (!rawToken) return null;
  const unsigned = unsignValue(rawToken, config.adminTokenSecret);
  if (!unsigned) return null;
  let data;
  try { data = JSON.parse(Buffer.from(unsigned, 'base64url').toString('utf8')); } catch (_) { return null; }
  if (!Number.isSafeInteger(data.exp) || data.exp <= Date.now() || typeof data.sub !== 'string' ||
      typeof data.jti !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(data.jti)) return null;
  const sessionId = crypto.createHash('sha256').update(data.jti).digest('hex');
  const session = await db.findById('admin_sessions', sessionId);
  if (!session || session.adminId !== data.sub || session.expiresAt !== data.exp ||
      session.expiresAt <= Date.now() || session.revokedAt !== null) return null;
  const admin = await db.findById('admins', data.sub);
  if (!admin) return null;
  return { id: admin.id, username: admin.username, role: admin.role, sessionId };
}

async function revokeAdminSession(admin) {
  await db.collection('admin_sessions').updateOne(
    { _id: admin.sessionId, adminId: admin.id, revokedAt: null },
    { $set: { revokedAt: Date.now() } }
  );
}

module.exports = {
  signValue,
  unsignValue,
  parseCookies,
  ensureGuestIdentity,
  checkEventCodeAccess,
  issueEventCodeToken,
  issueAdminToken,
  verifyAdminRequest,
  revokeAdminSession,
  isSecureRequest,
  appendSetCookie,
};
