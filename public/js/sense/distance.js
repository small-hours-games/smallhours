// SH.sense.distance: how far a phone is from the TV, by sound. The TV plays short chirps, the phone finds them. EXPERIMENT.
//
//   await SH.sense.load('distance');
//   TV:     var chirps = SH.sense.distance.play(audioContext, { audible: false });   chirps.audible(true); chirps.stop();
//   phone:  var ear = SH.sense.distance({ onHear: function (h) {}, audible: false, wide: 1 });
//           var r = await ear.start();   // from a tap. { ok, how, rate } or { ok: false, error }
//           ear.hold(1);                 // the person stands still, 1 metre in front of the middle of the TV (5 s or more) ...
//           ear.go();                    // ... and may walk now: { drift, still, off }, or null when too little was heard
//           ear.stop();                  // always, also while start() is still busy: it closes the microphone
//   drift: the difference between the clocks in millionths. still: cm they moved. off: only from the second hold() on, how many
//   cm the distance had gone wrong since the last one. Over 34 is a hiccup in the sound; it is put right either way.
//
//   onHear, about 4 times a second (and once more for the audible chirps when `audible` is on):
//     { band: 'high' or 'low', t: seconds on the microphone's clock, heard: true or false, over: dB above the room,
//       side    metres the left speaker is further away than the right one. Above 0: this phone is on the right
//       db      loudness; clear: dB between the straight sound and its echoes; age: ms since the chirp came in
//       metres, x, y   only after go(): from the middle of the TV, x to the right as the player sees it, y into the room.
//               x is off by up to 0.7 m while somebody starts or stops walking (made-up room); metres by about 0.1
//       jumps   how often the time leapt further than a person can walk: a hiccup in the sound of the TV or the phone. NOT all
//               of them: one lost block of 128 samples is 0.9 m, which could be a step, and moves the distance for good
//       echo()  60 loudnesses (dB), from 2 ms before the chirp to 13 ms after, to tune this file with }
//
// WHAT IS POSSIBLE. The phone does not know when a chirp was played, so hearing one says nothing about the distance.
//   - Left or right: yes, at once. Both speakers share one clock, so the difference between them is real. It needs a TV that
//     plays true stereo from speakers apart from each other; a soundbar with one speaker, or an effect "surround", spoils it.
//   - Distance: only from a place that is known. After hold(1) every change of the arrival time is movement, 34 cm a ms.
//     The clocks of a TV and a phone differ by up to 0.1 ms a second (3 cm), which hold() measures and takes away. What
//     is left grows, and a small hiccup looks like a step. So call hold() and go() again whenever somebody stands on a known
//     spot: that puts the distance right, and the clocks are measured over all of them together.
//   - Which phone is nearer: once each has done hold() and go(). By loudness (`db`, `clear`) it is a guess: phones hear
//     unequally well, a hand over the microphone counts more than two metres, and echoes fill a living room.
//   - Round trip (a real distance with no known spot) needs a microphone in the TV. It has none.
//
// The high chirps are 16 to 19 kHz. Most adults don't hear them, but children and dogs do. `audible` adds 2 to 6 kHz.
// `wide` is how many metres apart the speakers are (1 fits a 55 inch TV). A reading takes a
// computer 3 ms; a phone needs more, and that is not measured yet.
// error: 'NotAllowedError' (they said no), 'NotFoundError', 'silent' (it opens, but gives only zeros), 'none', 'stopped'.
//
// Falls back to: asking. "Who sits nearest the TV?" with a tap, or people pick their seat on a drawing of the room.
//
// PROVEN on real phones: nothing. All distances so far come from made-up rooms. Only what is NOT a chirp was tried on real
//   sound: half an hour of the games' own music and 400 other recordings (claps, engines, wind, reading aloud) gave a
//   false chirp in 0.3% and 0.1% of the readings.
// NOT PROVEN: that a TV plays 16 kHz and higher loud enough, that a phone's microphone hears it, that the sound runs without
//   hiccups for minutes, and how much a body between phone and TV spoils. The owner's phone gave only silence in the
//   first test, so start() tries three ways to get sound. Not tested on iPhone.
(function () {
  'use strict';

  var PERIOD = 0.24, GAP = 0.12, LONG = 0.04;            // seconds: every PERIOD one chirp left, GAP later one right
  var BANDS = { high: [16000, 19000], low: [2000, 6000] }, LOUD = { high: 0.7, low: 0.25 };
  var SPARE = 500;                                       // Hz kept on both sides of a band
  var SOUND = 343;                                       // metres a second, at 20 degrees
  var OVER = 5;                                          // times the middle of the noise. Pure noise reaches about 3
  var APART = 0.006;                                     // seconds: more than 2 m between the speakers is no TV
  var EARLY = 0.008, FIRST = 0.45;                       // the straight way may be weaker than an echo that follows it
  var WALK = 4, STEP = 1;                                // metres a second, and metres in one reading: more is a hiccup or another sound
  var SLIP = 1;                                          // ms (34 cm) that a known spot cannot move by itself: more is a hiccup
  var LOST = 1.5;                                        // seconds without a chirp: then it takes two in a row again
  var MOST_HELD = 400;

  var dB = function (v) { return v > 1e-6 ? 20 * Math.log10(v) : -120; };
  var middle = function (list) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)] : null; };

  // ---- What the TV plays ----
  /** One chirp: left goes up, right goes down, so that they cannot be mistaken. It swells and fades, or it would click. */
  function chirp(rate, band, right) {
    var n = Math.round(LONG * rate), out = new Float32Array(n), a = BANDS[band][right ? 1 : 0], b = BANDS[band][right ? 0 : 1];
    for (var i = 0; i < n; i++) {
      var t = i / rate;
      out[i] = Math.sin(2 * Math.PI * (a * t + (b - a) * t * t / 2 / LONG)) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
    }
    return out;
  }
  /** One period of the sound of a band: [left, right]. */
  function pattern(rate, band) {
    return [0, 1].map(function (right) {
      var out = new Float32Array(Math.round(PERIOD * rate)), one = chirp(rate, band, right), from = right ? Math.round(GAP * rate) : 0;
      one.forEach(function (v, i) { out[from + i] = v * LOUD[band]; });
      return out;
    });
  }
  /** The TV's half: one looped buffer, so the time between the chirps is exact to the sample. */
  function play(ctx, opt) {
    var at = ctx.currentTime + 0.1, gains = {};
    var nodes = Object.keys(BANDS).map(function (band) {
      var src = ctx.createBufferSource(), sides = pattern(ctx.sampleRate, band);
      src.buffer = ctx.createBuffer(2, sides[0].length, ctx.sampleRate);
      sides.forEach(function (s, i) { src.buffer.copyToChannel(s, i); });
      src.loop = true;
      gains[band] = ctx.createGain();
      src.connect(gains[band]).connect(ctx.destination);
      src.start(at);
      return src;
    });
    var audible = function (on) { gains.low.gain.value = on ? 1 : 0; };
    audible(!!(opt && opt.audible));
    return { audible: audible, stop: function () { nodes.forEach(function (n) { n.stop(); n.disconnect(); }); } };
  }

  // ---- Finding the chirps ----
  /** The Fourier transform, in place, for sizes that are a power of 2. back: the other way, not divided by the size. */
  function fourier(size) {
    var cos = new Float64Array(size / 2), sin = new Float64Array(size / 2), flip = new Uint32Array(size), bits = Math.log2(size);
    for (var i = 0; i < size / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / size); sin[i] = Math.sin(2 * Math.PI * i / size); }
    for (i = 0; i < size; i++) flip[i] = (flip[i >> 1] >> 1) | ((i & 1) << (bits - 1));
    return function (re, im, back) {
      for (var i = 0; i < size; i++) { var j = flip[i]; if (j > i) { var a = re[i]; re[i] = re[j]; re[j] = a; a = im[i]; im[i] = im[j]; im[j] = a; } }
      for (var half = 1; half < size; half *= 2) {
        var step = size / half / 2;
        for (var from = 0; from < size; from += half * 2) {
          for (var k = 0; k < half; k++) {
            var c = cos[k * step], s = back ? sin[k * step] : -sin[k * step], p = from + k, q = p + half;
            var x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c;
            re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y;
          }
        }
      }
    };
  }

  /** Where the straight sound came in, with the top between two points, or null: { i, v }. */
  function firstTop(e, n, from, back, least) {
    for (var i = from - back; i <= from; i++) {
      var a = e[(i - 1 + n) % n], v = e[(i + n) % n], b = e[(i + 1 + n) % n];
      if (v >= least && v >= a && v >= b) return { i: i + (a + b < 2 * v ? (a - b) / 2 / (a - 2 * v + b) : 0), v: v };
    }
    return null;
  }

  /**
   * Finds the chirps in a stream of samples. feed(samples) calls onLook for every period and band:
   * { band, t, heard, late, side, over, db, clear, age, echo }: `late` is where in the period (ms) the chirps came in and
   * `side` how many ms later the left one was. It counts only when both chirps are there, in order and at the right distance.
   */
  function finder(rate, bands, onLook) {
    var period = Math.round(PERIOD * rate), whole = period + Math.round(LONG * rate);
    var size = Math.pow(2, Math.ceil(Math.log2(whole))), small = size / 4, slow = rate / 4;      // a band is narrow: a quarter of the points holds it
    var big = fourier(size), little = fourier(small), n = Math.round(period / 4);
    var re = new Float64Array(size), im = new Float64Array(size), x = new Float64Array(small), y = new Float64Array(small);
    var keep = new Float32Array(whole), filled = 0, seen = 0;
    var masks = bands.map(function (band) {
      var lo = Math.round((BANDS[band][0] - SPARE) / rate * size), hi = Math.round((BANDS[band][1] + SPARE) / rate * size);
      return { band: band, lo: lo, n: hi - lo, sides: [0, 1].map(function (right) {
        var one = chirp(rate, band, right), power = one.reduce(function (a, v) { return a + v * v; }, 0), a = new Float64Array(size), b = new Float64Array(size);
        a.set(one); big(a, b);
        return { re: a.slice(lo, hi), im: b.slice(lo, hi), by: 2 / power / size };                // so that a chirp of loudness 1 gives 1
      }) };
    });

    function envelope(mask, side) {
      x.fill(0); y.fill(0);
      for (var k = 0; k < mask.n; k++) {
        var a = re[mask.lo + k], b = im[mask.lo + k], c = side.re[k], d = side.im[k];
        x[k] = (a * c + b * d) * side.by; y[k] = (b * c - a * d) * side.by;
      }
      little(x, y, true);
      var e = new Float32Array(n);
      for (k = 0; k < n; k++) e[k] = Math.hypot(x[k], y[k]);
      return e;
    }
    function best(e, from, to) {
      var top = from;
      for (var i = from; i <= to; i++) if (e[(i + 2 * n) % n] > e[(top + 2 * n) % n]) top = i;
      return top;
    }

    function look(mask) {
      var l = envelope(mask, mask.sides[0]), r = envelope(mask, mask.sides[1]), gap = Math.round(GAP * slow), near = Math.round(APART * slow), back = Math.round(EARLY * slow);
      var noise = [l, r].map(function (e) { return e.slice().sort()[n >> 1] || 1e-9; });      // numbers of this kind sort without help, and fast
      // The loudest left one with a right one in its place, or the other way round: whichever pair is louder.
      var i = best(l, 0, n - 1), j = best(r, i + gap - near, i + gap + near), q = best(r, 0, n - 1), p = best(l, q - gap - near, q - gap + near);
      var at = function (e, k) { return e[(k + 2 * n) % n]; };
      if (at(l, p) + at(r, q) > at(l, i) + at(r, j)) { i = p; j = q; }
      var tops = [at(l, i), at(r, j)], over = Math.min(tops[0] / noise[0], tops[1] / noise[1]);
      var a = over >= OVER && firstTop(l, n, i + n, back, Math.max(FIRST * tops[0], OVER * noise[0])), b = over >= OVER && firstTop(r, n, j + n, back, Math.max(FIRST * tops[1], OVER * noise[1]));
      var side = a && b ? (a.i - b.i + gap) / slow : 1;
      side -= PERIOD * Math.round(side / PERIOD);
      var out = { band: mask.band, t: seen / rate, heard: !!(a && b) && Math.abs(side) <= APART, over: dB(over) };
      out.echo = function () { return shape(l, (out.heard ? Math.round(a.i) : i) + n); };
      if (!out.heard) return out;
      var late = a.i / slow - side / 2, tail = 0, count = 0;
      for (var k = Math.round(0.01 * slow); k < 0.06 * slow; k++, count++) tail += Math.pow(at(l, Math.round(a.i) - n + k), 2);
      out.late = 1000 * (late - PERIOD * Math.floor(late / PERIOD));
      out.side = 1000 * side;
      out.leftFirst = a.i % n < b.i % n;                  // in this window: the phone moves on between the two
      out.db = dB((a.v + b.v) / 2);
      out.clear = out.db - dB(Math.sqrt(tail / count));
      out.age = 1000 * whole / rate - out.late;
      return out;
    }
    /** 60 loudnesses, four a ms. */
    function shape(e, from) {
      var out = [];
      for (var q = -8; q < 52; q++) out.push(Math.round(10 * dB(e[(from + Math.round(q * slow / 4000) + n) % n])) / 10);
      return out;
    }

    return function (samples) {
      for (var from = 0; from < samples.length;) {
        var take = Math.min(samples.length - from, whole - filled);
        keep.set(samples.subarray(from, from + take), filled);
        filled += take; from += take; seen += take;
        if (filled < whole) break;
        re.fill(0); im.fill(0); re.set(keep);
        big(re, im);
        masks.forEach(function (m) { onLook(look(m)); });
        keep.copyWithin(0, period); filled = whole - period;
      }
    };
  }

  // ---- From arrival times to metres ----
  /** The straight line through points [seconds, ms] that a few wrong points do not move: { up, from, off }. */
  function line(points) {
    var ups = [], third = (points[points.length - 1][0] - points[0][0]) / 3, by = Math.ceil(points.length / 80);
    for (var i = 0; i < points.length; i += by) for (var j = i + 1; j < points.length; j += by) if (points[j][0] - points[i][0] >= third) ups.push((points[j][1] - points[i][1]) / (points[j][0] - points[i][0]));
    var up = middle(ups) || 0, from = middle(points.map(function (p) { return p[1] - up * p[0]; }));
    return { up: up, from: from, off: middle(points.map(function (p) { return Math.abs(p[1] - from - up * p[0]); })) };
  }
  /** From the mean way to both speakers and the difference between them (metres) to a place in front of the TV. */
  function place(way, side, wide) {
    var x = way * side / wide, y = Math.sqrt(Math.max(0, Math.pow(way + side / 2, 2) - Math.pow(x + wide / 2, 2)));
    return { x: x, y: y, metres: Math.hypot(x, y) };
  }

  /**
   * Follows one band. feed(look) adds side in metres, jumps and, after hold and go, the place. A chirp
   * counts when the one before it came at nearly the same moment of the period.
   * Walking shifts the pitch a little (Doppler), which makes a rising chirp seem late and a falling one early. Their mean
   * stays right; the difference between them is put right here with the speed that the mean shows, together with the step
   * that is taken between the two chirps.
   */
  function tracker(wide, band) {
    var hz = BANDS[band || 'high'], bend = (hz[0] + hz[1]) * LONG / (hz[1] - hz[0]);               // seconds a chirp moves when the pitch doubles, left and right together
    var now = 0, last = null, maybe = null, jumps = 0, known = null, held = [], fresh = [], fit = null;       // now: ms, without the leaps of a whole period
    /** ms from one look to the next, or null when nobody walks that fast. */
    function step(a, b) {
      var by = b.late - a.late;
      by -= 1000 * PERIOD * Math.round(by / 1000 / PERIOD);
      return Math.abs(by) * SOUND / 1000 <= Math.max(STEP, WALK * (b.t - a.t)) ? by : null;
    }
    /** The same, but nobody walks during hold(): what leaps then is a hiccup, also a small one. */
    function walked(a, b) { var by = step(a, b); return known !== null && Math.abs(by) > SLIP ? null : by; }
    return {
      hold: function (metres) { fresh = []; known = Math.sqrt(metres * metres + wide * wide / 4) / SOUND * 1000; },
      go: function () {
        known = null;
        if (fresh.length < 8 || fresh[fresh.length - 1][0] - fresh[0][0] < 1.5) return null;
        var off = fit && middle(fresh.map(function (p) { return p[1] - fit.from - fit.up * p[0]; }));
        // After a hiccup the older points move along with it. One line through both would take it for a clock that runs faster.
        if (Math.abs(off) > SLIP) held.forEach(function (p) { p[1] += off; });
        held = held.concat(fresh).slice(-MOST_HELD);
        var out = fit ? { off: Math.abs(off) * SOUND / 10 } : {};
        fit = line(held); fresh = [];
        return Object.assign(out, { drift: fit.up * 1000, still: fit.off * SOUND / 10 });
      },
      feed: function (h) {
        var near = function (a) { return a && h.t - a.t < LOST && step(a, h) !== null ? a : null; };
        var from = h.heard ? near(last) || near(maybe) : null;
        if (h.heard && !from) maybe = { t: h.t, late: h.late };
        if (!from) { h.heard = false; h.jumps = jumps; return h; }      // music has such sounds too, but not twice at the same moment
        var moved = last ? walked(last, h) : 0, took = h.t - from.t;
        if (moved === null) jumps += 1;                                 // the sound itself leapt: taken as if they did not move
        else now += moved;
        if (took < 0.6) h.side -= (bend + (h.leftFirst ? -GAP : GAP)) * (walked(from, h) || 0) / took;
        last = { t: h.t, late: h.late }; maybe = null;
        if (known !== null) { fresh.push([h.t, now - known]); if (fresh.length > MOST_HELD) fresh.shift(); }
        h.side *= SOUND / 1000;
        h.jumps = jumps;
        if (fit) Object.assign(h, place((now - fit.from - fit.up * h.t) * SOUND / 1000, h.side, wide));
        return h;
      },
    };
  }

  // ---- The microphone ----
  var RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  var COOKED = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  var LISTEN_MS = 1200;
  var WORKLET = 'registerProcessor("sh-chirp",class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(1024);this.n=0}' +
    'process(i){const c=i[0][0];for(let k=0;k<128;k++){this.b[this.n++]=c?c[k]:0;if(this.n===1024){this.port.postMessage(this.b);this.n=0}}return true}})';

  function make(on) {
    on = on || {};
    var bands = on.audible ? ['high', 'low'] : ['high'], tracks = {};
    var ctx = null, stream = null, unplug = null, stopped = false;
    bands.forEach(function (b) { tracks[b] = tracker(on.wide || 1, b); });

    function closeContext() { if (unplug) unplug(); unplug = null; if (ctx) ctx.close().catch(function () {}); ctx = null; }
    function closeStream() { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    function stop() { stopped = true; closeStream(); closeContext(); }
    function newContext() { closeContext(); ctx = new (window.AudioContext || window.webkitAudioContext)(); ctx.resume().catch(function () {}); }
    async function open(audio) { closeStream(); var s = await navigator.mediaDevices.getUserMedia({ audio: audio }); stream = s; if (stopped) closeStream(); }

    /** Plugs the microphone in. True when it gives a sample that is not zero. */
    async function listen() {
      var here = ctx, url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })), sound = false, from = performance.now();
      try { await here.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
      if (stopped) return false;
      var src = here.createMediaStreamSource(stream), mute = here.createGain();
      var node = new AudioWorkletNode(here, 'sh-chirp', { channelCount: 1, channelCountMode: 'explicit' });
      var find = finder(here.sampleRate, bands, function (h) { tracks[h.band].feed(h); if (on.onHear && !stopped) on.onHear(h); });
      mute.gain.value = 0;                               // it ends in the loudspeaker at volume 0: what leads nowhere may never run
      node.port.onmessage = function (e) { sound = sound || e.data.some(function (v) { return v !== 0; }); if (sound) find(e.data); };
      src.connect(node).connect(mute).connect(here.destination);
      unplug = function () { node.port.onmessage = null; src.disconnect(); node.disconnect(); mute.disconnect(); };
      while (!stopped && !sound && performance.now() - from < LISTEN_MS) await new Promise(function (ok) { setTimeout(ok, 40); });
      return sound;
    }

    /** Some phones give silence without processing, or to a context made before the permission. So: each way in turn. */
    async function start() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof AudioWorkletNode === 'undefined') return { ok: false, error: 'none' };
      var ways = { raw: async function () { newContext(); await open(RAW); }, context: async function () { newContext(); }, processed: async function () { newContext(); await open(COOKED); } };
      try {
        for (var how in ways) {
          await ways[how]();
          var ok = !stopped && await listen();
          if (stopped) return { ok: false, error: 'stopped' };
          if (ok) return { ok: true, how: how, rate: ctx.sampleRate };
        }
      } catch (err) { stop(); return { ok: false, error: err.name || 'error' }; }
      stop();
      return { ok: false, error: 'silent' };
    }

    return {
      start: start, stop: stop,
      hold: function (metres) { bands.forEach(function (b) { tracks[b].hold(metres); }); },
      /** What the high chirps say; { high, low } when both are played. */
      go: function () { var r = {}; bands.forEach(function (b) { r[b] = tracks[b].go(); }); return on.audible ? r : r.high; },
    };
  }

  Object.assign(make, { PERIOD: PERIOD, GAP: GAP, SOUND: SOUND, pattern: pattern, play: play, fourier: fourier, finder: finder, tracker: tracker, place: place, line: line });
  if (typeof SH !== 'undefined' && SH.sense) SH.sense.add('distance', make);
  if (typeof module !== 'undefined' && module.exports) module.exports = make;
})();
