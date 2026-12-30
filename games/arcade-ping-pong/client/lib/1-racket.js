// Small Hours Ping Pong: the phone as a racket. No page, no picture: sensor events in, a racket out.
//
// The racket lives in the player's own space: x to the right, y up, z towards the player, so the
// TV is at -z. The phone is the blade: its top edge is the tip, the handle is at the bottom, and the
// screen and the back are the two rubber sides. Gravity tells how the phone is tilted; only the
// direction to the TV has to be told, once (aim()).
(function () {
  'use strict';

  const RAD = Math.PI / 180;
  // The blade's speed comes from how fast the phone turns, as if it sat on an arm this long. The arm
  // also reaches out to the side the player hits from, so a stroke that turns an upright phone about
  // its own long axis, driven by the shoulder, moves it too. The accelerometer cannot tell: in a
  // stroke it mostly feels the pull towards the body.
  const ARM = 0.45, ARM_SIDE = 0.2;
  const PUSH_SHARE = 0.4;        // of a straight push, which turns nothing
  const PUSH_FADE_S = 0.2, PLACE_FADE_S = 0.16, REACH = 0.5;   // r.p is only this push: where the arm is, 3-hand.js works out from the pose
  const SPAN_S = 0.024;          // speed is measured over at least this long: events arrive unevenly
  // What a movement looks like is judged over its last stretch in metres, not in seconds: a soft
  // stroke has the same shape as a hard one.
  const SHAPE_M = 0.3, PAUSE_S = 0.3, PAUSE_SPEED = 0.6;   // and a pause ends a movement
  const SIDE_SHARE = 0.25, UP_SHARE = 0.75, DOWN_SHARE = 0.35;
  // How much a movement must look like a hit, see follow(). Strokes reach 1 and more, wind-ups and
  // tosses mostly stay under 0.3. A small soft stroke hardly gets away from its own wind-up, so it
  // reaches less than a big one.
  const SHAPE_SLOW = 0.65, SHAPE_FAST = 0.55, SLOW = 2, FAST = 6;
  const STROKE_SPEED = 2.4;      // m/s at the blade
  // At ease the arm first drops, going forward, and then swings across the ball. The drop looks just like a
  // chop, a tenth of a second too early: going down this steeply with an open face is only a stroke when it
  // is fast. (A forehand smash goes down too, but not with an open face.)
  const FALL = -0.5, FALL_OPEN = 0.3, FALL_SPEED = 10;
  // When the racket would meet the ball: the first of these.
  const TURN_PAST = 0.95, TURN_SPEED = 0.99;   // the gyro, which is ahead of the pose, says the turning slows down
  const PAST_BEST = 0.9;         // without a gyro: the blade has dropped to this share of its best speed
  const AHEAD_PAST = 0.4;        // the push towards the table has dropped to this share
  const MOST_PAST = 0.8;         // whatever else the sensors say, the blade is this much slower
  // Then the stroke swings out, to this share of its speed or for this long, before another can come.
  const REST = 0.35, CALM_SPEED = 1.5, SWING_S = 0.5;
  const HARDER = 1.6;            // a wind-up that passed for a stroke does not hide the real one
  // Afterwards the arm comes back the other way: right away at up to half the stroke's speed (after a soft
  // one; no ball is back that soon), later at no more than about a quarter. A real stroke that way is faster.
  const HOME_SHARE = 0.65, HOME_S = 0.9, BACK_SHARE = 0.28, BACK_S = 1, BACK_GONE_S = 1.3;
  // In a hurry it comes back as fast as a stroke, but not like one: the back of the phone does not look
  // at the table, and the blade sinks where a backhand is level or rises. Under NO_LOOK it is none,
  // under SURE_LOOK it has to be faster, by DOUBT.
  // A phone held flat, for a soft brushed backhand, looks a little away from the table: that is still one. A chop sinks too, but steeply and fast; it is doubted
  // only a little. Forehands swing round too much to be judged by their looks.
  const NO_LOOK = -0.28, SURE_LOOK = 0.3, DOUBT = 2.5, CHOP_SINK = -0.65, CHOP_SPEED = 5, CHOP_LOOK = 0.15;
  const LIFT_QUIET = 1.2, AFTER_S = 0.8;       // a toss: the blade hardly turns, and no stroke came just before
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

  /**
   * Follows one phone. orient() and move() take the browser's events, with a time in seconds.
   * left: held in the left hand, where everything is mirrored.
   */
  function createRacket({ left = false } = {}) {
    let hand = 1, blade = null;
    const setLeft = on => { hand = on ? -1 : 1; blade = [-ARM_SIDE * hand, ARM, 0]; };
    setLeft(left);
    let room = null, zero = 0, aimed = false, gravity = null, lastMove = 0, poses = [];
    let push = [0, 0, 0], up = 0, still = 0, liftAt = -9;
    // The last stretch of movement: its length, how far it went towards the table, how far the screen
    // led the way, and how much of it turned the way a forehand turns.
    let path = 0, ahead = 0, screen = 0, round = 0, height = 0, shape = 0;
    let best = null, last = null, swinging = false, turning = 0, mostTurning = 0, turnedAt = -9, upside = 0;
    let gyro = 0, gyroWas = 0;                                 // the last two, whatever their unit
    const r = { q: [0, 0, 0, 1], v: [0, 0, 0], p: [0, 0, 0], w: [0, 0, 0], hasPose: false };

    function pose() { r.q = mul(about([0, 1, 0], -zero), room); }

    /**
     * r.w: how the phone turns now, for the TV to go on from. The last two poses tell how it turned between them, some
     * 8 ms ago; whether the gyro has gone up or down since tells the rest. Only its size: see move() about the axes.
     */
    function turnRate(before, now) {
      if (!before || poses.length < 2) { r.w = [0, 0, 0]; return; }
      const dt = now - before.now;
      if (dt < 0.004) return;                                  // two events at once: the last answer still stands
      const mean = (gyro + gyroWas) / 2, k = mean > 0 && now - turnedAt < 0.05 ? clamp(gyro / mean, 0.3, 1.8) : 1;
      r.w = spinOf(before.q, r.q, dt).map(v => v * k);
    }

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
     * table, and one side of the racket leads while the body turns the way that side is played.
     * A wind-up goes away from the table; a toss or a drop of the arm goes neither way.
     */
    function follow(speed, v, w, dt) {
      const step = speed * dt, keep = Math.exp(-step / SHAPE_M - dt / PAUSE_S * Math.max(0, 1 - speed / PAUSE_SPEED));
      path = path * keep + step;
      ahead = ahead * keep - v[2] * dt;
      screen = screen * keep + dot(turn(r.q, [0, 0, 1]), v) * dt;
      round = round * keep + (w[1] * hand / (len(w) || 1)) * step;
      height = height * keep + v[1] * dt;
      if (path < 1e-6) return;
      // Steep strokes, a lift or a chop, go more up or down than ahead. An arm also drops by itself
      // before a stroke and rises for a toss, so only a fast one counts, and a drop counts for less.
      const steep = height > 0 ? height * UP_SHARE * clamp((speed - 4) / 3, 0, 1) : -height * DOWN_SHARE * clamp((speed - 6) / 4, 0, 1);
      // The best of this movement counts: a round swing has turned back by the time it is fastest.
      shape = ahead < 0 ? 0 : Math.max(shape, (ahead + SIDE_SHARE * Math.abs(screen + round) + steep) / path);
    }

    const likeness = speed => SHAPE_SLOW + (SHAPE_FAST - SHAPE_SLOW) * clamp((speed - SLOW) / (FAST - SLOW), 0, 1);

    /** The speed a movement needs to count now. */
    function enough(hit, side, now) {
      const rise = hit.v[1] / hit.speed, chop = rise < CHOP_SINK && hit.speed > CHOP_SPEED;
      // How far the back looks at the table, and how much the blade rises.
      const glass = turn(hit.q, [0, 0, 1]), look = side === 'fh' ? 1 : chop ? CHOP_LOOK : glass[2] + rise;
      const drop = rise < FALL && hit.speed < FALL_SPEED && (side === 'bh' || glass[1] > FALL_OPEN);
      if (look < NO_LOOK || drop) return Infinity;
      if (!last || side === last.side) return STROKE_SPEED;
      const since = now - last.at, share = since < HOME_S ? HOME_SHARE : BACK_SHARE;
      const gone = clamp((since - BACK_S) / (BACK_GONE_S - BACK_S), 0, 1);
      return Math.max(STROKE_SPEED, last.speed * (share + Math.max(0, SURE_LOOK - look) * DOUBT) * (1 - gone));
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
      const side = screen + round >= 0 ? 'fh' : 'bh', hit = best;
      // Over it is when the blade comes back towards the player, or when the turning slows down: the
      // gyro knows that first, and it is not fooled by an event that came late. Without one, the speed tells.
      const done = ahead < 0 || speed < best.speed * MOST_PAST, gyro = now - turnedAt < 0.05;
      const slower = gyro ? turning < mostTurning * TURN_PAST && speed < best.speed * TURN_SPEED : speed < best.speed * PAST_BEST;
      // The hardest push towards the table is over: the rest only swings out. Not so for a lift or a chop.
      const met = ahead > Math.abs(height) && -v[2] < best.ahead * AHEAD_PAST;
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
        turnRate(before, now);
        if (poses.length < 2) { r.v = [0, 0, 0]; return null; }
        while (poses.length > 2 && now - poses[1].now >= SPAN_S) poses.shift();
        const span = now - poses[0].now, dt = now - before.now;
        if (span < SPAN_S / 2) return null;
        const w = spinOf(poses[0].q, r.q, span), swing = cross(w, turn(r.q, blade));
        r.v = swing.map((v, i) => v + push[i] * PUSH_SHARE);
        const home = Math.exp(-dt / PLACE_FADE_S);
        r.p = r.p.map((p, i) => clamp((p + push[i] * PUSH_SHARE * dt) * home, -REACH, REACH));
        return stroke(now, dt, swing, w);
      },
      /** Returns true when the phone is lifted gently with a quiet wrist, as for the toss of a serve. */
      move(e, now) {
        const dt = clamp(now - lastMove, 0.001, 0.05);
        lastMove = now;
        // Only how fast it turns, about any axis: phones do not agree on the names of the axes.
        const g = e.rotationRate, rate = g ? Math.hypot(g.alpha || 0, g.beta || 0, g.gamma || 0) : 0;
        if (rate > 0) { gyroWas = gyro; gyro = rate; turning = rate; turnedAt = now; mostTurning = Math.max(mostTurning, rate); }
        const a = pushOf(e, dt);
        if (!a || !r.hasPose) return false;
        still = len(a) < 1.5 ? still + dt : 0;
        const w = turn(r.q, a), tip = turn(r.q, [0, 1, 0]), along = dot(w, tip), fade = Math.exp(-dt / PUSH_FADE_S);
        push = push.map((v, i) => (v + (w[i] - tip[i] * along) * dt) * fade);
        up = (up + w[1] * dt) * Math.exp(-dt / 0.5);
        if (up < LIFT_SPEED || len(r.v) > LIFT_QUIET || now - liftAt < 0.6 || (last && now - last.at < AFTER_S)) return false;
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
   * The TV's side: poses arrive some 60 times a second, late and unevenly. at(now) gives the pose for this frame:
   * the last one, turned on as fast as the phone was turning, for as long as it is old. How old is told by the
   * phone's own clock and not by when the pose arrived: one that was held up on the way is older, and is turned further.
   */
  function createFollower() {
    // What a message at least needs on its way, and how long a lost line is guessed on.
    const AHEAD_S = 0.008, MOST_S = 0.05, WINDOW_S = 1, SILENT_S = 0.5, SELDOM_S = 0.025;
    // Takes the last tremble out of a hand at rest, and hides nothing of a stroke.
    const CALM = 40, QUICK = 60;
    const BACK = 0.35, WAIT = 12;  // radians; how slowly it goes back over them
    let a = null, b = null, shown = null, place = [0, 0, 0], from = 0;
    // Our clock minus the phone's: the least seen in this second and in the one before. The quickest message tells it best.
    let gap = Infinity, gapBefore = Infinity, since = 0;
    return {
      /** t: the phone's own clock in seconds; now: ours. w: how it turns, radians a second in the room. */
      push(s, now) {
        // After a silence the clocks may have moved apart: a phone that slept or was loaded again starts anew.
        if (b && now - b.now >= SILENT_S) { gap = gapBefore = Infinity; if (s.t <= b.t) b = null; }
        if (b && s.t <= b.t) return;                           // overtaken on the way
        if (now - since > WINDOW_S) { gapBefore = gap; gap = Infinity; since = now; }
        gap = Math.min(gap, now - s.t);
        a = b;
        b = { q: s.q, p: s.p, v: s.v || [0, 0, 0], w: s.w, t: s.t, now };
        const dt = a ? b.t - a.t : 0;
        if (!b.w) b.w = dt > 0.004 && dt < 0.08 ? spinOf(a.q, b.q, dt) : [0, 0, 0];
      },
      fresh: now => !!b && now - b.now < SILENT_S,
      latest: () => b,
      at(now) {
        if (!b) return null;
        const dt = clamp(now - from, 0, 0.1), rate = len(b.w);
        from = now;
        // Poses that come seldom say less about the next moment: then it guesses less far.
        const age = clamp(now - Math.min(gap, gapBefore) - b.t + AHEAD_S, 0, a && b.t - a.t > SELDOM_S ? 0.033 : MOST_S);
        const q = rate > 0.01 ? mul(about(b.w.map(v => v / rate), rate * age), b.q) : b.q;
        // Turned on too far, the next pose is a little behind what is shown. Going back to it at once would be seen as a
        // tremble, so the picture nearly waits there for the phone, which is on its way.
        const off = shown && rate > 1 ? spinOf(shown, q, 1) : null, back = off ? -dot(off, b.w) / rate : 0;
        const pull = back > 0 && back < BACK ? WAIT : CALM + QUICK * rate;
        shown = shown ? mix(shown, q, 1 - Math.exp(-dt * pull)) : q;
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
