const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '../..');
const STORAGE_ROOT = process.env.STORAGE_PATH || path.join(ROOT_DIR, 'storage');
const appBasePath = (process.env.APP_BASE_PATH || '').replace(/\/+$/, '');

if (appBasePath && !/^\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/i.test(appBasePath)) {
  throw new Error('APP_BASE_PATH must contain only URL path segments.');
}

const config = {
  env: process.env.NODE_ENV || 'development',
  appBasePath,
  port: parseInt(process.env.PORT || '4100', 10),
  mongodbUri: process.env.MONGO_URI || '',
  mongoDbName: process.env.MONGO_DB_NAME || 'loykrathong_db',
  storageDir: process.env.STORAGE_DIR || path.join(STORAGE_ROOT, 'avatars'),
  tempDir: process.env.TEMP_DIR || path.join(STORAGE_ROOT, 'temp'),
  cookieSecret: process.env.COOKIE_SECRET || '',
  adminTokenSecret: process.env.ADMIN_TOKEN_SECRET || '',
  // The first admin is created only when ADMIN_PASSWORD is configured.
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminInitialPassword: process.env.ADMIN_PASSWORD || '',
  initialEventCode: process.env.EVENT_CODE || '',
  maxUploadBytes: 5 * 1024 * 1024, // 5 MB
  defaultRetentionDays: parseInt(process.env.DATA_RETENTION_DAYS || '90', 10),
};

module.exports = config;
