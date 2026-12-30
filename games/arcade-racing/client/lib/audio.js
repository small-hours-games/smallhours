// Small Hours Racing: everything that is heard. The engines are recordings (engine.js); until they are loaded,
// or without them, an engine made of oscillators plays. All other sounds are worked out here in code (BAKE), once
// each, into short buffers: playing one costs next to nothing, so a weak TV chip can have many of them.
//
// Three roads lead to the speaker: engines (their own compressor, so nothing else ever pushes them down),
// effects, and the map's ambience with the music. A limiter and a soft ceiling stand at the end.
(function () {
  'use strict';
  const CLIPS = window.SH?.gameFile?.('arcade-racing', 'sounds/') || '/games/arcade-racing/sounds/';
  // ---------------------------------------------------------------- the sounds, as numbers
  // Plain arithmetic, so tests can check them without a browser. Every sound is a Float32Array at RATE.
  // The whole function is also sent to a worker as text, so it uses nothing from outside itself.
  function kitchen() {
    const RATE = 24000, TAU = Math.PI * 2;
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
    const ramp = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const midi = m => 440 * 2 ** ((m - 69) / 12);

    function random(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2147483648 - 1; }; }

    /** A filter that may move while it runs: after go(x), low and band hold what it lets through. */
    function filter(f, q) {
      let a = 0, b = 0, g, k, d;
      const o = { low: 0, band: 0, high: 0 };
      o.to = (freq, res) => { g = Math.tan(Math.PI * clamp(freq, 10, RATE * 0.45) / RATE); k = 1 / (res || q); d = 1 / (1 + g * (g + k)); };
      o.go = x => { o.high = (x - (g + k) * a - b) * d; o.band = g * o.high + a; a = g * o.high + o.band; o.low = g * o.band + b; b = g * o.band + o.low; o.band *= k; return o; };
      o.to(f, q);
      return o;
    }

    /** seconds of sound from fn(t, i). */
    function make(seconds, fn) {
      const out = new Float32Array(Math.round(seconds * RATE));
      for (let i = 0; i < out.length; i++) out[i] = fn(i / RATE, i);
      return out;
    }
    function mixIn(out, part, at, gain) {
      const from = Math.round(at * RATE), n = Math.min(part.length, out.length - from);
      for (let i = 0; i < n; i++) out[from + i] += part[i] * gain;
    }
    /** For sounds that end: as loud as asked, and silent at both ends, so they never click. */
    function shot(out, peak = 0.9) {
      let top = 1e-6;
      const n = out.length, rise = 24, fall = Math.min(n >> 2, 360);
      for (let i = 0; i < rise; i++) out[i] *= i / rise;
      for (let i = 0; i < fall; i++) out[n - 1 - i] *= i / fall;
      for (const v of out) top = Math.max(top, Math.abs(v));
      for (let i = 0; i < n; i++) out[i] *= peak / top;
      return out;
    }
    /** For sounds that go round: the tail is blended into the beginning, and the average loudness is as asked. */
    function round(raw, seconds, rms = 0.2) {
      const n = Math.round(seconds * RATE), fade = raw.length - n, out = raw.slice(0, n);
      for (let i = 0; i < fade; i++) { const t = i / fade * Math.PI / 2; out[i] = raw[i] * Math.sin(t) + raw[n + i] * Math.cos(t); }
      return even(out, rms);
    }
    function even(out, rms) {
      let sum = 0, top = 0;
      for (const v of out) sum += v * v;
      const k = rms / Math.sqrt(sum / out.length + 1e-12);
      for (let i = 0; i < out.length; i++) { out[i] *= k; top = Math.max(top, Math.abs(out[i])); }
      if (top > 0.95) for (let i = 0; i < out.length; i++) { const v = out[i], a = Math.abs(v); if (a > 0.7) out[i] = Math.sign(v) * (0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25)); }
      return out;
    }
    const decay = (t, s) => Math.exp(-t / s);

    /** Rubber singing over tarmac. rough: how much it chatters. */
    function squeal(f, rough, seed) {
      const r = random(seed), slow = filter(9, 0.7), chat = filter(38, 0.8), air = filter(f * 1.9, 1.6);
      let p = 0;
      return round(make(1.75, t => {
        const wander = slow.go(r()).low, shake = chat.go(r()).low;
        p += TAU * f / RATE * (1 + wander * 1.6 + shake * rough * 1.1 + 0.012 * Math.sin(t * 31));
        const body = Math.sin(p) + 0.55 * Math.sin(2 * p + 0.6) + 0.3 * Math.sin(3 * p + 1.9) + 0.13 * Math.sin(5 * p);
        return body * clamp(0.8 + shake * rough * 24, 0.1, 1.7) + air.go(r()).band * (0.7 + rough);
      }), 1.5);
    }
    /** Loose stuff under the tyres: many small grains over a soft bed. */
    function grains({ often, f, spread, long, bed, bedF, seed, q = 2 }) {
      const r = random(seed), under = filter(bedF, 0.7), body = [0, 1, 2].map(k => filter(f * (1 + (k - 1) * spread), q));
      let hit = 0, which = 0;
      return round(make(1.75, () => {
        if (r() * 0.5 + 0.5 < often / RATE) { hit = 0.5 + 0.5 * Math.abs(r()); which = Math.floor((r() * 0.5 + 0.5) * 2.99); }
        hit *= 1 - 1 / (long * RATE);
        const x = r() * hit;
        let sum = under.go(r()).low * bed;
        for (let k = 0; k < 3; k++) sum += body[k].go(k === which ? x : 0).band;
        return sum;
      }), 1.5, 0.17);
    }
    /** Something hit something. low: the body's note, snap: how much rattle, long: seconds. */
    function hit(low, snap, long, seed, parts = []) {
      const r = random(seed), f = filter(1500, 0.8), f2 = filter(3400, 1.2);
      let p = 0;
      return shot(make(long, t => {
        p += TAU * low * (1 + 1.9 * decay(t, 0.03)) / RATE;
        const x = r();
        let v = Math.sin(p) * decay(t, long * 0.24) + 0.4 * Math.sin(p * 2.02) * decay(t, long * 0.12) + (f.go(x).low * 1.2 + f2.go(x).band * 0.8) * snap * decay(t, long * 0.09 + snap * 0.02);
        for (const [freq, loud, s] of parts) v += Math.sin(TAU * freq * t) * loud * decay(t, s);
        return v;
      }));
    }
    /** One bang from the exhaust. */
    function pop(low, bright, seed) {
      const r = random(seed), f = filter(bright, 1.1);
      return shot(make(0.11, t => (f.go(r()).band * 1.3 + f.low * 0.7) * decay(t, 0.013) + Math.sin(TAU * low * t * (1 + 0.6 * decay(t, 0.01))) * decay(t, 0.024) * 0.9));
    }
    const brass = (f, long, bright = 1) => make(long + 0.14, t => {
      const open = (1 - decay(t, 0.028)) * bright, env = Math.min(1, t / 0.012) * (t < long ? 1 - 0.3 * t / long : 0.7 * decay(t - long, 0.04)), w = TAU * f * t + 0.12 * Math.sin(t * 34) * Math.min(1, t * 2);
      return env * (Math.sin(w) + 0.62 * open * Math.sin(2 * w) + 0.42 * open * Math.sin(3 * w) + 0.24 * open * open * Math.sin(4 * w) + 0.13 * open * open * Math.sin(5 * w));
    });
    const chime = (f, long) => make(long, t => Math.min(1, t / 0.002) * (Math.sin(TAU * f * t) * decay(t, long * 0.3) + 0.35 * Math.sin(TAU * f * 2 * t) * decay(t, long * 0.18) + 0.16 * Math.sin(TAU * f * 5.4 * t) * decay(t, long * 0.05)));
    /** notes: [when, midi, how long, how loud] */
    function tune(seconds, notes, voice = brass) {
      const out = new Float32Array(Math.round(seconds * RATE));
      for (const [at, m, long, gain = 1] of notes) mixIn(out, voice(midi(m), long), at, gain);
      return shot(out);
    }
    /** Air let go: a sweep of noise, a jet under it, and for the bigger ones a rising chord. */
    function whoosh(long, tier) {
      const r = random(90 + tier), f = filter(400, 1.1), low = filter(170 + tier * 25, 1.5), notes = [57, 64, 69, 73].slice(0, tier + 1).map(midi);
      return shot(make(long + 0.25, (t, i) => {
        if (i % 16 === 0) f.to(420 + (2100 + tier * 500) * (1 - decay(t, 0.12)) - 1300 * ramp(t, long * 0.4, long + 0.25), 1.1);
        const x = r(), env = Math.min(1, t / 0.018) * (0.3 + 0.7 * decay(t, 0.22)) * (1 - ramp(t, long * 0.55, long + 0.25));
        let sing = 0;
        for (const n of notes) sing += Math.sin(TAU * n * (t + 0.16 * (t * t / (t + 0.3)))) * 0.16;
        return env * (f.go(x).band * 0.85 + low.go(x).band * 1.5 + sing) + Math.sin(TAU * 52 * t) * decay(t, 0.09) * 0.7 * (0.5 + tier * 0.25);
      }));
    }

    // --- The music: eight bars of sleepy funk in A minor, 96 beats a minute, in two layers.
    const STEP = 60 / 96 / 4, BARS = 8;
    const CHORDS = [[45, [60, 64, 67, 71]], [50, [60, 64, 66, 69]], [41, [57, 60, 64, 67]], [40, [59, 62, 67, 69]]];
    function song(layer) {
      const n = Math.round(BARS * 16 * STEP * RATE), out = new Float32Array(n), notes = new Map(), r = random(7);
      const once = (key, fn) => notes.get(key) || notes.set(key, shot(fn(), 1)).get(key);
      const put = (bar, step, part, gain) => {
        let i = Math.round((bar * 16 + step + (step % 2 ? 0.2 : 0)) * STEP * RATE);
        for (const v of part) { out[i++ % n] += v * gain; }                  // what rings past the end is heard at the start
      };
      const keys = m => once('k' + m, () => make(0.9, t => { const w = TAU * midi(m) * t; return Math.sin(w + 1.3 * decay(t, 0.16) * Math.sin(w)) * decay(t, 0.28) * (1 + 0.15 * Math.sin(t * 30)); }));
      const bass = m => once('b' + m, () => make(0.34, t => { let v = 0; for (let k = 1; k < 7; k++) v += Math.sin(TAU * midi(m) * k * t) / k * decay(t, 0.22 / k ** 0.8); return v; }));
      const bell = m => once('p' + m, () => chime(midi(m), 0.4));
      const hiss = (key, f, long) => once(key, () => { const h = filter(f, 1); return make(long * 6, t => h.go(r()).high * decay(t, long)); });
      const kick = once('kick', () => make(0.22, t => Math.sin(TAU * (58 * t + 3.2 * (1 - decay(t, 0.025)))) * decay(t, 0.07)));
      const rim = once('rim', () => { const h = filter(1900, 1.4); return make(0.16, t => h.go(r()).band * decay(t, 0.035) + Math.sin(TAU * 420 * t) * decay(t, 0.014)); });
      for (let bar = 0; bar < BARS; bar++) {
        const [root, chord] = CHORDS[bar >> 1], odd = bar % 2;
        if (!layer) {
          for (const [s, up, g] of odd ? [[0, 12, 0.8], [3, 0, 1], [6, 7, 0.7], [8, 10, 0.8], [11, 12, 0.9], [14, 10, 0.6]] : [[0, 12, 1], [3, 12, 0.5], [6, 24, 0.6], [10, 12, 0.9], [13, 19, 0.6]]) put(bar, s, bass(root + up), g * 0.36);
          for (const s of odd ? [3, 9, 14] : [2, 11]) for (const m of chord) put(bar, s, keys(m), 0.1);
          for (const [s, g] of [[0, 1], [7, 0.35], [10, 0.8]]) put(bar, s, kick, g * 0.4);
          for (const s of [4, 12]) put(bar, s, rim, 0.17);
          for (let s = 0; s < 16; s += 2) put(bar, s, hiss('hat', 6500, 0.016), s % 4 ? 0.085 : 0.045);
        } else {
          for (let s = 0; s < 16; s += 1) put(bar, s, hiss('shake', 5200, 0.012), s % 4 === 2 ? 0.12 : 0.06);
          for (const s of [0, 4, 8, 12]) put(bar, s, kick, 0.3);
          for (const s of [4, 12]) put(bar, s, hiss('clap', 1500, 0.035), 0.17);
          [0, 2, 3, 1, 2, 3, 0, 2, 1, 3].forEach((k, j) => put(bar, [0, 2, 3, 5, 6, 8, 10, 11, 13, 14][j], bell(chord[k] + 12 + (j > 7 ? 12 : 0)), 0.1));
          for (const s of odd ? [6, 7, 14, 15] : [6, 14]) put(bar, s, bass(root + 24), 0.17);
        }
      }
      return even(out, layer ? 0.07 : 0.1);
    }

    const BAKE = {
      count: () => tune(0.42, [[0, 69, 0.13], [0, 57, 0.13, 0.5]]),
      go: () => {
        const out = new Float32Array(Math.round(1.5 * RATE)), r = random(5), f = filter(900, 0.8);
        for (const [m, g] of [[57, 0.5], [69, 0.6], [73, 0.45], [76, 0.45], [81, 0.5]]) mixIn(out, brass(midi(m), 0.75), 0, g);
        mixIn(out, make(1.4, t => Math.sin(TAU * (46 * t + 4 * (1 - decay(t, 0.04)))) * decay(t, 0.24) * 1.5 + f.go(r()).band * decay(t, 0.4) * 0.8 * Math.min(1, t * 60)), 0, 1);
        return shot(out);
      },
      lap: () => tune(0.8, [[0, 76, 0.5], [0.09, 81, 0.6]], chime),
      lastLap: () => tune(1.7, [[0, 69, 0.08], [0.13, 72, 0.08], [0.26, 76, 0.08], [0.39, 81, 0.3], [0.39, 76, 0.3, 0.6], [0.78, 79, 0.08], [0.91, 81, 0.55], [0.91, 73, 0.55, 0.6], [0.91, 69, 0.55, 0.6]]),
      first: () => tune(3.1, [[0, 69, 0.1], [0.14, 69, 0.1], [0.28, 69, 0.1], [0.42, 74, 0.32], [0.42, 69, 0.32, 0.6], [0.78, 73, 0.1], [0.92, 74, 0.1], [1.06, 76, 0.32], [1.06, 71, 0.32, 0.6],
        [1.45, 81, 1.4], [1.45, 76, 1.4, 0.7], [1.45, 73, 1.4, 0.7], [1.45, 57, 1.4, 0.8], [1.6, 88, 1.1, 0.25], [1.75, 93, 0.9, 0.18]]),
      podium: () => tune(2.1, [[0, 69, 0.1], [0.14, 73, 0.1], [0.28, 76, 0.28], [0.62, 74, 0.1], [0.76, 76, 1.1], [0.76, 73, 1.1, 0.7], [0.76, 69, 1.1, 0.7]]),
      home: () => tune(1.3, [[0, 69, 0.14, 0.8], [0.18, 71, 0.14, 0.8], [0.36, 73, 0.7], [0.36, 64, 0.7, 0.6]]),
      knock: () => hit(118, 0.5, 0.2, 21, [[410, 0.25, 0.02]]),
      thud: () => hit(66, 0.85, 0.36, 22, [[233, 0.3, 0.04]]),
      crash: () => hit(47, 1.5, 0.62, 23, [[517, 0.22, 0.07], [781, 0.16, 0.05], [1130, 0.1, 0.05]]),
      land: () => { const out = new Float32Array(Math.round(0.42 * RATE)); mixIn(out, hit(58, 0.35, 0.32, 24), 0, 1); mixIn(out, hit(82, 0.5, 0.2, 25), 0.085, 0.45); return shot(out); },
      shift: () => hit(92, 0.9, 0.09, 26, [[1240, 0.2, 0.008]]),
      pop0: () => pop(105, 900, 31), pop1: () => pop(135, 1500, 32), pop2: () => pop(88, 650, 33),
      boost1: () => whoosh(0.9, 1), boost2: () => whoosh(1.6, 2), boost3: () => whoosh(2.4, 3),
      /** The turbo lets go: stu-tu-tu-tu, slower and softer. */
      flutter: () => { const r = random(41), f = filter(2300, 1.3); let p = 0; return shot(make(0.5, (t, i) => { p += (31 - t * 22) / RATE; if (i % 16 === 0) f.to(2500 - t * 2600, 1.3); return f.go(r()).band * (0.12 + Math.max(0, Math.cos(TAU * p)) ** 3) * decay(t, 0.17); })); },
      tick: () => shot(make(0.05, t => (Math.sin(TAU * 880 * t) + 0.3 * Math.sin(TAU * 2640 * t)) * decay(t, 0.011))),
      tier: () => tune(0.55, [[0, 69, 0.3, 0.7], [0.05, 76, 0.45]], chime),
      overtake: () => shot(make(0.24, t => { const f = t < 0.08 ? 660 : 990; return (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * f * 2 * t)) * (t < 0.08 ? Math.min(1, (0.08 - t) / 0.006) : Math.min(1, (t - 0.08) / 0.004) * decay(t - 0.08, 0.05)); })),
      slip: () => { const r = random(43), f = filter(500, 2.2); return shot(make(0.6, (t, i) => { if (i % 16 === 0) f.to(380 + 1500 * ramp(t, 0, 0.5), 2.2); return f.go(r()).band * ramp(t, 0, 0.25) * (1 - ramp(t, 0.4, 0.6)); })); },
      putBack: () => { let p = 0; return shot(make(0.4, t => { p += TAU * (330 + 700 * ramp(t, 0, 0.3)) / RATE; return Math.sin(p) * Math.min(1, t * 40) * (1 - ramp(t, 0.2, 0.4)); })); },
      beam: () => { let p = 0; return shot(make(1.3, t => { p += TAU * (260 + 620 * ramp(t, 0, 1.1) + 95 * Math.sin(TAU * 8.5 * t)) / RATE; return (Math.sin(p) + 0.35 * Math.sin(2 * p)) * Math.min(1, t * 20) * (1 - ramp(t, 0.8, 1.3)); })); },

      noise: () => { const r = random(3); return make(2, r); },
      squealA: () => squeal(840, 0.35, 51), squealB: () => squeal(560, 0.9, 52), squealC: () => squeal(1080, 0.6, 53),
      grass: () => grains({ often: 420, f: 1500, spread: 0.5, long: 0.004, bed: 1.5, bedF: 420, seed: 61 }),
      gravel: () => grains({ often: 260, f: 2300, spread: 0.45, long: 0.0025, bed: 1.3, bedF: 260, seed: 62, q: 3 }),
      snow: () => grains({ often: 800, f: 820, spread: 0.4, long: 0.007, bed: 1.1, bedF: 800, seed: 63, q: 1.4 }),
      ice: () => grains({ often: 90, f: 3300, spread: 0.35, long: 0.002, bed: 0.35, bedF: 2600, seed: 64, q: 14 }),
      /** Ten blocks of kerb. */
      kerb: () => { const r = random(65), f = filter(900, 0.9); return even(make(1, t => { const k = (t * 10) % 1 / 10, soft = 1 - decay(k, 0.002); return soft * (Math.sin(TAU * 82 * k) * decay(k, 0.022) * 1.3 + Math.sin(TAU * 205 * k) * decay(k, 0.012) * 0.6 + f.go(r()).band * decay(k, 0.01)) * (1 - ramp(k, 0.08, 0.1)); }), 0.2); },
      scrape: () => { const r = random(66), rough = filter(55, 0.8), b = [[620, 3], [1450, 6], [2350, 9]].map(([f, q]) => filter(f, q)); return round(make(1.75, () => { const x = r() * clamp(0.7 + rough.go(r()).low * 6, 0.1, 2); return b[0].go(x).band + b[1].go(x).band * 0.9 + b[2].go(x).band * 0.7; }), 1.5, 0.17); },
      ufo: () => even(make(1, t => { const w = TAU * 330 * t - 9 * Math.cos(TAU * 5 * t); return Math.sin(w) + 0.4 * Math.sin(2 * w + 1) * (0.6 + 0.4 * Math.sin(TAU * 10 * t)) + 0.5 * Math.sin(w / 2); }), 0.2),

      waves: () => {
        const r = random(71), f = filter(500, 0.6), low = filter(130, 0.7), L = 11;
        return round(make(L + 1, (t, i) => {
          let sea = 0;
          for (const [at, long, g] of [[1.5, 1.3, 1], [5.4, 1.7, 0.75], [8.6, 1.2, 0.9]]) { let d = t - at; d -= L * Math.round(d / L); sea += g * (d < 0 ? Math.exp(-d * d / (0.5 * long)) : decay(d, long)); }
          if (i % 32 === 0) f.to(380 + sea * 1500, 0.6);
          const x = r();
          return f.go(x).low * (0.1 + sea * 0.9) + low.go(x).low * 0.5;
        }), L, 0.13);
      },
      gull: () => { let p = 0; return shot(make(1.25, t => { let v = 0; for (const [at, long, f] of [[0, 0.3, 1500], [0.4, 0.22, 1650], [0.7, 0.2, 1560], [0.97, 0.24, 1420]]) { const k = (t - at) / long; if (k >= 0 && k < 1) { p += TAU * f * (0.82 + 0.55 * Math.sin(Math.PI * Math.min(1, k * 1.15)) ** 0.7 + 0.02 * Math.sin(t * 260)) / RATE; v = (Math.sin(p) + 0.6 * Math.sin(2 * p) + 0.25 * Math.sin(3 * p)) * Math.sin(Math.PI * k) ** 0.6; } } return v; })); },
      horn: () => { const f = filter(1100, 0.7), notes = [57, 61, 64, 66].map(midi); return shot(make(2.3, t => { const on = Math.min(1, t / 0.05) * (t < 0.45 ? 1 : t < 0.62 ? decay(t - 0.45, 0.03) : Math.min(1, (t - 0.62) / 0.05) * (t < 1.7 ? 1 : decay(t - 1.7, 0.14))); let v = 0; for (const n of notes) for (let k = 1; k < 6; k++) v += Math.sin(TAU * n * k * t + k) / k; return f.go(v * on).low; })); },
      city: () => {
        const r = random(72), low = filter(190, 0.6), pass = filter(520, 0.8), L = 10;
        return round(make(L + 1, t => {
          const x = r(), car = Math.max(0, Math.sin(TAU * (t + 1) / L)) ** 4 + 0.7 * Math.max(0, Math.sin(TAU * (t / L * 2 + 0.55))) ** 6;
          const hum = 0.045 * (Math.sin(TAU * 100 * t) + 0.6 * Math.sin(TAU * 200 * t + 1) + 0.3 * Math.sin(TAU * 300.5 * t)) * (1 + 0.2 * Math.sin(TAU * t / L * 3));
          return low.go(x).low + pass.go(x).band * car * 0.35 + hum;
        }), L, 0.13);
      },
      siren: () => { let p = 0; const f = filter(900, 0.7), echo = new Float32Array(Math.round(0.31 * RATE)); let e = 0; return shot(make(6, t => { p += TAU * (610 + 190 * Math.sin(TAU * t / 2.4 - 1.5)) * (1 - 0.03 * ramp(t, 2, 4)) / RATE; const dry = f.go((Math.sin(p) + 0.4 * Math.sin(3 * p)) * Math.sin(Math.PI * Math.min(1, t / 5)) ** 1.5).low, v = dry + echo[e] * 0.5; echo[e] = v; e = (e + 1) % echo.length; return v; })); },
      wind: () => {
        const r = random(73), low = filter(420, 0.7), whistle = filter(620, 9), L = 11;
        return round(make(L + 1, (t, i) => {
          const gust = 0.5 + 0.3 * Math.sin(TAU * t / L) + 0.2 * Math.sin(TAU * t / L * 3 + 2);
          if (i % 32 === 0) { low.to(260 + gust * 420, 0.7); whistle.to(480 + gust * 380 + 60 * Math.sin(TAU * t / L * 5), 9); }
          const x = r();
          return low.go(x).low * (0.4 + gust * 0.6) + whistle.go(x).band * gust * gust * 0.8;
        }), L, 0.13);
      },
      /** Sleigh bells: one, two, one-two-three. */
      bells: () => {
        const out = new Float32Array(Math.round(2.6 * RATE)), jingle = make(0.42, t => { let v = 0; for (const [f, g] of [[2960, 1], [3520, 0.8], [4430, 0.6], [5270, 0.4]]) v += Math.sin(TAU * f * t + f) * g; return v * Math.min(1, t / 0.003) * decay(t, 0.09) * (1 + 0.5 * Math.sin(TAU * 27 * t)); });
        for (const [at, g] of [[0, 1], [0.44, 0.8], [0.88, 1], [1.1, 0.6], [1.32, 0.9], [1.76, 0.5]]) mixIn(out, jingle, at, g);
        return shot(out);
      },
      /** The village church, far down in the valley. */
      church: () => shot(make(3.6, t => { let v = 0; for (const [k, g, s] of [[0.5, 0.6, 1.4], [1, 1, 1], [1.19, 0.6, 0.7], [1.5, 0.4, 0.6], [2, 0.5, 0.45], [2.74, 0.25, 0.25]]) v += Math.sin(TAU * 440 * k * t) * g * decay(t, s); return v * Math.min(1, t / 0.006); })),
      music0: () => song(0),
      music1: () => song(1),
    };
    return { BAKE, RATE, clamp, ramp };
  }
  const { BAKE, RATE, clamp, ramp } = kitchen();
  const FIRST = ['count', 'go', 'shift', 'pop0', 'pop1', 'pop2', 'squealA', 'squealB', 'squealC', 'tick', 'tier', 'boost1', 'boost2', 'boost3', 'flutter', 'knock', 'thud', 'crash', 'land', 'kerb', 'scrape', 'overtake', 'slip', 'putBack', 'lap', 'lastLap', 'first', 'podium', 'home'];

  /** What a map sounds like. off: beside the road. now: heard now and then: [sound, loud, seconds between, seconds more by chance]. roof: is this place on the lap under one? */
  const MAPS = {
    test: { bed: '', loud: 0, off: 'grass', now: [] },
    coast: { bed: 'waves', loud: 0.34, off: 'grass', now: [['gull', 0.075, 5, 9], ['horn', 0.075, 28, 26]], more: ['ufo', 'beam'] },
    city: { bed: 'city', loud: 0.45, off: 'gravel', now: [['siren', 0.05, 24, 26]], roof: p => p.y < -5 },
    snow: { bed: 'wind', loud: 0.42, off: 'snow', now: [['bells', 0.05, 11, 14], ['church', 0.06, 26, 22]], more: ['ice'], roof: (p, at) => at > 0.513 && at < 0.537 },
  };
  /** Each car's tyres: which squeal, and how high. By car, or by its engine when only that is known. */
  const TYRES = { comet: ['squealA', 1], pickup: ['squealB', 0.92], rally: ['squealC', 1.02], muscle: ['squealB', 1.12], racer: ['squealC', 1.2], van: ['squealA', 0.8] };
  const BY_ENGINE = ['comet', 'pickup', 'rally', 'muscle', 'racer'];

  // ---------------------------------------------------------------- playing them
  let ctx = null, muted = false, last = null, baked = {}, clips = null, loading = null;
  let desk = null, voices = [], others = [], heardAt = 0, live = new Set();
  let map = null, mapId = '', bed = null, nows = [], known = null;
  let wantMusic = true, tracks = null, playing = false, final = false, over = false;
  let counted = 9, countWas = null, fanfareAt = -9, tones = {};

  function wake() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!ctx && Ctx) {
      ctx = new Ctx({ latencyHint: 'interactive' });
      last = ctx.createGain();
      last.gain.value = muted ? 0 : 1;
      last.connect(ctx.destination);
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  /** Moves a setting smoothly, and only when it changed. */
  function to(param, v, tau) {
    const was = param.aim;
    if (was !== undefined && (v === was || (v !== 0 && Math.abs(v - was) < Math.abs(was) * 0.004))) return;
    param.aim = v;
    param.setTargetAtTime(v, ctx.currentTime, tau);
  }
  const gain = (v, out) => { const g = ctx.createGain(); g.gain.value = v; if (out) g.connect(out); return g; };
  function panner(p, out) {
    if (!ctx.createStereoPanner) return gain(1, out);
    const n = ctx.createStereoPanner();
    n.pan.value = p; n.connect(out);
    return n;
  }

  /** The mixing desk of one game: everything goes through it, and stop() takes it down whole. */
  function table() {
    if (desk || !wake()) return desk;
    const end = gain(1, last), roof = ctx.createWaveShaper(), limit = ctx.createDynamicsCompressor(), curve = new Float32Array(1025);
    // Straight up to 0.7, then a soft ceiling that never reaches 1.
    for (let i = 0; i < 1025; i++) { const x = (i - 512) / 512 * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.26 * Math.tanh((a - 0.7) / 0.26)); }
    roof.curve = curve;
    limit.threshold.value = -7; limit.knee.value = 5; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.14;
    // The curve covers -2..2, and the limiter lifts everything by a fixed step: both are taken back here.
    const trim = gain(0.5 * LIFT, roof);
    limit.connect(trim); roof.connect(end);
    const dry = gain(1, limit), engines = ctx.createDynamicsCompressor();
    engines.connect(dry);
    desk = { end, limit, dry, engines, fx: gain(0.85, dry), back: gain(0.6, limit), echo: null, noise: null };
    return desk;
  }
  const LIFT = 0.7;

  /** A sound as a buffer. Made the first time somebody asks. */
  function sound(name) {
    return baked[name] || keep(name, BAKE[name]());
  }
  function keep(name, data) {
    const b = ctx.createBuffer(1, data.length, RATE);
    b.getChannelData(0).set(data);
    return baked[name] = b;
  }
  /** Makes sounds beside the game, in a worker: the picture never waits for them. Without one, between frames. */
  let worker = null, wanted = new Map();
  function warm(names) {
    const list = names.filter(n => n && !baked[n]);
    if (worker === null) {
      try {
        const url = URL.createObjectURL(new Blob([`const { BAKE } = (${kitchen})(); onmessage = e => { const d = BAKE[e.data](); postMessage([e.data, d], [d.buffer]); };`], { type: 'text/javascript' }));
        worker = new Worker(url);
        worker.onmessage = ({ data: [name, d] }) => { if (!baked[name]) keep(name, d); wanted.get(name)?.(); wanted.delete(name); };
        worker.onerror = () => { worker = false; const left = [...wanted]; wanted.clear(); slowly(left.map(w => w[0])).then(() => left.forEach(w => w[1]())); };
      } catch { worker = false; }
    }
    if (!worker) return slowly(list);
    return Promise.all(list.map(name => new Promise(done => {
      const other = wanted.get(name);
      wanted.set(name, () => { other?.(); done(); });
      if (!other) worker.postMessage(name);
    })));
  }
  function slowly(names) {
    return new Promise(done => { (function next() { if (!names.length) return done(); sound(names.shift()); setTimeout(next, 0); })(); });
  }
  /** A sound that is still being made is not waited for. */
  const ready = name => baked[name] || (wanted.has(name) ? null : sound(name));
  function track(s) { live.add(s); s.onended = () => { live.delete(s); s.disconnect(); }; return s; }

  const SMALL = /^(tick|pop|shift|flutter|slip|gull|bells)/;
  /** Plays a sound once. */
  function play(name, loud, { out, rate = 1, wait = 0, pan } = {}) {
    if (!table() || loud < 0.002) return;
    // A crowded moment goes without its smallest sounds.
    const busy = running(), buffer = ready(name);
    if (!buffer || busy >= (SMALL.test(name) ? 32 : 40)) return;
    const s = track(ctx.createBufferSource()), g = gain(loud, pan == null ? out || desk.fx : panner(pan, out || desk.fx));
    s.buffer = buffer; s.playbackRate.value = rate;
    s.connect(g);
    s.start(ctx.currentTime + wait);
  }

  /** A sound that goes round while it is needed, and is gone when it is not. It can turn into another one. */
  function looper(out) {
    let s = null, g = null, kind = '', heard = 0, since = -9;
    const drop = () => { if (!s) return; const t = ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.03); s.stop(t + 0.25); s = g = null; kind = ''; };
    return {
      set(want, loud, rate = 1, tau = 0.045) {
        const t = ctx.currentTime, on = loud > 0.0015;
        if (on && want !== kind && t - since > 0.12 && ready(want)) {
          drop();
          kind = want; since = t;
          g = gain(0, out); s = track(ctx.createBufferSource());
          s.buffer = baked[want]; s.loop = true; s.playbackRate.value = rate; s.playbackRate.aim = rate;
          s.connect(g); s.start(t, Math.random() * s.buffer.duration);
        }
        if (!s) return;
        if (on) heard = t; else if (t - heard > 0.4) { drop(); return; }
        to(g.gain, on ? loud : 0, tau);
        if (on) to(s.playbackRate, rate, 0.04);
      },
      drop,
    };
  }

  /** The recorded engines: [{ spec, buffer }]. An empty list when there are none. */
  function load() {
    if (loading || !wake()) return loading;
    const recordings = fetch(CLIPS + 'engines.json').then(r => (r.ok ? r.json() : [])).then(list => Promise.all(list.map(async spec => {
      const r = await fetch(CLIPS + spec.file);
      return { spec, buffer: await ctx.decodeAudioData(await r.arrayBuffer()) };
    }))).catch(() => []).then(list => { clips = list; });
    loading = Promise.all([recordings, warm(FIRST)]).then(() => clips);
    return loading;
  }

  /** The made-up engine makes way for the recorded one. */
  function record(v) {
    if (v.engine || !clips || !clips.length) return;
    v.engine = window.SH_RACE_ENGINE.createEngine(ctx, clips[v.car % clips.length].buffer, clips[v.car % clips.length].spec, v.pan);
    if (v.made) { for (const { o } of v.made.osc) o.stop(); v.made.g.disconnect(); v.made = null; }
  }
  function madeUp(out) {
    const low = ctx.createBiquadFilter(), g = gain(0, out);
    low.type = 'lowpass'; low.Q.value = 1.2; low.connect(g);
    return { low, g, osc: [['sawtooth', 1], ['square', 0.5], ['sawtooth', 1.005]].map(([type, mul]) => { const o = track(ctx.createOscillator()); o.type = type; o.connect(low); o.start(); return { o, mul }; }) };
  }

  /**
   * cars: the index of each player's car; bots: those of the computer's. Every car has its own engine:
   * engines[index] is which. looks[index], the car's id, gives its tyres a voice. May be called again when a car is changed.
   */
  function start(cars, bots, engines, looks) {
    silenceCars();
    if (!table()) return;
    load();
    const count = cars.length;
    others = (bots || []).map(car => ({ car, clip: engines?.[car] ?? car, box: window.SH_RACE_ENGINE.createGearbox(), engine: null }));
    voices = cars.map((index, i) => {
      const at = count > 1 ? (i % 2 ? 0.5 : -0.5) : 0, pan = panner(at, desk.engines), side = panner(at, desk.fx), number = engines?.[index] ?? index;
      const v = { index, car: number, at, pan, side, tyre: TYRES[looks?.[index]] || TYRES[BY_ENGINE[number % 5]], squeal: looper(side), ground: looper(side), box: window.SH_RACE_ENGINE.createGearbox(), engine: null, made: null, boosted: 0, scrape: 0, speed: 0, tow: 0, tickAt: 0, tier: 0, was: null };
      record(v);
      if (!v.engine) v.made = madeUp(pan);
      return v;
    });
    if (!desk.noise) {
      const s = track(ctx.createBufferSource()), low = ctx.createBiquadFilter(), band = ctx.createBiquadFilter();
      s.buffer = sound('noise'); s.loop = true;
      low.type = 'lowpass'; low.frequency.value = 400; low.Q.value = 0.5;
      band.type = 'bandpass'; band.frequency.value = 500; band.Q.value = 3;
      desk.noise = { low, band, wind: gain(0, desk.fx), pull: gain(0, null), pan: panner(0, desk.fx) };
      desk.noise.pull.connect(desk.noise.pan);
      s.connect(low).connect(desk.noise.wind); s.connect(band).connect(desk.noise.pull);
      s.start();
    }
  }

  const share = () => [1, 1, 0.68, 0.56, 0.48][voices.length] || 0.48;

  /** Once a frame per person: the engine, and what the tyres and the air do. */
  function engine(i, car, dt) {
    const v = voices[i];
    if (!v || !ctx) return;
    const t = ctx.currentTime, part = share(), rev = v.box.update(car, dt), speed = car.speed();
    record(v);
    if (v.engine) v.engine.set(rev, car.throttle, 0.8 * part, v.box.cut);
    else {
      for (const { o, mul } of v.made.osc) o.frequency.setTargetAtTime((62 + rev * 130) * mul, t, 0.02);
      v.made.low.frequency.setTargetAtTime(400 + rev * 760 + car.throttle * 1500, t, 0.03);
      v.made.g.gain.setTargetAtTime((0.035 + car.throttle * 0.055 + (car.boost > 0 ? 0.03 : 0)) * part * (v.box.cut ? 0.35 : 1), t, v.box.cut ? 0.012 : 0.04);
    }
    if (v.box.shifted > 0 && car.throttle > 0.3) {
      play('shift', 0.16 * part, { out: v.side, rate: 0.95 + v.box.gear * 0.04 });
      if (rev > 0.6) play('pop2', 0.17 * part, { out: v.side, rate: 1.1, wait: 0.05 });
    }
    if (v.box.pops) {
      // A few uneven bangs, each softer than the last.
      const many = 2 + Math.round(v.box.pops * 4);
      for (let k = 0, at = 0.03; k < many; k++, at += 0.045 + Math.random() * 0.1) play('pop' + Math.floor(Math.random() * 3), 0.3 * part * v.box.pops * (1 - k / many * 0.75) * (0.7 + Math.random() * 0.3), { out: v.side, rate: 0.85 + Math.random() * 0.4, wait: at });
    }
    if (v.boosted > 0 && !(car.boost > 0)) play('flutter', 0.2 * part, { out: v.side });
    v.boosted = car.boost;

    // --- Under the wheels: rubber on tarmac sings, everything else has its own noise
    let slide = 0, soft = 0, kerb = 0, ice = 0, loose = 0;
    for (const w of car.wheels) {
      if (w.surface === 'grass') { soft++; loose = Math.max(loose, w.slide); }
      else if (w.surface === 'ice') { ice++; loose = Math.max(loose, w.slide); }
      else { if (w.surface === 'kerb') kerb++; slide = Math.max(slide, w.slide); }
    }
    if (car.air) slide = soft = kerb = ice = 0;
    const sings = slide > 0.12 ? slide ** 1.4 * (0.45 + 0.55 * ramp(speed, 5, 26)) : 0;
    v.squeal.set(v.tyre[0], 0.3 * part * sings, v.tyre[1] * (0.86 + Math.min(0.2, speed * 0.004) + slide * 0.1), 0.035);
    const fast = ramp(speed, 1, 30), off = (map || MAPS.test).off;
    if (v.scrape > 0) v.ground.set('scrape', 0.42 * part * v.scrape, 0.75 + speed * 0.012, 0.03);
    else if (soft) v.ground.set(off, (0.3 + 0.12 * loose) * part * fast * (0.6 + soft * 0.1), 0.7 + speed * 0.014);
    else if (ice) v.ground.set('ice', 0.32 * part * fast * (0.4 + 0.6 * loose), 0.8 + speed * 0.008);
    else v.ground.set('kerb', kerb ? 0.36 * part * (0.4 + 0.6 * fast) * (0.7 + kerb * 0.15) : 0, clamp(speed / 17, 0.35, 2.4), 0.02);

    // --- The air. One noise for everybody: the fastest car makes the wind, the closest follower the pull.
    v.speed = car.air ? speed * 1.15 : speed; v.tow = car.tow || 0;
    if (i !== voices.length - 1 || !desk?.noise) return;
    let wind = 0, pull = voices[0];
    for (const o of voices) { wind = Math.max(wind, o.speed); if (o.tow > pull.tow) pull = o; }
    const n = desk.noise, w = ramp(wind, 10, 62);
    to(n.wind.gain, 0.17 * w * part, 0.12); to(n.low.frequency, 260 + 900 * w, 0.12);
    to(n.pull.gain, pull.tow > 0.08 ? 0.3 * pull.tow * part : 0, 0.1); to(n.band.frequency, 420 + 900 * pull.tow, 0.15);
    if (n.pan.pan) to(n.pan.pan, pull.at, 0.1);
  }

  /** The computer's cars: the closer to somebody's car, the louder. Ten times a second is enough. */
  function near(cars, people) {
    if (!ctx || !desk || !clips || !clips.length || ctx.currentTime < heardAt) return;
    const dt = Math.min(0.3, ctx.currentTime - heardAt + 0.1);
    heardAt = ctx.currentTime + 0.1;
    for (const o of others) {
      const car = cars[o.car], clip = clips[o.clip % clips.length];
      let d = 99;
      for (const p of people) d = Math.min(d, Math.hypot(p.x - car.x, p.z - car.z));
      if (!o.engine && d < 40) o.engine = window.SH_RACE_ENGINE.createEngine(ctx, clip.buffer, clip.spec, desk.engines);
      const rev = o.box.update(car, dt);
      if (o.engine) o.engine.set(rev, car.throttle, 0.3 * Math.max(0, 1 - d / 40) ** 2 / Math.sqrt(people.length));
    }
  }

  /** The sound of a place: 'coast', 'city', 'snow'. Stays until stop(). */
  function ambience(id) {
    mapId = MAPS[id] ? id : 'test';
    map = MAPS[mapId];
    bed?.drop(); bed = null;
    nows = map.now.map(([name, loud, every, more]) => ({ name, loud, every, more, left: every * (0.3 + Math.random() * 0.5) }));
    if (!wake()) return;
    warm([map.off, map.bed, ...map.now.map(n => n[0]), ...(map.more || []), 'music0', 'music1']);
  }

  /** The music: two layers that run together; the second is heard in the last lap. music(false) turns it off. */
  function music(on) { wantMusic = !!on; }
  function songs(dt, people) {
    if (!wantMusic || !playing) { if (tracks) { tracks.forEach(t => { to(t.g.gain, 0, 0.15); t.s.stop(ctx.currentTime + 0.9); }); tracks = null; } return; }
    if (!tracks) {
      if (!baked.music0 || !baked.music1) return;
      const at = ctx.currentTime + 0.05;
      tracks = ['music0', 'music1'].map(n => { const s = track(ctx.createBufferSource()), g = gain(0, desk.back); s.buffer = baked[n]; s.loop = true; s.connect(g); s.start(at); return { s, g }; });
    }
    // Engines at work push the music down; it comes back when they rest.
    let work = 0;
    for (const p of people) work = Math.max(work, p.throttle);
    const loud = (over ? 0.5 : 1 - 0.42 * work) * (ctx.currentTime - fanfareAt < 2.4 ? 0.3 : 1);
    to(tracks[0].g.gain, 0.62 * loud, 0.25); to(tracks[1].g.gain, final && !over ? 0.75 * loud : 0, 0.5);
  }

  /** Once a frame: all that needs the whole race. tierOf(car): how far a drift is charged, 0-3, if the caller knows better. */
  function update(dt, race, people, tierOf) {
    if (!ctx || !table()) return;
    known = { race, people };
    const T = race.track, part = share(), t = ctx.currentTime;
    if (race.phase === 'grid') {
      // It counts only once the clock moves: before that, people are still picking up their phones.
      const n = Math.ceil(race.countdown);
      if (countWas !== null && race.countdown < countWas && n < counted && n > 0) { counted = n; play('count', 0.3); }
      countWas = race.countdown;
    }
    let roofed = 0;
    people.forEach((car, i) => {
      const v = voices[i], p = T && T.samples[car.at || 0];
      if (!v || !p) return;
      if (map?.roof?.(p, (car.at || 0) / T.count)) roofed += 1 / people.length;
      // Along the wall: how far out its corners reach
      const off = (car.x - p.x) * p.tz - (car.z - p.z) * p.tx, a = car.h - p.h, reach = car.spec.halfW * Math.abs(Math.cos(a)) + car.spec.halfL * Math.abs(Math.sin(a));
      v.scrape = Math.abs(off) + reach > p.half + T.kerb + T.grass - 0.08 && !car.air ? ramp(v.speed, 3, 24) : Math.max(0, v.scrape - dt * 8);
      if (v.scrape < 0.02) v.scrape = 0;
      // The drift charges: quicker and higher, and a chime at every step up
      const d = car.drift, tier = tierOf ? tierOf(car) || 0 : d.tier;
      if (tier > v.tier) play('tier', 0.22 * part, { out: v.side, rate: 2 ** ([0, 0, 3, 7][tier] / 12) });
      v.tier = tier;
      if (d.on && d.charge > 0.12 && t > v.tickAt) {
        const G = [0, ...window.SH_RACE_CAR.DRIFT.tiers], k = tier > 2 ? 1 : clamp((d.charge - G[tier]) / (G[tier + 1] - G[tier]), 0, 1);
        v.tickAt = t + [0.15, 0.115, 0.085, 0.07][tier];
        play('tick', (0.13 + tier * 0.02) * part, { out: v.side, rate: 2 ** ((tier * 5 + Math.floor(k * 4)) / 12) * 0.75 });
      }
    });

    // --- The place
    if (map?.bed && baked[map.bed]) { bed ||= looper(desk.back); bed.set(map.bed, map.loud * (1 - 0.6 * roofed), 1, 0.4); }
    if (race.phase !== 'grid') for (const n of nows) {
      n.left -= dt;
      if (n.left > 0) continue;
      n.left = n.every + Math.random() * n.more;
      if (baked[n.name]) play(n.name, n.loud * (0.7 + Math.random() * 0.5), { out: desk.back, rate: n.name === 'gull' ? 0.85 + Math.random() * 0.35 : 1, pan: Math.random() * 1.6 - 0.8 });
    }
    if (map?.roof) {
      if (!desk.echo && roofed) {
        // Under a roof the sound comes back from the walls.
        const send = gain(0, null), late = ctx.createDelay(0.3), dull = ctx.createBiquadFilter(), again = gain(0.42, late);
        late.delayTime.value = 0.093; dull.type = 'lowpass'; dull.frequency.value = 1900;
        desk.dry.connect(send); send.connect(late); late.connect(dull); dull.connect(again); dull.connect(desk.limit);
        desk.echo = send;
      }
      if (desk.echo) to(desk.echo.gain, 0.5 * roofed, 0.12);
    }
    let close = 0, side = 0;
    for (const h of race.hazards || []) if (h.type === 'beam' && h.on) people.forEach((c, i) => { const d = 1 - Math.hypot(c.x - h.x, c.z - h.z) / 75; if (d > close) { close = d; side = voices[i]?.at || 0; } });
    if (close > 0 || tones.ufo) {
      if (!tones.ufo) { tones.pan = panner(0, desk.fx); tones.ufo = looper(tones.pan); }
      tones.ufo.set('ufo', 0.24 * close * close, 0.9 + close * 0.25, 0.1);
      if (tones.pan.pan) to(tones.pan.pan, side, 0.1);
    }
    songs(dt, people);
  }

  const mineOf = car => voices.find(v => v.index === car?.index);
  /** Two things met. power 0..1: a knock, a thud or a crash. */
  function impact(power, out) {
    const p = clamp(power || 0, 0, 1), k = 0.5 + 0.5 * share(), rate = 0.92 + Math.random() * 0.16;
    if (p < 0.3) play('knock', (0.16 + p * 0.7) * k, { out, rate: rate * (1.15 - p * 0.5) });
    else play('thud', (0.2 + p * 0.3) * k, { out, rate: rate * (1.12 - p * 0.25) });
    if (p > 0.55) play('crash', (p - 0.3) * 0.62 * k, { out, rate });
  }

  /** Every race event, as tv.js hands them out. mine: it happened to a player's car. */
  function event(e, car, mine) {
    if (!e || !table()) return;
    const v = mineOf(car), out = v?.side, part = share(), t = ctx.currentTime;
    if (e.type === 'go') { play('go', 0.55); playing = true; return; }
    if (e.type === 'bump') { const o = mineOf(known?.race.cars.find(c => c.id === e.other)); if (mine || o) impact(e.power, out && o ? null : out || o?.side); return; }
    if (!mine) return;
    if (e.type === 'wall') impact(e.power * 0.85, out);
    else if (e.type === 'land') play('land', (0.14 + 0.36 * clamp(e.power || 0, 0, 1)) * (0.5 + 0.5 * part), { out, rate: 1.15 - 0.25 * (e.power || 0) });
    else if (e.type === 'boost') play('boost' + clamp(e.tier | 0, 1, 3), (0.3 + 0.05 * e.tier) * (0.4 + 0.6 * part), { out });
    else if (e.type === 'putBack') play('putBack', 0.12, { out });
    else if (e.type === 'beam') play('beam', 0.24 * (0.4 + 0.6 * part), { out });
    else if (e.type === 'overtake') { if (t - (v?.passed ?? -9) > 0.5) play('overtake', 0.13 * (0.5 + 0.5 * part), { out }); if (v) v.passed = t; }
    else if (e.type === 'slipstream') play('slip', 0.2 * part, { out });
    else if (e.type === 'lap') {
      if (known && e.lap === known.race.laps) { if (!final) play('lastLap', 0.3); else play('lap', 0.17, { out }); final = true; }
      else play('lap', 0.17, { out });
    } else if (e.type === 'finish') {
      // Somebody else's fanfare may still be playing: then this one steps back.
      const busy = t - fanfareAt < 2;
      play(car.place === 1 ? 'first' : car.place <= 3 ? 'podium' : 'home', (car.place === 1 ? 0.42 : 0.34) * (busy ? 0.6 : 1), { out: busy ? out : null });
      fanfareAt = t;
      if (known && known.people.every(c => c.finished)) over = true;
    }
  }

  // --- Single sounds, for whoever needs just one
  function thud(power) { if (wake()) impact(power); }
  function beep(f, dur) {
    if (!table()) return;
    const t = ctx.currentTime, o = track(ctx.createOscillator()), g = gain(0, desk.fx);
    o.type = 'square'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.004); g.gain.setValueAtTime(0.09, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g); o.start(t); o.stop(t + dur + 0.02);
  }
  function boost(tier) { play('boost' + clamp(tier | 0, 1, 3), 0.36); }

  function silenceCars() {
    for (const o of others) o.engine?.stop();
    for (const v of voices) {
      v.engine?.stop(); v.squeal.drop(); v.ground.drop();
      if (v.made) { const t = ctx.currentTime; v.made.g.gain.cancelScheduledValues(t); v.made.g.gain.setTargetAtTime(0, t, 0.012); for (const { o } of v.made.osc) o.stop(t + 0.09); }
      setTimeout(() => { v.pan.disconnect(); v.side.disconnect(); }, 400);
    }
    voices = []; others = []; heardAt = 0;
  }
  /** Ends everything: within a tenth of a second nothing runs any more. */
  function stop() {
    if (desk) {
      const d = desk, t = ctx.currentTime;
      silenceCars();
      d.end.gain.setTargetAtTime(0, t, 0.012);
      for (const s of live) s.stop(t + 0.09);
      setTimeout(() => { d.end.disconnect(); d.echo?.disconnect(); }, 200);
    }
    desk = bed = tracks = map = known = null; tones = {}; mapId = '';
    nows = []; playing = final = over = false; counted = 9; countWas = null; fanfareAt = -9;
  }
  function setMuted(m) {
    muted = !!m;
    if (!last) return;
    const t = ctx.currentTime, g = last.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(muted ? 0 : 1, t + 0.02);
  }
  /** How many sources run now, for measurements. */
  function running() { let n = live.size; for (const o of [...voices, ...others]) n += o.engine?.running() || 0; return n; }

  window.SH_RACE_AUDIO = { load, start, near, engine, update, ambience, event, music, thud, beep, boost, stop, setMuted, wake, running, BAKE, RATE, MAPS };
})();
