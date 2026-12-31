import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

const load = f => { const m = { exports: {} }; new Function('module', 'SH', readFileSync(new URL(f, import.meta.url), 'utf8'))(m, undefined); return m.exports; };
const kit = load('../../public/js/sense/together.js'), test = load('./client/lib/test-11-together.js');
const FIXTURES = new URL('../../tests/frontend/fixtures/', import.meta.url);
const read = f => JSON.parse(readFileSync(new URL(f, FIXTURES), 'utf8'));
const strokeFiles = readdirSync(new URL('ping-pong-strokes/', FIXTURES));

/** A recording as one long row of [ms, kind, numbers]: the takes of a file one after the other. */
function takesOf(file) {
  let end = 0;
  return read('ping-pong-strokes/' + file).takes.flatMap(t => {
    const first = t.rows[0][1], from = end;
    end += t.rows[t.rows.length - 1][1] - first + 400;
    return t.rows.map(r => [r[1] - first + from, r[0], ...r.slice(2)]);
  });
}
const checkOf = f => read('phone-checks/' + f).rows.map(r => [r[1], r[0], ...r.slice(2)]);
const recordings = [...strokeFiles.map(takesOf), checkOf('galaxy-s23.json'), checkOf('cheaper-samsung.json')];
function knocksIn(rows) {
  const out = [], feel = kit.knocks(k => out.push(k));
  rows.filter(r => r[1] === 'm').forEach(r => feel(r[0], r.slice(2, 5), r.slice(8, 11)));
  return out;
}
const seconds = rows => (rows[rows.length - 1][0] - rows[0][0]) / 1000;
/** A made-up random number, the same every time. */
function dice(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

describe('phones together, on recordings of real Android phones', () => {
  it('feels few knocks in racket strokes, and no bump when two recordings play side by side', () => {
    const all = recordings.map(knocksIn), minutes = recordings.reduce((n, r) => n + seconds(r), 0) / 60;
    expect(minutes).toBeGreaterThan(14);
    expect(all.flat().length / minutes).toBeLessThan(2);
    let found = 0;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) found += kit.bumps({ a: all[i], b: all[j] }, () => 60).length;
    expect(found).toBe(0);
  });

  it('finds a knock laid over a real hand that holds the phone', () => {
    // The hand is recorded, the knock is made up: one reading of 10 m/s2, as no real bump has been recorded yet.
    const hands = strokeFiles.flatMap(f => read('ping-pong-strokes/' + f).takes).filter(t => t.kind === 'none').map(t => t.rows.filter(r => r[0] === 'm').map(r => [r[1], 'm', ...r.slice(2)]));
    expect(hands.length).toBeGreaterThan(10);
    expect(hands.flatMap(knocksIn)).toEqual([]);
    const hit = hands.filter(rows => {
      const i = Math.floor(rows.length / 2), knocked = rows.map((r, n) => (n === i ? [r[0], 'm', r[2] + 10, ...r.slice(3)] : r));
      return knocksIn(knocked).some(k => k.t === rows[i][0]);
    });
    expect(hit.length).toBeGreaterThanOrEqual(hands.length - 1);           // a few of these hands were moving
  });

  it('sees no pouring in strokes, and no phone still while it is swung', () => {
    let pours = 0;
    recordings.forEach(rows => { const tilt = kit.pouring(() => { pours += 1; }, () => {}); rows.filter(r => r[1] === 'o').forEach(r => tilt(r[0], r[3], r[4])); });
    expect(pours).toBeLessThanOrEqual(2);
    const calm = kit.stillness();
    const swung = checkOf('galaxy-s23.json').filter(r => r[1] === 'm' && Math.hypot(...r.slice(8, 11)) > 200);
    expect(swung.length).toBeGreaterThan(50);
    expect(swung.every(r => calm(r[0], r.slice(2, 5), r.slice(8, 11)) == null)).toBe(true);
    // Hands that were told to hold still, those that did (most turned less than 7 degrees a second):
    const hands = strokeFiles.flatMap(f => read('ping-pong-strokes/' + f).takes).filter(t => t.kind === 'none').map(t => t.rows.filter(r => r[0] === 'm'))
      .filter(rows => rows.map(r => Math.hypot(...r.slice(8, 11))).sort((a, b) => a - b)[rows.length >> 1] < 7);
    expect(hands.length).toBeGreaterThan(7);
    const part = hands.map(rows => { const feel = kit.stillness(); return rows.filter(r => feel(r[1], r.slice(2, 5), r.slice(8, 11)) != null).length / rows.length; });
    expect(Math.min(...part)).toBeGreaterThan(0.4);        // the first 0.4 of 2.4 seconds never count
  });
});

describe('phones together, with made-up signals: these prove the maths and not the phones', () => {
  it('keeps the common clock inside its limit, on a slow and one-sided connection', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const roll = dice(seed * 77), truth = 1.767e12 + roll() * 1e6, c = kit.clock();
      for (let i = 0; i < 25; i++) {
        const asked = i * 95, there = 4 + 60 * roll() ** 3, back = 9 + 120 * roll() ** 2;      // there and back differ on purpose
        c.add(asked, asked + there + back, Math.floor(asked + there + truth));
      }
      expect(Math.abs(c.offset - truth)).toBeLessThanOrEqual(c.limit + 0.01);
      expect(c.limit).toBeLessThan(20);
      expect(c.result().ready).toBe(true);
    }
  });
  it('believes the newest answers when a clock was set', () => {
    const c = kit.clock();
    for (let i = 0; i < 20; i++) c.add(i * 100, i * 100 + 10, i * 100 + 5 + 1000);
    for (let i = 20; i < 60; i++) c.add(i * 100, i * 100 + 10, i * 100 + 5 + 3000);
    expect(Math.abs(c.offset - 3000)).toBeLessThan(6);
  });

  it('pairs knocks once, the closest first, and not over 130 ms', () => {
    const k = (...ts) => ts.map(t => ({ t, strength: 10 }));
    expect(kit.bumps({ a: k(1000, 5000), b: k(1020), c: k(1060) })).toMatchObject([{ a: 'a', b: 'b', apart: 20 }]);
    expect(kit.bumps({ a: k(1000), b: k(1090) })).toEqual([]);
    expect(kit.bumps({ a: k(1000), b: k(1090) }, () => 30)).toHaveLength(1);
    expect(kit.bumps({ a: k(1000), b: k(1140) }, () => 900)).toEqual([]);
  });
  it('takes neither shaking in one beat nor its beginning for a knock', () => {
    for (const hz of [1.5, 3, 5]) {
      const rows = Array.from({ length: 300 }, (_, i) => [i * 16.7, 'm', i < 60 ? 0 : 18 * Math.sin((i - 60) * 0.0167 * hz * 2 * Math.PI + 1.2), 0, 0, 0, 0, 0, 0, 0, 0]);
      expect(knocksIn(rows)).toEqual([]);
      const beats = [], feel = kit.shakes(t => beats.push(t));
      rows.forEach(r => feel(r[0], r.slice(2, 5)));
      expect(Math.abs(beats.length - 2 * hz * 4)).toBeLessThanOrEqual(2);
    }
  });

  it('knows the same beat from another one', () => {
    const roll = dice(5), beat = (gap, off, rough) => Array.from({ length: 8 }, (_, i) => 1000 + off + i * gap + (roll() - 0.5) * 2 * rough);
    const same = kit.alike(beat(600, 0, 40), beat(600, 20, 40));
    expect(same.score).toBeGreaterThan(0.6);
    expect(same.off).toBeGreaterThan(-20);
    expect(kit.alike(beat(600, 0, 10), beat(600, 300, 10)).score).toBe(0);
    expect(kit.alike(beat(600, 0, 10), beat(430, 0, 10)).score).toBeLessThan(0.5);
    expect(kit.alike([1, 2], [1, 2]).score).toBe(0);
    let by = 0;
    for (let i = 0; i < 200; i++) by += kit.alike(beat(600, 0, 0), beat(600, roll() * 600, 0)).score / 200;
    expect(by).toBeLessThan(0.4);                          // chance: far under the 50 % that counts in the test
  });

  it('pours only what is tipped over the top and stays there, into a phone that is flat', () => {
    const pours = [], levels = [], tilt = kit.pouring((t, e) => pours.push([t, e]), (a, b) => levels.push([a, b]));
    for (let t = 0; t < 1000; t += 16) tilt(t, 40, 0);
    for (let t = 1000; t < 1800; t += 16) tilt(t, 40 - Math.min(100, (t - 1000) / 4), 0);
    expect(pours).toHaveLength(1);
    expect(pours[0][1]).toBe('up');
    for (let t = 1800; t < 2400; t += 16) tilt(t, 3, 2);
    expect(levels[levels.length - 1][1]).toBe(null);
    const p = { id: 'a', t: 1000, edge: 'up' };
    expect(kit.caught(p, { a: [[0, null]], b: [[1200, 1300]], c: [[1400, null]] }, 2000)).toEqual({ to: 'c', ms: 400 });
    expect(kit.caught(p, { b: [[1200, 1300]] }, 2000)).toBe(null);
    expect(kit.caught(p, { b: [[1200, 1300]] }, 4000)).toEqual({ to: null, ms: 0 });
  });

  it('follows a finger from one screen onto the other', () => {
    const outs = [], intos = [], move = kit.edges((t, edge, pos) => outs.push({ id: 'a', t, edge, pos }), (t, edge, pos) => intos.push({ id: 'b', t, edge, pos }));
    const swipe = (from, x0, x1) => { move('down', 1, from, x0, 300, 400, 800); for (let i = 1; i <= 8; i++) move('move', 1, from + i * 16, x0 + (x1 - x0) * i / 8, 300, 400, 800); move('up', 1, from + 140, x1, 300, 400, 800); };
    swipe(1000, 150, 385);
    swipe(1300, 12, 200);
    expect(outs).toMatchObject([{ edge: 'right' }]);
    expect(intos).toMatchObject([{ t: 1300, edge: 'left' }]);
    expect(kit.across(outs[0], intos)).toMatchObject({ from: 'a', to: 'b', edge: 'right', shift: 0 });
    expect(kit.across({ ...outs[0], t: 100 }, intos)).toBe(null);
    expect(kit.across({ ...outs[0], edge: 'left' }, intos)).toBe(null);
  });

  it('packs notes that fit through the rules of Sensor Lab, and reads only numbers', async () => {
    const rules = (await import('./rules.js')).default, t = 1767139200123.45;
    const knocks = kit.pack(Array.from({ length: 8 }, (_, i) => [t + i * 260, 123.45])), beats = kit.pack(Array.from({ length: 12 }, (_, i) => [t + i * 600]));
    let state = rules.setup({ players: ['a', 'b'] });
    state = rules.actions.testLive(state, { playerId: 'a', test: 'together', live: { knocks, beats, begin: '1767139200123' } }).state;
    expect(state.tests.a).toMatchObject({ knocks, beats, begin: '1767139200123' });
    expect(kit.unpack(knocks)[7]).toEqual([t + 7 * 260, 123.45]);
    expect(kit.unpack('5:,<b>:1,7:x')).toEqual([[5, null], [7, null]]);
    // The common clock rests on this answer.
    state = rules.actions.sensorUpdate(state, { playerId: 'b', seq: 41 }).state;
    expect(state.sensors.b.seq).toBe(41);
    expect(Math.abs(state.sensors.b.serverTs - Date.now())).toBeLessThan(1000);
  });
});

describe('phones together, the Lab test', () => {
  const { planOf, stepAt, pairUp, mateOf, score } = test.parts;
  it('takes 45 seconds, about 20 with the search in the short version', () => {
    expect(planOf(false).at(-1).to).toBe(45000);
    expect(planOf(true).at(-1).to + 3500).toBeLessThanOrEqual(20000);
    expect(planOf(false).map(s => s.cues.length)).toEqual([0, 7, 4, 7, 0, 2]);
    expect(stepAt(planOf(false), 11000).id).toBe('bump');
    expect(stepAt(planOf(false), 50000)).toBe(null);
  });
  it('puts phones in twos', () => {
    expect(pairUp([0, 2, 5])).toBe('0-2');
    expect(mateOf('0-2,3-5', 5)).toEqual({ mate: 3, first: false });
    expect(mateOf('0-2', 5)).toBe(null);
    expect(mateOf(undefined, 0)).toBe(null);
  });
  it('counts missed bumps and those nobody asked for', () => {
    const plan = planOf(false), c = plan.find(s => s.id === 'bump').cues;
    expect(score(plan, [3000, c[0] + 200, c[0] + 700, c[2] + 100, 25000, 40000])).toEqual({ hits: 2, of: 4, wrong: 2 });
  });
  it('gives a verdict and one line for every result', () => {
    const r = { clock: 12, bumps: 4, bumpsof: 4, wrongbumps: 0, apart: 14, told: 150, beat: 80, shake: 70, pours: 2, poursof: 2, swipes: 2, swipesof: 2, still: true, motion: true };
    expect(test.verdict(r)).toBe('good');
    expect(test.verdict({ ...r, wrongbumps: 1 })).toBe('usable');
    expect(test.verdict({ ...r, bumps: 0 })).toBe('usable');
    expect(test.verdict({ ...r, clock: 90 })).toBe('no');
    expect(test.verdict({ alone: true })).toBe('no');
    expect(test.sum(r)).toContain('bumps 4 of 4');
    expect(test.sum({ alone: true })).toContain('second phone');
    expect(test.sum({ error: 'x' })).toBe('x');
  });
});
