// Small Hours Ping Pong: the phone as a racket. No page, no picture: sensor events in, a racket out.
//
// The racket lives in the player's own space: x to the right, y up, z towards the player, so the
// TV is at -z. The phone is the blade: its top edge is the tip, the handle is at the bottom, and the
// screen and the back are the two rubber sides. Gravity tells how the phone is tilted; only the
// direction to the TV has to be told, once (aim()).
(function () {
  'use strict';

  const RAD = Math.PI / 180;
  // The blade's speed comes from how fast the phone turns, as if the hand held it on an arm this
  // long. The accelerometer cannot tell: in a stroke it mostly feels the pull towards the body.
  const ARM = 0.45;
  const PUSH_SHARE = 0.4;        // of a straight push, which turns nothing
  const PUSH_FADE_S = 0.2, PLACE_FADE_S = 0.16, REACH = 0.5;
  const SPAN_S = 0.024;          // speed is measured over at least this long: events arrive unevenly
  // A stroke is reported just as the racket stops gaining speed: that is when a real one meets the ball.
  const STROKE_SPEED = 1.7;      // m/s at the blade
  const PAST_BEST = 0.88;        // it has dropped to this share of its best
  const CALM_SPEED = 1.1, CALM_S = 0.05, LOCK_S = 0.45, MIN_GAP_S = 0.2;
  const LIFT_SPEED = 0.42;       // m/s straight up, with a quiet wrist: the toss of a serve

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // --- Quaternions as [x, y, z, w]
  const mul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const inv = q => [-q[0], -q[1], -q[2], q[3]];
  const turn = (q, v) => { const r = mul(mul(q, [v[0], v[1], v[2], 0]), inv(q)); return [r[0], r[1], r[2]]; };
  const about = (axis, a) => { const s = Math.sin(a / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(a / 2)]; };
  const len = v => Math.hypot(v[0], v[1], v[2]);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function mix(a, b, k) {
    const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
    const q = a.map((v, i) => v + (b[i] * s - v) * k), n = Math.hypot(...q) || 1;
    return q.map(v => v / n);
  }

  /** deviceorientation angles (W3C: turn by alpha about z, beta about x, gamma about y), in room space. */
  const LAY = about([1, 0, 0], -Math.PI / 2);   // the browser's z is up, ours is y
  function fromAngles(alpha, beta, gamma) {
    const q = mul(mul(about([0, 0, 1], (alpha || 0) * RAD), about([1, 0, 0], (beta || 0) * RAD)), about([0, 1, 0], (gamma || 0) * RAD));
    return mul(LAY, q);
  }

  /**
   * Which way a phone points along the floor: its top edge when flat, its back when upright. Read
   * lying down, with the screen facing the floor, the top edge leans back over the player: only the back tells.
   */
  function headingOf(q) {
    const back = turn(q, [0, 0, -1]), tip = back[1] > 0 ? [0, 0, 0] : turn(q, [0, 1, 0]);
    const x = tip[0] + back[0], z = tip[2] + back[2];
    return Math.hypot(x, z) < 0.15 ? null : Math.atan2(-x, -z);
  }

  /** How fast something turns from pose a to b, as an axis times radians per second. */
  function spinOf(a, b, dt) {
    const s = mul(b, inv(a)), sign = s[3] < 0 ? -1 : 1, sin = Math.hypot(s[0], s[1], s[2]);
    if (sin < 1e-6) return [0, 0, 0];
    const k = sign * 2 * Math.atan2(sin, Math.abs(s[3])) / sin / dt;
    return [s[0] * k, s[1] * k, s[2] * k];
  }

  /** Follows one phone. orient() and move() take the browser's events, with a time in seconds. */
  function createRacket() {
    let room = null, zero = 0, aimed = false, gravity = null, lastMove = 0, poses = [];
    let push = [0, 0, 0], up = 0, still = 0, liftAt = -9;
    let best = null, locked = false, lockedAt = -9, calm = 0, firedAt = -9, firedSpeed = 0;
    const r = { q: [0, 0, 0, 1], v: [0, 0, 0], p: [0, 0, 0], hasPose: false };

    function pose() { r.q = mul(about([0, 1, 0], -zero), room); }

    /** Linear acceleration in the phone's own frame, or null when there is nothing to use. */
    function pushOf(e, dt) {
      const own = e.acceleration, all = e.accelerationIncludingGravity;
      if (own && own.x != null && (own.x || own.y || own.z)) return [own.x, own.y, own.z];
      if (!all || all.x == null) return null;
      const a = [all.x, all.y, all.z];
      if (!gravity) gravity = a.slice();
      const k = Math.min(1, dt / 1.5);
      gravity = gravity.map((g, i) => g + (a[i] - g) * k);
      return a.map((v, i) => v - gravity[i]);
    }

    function stroke(now, dt) {
      const speed = len(r.v);
      if (locked) {
        calm = speed < CALM_SPEED ? calm + dt : 0;
        // A wind-up can look like a small stroke. The real one, much faster, still counts.
        const harder = speed > firedSpeed * 1.35 && r.v[2] < speed * 0.25;
        if (calm > CALM_S || now - lockedAt > LOCK_S || harder) { locked = false; best = null; }
        if (!harder) return null;
      }
      // Drawing back is not a stroke: only movement towards the table, or along it, counts.
      if (r.v[2] > speed * 0.25) { if (best && now - best.at > 0.12) best = null; } else if (speed >= STROKE_SPEED && (!best || speed > best.speed)) best = { v: r.v.slice(), q: r.q.slice(), speed, at: now };
      if (!best || (speed > best.speed * PAST_BEST && now - best.at < 0.06) || (now - firedAt < MIN_GAP_S && best.speed < firedSpeed * 1.35)) return null;
      const hit = best;
      best = null;
      locked = true;
      lockedAt = firedAt = now;
      calm = 0;
      firedSpeed = hit.speed;
      return { v: hit.v, q: hit.q, speed: hit.speed };
    }

    return Object.assign(r, {
      /** Returns a stroke { v, q, speed } at the moment the racket would meet the ball, else null. */
      orient(e, now) {
        if (e.beta == null && e.gamma == null) return null;
        room = fromAngles(e.alpha, e.beta, e.gamma);
        if (!aimed && !r.hasPose) zero = headingOf(room) || 0;     // a first guess, until aim()
        r.hasPose = true;
        pose();
        const before = poses[poses.length - 1];
        if (before && now - before.now > 0.25) poses = [];
        poses.push({ q: r.q, now });
        if (poses.length < 2) { r.v = [0, 0, 0]; return null; }
        while (poses.length > 2 && now - poses[1].now >= SPAN_S) poses.shift();
        const span = now - poses[0].now, dt = now - before.now;
        if (span < SPAN_S / 2) return null;
        const swing = cross(spinOf(poses[0].q, r.q, span), turn(r.q, [0, ARM, 0]));
        r.v = swing.map((v, i) => v + push[i] * PUSH_SHARE);
        const home = Math.exp(-dt / PLACE_FADE_S);
        r.p = r.p.map((p, i) => clamp((p + r.v[i] * dt) * home, -REACH, REACH));
        return stroke(now, dt);
      },
      /** Returns true when the phone is lifted gently with a quiet wrist, as for the toss of a serve. */
      move(e, now) {
        const dt = clamp(now - lastMove, 0.001, 0.05);
        lastMove = now;
        const a = pushOf(e, dt);
        if (!a || !r.hasPose) return false;
        still = len(a) < 1.5 ? still + dt : 0;
        const w = turn(r.q, a), tip = turn(r.q, [0, 1, 0]), along = dot(w, tip), fade = Math.exp(-dt / PUSH_FADE_S);
        push = push.map((v, i) => (v + (w[i] - tip[i] * along) * dt) * fade);
        up = (up + w[1] * dt) * Math.exp(-dt / 0.5);
        if (up < LIFT_SPEED || len(r.v) > STROKE_SPEED || now - liftAt < 0.6) return false;
        liftAt = now;
        return true;
      },
      /** The phone points at the TV now. */
      aim() {
        const h = room && headingOf(room);
        if (h == null) return false;
        zero = h;
        aimed = true;
        poses = [];
        r.p = [0, 0, 0];
        pose();
        return true;
      },
      /** Between points a racket at rest points roughly at the TV: takes back a little sensor drift. */
      straighten() {
        const h = room && headingOf(room);
        if (h == null || still < 0.3) return;
        const off = Math.atan2(Math.sin(h - zero), Math.cos(h - zero));
        if (Math.abs(off) < 20 * RAD) { zero += off * 0.4; poses = []; pose(); }
      },
      isStill: () => still > 0.12,
    });
  }

  /**
   * The TV's side: poses arrive some 60 times a second, late and unevenly. at(now) gives the pose
   * for this frame, turned on a little in the direction the wrist is already turning.
   */
  function createFollower() {
    let a = null, b = null, shown = null, place = [0, 0, 0], from = 0;
    const AHEAD_S = 0.02, MOST_S = 0.05;
    return {
      /** t: the phone's own clock in seconds; now: ours. */
      push(s, now) {
        // Overtaken on the way. A phone that reloaded starts its clock again: then the old one falls silent.
        if (b && s.t <= b.t) { if (now - b.now < 0.5) return; b = null; }
        a = b;
        b = { q: s.q, p: s.p, v: s.v || [0, 0, 0], t: s.t, now };
      },
      fresh: now => !!b && now - b.now < 0.5,
      latest: () => b,
      at(now) {
        if (!b) return null;
        const dt = clamp(now - from, 0, 0.1);
        from = now;
        let q = b.q;
        const gap = a ? b.t - a.t : 0;
        if (gap > 0.004 && gap < 0.08) {
          const step = mul(b.q, inv(a.q)), s = step[3] < 0 ? -1 : 1, half = Math.acos(clamp(step[3] * s, -1, 1)), sin = Math.sin(half);
          const ahead = Math.min(MOST_S, now - b.now + AHEAD_S);
          if (sin > 1e-4) q = mul(about([step[0] * s / sin, step[1] * s / sin, step[2] * s / sin], Math.min(2 * half / gap * ahead, 0.9)), b.q);
        }
        // Takes the last tremble out of a hand at rest, and hides nothing of a stroke.
        shown = shown ? mix(shown, q, 1 - Math.exp(-dt * 55)) : q;
        place = place.map((p, i) => p + (b.p[i] - p) * (1 - Math.exp(-dt * 40)));
        return { q: shown, p: place, v: b.v };
      },
    };
  }

  /** The rubber side that faces the rival, and where it looks. side 1 is the screen, -1 the back. */
  function faceOf(q) {
    const n = turn(q, [0, 0, 1]), side = n[2] <= 0 ? 1 : -1;
    return { side, n: n.map(v => v * side) };
  }

  window.SH_PONG_RACKET = { createRacket, createFollower, faceOf, fromAngles, headingOf, turn, mul, inv, about, mix, len, dot };
})();
