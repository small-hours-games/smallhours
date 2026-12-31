// smallhours stats, against the real API and the real stats service.
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from '../../cli/src/main.js';
import { createApiKey } from '../../src/auth/api-keys.js';
import { setupApiV1Routes } from '../../src/transport/api-v1.js';
import { RoomManager } from '../../src/session/manager.js';
import { record, quizRecord, question } from '../stats/example.js';
import { startService, TOKEN } from '../stats-service/help.js';

let service, server, manager, tmp, io, out;
const run = async (...argv) => { out.length = 0; const code = await main(argv, io); return { code, text: out.join('\n') }; };

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'sh-cli-stats-'));
  service = await startService({ now: Date.now() });
  vi.stubEnv('STATS_URL', service.url);
  vi.stubEnv('STATS_TOKEN', TOKEN);
  const keysFile = path.join(tmp, 'keys.json'), app = express();
  setupApiV1Routes(app, manager = new RoomManager(), { keysFile });
  server = http.createServer(app).listen(0, '127.0.0.1');
  await new Promise(done => server.once('listening', done));
  const { rawKey } = await createApiKey({ name: 'Report', scopes: ['stats:read'] }, keysFile);
  out = [];
  io = { out: s => out.push(s), err: s => out.push(s), env: { SMALLHOURS_CONFIG_DIR: tmp }, fetch, readStdin: async () => rawKey, version: 'test' };
  expect((await run('connect', '--server-login', `http://127.0.0.1:${server.address().port}`, '--api-key', '-')).code).toBe(0);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  server.closeAllConnections();
  await new Promise(done => server.close(done));
  manager.destroy();
  await service.stop();
  await fs.rm(tmp, { recursive: true });
});

describe('smallhours stats', () => {
  it('shows games, one game, the hardest questions and CSV', async () => {
    const startedAt = new Date(Date.now() - 60_000).toISOString();
    expect((await run('stats')).text).toMatch(/No games since \d{4}-\d\d-\d\d/);
    const wrong = Array.from({ length: 10 }, () => ({ choice: 'Jupiter', right: false, ms: 3000 }));
    const { refused } = await service.post([record({ startedAt, ms: 120_000 }), record({ startedAt, ms: 240_000, end: 'stopped' }), quizRecord({ startedAt, questions: [question({ answers: wrong })] })]);
    expect(refused).toEqual([]);
    const all = (await run('stats', '--days', '2')).text;
    expect(all).toMatch(/tennis +2 +3\.0 min +1\.0 +50 %/);
    expect(all).toMatch(/all +3/);
    expect((await run('stats', 'tennis')).text).not.toContain('quiz');
    expect((await run('stats', '--questions')).text).toMatch(/Which planet has the most moons\? +100 % +10 +3\.0 s/);
    expect((await run('stats', '--csv')).text.split('\n')).toHaveLength(3);
    expect(JSON.parse((await run('stats', '--json')).text).games).toBe(3);
    expect((await run('stats', '--days', 'many')).code).toBe(2);
  });

  it('says so when the service is away', async () => {
    await service.stop();
    await expect(run('stats')).rejects.toThrow(/502.*does not answer/);
    service = await startService();
  });
});
