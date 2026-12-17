const crypto = require('crypto');
const { MongoClient } = require('mongodb');
const config = require('../config');
const { GLOBAL_CONFIG_ID, FESTIVAL_IDS, isChristmas, festivalFilter, scopedKey, contextError } = require('../services/eventContextService');

const CHRISTMAS = FESTIVAL_IDS['xmas-2027'];
const CHRISTMAS_TYPES = ['ORNAMENT', 'FIREWORK'];
const seasonIndex = {name:'release_xmas_season_guest_unique',key:{guestId:1,type:1,festivalId:1},
  filter:{seasonQuota:true,christmasQuotaHeld:true}};
const QUOTA_INDEX = 'release_christmas_guest_quota_unique';
const QUOTA_FIELDS = { festivalId: 1, guestId: 1, type: 1 };
const QUOTA_FILTER = { festivalId: CHRISTMAS, christmasQuotaHeld: true };

function christmasKey(doc) {
  if (!doc.idempotencyKey) return null;
  return scopedKey(doc.festivalId, [doc.guestId, 'guest:' + doc.guestId, doc.type, doc.idempotencyKey]);
}

const COLLECTIONS = {
  festivals: 'festivals',
  templates: 'templates',
  releases: 'releases',
  reactions: 'reactions',
  reports: 'reports',
  avatars: 'avatars',
  admins: 'admins',
  admin_sessions: 'admin_sessions',
  audit_logs: 'audit_logs',
  release_quotas: 'release_quotas',
};
const TEST_OWNED_COLLECTIONS = new Set(['releases', 'reactions', 'reports', 'avatars', 'audit_logs', 'release_quotas', 'admin_sessions']);

class DocumentStore {
  constructor() {
    this.client = null;
    this.database = null;
  }

  async init() {
    const testMode = config.env === 'test' && process.env.LK_MONGO_TEST_MODE === 'loykrathong_db_prelaunch' &&
      /^run_[a-z0-9]+_[a-f0-9]{12}$/.test(process.env.LK_TEST_RUN_ID || '');
    if (config.env === 'test' && !testMode) throw new Error('Set LK_MONGO_TEST_MODE=loykrathong_db_prelaunch to opt in to pre-launch database tests');
    if (!config.mongodbUri || config.mongoDbName !== 'loykrathong_db') throw new Error('MongoDB configuration must target loykrathong_db');
    if (
      Buffer.byteLength(config.cookieSecret) < 32 ||
      Buffer.byteLength(config.adminTokenSecret) < 32 ||
      config.cookieSecret === config.adminTokenSecret
    ) {
      throw new Error('COOKIE_SECRET and ADMIN_TOKEN_SECRET must be distinct stable secrets of at least 32 bytes');
    }
    let uri;
    try {
      uri = new URL(config.mongodbUri);
    } catch (_) {
      throw new Error('MongoDB URI is invalid');
    }
    const uriDb = decodeURIComponent(uri.pathname.replace(/^\//, ''));
    if (uriDb !== config.mongoDbName || uriDb === 'AAMS_DEV_DB' || (uri.searchParams.get('authSource') && uri.searchParams.get('authSource') !== config.mongoDbName)) {
      throw new Error('MongoDB URI database does not match MONGO_DB_NAME');
    }

    this.client = new MongoClient(config.mongodbUri, { serverSelectionTimeoutMS: 5000 });
    try {
      await this.client.connect();
      this.database = this.client.db(config.mongoDbName);
      await this.database.command({ ping: 1 });
      await this._ensureIndexes();
      return this;
    } catch (err) {
      await this.client.close().catch(() => {});
      this.client = null;
      this.database = null;
      throw new Error(`MongoDB connection or index initialization failed (${err.name || 'DatabaseError'}${err.code ? `, code ${err.code}` : ''})`);
    }
  }

  collection(name) {
    const collectionName = COLLECTIONS[name];
    if (!this.database || !collectionName) throw new Error(`MongoDB is not ready or collection is invalid: ${name}`);
    return this.database.collection(collectionName);
  }

  async _ensureIndexes() {
    await Promise.all([
      this.collection('releases').createIndex(
        { guestId: 1, idempotencyKey: 1 },
        { name: 'release_guest_idempotency_unique', unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
      ),
      this.collection('releases').createIndex({ festivalId: 1, guestId: 1, type: 1, moderationStatus: 1 }, { name: 'release_guest_quota' }),
      this.collection('releases').createIndex({ lookupCode: 1 }, { name: 'release_lookup_code_unique', unique: true, partialFilterExpression: { lookupCode: { $type: 'string' } } }),
      this.collection('reactions').createIndex({ releaseId: 1, guestId: 1 }, { name: 'reaction_release_guest_unique', unique: true }),
      this.collection('reports').createIndex({ releaseId: 1, reporterGuestId: 1 }, { name: 'report_release_guest_unique', unique: true }),
      this.collection('releases').createIndex({ festivalId: 1, moderationStatus: 1, createdAt: -1 }, { name: 'release_live_rotation' }),
      this.collection('audit_logs').createIndex({ createdAt: -1 }, { name: 'audit_recent' }),
    ]);
  }

  // Explicit initialization for Christmas bootstrap and isolated tests.
  async ensureChristmasIndexes() {
    await this.collection('releases').createIndex(QUOTA_FIELDS, {
      name: QUOTA_INDEX, unique: true, partialFilterExpression: QUOTA_FILTER,
    });
    await this.collection('releases').createIndex(seasonIndex.key,{
      name:seasonIndex.name,unique:true,partialFilterExpression:seasonIndex.filter,
    });
    // Cover cursor order even if many clients submitted in the same millisecond.
    await this.collection('releases').createIndex(
      { festivalId: 1, moderationStatus: 1, type: 1, createdAt: -1, _id: -1 },
      { name: 'christmas_public_cursor', partialFilterExpression: { festivalId: CHRISTMAS } }
    );
  }

  async christmasQuota(festivalId, guestId) {
    if (!isChristmas(festivalId) || !guestId) throw contextError(400, 'INVALID_PARTICIPATION');
    const held = await this.collection('releases').find({
      guestId,
      festivalId,christmasQuotaHeld:true,
    }, { projection: { type: 1 } }).toArray();
    return Object.fromEntries(CHRISTMAS_TYPES.map(type => [type, held.some(row => row.type === type) ? 0 : 1]));
  }

  genId(prefix = 'doc') {
    return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
  }

  _document(doc) {
    if (!doc) return null;
    const { _id, ...record } = doc;
    return { ...record, id: record.id || String(_id) };
  }

  _testRunFields() {
    const id = process.env.LK_TEST_RUN_ID;
    return config.env === 'test' && process.env.LK_MONGO_TEST_MODE === 'loykrathong_db_prelaunch' &&
      /^run_[a-z0-9]+_[a-f0-9]{12}$/.test(id || '') ? { testRunId: id } : {};
  }

  async insert(name, doc) {
    const now = new Date().toISOString();
    const record = {
      ...doc,
      ...(TEST_OWNED_COLLECTIONS.has(name) ? this._testRunFields() : {}),
      id: doc.id || this.genId(name.slice(0, 3)),
      createdAt: doc.createdAt || now,
      updatedAt: doc.updatedAt || now,
    };
    try {
      await this.collection(name).insertOne({ ...record, _id: record.id });
    } catch (err) {
      if (err.code === 11000 && name === 'reactions') {
        err.code = 'DUPLICATE_REACTION';
      }
      throw err;
    }
    return { doc: record, deduplicated: false };
  }

  async createRelease(doc, quota, expectedEventId, validateBeforeCommit) {
    const scope = festivalFilter(doc.festivalId);
    const christmas = isChristmas(doc.festivalId) && CHRISTMAS_TYPES.includes(doc.type);
    if (christmas) {
      const indexes = await this.collection('releases').listIndexes().toArray();
      const original=doc.festivalId===CHRISTMAS;
      const indexSpec=original ? {name:QUOTA_INDEX,key:QUOTA_FIELDS,filter:QUOTA_FILTER} : seasonIndex;
      if(!original)doc={...doc,seasonQuota:true};
      const valid = indexes.some(index => index.name === indexSpec.name && index.unique &&
        JSON.stringify(index.key) === JSON.stringify(indexSpec.key) &&
        JSON.stringify(index.partialFilterExpression) === JSON.stringify(indexSpec.filter));
      if (!valid) throw contextError(503, 'CHRISTMAS_QUOTA_UNAVAILABLE');
      // Keep the old partial index compatible during rollout. Legacy employee
      // reservations are covered by the new unique guest index without rewriting them.
      doc = { ...doc, idempotencyKey: christmasKey(doc),
        christmasQuotaSubject: 'guest:' + doc.guestId, christmasQuotaHeld: true };
    } else if (doc.idempotencyKey != null) doc = { ...doc, idempotencyKey: scopedKey(doc.festivalId, doc.idempotencyKey) || null };
    const releases = this.collection('releases');
    const key = `${doc.festivalId}:${doc.guestId}:${doc.type}`;
    const session = this.client.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        if (doc.idempotencyKey) {
          const existing = await releases.findOne(
            { ...scope, guestId: doc.guestId, idempotencyKey: doc.idempotencyKey },
            { session }
          );
          if (existing) {
            result = { doc: this._document(existing), deduplicated: true };
            return;
          }
        }
        // A Christmas wish is its own reservation. MongoDB serializes competing
        // inserts via the partial unique index, even across devices and processes.
        if (!christmas) {
          const currentCount = await releases.countDocuments(
            { ...scope, guestId: doc.guestId, type: doc.type, moderationStatus: { $ne: 'DELETED' } },
            { session }
          );
          await this.collection('release_quotas').updateOne(
            { _id: key },
            { $setOnInsert: { count: currentCount, ...this._testRunFields() } },
            { upsert: true, session }
          );
          const reserved = await this.collection('release_quotas').findOneAndUpdate(
            { _id: key, count: { $lt: quota } },
            { $inc: { count: 1 } },
            { returnDocument: 'after', session }
          );
          if (!reserved) {
            const err = new Error('RELEASE_QUOTA_EXCEEDED');
            err.code = 'RELEASE_QUOTA_EXCEEDED';
            throw err;
          }
        }
        await releases.insertOne({ ...doc, ...this._testRunFields(), _id: doc.id }, { session });
        // Read outside the snapshot so a switch during quota reservation aborts both writes.
        if (expectedEventId !== undefined) {
          const global = await this.collection('festivals').findOne({ _id: GLOBAL_CONFIG_ID }, { projection: { activeEventId: 1 } });
          const expectedFestival=expectedEventId==='xmas-2027'
            ? (await this.collection('festivals').findOne({_id:CHRISTMAS},{projection:{activeSeasonId:1}}))?.activeSeasonId || CHRISTMAS
            : FESTIVAL_IDS[expectedEventId];
          if (global?.activeEventId !== expectedEventId || expectedFestival !== doc.festivalId) {
            throw contextError(409, 'EVENT_MODULE_INACTIVE', global?.activeEventId);
          }
        }
        if (christmas && validateBeforeCommit) await validateBeforeCommit();
        result = { doc, deduplicated: false };
      });
      return result;
    } catch (err) {
      if (err.code === 11000 && doc.idempotencyKey) {
        const existing = await releases.findOne({ ...scope, guestId: doc.guestId, idempotencyKey: doc.idempotencyKey });
        if (existing) return { doc: this._document(existing), deduplicated: true };
      }
      if (christmas && err.code === 11000 && (err.keyPattern?.christmasQuotaSubject || err.message.includes(QUOTA_INDEX) || (err.keyPattern?.guestId && err.keyPattern?.type))) {
        throw contextError(409, 'RELEASE_QUOTA_EXCEEDED');
      }
      throw err;
    } finally {
      await session.endSession();
    }
  }

  async addReaction(releaseId, guestId, festivalId) {
    const now = new Date().toISOString();
    const id = this.genId('rea');
    const session = this.client.startSession();
    try {
      let release;
      await session.withTransaction(async () => {
        await this.collection('reactions').insertOne(
          { _id: id, id, releaseId, guestId, festivalId, ...this._testRunFields(), createdAt: now, updatedAt: now },
          { session }
        );
        release = await this.collection('releases').findOneAndUpdate(
          { _id: releaseId, ...festivalFilter(festivalId) },
          { $inc: { heartCount: 1 }, $set: { updatedAt: now } },
          { returnDocument: 'after', session }
        );
        if (!release) throw new Error('RELEASE_NOT_FOUND');
      });
      return { alreadyReacted: false, release: this._document(release) };
    } catch (err) {
      if (err.code === 11000) return { alreadyReacted: true, release: await this.findById('releases', releaseId, festivalId) };
      throw err;
    } finally {
      await session.endSession();
    }
  }

  async addReport(doc, festivalId) {
    const session = this.client.startSession();
    try {
      await session.withTransaction(async () => {
        await this.collection('reports').insertOne({ ...doc, festivalId, ...this._testRunFields(), _id: doc.id }, { session });
        const updated = await this.collection('releases').updateOne(
          { _id: doc.releaseId, ...festivalFilter(festivalId) },
          { $inc: { reportCount: 1 }, $set: { updatedAt: new Date().toISOString() } },
          { session }
        );
        if (!updated.matchedCount) throw new Error('RELEASE_NOT_FOUND');
      });
      return { alreadyReported: false };
    } catch (err) {
      if (err.code === 11000) return { alreadyReported: true };
      throw err;
    } finally {
      await session.endSession();
    }
  }

  async findById(name, id, festivalId) {
    return this._document(await this.collection(name).findOne({ _id: id, ...(festivalId === undefined ? {} : festivalFilter(festivalId)) }));
  }

  async findAll(name, predicate = null, filter = {}) {
    const items = (await this.collection(name).find(filter).toArray()).map((doc) => this._document(doc));
    return predicate ? items.filter(predicate) : items;
  }

  async findByGuestId(guestId, festivalId) {
    return (await this.collection('releases').find({ ...festivalFilter(festivalId), guestId, moderationStatus: { $ne: 'DELETED' } }).sort({ createdAt: -1 }).toArray())
      .map((doc) => this._document(doc));
  }

  async hasReaction(releaseId, guestId, festivalId) {
    return Boolean(await this.collection('reactions').findOne({ ...festivalFilter(festivalId), releaseId, guestId }, { projection: { _id: 1 } }));
  }

  async update(name, id, patch, festivalId) {
    const updated = await this.collection(name).findOneAndUpdate(
      { _id: id, ...(festivalId === undefined ? {} : festivalFilter(festivalId)) },
      { $set: { ...patch, id, updatedAt: new Date().toISOString() } },
      { returnDocument: 'after' }
    );
    return this._document(updated);
  }

  async updateRelease(id, patch, festivalId) {
    const filter = { _id: id, ...festivalFilter(festivalId) };
    if (isChristmas(festivalId)) {
      // A single conditional write keeps concurrent moderation from reviving
      // owner deletions. Admin status changes never release a reservation.
      return this._document(await this.collection('releases').findOneAndUpdate(
        { ...filter, type: { $in: CHRISTMAS_TYPES }, ownerDeletedAt: { $exists: false } },
        { $set: { ...patch, id, updatedAt: new Date().toISOString() } },
        { returnDocument: 'after' }
      ));
    }
    const session = this.client.startSession();
    try {
      let updated;
      await session.withTransaction(async () => {
        const releases = this.collection('releases');
        const existing = await releases.findOne(filter, { session });
        if (!existing) return;
        const wasDeleted = existing.moderationStatus === 'DELETED';
        const willBeDeleted = patch.moderationStatus === 'DELETED';
        if (wasDeleted !== willBeDeleted && existing.guestId) {
          const key = `${festivalId}:${existing.guestId}:${existing.type}`;
          const count = await releases.countDocuments(
            { ...festivalFilter(festivalId), guestId: existing.guestId, type: existing.type, moderationStatus: { $ne: 'DELETED' } },
            { session }
          );
          await this.collection('release_quotas').updateOne({ _id: key }, { $setOnInsert: { count, ...this._testRunFields() } }, { upsert: true, session });
          await this.collection('release_quotas').updateOne(
            { _id: key },
            { $inc: { count: willBeDeleted ? -1 : 1 } },
            { session }
          );
        }
        updated = await releases.findOneAndUpdate(
          filter,
          { $set: { ...patch, id, updatedAt: new Date().toISOString() } },
          { returnDocument: 'after', session }
        );
      });
      return this._document(updated);
    } finally {
      await session.endSession();
    }
  }

  async delete(name, id) {
    const existing = await this.findById(name, id);
    if (!existing) return false;
    const result = await this.collection(name).deleteOne({ _id: id });
    if (name === 'releases' && result.deletedCount) {
      await this.collection('release_quotas').updateOne(
        { _id: `${existing.festivalId}:${existing.guestId}:${existing.type}` },
        { $inc: { count: -1 } }
      );
    }
    return result.deletedCount === 1;
  }

  async deleteRelease(id, festivalId, guestId, { type, restoreQuotaOnDelete = true } = {}) {
    if (!guestId) return false;
    const filter = { _id: id, guestId, ...festivalFilter(festivalId) };
    if (isChristmas(festivalId)) {
      if (!CHRISTMAS_TYPES.includes(type)) return false;
      const now = new Date().toISOString();
      const result = await this.collection('releases').updateOne(
        { ...filter, type, moderationStatus: { $ne: 'DELETED' }, christmasQuotaHeld: true },
        { $set: { moderationStatus: 'DELETED', ownerDeletedAt: now, updatedAt: now,
          avatarAssetId: null, christmasQuotaHeld: !restoreQuotaOnDelete } }
      );
      return result.modifiedCount === 1;
    }
    const session = this.client.startSession();
    try {
      let deleted = false;
      await session.withTransaction(async () => {
        const releases = this.collection('releases');
        const existing = await releases.findOne(filter, { session });
        if (!existing) return;
        if (existing.moderationStatus !== 'DELETED' && existing.guestId) {
          const key = `${festivalId}:${existing.guestId}:${existing.type}`;
          const count = await releases.countDocuments(
            { ...festivalFilter(festivalId), guestId: existing.guestId, type: existing.type, moderationStatus: { $ne: 'DELETED' } },
            { session }
          );
          await this.collection('release_quotas').updateOne({ _id: key }, { $setOnInsert: { count, ...this._testRunFields() } }, { upsert: true, session });
          await this.collection('release_quotas').updateOne({ _id: key }, { $inc: { count: -1 } }, { session });
        }
        await this.collection('reactions').deleteMany({ releaseId: id, ...festivalFilter(festivalId) }, { session });
        await this.collection('reports').deleteMany({ releaseId: id, ...festivalFilter(festivalId) }, { session });
        deleted = (await releases.deleteOne(filter, { session })).deletedCount === 1;
      });
      return deleted;
    } finally {
      await session.endSession();
    }
  }

  async close() {
    if (this.client) await this.client.close();
    this.client = null;
    this.database = null;
  }
}

const db = new DocumentStore();
module.exports = { db, DocumentStore, christmasKey };
