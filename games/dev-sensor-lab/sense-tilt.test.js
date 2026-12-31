// Tilt and turn, tried on what real phones sent: two Samsung phones (Phone Check) and the owner's ping pong strokes.
// Those recordings hold swings and careful movements, but nobody followed a mark in them: that part is made up here.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const load = f => { const m = { exports: {} }; new Function('module', 'SH', readFileSync(new URL(f, import.meta.url), 'utf8'))(m, undefined); return m.exports; };
const tilt = load('../../public/js/sense/tilt.js'), lab = load('./client/lib/test-04-tilt.js'), C = load('./client/lib/controls.js');
const { poseOf, turned, moved, upOf, near, middleOf, oneEuro } = tilt.parts;
const read = f => JSON.parse(readFileSync(new URL(`../../tests/frontend/fixtures/${f}.json`, import.meta.url), 'utf8'));
const checks = { 'Galaxy S23': read('phone-checks/galaxy-s23').rows, 'cheaper Samsung': read('phone-checks/cheaper-samsung').rows };
const strokes = read('ping-pong-strokes/right-android').takes.slice(0, 6).map(t => t.rows);

const event = r => (r[0] === 'o' ? { alpha: r[2], beta: r[3], gamma: r[4] } : { rotationRate: { alpha: r.at(-3), beta: r.at(-2), gamma: r.at(-1) } });
const size = v => Math.hypot(...v);
/** Plays rows through the control; each(row, control, tilt) after every angle once the middle is known. */
function play(rows, options, each) {
  const t = tilt(options);
  for (const r of rows) {
    t[r[0] === 'o' ? 'orient' : 'move'](event(r), r[1]);
    const c = r[0] === 'o' && t.now(r[1]);
    if (c?.ready) each(r, c, t);
  }
  return t;
}
/** A made-up phone: held still for a second in `hold`, then moved by angles(seconds). */
function pretend(hold, angles, seconds, each, options) {
  const t = tilt(options);
  for (let ms = 0; ms <= 1000 + seconds * 1000; ms += 16) {
    t.orient(ms < 1000 ? hold : angles((ms - 1000) / 1000), ms);
    if (ms >= 1000) each?.(t.now(ms), (ms - 1000) / 1000);
  }
  return t.now(1000 + seconds * 1000);
}

/** What a browser would write for a phone whose own x, y and z axes stand like this, "up" being the last of three. */
const angles = q => {
  const [x, y, z, w] = q, deg = 180 / Math.PI, m31 = 2 * (x * z - w * y), m32 = 2 * (y * z + w * x), m33 = 1 - 2 * (x * x + y * y);
  const m12 = 2 * (x * y - w * z), m22 = 1 - 2 * (x * x + z * z), s = m33 > 0 ? 1 : -1, b = Math.asin(Math.max(-1, Math.min(1, m32))) * deg;
  return { alpha: Math.atan2(-m12 * s, m22 * s) * deg, beta: s > 0 ? b : (b >= 0 ? 180 : -180) - b, gamma: Math.atan2(-m31 * s, m33 * s) * deg };
};
const FLAT = [0, 0, 0, 1], FLAT_ANGLES = { alpha: 0, beta: 0, gamma: 0 };
/** Turned in the room (not around the phone): around x, the player's right, or y, away from the player. */
const inRoom = (q, w) => { const [x, y, z, v] = moved(FLAT, w, 1), [a, b, c, d] = q; return [v * a + x * d + y * c - z * b, v * b - x * c + y * d + z * a, v * c + x * b - y * a + z * d, v * d - x * a - y * b - z * c]; };
/** The screen `lean` degrees from flat, and the phone turned `roll` degrees counterclockwise in the hands. */
const held = (lean, roll) => moved(moved(FLAT, [lean, 0, 0], 1), [0, 0, roll], 1);

describe('the maths of a pose', () => {
  it('knows which way is up, and that 359 and 1 are two degrees apart', () => {
    expect(upOf(poseOf({ alpha: 77, beta: 0, gamma: 0 })).map(v => Math.round(v))).toEqual([0, 0, 1]);
    expect(upOf(poseOf({ alpha: 0, beta: 90, gamma: 0 })).map(v => Math.round(v))).toEqual([0, 1, 0]);
    expect(size(turned(poseOf({ alpha: 359, beta: 30, gamma: 5 }), poseOf({ alpha: 1, beta: 30, gamma: 5 })))).toBeCloseTo(2, 5);
    expect(near(350)).toBe(-10);
    expect(turned(poseOf({ alpha: 0, beta: 0, gamma: 0 }), moved(poseOf({ alpha: 0, beta: 0, gamma: 0 }), [0, 0, 100], 0.1))[2]).toBeCloseTo(10, 5);
  });
});

describe('real recordings', () => {
  it.each(Object.entries(checks))('%s: the gyro says where the next angle will be, so it can fill a gap', (_name, rows) => {
    let last = null, spins = [], without = 0, left = 0;
    for (const r of rows) {
      if (r[0] === 'm') { spins.push(r.slice(-3)); continue; }
      const q = poseOf(event(r)), s = last && (r[1] - last.ms) / 1000;
      if (last && s > 0.008 && s < 0.07 && spins.length) {
        const guess = spins.reduce((p, w) => moved(p, w, s / spins.length), last.q);
        without += size(turned(last.q, q)); left += size(turned(guess, q));
      }
      last = { q, ms: r[1] }; spins = [];
    }
    expect(left).toBeLessThan(without * 0.3);
  });

  it('never jumps, though the browser’s own angles leap from one side to the other during these movements', () => {
    let leaps = 0, worst = 0;
    for (const rows of [...Object.values(checks), ...strokes]) {
      let was = null;
      play(rows, {}, (r, _c, t) => {
        const now = { ...t.raw, q: poseOf(event(r)), r };
        if (was) {
          const step = size(turned(was.q, now.q));
          if (step < 45 && (Math.abs(r[2] - was.r[2]) > 90 || Math.abs(r[4] - was.r[4]) > 90)) leaps += 1;
          for (const k of ['turn', 'right', 'forward']) worst = Math.max(worst, Math.abs(now[k] - was[k]) - step);
        }
        was = now;
      });
    }
    expect(leaps).toBeGreaterThan(20);
    expect(worst).toBeLessThan(6);         // degrees more than the phone itself turned between two readings
  });

  it.each(Object.entries(checks))('%s: with only every eighth angle, the gyro keeps the control right in between', (_name, all) => {
    const rows = all.filter(r => r[1] < 27000);
    // The control at every angle in the recording, when it is given one angle in `each`
    const seen = (each, gyro) => {
      const t = tilt(), out = [];
      let n = 0;
      for (const r of rows) {
        if (r[0] === 'm') { if (gyro) t.move(event(r), r[1]); continue; }
        if (n % each === 0) t.orient(event(r), r[1]);
        if (n++ === 0) t.centre();
        out.push([t.raw.turn, t.raw.right, t.raw.forward]);
      }
      return out;
    };
    const truth = seen(1, false);
    const miss = gyro => seen(8, gyro).reduce((sum, v, i) => sum + size(v.map((x, k) => x - truth[i][k])), 0);
    expect(miss(true)).toBeLessThan(miss(false) * 0.5);
  });

  it.each(Object.entries(checks))('%s: smoothing calms the hand and costs no more than one reading', (_name, all) => {
    const rows = all.filter(r => r[1] < 27000);        // until the hard swings
    const lagOf = options => {
      const raw = [], smooth = [];
      play(rows, options, (r, c, t) => { raw.push([r[1], t.raw.forward]); smooth.push([r[1], c.forward]); });
      return tilt.follow(raw, smooth, -60, 120, 2).lag;
    };
    expect(lagOf({ ahead: 0 })).toBeLessThanOrEqual(16);
    expect(lagOf({})).toBeLessThanOrEqual(0);          // with the look ahead there is nothing left of it
    expect(lagOf({ calm: 2, quick: 0, ahead: 0 })).toBeGreaterThan(40);      // an ordinary filter this calm
  });

  it.each(Object.entries(checks))('%s: looking 33 ms ahead beats using the last reading', (_name, all) => {
    const rows = all.filter(r => r[1] < 27000), truth = [], guesses = [];
    play(rows, { ahead: 33 }, (r, c, t) => { truth.push([r[1], t.raw.turn]); guesses.push([r[1], c.turn]); });
    const miss = list => list.reduce((sum, [ms, v]) => {
      const i = truth.findIndex(p => p[0] > ms + 33);
      if (i < 1) return sum;
      const [a, b] = [truth[i - 1], truth[i]];
      return sum + Math.abs(v - a[1] - (b[1] - a[1]) * (ms + 33 - a[0]) / (b[0] - a[0]));
    }, 0);
    expect(miss(guesses)).toBeLessThan(miss(truth) * 0.65);
  });
});

describe('the control, with made-up movements', () => {
  it('takes the middle by itself after a moment of stillness, and not while the phone moves', () => {
    const t = tilt();
    for (let ms = 0; ms < 2000; ms += 16) t.orient({ alpha: ms / 10, beta: 40, gamma: 0 }, ms);
    expect(t.now(2000).ready).toBe(false);
    for (let ms = 2000; ms < 2800; ms += 16) t.orient({ alpha: 200, beta: 40, gamma: 0 }, ms);
    expect(t.now(2800)).toMatchObject({ ready: true, live: true });
    expect(t.now(2800).turn).toBeCloseTo(0, 1);
    expect(t.now(4000).live).toBe(false);
  });

  it('a phone that lies still and sends a single reading has a middle too', () => {
    const t = tilt();
    t.orient({ alpha: 0, beta: 0, gamma: 0 }, 0);
    expect(t.now(300).ready).toBe(false);
    expect(t.now(900).ready).toBe(true);
  });

  it('turns like a dial over north and on past a whole turn', () => {
    const c = pretend({ alpha: 10, beta: 0, gamma: 0 }, s => ({ alpha: ((10 - 200 * s) % 360 + 360) % 360, beta: 0, gamma: 0 }), 3.6, null, { ahead: 0 });
    expect(c.turn).toBeGreaterThan(710);       // clockwise is plus
    expect(c.turn).toBeLessThanOrEqual(721);
  });

  it('steers upright as well as flat, and finds back to zero', () => {
    // Leaning back 30 degrees and turned `a` degrees counterclockwise, as a browser would write it
    const upright = a => { const r = Math.PI / 180, x = Math.cos(a * r), y = Math.sin(a * r); return { alpha: Math.atan2(y, x * 0.5) / r, beta: Math.asin(x * Math.sqrt(0.75)) / r, gamma: Math.atan2(-y * Math.sqrt(0.75), 0.5) / r }; };
    const seen = [];
    const end = pretend(upright(0), s => upright(50 * Math.sin(Math.PI * s)), 2, c => seen.push(c.turn), { ahead: 0 });
    expect(Math.max(...seen.map(Math.abs))).toBeGreaterThan(48);
    expect(Math.max(...seen.map(Math.abs))).toBeLessThan(52);
    expect(Math.abs(end.turn)).toBeLessThan(3);
  });

  /** A made-up phone with a gyro: q(seconds) is its pose, each angle comes `late` ms after it was measured. */
  function withGyro(q, seconds, { late = 0, every = 1, drift = 0, feels = 1, each } = {}) {
    const t = tilt({ ahead: 0 }), queue = [];
    for (let n = 0; n * 16 <= seconds * 1000; n++) {
      const ms = n * 16, w = n ? turned(q((ms - 16) / 1000), q(ms / 1000)).map(v => v / 0.016 * feels) : [0, 0, 0];
      t.move({ rotationRate: { alpha: w[0], beta: w[1], gamma: w[2] + drift } }, ms);
      if (n % every === 0) queue.push(ms);
      while (queue.length && queue[0] <= ms - late) { const at = queue.shift(); t.orient(angles(q(at / 1000)), at); }
      if (n === 0 && !late) t.centre();
      each?.(t, ms / 1000);
    }
    return t;
  }
  const wheel = turn => moved(held(60, 90), [0, 0, -turn], 1);

  it('lets the gyro steer between two angles that are 160 ms apart', () => {
    let worst = 0;
    withGyro(s => wheel(40 * Math.sin(3 * s)), 4, { every: 10, each: (t, s) => { worst = Math.max(worst, Math.abs(t.raw.turn - 40 * Math.sin(3 * s))); } });
    expect(worst).toBeLessThan(2);           // 18 without the gyro
  });

  it('uses an angle that is older than the last gyro reading, or a gyro that is a little off would steer alone', () => {
    const goal = s => (s < 1 ? 0 : Math.min(30, 20 * (s - 1)));
    const t = withGyro(s => wheel(goal(s)), 8, { late: 20, drift: 10 });
    expect(t.now(8000).turn).toBeGreaterThan(28);
    expect(t.now(8000).turn).toBeLessThan(32);
    let worst = 0;                           // a gyro that says 0 while the phone turns 20 degrees a second
    withGyro(s => wheel(goal(s)), 4, { late: 20, feels: 0, each: (now, s) => { if (s > 1) worst = Math.max(worst, Math.abs(now.raw.turn - goal(s))); } });
    expect(worst).toBeLessThan(1.5);         // 4 when late angles are thrown away
  });

  it('pulls `turn` back to what gravity says when leaning in circles has added up to a turn of its own', () => {
    const circle = s => { const a = Math.min(s, 10) * Math.PI, up = held(60, 0); return s > 10 ? up : moved(up, [25 * (1 - Math.cos(a)), 25 * Math.sin(a), 0], 1); };
    let sum = 0, was = circle(0);
    for (let s = 0; s <= 12; s += 0.016) { const q = circle(s); sum -= turned(was, q)[2]; was = q; }
    expect(Math.abs(sum)).toBeGreaterThan(20);           // what is added up without the pull
    expect(Math.abs(withGyro(circle, 12).raw.turn)).toBeLessThan(1);
  });

  it('knows right and forward sideways, in the lap and upside down', () => {
    const tip = (q, w, hold) => { const t = tilt({ ahead: 0, hold }); t.orient(angles(q), 0); t.centre(); t.orient(angles(inRoom(q, w)), 16); return [t.raw.right, t.raw.forward].map(Math.round); };
    for (const lean of [20, 29, 31, 60]) for (const roll of [0, 90, -90, ...(lean > 30 ? [180] : [])]) {
      const [right] = tip(held(lean, roll), [0, 20, 0]), forward = tip(held(lean, roll), [-20, 0, 0])[1];
      expect([lean, roll, right > 15, forward > 15]).toEqual([lean, roll, true, true]);
      expect(Math.abs(tip(held(lean, roll), [-20, 0, 0])[0])).toBeLessThan(2);
    }
    expect(tip(held(8, 90), [0, 20, 0])).toEqual([0, -20]);                  // too flat to tell: it counts as upright
    expect(tip(held(8, 90), [0, 20, 0], 'sideways')[0]).toBeGreaterThan(15);
    expect(tip(held(-20, 0), [0, 20, 0])[0]).toBeGreaterThan(15);            // pointed at the floor is not upside down
    expect(middleOf(held(60, 90), 'upright').right[0]).toBeGreaterThan(0.4);
  });

  it('slow and small steering comes some 50 ms late, as the header says', () => {
    const goal = [], got = [];
    pretend(FLAT_ANGLES, s => ({ ...FLAT_ANGLES, gamma: 3 * Math.sin(Math.PI / 2 * s) }), 14, (c, s) => { goal.push([s * 1000, 3 * Math.sin(Math.PI / 2 * s)]); got.push([s * 1000, c.right]); });
    const { lag } = tilt.follow(goal, got.slice(100), -100, 200, 2);
    expect(lag).toBeGreaterThan(20);
    expect(lag).toBeLessThan(65);
  });

  it('tells right from forward, in the hand and sideways', () => {
    const still = o => () => o;
    expect(pretend({ alpha: 0, beta: 40, gamma: 0 }, still({ alpha: 0, beta: 20, gamma: 0 }), 1).forward).toBeCloseTo(20, 0);
    expect(pretend({ alpha: 0, beta: 0, gamma: 0 }, still({ alpha: 0, beta: 0, gamma: 15 }), 1).right).toBeCloseTo(15, 0);
    // The left long side down, its top edge to the player's left
    const side = pretend({ alpha: 0, beta: 0, gamma: -60 }, still({ alpha: 0, beta: 0, gamma: -40 }), 1);
    expect(side.forward).toBeCloseTo(20, 0);
    expect(side.right).toBeCloseTo(0, 0);
    // Turning around on the spot is not a tilt
    const about = pretend({ alpha: 0, beta: 40, gamma: 0 }, s => ({ alpha: 90 * s, beta: 40, gamma: 0 }), 1);
    expect(Math.abs(about.right) + Math.abs(about.forward)).toBeLessThan(0.1);
  });

  it('gives a game -1 to 1', () => {
    expect([tilt.part(1, 60, 2), tilt.part(60, 60, 2), tilt.part(-90, 60, 2), tilt.part(31, 60, 2)]).toEqual([0, 1, -1, 0.5]);
    const f = oneEuro(1.5, 0.25);
    f.feed(5, 0.016);
    expect(f.feed(5, 0)).toBe(5);              // two readings at the same time
  });
});

describe('the test in the Lab', () => {
  const hand = (id, late, off = 0) => Array.from({ length: 100 }, (_v, i) => { const ms = i * 100, a = lab.parts.path(id, ms), b = lab.parts.path(id, ms - late); return [ms, a[0], a[1], b[0] + off, b[1] + off]; });

  it('finds how late and how far off a made-up hand is', () => {
    for (const id of ['wheel', 'dial']) {
      const r = lab.parts.followed(tilt.follow, id, hand(id, 200, 3));
      expect(Math.abs(r.lag - 200)).toBeLessThanOrEqual(10);
      expect(r.error).toBeCloseTo(3, 0);
      expect(r.agree).toBeGreaterThan(0.98);
    }
    expect(Math.abs(lab.parts.followed(tilt.follow, 'tilt', hand('tilt', 300)).lag - 300)).toBeLessThanOrEqual(10);
    const idle = lab.parts.followed(tilt.follow, 'wheel', hand('wheel', 0).map((r, i) => [r[0], r[1], r[2], Math.sin(i), 0]));
    expect(idle.agree).toBeLessThan(0.7);
  });

  it('takes a new middle for the wheel: the first one may be from while the person was still reading', () => {
    expect(lab.parts.PARTS[0]).toMatchObject({ id: 'wheel', centre: true });
  });

  it('counts leaps of the angle that the gyro did not feel, and none in real recordings', () => {
    const count = (rows, change = r => r, gyro = true) => {
      const j = lab.parts.jumpCounter(), t = tilt();
      rows.forEach((row, i) => {
        const r = change(row, i);
        t[r[0] === 'o' ? 'orient' : 'move'](event(r), r[1]);
        if (r[0] === 'm') { if (gyro) j.gyro(event(r).rotationRate, r[1]); } else if (t.now(r[1]).ready) j.angle(t.raw, r[1]);
      });
      return j.count;
    };
    const slow = Object.values(checks).map(rows => rows.filter(r => r[1] < 27000));
    for (const rows of slow) expect(count(rows)).toBe(0);
    // Made up: every 200th angle and the next are 45 degrees off, while the phone is steered gently
    const rows = [];
    for (let n = 0; n < 1000; n++) {
      const s = n * 0.016, turn = n < 60 ? 0 : 30 * Math.sin(s - 0.96), leap = n > 100 && n % 200 < 2 ? 45 : 0;
      const e = angles(moved(moved(held(60, 90), [0, 0, -turn], 1), [0, 0, leap], 1));
      rows.push(['m', n * 16, 0, 0, n < 60 ? 0 : -30 * Math.cos(s - 0.96)], ['o', n * 16 + 1, e.alpha, e.beta, e.gamma]);
    }
    expect(count(rows)).toBe(4);
    expect(count(rows, undefined, false)).toBe(4);       // a phone without a gyro
  });

  it('sees which of two sources is behind (the S23’s angles, the same ones handed over 24 ms earlier)', () => {
    const rows = checks['Galaxy S23'].filter(r => r[0] === 'o'), q = r => poseOf(event(r));
    const events = rows.map(r => ({ t: r[1], now: r[1], q: q(r) }));
    const out = lab.parts.compare(tilt, events, { problem: null, list: rows.map(r => ({ t: r[1] - 24, now: r[1] - 24, v: q(r) })) }, 16000);
    expect(Math.abs(out.behind - 24)).toBeLessThanOrEqual(2);
    expect(lab.parts.compare(tilt, events, { problem: 'missing', list: [] }, 16000).RelativeOrientationSensor).toEqual({ problem: 'missing' });
  });

  it('gives no verdict about the phone when the person did not follow, but does when the phone itself fell short', () => {
    const r = { rate: 60, adds: 0, wheel: 30, tilt: 9, lag: 180, agree: 0.1, jumps: 0, silent: 0 }, { untold } = lab.parts;
    expect(untold(r)).toContain('try again');
    expect(untold({ ...r, agree: 0.95 })).toBe(null);
    expect(untold({ ...r, agree: 0.95, silent: 30 })).toContain('stopped halfway');
    for (const own of [{ jumps: 9 }, { rate: 10 }]) { expect(untold({ ...r, ...own })).toBe(null); expect(lab.verdict({ ...r, ...own })).toBe('no'); }
  });

  it('judges, and says it in one line, also when nothing came', () => {
    const r = { rate: 60, adds: 0, wheel: 3, tilt: 3, dial: 6, lag: 180, agree: 0.95, jumps: 0, wheeloff: 7, saved: true };
    expect(lab.verdict(r)).toBe('good');
    expect(lab.verdict({ ...r, lag: 350 })).toBe('usable');
    expect(lab.verdict({ ...r, jumps: 5 })).toBe('no');
    expect(lab.verdict({ ...r, rate: 15 })).toBe('no');
    expect(lab.verdict({ ...r, dial: 35 })).toBe('usable');        // it still has a wheel and a tilt
    expect(lab.verdict({ ...r, dial: undefined })).toBe('good');   // "Test my phone" leaves the dial out
    expect(lab.verdict({ error: 'no motion sensor' })).toBe('no');
    C.labTest(lab);
    expect(C.sum('tilt', r)).toBe('without the delay the wheel is off by 3°, the tilt by 3°, the dial by 6° · 180 ms behind the mark, and with that the wheel is off by 7° · no jumps');
    expect(C.sum('tilt', { ...r, dial: 35 })).toContain('the dial by 35° (too much)');
    expect(lab.verdict({ ...r, dial: undefined, dialmissed: true })).toBe('usable');
    expect(C.sum('tilt', { ...r, dial: undefined, dialmissed: true })).toContain('the dial was not followed');
    expect(C.sum('tilt', { error: 'no motion sensor' })).toBe('no motion sensor');
  });
});
