// Small Hours - Sense: the phone as a laser pointer. Its top edge points, a dot on the TV follows.
//
//   var p = SH.sense.pointer();                       // options below
//   p.start();                                        // listens to deviceorientation; or feed it yourself: p.orient(e)
//   p.mark(0.1, 0.1, tap.timeStamp);                  // the person pointed at this spot (0..1 from the top left) and tapped
//   p.mark(0.9, 0.9, tap.timeStamp);                  // false: the two taps make no sense, p.forget() and ask again
//   p.at()              { x, y, on, wallX, wallY }    // where the dot is now, 0..1; on: is it inside the picture?
//                                                     // wallX, wallY: the same without stopping at the edge, so < 0 or > 1 beside the TV
//   p.shot(tap.timeStamp)  the same, just before the finger came down, because a tap pushes the phone aside
//   p.known(x, y, tap.timeStamp)                      // that shot was meant for x, y: moves the middle a little
//   p.wide(), p.corrected()                           // for a report: the TV's width in degrees, what was corrected
//   p.stop();
//
// Calibration: one mark is enough to play (the middle is best; the TV is then taken to be 30 degrees wide). Two marks in
// opposite corners also measure how wide and high the TV is from this seat. More marks are averaged. All times are the
// events' own timeStamp, so that a busy page does no harm.
//
// Drift: the angle to the side has nothing to hold on to (up and down has gravity), so it slides away slowly.
//   - Still: what the sideways angle does while the phone is held still is taken for drift, at most HOLD degrees a second.
//   - Known targets: only worth something for shots made WITHOUT a dot, or so fast that nobody looked at it. With a dot
//     on the TV people put the dot on the target whatever the drift, so such a hit says nothing about it.
//   - Tried and left out: pulling the picture along for somebody who points past an edge, as an air mouse does. A phone
//     that rests a little beside the TV looks exactly the same, and two seconds of that ruined a good calibration.
//   What is left over, or drift while the phone moves all the time: p.forget() and one or two new marks.
// { fix: false } turns the first one off, { wide: 30 } is the width in degrees for one mark, { before: 80 } is how many ms
// before the tap a shot is taken; { raw: true } leaves out the steadying.
//
// Simpler control to fall back to: a finger on the phone as a touchpad. It needs no sensor, and a phone without
// deviceorientation never gives a reading here (p.at() is null).
//
// PROVEN on recordings of real phones (tests/frontend/fixtures, made for other games): left is left, the steadying halves
// the jerks of a nearly still hand and does not delay a swing, and none of 297 strokes is taken for drift (the picture
// moves at most 0.3% of its width). Nothing about aiming is proven yet.
// NOT PROVEN on real phones: how close people get, how steady it is in the hand, how fast the angle drifts. The Lab test
// "Laser pointer" measures these. Not tested on iPhone.
(function () {
  'use strict';

  var RAD = Math.PI / 180;
  var WIDE = 30;                        // degrees: a 55 inch TV from 2.5 m is 27, a 65 inch from 3 m as well
  var HIGH = 9 / 16;
  var CALM_HZ = 1, QUICK = 0.25;        // the steadying lets more through the faster the phone turns (Hz for each degree/s)
  var KEEP = 1200;                      // ms of readings kept
  var BEFORE = 80;                      // ms: a finger on its way down already moves the phone
  var STILL_MS = 1000, STILL = 0.5;     // held still: within this many degrees for this long
  var HOLD = 0.1;                       // degrees a second: more than a phone drifts, less than anybody aims
  var KNOWN = 0.35, KNOWN_FAR = 0.25;   // how much of a miss is believed; a bigger one was meant for something else

  function short(deg) { var a = ((deg % 360) + 360) % 360; return a > 180 ? a - 360 : a; }
  function within(v, low, high) { return Math.max(low, Math.min(high, v)); }

  /** Which way the top edge of the phone points: yaw to the left and pitch up, in degrees. Rolling it changes nothing. */
  function aim(e) {
    var a = (e.alpha || 0) * RAD, b = (e.beta || 0) * RAD;
    return { yaw: Math.atan2(Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b)) / RAD, pitch: Math.asin(within(Math.sin(b), -1, 1)) / RAD };
  }

  /** Where a ray meets a flat picture that is one unit away in the direction `mid`. */
  function onWall(yaw, pitch, mid) {
    var side = within(yaw - mid.yaw, -80, 80) * RAD;
    return { u: -Math.tan(side), v: -Math.tan(within(pitch - mid.pitch, -80, 80) * RAD) / Math.cos(side) };
  }

  /** The straight line through (from, to) pairs: { size, start }. Null when they are too close together to tell. */
  function line(from, to) {
    var n = from.length, a = 0, b = 0, up = 0, down = 0, i;
    for (i = 0; i < n; i++) { a += from[i] / n; b += to[i] / n; }
    for (i = 0; i < n; i++) { up += (from[i] - a) * (to[i] - b); down += (from[i] - a) * (from[i] - a); }
    return down ? { size: up / down, start: b - up / down * a } : null;
  }

  /**
   * From marks [{ x, y, yaw, pitch }] to the picture { mid, x: { size, start }, y: { size, start } }.
   * `ok` is false when the marks contradict each other; the width is then the guessed one.
   */
  function fit(marks, wide) {
    var n = marks.length, mid = { yaw: 0, pitch: 0 }, guess = 0.5 / Math.tan((wide || WIDE) / 2 * RAD);
    marks.forEach(function (m) { mid.yaw += m.yaw / n; mid.pitch += m.pitch / n; });
    var wall = marks.map(function (m) { return onWall(m.yaw, m.pitch, mid); });
    var ok = true;
    function axis(name, w, size) {
      var to = marks.map(function (m) { return m[name]; }), from = wall.map(function (p) { return p[w]; });
      var mean = function (l) { return l.reduce(function (a, b) { return a + b; }, 0) / n; };
      var far = Math.max.apply(null, to) - Math.min.apply(null, to) >= 0.4, l = far ? line(from, to) : null;
      // A TV between a third and three times the usual width; anything else is a tap by mistake.
      if (far && (!l || l.size < size / 3 || l.size > size * 3)) { ok = false; l = null; }
      return l || { size: size, start: mean(to) - size * mean(from) };
    }
    var x = axis('x', 'u', guess), y = axis('y', 'v', guess / HIGH);
    return { mid: mid, x: x, y: y, ok: ok };
  }

  /** Steady when still, quick when moving (the "one euro filter"). feed(value, seconds since the last one). */
  function steady() {
    var out = null, speed = 0, last = 0;
    function part(hz, dt) { return 1 - Math.exp(-2 * Math.PI * hz * dt); }
    return function (v, dt) {
      if (out === null || dt > 0.5) { out = last = v; speed = 0; return out; }
      if (dt <= 0) return out;
      speed += part(3, dt) * ((v - last) / dt - speed);
      last = v;
      out += part(CALM_HZ + QUICK * Math.abs(speed), dt) * (v - out);
      return out;
    };
  }

  function make(options) {
    var o = options || {}, before = o.before == null ? BEFORE : o.before;
    var marks = [], map = null, first = null, past = [], turned = 0, lastYaw = null, sideways = steady(), upright = steady(), listening = false;

    function place(r, by) {
      var m = by || map, w = onWall(r.yaw, r.pitch, m.mid);
      return { x: m.x.start + m.x.size * w.u, y: m.y.start + m.y.size * w.v };
    }
    function shown(p) { return { x: within(p.x, 0, 1), y: within(p.y, 0, 1), on: p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1, wallX: p.x, wallY: p.y }; }
    /** The last reading at or before a time. */
    function readingAt(t) {
      for (var i = past.length - 1; i > 0; i--) if (past[i].t <= t) return past[i];
      return past[0];
    }

    /** Held still, and yet the sideways angle moves: that is the sensor. */
    function holdStill(now, dt) {
      if (now.t - past[0].t < STILL_MS) return;
      var low = [1e9, 1e9], high = [-1e9, -1e9], i = past.length - 1;
      for (; past[i].t > now.t - STILL_MS; i--) [past[i].yaw, past[i].pitch].forEach(function (v, k) { low[k] = Math.min(low[k], v); high[k] = Math.max(high[k], v); });
      if (high[0] - low[0] > STILL || high[1] - low[1] > STILL) return;
      map.mid.yaw += within((now.yaw - past[i].yaw) / (now.t - past[i].t) * 1000, -HOLD, HOLD) * dt;
    }

    var p = {
      /** One deviceorientation event. Gives what at() gives. */
      orient: function (e, ms) {
        if (e.alpha == null || e.beta == null) return p.at();
        var t = ms == null ? e.timeStamp : ms, was = past[past.length - 1], a = aim(e);
        if (was && t <= was.t) return p.at();
        // Pointing nearly straight up or down there is no sideways angle; it is picked up again afterwards.
        if (Math.abs(a.pitch) < 78 || lastYaw === null) { turned += lastYaw === null ? a.yaw : short(a.yaw - lastYaw); lastYaw = a.yaw; }
        var gap = was ? (t - was.t) / 1000 : 0, dt = Math.min(0.1, gap);
        var now = { t: t, rawYaw: turned, rawPitch: a.pitch, yaw: o.raw ? turned : sideways(turned, gap), pitch: o.raw ? a.pitch : upright(a.pitch, gap) };
        past.push(now);
        while (past[0].t < t - KEEP) past.shift();
        if (map && was && o.fix !== false) holdStill(now, dt);
        return p.at();
      },
      /** The dot, or null before the first mark or reading. */
      at: function () { return map && past.length ? shown(place(past[past.length - 1])) : null; },
      shot: function (ms) { return map && past.length ? shown(place(readingAt(ms == null ? past[past.length - 1].t : ms - before))) : null; },
      /** Pointed at x, y at this time. Uses the mean of a moment, so that a trembling hand matters less. */
      mark: function (x, y, ms) {
        if (!past.length) return false;
        var t = ms == null ? past[past.length - 1].t : ms, list = past.filter(function (r) { return r.t <= t - before && r.t >= t - before - 200; });
        if (!list.length) list = [readingAt(t)];
        var m = { x: x, y: y, yaw: 0, pitch: 0 };
        list.forEach(function (r) { m.yaw += r.rawYaw / list.length; m.pitch += r.rawPitch / list.length; });
        marks.push(m);
        map = fit(marks, o.wide);
        first = fit(marks, o.wide);
        return map.ok;
      },
      forget: function () { marks = []; map = first = null; },
      known: function (x, y, ms) {
        if (!map || !past.length) return;
        var s = place(readingAt(ms == null ? past[past.length - 1].t : ms - before)), dx = x - s.x, dy = y - s.y;
        if (Math.hypot(dx, dy * HIGH) > KNOWN_FAR) return;
        map.x.start += KNOWN * dx; map.y.start += KNOWN * dy;
      },
      /** How wide the TV is from here, in degrees, as the marks say. */
      wide: function () { return map ? 2 * Math.atan(0.5 / map.x.size) / RAD : null; },
      /** How far all corrections together have moved the dot since the marks, as a share of the picture. Null before a mark. */
      corrected: function () {
        if (!map || !past.length) return null;
        var r = past[past.length - 1], a = place(r), b = place(r, first);
        return { x: a.x - b.x, y: a.y - b.y };
      },
      start: function () { if (!listening) { listening = true; window.addEventListener('deviceorientation', heard); } return p; },
      stop: function () { listening = false; if (typeof window !== 'undefined') window.removeEventListener('deviceorientation', heard); },
    };
    function heard(e) { p.orient(e); }
    return p;
  }

  if (typeof SH !== 'undefined' && SH.sense) SH.sense.add('pointer', make);
  if (typeof module !== 'undefined' && module.exports) module.exports = { make: make, aim: aim, fit: fit, steady: steady, onWall: onWall, short: short };
})();
