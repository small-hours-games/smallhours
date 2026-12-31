// SH.sense.camera: the camera as a sensor. Every picture is worked out on the phone and forgotten at once.
//
//   var sense = await SH.sense.load('camera');
//   var cam = sense.camera({ use: ['move', 'cover'], onCover: function (down, ms) {} });
//   await cam.start('back');        // or 'front'. Throws what the browser says: 'NotAllowedError' is a no
//   var c = cam.now();              // the newest picture, see below. cam.stop() closes the camera
//
// What to use (ask only for what the game needs, each costs time):
//   'move'    c.x, c.y, c.turn, c.sure   how the whole picture slid since the one before, in percent of its width (right
//             and down are plus) and degrees clockwise. sure 0..1. The back camera then tells how the phone turned.
//             cam.hold() keeps this picture; from then on c.away { x, y, turn, sure } is the distance to it, WITHOUT drift.
//             cam.gyro() compares with the gyro: { scale: degrees of turning per percent, lag ms, agree 0..1, slide }
//   'cover'   onCover(down, ms)          a finger over the lens and away again: a button on the back of the phone
//   'wave'    onWave('left' | 'right', ms)   a hand goes past, seen by who holds the phone; c.stir 0..1 is how much moves
//   'colour'  onColour(name, ms)         cam.want('red'): called once when enough of the middle has it. c.colours has all
//             the shares: red, orange, yellow, green, blue, purple
//   'mark'    c.point { x, y, seen }     where on the TV the middle of the picture points, 0..1 from its top left, when the
//             TV shows our four rings: camera.RING (an <svg>) with their middles at `spots`. Aim like taking a photo
//   'code'    the same with one QR code, by the browser's own reader: codes: { TEXT: [its 4 corners on the TV] }.
//             c.code { x, y, text }. Chrome on Android has the reader; cam.reader says whether this phone does
// `ms` is when the camera took the picture, on the clock of event.timeStamp, and c.late how old it was when it was ready. Some
// browsers do not say when a picture was taken: then `ms` is when it reached the page and c.late is null. c.work is what one
// picture cost, in ms. The phone is held upright. onPicture(c) is called after every picture.
// Feed cam.motion(event) from devicemotion: a phone that turns then does not count as a wave or a covered lens. Without a gyro
// the picture itself has to tell that the phone turns, which costs one 'move' more. A hand in front of a bare wall or ceiling then looks like turning, and is no wave.
// WHAT PRESSES THE LENS WITHOUT A FINGER: the light going out, or anything dark and plain that suddenly fills the picture. A
// red thing close by looks like a finger with light behind it: it is no press while cam.want() asks for its colour, otherwise it is.
//
// FALLBACK, always offer one, because a player may refuse the camera: 'move' -> the gyro alone (SH.sense.tilt, .pointer),
//   'cover' -> a tap on the screen, 'wave' -> a swipe, 'colour' -> no replacement, 'mark' -> SH.sense.pointer.
//
// PROVEN on a real phone: only that the cameras open (0.6 s) and give 24 (back) and 30 (front) pictures a second.
// NOT PROVEN: everything else here. The maths is tested with made-up pictures, moved by recordings of real hands
//   (sense-camera.test.js). A real room, a real TV (it glares and flickers in a camera), light, blur, heat and battery
//   still have to be tried: Lab test "Camera". Not tested on iPhone.
(function () {
  'use strict';

  var STEP = 60;                           // width of the small grey picture that movement is worked out on
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  function middle(list) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor((list.length - 1) / 2)] : null; }

  // ---- One picture, smaller ----
  /** A small picture from RGBA: every k by k points become one. { w, h, grey, r, g, b } */
  function small(rgba, w, h, k) {
    var W = Math.floor(w / k), H = Math.floor(h / k), n = W * H, one = 1 / (k * k);
    var p = { w: W, h: H, grey: new Float32Array(n), r: new Float32Array(n), g: new Float32Array(n), b: new Float32Array(n) };
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var r = 0, g = 0, b = 0;
      for (var j = 0; j < k; j++) for (var i = 0, o = ((y * k + j) * w + x * k) * 4; i < k; i++, o += 4) { r += rgba[o]; g += rgba[o + 1]; b += rgba[o + 2]; }
      var at = y * W + x;
      p.r[at] = r * one; p.g[at] = g * one; p.b[at] = b * one;
      p.grey[at] = (r * 0.3 + g * 0.59 + b * 0.11) * one;
    }
    return p;
  }
  function half(p) {
    var W = p.w >> 1, H = p.h >> 1, out = new Float32Array(W * H), a = p.grey;
    for (var y = 0; y < H; y++) for (var x = 0, o = 2 * y * p.w; x < W; x++, o += 2) out[y * W + x] = (a[o] + a[o + 1] + a[o + p.w] + a[o + p.w + 1]) / 4;
    return { w: W, h: H, grey: out };
  }
  /** light 0..255, detail: the usual step between neighbours, red: how much redder than green and blue. */
  function looks(p) {
    var a = p.grey, light = 0, detail = 0, r = 0, gb = 0, n = 0;
    for (var y = 1; y < p.h; y++) for (var x = 1, o = y * p.w + 1; x < p.w; x++, o++) {
      light += a[o]; r += p.r[o]; gb += p.g[o] + p.b[o]; n += 1;
      detail += Math.abs(a[o] - a[o - 1]) + Math.abs(a[o] - a[o - p.w]);
    }
    return { light: light / n, detail: detail / n / 2, red: (r + n) / (gb / 2 + n) };
  }

  // ---- How the whole picture moved ----
  /** How alike two pictures are when b lies dx, dy further: -1..1, whatever the light. Only where they overlap. */
  function alike(a, b, dx, dy) {
    var x0 = Math.max(0, -dx), x1 = Math.min(a.w, a.w - dx), y0 = Math.max(0, -dy), y1 = Math.min(a.h, a.h - dy), n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
    for (var y = y0; y < y1; y++) for (var x = x0, i = y * a.w + x0, j = (y + dy) * a.w + x0 + dx; x < x1; x++, i++, j++) {
      var u = a.grey[i], v = b.grey[j];
      n += 1; sa += u; sb += v; aa += u * u; bb += v * v; ab += u * v;
    }
    var va = aa - sa * sa / n, vb = bb - sb * sb / n;
    return va > n && vb > n ? (ab - sa * sb / n) / Math.sqrt(va * vb) : 0;      // under 1 grey step of difference there is nothing to see
  }
  /** Solves a small set of equations, in place: rows of [.., right side]. Null when it has no one answer. */
  function solve(m) {
    var n = m.length;
    for (var c = 0; c < n; c++) {
      var best = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[best][c])) best = r;
      if (Math.abs(m[best][c]) < 1e-9) return null;
      var t = m[c]; m[c] = m[best]; m[best] = t;
      for (r = 0; r < n; r++) if (r !== c) { var f = m[r][c] / m[c][c]; if (f) for (var k = c; k <= n; k++) m[r][k] -= f * m[c][k]; }
    }
    return m.map(function (row, i) { return row[n] / row[i]; });
  }
  /** Makes s = [dx, dy, turn in radians] exact between two pictures (Gauss-Newton). Things that move by themselves count less. */
  function refine(a, b, s, rounds) {
    var w = a.w, h = a.h, cx = (w - 1) / 2, cy = (h - 1) / 2, A = a.grey, B = b.grey, like = 0, limit = 20;
    for (var round = 0; round < rounds; round++) {
      var m = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]], cos = Math.cos(s[2]), sin = Math.sin(s[2]), off = 0, n = 0;
      var sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
      for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) {
        var px = x - cx, py = y - cy, X = cos * px - sin * py + cx + s[0], Y = sin * px + cos * py + cy + s[1], ix = Math.floor(X), iy = Math.floor(Y);
        if (ix < 0 || iy < 0 || ix >= w - 1 || iy >= h - 1) continue;
        var i = y * w + x, j = iy * w + ix, fx = X - ix, fy = Y - iy;
        var v = (B[j] * (1 - fx) + B[j + 1] * fx) * (1 - fy) + (B[j + w] * (1 - fx) + B[j + w + 1] * fx) * fy;
        var gx = (A[i + 1] - A[i - 1]) / 2, gy = (A[i + w] - A[i - w]) / 2, d = A[i] - v, e = Math.abs(d), k = e < limit ? 1 : limit / e;
        var row = [gx, gy, gy * px - gx * py, 1];
        for (var p = 0; p < 4; p++) { for (var q = p; q < 4; q++) m[p][q] += k * row[p] * row[q]; m[p][4] += k * row[p] * d; }
        off += e; n += 1; sa += A[i]; sb += v; aa += A[i] * A[i]; bb += v * v; ab += A[i] * v;
      }
      if (n < w * h * 0.3) return { s: s, like: 0 };
      var va = aa - sa * sa / n, vb = bb - sb * sb / n;
      like = va > n && vb > n ? (ab - sa * sb / n) / Math.sqrt(va * vb) : 0;
      limit = Math.max(4, 1.5 * off / n);
      for (p = 0; p < 4; p++) { m[p][p] *= 1.0001; m[p][p] += 1e-6; for (q = 0; q < p; q++) m[p][q] = m[q][p]; }
      var step = solve(m);
      if (!step) return { s: s, like: 0 };
      s = [s[0] + clamp(step[0], -2, 2), s[1] + clamp(step[1], -2, 2), s[2] + clamp(step[2], -0.1, 0.1)];
      if (Math.abs(step[0]) + Math.abs(step[1]) < 0.01 && Math.abs(step[2]) < 0.0003) break;
    }
    return { s: s, like: like };
  }
  /**
   * How far picture b slid from picture a: { x, y percent of the width, turn degrees clockwise, sure }. A smaller copy finds
   * the big step (up to a third of the width), larger ones make it exact.
   */
  function flow(a, b) {
    var a1 = a.half || (a.half = half(a)), b1 = b.half || (b.half = half(b)), a2 = a1.half || (a1.half = half(a1)), b2 = b1.half || (b1.half = half(b1));
    var best = alike(a2, b2, 0, 0) + 0.02, s = [0, 0, 0], X = Math.round(a2.w / 3), Y = Math.round(a2.h / 3);      // standing still wins a draw
    for (var dy = -Y; dy <= Y; dy++) for (var dx = -X; dx <= X; dx++) { var l = alike(a2, b2, dx, dy); if (l > best) { best = l; s = [dx, dy, 0]; } }
    s = refine(a1, b1, [s[0] * 2, s[1] * 2, 0], 6).s;
    var r = refine(a, b, [s[0] * 2, s[1] * 2, s[2]], 4), k = 100 / a.w;
    return { x: r.s[0] * k, y: r.s[1] * k, turn: r.s[2] * 180 / Math.PI, sure: clamp((r.like - 0.5) / 0.4, 0, 1) };
  }

  /**
   * How fast the phone turns, from two pictures and their `flow` f alone: about, in degrees a second (a camera sees some 50
   * degrees, so half a degree for each percent). A big hand looks like movement too, but then the rest of the picture stands
   * still. When the phone turns, hardly any point fits the picture before better where it was: that is told apart here.
   */
  function turned(a, b, f, ms) {
    if (!(f.sure > 0.3) || ms <= 0) return 0;
    var w = a.w, h = a.h, cx = (w - 1) / 2, cy = (h - 1) / 2, c = Math.cos(f.turn * Math.PI / 180), s = Math.sin(f.turn * Math.PI / 180), dx = cx + f.x * w / 100, dy = cy + f.y * w / 100, still = 0, moved = 0;
    for (var y = 0; y < h; y += 2) for (var x = 0; x < w; x += 2) {
      var X = Math.round(c * (x - cx) - s * (y - cy) + dx), Y = Math.round(s * (x - cx) + c * (y - cy) + dy);
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      var v = a.grey[y * w + x], stay = Math.abs(b.grey[y * w + x] - v), go = Math.abs(b.grey[Y * w + X] - v);
      if (go > stay + 8) still += 1; else if (stay > go + 8) moved += 1;
    }
    return moved > 4 * still ? Math.hypot(f.x, f.y) * 500 / ms : 0;
  }

  /**
   * The picture against the gyro. pictures: [ms, ms of the one before, x, y] with x and y from `flow`; gyro: [ms, x, y] in
   * degrees a second. scale: degrees a percent; lag: the picture shows what the gyro felt this many ms ago; agree 0..1;
   * slide: what the gyro says too much around x and y, degrees a second. Null when there is too little movement.
   */
  function against(pictures, gyro) {
    if (pictures.length < 12 || gyro.length < 30) return null;
    var sum = [[gyro[0][0], 0, 0]], best = null;
    for (var i = 1; i < gyro.length; i++) {
      var s = clamp(gyro[i][0] - gyro[i - 1][0], 0, 200) / 2000, was = sum[i - 1];
      sum.push([gyro[i][0], was[1] + (gyro[i][1] + gyro[i - 1][1]) * s, was[2] + (gyro[i][2] + gyro[i - 1][2]) * s]);
    }
    for (var lag = -40; lag <= 200; lag += 4) {
      var pairs = [], last = null, at = 0;
      var look = function (t) {
        while (at > 0 && sum[at][0] > t) at--;
        while (at < sum.length - 2 && sum[at + 1][0] < t) at++;
        var u = sum[at], v = sum[at + 1], f = (t - u[0]) / (v[0] - u[0] || 1);
        return f < 0 || f > 1 ? null : [u[1] + (v[1] - u[1]) * f, u[2] + (v[2] - u[2]) * f];
      };
      pictures.forEach(function (p) {
        var from = last && last.t === p[1] ? last.v : look(p[1] - lag), to = look(p[0] - lag);
        last = { t: p[0], v: to };
        // Over 9 degrees from one picture to the next is more than `flow` can follow
        if (from && to && Math.hypot(to[0] - from[0], to[1] - from[1]) < 9) pairs.push([p[2], to[1] - from[1], p[3], to[0] - from[0], (p[0] - p[1]) / 1000]);      // sideways is around y, up and down around x
      });
      if (pairs.length < Math.max(12, pictures.length / 4)) continue;
      var aa = 0, bb = 0, ab = 0;
      pairs.forEach(function (q) { aa += q[0] * q[0] + q[2] * q[2]; bb += q[1] * q[1] + q[3] * q[3]; ab += q[0] * q[1] + q[2] * q[3]; });
      if (Math.sqrt(bb / pairs.length) < 0.15 || !aa) continue;                       // the phone hardly turned
      var agree = ab / Math.sqrt(aa * bb);
      if (!best || agree > best.agree) best = { lag: lag, agree: agree, scale: ab / aa, pairs: pairs };
    }
    if (!best) return null;
    var slide = function (px, deg) { return middle(best.pairs.map(function (q) { return (q[deg] - q[px] * best.scale) / q[4]; })); };
    return { scale: best.scale, lag: best.lag, agree: best.agree, count: best.pairs.length, slide: { x: slide(2, 3), y: slide(0, 1) } };
  }

  // ---- A finger over the lens ----
  /**
   * feed(looks, ms, degrees a second or 0, shown) gives 'down', 'up' or null. shown: the picture is full of a colour that the
   * game asked for, so it is a thing and not a finger. A finger takes away nearly all detail at once, and the
   * light too, or it glows red. A blurred swing keeps its light and a white wall never had detail, so they do not count.
   */
  function coverer() {
    var usual = null, down = false, since = 0, darkFrom = null, clearFrom = null;
    var c = {
      feed: function (l, t, turning, shown) {
        if (shown && !down) { darkFrom = null; return null; }
        if (!usual) { usual = { light: l.light, detail: l.detail }; return null; }
        var red = l.red > 1.8 && l.detail < 3;
        var bare = l.detail < Math.max(1.3, 0.3 * usual.detail);
        if (!down) {
          var shut = usual.light > 25 && bare && turning < 90 && (l.light < 0.45 * usual.light || (red && l.light < 1.2 * usual.light));
          if (shut) {
            darkFrom = darkFrom === null ? t : darkFrom;
            if (t - darkFrom < 25) return null;                  // two pictures in a row
            down = true; since = t; clearFrom = null; darkFrom = null;
            return 'down';
          }
          darkFrom = null;
          var k = 0.06;                                           // what is usual follows in about a second
          usual.light += (l.light - usual.light) * k; usual.detail += (l.detail - usual.detail) * k;
          return null;
        }
        // Open again: the detail is back, or (now looking at something plain) the light is.
        var open = l.detail > Math.max(1.6, 0.5 * usual.detail) || (l.light > 0.7 * usual.light && !red);
        if (!open && t - since < 5000) { clearFrom = null; return null; }
        clearFrom = clearFrom === null ? t : clearFrom;
        if (t - clearFrom < 25 && t - since < 5000) return null;
        down = false; clearFrom = null;
        if (t - since >= 5000) usual = { light: l.light, detail: l.detail };      // nobody holds a button this long: the room went dark
        return 'up';
      },
      down: function () { return down; },
    };
    return c;
  }

  // ---- A hand that goes past ----
  /** Where and how much two pictures differ, apart from the light: { share 0..1, x 0..1 from the left }. */
  function stir(a, b) {
    var w = a.w, h = a.h, shift = 0, n = 0, sum = 0, count = w * h;
    for (var i = 0; i < count; i++) shift += b.grey[i] - a.grey[i];
    shift = clamp(shift / count, -12, 12);
    for (var y = 0, o = 0; y < h; y++) for (var x = 0; x < w; x++, o++) if (Math.abs(b.grey[o] - a.grey[o] - shift) > 16) { n += 1; sum += x; }
    return { share: n / count, x: n ? sum / n / (w - 1) : 0.5 };
  }
  /** feed(stir, ms, degrees a second or 0) gives 1 (from left to right in the picture), -1 or 0. */
  function waver() {
    var first = null, last = null, quiet = 0, seen = [], done = false;
    return {
      feed: function (s, t, turning) {
        if (turning > 40) { seen = []; first = null; done = true; quiet = t; return 0; }       // the phone moves, not a hand
        if (s.share < 0.03) {
          if (t - quiet < 110) return 0;                          // a hand can stand still for a moment
          var way = !done && first && last && seen.length >= 3 && Math.abs(last.x - first.x) > 0.35 && last.t - first.t < 1200 ? Math.sign(last.x - first.x) : 0;
          first = last = null; seen = []; done = false;
          return way;
        }
        quiet = t;
        if (done) return 0;                                       // one wave, until it is calm again
        if (s.share > 0.85) { done = true; return 0; }            // light switched on, or the camera moved
        seen.push(s.x);
        first = first || { x: s.x, t: t };
        last = { x: s.x, t: t };
        if (t - first.t > 1500) { done = true; return 0; }
        if (seen.length < 3 || Math.abs(last.x - first.x) < 0.5) return 0;
        done = true;
        return Math.sign(last.x - first.x);
      },
    };
  }

  // ---- Colours ----
  var COLOURS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
  /** The colour's place in COLOURS, or -1 for grey, white, black, skin and brown. */
  function colourOf(r, g, b) {
    var most = Math.max(r, g, b), least = Math.min(r, g, b), d = most - least;
    if (most < 50 || d < 40 || d / most < 0.42) return -1;
    var hue = 60 * (most === r ? ((g - b) / d + 6) % 6 : most === g ? (b - r) / d + 2 : (r - g) / d + 4);
    if (hue < 12 || hue >= 340) return d / most > 0.55 ? 0 : -1;  // skin and wood are red and orange, but paler
    if (hue < 42) return d / most > 0.72 && most > 130 ? 1 : -1;
    return hue < 70 ? 2 : hue < 170 ? 3 : hue < 255 ? 4 : 5;
  }
  /** The share 0..1 of each colour in the middle of the picture (two thirds each way). */
  function colours(p) {
    var n = 0, out = [0, 0, 0, 0, 0, 0], x0 = Math.floor(p.w / 6), y0 = Math.floor(p.h / 6);
    for (var y = y0; y < p.h - y0; y++) for (var x = x0; x < p.w - x0; x++) { var i = y * p.w + x, c = colourOf(p.r[i], p.g[i], p.b[i]); n += 1; if (c >= 0) out[c] += 1; }
    var named = {};
    COLOURS.forEach(function (name, k) { named[name] = out[k] / n; });
    return named;
  }

  // ---- Our rings on the TV ----
  // A white dot in a white ring on dark. On any line through the middle: 1 light, 1.5 dark, 2 light, 1.5 dark, 1 light.
  var RING = '<svg viewBox="-4.5 -4.5 9 9"><circle r="4.5" fill="#000"/><circle r="3" fill="none" stroke="#fff"/><circle r="1" fill="#fff"/></svg>';
  var SHAPE = [1, 1.5, 2, 1.5, 1];

  /** Light or dark for every point, compared with its own neighbourhood: a TV is brighter than its room. */
  function lights(rgba, w, h) {
    var B = 16, bw = Math.ceil(w / B), bh = Math.ceil(h / B), lo = new Uint8Array(bw * bh).fill(255), hi = new Uint8Array(bw * bh), g = new Uint8Array(w * h), out = new Uint8Array(w * h);
    for (var y = 0, i = 0; y < h; y++) for (var x = 0; x < w; x++, i++) {
      var v = g[i] = (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 151 + rgba[i * 4 + 2] * 28) >> 8, k = (y >> 4) * bw + (x >> 4);
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
    for (var by = 0; by < bh; by++) for (var bx = 0; bx < bw; bx++) {
      var a = 255, b = 0;
      for (var dy = Math.max(0, by - 1); dy <= Math.min(bh - 1, by + 1); dy++) for (var dx = Math.max(0, bx - 1); dx <= Math.min(bw - 1, bx + 1); dx++) { a = Math.min(a, lo[dy * bw + dx]); b = Math.max(b, hi[dy * bw + dx]); }
      if (b - a < 40) continue;                                   // nothing but one tone here
      var cut = (a + b) / 2;
      for (y = by * B; y < Math.min(h, by * B + B); y++) for (x = bx * B, i = y * w + x; x < Math.min(w, bx * B + B); x++, i++) out[i] = g[i] > cut ? 1 : 0;
    }
    return out;
  }
  /** Do five runs of light and dark fit the ring? Then its width, else 0. A bright TV bleeds: every light part `more` wider. */
  function fits(runs) {
    var all = runs[0] + runs[1] + runs[2] + runs[3] + runs[4], light = runs[0] + runs[2] + runs[4];
    var unit = (3 * all - light) / 17, more = (light - 4 * unit) / 3;
    if (all < 8 || Math.abs(more) > 0.9 * unit) return 0;
    for (var i = 0; i < 5; i++) if (Math.abs(runs[i] - SHAPE[i] * unit - (i % 2 ? -more : more)) > 0.3 * unit + 0.9) return 0;
    return all;
  }
  /** The five runs along dx, dy through a point of the dot: { size, off: from the point to the middle }, or null. */
  function across(bits, w, h, x, y, dx, dy, most) {
    var side = function (s) {
      var runs = [0, 0, 0], want = 1, k = 0, X = x, Y = y;
      for (var n = 0; n < most; n++) {
        X += dx * s; Y += dy * s;
        if (X < 0 || Y < 0 || X >= w || Y >= h) return null;
        if (bits[Y * w + X] !== want) { k += 1; want = 1 - want; if (k > 2) return runs; }
        runs[k] += 1;
      }
      return null;
    };
    var a = side(-1), b = side(1);
    if (!a || !b) return null;
    var size = fits([a[2], a[1], a[0] + b[0] + 1, b[1], b[2]]);
    return size ? { size: size, off: (b[0] + b[1] + b[2] - a[0] - a[1] - a[2]) / 2 } : null;
  }
  /** All rings in a picture: [{ x, y, size }] in its points. */
  function rings(rgba, w, h) {
    var bits = lights(rgba, w, h), found = [];
    for (var y = 1; y < h; y += 2) {
      var runs = [], start = 0, now = bits[y * w];
      for (var x = 1; x <= w; x++) {
        if (x < w && bits[y * w + x] === now) continue;
        runs.push(x - start);
        if (now && runs.length >= 5) {
          var five = runs.slice(-5), size = fits(five);
          if (size) {
            var cx = Math.round(x - five[4] - five[3] - five[2] / 2 - 0.5), most = Math.ceil(size), v = across(bits, w, h, cx, y, 0, 1, most);
            if (v && Math.abs(v.size - size) < 0.4 * size + 1) {
              var cy = Math.round(y + v.off), f = across(bits, w, h, cx, cy, 1, 0, most), d = across(bits, w, h, cx, cy, 1, 1, most), e = across(bits, w, h, cx, cy, 1, -1, most);
              if (f && d && e && Math.abs(d.size - e.size) < 0.4 * d.size + 1) found.push({ x: cx + f.off, y: y + v.off, size: (f.size + v.size) / 2 });
            }
          }
        }
        now = 1 - now; start = x;
      }
    }
    var out = [];
    found.forEach(function (p) {                                  // several lines cross the same ring: take the mean
      var q = out.filter(function (o) { return Math.hypot(o.x / o.n - p.x, o.y / o.n - p.y) < p.size / 2; })[0];
      if (!q) out.push({ x: p.x, y: p.y, size: p.size, n: 1 }); else { q.x += p.x; q.y += p.y; q.size += p.size; q.n += 1; }
    });
    return out.map(function (o) { return { x: o.x / o.n, y: o.y / o.n, size: o.size / o.n }; });
  }

  /** The way from a picture to the TV, from four points in each: a function (x, y) -> { x, y }, or null. */
  function toTv(points, spots) {
    var m = [];
    for (var i = 0; i < 4; i++) {
      var x = points[i].x, y = points[i].y, X = spots[i][0], Y = spots[i][1];
      m.push([x, y, 1, 0, 0, 0, -X * x, -X * y, X], [0, 0, 0, x, y, 1, -Y * x, -Y * y, Y]);
    }
    var k = solve(m);
    return k && function (x, y) { var d = k[6] * x + k[7] * y + 1; return { x: (k[0] * x + k[1] * y + k[2]) / d, y: (k[3] * x + k[4] * y + k[5]) / d }; };
  }
  /** Four rings of a size, one in each corner of an upright picture: [top left, top right, bottom right, bottom left]. */
  function corners(list) {
    if (list.length < 4 || list.length > 12) return null;
    var best = null, n = list.length;
    for (var a = 0; a < n; a++) for (var b = a + 1; b < n; b++) for (var c = b + 1; c < n; c++) for (var d = c + 1; d < n; d++) {
      var four = [list[a], list[b], list[c], list[d]].sort(function (p, q) { return p.y - q.y; });
      var top = four.slice(0, 2).sort(function (p, q) { return p.x - q.x; }), low = four.slice(2).sort(function (p, q) { return q.x - p.x; });
      var q = top.concat(low), sizes = q.map(function (p) { return p.size; }), far = function (i, j) { return Math.hypot(q[i].x - q[j].x, q[i].y - q[j].y); };
      var up = far(0, 1), down = far(2, 3), left = far(0, 3), right = far(1, 2), spread = Math.max.apply(null, sizes) / Math.min.apply(null, sizes);
      var skew = Math.max(up / down, down / up) + Math.max(left / right, right / left) + spread;
      if (Math.min(up, down, left, right) < 2 * sizes[0] || skew > 4.5) continue;
      if (!best || skew < best.skew) best = { q: q, skew: skew };
    }
    return best && best.q.map(function (p) { return { x: p.x, y: p.y }; });
  }
  /**
   * Keeps knowing which ring is which. feed(rings, ms, width of the picture) gives the four places in the picture, or null.
   * It begins with all four in sight; after that two are enough, or one for a moment: the hidden ones move along.
   */
  function keeper() {
    var last = null, at = 0, seen = 0;
    return {
      seen: function () { return seen; },
      feed: function (list, t, width) {
        var four = corners(list);
        seen = 0;
        if (last && t - at > 600) last = null;
        if (last) {
          var from = [], to = [];
          last.forEach(function (p) {
            var near = list.filter(function (r) { return to.indexOf(r) < 0 && Math.hypot(r.x - p.x, r.y - p.y) < width * 0.12; }).sort(function (a, b) { return Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y); })[0];
            if (near) { from.push(p); to.push(near); }
          });
          seen = to.length;
          if (seen && seen < 4) {
            var mean = function (l, k) { return l.reduce(function (s, p) { return s + p[k]; }, 0) / l.length; };
            var ax = mean(from, 'x'), ay = mean(from, 'y'), bx = mean(to, 'x'), by = mean(to, 'y'), c = 0, s = 0, n = 0;
            from.forEach(function (p, i) { var x = p.x - ax, y = p.y - ay, X = to[i].x - bx, Y = to[i].y - by; c += x * X + y * Y; s += x * Y - y * X; n += x * x + y * y; });
            c = n ? c / n : 1; s = n ? s / n : 0;
            last = last.map(function (p) {
              var i = from.indexOf(p), x = p.x - ax, y = p.y - ay;
              return i >= 0 ? { x: to[i].x, y: to[i].y } : { x: bx + c * x - s * y, y: by + s * x + c * y };
            });
            if (seen > 1) at = t;                                 // on one ring alone only for a moment
            return last;
          }
        }
        if (!four) return null;
        last = four; at = t; seen = 4;
        return last;
      },
    };
  }

  // ---- The camera itself ----
  var SPOTS = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]];   // clockwise from the top left

  function make(options) {
    var o = Object.assign({ use: ['move'], spots: SPOTS, codes: {} }, options);
    var uses = function (what) { return o.use.indexOf(what) >= 0; };
    var stream = null, video = null, canvas = null, pen = null, side = 'back', run = 0, was = null, wasAt = 0, held = null, c = null, asked = 0;
    var cover = coverer(), wave = waver(), marks = keeper(), wanted = null, wantedFrom = null, reader = null, reading = false, code = null;
    var pictures = [], gyro = [], turning = 0, turnedAt = -1e9, shown = null;

    /** t: when it was taken; timed: the browser said so; maybe: it may be the same picture as the last time. */
    function picture(t, timed, maybe) {
      var from = performance.now(), wide = uses('mark') ? 360 : 120, w = video.videoWidth, h = video.videoHeight;
      if (!w || !h) return;
      var high = Math.floor(wide * h / w / 24) * 24;
      if (canvas.width !== wide || canvas.height !== high) { canvas.width = wide; canvas.height = high; was = held = null; }
      pen.drawImage(video, 0, 0, wide, high);
      var rgba = pen.getImageData(0, 0, wide, high).data, p = small(rgba, wide, high, wide / STEP);
      if (maybe && was && t - wasAt < 60 && p.grey.every(function (v, i) { return v === was.grey[i]; })) return;
      var l = looks(p), felt = from - turnedAt < 300, speed = felt ? turning : 0;
      c = { ms: t, light: l.light, detail: l.detail, red: l.red };
      if (uses('move') && was) {
        Object.assign(c, flow(was, p));
        if (!felt) speed = turned(was, p, c, t - wasAt);
        if (c.sure > 0.3) { pictures.push([t, wasAt, c.x, c.y]); if (pictures.length > 240) pictures.shift(); }
      }
      else if (!felt && was && (uses('wave') || uses('cover'))) speed = turned(was, p, flow(was, p), t - wasAt);
      if (uses('move') && held) c.away = flow(held, p);
      if (uses('colour')) c.colours = colours(p);
      if (wanted) shown = wanted;                                 // and after it was found, until it is taken away
      else if (shown && !(c.colours && c.colours[shown] >= 0.12)) shown = null;
      if (uses('cover')) { var press = cover.feed(l, t, speed, !!(shown && c.colours && c.colours[shown] >= 0.5)); c.covered = cover.down(); if (press && o.onCover) o.onCover(press === 'down', t); }
      if (uses('wave') && was) {
        var s = stir(was, p), way = wave.feed(s, t, speed);
        c.stir = s.share; c.stirAt = s.x;
        // The front camera looks at the player, so its left is his right.
        if (way && o.onWave) o.onWave((side === 'front' ? -way : way) > 0 ? 'right' : 'left', t);
      }
      if (uses('colour')) {
        if (!wanted || c.colours[wanted] < 0.12) wantedFrom = null;
        else if (wantedFrom === null) wantedFrom = t;
        else if (t - wantedFrom > 200) { var name = wanted; wanted = wantedFrom = null; if (o.onColour) o.onColour(name, t); }
      }
      if (uses('mark')) {
        var list = rings(rgba, wide, high), four = marks.feed(list, t, wide), map = four && toTv(four, o.spots), at = map && map(wide / 2, high / 2);
        c.rings = list.length;
        c.point = at && Math.abs(at.x - 0.5) < 3 && Math.abs(at.y - 0.5) < 3 ? { x: at.x, y: at.y, seen: marks.seen() } : null;
      }
      if (uses('code')) { c.code = code && from - code.at < 400 ? code : null; if (reader && !reading) read(t); }
      was = p; wasAt = t;
      c.work = performance.now() - from; c.late = timed ? performance.now() - t : null;
      if (o.onPicture) o.onPicture(c);
    }
    /** The browser's reader works beside the page, one picture at a time. */
    function read(t) {
      var id = run, from = performance.now();
      reading = true;
      reader.detect(video).then(function (list) {
        if (id !== run || !video) return;
        list.forEach(function (q) {
          var spots = o.codes[q.rawValue], map = spots && toTv(q.cornerPoints, spots), at = map && map(video.videoWidth / 2, video.videoHeight / 2);
          if (at) code = { x: at.x, y: at.y, text: q.rawValue, ms: t, at: performance.now(), work: performance.now() - from };
        });
      }).catch(function () {}).then(function () { reading = false; });
    }

    var cam = {
      reader: typeof window !== 'undefined' && 'BarcodeDetector' in window,
      start: async function (which) {
        cam.stop();
        var id = run;
        side = which === 'front' ? 'front' : 'back';
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('no camera');
        var got = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: side === 'front' ? 'user' : 'environment', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } });
        if (id !== run) { got.getTracks().forEach(function (t) { t.stop(); }); throw new Error('stopped'); }
        stream = got;
        video = document.createElement('video');
        video.muted = true; video.playsInline = true; video.srcObject = got;
        canvas = document.createElement('canvas'); pen = canvas.getContext('2d', { willReadFrequently: true });
        cover = coverer(); wave = waver(); marks = keeper(); was = held = code = c = shown = null; pictures = []; reading = false;
        if (uses('code') && cam.reader && !reader) { try { reader = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch { cam.reader = false; } }
        try { await video.play(); } catch (err) { if (id === run) cam.stop(); throw err; }
        if (id !== run) throw new Error('stopped');
        if (video.requestVideoFrameCallback) asked = video.requestVideoFrameCallback(function next(now, about) {
          if (id !== run) return;
          asked = video.requestVideoFrameCallback(next);
          picture(about.captureTime || now, !!about.captureTime);
        });
        else asked = requestAnimationFrame(function next(now) {
          // Older browsers. The video's clock goes on between two pictures, so count pictures; without a count, compare them.
          if (id !== run) return;
          asked = requestAnimationFrame(next);
          var q = video.getVideoPlaybackQuality && video.getVideoPlaybackQuality(), n = q && q.totalVideoFrames;
          if (n ? n !== next.n : video.currentTime !== next.at) { next.n = n; next.at = video.currentTime; picture(now, false, !n); }
        });
        return cam;
      },
      stop: function () {
        run += 1;
        if (video) { if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(asked); else cancelAnimationFrame(asked); video.srcObject = null; }
        if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
        stream = video = null;
      },
      now: function () { return c; },
      video: function () { return video; },                       // to show the player what the camera sees
      use: function (list) { o.use = list; if (uses('code') && cam.reader && !reader) reader = new window.BarcodeDetector({ formats: ['qr_code'] }); },
      hold: function () { held = was; return !!held; },
      want: function (name) { wanted = COLOURS.indexOf(name) >= 0 ? name : null; wantedFrom = null; },
      motion: function (e) {
        var r = e.rotationRate;
        if (!r || r.alpha == null) return;
        gyro.push([e.timeStamp, r.alpha, r.beta]); if (gyro.length > 700) gyro.shift();
        turning = Math.hypot(r.alpha, r.beta, r.gamma); turnedAt = performance.now();
      },
      gyro: function () { return against(pictures, gyro); },
      /** Darker (-1) or lighter (1): a TV in a dark room is too bright for a camera. False where it cannot be set. */
      expose: async function (steps) {
        var track = stream && stream.getVideoTracks()[0], can = track && track.getCapabilities ? track.getCapabilities().exposureCompensation : null;
        if (!can) return false;
        try { await track.applyConstraints({ advanced: [{ exposureCompensation: clamp(steps, can.min, can.max) }] }); return true; } catch { return false; }
      },
    };
    return cam;
  }

  make.RING = RING; make.SPOTS = SPOTS; make.COLOURS = COLOURS;
  if (typeof SH !== 'undefined' && SH.sense) SH.sense.add('camera', make);
  if (typeof module !== 'undefined' && module.exports) module.exports = {
    make: make, small: small, looks: looks, flow: flow, turned: turned, against: against, coverer: coverer, stir: stir, waver: waver, colourOf: colourOf, colours: colours,
    rings: rings, toTv: toTv, corners: corners, keeper: keeper, COLOURS: COLOURS, SPOTS: SPOTS, RING: RING,
  };
})();
