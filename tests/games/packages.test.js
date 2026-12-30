// A real game, packed, served by a small stand-in for GitHub's releases, and installed.
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import express from 'express';
import { setSessionCookie } from '../../src/auth/oidc.js';
import { createGame, getView } from '../../src/engine/engine.js';
import { setGameStore } from '../../src/games/loader.js';
import { STOPPED } from '../../src/games/installed.js';
import { contentOf, openPackage, packageName, packGame, releaseTag, sha256 } from '../../src/games/package-file.js';

vi.setConfig({ testTimeout: 60_000 });   // every install loads the game in a worker first
const ID = 'card-sjuan';
let root, bundledDir, workDir, registry, packages, server, releases;
let store;                      // data/games of the server under test
const served = new Map();       // path -> bytes
const asked = [];
const index = { format: 1, channel: 'main', games: {} };
const publishIndex = () => served.set('/games-index/main.json', Buffer.from(JSON.stringify(index)));

/** Release the game as it is in the repo, with changes. */
async function release(version, { change = {}, info = {}, damage } = {}) {
  const dir = join(workDir, ID);
  await rm(workDir, { recursive: true, force: true });
  await cp(join(process.cwd(), 'games', ID), dir, { recursive: true });
  await cp(join(process.cwd(), 'games', '_sdk'), join(workDir, '_sdk'), { recursive: true });
  const base = JSON.parse(await readFile(join(dir, 'game.json'), 'utf8'));
  await writeFile(join(dir, 'game.json'), JSON.stringify({ ...base, version, ...info }));
  for (const [name, edit] of Object.entries(change)) await writeFile(join(dir, name), edit(await readFile(join(dir, name), 'utf8')));
  const { data, pack } = await packGame(dir);
  (index.games[ID] ||= { versions: {} }).versions[version] = { folder: ID, sha256: sha256(data), size: data.length, sdk: pack.sdk, platform: pack.platform };
  index.games[ID].latest = version;
  served.set(`/${releaseTag(ID, version)}/${packageName(ID, version)}`, damage ? damage(data) : data);
  publishIndex();
}
const relabel = label => ({ 'index.js': text => text.replace(/label: '[^']*'/, `label: '${label}'`) });
const make = options => packages.createGamePackages({ dir: store, channel: 'main', auto: false, releases, ...options });
const restart = () => registry.reloadGames(bundledDir, { packagesDir: store });
const state = async () => JSON.parse(await readFile(join(store, 'state.json'), 'utf8')).games[ID];
const live = () => registry.getGame(ID);
const about = async (gp, id = ID) => (await gp.list({ refresh: true })).games.find(g => g.id === id);

/** The game as it comes with the server: always 1.0.0 here, whatever version it has in the repo by now. */
async function bundle() {
  await cp(join(process.cwd(), 'games', ID), join(bundledDir, ID), { recursive: true });
  const info = join(bundledDir, ID, 'game.json');
  await writeFile(info, JSON.stringify({ ...JSON.parse(await readFile(info, 'utf8')), version: '1.0.0' }));
}

beforeAll(async () => {
  await mkdir(join(process.cwd(), 'tmp'), { recursive: true });
  root = await mkdtemp(join(process.cwd(), 'tmp', 'sh-packages-'));
  bundledDir = join(root, 'bundled');
  workDir = join(root, 'work');
  await mkdir(join(root, 'copies'));
  setGameStore(join(root, 'copies'));
  for (const name of ['card-hilow', '_sdk']) await cp(join(process.cwd(), 'games', name), join(bundledDir, name), { recursive: true });
  await bundle();
  process.env.GAMES_DIR = bundledDir;
  registry = await import('../../src/games/registry.js');
  packages = await import('../../src/games/packages.js');
  server = http.createServer((req, res) => {
    asked.push(req.url);
    const data = served.get(req.url);
    res.writeHead(data ? 200 : 404).end(data);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  releases = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => {
  delete process.env.GAMES_DIR;
  setGameStore(null);
  await new Promise(resolve => server.close(resolve));
  await rm(root, { recursive: true, force: true });
});
beforeEach(async () => {
  store = await mkdtemp(join(root, 'data-'));
  served.clear();
  index.games = {};
  asked.length = 0;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await restart();
});
afterEach(() => vi.restoreAllMocks());

describe('a package', () => {
  it('has the same bytes every time, without tests, and with the SDK only when the game imports it', async () => {
    const one = await packGame(join(process.cwd(), 'games', ID)), two = await packGame(join(process.cwd(), 'games', ID));
    expect(one.data.equals(two.data)).toBe(true);
    const paths = Object.keys(one.pack.files);
    expect(paths).toContain(`${ID}/index.js`);
    expect(paths).toContain('_sdk/index.js');
    expect(paths.some(p => p.endsWith('.test.js'))).toBe(false);
    const freeze = await packGame(join(process.cwd(), 'games', 'arcade-freeze'));
    expect(Object.keys(freeze.pack.files).some(p => p.startsWith('_sdk/'))).toBe(false);
    expect(openPackage(one.data, one.pack).content).toBe(contentOf(one.pack.files));
  });

  it('is refused with anything odd in it', async () => {
    const { data, pack } = await packGame(join(process.cwd(), 'games', ID));
    const x = Buffer.from('x').toString('base64');
    const open = change => () => openPackage(gzipSync(JSON.stringify({ ...pack, ...change })), pack);
    for (const path of ['../x.js', `${ID}/../../x.js`, '/etc/x', `${ID}/a\\b.js`, `${ID}//x.js`, `${ID}/./x.js`, 'other/x.js', 'x.js', `${ID}/.env`, `${ID}/node_modules/a.js`, 'C:/x.js', `${ID}/a\0.js`, `${ID}/`]) {
      expect(open({ files: { ...pack.files, [path]: x } }), path).toThrow(/unsafe name|outside/);
    }
    expect(open({ files: { ...pack.files, [`${ID}/x.js`]: 'no base64!' } })).toThrow('damaged file');
    expect(open({ files: { ...pack.files, [`${ID}/x.js`]: 7 } })).toThrow('damaged file');
    expect(open({ files: { [`${ID}/game.json`]: pack.files[`${ID}/game.json`] } })).toThrow('no index.js');
    expect(open({ folder: '../up' })).toThrow('unsafe folder');
    expect(open({ format: 2 })).toThrow('format');
    expect(() => openPackage(data, { id: ID, version: '9.9.9' })).toThrow('not card-sjuan 9.9.9');
    expect(() => openPackage(Buffer.from('nonsense'), pack)).toThrow('cannot be read');
    expect(() => openPackage(Buffer.alloc(9 * 1024 * 1024), pack)).toThrow('too big');
    expect(() => openPackage(gzipSync(Buffer.alloc(33 * 1024 * 1024)), pack)).toThrow('too big unpacked');
    expect(JSON.parse(gunzipSync(data)).id).toBe(ID);
  });
});

describe('installing', () => {
  it('makes no request until it is asked to', async () => {
    make().start();
    expect(asked).toEqual([]);
  });

  it('puts new versions live, leaves a running game alone, and goes back', async () => {
    const gp = make();
    await release('1.1.0', { change: relabel('Sjuan eleven') });
    expect(await about(gp)).toMatchObject({ active: '1.0.0', bundled: '1.0.0', newer: '1.1.0', installed: [], pinned: null });

    expect(await gp.install(ID, '1.1.0')).toEqual({ ok: true, id: ID, version: '1.1.0', changed: true });
    expect(live()).toMatchObject({ label: 'Sjuan eleven', version: '1.1.0' });
    const running = createGame(live(), { players: ['a', 'b', 'c'], config: {} });

    await release('1.2.0', { change: relabel('Sjuan twelve') });
    expect(await gp.install(ID, '1.2.0')).toMatchObject({ ok: true });
    expect(live().label).toBe('Sjuan twelve');
    expect(running.definition.label).toBe('Sjuan eleven');
    expect(getView(running, 'a')).toBeTruthy();

    asked.length = 0;
    expect(await gp.pin(ID, '1.1.0')).toMatchObject({ ok: true, version: '1.1.0' });
    expect(asked).toEqual([]);   // it still had it
    expect(live().label).toBe('Sjuan eleven');
    expect(await about(gp)).toMatchObject({ active: '1.1.0', pinned: '1.1.0', newer: '1.2.0', installed: ['1.2.0', '1.1.0'] });

    await restart();
    expect(live().version).toBe('1.1.0');
    expect(await gp.unpin(ID)).toMatchObject({ ok: true, version: '1.2.0' });
    expect((await state()).pinned).toBeUndefined();
    await restart();
    expect(live().version).toBe('1.2.0');
    expect(live().sourceDir).toBe(join(store, ID, '1.2.0', ID));
  });

  it('refuses a download that does not match its checksum, and one that is missing', async () => {
    const gp = make(), before = live();
    await release('1.1.0', { damage: data => { const bad = Buffer.from(data); bad[bad.length - 9] ^= 1; return bad; } });
    await expect(gp.install(ID, '1.1.0')).rejects.toThrow('does not match its checksum');
    served.delete(`/${releaseTag(ID, '1.1.0')}/${packageName(ID, '1.1.0')}`);
    await expect(gp.install(ID, '1.1.0')).rejects.toThrow('not found on GitHub');
    await expect(gp.install(ID, '1.3.0')).rejects.toThrow('is not released');
    expect(live()).toBe(before);
    expect(await readdir(store)).toEqual([]);
  });

  it('accepts only a game and a version', async () => {
    const gp = make();
    await release('1.1.0');
    asked.length = 0;
    for (const id of ['../x', 'https://example.com/x', '', '__proto__', 'Card']) await expect(gp.install(id, '1.1.0')).rejects.toThrow('Unknown game');
    for (const v of ['../1.1.0', 'latest', '', '1.1.0/..']) await expect(gp.install(ID, v)).rejects.toThrow('Not a version');
    await expect(gp.pin(ID, '1.1.0')).rejects.toThrow('is not installed');
    expect(asked).toEqual([]);
  });

  it('keeps the running version when the new one is broken, and says why', async () => {
    const gp = make({ auto: true }), before = live();
    await release('1.1.0', { change: { 'rules.js': () => 'export const broken = ;' } });
    expect(await gp.install(ID, '1.1.0')).toMatchObject({ ok: false, error: expect.any(String) });
    expect(live()).toBe(before);
    expect(existsSync(join(store, ID, '1.1.0'))).toBe(false);
    expect(await about(gp)).toMatchObject({ newer: null, problems: [{ version: '1.1.0', error: expect.any(String) }] });
    asked.length = 0;
    expect(await gp.installNew()).toEqual([]);   // not again and again
    expect(asked).toEqual(['/games-index/main.json']);
  });

  it('does not download a version for another server', async () => {
    const gp = make({ auto: true });
    await release('1.1.0', { change: relabel('fits') });
    await release('1.2.0', { info: { platform: '>=999.0.0' } });
    await expect(gp.install(ID, '1.2.0')).rejects.toThrow('needs server >=999.0.0');
    expect(await about(gp)).toMatchObject({ newer: '1.1.0', available: [{ version: '1.2.0', misfit: expect.any(String) }, { version: '1.1.0', misfit: null }] });
    expect(await gp.installNew()).toMatchObject([{ ok: true, version: '1.1.0' }]);
  });

  it('adds a game the server did not come with', async () => {
    await rm(join(bundledDir, ID), { recursive: true });
    try {
      // Its id may not be in the catalog of this process any more, so start without it.
      await restart();
      expect(live()).toBeUndefined();
      await release('1.1.0');
      expect(await make().install(ID, '1.1.0')).toMatchObject({ ok: true });
      await restart();
      expect(live()).toMatchObject({ version: '1.1.0' });
    } finally {
      await bundle();
    }
  });

  it('installs by itself, but not over a pin, and tries again after a guard said no', async () => {
    const gp = make({ auto: true });
    await release('1.1.0');
    const off = registry.addSwapGuard(() => 'not now');
    expect(await gp.installNew()).toMatchObject([{ ok: false, busy: true, error: 'not now' }]);
    expect(live().version).toBe('1.0.0');
    off();
    asked.length = 0;
    expect(await gp.installNew()).toMatchObject([{ ok: true, version: '1.1.0' }]);
    expect(asked).toEqual(['/games-index/main.json']);   // the file was kept
    expect(await gp.installNew()).toEqual([]);

    await gp.pin(ID, '1.0.0');
    await release('1.2.0');
    expect(await gp.installNew()).toEqual([]);
    expect(live().version).toBe('1.0.0');
  });

  it('keeps the active version, the pinned one and two older ones', async () => {
    let t = Date.parse('2026-01-01');
    const gp = make({ now: () => (t += 1000) });
    for (const v of ['1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.5.0']) {
      await release(v, { change: relabel(v) });
      await gp.install(ID, v);
    }
    expect((await about(gp)).installed).toEqual(['1.5.0', '1.4.0', '1.3.0']);
    expect((await readdir(join(store, ID))).sort()).toEqual(['1.3.0', '1.4.0', '1.5.0']);
    await gp.pin(ID, '1.3.0');
    await restart();                          // 1.3.0 is now served from its own folder
    await gp.install(ID, '1.5.0');
    for (const v of ['1.6.0', '1.7.0', '1.8.0']) {
      await release(v, { change: relabel(v) });
      await gp.install(ID, v);
    }
    expect((await about(gp)).installed).toEqual(['1.8.0', '1.7.0', '1.6.0', '1.3.0']);
  });

  it('works off two clicks at once one after the other', async () => {
    const gp = make();
    await release('1.1.0', { change: relabel('one') });
    await release('1.2.0', { change: relabel('two') });
    const both = await Promise.all([gp.install(ID, '1.1.0'), gp.install(ID, '1.2.0')]);
    expect(both.every(r => r.ok)).toBe(true);
    expect(Object.keys((await state()).versions).sort()).toEqual(['1.1.0', '1.2.0']);
    expect(live().version).toBe('1.2.0');
  });
});

describe('after a restart', () => {
  it('skips a version that stopped the server, until somebody tries it again', async () => {
    await release('1.1.0');
    const seen = [];
    const gp = make({ swap: async dir => { seen.push(await state()); throw new Error(`gone with ${dir}`); } });
    await expect(gp.install(ID, '1.1.0')).rejects.toThrow('gone with');
    expect(seen[0].versions['1.1.0'].activating).toBe(true);
    await restart();
    expect(live().version).toBe('1.0.0');
    const next = make({ auto: true });
    expect((await about(next)).problems).toEqual([{ version: '1.1.0', error: STOPPED }]);
    expect(await next.installNew()).toEqual([]);
    expect(await next.install(ID, '1.1.0')).toMatchObject({ ok: true });
    expect((await about(next)).problems).toEqual([]);
  });

  it('runs the next lower version when one does not load, and keeps the reason', async () => {
    const gp = make();
    for (const v of ['1.1.0', '1.2.0']) { await release(v, { change: relabel(v) }); await gp.install(ID, v); }
    await writeFile(join(store, ID, '1.2.0', ID, 'rules.js'), 'export const = 1;');
    await restart();
    expect(live().version).toBe('1.1.0');
    expect(await about(gp)).toMatchObject({ active: '1.1.0', problems: [{ version: '1.2.0', error: expect.any(String) }] });
    await rm(join(store, ID, '1.1.0'), { recursive: true });
    await restart();
    expect(live().version).toBe('1.0.0');
  });

  it('prefers a newer copy that came with the server, except over a pin', async () => {
    const gp = make();
    await release('1.1.0');
    await gp.install(ID, '1.1.0');
    const info = join(bundledDir, ID, 'game.json'), was = await readFile(info, 'utf8');
    try {
      await writeFile(info, was.replace('1.0.0', '1.5.0'));
      await restart();
      expect(live()).toMatchObject({ version: '1.5.0' });
      await gp.pin(ID, '1.5.0');          // the server's own copy, kept for later images
      await writeFile(info, was.replace('1.0.0', '1.6.0'));
      await restart();
      expect(live()).toMatchObject({ version: '1.5.0' });
      expect(await gp.unpin(ID)).toMatchObject({ ok: true, version: '1.6.0' });
    } finally {
      await writeFile(info, was);
    }
  });

  it('uses its own games when state.json cannot be read, and does not overwrite it', async () => {
    await writeFile(join(store, 'state.json'), '{ half');
    await restart();
    expect(live().version).toBe('1.0.0');
    await release('1.1.0');
    await expect(make().install(ID, '1.1.0')).rejects.toThrow();
    expect(await readFile(join(store, 'state.json'), 'utf8')).toBe('{ half');
  });
});

describe('settings and routes', () => {
  it('installs by itself on dev only, unless told otherwise', () => {
    const { autoInstall } = packages;
    expect(autoInstall({})).toBe(false);
    expect(autoInstall({ BUILD_CHANNEL: 'dev' })).toBe(true);
    expect(autoInstall({ BUILD_CHANNEL: 'dev', GAMES_AUTO_INSTALL: '0' })).toBe(false);
    expect(autoInstall({ GAMES_AUTO_INSTALL: '1' })).toBe(true);
  });

  it('answers admins only', async () => {
    const { setupAdminRoutes } = await import('../../src/transport/admin-routes.js');
    const saved = process.env.ADMIN_SESSION_SECRET;
    process.env.ADMIN_SESSION_SECRET = 'test-secret-test-secret-test-secret';
    const app = express();
    setupAdminRoutes(app, undefined, { gamePackages: make() });
    const web = http.createServer(app);
    await new Promise(resolve => web.listen(0, '127.0.0.1', resolve));
    try {
      await release('1.1.0');
      const set = [];
      setSessionCookie({ headers: {} }, { append: (_k, v) => set.push(v) }, { sub: 'ada', email: 'ada@example.com' });
      const call = (method, path, body, headers = { Cookie: set[0].split(';')[0] }) => fetch(`http://127.0.0.1:${web.address().port}/admin/api/game-versions${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
      for (const [method, path] of [['GET', ''], ['POST', `/${ID}/install`], ['PUT', `/${ID}/pin`], ['DELETE', `/${ID}/pin`]]) {
        expect((await call(method, path, null, { Authorization: 'Bearer sh_live_x' })).status).toBe(401);
      }
      expect((await (await call('GET', '')).json()).games.map(g => g.id)).toContain(ID);
      expect((await call('POST', `/${ID}/install`, { version: 'x', url: releases })).status).toBe(400);
      expect(await (await call('POST', `/${ID}/install`, { version: '1.1.0' })).json()).toMatchObject({ ok: true });
      expect(await (await call('PUT', `/${ID}/pin`, { version: '1.0.0' })).json()).toMatchObject({ ok: true });
      expect(live().version).toBe('1.0.0');
      expect(await (await call('DELETE', `/${ID}/pin`)).json()).toMatchObject({ ok: true, version: '1.1.0' });
      const off = registry.addSwapGuard(() => 'not now');
      expect((await call('PUT', `/${ID}/pin`, { version: '1.0.0' })).status).toBe(409);
      off();
    } finally {
      await new Promise(resolve => web.close(resolve));
      if (saved === undefined) delete process.env.ADMIN_SESSION_SECRET; else process.env.ADMIN_SESSION_SECRET = saved;
    }
  });
});

describe('the server images', () => {
  // npm run dev watches the game folders and leaves released versions alone, so nothing would ever install.
  it.each(['Dockerfile', 'Dockerfile.dev'])('%s does not start in live editing', file => {
    const start = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8').match(/^CMD .*$/m)[0];
    expect(start).toBe('CMD ["node", "src/server.js"]');
  });
});
