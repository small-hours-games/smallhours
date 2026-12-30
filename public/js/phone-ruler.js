// SH.phoneRuler: how good are this phone's motion sensors, measured from the phone itself. A list of
// models would never be complete, and browsers hide the model. No page and no picture, so it runs in Node.
//
//   const ruler = SH.phoneRuler();
//   deviceorientation: ruler.orient(e, seconds);   devicemotion: ruler.move(e, seconds);
//   ruler.result() -> null before there is anything to say, else
//     { angles, motions   readings a second
//       gyro, linear      are there turning speeds, and accelerations without gravity?
//       flipped           an iPhone gives every acceleration the other way round
//       trembles          degrees between two readings while it is held still, or null
//       agree             0..1: how well the two signals tell the same story. Under SURE the next two are null
//       behind, share     the angle comes this many ms after the gyro, and shows this share of its speed
//       fastest, topped   degrees a second around one axis, and did the gyro stop at its limit there?
//       verdict }         'good' | 'adjust' (a game must correct for it) | 'slow' (too few readings) | 'none'
//
// The idea: phones often smooth the angle, which makes a swing late and weak. The gyro is direct. So the
// difference between the two is what a game has to correct. It needs some real swings to compare.
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var SH = root.SH = root.SH || {};

  var RAD = Math.PI / 180;
  var KEEP_S = 40, GAP_S = 0.15;           // readings further apart than this do not belong together
  var LAG_FROM = -0.04, LAG_TO = 0.2, LAG_STEP = 0.004;
  var SPAN_S = 0.012, MOST = 4000;         // a busy page gets readings in bunches: over less time than this, or faster, is no speed
  var MOVING = 60, SWINGS_S = 0.4;         // degrees a second; and it takes this much movement to compare
  var SURE = 0.85;
  var STILL_G = 4;                         // degrees a second: held still
  var TOP_LEAST = 400, TOP_TIMES = 3;      // the same highest value this often in a row is a limit, not a swing
  var SLOW = 25, BEHIND = 25, SHARE = 0.9;

  function mul(a, b) {
    return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  }
  function about(i, deg) { var q = [0, 0, 0, Math.cos(deg * RAD / 2)]; q[i] = Math.sin(deg * RAD / 2); return q; }
  function poseOf(e) { return mul(mul(about(2, e.alpha || 0), about(0, e.beta || 0)), about(1, e.gamma || 0)); }
  /** How far it turned from pose a to b, in degrees around the phone's own axes: what its gyro feels. */
  function turned(a, b) {
    var s = mul([-a[0], -a[1], -a[2], a[3]], b), sin = Math.hypot(s[0], s[1], s[2]);
    var k = sin < 1e-9 ? 0 : (s[3] < 0 ? -1 : 1) * 2 * Math.atan2(sin, Math.abs(s[3])) / sin / RAD;
    return [s[0] * k, s[1] * k, s[2] * k];
  }
  var size = function (v) { return Math.hypot(v[0], v[1], v[2]); };
  function middle(list) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)] : null; }
  /** moved(i): did the phone move up to reading i? Some send little while they are held still. */
  function rateOf(times, moved) {
    var gaps = [], busy = [];
    for (var i = 1; i < times.length; i++) if (times[i] > times[i - 1]) { gaps.push(times[i] - times[i - 1]); if (moved && moved(i)) busy.push(times[i] - times[i - 1]); }
    if (busy.length > 10) gaps = busy;
    // The mean and not the median: readings that come two at a time are not twice as many.
    var kept = gaps.filter(function (g) { return g < 1; }), sum = kept.reduce(function (a, b) { return a + b; }, 0);
    return sum ? kept.length / sum : 0;
  }

  /** The turning speed the gyro gave at a time, between its two nearest readings. from is where to start looking. */
  function gyroAt(list, t, from) {
    var i = from.i;
    while (i > 0 && list[i].t > t) i--;
    while (i + 1 < list.length && list[i + 1].t <= t) i++;
    from.i = i;
    var a = list[i], b = list[i + 1];
    if (!a || !b || a.t > t || b.t - a.t > GAP_S) return null;
    var k = (t - a.t) / (b.t - a.t || 1);
    return [0, 1, 2].map(function (j) { return a.w[j] + (b.w[j] - a.w[j]) * k; });
  }

  /** How late the angle is and which share of the speed it shows: the delay at which both look most alike. */
  function compare(poses, spins) {
    var turns = [], best = null, moving = 0;
    var a = poses[0];
    poses.forEach(function (b) {
      var dt = b.t - a.t, was = a;
      if (dt >= 0 && dt < SPAN_S) return;
      a = b;
      if (dt < 0 || dt > GAP_S) return;
      var w = turned(was.q, b.q).map(function (v) { return v / dt; });
      if (size(w) > MOST) return;
      turns.push({ t: (b.t + was.t) / 2, dt: dt, w: w });
      if (size(w) > MOVING) moving += dt;
    });
    if (moving < SWINGS_S || spins.length < 10) return null;
    for (var lag = LAG_FROM; lag <= LAG_TO; lag += LAG_STEP) {
      var both = 0, mine = 0, gyro = 0, from = { i: 0 };
      turns.forEach(function (p) {
        var g = gyroAt(spins, p.t - lag, from);
        if (!g) return;
        for (var j = 0; j < 3; j++) { both += p.w[j] * g[j] * p.dt; mine += p.w[j] * p.w[j] * p.dt; gyro += g[j] * g[j] * p.dt; }
      });
      var agree = mine && gyro ? both / Math.sqrt(mine * gyro) : 0;
      if (gyro && (!best || agree > best.agree)) best = { agree: agree, lag: lag, share: both / gyro };
    }
    return best;
  }

  SH.phoneRuler = function () {
    var poses = [], spins = [], motionTimes = [], linear = false, pull = 0, calm = [], lastSpin = 0;

    function trim(list) { while (list.length > 2 && list[list.length - 1].t - list[0].t > KEEP_S) list.shift(); }

    return {
      orient: function (e, now) {
        if (e.beta == null && e.gamma == null) return;
        var q = poseOf(e), before = poses[poses.length - 1];
        // Only while a gyro says so: a phone that is turned slowly does not tremble.
        if (before && now - before.t < GAP_S && spins.length && now - spins[spins.length - 1].t < GAP_S && lastSpin < STILL_G) calm.push(size(turned(before.q, q)));
        poses.push({ t: now, q: q });
        trim(poses);
      },
      move: function (e, now) {
        var a = e.accelerationIncludingGravity, own = e.acceleration, g = e.rotationRate;
        if ((!a || a.x == null) && (!own || own.x == null) && (!g || g.alpha == null)) return;
        motionTimes.push(now);
        if (own && own.x != null && (own.x || own.y || own.z)) linear = true;
        // At rest the readings must point up, away from the floor. Up as the phone sees it is in its angle.
        var p = poses[poses.length - 1];
        if (a && a.x != null && p) {
          var up = mul(mul([-p.q[0], -p.q[1], -p.q[2], p.q[3]], [0, 0, 1, 0]), p.q);
          pull = pull * 0.98 + (a.x * up[0] + a.y * up[1] + a.z * up[2]) * 0.02;
        }
        if (!g || g.alpha == null || !(g.alpha || g.beta || g.gamma)) return;
        var w = [g.alpha || 0, g.beta || 0, g.gamma || 0];   // around x, y and z: other names than in the angles
        lastSpin = size(w);
        spins.push({ t: now, w: w });
        trim(spins);
      },
      result: function () {
        if (!poses.length && !motionTimes.length) return null;
        var angles = rateOf(poses.map(function (p) { return p.t; }), function (i) { return size(turned(poses[i - 1].q, poses[i].q)) > MOVING * (poses[i].t - poses[i - 1].t); }), motions = rateOf(motionTimes);
        var both = compare(poses, spins), sure = both && both.agree >= SURE, fastest = 0, topped = false;
        for (var j = 0; j < 3; j++) {
          var top = spins.reduce(function (m, s) { return Math.max(m, Math.abs(s.w[j])); }, 0), run = 0, longest = 0;
          spins.forEach(function (s) { run = top && Math.abs(s.w[j]) >= top * 0.998 ? run + 1 : 0; longest = Math.max(longest, run); });
          if (top > TOP_LEAST && longest >= TOP_TIMES) topped = true;
          fastest = Math.max(fastest, top);
        }
        var r = {
          angles: Math.round(angles), motions: Math.round(motions), gyro: spins.length > 0, linear: linear, flipped: pull < -2,
          trembles: calm.length > 10 ? Math.round(middle(calm) * 100) / 100 : null,
          agree: both ? Math.round(both.agree * 100) / 100 : null,
          behind: sure ? Math.round(both.lag * 1000) : null, share: sure ? Math.round(both.share * 100) / 100 : null,
          fastest: Math.round(fastest), topped: topped,
        };
        r.verdict = !poses.length ? 'none' : angles < SLOW ? 'slow'
          : !r.gyro || topped || !sure || r.behind > BEHIND || r.share < SHARE || r.share > 2 - SHARE ? 'adjust' : 'good';
        return r;
      },
    };
  };
})();
