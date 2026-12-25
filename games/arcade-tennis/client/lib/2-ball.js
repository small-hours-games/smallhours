// Small Hours Tennis: the ball. How it flies, bounces and leaves a racket. No page, no picture.
// Metres and seconds on the court: x to the right, y up, the near player (end 0) at +z, the net at 0.
//
//   const B = SH_TENNIS_BALL;
//   B.fly(ball, dt); B.bounce(ball, 'clay' | 'hard' | 'fast');      // change { x, y, z, vx, vy, vz, spin }
//   B.shotFrom(stroke, from, { timing, help, haste, end, stretch, wrong, stray }) // -> { vx, vy, vz, spin, kind, power, x, z }
//   B.serveFrom(stroke, from, { box: 'right' | 'left', second, timing, help, end, wild })
//
// stroke is what the racket gives: { v, q, speed, side: 'fh' | 'bh' }, in the player's own space.
// `from` and the answer are on the court, also for end 1. x, z: where the ball will come down.
// timing: -1 (as early as a swing still hits) .. 0 (just right) .. 1 (as late as it still hits).
// box: the side of the centre mark the server stands on, as the server sees it; the ball goes across.
(function () {
  'use strict';

  const COURT = { halfW: 4.115, halfL: 11.885, service: 6.4, net: 0.914, post: 1.07, postX: 5.03 };
  const R = 0.07;                    // a little bigger than a real one: it has to be seen from a sofa
  const GRAVITY = 9.81;
  const SPIN_PULL = 5.4, SPIN_HOLD = 4;        // topspin (+1) pulls it down this much, slice (-1) holds it up
  // How much of its speed a ball keeps, upwards and along the ground. Small differences, but one feels them.
  const SURFACES = { clay: { up: 0.8, along: 0.6 }, hard: { up: 0.76, along: 0.65 }, fast: { up: 0.72, along: 0.7 } };
  const WRONG = { pace: 12.5, z: 6.3, clear: 0.9 };         // hit with the wrong side of the racket
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const pullOn = spin => GRAVITY + spin * (spin > 0 ? SPIN_PULL : SPIN_HOLD);
  const netAt = x => COURT.net + (COURT.post - COURT.net) * Math.min(1, Math.abs(x) / COURT.postX);

  /** Exact for any step, so a slow TV plays the same ball as a fast one. */
  function fly(ball, dt) {
    const g = pullOn(ball.spin);
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt - g / 2 * dt * dt;
    ball.z += ball.vz * dt;
    ball.vy -= g * dt;
  }

  /** Topspin kicks up and on, slice stays low and skids. */
  function bounce(ball, surface) {
    const s = SURFACES[surface] || SURFACES.hard, up = Math.max(0, ball.spin), under = Math.max(0, -ball.spin);
    ball.y = R;
    ball.vy = Math.abs(ball.vy) * s.up * (1 + up * 0.12 - under * 0.3);
    const along = s.along * (1 + up * 0.12 + under * 0.12);
    ball.vx *= along;
    ball.vz *= along;
    ball.spin *= 0.4;
  }

  /**
   * Speed to leave `from` with, to come down at x, z with `pace` m/s along the ground. When the net is
   * in the way it goes slower and so higher, until it is `clear` metres over it. For end 0.
   */
  function aimAt(from, x, z, pace, spin, clear) {
    const g = pullOn(spin), dx = x - from.x, dz = z - from.z, far = Math.hypot(dx, dz);
    let out = null;
    for (let p = pace; p > 4; p *= 0.96) {
      const t = far / p, vy = (R - from.y) / t + g / 2 * t, tn = from.z * t / Math.max(0.01, -dz);
      out = { vx: dx / t, vy, vz: dz / t };
      if (from.y + vy * tn - g / 2 * tn * tn > netAt(from.x + out.vx * tn) + R + clear) break;
    }
    return out;
  }

  /** What a stroke is, whatever it does with the ball: how hard, how much spin, and how far it swings across the body. */
  function read(stroke) {
    const v = stroke.v, speed = Math.max(0.01, stroke.speed || Math.hypot(v[0], v[1], v[2]));
    const wing = stroke.side === 'bh' ? -1 : 1, rise = v[1] / speed;
    // Where the side that meets the ball looks.
    const n = window.SH_TENNIS_RACKET.turn(stroke.q, [0, 0, 1]).map(a => a * wing);
    // Brushing up gives topspin, and so does a racket closed over the ball. Cutting down gives slice.
    const spin = clamp(rise * 1.15 + Math.max(0, -n[1]) * 0.45 * (rise > -0.25 ? 1 : 0), -1, 1);
    return { power: clamp((speed - 2.5) / 13.5, 0, 1), rise, open: n[1], spin, wing, across: -(n[0] * 0.6 + v[0] / speed * 0.4) };
  }

  const turned = (from, end) => (end ? { x: -from.x, y: from.y, z: -from.z } : from);
  function back(out, end, more) {
    const s = end ? -1 : 1;
    return Object.assign({ vx: out.vx * s, vy: out.vy, vz: out.vz * s }, more, { x: more.x * s, z: more.z * s });
  }

  /**
   * help 0..1 forgives bad timing, haste (1 and up) makes everything faster, stretch 0..1: how far the
   * player had to reach for it. hand: 1 right, -1 left. wrong: with the other side of the racket than the
   * ball needs: it floats, short and towards the middle, an easy one for whoever is over there. stray -1..1: chance in it.
   */
  function shotFrom(stroke, at, { timing = 0, help = 0.6, haste = 1, end = 0, stretch = 0, hand = 1, wrong = false, stray = 0 } = {}) {
    const from = turned(at, end), s = read(stroke), t = clamp(timing, -1, 1);
    const power = s.power * (1 - 0.45 * stretch);
    let bad = clamp((Math.abs(t) - 0.38) / 0.45, 0, 1) * (1 - help * 0.6);
    let kind = s.spin > 0.24 ? 'topspin' : s.spin < -0.26 ? 'slice' : 'flat', spin = kind === 'flat' ? s.spin * 0.5 + 0.08 : s.spin;
    let pace = 17.5 + power * 12, z = 7.9 + power * 2.5, clear = 0.45 - power * 0.28, out = 0;
    if (from.y > 1.75 && s.power > 0.35 && s.rise < 0.5) { kind = 'smash'; pace = 29 + power * 10; spin = 0.15; z = 8.6; clear = 0.12; bad *= 0.6; }
    else if (s.rise > 0.7 && s.power < 0.55) { kind = 'lob'; pace = 9.6 + power * 2; spin = 0.1; z = 9.9; }
    else if (kind === 'slice') {
      if (s.power < 0.33) { kind = 'drop'; pace = 9.5; z = 3.3; clear = 0.25; } else { pace = 14.5 + power * 6; clear = 0.3; z = 9; }
    } else if (kind === 'topspin') { pace = 16.5 + power * 11; clear = 0.6 - power * 0.2; z = 7.8 + power * 2.2; }
    if (wrong) { pace = WRONG.pace; spin *= 0.4; z = WRONG.z + stray * 1.5; clear = WRONG.clear; bad *= 0.7; if (kind === 'smash') kind = 'flat'; }
    // Early meets the ball far in front and pulls it across the body, late sends it down the line.
    let across = 0.4 + 2.3 * Math.tanh(1.5 * (s.across * s.wing * hand - 0.5)) - 3.2 * Math.tanh(1.4 * t);
    if (t < 0) { across += bad * 0.8; z += bad * (2.4 + power * 5); } else { across -= bad * 1.8; z -= bad * 2; }
    if (kind === 'lob' || kind === 'drop') across *= 0.7;
    if (wrong) across = across * 0.35 + stray;
    const most = 3.65 + bad * 2.2 - stretch * 0.5;
    const x = clamp(-s.wing * hand * across, -most, most);
    // Late and soft: the racket is not through yet, and the ball drops into the net.
    if (t > 0) out = -bad * (1.3 - power) * 2.4;
    if (kind !== 'smash') z -= stretch * 0.8;
    // The nearer the net, the shorter it can come down without going long.
    const v = aimAt(from, x, -z, pace * (wrong || kind === 'lob' || kind === 'drop' ? 1 : haste) * (1 - 0.25 * stretch), spin, clear + stretch * 0.25);
    v.vy += out;
    return back(v, end, { spin, kind, power, x, z: -z });
  }

  /**
   * A serve: over the net into the box across. Hit high it can be hit hard; from low down it has to go up first.
   * wild: this one does not come off. Early it goes long, late into the net.
   */
  function serveFrom(stroke, at, { box = 'right', second = false, timing = 0, help = 0.6, end = 0, hand = 1, wild = false } = {}) {
    const from = turned(at, end), s = read(stroke), t = clamp(timing, -1, 1), to = box === 'left' ? 1 : -1;
    const power = s.power * (second ? 0.7 : 1);
    const bad = wild ? 1 : clamp((Math.abs(t) - 0.62 + Math.max(0, power - 0.8) * 0.6) / 0.38, 0, 1) * (1 - help * 0.6) * (second ? 0.45 : 1);
    const spin = clamp(second ? 0.5 : 0.12 + Math.max(0, s.spin) * 0.5, 0, 0.7);
    const across = 1.7 * Math.tanh(1.8 * (s.across * s.wing * hand - 0.55)) - t * 1.6;
    const x = to * clamp(2.05 - to * s.wing * hand * across, 0.35, 3.85), z = 4.9 + power * 0.8;
    const v = aimAt(from, x, -(z + (t < 0 ? bad * 2.6 : 0)), (23 + power * 24) * (second ? 0.84 : 1), spin, second ? 0.3 : 0.1);
    if (t > 0) v.vy -= bad * 2.6;
    return back(v, end, { spin, kind: 'serve', power, x, z: -z });
  }

  window.SH_TENNIS_BALL = { COURT, R, GRAVITY, SURFACES, clamp, netAt, fly, bounce, aimAt, shotFrom, serveFrom };
})();
