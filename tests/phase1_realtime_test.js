const test = require('node:test');
const assert = require('node:assert/strict');
const { SocketService } = require('../backend/src/services/socketService');
const { RotationService } = require('../backend/src/services/rotationService');
const { db } = require('../backend/src/db/database');

function connected() {
  const hub = new SocketService();
  const frames = { a: [], b: [] };
  for (const festivalId of ['a', 'b']) {
    const stream = { write: frame => frames[festivalId].push(frame), end() { this.ended = true; } };
    hub.wsClients.set(festivalId, { festivalId, socket: stream, guestId: 'same' });
    hub.sseClients.set(festivalId, { festivalId, res: stream, guestId: 'same' });
  }
  return { hub, frames };
}

test('broadcast targets only matching WS and SSE subscribers', () => {
  const { hub, frames } = connected();
  hub.emit('festival:release:created', { releaseId: 'one' }, 'a');
  assert.equal(frames.a.length, 2);
  assert.equal(frames.b.length, 0);
  assert.throws(() => hub.emit('festival:stats', {}));
});

test('independent replay windows, sequences and epochs', () => {
  const hub = new SocketService();
  hub.emit('festival:release:created', {}, 'a');
  for (let i = 0; i < 125; i++) hub.emit('festival:release:created', {}, 'b');
  const a = hub.getEventsSince(0, 'a');
  const b = hub.getEventsSince(0, 'b');
  assert.deepEqual(a.events.map(e => e.festivalId), ['a']);
  assert.equal(b.events.length, 120);
  assert.notEqual(a.epoch, b.epoch);
  assert.equal(hub.getEventsSince(a.currentSeq, 'a').events.length, 0);
});

test('same guest has independent presence in each festival', () => {
  const hub = new SocketService();
  hub.touchGuestPresence('same', 'a');
  hub.touchGuestPresence('other', 'a');
  hub.touchGuestPresence('same', 'b');
  assert.equal(hub.getOnlineViewerCount('a'), 2);
  assert.equal(hub.getOnlineViewerCount('b'), 1);
});

test('global switch delivers notification and clears subscriptions, presence and replay', () => {
  const { hub, frames } = connected();
  hub.touchGuestPresence('same', 'a');
  hub.emit('festival:release:created', {}, 'a');
  hub.emit('platform:active-event:updated', { activeEventId: 'next' });
  hub.emit('festival:release:created', {}, 'b');
  assert.equal(frames.b.length, 2);
  assert.equal(hub.wsClients.size + hub.sseClients.size, 0);
  assert.equal(hub.getOnlineViewerCount('a'), 0);
  assert.deepEqual(hub.getEventsSince(0, 'a').events, []);
});

test('admin report counts and rotation cursors are scoped, missing festival fails closed', async t => {
  const festivals = [{ id: 'a' }, { id: 'b' }];
  const releases = festivals.flatMap(({ id }) => Array.from({ length: 9 }, (_, i) => ({
    id: id + i, festivalId: id, type: 'KRATHONG', visibility: 'PUBLIC', moderationStatus: 'APPROVED',
    createdAt: new Date(Date.now() - i * 1000).toISOString(), guestId: 'other',
  })));
  const reports = festivals.map(({ id }) => ({ festivalId: id, releaseId: id + '0', status: 'OPEN' }));
  reports.push({ festivalId: 'a', releaseId: 'deleted', status: 'OPEN' });
  t.mock.method(db, 'findById', async (_, id) => festivals.find(f => f.id === id));
  t.mock.method(db, 'findAll', async (name, filter = () => true) => ({ festivals, releases, reports })[name].filter(filter));
  t.mock.method(db, 'hasReaction', async () => false);
  const service = new RotationService();
  assert.equal((await service.getFestivalStats('a', true)).openReportsCount, 2);
  assert.equal((await service.getFestivalStats('a')).openReportsCount, 1);
  const batch = festivalId => service.getLiveBatch({ festivalId, viewerGuestId: 'same', limit: 4 });
  assert.equal((await batch('a')).items[0].id, 'a0');
  assert.equal((await batch('b')).items[0].id, 'b0');
  await assert.rejects(batch('missing'));
});

test('WS checks every event selector against the server context before upgrade', async t => {
  const { EventEmitter } = require('node:events');
  const { signValue } = require('../backend/src/middleware/auth');
  const { GLOBAL_CONFIG_ID } = require('../backend/src/services/eventContextService');
  const hub = new SocketService();
  const server = new EventEmitter();
  hub.attachUpgradeHandler(server);
  t.mock.method(require('../backend/src/services/eventPageService'), 'getActiveEventId', async () => 'loykrathong');
  t.mock.method(db, 'findById', async () => ({ id: GLOBAL_CONFIG_ID }));
  t.mock.method(hub, 'buildStatsPayload', async () => ({}));
  const connect = async query => {
    const socket = new EventEmitter();
    const frames = [];
    socket.write = socket.end = frame => frames.push(frame);
    const req = { method: 'GET', url: '/ws?' + query, socket, headers: {
      'sec-websocket-key': Buffer.alloc(16).toString('base64'), 'sec-websocket-version': '13',
      upgrade: 'websocket', connection: 'Upgrade', host: 'localhost', origin: 'http://localhost',
      cookie: 'lk_guest_id=' + signValue('gst_viewer_123456'),
    } };
    await server.listeners('upgrade')[0](req, socket, Buffer.alloc(0));
    return frames[0];
  };
  assert.match(await connect('festivalId=wrong'), /409/);
  assert.match(await connect('expectedEventId=loykrathong&expectedEventId=xmas-2027'), /409/);
  assert.match(await connect('expectedEventId=loykrathong'), /101 Switching/);
  assert.equal(hub.wsClients.size, 1);
  assert.equal([...hub.wsClients.values()][0].festivalId, GLOBAL_CONFIG_ID);
});

test('SSE revalidates scope and drops stats finishing after global switch', async t => {
  const { EventEmitter } = require('node:events');
  const hub = new SocketService();
  const frames = [];
  const res = Object.assign(new EventEmitter(), {
    writeHead(code) { this.status = code; }, write(frame) { frames.push(frame); }, end() { this.ended = true; },
  });
  t.mock.method(require('../backend/src/services/eventContextService'), 'resolveActiveContext', async () => ({ festivalId: 'a' }));
  t.mock.method(hub, 'buildStatsPayload', async () => {
    hub.emit('platform:active-event:updated', {});
    return { late: true };
  });
  await hub.handleSseStream(new EventEmitter(), res, 'guest', 'b');
  assert.equal(res.status, 409);
  assert.equal(hub.sseClients.size, 0);
  await hub.handleSseStream(new EventEmitter(), res, 'guest', 'a');
  assert.equal(res.status, 200);
  assert.equal(frames.length, 1);
  assert.match(frames[0], /platform:active-event:updated/);
  assert.equal(hub.sseClients.size, 0);
});
