import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

const load = (f, more = {}) => { const m = { exports: {} }; new Function('module', 'SH', ...Object.keys(more), readFileSync(new URL(f, import.meta.url), 'utf8'))(m, undefined, ...Object.values(more)); return m.exports; };
const { detector, make } = load('../../public/js/sense/gesture.js'), test = load('./client/lib/test-02-gesture.js'), C = load('./client/lib/controls.js');
const FIXTURES = new URL('../../tests/frontend/fixtures/', import.meta.url);
const read = f => JSON.parse(readFileSync(new URL(f, FIXTURES), 'utf8'));

/** Plays readings [ms, acceleration, with gravity, turning speed] and then a second of holding still. */
function play(rows, opts = {}) {
  const out = [], d = detector({ ...opts, onGesture: g => out.push(g) }), last = rows[rows.length - 1];
  rows.forEach(r => d.move(...r));
  for (let i = 1; i < 60; i++) d.move(last[0] + i * 16.7, [0, 0, 0], last[2], [0, 0, 0]);
  return out;
}
const readings = rows => rows.filter(r => r[0] === 'm').map(r => [r[1], r.slice(2, 5), r.slice(5, 8), r.slice(8, 11)]);
const takes = readdirSync(new URL('ping-pong-strokes/', FIXTURES)).flatMap(f => read('ping-pong-strokes/' + f).takes);
/** A tennis recording, which has no gravity in it: worked out from the recorded angle, as a phone would give it. */
function tennis(file) {
  const rows = [];
  let up = null;
  for (const e of read('tennis-swings/' + file).events) {
    if (e[1] === 'o') { const b = e[3] * Math.PI / 180, c = e[4] * Math.PI / 180; up = [-Math.cos(b) * Math.sin(c), Math.sin(b), Math.cos(b) * Math.cos(c)]; }
    else rows.push([e[0], e.slice(2, 5), up && up.map((v, i) => v * 9.81 + e[2 + i]), e.slice(5, 8)]);
  }
  return rows;
}
const names = list => list.map(g => g.type + (g.dir ? ' ' + g.dir : ''));

describe('hand gestures, on recordings of real Android phones', () => {
  // The thresholds were chosen with these same recordings: this shows that they fit, not how they do on other phones.
  const strokes = takes.filter(t => !/hold|none|slow|serve/.test(t.kind));      // a serve is a toss and a hit: two movements

  it('finds one swing in a racket stroke, soon after its fastest moment', () => {
    let hit = 0, extra = 0;
    const late = [];
    for (const t of strokes) {
      const swings = play(readings(t.rows), { want: ['swing', 'flick', 'shake', 'tap', 'double'] }).filter(g => g.type === 'swing');
      const mine = swings.filter(g => Math.abs(g.t - t.beat) < 650);
      if (mine.length) { hit += 1; late.push(mine[0].at - mine[0].t); }
      extra += swings.length - Math.min(1, mine.length);
    }
    expect(strokes).toHaveLength(230);
    expect(hit).toBeGreaterThanOrEqual(220);
    expect(extra).toBeLessThanOrEqual(16);
    expect(late.sort((a, b) => a - b)[Math.floor(late.length / 2)]).toBeLessThan(70);
  });

  it('knows a forehand (to the left, right hand) from a backhand (to the right)', () => {
    const way = { fh: 'left', bh: 'right' };
    let right = 0, all = 0;
    for (const t of strokes.filter(s => way[s.kind])) {
      const g = play(readings(t.rows), { want: ['swing'] }).find(s => Math.abs(s.t - t.beat) < 650);
      all += 1; right += g?.dir === way[t.kind] ? 1 : 0;
    }
    expect(all).toBe(116);
    expect(right).toBeGreaterThanOrEqual(112);
  });

  it('counts the soft and the hard swings of two other phones, without their run-ups', () => {
    const swings = f => play(readings(read(`phone-checks/${f}.json`).rows), { want: ['swing'] });
    const s23 = swings('galaxy-s23');
    expect(s23.filter(g => g.t > 27032)).toHaveLength(6);
    expect(s23.filter(g => g.t > 27032).every(g => g.speed > 1500)).toBe(true);
    expect(swings('cheaper-samsung')).toHaveLength(15);       // its gyro stops at 1147 on each axis
  });

  it('tells the run-up of a hard swing with eager, and then the swing itself instead', () => {
    const swings = eager => play(readings(read('phone-checks/galaxy-s23.json').rows), { want: ['swing'], eager }).filter(g => g.t > 27032);
    const hard = swings(false), eager = swings(true);
    for (const g of hard) expect(eager.some(e => e.t === g.t && e.dir === g.dir && e.speed === g.speed)).toBe(true);
    const again = eager.filter(g => g.instead);
    expect(again.length).toBeGreaterThanOrEqual(5);
    for (const g of again) expect(eager[eager.indexOf(g) - 1].speed).toBeLessThan(g.speed);
    expect(hard.some(g => g.instead)).toBe(false);
  });

  it('knows the sides of the tennis swings too, once it knows which way is up', () => {
    for (const [f, dir] of [['fh-drive', 'left'], ['fh-slice', 'left'], ['fh-topspin', 'left'], ['fh-soft', 'left'], ['bh-drive', 'right']]) expect([f, ...names(play(tennis(f + '.json')))]).toContain('swing ' + dir);
    const thrown = readdirSync(new URL('tennis-swings/', FIXTURES)).filter(f => play(tennis(f)).some(g => g.type === 'throw'));
    expect(thrown).toEqual(['fh-hard.json', 'lob.json']);     // a known mix-up, see the top of gesture.js
    const blind = play(tennis('fh-drive.json').map(([t, a, , w]) => [t, a, null, w]));
    expect(blind.map(g => [g.type, g.dir])).toEqual([['swing', undefined]]);      // no guess without knowing up
  });

  it('never takes a stroke for a shake, and hardly ever for a tap', () => {
    const others = takes.flatMap(t => play(readings(t.rows), { want: ['shake', 'tap'] }));
    const played = readdirSync(new URL('tennis-swings/', FIXTURES)).flatMap(f => play(tennis(f), { want: ['shake', 'tap'] }));
    const checks = ['galaxy-s23', 'cheaper-samsung'].flatMap(f => play(readings(read(`phone-checks/${f}.json`).rows), { want: ['shake', 'tap'] }));
    expect(names([...others, ...played, ...checks]).filter(n => n === 'shake')).toEqual([]);
    expect(others.length + played.length + checks.length).toBeLessThanOrEqual(1);
  });

  it('says nothing while the phone is held still', () => {
    const still = [...takes.filter(t => t.kind === 'none').map(t => readings(t.rows)), tennis('still.json')];
    expect(still).toHaveLength(21);
    expect(still.flatMap(rows => play(rows))).toEqual([]);
  });
});

// Made-up signals: there is no real recording of these yet. They show that the logic holds together, not that it works
// in a hand. The Lab test saves the recordings that can.
const UP = [0, 6.9, 6.9], NOISE = [0.05, -0.04, 0.06];       // held to read, and the tremble of a hand
function made(ms, at) { const rows = []; for (let t = 0; t < ms; t += 16.7) { const { a = NOISE, w = [2, 1, 1] } = at(t) || {}; rows.push([t, a, a.map((v, i) => v + UP[i]), w]); } return rows; }
const bump = (t, from, ms) => (t > from && t < from + ms ? Math.sin(Math.PI * (t - from) / ms) : 0);
const flick = (axis, sign) => made(900, t => { const v = sign * (bump(t, 400, 130) * 500 - bump(t, 560, 180) * 330), w = [0, 0, 0]; w[axis] = v; return { a: [Math.abs(v) / 60, 0, 0], w }; });
const shaking = (hz, ms) => made(ms + 600, t => { const s = t > 300 && t < 300 + ms ? Math.sin(2 * Math.PI * hz * (t - 300) / 1000) : 0; return { a: [25 * s, 4 * s, 0], w: [0, 0, 300 * s] }; });
const tapping = (...times) => made(1500, t => (times.some(at => t >= at && t < at + 16.7) ? { a: [0.4, 0.3, 6], w: [15, 8, 3] } : null));

describe('hand gestures, on made-up signals', () => {
  it('tells which way a flick went, and says it at once when nothing else is wanted', () => {
    const dirs = [[1, 1, 'right'], [1, -1, 'left'], [2, -1, 'right'], [2, 1, 'left'], [0, 1, 'up'], [0, -1, 'down']];
    for (const [axis, sign, dir] of dirs) expect(names(play(flick(axis, sign)))).toEqual(['flick ' + dir]);
    const wait = want => { const [g] = play(flick(1, 1), { want }); return g.at - g.t; };
    expect(wait(['flick'])).toBeLessThan(60);
    expect(wait(['flick', 'swing'])).toBeGreaterThan(200);
  });

  it('means the same by left and right at every tilt', () => {
    const turned = (tilt, axis, sign) => {
      const b = tilt * Math.PI / 180, up = [0, Math.sin(b), Math.cos(b)], round = axis === 'vertical' ? up : axis === 'glass' ? [0, 0, 1] : [0, 1, 0];
      return names(play(flick(1, sign).map(([t, a, , w]) => [t, a, up.map((v, i) => v * 9.81 + a[i]), round.map(v => v * w[1])]), { want: ['flick'] }));
    };
    for (const tilt of [0, 20, 35, 45, 55, 65, 70, 90]) for (const axis of ['vertical', 'glass']) {
      expect([tilt, axis, turned(tilt, axis, 1)]).toEqual([tilt, axis, ['flick left']]);
      expect([tilt, axis, turned(tilt, axis, -1)]).toEqual([tilt, axis, ['flick right']]);
    }
    expect([0, 20, 45, 55].map(tilt => turned(tilt, 'long', 1)[0])).toEqual(Array(4).fill('flick right'));   // the glass turns to the right
    expect([65, 90].map(tilt => turned(tilt, 'long', 1)[0])).toEqual(Array(2).fill('flick left'));           // here that is a turn around the vertical
  });

  it('does not take the even swing of a walk for a shake', () => {
    const walk = (push, hz) => made(6000, t => ({ a: [0, 0.7, 0.7].map(v => v * push * Math.sin(2 * Math.PI * hz * t / 1000)), w: [20, 10, 10] }));
    for (const [push, hz] of [[5, 2], [9, 2], [12, 2.6]]) expect(play(walk(push, hz))).toEqual([]);
    expect(names(play(walk(20, 2.8)))).toEqual(['shake']);     // a hard jog cannot be told from a shake
  });

  it('gives a harder movement more strength, and `least` moves the limit', () => {
    const side = speed => made(1400, t => { const v = bump(t, 400, 320); return { a: [40 * v, 0, 0], w: [0, speed * 0.7 * v, speed * 0.7 * v] }; });
    const strength = speed => play(side(speed), { want: ['swing'] })[0].strength;
    expect(strength(800)).toBeGreaterThan(0.1);
    expect(strength(1300)).toBeGreaterThan(strength(800) + 0.2);
    expect(strength(2500)).toBe(1);
    expect(play(side(550), { want: ['swing'] })).toEqual([]);
    expect(play(side(550), { want: ['swing'], least: 0.7 })).toHaveLength(1);
    expect(play(side(800), { want: ['swing'], least: 1.4 })).toEqual([]);
  });

  it('knows a swing up from a swing down', () => {
    // Up starts with the top edge towards the floor, down with it towards the ceiling: 143 degrees each.
    const lift = (from, sign) => {
      let tilt = from;
      return names(play(made(1400, t => { const v = bump(t, 400, 250); return { a: [0, 0, 40 * v], w: [sign * 900 * v, 0, 0] }; }).map(([t, a, , w]) => {
        tilt += w[0] * 0.0167;
        const b = tilt * Math.PI / 180;
        return [t, a, [0, Math.sin(b) * 9.81 + a[1], Math.cos(b) * 9.81 + a[2]], w];
      }), { want: ['swing'] }));
    };
    expect(lift(-65, 1)).toEqual(['swing up']);
    expect(lift(90, -1)).toEqual(['swing down']);
  });

  it('counts a shake and a shake is nothing else', () => {
    for (const hz of [2.5, 4, 5]) {
      const out = play(shaking(hz, 10 / hz * 1000));
      expect(names(out)).toEqual(['shake']);
      expect(Math.abs(out[0].count - 10)).toBeLessThanOrEqual(1);
      expect(out[0].tempo).toBeCloseTo(hz, 0);
    }
  });

  it('tells one tap from two, and leaves out a finger on the glass', () => {
    expect(names(play(tapping(500)))).toEqual(['tap']);
    expect(names(play(tapping(500, 750)))).toEqual(['double']);
    expect(names(play(tapping(400, 1100)))).toEqual(['tap', 'tap']);
    const out = [], d = detector({ onGesture: g => out.push(g) });
    tapping(500).forEach(r => { d.move(...r); if (r[0] > 510 && r[0] < 530) d.touched(r[0]); });
    expect(out).toEqual([]);
  });

  it('knows a throw, over- or underarm, and a phone that gives accelerations the other way round', () => {
    const roll = sign => made(1400, t => { const v = bump(t, 400, 320); return { a: [0, 45 * v, 10 * v], w: [sign * 1100 * v, 60 * v, 0] }; });
    expect(names(play(roll(1)))).toEqual(['throw under']);
    expect(names(play(roll(-1)))).toEqual(['throw over']);
    const side = made(1400, t => { const v = bump(t, 400, 320); return { a: [40 * v, 0, 0], w: [0, 800 * v, 800 * v] }; });   // around upright: to the left
    const out = [], d = detector({ onGesture: g => out.push(g) });
    side.forEach(([t, a, g, w]) => { d.move(t, a.map(v => -v), g.map(v => -v), w); if (t < 100) d.angle(45, 0, g.map(v => -v)); });
    expect(names(play(side))).toEqual(['swing left']);
    expect(names(out)).toEqual(['swing left']);
  });

  it('goes on without a gyro: shakes and taps only', () => {
    const none = rows => rows.map(([t, , g]) => [t, null, g, null]);
    expect(names(play(none(tapping(500))))).toEqual(['tap']);
    expect(names(play(none(shaking(4, 2500))))).toEqual(['shake']);
  });
});

describe('the kit part as a game gets it', () => {
  afterEach(() => vi.unstubAllGlobals());
  const o = v => ({ x: v[0], y: v[1], z: v[2] });
  const event = ([t, a, g, w]) => ({ timeStamp: t, acceleration: o(a), accelerationIncludingGravity: o(g), rotationRate: { alpha: w[0], beta: w[1], gamma: w[2] } });

  it('listens to the page, counts a shake live, and lets go of everything', () => {
    const on = [];
    vi.stubGlobal('window', { addEventListener: (type, fn) => on.push([type, fn]), removeEventListener: (type, fn) => { const i = on.findIndex(l => l[0] === type && l[1] === fn); if (i >= 0) on.splice(i, 1); } });
    const out = [], live = [], hand = make({ onGesture: g => out.push(g), onShake: s => live.push(s.count) });
    const send = (type, e) => on.filter(l => l[0] === type).forEach(l => l[1](e));
    expect(on.map(l => l[0]).sort()).toEqual(['devicemotion', 'deviceorientation', 'pointerdown', 'pointerup']);
    shaking(4, 2500).forEach(r => send('devicemotion', event(r)));
    expect(live[0]).toBe(3);
    expect(live.at(-1)).toBe(10);
    tapping(500).map(([t, ...r]) => [t + 5000, ...r]).forEach(r => { send('devicemotion', event(r)); if (r[0] > 5510 && r[0] < 5530) send('pointerdown', { timeStamp: r[0] }); });
    expect(out).toMatchObject([{ type: 'shake', count: 10 }]);      // and no tap: the finger was on the glass
    hand.stop();
    expect(on).toEqual([]);
  });

  it('takes the events from a game that listens itself', () => {
    vi.stubGlobal('window', { addEventListener() { throw new Error('it should not listen'); }, removeEventListener() {} });
    const out = [], hand = make({ listen: false, want: ['tap'], onGesture: g => out.push(g) });
    tapping(500).forEach(r => hand.feed(event(r)));
    expect(names(out)).toEqual(['tap']);
    expect(Math.abs(out[0].t - 500)).toBeLessThan(20);
    hand.stop();
  });
});

describe('the Lab test for hand gestures', () => {
  const { planOf, score, resultOf } = test.parts;
  const all = { swing: 4, swingof: 4, swingway: 4, flick: 4, flickof: 4, flickway: 4, throw: 2, throwof: 2, shake: 10, shakeof: 10, tap: 5, tapof: 5, double: 3, doubleof: 3, mixed: 0, extra: 0, delay: 60, flickdelay: 300, gyro: true };

  it('is short, and shorter in the quick run', () => {
    const cues = quick => planOf(quick).reduce((n, s) => n + s.cues.length, 0);
    expect([cues(false), cues(true)]).toEqual([20, 8]);
  });

  /** Runs the test itself. hand(cue, say) answers each beep: say(type, dir, ms later). ready(card) answers the cards. */
  async function play(hand, ready = () => true) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    try {
      let give, result = null, move = () => {}, cue = '';
      const part = { style: {}, set textContent(v) { this.v = v; } }, box = { set innerHTML(_) {}, querySelector: () => part };
      const window = Object.assign(new EventTarget(), { SH: { sense: { load: async () => ({ gesture: o => { give = o.onGesture; return { feed() {}, angle() {}, touched() {}, stop() {} }; } }) } } });
      const lab = load('./client/lib/test-02-gesture.js', { window }), cards = [], wait = ms => new Promise(ok => setTimeout(ok, ms));
      const at = () => Object.assign(new Event('x'), { acceleration: { x: 0, y: 0, z: 0 }, rotationRate: { alpha: 900, beta: 0, gamma: 0 } });
      lab.run({
        quick: false, say() {}, wait, area: () => box, live() {}, save: async () => true, done: r => { result = r; }, onOrient() {}, onMotion(fn) { move = fn || (() => {}); },
        audio: () => { throw new Error('no sound here'); },
        ready: async c => { cards.push(c); await wait(9000); move(at()); return ready(c, cards); },
      }).catch(err => { result = { error: String(err.stack) }; });
      const say = (type, dir, later) => setTimeout(() => { move(at()); give({ type, dir, t: performance.now() - 50, at: performance.now(), strength: 1, count: type === 'shake' ? 10 : undefined }); }, later);
      const want = Object.getOwnPropertyDescriptor(part, 'textContent').set;
      Object.defineProperty(part, 'textContent', { set(v) { want.call(this, v); const m = /^(Swing|Flick|Throw|Shake|Tap|Two taps)\b(.*)/.exec(v); if (m && !/^Swing like/.test(v)) hand(cue = v, say); } });
      for (let ms = 0; !result && ms < 400000; ms += 100) await vi.advanceTimersByTimeAsync(100);
      return { result, cards, cue, verdict: lab.verdict(result) };
    } finally { vi.useRealTimers(); }
  }
  const good = later => (cue, say) => {
    const [, name, way] = /^(Swing|Flick|Throw|Shake|Tap|Two taps) ?(\w*)/.exec(cue);
    say({ 'Two taps': 'double' }[name] || name.toLowerCase(), { underarm: 'under' }[way] || (/^(left|right|up|down)$/.test(way) ? way : undefined), later);
  };

  it('waits for a slow hand, and counts it for the arrow it answers', async () => {
    const r = await play(good(3000));
    expect(r.result).toMatchObject({ swing: 4, swingway: 4, flick: 4, flickway: 4, throw: 2, shake: 10, tap: 5, double: 3, mixed: 0, extra: 0 });
    expect(r.verdict).toBe('good');
    expect(r.cards.at(-1)).toMatchObject({ title: 'That was all', again: true });
  });

  it('forgets a step that is done again', async () => {
    let bad = true;
    const r = await play((cue, say) => good(500)(bad && /^Swing/.test(cue) ? 'Swing left' : cue, say), (c, all) => { if (bad && all.length === 2) { bad = false; return false; } return true; });
    expect(r.result).toMatchObject({ swing: 4, swingof: 4, swingway: 4, extra: 0 });
    expect(r.verdict).toBe('good');
  });

  it('finds the four swings and the shake of a real phone, which came later than the beeps of the first version', () => {
    const { rows } = JSON.parse(readFileSync(new URL('./recordings/gesture-android-2026-12-31.json', import.meta.url), 'utf8')), found = [];
    const hand = make({ listen: false, onGesture: g => found.push(g) });
    for (const r of rows.filter(r => r[0] === 'm' || r[0] === 'o').sort((a, b) => a[1] - b[1])) {
      if (r[0] === 'o') hand.angle({ timeStamp: r[1], alpha: r[2], beta: r[3], gamma: r[4] });
      else hand.feed({ timeStamp: r[1], acceleration: { x: r[2], y: r[3], z: r[4] }, accelerationIncludingGravity: { x: r[5], y: r[6], z: r[7] }, rotationRate: { alpha: r[8], beta: r[9], gamma: r[10] }, interval: 16 });
    }
    expect(found.filter(g => g.t < 8500).map(g => g.type + ' ' + g.dir)).toEqual(['swing left', 'swing right', 'swing left', 'swing right']);
    expect(found.find(g => g.type === 'shake').count).toBe(9);
  });

  it('gives no verdict on what nobody did', async () => {
    const r = await play((cue, say) => { if (!/^Flick/.test(cue)) good(500)(cue, say); });
    expect(r.result).toMatchObject({ swing: 4, undone: 4 });
    expect(r.verdict).toBeNull();
    expect(test.sum(r.result)).toContain('4 not done');
  });

  it('counts what was missed, mixed up and never asked for', () => {
    const cues = [{ type: 'swing', dir: 'left', from: 0, to: 1500 }, { type: 'swing', dir: 'right', from: 1500, to: 3000 }, { type: 'flick', dir: 'up', from: 3000, to: 4300 }, { type: 'shake', dir: '', from: 5000, to: 9000, asked: 10 }, { type: 'tap', dir: '', from: 9000, to: 9900 }, { type: 'none', dir: '', from: 10000, to: 14000 }];
    const s = score(cues, [{ type: 'swing', dir: 'left', t: 400, late: 50 }, { type: 'swing', dir: 'left', t: 2000, late: 90 }, { type: 'flick', dir: 'left', t: 2600, late: 300 }, { type: 'swing', dir: 'up', t: 3300, late: 60 }, { type: 'shake', t: 5400, count: 4 }, { type: 'shake', t: 7400, count: 5 }, { type: 'tap', t: 12000, late: 80 }]);
    expect(resultOf(s)).toEqual({ swing: 2, swingof: 2, swingway: 1, flick: 0, flickof: 1, flickway: 0, shake: 9, shakeof: 10, tap: 0, tapof: 1, mixed: 1, extra: 2, delay: 90, flickdelay: 0 });
  });

  it('is as strict in the quick run, where half is only one', () => {
    const quick = { swing: 2, swingof: 2, swingway: 2, flick: 2, flickof: 2, flickway: 2, shake: 10, shakeof: 10, tap: 3, tapof: 3, mixed: 0, extra: 0, delay: 60, flickdelay: 300, gyro: true, quick: true };
    expect(test.verdict(quick)).toBe('good');
    expect(test.verdict({ ...quick, tap: 2, extra: 1 })).toBe('good');
    expect(test.verdict({ ...quick, flick: 1, flickway: 1 })).toBe('usable');
    expect(test.verdict({ ...quick, swing: 1, swingway: 0, flick: 1, flickway: 0 })).toBe('no');
    expect(test.verdict({ ...quick, extra: 3 })).toBe('no');
  });

  it('says in one line how it went, and what a game may build on', () => {
    C.labTest(test);
    expect(C.sum('gesture', all)).toBe('swings 4 of 4 · flicks 4 of 4 · throws 2 of 2 · 10 of 10 shakes · taps 5 of 5 · two taps 3 of 3 · swings told after 60 ms, flicks 300');
    expect(C.sum('gesture', { ...all, swingway: 3, extra: 2 })).toMatch(/^swings 4 of 4 \(3 the right way\) .* 2 not asked for/);
    expect(test.verdict(all)).toBe('good');
    expect(test.verdict({ ...all, tap: 1, double: 0 })).toBe('usable');
    expect(test.verdict({ ...all, extra: 5 })).toBe('usable');
    expect(test.verdict({ ...all, swing: 1 })).toBe('no');
    expect(test.verdict({ ...all, swing: 3, swingway: 3, flickway: 3, tap: 4, extra: 2 })).toBe('good');
    expect(test.verdict({ ...all, swing: 3, swingway: 2 })).toBe('no');
    expect(test.verdict({ ...all, flickway: 0 })).toBe('usable');
    expect(test.verdict({ ...all, swingway: 0, flickway: 0 })).toBe('no');
    expect(test.verdict({ ...all, extra: 60, mixed: 5 })).toBe('no');
    expect(test.verdict({ ...all, delay: 450 })).toBe('usable');
    expect(test.verdict({ ...all, delay: 900 })).toBe('no');
    expect(test.verdict({ ...all, gyro: false })).toBe('no');
    expect(test.verdict({ error: 'no motion sensor' })).toBe('no');
  });
});
