// About two years of games. The limits are wide, because the machine that runs the tests is often busy.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { checkRecord } from '../../src/stats/record.js';
import { CATALOG, makeRecords } from '../../stats/scripts/fill.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NOW, startService } from './help.js';

let s, dir, records;
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stats-'));
  s = await startService({ file: path.join(dir, 'stats.db') });
  s.store.db.exec('PRAGMA synchronous = OFF');
  // Mostly tennis, so that the numbers of one game have much to read
  let t = performance.now();
  records = [...makeRecords(12_000, { days: 700, end: NOW }), ...makeRecords(8_000, { days: 700, end: NOW, seed: 2, only: 'tennis' })];
  console.log('gen', performance.now() - t); t = performance.now();
  s.store.saveCatalog(CATALOG);
  for (let i = 0; i < records.length; i += 100) s.store.add(records.slice(i, i + 100));
  console.log('add', performance.now() - t);
}, 60_000);
afterAll(async () => {
  await s.stop();
  fs.rmSync(dir, { recursive: true });
});

it('made-up records follow the agreement and are the same each time', () => {
  expect(records.map(checkRecord).filter(Boolean)).toEqual([]);
  expect(s.store.count()).toBe(20_000);
  expect(makeRecords(50, { end: NOW })).toEqual(makeRecords(50, { end: NOW }));
});

it.each(['summary', 'games?sort=ms&robot=Turbo', 'questions', 'questions?sort=medianMs', 'questions?nobody=1&language=sv', 'questions/demo_5', 'computer', 'facts?game=tennis', 'facts?game=tennis&by=option:length', 'catalog'])('%s answers fast', async at => {
  await s.get(`/v1/${at}`);
  const start = performance.now();
  await s.get(`/v1/${at}`);
  const ms = performance.now() - start;
  if (process.env.SHOW_SPEED) console.log(at, Math.round(ms));
  expect(ms).toBeLessThan(1000);
});

it('agrees with a plain count of the same records', async () => {
  const tennis = records.filter(r => r.game === 'tennis' && r.end === 'finished' && r.level === 'hard');
  const values = tennis.map(r => r.facts.points).sort((a, b) => a - b), mid = (values.length - 1) / 2;
  const { games, facts } = await s.get('/v1/facts?game=tennis&end=finished&level=hard');
  expect(games).toBe(tennis.length);
  expect(facts[0]).toMatchObject({ key: 'points', count: values.length, median: (values[Math.floor(mid)] + values[Math.ceil(mid)]) / 2 });
  const answers = records.filter(r => r.game === 'quiz').flatMap(r => r.questions).filter(q => q.key === 'demo_7').flatMap(q => q.answers);
  expect(await s.get('/v1/questions/demo_7?game=quiz')).toMatchObject({ answers: answers.length, wrong: answers.filter(a => !a.right).length });
});
