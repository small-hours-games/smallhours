import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';

const window = {};
const lib = new URL('./client/lib/', import.meta.url);
for (const f of readdirSync(lib).filter(n => n !== 'options.js').sort()) new Function('window', readFileSync(new URL(f, lib), 'utf8'))(window);
const R = window.SH_PONG_RACKET, { createHand, createStance, BLADE_UP } = window.SH_PONG_HAND;
const recording = name => JSON.parse(readFileSync(new URL(`../../tests/frontend/fixtures/ping-pong-strokes/${name}.json`, import.meta.url)));
const HARD = recording('right-android'), SOFT = recording('right-android-soft');
const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((n, v, i) => n + v * b[i], 0))));

/** How high a point is on the TV, as tv.js places its camera for one player. */
function onScreen([, y, z]) {
  const c = Math.cos(0.23), s = Math.sin(0.23), up = y - 1.84, out = 3.72 - z;
  return (up * c + out * s) / (out * c - up * s);
}

/** Every recorded stroke, drawn. far: how far away the ball is. */
function drawn(left, far, see, { aim, takes } = HARD) {
  const mirror = left ? -1 : 1;
  for (const set of new Set(takes.map(t => t.set))) {
    const r = R.createRacket({ left }), hand = createHand(), stance = createStance();
    hand.setLeft(left);
    stance.setLeft(left);
    const o = (a, b, g, now) => r.orient({ alpha: left ? (360 - a) % 360 : a, beta: b, gamma: g * mirror }, now);
    for (let i = 0; i < 8; i++) o(aim.alpha, aim.beta, aim.gamma, i / 60 - 10);
    r.aim();
    let was = null;
    for (const t of takes.filter(x => x.set === set)) {
      for (const e of t.rows) {
        if (e[0] !== 'o') continue;
        const now = e[1] / 1000, hit = o(e[2], e[3], e[4], now), dt = was === null ? 1 / 60 : Math.max(0.001, Math.min(0.05, now - was));
        was = now;
        if (hit) stance.struck(hit.side);
        hand.move(dt, r, hand.home, 9, far < 1);
        stance.step(dt, r, hand, 0.2, far);
        const up = R.turn(stance.q, [0, BLADE_UP, 0]);
        see({ handle: stance.at, blade: stance.at.map((v, i) => v + up[i]), hand, dt, q: stance.q, held: r });
      }
    }
  }
}

describe('the racket as it is drawn', () => {
  // The camera looks down from behind the player, so a level tip that points back at it would be seen below the handle.
  it('never looks upside down when it is not, in any real stroke, with either hand', () => {
    for (const left of [false, true]) for (const far of [0.3, 9]) {
      let level = 9, back = 9;
      drawn(left, far, s => {
        const tip = R.turn(s.held.q, [0, 1, 0]), up = onScreen(s.blade) - onScreen(s.handle);
        if (tip[1] >= 0) level = Math.min(level, up);
        if (tip[2] > 0.6) back = Math.min(back, up);
      });
      expect(level).toBeGreaterThan(0);
      expect(back).toBeGreaterThan(0);
    }
  });

  it('is drawn as the phone is held, but for a tip that points back at the camera', () => {
    for (const left of [false, true]) for (const tape of [HARD, SOFT]) {
      let worst = 0, all = 0, moved = 0;
      drawn(left, 9, s => {
        const tip = R.turn(s.held.q, [0, 1, 0]), off = angle(s.q, s.held.q) * 180 / Math.PI;
        all += 1;
        if (off > 5) moved += 1;
        if (tip[2] < 0.15 || tip[1] > 0.75) worst = Math.max(worst, off);
      }, tape);
      expect(worst).toBeLessThan(5);
      expect(moved / all).toBeLessThan(0.27);
    }
  });

  it('is exactly where the match has it when the ball is there', () => {
    drawn(false, 0.3, s => s.blade.forEach((v, i) => expect(Math.abs(v - s.hand.blade[i])).toBeLessThan(1e-9)));
  });

  // Before, a swing threw the blade 20 to 60 cm away from the ball it hit; the drawn blade is 14 cm in radius.
  it.each(['right-android', 'right-android-soft'])('is at the ball when a real stroke hits it, and does not jump: %s', name => {
    const tape = recording(name);
    const off = { fh: [], bh: [] };
    let jump = 0;
    for (const set of new Set(tape.takes.map(t => t.set))) {
      const r = R.createRacket();
      for (let i = 0; i < 8; i++) r.orient(tape.aim, i / 60 - 10);
      r.aim();
      for (const t of tape.takes.filter(x => x.set === set)) {
        const side = t.kind.slice(0, 2), seen = [];
        for (const [type, ms, a, b, c, gx, gy, gz, ra, rb, rc] of t.rows) {
          const now = ms / 1000;
          if (type === 'o') { const hit = r.orient({ alpha: a, beta: b, gamma: c }, now); seen.push({ now, hit, q: r.q, p: r.p.slice() }); }
          else r.move({ acceleration: { x: a, y: b, z: c }, accelerationIncludingGravity: { x: gx, y: gy, z: gz }, rotationRate: { alpha: ra, beta: rb, gamma: rc } }, now);
        }
        const best = seen.filter(s => s.hit?.side === side).sort((a, b) => b.hit.speed - a.hit.speed)[0];
        if (!best) continue;
        const hand = createHand(), ball = { x: side === 'fh' ? 0.25 : -0.35, y: 1, z: 1.62 };
        let was = null, before = null;
        for (const s of seen) {
          const wait = best.now - s.now, near = wait >= 0 && wait < 0.55, dt = was === null ? 1 / 60 : Math.max(0.001, Math.min(0.05, s.now - was));
          hand.move(dt, s, near ? ball : hand.home, 2.7, near);
          if (before) jump = Math.max(jump, Math.hypot(...hand.blade.map((v, i) => v - before[i])) / Math.max(dt, 1 / 60));
          was = s.now;
          before = hand.blade.slice();
          if (s === best) off[side].push(Math.hypot(hand.blade[0] - ball.x, hand.blade[1] - ball.y));
        }
      }
    }
    for (const side of ['fh', 'bh']) {
      expect(off[side].length).toBeGreaterThan(18);
      expect(off[side].reduce((a, b) => a + b, 0) / off[side].length).toBeLessThan(0.16);
      expect(Math.max(...off[side])).toBeLessThan(0.24);
    }
    expect(jump).toBeLessThan(20);                             // m/s: no faster than a hard stroke
  });

  it('is drawn as it is held when it points up or at the table, and turns no faster than the phone by much', () => {
    const stance = createStance(), hand = createHand();
    for (const beta of [15, 40, 70, 90]) {
      const r = R.createRacket();
      for (let i = 0; i < 4; i++) r.orient({ alpha: 0, beta, gamma: 0 }, i / 60);
      r.aim();
      stance.step(1 / 60, r, hand, null, 9);
      expect(Math.abs(stance.q.reduce((a, v, i) => a + v * r.q[i], 0))).toBeGreaterThan(0.995);
    }
    let was = null, held = null, jump = 0;
    drawn(false, 9, s => {
      if (was && s.dt < 0.03) jump = Math.max(jump, angle(was, s.q) - angle(held, s.held.q));
      was = s.q;
      held = s.held.q;
    });
    expect(jump).toBeLessThan(0.3);
  });
});

describe('the arm that carries it', () => {
  /** Turns a phone from the ready pose, step by step: [how far out to the hand's own side, how steep, seconds]. */
  function carried(left, ...steps) {
    const r = R.createRacket({ left }), hand = createHand(), places = [], m = left ? 1 : -1;
    hand.setLeft(left);
    let t = 0, yaw = 0, pitch = 40, was = null, jump = 0;
    const go = (to, up, seconds) => {
      const [a, b] = [yaw, pitch], n = Math.round(seconds * 60);
      for (let i = 1; i <= n; i++) {
        const k = Math.min(1, i / 12);                         // turned within 0.2 s, then held
        t += 1 / 60;
        yaw = a + (to - a) * k; pitch = b + (up - b) * k;
        r.orient({ alpha: (360 + yaw * m) % 360, beta: pitch, gamma: 0 }, t);
        hand.move(1 / 60, r, hand.home, 9, false);
        if (was) jump = Math.max(jump, Math.hypot(...hand.blade.map((v, k2) => v - was[k2])) * 60);
        was = hand.blade.slice();
      }
      places.push(hand.blade.slice());
    };
    go(0, 40, 1.5); r.aim();
    for (const s of steps) go(...s);
    return { places, jump, home: hand.home };
  }

  it('keeps a held pose where it is, and is at home again in the ready pose', () => {
    const { places: [ready, turned, held, back], jump, home } = carried(false, [60, 40, 0.3], [60, 40, 4], [0, 40, 0.3]);
    expect(turned[0] - ready[0]).toBeGreaterThan(0.3);
    held.forEach((v, i) => expect(v).toBeCloseTo(turned[i], 3));
    back.forEach((v, i) => expect(v).toBeCloseTo(ready[i], 3));
    [home.x, home.y, home.z].forEach((v, i) => expect(ready[i]).toBeCloseTo(v, 2));
    expect(jump).toBeLessThan(6);
  });

  it('goes the way the phone points, and mirrored in the left hand', () => {
    const steps = [[60, 40, 1], [-60, 40, 1], [0, 80, 1], [0, -20, 1]], [ready, out, across, up, down] = carried(false, ...steps).places;
    expect(out[0]).toBeGreaterThan(ready[0] + 0.3);
    expect(across[0]).toBeLessThan(ready[0] - 0.2);
    expect(up[1]).toBeGreaterThan(ready[1] + 0.1);
    expect(down[1]).toBeLessThan(ready[1] - 0.15);
    carried(true, ...steps).places.forEach((p, i) => {
      const q = [ready, out, across, up, down][i];
      expect(p[0]).toBeCloseTo(-q[0], 2); expect(p[1]).toBeCloseTo(q[1], 3); expect(p[2]).toBeCloseTo(q[2], 3);
    });
  });

  it('comes to a ball that is near without a jump, however the phone is held', () => {
    const r = R.createRacket(), hand = createHand(), ball = { x: -0.3, y: 1, z: 1.62 };
    r.orient({ alpha: 0, beta: 40, gamma: 0 }, 0); r.aim();
    for (let i = 1; i < 9; i++) r.orient({ alpha: 290, beta: 10, gamma: 0 }, i / 60);
    let was = null, jump = 0;
    for (let i = 0; i < 240; i++) {
      const near = i > 80 && i < 130;
      hand.move(1 / 60, r, near ? ball : hand.home, 2.7, near);
      if (was) jump = Math.max(jump, Math.hypot(...hand.blade.map((v, k) => v - was[k])) * 60);
      was = hand.blade.slice();
      if (i === 129) expect(Math.hypot(was[0] - ball.x, was[1] - ball.y, was[2] - ball.z)).toBeLessThan(0.13);
    }
    expect(jump).toBeLessThan(8);
  });

  it('stays within reach of a player in every real stroke', () => {
    for (const tape of [HARD, SOFT]) drawn(false, 9, ({ blade, handle }) => {
      expect(Math.abs(blade[0] - 0.2)).toBeLessThan(0.75);
      expect(handle[1]).toBeGreaterThan(0.5);
      expect(handle[2]).toBeLessThan(2.25);
    }, tape);
  });
});

describe('how a player rests', () => {
  const { about, mul, fromAngles } = R;
  /** Flat and turned out to the side of the hand, as the owner holds the phone between points. */
  const flat = left => ({ q: mul(about([0, 1, 0], (left ? 1 : -1) * 0.65), fromAngles(0, 12, 0)), p: [0, 0, 0], v: [0, 0, 0] });
  const off = hand => Math.hypot(hand.blade[0] - hand.home.x, hand.blade[1] - hand.home.y, hand.blade[2] - hand.home.z);
  const hold = (hand, pose, seconds, rest) => { for (let i = 0; i < seconds * 60; i++) { if (rest) hand.rest(1 / 60, pose); hand.move(1 / 60, pose, hand.home, 2.7, false); } };

  it('is learned between points, with either hand, so the racket does not wait low and far out', () => {
    for (const left of [false, true]) {
      const hand = createHand(), pose = flat(left);
      hand.setLeft(left);
      hold(hand, pose, 2, false);
      expect(off(hand)).toBeGreaterThan(0.3);
      for (let point = 0; point < 3; point++) hold(hand, pose, 1.2, true);
      expect(off(hand)).toBeLessThan(0.05);
    }
  });

  it('is not learned from a phone that moves, nor from a glance', () => {
    const hand = createHand(), pose = flat(false);
    hold(hand, { ...pose, v: [2, 0, 0] }, 2, true);
    expect(off(hand)).toBeGreaterThan(0.3);
    hold(hand, pose, 0.2, true);
    expect(off(hand)).toBeGreaterThan(0.3);
  });

  it('stays as it was while a point is on', () => {
    const { createMatch } = window.SH_PONG_MATCH, m = createMatch({ bots: [false, true] }), pose = { ...flat(false), live: true };
    m.serve(0);
    for (let i = 0; i < 240; i++) m.step(1 / 60, [pose, pose]);
    expect(m.phase).toBe('serve');
    const before = m.ends[0].hand.blade.slice();
    for (let i = 0; i < 120; i++) m.step(1 / 60, [pose, pose]);
    m.ends[0].hand.blade.forEach((v, i) => expect(v).toBeCloseTo(before[i], 2));
  });
});

describe('the side a computer plays', () => {
  it('is chosen once for each ball, also when the ball comes back while the last stroke is still held', () => {
    const stance = createStance({ bot: true }), hand = createHand();
    const pose = { q: window.SH_PONG_MATCH.UPRIGHT, p: [0, 0, 0], v: [0, 0, 0] };
    const steps = (n, x) => { for (let i = 0; i < n; i++) stance.step(1 / 60, pose, hand, x, 9); };
    steps(10, 0.2);
    expect(stance.side).toBe('fh');
    stance.struck('fh');
    steps(20, -0.6);                                           // 0.33 s: the forehand is still held
    expect(stance.side).toBe('fh');
    steps(40, -0.6);                                           // 1 s: the hold is over
    expect(stance.side).toBe('bh');
    steps(10, 0.2);                                            // the same ball: the side stands
    expect(stance.side).toBe('bh');
  });
});

describe('where a player stands', () => {
  const { createMatch, UPRIGHT } = window.SH_PONG_MATCH;
  it('has the forehand side open: the own serve and most balls come there, with either hand', () => {
    for (const left of [false, true]) {
      let s = 5, done = null, open = 0, all = 0;
      const random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }, out = left ? -1 : 1;
      const m = createMatch({ bots: [false, true], random }), hand = m.ends[0].hand, pose = { q: UPRIGHT, p: [0, 0, 0], v: [0, 0, 0], live: true };
      hand.setLeft(left);
      const stroke = () => m.stroke(0, { v: [(random() - 0.5) * 4, 1, -8], q: UPRIGHT, side: 'fh', speed: 8 });
      for (let k = 0; k < 60; k++) {
        m.serve(k % 2);
        for (let i = 0; i < 1500; i++) {
          if (m.phase === 'serve' && m.server === 0 && i === 80) { expect((m.ball.x - hand.body) * out).toBeGreaterThan(0.15); stroke(); }
          const g = m.meeting();
          if (m.phase === 'rally' && g && m.ball.vz > 0 && g !== done && m.clock >= g.at - 0.02) { done = g; all += 1; if ((g.x - hand.body) * out > 0) open += 1; stroke(); }
          if (m.step(1 / 60, [pose, pose]).some(e => e.type === 'ready')) break;
        }
      }
      expect(all).toBeGreaterThan(100);
      expect(open / all).toBeGreaterThan(0.62);
      expect(open / all).toBeLessThan(0.9);       // and the backhand is still needed
    }
  });
});
