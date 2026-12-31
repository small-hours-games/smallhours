// SH.sense.tilt: how the phone is turned and tilted, as an exact and smooth control. One object gives all three:
//   turn      degrees clockwise as the player sees the screen: a steering wheel, or a dial when the phone lies flat.
//             Goes on past 180 and 360 (two whole turns are 720), and never jumps
//   right     degrees the right side is lower than at the start, forward: the top edge lower. Follows gravity, so it
//             does not drift. Exact to about 80 degrees; further over they come back towards 0, but do not jump
//
//   var sense = await SH.sense.load('tilt');
//   var tilt = sense.tilt({ onReady: function () {} });     // options: see DEFAULTS
//   tilt.start();                   // from render(), as often as you like. tilt.stop() from reset()
//   var c = tilt.now();             // once a frame: { turn, right, forward, speed: { turn, right, forward }, ready, live }
//   car.steer = SH.sense.tilt.part(c.turn, 60, 2);          // -1..1: full lock at 60 degrees, nothing under 2
//   tilt.centre();                  // "this is the middle" for a button. By itself it takes the first moment of stillness
//   Own listeners instead of start(): tilt.orient(event, event.timeStamp) and tilt.move(event, event.timeStamp)
//
// The middle is taken by itself when the phone is held still for 0.7 s. Nothing is `ready` before that; after 5 s of
// moving it takes what there is. A player who is still reading how to hold the phone is still too: call centre()
// when the round begins. live: false when no reading came for 0.5 s.
// Which edge is `right` follows from the edge that is up at the middle. A phone within 15 degrees of flat has none:
// it counts as upright (top edge away from the player), so a game played sideways in the lap says hold: 'sideways'.
// Even then a phone that lies truly flat may get the wrong one of the two sideways positions.
// now(ms) looks `ahead` ms forward (about one reading by default) to win back what the smoothing costs.
//
// It reads deviceorientation and lets the gyro of devicemotion fill the gaps between two angles. The newer sensor
// classes (RelativeOrientationSensor, GravitySensor) gave no more readings a second on the one phone asked
// (57 and 60, against 52 and 60), and Safari and Firefox lack them.
// FALLBACK: without motion sensors (`live` stays false) use a slider or a drag under the thumb.
//
// PROVEN with recordings of real phones (sense-tilt.test.js; two Samsung phones and the owner's strokes): no jump
//   where the browser's own angles do leap, the gyro tells four fifths of the way to the next angle, and looking
//   33 ms ahead halves the error. In the swinging movements of those recordings the smoothing leaves no delay with
//   the defaults. They hold no slow steering: made-up movements of 3 to 5 degrees, slower than one in 4 s, come
//   about 50 ms late. A higher `calm` takes that down and lets more trembling through.
// NOT PROVEN: how exactly people steer with it (the Lab test "Tilt and turn" measures that), the numbers for calm and
//   quick in a hand that tries to be still, drift over many minutes, any other make. Not tested on iPhone.
(function () {
  'use strict';

  var RAD = Math.PI / 180;
  var STILL_MS = 700, STILL_DEG = 3.5, GIVE_UP_MS = 5000;   // a hand always trembles a little
  var FRESH_MS = 500;
  var GAP_MS = 200;                  // the gyro fills no longer gap than this
  var MOST_AHEAD = 60;               // ms: looking further ahead overshoots at every turn
  var PULL = 5, PULL_MOST = 90;      // a second, and degrees a second: how fast `turn` goes back to what is certain
  var DEFAULTS = {
    calm: 1.5,                       // Hz: smoothing at rest. Lower is calmer
    quick: 0.25,                     // Hz more for every degree a second: smoothing goes away when the hand moves
    ahead: 16,                       // ms
    hold: 'auto',                    // or 'upright' or 'sideways', when the game knows
    onReady: null,
  };

  // ---- Rotations as [x, y, z, w]. No angle of its own can jump there ----
  function mul(a, b) {
    return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  }
  function back(q) { return [-q[0], -q[1], -q[2], q[3]]; }
  function about(i, deg) { var q = [0, 0, 0, Math.cos(deg * RAD / 2)]; q[i] = Math.sin(deg * RAD / 2); return q; }
  function poseOf(e) { return mul(mul(about(2, e.alpha || 0), about(0, e.beta || 0)), about(1, e.gamma || 0)); }
  /** The turn between two poses, in degrees around the phone's own x, y and z. */
  function turned(a, b) {
    var s = mul(back(a), b), sin = Math.hypot(s[0], s[1], s[2]);
    var k = sin < 1e-9 ? 2 / RAD : 2 * Math.atan2(sin, Math.abs(s[3])) / sin / RAD;
    if (s[3] < 0) k = -k;
    return [s[0] * k, s[1] * k, s[2] * k];
  }
  /** A pose moved on by turning speeds (degrees a second around x, y, z) for some seconds. */
  function moved(q, w, s) {
    var speed = Math.hypot(w[0], w[1], w[2]), half = speed * s * RAD / 2;
    if (!speed) return q;
    var k = Math.sin(half) / speed;
    return mul(q, [w[0] * k, w[1] * k, w[2] * k, Math.cos(half)]);
  }
  /** "Up" as the phone sees it: x to its right edge, y to its top edge, z out of the screen. */
  function upOf(q) {
    return [2 * (q[0] * q[2] - q[3] * q[1]), 2 * (q[1] * q[2] + q[3] * q[0]), 1 - 2 * (q[0] * q[0] + q[1] * q[1])];
  }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function unit(v) { var n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; }
  /** The same direction, less than half a turn away: 350 is -10. */
  function near(deg) { return deg - 360 * Math.round(deg / 360); }
  function ramp(v, from, to) { return Math.max(0, Math.min(1, (v - from) / (to - from))); }

  /** Everything the middle position means for what comes after. */
  function middleOf(q, hold) {
    var up = upOf(q), sideways = Math.hypot(up[0], up[1]) > 0.25 && Math.abs(up[0]) > Math.abs(up[1]);
    if (hold === 'sideways' || hold === 'upright') sideways = hold === 'sideways';
    // Which edge is on the player's right? Upright it is the phone's own right edge; held sideways the top or bottom.
    // Upside down is the left one, but a top edge that hangs only a little is a phone pointed at the floor.
    var right = sideways ? [0, up[0] > 0 ? -1 : 1, 0] : [hold !== 'upright' && up[1] < -0.5 ? -1 : 1, 0, 0];
    var k = dot(right, up);
    right = unit([right[0] - k * up[0], right[1] - k * up[1], right[2] - k * up[2]]);
    return { q: q, up: up, right: right, front: cross(up, right), wheel: Math.hypot(up[0], up[1]) > 0.35 };
  }
  function lower(up, edge) { return -Math.asin(Math.max(-1, Math.min(1, dot(up, edge)))) / RAD; }

  /**
   * The next `turn`. It adds up how far the phone turned around its screen, which cannot jump, and is pulled gently
   * to what is certain: the angle to gravity while the phone stands up, the angle to the middle while it lies flat.
   */
  function nextTurn(turn, was, q, mid, s) {
    turn -= turned(was, q)[2];
    var up = upOf(q), flat = Math.hypot(up[0], up[1]), byGravity = mid.wheel ? ramp(flat, 0.3, 0.6) : 0;
    var g = near((Math.atan2(up[1], up[0]) - Math.atan2(mid.up[1], mid.up[0])) / RAD - turn);
    var d = mul(back(mid.q), q), sure = ramp(Math.hypot(d[2], d[3]), 0.5, 0.9);
    var t = near(-2 * Math.atan2(d[2], d[3]) / RAD - turn);
    // Close to half a turn off, both ways back are as good, and a small tremble would change its mind: wait.
    var pull = byGravity * g * ramp(170 - Math.abs(g), 0, 20) + (1 - byGravity) * sure * t * ramp(170 - Math.abs(t), 0, 20);
    pull *= 1 - Math.exp(-PULL * s);
    return turn + Math.max(-PULL_MOST * s, Math.min(PULL_MOST * s, pull));
  }

  /** One Euro filter: calm when the hand is still, nearly no delay when it moves. (Casiez, Roussel and Vogel, 2012) */
  function oneEuro(calm, quick) {
    var f = { value: null, speed: 0 }, raw = 0;
    var share = function (hz, s) { var k = 2 * Math.PI * hz * s; return k / (k + 1); };
    f.feed = function (v, s) {
      if (f.value === null || s > 0.5) { f.value = raw = v; f.speed = 0; return v; }
      if (s <= 0) return f.value;
      f.speed += ((v - raw) / s - f.speed) * share(6, s);
      raw = v;
      f.value += (v - f.value) * share(calm + quick * Math.abs(f.speed), s);
      return f.value;
    };
    return f;
  }

  /** -1..1 for a game: `full` degrees is all of it, under `dead` degrees is nothing. */
  function part(deg, full, dead) {
    var a = Math.abs(deg), d = dead || 0;
    return a <= d ? 0 : Math.sign(deg) * Math.min(1, (a - d) / (full - d));
  }

  /**
   * How late signal b is after a: both lists of [ms, value], by time. Finds the delay at which they look most alike.
   * Gives { lag ms, agree 0..1, error: mean distance without the delay, off: with it }. Null when there is too little.
   */
  function follow(a, b, from, to, step) {
    if (a.length < 10 || b.length < 10) return null;
    var best = null, plain = null;
    var at = function (lag) {
      var i = 0, n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0, off = 0;
      b.forEach(function (p) {
        var t = p[0] - lag;
        while (i + 1 < a.length && a[i + 1][0] < t) i++;
        var u = a[i], v = a[i + 1];
        if (!v || u[0] > t || v[0] - u[0] > 250) return;
        var x = u[1] + (v[1] - u[1]) * (t - u[0]) / (v[0] - u[0] || 1), y = p[1];
        n += 1; sa += x; sb += y; aa += x * x; bb += y * y; ab += x * y; off += Math.abs(x - y);
      });
      if (n < b.length / 3 || n < 10) return null;
      var size = Math.sqrt(Math.max(0, aa - sa * sa / n) * Math.max(0, bb - sb * sb / n));
      return { lag: lag, agree: size > 1e-9 ? (ab - sa * sb / n) / size : 0, error: off / n };
    };
    for (var lag = from; lag <= to; lag += step) { var r = at(lag); if (r && (!best || r.agree > best.agree)) best = r; }
    plain = at(0);
    return best && { lag: best.lag, agree: best.agree, error: best.error, off: plain ? plain.error : best.error };
  }

  function make(options) {
    var o = Object.assign({}, DEFAULTS, options), NAMES = ['turn', 'right', 'forward'];
    var q = null, at = 0, before = null, fed = 0, mid = null, still = null, first = null, heard = -1e9, access = null;
    var spins = [];                               // what the gyro said lately: [from ms, to ms, speeds]
    var raw = { turn: 0, right: 0, forward: 0 }, smooth = {};
    function clear() { NAMES.forEach(function (n) { smooth[n] = oneEuro(o.calm, o.quick); raw[n] = 0; }); }
    clear();

    function centre() {
      if (!q) return false;
      var had = mid;
      mid = middleOf(q, o.hold); before = q; fed = at;
      clear();
      NAMES.forEach(function (n) { smooth[n].feed(0, 0.01); });
      if (!had && o.onReady) o.onReady();
      return true;
    }
    /** Held still long enough? By time and not by readings: some phones send nothing while they lie still. */
    function settle() {
      if (mid || !q) return;
      if (first === null) first = at;
      var move = still && turned(still.q, q);
      if (!still || Math.hypot(move[0], move[1], move[2]) > STILL_DEG) still = { q: q, at: at };
      if (at - still.at >= STILL_MS || at - first >= GIVE_UP_MS) centre();
    }
    function update() {
      settle();
      if (!mid || at <= fed) return;
      var s = (at - fed) / 1000, up = upOf(q);
      raw.turn = nextTurn(raw.turn, before, q, mid, Math.min(s, 0.1));
      raw.right = lower(up, mid.right);
      raw.forward = lower(up, mid.front);
      NAMES.forEach(function (n) { smooth[n].feed(raw[n], s); });
      before = q; fed = at;
    }
    function onOrient(e) { tilt.orient(e, e.timeStamp); }
    function onMove(e) { tilt.move(e, e.timeStamp); }
    function listen(on) {
      var f = on ? 'addEventListener' : 'removeEventListener';
      window[f]('deviceorientation', onOrient); window[f]('devicemotion', onMove);
    }

    var tilt = {
      /** The angles without smoothing, for measuring. */
      raw: raw,
      orient: function (e, ms) {
        if (e.beta == null || e.gamma == null) return;
        if (q && ms < heard) return;
        heard = ms;
        var now = poseOf(e);
        // The gyro may already be further: this angle is still the truth, so turn it on by what the gyro said since.
        spins = spins.filter(function (g) { return g[1] > ms; });
        spins.forEach(function (g) { now = moved(now, g[2], (g[1] - Math.max(ms, g[0])) / 1000); });
        at = q ? Math.max(at, ms) : ms; q = now;
        update();
      },
      move: function (e, ms) {
        var r = e.rotationRate;                     // alpha, beta and gamma are x, y and z here
        if (!q || !r || r.alpha == null || r.gamma == null || ms <= at || ms - heard > GAP_MS) return;
        var speeds = [r.alpha, r.beta || 0, r.gamma];
        spins.push([at, ms, speeds]);
        q = moved(q, speeds, (ms - at) / 1000); at = ms;
        update();
      },
      centre: centre,
      /** Where the control is now. ms: the clock of event.timeStamp, which is performance.now(). */
      now: function (ms) {
        var t = ms == null ? performance.now() : ms, ahead = Math.max(0, Math.min(MOST_AHEAD, t - at + o.ahead)) / 1000;
        var c = { ready: !!mid, live: t - heard < FRESH_MS, speed: {} };
        if (!mid && still && c.live === false && t - still.at >= STILL_MS && t - heard < GIVE_UP_MS) c.ready = centre();
        NAMES.forEach(function (n) {
          c.speed[n] = c.live ? smooth[n].speed : 0;
          c[n] = (smooth[n].value || 0) + c.speed[n] * ahead;
        });
        return c;
      },
      start: function () {
        if (access) return;
        access = SH.motionAccess({ onReady: function () { listen(true); } });
        access.start();
      },
      stop: function () {
        if (!access) return;
        access.stop(); access = null;
        listen(false);
        q = mid = still = first = null; heard = -1e9; spins = [];
        clear();
      },
    };
    return tilt;
  }

  make.DEFAULTS = DEFAULTS;
  make.part = part;
  make.follow = follow;
  make.parts = { poseOf: poseOf, turned: turned, moved: moved, upOf: upOf, near: near, middleOf: middleOf, nextTurn: nextTurn, oneEuro: oneEuro };
  if (typeof SH !== 'undefined' && SH.sense) SH.sense.add('tilt', make);
  if (typeof module !== 'undefined' && module.exports) module.exports = make;
})();
