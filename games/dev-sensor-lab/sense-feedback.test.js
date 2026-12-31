import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

const load = f => { const m = { exports: {} }; new Function('module', 'SH', readFileSync(new URL(f, import.meta.url), 'utf8'))(m, undefined); return m.exports; };
const json = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const kit = load('../../public/js/sense/feedback.js'), test = load('./client/lib/test-12-feedback.js');
const { score, way, camera, outcome, CUES } = test.parts;
const FIX = '../../tests/frontend/fixtures/';

/** Numbers that look random but are the same in every run. */
function dice(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

describe('which feedback a game gets', () => {
  const all = { buzz: true, sound: true, light: true };

  it('buzzes alone for a small hit when the person felt it in the Lab', () => {
    const works = { buzz: true, from: 10 };
    expect(kit.plan('hit', 0.3, all, works, {})).toEqual({ buzz: true, sound: false, light: false });
    expect(kit.plan('win', 1, all, works, {})).toEqual({ buzz: true, sound: true, light: false });
    expect(kit.plan('hit', 0.9, all, works, {}).light).toBe(true);
  });
  it('never relies on a buzz that is shorter than the shortest one that was felt', () => {
    for (const from of [10, 20, 40, 60, 80]) for (const [kind, strength] of [['tick', 0], ['hit', 0], ['hit', 0.3], ['hit', 0.5], ['hit', 1]]) {
      const ms = kit.buzzOf(kind, strength, from)[0], p = kit.plan(kind, strength, all, { buzz: true, from, sound: true }, {});
      expect(p.sound, `${kind} ${strength}: ${ms} ms, felt from ${from}`).toBe(ms < from);
      if (from <= kit.STRETCH) expect(ms).toBeGreaterThanOrEqual(from);
    }
    expect(kit.buzzOf('tick', 0, 80)).toEqual([kit.STRETCH]);
    // Felt, but nobody knows from which length: a short buzz gets light as well.
    expect(kit.plan('tick', 0, all, { buzz: true }, {}).light).toBe(true);
  });
  it('adds light when nobody has said that the buzz is felt', () => {
    expect(kit.plan('tick', 0, all, {}, {})).toEqual({ buzz: true, sound: false, light: true });
  });
  it('gives sound in place of a buzz that is missing or was not felt', () => {
    expect(kit.plan('tick', 0, { ...all, buzz: false }, {}, {})).toEqual({ buzz: false, sound: true, light: true });
    expect(kit.plan('tick', 0, all, { buzz: false, sound: true }, {})).toEqual({ buzz: true, sound: true, light: false });
  });
  it('gives only light when that is all there is, and does what the game says', () => {
    expect(kit.plan('hit', 0.1, { light: true }, {}, {})).toEqual({ buzz: false, sound: false, light: true });
    expect(kit.plan('win', 1, all, {}, { sound: false, light: false })).toEqual({ buzz: true, sound: false, light: false });
    expect(kit.plan('tick', 0, all, { buzz: true, from: 10 }, { sound: true }).sound).toBe(true);
  });

  it('buzzes longer for a harder hit, and never too short to start the motor', () => {
    const ms = [0, 0.5, 1].map(s => kit.buzzOf('hit', s)[0]);
    expect(ms[0]).toBeLessThan(ms[1]);
    expect(ms[1]).toBeLessThan(ms[2]);
    for (const kind of ['tick', 'hit', 'warn', 'win']) expect(Math.min(...kit.buzzOf(kind, 0))).toBeGreaterThanOrEqual(10);
    expect(kit.buzzOf('hit', NaN)).toEqual(kit.buzzOf('hit', 0.5));
  });
  it('does not let a tick cut off a win', () => {
    const pass = kit.gate();
    expect([pass('win', 360, 0), pass('tick', 12, 100), pass('hit', 40, 200), pass('tick', 12, 400), pass('win', 360, 405)]).toEqual([true, false, false, true, true]);
  });

  it('does not let a soft hit cut off a hard one, but a later or harder one goes on', () => {
    const pass = kit.gate();
    expect([pass('hit', 60, 0), pass('hit', 17, 10), pass('hit', 17, 50), pass('hit', 60, 55)]).toEqual([true, false, true, true]);
  });

  it('makes sounds that start at once, stay within bounds and end in silence', () => {
    for (const kind of ['tick', 'hit', 'warn', 'win']) {
      const s = kit.samples(kind, 48000), top = Math.max(...s.map(Math.abs));
      expect(top, kind).toBeGreaterThan(0.2);
      expect(top, kind).toBeLessThan(1);
      expect(Math.max(...s.slice(0, 240).map(Math.abs)), kind).toBeGreaterThan(0.1);   // heard within 5 ms
      expect(Math.abs(s[0]), kind).toBeLessThan(0.01);
      expect(Math.abs(s.at(-1)), kind).toBeLessThan(0.01);
    }
  });
});

describe('the motor, felt by the motion sensor', () => {
  const LONG = kit.CODE.length * kit.CELL + 200;

  // MADE UP: a hand at rest, and a motor at `hz` read by a sensor 60 times a second at slightly uneven moments.
  function made(hz, size, seed = 1, late = 40) {
    const r = dice(seed), rows = [];
    for (let t = 0; t < LONG; t += 16.67) {
      const at = t + (r() - 0.5) * 2, on = kit.CODE[Math.floor((at - late) / kit.CELL)] === '1' && at >= late;
      const shake = on ? size * Math.sin(2 * Math.PI * hz * at / 1000) : 0, noise = () => (r() - 0.5) * 0.12;
      rows.push([at, noise() + shake, 5 + noise(), 8 + noise() + shake / 2]);
    }
    return rows;
  }

  it('is found in made-up readings, also when the motor runs close to three times the rate of the sensor', () => {
    for (const hz of [150, 175, 181, 235]) expect(kit.shaken(made(hz, 0.6)).score, hz + ' Hz').toBeGreaterThan(kit.SHAKES);
    expect(Math.abs(kit.shaken(made(175, 0.6)).late - 40)).toBeLessThanOrEqual(20);
  });
  it('is not found when a made-up sensor smooths it away', () => {
    for (let seed = 1; seed < 60; seed++) expect(kit.shaken(made(175, 0, seed)).score).toBeLessThan(kit.SHAKES);
  });
  it('is not found in the recordings of three real phones that were swung softly, hard and as a racket, with no buzz at all', () => {
    const sets = [];
    for (const f of ['cheaper-samsung', 'galaxy-s23']) sets.push(json(FIX + `phone-checks/${f}.json`).rows);
    for (const f of readdirSync(new URL(FIX + 'ping-pong-strokes/', import.meta.url))) sets.push(...json(FIX + 'ping-pong-strokes/' + f).takes.map(t => t.rows));
    let tried = 0, worst = 0;
    for (const all of sets) {
      const rows = all.filter(r => r[0] === 'm' && r[5] != null).map(r => [r[1], r[5], r[6], r[7]]);
      if (!rows.length) continue;
      for (let from = rows[0][0]; from + 3000 <= rows.at(-1)[0]; from += 100) {
        const s = kit.shaken(rows.filter(r => r[0] >= from && r[0] < from + LONG).map(r => [r[0] - from, r[1], r[2], r[3]]));
        if (!s) continue;
        tried += 1; worst = Math.max(worst, s.score);
      }
    }
    expect(tried).toBeGreaterThan(100);
    expect(worst).toBeLessThan(kit.SHAKES - 1);
  });
  it('says nothing with too few readings, and its pattern is the code', () => {
    expect(kit.shaken([])).toBe(null);
    const p = kit.codePattern();
    expect(p.reduce((a, b) => a + b)).toBe(kit.CODE.length * kit.CELL);
    expect(p.map((ms, i) => (i % 2 ? '0' : '1').repeat(ms / kit.CELL)).join('')).toBe(kit.CODE);
    expect(p.length).toBeLessThan(99);              // Chrome cuts a longer one
  });
});

// All taps, answers and camera pictures from here on are MADE UP: nobody has done this test yet.
describe('what the person noticed', () => {
  const cues = [['buzz', 10], ['light'], ['buzz', 40], ['sound'], ['buzz', 20], ['light'], ['buzz', 80], ['sound']].map(([kind, ms], i) => ({ kind, ms: ms || 0, at: i * 1200 }));
  const all = cues.map(c => c.at + 250);

  it('counts what was noticed and how late, and finds the shortest buzz that is always felt', () => {
    const s = score(cues, all.slice(1));
    expect(s.buzz).toEqual({ asked: 4, noticed: 3, took: 250 });
    expect(s).toMatchObject({ wrong: 0, sure: true, shortest: 20, works: { buzz: true, sound: true } });
  });
  it('takes a tap that is too quick, too late or one too many for a false one', () => {
    const s = score(cues, [...all, all[2] + 400, 1200 + 30, 7 * 1200 + 1000].sort((a, b) => a - b));
    expect(s.wrong).toBe(3);
    expect(s.sure).toBe(false);
  });
  it('believes nothing from somebody who does not even tap at a flash', () => {
    const s = score(cues, []);
    expect(s).toMatchObject({ sure: false, shortest: null, works: { buzz: false, sound: false } });
  });
  it('does not call a length felt when it was missed, or when most of the longer ones were', () => {
    expect(score(cues, all.filter((_t, i) => i !== 6 && i !== 4)).shortest).toBe(null);     // 10 and 40 felt, 20 and 80 not
    expect(score(cues, all.filter((_t, i) => i !== 6)).shortest).toBe(10);                  // only the longest missed: not the motor
  });
});

describe('the way to the TV', () => {
  const p = (line, total, held) => ({ line, total, held, drawn: held });
  it('takes the time in the TV page off the way there and back, and halves the rest', () => {
    expect(way([p('fast', 40, 30), p('fast', 42, 30), p('fast', 60, 30), p('relay', 70, 30), p('relay', 72, 30)], { fast: 3, relay: 3 })).toEqual({ fast: 6, relay: null, drawn: 30, sent: 3, late: 0 });
    expect(way([])).toEqual({ fast: null, relay: null, drawn: null, sent: 0, late: 0 });
  });
  it('counts what came late or never on the line that is used', () => {
    const pings = [...Array(9).fill(p('fast', 28, 20)), ...Array(4).fill(p('fast', 820, 20)), ...Array(5).fill(p('relay', 820, 20))];
    expect(way(pings, { fast: 16, relay: 5 })).toMatchObject({ fast: 4, sent: 16, late: 7 });
  });

  // A camera at 24 pictures a second, as measured on the owner's phone. The TV fills a part of its picture.
  function film(lag, { seed = 3, bright = 180, rate = 24 } = {}) {
    const r = dice(seed), changes = [], frames = [];
    for (let i = 0, t = 500; i < 8; i++, t += 600 + r() * 200) changes.push([t, i % 2 ? 0 : 1]);
    const light = t => { const last = changes.filter(c => c[0] + lag <= t).at(-1); return last && last[1] ? 1 : 0; };
    for (let t = 0; t < changes.at(-1)[0] + 700; t += 1000 / rate) frames.push([t, ...Array.from({ length: 48 }, (_v, i) => 40 + (r() - 0.5) * 8 + (i % 8 > 2 && i % 8 < 6 && i > 15 && i < 32 ? bright * light(t) : 0))]);
    return camera(frames, changes);
  }
  it('is seen by a made-up camera to within half a picture, whatever the TV needs', () => {
    for (const lag of [30, 80, 150, 250]) for (let seed = 1; seed < 9; seed++) expect(Math.abs(film(lag, { seed }).late - lag), `${lag} ms`).toBeLessThan(21);
  });
  it('is not made up when the TV is not in the picture', () => {
    expect(film(80, { bright: 0 })).toBe(null);
    expect(camera([], [])).toBe(null);
  });
});

describe('the verdict', () => {
  // MADE UP: the Lab's own cues in their order, a person who notices some of them, and a quick TV.
  const cues = CUES.long.map(([kind, ms], i) => ({ kind, ms: ms || 0, at: i * 1200 }));
  const line = { fast: 4, relay: 9, drawn: 20, sent: 16, late: 0 };
  const judge = (taps, more) => outcome({ got: score(cues, taps), way: line, touch: 9, motor: true, seen: { late: 85, captured: true }, ...more });
  const tapsFor = notices => cues.filter(c => c.kind !== 'none' && notices(c)).map(c => c.at + 250);
  const everything = tapsFor(() => true), fine = { ...judge(everything), saved: true };

  it('asks for a buzz that is felt and a picture that comes at once', () => {
    expect(fine).toMatchObject({ felt: 8, buzzes: 8, shortest: 10, wrong: 0, whole: 33, picture: 85 });
    expect(test.verdict(fine)).toBe('good');
    expect(test.verdict({ ...fine, picture: 140 })).toBe('usable');
    expect(test.verdict({ ...fine, buzz: false })).toBe('usable');
    expect(test.verdict({ ...fine, picture: null, whole: null })).toBe('usable');
    expect(test.verdict({ ...fine, picture: null, whole: 200 })).toBe('no');
    expect(test.verdict({ ...fine, buzz: false, picture: 210 })).toBe('no');
  });
  it('does not judge a phone that may only be silenced, and says what to check', () => {
    const mute = judge(tapsFor(c => c.kind === 'light'));
    expect(mute).toMatchObject({ buzz: false, sound: false, seen: 3 });
    expect(test.verdict(mute)).toBe(null);
    expect(test.sum(mute)).toContain('check that vibration is on in the phone’s settings and the volume is up, then test again');
    expect(test.sum(judge(tapsFor(c => c.kind !== 'sound')))).toContain('check that the volume is up, then');
    expect(test.sum(fine)).not.toContain('check that');
    expect(test.verdict(undefined)).toBe(null);
  });
  it('calls a weak motor good only when the kit can make its shortest buzz long enough', () => {
    const from40 = judge(tapsFor(c => c.kind !== 'buzz' || c.ms >= 40)), first40 = cues.find(c => c.ms === 40);
    expect(from40).toMatchObject({ buzz: true, felt: 4, shortest: 40 });
    expect(test.verdict(from40)).toBe('good');
    expect(kit.buzzOf('tick', 0, from40.shortest)[0]).toBeGreaterThanOrEqual(40);
    const from80 = judge(tapsFor(c => c.kind !== 'buzz' || (c.ms >= 40 && c !== first40)));
    expect(from80).toMatchObject({ buzz: true, felt: 3, shortest: 80 });
    expect(test.verdict(from80)).toBe('usable');
  });
  it('needs two of three long buzzes, and does not count short ones for them', () => {
    expect(judge(tapsFor(c => c.kind !== 'buzz' || c.ms === 80)).buzz).toBe(false);
    expect(judge(tapsFor(c => c.kind !== 'buzz' || c.ms < 40)).buzz).toBe(false);
  });
  it('does not blame the phone for double taps, or for eyes that were on the TV', () => {
    const twice = judge(everything.flatMap(t => [t, t + 170]));
    expect(twice).toMatchObject({ wrong: 0, felt: 8 });
    expect(test.verdict(twice)).toBe('good');
    expect(test.verdict(judge(tapsFor(c => c.kind !== 'light')))).toBe('good');
  });
  it('does not take a tap a whole second after a cue for an answer', () => {
    expect(score(cues, [cues[0].at + 1000])).toMatchObject({ wrong: 1, buzz: { noticed: 0 } });
  });
  it('says to try again, and not that the phone is bad, when the taps tell nothing', () => {
    const many = judge([...everything, ...cues.slice(0, 3).map(c => c.at + 700)].sort((a, b) => a - b));
    expect(many.error).toMatch(/3 taps came when nothing happened\. Try it again/);
    expect(test.sum(many)).toBe(many.error);
    expect(test.verdict(many)).toBe(null);
    expect(judge([cues[0].at + 250]).error).toMatch(/Try it again/);
  });
  it('is not fooled by somebody who just taps along on a phone that gives nothing', () => {
    const r = dice(5), RUNS = 400;
    for (const kind of ['long', 'quick']) for (const every of [250, 500, 900, 1000, 1100, 1125, 1200, 1400]) {
      let passed = 0;
      for (let n = 0; n < RUNS; n++) {
        let at = 1500;
        const order = CUES[kind].map(c => [r(), c]).sort((a, b) => a[0] - b[0]).map(([, c]) => { const cue = { kind: c[0], ms: c[1] || 0, at }; at += 900 + r() * 450; return cue; });
        const taps = [];
        for (let t = 1000 + r() * every; t < at; t += every * (0.95 + r() * 0.1)) taps.push(t);
        if (score(order, taps).sure) passed += 1;
      }
      expect(passed / RUNS, `${kind}, every ${every} ms`).toBeLessThan(0.08);
    }
  });
  it('does not count the delay of the camera itself as that of the TV', () => {
    const r = judge(everything, { seen: { late: 210, captured: false } });
    expect(r).toMatchObject({ picture: null, atmost: 210 });
    expect(test.verdict(r)).toBe('good');
    expect(test.sum(r)).toContain('TV picture seen within 210 ms, the camera’s own delay included');
  });
  it('sees a line that hitches, though its middle is quick', () => {
    const r = judge(everything, { way: { ...line, late: 7 } });
    expect(test.verdict(r)).toBe('usable');
    expect(test.sum(r)).toContain('unsteady: 7 of 16 messages late or lost');
    expect(test.verdict(judge(everything, { way: { ...line, late: 1 } }))).toBe('good');
  });
  it('says it in one line, also without a motor or a camera', () => {
    expect(test.sum(fine)).toContain('8 of 8 buzzes felt, from 10 ms');
    expect(test.sum({ motor: false, sound: true, heard: 2, sounds: 2, seen: 2, lights: 2, wrong: 1, relay: 9 })).toBe('cannot vibrate · 2 of 2 sounds heard · 2 of 2 flashes seen · 1 false tap · way to the TV not measured · only over the server');
  });
  it('fits what the server keeps of a result', () => {
    const keys = [...Object.keys(fine), 'error', 'phone'];
    expect(keys.length).toBeLessThanOrEqual(24);
    for (const k of keys) expect(k).toMatch(/^[a-z]{1,16}$/);
  });
});
