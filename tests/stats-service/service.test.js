import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { format } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { toCsv } from '../../stats/csv.js';
import { createStatsServer, purge } from '../../stats/server.js';
import { StatsStore } from '../../stats/store.js';
import { localTime } from '../../stats/time.js';
import { question, quizRecord, record, seat } from '../stats/example.js';
import { startService, TOKEN } from './help.js';

const DAY = 24 * 3600 * 1000;
let s, dir;
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stats-'));
  fs.mkdirSync(path.join(dir, 'public'));
  s = await startService({ publicDir: path.join(dir, 'public') });
});
afterEach(async () => {
  await s.stop();
  fs.rmSync(dir, { recursive: true });
});

describe('the door', () => {
  it('needs the token for everything but health and the pages', async () => {
    for (const Authorization of ['', 'Bearer', 'Bearer wrong', TOKEN, `Bearer ${TOKEN}x`, `bearer ${TOKEN}`]) {
      for (const at of ['/v1/status', '/v1/summary', '/v1/nope', '/']) expect((await s.call(at, { headers: { Authorization } })).status).toBe(401);
      expect((await s.call('/v1/records', { method: 'POST', body: '{"records":[]}', headers: { Authorization } })).status).toBe(401);
    }
    const health = await (await fetch(`${s.url}/health`)).json();
    expect(Object.keys(health).sort()).toEqual(['builtAt', 'commit', 'records', 'status', 'uptime', 'version']);
    expect(health).toMatchObject({ status: 'ok', records: 0 });
    expect((await fetch(`${s.url}/health`, { method: 'HEAD' })).status).toBe(200);   // the health check of the container
    expect(() => createStatsServer({ store: s.store, token: '' })).toThrow('STATS_TOKEN');
  });

  it('knows its addresses', async () => {
    for (const at of ['/v1', '/v1/nope', '/v1/constructor', '/v1/games/a/b', '/other']) expect((await s.call(at)).status).toBe(404);
    expect((await s.call('/v1/summary', { method: 'POST' })).status).toBe(404);
    expect((await s.call('/v1/games/%E0%A4%A')).status).toBe(400);
  });
});

describe('storing', () => {
  it('keeps each record once and says why others are refused', async () => {
    const one = record(), two = record();
    expect(await s.post([one, one])).toEqual({ saved: 1, known: 1, refused: [] });
    const bad = { ...record(), name: 'Alex' };
    expect(await s.post([one, bad, two, null])).toEqual({ saved: 1, known: 1, refused: [{ id: bad.id, why: 'the record has an unknown field: name' }, { id: null, why: 'not an object' }] });
    expect(await s.get('/v1/status')).toMatchObject({ records: 2, refused: 2, firstDay: '2026-12-30', lastRecordAt: '2026-12-31T12:00:00.000Z', keepDays: 730, bytes: expect.any(Number) });
  });

  it('refuses bodies it cannot use', async () => {
    const send = body => s.call('/v1/records', { method: 'POST', body }).then(async r => [r.status, (await r.json()).error]);
    expect(await send('nonsense')).toEqual([400, 'The body is not JSON']);
    for (const body of ['null', '[]', '{}', '{"records":1}']) expect(await send(body)).toEqual([400, 'records is missing']);
    expect((await send(JSON.stringify({ records: Array(101).fill(null) })))[0]).toBe(400);
    const big = await s.call('/v1/records', { method: 'POST', body: 'x'.repeat(6 * 1024 * 1024) }).then(r => r.status, () => 'cut off');
    expect([413, 'cut off']).toContain(big);
    expect(await s.get('/v1/status')).toMatchObject({ records: 0 });
  });

  it('logs the address as it is, also when it looks like a format', async () => {
    const quiet = console.error, lines = [];
    console.error = (...args) => lines.push(format(...args));
    s.store.record = () => { throw new Error('disk'); };
    const res = await s.call('/v1/games/%d0%90');
    console.error = quiet;
    expect(res.status).toBe(500);
    expect(lines[0]).toMatch(/^GET \/v1\/games\/%d0%90: Error: disk/);
  });

  it('stores a batch all or nothing', async () => {
    s.store.db.exec("CREATE TRIGGER t BEFORE INSERT ON asked BEGIN SELECT RAISE(ABORT, 'disk'); END");
    const quiet = console.error;
    console.error = () => {};
    const res = await s.call('/v1/records', { method: 'POST', body: JSON.stringify({ records: [record(), quizRecord()] }) });
    console.error = quiet;
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'The service failed' });
    s.store.db.exec('DROP TRIGGER t');
    expect(s.store.count()).toBe(0);
    expect((await s.post([record()])).saved).toBe(1);
  });

  it('works out the Swedish time, also when the clocks change', () => {
    expect(localTime(Date.parse('2026-12-30T23:30:00Z'))).toEqual({ day: '2026-12-31', hour: 0, weekday: 4 });
    // 29 March 2026: 01:59 is followed by 03:00
    expect(localTime(Date.parse('2026-03-29T00:59:00Z'))).toEqual({ day: '2026-03-29', hour: 1, weekday: 7 });
    expect(localTime(Date.parse('2026-03-29T01:00:00Z'))).toEqual({ day: '2026-03-29', hour: 3, weekday: 7 });
    expect(localTime(Date.parse('2026-03-29T22:00:00Z'))).toEqual({ day: '2026-03-30', hour: 0, weekday: 1 });
    // 25 October 2026: the hour from 02:00 comes twice, and the day has 25 hours
    expect(localTime(Date.parse('2026-10-24T22:00:00Z'))).toEqual({ day: '2026-10-25', hour: 0, weekday: 7 });
    expect(localTime(Date.parse('2026-10-25T00:30:00Z')).hour).toBe(2);
    expect(localTime(Date.parse('2026-10-25T01:30:00Z')).hour).toBe(2);
    expect(localTime(Date.parse('2026-10-25T22:59:00Z'))).toEqual({ day: '2026-10-25', hour: 23, weekday: 7 });
  });

  it('counts the long day in October as one day', async () => {
    await s.post(['2026-10-24T22:00:00Z', '2026-10-25T00:30:00Z', '2026-10-25T01:30:00Z', '2026-10-25T22:59:00Z', '2026-10-25T23:00:00Z'].map(startedAt => record({ startedAt })));
    const r = await s.get('/v1/summary?from=2026-10-24&to=2026-10-26');
    expect(r.days).toEqual([{ day: '2026-10-24', games: 0 }, { day: '2026-10-25', games: 4 }, { day: '2026-10-26', games: 1 }]);
    expect(r.hours[2]).toBe(2);
  });
});

describe('the catalog', () => {
  const put = games => s.call('/v1/catalog', { method: 'PUT', body: JSON.stringify({ games }) });
  it('keeps names, and adds what has been seen', async () => {
    const tennis = { label: 'Tennis', category: 'arcade', color: '#a3e635', facts: { points: { label: 'Points', kind: 'number' } } };
    expect((await put({ tennis, quiz: { label: 'Quiz' } })).status).toBe(200);
    await put({ quiz: { label: 'The Quiz' } });   // tennis stays
    await s.post([record({ gameVersion: '1.9.0' }), record({ gameVersion: '1.10.0', options: { rounds: 10, fast: true } }), record({ options: { rounds: 9 }, gameVersion: '1.10.0' }), record({ game: 'gone' })]);
    const { games } = await s.get('/v1/catalog');
    expect(games.tennis).toEqual({ ...tennis, versions: ['1.10.0', '1.9.0'], options: { level: ['hard'], place: ['surprise'], length: ['short'], rounds: ['9', '10'], fast: ['true'] } });
    expect(games.quiz).toEqual({ label: 'The Quiz', category: null, color: null, facts: {}, versions: [], options: {} });
    expect(games.gone).toMatchObject({ label: 'gone', versions: ['1.1.0'] });
  });
  it('is refused when it is wrong', async () => {
    for (const bad of [null, { 'a b': { label: 'x' } }, { a: {} }, { a: { label: 'x', color: 7 } }, { a: { label: 'x', facts: { b: { kind: 'number' } } } }]) expect((await put(bad)).status).toBe(400);
  });
});

describe('CSV', () => {
  it('gives the whole table and no formulas', async () => {
    await s.post([
      quizRecord({ questions: [question({ key: '=1+1', text: '@sum "a",\nb', topic: '-x', difficulty: null })] }),
      quizRecord({ questions: [question({ key: 'q2', text: '+46 år', answers: [] })] })]);
    const res = await s.call('/v1/questions?format=csv&limit=1&offset=1&sort=answers');
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('content-disposition')).toContain('questions.csv');
    expect(await res.text()).toBe('key,game,text,topic,difficulty,shown,answers,wrong,missed,medianMs,topWrong,topWrongCount,lastShown\r\n'
      + `'=1+1,quiz,"'@sum ""a"",\nb",'-x,,1,2,1,1,3550,Jupiter,1,2026-12-30T20:15:00.000Z\r\n`
      + "q2,quiz,'+46 år,Science,easy,1,0,0,1,,,0,2026-12-30T20:15:00.000Z\r\n");
    expect((await (await s.call('/v1/games?format=csv')).text()).split('\r\n')).toHaveLength(4);
    expect(toCsv(['a'], [{ a: -5 }, { a: '\t=1' }])).toBe("\uFEFFa\r\n-5\r\n'\t=1\r\n");
  });
});

describe('CSV of the other tables', () => {
  const table = async at => (await (await s.call(at)).text()).trimEnd().split('\r\n');
  it('has the games of the summary, the computer, and the facts with their groups', async () => {
    await s.post([record({ facts: { how: 'ace', points: 3 } }), record({ level: 'easy', facts: { how: 'net', points: 4 } })]);
    expect(await table('/v1/summary?format=csv')).toEqual(['game,games,ms,people,abandoned', 'tennis,2,1080000,2,0']);
    expect(await table('/v1/computer?format=csv')).toEqual(['game,level,robot,games,won,lost,gaveUp', 'tennis,easy,,1,0,1,0', 'tennis,hard,,1,0,1,0', 'tennis,,Nova-7,2,0,2,0']);
    expect(await table('/v1/facts?game=tennis&level=hard&by=people&format=csv')).toEqual([
      'group,games,key,label,kind,unit,of,count,average,median,p10,p90,yes,choice,choiceCount',
      'all,1,how,how,choice,,game,1,,,,,,ace,1', 'all,1,points,points,number,,game,1,3,3,3,3,,,',
      '1,1,how,how,choice,,game,1,,,,,,ace,1', '1,1,points,points,number,,game,1,3,3,3,3,,,']);
    expect((await table('/v1/facts?game=tennis&by=option:none&format=csv')).at(-1)).toMatch(/^none,2,points/);
    expect((await s.call('/v1/summary?format=xml')).status).toBe(400);
  });
});

describe('the pages', () => {
  it('are served as they are, and nothing beside them', async () => {
    fs.writeFileSync(path.join(dir, 'secret.js'), 'secret');
    fs.mkdirSync(path.join(dir, 'public/sub'));
    for (const f of ['stats.js', 'stats.css', 'sub/a.svg', '.hidden.js', 'data.db']) fs.writeFileSync(path.join(dir, 'public', f), f);
    fs.symlinkSync(path.join(dir, 'secret.js'), path.join(dir, 'public/link.js'));
    // Written by hand, because fetch tidies an address before it is sent
    const raw = at => new Promise((done, fail) => {
      http.get({ port: s.port, host: '127.0.0.1', path: at }, res => { let text = ''; res.on('data', d => { text += d; }).on('end', () => done({ status: res.statusCode, headers: res.headers, text })); }).on('error', fail);
    });
    expect(await raw('/ui/stats.js?v=1')).toMatchObject({ status: 200, text: 'stats.js', headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' } });
    expect((await raw('/ui/stats.css')).headers['content-type']).toBe('text/css; charset=utf-8');
    expect((await raw('/ui/sub/a.svg')).headers['content-type']).toBe('image/svg+xml');
    for (const bad of ['/ui', '/ui/', '/ui/sub', '/ui/nope.js', '/ui/.hidden.js', '/ui/data.db', '/ui/link.js', '/ui/../secret.js', '/ui/..%2fsecret.js', '/ui/%2e%2e/secret.js', '/ui/sub/..%2f..%2fsecret.js', `/ui/${encodeURIComponent(path.join(dir, 'secret.js'))}`]) {
      const r = await raw(bad);
      expect([bad, r.status >= 400, r.text.includes('secret')]).toEqual([bad, true, false]);
    }
    expect((await raw('/ui/a%00.js')).status).toBe(400);
  });
});

describe('old days', () => {
  const old = (day, over) => record({ startedAt: `${day}T12:00:00Z`, ...over });
  const fill = () => s.post([
    old('2024-06-01', { ms: 1000 }), old('2024-06-01', { ms: 2000, end: 'left' }), old('2024-06-02', { ms: 4000, level: null, seats: [seat(), seat(), seat()] }),
    old('2024-06-02', { ms: 500, game: 'quiz', questions: [question()] }), old('2026-12-30', { ms: 8000 }),
  ]);
  const plain = r => ({ ...r, hours: 0, week: 0, languages: 0, firstDay: 0, singleOnly: 0 });

  it('become totals, and every sum stays the same', async () => {
    await fill();
    const queries = ['', '?game=tennis', '?people=3%2B', '?level=hard', '?end=abandoned', '?day=6', '?gameVersion=1.1.0', '?from=2024-06-02&to=2024-06-02', '?day=2024-06-01'];
    const before = await Promise.all(queries.map(q => s.get(`/v1/summary${q}`)));
    expect(before[0]).toMatchObject({ games: 5, ms: 15500, people: 7, abandoned: 1 });
    expect(before[7].before).toEqual({ games: 2, abandoned: 1 });

    expect(await purge(s.store, 730)).toBe(2);
    expect(await purge(s.store, 730)).toBe(0);
    const after = await Promise.all(queries.map(q => s.get(`/v1/summary${q}`)));
    expect(after.map(plain)).toEqual(before.map(plain));
    expect(after[0]).toMatchObject({ partial: false, firstDay: '2026-12-30', singleOnly: ['hours', 'week', 'languages'] });
    for (const table of ['games', 'bodies', 'seats', 'facts', 'options', 'asked', 'answers', 'questions']) {
      expect([table, s.store.db.prepare(`SELECT count(*) c FROM ${table}`).get().c]).toEqual([table, { games: 1, bodies: 1, seats: 2, facts: 1, options: 3 }[table] ?? 0]);
    }
    expect((await s.get('/v1/catalog')).games.quiz.versions).toEqual(['1.1.0']);
  });

  it('are left out, and said to be, when the totals cannot answer', async () => {
    await fill();
    await purge(s.store, 730);
    expect(await s.get('/v1/summary?language=sv')).toMatchObject({ games: 1, partial: true, firstDay: '2026-12-30' });
    expect(await s.get('/v1/summary?language=sv&from=2026-01-01')).toMatchObject({ games: 1, partial: false });
    expect(await s.get('/v1/games')).toMatchObject({ total: 1, partial: true, firstDay: '2026-12-30' });
    expect(await s.get('/v1/games?from=2026-01-01')).toMatchObject({ total: 1, partial: false });
  });

  it('keep the days within the limit, and take a late record on top', async () => {
    s.clock.now = Date.parse('2026-12-31T12:00:00Z');
    const edge = new Date(s.clock.now - 730 * DAY).toISOString().slice(0, 10);
    await s.post([old(edge), old('2024-06-01')]);
    await purge(s.store, 730);
    expect(s.store.firstDay()).toBe(edge);
    await s.post([old('2024-06-01', { ms: 60 })]);
    expect((await s.get('/v1/summary?to=2024-06-01')).games).toBe(2);   // one of each kind
    await purge(s.store, 730);
    expect(await s.get('/v1/summary?to=2024-06-01')).toMatchObject({ games: 2, ms: 540_060 });
  });

  it('are whole when the work is cut off in the middle', async () => {
    await fill();
    const before = plain(await s.get('/v1/summary'));
    s.store.db.exec("CREATE TRIGGER t BEFORE DELETE ON games WHEN old.day = '2024-06-02' BEGIN SELECT RAISE(ABORT, 'died'); END");
    await expect(purge(s.store, 730)).rejects.toThrow('died');
    expect(plain(await s.get('/v1/summary'))).toEqual(before);
    expect((await s.get('/v1/questions')).total).toBe(1);
    s.store.db.exec('DROP TRIGGER t');
    await purge(s.store, 730);
    expect(plain(await s.get('/v1/summary'))).toEqual(before);
  });
});

describe('the program', () => {
  const run = env => spawn(process.execPath, ['stats/server.js'], { cwd: path.resolve(import.meta.dirname, '../..'), env: { PATH: process.env.PATH, PORT: '0', STATS_DB: path.join(dir, 'data/stats.db'), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const ended = (child, out = { text: '' }) => new Promise(done => {
    for (const io of [child.stdout, child.stderr]) io.on('data', d => { out.text += d; });
    child.on('exit', code => done({ code, text: out.text }));
  });

  it('does not start without a token or with a strange limit', async () => {
    expect(await ended(run({}))).toMatchObject({ code: 1, text: expect.stringContaining('STATS_TOKEN') });
    expect(await ended(run({ STATS_TOKEN: 'x', KEEP_DAYS: '2 years' }))).toMatchObject({ code: 1, text: expect.stringContaining('KEEP_DAYS') });
  });

  it('stops cleanly and still knows everything after a start', async () => {
    const start = async () => {
      const child = run({ STATS_TOKEN: 'x', KEEP_DAYS: '99999' }), out = { text: '' };
      const end = ended(child, out);
      while (!/on port \d+/.test(out.text)) await new Promise(r => setTimeout(r, 20));
      return { child, end, url: `http://127.0.0.1:${/on port (\d+)/.exec(out.text)[1]}`, out };
    };
    const one = await start();
    const headers = { Authorization: 'Bearer x' };
    expect(await (await fetch(`${one.url}/v1/records`, { method: 'POST', headers, body: JSON.stringify({ records: [record()] }) })).json()).toMatchObject({ saved: 1 });
    one.child.kill('SIGTERM');
    expect(await one.end).toEqual({ code: 0, text: expect.not.stringContaining('Warning') });
    expect(fs.readdirSync(path.join(dir, 'data'))).toEqual(['stats.db']);   // closed: nothing left in the write-ahead log
    const two = await start();
    expect(await (await fetch(`${two.url}/v1/status`, { headers })).json()).toMatchObject({ records: 1 });
    two.child.kill('SIGTERM');
    await two.end;
  });

  it('refuses a database that is newer than itself', () => {
    const file = path.join(dir, 'new.db');
    const store = StatsStore.open(file);
    store.db.exec('PRAGMA user_version = 99');
    store.close();
    expect(() => StatsStore.open(file)).toThrow('version 99');
  });
});
