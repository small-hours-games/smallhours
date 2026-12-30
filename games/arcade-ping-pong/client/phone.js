// Small Hours Ping Pong on the phone: the phone is the racket. It sends how it is held some 60 times
// a second, tells when it strokes the ball, and is the place where the hit is heard and felt.
//
// From the TV: { type: 'hit', kind, power, x, y, wing?, clean?, spin?, again? }, 'rest', 'net' (its ball went into it),
//   { type: 'step', step: 'warmup' | 'play' | 'replay' } (sent again now and then), { type: 'point', won, why? }, { type: 'tip', text }, { type: 'rally', n }.
// To the TV: 'racket' (a stream), and once each 'stroke', 'lift', { type: 'skip' } (warm-up or replay),
//   { type: 'touch', on } (it has no motion: swipes play).
(function () {
  'use strict';

  const { createRacket, fromAngles, mul, about } = window.SH_PONG_RACKET;
  const audio = window.SH_PONG_AUDIO;
  const WS_POSE_MS = 90;         // without a direct line the racket still follows, less smoothly
  const SWING = 2.5;             // m/s: faster than this the page is left alone, the sensors come first
  const SERVES = 3.6;            // m/s: a swipe cannot toss, and without a toss the match takes no slower serve
  const SAID_MS = 1500, TIP_MS = 7000, SKIP_MS = 2500;
  // Felt with the eyes on the TV, so each has its own rhythm. Never long: a buzz also shakes the sensors.
  const BUZZ = {
    tap: 12, block: [14, 26, 14], edge: [13, 15, 13, 15, 13], smash: 38, net: [34, 40, 14],
    won: [22, 55, 22, 55, 36], lost: 48, matchPoint: [18, 90, 18, 280, 18, 90, 18], win: [28, 60, 28, 60, 28, 60, 60],
  };

  const fresh = () => ({ step: 'warmup', game: {}, rally: 0, said: null, tip: null, skipAt: -1e9, netAt: -1e9, called: null, rivalName: '' });
  const pp = { active: false, bound: false, aimed: false, motion: 'on', left: false, listening: false, racket: createRacket(), wsPoseAt: 0, down: null, size: [0, 0], ...fresh() };
  const timers = {};
  const el = id => document.getElementById(id);
  const text = (id, value) => { const e = el(id); if (e && e.textContent !== String(value)) e.textContent = value; };
  const hide = (id, on) => { const e = el(id); if (e && e.hidden !== on) e.hidden = on; };
  const mark = (e, key, value) => { if (e && e.dataset[key] !== value) e.dataset[key] = value; };
  const ms = () => performance.now();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const clock = () => ms() / 1000;
  const short = list => list.map(v => Math.round(v * 1000) / 1000);
  function after(name, wait, fn) { clearTimeout(timers[name]); timers[name] = setTimeout(fn, wait); }

  function vibrate(p) { if (navigator.vibrate) { try { navigator.vibrate(p); } catch { /* not allowed */ } } }

  const link = SH.phoneLink({ onState() {}, onMessage: fromTv });

  function sendPose(now) {
    const r = pp.racket, pose = { type: 'racket', q: short(r.q), p: short(r.p), v: short(r.v), w: short(r.w), t: Math.round(now * 1000) / 1000, a: pp.aimed ? 1 : 0 };
    if (link.isOpen()) link.stream(pose);
    else if (now * 1000 - pp.wsPoseAt > WS_POSE_MS) { pp.wsPoseAt = now * 1000; send({ type: 'RTC_SIGNAL', signal: { ppIn: pose } }); }
  }

  /** Something that must arrive exactly once. */
  function tell(payload) { link.input(payload, { ppIn: payload }); }

  function onOrient(e) {
    if (!pp.active) return;
    const now = clock(), stroke = pp.racket.orient(e, now);
    if (!pp.racket.hasPose) return;                // a computer or a phone without the sensor
    if (pp.motion === 'denied') { pp.motion = 'on'; show(); }
    sendPose(now);
    if (stroke && pp.aimed && !ready.isOpen()) tell({ type: 'stroke', v: short(stroke.v), q: short(stroke.q), side: stroke.side, speed: Math.round(stroke.speed * 100) / 100 });
  }

  function onMove(e) {
    if (pp.active && pp.racket.move(e, clock()) && pp.aimed && !ready.isOpen()) tell({ type: 'lift' });
  }

  const motion = SH.motionAccess({
    onReady() {
      if (pp.listening) return;
      pp.listening = true;
      window.addEventListener('deviceorientation', onOrient);
      window.addEventListener('devicemotion', onMove);
    },
    onState(state) { pp.motion = state; ready.motion(state); show(); },
  });

  const ready = SH.getReady({
    hand: true,
    onReady(r) {
      if (r.how === 'none') pp.motion = 'denied';    // no motion to read: a swipe swings the racket
      else pp.racket.aim();
      pp.aimed = true;
      pp.left = r.left;
      pp.racket.setLeft(r.left);
      audio.tock(0.2, 'tap');
      awake();
      tellTouch();
      show();
    },
  });

  /** The TV has other words for somebody who swipes. */
  function tellTouch() { tell({ type: 'touch', on: pp.motion === 'denied' }); }

  /** The page's own lock may be gone, and during a match nobody touches the glass to get it back. */
  function awake() { if (typeof keepAwake === 'function') keepAwake(); }

  // --- What the TV says
  function fromTv(d) {
    if (!d) return;
    if (d.type === 'hit') struck(d);
    else if (d.type === 'rest') { pp.racket.straighten(); pp.rally = 0; soon(); }
    else if (d.type === 'step') {
      if (d.step === pp.step) return;                  // said again, for a phone that missed it
      if (pp.aimed && pp.motion === 'denied') tellTouch();      // the TV may have been loaded again
      pp.step = d.step; pp.tip = null; pp.rally = 0; pp.skipAt = -1e9; soon();
    }
    else if (d.type === 'net') { pp.netAt = ms(); audio.net(); vibrate(BUZZ.net); }
    else if (d.type === 'tip') { pp.tip = d.text ? { text: String(d.text).slice(0, 90), until: ms() + TIP_MS } : null; after('tip', TIP_MS + 20, soon); soon(); }
    else if (d.type === 'rally') { pp.rally = Number(d.n) || 0; soon(); }
    else if (d.type === 'point') scored(d);
  }

  function struck(d) {
    const power = Math.max(0, Math.min(1, d.power || 0));
    // The same ball again, a little harder: it has been heard already.
    if (!d.again) audio.hit({ kind: d.kind, power, wing: d.wing, spin: d.spin, clean: d.clean });
    vibrate(BUZZ[d.kind] || Math.round((14 + power * 18) * (d.clean < 0.5 ? 0.75 : 1)));
    flash(d.x || 0, d.y || 0, power);
    if (pp.step === 'play' && !pp.rally) { pp.rally = 1; soon(); }
  }

  const LOST = { net: trKey('Net##pingpong'), out: trKey('Out##pingpong'), fault: trKey('Fault##pingpong') };
  function scored(d) {
    pp.racket.straighten();
    pp.rally = 0;
    pp.tip = null;
    const net = !d.won && d.why === 'net' && ms() - pp.netAt > 1500;
    pp.said = { title: d.won ? tr(d.why === 'ace' ? 'Ace!##pingpong' : 'Your point!') : tr(LOST[d.why] || 'Lost that one'), won: !!d.won };
    if (net) audio.net();
    audio.mine(!!d.won);
    vibrate(net ? BUZZ.net : d.won ? BUZZ.won : BUZZ.lost);
    awake();
    after('said', SAID_MS, () => { pp.said = null; soon(); });
    soon();
  }

  /** x, y: where on the blade, -1..1 from its middle. Runs beside the page's own drawing. */
  function flash(x, y, power) {
    const f = el('ppFlash');
    if (!f || !f.animate) return;
    const at = `translate(${Math.round(pp.size[0] * (0.5 + x * 0.32))}px, ${Math.round(pp.size[1] * (0.38 - y * 0.26))}px)`;
    f.animate([{ transform: `${at} scale(0.35)`, opacity: 0.6 + power * 0.4 }, { transform: `${at} scale(${(1.1 + power * 0.7).toFixed(2)})`, opacity: 0 }], { duration: 240, easing: 'ease-out' });
  }

  // --- What the glass says
  /** Words wait until the racket is slow: a swing must not share its time with drawing. At most 0.8 s. */
  function soon(tries = 0) {
    const v = pp.racket.v;
    if (tries < 8 && pp.aimed && Math.hypot(v[0], v[1], v[2]) > SWING) after('show', 100, () => soon(tries + 1));
    else { clearTimeout(timers.show); show(); }
  }

  function rivalOf() {
    const id = (pp.game.players || []).find(p => p !== state.playerId);
    if (String(id).startsWith('bot_')) return { id, name: pp.game.rival || (SH.aiPersona && SH.aiPersona(id) || {}).name || tr('Computer') };
    // One who left is no longer in the list, and still has a name here.
    const name = (state.playerNames || {})[id];
    if (name) pp.rivalName = name;
    return { id, name: pp.rivalName || tr('Rival') };
  }

  /** null, or { mine } when the next point can end the match; deuce when it is level at the top. */
  function edgeOf(a, b) {
    if (Math.max(a, b) < 10) return null;
    return a === b ? { deuce: true } : { mine: a > b };
  }

  /** [title, hint, tone] for this moment: one short thing at a time. */
  function words(rival, a, b) {
    const { phase, winner, serverId, surrenderedBy, leftBy } = pp.game, touch = pp.motion === 'denied', edge = edgeOf(a, b);
    if (phase === 'finished') return winner === state.playerId ? [tr('You win!'), surrenderedBy ? tr('{name} gave up', { name: rival.name }) : leftBy ? tr('{name} left', { name: rival.name }) : tr('What a match'), 'sun'] : [tr('{name} wins', { name: rival.name }), tr('Good match!')];
    if (!pp.aimed) return [tr('Get ready'), ''];
    if (pp.step === 'replay') return [tr('Replay'), tr('Look at the TV')];
    if (pp.step !== 'play') return touch ? [tr('Swipe to swing'), tr('Up for topspin, down for backspin')] : [tr('Warm up!'), tr('Glass side is forehand, back is backhand')];
    if (pp.said) return [pp.said.title, '', pp.said.won ? 'sun' : ''];
    if (pp.rally) return [pp.rally >= 5 ? tr('Rally {n}', { n: pp.rally }) : '', ''];
    const mine = serverId === state.playerId, how = !mine ? '' : tr(touch ? 'Swipe up to serve' : 'Lift to toss, then swing');
    if (edge) return [tr(edge.deuce ? 'Deuce' : edge.mine ? 'Match point!' : 'Save this one!'), mine ? tr(touch ? 'Your serve. Swipe up to serve' : 'Your serve. Lift to toss, then swing') : edge.deuce ? tr('Two points ahead wins') : '', 'sun'];
    return mine ? [tr('Your serve'), how] : [tr('{name} serves', { name: rival.name }), ''];
  }

  function show() {
    const pad = el('ppPad');
    if (!pad) return;
    const { phase, scores = {}, serverId } = pp.game, over = phase === 'finished', rival = rivalOf();
    const a = scores[state.playerId] ?? 0, b = scores[rival.id] ?? 0, counting = over || (pp.aimed && pp.step !== 'warmup');
    let [title, hint, tone = ''] = words(rival, a, b);
    if (pp.tip && !over && ms() < pp.tip.until) hint = pp.tip.text;
    mark(pad, 'step', pp.aimed ? pp.step : 'aim');
    mark(pad, 'tone', tone);
    text('ppTitle', title);
    text('ppHint', hint);
    text('ppMyPoints', a);
    text('ppRivalPoints', b);
    text('ppRivalName', rival.name);
    mark(el('ppMine'), 'serving', String(!over && serverId === state.playerId));
    mark(el('ppTheirs'), 'serving', String(!over && serverId === rival.id));
    hide('ppScore', !counting);
    hide('ppCentre', !pp.aimed || pp.motion === 'denied' || over);
    hide('ppSkip', !pp.aimed || over || (pp.step !== 'warmup' && pp.step !== 'replay'));
    const skip = el('ppSkip'), waiting = ms() - pp.skipAt < SKIP_MS;
    if (skip && skip.disabled !== waiting) { skip.disabled = waiting; text('ppSkip', tr(waiting ? 'Skipping' : 'Skip')); }
  }

  /** The last point may be next, or the match is over: felt once, after the point itself. */
  function moments(msg) {
    const rival = rivalOf().id, s = msg.scores || {}, edge = edgeOf(s[state.playerId] ?? 0, s[rival] ?? 0);
    const now = msg.phase === 'finished' ? 'over' : edge && !edge.deuce ? `point ${msg.pointSerial}` : '';
    if (now === pp.called) return;
    const first = pp.called === null;                 // a phone that has just loaded says nothing
    pp.called = now;
    clearTimeout(timers.moment);
    if (!now || first) return;
    after('moment', now === 'over' ? 350 : 900, () => {
      if (now === 'over') { if (msg.winner === state.playerId) vibrate(BUZZ.win); return; }
      vibrate(BUZZ.matchPoint);
      if (!navigator.vibrate) audio.matchPoint();     // an iPhone cannot be felt, so it is heard
    });
  }

  function measure() { const pad = el('ppPad'); if (pad) pp.size = [pad.clientWidth, pad.clientHeight]; }

  function bind() {
    const pad = el('ppPad');
    if (pp.bound || !pad) return;
    pp.bound = true;
    // Measured here and not when a ball is hit: that would make the page lay itself out during a swing.
    if (typeof ResizeObserver === 'function') new ResizeObserver(measure).observe(pad); else window.addEventListener('resize', measure);
    pad.addEventListener('contextmenu', e => e.preventDefault());
    pad.addEventListener('pointerdown', e => {
      audio.wake();
      if (e.target.closest('button')) return;          // its own touch: not a swipe
      e.preventDefault();
      pp.down = { x: e.clientX, y: e.clientY, at: ms() };
    });
    pad.addEventListener('pointercancel', () => { pp.down = null; });
    pad.addEventListener('pointerup', e => {
      const d = pp.down;
      pp.down = null;
      if (!d) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (pp.motion === 'denied' && Math.hypot(dx, dy) > 30) swipe(dx, dy, ms() - d.at);
    });
    el('ppCentre').addEventListener('click', () => ready.again());
    el('ppSkip').addEventListener('click', () => {
      if (ms() - pp.skipAt < SKIP_MS) return;
      pp.skipAt = ms();
      tell({ type: 'skip' });
      vibrate(BUZZ.tap);
      after('skip', SKIP_MS + 20, show);
      show();
    });
  }

  /** For a phone without motion: the swipe is the stroke, and its slant is the face. */
  function swipe(dx, dy, took) {
    const far = Math.hypot(dx, dy), serving = pp.game.serverId === state.playerId && !pp.rally;
    const pace = clamp(2.5 + far / Math.max(40, took) * 3, serving ? SERVES : 0, 12);
    const q = mul(about([0, 1, 0], -Math.max(-0.6, Math.min(0.6, dx / 220))), mul(about([0, 1, 0], Math.PI), fromAngles(0, 90, 0)));
    const v = [dx / far * pace * 0.4, -dy / far * pace * 0.5, -pace * 0.8];
    tell({ type: 'stroke', v: short(v), q: short(q), speed: Math.round(pace * 100) / 100 });
  }

  function render(msg) {
    bind();
    // When somebody gave up, the game's own view still says 'playing'.
    if (msg.winner && msg.phase === 'playing') msg = { ...msg, phase: 'finished' };
    pp.active = msg.phase === 'playing';
    pp.game = msg;
    // Points are played: the word that the warm-up is over was lost on the way.
    if (msg.pointSerial > 0 && pp.step === 'warmup') pp.step = 'play';
    // The seat is the platform's, the character the game's own: the page's result list should say the same.
    const seat = msg.rival && msg.players.find(id => String(id).startsWith('bot_'));
    if (seat && msg.playerNames) msg.playerNames[seat] = msg.rival;
    if (msg.phase === 'finished') pp.said = null;
    if (pp.active) { audio.wake(); link.start(); ready.start(); motion.start(); } else { motion.stop(); ready.stop(); }
    moments(msg);
    soon();
  }

  // --- The lobby
  const scene = (sky, more) => `<svg viewBox="0 0 80 44" class="block w-full rounded-lg" aria-hidden="true"><rect width="80" height="44" fill="${sky}"/>${more}<path d="M18 31h44l5 6H13z" fill="#1d6fd1"/><path d="M13 37h54" stroke="#fff" stroke-width="1.6"/><path d="M38.5 27h3v10h-3z" fill="#fff"/><path d="M18 38v6M62 38v6" stroke="#0b1530" stroke-width="2"/></svg>`;
  const PLACES = [
    ['surprise', trKey('Surprise##pingpong'), () => '<svg viewBox="0 0 80 44" class="block w-full rounded-lg" aria-hidden="true"><path fill="#38bdf8" d="M0 0h20v44H0z"/><path fill="#a78bfa" d="M20 0h20v44H20z"/><path fill="#fb7185" d="M40 0h20v44H40z"/><path fill="#facc15" d="M60 0h20v44H60z"/><circle cx="40" cy="22" r="14" fill="#0b1530"/><text x="40" y="29" text-anchor="middle" font-size="20" font-weight="700" fill="#fff">?</text></svg>'],
    ['hall', trKey('Hall##pingpong'), () => scene('#16204a', '<path d="M0 26 12 6h56l12 20v18H0z" fill="#24316b"/><path d="M12 6h56l4 7H8z" fill="#33438a"/><path d="M20 3h10v3H20zM50 3h10v3H50z" fill="#fef3c7"/><path d="M0 34h80v10H0z" fill="#b3353f"/>')],
    ['rooftop', trKey('Rooftop##pingpong'), () => scene('#1b1440', '<circle cx="64" cy="9" r="5" fill="#fde68a"/><path d="M0 18h10v-6h9v9h8V9h10v12h9v-7h9v5h9v-4h16v29H0z" fill="#3b2a78"/><path d="M12 15h2v2h-2zM30 13h2v2h-2zM30 18h2v2h-2zM50 17h2v2h-2zM68 19h2v2h-2z" fill="#facc15"/><path d="M0 33h80v11H0z" fill="#57534e"/>')],
    ['beach', trKey('Beach##pingpong'), () => scene('#7dd3fc', '<circle cx="15" cy="9" r="5" fill="#fef08a"/><path d="M0 17h80v10H0z" fill="#0ea5b7"/><path d="M0 26h80v18H0z" fill="#f5d58f"/>')],
  ];
  const LEVELS = [['easy', trKey('Easy')], ['normal', trKey('Normal')], ['hard', trKey('Hard')]];

  function lobbyOptions(config) {
    const place = PLACES.some(p => p[0] === config.place) ? config.place : 'surprise', level = LEVELS.some(l => l[0] === config.level) ? config.level : 'normal';
    const button = (patch, on, body, cls) => `<button onclick="setGameOption(${patch})" aria-pressed="${on}" class="${cls} rounded-xl border-2 text-xs font-extrabold transition ${
      on ? 'bg-sky-50 border-sky-500 text-sky-900 shadow-sm' : 'bg-white/90 border-sky-200 text-slate-700'}">${body}</button>`;
    const places = PLACES.map(([id, name, picture]) => button(`{ place: '${id}' }`, place === id, `${picture()}<span class="block pt-1">${tr(name)}</span>`, 'p-1.5')).join('');
    // Two people play each other: the level is the computer's.
    const pair = typeof connectedCount === 'function' && connectedCount() > 1;
    const levels = pair ? '' : `<div class="grid grid-cols-3 gap-2 mt-2">${LEVELS.map(([id, name]) => button(`{ level: '${id}' }`, level === id, tr(name), 'p-2.5 min-h-[44px]')).join('')}</div>`;
    return `<div class="grid grid-cols-4 gap-2">${places}</div>${levels}`;
  }

  SH.registerGame('pingpong', {
    section: 'pingPongSection',
    render,
    redraw: () => soon(),
    lobbyOptions,
    onRtcSignal(msg) {
      const sig = msg.signal;
      if (!sig || ready.signal(sig)) return;
      if (sig.ppPoint) send({ type: 'GAME_ACTION', action: { type: 'reportPoint', ...sig.ppPoint } });
      else if (sig.ppOut) fromTv(sig.ppOut);
      else link.signal(sig);
    },
    reset() {
      Object.values(timers).forEach(clearTimeout);
      pp.active = pp.aimed = false;
      Object.assign(pp, fresh());
      pp.racket = createRacket({ left: pp.left });
      motion.stop();
      ready.stop();
      window.removeEventListener('deviceorientation', onOrient);
      window.removeEventListener('devicemotion', onMove);
      pp.listening = false;
      link.close();
      audio.stop();
    },
  });
})();
