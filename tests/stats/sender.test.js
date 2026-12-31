// Sending records over real HTTP: the service goes away, comes back, is slow, and the server restarts.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSender, MAX_WAITING } from '../../src/stats/sender.js';
import { startStats } from '../../src/stats/index.js';
import { Room } from '../../src/session/room.js';
import { getGame, bumpCatalogVersion } from '../../src/games/registry.js';
import { record } from './example.js';
import { fakeService } from './fake-service.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const token = 'secret-token';
let dir, file, service, open;

const until = (check, timeout = 5000) => vi.waitFor(() => { if (!check()) throw new Error('not yet'); }, { timeout, interval: 10 });
const sender = more => { const s = createSender({ url: service.url, token, file, soonMs: 5, retryMs: 20, ...more }); open.push(s); return s; };

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'stats-'));
  file = join(dir, 'stats', 'queue.json');
  service = await fakeService();
  open = [];
  for (const level of ['log', 'warn', 'error']) vi.spyOn(console, level).mockImplementation(() => {});
});
afterEach(async () => {
  for (const s of open) await s.close(50);
  await service.stop();
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('the sender', () => {
  it('sends in batches with the token, and every record once', async () => {
    const s = sender(), all = Array.from({ length: 120 }, () => record());
    all.forEach(r => s.add(r));
    await until(() => s.waiting() === 0);
    expect([...service.records.keys()]).toEqual(all.map(r => r.id));
    expect(service.posts).toEqual([50, 50, 20]);
    expect(service.asked.every(a => a.auth === `Bearer ${token}`)).toBe(true);
  });

  it('keeps at most 500 while the service is away: the oldest go, and that is said', async () => {
    const { port } = service;
    await service.stop();
    const s = sender(), all = Array.from({ length: MAX_WAITING + 7 }, () => record());
    all.forEach(r => s.add(r));
    expect(s.waiting()).toBe(MAX_WAITING);
    await new Promise(resolve => setTimeout(resolve, 60));
    service = await fakeService({ port });
    await until(() => s.waiting() === 0);
    expect([...service.records.keys()]).toEqual(all.slice(7).map(r => r.id));
    await until(() => console.log.mock.calls.some(c => /7 games were lost/.test(c[0])));
  });

  it('waits longer after every failure, up to a minute', async () => {
    vi.useFakeTimers();
    try {
      const at = [], start = Date.now();
      vi.stubGlobal('fetch', async () => { at.push(Math.round((Date.now() - start) / 1000)); throw new Error('away'); });
      const s = createSender({ url: 'http://x', token });
      s.add(record());
      await vi.advanceTimersByTimeAsync(250_000);
      expect(at).toEqual([1, 3, 7, 15, 31, 63, 123, 183, 243]);
      vi.unstubAllGlobals();
    } finally { vi.useRealTimers(); }
  });

  it('a wrong token loses nothing', async () => {
    const s = sender({ token: 'wrong' });
    s.add(record());
    await until(() => service.asked.length > 2);
    expect(s.waiting()).toBe(1);
  });

  it('finds the one record the service cannot take, and sends the rest', async () => {
    const all = Array.from({ length: 20 }, () => record());
    service.answer = (req, body, reply) => req.method === 'POST' && body.includes(all[7].id) && (reply(413, 'too big'), true);
    const s = sender();
    all.forEach(r => s.add(r));
    await until(() => s.waiting() === 0);
    expect(service.records.size).toBe(19);
    expect(console.error.mock.calls.filter(c => c[0].includes(all[7].id))).toHaveLength(1);
  });

  it('a slow service does not get the same batch twice, and the next one waits for it', async () => {
    service.delay = 150;
    const s = sender(), first = record(), second = record();
    s.add(first);
    await until(() => service.asked.length === 1);
    s.add(second);
    await until(() => s.waiting() === 0);
    expect(service.posts).toEqual([1, 1]);
  });

  it('a service that never answers is left after the time limit, and closing does not wait for it', async () => {
    service.delay = 60_000;
    const s = sender({ timeoutMs: 40 });
    s.add(record());
    await until(() => service.asked.length >= 2);
    const start = Date.now();
    await s.close(100);
    expect(Date.now() - start).toBeLessThan(1000);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toHaveLength(1);
  });

  it('keeps what is left in a file and sends it after the restart', async () => {
    const { port } = service;
    await service.stop();
    const s = sender(), r = record();
    s.add(r);
    await s.close(200);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual([r]);
    service = await fakeService({ port });
    const next = sender();
    await until(() => next.waiting() === 0 && !existsSync(file));
    expect([...service.records.keys()]).toEqual([r.id]);
  });

  it('starts with a damaged file, or with records it does not know', async () => {
    const s = sender();
    s.add(record());
    await s.close();
    writeFileSync(join(dir, 'q.json'), '[{"id":');
    expect(sender({ file: join(dir, 'q.json') }).waiting()).toBe(0);
    writeFileSync(join(dir, 'q2.json'), JSON.stringify([{ v: 9 }, record()]));
    expect(sender({ file: join(dir, 'q2.json') }).waiting()).toBe(1);
  });
});

describe('the fake service', () => {
  it('does not keep a record it refuses, and counts it only as refused', async () => {
    const good = record(), bad = record({ ms: -1 });
    const post = async () => (await fetch(`${service.url}/v1/records`, {
      method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ records: [good, bad] }),
    })).json();
    const refused = [{ id: bad.id, why: 'ms is wrong' }];
    expect(await post()).toEqual({ saved: 1, known: 0, refused });
    expect([...service.records.keys()]).toEqual([good.id]);
    expect(await post()).toEqual({ saved: 0, known: 1, refused });
    expect([...service.records.keys()]).toEqual([good.id]);
  });
});

describe('statistics in the server', () => {
  const start = more => { const s = startStats({ env: { STATS_URL: service.url, STATS_TOKEN: token }, file, soonMs: 5, retryMs: 20, ...more }); open.push(s); return s; };
  async function playing() {
    const room = new Room('ABCD');
    room.addPlayer('Ann');
    room.addPlayer('Bo');
    await room.startGame('gin-rummy');
    return room;
  }

  it('is off without STATS_URL, or with one that is not an address', async () => {
    expect(startStats({ env: {} })).toBeNull();
    expect(startStats({ env: { STATS_URL: 'nonsense' } })).toBeNull();
    (await playing()).endGame();
    expect(service.asked).toEqual([]);
  });

  it('tells what the games are called, and again only when that changed', async () => {
    start();
    await until(() => service.catalogs.length === 1);
    expect(service.catalogs[0].tennis).toEqual({ label: 'Tennis', category: getGame('tennis').category, color: getGame('tennis').theme.color, facts: getGame('tennis').stats?.facts || {} });
    bumpCatalogVersion();
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(service.catalogs).toHaveLength(1);
    const game = getGame('tennis'), { stats } = game;
    game.stats = { facts: { rally: { label: 'Longest rally', kind: 'number' } } };
    bumpCatalogVersion();
    await until(() => service.catalogs.length === 2);
    game.stats = stats;
    expect(service.catalogs[1].tennis.facts).toEqual({ rally: { label: 'Longest rally', kind: 'number' } });
  });

  it('the service goes away in the middle of a game and comes back later', async () => {
    const { port } = service;
    const stats = start();
    const room = await playing();
    await until(() => service.catalogs.length === 1);
    await service.stop();
    room.endGame();
    await room.startGame('gin-rummy');   // the next game starts as if nothing had happened
    await until(() => console.warn.mock.calls.length > 0);
    room.endGame();
    expect(stats.waiting()).toBe(2);
    service = await fakeService({ port });
    await until(() => stats.waiting() === 0);
    expect(service.records.size).toBe(2);
  });
});

describe('a real server that is stopped', () => {
  let child;
  afterEach(() => child?.kill('SIGKILL'));
  const BOOT = `
    const real = globalThis.fetch;
    globalThis.fetch = async (url, o) => { if (String(url).startsWith(process.env.STATS_URL)) return real(url, o); throw new Error('offline in tests'); };
    const { default: manager } = await import('./src/session/manager.js');
    await import('./src/server.js');
    const room = manager.createRoom();
    room.addPlayer('Ann'); room.addPlayer('Bo');
    await room.startGame('gin-rummy');
    console.log('PLAYING');
  `;
  async function stopServer() {
    const probe = net.createServer().listen(0);
    await once(probe, 'listening');
    const { port } = probe.address();
    await new Promise(resolve => probe.close(resolve));
    child = spawn(process.execPath, ['--input-type=module', '-e', BOOT], {
      cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, PORT: String(port), STATS_URL: service.url, STATS_TOKEN: token, STATS_QUEUE_PATH: file, DISCORD_WEBHOOK_URL: '' },
    });
    const exited = once(child, 'exit');
    let out = '';
    child.stdout.on('data', d => { out += d; });
    await until(() => out.includes('PLAYING') && out.includes('listening'), 15_000);
    const start = Date.now();
    child.kill('SIGTERM');
    expect(await exited).toEqual([0, null]);
    expect(Date.now() - start).toBeLessThan(4000);
  }

  it('sends the games that were being played before it exits', async () => {
    await stopServer();
    expect([...service.records.values()]).toMatchObject([{ game: 'card-gin-rummy', end: 'restart' }]);
    expect(existsSync(file)).toBe(false);
  }, 25_000);

  it('exits in time with a service that does not answer, and keeps the games', async () => {
    service.delay = 60_000;
    await stopServer();
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject([{ game: 'card-gin-rummy', end: 'restart' }]);
  }, 25_000);
});
