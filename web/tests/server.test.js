import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { SHARED } from '../shared.js';
import { swedishHome, swedishTest } from '../swedish.js';

const english = readFileSync('web/public/index.html', 'utf8');
const testPage = readFileSync('web/public/test.html', 'utf8');
const PAGES = {
  '/': english,
  '/sv': swedishHome(english),
  '/privacy': readFileSync('web/public/privacy.html', 'utf8'),
  '/site/test': testPage,
  '/site/sv/test': swedishTest(testPage),
};
// Addresses on the pages that belong to the game server, on the same domain.
const GAME = /^\/(tv|manifest\.webmanifest|download\/smallhours-tv\.(apk|json)|api\/(games|pots|pots-terms))$/;
const links = html => [...new Set([...html.matchAll(/(?:src|href)="(\/[^"#?]*)|fetch\('(\/[^']+)'/g)].map(m => m[1] || m[2]))];

/** web/server.js on its own, as in its image: no game server beside it. */
async function start(env = {}) {
  const child = spawn(process.execPath, ['web/server.js'], { env: { ...process.env, PORT: '0', GIT_SHA: 'abcdef1234567', ...env } });
  const base = await new Promise((resolve, reject) => {
    child.stdout.on('data', d => { const m = String(d).match(/port (\d+)/); if (m) resolve(`http://127.0.0.1:${m[1]}`); });
    child.stderr.on('data', d => reject(new Error(String(d))));
  });
  return { base, stop: () => child.kill() };
}

describe('the website on its own', () => {
  let web, get;
  beforeAll(async () => {
    web = await start({ BUILD_CHANNEL: '' });
    get = (path, options) => fetch(web.base + path, options);
  });
  afterAll(() => web?.stop());

  it('serves its pages, which browsers ask for again each time', async () => {
    for (const [path, html] of Object.entries(PAGES)) {
      const res = await get(path);
      expect(res.status, path).toBe(200);
      expect(res.headers.get('cache-control'), path).toBe('no-cache');
      expect(await res.text(), path).toBe(html);
    }
    expect((await get('/privacy/')).status).toBe(200);
    expect((await get('/site/test/')).status).toBe(200);
    expect((await get('/site/sv/test/')).status).toBe(200);
    expect(PAGES['/privacy']).toContain('<h1>Privacy policy</h1>');
    expect(PAGES['/privacy']).toContain('Smallhours TV app');
  });

  it('has every file its pages name, except what comes from the game server', async () => {
    const own = [...new Set(Object.values(PAGES).flatMap(links))].filter(p => !GAME.test(p));
    expect(own.filter(p => p.startsWith('/site/')).length).toBeGreaterThan(20);
    for (const path of own) expect((await get(path)).status, path).toBe(200);
    for (const lang of ['en', 'sv']) expect((await get(`/site/images/share-${lang}.jpg`)).headers.get('content-type')).toBe('image/jpeg');
  });

  it('leaves rooms and everything else to the game server', async () => {
    for (const path of ['/tv', '/host/ABCD', '/player/ABCD', '/api/games', '/js/games.js', '/site/js/host.js', '/site/shared.js']) {
      expect((await get(path)).status, path).toBe(404);
    }
  });

  it('says which version runs, and has no rooms, so the updater never waits for players', async () => {
    const { version } = JSON.parse(readFileSync('web/package.json', 'utf8'));
    const health = await (await get('/health')).json();
    expect(health).toMatchObject({ status: 'ok', version, commit: 'abcdef1234567' });
    expect(health).not.toHaveProperty('rooms');
    expect(await (await get('/site/version.json')).json()).toMatchObject({ version, shortCommit: 'abcdef1' });
  });

  it('tells search engines what to read: never /tv, which makes a room, and nothing on dev', async () => {
    const robots = await (await get('/robots.txt')).text();
    expect(robots).toContain('Disallow: /tv\n');
    expect(robots).not.toContain('Disallow: /\n');
    expect(robots).toContain('Sitemap: https://smallhours.se/sitemap.xml');
    const map = await get('/sitemap.xml');
    expect(map.headers.get('content-type')).toContain('xml');
    expect(await map.text()).toContain('<loc>https://smallhours.se/sv</loc>');
    const dev = await start({ BUILD_CHANNEL: 'dev' });
    try { expect(await (await fetch(dev.base + '/robots.txt')).text()).toBe('User-agent: *\nDisallow: /\n'); } finally { dev.stop(); }
  });
});

describe('the files shared with the games', () => {
  it('exist, are used, and build a new website when they change', () => {
    const used = Object.values(PAGES).flatMap(links);
    const watched = readFileSync('.github/workflows/web.yml', 'utf8');
    for (const file of SHARED) {
      expect(existsSync('public/' + file), file).toBe(true);
      expect(used, file).toContain('/site/' + file);
      expect(watched.includes(`- public/${file}\n`) || (file.startsWith('characters/portraits/') && watched.includes('- public/characters/portraits/**\n')), file).toBe(true);
    }
  });
});
