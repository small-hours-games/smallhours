// Small Hours Ping Pong: every sound as plain arithmetic, no recordings. audio.js plays them.
// Nothing runs when the page loads: kitchen() is called when the first sound is wanted, mostly in a
// worker, which gets it as text. So it uses nothing from outside itself, and tests need no browser.
//
//   const { BAKE, bake } = SH_PONG_SOUNDS.kitchen();
//   bake('fh1') -> { data: Float32Array, rate }        // BAKE holds the names
(function () {
  'use strict';

  function kitchen() {
    const FINE = 32000, FAR = 16000, TAU = Math.PI * 2;      // what is far away or a bed needs no treble
    let rate = FINE;
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
    const ramp = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const decay = (t, s) => Math.exp(-t / s);
    const midi = m => 440 * 2 ** ((m - 69) / 12);
    /** -1..1, the same row for the same seed. */
    function random(seed) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2147483648 - 1; }; }

    /** A filter that may move while it runs: go(x), then low, band and high hold what it lets through. */
    function filter(f, q) {
      let a = 0, b = 0, g, k, d;
      const o = { low: 0, band: 0, high: 0 };
      o.to = (freq, res) => { g = Math.tan(Math.PI * clamp(freq, 10, rate * 0.45) / rate); k = 1 / (res || q); d = 1 / (1 + g * (g + k)); };
      o.go = x => { o.high = (x - (g + k) * a - b) * d; o.band = g * o.high + a; a = g * o.high + o.band; o.low = g * o.band + b; b = g * o.band + o.low; o.band *= k; return o; };
      o.to(f, q);
      return o;
    }
    function make(seconds, fn) {
      const out = new Float32Array(Math.round(seconds * rate));
      for (let i = 0; i < out.length; i++) out[i] = fn(i / rate, i);
      return out;
    }
    function mixIn(out, part, at, gain) {
      const from = Math.round(at * rate), n = Math.min(part.length, out.length - from);
      for (let i = 0; i < n; i++) out[from + i] += part[i] * gain;
      return out;
    }
    /** For sounds that end: the peak as asked, and silent at both ends, so they never click. */
    function shot(out, peak = 0.9) {
      let top = 1e-6;
      const n = out.length, fall = Math.min(n >> 2, Math.round(rate * 0.012));
      for (let i = 0; i < 10; i++) out[i] *= i / 10;
      for (let i = 0; i < fall; i++) out[n - 1 - i] *= i / fall;
      for (const v of out) top = Math.max(top, Math.abs(v));
      for (let i = 0; i < n; i++) out[i] *= peak / top;
      return out;
    }
    /** For sounds that go round: the tail is blended into the beginning, and the loudness is as asked. */
    function round(raw, seconds, rms) {
      const n = Math.round(seconds * rate), fade = raw.length - n, out = raw.slice(0, n);
      for (let i = 0; i < fade; i++) { const t = i / fade * Math.PI / 2; out[i] = raw[i] * Math.sin(t) + raw[n + i] * Math.cos(t); }
      let sum = 0;
      for (const v of out) sum += v * v;
      const k = rms / Math.sqrt(sum / n + 1e-12);
      for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * k / 0.9) * 0.9;
      return out;
    }

    // --- The ball
    /**
     * The ball against something. modes: [hertz, loud, seconds] of what rings, body: the same for the wood
     * under it, snap: the first touch, as [loud, hertz, seconds] of noise.
     */
    function knock(long, modes, body, snap, seed) {
      const r = random(seed), f = filter(snap[1], 0.9);
      return shot(make(long, t => {
        let v = f.go(r()).band * snap[0] * decay(t, snap[2]) + Math.sin(TAU * body[0] * t * (1 + 0.35 * decay(t, 0.012))) * body[1] * decay(t, body[2]);
        for (const [hz, loud, s] of modes) v += Math.sin(TAU * hz * t) * loud * decay(t, s);
        return v;
      }));
    }
    /** A racket: rubber takes the edge off, and a harder stroke gets through to the wood. hard 0..2 */
    function racket(hz, hard) {
      const up = 1 + hard * 0.05;
      return () => knock(0.13 + hard * 0.02, [[hz * up, 1, 0.017], [hz * 2.27 * up, 0.2 + hard * 0.28, 0.008 + hard * 0.001], [hz * 3.9 * up, 0.05 + hard * 0.24, 0.004 + hard * 0.0005]],
        [hz * 0.27, 0.3 + hard * 0.12, 0.02 + hard * 0.004], [0.35 + hard * 1.1, 1900 + hard * 1300, 0.0035 + hard * 0.0012], 11 + hard + Math.round(hz));
    }
    /** Rubber brushing the ball. */
    function brush(from, to, long, seed) {
      const r = random(seed), f = filter(from, 2.2);
      return shot(make(long, (t, i) => { if (i % 16 === 0) f.to(from + (to - from) * t / long, 2.2); return f.go(r()).band * Math.sin(Math.PI * Math.min(1, t / long)) ** 0.7 * (1 - 0.5 * t / long); }));
    }
    /** What the room says to a hit: seconds, how dark, and an echo that many seconds later. */
    function tail(long, dark, echo, seed) {
      const r = random(seed), f = filter(dark, 0.6);
      return shot(make(long + echo, (t, i) => {
        const at = t - echo;
        if (i % 32 === 0) f.to(dark * (0.35 + 0.65 * decay(Math.max(0, at), long * 0.3)), 0.6);
        const x = r();
        return at < 0 ? 0 : f.go(x).band * Math.min(1, at / 0.012) * decay(at, long * 0.2);
      }));
    }

    // --- People
    const VOWELS = { a: [760, 1220], e: [520, 1850], o: [440, 820], u: [330, 760], i: [320, 2150] };
    /** One mouth: a buzz through two formants. go(pitch) gives a sample; say(vowel) moves it. */
    function mouth(vowel, seed) {
      const r = random(seed), size = 1 + r() * 0.12, one = filter(500, 5), two = filter(1500, 7);
      let p = (r() + 1) / 2;
      const o = { say(v) { one.to(VOWELS[v][0] * size, 5); two.to(VOWELS[v][1] * size, 7); }, go(hz) { p += hz / rate; if (p > 1) p -= 1; const x = (1 - p) ** 3 - 0.25 + r() * 0.05; return one.go(x).band + two.go(x).band * 0.55; } };
      o.say(vowel);
      return o;
    }
    /** Many people making one sound. pitch(t) is times their own, loud(t) how loud, spread: seconds between the first and the last. */
    function chorus(seconds, count, vowels, pitch, loud, spread, seed) {
      const out = new Float32Array(Math.round(seconds * rate)), r = random(seed);
      for (let k = 0; k < count; k++) {
        const m = mouth(vowels[k % vowels.length], seed + k * 7), hz = (k % 2 ? 235 : 135) * (1 + r() * 0.2), late = Math.abs(r()) * spread, wob = 4.5 + r(), own = 0.6 + 0.4 * Math.abs(r());
        mixIn(out, make(seconds - late, t => m.go(hz * pitch(t) * (1 + 0.012 * Math.sin(TAU * wob * t))) * loud(t) * own), late, 1);
      }
      return out;
    }
    /** Talk nobody can follow: syllables, pauses, everybody for themselves. */
    function babble(seconds, count, seed) {
      const out = new Float32Array(Math.round(seconds * rate)), names = Object.keys(VOWELS);
      for (let k = 0; k < count; k++) {
        const r = random(seed + k * 13), m = mouth('a', seed + k), hz = (k % 2 ? 205 : 115) * (1 + r() * 0.18), own = 0.45 + 0.55 * Math.abs(r());
        let left = 0, long = 1, loud = 0, tone = 1;
        for (let i = 0; i < out.length; i++) {
          if (left <= 0) {
            long = left = Math.round(rate * (0.13 + 0.09 * r()));
            loud = r() > 0.35 ? 0 : 0.55 + 0.45 * Math.abs(r());
            tone = 1 + r() * 0.13;
            m.say(names[Math.floor((r() * 0.5 + 0.5) * 4.99)]);
          }
          const s = Math.sin(Math.PI * (1 - left / long));
          left -= 1;
          out[i] += m.go(hz * tone) * loud * s * own;
        }
      }
      return out;
    }
    function clapping(seconds, often, seed) {
      const r = random(seed), out = new Float32Array(Math.round(seconds * rate)), hands = [];
      for (let k = 0; k < 10; k++) { const f = filter(850 + 1500 * Math.abs(r()), 1.3), s = 0.005 + 0.005 * Math.abs(r()); hands.push(make(0.05, t => f.go(r()).band * (decay(t, s) + 0.5 * decay(Math.abs(t - 0.009), 0.002)))); }
      for (let k = 0; k < seconds * often; k++) mixIn(out, hands[k % 10], (r() * 0.5 + 0.5) * (seconds - 0.05), 0.35 + 0.65 * Math.abs(r()));
      return out;
    }

    // --- Tunes: a vibraphone and a soft bass, late in the evening, in A
    const vibes = (hz, long) => make(long, t => Math.min(1, t / 0.003) * (1 - 0.13 * Math.sin(TAU * 5.4 * t)) * (Math.sin(TAU * hz * t) * decay(t, long * 0.3) + 0.22 * Math.sin(TAU * hz * 4 * t) * decay(t, long * 0.07) + 0.07 * Math.sin(TAU * hz * 9.2 * t) * decay(t, 0.02)));
    const bass = (hz, long) => make(long, t => { let v = 0; for (let k = 1; k < 6; k++) v += Math.sin(TAU * hz * k * t) / k * decay(t, long * 0.32 / k ** 0.6); return v * Math.min(1, t / 0.005); });
    /** notes: [when, midi, how long, how loud]; below 57 the bass plays. */
    function tune(seconds, notes, more) {
      const out = new Float32Array(Math.round(seconds * rate));
      for (const [at, m, long, loud = 1] of notes) mixIn(out, (m < 57 ? bass : vibes)(midi(m), long), at, loud);
      if (more) more(out);
      return shot(out);
    }
    /** Brushes and finger snaps, off the beat. */
    function snaps(out, times, loud) {
      const r = random(91), f = filter(2100, 3), snap = make(0.09, t => f.go(r()).band * decay(t, 0.012) + Math.sin(TAU * 1500 * t) * 0.25 * decay(t, 0.006));
      for (const at of times) mixIn(out, snap, at, loud);
    }

    const BAKE = {
      // Forehand round and low, backhand higher and drier: the ear learns which is which.
      fh0: racket(800, 0), fh1: racket(800, 1), fh2: racket(800, 2),
      bh0: racket(1040, 0), bh1: racket(1040, 1), bh2: racket(1040, 2),
      tap: () => knock(0.12, [[880, 1, 0.02], [2010, 0.22, 0.01]], [240, 0.2, 0.015], [0.2, 2200, 0.003], 21),
      block: () => knock(0.12, [[640, 1, 0.014], [1390, 0.2, 0.006]], [190, 0.35, 0.026], [0.3, 1100, 0.004], 22),
      smash: () => knock(0.24, [[930, 1, 0.02], [2250, 0.75, 0.013], [4100, 0.5, 0.008]], [118, 0.7, 0.045], [3.6, 3900, 0.01], 23),
      edge: () => { const clack = knock(0.12, [[1660, 1, 0.017], [2530, 0.7, 0.012], [4260, 0.5, 0.008]], [420, 0.3, 0.01], [0.9, 5200, 0.003], 24), out = new Float32Array(Math.round(0.16 * rate)); mixIn(out, clack, 0, 1); return shot(mixIn(out, clack, 0.021, 0.55)); },
      brushUp: () => brush(2300, 5600, 0.075, 25),
      brushDown: () => brush(4400, 1500, 0.095, 26),
      /** Met exactly right: something sings along, very softly. */
      sweet: () => shot(make(0.42, t => Math.min(1, t / 0.004) * (Math.sin(TAU * midi(93) * t) + 0.5 * Math.sin(TAU * midi(100) * t)) * decay(t, 0.09))),
      table: () => knock(0.11, [[1230, 1, 0.01], [2790, 0.5, 0.006], [5000, 0.24, 0.003]], [330, 0.45, 0.02], [0.6, 5200, 0.002], 27),
      floor: () => knock(0.1, [[1010, 1, 0.012], [3150, 0.16, 0.004]], [150, 0.4, 0.02], [0.25, 1800, 0.004], 28),
      net: () => { const r = random(29), f = filter(780, 0.8); return shot(make(0.26, t => f.go(r()).band * decay(t, 0.03) * 1.2 + Math.sin(TAU * (104 + 30 * decay(t, 0.03)) * t) * decay(t, 0.055) * (1 + 0.4 * Math.sin(TAU * 31 * t)) + 0.2 * Math.sin(TAU * 312 * t) * decay(t, 0.03))); },
      cord: () => { const r = random(30), f = filter(3000, 1.2); return shot(make(0.2, t => Math.sin(TAU * 1480 * t) * decay(t, 0.012) + 0.7 * Math.sin(TAU * 196 * t) * decay(t, 0.045) * (1 + 0.5 * Math.sin(TAU * 38 * t)) + f.go(r()).band * decay(t, 0.006) * 0.6)); },
      toss: () => { const r = random(31), f = filter(700, 1.6); return shot(make(0.17, (t, i) => { if (i % 16 === 0) f.to(600 + 5200 * t, 1.6); return f.go(r()).band * Math.sin(Math.PI * Math.min(1, t / 0.17)) ** 2; })); },
      tailHall: () => tail(0.75, 1500, 0.018, 32),
      tailRoof: () => tail(0.3, 1000, 0.17, 33),

      count: () => tune(0.5, [[0, 69, 0.45]]),
      go: () => tune(0.9, [[0, 81, 0.85], [0, 76, 0.8, 0.7], [0, 73, 0.8, 0.5], [0, 45, 0.6, 0.6]]),
      point0: () => tune(0.95, [[0, 76, 0.4, 0.8], [0.08, 81, 0.5, 0.9], [0.16, 85, 0.75], [0.16, 45, 0.5, 0.5]]),
      point1: () => tune(0.95, [[0, 78, 0.4, 0.8], [0.08, 81, 0.5, 0.9], [0.16, 88, 0.75], [0.16, 50, 0.5, 0.5]]),
      point2: () => tune(1.05, [[0, 73, 0.4, 0.8], [0.08, 76, 0.4, 0.8], [0.16, 81, 0.5, 0.9], [0.24, 90, 0.75, 0.9], [0.24, 42, 0.5, 0.5]]),
      lost: () => tune(0.75, [[0, 71, 0.4, 0.7], [0.13, 66, 0.6, 0.8], [0.13, 47, 0.5, 0.4]]),
      /** The same on the phone's small speaker, short, so it is no echo of the TV. */
      mine: () => tune(0.42, [[0, 88, 0.25, 0.7], [0.06, 93, 0.36]]),
      theirs: () => tune(0.4, [[0, 78, 0.3, 0.9], [0.09, 73, 0.32]]),
      /** Two heartbeats and a chord that wants to go on. */
      matchPoint: () => tune(1.7, [[0, 81, 0.5, 0.35], [0.5, 74, 1.1, 0.5], [0.52, 76, 1.1, 0.5], [0.54, 81, 1.1, 0.6]], out => { for (const [at, g] of [[0, 1], [0.17, 0.7], [0.62, 1], [0.79, 0.7]]) mixIn(out, make(0.2, t => (Math.sin(TAU * (56 * t + 1.1 * (1 - decay(t, 0.02)))) + 0.35 * Math.sin(TAU * 168 * t) * decay(t, 0.03)) * decay(t, 0.055)), at, g * 1.1); }),
      deuce: () => tune(1.1, [[0, 74, 0.3, 0.8], [0.13, 74, 0.3, 0.8], [0.32, 78, 0.7, 0.8], [0.32, 81, 0.7, 0.8], [0.32, 50, 0.6, 0.6]]),
      ace: () => tune(1.1, [[0, 81, 0.3, 0.7], [0.06, 85, 0.3, 0.7], [0.12, 88, 0.3, 0.8], [0.18, 93, 0.8], [0.18, 45, 0.5, 0.5]]),
      win: () => tune(4.1, [[0, 69, 0.4, 0.8], [0, 45, 0.4, 0.8], [0.17, 73, 0.4, 0.8], [0.34, 76, 0.4, 0.8], [0.51, 81, 0.6], [0.51, 52, 0.4, 0.7], [0.85, 78, 0.4, 0.8], [1.02, 81, 0.4, 0.9], [1.02, 50, 0.4, 0.8], [1.19, 83, 0.4, 0.9], [1.36, 85, 0.7], [1.36, 76, 0.6, 0.5], [1.53, 52, 0.4, 0.8],
        [1.87, 83, 0.3, 0.9], [2.04, 85, 2, 0.9], [2.04, 81, 2, 0.7], [2.04, 78, 2, 0.6], [2.04, 73, 2, 0.6], [2.04, 45, 1.6, 1], [2.21, 88, 1.7, 0.4], [2.38, 93, 1.6, 0.35]], out => snaps(out, [0.34, 1.02, 1.7, 2.38], 0.8)),
      goodGame: () => tune(2.6, [[0, 76, 0.7, 0.8], [0, 50, 0.7, 0.7], [0.24, 74, 0.7, 0.7], [0.48, 69, 0.8, 0.8], [0.8, 73, 1.7, 0.7], [0.8, 68, 1.7, 0.6], [0.8, 64, 1.7, 0.7], [0.8, 45, 1.4, 0.8]]),

      clap: () => round(clapping(3.5, 150, 41), 3, 0.13),
      cheer: () => { const r = random(45), air = filter(2500, 0.7); return shot(chorus(2.5, 18, ['e', 'a', 'a', 'o'], t => 1.15 + 0.55 * ramp(t, 0, 0.35) - 0.35 * ramp(t, 0.7, 2.3), t => ramp(t, 0, 0.14) * (1 - ramp(t, 0.6, 2.15)), 0.3, 42).map((v, i) => { const t = i / rate; return v + air.go(r()).band * 0.9 * ramp(t, 0.02, 0.3) * (1 - ramp(t, 0.5, 2)); })); },
      whistle: () => { let p = 0; return shot(make(0.55, t => { p += TAU * (1900 + 900 * ramp(t, 0, 0.16) - 700 * ramp(t, 0.24, 0.5)) / rate; return Math.sin(p) * ramp(t, 0, 0.04) * (1 - ramp(t, 0.4, 0.55)); })); },
      ooh: () => shot(chorus(1.5, 16, ['o', 'u', 'o'], t => 1.3 + 0.12 * ramp(t, 0, 0.2) - 0.35 * ramp(t, 0.25, 1.2), t => ramp(t, 0, 0.16) * (1 - ramp(t, 0.35, 1.25)), 0.14, 43)),
      /** They hold their breath, and not quite silently. */
      hush: () => round(chorus(6, 10, ['a', 'o', 'e'], t => 1.2 + 0.1 * Math.sin(t * 1.3), t => 0.75 + 0.25 * Math.sin(t * 2.1), 0, 44).map((v, i, all) => v + (all[i - 1] || 0)), 5.2, 0.13),

      hall: () => { const r = random(51), air = filter(170, 0.6), talk = babble(9, 8, 52), dull = filter(1500, 0.6); return round(talk.map(v => dull.go(v).low + air.go(r()).low * 0.35), 8.2, 0.12); },
      rooftop: () => {
        const r = random(53), low = filter(170, 0.6), pass = filter(480, 0.8), L = 11;
        return round(make(L + 1, t => {
          const x = r(), car = Math.max(0, Math.sin(TAU * (t + 1) / L)) ** 4 + 0.7 * Math.max(0, Math.sin(TAU * (t / L * 2 + 0.55))) ** 6;
          return low.go(x).low + pass.go(x).band * car * 0.4 + 0.03 * Math.sin(TAU * 100 * t) * (1 + 0.2 * Math.sin(TAU * t / L * 3));
        }), L, 0.12);
      },
      beach: () => {
        const r = random(54), f = filter(500, 0.6), low = filter(130, 0.7), L = 11;
        return round(make(L + 1, (t, i) => {
          let sea = 0;
          for (const [at, long, g] of [[1.5, 1.3, 1], [5.4, 1.7, 0.75], [8.6, 1.2, 0.9]]) { let d = t - at; d -= L * Math.round(d / L); sea += g * (d < 0 ? Math.exp(-d * d / (0.5 * long)) : decay(d, long)); }
          if (i % 32 === 0) f.to(380 + sea * 1500, 0.6);
          const x = r();
          return f.go(x).low * (0.12 + sea * 0.9) + low.go(x).low * 0.5;
        }), L, 0.12);
      },
      gull: () => { let p = 0; return shot(make(1.25, t => { let v = 0; for (const [at, long, f] of [[0, 0.3, 1500], [0.4, 0.22, 1650], [0.7, 0.2, 1560], [0.97, 0.24, 1420]]) { const k = (t - at) / long; if (k >= 0 && k < 1) { p += TAU * f * (0.82 + 0.55 * Math.sin(Math.PI * Math.min(1, k * 1.15)) ** 0.7 + 0.02 * Math.sin(t * 260)) / rate; v = (Math.sin(p) + 0.6 * Math.sin(2 * p) + 0.25 * Math.sin(3 * p)) * Math.sin(Math.PI * k) ** 0.6; } } return v; })); },
      /** A car far below. */
      horn: () => { const f = filter(620, 0.8); return shot(make(1, t => { const on = Math.min(1, t / 0.03) * (t < 0.16 ? 1 : t < 0.26 ? decay(t - 0.16, 0.02) : Math.min(1, (t - 0.26) / 0.03) * (t < 0.62 ? 1 : decay(t - 0.62, 0.08))); let v = 0; for (const hz of [349, 440]) for (let k = 1; k < 5; k++) v += Math.sin(TAU * hz * k * t + k) / k; return f.go(v * on).low; })); },
    };
    const DULL = new Set(['cheer', 'ooh', 'hush', 'hall', 'rooftop', 'beach', 'gull', 'horn']);
    function bake(name) { rate = DULL.has(name) ? FAR : FINE; return { data: BAKE[name](), rate }; }
    return { BAKE, bake };
  }

  window.SH_PONG_SOUNDS = { kitchen };
})();
