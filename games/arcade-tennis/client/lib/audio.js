// Small Hours Tennis: what is heard. The phone plays its own racket's hits, the TV the court, the rival, the
// crowd and the place, so a sound comes from where the ball is. sounds.js makes the sounds, each once, in a
// worker: playing one costs next to nothing, and nobody waits for one that is not made yet.
//
//   wake()                      from a touch, and early: it also has the ball's sounds made
//   place('stadium' | 'seaside' | 'city')   TV: its bed, its echo and the size of its crowd; place(null) ends it
//   hit({ kind, power, wing, spin, clean, volley, x, phone, again })   the match's hit event will do. x: metres,
//                               as this view sees it. phone: true on the TV for a hit the player's own phone plays:
//                               then the TV only adds the weight and the answer of the place. again: not heard
//   bounce('hard' | 'clay' | 'fast', pace m/s, { x, z })   z < 0 is the far half. x and z may be left out
//   net()  cord()  toss()  isFrame({ kind, clean })
//   rally(n)                    0 when a serve is waited for: the crowd stops talking. n at every hit: it holds
//                               its breath, more and more
//   crowd(v)                    they clap and cheer, 0..1, and talk again afterwards. After every point
//   call(what)                  instead of an umpire's voice: 'out', 'fault', 'let', 'ace', 'deuce', 'break point', 'match point'
//   point(won)  game(won)  win(won)  matchPoint()  count(go)
//   mine(won)                   the phone's own short sign for a point, for when the TV cannot take sides
//   setMuted(m)  stop()         stop(): when the game is left, always
//
// Sounds go to a limiter and then a soft ceiling, so nothing clips however much happens at once.
(function () {
  'use strict';

  const BALL = ['pock1', 'frame', 'pock0', 'pock2', 'smash', 'volley', 'lob', 'brushUp', 'brushDown', 'sweet'];
  const SIGNS = ['mine', 'theirs', 'matchPoint'];         // the phone's, after a while
  const EVENT = ['thump', 'hard', 'clay', 'net', 'cord', 'toss', 'fault', 'out', 'count', 'go', 'talk', 'point0', 'lost', 'clap', 'ooh', 'cheer', 'point1', 'point2', 'ace', 'deuce', 'breakPoint', 'matchPoint', 'game', 'gameLost', 'let', 'shush', 'whistle', 'win', 'goodGame'];
  // talk: how loud people talk between points. crowd: how many came. tail: what answers a hit.
  // now: heard now and then, [sounds, loud, seconds between, more by chance].
  const PLACES = {
    stadium: { bed: 0.07, talk: 0.17, crowd: 1, tail: 'tailStadium', answer: 0.11 },
    seaside: { bed: 0.115, talk: 0.05, crowd: 0.55, now: [['gull'], 0.03, 8, 13] },
    city: { bed: 0.12, talk: 0.09, crowd: 0.7, tail: 'tailCity', answer: 0.05, now: [['bird', 'bird', 'bell'], 0.028, 6, 11] },
  };
  const NOWHERE = { bed: 0, talk: 0, crowd: 0.9, tail: null, answer: 0 };
  // How loud a hit is, softest to hardest. The sounds themselves are all made equally loud to the ear.
  const SOFTEST = 0.4, SPREAD_DB = 8, FRAME = 0.36;     // under this much clean it was the frame
  const HUSHED = 0.12;               // of their talk, while the ball is in play
  const MOST = 28;                   // sounds at once; a rally has five or six
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const num = (v, other) => (Number.isFinite(v) ? v : other);

  let ctx = null, desk = null, muted = false, made = {}, wanted = new Set(), worker = null, sent = 0, resting = null;
  let live = new Set(), beds = [], talk = null, talking = 1, hush = null, clap = null, here = NOWHERE, hereId = null, nowTimer = null, signs = null, shots = 0, variant = 0, music = null, sleeping = null;

  function wake() {
    clearTimeout(sleeping);
    if (muted) return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!ctx && Ctx) { ctx = new Ctx({ latencyHint: 'interactive' }); build(); warm(BALL); signs = setTimeout(() => warm(SIGNS), 1500); }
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
    if (name === hereId) startBed(); else if (name === 'talk') startTalk();
  }
  function warm(names) {
    const list = names.filter(n => n && !made[n] && !wanted.has(n));
    if (!list.length) return;
    list.forEach(n => wanted.add(n));
    if (worker === null) {
      try {
        const url = URL.createObjectURL(new Blob([`const { bake } = (${window.SH_TENNIS_SOUNDS.kitchen})(); onmessage = e => { const { data, rate } = bake(e.data); postMessage([e.data, data, rate], [data.buffer]); };`], { type: 'text/javascript' }));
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
    const { bake } = window.SH_TENNIS_SOUNDS.kitchen();
    (function next() { const n = names.shift(); if (!n || !ctx) return; if (!made[n]) { const s = bake(n); keep(n, s.data, s.rate); } setTimeout(next, 30); })();
  }

  // --- Playing them
  function source(name, out, loud, { rate = 1, pan = 0, loop = false } = {}) {
    const s = ctx.createBufferSource(), g = ctx.createGain(), p = pan && ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    s.buffer = made[name]; s.playbackRate.value = rate; s.loop = loop;
    g.gain.value = loud;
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
    startTalk();
  }
  function open() {
    if (!wake() || !hereId) return;
    warm([here.tail, ...EVENT.slice(0, 6), hereId, ...EVENT.slice(6), 'hush']);     // the court is needed first
    startBed();
  }
  function startTalk() { if (beds.length && !talk && made.talk) talk = loop('talk', here.talk * talking, { pan: 0.1 }); }
  /** k 1: they talk; HUSHED: they watch. They stop faster than they start. */
  function talkAt(k) {
    if (k === talking) return;
    const tau = k < talking ? 0.35 : 1.1;
    talking = k;
    if (talk) glide(talk.g.gain, here.talk * k, tau);
  }
  function glide(param, to, tau) { const t = ctx.currentTime; param.cancelScheduledValues(t); param.setTargetAtTime(to, t, tau); }
  function later() {
    clearTimeout(nowTimer);
    const [names, loud, every, more] = here.now, name = names[Math.floor(Math.random() * names.length)];
    warm(names);
    nowTimer = setTimeout(() => { if (!beds.length) return; play(name, loud * (0.6 + Math.random() * 0.4), { room: true, pan: Math.random() * 1.4 - 0.7, rate: 0.92 + Math.random() * 0.14 }); later(); }, (every + Math.random() * more) * 1000);
  }
  function quiet(tau) {
    clearTimeout(nowTimer);
    if (ctx) [...beds, talk, hush, clap].forEach(v => fade(v, tau));
    beds = [];
    talk = hush = clap = null;
  }

  const answer = loud => { if (here.tail) play(here.tail, here.answer * loud, { room: true, rate: loose() }); };
  const side = x => clamp(num(x, 0) * 0.13, -0.5, 0.5);

  const isFrame = ({ kind, clean }) => kind === 'edge' || num(clean, 0.8) < FRAME;

  /** [sound, how loud from 0 to 1] for a hit. */
  function voice(kind, p, volley) {
    if (kind === 'smash') return ['smash', 0.8 + p * 0.2];
    if (kind === 'serve') return [p > 0.55 ? 'smash' : p > 0.2 ? 'pock2' : 'pock1', 0.4 + p * 0.5];
    if (kind === 'lob') return ['lob', 0.12 + p * 0.3];
    if (kind === 'drop' || kind === 'tap') return ['pock0', p * 0.2];
    if (volley) return ['volley', 0.22 + p * 0.45];
    return [p > 0.62 ? 'pock2' : p > 0.25 ? 'pock1' : 'pock0', (kind === 'slice' ? 0.1 : 0.18) + p * 0.62];
  }

  function hit({ kind, power, wing, spin, clean, volley, x, phone, again } = {}) {
    if (again) return;                                      // the same ball, a little harder: heard already
    const p = clamp(num(power, 0.4), 0, 1), pan = side(x), met = num(clean, 0.8), frame = isFrame({ kind, clean });
    const [name, level] = frame ? ['frame', 0.1 + p * 0.3] : voice(kind, p, volley), loud = SOFTEST * 10 ** (SPREAD_DB * level / 20);
    if (phone) { play('thump', loud * 0.75, { pan, rate: loose() * (1.06 - p * 0.12) }); answer(0.4 + p); return; }
    // The backhand is a little higher and drier: the ear learns which is which. Met badly it sounds flat.
    play(name, loud, { pan, rate: loose() * (wing === 'bh' && !frame ? 1.09 : 1) * (met < 0.6 && !frame ? 0.93 : 1) });
    if (frame) return;
    if (met > 0.9) play('sweet', 0.025 + p * 0.06, { pan });
    if (Math.abs(spin) > 0.3 && kind !== 'lob') play(spin > 0 ? 'brushUp' : 'brushDown', loud * (0.1 + Math.abs(spin) * 0.3), { pan });
    if (hereId) answer(0.3 + p);
  }

  /** v 0..1: clapping that swells and dies away, and voices on top when it was worth it. */
  function crowd(v) {
    warm(EVENT);
    const c = wake();
    v = clamp(num(v, 0.4), 0, 1);
    fade(hush, 0.25);
    hush = null;
    shots = 0;
    talkAt(1);
    if (!c || c.state !== 'running' || !made.clap) return;
    const t = c.currentTime, loud = here.crowd * (0.09 + v * 0.31), long = 0.35 + v * 1.9;
    fade(clap, 0.15);
    clap = source('clap', desk.room, 0.0001, { loop: true, rate: 0.96 + Math.random() * 0.08 });
    clap.g.gain.setTargetAtTime(loud, t, 0.14);
    clap.g.gain.setTargetAtTime(0, t + long, 0.3 + v * 0.5);
    clap.s.start(t, Math.random() * 2);
    clap.s.stop(t + long + (0.3 + v * 0.5) * 6);
    if (v > 0.35) play('cheer', here.crowd * (0.07 + v * v * 0.34), { room: true, rate: 0.94 + Math.random() * 0.12, wait: 0.05 });
    if (v > 0.75) play('whistle', here.crowd * 0.04, { room: true, wait: 0.5, pan: 0.3 });
  }

  function rally(n) {
    shots = num(n, 0);
    const c = wake(), tense = clamp((shots - 3) / 12, 0, 1);
    if (!c || c.state !== 'running') return;
    talkAt(HUSHED);
    if (!shots) fade(clap, 0.5);                            // the last hands stop for the serve
    if (!tense) { fade(hush, 0.3); hush = null; return; }
    if (!hush && made.hush) hush = loop('hush', 0.0001); else if (!made.hush) warm(['hush']);
    if (hush) { glide(hush.g.gain, here.crowd * (0.02 + tense * 0.14), 0.5); glide(hush.s.playbackRate, 1 + tense * 0.14, 0.6); }
    if (shots >= 8 && shots % 5 === 3) play('ooh', here.crowd * (0.1 + tense * 0.14), { room: true, rate: 1 + tense * 0.1, wait: 0.1 });
  }

  /** The music steps back for a moment. On the phone there is none. */
  function duck(seconds) {
    if (muted || typeof SH === 'undefined' || !SH.duckMusic) return;
    SH.duckMusic(true);
    clearTimeout(music);
    music = setTimeout(() => { music = null; SH.duckMusic(false); }, seconds * 1000);
  }
  function matchPoint() { duck(1.9); play('matchPoint', 0.5); play('shush', here.crowd * 0.05, { room: true, wait: 1.7, pan: -0.4 }); }
  const CALLS = {
    out: () => play('out', 0.11), fault: () => play('fault', 0.3), let: () => play('let', 0.14),
    ace: () => play('ace', 0.32), deuce: () => play('deuce', 0.3), 'break point': () => play('breakPoint', 0.3), 'match point': matchPoint,
  };

  window.SH_TENNIS_AUDIO = {
    wake,
    setMuted(m) {
      m = !!m;
      if (m === muted) return;
      muted = m;
      if (ctx) desk.end.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.02);
      if (m) quiet(0.05); else if (ctx || hereId) open();
    },
    place(name) {
      const id = Object.hasOwn(PLACES, name || '') ? name : null;
      if (id === hereId && (beds.length || !id)) return;
      quiet(0.5);
      hereId = id;
      here = id ? PLACES[id] : NOWHERE;
      talking = 1;
      if (id) open();
    },
    hit,
    /** Met with the frame and not with the strings. */
    isFrame,
    tock(power, kind) { hit({ power, kind }); },
    bounce(surface, pace, { x, z } = {}) {
      warm(EVENT);
      // The far half is a little further away.
      const clay = surface === 'clay', far = z < 0;
      play(clay ? 'clay' : 'hard', clamp(0.17 + num(pace, 14) * 0.012, 0.22, 0.5) * (far ? 0.72 : 1), { pan: side(x), rate: loose() * (surface === 'fast' ? 1.12 : 1) * (far ? 0.96 : 1) });
      if (!clay) answer(0.25);
    },
    toss() { play('toss', 0.08); },
    net() { play('net', 0.5, { rate: loose() }); if (shots > 5) play('ooh', here.crowd * 0.24, { room: true, wait: 0.12 }); },
    cord() { play('cord', 0.45, { rate: loose() }); if (shots > 1) play('ooh', here.crowd * 0.15, { room: true, wait: 0.1, rate: 1.08 }); },
    count(go) { play(go ? 'go' : 'count', go ? 0.3 : 0.24); },
    rally,
    crowd,
    call(what) { const say = CALLS[String(what).toLowerCase().replace(/[^a-z ]/g, '')]; if (say) say(); },
    point(won) { if (won) variant = (variant + 1) % 3; play(won ? `point${variant}` : 'lost', won ? 0.3 : 0.26); },
    game(won) { duck(1.6); play(won ? 'game' : 'gameLost', won ? 0.36 : 0.32); },
    mine(won) { play(won ? 'mine' : 'theirs', won ? 0.27 : 0.3); },
    win(won = true) { duck(4); play(won ? 'win' : 'goodGame', 0.42); },
    matchPoint,
    stop() {
      quiet(0.08);
      clearTimeout(signs);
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
