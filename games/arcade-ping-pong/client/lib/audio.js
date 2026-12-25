// Small Hours Ping Pong: what is heard. The phone plays its own racket's hits, the TV the table, the
// rival, the crowd and the place, so a sound comes from where the ball is. sounds.js makes the sounds,
// each once, in a worker: playing one costs next to nothing, and nobody waits for one that is not made yet.
//
//   wake()                      from a touch, and early: it also has the ball's sounds made
//   place('hall' | 'rooftop' | 'beach')   TV: its bed, its echo and the size of its crowd; place(null) ends it
//   hit({ kind, power, wing, spin, clean, x, phone })   phone: true on the TV for a hit the player's phone
//                               plays itself: then it is only a soft knock here, and the room answers
//   tock(power, kind)           the short form of hit()
//   table({ x, z, pace })  floor({ x })  net()  cord()  toss()
//   rally(n)                    the crowd warms up with every shot; rally(0) when a point starts
//   crowd(v)                    they clap and cheer, 0..1
//   point(won)  win(won)  matchPoint()  count(go)  call('Match point' | 'Deuce' | 'Ace!')
//   mine(won)                   the phone's own short sign for a point
//   setMuted(m)  stop()         stop(): when the game is left, always
//
// Sounds go to a limiter and then a soft ceiling, so nothing clips however much happens at once.
(function () {
  'use strict';

  const BALL = ['fh1', 'bh1', 'tap', 'fh0', 'bh0', 'fh2', 'bh2', 'block', 'smash', 'edge', 'brushUp', 'brushDown', 'sweet', 'mine', 'theirs', 'net', 'matchPoint'];
  const EVENT = ['table', 'floor', 'cord', 'toss', 'count', 'go', 'point0', 'point1', 'point2', 'lost', 'clap', 'cheer', 'ooh', 'deuce', 'ace', 'win', 'goodGame', 'whistle'];
  // murmur: talk under a bed that is too deep for a small TV. crowd: how many came. tail: what answers a hit. now: heard now and then, [sound, loud, seconds between, more by chance].
  const PLACES = {
    hall: { bed: 0.105, crowd: 1, tail: 'tailHall', answer: 0.09 },
    rooftop: { bed: 0.13, murmur: 0.08, crowd: 0.65, tail: 'tailRoof', answer: 0.035, now: ['horn', 0.018, 17, 22] },
    beach: { bed: 0.125, crowd: 0.55, now: ['gull', 0.03, 9, 14] },
  };
  const NOWHERE = { bed: 0, crowd: 0.9, tail: 'tailHall', answer: 0.06 };
  const MOST = 28;                   // sounds at once; a rally has five or six
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const num = (v, other) => (Number.isFinite(v) ? v : other);

  let ctx = null, desk = null, muted = false, made = {}, wanted = new Set(), worker = null, sent = 0, resting = null;
  let live = new Set(), beds = [], hush = null, clap = null, here = NOWHERE, hereId = null, nowTimer = null, shots = 0, variant = 0, music = null, sleeping = null;

  function wake() {
    clearTimeout(sleeping);
    if (muted) return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!ctx && Ctx) { ctx = new Ctx({ latencyHint: 'interactive' }); build(); warm(BALL); }
    // An iPhone calls it 'interrupted' after a phone call.
    if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
    return ctx;
  }

  const gain = (v, out) => { const g = ctx.createGain(); g.gain.value = v; g.connect(out); return g; };

  function build() {
    const end = gain(1, ctx.destination), roof = ctx.createWaveShaper(), limit = ctx.createDynamicsCompressor(), curve = new Float32Array(1025);
    // Straight up to 0.7, then a soft ceiling that never reaches 1. The curve covers -2..2.
    for (let i = 0; i < 1025; i++) { const x = (i - 512) / 256, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25)); }
    roof.curve = curve;
    limit.threshold.value = -8; limit.knee.value = 6; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.12;
    roof.connect(end);
    limit.connect(gain(0.5 * 0.68, roof));      // half for the curve; the browser's limiter lifts everything by a third
    desk = { end, fx: gain(1, limit), room: gain(1, limit) };
  }

  // --- Having sounds made
  function keep(name, data, rate) {
    if (!ctx || made[name]) return;
    made[name] = ctx.createBuffer(1, data.length, rate);
    made[name].getChannelData(0).set(data);
    wanted.delete(name);
    if (name === hereId) startBed(); else if (name === 'hall' && beds.length) murmur();
  }
  function warm(names) {
    const list = names.filter(n => n && !made[n] && !wanted.has(n));
    if (!list.length) return;
    list.forEach(n => wanted.add(n));
    if (worker === null) {
      try {
        const url = URL.createObjectURL(new Blob([`const { bake } = (${window.SH_PONG_SOUNDS.kitchen})(); onmessage = e => { const { data, rate } = bake(e.data); postMessage([e.data, data, rate], [data.buffer]); };`], { type: 'text/javascript' }));
        worker = new Worker(url);
        URL.revokeObjectURL(url);
        // Nothing more to make: the worker goes, and its memory with it.
        worker.onmessage = ({ data }) => { keep(...data); sent -= 1; clearTimeout(resting); if (!sent) resting = setTimeout(() => { if (!sent && worker) { worker.terminate(); worker = null; } }, 4000); };
        worker.onerror = () => { worker = false; sent = 0; slowly([...wanted]); };
      } catch { worker = false; }
    }
    if (worker) list.forEach(n => { sent += 1; worker.postMessage(n); }); else slowly(list);
  }
  /** Without a worker: one at a time, between frames. */
  function slowly(names) {
    const { bake } = window.SH_PONG_SOUNDS.kitchen();
    (function next() { const n = names.shift(); if (!n || !ctx) return; if (!made[n]) { const s = bake(n); keep(n, s.data, s.rate); } setTimeout(next, 30); })();
  }

  // --- Playing them
  function source(name, out, loud, { rate = 1, pan = 0, loop = false, soft = 0, wait = 0 } = {}) {
    const s = ctx.createBufferSource(), g = ctx.createGain(), p = pan && ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    s.buffer = made[name]; s.playbackRate.value = rate; s.loop = loop;
    g.gain.value = loud;
    // Without its sharp first touch it is no echo of the same sound from a phone.
    if (soft) { const t = ctx.currentTime + wait; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + soft); }
    s.connect(g);
    if (p) { p.pan.value = pan; g.connect(p).connect(out); } else g.connect(out);
    live.add(s);
    s.onended = () => { live.delete(s); s.disconnect(); g.disconnect(); p?.disconnect(); };
    return { s, g };
  }
  /** Plays a sound once. One that cannot be heard now is dropped: late, it would only confuse. */
  function play(name, loud, opts) {
    const c = wake();
    if (!c || c.state !== 'running' || loud < 0.002 || live.size >= MOST) return;
    if (!made[name]) { warm([name]); return; }
    source(name, opts?.room ? desk.room : desk.fx, loud, opts).s.start(c.currentTime + (opts?.wait || 0));
  }
  function loop(name, loud, opts) {
    const v = source(name, desk.room, 0.0001, { ...opts, loop: true });
    v.g.gain.setTargetAtTime(loud, ctx.currentTime, 0.8);
    v.s.start(ctx.currentTime, Math.random() * made[name].duration);
    return v;
  }
  function fade(v, tau) {
    if (!v) return;
    const t = ctx.currentTime;
    v.g.gain.cancelScheduledValues(t);
    v.g.gain.setTargetAtTime(0, t, tau);
    v.s.stop(t + tau * 6);
  }
  const loose = () => 0.975 + Math.random() * 0.05;       // no two hits are quite the same

  // --- The place
  function startBed() {
    if (!ctx || muted || beds.length || !here.bed || !made[hereId]) return;
    // Two of the same, not equally fast: wide, and it never comes round again.
    beds = [loop(hereId, here.bed, { pan: -0.6 }), loop(hereId, here.bed * 0.8, { pan: 0.6, rate: 0.91 })];
    if (here.now) later();
    if (here.murmur) { if (made.hall) murmur(); else warm(['hall']); }
  }
  function murmur() { if (here.murmur && beds.length < 3) beds.push(loop('hall', here.murmur, { pan: 0.15, rate: 0.95 })); }
  function later() {
    clearTimeout(nowTimer);
    const [name, loud, every, more] = here.now;
    warm([name]);
    nowTimer = setTimeout(() => { if (!beds.length) return; play(name, loud * (0.6 + Math.random() * 0.4), { room: true, pan: Math.random() * 1.4 - 0.7, rate: 0.92 + Math.random() * 0.14 }); later(); }, (every + Math.random() * more) * 1000);
  }
  function quiet(tau) {
    clearTimeout(nowTimer);
    if (ctx) [...beds, hush, clap].forEach(v => fade(v, tau));
    beds = [];
    hush = clap = null;
  }

  const answer = loud => { if (here.tail) play(here.tail, here.answer * loud, { room: true, rate: loose() }); };
  const side = x => clamp(num(x, 0) * 0.4, -0.5, 0.5);

  function hit({ kind, power, wing, spin, clean, x, phone } = {}) {
    const p = clamp(num(power, 0), 0, 1), pan = side(x);
    const plain = `${wing === 'bh' ? 'bh' : 'fh'}${p > 0.62 ? 2 : p > 0.25 ? 1 : 0}`;
    const name = kind === 'edge' || kind === 'tap' || kind === 'block' || kind === 'smash' ? kind : plain;
    const loud = { edge: 0.3, tap: 0.13 + p * 0.06, block: 0.24, smash: 1 }[name] || 0.14 + p * 0.5;
    if (phone) { play(name, loud * 0.4, { pan, rate: loose() * 0.97, soft: 0.006 }); answer(0.5 + p); return; }
    // Met badly it sounds a little flat; met exactly right something sings.
    play(name, loud, { pan, rate: loose() * (clean < 0.5 ? 0.92 : 1) });
    if (clean > 0.9 && kind !== 'edge' && kind !== 'tap') play('sweet', 0.03 + p * 0.07, { pan });
    if (Math.abs(spin) > 0.3 && kind !== 'edge' && kind !== 'block') play(spin > 0 ? 'brushUp' : 'brushDown', (0.1 + Math.abs(spin) * 0.16) * (0.5 + p * 0.5), { pan });
    if (hereId) answer(0.4 + p);
  }

  /** v 0..1: clapping that swells and dies away, and voices on top when it was worth it. */
  function crowd(v) {
    warm(EVENT);
    const c = wake();
    v = clamp(num(v, 0.4), 0, 1);
    fade(hush, 0.25);
    hush = null;
    shots = 0;
    if (!c || c.state !== 'running' || !made.clap) return;
    const t = c.currentTime, loud = here.crowd * (0.1 + v * 0.34), long = 0.35 + v * 1.9;
    fade(clap, 0.15);
    clap = source('clap', desk.room, 0.0001, { loop: true, rate: 0.96 + Math.random() * 0.08 });
    clap.g.gain.setTargetAtTime(loud, t, 0.12);
    clap.g.gain.setTargetAtTime(0, t + long, 0.25 + v * 0.45);
    clap.s.start(t, Math.random() * 2);
    clap.s.stop(t + long + (0.25 + v * 0.45) * 6);
    if (v > 0.35) play('cheer', here.crowd * (0.08 + v * v * 0.36), { room: true, rate: 0.94 + Math.random() * 0.12, wait: 0.05 });
    if (v > 0.75) play('whistle', here.crowd * 0.05, { room: true, wait: 0.5, pan: 0.3 });
  }

  function rally(n) {
    shots = num(n, 0);
    const c = wake(), tense = clamp((shots - 3) / 14, 0, 1);
    if (!c || c.state !== 'running') return;
    if (!tense) { fade(hush, 0.3); hush = null; return; }
    if (!hush && made.hush) hush = loop('hush', 0);
    hush?.g.gain.setTargetAtTime(here.crowd * (0.02 + tense * 0.15), c.currentTime, 0.5);
    hush?.s.playbackRate.setTargetAtTime(1 + tense * 0.14, c.currentTime, 0.6);
    if (shots >= 10 && shots % 6 === 4) play('ooh', here.crowd * (0.12 + tense * 0.14), { room: true, rate: 1 + tense * 0.1 });
  }

  /** The music steps back for a moment. On the phone there is none. */
  function duck(seconds) {
    if (muted || typeof SH === 'undefined' || !SH.duckMusic) return;
    SH.duckMusic(true);
    clearTimeout(music);
    music = setTimeout(() => { music = null; SH.duckMusic(false); }, seconds * 1000);
  }
  function matchPoint() { duck(1.8); play('matchPoint', 0.5); }

  window.SH_PONG_AUDIO = {
    wake,
    setMuted(m) {
      m = !!m;
      if (m === muted) return;
      muted = m;
      if (!ctx) return;
      desk.end.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.02);
      if (m) quiet(0.05); else { wake(); startBed(); }
    },
    place(name) {
      const id = Object.hasOwn(PLACES, name || '') ? name : null;
      if (id === hereId && (beds.length || !id)) return;
      quiet(0.5);
      hereId = id;
      here = id ? PLACES[id] : NOWHERE;
      if (!id || !wake()) return;
      warm([here.tail, ...EVENT, id, 'hush']);     // the table is needed first
      startBed();
    },
    hit,
    tock(power, kind) { hit({ power, kind }); },
    table({ x, z, pace } = {}) {
      warm(EVENT);
      // The far half is a little further away.
      play('table', clamp(0.14 + num(pace, 4) * 0.035, 0.18, 0.42) * (z < 0 ? 0.8 : 1), { pan: side(x), rate: loose() * (z < 0 ? 0.97 : 1) });
      answer(0.35);
    },
    toss() { play('toss', 0.09); },
    net() { play('net', 0.36, { rate: loose() }); if (shots > 7) play('ooh', here.crowd * 0.24, { room: true, wait: 0.12 }); },
    cord() { play('cord', 0.3, { rate: loose() }); if (shots > 2) play('ooh', here.crowd * 0.14, { room: true, wait: 0.1, rate: 1.08 }); },
    floor({ x } = {}) { play('floor', 0.13, { pan: side(x), rate: loose() }); },
    count(go) { play(go ? 'go' : 'count', go ? 0.3 : 0.2); },
    rally,
    crowd,
    point(won) { if (won) variant = (variant + 1) % 3; play(won ? `point${variant}` : 'lost', won ? 0.3 : 0.24); },
    mine(won) { play(won ? 'mine' : 'theirs', won ? 0.4 : 0.34); },
    win(won = true) { duck(4); play(won ? 'win' : 'goodGame', 0.42); },
    matchPoint,
    call(text) { if (/^match point/i.test(text)) matchPoint(); else if (/^deuce/i.test(text)) play('deuce', 0.3); else if (/^ace/i.test(text)) play('ace', 0.3); },
    stop() {
      quiet(0.08);
      hereId = null;
      here = NOWHERE;
      shots = 0;
      // A sleeping context costs no battery; the sounds stay for the next game.
      clearTimeout(sleeping);
      if (ctx) sleeping = setTimeout(() => { ctx.suspend().catch(() => {}); }, 5000);
    },
    /** For tests: what is playing and what is made. */
    stats: () => ({ live: live.size, beds: beds.length, made: Object.keys(made).length, wanted: wanted.size, state: ctx ? ctx.state : 'none' }),
  };
})();
