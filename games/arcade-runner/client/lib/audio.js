// Midnight Runner: WebAudio sound effects (window.SH_RUNNER_AUDIO).
//
// Pure synthesis, no samples. Every source goes through one master gain and a compressor
// used as a soft limiter, so stacked sounds never clip and the mix sits just above the game
// music. The file reads nothing but `window`; it is loaded on the phone page too, so it
// makes no AudioContext until a sound is asked for. No method throws, whatever it is given.
//
// A sound takes an optional `o`: { bot, pan (-1..1), combo (0..20), high, index (0..4) }.
// An AI runner's small sounds (steps, jumps, gems) are not played at all; its big ones play
// at 35 %.
(function () {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;

  const MASTER = 0.9;         // master gain when not muted
  const BOT_LEVEL = 0.35;     // an AI runner's sounds, relative to a person's
  const PAN = 0.6;            // how far a lane is panned: the outer lanes stay well inside
  const MAX_VOICES = 14;      // sources sounding at once; ordinary sounds are dropped above it
  const HARD_VOICES = 22;     // the same for sounds that must be heard (countdown, hit, finish …)
  const LANE_GAP = 0.08;      // seconds between two lane ticks
  const GEM_GAP = 0.045;      // seconds between two gem pings
  const WIND_PEAK = 0.03;     // the wind at full speed
  const WIND_GLIDE = 0.1;     // time constant: about 0.3 s to arrive
  const PENTATONIC = [0, 2, 4, 7, 9];
  const GEM_BASE = 880;       // A5; the combo walks up a pentatonic scale from here
  const LETTER_BASE = 587.33; // D5
  const COUNT_HZ = { 3: 440, 2: 494, 1: 554 };

  const MUST = 1;             // counts against HARD_VOICES instead of MAX_VOICES
  const BOT_SILENT = 2;       // not played for an AI runner
  const BOT_QUIET = 4;        // played at BOT_LEVEL for an AI runner

  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let muted = false;
  let voices = [];            // end time of every source that may still be sounding
  let live = [];              // sounds whose sources have not all ended
  let wind = null;            // { src, filter, gain }
  let lastLane = -1;
  let lastGem = -1;

  function drop() {
    ctx = null; master = null; noiseBuf = null; wind = null;
    voices = []; live = []; lastLane = -1; lastGem = -1;
  }

  function setParam(p, v) { if (p) p.value = v; }
  function quiet(p) { if (p && typeof p.catch === 'function') p.catch(() => {}); }
  function optOf(o) { return o !== null && typeof o === 'object' ? o : null; }
  function isBot(o) { const opt = optOf(o); return !!opt && opt.bot === true; }
  function num(v, fallback) { return typeof v === 'number' && Number.isFinite(v) ? v : fallback; }

  // The running context, or null. A context that is not running is asked to resume and the
  // sound is skipped: its clock stands still, so anything scheduled now would pile up and
  // all play at once later.
  function ensureCtx() {
    if (muted) return null;
    try {
      if (ctx && ctx.state === 'closed') drop();
      if (!ctx) {
        const AC = root.AudioContext || root.webkitAudioContext;
        if (typeof AC !== 'function') return null;
        const c = new AC();
        const m = c.createGain();
        m.gain.value = MASTER;
        if (typeof c.createDynamicsCompressor === 'function') {
          const l = c.createDynamicsCompressor();
          setParam(l.threshold, -14);
          setParam(l.knee, 6);
          setParam(l.ratio, 6);
          setParam(l.attack, 0.003);
          setParam(l.release, 0.12);
          m.connect(l);
          l.connect(c.destination);
        } else {
          m.connect(c.destination);
        }
        ctx = c; master = m;
      }
      if (ctx.state && ctx.state !== 'running') {
        if (typeof ctx.resume === 'function') quiet(ctx.resume());
        return null;
      }
      return ctx;
    } catch {
      return null;
    }
  }

  function noiseBuffer(c) {
    if (noiseBuf) return noiseBuf;
    const rate = c.sampleRate || 44100;
    const len = Math.max(1, Math.floor(rate * 0.8));
    const buf = c.createBuffer(1, len, rate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    noiseBuf = buf;
    return buf;
  }

  // Starts one sound that will use `sources` oscillators or noise players. Returns null
  // when it cannot or should not play. Each sound has its own bus gain, so stop() can fade
  // out what is sounding without touching the master.
  function begin(o, sources, flags) {
    const opt = optOf(o);
    const bot = !!opt && opt.bot === true;
    if (bot && (flags & BOT_SILENT)) return null;
    const c = ensureCtx();
    if (!c || !master) return null;
    const now = c.currentTime;
    if (voices.length) {
      let k = 0;
      for (let i = 0; i < voices.length; i++) if (voices[i] > now) voices[k++] = voices[i];
      voices.length = k;
    }
    if (voices.length + sources > ((flags & MUST) ? HARD_VOICES : MAX_VOICES)) return null;
    const bus = c.createGain();
    const s = {
      c, t: now + 0.005, out: bus, bus,
      lvl: bot && (flags & BOT_QUIET) ? BOT_LEVEL : 1,
      nodes: [bus], srcs: [], left: 0,
    };
    const pan = opt ? Math.max(-1, Math.min(1, num(opt.pan, 0))) * PAN : 0;
    if (pan !== 0 && typeof c.createStereoPanner === 'function') {
      const p = c.createStereoPanner();
      setParam(p.pan, pan);
      bus.connect(p);
      p.connect(master);
      s.nodes.push(p);
    } else {
      bus.connect(master);
    }
    live.push(s);
    return s;
  }

  function release(s) {
    for (let i = 0; i < s.nodes.length; i++) { try { s.nodes[i].disconnect(); } catch { /* already gone */ } }
    s.nodes.length = 0;
    s.srcs.length = 0;
    const at = live.indexOf(s);
    if (at >= 0) live.splice(at, 1);
  }

  // Starts a source and releases the sound's nodes once its last source has ended.
  function run(s, src, at, end) {
    s.left++;
    s.nodes.push(src);
    s.srcs.push(src);
    voices.push(end);
    src.onended = () => { if (--s.left <= 0) release(s); };
    src.start(at);
    src.stop(end);
  }

  // One envelope: a short attack so nothing clicks, then an exponential decay.
  function envelope(g, at, dur, peak, attack) {
    const a = Math.min(attack || 0.006, dur * 0.6);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), at + a);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  }

  // A tone gliding from f1 to f2.
  function tone(s, type, f1, f2, at, dur, peak, attack) {
    const t0 = s.t + at;
    const osc = s.c.createOscillator();
    const g = s.c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, t0);
    if (f2 && f2 !== f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + dur);
    envelope(g, t0, dur, peak * s.lvl, attack);
    osc.connect(g);
    g.connect(s.out);
    s.nodes.push(g);
    run(s, osc, t0, t0 + dur + 0.03);
  }

  // A melody on one oscillator: notes are [frequency, start, length], in order.
  function melody(s, type, notes, peak) {
    const osc = s.c.createOscillator();
    const g = s.c.createGain();
    osc.type = type;
    let end = s.t;
    for (let i = 0; i < notes.length; i++) {
      const at = s.t + notes[i][1];
      const gap = i + 1 < notes.length ? notes[i + 1][1] - notes[i][1] - 0.004 : notes[i][2];
      const dur = Math.max(0.02, Math.min(notes[i][2], gap));
      osc.frequency.setValueAtTime(notes[i][0], at);
      envelope(g, at, dur, peak * s.lvl);
      end = at + dur;
    }
    osc.connect(g);
    g.connect(s.out);
    s.nodes.push(g);
    run(s, osc, s.t + notes[0][1], end + 0.03);
  }

  // Filtered noise, with the filter sweeping from f1 to f2.
  function noise(s, kind, f1, f2, q, at, dur, peak, attack) {
    const t0 = s.t + at;
    const src = s.c.createBufferSource();
    const f = s.c.createBiquadFilter();
    const g = s.c.createGain();
    src.buffer = noiseBuffer(s.c);
    src.loop = true;
    f.type = kind;
    setParam(f.Q, q);
    f.frequency.setValueAtTime(f1, t0);
    if (f2 && f2 !== f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + dur);
    envelope(g, t0, dur, peak * s.lvl, attack);
    src.connect(f);
    f.connect(g);
    g.connect(s.out);
    s.nodes.push(f, g);
    run(s, src, t0, t0 + dur + 0.03);
  }

  function semis(base, n) { return base * Math.pow(2, n / 12); }

  // True when a rate-limited sound played less than `gap` seconds ago on this context.
  function tooSoon(c, last, gap) {
    return last >= 0 && c.currentTime >= last && c.currentTime - last < gap;
  }

  function windOff(c) {
    const w = wind;
    wind = null;
    if (!w) return;
    try {
      const now = c.currentTime;
      w.gain.gain.cancelScheduledValues(now);
      w.gain.gain.setTargetAtTime(0, now, 0.008);
      w.src.onended = () => {
        try { w.src.disconnect(); w.filter.disconnect(); w.gain.disconnect(); } catch { /* already gone */ }
      };
      w.src.stop(now + 0.05);
    } catch { /* nothing to silence */ }
  }

  // Wraps a method so that it can never throw into the game loop.
  function safe(fn) {
    return function (o) {
      try { fn(o); } catch { /* a sound is never worth a broken frame */ }
    };
  }

  const api = {
    // Instant: the master gain falls (or returns) within 30 ms, taking with it what is
    // already scheduled. No context is made while muted.
    setMuted: safe((m) => {
      muted = !!m;
      if (!ctx || !master) return;
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(muted ? 0 : MASTER, now, 0.006);
    }),

    // Call from a tap or a key: makes the context and asks it to run.
    unlock: safe(() => { ensureCtx(); }),

    // Everything silent within 50 ms, wind off. The context is kept.
    stop: safe(() => {
      const c = ctx;
      if (!c || c.state === 'closed') return;
      const now = c.currentTime;
      const was = live;
      live = [];
      voices = [];
      lastLane = -1; lastGem = -1;
      for (let i = 0; i < was.length; i++) {
        const s = was[i];
        try {
          s.bus.gain.cancelScheduledValues(now);
          s.bus.gain.setTargetAtTime(0, now, 0.008);
        } catch { /* already gone */ }
        for (let k = 0; k < s.srcs.length; k++) {
          try { s.srcs[k].stop(now + 0.05); } catch { /* already stopped */ }
        }
      }
      windOff(c);
    }),

    // Stop and close the context; the next sound makes a new one.
    dispose: safe(() => {
      const c = ctx;
      api.stop();
      drop();
      if (c && c.state !== 'closed' && typeof c.close === 'function') quiet(c.close());
    }),

    ready: safe((o) => {
      const s = begin(o, 1, BOT_SILENT);
      if (s) tone(s, 'triangle', 520, 780, 0, 0.16, 0.09);
    }),

    // 3, 2, 1 step upwards; go() tops them.
    count: safe((n) => {
      const s = begin(null, 2, MUST);
      if (!s) return;
      const f = (typeof n === 'number' && COUNT_HZ[n]) || 440;
      tone(s, 'triangle', f, f, 0, 0.14, 0.13);
      tone(s, 'sine', f * 2, f * 2, 0, 0.1, 0.035);
    }),

    go: safe(() => {
      const s = begin(null, 2, MUST);
      if (!s) return;
      tone(s, 'triangle', 880, 880, 0, 0.42, 0.15);
      tone(s, 'sine', 1320, 1320, 0, 0.42, 0.05);
    }),

    jump: safe((o) => {
      const s = begin(o, 1, BOT_SILENT);
      if (s) tone(s, 'sine', 260, 620, 0, 0.16, 0.1);
    }),

    lane: safe((o) => {
      if (isBot(o)) return;
      const c = ensureCtx();
      if (!c || tooSoon(c, lastLane, LANE_GAP)) return;
      const s = begin(o, 1, BOT_SILENT);
      if (!s) return;
      lastLane = c.currentTime;
      tone(s, 'triangle', 420, 520, 0, 0.05, 0.03);
    }),

    land: safe((o) => {
      const s = begin(o, 2, BOT_SILENT);
      if (!s) return;
      tone(s, 'sine', 130, 60, 0, 0.09, 0.09);
      noise(s, 'lowpass', 500, 0, 0.7, 0, 0.05, 0.05);
    }),

    bounce: safe((o) => {
      const s = begin(o, 2, BOT_SILENT);
      if (!s) return;
      tone(s, 'sine', 180, 900, 0, 0.3, 0.12);
      tone(s, 'triangle', 360, 1800, 0, 0.22, 0.03);
    }),

    bump: safe((o) => {
      const s = begin(o, 2, BOT_QUIET);
      if (!s) return;
      tone(s, 'triangle', 190, 110, 0, 0.12, 0.14);
      noise(s, 'lowpass', 700, 0, 0.7, 0, 0.07, 0.08);
    }),

    stumble: safe((o) => {
      const s = begin(o, 2, BOT_SILENT);
      if (!s) return;
      tone(s, 'triangle', 240, 140, 0, 0.14, 0.11);
      noise(s, 'bandpass', 1200, 500, 1, 0, 0.09, 0.06);
    }),

    hit: safe((o) => {
      const s = begin(o, 2, MUST | BOT_QUIET);
      if (!s) return;
      tone(s, 'triangle', 190, 50, 0, 0.26, 0.2);
      noise(s, 'lowpass', 900, 200, 0.7, 0, 0.14, 0.2);
    }),

    knockdown: safe((o) => {
      const s = begin(o, 2, MUST | BOT_QUIET);
      if (!s) return;
      tone(s, 'triangle', 330, 45, 0, 0.7, 0.2);
      noise(s, 'lowpass', 1200, 150, 0.7, 0, 0.4, 0.15);
    }),

    respawn: safe((o) => {
      const s = begin(o, 1, BOT_SILENT);
      if (s) tone(s, 'sine', 330, 880, 0, 0.2, 0.1);
    }),

    // The pitch walks up a pentatonic scale with the combo: 10 pickups in a row is two
    // octaves up, and it stays there. A high gem rings a second note a fifth above.
    gem: safe((o) => {
      if (isBot(o)) return;
      const c = ensureCtx();
      if (!c || tooSoon(c, lastGem, GEM_GAP)) return;
      const s = begin(o, 2, BOT_SILENT);
      if (!s) return;
      lastGem = c.currentTime;
      const opt = optOf(o);
      const combo = Math.max(0, Math.floor(num(opt && opt.combo, 0)));
      const step = Math.min(24, PENTATONIC[combo % 5] + 12 * Math.floor(combo / 5));
      const f = semis(GEM_BASE, step);
      const high = !!(opt && opt.high);
      noise(s, 'highpass', high ? 8000 : 5500, 0, 0.7, 0, 0.04, 0.04);
      if (high) melody(s, 'triangle', [[f, 0, 0.05], [f * 1.5, 0.05, 0.13]], 0.075);
      else tone(s, 'sine', f, f, 0, 0.14, 0.07);
    }),

    letter: safe((o) => {
      const s = begin(o, 2, MUST | BOT_QUIET);
      if (!s) return;
      const opt = optOf(o);
      const i = Math.max(0, Math.min(4, Math.floor(num(opt && opt.index, 0))));
      const f = semis(LETTER_BASE, PENTATONIC[i]);
      melody(s, 'triangle', [[f, 0, 0.09], [f * 1.5, 0.09, 0.22]], 0.11);
      tone(s, 'sine', f * 2, f * 2, 0.09, 0.2, 0.03);
    }),

    wordComplete: safe((o) => {
      const s = begin(o, 2, MUST | BOT_QUIET);
      if (!s) return;
      melody(s, 'triangle', [
        [523.25, 0, 0.09], [659.25, 0.08, 0.09], [783.99, 0.16, 0.09], [1046.5, 0.24, 0.09], [1318.51, 0.32, 0.5],
      ], 0.14);
      const shimmer = [];
      for (let i = 0; i < 12; i++) shimmer.push([i % 2 ? 3135.96 : 2093, 0.2 + i * 0.05, 0.05]);
      melody(s, 'sine', shimmer, 0.03);
    }),

    powerEnd: safe((o) => {
      const s = begin(o, 1, BOT_QUIET);
      if (s) melody(s, 'triangle', [[659.25, 0, 0.11], [440, 0.11, 0.2]], 0.09);
    }),

    // A short burst of splinters over a low thud.
    smash: safe((o) => {
      const s = begin(o, 2, BOT_SILENT);
      if (!s) return;
      noise(s, 'bandpass', 2600, 700, 0.8, 0, 0.12, 0.12);
      tone(s, 'sine', 110, 45, 0, 0.16, 0.14);
    }),

    milestone: safe(() => {
      const s = begin(null, 1, 0);
      if (s) noise(s, 'bandpass', 400, 2400, 1.2, 0, 0.42, 0.09, 0.2);
    }),

    sprint: safe(() => {
      const s = begin(null, 2, 0);
      if (!s) return;
      tone(s, 'triangle', 330, 1320, 0, 0.5, 0.1, 0.25);
      noise(s, 'bandpass', 500, 4000, 1, 0, 0.5, 0.07, 0.3);
    }),

    finish: safe(() => {
      const s = begin(null, 2, MUST);
      if (!s) return;
      melody(s, 'triangle', [[783.99, 0, 0.09], [1046.5, 0.09, 0.09], [1567.98, 0.18, 0.52]], 0.15);
      noise(s, 'bandpass', 600, 3200, 1, 0, 0.5, 0.08, 0.15);
    }),

    fanfare: safe(() => {
      const s = begin(null, 3, MUST);
      if (!s) return;
      melody(s, 'triangle', [
        [523.25, 0, 0.12], [523.25, 0.14, 0.12], [523.25, 0.28, 0.12],
        [659.25, 0.42, 0.2], [783.99, 0.62, 0.22], [1046.5, 0.84, 0.63],
      ], 0.18);
      melody(s, 'triangle', [[392, 0.42, 0.2], [523.25, 0.62, 0.22], [659.25, 0.84, 0.63]], 0.08);
      melody(s, 'sine', [[130.81, 0, 0.4], [196, 0.42, 0.4], [261.63, 0.84, 0.63]], 0.1);
    }),

    tick: safe(() => {
      const s = begin(null, 1, 0);
      if (s) tone(s, 'sine', 1200, 1200, 0, 0.03, 0.04);
    }),

    // The rush of air, 0..1 with the speed: one looping noise voice, made the first time
    // it is asked to sound. It is not one of the capped voices. Once it exists its level
    // follows every call, also while muted (the master keeps it silent), so wind(0) always
    // takes.
    wind: safe((level) => {
      const v = Math.max(0, Math.min(1, num(level, 0)));
      if (wind && ctx && ctx.state !== 'closed') {
        const t = ctx.currentTime;
        wind.gain.gain.setTargetAtTime(WIND_PEAK * v, t, v > 0 ? WIND_GLIDE : 0.03);
        wind.filter.frequency.setTargetAtTime(450 + 900 * v, t, WIND_GLIDE);
        return;
      }
      if (v <= 0) return;
      const c = ensureCtx();
      if (!c || !master) return;
      const now = c.currentTime;
      const src = c.createBufferSource();
      const filter = c.createBiquadFilter();
      const gain = c.createGain();
      src.buffer = noiseBuffer(c);
      src.loop = true;
      filter.type = 'bandpass';
      setParam(filter.Q, 0.6);
      setParam(filter.frequency, 450 + 900 * v);
      gain.gain.value = 0;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start(now);
      wind = { src, filter, gain };
      gain.gain.setTargetAtTime(WIND_PEAK * v, now, WIND_GLIDE);
    }),
  };

  root.SH_RUNNER_AUDIO = api;
})();
