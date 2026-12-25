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
