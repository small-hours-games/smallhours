// /admin's way to the stats service, over real HTTP.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import http from 'node:http';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import { join } from 'node:path';
import { createApiKey, DEFAULT_SCOPES } from '../../src/auth/api-keys.js';
import { setupApiV1Routes } from '../../src/transport/api-v1.js';
import { setupAdminRoutes } from '../../src/transport/admin-routes.js';
import { safePath, setupStatsRoutes } from '../../src/transport/stats-routes.js';
import { RoomManager } from '../../src/session/manager.js';
import { setSessionCookie } from '../../src/auth/oidc.js';
import { fakeService } from './fake-service.js';

const savedEnv = { ...process.env };
let service, server, manager, cookie, keys;

async function listen(app) {
  server = http.createServer(app).listen(0, '127.0.0.1');
  await once(server, 'listening');
}
/** Raw, because fetch would tidy up a path with ".." before it is sent. */
const ask = (path, { method = 'GET', headers = { cookie } } = {}) => new Promise((resolve, reject) => {
  http.request({ port: server.address().port, host: '127.0.0.1', path, method, headers, agent: false }, res => {
    let body = '';
    res.on('data', d => { body += d; });
    res.on('error', () => resolve({ broken: true }));
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
  }).on('error', reject).end();
});

beforeEach(async () => {
  service = await fakeService();
  Object.assign(process.env, { ADMIN_SESSION_SECRET: 'test-secret-test-secret-test-secret', STATS_URL: service.url + '/', STATS_TOKEN: 'secret-token' });
  const set = [];
  setSessionCookie({ headers: {} }, { append: (_k, v) => set.push(v), setHeader: (_k, v) => set.push(v) }, { sub: 'ada', email: 'ada@example.com' });
  cookie = String(set.flat()[0]).split(';')[0];
  manager = new RoomManager();
  const app = express();
  setupAdminRoutes(app, manager);
  keys = await fs.mkdtemp(join(os.tmpdir(), 'sh-stats-keys-'));
  setupApiV1Routes(app, manager, { keysFile: join(keys, 'keys.json') });
  await listen(app);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  manager.destroy();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await service.stop();
  await fs.rm(keys, { recursive: true });
  process.env = { ...savedEnv };
  vi.restoreAllMocks();
});

describe('the way to the stats service', () => {
  it('needs an admin login', async () => {
    for (const path of ['/admin/api/stats/summary', '/admin/stats-ui/stats.js']) expect((await ask(path, { headers: {} })).status).toBe(401);
    expect(service.asked).toEqual([]);
  });

  it('passes the question on with the token, which never comes back', async () => {
    const res = await ask('/admin/api/stats/games/ab%20c?from=2026-12-01&option.level=hard&q=a?b');
    expect(res.status).toBe(200);
    expect(service.asked).toEqual([{ method: 'GET', url: '/v1/games/ab%20c?from=2026-12-01&option.level=hard&q=a?b', auth: 'Bearer secret-token' }]);
    expect(JSON.stringify(res)).not.toContain('secret-token');
    await ask('/admin/stats-ui/parts/stats.css');
    expect(service.asked[1].url).toBe('/ui/parts/stats.css');
  });

  it('passes status, type and file name through', async () => {
    service.answer = (_req, _body, reply) => { reply(400, { error: 'unknown filter' }); return true; };
    expect(await ask('/admin/api/stats/summary?x=1')).toMatchObject({ status: 400, body: '{"error":"unknown filter"}' });
    service.answer = (_req, _body, reply) => { reply(200, 'a;b\r\n', { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="games.csv"', 'set-cookie': 'x=1' }); return true; };
    const csv = await ask('/admin/api/stats/games?format=csv');
    expect(csv).toMatchObject({ body: 'a;b\r\n', headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="games.csv"' } });
    expect(csv.headers['set-cookie']).toBeUndefined();
  });

  it('cannot leave its folder', async () => {
    for (const path of ['../health', '..%2fhealth', '%2e%2e/health', 'a/../../health', '%252e%252e/health', 'a%5c..%5cb', 'a//b', './a', 'a%00', '%zz']) {
      expect((await ask('/admin/api/stats/' + path)).status, path).toBeGreaterThanOrEqual(400);
      expect(safePath(path), path).toBeNull();
    }
    expect(service.asked).toEqual([]);
    expect(safePath('questions/otdb_abc-1')).toBe('questions/otdb_abc-1');
  });

  it('only reads', async () => {
    for (const method of ['POST', 'PUT', 'DELETE']) expect((await ask('/admin/api/stats/records', { method })).status).toBe(405);
    expect(service.asked).toEqual([]);
  });

  it('answers 502 when statistics are off, away, or refuse the token', async () => {
    process.env.STATS_TOKEN = 'wrong';
    expect(await ask('/admin/api/stats/status')).toMatchObject({ status: 502 });   // a 401 would send the admin to the login page
    await service.stop();
    expect(await ask('/admin/api/stats/status')).toMatchObject({ status: 502, body: '{"error":"The statistics service does not answer"}' });
    delete process.env.STATS_URL;
    expect(await ask('/admin/api/stats/status')).toMatchObject({ status: 502, body: '{"error":"Statistics are off"}' });
  });

  it('does not wait for ever, and does not follow the service elsewhere', async () => {
    const app = express();
    setupStatsRoutes(app, { timeoutMs: 60 });
    server.close();
    await listen(app);
    service.answer = (_req, _body, reply) => { reply(302, '', { location: 'http://example.com/' }); return true; };
    expect((await ask('/admin/api/stats/status')).status).toBe(502);
    service.delay = 5_000;
    expect((await ask('/admin/api/stats/status')).status).toBe(502);
    // Half an answer is not passed off as a whole one.
    service.delay = 0;
    service.answer = (_req, _body, _reply, res) => { res.writeHead(200, { 'content-type': 'text/csv' }); res.write('half'); return true; };
    await expect(ask('/admin/api/stats/games?format=csv').then(r => (r.broken ? Promise.reject(new Error('broken')) : r))).rejects.toThrow();
  });
});

describe('statistics for programs', () => {
  const key = async scopes => ({ authorization: `Bearer ${(await createApiKey({ name: 'Report', scopes }, join(keys, 'keys.json'))).rawKey}` });

  it('need a key that may read them, which no key may by default', async () => {
    expect(DEFAULT_SCOPES).not.toContain('stats:read');
    expect((await ask('/api/v1/stats/summary', { headers: {} })).status).toBe(401);
    const res = await ask('/api/v1/stats/summary', { headers: await key(DEFAULT_SCOPES) });
    expect([res.status, res.body]).toEqual([403, expect.stringContaining('stats:read')]);
    expect(service.asked).toEqual([]);
  });

  it("are the service's own answers, and cannot be changed", async () => {
    const headers = await key(['stats:read']);
    expect((await ask('/api/v1/stats/questions?sort=wrongShare&format=csv', { headers })).status).toBe(200);
    expect(service.asked).toEqual([{ method: 'GET', url: '/v1/questions?sort=wrongShare&format=csv', auth: 'Bearer secret-token' }]);
    expect((await ask('/api/v1/stats/records', { method: 'POST', headers })).status).toBe(405);
    expect((await ask('/api/v1/stats/..%2fui/stats.js', { headers })).status).toBe(400);
    expect(service.asked).toHaveLength(1);
  });
});
