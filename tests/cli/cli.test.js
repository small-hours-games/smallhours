import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApiKey } from '../../src/auth/api-keys.js';
import { setupApiV1Routes } from '../../src/transport/api-v1.js';
import { RoomManager } from '../../src/session/manager.js';
import { getGame, unregisterDynamicGame } from '../../src/games/registry.js';
import { main } from '../../cli/src/main.js';
import { parseArgs } from '../../cli/src/args.js';
import { normalizeServer } from '../../cli/src/config.js';
import { questionsFromCsv, quizSpec } from '../../cli/src/quiz.js';

describe('smallhours CLI: argument parsing and quiz files', () => {
  it('parses --flag=value, --flag value, --apikey alias and booleans', () => {
    expect(parseArgs(['connect', '--server-login', 'dev.smallhours.se', '--api-key=abc'])).toEqual({
      positional: ['connect'], flags: { 'server-login': 'dev.smallhours.se', 'api-key': 'abc' },
    });
    expect(parseArgs(['connect', '--apikey', 'xyz']).flags['api-key']).toBe('xyz');
    expect(parseArgs(['connect', '--api-key', '-']).flags['api-key']).toBe('-');
    expect(parseArgs(['quiz', 'push', '--dry-run', 'q.csv'], { booleans: ['dry-run'] })).toEqual({
      positional: ['quiz', 'push', 'q.csv'], flags: { 'dry-run': true },
    });
  });

  it('normalizes server names', () => {
    expect(normalizeServer('dev.smallhours.se')).toBe('https://dev.smallhours.se');
    expect(normalizeServer('https://dev.smallhours.se/admin')).toBe('https://dev.smallhours.se');
    expect(normalizeServer('http://127.0.0.1:3001')).toBe('http://127.0.0.1:3001');
  });

  it('reads quiz CSVs with quotes, semicolons, extra wrong answers and a BOM', () => {
    const csv = '\uFEFFQuestion,Correct,Wrong1,Wrong2,Category,Difficulty\n'
      + '"Capital of Sweden, the city?",Stockholm,Oslo,"Copenhagen ""DK""",Geo,EASY\r\n'
      + '\n2+2,4,3,,Math,\n';
    const qs = questionsFromCsv(csv);
    expect(qs).toEqual([
      { question: 'Capital of Sweden, the city?', correctAnswer: 'Stockholm', incorrectAnswers: ['Oslo', 'Copenhagen "DK"'], category: 'Geo', difficulty: 'easy' },
      { question: '2+2', correctAnswer: '4', incorrectAnswers: ['3'], category: 'Math' },
    ]);
    expect(() => questionsFromCsv('question,correct,wrong1\nonly a question,,\n')).toThrow(/row 2/);
    expect(() => questionsFromCsv('foo,bar\n1,2\n')).toThrow(/header/);
    const spec = quizSpec('question,correct,wrong1\nA?,a,b\n', '/x/Friday Night_quiz.csv');
    expect(spec).toMatchObject({ kind: 'quiz', label: 'Friday Night quiz', id: 'quiz-friday-night-quiz' });
  });
});

describe('smallhours CLI against a real /api/v1', () => {
  let tmp, server, base, apiKey, out, err, env, io, manager;

  beforeEach(async () => {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'sh-cli-'));
    const keysFile = path.join(tmp, 'keys.json');
    apiKey = (await createApiKey({ name: 'Ada laptop' }, keysFile)).rawKey;
    manager = new RoomManager();
    const app = express();
    app.get('/health', (_req, res) => res.json({ status: 'ok', version: '9.9.9', commit: 'abcdef1234', rooms: manager.rooms?.size ?? 0, players: 0 }));
    setupApiV1Routes(app, manager, { keysFile, customGamesDir: path.join(tmp, 'custom') });
    await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
    base = `http://127.0.0.1:${server.address().port}`;
    out = []; err = [];
    env = { SMALLHOURS_CONFIG_DIR: path.join(tmp, 'cfg') };
    io = {
      out: s => out.push(s), err: s => err.push(s), env,
      fetch: (...a) => fetch(...a),
      readStdin: async () => `${apiKey}\n`,
      readFile: p => fs.readFile(p, 'utf8'),
      qr: async () => null,
      version: 'test',
    };
  });

  afterEach(async () => {
    unregisterDynamicGame('quiz-cli-test');
    manager.destroy();
    await new Promise(r => server.close(r));
    await fs.rm(tmp, { recursive: true, force: true });
  });

  const text = () => out.join('\n');

  it('lists the commands with no arguments and rejects unknown ones', async () => {
    expect(await main([], io)).toBe(0);
    for (const c of ['connect', 'whoami', 'status', 'quiz push', 'play']) expect(text()).toContain(c);
    expect(await main(['frobnicate'], io)).toBe(2);
    expect(err.join()).toMatch(/unknown command/);
  });

  it('connects with --server-login and --api-key=, saves the key privately, and warns about shell history', async () => {
    expect(await main(['connect', '--server-login', base, `--api-key=${apiKey}`], io)).toBe(0);
    expect(text()).toMatch(/Connected to http:\/\/127\.0\.0\.1:\d+ as "Ada laptop"/);
    expect(text()).not.toContain(apiKey);
    expect(err.join()).toMatch(/shell history/);
    const file = path.join(env.SMALLHOURS_CONFIG_DIR, 'config.json');
    const cfg = JSON.parse(await fs.readFile(file, 'utf8'));
    expect(cfg.current).toBe(base);
    expect(cfg.servers[base].apiKey).toBe(apiKey);
    expect((await fs.stat(file)).mode & 0o777).toBe(0o600);

    out.length = 0;
    expect(await main(['whoami'], io)).toBe(0);
    expect(text()).toMatch(/Ada laptop/);
    expect(text()).toMatch(/v9\.9\.9|Server:/);
  });

  it('reads the key from stdin with --api-key - and does not warn', async () => {
    expect(await main(['connect', '--server-login', base, '--api-key', '-'], io)).toBe(0);
    expect(err).toEqual([]);
  });

  it('refuses a wrong key and saves nothing', async () => {
    await expect(main(['connect', '--server-login', base, '--api-key=sh_live_nope'], io)).rejects.toThrow(/401/);
    await expect(fs.stat(path.join(env.SMALLHOURS_CONFIG_DIR, 'config.json'))).rejects.toThrow();
  });

  it('asks you to connect before commands that need a key', async () => {
    await expect(main(['games', '--server-login', base], io)).rejects.toThrow(/not connected/);
  });

  it('pushes a quiz from CSV, lists it, and opens a room for it', async () => {
    await main(['connect', '--server-login', base, '--api-key', '-'], io);
    const csv = path.join(tmp, 'cli-test.csv');
    await fs.writeFile(csv, 'question,correct,wrong1,wrong2\nBest hour?,Small,Big,Late\nCards?,52,50,54\n');
    expect(await main(['quiz', 'push', csv, '--id', 'quiz-cli-test', '--label', 'CLI test'], io)).toBe(0);
    expect(text()).toMatch(/Uploaded "CLI test" \(quiz-cli-test\) with 2 questions/);
    expect(getGame('quiz-cli-test')).toBeTruthy();

    out.length = 0;
    expect(await main(['games'], io)).toBe(0);
    expect(text()).toMatch(/quiz-cli-test\s+CLI test\s+\(quiz, 1-20, custom\)/);

    out.length = 0;
    expect(await main(['play', 'quiz-cli-test'], io)).toBe(0);
    const code = text().match(/Room ([A-Z0-9]{4})/)[1];
    expect(text()).toContain(`${base}/host/${code}?tv=1`);
    expect(text()).toContain(`${base}/player/${code}`);
    expect(manager.getRoom(code)).toBeTruthy();
    await expect(main(['play', 'no-such-game'], io)).rejects.toThrow(/no game/);
  });

  it('shows a dry run without uploading', async () => {
    const csv = path.join(tmp, 'dry.csv');
    await fs.writeFile(csv, 'question,correct,wrong1\nA?,a,b\n');
    expect(await main(['quiz', 'push', csv, '--dry-run'], io)).toBe(0);
    expect(JSON.parse(text())).toMatchObject({ kind: 'quiz', id: 'quiz-dry', questions: [{ question: 'A?' }] });
  });

  it('reports status for each server, marking unreachable ones', async () => {
    io.fetch = async url => (String(url).includes('smallhours.se')
      ? new Response(JSON.stringify({ status: 'ok', version: '2.54.1', commit: 'dfa01aa', rooms: 1, players: 0 }))
      : fetch(url));
    expect(await main(['status'], io)).toBe(0);
    expect(text()).toMatch(/https:\/\/dev\.smallhours\.se\s+v2\.54\.1\s+dfa01aa\s+1 rooms/);
    expect(text()).toMatch(/same commit/);
    io.fetch = async () => { throw Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } }); };
    out.length = 0;
    expect(await main(['status'], io)).toBe(1);
    expect(text()).toMatch(/DOWN\s+can't reach .*ENOTFOUND/);
  });

  it('disconnect forgets the key', async () => {
    await main(['connect', '--server-login', base, '--api-key', '-'], io);
    expect(await main(['disconnect'], io)).toBe(0);
    const cfg = JSON.parse(await fs.readFile(path.join(env.SMALLHOURS_CONFIG_DIR, 'config.json'), 'utf8'));
    expect(cfg.servers).toEqual({});
  });
});
