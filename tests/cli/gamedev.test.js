import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from '../../cli/src/main.js';
import { rename } from '../../cli/src/gamedev.js';
import { findCheckout, findFolder, gameHere } from '../../cli/src/checkout.js';
import { createTv, readStatus } from '../../cli/src/tv.js';
import { bridge, SITE } from '../../cli/src/bridge.js';
import { holdCover, holdResolution, judge, readOptions } from '../../cli/src/bench.js';
import { createReader } from '../../cli/src/phone.js';
import { runPhones } from '../../cli/src/phones.js';
import { COMPLETE } from '../../cli/src/completion.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
let tmp, out, err;
const io = more => ({ out: s => out.push(s), err: s => err.push(s), env: {}, cwd: () => ROOT, onStop: () => () => {}, sleep: () => Promise.resolve(), ...more });

beforeEach(async () => { out = []; err = []; tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'sh-dev-')); });
afterEach(() => fs.rm(tmp, { recursive: true, force: true }));

describe('smallhours new', () => {
  beforeEach(async () => {
    await fs.writeFile(path.join(tmp, 'package.json'), '{ "name": "small-hours" }');
    await fs.cp(path.join(ROOT, 'games/_template'), path.join(tmp, 'games/_template'), { recursive: true });
  });

  it('copies the template without leaving one of its names behind', async () => {
    expect(await main(['new', 'card-night-owl', '--label', "Owl's Night"], io({ cwd: () => path.join(tmp, 'games') }))).toBe(0);
    const dir = path.join(tmp, 'games/card-night-owl');
    expect(JSON.parse(await fs.readFile(path.join(dir, 'game.json'), 'utf8')).id).toBe('card-night-owl');
    const index = await fs.readFile(path.join(dir, 'index.js'), 'utf8');
    expect(index).toContain("id: 'card-night-owl'");
    expect(index).toContain("label: 'Owl\\'s Night'");
    expect(index).toContain('hidden: true');
    for (const file of await fs.readdir(dir, { recursive: true })) {
      if (!/\.\w+$/.test(file)) continue;
      expect(await fs.readFile(path.join(dir, file), 'utf8'), file).not.toMatch(/_template|\bex[A-Z]\w+|EX_TABLE|[eE]xample(Section|State)|renderExample/);
    }
    expect(await fs.readFile(path.join(dir, 'client/phone.html'), 'utf8')).toContain('id="nightOwlSection"');
  });

  it('refuses names that do not fit and games that are there', async () => {
    expect(await main(['new', 'mygame'], io({ cwd: () => tmp }))).toBe(2);
    expect(await main(['new', '../card-x'], io({ cwd: () => tmp }))).toBe(2);
    await fs.mkdir(path.join(tmp, 'games/card-owl'));
    await expect(main(['new', 'party-owl'], io({ cwd: () => tmp }))).rejects.toThrow(/there already/);
  });

  it('keeps ordinary words that begin with ex', () => {
    expect(rename('export extra exLock', { id: 'card-a', label: 'A', short: 'owl' })).toBe('export extra owlLock');
  });
});

describe('games in a clone', () => {
  it('are found by id, folder and short name, or by where you stand', () => {
    expect(findCheckout(path.join(ROOT, 'games/card-palace/client'))).toBe(ROOT);
    expect(() => findCheckout(os.tmpdir())).toThrow(/clone/);
    for (const name of ['palace', 'card-palace', 'games/card-palace/']) expect(findFolder(ROOT, name).id).toBe('card-palace');
    expect(findFolder(ROOT, 'ping-pong')).toEqual(findFolder(ROOT, 'pingpong'));
    expect(() => findFolder(ROOT, 'nope')).toThrow(/no game "nope"/);
    expect(gameHere(ROOT, undefined, path.join(ROOT, 'games/arcade-runner/client')).id).toBe('runner');
    expect(gameHere(ROOT, undefined, ROOT)).toBeNull();
  });

  it('refuses an option it does not know, in every command that starts something', async () => {
    for (const cmd of ['new', 'dev', 'check', 'bench', 'stress', 'release', 'tv', 'phone']) {
      expect(await main([cmd, 'x', '--secnds', '5'], io()), cmd).toBe(2);
      expect(COMPLETE[cmd], cmd).toBeTruthy();
    }
    expect(err[3]).toMatch(/no option --secnds/);
  });
});

describe('the test TV', () => {
  const STATUS = 'model=Smart TV Pro\nandroid=14\nup=360000.5\n  mWakefulness=Awake\n  mCurrentFocus=Window{a1554b5 u0 com.spotify.tv.android/com.spotify.Main}\n    versionName=2.1.1\n'
    + '      package=com.spotify.tv.android\n      state=PlaybackState {state=PLAYING(3), position=27}\n      package=com.android.bluetooth\n      state=PlaybackState {state=ERROR(7), position=0}\n';

  it('says what is on it and who uses it', () => {
    const s = readStatus(STATUS), tv = createTv(io());
    expect(s).toMatchObject({ model: 'Smart TV Pro', android: '14', awake: true, front: 'com.spotify.tv.android', app: '2.1.1', playing: ['com.spotify.tv.android'] });
    expect(Math.round(s.hours)).toBe(100);
    expect(tv.inUse(s)).toMatch(/spotify.* is playing/);
    expect(tv.inUse({ ...s, playing: [] })).toMatch(/is open/);
    expect(tv.inUse({ ...s, playing: [], awake: false })).toBeNull();
    expect(tv.inUse({ ...s, playing: [], front: 'com.google.android.apps.tv.launcherx' })).toBeNull();
  });

  it('is left alone while somebody uses it: nothing is opened, closed or restarted', async () => {
    const ran = [];
    const exec = async (cmd, args) => { ran.push(args.join(' ')); return { code: 0, stdout: /dumpsys power/.test(args.join(' ')) ? STATUS : 'device', stderr: '' }; };
    expect(await main(['tv', 'restart', '--yes'], io({ exec }))).toBe(1);
    expect(await main(['tv', 'open'], io({ exec }))).toBe(1);
    await expect(main(['bench', 'palace'], io({ exec }))).rejects.toThrow(/is playing on the TV/);
    await expect(main(['dev', 'palace', '--tv'], io({ exec }))).rejects.toThrow(/is playing on the TV/);
    expect(ran.filter(a => /reboot|am start|force-stop|keyevent/.test(a))).toEqual([]);
  });
});

describe('the bridge', () => {
  it('answers requests for the dev site with local files, and carries the live connection', async () => {
    const asked = [], server = http.createServer((q, r) => { asked.push(q.url); r.setHeader('content-type', 'text/javascript'); r.setHeader('cache-control', 'max-age=9'); r.end('local()'); });
    await new Promise(ok => server.listen(0, '127.0.0.1', ok));
    try {
      const calls = [], on = {}, sockets = [];
      const page = { call: async (method, params) => { calls.push({ method, params }); return {}; }, on: (m, fn) => { on[m] = fn; }, close() {} };
      class Socket { constructor(url) { this.url = url; this.readyState = 1; this.on = {}; this.sent = []; sockets.push(this); } addEventListener(w, fn) { this.on[w] = fn; } send(d) { this.sent.push(d); } close() { this.closed = true; } }
      await bridge(page, `http://127.0.0.1:${server.address().port}`, { Socket, edit: (p, text) => `${text}//${p}` });
      expect(calls.find(c => c.method === 'Fetch.enable').params.patterns).toEqual([{ urlPattern: `${SITE}/*` }]);

      await on['Fetch.requestPaused']({ requestId: 'r1', request: { url: `${SITE}/js/a.js?v=1`, method: 'GET', headers: { Cookie: 'secret=1' } } });
      const { params } = calls.find(c => c.method === 'Fetch.fulfillRequest');
      expect(asked).toEqual(['/js/a.js?v=1']);
      expect(Buffer.from(params.body, 'base64').toString()).toBe('local()///js/a.js');
      expect(params.responseHeaders.filter(h => h.name === 'cache-control')).toEqual([{ name: 'cache-control', value: 'no-store' }]);

      const say = m => on['Runtime.bindingCalled']({ name: 'shTunnel', payload: JSON.stringify(m) });
      say({ key: 'a', open: '/ws/host/ABCD' });
      expect(sockets[0].url).toMatch(/^ws:\/\/127\.0\.0\.1:\d+\/ws\/host\/ABCD$/);
      say({ key: 'a', data: 'hello' });
      expect(sockets[0].sent).toEqual(['hello']);
      sockets[0].on.message({ data: '{"type":"X"}' });
      expect(calls.at(-1).params.expression).toContain('"message","{\\"type\\":\\"X\\"}"');
      on['Runtime.executionContextsCleared']();
      expect(sockets[0].closed).toBe(true);
    } finally { server.close(); }
  });

  it('holds the resolution only in the script that chooses it', () => {
    expect(holdResolution('/js/other.js', 'x')).toBe('x');
    const window = { SH: { stage3d: { createFrameGovernor: (set, start) => ({ pixels: () => 100 - start, tick: () => set(1) }) } } };
    new Function('window', 'SH', holdResolution('/js/stage-3d.js', ''))(window, window.SH);
    let changed = false;
    const g = window.SH.stage3d.createFrameGovernor(() => { changed = true; }, 2);
    g.tick(50);
    expect([g.pixels(), changed]).toEqual([98, false]);
    new Function('window', 'SH', holdResolution('/js/stage-3d.js', '', '2073600'))(window, window.SH);
    expect(window.SH.stage3d.createFrameGovernor(() => {}, 2).pixels()).toBe(2073600);
  });
});

describe('measurements', () => {
  it('refuses a resolution that cannot be held, before anything starts', async () => {
    await expect(main(['bench', 'runner', '--pixels', '2e6', '--auto'], io())).rejects.toThrow(/use one of them/);
    await expect(main(['bench', 'runner', '--pixels', '12'], io())).rejects.toThrow(/--pixels must be/);
  });

  it('keeps the loading cards up until the first game, and then leaves them to the page', () => {
    const did = [], window = { SH: { loadingCover: { show: o => did.push(o.limit), hide: () => did.push('hide') } }, __shBench: { onGame(fn) { this.go = fn; } } };
    expect(holdCover('/js/other.js', 'x')).toBe('x');
    new Function('window', holdCover('/js/card-loader.js', ''))(window);
    const cover = window.SH.loadingCover;
    cover.show({ limit: 15000 }); cover.hide();
    expect(did).toEqual([150000]);
    window.__shBench.go(); cover.show({ limit: 45000 }); cover.hide();
    expect(did).toEqual([150000, 'hide', 45000, 'hide']);
  });

  it('reads settings', () => {
    expect(readOptions('place=stadium, laps=3,fast=true')).toEqual({ place: 'stadium', laps: 3, fast: true });
    expect(() => readOptions('stadium')).toThrow(/key=value/);
  });

  it('sees a game that gets slower and memory that grows, and not the first minute', () => {
    const row = (fps, heapMB) => ({ fps, heapMB, appMB: null });
    expect(judge([row(30, 200), row(60, 50), row(60, 51), row(59.8, 50), row(60, 52)])).toEqual([]);
    expect(judge([row(60, 50), row(60, 50), row(57, 70), row(52, 95)])).toEqual([expect.stringMatching(/slower/), expect.stringMatching(/Script memory grew from 50 to 95/)]);
    expect(judge([row(60, 50), row(10, 500)])).toEqual([]);
    expect(judge([row(18, 10), row(21, 10), row(28, 10), row(25, 11)])).toEqual([expect.stringMatching(/slow all the time: 25 fps/)]);
  });

  it('numbers real phones and never writes a name, and takes each reading once', () => {
    const rows = [], r = createReader(x => rows.push(x)), s = { seq: 1, hz: 60, permission: 'granted', orient: { alpha: 1, beta: 2, gamma: 3 } };
    const msg = { type: 'GAME_STATE', playerNames: { p9: 'Maja' }, sensors: { p9: s, p8: null } };
    r.read(msg); r.read(msg); r.read({ ...msg, sensors: { p9: { ...s, seq: 2 } } });
    expect(rows.map(x => [x.type, x.phone, x.seq])).toEqual([['live', 1, 1], ['live', 1, 2]]);
    expect(JSON.stringify(rows)).not.toMatch(/Maja|p9/);
  });
});

describe('pretend phones on a local server', () => {
  it('choose the settings, ask for the AI\u2019s moves, answer the get-ready step and stop when told', async () => {
    const said = [], stop = new AbortController();
    class Socket {
      constructor() { this.readyState = 1; this.on = {}; queueMicrotask(() => this.on.open()); }
      addEventListener(w, fn) { this.on[w] = fn; }
      close() { this.readyState = 3; }
      send(text) {
        const m = JSON.parse(text), reply = x => queueMicrotask(() => this.on.message({ data: JSON.stringify(x) }));
        said.push(m);
        if (m.type === 'JOIN_LOBBY') reply({ type: 'JOIN_OK', playerId: 'p1' });
        if (m.type === 'SUGGEST_GAME') reply({ type: 'LOBBY_UPDATE', state: { leadingGame: 'x', vote: { voted: 1, total: 1 } } });
        if (m.type === 'START_NOW') { reply({ type: 'RTC_SIGNAL', signal: { getReady: 'who' } }); reply({ type: 'GAME_STATE', phase: 'play' }); }
        if (m.type === 'DEV_AUTO_MOVE') stop.abort();
      }
    }
    const r = await runPhones({ server: 'http://x', code: 'ABCD', game: 'x', count: 1, io: { ...io(), WebSocket: Socket }, signal: stop.signal, options: { level: 'hard' }, auto: true });
    expect(r.ended).toBe(false);
    expect(said.map(m => m.type)).toEqual(['JOIN_LOBBY', 'SUGGEST_GAME', 'SET_GAME_OPTIONS', 'START_NOW', 'RTC_SIGNAL', 'DEV_AUTO_MOVE']);
    expect(said[2].config).toEqual({ level: 'hard' });
  });
});
