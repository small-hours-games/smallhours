// SH.sense.gesture: what a hand does with the phone. Swing, throw, flick, shake, and taps on its back.
//
//   await SH.sense.load('gesture');
//   var hand = SH.sense.gesture({
//     want: ['swing', 'shake'],            // only what the game uses: fewer mix-ups, and flicks and taps come sooner
//     onGesture: function (g) {},          // once for each gesture
//     onShake: function (s) {},            // optional, while it is being shaken: { count, tempo }
//     least: 1,                            // optional: 0.7 also takes softer swings and flicks, 1.3 only harder ones
//     eager: false });                     // optional: true tells soft swings at once too, but guesses: see `instead`
//   hand.stop();
//   The page must have motion access already (SH.motionAccess). hand.feed(e) takes events from a game's own listener
//   instead, when it is made with listen: false; give the angle to hand.angle(e) and touches to hand.touched(e.timeStamp).
//
//   g = { type,       'swing' | 'throw' | 'flick' | 'shake' | 'tap' | 'double' (two taps)
//         t, at       ms on the sensor's clock (event.timeStamp): when it happened, and when it was sure
//         strength    0..1
//         dir         swing, flick: 'left' 'right' 'up' 'down', as the player sees it (a swing has none before the phone
//                     has felt which way is up). throw: 'over' (overarm) or 'under' (underarm)
//         speed       degrees a second at the fastest (swing, throw, flick)
//         count, tempo   shake: there and back is one; how many a second }
//
// A hard swing is told about 50 ms after its fastest moment. A soft one waits 0.4 s more, because the arm going back
// before a hard swing looks exactly the same. A flick waits 0.2 to 0.5 s, unless only flicks and taps are wanted.
// A tap waits 0.4 s for a second one if 'double' is wanted, else 0.1 s. A shake is told when it ends; onShake counts it live.
// With eager: true a soft swing does not wait. The arm going back is then told first, mostly the wrong way round, and the
// real swing follows with instead: true, which means: forget the one before. Only for a game that can take a swing back.
//
// Left and right of a flick: turning the phone around the vertical, or tipping its top edge sideways, means the same at
// every tilt. A twist around its long side follows the glass while the phone leans back to be read. Held steeper than
// 60 degrees that same twist IS a turn around the vertical, so there it goes the other way: ask for "turn it to the left".
//
// A shake must be firm (pushes over about 14 m/s2). A walk is meant to stay under that; jogging with the phone in the
// hand may not, so do not listen for shakes while people run.
//
// Always ask for a throw with "hold on to the phone". A throw is a swing around the phone's short side in an upright
// plane, so a racket held on edge can look like one: do not want 'swing' and 'throw' in the same moment of a game.
// A firm knock on the table the phone lies on is a tap too. A finger on the glass is not: the kit hears the touch.
// The simpler control to fall back to: a swipe on the glass for swing, throw and flick, a button for taps and shakes.
//
// PROVEN with recordings of real Android phones (sense-gesture.test.js), which also set the numbers below, so a new
//   phone still has to confirm them: 224 of 230 racket strokes found as a swing, 10 swings too many; 114 of 116 plain
//   forehands and backhands to the right side; no stroke taken for a shake, one for a tap; nothing while held still.
//   In the 10 tennis swings, with up worked out from the angle, forehands go left and backhands right, but a hard forehand
//   and a lob look like throws.
//   Not perfect: 13 of the strokes also gave a flick, and in 12 slow moves there were 3 flicks and a swing.
// NOT PROVEN: throw, flick, shake and taps have only met made-up signals. At 60 readings a second a tap lasts one
//   reading or falls between two, so taps are the least sure. Up and down of a swing are weak. Not tested on iPhone.
(function () {
  'use strict';

  var RAD = Math.PI / 180, G = 9.81;
  var ALL = ['swing', 'throw', 'flick', 'shake', 'tap', 'double'];
  var TURNING = 120;                                        // degrees a second: a turn begins and ends here
  var SWING = { speed: 650, angle: 90, push: 25, full: 1900, rest: 500, back: 900, sure: 1050, hard: 70, hold: 430, longest: 650 };
  var FLICK = { speed: 280, least: 12, most: 85, ms: 280, calm: 180, hold: 220, quiet: 100, longest: 500, full: 1000 };
  var SHAKE = { push: 8, start: 14, soonest: 50, latest: 420, halves: 6, even: 0.4, full: 50 };
  var TAP = { push: 2.5, calm: 1.1, turning: 100, before: 150, wide: 55, after: 100, touch: 160, two: 400, full: 15 };

  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function size(a) { return Math.sqrt(dot(a, a)); }
  function add(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function unit(a) { var n = size(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; }
  function middle(list) { return list.slice().sort(function (x, y) { return x - y; })[Math.floor(list.length / 2)]; }
  function part(v, from, to) { return Math.max(0, Math.min(1, (v - from) / (to - from))); }

  /** The detector without a page. move(ms, acceleration or null, the same with gravity or null, turning speed or null). */
  function detector(opts) {
    var o = opts || {}, want = {}, least = o.least || 1, tell = o.onGesture || function () {};
    (o.want || ALL).forEach(function (k) { want[k] = true; });
    var now = null, up = null, sign = 1;                    // sign -1: an iPhone gives accelerations the other way round
    var turn = null, busy = -1e4, swung = null, soft = null, flick = null, halves = [], half = null, shaking = false;
    var past = [], spike = null, tapped = null, touch = -1e4;

    function report(type, t, strength, more) {
      var g = { type: type, t: t, at: now, strength: Math.round(strength * 100) / 100 };
      for (var k in more) g[k] = more[k];
      tell(g);
    }

    /** Which way is up, in the phone's own axes: carried along by the gyro, corrected while the hand is calm. */
    function keepUp(g, w, dt) {
      if (!up) { if (g && size(g) > 5) up = unit(g); return; }
      if (w) up = unit(add(up, cross(w, up), -RAD * dt));
      if (g && Math.abs(size(g) - G) < 1.5) up = unit(add(up, add(unit(g), up, -1), w ? 0.1 : 0.3));
    }

    // ---- Turns: one movement of the wrist or arm in one direction. A swing or a flick is one of them ----
    function turns(t, a, w, dt) {
      var s = size(w);
      if (turn && (s < TURNING || dot(w, turn.sum) < 0.2 * s * size(turn.sum))) { endTurn(); busy = t; }
      if (s < TURNING) return;
      if (!turn) turn = { from: t, calm: t - busy, sum: [0, 0, 0], round: 0, rise: 0, speed: 0, t: t, push: 0, told: false, up: up };
      turn.sum = add(turn.sum, w, Math.max(dt, 0.001));
      if (up) { turn.round += dot(w, up) * dt; turn.rise += dot(cross(w, [0, 1, 0]), up) * dt; }   // around upright; the top edge going up
      turn.push = Math.max(turn.push, size(a));
      if (s > turn.speed) { turn.speed = s; turn.t = t; }
      busy = t;
      // Something faster follows: that was only the run-up. The same way again: it is being shaken.
      if (flick && turn.from >= flick.end && turn.speed > (dot(turn.sum, flick.sum) > 0 ? 0.6 : 1.6) * flick.speed) flick = null;
      if (!turn.told && s < 0.85 * turn.speed) swing(turn);
      if (!turn.told && s < 0.5 * turn.speed) flicked(turn, t);
    }
    function endTurn() { if (!turn.told) { swing(turn); if (!turn.told) flicked(turn, now); } turn = null; }

    function swing(k) {
      var angle = size(k.sum);
      if (!(want.swing || want.throw) || shaking || k.speed < SWING.speed * least || angle < SWING.angle || k.push < SWING.push * least) return;
      k.told = true; flick = null; halves = [];
      if (soft && k.speed > 1.1 * soft.speed) soft = null;            // that was the arm going back first
      // The arm coming back is no second swing, unless it is the harder one.
      var last = soft || swung;
      k.instead = !!last && last.hasty && k.t - last.t < SWING.back && k.speed > 1.1 * last.speed;   // eager told the run-up
      if (last && !k.instead && (k.t - last.t < SWING.rest || (k.t - last.t < SWING.back && k.speed < 0.8 * last.speed))) return;
      if (soft) letSoftGo(now, true);
      var sure = k.speed >= SWING.sure && k.push >= SWING.hard;
      k.hasty = !!o.eager && !sure;
      if (sure || k.hasty) swingDone(k); else soft = k;
    }
    /** A soft swing and the run-up of a hard one look the same, so a soft one waits: does a harder one follow? */
    function letSoftGo(t, always) {
      if (!soft) return;
      var coming = turn && turn !== soft && !turn.told && turn.speed > 0.35 * soft.speed && t - soft.t < SWING.longest;
      if (!always && (t - soft.t < SWING.hold || coming)) return;
      var k = soft;
      soft = null;
      swingDone(k);
    }
    function swingDone(k) {
      swung = k;
      var angle = size(k.sum), side = k.round / angle, rise = k.rise / angle, short = k.sum[0] / angle;
      var facts = { speed: Math.round(k.speed) }, strength = part(k.speed, SWING.speed * 0.7, SWING.full);
      if (k.instead) facts.instead = true;
      if (want.throw && up && Math.abs(short) > 0.8 && Math.abs(side) < 0.35) { facts.dir = short > 0 ? 'under' : 'over'; report('throw', k.t, strength, facts); return; }
      if (!want.swing) return;
      if (up) facts.dir = Math.abs(rise) > 1.5 * Math.abs(side) ? (rise > 0 ? 'up' : 'down') : side > 0 ? 'left' : 'right';
      report('swing', k.t, strength, facts);
    }

    function flicked(k, t) {
      var angle = size(k.sum);
      if (!want.flick || shaking || flick || k.speed < FLICK.speed * least || angle < FLICK.least || angle > FLICK.most || t - k.from > FLICK.ms || k.calm < FLICK.calm) return;
      var last = soft || swung;
      if (last && k.from - last.t < SWING.back) return;
      k.told = true;
      flick = { t: k.t, end: t, sum: k.sum, speed: k.speed, dir: flickWay(k.sum, k.up) };
    }
    /**
     * Up and down is a turn around the short side. Left or right lies halfway between the turns that must agree at this
     * tilt (0 flat, 90 upright): top edge sideways, around the vertical, and, while it leans back, around the long side.
     */
    function flickWay(sum, up) {
      if (Math.abs(sum[0]) > Math.hypot(sum[1], sum[2])) return sum[0] > 0 ? 'up' : 'down';
      var known = up && Math.hypot(up[1], up[2]) > 0.5;     // not lying on its edge
      var tilt = known ? Math.max(0, Math.min(90, Math.atan2(up[1], up[2]) / RAD)) : 0;
      var half = (tilt < 60 ? (90 + tilt) / 2 : 90 + tilt / 2) * RAD;
      return sum[1] * Math.cos(half) - sum[2] * Math.sin(half) > 0 ? 'right' : 'left';
    }
    /** A flick waits a moment, because a swing's run-up and the first half of a shake begin the same way. */
    function letFlickGo(t) {
      if (!flick) return;
      var waited = t - flick.end, moving = t - busy < FLICK.quiet && waited < FLICK.longest;
      if ((want.swing || want.throw || want.shake) && (waited < FLICK.hold || moving)) return;
      var f = flick;
      flick = null;
      if (!shaking && halves.length < 4) report('flick', f.t, part(f.speed, FLICK.speed * 0.7, FLICK.full), { dir: f.dir, speed: Math.round(f.speed) });
    }

    // ---- Shake: pushes that keep changing to the opposite way, evenly ----
    function shake(t, a) {
      var s = size(a);
      if (half && t - half.t > SHAKE.latest) endShake();
      if (s < SHAKE.push) return;
      if (half && dot(a, half.a) > -0.4 * s * half.s) { if (s > half.s && dot(a, half.a) > 0) half.a = a, half.s = s; return; }
      if (half && t - half.t < SHAKE.soonest) return;
      half = { t: t, a: a, s: s };
      halves.push(half);
      if (halves.length < SHAKE.halves) return;
      var last = halves.slice(-SHAKE.halves, -1).map(function (h) { return h.s; });
      var firm = middle(last) >= SHAKE.start && Math.min.apply(null, last) >= SHAKE.even * Math.max.apply(null, last);
      if (!shaking && firm) { shaking = true; flick = null; soft = null; }
      if (shaking && o.onShake) o.onShake(shakeFacts());
    }
    function shakeFacts() {
      var time = halves[halves.length - 1].t - halves[0].t;
      return { count: Math.round(halves.length / 2), tempo: Math.round((halves.length - 1) / 2 / time * 10000) / 10 };
    }
    function endShake() {
      if (shaking) {
        var hard = middle(halves.map(function (h) { return h.s; }));
        report('shake', halves[0].t, part(hard, SHAKE.push, SHAKE.full), shakeFacts());
      }
      shaking = false; halves = []; half = null;
    }

    // ---- Taps: a push of one to three readings with calm on both sides, and hardly any turning ----
    function taps(t, a, w) {
      var s = size(a), turning = w ? size(w) : 0;
      if (spike) {
        if (t - spike.t <= TAP.wide) { spike.s = Math.max(spike.s, s); spike.turning = Math.max(spike.turning, turning); }
        else { spike.after.push(s); spike.turning = Math.max(spike.turning, turning); }
        if (t - spike.t >= TAP.after) { judge(spike); past = []; spike = null; }
      } else {
        while (past.length && t - past[0].t > TAP.before) past.shift();
        var calm = past.length >= 4 && past.every(function (p) { return p.s < TAP.calm * 1.6 && p.w < TAP.turning; });
        if (calm && s >= TAP.push && s > 3 * mean(past) && turning < TAP.turning) spike = { t: t, s: s, turning: turning, after: [] };
        else past.push({ t: t, s: s, w: turning });
      }
      if (tapped && t - tapped.t > TAP.two && !spike) { report('tap', tapped.t, part(tapped.s, 0, TAP.full)); tapped = null; }
    }
    function mean(list) { return list.reduce(function (n, p) { return n + p.s; }, 0) / list.length; }
    function judge(k) {
      if (k.turning > TAP.turning || shaking || Math.abs(k.t - touch) < TAP.touch || !k.after.length || Math.max.apply(null, k.after) > Math.max(TAP.calm, 0.35 * k.s)) return;
      if (!want.double) { report('tap', k.t, part(k.s, 0, TAP.full)); return; }
      if (tapped && k.t - tapped.t <= TAP.two) { report('double', tapped.t, part(Math.max(k.s, tapped.s), 0, TAP.full)); tapped = null; return; }
      if (tapped && want.tap) report('tap', tapped.t, part(tapped.s, 0, TAP.full));
      tapped = k;
    }

    return {
      move: function (t, a, g, w) {
        if (now !== null && t <= now) return;                // two readings with one time: the first will do
        var dt = now === null ? 0 : Math.min(0.1, (t - now) / 1000);
        now = t;
        if (g) g = add([0, 0, 0], g, sign);
        keepUp(g, w, dt);
        a = a ? add([0, 0, 0], a, sign) : g && up ? add(g, up, -G) : [0, 0, 0];
        if (want.shake || want.flick) shake(t, a);
        if (w) turns(t, a, w, dt);
        if (want.tap || want.double) taps(t, a, w);
        letSoftGo(t);
        letFlickGo(t);
      },
      /** The angle (deviceorientation) tells whether this phone gives accelerations the other way round. */
      angle: function (beta, gamma, g) {
        if (!g || Math.abs(size(g) - G) > 1) return;
        var b = beta * RAD, c = gamma * RAD, upright = [-Math.cos(b) * Math.sin(c), Math.sin(b), Math.cos(b) * Math.cos(c)];
        var is = dot(upright, unit(g));
        if (Math.abs(is) > 0.8 && (is > 0 ? 1 : -1) !== sign) { sign = -sign; up = null; }
      },
      touched: function (t) { touch = t; },
    };
  }

  function three(v, a, b, c) { return v && v[a] != null && v[b] != null && v[c] != null ? [v[a], v[b], v[c]] : null; }

  function make(opts) {
    var d = detector(opts), gravity = null, listen = !opts || opts.listen !== false;
    var hand = {
      feed: function (e) {
        gravity = three(e.accelerationIncludingGravity, 'x', 'y', 'z');
        d.move(e.timeStamp, three(e.acceleration, 'x', 'y', 'z'), gravity, three(e.rotationRate, 'alpha', 'beta', 'gamma'));
      },
      angle: function (e) { if (e.beta != null && e.gamma != null) d.angle(e.beta, e.gamma, gravity); },
      touched: d.touched,
      stop: function () {
        window.removeEventListener('devicemotion', hand.feed);
        window.removeEventListener('deviceorientation', hand.angle);
        window.removeEventListener('pointerdown', down, true);
        window.removeEventListener('pointerup', down, true);
      },
    };
    function down(e) { d.touched(e.timeStamp); }
    if (listen) {
      window.addEventListener('devicemotion', hand.feed);
      window.addEventListener('deviceorientation', hand.angle);
      window.addEventListener('pointerdown', down, true);
      window.addEventListener('pointerup', down, true);
    }
    return hand;
  }
  make.detector = detector;

  if (typeof SH !== 'undefined' && SH.sense) SH.sense.add('gesture', make);
  if (typeof module !== 'undefined' && module.exports) module.exports = { make: make, detector: detector, ALL: ALL };
})();
