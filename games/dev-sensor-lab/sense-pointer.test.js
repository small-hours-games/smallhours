import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

const load = (f, more = {}) => { const m = { exports: {} }; new Function('module', 'SH', ...Object.keys(more), readFileSync(new URL(f, import.meta.url), 'utf8'))(m, undefined, ...Object.values(more)); return m.exports; };
const KIT = '../../public/js/sense/pointer.js', TEST = './client/lib/test-05-pointer.js', FIXTURES = new URL('../../tests/frontend/fixtures/', import.meta.url);
const kit = load(KIT), lab = load(TEST), RAD = Math.PI / 180;

// ---- Real recordings, as [ms, alpha, beta, gamma] and the gyro as [ms, x, y, z] in degrees a second ----
const read = f => JSON.parse(readFileSync(new URL(f, FIXTURES), 'utf8'));
const split = (rows, kind, value, rate) => ({ angles: rows.filter(r => r[kind] === 'o').map(r => [r[1 - kind], ...value(r)]), gyro: rows.filter(r => r[kind] === 'm').map(r => [r[1 - kind], ...rate(r)]).filter(r => r[1] !== null) });
const REAL = [
  ...readdirSync(new URL('phone-checks/', FIXTURES)).map(f => [f, split(read(`phone-checks/${f}`).rows, 0, r => r.slice(2, 5), r => r.slice(8, 11))]),
  ...readdirSync(new URL('tennis-swings/', FIXTURES)).map(f => [f, split(read(`tennis-swings/${f}`).events, 1, r => r.slice(2, 5), r => r.slice(5, 8))]),
  ...readdirSync(new URL('ping-pong-strokes/', FIXTURES)).flatMap(f => read(`ping-pong-strokes/${f}`).takes.map((t, i) => [`${f} ${i}`, split(t.rows, 0, r => r.slice(2, 5), r => r.slice(8, 11))])),
];
const event = ([, alpha, beta, gamma]) => ({ alpha, beta, gamma });

// ---- A made-up hand: it trembles at 8 and 9 Hz, wanders a little, and the sensor gives steps of 0.1 degrees ----
function random(seed) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
/** goal(t in s) gives [yaw, pitch] in degrees; drift is in degrees a minute. feed(event, ms, true yaw, true pitch). */
function hand({ seconds, goal = () => [0, 0], drift = 0, seed = 5 }, feed) {
  const r = random(seed), noise = () => Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r());
  let wander = [0, 0];
  for (let ms = 0; ms < seconds * 1000; ms += 1000 / 60) {
    const s = ms / 1000, g = goal(s);
    wander = wander.map(v => v * 0.995 + noise() * 0.012);
    const yaw = g[0] + wander[0] + 0.12 * Math.sin(s * 56) + 0.04 * noise(), pitch = g[1] + wander[1] + 0.1 * Math.sin(s * 50) + 0.04 * noise();
    const step = v => Math.round(v * 10) / 10;
    feed({ alpha: step((yaw + drift * s / 60 + 355 + 360) % 360), beta: step(pitch + 20), gamma: 7 }, ms, yaw, pitch);
  }
}
/** Where a real laser would shine on a TV 28 degrees wide, straight ahead. */
const WALL = Math.tan(14 * RAD) * 2;
const laser = (yaw, pitch) => ({ x: 0.5 - Math.tan(yaw * RAD) / WALL, y: 0.5 - Math.tan(pitch * RAD) / Math.cos(yaw * RAD) / (WALL * 9 / 16) });
const towards = (x, y) => { const yaw = Math.atan((0.5 - x) * WALL) / RAD; return [yaw, Math.atan((0.5 - y) * WALL * 9 / 16 * Math.cos(yaw * RAD)) / RAD]; };
const off = (p, q) => 100 * Math.hypot(p.x - q.x, (p.y - q.y) * 9 / 16);

describe('pointer: from the angles to a spot (made-up angles)', () => {
  it('left is left and up is up, also across north, and rolling the phone changes nothing', () => {
    const p = kit.make();
    p.orient({ alpha: 355, beta: 10, gamma: 0 }, 0);
    expect(p.at()).toBeNull();
    p.mark(0.5, 0.5);
    expect(p.at()).toMatchObject({ x: 0.5, y: 0.5, on: true });
    const at = (alpha, beta, gamma) => { const q = kit.make({ raw: true, fix: false }); q.orient({ alpha: 355, beta: 10, gamma: 0 }, 0); q.mark(0.5, 0.5); return q.orient({ alpha, beta, gamma }, 20); };
    expect(at(5, 10, 0).x).toBeLessThan(0.3);
    expect(at(345, 10, 0).x).toBeGreaterThan(0.7);
    expect(at(355, 14, 0).y).toBeLessThan(0.3);
    expect(at(355, 10, 80)).toEqual(at(355, 10, 0));
    expect(at(100, 10, 0)).toMatchObject({ x: 0, on: false });
  });

  it('learns the TV from two corners, and says so when the two taps make no sense', () => {
    const p = kit.make({ fix: false });
    const spots = [[0.1, 0.1], [0.9, 0.9], [0.7, 0.25]], taps = [];
    hand({ seconds: 4.5, goal: s => towards(...spots[Math.floor(s / 1.5)]) }, (e, ms) => {
      p.orient(e, ms);
      if (taps.length < 2 && ms > taps.length * 1500 + 1400) { taps.push(ms); expect(p.mark(...spots[taps.length - 1], ms)).toBe(true); }
    });
    expect(p.wide()).toBeGreaterThan(26); expect(p.wide()).toBeLessThan(30);
    expect(off(p.at(), { x: 0.7, y: 0.25 })).toBeLessThan(2);

    const same = kit.make();
    same.orient({ alpha: 10, beta: 10, gamma: 0 }, 0); same.mark(0.1, 0.1, 0);
    same.orient({ alpha: 11, beta: 10, gamma: 0 }, 1000);
    expect(same.mark(0.9, 0.9, 1100)).toBe(false);
    expect(same.wide()).toBeCloseTo(30, 5);        // back to the usual TV
    same.forget();
    expect(same.at()).toBeNull();
  });

  it('is steady when still and close when moving', () => {
    // One mark in the middle; the hand goes to a new spot every two seconds and takes half a second for it.
    const goal = s => { const r = i => { const f = random(i * 77 + 9); f(); return [f() * 18 - 9, f() * 9 - 4.5]; }, i = Math.floor(s / 2), k = Math.min(1, (s % 2) / 0.5), e = k * k * k * (10 - 15 * k + 6 * k * k), a = r(i), b = r(i + 1); return a.map((v, j) => v + (b[j] - v) * e); };
    const measure = options => {
      const p = kit.make({ fix: false, wide: 28, ...options }), still = [], moving = [];
      let was = null, shake = 0, n = 0, marked = false;
      hand({ seconds: 40, goal }, (e, ms, yaw, pitch) => {
        const at = p.orient(e, ms);
        if (!marked) { if (ms > 1500) { const l = laser(yaw, pitch); p.mark(l.x, l.y, ms); marked = true; } return; }
        (ms % 2000 < 500 ? moving : still).push(off(at, laser(yaw, pitch)));
        if (was && ms % 2000 > 900) { shake += off(at, was); n += 1; }
        was = at;
      });
      const mean = l => l.reduce((a, b) => a + b) / l.length;
      return { still: mean(still), moving: mean(moving), shake: shake / n };
    };
    const raw = measure({ raw: true }), calm = measure({});
    expect(calm.shake).toBeLessThan(raw.shake / 4);
    expect(calm.still).toBeLessThan(1.2);
    expect(calm.moving).toBeLessThan(3);
  });

  it('takes a shot from before the tap, which pushes the phone down', () => {
    const p = kit.make({ raw: true, fix: false });
    for (let t = 0; t <= 1000; t += 16) p.orient({ alpha: 90, beta: t < 940 ? 20 : 17, gamma: 0 }, t);
    p.mark(0.5, 0.5, 900);
    expect(p.shot(1000)).toMatchObject({ x: expect.closeTo(0.5, 5), y: expect.closeTo(0.5, 5) });
    expect(p.at().y).toBeGreaterThan(0.6);
  });
});

describe('pointer: drift (made up, 4 degrees a minute)', () => {
  const after = (options, goal) => {
    const p = kit.make({ wide: 28, ...options });
    let marked = false, list = [];
    hand({ seconds: 60, drift: 4, goal }, (e, ms, yaw, pitch) => { const at = p.orient(e, ms); if (!marked && ms > 500) { p.mark(0.5, 0.5, ms); marked = true; } if (ms > 50000) list.push(off(at, laser(yaw, pitch))); });
    return list.reduce((a, b) => a + b) / list.length;
  };
  it('takes most of it away while the phone is held still', () => {
    expect(after({ fix: false })).toBeGreaterThan(10);
    expect(after({})).toBeLessThan(5);
  });

  it('does not take slow aiming for drift', () => {
    const run = options => { const p = kit.make({ raw: true, ...options }); for (let t = 0; t <= 6000; t += 16) { p.orient({ alpha: 100 + Math.max(0, t - 1000) / 1000 * 1.5, beta: 20, gamma: 0 }, t); if (t === 992) p.mark(0.5, 0.5, t); } return p.at().x; };
    expect(Math.abs(run({}) - run({ fix: false }))).toBeLessThan(0.02);
  });

  it('a rest beside the TV, however far, leaves the calibration alone', () => {
    for (const aside of [10, 18, 22, 25, 30, 34, 37, 60, -25]) {
      const p = kit.make({ raw: true });
      for (let t = 0; t <= 8000; t += 16) { p.orient({ alpha: t > 1000 && t < 6000 ? 100 - aside : 100, beta: 20, gamma: 0 }, t); if (t === 992) p.mark(0.5, 0.5, t); }
      expect(p.at().x, `${aside} degrees`).toBeCloseTo(0.5, 2);
    }
  });

  it('corrects at most a tenth of a degree a second, as its header says', () => {
    // 0.3 degrees a second passes for still, and may be somebody who aims slowly
    const p = kit.make({ raw: true });
    for (let t = 0; t <= 11000; t += 16) { p.orient({ alpha: 100 + Math.max(0, t - 1000) * 0.0003, beta: 20, gamma: 0 }, t); if (t === 992) p.mark(0.5, 0.5, t); }
    const degrees = p.corrected().x * p.wide();
    expect(degrees).toBeGreaterThan(0.7); expect(degrees).toBeLessThan(1.1);
  });

  it('tells how far beside the picture a shot was', () => {
    const p = kit.make({ raw: true });
    p.orient({ alpha: 100, beta: 20, gamma: 0 }, 0); p.mark(0.5, 0.5, 0); p.orient({ alpha: 125, beta: 20, gamma: 0 }, 1000);
    expect(p.shot(1100)).toMatchObject({ x: 0, on: false, wallX: expect.closeTo(-0.37, 2) });
    expect(lab.parts.missBy(p.shot(1100), [0.12, 0.5])).toBeCloseTo(49, 0);
    expect(lab.parts.missBy({ x: 0, y: 0.5, wallX: -9, wallY: 0.5 }, [0.5, 0.5])).toBe(100);
  });

  it('believes a part of a miss at a known target, and nothing of a wild shot', () => {
    const p = kit.make({ raw: true });
    p.orient({ alpha: 100, beta: 20, gamma: 0 }, 0); p.mark(0.5, 0.5, 0);
    p.known(0.6, 0.5, 0);
    expect(p.at().x).toBeCloseTo(0.535, 5);
    p.known(1, 0.5, 0);
    expect(p.at().x).toBeCloseTo(0.535, 5);
  });
});

describe('pointer on recordings of real phones', () => {
  it('left on these phones is the left of their gyro', () => {
    for (const f of ['cheaper-samsung.json', 'galaxy-s23.json']) {
      const { angles, gyro } = REAL.find(r => r[0] === f)[1];
      let same = 0, all = 0;
      for (let i = 1; i < angles.length; i++) {
        const [t, alpha, beta, gamma] = angles[i], dt = (t - angles[i - 1][0]) / 1000, w = gyro.find(g => g[0] >= t);
        if (!w || dt < 0.012 || Math.abs(beta) > 50 || Math.abs(gamma) > 40) continue;
        // The turning around the room's upright axis, from the gyro's three
        const up = -Math.cos(beta * RAD) * Math.sin(gamma * RAD) * w[1] + Math.sin(beta * RAD) * w[2] + Math.cos(beta * RAD) * Math.cos(gamma * RAD) * w[3];
        const v = kit.short(kit.aim({ alpha, beta }).yaw - kit.aim({ alpha: angles[i - 1][1], beta: angles[i - 1][2] }).yaw) / dt;
        if (Math.abs(up) < 100) continue;
        all += 1; if (Math.sign(up) === Math.sign(v)) same += 1;
      }
      expect(all, f).toBeGreaterThan(50);
      expect(same / all, f).toBeGreaterThan(0.85);
    }
  });

  it('swings are not taken for drift', () => {
    const moved = [];
    for (const [name, { angles }] of REAL) {
      const p = kit.make();
      angles.forEach((r, i) => { const at = p.orient(event(r), r[0]); if (i === 5) p.mark(0.5, 0.5, r[0]); if (at) expect(at.x >= 0 && at.x <= 1 && at.y >= 0 && at.y <= 1, name).toBe(true); });
      if (angles.at(-1)[0] - angles[0][0] < 5000) moved.push(Math.abs(p.corrected().x));      // one stroke or so
    }
    expect(REAL.length).toBeGreaterThan(40);
    if (process.env.SHOW) console.log(moved.length, 'strokes, most', Math.max(...moved), 'over 5%:', moved.filter(v => v > 0.05).length);
    expect(Math.max(...moved)).toBeLessThan(0.01);
  });

  it('jerks less than half as much in a hand that is nearly still', () => {
    // Half a second in which no gyro axis passes 12 degrees a second: people waiting for the next stroke
    const raw = [], calm = [];
    for (const [, { angles, gyro }] of REAL) {
      const dots = [{ raw: true, fix: false }, { fix: false }].map(o => { const p = kit.make(o); return angles.map((r, i) => { const at = p.orient(event(r), r[0]); if (i === 5) p.mark(0.5, 0.5, r[0]); return at && at.on ? [at.x, at.y] : null; }); });
      for (let from = angles[0][0] + 400; from < angles.at(-1)[0] - 500; from += 500) {
        const turns = gyro.filter(g => g[0] >= from && g[0] < from + 500), at = angles.map((r, i) => i).filter(i => angles[i][0] >= from && angles[i][0] < from + 500);
        if (turns.length < 15 || at.length < 15 || turns.some(g => Math.max(Math.abs(g[1]), Math.abs(g[2]), Math.abs(g[3])) > 12) || at.some(i => !dots[0][i] || !dots[1][i])) continue;
        // How far each dot is from halfway between its neighbours: these hands also wander, and that has to be followed
        const steps = d => at.slice(1, -1).map(i => Math.hypot(d[i][0] - (d[i - 1][0] + d[i + 1][0]) / 2, (d[i][1] - (d[i - 1][1] + d[i + 1][1]) / 2) * 9 / 16) * 100).reduce((a, b) => a + b) / (at.length - 2);
        raw.push(steps(dots[0])); calm.push(steps(dots[1]));
      }
    }
    const mean = l => l.reduce((a, b) => a + b, 0) / l.length;
    if (process.env.SHOW) console.log(raw.length, 'still halves of a second, jerk in %', mean(raw), mean(calm));
    expect(raw.length).toBeGreaterThan(5);
    expect(mean(calm)).toBeLessThan(mean(raw) / 2);
  });

  it('the steadying does not delay a real swing by more than a reading', () => {
    for (const [name, { angles }] of REAL.slice(0, 2)) {
      const feed = kit.steady(), raw = [], out = [];
      let yaw = 0;
      angles.forEach((r, i) => { if (i) yaw += kit.short(kit.aim(event(r)).yaw - kit.aim(event(angles[i - 1])).yaw); raw.push([r[0], yaw]); out.push(feed(yaw, i ? (r[0] - angles[i - 1][0]) / 1000 : 0)); });
      const at = t => { const i = Math.max(1, raw.findIndex(q => q[0] >= t)), a = raw[i - 1], b = raw[i]; return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0] || 1); };
      const error = lag => { let e = 0; for (let i = 20; i < raw.length; i++) e += (out[i] - at(raw[i][0] - lag)) ** 2; return e; };
      const lags = Array.from({ length: 21 }, (_, i) => i * 5), best = lags.reduce((a, b) => (error(b) < error(a) ? b : a));
      if (process.env.SHOW) console.log(name, 'late by', best, 'ms');
      expect(best, name).toBeLessThanOrEqual(17);
    }
  });
});

// ---- The Lab test itself, with a made-up person and a clock of its own, so that it takes no time ----
// corner, ring: ms before a tap. aside: degrees beside the TV during the wave. sloppy: how far each aim is off, in degrees.
// steers: puts the dot in the ring, whatever the drift. wrongFirst: does not move between the first two corners.
async function play({ quick = false, drift = 0, taps = true, sensor = true, kitGone = false, stopAt = Infinity, corner = 1000, ring = 1000, aside = 0, sloppy = 0, steers = false, wrongFirst = false, shake = 0.1, step = 16, long = false, seed = 5 } = {}) {
  let now = 1000, area = null, orient = null, motion = null, result = null, saved = null, live = {}, stopped = false, go = true;
  const chance = random(seed), gauss = () => Math.sqrt(-2 * Math.log(chance())) * Math.cos(2 * Math.PI * chance());
  const waits = [], STOP = new Error('the test was stopped'), said = [], lives = [];
  const test = load(TEST, { performance: { now: () => now }, navigator: {} });
  const it = {
    quick, get stopped() { return stopped; },
    say(text) { said.push(text); }, live(l) { live = l; lives.push(now); }, go: async () => {},
    wait: ms => new Promise((ok, no) => waits.push({ at: now + ms, ok, no })),
    onOrient(fn) { orient = fn; }, onMotion(fn) { motion = fn; },
    area(cls) { return area = cls === null ? null : { textContent: '', addEventListener(_n, fn) { this.tap = fn; } }; },
    async save(more) { saved = JSON.parse(JSON.stringify(more)); return true; },
    done(r) { result = r; },
  };
  const sense = { load: async () => { if (kitGone) throw new Error('pointer could not be fetched'); }, pointer: kit.make };
  const source = readFileSync(new URL(TEST, import.meta.url), 'utf8'), m = { exports: {} };
  new Function('module', 'SH', 'performance', 'navigator', source)(m, { sense }, { now: () => now }, {});
  const from = now;
  let error = null;
  const run = m.exports.run(it).catch(e => { error = e; }).finally(() => { go = false; });
  let aimAt = [0, 0], key = '', since = now, off2 = [0, 0], corners = 0, lead = 0;
  for (let i = 0; go && i < 20000; i++) {
    now += step;
    if (now - from > stopAt && !stopped) { stopped = true; waits.splice(0).forEach(w => w.no(STOP)); }
    const slid = drift * (now - from) / 60000, k = [live.step, live.rx, live.ry].join();
    if (k !== key) { key = k; since = now; off2 = [sloppy * gauss(), sloppy * gauss()]; if (live.step === 'aim') corners += 1; }
    const goal = live.step === 'wave' ? [-aside, 0] : live.rx == null ? [0, 0] : wrongFirst && corners === 2 ? towards(0.12, 0.15) : towards(live.rx, live.ry);
    if (steers && live.step === 'ring') lead += (goal[0] - towards(live.x, live.y)[0]) * 0.03;
    aimAt = aimAt.map((v, j) => v + (goal[j] + off2[j] + (j || live.step !== 'ring' ? 0 : lead) - v) * 0.12);
    if (sensor && orient) orient({ timeStamp: now, alpha: (360 + aimAt[0] + shake * Math.sin(now * 0.056) + slid) % 360, beta: 15 + aimAt[1], gamma: 3 + (long ? Math.sin(now) : 0) });
    if (sensor && motion && long) { const v = { x: Math.sin(now), y: Math.cos(now), z: Math.sin(now * 2) }; motion({ timeStamp: now, acceleration: v, accelerationIncludingGravity: v, rotationRate: { alpha: v.x * 9, beta: v.y * 9, gamma: v.z * 9 } }); }
    if (taps && area && now - since > (live.step === 'ring' ? ring : corner)) { area.tap({ timeStamp: now, preventDefault() {} }); since = now; }
    waits.filter(w => w.at <= now).forEach(w => { waits.splice(waits.indexOf(w), 1); w.ok(); });
    await new Promise(ok => setImmediate(ok));
  }
  await run;
  return { result, saved, error, seconds: (now - from) / 1000, orient, said, lives, test };
}

describe('the Lab test "Laser pointer" with a made-up person', () => {
  it('measures how close, how fast, and a drift of 3 degrees a minute, and saves the readings', async () => {
    const { result, saved, seconds, orient, lives } = await play({ drift: 3 });
    expect(result).toMatchObject({ of: 8, hits: 8, fit: true, saved: true });
    expect(result.miss).toBeLessThan(2);
    expect(result.wide).toBeGreaterThan(26); expect(result.wide).toBeLessThan(30);
    expect(result.drift).toBeGreaterThan(2); expect(result.drift).toBeLessThan(4);
    expect(result.unsure).toBeLessThan(2);
    expect(seconds).toBeLessThan(45);
    expect(orient).toBeNull();
    expect(lab.verdict(result)).toBe('good');
    expect(Object.keys(result).every(k => /^[a-z]{1,16}$/.test(k)) && Object.keys(result).length < 23).toBe(true);
    expect(saved.steps.map(s => s.id)).toEqual(['corners', 'rings', 'wave', 'blind']);
    expect(saved.rows.length).toBeLessThan(8000);
    expect(saved.rows.filter(r => r[0] === 't')).toHaveLength(12);
    expect(lives.length / seconds).toBeLessThan(11);
  });

  it('is short in "Test my phone"', async () => {
    const { result, seconds } = await play({ quick: true });
    expect(result.of).toBe(4);
    expect(seconds).toBeLessThan(20);
  });

  it('ends by itself without a sensor and without taps, and lets go when it is stopped', async () => {
    const none = await play({ sensor: false });
    expect(none.result.error).toMatch('no motion sensor'); expect(none.seconds).toBeLessThan(15);
    const idle = await play({ taps: false });
    expect(idle.result.error).toMatch('no tap'); expect(idle.orient).toBeNull();
    const halfway = await play({ stopAt: 5000 });
    expect(halfway.result).toBeNull(); expect(halfway.error.message).toMatch('stopped'); expect(halfway.orient).toBeNull();
    expect((await play({ kitGone: true })).error.message).toMatch('could not be fetched');
    expect(lab.verdict({ error: 'x' })).toBe('no');
  });

  it('puts the numbers in words, also when nothing was hit', () => {
    expect(lab.sum({ of: 8, hits: 0 })).toBe('no ring was hit');
    expect(lab.sum({ of: 8, hits: 7, miss: 2.1, seconds: 1.4, blind: 4, drift: -3, unsure: 2 })).toBe('7 of 8 rings, off by 2.1% of the screen, 1.4 s a ring · without the dot off by 4%, drift 3° a minute (± 2)');
    expect(lab.sum({ of: 8, hits: 7, miss: 2.1, seconds: 1.4, blind: 4, drift: 1.5, unsure: 6 })).toMatch('no clear drift: 1.5° a minute (± 6)');
    expect(lab.verdict({ of: 8, hits: 5, miss: 5, seconds: 3, rate: 60, fit: true })).toBe('usable');
    expect(lab.verdict({ of: 8, hits: 2, miss: 9, seconds: 3, rate: 60, fit: true })).toBe('no');
    expect(lab.parts.driftOf([{ yaw: 0, pitch: 0 }, { yaw: 10, pitch: 5 }], [{ yaw: 1, pitch: 1 }, { yaw: 11, pitch: 6 }], 30000)).toMatchObject({ drift: 2 });
    expect(lab.parts.tremble([[0.5, 0.5]])).toBeNull();
  });

  it('a phone held beside the TV during the wave comes back to the same spot', async () => {
    const { result } = await play({ aside: 25 });
    expect(result.blind).toBeLessThan(2);
    expect(result.blind - result.plain).toBeLessThan(1);
  });

  it('asks for the corners again when they do not fit, and goes on with the new ones', async () => {
    const { result, said } = await play({ wrongFirst: true });
    expect(said.filter(t => t.startsWith('That did not fit'))).toHaveLength(2);
    expect(result).toMatchObject({ fit: true, hits: 8 });
    expect(result.wide).toBeGreaterThan(26);
  });

  it('measures the trembling', async () => {
    const calm = await play({ shake: 0.02 }), shaky = await play({ shake: 0.6 });
    expect(shaky.result.tremble).toBeGreaterThan(0.1);
    expect(shaky.result.tremble).toBeGreaterThan(calm.result.tremble * 2);
  });

  it('is not good after a few rings only, and does not count a ring the clock cut off', async () => {
    const slow = await play({ quick: true, corner: 14500, ring: 4000 });
    expect(slow.result.of).toBeLessThan(4); expect(slow.result.of).toBeGreaterThan(1);
    expect(slow.result.hits).toBe(slow.result.of);
    expect(lab.verdict(slow.result)).not.toBe('good');
    expect(slow.seconds).toBeLessThan(47);
    const cut = await play({ quick: true, corner: 14000, ring: 6000 });      // the clock stops the third ring
    expect(cut.result).toMatchObject({ of: 2, hits: 2 });
    const slower = await play({ quick: true, corner: 18500, ring: 4000 });
    expect(slower.result.of).toBeLessThan(3);
    expect(lab.verdict(slower.result)).toBe('no');
    expect(lab.sum(slower.result)).toMatch('too few rings in the time');
  });

  it('a phone that slides away is not good, although the person hits every ring', async () => {
    const some = await play({ drift: 20, steers: true, ring: 1500 }), much = await play({ drift: 60, steers: true, ring: 1500 });
    expect(some.result.hits).toBe(8); expect(lab.verdict(some.result)).toBe('usable');
    expect(much.result.hits).toBeGreaterThan(6); expect(lab.verdict(much.result)).toBe('no');
    if (process.env.SHOW) console.log(lab.sum(some.result), '|', lab.sum(much.result), '|', lab.sum((await play({ quick: true, sloppy: 1 })).result));
  });

  it('each limit of the verdict counts', () => {
    const best = { of: 8, hits: 8, miss: 1, seconds: 1, rate: 60, fit: true, late: 10, blind: 4, drift: 1, unsure: 3 }, v = more => lab.verdict({ ...best, ...more });
    expect(v({})).toBe('good');
    for (const more of [{ of: 3, hits: 3 }, { hits: 6 }, { miss: 4 }, { seconds: 2.5 }, { rate: 25 }, { fit: false }, { late: 150 }, { blind: 25 }, { drift: -20 }]) expect(v(more), JSON.stringify(more)).toBe('usable');
    for (const more of [{ of: 2, hits: 2 }, { hits: 3 }, { miss: 7 }, { seconds: 4 }, { rate: 15 }, { late: 400 }, { drift: 60 }]) expect(v(more), JSON.stringify(more)).toBe('no');
    expect(v({ drift: 20, unsure: 15 })).toBe('good');          // not surely there
  });

  it('calls a drift clear in about one of twenty tests of a phone without any', () => {
    const { driftOf } = lab.parts, r = random(77), g = () => Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r()), aim = () => ({ yaw: g(), pitch: g() });
    let clear = 0;
    for (let i = 0; i < 20000; i++) { const d = driftOf([aim(), aim()], [aim(), aim()], 30000); if (Math.abs(d.drift) > d.unsure) clear += 1; }
    expect(clear / 20000).toBeGreaterThan(0.03); expect(clear / 20000).toBeLessThan(0.07);
    const zero = { yaw: 0, pitch: 0 };
    expect(driftOf([zero, zero], [{ yaw: 1, pitch: 3 }, { yaw: 1, pitch: -3 }], 30000).unsure).toBeGreaterThan(6);
  });

  it('a fast phone with long numbers and a slow person still fits in what the server takes', async () => {
    for (const step of [5, 13]) {
      const { saved, result } = await play({ long: true, step, corner: 7000, ring: 8000 });
      expect(result.of).toBeGreaterThan(3);
      expect(saved.rows.length, `every ${step} ms`).toBeLessThan(12000);
      expect(JSON.stringify(saved).length, `every ${step} ms`).toBeLessThan(1150000);
      expect(saved.rows.every(r => r.slice(1).every(n => n === null || Math.abs(n * 100 - Math.round(n * 100)) < 1e-5))).toBe(true);
    }
  }, 30000);
});

// ---- The TV, with only as much of a page as tv() touches ----
function screen(people) {
  const el = () => { const on = new Set(); return { hidden: true, style: {}, textContent: '', on, classList: { contains: c => on.has(c), toggle: (c, yes) => { if (yes) on.add(c); else on.delete(c); } }, prepend(b) { this.before = b.textContent; } }; };
  const parent = { querySelectorAll: () => boxes };
  const boxes = people.map((name, i) => {
    const parts = Object.fromEntries(['tv', 'ring', 'dot', 'shot', 'text'].map(k => ['.sl-pointer-' + k, el()]));
    parts['.sl-live-head'] = { textContent: name };
    const pieces = [el(), el()]; parts['.sl-pointer-ring'].querySelectorAll = () => pieces;
    return { dataset: { i: String(i) }, parentNode: parent, classList: { contains: c => c === 'sl-live-pointer' }, querySelector: q => parts[q], part: k => parts['.sl-pointer-' + k], pieces };
  });
  return boxes;
}

describe('the picture on the TV', () => {
  const { tv } = load(TEST, { document: { createElement: () => ({}) } });
  const live = { step: 'ring', text: 'Put the dot in the ring, then tap.', rx: 0.72, ry: 0.3, x: 0.5, y: 0.25, n: 2, of: 8, hits: 1 };

  it('puts ring, dot, shot and words where they belong', () => {
    const [box] = screen(['Ada']);
    tv(box, live);
    expect(box.part('ring')).toMatchObject({ hidden: false, style: { transform: 'translate(72.00%,30.00%)' } });
    expect(box.part('dot')).toMatchObject({ hidden: false, style: { transform: 'translate(50.00%,25.00%)' } });
    expect(box.part('shot').hidden).toBe(true);
    expect(box.part('text').textContent).toBe('Put the dot in the ring, then tap. 1 hit, 2 of 8');
    expect(box.pieces[0].style.maskImage).toBe('');
    tv(box, { ...live, sx: 0.7, sy: 0.3, good: true });
    expect(box.part('shot').hidden).toBe(false); expect(box.part('shot').on.has('sl-pointer-good')).toBe(true);
    tv(box, { step: 'wave', text: 'Wave' });
    expect(box.part('ring').hidden && box.part('dot').hidden).toBe(true);
  });

  it('gives everybody other pieces of a ring they share', () => {
    const boxes = screen(['Ada', 'Bo', 'Cy']);
    boxes.forEach(b => tv(b, live));
    expect(boxes.map(b => /from (\d+)deg,#000 0 (\d+)deg/.exec(b.pieces[0].style.maskImage).slice(1).map(Number))).toEqual([[0, 40], [40, 40], [80, 40]]);
    expect(boxes.map(b => b.part('text').before)).toEqual(['Ada: ', 'Bo: ', 'Cy: ']);
  });
});
