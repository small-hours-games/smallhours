import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import express from 'express';
import http from 'http';
import { loadGames, publicGames, listGames, getGame, gameBase } from '../../src/games/registry.js';
import { setupRoutes } from '../../src/transport/http.js';
import { renderGamePage } from '../../src/games/client.js';
import { getHostView } from '../../src/transport/host-view.js';
import { BUILD_INFO } from '../../src/version.js';

const manifest = (id, extra = '') => `export default { id: '${id}', label: 'L', min: 1, max: 2, actions: {}, setup() {}, view() {}, endIf() { return null; }, ${extra} };`;

describe('loading game plugins', () => {
  let dir;
  const add = async (folder, source) => {
    await mkdir(join(dir, folder));
    await writeFile(join(dir, folder, 'index.js'), source);
  };
  beforeAll(async () => {
    // Inside the project: the test runner cannot import modules from outside it.
    await mkdir(join(process.cwd(), 'tmp'), { recursive: true });
    dir = await mkdtemp(join(process.cwd(), 'tmp', 'sh-games-'));
    await add('good', manifest('good', "icon: 'x', blurb: 'b'"));
    await add('card-custom', "export default function defineGame(sdk) { return { id: 'card-custom', aliases: ['custom'], label: 'Custom', min: 1, max: 2, icon: '🃏', blurb: 'sdk:' + typeof sdk.cards.createDeck, actions: {}, setup() {}, view() {}, endIf() { return null; } }; }");
    await add('secret', manifest('secret', 'hidden: true'));
    await add('dev-experiment', manifest('dev-experiment', "status: 'dev'"));
    await add('_template', manifest('_template'));
    await add('_sdk', manifest('_sdk'));
    await add('wrong-folder', manifest('other'));
    await add('no-rules', "export default { id: 'no-rules', label: 'L', min: 1, max: 2, actions: {} };");
    await add('throws', "throw new Error('boom');");
    await add('bad-players', manifest('bad-players').replace('min: 1', 'min: 5'));
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('loads valid games (including defineGame(sdk) factories and category-prefixed folders) and leaves out broken ones', async () => {
    const loaded = await loadGames(dir);
    expect([...loaded.keys()].sort()).toEqual(['card-custom', 'dev-experiment', 'good', 'secret']);
    expect(loaded.get('card-custom').category).toBe('card');
    expect(loaded.get('card-custom').blurb).toBe('sdk:function');
  });

  it('survives a missing games folder', async () => {
    expect((await loadGames(join(dir, 'nope'))).size).toBe(0);
  });

  it('never offers a hidden or dev-status game by default', async () => {
    const games = [...(await loadGames(dir)).values()];
    expect(publicGames(games).map(g => g.type).sort()).toEqual(['card-custom', 'good']);
  });
});

describe('the games in this repo', () => {
  it('all load, with playable games in catalog order and legacy aliases resolved', () => {
    expect(publicGames().map(g => g.type)).toEqual([
      'quiz',
      'music-quiz',
      'card-palace',
      'card-gin-rummy',
      'card-sjuan',
      'card-blackjack',
      'card-texas-holdem',
      'tilt-ball',
      'tennis',
      'runner',
      'pingpong',
    ]);
    expect(listGames().map(g => g.id)).toEqual(expect.arrayContaining(['card-hilow', 'card-uno', 'sensor-lab']));
    expect(getGame('shithead')?.id).toBe('card-palace');
    expect(getGame('gin-rummy')?.id).toBe('card-gin-rummy');
    expect(getGame('quiz-trivia')?.id).toBe('quiz');
    expect(getGame('quiz-music')?.id).toBe('music-quiz');
  });

  it('keep a private key from a manifest away from the TV', () => {
    const game = { state: {}, definition: { ...getGame('card-hilow'), view: () => ({ isActive: true, round: 1 }) } };
    expect(getHostView(game, 'p1')).toEqual({ round: 1 });
  });
});

describe('game routes', () => {
  let server, base;
  beforeAll(async () => {
    const app = express();
    setupRoutes(app, { rooms: new Map(), stats: () => ({ roomCount: 0, playerCount: 0 }), getRoom: () => null, createRoom: () => ({ code: 'TEST' }) });
    server = http.createServer(app).listen(0);
    await new Promise(r => server.on('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => server && server.close());

  it('lists only the games people can pick', async () => {
    const { games } = await (await fetch(base + '/api/games')).json();
    expect(games.map(g => g.type)).toEqual([
      'quiz',
      'music-quiz',
      'card-palace',
      'card-gin-rummy',
      'card-sjuan',
      'card-blackjack',
      'card-texas-holdem',
      'tilt-ball',
      'tennis',
      'runner',
      'pingpong',
    ]);
  });

  it('writes the catalog into the phone and TV pages', async () => {
    for (const page of ['/host/ABCD', '/player/ABCD']) {
      const html = await (await fetch(base + page)).text();
      expect(html).toContain('var SH_GAMES = [{"type":"quiz"');
      expect(html).not.toContain('<!-- game-catalog -->');
    }
  });

  it('writes each game into the pages with build cache-busting and no-cache static headers', async () => {
    const v = encodeURIComponent(BUILD_INFO.shortCommit || BUILD_INFO.version || 'dev');
    const phone = await (await fetch(base + '/player/ABCD')).text();
    const tv = await (await fetch(base + '/host/ABCD')).text();
    expect(phone).toContain(`<script src="${gameBase(getGame('card-palace'))}phone.js"></script>`);
    expect(phone).toContain('id="shitheadSection"');
    expect(tv).toContain(`<script src="${gameBase(getGame('card-palace'))}tv.js"></script>`);
    expect(tv).toContain(`<script src="${gameBase(getGame('tennis'))}tv.js"></script>`);
    expect(tv).toContain(`<link rel="stylesheet" href="${gameBase(getGame('tennis'))}style.css">`);
    expect(tv).toContain(`<script src="/js/avatar-3d.js?v=${v}"></script>`);
    expect(tv).toContain(`<link rel="stylesheet" href="/css/host.css?v=${v}">`);
    expect(tv).not.toContain('id="shitheadSection"');
    expect(phone).not.toContain('<!-- game-');
    const resCanonical = await fetch(base + '/games/card-palace/tv.js');
    expect(resCanonical.headers.get('cache-control')).toBe('no-cache');
    expect(await resCanonical.text()).toContain("SH.registerGame('shithead'");
    const resAlias = await fetch(base + '/games/shithead/tv.js');
    expect(await resAlias.text()).toContain("SH.registerGame('shithead'");
    const resShared = await fetch(base + '/js/avatar-3d.js');
    expect(resShared.headers.get('cache-control')).toBe('no-cache');
  });

  it('does not write a hidden game into the pages', async () => {
    const html = await (await fetch(base + '/player/ABCD')).text();
    expect(html).not.toContain('/games/card-uno/');
    expect(html).not.toContain('/games/uno/');
  });

  it('serves a game at the address of its version, and the current files when that one is gone', async () => {
    const release = await fetch(base + gameBase(getGame('card-palace')) + 'tv.js');
    expect(await release.text()).toContain("SH.registerGame('shithead'");
    // A checkout can still be edited under this address.
    expect(release.headers.get('cache-control')).toBe('no-cache');
    const gone = await fetch(base + '/games/shithead/0.9.0-0123456789/tv.js');
    expect(gone.status).toBe(200);
    expect(gone.headers.get('cache-control')).toBe('no-cache');
    expect((await fetch(base + gameBase(getGame('card-palace')) + '../rules.js')).status).toBe(404);
  });

  it('does not serve the rules of a game', async () => {
    const res = await fetch(base + '/games/card-palace/rules.js');
    expect(await res.text()).not.toContain('swapCard');
  });
});

describe('client/tv-lib', () => {
  it('is loaded by the TV before tv.js, and never by a phone', () => {
    const tv = renderGamePage('<!-- game-scripts -->', 'tv'), phone = renderGamePage('<!-- game-scripts -->', 'phone');
    const at = file => tv.indexOf(gameBase(getGame('pingpong')) + file);
    expect(at('lib/5-match.js')).toBeGreaterThan(-1);
    expect(at('tv-lib/stage.js')).toBeGreaterThan(at('lib/5-match.js'));
    expect(at('tv.js')).toBeGreaterThan(at('tv-lib/stage.js'));
    expect(phone).toContain(gameBase(getGame('pingpong')) + 'lib/1-racket.js');
    expect(phone).not.toContain('tv-lib');
  });
});
