import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';

const window = {};
const lib = new URL('./client/lib/', import.meta.url);
for (const f of readdirSync(lib).sort()) new Function('window', readFileSync(new URL(f, lib), 'utf8'))(window);
const R = window.SH_PONG_RACKET, { createHand, createStance, BLADE_UP } = window.SH_PONG_HAND;
const { aim, takes } = JSON.parse(readFileSync(new URL('../../tests/frontend/fixtures/ping-pong-strokes/right-android.json', import.meta.url)));

/** How high a point is on the TV, as tv.js places its camera for one player. */
function onScreen([, y, z]) {
  const c = Math.cos(0.23), s = Math.sin(0.23), up = y - 1.84, out = 3.72 - z;
  return (up * c + out * s) / (out * c - up * s);
}

/** Every recorded stroke, drawn. far: how far away the ball is. */
function drawn(left, far, see) {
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
        hand.move(dt, r, hand.home);
        stance.step(dt, r, hand, 0.2, far);
        const up = R.turn(stance.q, [0, BLADE_UP, 0]);
        see({ handle: stance.at, blade: stance.at.map((v, i) => v + up[i]), hand, dt, q: stance.q, held: r });
      }
    }
  }
}

describe('the racket as it is drawn', () => {
  it('never hangs upside down, in any real stroke, with either hand', () => {
    for (const left of [false, true]) for (const far of [0.3, 9]) {
      let least = 9;
      drawn(left, far, s => { least = Math.min(least, onScreen(s.blade) - onScreen(s.handle)); });
      expect(least).toBeGreaterThan(0);
    }
  });

  it('is exactly where the match has it when the ball is there', () => {
    drawn(false, 0.3, s => s.blade.forEach((v, i) => expect(Math.abs(v - s.hand.blade[i])).toBeLessThan(1e-9)));
  });

  // Before, a swing threw the blade 20 to 60 cm away from the ball it hit; the drawn blade is 14 cm in radius.
  it.each(['right-android', 'right-android-soft'])('is at the ball when a real stroke hits it, and does not jump: %s', name => {
    const tape = JSON.parse(readFileSync(new URL(`../../tests/frontend/fixtures/ping-pong-strokes/${name}.json`, import.meta.url)));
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
    const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((n, v, i) => n + v * b[i], 0))));
    drawn(false, 9, s => {
      if (was && s.dt < 0.03) jump = Math.max(jump, angle(was, s.q) - angle(held, s.held.q));
      was = s.q;
      held = s.held.q;
    });
    expect(jump).toBeLessThan(0.6);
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
