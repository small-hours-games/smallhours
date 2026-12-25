// Small Hours Tennis: the phone as a racket. No page, no picture: sensor events in, a racket out.
//
// The racket lives in the player's own space: x to the right, y up, z towards the player, so the TV and
// the net are at -z. The phone is the racket head: its top edge is the tip, the handle is at the bottom.
// The glass is the forehand side, the back of the phone the backhand side. Gravity tells how the phone
// is tilted; only the direction to the TV has to be told, once (aim()).
//
//   const r = SH_TENNIS_RACKET.createRacket({ left: false });
//   deviceorientation: const s = r.orient(e, seconds);   s = { v, q, speed, side: 'fh' | 'bh' } at the hit
//   devicemotion:      if (r.move(e, seconds)) toss();
//   r.q is the pose, r.p a small place, r.v the speed. A stroke's speed: 4-7 soft, 8-12 normal, 13-20 hard.
//   v[1] / speed is how much it rises: 0.35 and up is brushed, 0.9 a lob, under -0.25 a slice.
//
// Tuned on 118 strokes and ten tennis swings of one right-handed player, and on made-up big swings.
(function () {
  'use strict';

  const RAD = Math.PI / 180;
  // The head's speed comes from how fast the phone turns, as if it sat on an arm this long. The arm also
  // reaches out to the side the player hits from, so a stroke that turns an upright phone about its own
  // long axis, driven by the shoulder, moves it too. The accelerometer cannot tell: in a big swing it
  // mostly feels the pull towards the body.
  const ARM = 0.45, ARM_SIDE = 0.2;
  const PUSH_SHARE = 0.4;        // of a straight push, which turns nothing
  const PUSH_FADE_S = 0.2, PLACE_FADE_S = 0.16, REACH = 0.5;
  const SPAN_S = 0.024;          // speed is measured over at least this long: events arrive unevenly
  // What a movement looks like is judged over its last stretch in metres, not in seconds: a soft
  // stroke has the same shape as a hard one.
  const SHAPE_M = 0.3, PAUSE_S = 0.3, PAUSE_SPEED = 0.6;   // and a pause ends a movement
  // The turn of the body tells the side better than which face leads: a backhand is often closed so
  // far that the glass looks at the ball for a moment.
  const SIDE_SHARE = 0.25, TURN_SHARE = 2, UP_SHARE = 0.75, DOWN_SHARE = 0.35;
  // How much a movement must look like a hit, see follow(). Strokes reach 1 and more, take-backs and
  // tosses mostly stay under 0.3. A small soft stroke hardly gets away from its own take-back, but
  // that is slow too: so a slow movement has to look more like a hit than a fast one.
  const SHAPE_SLOW = 0.7, SHAPE_FAST = 0.55, SLOW = 2, FAST = 6;
  const STROKE_SPEED = 2.6;      // m/s at the racket head; the owner's softest swings reach 4 to 5
  // Dropping the racket head behind the back goes a little forward and looks like a slice. Going down
  // this steeply with the glass up is only a stroke when it is fast.
  const FALL = -0.6, FALL_OPEN = 0.3, FALL_SPEED = 10;
  // When the racket would meet the ball: the first of these. A tennis swing goes on long after the ball
  // is gone, across the body and over the shoulder, so its fastest moment is not the hit.
  const AHEAD_PAST = 0.8;        // the push towards the net has dropped to this share of its best
  const TURN_PAST = 0.95, TURN_SPEED = 0.99;   // the gyro, which is ahead of the pose, says the turning slows down
  const PAST_BEST = 0.9;         // without a gyro: the head has dropped to this share of its best speed
  const MOST_PAST = 0.8, STILL_TURNING = 0.97;   // the head is this much slower, unless the gyro still speeds up
  // Then the stroke swings out, to this share of its speed or for this long, before another can come.
  const REST = 0.35, CALM_SPEED = 1.5, SWING_S = 0.5;
  const HARDER = 2;              // a take-back that passed for a stroke does not hide the real one
  // Afterwards the arm comes back the other way, slowly, but faster than a soft stroke. No ball is back
  // that soon, so for this long only something nearly as fast as the last stroke counts on the other side,
  // and something half as fast on the same side: after a serve the arm comes up again like a forehand.
  const BACK_SHARE = 0.7, SAME_SHARE = 0.4, BACK_S = 1.6, BACK_FADE_S = 0.3;
  // Backhands are where false strokes hide, as taking the racket back for a forehand goes the same way.
  // A real one pushes towards the net with at least half its speed, and the back of the phone looks at the
  // net or the head rises. Without that it only counts when it is fast, and never right after a forehand.
  const AHEAD_LEAST = 0.5, NO_LOOK = -0.28, STRANGE_SPEED = 7;
  // The toss of a serve: the hand goes straight up at this speed, and the racket has hardly turned for a moment.
  const LIFT_SPEED = 0.5, LIFT_QUIET = 1.2, QUIET_S = 0.1, LIFT_AGAIN_S = 0.6;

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

  /**
   * Follows one phone. orient() and move() take the browser's events, with a time in seconds.
   * left: held in the left hand, where everything is mirrored.
   */
  function createRacket({ left = false } = {}) {
    let hand = 1, blade = null;
    const setLeft = on => { hand = on ? -1 : 1; blade = [-ARM_SIDE * hand, ARM, 0]; };
    setLeft(left);
    let room = null, zero = 0, aimed = false, gravity = null, lastMove = 0, poses = [];
    let push = [0, 0, 0], up = 0, still = 0, liftAt = -9, loudAt = -9;
    // The last stretch of movement: its length, how far it went towards the net, how far the screen
    // led the way, and how much of it turned the way a forehand turns.
    let path = 0, ahead = 0, screen = 0, round = 0, height = 0, shape = 0;
    let best = null, last = null, swinging = false, turning = 0, mostTurning = 0, turnedAt = -9, upside = 0;
    const r = { q: [0, 0, 0, 1], v: [0, 0, 0], p: [0, 0, 0], hasPose: false };

    function pose() { r.q = mul(about([0, 1, 0], -zero), room); }

    /** Linear acceleration in the phone's own frame, or null when there is nothing to use. */
    function pushOf(e, dt) {
      const own = e.acceleration, all = e.accelerationIncludingGravity;
      const a = all && all.x != null ? [all.x, all.y, all.z] : null;
      // An iPhone gives every acceleration the other way round: at rest gravity then points down.
      if (a) upside = clamp(upside * 0.98 + turn(r.q, a)[1], -50, 50);
      const sign = upside < 0 ? -1 : 1;
      if (own && own.x != null && (own.x || own.y || own.z)) return [own.x * sign, own.y * sign, own.z * sign];
      if (!a) return null;
      if (!gravity) gravity = a.slice();
      const k = Math.min(1, dt / 1.5);
      gravity = gravity.map((g, i) => g + (a[i] - g) * k);
      return a.map((v, i) => (v - gravity[i]) * sign);
    }

    /**
     * How much the last stretch looks like hitting a ball, about -1.5 to 1.5: it goes towards the
     * net, and one side of the racket leads while the body turns the way that side is played.
     * A take-back goes away from the net; a toss or a drop of the arm goes neither way.
     */
    function follow(speed, v, w, dt) {
      const step = speed * dt, keep = Math.exp(-step / SHAPE_M - dt / PAUSE_S * Math.max(0, 1 - speed / PAUSE_SPEED));
      path = path * keep + step;
      ahead = ahead * keep - v[2] * dt;
      screen = screen * keep + dot(turn(r.q, [0, 0, 1]), v) * dt;
      round = round * keep + (w[1] * hand / (len(w) || 1)) * step;
      height = height * keep + v[1] * dt;
      if (path < 1e-6) return;
      // Steep strokes, a lob or a slice, go more up or down than ahead. An arm also drops by itself
      // before a stroke and rises for a toss, so only a fast one counts, and a drop counts for less.
      const steep = height > 0 ? height * UP_SHARE * clamp((speed - 2) / 3, 0, 1) : -height * DOWN_SHARE * clamp((speed - 4) / 4, 0, 1);
      // The best of this movement counts: a round swing has turned back by the time it is fastest.
      shape = ahead < 0 ? 0 : Math.max(shape, (ahead + SIDE_SHARE * Math.abs(sideways()) + steep) / path);
    }

    /** Above 0 a forehand, below a backhand. */
    const sideways = () => screen + round * TURN_SHARE;
    const likeness = speed => SHAPE_SLOW + (SHAPE_FAST - SHAPE_SLOW) * clamp((speed - SLOW) / (FAST - SLOW), 0, 1);

    /** The speed a movement needs to count now. */
    function enough(hit, side, now) {
      const rise = hit.v[1] / hit.speed, glass = turn(hit.q, [0, 0, 1]);
      const sideward = hit.ahead < AHEAD_LEAST * hit.speed;
      if (rise < FALL && glass[1] > FALL_OPEN && hit.speed < FALL_SPEED) return Infinity;
      const since = last ? now - last.at : Infinity, other = last && side !== last.side;
      if (side === 'bh' && (sideward || glass[2] + rise < NO_LOOK)) return other && since < BACK_S + BACK_FADE_S ? Infinity : STRANGE_SPEED;
      const fade = clamp((since - BACK_S) / BACK_FADE_S, 0, 1);
      return fade < 1 ? Math.max(STROKE_SPEED, last.speed * (other ? BACK_SHARE : SAME_SHARE) * (1 - fade)) : STROKE_SPEED;
    }

    function stroke(now, dt, v, w) {
      const speed = len(v);
      follow(speed, v, w, dt);
      if (swinging && (speed < Math.min(last.speed * REST, CALM_SPEED) || now - last.at > SWING_S)) { swinging = false; best = null; }
      if (!best) shape = 0;
      if (!best || speed > best.speed) {
        best = { v: v.slice(), q: r.q.slice(), speed, at: now, shape: best ? best.shape : 0, ahead: best ? best.ahead : 0 };
        if (now - turnedAt > 0.1) mostTurning = 0;
      }
      best.shape = Math.max(best.shape, shape);
      best.ahead = Math.max(best.ahead, -v[2]);
      const side = sideways() >= 0 ? 'fh' : 'bh', hit = best;
      // Over it is when the head comes back towards the player, or when the turning slows down: the gyro
      // knows that first. Events come unevenly, so one slow reading while the gyro still speeds up is a dip.
      const gyro = now - turnedAt < 0.05, much = speed < best.speed * MOST_PAST;
      const dip = much && gyro && turning > mostTurning * STILL_TURNING;
      const done = ahead < 0 || (much && !dip);
      const slower = gyro ? turning < mostTurning * TURN_PAST && speed < best.speed * TURN_SPEED : speed < best.speed * PAST_BEST;
      // The hardest push towards the net is over: the rest only swings out. Not so for a lob or a slice.
      const low = -v[2] < best.ahead * AHEAD_PAST, met = ahead > Math.abs(height) && low && (best.low || !dip);
      best.low = low;
      if (done || met) { best = null; mostTurning = 0; }
      if (!(done || met || slower) || hit.shape < likeness(hit.speed) || hit.speed < enough(hit, side, now)) return null;
      // On the other side it is no longer the same swing: the next stroke must not be lost to a false one.
      if (swinging && hit.speed < last.speed * (side === last.side ? HARDER : 1)) return null;
      last = { speed: hit.speed, side, at: now };
      swinging = true;
      return { v: hit.v, q: hit.q, speed: hit.speed, side };
    }

    return Object.assign(r, {
      /** Returns a stroke { v, q, speed, side: 'fh' | 'bh' } at the moment the racket would meet the ball, else null. */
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
        const w = spinOf(poses[0].q, r.q, span), swing = cross(w, turn(r.q, blade));
        r.v = swing.map((v, i) => v + push[i] * PUSH_SHARE);
        if (len(r.v) > LIFT_QUIET) loudAt = now;
        const home = Math.exp(-dt / PLACE_FADE_S);
        r.p = r.p.map((p, i) => clamp((p + r.v[i] * dt) * home, -REACH, REACH));
        return stroke(now, dt, swing, w);
      },
      /** Returns true when the phone is lifted gently with a quiet wrist, as for the toss of a serve. */
      move(e, now) {
        const dt = clamp(now - lastMove, 0.001, 0.05);
        lastMove = now;
        // Only how fast it turns, about any axis: phones do not agree on the names of the axes.
        const g = e.rotationRate, rate = g ? Math.hypot(g.alpha || 0, g.beta || 0, g.gamma || 0) : 0;
        if (rate > 0) { turning = rate; turnedAt = now; mostTurning = Math.max(mostTurning, rate); }
        const a = pushOf(e, dt);
        if (!a || !r.hasPose) return false;
        still = len(a) < 1.5 ? still + dt : 0;
        const w = turn(r.q, a), tip = turn(r.q, [0, 1, 0]), along = dot(w, tip), fade = Math.exp(-dt / PUSH_FADE_S);
        push = push.map((v, i) => (v + (w[i] - tip[i] * along) * dt) * fade);
        up = (up + w[1] * dt) * Math.exp(-dt / 0.5);
        if (up < LIFT_SPEED || now - loudAt < QUIET_S || now - liftAt < LIFT_AGAIN_S || (last && now - last.at < BACK_S)) return false;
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
      setLeft,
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

  /** The side of the racket that faces the net, and where it looks. side 1 is the screen, -1 the back. */
  function faceOf(q) {
    const n = turn(q, [0, 0, 1]), side = n[2] <= 0 ? 1 : -1;
    return { side, n: n.map(v => v * side) };
  }

  window.SH_TENNIS_RACKET = { createRacket, createFollower, faceOf, fromAngles, headingOf, turn, mul, inv, about, mix, len, dot };
})();
