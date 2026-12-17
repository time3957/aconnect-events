/**
 * Sliding-window Rate Limiter per key (Guest ID + IP)
 */
const { isIP } = require('net');

class RateLimiter {
  constructor() {
    this.buckets = new Map();
    this.lastPruneAt = 0;
  }

  check(key, limit, windowMs) {
    const now = Date.now();
    if (now - this.lastPruneAt > 60000) {
      for (const [bucketKey, entries] of this.buckets) {
        while (entries.length && entries[0] <= now - 60000) entries.shift();
        if (!entries.length) this.buckets.delete(bucketKey);
      }
      this.lastPruneAt = now;
    }
    const cutoff = now - windowMs;
    let timestamps = this.buckets.get(key);
    if (!timestamps) {
      timestamps = [];
      this.buckets.set(key, timestamps);
    }
    while (timestamps.length > 0 && timestamps[0] <= cutoff) {
      timestamps.shift();
    }
    if (timestamps.length >= limit) {
      const retryAfterSec = Math.ceil((timestamps[0] + windowMs - now) / 1000);
      return { allowed: false, remaining: 0, retryAfterSec: Math.max(1, retryAfterSec) };
    }
    timestamps.push(now);
    return { allowed: true, remaining: limit - timestamps.length, retryAfterSec: 0 };
  }

  checkRequest(req, scope, guestId, limit, windowMs) {
    const remote = req.socket?.remoteAddress || 'unknown';
    const forwarded = req.headers['x-forwarded-for'];
    const remoteIsLoopback = remote === '::1' || remote === '127.0.0.1' || remote.startsWith('127.') || remote === '::ffff:127.0.0.1';
    const forwardedIp = remoteIsLoopback && typeof forwarded === 'string' ? forwarded.split(',').pop().trim() : '';
    const ip = isIP(forwardedIp) ? forwardedIp : remote;
    const byIp = this.check(`${scope}:ip:${ip}`, Math.max(1000, limit * 100), windowMs);
    if (!byIp.allowed) return byIp;
    return this.check(`${scope}:guest:${guestId}`, limit, windowMs);
  }

  reset() {
    this.buckets.clear();
    this.lastPruneAt = 0;
  }
}

const rateLimiter = new RateLimiter();

module.exports = { rateLimiter, RateLimiter };
