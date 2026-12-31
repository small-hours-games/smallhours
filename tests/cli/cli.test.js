import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApiKey } from '../../src/auth/api-keys.js';
import { setupApiV1Routes } from '../../src/transport/api-v1.js';
import { RoomManager } from '../../src/session/manager.js';
import { getGame, unregisterDynamicGame } from '../../src/games/registry.js';
import { createServerUpdater } from '../../src/admin/server-update.js';
import { main } from '../../cli/src/main.js';
import { parseArgs } from '../../cli/src/args.js';
import { normalizeServer, readConfig } from '../../cli/src/config.js';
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

  it.each([
    { argv: ['--'], positional: [], flags: {} },
    { argv: ['quiz', 'push', '--'], positional: ['quiz', 'push'], flags: {} },
    { argv: ['--', '--help', '--', '-'], positional: ['--help', '--', '-'], flags: {} },
    { argv: ['quiz', '--json', '--', '--no-json', '--id=x', 'q.csv'], positional: ['quiz', '--no-json', '--id=x', 'q.csv'], flags: { json: true } },
  ])('keeps arguments after the separator positional: $argv', ({ argv, positional, flags }) => {
    expect(parseArgs(argv, { booleans: ['json'] })).toEqual({ positional, flags });
  });

  it('normalizes server names', () => {
    expect(normalizeServer('dev.smallhours.se')).toBe('https://dev.smallhours.se');
    expect(normalizeServer('https://dev.smallhours.se/admin')).toBe('https://dev.smallhours.se');
    expect(normalizeServer('http://127.0.0.1:3001')).toBe('http://127.0.0.1:3001');
  });

  it('keeps an unquoted semicolon as text in a comma CSV', () => {
    expect(questionsFromCsv('question,correct,wrong1,wrong2\nFinish the line: to be; or not to be?,Hamlet,Macbeth,Othello\n')).toEqual([
      { question: 'Finish the line: to be; or not to be?', correctAnswer: 'Hamlet', incorrectAnswers: ['Macbeth', 'Othello'] },
    ]);
  });

  it('keeps decimal commas as text in a semicolon CSV', () => {
    expect(questionsFromCsv('question;correct;wrong1\nPi?;3,14;2,71\n')).toEqual([
      { question: 'Pi?', correctAnswer: '3,14', incorrectAnswers: ['2,71'] },
    ]);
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

  it('reads a missing config file as empty', async () => {
    expect(await readConfig(path.join(tmp, 'missing', 'config.json'))).toEqual({ current: null, servers: {} });
  });

  it('rejects a malformed config, naming the file but not its contents', async () => {
    const file = path.join(tmp, 'config.json');
    await fs.writeFile(file, '{"servers":{"https://a.example":{"apiKey":"sh_live_a"},}}');
    const error = await readConfig(file).catch(e => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toContain(file);
    expect(error.message).not.toContain('sh_live');
  });

  it('fails to connect with a malformed config and leaves the file unchanged', async () => {
    const file = path.join(env.SMALLHOURS_CONFIG_DIR, 'config.json');
    const damaged = '{"servers":{"https://a.example":{"apiKey":"sh_live_a"},}}';
    await fs.mkdir(env.SMALLHOURS_CONFIG_DIR, { recursive: true });
    await fs.writeFile(file, damaged);
    await expect(main(['connect', '--server-login', base, '--api-key', '-'], io)).rejects.toThrow(/not a valid JSON config/);
    expect(await fs.readFile(file, 'utf8')).toBe(damaged);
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

  it('lists, pulls, pushes back and deletes a quiz', async () => {
    await main(['connect', '--server-login', base, '--api-key', '-'], io);
    const csv = path.join(tmp, 'cli-test.csv'), json = path.join(tmp, 'saved.json');
    await fs.writeFile(csv, 'question,correct,wrong1\nBest hour?,Small,Big\n');
    await main(['quiz', 'push', csv, '--id', 'quiz-cli-test', '--label', 'CLI test'], io);
    io.writeNew = (f, t) => fs.writeFile(f, t, { flag: 'wx' });
    io.confirm = async () => false;
    out.length = 0;
    expect(await main(['quiz', 'list'], io)).toBe(0);
    expect(text()).toMatch(/quiz-cli-test +1 +CLI test/);

    expect(await main(['quiz', 'pull', 'quiz-cli-test', json], io)).toBe(0);
    expect(JSON.parse(await fs.readFile(json, 'utf8')).questions).toHaveLength(1);
    await expect(main(['quiz', 'pull', 'quiz-cli-test', json], io)).rejects.toThrow(/already exists/);
    await expect(main(['quiz', 'pull', 'quiz', path.join(tmp, 'x.json')], io)).rejects.toThrow(/not an uploaded quiz/);

    expect(await main(['quiz', 'delete', 'quiz-cli-test'], io)).toBe(1);   // not confirmed
    expect(getGame('quiz-cli-test')).toBeTruthy();
    expect(await main(['quiz', 'delete', 'quiz-cli-test', '--yes'], io)).toBe(0);
    expect(getGame('quiz-cli-test')).toBeFalsy();
    expect(await main(['quiz', 'push', json], io)).toBe(0);
    expect(getGame('quiz-cli-test')).toBeTruthy();
  });

  it('shows who is in a room', async () => {
    await main(['connect', '--server-login', base, '--api-key', '-'], io);
    const r = manager.createRoom();
    const { playerId } = r.addPlayer('Alva');
    r.awardScores({ [playerId]: 60 });
    out.length = 0;
    expect(await main(['room', r.code.toLowerCase()], io)).toBe(0);
    expect(text()).toMatch(/in the lobby[^]*Alva +60/);
    await expect(main(['room', 'NOPE'], io)).rejects.toThrow(/Room not found/);
  });

  it('finds a game without its category, and suggests one for a typo', async () => {
    await main(['connect', '--server-login', base, '--api-key', '-'], io);
    out.length = 0;
    expect(await main(['play', 'palace'], io)).toBe(0);
    expect(text()).toContain('vote for "card-palace"');
    await expect(main(['play', 'palcae'], io)).rejects.toThrow(/Did you mean "palace"/);
    expect(await main(['plya'], io)).toBe(2);
    expect(err.at(-1)).toMatch(/Did you mean "play"/);
  });

  it('has a version, completion for three shells, and a doctor', async () => {
    for (const flag of ['--version', '-v', 'version']) expect(await main([flag], io)).toBe(0);
    expect(out).toEqual(Array(3).fill('smallhours test'));
    for (const shell of ['fish', 'bash', 'zsh']) expect(await main(['completion', shell], io)).toBe(0);
    expect(await main(['completion', 'tcsh'], io)).toBe(2);
    const commands = [...text().matchAll(/__fish_seen_subcommand_from (\w+)"/g)].map(m => m[1]);
    expect(commands).toContain('quiz');

    await main(['connect', '--server-login', base, '--api-key', '-'], io);
    io.root = '/usr/lib/smallhours-dev';
    io.version = '0.3.0';
    io.fetch = (url, o) => (String(url).startsWith(base) ? fetch(url, o) : Promise.resolve(Response.json({ results: [{ Version: '0.4.0-1' }] })));
    out.length = 0;
    expect(await main(['doctor'], io)).toBe(0);
    expect(text()).toMatch(/0\.4\.0 is out[^]*answers, v9\.9\.9[^]*"Ada laptop" works[^]*may upload[^]*may not update the server/);
  });

  it('refuses pretend phones without a game, in a wrong number, and on production', async () => {
    for (const argv of [['play', '--phones', '3'], ['play', 'quiz', '--phones', '9'], ['play', 'quiz', '--phones']]) expect(await main(argv, io)).toBe(2);
    env.SMALLHOURS_API_KEY = apiKey;
    expect(await main(['play', 'quiz', '--phones', '2', '--server-login', 'smallhours.se'], io)).toBe(2);
    expect(err.at(-1)).toMatch(/statistics/);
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

describe('smallhours update server', () => {
  let tmp, server, base, opsKey, devKey, out, err, io, activity, adminDir, served;

  beforeEach(async () => {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'sh-cli-update-'));
    const keysFile = path.join(tmp, 'keys.json');
    opsKey = (await createApiKey({ name: 'Ops', scopes: ['server:update'] }, keysFile)).rawKey;
    devKey = (await createApiKey({ name: 'Dev' }, keysFile)).rawKey;
    adminDir = path.join(tmp, 'admin');
    activity = { roomCount: 0, playerCount: 0, gameCount: 0 };
    served = { commit: 'a'.repeat(40), version: '1.0.0' };
    const fakeManager = { pauseNewRooms() {}, rooms: new Map(), stats: () => activity, getRoom: () => null };
    const updater = createServerUpdater({
      dir: adminDir,
      buildInfo: { version: '1.0.0', commit: 'a'.repeat(40) },
      fetchImpl: async url => (String(url).includes('/actions/')
        ? Response.json({ workflow_runs: [{ head_sha: 'b'.repeat(40), display_title: 'feat: new thing' }] })
        : Response.json({ version: '1.1.0' })),
    });
    // Stands in for the host: once an update is requested, the restarted server reports the new commit.
    const request = updater.request;
    updater.request = async (...a) => {
      const pending = await request(...a);
      served = { commit: 'b'.repeat(40), version: '1.1.0' };
      return pending;
    };
    const app = express();
    app.get('/api/version', (_req, res) => res.json(served));
    setupApiV1Routes(app, fakeManager, { keysFile, customGamesDir: path.join(tmp, 'custom'), serverUpdater: updater });
    await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
    base = `http://127.0.0.1:${server.address().port}`;
    out = []; err = [];
    io = {
      out: s => out.push(s), err: s => err.push(s),
      env: { SMALLHOURS_CONFIG_DIR: path.join(tmp, 'cfg'), SMALLHOURS_UPDATE_TIMEOUT_S: '5' },
      fetch: (...a) => fetch(...a), readStdin: async () => opsKey, readFile: p => fs.readFile(p, 'utf8'),
      qr: async () => null, sleep: async () => {}, confirm: async () => false, version: 'test',
    };
    await main(['connect', '--server-login', base, '--api-key', '-'], io);
    out.length = 0; err.length = 0;
  });

  afterEach(async () => {
    await new Promise(r => server.close(r));
    await fs.rm(tmp, { recursive: true, force: true });
  });

  const requested = () => fs.stat(path.join(adminDir, 'update-request.json')).then(() => true, () => false);

  it('--check shows both versions and who is playing, and changes nothing', async () => {
    expect(await main(['update', 'server', '--check'], io)).toBe(0);
    const t = out.join('\n');
    expect(t).toMatch(/running: v1\.0\.0 aaaaaaa/);
    expect(t).toMatch(/newest: +v1\.1\.0 bbbbbbb +"feat: new thing"/);
    expect(t).toMatch(/playing: nobody/);
    expect(t).toMatch(/update is available/);
    expect(await requested()).toBe(false);
  });

  it('warns loudly when people are playing and does nothing unless confirmed', async () => {
    activity = { roomCount: 2, playerCount: 5, gameCount: 1 };
    expect(await main(['update', 'server'], io)).toBe(1);
    expect(out.join('\n')).toMatch(/playing: ⚠ 5 player\(s\) in 2 room\(s\), 1 game\(s\) in progress/);
    expect(err.join('\n')).toMatch(/WARNING: people are playing.*\n.*everyone is disconnected/);
    expect(await requested()).toBe(false);

    io.confirm = async () => true;
    out.length = 0;
    expect(await main(['update', 'server'], io)).toBe(0);
    expect(await requested()).toBe(true);
    expect(out.join('\n')).toMatch(/Updated: .* now runs v1\.1\.0 bbbbbbb/);
  });

  it('updates an idle server without asking, and --yes skips the question', async () => {
    io.confirm = async () => { throw new Error('should not ask'); };
    expect(await main(['update', 'server'], io)).toBe(0);
    expect(await requested()).toBe(true);
    await fs.rm(path.join(adminDir, 'update-request.json'));
    activity = { roomCount: 1, playerCount: 2, gameCount: 0 };
    expect(await main(['update', 'server', '--yes', '--force'], io)).toBe(0);
    expect(err.join('\n')).toMatch(/WARNING/);
  });

  it('refuses a key without the server:update permission', async () => {
    io.readStdin = async () => devKey;
    await main(['connect', '--server-login', base, '--api-key', '-'], io);
    await expect(main(['update', 'server', '--check'], io)).rejects.toThrow(/403.*server:update/);
  });
});

