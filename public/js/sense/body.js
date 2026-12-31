// Small Hours - SH.sense.body: the whole body, and the phone that lies down. From the motion sensor alone.
//
//   await SH.sense.load('body');
//   var body = SH.sense.body({ on: function (what, info) {} });
//   body.listen();                     // or feed it yourself: body.move(devicemotion event), body.orient(deviceorientation event)
//   body.state(); body.reset(); body.stop();
//
// For steps, jumps, squats, turns and balance the phone is held tight against the chest, or it sits in a pocket.
// `on` gets one of these. info.t is when it was found and info.from when it really happened, both in the
// event's own ms, so info.t - info.from is the delay:
//   'step'    { steps, add, tempo } steps since the start, how many are new (the first four come together), steps a minute
//   'jump'    {}                    in the air, told after AIR_MS;  then 'land' { air (ms), height (m) }
//   'squat'   { depth (m), ms }     down and up again; told when the knees are straight, from is when they began to bend
//   'turn'    { turns, way }        one whole turn on the spot, way 1 = to the left. Needs a gyro
//   'rest'    { pose }              nobody holds it: 'faceup', 'facedown' or 'leaning'
//   'pickup'  {}                    it lay down and somebody took it
//   'pocket'  {} / 'out' {}         a guess: upright and untouched for a second. Call body.touch() at a touch
// state(): { steps, tempo, air, height (m, under 0 in a squat), heading (degrees turned, left is plus), turns,
//   wobble (degrees a second), steady (0..1, for a balance game), rest (pose or null), pocket, up [x, y, z], gyro, ready }
//
// What it cannot know: a phone shaken in a steady beat gives steps, a phone thrown in the air gives a jump, an arm
// that goes down and up gives a squat, and a phone held upright looks like one in a pocket. No browser gives
// light or nearness, so ask for the pocket only right after you told people to use it.
// Without a gyro (state().gyro is false) it cannot tell an arm from a body: the same ping pong recordings gave 95
// false steps and 39 false squats instead of 5 and 0. Use only jump and rest there, and a button for the others.
// Fall back to: a tap (step, jump), hold and let go (squat), a swipe (turn), "screen up / screen down" (rest).
//
// PROVEN on real recordings: racket swings from Android phones hardly ever set it off: one false run of steps in 13
// minutes (the limits were set on most of those minutes). The pocket guess does fire there: a racket is held upright.
// NOT PROVEN: everything it is for. No real step, jump, squat, turn, table or pocket has been recorded yet; the
// numbers below come from physics and made-up signals. Not tested on iPhone, where the signs are turned by themselves.
(function () {
  'use strict';

  var G = 9.81, DEG = Math.PI / 180;
  var GAP_S = 0.25;                                       // after a longer hole in the readings nothing is carried on
  var STEP_LEAST = 1, STEP_GAP = [240, 1000], RUN = 4, STEP_TURN = 100;    // m/s2; ms between two feet; this many alike before it counts
  var AIR_UNDER = 5, AIR_MS = 150, AIR_MOST = 1000, AIR_TURN = 250;
  var PUSH = 12.5, PUSH_MS = 100;                         // legs push until the feet leave; an arm that drops slows down first
  var SQUAT_LEAST = 0.12, SQUAT_MS = [400, 4500], SQUAT_TURN = 90;
  var TURN_AT = 330, TURN_REST = 25, TURN_MS = 800;       // nobody stops at exactly 360 degrees; only a racket goes round faster
  var LIE_MS = 600, LIE_SHAKE = 0.08, LIE_SPIN = 1.2;     // the owner's phone, held still in the hand, shook 0.25
  var POCKET_MS = 1000;

  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function size(a) { return Math.sqrt(dot(a, a)); }
  function unit(a) { var s = size(a) || 1; return [a[0] / s, a[1] / s, a[2] / s]; }
  /** Which way is up, seen from the phone (x right, y top edge, z out of the screen), from the browser's angles. */
  function upOf(e) {
    var b = (e.beta || 0) * DEG, c = (e.gamma || 0) * DEG;
    return [-Math.cos(b) * Math.sin(c), Math.sin(b), Math.cos(b) * Math.cos(c)];
  }
  function mean(list) { return list.length ? list.reduce(function (a, b) { return a + b; }, 0) / list.length : 0; }
  function spread(list) { var m = mean(list); return Math.sqrt(mean(list.map(function (v) { return (v - m) * (v - m); }))); }
  /** How high a jump was, from its time in the air: half the time up, half down. */
  function heightOf(airMs) { var s = airMs / 1000; return G * s * s / 8; }
  function poseOf(up) { return up[2] > 0.94 ? 'faceup' : up[2] < -0.94 ? 'facedown' : 'leaning'; }   // within 20 degrees

  function make(opts) {
    var on = (opts && opts.on) || function () {};
    var s, sign = 1, pull = 0, touched = -1e9;

    function reset() {
      s = {
        last: null, up: null, upAt: -1e9, g: G, near: [], gyro: false, spin: 0,
        soft: 0, peak: 0, peakAt: 0, low: true, stepAt: 0, gap: 0, run: 0, usual: 0, steps: 0, tempo: 0,
        under: null, air: null, whirl: 0, landed: -1e9,
        speed: 0, z: 0, squat: null,
        heading: 0, turn: 0, turnAt: 0, turns: 0, slow: null,
        rest: null, restUp: null, moved: null, upright: null, pocket: false,
      };
    }
    reset();
    function tell(what, t, from, info) { on(what, Object.assign({ t: t, from: from }, info)); }

    /** Up comes from the phone's own angles; the gyro carries it on between two of them. Without angles a calm pull
     *  of the earth sets it right. On the recorded swings that alone was off by 10 degrees (S23) and 50 (a cheaper phone). */
    function findUp(a, w, dt, t) {
      if (!s.up) { s.up = unit(a); return; }
      if (w) { var c = cross(s.up, w); s.up = [s.up[0] + c[0] * dt, s.up[1] + c[1] * dt, s.up[2] + c[2] * dt]; }
      if (t - s.upAt < 300) { s.up = unit(s.up); return; }
      var trust = Math.max(0, 1 - Math.abs(size(a) - s.g) / 3) * Math.min(1, dt / (w ? 0.5 : 0.2)), to = unit(a);
      s.up = unit([0, 1, 2].map(function (i) { return s.up[i] + (to[i] - s.up[i]) * trust; }));
    }

    function steps(v, t, dt) {
      s.soft += (v - s.soft) * Math.min(1, dt / 0.04);
      if (s.stepAt && t - s.stepAt > STEP_GAP[1] * 1.3) { s.run = 0; s.tempo = 0; s.usual = 0; s.stepAt = 0; }
      if (s.soft < 0) { s.low = true; }
      if (s.low && s.soft > Math.max(STEP_LEAST, s.usual * 0.4) && s.soft > s.peak) { s.peak = s.soft; s.peakAt = t; }
      if (!s.peak || s.soft > s.peak * 0.75) return;
      var gap = s.peakAt - s.stepAt, peak = s.peak;
      s.peak = 0;
      if (gap < STEP_GAP[0]) return;
      s.low = false;
      var alike = s.gap && gap / s.gap > 0.6 && gap / s.gap < 1.7;
      // Feet come in a beat and shake the phone up and down without turning it much: one swing is no step.
      s.run = s.stepAt && gap <= STEP_GAP[1] && s.spin < STEP_TURN && peak < 25 ? (alike || s.run < 2 || s.run > RUN ? s.run + 1 : 2) : 1;   // once walking, one odd step is a step too
      s.gap = s.run > 1 ? gap : 0;
      s.usual = s.usual ? s.usual * 0.7 + peak * 0.3 : peak;
      s.stepAt = s.peakAt;
      if (s.run < RUN) return;
      var add = s.run === RUN ? RUN : 1;
      s.steps += add;
      if (add > 1) s.run += 1;
      s.tempo = s.tempo ? s.tempo * 0.7 + 60000 / gap * 0.3 : 60000 / gap;
      tell('step', t, s.peakAt, { steps: s.steps, add: add, tempo: Math.round(s.tempo) });
    }

    /** In the air everything is weightless: the sensor reads next to nothing until the feet are back. */
    function jumps(pullNow, before, t, was) {
      if (pullNow < AIR_UNDER) {
        if (!s.under) {
          var push = s.near.reduce(function (m, n) { return t - n.t < PUSH_MS ? Math.max(m, n.a) : m; }, 0);
          s.under = { from: was + (t - was) * Math.max(0, Math.min(1, (before - AIR_UNDER) / (before - pullNow || 1))), pushed: push > PUSH };
          s.whirl = 0;
        }
        s.whirl = Math.max(s.whirl, s.spin);
        if (!s.air && s.under.pushed && s.whirl < AIR_TURN && t - s.under.from >= AIR_MS) {
          s.air = s.under; s.run = 0; s.squat = null;
          tell('jump', t, s.air.from, {});
        }
        return;
      }
      if (s.air) {
        var end = was + (t - was) * Math.max(0, Math.min(1, (AIR_UNDER - before) / (pullNow - before || 1))), air = end - s.air.from;
        if (air < AIR_MOST) tell('land', t, end, { air: Math.round(air), height: Math.round(heightOf(air) * 100) / 100 });
        s.landed = t; s.run = 0; s.stepAt = 0;
      }
      s.under = s.air = null;
    }

    /** When the knees really began to bend: the fall is followed back from its fastest moment to where it was still slow.
     *  Drift alone sinks slowly, so it can open a squat a second before anybody moves. */
    function bendOf(path) {
      var i = path.reduce(function (best, p, k) { return p.v < path[best].v ? k : best; }, 0), slow = path[i].v * 0.35;
      while (i > 0 && path[i].v < slow) i -= 1;
      return path[i].t;
    }

    /** The height of the phone, from its push up and down. It drifts, so it leaks back to nought and starts again when calm. */
    function squats(v, t, dt, calm) {
      if (s.air || t - s.landed < 700 || s.spin > SQUAT_TURN) { s.speed = s.z = 0; s.squat = null; return; }
      s.speed = calm > 300 ? 0 : (s.speed + v * dt) * (1 - dt / 3);
      s.z = (s.z + s.speed * dt) * (1 - dt / 4);
      if (calm > 1200) { s.z = 0; s.squat = null; }
      if (!s.squat && s.z < -SQUAT_LEAST / 3 && s.speed < 0) s.squat = { from: t, depth: 0, path: [] };
      if (!s.squat) return;
      s.squat.path.push({ t: t, v: s.speed });
      if (s.squat.depth < SQUAT_LEAST && s.speed > -0.1) s.squat.from = t;      // only drifting yet: it begins when it really goes down
      s.squat.depth = Math.max(s.squat.depth, -s.z);
      var ms = t - s.squat.from, up = s.z > -0.4 * s.squat.depth;
      if (ms > SQUAT_MS[1]) { s.squat = null; s.z = s.speed = 0; return; }
      if (!up || s.speed > 0.25 || s.under) return;         // still down, on the way up, or just off the floor: that may become a jump
      if (s.squat.depth >= SQUAT_LEAST && ms >= SQUAT_MS[0]) {
        var from = bendOf(s.squat.path);
        tell('squat', t, from, { depth: Math.round(s.squat.depth * 100) / 100, ms: Math.round(t - from) });
        s.z = s.speed = 0;
      }
      s.squat = null;
    }

    function spins(w, t, dt) {
      var yaw = dot(w, s.up) / DEG;
      s.heading += yaw * dt;
      if (Math.abs(yaw) < TURN_REST) { s.slow = s.slow || t; if (t - s.slow > 600) { s.turn = 0; s.turnAt = t; } } else s.slow = null;
      if (s.turn * yaw < 0 && Math.abs(yaw) > 60) { s.turn = 0; s.turnAt = t; }           // a swing goes back again
      s.turn += yaw * dt;
      if (Math.abs(s.turn) < TURN_AT) return;
      if (t - s.turnAt < TURN_MS) { s.turn = 0; s.turnAt = t; return; }
      s.turnAt = t;
      s.turns += 1;
      tell('turn', t, t, { turns: s.turns, way: s.turn > 0 ? 1 : -1 });
      s.turn -= 360 * Math.sign(s.turn);
    }

    /** No hand is as still as a table. Picked up is a tilt or a movement that goes on, not a knock on the table. */
    function rests(t) {
      if (s.rest) {
        var tilt = Math.acos(Math.max(-1, Math.min(1, dot(s.up, s.restUp)))) / DEG;
        if (s.spin > 8) s.moved = s.moved || t; else s.moved = null;
        if (tilt > 8 || (s.moved && t - s.moved > 120)) { s.rest = null; tell('pickup', t, s.moved || t, {}); s.moved = null; }
        return;
      }
      var some = s.near.filter(function (n) { return t - n.t <= LIE_MS; });
      if (some.length < 5 || t - s.near[0].t < LIE_MS) return;
      if (spread(some.map(function (n) { return n.a; })) > LIE_SHAKE || mean(some.map(function (n) { return n.w; })) > LIE_SPIN) return;
      if (Math.abs(mean(some.map(function (n) { return n.a; })) - G) > 0.8) return;
      s.rest = poseOf(s.up); s.restUp = s.up.slice();
      tell('rest', t, some[0].t, { pose: s.rest });
    }

    function pockets(t) {
      var like = Math.abs(s.up[1]) > 0.75 && Math.abs(s.up[2]) < 0.55 && !s.rest && t - touched > POCKET_MS;
      if (!like) { s.upright = null; if (s.pocket) { s.pocket = false; tell('out', t, t, {}); } return; }
      s.upright = s.upright || t;
      if (!s.pocket && t - s.upright >= POCKET_MS) { s.pocket = true; tell('pocket', t, s.upright, {}); }
    }

    var body = {
      /** A devicemotion event, or anything with the same fields. False when it holds nothing to use. */
      move: function (e) {
        var p = e.accelerationIncludingGravity, r = e.rotationRate, t = e.timeStamp;
        if (!p || p.x == null || !isFinite(t)) return false;
        var a = [p.x * sign, p.y * sign, p.z * sign], w = r && r.alpha != null ? [r.alpha * DEG, r.beta * DEG, r.gamma * DEG] : null;
        var was = s.last, now = size(a), turn = w ? size(w) / DEG : 0;
        if (was && t <= was.t) return true;                                      // the same reading again
        if (was && t - was.t > GAP_S * 1000) { var keep = s; reset(); ['steps', 'turns', 'heading', 'g'].forEach(function (k) { s[k] = keep[k]; }); was = null; }
        var dt = was ? (t - was.t) / 1000 : 0;
        s.gyro = !!w;
        s.last = { t: t, a: now, raw: [p.x, p.y, p.z] };
        s.spin += (turn - s.spin) * Math.min(1, dt / 0.1);
        findUp(a, w, dt, t);
        s.near.push({ t: t, a: now, w: turn });
        while (t - s.near[0].t > 1000) s.near.shift();
        if (!was) return true;
        s.calmFrom = Math.abs(now - s.g) < 0.5 && turn < 30 ? s.calmFrom || t : null;
        var calm = s.calmFrom ? t - s.calmFrom : 0;
        if (calm > 300) s.g += (Math.max(9.3, Math.min(10.3, now)) - s.g) * Math.min(1, dt);   // no sensor says exactly 9.81
        var v = dot(a, s.up) - s.g;
        jumps(now, was.a, t, was.t);
        steps(v, t, dt);
        squats(v, t, dt, calm);
        if (w) spins(w, t, dt);
        rests(t);
        pockets(t);
        return true;
      },
      /** A deviceorientation event: which way is up, and whether this phone (an iPhone) gives the pull the other way round. */
      orient: function (e) {
        if (e.beta == null || !s.last) return;
        pull = pull * 0.95 + dot(s.last.raw, upOf(e)) * 0.05;
        if (Math.abs(pull) > 3 && Math.sign(pull) !== sign) { sign = -sign; reset(); }
        s.up = upOf(e); s.upAt = s.last ? s.last.t : e.timeStamp;
      },
      touch: function (t) { touched = t == null && s.last ? s.last.t : t; },
      state: function () {
        var wobble = Math.sqrt(mean(s.near.map(function (n) { return n.w * n.w; })));
        return {
          steps: s.steps, tempo: Math.round(s.tempo), air: !!s.air, height: Math.round(s.z * 100) / 100, heading: Math.round(s.heading), turns: s.turns,
          wobble: Math.round(wobble * 10) / 10, steady: Math.round(100 / (1 + wobble * wobble / 400)) / 100,      // 20 degrees a second is half steady: a guess
          rest: s.rest, pocket: s.pocket, up: s.up, gyro: s.gyro, ready: !!s.up,
        };
      },
      reset: reset,
      listen: function () {
        body.stop();
        window.addEventListener('devicemotion', body.move); window.addEventListener('deviceorientation', body.orient); window.addEventListener('pointerdown', pressed);
      },
      stop: function () {
        window.removeEventListener('devicemotion', body.move); window.removeEventListener('deviceorientation', body.orient); window.removeEventListener('pointerdown', pressed);
      },
    };
    function pressed(e) { body.touch(e.timeStamp); }
    return body;
  }

  make.parts = { upOf: upOf, heightOf: heightOf, poseOf: poseOf, spread: spread };
  if (typeof SH !== 'undefined' && SH.sense) SH.sense.add('body', make);
  if (typeof module !== 'undefined' && module.exports) module.exports = make;
})();
