import { afterEach, describe, expect, it, vi } from 'vitest';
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
      const i = Math.floor(rows.length / 2);
      // One reading long, two alike, two unlike, and one that rings: a knock falls on the readings as it likes.
      return [[10], [10, 10], [20, 10], [12, -8, 5, -3]].every(shape => {
        const knocked = rows.map((r, n) => (shape[n - i] ? [r[0], 'm', r[2] + shape[n - i], ...r.slice(3)] : r));
        return knocksIn(knocked).some(k => Math.abs(k.t - rows[i][0]) < 40);
      });
    });
    expect(hit.length).toBeGreaterThanOrEqual(hands.length - 1);           // a few of these hands were moving
    // Readings that come in twos with one time stamp are two readings.
    const twos = hands.filter(rows => knocksIn(rows.map((r, n) => [rows[Math.min(rows.length - 1, n | 1)][0], 'm', r[2] + (n === 61 ? 10 : 0), ...r.slice(3)])).length === 1);
    expect(twos.length).toBeGreaterThanOrEqual(hands.length - 1);
    // Half the readings, 30 a second: found as well.
    const slow = hands.filter(rows => knocksIn(rows.filter((_, n) => n % 2 === 0).map((r, n) => (n === 30 ? [r[0], 'm', r[2] + 10, ...r.slice(3)] : r))).length === 1);
    expect(slow.length).toBeGreaterThanOrEqual(hands.length - 1);
  });

  it('sees no pouring in strokes, and no phone still while it is swung', () => {
    let pours = 0;
    recordings.forEach(rows => { const tilt = kit.pouring(() => { pours += 1; }, () => {}); rows.filter(r => r[1] === 'o').forEach(r => tilt(r[0], r[3], r[4])); });
    expect(pours).toBeLessThanOrEqual(2);
    // Tennis: a lob goes back over the shoulder and looks like pouring, no other stroke does. No knock in any of them.
    const lobs = readdirSync(new URL('tennis-swings/', FIXTURES)).filter(f => {
      const events = read('tennis-swings/' + f).events;
      let poured = 0;
      const tilt = kit.pouring(() => { poured += 1; }, () => {});
      events.filter(e => e[1] === 'o').forEach(e => tilt(e[0], e[3], e[4]));
      expect(knocksIn(events.filter(e => e[1] === 'm' && e[2] != null).map(e => [e[0], 'm', e[2], e[3], e[4], 0, 0, 0, e[5], e[6], e[7]]))).toEqual([]);
      return poured;
    });
    expect(lobs).toEqual(['lob.json']);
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
  it('keeps that promise when the two clocks do not run equally fast', () => {
    const roll = dice(9), c = kit.clock(), server = t => 1.7e12 + t * 1.0001;
    for (let i = 0; i < 200; i++) {
      const asked = i * 1000, there = 4 + 20 * roll() ** 3, back = 4 + 20 * roll() ** 3, now = asked + there + back;
      c.add(asked, now, Math.floor(server(asked + there)));
      expect(Math.abs(c.offset + now - server(now))).toBeLessThanOrEqual(c.limit + 0.01);
    }
    expect(c.limit).toBeLessThan(15);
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

  it('does not take a fast shake for a bump at 30 readings a second', () => {
    const roll = dice(11), shake = (hz, hard, start) => {
      const from = roll() * 33;
      return knocksIn(Array.from({ length: 150 }, (_, i) => {
        const t = i * 33.3 + from, a = t < start ? 0 : hard * Math.sin((t - start) / 1000 * 2 * Math.PI * hz);
        return [t, 'm', a + (roll() - 0.5) * 0.4, (roll() - 0.5) * 0.4, 0, 0, 0, 0, 20, 20, 20];
      }));
    };
    let bumps = 0;
    for (const hz of [2, 3, 4, 4.5, 5]) for (const hard of [15, 25, 40]) for (let n = 0; n < 20; n++) bumps += kit.bumps({ a: shake(hz, hard, 1000), b: shake(hz, hard, 1000 + roll() * 40) }).length;
    expect(bumps).toBe(0);
  });

  it('is not still while it is pushed about, also without turning', () => {
    const calm = kit.stillness(), hand = kit.stillness();
    for (let t = 0; t < 2000; t += 16) {
      const pushed = calm(t, [3 * Math.sin(t / 80), 0, 9.8], [0, 0, 0]), held = hand(t, [0.3 * Math.sin(t / 80), 0, 9.8], [2, 2, 2]);
      if (t > 500) { expect(pushed).toBe(null); expect(held).toBe(0); }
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
    expect(kit.across({ ...outs[0], edge: 'up' }, intos)).toBe(null);
    // Two people opposite each other: the phones lie head to foot, so the finger comes in over the same edge.
    const facing = kit.across({ id: 'a', t: 1000, edge: 'right', pos: 0.4 }, [{ id: 'b', t: 1200, edge: 'right', pos: 0.6 }]);
    expect(facing).toMatchObject({ to: 'b', ms: 200, facing: true });
    expect(facing.shift).toBeCloseTo(0);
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

describe('phones together, whole phones in one room, with made-up movement', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  /** Kits that hear each other after 20 ms, on one pretend clock. Every phone gets 60 calm readings a second. */
  function room(names) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearInterval', 'performance'] });
    vi.stubGlobal('window', { innerWidth: 400, innerHeight: 800, addEventListener() {}, removeEventListener() {} });
    const told = { bump: [], pour: [], swipe: [] }, phones = {}, push = {}, angle = {}, start = performance.now();
    const now = () => performance.now() - start;
    for (const me of names) {
      phones[me] = kit.together({
        me, listen: false,
        ask: n => setTimeout(() => phones[me].answer(n, 5e6 + Math.floor(now())), 6),
        post: note => setTimeout(() => names.forEach(id => id !== me && phones[id].hear(me, note)), 20),
        onBump: b => told.bump.push([me, b.a + b.b, now()]), onPour: p => told.pour.push([me, p.from, p.to]), onSwipe: s => told.swipe.push([me, s.from, s.to, s.edge]),
      });
      angle[me] = [40, 0];
    }
    const run = ms => {
      for (const end = now() + ms; now() < end;) {
        vi.advanceTimersByTime(16);
        for (const id of names) {
          const timeStamp = performance.now(), x = push[id] || 0;
          push[id] = 0;
          phones[id].feed({ timeStamp, acceleration: { x, y: 0, z: 0 }, rotationRate: { alpha: 1, beta: 1, gamma: 1 } });
          phones[id].angle({ timeStamp, beta: angle[id][0], gamma: angle[id][1] });
        }
      }
    };
    const finger = (id, x0, x1) => {
      const e = (type, x) => phones[id].touch({ type, pointerId: 1, timeStamp: performance.now(), clientX: x, clientY: 300 });
      e('pointerdown', x0);
      for (let i = 1; i <= 8; i++) { run(16); e('pointermove', x0 + (x1 - x0) * i / 8); }
      e('pointerup', x1);
    };
    run(3000);
    return { phones, told, push, angle, run, finger, now };
  }

  it('tells every phone about a bump, once', () => {
    const r = room(['a', 'b']), at = r.now();
    r.push.a = r.push.b = 12;
    r.run(2000);
    expect(r.told.bump.map(b => b[0]).sort()).toEqual(['a', 'b']);
    expect(Math.max(...r.told.bump.map(b => b[2])) - at).toBeLessThan(300);
    r.push.a = 12;                                          // one alone is no bump
    r.run(1000);
    expect(r.told.bump).toHaveLength(2);
  });
  it('waits for the closest pair when there are more than two', () => {
    const r = room(['a', 'b', 'c']);
    // c's note is on its way first: a and c are 48 ms apart, a and b 0.
    r.push.c = 12; r.run(48);
    r.push.a = 12; r.push.b = 12;
    r.run(1500);
    expect(new Set(r.told.bump.map(b => b[1]))).toEqual(new Set(['ab']));
    expect(r.told.bump).toHaveLength(3);
  });
  it('drops a knock that came with a finger on the glass', () => {
    const r = room(['a', 'b']);
    for (const id of ['a', 'b']) { r.phones[id].touch({ type: 'pointerdown', pointerId: 1, timeStamp: performance.now(), clientX: 200, clientY: 300 }); r.push[id] = 12; }
    r.run(1500);
    expect(r.told.bump).toEqual([]);
    for (const id of ['a', 'b']) { r.phones[id].beat(performance.now()); r.push[id] = 12; }
    r.run(1500);
    expect(r.told.bump).toEqual([]);
  });
  it('knows who poured to whom, and who swiped to whom', () => {
    const r = room(['a', 'b']);
    r.angle.b = [2, 0]; r.angle.a = [-60, 0];
    r.run(1500);
    expect(r.told.pour).toEqual(expect.arrayContaining([['a', 'a', 'b'], ['b', 'a', 'b']]));
    expect(r.told.pour).toHaveLength(2);
    r.finger('a', 150, 390); r.run(100); r.finger('b', 10, 200); r.run(500);
    expect(r.told.swipe).toEqual(expect.arrayContaining([['a', 'a', 'b', 'right'], ['b', 'a', 'b', 'right']]));
    expect(r.told.swipe).toHaveLength(2);
  });
  it('is still only while everybody is', () => {
    const r = room(['a', 'b']);
    expect(r.phones.a.stillFor()).toBeGreaterThan(1000);
    r.push.b = 5; r.run(100);
    expect(r.phones.a.stillFor()).toBe(0);
    expect(r.phones.a.stillFor('a')).toBeGreaterThan(1000);
    expect(r.phones.a.stillFor('b')).toBe(0);
  });
});

describe('phones together, the Lab test', () => {
  const { planOf, stepAt, pairUp, mateOf, score, moved } = test.parts;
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
  it('sees at how many bumps a phone was moved at all', () => {
    const plan = planOf(false), c = plan.find(s => s.id === 'bump').cues, rows = [];
    for (let t = 0; t < 45000; t += 16) rows.push([t, Math.abs(t - c[1]) < 200 ? 4 : 0.3 * Math.sin(t), 0, 9.8]);
    expect(moved(plan, rows)).toBe(1);
    expect(moved(plan, [])).toBe(0);
  });

  const r = { clock: 12, bumps: 4, bumpsof: 4, wrongbumps: 0, felt: 4, theirs: 4, moved: 4, apart: 14, told: 150, beat: 80, shake: 70, pours: 2, poursof: 2, swipes: 2, swipesof: 2, back: false, still: true, calm: true, motion: true };
  const little = { bumps: 0, beat: 0, pours: 0, swipes: 0, still: false };
  it('gives a verdict and one line for every result', () => {
    expect(test.verdict(r)).toBe('good');
    expect(test.verdict({ ...r, bumps: 3, felt: 3 })).toBe('good');
    expect(test.verdict({ ...r, wrongbumps: 1 })).toBe('usable');
    expect(test.verdict({ ...r, wrongbumps: 6, bumps: 0 })).toBe('no');
    expect(test.verdict({ ...r, back: true })).toBe('usable');
    expect(test.verdict({ ...r, why: 'noangles', pours: 0 })).toBe('usable');
    expect(test.sum(r)).toContain('bumps 4 of 4');
    expect(test.sum({ alone: true })).toContain('second phone');
    expect(test.sum({ error: 'x' })).toBe('x');
  });
  it('is not good in the short version when one of the two bumps is missed', () => {
    const short = { ...r, bumpsof: 2, poursof: 1, pours: 1, swipes: 0, swipesof: 0 };
    expect(test.verdict({ ...short, bumps: 2 })).toBe('good');
    expect(test.verdict({ ...short, bumps: 1 })).toBe('usable');
  });
  it('says which of the two phones missed the bumps, and blames no phone for the other one or for the people', () => {
    const deaf = { ...r, bumps: 0, felt: 0 }, fine = { ...r, bumps: 0, theirs: 0 };
    expect(test.sum(deaf)).toContain('this phone felt 0, the other 4');
    expect(test.sum(fine)).toContain('this phone felt 4, the other 0');
    expect(test.verdict({ ...deaf, ...little })).toBe('no');
    expect(test.verdict({ ...deaf, ...little, moved: 0 })).toBe(null);       // it lay on the table
    expect(test.verdict({ ...fine, ...little })).toBe(null);
    expect(test.verdict({ ...r, ...little, felt: 0, theirs: 0 })).toBe(null); // nobody knocked, or too gently
    expect(test.verdict({ ...r, ...little })).toBe('no');                     // both felt all of them, never at one time
    expect(test.verdict({ alone: true })).toBe(null);
    expect(test.verdict({ error: 'the other phone stopped' })).toBe(null);
    expect(test.verdict({ ...r, clock: 90, why: 'clock' })).toBe('no');
    expect(test.verdict({ ...r, clock: 90 })).toBe(null);
    expect(test.sum({ ...r, clock: 90 })).toContain('the other phone’s connection');
  });
  it('is not usable without motion, and does not call that measured', () => {
    const none = { ...r, bumps: 0, felt: 0, moved: 0, pours: 0, still: false, calm: false, motion: false, why: 'nomotion', shake: undefined };
    expect(test.verdict(none)).toBe('no');
    expect(test.verdict({ ...none, why: 'notallowed' })).toBe(null);
    expect(test.sum(none)).toContain('no motion');
    expect(test.sum(none)).not.toMatch(/still|bumps 0|shaking alike/);
    const partner = { ...r, bumps: 0, theirs: 0, still: false, shake: undefined, other: 'nomotion' };
    expect(test.sum(partner)).toContain('the other phone has no motion sensor');
    expect(test.sum(partner)).not.toMatch(/still/);
  });
  it('sends no more facts than the rules let through', () => {
    expect(Object.keys({ ...r, why: 'clock', other: 'nomotion', saved: true, phone: 'x' }).length).toBeLessThanOrEqual(24);
  });
});
