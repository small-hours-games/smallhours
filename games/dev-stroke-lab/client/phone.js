// Stroke Lab on the phone: three tones a stroke, "hit on the high one", and every reading of the
// motion sensors from one stroke to the next goes to the room.
(function () {
  'use strict';

  const SETS = window.SH_STROKE_SETS;
  const SLOT_MS = 2400, BEAT_MS = 1400, STEP_MS = 450, LEAD_MS = 900;   // the high tone comes BEAT_MS into each stroke's time
  const FELT = 120;                                       // degrees a second: anything slower was no stroke
  const el = id => document.getElementById(id);
  const text = (id, v) => { const e = el(id); if (e && e.textContent !== v) e.textContent = v; };
  const round = v => Math.round((v || 0) * 100) / 100;
  const act = (type, more) => send({ type: 'GAME_ACTION', action: { type, ...more } });

  const fresh = () => ({ active: false, listening: false, aimed: false, denied: false, at: 0, run: null, rows: [], felt: null, over: false });
  let st = fresh(), bound = false, sound = null;

  function onOrient(e) { if (st.run && e.beta != null) st.rows.push(['o', round(performance.now() - st.run.from), round(e.alpha), round(e.beta), round(e.gamma)]); }
  function onMove(e) {
    if (!st.run) return;
    const a = e.acceleration || {}, g = e.accelerationIncludingGravity || {}, r = e.rotationRate || {};
    st.rows.push(['m', round(performance.now() - st.run.from), ...[a.x, a.y, a.z, g.x, g.y, g.z, r.alpha, r.beta, r.gamma].map(round)]);
  }

  const motion = SH.motionAccess({
    onReady() {
      if (st.listening) return;
      st.listening = true;
      window.addEventListener('deviceorientation', onOrient);
      window.addEventListener('devicemotion', onMove);
    },
    onState(s) { ready.motion(s); },
  });

  const ready = SH.getReady({
    hand: true,
    onReady(r) {
      st.aimed = true;
      st.denied = r.how === 'none';
      act('about', { hand: r.left ? 'left' : 'right', phone: /iPhone|iPad/.test(navigator.userAgent) ? 'iphone' : 'other', aim: r.orient });
      if (!st.denied) act('now', { set: SETS[0].id, running: false });
      show();
    },
  });

  function tone(at, high) {
    const o = sound.createOscillator(), g = sound.createGain();
    o.frequency.value = high ? 1320 : 660;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(high ? 0.9 : 0.5, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.13);
    o.connect(g).connect(sound.destination);
    o.start(at);
    o.stop(at + 0.15);
  }

  function start(index) {
    if (st.run || !st.aimed || st.denied) return;
    st.at = index;
    st.felt = null;
    st.rows = [];
    const set = SETS[index];
    try { sound = sound || new (window.AudioContext || window.webkitAudioContext)(); sound.resume(); } catch { sound = null; }
    const run = st.run = { set, n: 0, felt: 0, from: performance.now() + LEAD_MS, timer: null };
    act('now', { set: set.id, running: true });
    if (sound && set.id !== 'none') {
      const zero = sound.currentTime + LEAD_MS / 1000;
      set.strokes.forEach((_, i) => { for (const [back, high] of [[2, false], [1, false], [0, true]]) tone(zero + (i * SLOT_MS + BEAT_MS - back * STEP_MS) / 1000, high); });
    }
    run.timer = setTimeout(next, LEAD_MS + SLOT_MS);
    show();
  }

  function next() {
    const run = st.run, until = (run.n + 1) * SLOT_MS;
    const rows = st.rows.filter(r => r[1] < until);
    st.rows = st.rows.filter(r => r[1] >= until);
    if (rows.some(r => r[0] === 'm' && Math.hypot(r[8], r[9], r[10]) > FELT)) run.felt += 1;
    act('take', { set: run.set.id, n: run.n, kind: run.set.strokes[run.n], beat: run.n * SLOT_MS + BEAT_MS, rows });
    run.n += 1;
    if (run.n < run.set.strokes.length) run.timer = setTimeout(next, run.from + (run.n + 1) * SLOT_MS - performance.now());
    else {
      st.felt = { set: run.set, felt: run.felt };
      st.run = null;
      st.at += 1;
      st.over = st.at >= SETS.length;
      if (st.over) act('done'); else act('now', { set: SETS[st.at].id, running: false });
    }
    show();
  }

  function show() {
    const pad = el('stPad');
    if (!pad) return;
    const run = st.run, set = SETS[Math.min(st.at, SETS.length - 1)], open = st.aimed && !st.denied && !run;
    pad.dataset.side = st.over || !st.aimed ? 'both' : set.side;
    el('stGo').hidden = !open || st.over;
    el('stAgain').hidden = !open || !st.felt;
    el('stEnd').hidden = !open || st.over || st.at <= SETS.findIndex(s => s.last);
    el('stCount').hidden = !run;
    if (run) text('stCount', String(run.set.strokes.length - run.n));
    if (st.denied) { text('stStep', ''); text('stTitle', 'No motion sensor'); text('stHow', 'This phone sends no motion, so it can\u2019t record strokes. Try another one.'); return; }
    if (!st.aimed) { text('stStep', ''); text('stTitle', 'Get ready'); text('stHow', ''); return; }
    const last = st.felt && st.felt.set.id !== 'none' && !st.felt.set.cues ? `${st.felt.set.title}: ${st.felt.felt} of ${st.felt.set.strokes.length} strokes felt. ` : '';
    if (st.over) { text('stStep', 'All done'); text('stTitle', 'Thank you!'); text('stHow', 'Keep the game open on the TV until the recording has been fetched.'); return; }
    text('stStep', `${last}${st.at + 1} of ${SETS.length}`);
    text('stTitle', run && set.cues ? set.cues[run.n] : set.title);
    text('stHow', run && run.n ? '' : `${set.how}${set.id === 'none' || set.id === 'serve' || set.cues ? '' : '. Hit on the high tone'}`);
  }

  function bind() {
    if (bound || !el('stPad')) return;
    bound = true;
    el('stPad').addEventListener('contextmenu', e => e.preventDefault());
    el('stGo').addEventListener('click', () => start(st.at));
    el('stEnd').addEventListener('click', () => { if (st.run) return; st.over = true; act('done'); show(); });
    el('stAgain').addEventListener('click', () => { st.over = false; start(SETS.indexOf(st.felt.set)); });
  }

  SH.registerGame('stroke-lab', {
    section: 'strokeLabSection',
    render() { bind(); if (!st.active) { st.active = true; ready.start(); motion.start(); } show(); },
    onRtcSignal(msg) { if (msg.signal) ready.signal(msg.signal); },
    reset() {
      clearTimeout(st.run?.timer);
      motion.stop();
      ready.stop();
      window.removeEventListener('deviceorientation', onOrient);
      window.removeEventListener('devicemotion', onMove);
      try { sound?.close(); } catch { /* already closed */ }
      sound = null;
      st = fresh();
    },
  });
})();
