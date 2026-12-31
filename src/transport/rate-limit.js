// Small Hours - A small fixed-window rate limiter for HTTP routes.
// In memory, per client address; enough to stop a flood or a key-guessing loop.

export function clientIp(req) {
  const raw = req.ip || req.headers?.['x-forwarded-for']?.toString().split(',')[0]?.trim() || req.socket?.remoteAddress || 'unknown';
  return String(raw).replace(/^::ffff:/, '');
}

/**
 * A pause between two actions from one address. `waiting(ip)` tells whether the address must
 * still wait, `start(ip)` begins its pause. When the list is full, pauses that are over go
 * first and then the oldest ones, so many new addresses never lift the pause for everyone.
 */
export function cooldown({ intervalMs, maxEntries = 1000, now = Date.now }) {
  const startedAt = new Map(); // ip -> time, oldest first
  const over = (at, t) => t - at >= intervalMs;
  return {
    waiting(ip) {
      return startedAt.has(ip) && !over(startedAt.get(ip), now());
    },
    start(ip) {
      const t = now();
      startedAt.delete(ip);   // so it goes to the end of the list
      for (const [key, at] of startedAt) {
        if (startedAt.size < maxEntries && !over(at, t)) break;
        startedAt.delete(key);
      }
      startedAt.set(ip, t);
    },
  };
}

/**
 * Express middleware: at most `max` requests per `windowMs` from one address.
 * Answers 429 with Retry-After once the window is full. When the list is full, windows that
 * are over go first and then the oldest ones, so a flood never resets the count for everyone.
 */
export function rateLimit({ windowMs = 60 * 1000, max = 60, message = 'Too many requests. Try again in a moment.', now = Date.now } = {}) {
  const maxEntries = 5000;
  const hits = new Map(); // ip -> { count, resetAt }, oldest first
  return function rateLimiter(req, res, next) {
    const t = now();
    const ip = clientIp(req);
    let entry = hits.get(ip);
    if (!entry || t >= entry.resetAt) {
      hits.delete(ip);   // so it goes to the end of the list
      for (const [key, value] of hits) {
        if (hits.size < maxEntries && t < value.resetAt) break;
        hits.delete(key);
      }
      entry = { count: 0, resetAt: t + windowMs };
      hits.set(ip, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - t) / 1000))));
      return res.status(429).json({ error: message });
    }
    next();
  };
}
