import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import { setupPhoneCheckRoutes, cleanPhoneCheck, listPhoneChecks, readPhoneCheck } from '../../src/transport/phone-check-routes.js';

const rows = Array.from({ length: 6000 }, (_, i) => (i % 2 ? ['o', i * 8, 359.99, -89.99, 12.34] : ['m', i * 8, 1, 2, 3, 4, 5, 6, null, null, null]));
const rooms = { LABS: { gameType: 'sensor-lab' }, QUIZ: { gameType: 'quiz' } };
let dir, server, url;

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'phone-check-'));
  const app = express();
  app.use(express.json());                               // as in src/server.js
  setupPhoneCheckRoutes(app, { getRoom: code => rooms[code] || null }, { dir });
  await new Promise(done => { server = app.listen(0, '127.0.0.1', done); });
  url = `http://127.0.0.1:${server.address().port}/api/phone-check/`;
});
afterAll(async () => { await new Promise(done => server.close(done)); await rm(dir, { recursive: true, force: true }); });
const post = (code, body) => fetch(url + code, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body });

describe('saving a phone check', () => {
  it('saves a whole recording from a Sensor Lab room, and nothing that was not asked for', async () => {
    const body = JSON.stringify({ phone: 'Android 16, Chrome <b>', name: 'Ann', code: 'LABS', result: { verdict: 'good', share: 1, 'Bad Key': 1 }, steps: [{ id: 'still', from: 0 }], rows });
    expect(body.length).toBeGreaterThan(100_000);
    expect((await post('labs', body)).status).toBe(200);
    const files = await readdir(dir);
    expect(files).toHaveLength(1);
    const saved = JSON.parse(await readFile(path.join(dir, files[0]), 'utf8'));
    expect(Object.keys(saved)).toEqual(['day', 'phone', 'steps', 'result', 'rows']);
    expect(saved.phone).toBe('Android 16, Chrome b');
    expect(saved.result).toEqual({ verdict: 'good', share: 1 });
    expect(saved.rows).toHaveLength(6000);
    expect(saved.rows[0].slice(-3)).toEqual([null, null, null]);       // no gyro is not the same as a still one
  });

  it('gives a recording back by its own name, and no other file', async () => {
    const [name] = await listPhoneChecks(dir);
    expect((await readPhoneCheck(name, dir)).rows).toHaveLength(6000);
    await writeFile(path.join(dir, 'secret.json'), '{}');
    expect(await listPhoneChecks(dir)).toEqual([name]);
    for (const other of ['secret.json', `../${path.basename(dir)}/${name}`, '2026-01-01-00000000.json']) expect(await readPhoneCheck(other, dir)).toBeNull();
    await rm(path.join(dir, 'secret.json'));
    expect(await listPhoneChecks(path.join(dir, 'none'))).toEqual([]);
  });

  it('takes what another test found out: plain facts and rows, without long texts or odd names', () => {
    const check = cleanPhoneCheck({ test: 'probe', phone: 'Android', result: { motion: 60 }, facts: { has: { camera: true, 'x y': 1 }, tones: [{ hz: 18000, over: 22.123 }], url: '<b>hi</b>' + 'x'.repeat(99), deep: { a: { b: { c: { d: { e: 1 } } } } } }, rows: [['t', 1, 2], ['tt', 1], 'x'], name: 'Ann' });
    expect(check).toMatchObject({ test: 'probe', phone: 'Android', result: { motion: 60 }, facts: { has: { camera: true }, tones: [{ hz: 18000, over: 22.12 }] }, rows: [['t', 1, 2]] });
    expect(check.facts.has).toEqual({ camera: true });
    expect(check.facts.url).toHaveLength(60);
    expect(JSON.stringify(check)).not.toMatch(/Ann|<|"e"/);
    expect(cleanPhoneCheck({ test: '../x', rows: [] })).toBeNull();
    let most = 0; const count = v => { most += 1; if (v && typeof v === 'object') Object.values(v).forEach(count); };
    count(cleanPhoneCheck({ test: 'big', facts: Array(40).fill(Array(40).fill(Array(40).fill(1))) }).facts);
    expect(most).toBeLessThan(20000);
  });

  it('refuses other rooms and anything that is no recording', async () => {
    expect((await post('QUIZ', JSON.stringify({ rows }))).status).toBe(404);
    expect((await post('NONE', JSON.stringify({ rows }))).status).toBe(404);
    expect((await post('LABS', 'hello')).status).toBe(400);
    expect((await post('LABS', JSON.stringify({ rows: [['x', 1]] }))).status).toBe(400);
    expect(cleanPhoneCheck({ rows: Array(13000).fill(['o', 1, 2, 3, 4]) }).rows).toHaveLength(12000);
    expect(await readdir(dir)).toHaveLength(1);
  });

  it('stops an address that sends too many', async () => {
    const answers = [];
    for (let i = 0; i < 14; i++) answers.push((await post('NONE', 'x')).status);
    expect(answers.at(-1)).toBe(429);
    expect((await post('LABS', JSON.stringify({ rows }))).status).toBe(429);
    expect(await readdir(dir)).toHaveLength(1);
  });
});
