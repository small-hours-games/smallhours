// Small Hours Ping Pong: the ball. How it flies, bounces and leaves a racket. No page, no picture.
// Metres and seconds in the table's space: x to the right, y up, the near player at +z, the net at 0.
(function () {
  'use strict';

  const { turn, dot, len } = window.SH_PONG_RACKET;
  const TABLE = { halfW: 0.7625, halfL: 1.37, top: 0.76, net: 0.1525 };
  const R = 0.02;
  // Lighter than on earth, so a rally leaves time to see the ball and swing in front of a TV. A ball may
  // carry its own (`g`): on hard it falls faster.
  const GRAVITY = 5.2;
  const DRAG = 0.05;           // the air slows the ball by this share for every metre it flies
  // Spin pushes the ball across its path, more the faster it flies: topspin (+1) down, backspin (-1) up.
  // Backspin less, or a fast ball would never come down.
  const SPIN_PULL = 0.62, SPIN_HOLD = 0.42;
  // The table rubs against the underside of the ball: GRIP of how fast that slides over it goes into the
  // flight, and SPIN_V is how fast it turns, in m/s, at full spin.
  const GRIP = 0.09, SPIN_V = 7, RUB = 0.4;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
  /** 0 up to a, 1 from b, and smooth between them. */
  const ramp = (v, a, b) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

  function fly(ball, dt) {
    // Math.sqrt, not Math.hypot, which takes ten times as long: a shot is tried out over some thousand of these steps.
    const flat = ball.vx * ball.vx + ball.vz * ball.vz, along = Math.sqrt(flat), drag = DRAG * Math.sqrt(flat + ball.vy * ball.vy), push = ball.spin * (ball.spin > 0 ? SPIN_PULL : SPIN_HOLD);
    const ahead = along > 1e-6 ? push * ball.vy / along - drag : -drag;
    const ax = ball.vx * ahead, ay = -(ball.g || GRAVITY) - push * along - drag * ball.vy, az = ball.vz * ahead;
    ball.x += (ball.vx + ax / 2 * dt) * dt;
    ball.y += (ball.vy + ay / 2 * dt) * dt;
    ball.z += (ball.vz + az / 2 * dt) * dt;
    ball.vx += ax * dt;
    ball.vy += ay * dt;
    ball.vz += az * dt;
  }

  const overTable = ball => Math.abs(ball.x) <= TABLE.halfW + R && Math.abs(ball.z) <= TABLE.halfL + R;

  /**
   * Off the table. Topspin jumps forward and low, backspin stops and stands up. The table only rubs along
   * the way the ball flies, so its path stays straight, and what the flight gains the spin loses.
   */
  function bounce(ball) {
    const down = Math.abs(ball.vy), along = Math.hypot(ball.vx, ball.vz);
    ball.y = TABLE.top + R;
    ball.vy = down * 0.86;
    if (along < 1e-6) return;
    const rub = clamp((ball.spin * SPIN_V - along) * GRIP, -RUB * down, RUB * down), k = Math.max(0, 1 + rub / along);
    ball.vx *= k;
    ball.vz *= k;
    ball.spin = clamp(ball.spin - 1.5 * rub / SPIN_V, -1, 1);
  }

  const STEP = 1 / 80, trial = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, g: 0 };
  /** Speed to leave `from` with, to come down on the table at x, z after t seconds, and how far `over` the net. */
  function reach(from, x, z, t, spin, step = STEP) {
    const n = Math.ceil(t / step), h = t / n, v = { vx: (x - from.x) / t, vy: (TABLE.top + R - from.y) / t + (from.g || GRAVITY) / 2 * t, vz: (z - from.z) / t, over: 9 };
    for (let k = 0; k < 5; k++) {              // flown, and put right by what it missed by
      trial.x = from.x; trial.y = from.y; trial.z = from.z;
      trial.vx = v.vx; trial.vy = v.vy; trial.vz = v.vz; trial.spin = spin; trial.g = from.g;
      for (let i = 0; i < n; i++) {
        const wasY = trial.y, wasZ = trial.z;
        fly(trial, h);
        if (wasZ > 0 && trial.z <= 0) v.over = wasY + (trial.y - wasY) * wasZ / (wasZ - trial.z) - TABLE.top - TABLE.net - R;
      }
      const offX = x - trial.x, offY = TABLE.top + R - trial.y, offZ = z - trial.z;
      if (Math.abs(offX) + Math.abs(offY) + Math.abs(offZ) < 0.002) break;
      v.vx += offX / t; v.vy += offY / t; v.vz += offZ / t;
    }
    return v;
  }

  const ROOM = 0.8;            // up to this share of the fastest ball that clears the net nothing is held back
  /**
   * Speed to leave `from` with, to land at x, z on the table at `pace` m/s (over the whole way), `clear`
   * metres over the net. A ball too fast for that comes as close to the fastest one as it can: `pace`
   * in what is returned. It never drops all at once.
   */
  function aimAt(from, x, z, pace, spin, clear) {
    const far = Math.hypot(x - from.x, z - from.z), at = p => reach(from, x, z, far / p, spin);
    let high = pace / ROOM;
    if (at(high).over < clear) {
      let low = Math.min(1.2, high / 2);
      for (let k = 0; k < 8; k++) { const p = Math.sqrt(low * high); if (at(p).over < clear) high = p; else low = p; }
      const share = pace / low;
      if (share > ROOM) pace = low * (1 - (1 - ROOM) * Math.exp((ROOM - share) / (1 - ROOM)));
    }
    return Object.assign(at(pace), { pace });
  }

  // Which way a stroke usually goes, seen from above, in radians, 0 at the table and + to the right: a forehand far
  // across the body, a backhand the other way when it is not soft. About the middle of the owner's recordings (right
  // hand). Only what differs from that steers the ball, or every stroke would go to the same corner. The same person
  // swings differently from day to day, so the match learns the rest: `stroke.usual`, see 5-match.js.
  const USUAL = { fh: { soft: -1.1, hard: -1.1 }, bh: { soft: 0.2, hard: 0.95 } };
  const SOFT = 6, HARD = 9;                    // m/s
  // SPAN: metres a stroke can aim to the side. Two strokes that are meant the same are never quite the same, so close
  // to the usual line little happens; TURNED off it (and more) the ball goes clearly to the side.
  // A swipe on the glass has no such scatter: SWIPED is enough for it.
  const SPAN = 0.62, TURNED = 0.6, SWIPED = 0.4, CALM = 2;
  const acrossFor = (off, turned) => SPAN * Math.sign(off) * Math.tanh(Math.pow(Math.abs(off) / turned, CALM));
  /** The other way round, for a stroke without a side: how far it is turned to go to x. */
  const offFor = x => SWIPED * Math.sign(x) * Math.pow(Math.atanh(Math.min(0.97, Math.abs(x) / SPAN)), 1 / CALM);
  const ASTRAY = 1.6;                          // further off its line than this a hard stroke leaves the table

  /**
   * How far a stroke is turned off its usual line, in radians, + to the right. The way is that of the swing and the
   * face together: a face that looks up says little about it, and then counts for little.
   */
  function offLine(stroke, n, speed) {
    const line = USUAL[stroke.side], usual = line ? mix(line.soft, line.hard, ramp(speed, SOFT, HARD)) : 0;
    const x = n[0] + stroke.v[0] / speed, z = n[2] + stroke.v[2] / speed;
    const off = Math.atan2(x, -z) - (stroke.left ? -usual : usual) - (stroke.usual || 0);
    return Math.atan2(Math.sin(off), Math.cos(off)) * ramp(Math.sqrt(x * x + z * z), 0, 0.5);
  }

  /**
   * The spin of a stroke, -1..1. n: where the face that hits looks, w: which way it
   * goes, side: 1 forehand, -1 backhand. Going up or down past the ball spins it, but how
   * the owner holds the phone says more:
   * - a closed face brushes over the ball, also when the arm comes down with it; so does one that slides along its own plane
   * - many hold the glass up in a forehand and hit flat, somewhat downwards too: only a steep cut is a forehand chop
   * - a backhand usually rises as much as its face is open. One that is wide open and does not cuts under the ball.
   */
  function spinOf(n, w, speed, side) {
    const rise = w[1], open = n[1], through = dot(n, w);
    const over = ramp(-open, 0.2, 0.55), brush = ramp(-through, -0.38, -0.18) * ramp(open, 0.6, 0.9) * ramp(rise, -0.3, -0.15);
    const steep = ramp(-rise, 0.42, 0.7) * ramp(open, -0.3, 0.1);
    const under = side < 0 ? ramp(open - Math.max(0, rise), 0.2, 0.55) * ramp(open, 0.6, 0.85) * (1 - brush) : 0;
    let spin = Math.max(0, rise) + Math.min(0, rise) * 0.3;
    spin = mix(spin, clamp(0.62 + rise * 0.45, -1, 1), over);
    spin = mix(spin, Math.max(spin, 0.5), brush);
    return clamp(mix(spin, -0.65, Math.max(steep, under)) * clamp(speed / 4, 0, 1), -1, 1);
  }

  /**
   * What a stroke does to a ball. The face and the swing decide where it goes, the speed how fast, and
   * brushing up or down over the ball the spin. `help` 0..1 forgives a badly turned face, `haste` (1 and up)
   * makes everything faster. `kind` is only a name for it: nothing changes at once from one to the next.
   * stroke.left: played with the left hand, where a forehand crosses the other way.
   * off: how far it was turned off its usual line. power, 0..1: how hard it looks and sounds. plain, 0..1: how much of what the ball brought stays in it.
   * For the near player; the far one gives and gets everything turned half around.
   */
  function shotFrom(stroke, from, help, haste) {
    const w = wanted(stroke, from, help, haste), out = aimAt(from, w.x, w.z, w.pace, w.spin, w.clear);
    return Object.assign(w, { vx: out.vx, vy: out.vy + w.lift, vz: out.vz });
  }
  /** The same, before it is worked out how the ball has to leave for it. lift: what a bad stroke adds, upwards. */
  function wanted(stroke, from, help, haste) {
    const v = stroke.v, speed = Math.max(0.01, stroke.speed || len(v));
    let n = turn(stroke.q, [0, 0, 1]);
    // The stroke knows its side. Without one, it is the side that looks at the table and leads the way.
    const side = stroke.side ? (stroke.side === 'fh' ? 1 : -1) : dot(n, v) / speed - n[2] * 1.5 >= 0 ? 1 : -1;
    n = n.map(a => a * side);
    // power: up to a usual firm stroke. force: on from there, up to the hardest smash anybody swings (20 m/s).
    const power = clamp((speed - 1.7) / 11, 0, 1), force = clamp((speed - 1.7) / 18.3, 0, 1), rise = v[1] / speed;
    // A swipe on the glass has no side and no grip either: its slant alone tells the spin.
    let spin = stroke.side ? spinOf(n, v.map(a => a / speed), speed, side) : clamp(rise * clamp(speed / 4, 0, 1) + Math.max(0, -n[1]) * 0.6, -1, 1);
    let kind = spin > 0.3 ? 'topspin' : spin < -0.3 ? 'chop' : 'drive';
    // Hitting a high ball hard and not upwards is a smash, not a chop: from up there the table lies below.
    const high = ramp(from.y - TABLE.top, 0.2, 0.5), flat = (1 - ramp(rise, 0.4, 0.7)) * (1 - ramp(spin, 0.3, 0.6)), smash = high * flat * ramp(power, 0.25, 0.7);
    const lob = ramp(rise, 0.7, 0.9) * ramp(n[1], 0.25, 0.45) * (1 - ramp(power, 0.5, 0.7)), chop = ramp(-spin, 0.15, 0.45) * (1 - smash);
    if (smash > 0.5) kind = 'smash'; else if (lob > 0.5) kind = 'lob';
    const pace = mix((3.1 + force * (5.7 + smash * 4)) * (1 - 0.22 * chop), 2.3, lob) * (1 + ((haste || 1) - 1) * (1 - 0.5 * smash));
    // A hard, low stroke carries the ball up and over: without topspin it could not be fast and come down.
    const carry = 0.75 * ramp(power, 0.3, 1) * (1 - high) * (1 - chop) * (1 - lob);
    spin = mix(Math.max(spin, mix(spin, 1, carry * 0.8)), 0.1, smash);
    spin = mix(spin, clamp(spin, -0.2, 0.3), lob);
    const off = offLine(stroke, n, speed), astray = Math.max(0, Math.abs(off) - ASTRAY) * ramp(power, 0.8, 1) * (1 - smash);
    let x = acrossFor(off, stroke.side ? TURNED : SWIPED) + Math.sign(off) * astray * (2 - 1.2 * help), z = mix(mix(-(0.62 + power * 0.5), -1.05, smash), -1, lob);
    // A face turned far too open sends it long, far too closed sends it down into the net.
    const wrong = n[1] > 0.6 ? n[1] - 0.6 : Math.min(0, n[1] + 0.55) * (1 - ramp(spin, 0.2, 0.4));
    const miss = wrong * (1 - help) * (1 - help) * 2.2;
    if (miss > 0) z -= miss;
    // Nor does help save a hard one torn straight up, or hacked down at a low ball.
    const wild = ramp(power, 0.4, 0.9) * (Math.max(0, rise - 0.75) * 5 - Math.max(0, -rise - 0.9) * 8 * (1 - high));
    const plain = (1 - ramp(Math.abs(spin), 0.25, 0.6)) * (1 - smash) * (1 - lob);
    return { spin, kind, power: Math.pow(force, 0.6), effort: power, side, x, z, plain, off, pace, clear: mix(0.05, 0.02, smash), lift: Math.min(0, miss) * 1.6 + wild };
  }

  /**
   * Flies a serve in steps of h: b is left where it comes down the second time. Returns how far it clears the net.
   * The bounce is put between two steps, so that long ones do for trying out.
   */
  function flyServe(b, h) {
    let first = false, over = -1;
    for (let n = Math.ceil(2.2 / h); n > 0; n--) {
      const { x, y, z, vx, vy, vz } = b;
      fly(b, h);
      if (z > 0 && b.z <= 0) over = y + (b.y - y) * z / (z - b.z) - TABLE.top - TABLE.net - R;
      if (b.vy < 0 && b.y <= TABLE.top + R) {
        const part = clamp((y - TABLE.top - R) / (y - b.y), 0, 1) * h;
        Object.assign(b, { x, y, z, vx, vy, vz });
        fly(b, part);
        if (first) break;
        first = true;
        bounce(b);
        fly(b, h - part);
      }
    }
    return over;
  }

  const SERVE_STEP = 1 / 40;              // coarser than a flight: many are tried in one frame

  /**
   * A serve: first onto the server's own half, then over the net. Tries first bounces and speeds and
   * takes the one that lands closest to where the stroke wants it.
   */
  function serveFrom(stroke, from, help) {
    const want = wanted(stroke, from, help), spin = clamp(want.spin, -0.7, 0.7), deep = -(0.72 + want.effort * 0.42), x = clamp(want.x, -0.6, 0.6);
    const start = { x: 0, y: from.y, z: from.z, g: from.g }, b = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin, g: from.g };
    let best = null;
    for (let pace = 1.6; pace <= 4.6; pace += 0.3) {
      const slow = Math.abs(pace - 2.7 - want.effort * 1.8) * 0.25;
      if (best && slow >= best.off) continue;                  // however well it lands
      for (let own = 1.15; own > 0.3; own -= 0.16) {
        const v = reach(start, 0, own, (from.z - own) / pace, spin, SERVE_STEP);
        b.x = 0; b.y = from.y; b.z = from.z; b.vx = 0; b.vy = v.vy; b.vz = v.vz; b.spin = spin;
        const over = flyServe(b, SERVE_STEP), off = Math.abs(b.z - deep) + slow;
        if (over < 0.035 || b.z > -0.35 || b.z < -1.28) continue;
        if (!best || off < best.off) best = { off, vy: v.vy, vz: v.vz, vx: (x - from.x) / (b.z - from.z) * v.vz };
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

  const GLIDE_K = 11;          // how quickly a hand glides, as in 3-hand.js
  const CHASE = 8;             // m/s: how fast a racket goes after a ball that is there
  const HOLD = 0.05;           // a racket waits this far behind the best place, and strikes from this close
  /** Carries a hand so that the middle of its blade is at x, y, z, sideways no faster than `glide` m/s. */
  function chase(hand, dt, pose, x, y, z, glide) {
    if (!(dt > 0)) return;                               // two frames at the same moment: nothing has moved
    const k = 1 - Math.exp(-dt * GLIDE_K), b = hand.blade, from = hand.reach();
    const to = { x: from + clamp((x - b[0]) / k, -glide * dt / k, glide * dt / k), y: b[1] + (y - b[1]) / k, z: b[2] + (z - b[2]) / k };
    hand.move(dt, pose, to, CHASE, true);
  }

  window.SH_PONG_BALL = { TABLE, R, GRAVITY, HOLD, clamp, ramp, fly, bounce, overTable, aimAt, shotFrom, serveFrom, tapUp, chase, CHASE, offFor };
})();
