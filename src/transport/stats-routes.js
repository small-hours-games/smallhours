// Small Hours - The way to the stats service for /admin and, with a key, for programs (docs/statistics.md)
// The service is never open to the internet: an admin's browser asks here, and the token stays here.

import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { requireAdminSession } from '../auth/oidc.js';

const TIMEOUT_MS = 10_000;

/** "a/b c" as a safe path below the folder it is put in, or null: no empty part, no "..", no hidden slash. */
export function safePath(raw) {
  const parts = [];
  for (const part of raw.split('/')) {
    let name;
    try { name = decodeURIComponent(part); } catch { return null; }
    if (!name || name === '.' || name === '..' || /[/\\\0]/.test(name)) return null;
    // Still encoded after one round: nothing asks for that, except to get past a check like this one.
    if (/%(2e|2f|5c|00)/i.test(name)) return null;
    parts.push(encodeURIComponent(name));
  }
  return parts.join('/');
}

/** A handler that passes addresses below `from` on to `to` at the service. */
export function passToStats(from, to, { timeoutMs = TIMEOUT_MS } = {}) {
  return async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).set('Allow', 'GET').json({ error: 'Statistics can only be read' });
    // originalUrl: Express has decoded req.params already.
    const [address, ...query] = req.originalUrl.split('?');
    const path = safePath(address.slice(from.length));
    if (!path) return res.status(400).json({ error: 'Not an address of the statistics' });
    const { STATS_URL, STATS_TOKEN = '' } = process.env;
    if (!STATS_URL) return res.status(502).json({ error: 'Statistics are off' });
    try {
      const answer = await fetch(`${STATS_URL.replace(/\/+$/, '')}${to}${path}${query.length ? `?${query.join('?')}` : ''}`, {
        headers: { authorization: `Bearer ${STATS_TOKEN}` },
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      // To the page a 401 means "log in again", and that would not help.
      if (answer.status === 401 || answer.status === 403) {
        await answer.body?.cancel();
        console.error('[stats] the service refused STATS_TOKEN');
        return res.status(502).json({ error: 'The statistics service refused the key of this server' });
      }
      res.status(answer.status);
      for (const name of ['content-type', 'content-disposition']) {
        if (answer.headers.get(name)) res.setHeader(name, answer.headers.get(name));
      }
      res.setHeader('Cache-Control', to === '/ui/' ? 'no-cache' : 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (!answer.body || req.method === 'HEAD') { await answer.body?.cancel(); return res.end(); }
      await pipeline(Readable.fromWeb(answer.body), res);
    } catch (err) {
      if (res.headersSent) return res.destroy();
      console.warn('[stats] the service did not answer:', err.cause?.message || err.message);
      res.status(502).json({ error: 'The statistics service does not answer' });
    }
  };
}

export function setupStatsRoutes(app, options) {
  app.all('/admin/api/stats/*path', requireAdminSession, passToStats('/admin/api/stats/', '/v1/', options));
  app.all('/admin/stats-ui/*path', requireAdminSession, passToStats('/admin/stats-ui/', '/ui/', options));
}
