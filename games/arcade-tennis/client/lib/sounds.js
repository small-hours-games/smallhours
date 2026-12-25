// Small Hours Tennis: every sound as plain arithmetic, no recordings. audio.js plays them.
// Nothing runs when the page loads: kitchen() is called when the first sound is wanted, mostly in a
// worker, which gets it as text. So it uses nothing from outside itself, and tests need no browser.
//
//   const { BAKE, bake } = SH_TENNIS_SOUNDS.kitchen();
//   bake('pock1') -> { data: Float32Array, rate }        // BAKE holds the names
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
    /**
     * The same for hits and bounces, but as loud as each other to the ear and not to a meter: how loud a
     * hit is then hangs on audio.js alone. The loudest 40 ms count, and deep tones for less. The first peak
     * is bent a little: that keeps the weight on small speakers.
     */
    function even(out, loud = 0.12) {
      shot(out, 1);
      for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * 1.8) / 0.947;
      const n = Math.round(rate * 0.04), lift = 1 - Math.exp(-TAU * 420 / rate), ear = new Float32Array(out.length);
      let low = 0, sum = 0, most = 1e-9;
      for (let i = 0; i < out.length; i++) {
        low += (out[i] - low) * lift;
        ear[i] = (out[i] - low) ** 2;
        sum += ear[i] - (i >= n ? ear[i - n] : 0);
        most = Math.max(most, sum / n);
      }
      const k = Math.min(0.9, loud / Math.sqrt(most));
      for (let i = 0; i < out.length; i++) out[i] *= k;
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
     * The ball against something. modes: [hertz, loud, seconds] of what rings, body: the same for the weight
     * behind it, which sinks a little as the ball lets go; snap: the first touch, as [loud, hertz, seconds] of noise.
     */
    function knock(long, modes, body, snap, seed) {
      const r = random(seed), f = filter(snap[1], 0.8);
      let p = 0;
      return make(long, t => {
        p += TAU * body[0] * (1 + 0.7 * decay(t, 0.011)) / rate;
        let v = f.go(r()).band * snap[0] * decay(t, snap[2]) + Math.sin(p) * body[1] * decay(t, body[2]);
        for (const [hz, loud, s] of modes) v += Math.sin(TAU * hz * t) * loud * decay(t, s);
        return v;
      });
    }
    /** Strings: a deep, short pock. A harder stroke opens up above, and the strings sing on for a moment. hard 0..2 */
    const pock = hard => () => even(knock(0.2 + hard * 0.03, [[395 + hard * 14, 1, 0.021], [885 + hard * 45, 0.58 + hard * 0.21, 0.012], [1650 + hard * 90, 0.12 + hard * 0.2, 0.007], [2900, 0.02 + hard * 0.1, 0.004], [612, 0.07 + hard * 0.02, 0.055]],
      [168 - hard * 9, 0.62 + hard * 0.14, 0.034 + hard * 0.004], [0.35 + hard * 0.85, 1050 + hard * 750, 0.004 + hard * 0.0012], 11 + hard));
    /** Strings brushing the felt. */
    function brush(from, to, long, seed) {
      const r = random(seed), f = filter(from, 1.6);
      return even(make(long, (t, i) => { if (i % 16 === 0) f.to(from + (to - from) * t / long, 1.6); return f.go(r()).band * Math.sin(Math.PI * Math.min(1, t / long)) ** 0.7 * (1 - 0.6 * t / long); }));
    }
    /** Mixes parts into one sound: [samples, when, how loud], .. */
    const layers = (seconds, parts) => parts.reduce((out, [part, at, gain]) => mixIn(out, part, at, gain), new Float32Array(Math.round(seconds * rate)));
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

    // --- Tunes: plucked strings, as from a racket, and warm horns, in D
    const pluck = (hz, long) => make(long, t => { let v = 0; for (let k = 1; k < 8; k++) v += Math.sin(TAU * hz * k * (1 + 0.0004 * k * k) * t) * (k % 3 ? 1 : 0.4) / k ** 1.1 * decay(t, long * 0.3 / k ** 0.8); return v * 0.7 * Math.min(1, t / 0.002); });
    const horn = (hz, long) => make(long, t => {
      const on = ramp(t, 0, 0.045) * (1 - ramp(t, long * 0.72, long)) * (1 - 0.25 * ramp(t, 0.05, 0.35)), open = 1.9 - on * 0.75, wave = TAU * hz * t + 0.12 * ramp(t, 0.25, 0.6) * Math.sin(TAU * 5.2 * t);
      let v = 0;
      for (let k = 1; k < 9; k++) v += Math.sin(wave * k) / k ** open;
      return v * on * 0.55;
    });
    /** plucks and horns: [when, midi, how long, how loud] */
    function tune(seconds, plucks, horns = [], more) {
      const out = new Float32Array(Math.round(seconds * rate));
      for (const [at, m, long, loud = 1] of plucks) mixIn(out, pluck(midi(m), long), at, loud);
      for (const [at, m, long, loud = 1] of horns) mixIn(out, horn(midi(m), long), at, loud);
      if (more) more(out);
      return shot(out);
    }
    /** Hands in time. */
    function beat(out, times, loud) {
      const r = random(91), f = filter(1500, 1.2), hands = make(0.09, t => f.go(r()).band * (decay(t, 0.009) + 0.6 * decay(Math.abs(t - 0.012), 0.003)));
      for (const at of times) mixIn(out, hands, at, loud);
    }

    const BAKE = {
      pock0: pock(0), pock1: pock(1), pock2: pock(2),
      /** A lob: slack strings, round and hollow. */
      lob: () => even(knock(0.24, [[318, 1, 0.034], [690, 0.4, 0.016], [520, 0.09, 0.07]], [150, 0.6, 0.04], [0.16, 900, 0.004], 20)),
      /** At the net the racket only stands there: short and dry. */
      volley: () => even(knock(0.13, [[540, 1, 0.013], [1240, 0.42, 0.007], [2300, 0.14, 0.004]], [205, 0.7, 0.021], [0.8, 1700, 0.004], 22)),
      /** A crack first, then all the weight. */
      smash: () => even(knock(0.32, [[440, 1, 0.026], [1010, 1.05, 0.016], [1920, 0.8, 0.01], [3300, 0.5, 0.006], [630, 0.13, 0.075]], [122, 1.1, 0.056], [3.4, 2700, 0.0085], 23)),
      /** The frame: a stiff, empty tube, and the ball touches it twice. */
      frame: () => { const clack = knock(0.17, [[1130, 1, 0.02], [1910, 0.7, 0.015], [3240, 0.45, 0.009], [470, 0.4, 0.02]], [255, 0.35, 0.02], [0.8, 3800, 0.003], 24); return even(layers(0.21, [[clack, 0, 1], [clack, 0.024, 0.55]])); },
      /** What the TV adds to a hit that the player's phone plays: the weight that a phone cannot make, without a first touch. */
      thump: () => { const f = filter(620, 0.7); return even(knock(0.24, [[395, 0.8, 0.028], [800, 0.2, 0.014]], [128, 1, 0.05], [0, 1000, 0.01], 25).map((v, i) => f.go(v).low * ramp(i / rate, 0, 0.012))); },
      brushUp: () => brush(1500, 4300, 0.085, 26),
      brushDown: () => brush(3400, 950, 0.15, 27),
      /** Met exactly right: the strings sing along, very softly. */
      sweet: () => shot(make(0.45, t => Math.min(1, t / 0.006) * (Math.sin(TAU * midi(86) * t) + 0.45 * Math.sin(TAU * midi(93) * t)) * decay(t, 0.1))),

      /** Hard court: a clear, hollow tock. Clay: a dull thud, and the ball drags some of it along. */
      hard: () => even(knock(0.14, [[590, 1, 0.012], [1320, 0.36, 0.006], [2600, 0.1, 0.003]], [172, 0.75, 0.024], [0.55, 2300, 0.003], 28)),
      clay: () => { const r = random(29), f = filter(2100, 0.7), thud = knock(0.2, [[330, 0.9, 0.013]], [118, 1, 0.03], [0.7, 700, 0.008], 30); return even(thud.map((v, i) => v + f.go(r()).band * 0.34 * ramp(i / rate, 0, 0.014) * decay(i / rate, 0.042))); },
      /** The net takes all the speed out of it: a soft whump, and the cable and the posts rattle. */
      net: () => { const r = random(31), f = filter(560, 0.7); return even(make(0.42, t => f.go(r()).band * decay(t, 0.045) * 1.5 * ramp(t, 0, 0.006) + Math.sin(TAU * (82 + 34 * decay(t, 0.03)) * t) * decay(t, 0.07) + (0.16 * Math.sin(TAU * 287 * t) + 0.09 * Math.sin(TAU * 733 * t)) * decay(t, 0.09) * (1 + Math.sin(TAU * 27 * t)))); },
      /** The white tape on top of it: a slap. */
      cord: () => { const r = random(32), f = filter(1900, 1); return even(make(0.24, t => Math.sin(TAU * 760 * t) * decay(t, 0.014) + 0.7 * Math.sin(TAU * 148 * t) * decay(t, 0.05) * (1 + 0.5 * Math.sin(TAU * 33 * t)) + f.go(r()).band * decay(t, 0.009))); },
      toss: () => { const r = random(33), f = filter(600, 1.4); return shot(make(0.24, (t, i) => { if (i % 16 === 0) f.to(500 + 3400 * t, 1.4); return f.go(r()).band * Math.sin(Math.PI * Math.min(1, t / 0.24)) ** 2; })); },
      /** High seats all round answer late and long; the houses once, and short. */
      tailStadium: () => { const one = tail(1.05, 750, 0.085, 34), two = tail(0.7, 560, 0.21, 35); return shot(layers(1.15, [[one, 0, 1], [two, 0, 0.6]])); },
      tailCity: () => tail(0.32, 750, 0.19, 36),

      // Instead of an umpire's voice. Out: two tones down, like the machine at the line. Fault: two knocks on wood.
      out: () => { const tone = (hz, long) => make(long, t => (Math.sin(TAU * hz * t) + 0.3 * Math.sin(TAU * hz * 3 * t) + 0.1 * Math.sin(TAU * hz * 5 * t)) * ramp(t, 0, 0.006) * (1 - ramp(t, long - 0.03, long))); return shot(layers(0.36, [[tone(midi(76), 0.12), 0, 0.9], [tone(midi(69), 0.19), 0.14, 1]])); },
      fault: () => { const wood = knock(0.12, [[760, 1, 0.016], [1560, 0.3, 0.007]], [250, 0.4, 0.018], [0.25, 1900, 0.003], 37); return shot(layers(0.27, [[wood, 0, 0.8], [wood, 0.13, 1]])); },
      let: () => shot(make(0.7, t => Math.min(1, t / 0.002) * (Math.sin(TAU * 1318 * t) * decay(t, 0.16) + 0.5 * Math.sin(TAU * 3480 * t) * decay(t, 0.05)))),

      count: () => tune(0.45, [[0, 62, 0.42], [0, 74, 0.35, 0.5]]),
      go: () => tune(0.95, [[0, 74, 0.8], [0, 81, 0.7, 0.6]], [[0, 62, 0.75, 0.6], [0, 69, 0.75, 0.6], [0, 78, 0.75, 0.5]]),
      point0: () => tune(0.85, [[0, 74, 0.4, 0.8], [0.08, 78, 0.4, 0.9], [0.16, 81, 0.65], [0.16, 50, 0.6, 0.7]]),
      point1: () => tune(0.85, [[0, 76, 0.4, 0.8], [0.08, 79, 0.4, 0.9], [0.16, 83, 0.65], [0.16, 55, 0.6, 0.7]]),
      point2: () => tune(0.95, [[0, 74, 0.4, 0.8], [0.08, 81, 0.4, 0.8], [0.16, 78, 0.4, 0.9], [0.24, 86, 0.65], [0.24, 50, 0.6, 0.7]]),
      lost: () => tune(0.8, [[0, 69, 0.4, 0.8], [0.14, 65, 0.6, 0.9], [0.14, 46, 0.6, 0.6]]),
      /** The same on the phone's small speaker, short, so it is no echo of the TV. */
      mine: () => tune(0.42, [[0, 81, 0.25, 0.8], [0.07, 86, 0.34]]),
      theirs: () => tune(0.42, [[0, 77, 0.28, 0.9], [0.1, 72, 0.31]]),
      game: () => tune(1.75, [[0, 74, 0.4, 0.7], [0.14, 78, 0.4, 0.7], [0.28, 81, 0.4, 0.8], [0.42, 86, 0.9, 0.8]], [[0.42, 62, 1.2, 0.7], [0.42, 69, 1.2, 0.6], [0.42, 78, 1.2, 0.6]]),
      gameLost: () => tune(1.5, [[0, 74, 0.4, 0.7], [0.18, 70, 0.4, 0.7], [0.36, 65, 0.9, 0.8]], [[0.36, 58, 1, 0.5], [0.36, 65, 1, 0.5]]),
      /** Two heartbeats and a chord that wants to go on. */
      matchPoint: () => tune(1.8, [[0.5, 86, 0.8, 0.3]], [[0.5, 57, 1.2, 0.5], [0.52, 67, 1.2, 0.45], [0.54, 74, 1.2, 0.5]], out => { for (const [at, g] of [[0, 1], [0.18, 0.7], [0.7, 1], [0.88, 0.7]]) mixIn(out, make(0.22, t => (Math.sin(TAU * (54 * t + 1.1 * (1 - decay(t, 0.02)))) + 0.45 * Math.sin(TAU * 162 * t) * decay(t, 0.035)) * decay(t, 0.06)), at, g * 1.3); }),
      breakPoint: () => tune(1, [[0, 69, 0.3, 0.7], [0.12, 69, 0.3, 0.7], [0.24, 74, 0.7]], [[0.24, 55, 0.65, 0.45], [0.24, 62, 0.65, 0.4]]),
      deuce: () => tune(1.05, [[0, 74, 0.3, 0.8], [0.14, 74, 0.3, 0.8], [0.34, 79, 0.65, 0.8], [0.34, 71, 0.65, 0.7]], [[0.34, 55, 0.65, 0.5]]),
      ace: () => tune(1.15, [[0, 74, 0.3, 0.7], [0.06, 78, 0.3, 0.7], [0.12, 81, 0.3, 0.8], [0.18, 86, 0.9]], [[0.18, 66, 0.75, 0.5], [0.18, 74, 0.75, 0.5]]),
      win: () => tune(4.3, [[0, 74, 0.3, 0.6], [0.36, 78, 0.3, 0.6], [0.72, 81, 0.3, 0.6], [1.44, 83, 0.3, 0.6], [1.8, 81, 0.3, 0.6], [2.16, 86, 1.6, 0.6], [2.34, 90, 1.6, 0.4], [2.52, 93, 1.6, 0.35], [0, 50, 0.6], [0.72, 57, 0.6], [1.44, 55, 0.6], [1.8, 57, 0.6], [2.16, 50, 1.6]],
        [[0, 62, 0.16, 0.8], [0.18, 62, 0.16, 0.8], [0.36, 66, 0.3, 0.9], [0.72, 69, 0.62], [0.72, 62, 0.62, 0.5], [1.44, 71, 0.32], [1.44, 67, 0.32, 0.6], [1.8, 73, 0.32], [1.8, 69, 0.32, 0.6], [2.16, 74, 1.9], [2.16, 69, 1.9, 0.7], [2.16, 66, 1.9, 0.7], [2.16, 62, 1.9, 0.6]], out => beat(out, [0.36, 1.08, 1.8, 2.16, 2.52, 2.88], 0.8)),
      goodGame: () => tune(2.7, [[0, 81, 0.6, 0.6], [0.24, 79, 0.6, 0.6], [0.48, 74, 0.7, 0.7], [0.8, 78, 1.5, 0.7]], [[0, 67, 0.75, 0.5], [0, 59, 0.75, 0.5], [0.8, 66, 1.7, 0.5], [0.8, 62, 1.7, 0.5], [0.8, 57, 1.7, 0.5]]),

      clap: () => round(clapping(3.5, 150, 41), 3, 0.13),
      cheer: () => { const r = random(45), air = filter(2500, 0.7); return shot(chorus(2.5, 18, ['e', 'a', 'a', 'o'], t => 1.15 + 0.55 * ramp(t, 0, 0.35) - 0.35 * ramp(t, 0.7, 2.3), t => ramp(t, 0, 0.14) * (1 - ramp(t, 0.6, 2.15)), 0.3, 42).map((v, i) => { const t = i / rate; return v + air.go(r()).band * 0.9 * ramp(t, 0.02, 0.3) * (1 - ramp(t, 0.5, 2)); })); },
      whistle: () => { let p = 0; return shot(make(0.55, t => { p += TAU * (1900 + 900 * ramp(t, 0, 0.16) - 700 * ramp(t, 0.24, 0.5)) / rate; return Math.sin(p) * ramp(t, 0, 0.04) * (1 - ramp(t, 0.4, 0.55)); })); },
      ooh: () => shot(chorus(1.5, 16, ['o', 'u', 'o'], t => 1.3 + 0.12 * ramp(t, 0, 0.2) - 0.35 * ramp(t, 0.25, 1.2), t => ramp(t, 0, 0.16) * (1 - ramp(t, 0.35, 1.25)), 0.14, 43)),
      /** They hold their breath, and not quite silently. */
      hush: () => round(chorus(6, 10, ['a', 'o', 'e'], t => 1.2 + 0.1 * Math.sin(t * 1.3), t => 0.75 + 0.25 * Math.sin(t * 2.1), 0, 44).map((v, i, all) => v + (all[i - 1] || 0)), 5.2, 0.13),

      /** "Shh": somebody wants it quiet for the serve. */
      shush: () => { const r = random(50), f = filter(2700, 1.1); return shot(make(0.95, t => { const x = f.go(r()); return (x.band + x.high * 0.3) * (ramp(t, 0, 0.07) * (1 - ramp(t, 0.12, 0.24)) * 0.7 + ramp(t, 0.24, 0.4) * (1 - ramp(t, 0.5, 0.95))); })); },
      /** Everybody talks between the points. */
      talk: () => { const dull = filter(1500, 0.6); return round(babble(8.6, 11, 52).map(v => dull.go(v).low), 7.8, 0.12); },
      /** A big open bowl at night: air, and the lamps hum. */
      stadium: () => { const r = random(51), air = filter(210, 0.6), high = filter(900, 0.5); return round(make(7, t => { const x = r(); return air.go(x).low + high.go(x).band * 0.07 + 0.02 * Math.sin(TAU * 100 * t) + 0.012 * Math.sin(TAU * 200 * t); }), 6.2, 0.12); },
      city: () => {
        const r = random(53), low = filter(170, 0.6), pass = filter(480, 0.8), leaves = filter(2600, 0.6), L = 11;
        return round(make(L + 1, t => {
          const x = r(), car = Math.max(0, Math.sin(TAU * (t + 1) / L)) ** 4 + 0.7 * Math.max(0, Math.sin(TAU * (t / L * 2 + 0.55))) ** 6, wind = 0.5 + 0.5 * Math.sin(TAU * (t / L * 3 + 0.2));
          return low.go(x).low + pass.go(x).band * car * 0.4 + leaves.go(x).band * 0.05 * wind * wind;
        }), L, 0.12);
      },
      seaside: () => {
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
      /** A small bird in the trees. */
      bird: () => { let p = 0; return shot(make(0.8, t => { let v = 0; for (const [at, long, from, to] of [[0, 0.07, 3300, 4300], [0.11, 0.07, 3300, 4300], [0.22, 0.09, 3900, 3000], [0.44, 0.06, 3600, 4400], [0.53, 0.06, 3600, 4400], [0.62, 0.12, 4100, 2900]]) { const k = (t - at) / long; if (k >= 0 && k < 1) { p += TAU * (from + (to - from) * k) / rate; v = Math.sin(p) * Math.sin(Math.PI * k); } } return v; })); },
      /** A bicycle in the street behind. */
      bell: () => shot(make(0.95, t => { let v = 0; for (const at of [0, 0.13]) if (t >= at) { const d = t - at; v += (Math.sin(TAU * 2350 * d) * decay(d, 0.16) + 0.6 * Math.sin(TAU * 3790 * d) * decay(d, 0.09)) * Math.min(1, d / 0.002) * (1 + 0.3 * Math.sin(TAU * 23 * d)); } return v; })),
    };
    const DULL = new Set(['cheer', 'ooh', 'hush', 'talk', 'stadium', 'city', 'seaside', 'gull', 'tailStadium', 'tailCity']);
    function bake(name) { rate = DULL.has(name) ? FAR : FINE; return { data: BAKE[name](), rate }; }
    return { BAKE, bake };
  }

  window.SH_TENNIS_SOUNDS = { kitchen };
})();
