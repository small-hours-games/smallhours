import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const window = {};
new Function('window', readFileSync(new URL('./client/lib/1-racket.js', import.meta.url), 'utf8'))(window);
const R = window.SH_TENNIS_RACKET, D = Math.PI / 180;
const near = (v, w, d = 2) => v.forEach((x, i) => expect(x).toBeCloseTo(w[i], d));
const read = path => JSON.parse(readFileSync(new URL(`../../tests/frontend/fixtures/${path}.json`, import.meta.url), 'utf8'));

/**
 * Feeds events [ms, 'o', alpha, beta, gamma] | [ms, 'm', { acceleration, accelerationIncludingGravity, rotationRate }]
 * slow: everything takes that many times longer; off: "straight ahead" is that many degrees wrong;
 * hz: that many poses a second at most; gyro: false for a phone without one.
 */
function play(events, aim, { left = false, slow = 1, off = 0, hz = 0, gyro = true } = {}) {
  const r = R.createRacket({ left }), m = left ? -1 : 1, strokes = [], lifts = [], k = 1 / slow / slow;
  const pose = (a, b, c, t) => r.orient({ alpha: (720 + m * a) % 360, beta: b, gamma: m * c }, t);
  const pull = (a, s) => a && { x: m * a[0] * s, y: a[1] * s, z: a[2] * s };
  for (let i = 0; i < 20; i++) pose(aim[0] + off, aim[1], aim[2], events[0][0] / 1000 * slow - 1 + i / 60);
  r.aim();
  let from = -1e9;
  for (const [ms, type, a, b, c] of events) {
    const t = ms / 1000 * slow;
    if (type === 'm') {
      const g = a.rotationRate;
      if (r.move({
        acceleration: pull(a.acceleration, k), accelerationIncludingGravity: pull(a.accelerationIncludingGravity, 1),
        rotationRate: gyro ? { alpha: g[0] / slow, beta: m * g[1] / slow, gamma: m * g[2] / slow } : null,
      }, t)) lifts.push(t);
    } else if (!hz || (t - from) * 1000 >= 1000 / hz - 3) {
      from = t;
      const s = pose(a, b, c, t);
      if (s) strokes.push({ ...s, t });
    }
  }
  return { strokes, lifts };
}

/** What became of the swings that were there, hits: [[seconds, side]]. A stroke has to come around its hit. */
function judge(cases, how = {}) {
  const slow = how.slow || 1, sum = { swings: 0, right: 0, extra: 0, late: 0 };
  for (const { events, aim, hits } of cases) {
    const { strokes } = play(events, aim, how), used = new Set();
    for (const [at, side] of hits) {
      sum.swings += 1;
      const hit = strokes.filter(s => !used.has(s) && s.t > (at - 0.13) * slow && s.t < (at + 0.2) * slow).sort((a, b) => b.speed - a.speed)[0];
      if (!hit) continue;
      used.add(hit);
      sum.right += hit.side === side ? 1 : 0;
      sum.late += hit.t - at * slow;
    }
    sum.extra += strokes.length - used.size;
  }
  return { ...sum, lost: sum.swings - sum.right, late: sum.late / (sum.right || 1) };
}

describe('the phone as a racket', () => {
  it('turns on the TV exactly as it turns in the hand', () => {
    const r = R.createRacket();
    r.orient({ alpha: 130, beta: 40, gamma: 0 }, 0);          // points at the TV, wherever north is
    r.aim();
    const tip = q => R.turn(q, [0, 1, 0]), glass = q => R.turn(q, [0, 0, 1]);
    near(tip(r.q), [0, Math.sin(40 * D), -Math.cos(40 * D)]);
    r.orient({ alpha: 130, beta: 90, gamma: 0 }, 0.1);        // upright: the glass looks back at the player
    near(tip(r.q), [0, 1, 0]);
    near(glass(r.q), [0, 0, 1]);
    r.orient({ alpha: 100, beta: 0, gamma: 0 }, 0.2);         // flat, turned 30 degrees to the right
    near(tip(r.q), [0.5, 0, -Math.cos(30 * D)]);
  });

  it('takes back a little drift at rest, but follows nobody who turns away', () => {
    const r = R.createRacket(), off = () => Math.abs(R.headingOf(r.q)) / D;
    const rest = (alpha, t0) => { for (let i = 0; i < 40; i++) { r.orient({ alpha, beta: 40, gamma: 0 }, t0 + i / 60); r.move({ acceleration: { x: 0.01, y: 0, z: 0 } }, t0 + i / 60); } };
    rest(0, 0); r.aim();
    rest(10, 1); r.straighten();
    expect(off()).toBeCloseTo(6, 0);
    rest(70, 2); const before = off(); r.straighten();
    expect(off()).toBeCloseTo(before, 1);
  });

  it('feels one gentle lift as one toss', () => {
    const r = R.createRacket(), b = 30 * D;
    let lifts = 0;
    for (let i = 0; i < 90; i++) {
      r.orient({ alpha: 0, beta: 30, gamma: 0 }, i / 60);
      const up = i > 20 && i < 42 ? 6 * Math.sin((i - 20) / 22 * 2 * Math.PI) : 0.01;      // some 20 cm
      if (r.move({ acceleration: { x: 0, y: up * Math.sin(b), z: up * Math.cos(b) } }, i / 60)) lifts += 1;
    }
    expect(lifts).toBe(1);
  });
});

/** Ten recordings of a right-handed player with an Android phone: when each swing meets the ball, and its side. */
describe('real tennis swings', () => {
  const HITS = {
    'fh-soft': [[1.36, 'fh']], 'fh-drive': [[1.664, 'fh']], 'fh-hard': [[0.955, 'fh'], [2.36, 'fh']],
    'fh-topspin': [[1.09, 'fh'], [2.89, 'fh']], 'fh-slice': [[1.055, 'fh'], [2.712, 'fh']], lob: [[1.125, 'fh']], smash: [[1.13, 'fh']],
    'bh-drive': [[1.327, 'bh']], 'bh-slice': [[1.51, 'bh']], 'bh-topspin': [[1, 'bh'], [2.49, 'bh']], still: [],
  };
  const swings = Object.entries(HITS).map(([name, hits]) => {
    const all = read(`tennis-swings/${name}`).events.filter(e => e[2] != null);
    const first = all.find(e => e[1] === 'o');
    const events = all.map(e => (e[1] === 'o' ? e : [e[0], 'm', { acceleration: e.slice(2, 5), rotationRate: e.slice(5, 8) }]));
    return { name, hits, aim: first.slice(2, 5), events };
  });

  it.each(swings.map(s => [s.name, s]))('%s: every swing once, on its side', (_, swing) => {
    const seen = judge([swing]);
    expect([seen.right, seen.extra]).toEqual([swing.hits.length, 0]);
  });

  it.each([
    ['half slower', { slow: 1.5 }, 0], ['in the left hand', { left: true }, 0], ['without a gyro', { gyro: false }, 0],
    ['30 poses a second', { hz: 30 }, 1], ['aimed 25 degrees to one side', { off: 25 }, 0], ['aimed 25 degrees to the other side', { off: -25 }, 2],
  ])('are also read %s', (_, how, mostLost) => {
    const seen = judge(swings, how);
    expect(seen.lost).toBeLessThanOrEqual(mostLost);
    expect(seen.extra).toBeLessThanOrEqual(1);
  });

  it('tells how the racket went: up for a lob and topspin, down for a slice and a smash', () => {
    const rise = name => { const s = swings.find(x => x.name === name); return play(s.events, s.aim).strokes.map(x => x.v[1] / x.speed); };
    expect(Math.min(...rise('lob'), ...rise('fh-topspin'))).toBeGreaterThan(0.45);
    expect(Math.max(...rise('fh-slice'), ...rise('bh-slice'), ...rise('smash'))).toBeLessThan(-0.45);
    expect(Math.abs(rise('fh-drive')[0])).toBeLessThan(0.25);
  });
});

/** The same player's 118 table tennis strokes: smaller, so they stand for the small and soft swings. */
describe('small strokes', () => {
  const load = name => {
    const { aim, takes } = read(`ping-pong-strokes/${name}`), sets = new Map();
    for (const { set, kind, beat, rows } of takes) {
      if (!sets.has(set)) sets.set(set, { aim: [aim.alpha, aim.beta, aim.gamma], events: [], hits: [] });
      const { events, hits } = sets.get(set);
      let most = 0, at = 0;                                    // the hardest turning is the hit
      for (const [type, ms, ...v] of rows) {
        if (type === 'o') { events.push([ms, 'o', ...v]); continue; }
        const turning = Math.hypot(v[6], v[7], v[8]);
        if (turning > most && Math.abs(ms - beat) < 620) { most = turning; at = ms / 1000; }
        events.push([ms, 'm', { acceleration: v.slice(0, 3), accelerationIncludingGravity: v.slice(3, 6), rotationRate: v.slice(6, 9) }]);
      }
      if (kind !== 'none') hits.push([at, kind.startsWith('bh') ? 'bh' : 'fh']);
    }
    return [...sets.values()];
  };
  const hard = load('right-android'), soft = load('right-android-soft');

  // In one take of the hard ones the player swings twice: one lost and two extra are there every time.
  it.each([
    ['hard', hard, {}, 1, 3], ['hard, at half speed', hard, { slow: 2 }, 1, 3], ['soft', soft, {}, 0, 0],
    ['soft, half slower', soft, { slow: 1.5 }, 0, 0], ['soft, 30 poses a second', soft, { hz: 30 }, 0, 1], ['soft, without a gyro', soft, { gyro: false }, 0, 0],
    ['soft, aimed 25 degrees to one side', soft, { off: 25 }, 0, 0], ['soft, aimed 25 degrees to the other side', soft, { off: -25 }, 3, 7],
  ])('%s', (_, sets, how, mostLost, mostExtra) => {
    const seen = judge(sets, how);
    expect(seen.swings).toBe(54);
    expect(seen.lost).toBeLessThanOrEqual(mostLost);
    expect(seen.extra).toBeLessThanOrEqual(mostExtra);
    expect(seen.late / (how.slow || 1)).toBeLessThan(0.05);
  });
});

/**
 * Big swings as a coach would draw them, made up from joints that each move once, smoothly. The tip points
 * `az` degrees to the right of the TV and `el` up; `roll` turns the glass about it. Reading the phone is 0, 33, 90.
 */
describe('big made-up swings', () => {
  const ease = k => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * k * (10 - 15 * k + 6 * k * k));
  /** The pose, by turning a phone that lies flat, tip to the TV: about the tip, then up, then round. */
  const poseOf = (az, el, roll) => R.mul(R.mul(R.about([0, 1, 0], -az * D), R.about([1, 0, 0], el * D)), R.mul(R.about([0, 0, 1], (90 - roll) * D), R.fromAngles(0, 0, 0)));
  const anglesOf = q => {
    const p = R.mul(R.about([1, 0, 0], Math.PI / 2), q), x = R.turn(p, [1, 0, 0]), y = R.turn(p, [0, 1, 0]), z = R.turn(p, [0, 0, 1]);
    return [Math.atan2(-y[0], y[1]) / D, Math.asin(Math.max(-1, Math.min(1, y[2]))) / D, Math.atan2(-x[2], z[2]) / D];
  };
  // Take-back (up, then the loop down), the swing through the ball, over the shoulder: az, el, roll of each.
  const SWINGS = {
    'a forehand with a loop': ['fh', [70, 50, 60], [165, -15, 40], [-25, 30, 45], [-125, 35, -35]],
    'a brushed forehand': ['fh', [70, 50, 60], [165, -45, 15], [-25, 55, 20], [-125, 50, -35]],
    'a sliced forehand': ['fh', [70, 50, 60], [165, 50, 60], [-25, -35, 65], [-125, -20, -35]],
    'a backhand with one hand': ['bh', [-60, 45, 10], [-165, 0, -35], [20, 25, -30], [70, 45, 60]],
    'a backhand with two hands': ['bh', [-60, 45, 10], [-150, -10, -35], [20, 25, -30], [140, 35, 20]],
    'a sliced backhand': ['bh', [-60, 45, 10], [-165, 50, -55], [20, -35, -50], [70, -15, 60]],
    // The arm goes over the top, which has another name for the same pose: 180, 147, -90 is reading the phone.
    'a serve': ['fh', [172, 100, -40], [165, -25, 10], [180, 200, 85], [205, 240, 110]],
  };
  const READING = [0, 33, 90], OVER = [180, 147, -90];
  /** through: seconds of the main swing, 0.25 hard to 0.6 soft. */
  function make([side, up, back, end, far], through) {
    const rest = side === 'fh' && end[1] > 180 ? OVER : READING, home = rest === OVER ? [180, 147, 270] : READING;
    const T = through, keys = [[0.5, 0.55, up], [0.9, 0.6, back], [1.7, T, end], [1.7 + T * 0.6, T * 1.1, far], [1.7 + T * 1.8, 1, home]];
    const at = t => rest.map((v, i) => keys.reduce((sum, [from, long, to], n) => sum + (to[i] - (n ? keys[n - 1][2][i] : v)) * ease((t - from) / long), v));
    const pose = t => poseOf(...at(t)), events = [];
    for (let i = 0; i < (3.4 + T * 1.8) * 60; i++) {
      const t = i / 60 + (i * 7919 % 10) / 2500, a = pose(t - 0.006), b = pose(t + 0.006);     // events come unevenly
      const rate = 2 * Math.acos(Math.min(1, Math.abs(R.mul(b, R.inv(a))[3]))) / 0.012 / D;
      events.push([t * 1000, 'o', ...anglesOf(pose(t - 0.012))], [t * 1000 + 3, 'm', { acceleration: [0.1, 0, 0], rotationRate: [rate, 0, 0] }]);
    }
    return { events, aim: anglesOf(poseOf(...READING)), hits: [[1.7 + T / 2, side]] };
  }
  const all = Object.values(SWINGS).flatMap(s => [0.25, 0.35, 0.45, 0.6].map(T => make(s, T)));

  it('knows the reading position by both names', () => {
    const a = poseOf(...READING), b = poseOf(...OVER);
    near(R.turn(a, [0, 1, 0]), [0, Math.sin(33 * D), -Math.cos(33 * D)]);
    for (const v of [[0, 1, 0], [0, 0, 1]]) near(R.turn(a, v), R.turn(b, v));
  });

  it.each(Object.entries(SWINGS))('%s, hard and soft, is one stroke on its side', (_, s) => {
    const seen = judge([0.25, 0.35, 0.45, 0.6].map(T => make(s, T)));
    expect([seen.right, seen.extra]).toEqual([4, 0]);
  });

  it('tells them when the racket meets the ball, not after the follow-through', () => {
    expect(judge(all).late).toBeLessThan(0.05);
  });

  it.each([['25 degrees one way', { off: 25 }], ['25 degrees the other way', { off: -25 }], ['30 poses a second', { hz: 30 }], ['no gyro', { gyro: false }], ['left hand', { left: true }]])('reads them with %s', (_, how) => {
    const seen = judge(all, how);
    expect(seen.lost).toBe(0);
    expect(seen.extra).toBeLessThanOrEqual(3);
  });

  it('a soft stroke on the other side counts again two seconds after a hard one', () => {
    const [hardOne, softOne] = [make(SWINGS['a forehand with a loop'], 0.25), make(SWINGS['a backhand with one hand'], 0.6)];
    // The backhand starts when the forehand is back in front of the player.
    const shift = 1700, both = [...hardOne.events.filter(e => e[0] < shift + 600), ...softOne.events.filter(e => e[0] >= 600).map(e => [e[0] + shift, ...e.slice(1)])];
    const seen = play(both, hardOne.aim).strokes.map(s => s.side);
    expect(seen).toEqual(['fh', 'bh']);
  });
});

describe('the racket on the TV', () => {
  it('is less than 0.05 s behind the hand, through a network that is late and shakes', () => {
    const f = R.createFollower(), pose = t => R.about([0, 0, 1], Math.sin(t * 6) * 0.8);
    const inbox = Array.from({ length: 240 }, (_, i) => ({ t: i / 60, at: i / 60 + 0.025 + (i * 7919 % 10) / 10 * 0.012 }));
    let worst = 0;
    for (let now = 0; now < 4; now += 1 / 60) {
      while (inbox.length && inbox[0].at <= now) { const m = inbox.shift(); f.push({ q: pose(m.t), p: [0, 0, 0], t: m.t }, now); }
      const shown = f.at(now);
      if (now > 1 && shown) worst = Math.max(worst, 2 * Math.acos(Math.min(1, Math.abs(R.mul(shown.q, R.inv(pose(now)))[3]))));
    }
    expect(worst / (6 * 0.8)).toBeLessThan(0.05);
  });

  it('ignores a pose that was overtaken on the way, and follows a phone whose clock started over', () => {
    const f = R.createFollower();
    f.push({ q: [0, 0, 0, 1], p: [0, 0, 0], t: 300 }, 0);
    f.push({ q: [1, 0, 0, 0], p: [0, 0, 0], t: 299 }, 0.01);
    expect(f.latest().t).toBe(300);
    f.push({ q: [1, 0, 0, 0], p: [0, 0, 0], t: 1 }, 1);
    expect(f.latest().t).toBe(1);
  });
});
