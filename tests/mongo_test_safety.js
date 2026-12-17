const assert = require('node:assert/strict');
const { MongoClient } = require('mongodb');
const { DEFAULT_TEMPLATES } = require('../backend/src/db/seed');

const DATABASE = 'loykrathong_db';
const COLLECTIONS = new Set([
  'festivals', 'templates', 'releases', 'reactions', 'reports', 'avatars',
  'admins', 'admin_sessions', 'audit_logs', 'release_quotas',
]);
const SEEDED_COLLECTIONS = ['festivals', 'templates', 'admins'];
const TRANSIENT_COLLECTIONS = ['releases', 'reactions', 'reports', 'avatars', 'audit_logs', 'release_quotas', 'admin_sessions'];
const TEST_RUN_ID_PATTERN = /^run_[a-z0-9]+_[a-f0-9]{12}$/;
const REQUIRED_INDEXES = [
  ['releases', 'release_guest_idempotency_unique', { guestId: 1, idempotencyKey: 1 }, true],
  ['releases', 'release_guest_quota', { festivalId: 1, guestId: 1, type: 1, moderationStatus: 1 }],
  ['releases', 'release_lookup_code_unique', { lookupCode: 1 }, true],
  ['reactions', 'reaction_release_guest_unique', { releaseId: 1, guestId: 1 }, true],
  ['reports', 'report_release_guest_unique', { releaseId: 1, reporterGuestId: 1 }, true],
  ['releases', 'release_live_rotation', { festivalId: 1, moderationStatus: 1, createdAt: -1 }],
  ['audit_logs', 'audit_recent', { createdAt: -1 }],
];

function assertOptIn() {
  if (
    process.env.NODE_ENV !== 'test' ||
    process.env.LK_MONGO_TEST_MODE !== 'loykrathong_db_prelaunch' ||
    process.env.MONGO_DB_NAME !== DATABASE ||
    !process.env.MONGO_URI ||
    !TEST_RUN_ID_PATTERN.test(process.env.LK_TEST_RUN_ID || '')
  ) {
    throw new Error('Explicit pre-launch opt-in and the existing loykrathong_db configuration are required.');
  }
  const uri = new URL(process.env.MONGO_URI);
  if (
    decodeURIComponent(uri.pathname.replace(/^\//, '')) !== DATABASE ||
    (uri.searchParams.get('authSource') && uri.searchParams.get('authSource') !== DATABASE)
  ) {
    throw new Error('Test URI must point to loykrathong_db with authSource=loykrathong_db.');
  }
}

function normalize(doc) {
  const result = { ...doc };
  delete result.updatedAt;
  return JSON.parse(JSON.stringify(result));
}

function indexSpec(index) {
  return {
    name: index.name,
    key: index.key,
    ...(index.unique ? { unique: true } : {}),
    ...(index.sparse ? { sparse: true } : {}),
    ...(index.partialFilterExpression ? { partialFilterExpression: index.partialFilterExpression } : {}),
    ...(index.expireAfterSeconds !== undefined ? { expireAfterSeconds: index.expireAfterSeconds } : {}),
  };
}

async function inspect(db) {
  const hello = await db.admin().command({ hello: 1 });
  if (!hello.setName || !Number.isInteger(hello.logicalSessionTimeoutMinutes) || hello.maxWireVersion < 7) {
    throw new Error('MongoDB server does not advertise replica-set transaction support.');
  }
  const auth = await db.admin().command({ connectionStatus: 1, showPrivileges: true });
  const users = auth.authInfo?.authenticatedUsers || [];
  const roles = auth.authInfo?.authenticatedUserRoles || [];
  if (
    users.length !== 1 || users[0].user !== 'loykrathong_app' || users[0].db !== DATABASE ||
    roles.length !== 1 || roles[0].db !== DATABASE || roles[0].role !== 'readWrite'
  ) {
    throw new Error('Authenticated user must have only readWrite on loykrathong_db.');
  }

  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((item) => item.name);
  const unknown = names.filter((name) => !COLLECTIONS.has(name));
  if (unknown.length) throw new Error(`Unknown collections found; refusing test writes (${unknown.join(', ')}).`);

  const knownTemplates = new Set(DEFAULT_TEMPLATES.map((item) => item.id));
  const runCounts = {};
  const ownedCollections = [...TRANSIENT_COLLECTIONS, 'templates', 'admins'];
  for (const name of ownedCollections) runCounts[name] = {};
  for (const doc of await db.collection('festivals').find({}, { projection: { _id: 1, testRunId: 1 } }).toArray()) {
    if (doc._id !== 'fest_loy_krathong_v1' || doc.testRunId) throw new Error('Unknown or test-tagged Festival record found; refusing test writes.');
  }
  for (const doc of await db.collection('templates').find({}, { projection: { _id: 1, testRunId: 1 } }).toArray()) {
    const runId = doc.testRunId;
    if (knownTemplates.has(doc._id) && !runId) continue;
    if (!TEST_RUN_ID_PATTERN.test(runId || '') || doc._id !== `test_template_${runId}`) {
      throw new Error('Unknown or unowned Template record found; refusing test writes.');
    }
    runCounts.templates[runId] = (runCounts.templates[runId] || 0) + 1;
  }
  for (const doc of await db.collection('admins').find({}, { projection: { _id: 1, testRunId: 1 } }).toArray()) {
    const runId = doc.testRunId;
    if (doc._id === 'admin_primary' && !runId) continue;
    if (!TEST_RUN_ID_PATTERN.test(runId || '') || doc._id !== `admin_${runId}`) {
      throw new Error('Unknown or unowned Admin record found; refusing test writes.');
    }
    runCounts.admins[runId] = (runCounts.admins[runId] || 0) + 1;
  }
  const counts = {};
  for (const name of TRANSIENT_COLLECTIONS) {
    const records = await db.collection(name).find({}, { projection: { _id: 1, testRunId: 1 } }).toArray();
    counts[name] = records.length;
    for (const doc of records) {
      const runId = doc.testRunId;
      if (!TEST_RUN_ID_PATTERN.test(runId || '')) throw new Error(`Unowned ${name} record found; refusing test writes.`);
      runCounts[name][runId] = (runCounts[name][runId] || 0) + 1;
    }
  }

  const indexes = {};
  for (const name of names) indexes[name] = (await db.collection(name).listIndexes().toArray()).map(indexSpec);
  for (const [collection, indexName, key, unique = false] of REQUIRED_INDEXES) {
    const existing = (indexes[collection] || []).find((index) => index.name === indexName);
    if (existing && (JSON.stringify(existing.key) !== JSON.stringify(key) || Boolean(existing.unique) !== unique)) {
      throw new Error(`Existing index ${indexName} conflicts with the application index definition.`);
    }
  }
  return { database: DATABASE, collections: names, counts, runCounts, indexes, topology: hello.setName };
}

async function withDb(callback) {
  assertOptIn();
  const client = new MongoClient(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db(DATABASE);
    await db.command({ ping: 1 });
    return await callback(db);
  } finally {
    await client.close();
  }
}

async function preflight() {
  return withDb(async (db) => inspect(db));
}

async function captureBaseline(database) {
  const docs = {};
  for (const name of SEEDED_COLLECTIONS) {
    docs[name] = (await database.collection(name).find({}).toArray())
      .filter((doc) => !doc.testRunId)
      .map(normalize)
      .sort((a, b) => String(a._id).localeCompare(String(b._id)));
  }
  return docs;
}

async function postflight(baseline, originalIndexes = {}) {
  return withDb(async (db) => {
    const observed = await inspect(db);
    for (const name of SEEDED_COLLECTIONS) {
      const current = (await db.collection(name).find({}).toArray())
        .filter((doc) => !doc.testRunId)
        .map(normalize)
        .sort((a, b) => String(a._id).localeCompare(String(b._id)));
      assert.deepStrictEqual(current, baseline[name], `${name} seed/config records changed during tests`);
    }
    for (const [name, indexes] of Object.entries(originalIndexes)) {
      const currentByName = new Map((observed.indexes[name] || []).map((index) => [index.name, index]));
      for (const index of indexes) {
        assert.deepStrictEqual(currentByName.get(index.name), index, `pre-existing index ${index.name} changed`);
      }
    }
    for (const [collection, name, key, unique = false] of REQUIRED_INDEXES) {
      const index = (observed.indexes[collection] || []).find((item) => item.name === name);
      assert.ok(index, `required MongoDB index ${name} is missing`);
      assert.deepStrictEqual(index.key, key);
      assert.strictEqual(Boolean(index.unique), unique);
    }
    return observed;
  });
}

module.exports = { preflight, captureBaseline, postflight };

if (require.main === module) {
  const action = process.argv[2];
  (async () => {
    if (action === 'preflight') {
      process.stdout.write(JSON.stringify(await preflight()));
      return;
    }
    if (action === 'baseline') {
      const state = await preflight();
      process.stdout.write(JSON.stringify({ baseline: await withDb((db) => captureBaseline(db)), state }));
      return;
    }
    if (action === 'postflight') {
      const chunks = [];
      for await (const chunk of process.stdin) chunks.push(chunk);
      const { baseline, indexes } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      process.stdout.write(JSON.stringify(await postflight(baseline, indexes)));
      return;
    }
    throw new Error('Expected preflight or postflight.');
  })().catch((err) => {
    console.error(`MongoDB test safety check failed: ${err.message}`);
    process.exitCode = 1;
  });
}
