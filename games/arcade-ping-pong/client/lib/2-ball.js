// Small Hours Ping Pong: the ball. How it flies, bounces and leaves a racket. No page, no picture.
// Metres and seconds in the table's space: x to the right, y up, the near player at +z, the net at 0.
(function () {
  'use strict';

  const { turn, dot, len } = window.SH_PONG_RACKET;
  const TABLE = { halfW: 0.7625, halfL: 1.37, top: 0.76, net: 0.1525 };
  const R = 0.02;
  // Lighter than on earth, so a rally leaves time to see the ball and swing in front of a TV.
  const GRAVITY = 5.2;
  const SPIN_PULL = 3.2;       // topspin (+1) pulls the ball down this much, backspin (-1) holds it up
  // A forehand always swings across the body, with the face turned the same way: its usual line. Only what
  // differs from that steers the ball; otherwise every forehand goes to the same corner.
  const FH_ACROSS = 0.5;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const pullOn = ball => GRAVITY + ball.spin * SPIN_PULL;

  function fly(ball, dt) {
    const g = pullOn(ball);
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt - g / 2 * dt * dt;
    ball.z += ball.vz * dt;
    ball.vy -= g * dt;
  }

  const overTable = ball => Math.abs(ball.x) <= TABLE.halfW + R && Math.abs(ball.z) <= TABLE.halfL + R;

  /** Off the table: topspin jumps forward and low, backspin stops and stands up. */
  function bounce(ball) {
    ball.y = TABLE.top + R;
    ball.vy = Math.abs(ball.vy) * 0.86;
    const kick = 1 + ball.spin * 0.16;
    ball.vz *= 0.93 * kick;
    ball.vx *= 0.93;
    ball.spin *= 0.55;
  }

  /** Speed to leave `from` with, to land at x, z on the table at `pace` m/s, clear of the net if it can. */
  function aimAt(from, x, z, pace, spin, clear) {
    const g = GRAVITY + spin * SPIN_PULL, dx = x - from.x, dz = z - from.z, far = Math.hypot(dx, dz);
    let v = null;
    for (let p = pace; p > 1.2; p *= 0.94) {
      const t = far / p, vy = (TABLE.top + R - from.y) / t + g / 2 * t;
      v = { vx: dx / t, vy, vz: dz / t, pace: p };
      const tn = -from.z / v.vz;
      if (!(tn > 0) || from.y + vy * tn - g / 2 * tn * tn > TABLE.top + TABLE.net + R + clear) break;
    }
    return v;
  }

  /**
   * What a stroke does to a ball. The face decides where it goes, the speed how fast, and brushing
   * up or down over the ball the spin. `help` 0..1 forgives a badly turned face, `haste` (1 and up)
   * makes everything faster.
   * stroke.left: played with the left hand, where a forehand crosses the other way.
   * For the near player; the far one gives and gets everything turned half around.
   */
  function shotFrom(stroke, from, help, haste) {
    const v = stroke.v, speed = Math.max(0.01, stroke.speed || len(v));
    let n = turn(stroke.q, [0, 0, 1]);
    // The stroke knows its side. Without one, it is the side that looks at the table and leads the way.
    const side = stroke.side ? (stroke.side === 'fh' ? 1 : -1) : dot(n, v) / speed - n[2] * 1.5 >= 0 ? 1 : -1;
    n = n.map(a => a * side);
    const power = clamp((speed - 1.7) / 11, 0, 1), rise = v[1] / speed;
    // Spin comes from going up or down past the ball. A closed face only gets a ball over the net by
    // brushing it; an open one cuts under it, but only when it clearly goes down: many hold it open and hit flat.
    const closed = Math.max(0, -n[1]), open = Math.max(0, n[1]);
    let spin = clamp(rise * clamp(speed / 4, 0, 1) + closed * 0.6 - open * 0.6 * clamp((-rise - 0.3) * 3, 0, 1), -1, 1);
    let kind = spin > 0.3 ? 'topspin' : spin < -0.3 ? 'chop' : 'drive', pace = 3.1 + power * 3.4;
    const across = stroke.side === 'fh' ? (stroke.left ? -FH_ACROSS : FH_ACROSS) : 0;
    let x = 0.42 * Math.tanh(1.5 * (n[0] * 0.6 + v[0] / speed * 0.4 + across)), z = -(0.62 + power * 0.5);
    // Hitting down on a high ball is a smash, not a chop: from up there the table lies below.
    if (power > 0.5 && rise < 0.45 && spin < 0.45 && from.y > TABLE.top + 0.32) { kind = 'smash'; pace = 6.6 + power * 2; spin = 0.1; z = -0.95; }
    else if (rise > 0.7 && n[1] > 0.35 && power < 0.6) { kind = 'lob'; pace = 2.3; spin = clamp(spin, -0.2, 0.3); z = -1.0; }
    else if (kind === 'chop') pace *= 0.78;
    // A face turned far too open sends it long, far too closed sends it down into the net.
    const wrong = n[1] > 0.6 ? n[1] - 0.6 : n[1] < -0.55 && spin < 0.4 ? n[1] + 0.55 : 0;
    const miss = wrong * (1 - help) * (1 - help) * 2.2;
    if (miss > 0) z -= miss;
    x = clamp(x, -(1.35 - help * 0.55) * TABLE.halfW, (1.35 - help * 0.55) * TABLE.halfW);
    const out = aimAt(from, x, z, pace * (haste || 1), spin, kind === 'smash' ? 0.02 : 0.05);
    if (miss < 0) out.vy += miss * 1.6;
    return { vx: out.vx, vy: out.vy, vz: out.vz, spin, kind, power, side, x, z };
  }

  /**
   * A serve: first onto the server's own half, then over the net. Tries first bounces and speeds and
   * takes the one that lands closest to where the stroke wants it.
   */
  function serveFrom(stroke, from, help) {
    const want = shotFrom(stroke, from, help), spin = clamp(want.spin, -0.7, 0.7), deep = -(0.72 + want.power * 0.42), x = clamp(want.x, -0.6, 0.6);
    let best = null;
    for (let pace = 1.6; pace <= 4.6; pace += 0.2) {
      for (let own = 1.15; own > 0.3; own -= 0.1) {
        const t = (from.z - own) / pace, g = GRAVITY + spin * SPIN_PULL;
        const b = { x: 0, y: from.y, z: from.z, vx: 0, vy: (TABLE.top + R - from.y) / t + g / 2 * t, vz: -pace, spin }, vy = b.vy;
        let first = 0, clock = 0, over = -1;
        for (; clock < 2.2; clock += 1 / 240) {
          const z = b.z;
          fly(b, 1 / 240);
          if (z > 0 && b.z <= 0) over = b.y - TABLE.top - TABLE.net - R;
          if (b.vy < 0 && b.y <= TABLE.top + R) {
            if (first) break;
            first = clock;
            bounce(b);
          }
        }
        if (over < 0.03 || b.z > -0.35 || b.z < -1.28) continue;
        const off = Math.abs(b.z - deep) + Math.abs(pace - 2.7 - want.power * 1.8) * 0.25;
        if (!best || off < best.off) best = { off, vy, vz: -pace, vx: (x - from.x) / (first + (clock - first) * 0.93) };
      }
    }
    if (!best) best = { vx: 0, vy: 0.2, vz: -2.6 };
    return { vx: best.vx, vy: best.vy, vz: best.vz, spin, kind: 'serve', power: want.power, side: want.side, x, z: deep };
  }

  /** A racket held under a ball. Returns false when the ball slides past the edge of a racket held on end. */
  function tapUp(ball, q, rising) {
    let n = turn(q, [0, 0, 1]);
    if (n[1] < 0) n = n.map(a => -a);
    if (n[1] < 0.3) return false;
    const into = ball.vx * n[0] + ball.vy * n[1] + ball.vz * n[2];
    if (into >= 0) return false;
    const back = Math.max(-into * 0.88, 1.5) + clamp(rising, 0, 3) * 0.8;
    ball.vx += n[0] * (back - into);
    ball.vy += n[1] * (back - into);
    ball.vz += n[2] * (back - into);
    return true;
  }

  window.SH_PONG_BALL = { TABLE, R, GRAVITY, fly, bounce, overTable, aimAt, shotFrom, serveFrom, tapUp };
})();
