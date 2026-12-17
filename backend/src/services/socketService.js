const crypto = require('crypto');
const { parseCookies, unsignValue } = require('../middleware/auth');
const { rotationService } = require('./rotationService');
const eventContext = require('./eventContextService');
const config = require('../config');

/**
 * Real-Time Event Hub supporting:
 * 1. Native RFC 6455 WebSocket connections (`/ws` and `/socket.io/?EIO=4&transport=websocket`)
 * 2. Server-Sent Events (`/api/realtime/stream`)
 * 3. Socket.IO / HTTP Polling fallback (`/api/realtime/poll`)
 *
 * Broadcasts the 5 core real-time events:
 * - `festival:stats`
 * - `festival:release:created`
 * - `festival:release:reacted`
 * - `festival:release:moderated`
 * - `festival:settings:updated`
 */
class SocketService {
  constructor() {
    this.wsClients = new Map();
    this.sseClients = new Map();
    this.channels = new Map();
    this.generation = 0;
  }

  _channel(festivalId) {
    if (!festivalId) throw new Error('Missing realtime festival context');
    if (!this.channels.has(festivalId)) {
      this.channels.set(festivalId, { heartbeats: new Map(), recent: [], seq: 1, epoch: crypto.randomUUID() });
    }
    return this.channels.get(festivalId);
  }

  touchGuestPresence(guestId, festivalId) {
    if (!guestId) return;
    const { heartbeats } = this._channel(festivalId);
    heartbeats.set(guestId, Date.now());
    this._pruneHeartbeats(heartbeats);
  }

  _pruneHeartbeats(heartbeats) {
    const cutoff = Date.now() - 45000;
    for (const [guestId, ts] of heartbeats) {
      if (ts < cutoff) heartbeats.delete(guestId);
    }
  }

  getOnlineViewerCount(festivalId) {
    const { heartbeats } = this._channel(festivalId);
    this._pruneHeartbeats(heartbeats);
    const guests = new Set(heartbeats.keys());
    let sockets = 0;
    for (const clients of [this.wsClients, this.sseClients]) {
      for (const client of clients.values()) {
        if (client.festivalId !== festivalId) continue;
        sockets++;
        if (client.guestId) guests.add(client.guestId);
      }
    }
    return Math.max(guests.size, sockets);
  }

  attachUpgradeHandler(httpServer) {
    httpServer.on('upgrade', async (req, socket, head) => {
      const key = req.headers['sec-websocket-key'];
      const urlObj = new URL(req.url, 'http://localhost');
      const origin = req.headers.origin;
      const expectedProtocol = req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http');
      let sameOrigin = false;
      try {
        const parsedOrigin = new URL(origin);
        sameOrigin = parsedOrigin.host.toLowerCase() === String(req.headers.host || '').toLowerCase() && parsedOrigin.protocol === `${expectedProtocol}:`;
      } catch (_) {}
      const guestId = unsignValue(parseCookies(req.headers.cookie).lk_guest_id);
      const prefixedWsPath = config.appBasePath ? `${config.appBasePath}/ws` : null;
      const validHandshake = req.method === 'GET' && (urlObj.pathname === '/ws' || urlObj.pathname === prefixedWsPath) &&
        String(req.headers.upgrade || '').toLowerCase() === 'websocket' &&
        String(req.headers.connection || '').toLowerCase().split(/,\s*/).includes('upgrade') &&
        req.headers['sec-websocket-version'] === '13' && /^[A-Za-z0-9+/]{22}==$/.test(key || '') &&
        sameOrigin && /^gst_[a-zA-Z0-9_-]{12,48}$/.test(guestId || '');
      if (!validHandshake) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      const generation = this.generation;
      let context;
      try {
        context = await eventContext.resolveActiveContext(req, urlObj.searchParams);
      } catch (_) {
        return socket.end('HTTP/1.1 409 Conflict\r\nConnection: close\r\n\r\n');
      }
      const { festivalId } = context;
      if (generation !== this.generation) {
        return socket.end('HTTP/1.1 409 Conflict\r\nConnection: close\r\n\r\n');
      }
      if (socket.destroyed) return;
      const acceptKey = crypto
        .createHash('sha1')
        .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11', 'binary')
        .digest('base64');

      const headers = [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${acceptKey}`,
        '\r\n',
      ];
      socket.write(headers.join('\r\n'));

      const clientId = `ws_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

      this.wsClients.set(clientId, { socket, guestId, festivalId });
      this.touchGuestPresence(guestId, festivalId);

      const handleFrame = (buffer) => {
        if (!this.wsClients.has(clientId)) return;
        try {
          const msg = this._decodeWsFrame(buffer);
          if (msg === null) return;
          if (msg.type === 'invalid') return socket.destroy();
          if (msg.type === 'close') {
            socket.end();
            return;
          }
          if (msg.type === 'ping') {
            this._sendWsPong(socket);
            return;
          }
          if (msg.payload) {
            const parsed = JSON.parse(msg.payload);
            if (parsed.type === 'ping' || parsed.event === 'ping') {
              this.touchGuestPresence(guestId, festivalId);
              this._sendWsFrame(socket, JSON.stringify({ event: 'pong', ts: Date.now(), festivalId, seq: this._channel(festivalId).seq }));
            }
          }
        } catch (_) {}
      };
      socket.on('data', handleFrame);
      if (head.length) handleFrame(head);

      const cleanup = () => {
        if (this.wsClients.has(clientId)) {
          this.wsClients.delete(clientId);
          void this.broadcastStats(festivalId).catch(() => {});
        }
      };
      socket.on('close', cleanup);
      socket.on('error', cleanup);
      socket.on('end', cleanup);
      await this.broadcastStats(festivalId).catch(() => socket.destroy());
    });
  }

  async handleSseStream(req, res, guestId, festivalId) {
    const generation = this.generation;
    const active = await eventContext.resolveActiveContext(req);
    if (generation !== this.generation || active.festivalId !== festivalId) {
      res.writeHead(409, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ code: 'EVENT_MODULE_INACTIVE' }));
    }
    if (res.destroyed) return;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const clientId = `sse_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    this.touchGuestPresence(guestId, festivalId);
    const keepAlive = setInterval(() => {
      try {
        res.write(`: heartbeat ${Date.now()}\n\n`);
      } catch (_) {
        clearInterval(keepAlive);
      }
    }, 15000);

    this.sseClients.set(clientId, { res, guestId, festivalId, keepAlive });
    const cleanup = () => {
      clearInterval(keepAlive);
      if (this.sseClients.delete(clientId)) void this.broadcastStats(festivalId).catch(() => {});
    };
    req.on('close', cleanup);
    res.on('close', cleanup);
    await this.broadcastStats(festivalId).catch(() => res.end());
  }

  getEventsSince(sinceSeq = 0, festivalId) {
    const { seq, epoch, recent } = this._channel(festivalId);
    const since = Number(sinceSeq) || 0;
    return { festivalId, currentSeq: seq, epoch, events: recent.filter(e => e.seq > since) };
  }

  async buildStatsPayload(festivalId, isAdmin = false) {
    const dbStats = eventContext.isChristmas(festivalId)
      ? await require('./christmasStats').christmasStats(festivalId, isAdmin)
      : await rotationService.getFestivalStats(festivalId, isAdmin);
    return {
      ...dbStats,
      onlineViewers: Math.max(1, this.getOnlineViewerCount(festivalId)),
      timestamp: new Date().toISOString(),
    };
  }

  emit(eventName, data, festivalId) {
    const globalSwitch = eventName === 'platform:active-event:updated';
    const envelope = { event: eventName, data, timestamp: new Date().toISOString() };
    if (globalSwitch) {
      this.generation++;
      this.channels.clear();
    } else {
      const channel = this._channel(festivalId);
      Object.assign(envelope, { festivalId, seq: ++channel.seq, epoch: channel.epoch });
      if (eventName !== 'festival:stats') {
        if (eventContext.isChristmas(festivalId) && eventName === 'festival:release:moderated') {
          channel.recent = channel.recent.filter(item => item.data.releaseId !== data.releaseId);
        }
        channel.recent.push(envelope);
        if (channel.recent.length > 120) channel.recent.shift();
      }
    }

    const jsonStr = JSON.stringify(envelope);
    for (const [id, client] of this.wsClients) {
      if (!globalSwitch && client.festivalId !== festivalId) continue;
      try {
        this._sendWsFrame(client.socket, jsonStr);
        if (globalSwitch) {
          this.wsClients.delete(id);
          client.socket.end();
        }
      } catch (_) {
        client.socket.destroy?.();
        this.wsClients.delete(id);
      }
    }

    for (const [id, client] of this.sseClients) {
      if (!globalSwitch && client.festivalId !== festivalId) continue;
      try {
        client.res.write(`event: ${eventName}\ndata: ${jsonStr}\n\n`);
        if (globalSwitch) {
          clearInterval(client.keepAlive);
          this.sseClients.delete(id);
          client.res.end();
        }
      } catch (_) {
        clearInterval(client.keepAlive);
        this.sseClients.delete(id);
        client.res.destroy?.();
      }
    }
    return envelope;
  }

  async broadcastStats(festivalId) {
    const generation = this.generation;
    const stats = await this.buildStatsPayload(festivalId);
    if (generation === this.generation) return this.emit('festival:stats', stats, festivalId);
  }

  _sendWsFrame(socket, text) {
    const payload = Buffer.from(text, 'utf8');
    const len = payload.length;
    let header;
    if (len < 126) {
      header = Buffer.alloc(2);
      header[0] = 0x81; // FIN + text frame
      header[1] = len;
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x81;
      header[1] = 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x81;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    socket.write(Buffer.concat([header, payload]));
  }

  _sendWsPong(socket) {
    const frame = Buffer.from([0x8a, 0x00]);
    socket.write(frame);
  }

  _decodeWsFrame(buf) {
    if (buf.length < 2) return null;
    const opcode = buf[0] & 0x0f;
    if (opcode === 0x08) return { type: 'close' };
    if (opcode === 0x09) return { type: 'ping' };
    const isMasked = Boolean(buf[1] & 0x80);
    if (!isMasked) return { type: 'invalid' };
    let payloadLen = buf[1] & 0x7f;
    let offset = 2;
    if (payloadLen === 126) {
      if (buf.length < 4) return null;
      payloadLen = buf.readUInt16BE(2);
      offset = 4;
    } else if (payloadLen === 127) {
      if (buf.length < 10) return null;
      payloadLen = Number(buf.readBigUInt64BE(2));
      offset = 10;
    }
    if (payloadLen > 1024) return { type: 'invalid' };
    let mask = null;
    if (isMasked) {
      if (buf.length < offset + 4) return null;
      mask = buf.slice(offset, offset + 4);
      offset += 4;
    }
    if (buf.length < offset + payloadLen) return null;
    const data = Buffer.alloc(payloadLen);
    for (let i = 0; i < payloadLen; i++) {
      data[i] = isMasked ? buf[offset + i] ^ mask[i % 4] : buf[offset + i];
    }
    return { type: 'text', payload: data.toString('utf8') };
  }
}

const socketService = new SocketService();

module.exports = { socketService, SocketService };
