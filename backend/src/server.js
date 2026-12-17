const http = require('http');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { ensureSeedData } = require('./db/seed');
const { ensureGuestIdentity } = require('./middleware/auth');
const { handlePublicRoutes } = require('./routes/publicRoutes');
const { handleAdminRoutes } = require('./routes/adminRoutes');
const { socketService } = require('./services/socketService');
const { db } = require('./db/database');
const { closeDueFestivals, startFestivalAutoClose } = require('./services/festivalScheduleService');
const { getLegacyEventsRedirect } = require('./utils/eventRoutes');
const { ensureActiveEventConfig } = require('./services/eventPageService');

const FRONTEND_DIR = path.resolve(__dirname, '../../frontend');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
  });
  res.end(body);
}

function parseBodyBuffer(req, maxBytes = 6 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('ขนาดข้อมูลเกินขีดจำกัดที่กำหนด (Max 5MB)'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function parseJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  const buf = await parseBodyBuffer(req, maxBytes);
  if (!buf || buf.length === 0) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch (_) {
    throw new Error('รูปแบบข้อมูล JSON ไม่ถูกต้อง');
  }
}

async function createFestivalServer({ prepareChristmas = false } = {}) {
  if (!db.database) await db.init();
  await ensureSeedData();
  await ensureActiveEventConfig();
  if (prepareChristmas) await require('./db/christmasBootstrap')();
  await closeDueFestivals();
  const festivalAutoCloseTimer = startFestivalAutoClose();

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const legacyEventsRedirect = getLegacyEventsRedirect(urlObj.pathname, urlObj.search, config.appBasePath || '/events');
      if (legacyEventsRedirect) {
        res.writeHead(308, {
          Location: legacyEventsRedirect,
          'Cache-Control': 'no-store',
        });
        return res.end();
      }
      if (config.appBasePath && urlObj.pathname === config.appBasePath) {
        res.writeHead(308, { Location: `${config.appBasePath}/${urlObj.search}` });
        return res.end();
      }
      const pathname = config.appBasePath && urlObj.pathname.startsWith(`${config.appBasePath}/`)
        ? urlObj.pathname.slice(config.appBasePath.length)
        : urlObj.pathname;
      const query = urlObj.searchParams;

      // Guest identity stays in an HttpOnly cookie and never reaches browser JavaScript.
      ensureGuestIdentity(req, res);

      if (pathname.startsWith('/api/admin')) {
        const handled = await handleAdminRoutes(req, res, pathname, query, sendJson, parseJsonBody);
        if (handled !== null) return;
      }

      if (pathname.startsWith('/api/')) {
        const handled = await handlePublicRoutes(
          req,
          res,
          pathname,
          query,
          sendJson,
          parseBodyBuffer,
          parseJsonBody
        );
        if (handled !== null) return;
        return sendJson(res, 404, { ok: false, error: 'ไม่พบ API Endpoint ที่ระบุ' });
      }

      // Serve static Frontend SPA files
      let filePath = path.join(FRONTEND_DIR, pathname === '/' || pathname === '/index.html' ? 'platform/index.html' : pathname);
      const relativePath = path.relative(FRONTEND_DIR, filePath);
      if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(FRONTEND_DIR, 'platform/index.html');
      }
      if (fs.existsSync(filePath)) {
        const ext = path.extname(filePath).toLowerCase();
        const headers = {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff',
        };
        if (ext === '.html' || ext === '.js') headers['Cache-Control'] = 'no-store';
        if (ext === '.mp3') headers['Content-Length'] = fs.statSync(filePath).size;
        res.writeHead(200, headers);
        if (path.basename(filePath) === 'index.html') {
          return res.end(fs.readFileSync(filePath, 'utf8').replace('__APP_BASE_PATH__', config.appBasePath));
        }
        return fs.createReadStream(filePath).pipe(res);
      }

      res.writeHead(404);
      res.end('Not Found');
    } catch (err) {
      console.error('Server error:', err);
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: err.message || 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์' });
      }
    }
  });

  server.on('close', () => clearInterval(festivalAutoCloseTimer));

  socketService.attachUpgradeHandler(server);
  return server;
}

if (require.main === module) {
  createFestivalServer({ prepareChristmas: true }).then((server) => {
    server.listen(config.port, '127.0.0.1', () => {
      console.log(`[Loy Krathong Online] Server listening on http://127.0.0.1:${config.port}`);
    });
  }).catch(async (err) => {
    await db.close().catch(() => {});
    console.error(`[Loy Krathong Online] Startup failed: ${err.message}`);
    process.exitCode = 1;
  });
}

module.exports = { createFestivalServer };
