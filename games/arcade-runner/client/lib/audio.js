// Midnight Runner: WebAudio sound effects (window.SH_RUNNER_AUDIO).
//
// Pure synthesis, no samples. Every source goes through one master gain and a compressor
// used as a soft limiter, so stacked sounds never clip and the mix sits just above the game
// music. The file reads nothing but `window`; it is loaded on the phone page too, so it
// makes no AudioContext until a sound is asked for. No method throws, whatever it is given.
//
// A sound takes an optional `o`: { bot, pan (-1..1), combo (0..20), high, index (0..4),
// what ('shield' | 'jet' | 'magnet', for power) }. An AI runner's small sounds (jumps, gems)
// are not played at all; its big ones play at 35 %. Two sounds go on until they are told to
// stop, and take a level 0..1 again and again: wind(speed) and jet(1 while anybody flies).
//
// How it stays warm with at most two or three sources a sound: the oscillators play made-up
// instruments (WAVES) instead of bare waves, everything with a tune is in C, and the bright
// ones ring on in one shared echo.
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
  const LOOP_GLIDE = 0.1;     // time constant of wind and jet: about 0.3 s to arrive
  const ECHO_S = 0.17;        // the echo of the bright sounds: one clear answer, then almost nothing
  const ECHO_WET = 0.26;
  const PENTATONIC = [0, 2, 4, 7, 9];
  const GEM_BASE = 523.25;    // C5; the combo walks up a pentatonic scale from here
  const GEM_TOP = [24, 21, 19, 21]; // and dances at the top of it, so a long run never turns into one note
  const LETTER_BASE = 523.25;
  const COUNT_HZ = { 3: 440, 2: 494, 1: 554 };

  const MUST = 1;             // counts against HARD_VOICES instead of MAX_VOICES
  const BOT_SILENT = 2;       // not played for an AI runner
  const BOT_QUIET = 4;        // played at BOT_LEVEL for an AI runner
  const ECHO = 8;             // rings on in the shared echo

  // The instruments: how strong each overtone is, from the ground note up.
  const WAVES = {
    bell: [1, 0.12, 0.04, 0.34, 0, 0, 0.05],         // a marimba: soft, with a wooden knock
    glass: [1, 0.05, 0.3, 0, 0.2, 0, 0, 0.12],
    warm: [1, 0.5, 0.24, 0.1, 0.05],
    brass: [1, 0.8, 0.62, 0.42, 0.28, 0.17, 0.1, 0.05],
  };

  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let muted = false;
  let voices = [];            // end time of every source that may still be sounding
  let live = [];              // sounds whose sources have not all ended
  let waves = {};             // the instruments made for this context
  let echo = null;            // { in, wet }, or null without a DelayNode
  let gemRun = 0;             // gems in a row at the top of the scale
  let lastLane = -1;
  let lastGem = -1;

  function drop() {
    ctx = null; master = null; noiseBuf = null; echo = null; waves = {};
    wind.now = null; jet.now = null;
    voices = []; live = []; lastLane = -1; lastGem = -1; gemRun = 0;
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
        makeEcho(c, m);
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

  // One delay for all bright sounds. It ends in the master, so mute and the limiter hold it too.
  function makeEcho(c, m) {
    if (typeof c.createDelay !== 'function') return;
    const delay = c.createDelay(0.5), soft = c.createBiquadFilter(), wet = c.createGain();
    setParam(delay.delayTime, ECHO_S);
    soft.type = 'lowpass';
    setParam(soft.frequency, 2600);
    wet.gain.value = ECHO_WET;
    delay.connect(soft);
    soft.connect(wet);
    wet.connect(m);
    wet.connect(delay);
    echo = { in: delay, wet, off: false };
  }

  function voice(c, osc, name) {
    const over = WAVES[name];
    if (!over) { osc.type = name; return; }
    if (typeof c.createPeriodicWave !== 'function') { osc.type = 'triangle'; return; }
    if (!waves[name]) {
      const im = new Float32Array(over.length + 1);
      for (let i = 0; i < over.length; i++) im[i + 1] = over[i];
      waves[name] = c.createPeriodicWave(new Float32Array(im.length), im);
    }
    osc.setPeriodicWave(waves[name]);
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
    if ((flags & ECHO) && echo) {
      if (echo.off) { echo.off = false; echo.wet.gain.setTargetAtTime(ECHO_WET, now, 0.008); }
      bus.connect(echo.in);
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
    bend(s, type, f2 && f2 !== f1 ? [[f1, 0], [f2, dur]] : [[f1, 0]], at, dur, peak, attack);
  }

  // A tone that glides through the pitches [frequency, seconds from its start].
  function bend(s, type, points, at, dur, peak, attack) {
    const t0 = s.t + at;
    const osc = s.c.createOscillator();
    const g = s.c.createGain();
    voice(s.c, osc, type);
    osc.frequency.setValueAtTime(points[0][0], t0);
    for (let i = 1; i < points.length; i++) osc.frequency.exponentialRampToValueAtTime(Math.max(20, points[i][0]), t0 + points[i][1]);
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
    voice(s.c, osc, type);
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

  // A sound that goes on: one looping noise voice, made the first time it is asked to sound. It is not
  // one of the capped voices. Once it exists its level follows every call, also while muted (the master
  // keeps it silent), so level 0 always takes.
  function loop(kind, q, peak, low, high) {
    const self = {
      now: null,                // { src, filter, gain }
      set(level) {
        const v = Math.max(0, Math.min(1, num(level, 0)));
        const n = self.now;
        if (n && ctx && ctx.state !== 'closed') {
          const t = ctx.currentTime;
          n.gain.gain.setTargetAtTime(peak * v, t, v > 0 ? LOOP_GLIDE : 0.03);
          n.filter.frequency.setTargetAtTime(low + (high - low) * v, t, LOOP_GLIDE);
          return;
        }
        if (v <= 0) return;
        const c = ensureCtx();
        if (!c || !master) return;
        const at = c.currentTime;
        const src = c.createBufferSource();
        const filter = c.createBiquadFilter();
        const gain = c.createGain();
        src.buffer = noiseBuffer(c);
        src.loop = true;
        filter.type = kind;
        setParam(filter.Q, q);
        setParam(filter.frequency, low + (high - low) * v);
        gain.gain.value = 0;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(master);
        src.start(at);
        self.now = { src, filter, gain };
        gain.gain.setTargetAtTime(peak * v, at, LOOP_GLIDE);
      },
      off(c) {
        const n = self.now;
        self.now = null;
        if (!n) return;
        try {
          const at = c.currentTime;
          n.gain.gain.cancelScheduledValues(at);
          n.gain.gain.setTargetAtTime(0, at, 0.008);
          n.src.onended = () => {
            try { n.src.disconnect(); n.filter.disconnect(); n.gain.disconnect(); } catch { /* already gone */ }
          };
          n.src.stop(at + 0.05);
        } catch { /* nothing to silence */ }
      },
    };
    return self;
  }
  const wind = loop('bandpass', 0.6, 0.03, 450, 1350);     // the rush of air, with the speed
  const jet = loop('lowpass', 1.1, 0.1, 260, 760);         // the roar while a runner flies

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

    // Everything silent within 50 ms, wind, jet and echo too. The context is kept.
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
      wind.off(c);
      jet.off(c);
      gemRun = 0;
      if (echo) {
        echo.off = true;
        echo.wet.gain.cancelScheduledValues(now);
        echo.wet.gain.setTargetAtTime(0, now, 0.008);
      }
    }),

    // Stop and close the context; the next sound makes a new one.
    dispose: safe(() => {
      const c = ctx;
      api.stop();
      drop();
      if (c && c.state !== 'closed' && typeof c.close === 'function') quiet(c.close());
    }),

    ready: safe((o) => {
      const s = begin(o, 1, BOT_SILENT | ECHO);
      if (s) melody(s, 'bell', [[523.25, 0, 0.08], [783.99, 0.08, 0.22]], 0.1);
    }),

    // 3, 2, 1 step upwards; go() tops them.
    count: safe((n) => {
      const s = begin(null, 2, MUST | ECHO);
      if (!s) return;
      const f = (typeof n === 'number' && COUNT_HZ[n]) || 440;
      tone(s, 'bell', f, f, 0, 0.26, 0.15);
      tone(s, 'warm', f / 2, f / 2, 0, 0.16, 0.06);
    }),

    go: safe(() => {
      const s = begin(null, 3, MUST | ECHO);
      if (!s) return;
      tone(s, 'brass', 880, 880, 0, 0.46, 0.12);
      tone(s, 'brass', 1108.73, 1108.73, 0, 0.46, 0.06);
      tone(s, 'warm', 220, 440, 0, 0.4, 0.09);
    }),

    // A springy "hup" with air in it.
    jump: safe((o) => {
      const s = begin(o, 2, BOT_SILENT);
      if (!s) return;
      bend(s, 'warm', [[230, 0], [480, 0.07], [620, 0.19]], 0, 0.19, 0.09);
      noise(s, 'bandpass', 700, 2400, 0.8, 0, 0.17, 0.045, 0.03);
    }),

    // Air only: it is heard hundreds of times in a race.
    lane: safe((o) => {
      if (isBot(o)) return;
      const c = ensureCtx();
      if (!c || tooSoon(c, lastLane, LANE_GAP)) return;
      const s = begin(o, 1, BOT_SILENT);
      if (!s) return;
      lastLane = c.currentTime;
      noise(s, 'bandpass', 900, 2600, 0.7, 0, 0.12, 0.046, 0.03);
    }),

    land: safe((o) => {
      const s = begin(o, 2, BOT_SILENT);
      if (!s) return;
      tone(s, 'warm', 165, 62, 0, 0.11, 0.09);
      noise(s, 'lowpass', 1100, 260, 0.7, 0, 0.08, 0.06);
    }),

    // Cloth and shoes over the road, falling away.
    slide: safe((o) => {
      const s = begin(o, 2, BOT_SILENT);
      if (!s) return;
      noise(s, 'bandpass', 3200, 700, 0.7, 0, 0.44, 0.09, 0.02);
      tone(s, 'warm', 330, 130, 0, 0.26, 0.045);
    }),

    // Something rushed past the ear, and that was worth a wink.
    near: safe((o) => {
      const s = begin(o, 2, BOT_SILENT | ECHO);
      if (!s) return;
      noise(s, 'bandpass', 500, 3400, 1, 0, 0.24, 0.1, 0.13);
      melody(s, 'glass', [[1046.5, 0.1, 0.06], [1567.98, 0.17, 0.2]], 0.05);
    }),

    // Boing: up, a little back, and up again.
    bounce: safe((o) => {
      const s = begin(o, 2, BOT_SILENT);
      if (!s) return;
      bend(s, 'warm', [[150, 0], [520, 0.08], [390, 0.15], [900, 0.34]], 0, 0.36, 0.12);
      noise(s, 'bandpass', 600, 2800, 0.8, 0.02, 0.28, 0.035, 0.08);
    }),

    bump: safe((o) => {
      const s = begin(o, 2, BOT_QUIET);
      if (!s) return;
      tone(s, 'warm', 250, 92, 0, 0.15, 0.15);
      noise(s, 'lowpass', 1300, 350, 0.7, 0, 0.08, 0.1);
    }),

    stumble: safe((o) => {
      const s = begin(o, 2, BOT_SILENT);
      if (!s) return;
      melody(s, 'warm', [[233, 0, 0.08], [174.6, 0.085, 0.14]], 0.12);
      noise(s, 'bandpass', 1700, 500, 0.8, 0, 0.16, 0.08);
    }),

    hit: safe((o) => {
      const s = begin(o, 2, MUST | BOT_QUIET);
      if (!s) return;
      tone(s, 'warm', 230, 46, 0, 0.32, 0.2);
      noise(s, 'lowpass', 3000, 220, 0.7, 0, 0.22, 0.17);
    }),

    // A tumble: down, up a little, down, up a little, down.
    knockdown: safe((o) => {
      const s = begin(o, 2, MUST | BOT_QUIET);
      if (!s) return;
      bend(s, 'warm', [[392, 0], [247, 0.13], [294, 0.2], [165, 0.35], [196, 0.42], [48, 0.7]], 0, 0.72, 0.2);
      noise(s, 'lowpass', 2400, 150, 0.7, 0, 0.45, 0.15);
    }),

    respawn: safe((o) => {
      const s = begin(o, 1, BOT_SILENT | ECHO);
      if (s) melody(s, 'bell', [[392, 0, 0.08], [523.25, 0.07, 0.08], [783.99, 0.14, 0.24]], 0.1);
    }),

    // The pitch walks up a pentatonic scale with the combo: ten pickups in a row is two octaves up,
    // where it dances. A high gem rings a second note a fifth above.
    gem: safe((o) => {
      if (isBot(o)) return;
      const c = ensureCtx();
      if (!c || tooSoon(c, lastGem, GEM_GAP)) return;
      const s = begin(o, 2, BOT_SILENT | ECHO);
      if (!s) return;
      lastGem = c.currentTime;
      const opt = optOf(o);
      const combo = Math.max(0, Math.floor(num(opt && opt.combo, 0)));
      const step = combo < 10 ? PENTATONIC[combo % 5] + 12 * Math.floor(combo / 5) : GEM_TOP[gemRun++ % GEM_TOP.length];
      if (combo < 10) gemRun = 0;
      const f = semis(GEM_BASE, step);
      if (opt && opt.high) melody(s, 'bell', [[f, 0, 0.06], [f * 1.5, 0.055, 0.24]], 0.085);
      else tone(s, 'bell', f, f, 0, 0.26, 0.085);
      // The ping of the stone itself: an overtone that is not in tune, and gone at once.
      tone(s, 'sine', f * 2.76, f * 2.76, 0, 0.06, 0.035, 0.002);
    }),

    letter: safe((o) => {
      const s = begin(o, 2, MUST | BOT_QUIET | ECHO);
      if (!s) return;
      const opt = optOf(o);
      const i = Math.max(0, Math.min(4, Math.floor(num(opt && opt.index, 0))));
      const f = semis(LETTER_BASE, PENTATONIC[i]);
      melody(s, 'bell', [[f, 0, 0.1], [f * 1.5, 0.09, 0.1], [f * 2, 0.18, 0.28]], 0.13);
      tone(s, 'warm', f / 2, f / 2, 0, 0.34, 0.06);
    }),

    // HOURS is spelled and the Rush begins: up through the chord, over a wind that keeps rising.
    wordComplete: safe((o) => {
      const s = begin(o, 2, MUST | BOT_QUIET | ECHO);
      if (!s) return;
      melody(s, 'brass', [
        [523.25, 0, 0.09], [659.25, 0.08, 0.09], [783.99, 0.16, 0.09], [1046.5, 0.24, 0.13],
        [783.99, 0.36, 0.09], [1046.5, 0.44, 0.52],
      ], 0.15);
      noise(s, 'bandpass', 260, 5200, 0.9, 0, 0.95, 0.12, 0.8);
    }),

    powerEnd: safe((o) => {
      const s = begin(o, 1, BOT_QUIET | ECHO);
      if (s) melody(s, 'bell', [[783.99, 0, 0.1], [659.25, 0.1, 0.1], [523.25, 0.2, 0.24]], 0.1);
    }),

    // A pickup: the same rising call for all of them, and its own colour under it when `o.what` says which.
    power: safe((o) => {
      const s = begin(o, 2, MUST | BOT_QUIET | ECHO);
      if (!s) return;
      const opt = optOf(o), what = opt && opt.what;
      if (what === 'jet') {
        bend(s, 'warm', [[82, 0], [110, 0.12], [392, 0.6]], 0, 0.62, 0.13, 0.05);
        noise(s, 'lowpass', 240, 3600, 0.9, 0, 0.62, 0.15, 0.3);
        return;
      }
      melody(s, 'bell', [[523.25, 0, 0.08], [783.99, 0.07, 0.08], [1046.5, 0.14, 0.08], [1567.98, 0.21, 0.36]], 0.13);
      if (what === 'magnet') bend(s, 'warm', [[196, 0], [262, 0.09], [196, 0.18], [294, 0.27], [220, 0.36], [392, 0.5]], 0, 0.52, 0.08, 0.03);
      else tone(s, 'warm', 130.81, 261.63, 0, 0.5, 0.09, 0.12);
    }),

    // Glass: it took the blow for you.
    shieldBreak: safe((o) => {
      const s = begin(o, 2, MUST | BOT_QUIET | ECHO);
      if (!s) return;
      melody(s, 'glass', [[2093, 0, 0.05], [1396.9, 0.045, 0.05], [1760, 0.09, 0.06], [1046.5, 0.15, 0.07], [783.99, 0.22, 0.24]], 0.13);
      noise(s, 'highpass', 2200, 5200, 0.7, 0, 0.3, 0.13);
    }),

    jetEnd: safe((o) => {
      const s = begin(o, 2, BOT_QUIET);
      if (!s) return;
      tone(s, 'warm', 392, 98, 0, 0.44, 0.09, 0.03);
      noise(s, 'lowpass', 2600, 200, 0.8, 0, 0.4, 0.1, 0.03);
    }),

    // A short burst of splinters over a low thud.
    smash: safe((o) => {
      const s = begin(o, 2, BOT_SILENT);
      if (!s) return;
      noise(s, 'bandpass', 3400, 600, 0.6, 0, 0.18, 0.15);
      tone(s, 'warm', 170, 45, 0, 0.18, 0.15);
    }),

    // A new district: a gust and two bells of the town.
    milestone: safe(() => {
      const s = begin(null, 2, ECHO);
      if (!s) return;
      noise(s, 'bandpass', 300, 2600, 0.9, 0, 0.8, 0.09, 0.4);
      melody(s, 'bell', [[783.99, 0.2, 0.22], [1046.5, 0.42, 0.42]], 0.1);
    }),

    sprint: safe(() => {
      const s = begin(null, 2, ECHO);
      if (!s) return;
      tone(s, 'brass', 261.63, 1046.5, 0, 0.52, 0.1, 0.25);
      noise(s, 'bandpass', 500, 4400, 0.9, 0, 0.52, 0.11, 0.35);
    }),

    finish: safe(() => {
      const s = begin(null, 2, MUST | ECHO);
      if (!s) return;
      melody(s, 'brass', [[783.99, 0, 0.09], [1046.5, 0.09, 0.09], [1318.51, 0.18, 0.09], [1567.98, 0.27, 0.45]], 0.14);
      noise(s, 'highpass', 2400, 5200, 0.5, 0, 0.6, 0.1, 0.02);
    }),

    fanfare: safe(() => {
      const s = begin(null, 3, MUST | ECHO);
      if (!s) return;
      melody(s, 'brass', [
        [523.25, 0, 0.12], [523.25, 0.14, 0.12], [523.25, 0.28, 0.12],
        [659.25, 0.42, 0.2], [783.99, 0.62, 0.22], [1046.5, 0.84, 0.63],
      ], 0.17);
      melody(s, 'brass', [[392, 0.42, 0.2], [523.25, 0.62, 0.22], [659.25, 0.84, 0.63]], 0.09);
      melody(s, 'warm', [[130.81, 0, 0.4], [196, 0.42, 0.4], [261.63, 0.84, 0.63]], 0.12);
    }),

    tick: safe(() => {
      const s = begin(null, 1, 0);
      if (s) tone(s, 'bell', 1046.5, 1046.5, 0, 0.03, 0.05, 0.002);
    }),

    wind: safe((level) => wind.set(level)),
    jet: safe((level) => jet.set(level)),
  };

  root.SH_RUNNER_AUDIO = api;
})();
