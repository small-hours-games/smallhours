import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import express from 'express';
import { devLook } from '../../src/dev-look.js';
import { setupRoutes } from '../../src/transport/http.js';
import { siteRouter } from '../../web/site.js';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
let server;
async function page(path) {
  const app = express();
  app.use(siteRouter());
  setupRoutes(app, { rooms: new Map(), stats: () => ({ roomCount: 0, playerCount: 0 }), getRoom: () => undefined });
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`);
  const out = { status: res.status, html: await res.text() };
  await new Promise(resolve => server.close(resolve));
  return out;
}
afterEach(() => vi.unstubAllEnvs());

const PAGES = [['/', 200], ['/sv', 200], ['/privacy', 200], ['/tv', 200], ['/host/ABCD', 200], ['/player/ABCD', 200], ['/nothing-here', 404]];

describe('the test server', () => {
  it.each(PAGES)('says on %s that it is DEV', async (path, status) => {
    vi.stubEnv('BUILD_CHANNEL', 'dev');
    const { html, status: got } = await page(path);
    expect(got).toBe(status);
    expect(html).toContain('<title>DEV · ');
    expect(html).toContain('content="noindex"');
    expect(html.match(/<link rel="icon"/g)).toHaveLength(1);
    expect(html).toMatch(/<div class="sh-dev-(line|stripe)"/);
    if (path !== '/tv') expect(html).toContain('<span class="sh-dev-tag"');
  });

  it.each(PAGES)('production shows nothing of it on %s', async (path, status) => {
    vi.stubEnv('BUILD_CHANNEL', 'main');
    const { html, status: got } = await page(path);
    expect(got).toBe(status);
    expect(html).not.toContain('sh-dev');
    expect(html).not.toContain('DEV ·');
  });

  it('marks the admin pages, in the language of the page', () => {
    for (const file of ['admin', 'dashboard', 'pots']) {
      const html = devLook(read(`public/${file}.html`), { version: '1.2.3' });
      expect(html).toContain('Small Hours Admin<span class="sh-dev-tag"');
      expect(html).toContain('v1.2.3');
    }
    expect(devLook('<html lang="sv"><head></head><body>')).toContain('för test');
  });

  it('is in the image of the website, and builds a new one when it changes', () => {
    expect(read('web/Dockerfile')).toContain('src/dev-look.js');
    expect(read('.github/workflows/web.yml')).toContain('- src/dev-look.js');
  });
});
