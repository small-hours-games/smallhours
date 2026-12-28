import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupRoutes } from '../../src/transport/http.js';
import express from 'express';
import http from 'http';

function fakeManager() {
  return {
    rooms: new Map(),
    stats: () => ({ roomCount: 0, playerCount: 0 }),
    getRoom: () => null,
    createRoom: () => ({ code: 'TEST' }),
  };
}

// The Android TV app loads /tv, which creates a room and opens /host/CODE?tv=1
describe('/tv entry page', () => {
  let server, base;
  beforeAll(async () => {
    const app = express();
    setupRoutes(app, fakeManager());
    server = http.createServer(app).listen(0);
    await new Promise(r => server.on('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => server && server.close());

  it('serves the TV splash that creates a room and opens the host screen', async () => {
    for (const path of ['/tv', '/tv/']) {
      const res = await fetch(base + path);
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain('<title>Smallhours TV</title>');
      expect(html).toContain("fetch('/api/rooms', { method: 'POST' })");
      expect(html).toContain("'/host/' + data.code + '?tv=1'");
    }
  });

  it('serves the privacy page that Google Play links to', async () => {
    for (const path of ['/privacy', '/privacy/']) {
      const html = await (await fetch(base + path)).text();
      expect(html).toContain('<h1>Privacy policy</h1>');
      expect(html).toContain('Smallhours TV app');
    }
  });

  it('leaves other pages alone and returns 404 for missing downloads', async () => {
    expect(await (await fetch(base + '/host/ABCD')).text()).toContain('Smallhours - TV Screen');
    const missingApk = await fetch(base + '/download/does-not-exist.apk');
    expect(missingApk.status).toBe(404);
  });

  it('says so when there is no such page, and sends an address without a room code to the front page', async () => {
    for (const path of ['/tvx', '/no-such-page', '/images/none.png', '/pot/toolong']) {
      const res = await fetch(base + path);
      expect(res.status, path).toBe(404);
      expect(await res.text()).toContain('<title>Page not found – Smallhours</title>');
    }
    for (const path of ['/player', '/host', '/pot']) {
      const res = await fetch(base + path, { redirect: 'manual' });
      expect([res.status, res.headers.get('location')], path).toEqual([302, '/']);
    }
    expect((await fetch(base + '/')).status).toBe(200);
    expect((await fetch(base + '/sv')).status).toBe(200);
  });

  it('tells search engines what to read: never /tv, which makes a room, and nothing on dev', async () => {
    const robots = await (await fetch(base + '/robots.txt')).text();
    expect(robots).toContain('Disallow: /tv\n');
    expect(robots).not.toContain('Disallow: /\n');
    expect(robots).toContain('Sitemap: https://smallhours.se/sitemap.xml');
    const map = await fetch(base + '/sitemap.xml');
    expect(map.headers.get('content-type')).toContain('xml');
    expect(await map.text()).toContain('<loc>https://smallhours.se/sv</loc>');
    process.env.BUILD_CHANNEL = 'dev';
    try { expect(await (await fetch(base + '/robots.txt')).text()).toBe('User-agent: *\nDisallow: /\n'); } finally { delete process.env.BUILD_CHANNEL; }
  });
});
