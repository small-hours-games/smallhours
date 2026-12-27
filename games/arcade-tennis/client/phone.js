// Small Hours Tennis on the phone: the phone is the racket. It sends how it is held some 60 times a
// second, tells when it strokes the ball, and is the place where the hit is heard and felt.
//
// From the TV: { type: 'hit', kind, power, wing?, clean?, spin?, off?, volley?, x?, y?, again? }, 'rest', 'net' (its ball went into it),
//   { type: 'step', step: 'warmup' | 'play' | 'replay', lesson?: 'fh' | 'bh' | 'serve' } (sent again now and then),
//   { type: 'point', won, why?, sound? } (sound: the TV cannot take sides, so the phone does), { type: 'fault' } (the first one, to both),
//   { type: 'toss' } (this player's ball is in the air), { type: 'tip', text }, { type: 'rally', n }.
// To the TV: 'racket' (a stream), and once each 'stroke' (side is missing for a swipe), 'lift', { type: 'skip' } (warm-up or replay),
//   { type: 'touch', on } (it has no motion: swipes play). Over the server: tnIn from here, tnOut and tnPoint from the TV.
(function () {
  'use strict';

  const { createRacket, about } = window.SH_TENNIS_RACKET;
  const audio = window.SH_TENNIS_AUDIO;
  const WS_POSE_MS = 90;         // without a direct line the racket still follows, less smoothly
  const SWING = 2.5;             // m/s: faster than this the page is left alone, the sensors come first
  const SERVES = 4;              // m/s: a swipe cannot toss, and without a toss the match takes no slower serve
  const SAID_MS = 1500, TIP_MS = 7000, SKIP_MS = 2500;
  // Felt with the eyes on the TV, so each has its own rhythm. Never long: a buzz also shakes the sensors.
  const BUZZ = {
    tap: 12, toss: 10, edge: [13, 15, 13, 15, 13], smash: 44, net: [34, 40, 14], fault: [16, 70, 16],
    won: [22, 55, 22, 55, 36], lost: 48, game: [24, 50, 24, 50, 24, 130, 60], matchPoint: [18, 90, 18, 280, 18, 90, 18], win: [28, 60, 28, 60, 28, 60, 60],
  };
  const LESSON = {
    fh: [trKey('Forehand'), trKey('Swing with the glass towards the ball')], bh: [trKey('Backhand'), trKey('Swing with the back towards the ball')],
    serve: [trKey('Serve##tennis'), trKey('Lift to toss, then swing')],
  };

  const fresh = () => ({ step: 'warmup', game: {}, rally: 0, said: null, tip: null, lesson: '', second: false, skipAt: -1e9, called: null, games: null, rivalName: '' });
  const tn = { active: false, bound: false, aimed: false, motion: 'on', left: false, listening: false, racket: createRacket(), wsPoseAt: 0, down: null, size: [0, 0], ...fresh() };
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
    const r = tn.racket, pose = { type: 'racket', q: short(r.q), p: short(r.p), v: short(r.v), t: Math.round(now * 1000) / 1000, a: tn.aimed && !ready.isOpen() ? 1 : 0 };
    if (link.isOpen()) link.stream(pose);
    else if (now * 1000 - tn.wsPoseAt > WS_POSE_MS) { tn.wsPoseAt = now * 1000; send({ type: 'RTC_SIGNAL', signal: { tnIn: pose } }); }
  }

  /** Something that must arrive exactly once. */
  function tell(payload) { link.input(payload, { tnIn: payload }); }

  function onOrient(e) {
    if (!tn.active) return;
    const now = clock(), stroke = tn.racket.orient(e, now);
    if (!tn.racket.hasPose) return;                // a computer or a phone without the sensor
    if (tn.motion === 'denied') { tn.motion = 'on'; show(); }
    sendPose(now);
    if (stroke && tn.aimed && !ready.isOpen()) tell({ type: 'stroke', v: short(stroke.v), q: short(stroke.q), side: stroke.side, speed: Math.round(stroke.speed * 100) / 100 });
  }

  function onMove(e) {
    if (tn.active && tn.racket.move(e, clock()) && tn.aimed && !ready.isOpen()) tell({ type: 'lift' });
  }

  const motion = SH.motionAccess({
    onReady() {
      if (tn.listening) return;
      tn.listening = true;
      window.addEventListener('deviceorientation', onOrient);
      window.addEventListener('devicemotion', onMove);
    },
    onState(state) { tn.motion = state; ready.motion(state); show(); },
  });

  const ready = SH.getReady({
    hand: true,
    onReady(r) {
      if (r.how === 'none') tn.motion = 'denied';    // no motion to read: a swipe swings the racket
      else tn.racket.aim();
      tn.aimed = true;
      tn.left = r.left;
      tn.racket.setLeft(r.left);
      audio.tock(0.2, 'tap');
      awake();
      tellTouch();
      show();
    },
  });

  /** The TV has other words for somebody who swipes. */
  function tellTouch() { tell({ type: 'touch', on: tn.motion === 'denied' }); }

  /** The page's own lock may be gone, and during a match nobody touches the glass to get it back. */
  function awake() { if (typeof keepAwake === 'function') keepAwake(); }

  // --- What the TV says
  function fromTv(d) {
    if (!d) return;
    if (d.type === 'hit') struck(d);
    else if (d.type === 'rest') { tn.racket.straighten(); tn.rally = 0; soon(); }
    else if (d.type === 'step') {
      const lesson = LESSON[d.lesson] ? d.lesson : '';
      if (d.step === tn.step && lesson === tn.lesson) return;      // said again, for a phone that missed it
      tn.lesson = lesson;
      if (tn.aimed && tn.motion === 'denied') tellTouch();      // the TV may have been loaded again
      tn.step = d.step; tn.tip = null; tn.rally = 0; tn.skipAt = -1e9; soon();
    }
    else if (d.type === 'net') vibrate(BUZZ.net);        // felt here, heard over there
    else if (d.type === 'toss') vibrate(BUZZ.toss);
    else if (d.type === 'fault') { tn.racket.straighten(); tn.rally = 0; tn.second = true; say(tr('Fault##tennis'), tr('Second serve')); vibrate(BUZZ.fault); }
    else if (d.type === 'tip') { tn.tip = d.text ? { text: String(d.text).slice(0, 90), until: ms() + TIP_MS } : null; after('tip', TIP_MS + 20, soon); soon(); }
    else if (d.type === 'rally') { tn.rally = Number(d.n) || 0; tn.second = false; soon(); }
    else if (d.type === 'point') scored(d);
  }

  function struck(d) {
    const power = clamp(Number(d.power) || 0, 0, 1), frame = audio.isFrame(d);
    // The same ball again, a little harder: it has been heard already.
    if (!d.again) audio.hit(d);
    // A clean hit is one soft push that grows with the stroke; the frame rattles.
    vibrate(frame ? BUZZ.edge : d.kind === 'smash' ? BUZZ.smash : Math.round((15 + power * 21) * (d.clean < 0.6 ? 0.7 : 1)));
    // Early is far in front, near the tip; late is close to the hand.
    flash(d.x || 0, d.y != null ? d.y : frame ? (d.off > 0 ? -1 : 1) : clamp(-(d.off || 0) * 5, -0.6, 0.6), power);
    tn.second = false;
    if (tn.step === 'play' && !tn.rally) { tn.rally = 1; soon(); }
  }

  function say(title, hint, tone = '') {
    tn.said = { title, hint, tone };
    after('said', SAID_MS, () => { tn.said = null; soon(); });
    soon();
  }

  const WON = { ace: trKey('Ace!##tennis'), double: trKey('Double fault') };
  const LOST = { net: trKey('Net##tennis'), out: trKey('Out##tennis'), double: trKey('Double fault'), ace: trKey('Ace##tennis'), missed: trKey('Missed it'), winner: trKey('Too good') };
  function scored(d) {
    tn.racket.straighten();
    tn.rally = 0;
    tn.second = false;
    tn.tip = null;
    say(d.won ? tr(WON[d.why] || 'Your point!') : tr(LOST[d.why] || 'Lost that one'), '', d.won ? 'sun' : '');
    tn.said.at = tn.game.pointSerial || 0;              // the score that follows is called out below it
    if (d.sound) audio.mine(!!d.won);
    vibrate(d.won ? BUZZ.won : BUZZ.lost);
    awake();
  }

  /** x, y: where on the strings, -1..1 from their middle. Runs beside the page's own drawing. */
  function flash(x, y, power) {
    const f = el('tnFlash');
    if (!f || !f.animate) return;
    const at = `translate(${Math.round(tn.size[0] * (0.5 + x * 0.32))}px, ${Math.round(tn.size[1] * (0.43 - y * 0.3))}px)`;
    f.animate([{ transform: `${at} scale(0.4)`, opacity: 0.65 + power * 0.35 }, { transform: `${at} scale(${(0.95 + power * 0.7).toFixed(2)})`, opacity: 0 }], { duration: 240, easing: 'ease-out' });
  }

  // --- What the glass says
  /** Words wait until the racket is slow: a swing must not share its time with drawing. At most 0.8 s. */
  function soon(tries = 0) {
    const v = tn.racket.v;
    if (tries < 8 && tn.aimed && Math.hypot(v[0], v[1], v[2]) > SWING) after('show', 100, () => soon(tries + 1));
    else { clearTimeout(timers.show); show(); }
  }

  function rivalOf() {
    const id = (tn.game.players || []).find(p => p !== state.playerId);
    if (String(id).startsWith('bot_')) return { id, name: tn.game.rival || (SH.aiPersona && SH.aiPersona(id) || {}).name || tr('Computer') };
    // One who left is no longer in the list, and still has a name here.
    const name = (state.playerNames || {})[id];
    if (name) tn.rivalName = name;
    return { id, name: tn.rivalName || tr('Rival') };
  }

  const count = (of, id) => (tn.game[of] || {})[id] || 0;

  /** What the next point can decide: { deuce } or { mine, match, broken }, or null. */
  function stakeOf(a, b, rivalId) {
    if (a >= 3 && a === b) return { deuce: true };
    if (Math.max(a, b) < 3) return null;
    const mine = a > b, id = mine ? state.playerId : rivalId;
    return { mine, match: count('games', id) + 1 >= (tn.game.gamesToWin || 1), broken: tn.game.serverId !== id };
  }

  /** The score as an umpire says it: the server's first. */
  const SPOKEN = [trKey('Love##tennis'), trKey('Fifteen'), trKey('Thirty'), trKey('Forty')], ALL = [trKey('Love all'), trKey('Fifteen all'), trKey('Thirty all')];
  function callOf(a, b, rival) {
    if (a >= 3 && b >= 3) return a === b ? tr('Deuce') : a > b ? tr('Advantage you') : tr('Advantage {name}', { name: rival.name });
    if (a === b) return tr(ALL[a]);
    const [s, r] = tn.game.serverId === state.playerId ? [a, b] : [b, a];
    return `${tr(SPOKEN[s])} ${tr(SPOKEN[r]).toLowerCase()}`;
  }

  /** [title, hint, tone] for this moment: one short thing at a time. */
  function words(rival, a, b) {
    const { phase, winner, serverId, surrenderedBy, leftBy, pointSerial } = tn.game, touch = tn.motion === 'denied', stake = stakeOf(a, b, rival.id);
    if (phase === 'finished') return winner === state.playerId ? [tr('You win!'), surrenderedBy ? tr('{name} gave up', { name: rival.name }) : leftBy ? tr('{name} left', { name: rival.name }) : tr('What a match'), 'sun'] : [tr('{name} wins', { name: rival.name }), tr('Good match!')];
    if (!tn.aimed) return [tr('Get ready'), ''];
    if (tn.step === 'replay') return [tr('Replay'), tr('Look at the TV')];
    if (tn.step !== 'play') return touch ? [tr('Swipe to swing'), tr('Up for topspin, down for slice')] : LESSON[tn.lesson] ? LESSON[tn.lesson].map(t => tr(t)) : [tr('Warm up!'), tr('Glass side is forehand, back is backhand')];
    if (tn.said) return [tn.said.title, tn.said.hint || (tn.said.at < pointSerial ? callOf(a, b, rival) : ''), tn.said.tone];
    if (tn.rally) return [tn.rally >= 5 ? tr('Rally {n}', { n: tn.rally }) : '', ''];
    const mine = serverId === state.playerId, how = !mine ? '' : tr(touch ? 'Swipe up to serve' : 'Lift to toss, then swing');
    if (tn.second) return [tr('Second serve'), how];
    if (stake) {
      const title = tr(stake.deuce ? 'Deuce' : stake.match ? (stake.mine ? 'Match point!' : 'Save this one!') : stake.broken ? 'Break point!' : 'Game point!');
      return [title, mine ? tr(touch ? 'Your serve. Swipe up to serve' : 'Your serve. Lift to toss, then swing') : stake.deuce ? tr('Win two points in a row') : '', stake.mine || stake.deuce ? 'sun' : ''];
    }
    return mine ? [tr('Your serve'), how] : [tr('{name} serves', { name: rival.name }), ''];
  }

  function show() {
    const pad = el('tnPad');
    if (!pad) return;
    const { phase, serverId, pointLabels = {}, gamesToWin = 1 } = tn.game, over = phase === 'finished', rival = rivalOf(), me = state.playerId;
    const a = count('points', me), b = count('points', rival.id), counting = over || (tn.aimed && tn.step !== 'warmup');
    const games = id => count('games', id), label = id => (over ? games(id) : pointLabels[id] === 'AD' ? 'Ad' : pointLabels[id] || '0');
    let [title, hint, tone = ''] = words(rival, a, b);
    if (tn.tip && !over && ms() < tn.tip.until) hint = tn.tip.text;
    mark(pad, 'step', tn.aimed ? tn.step : 'aim');
    mark(pad, 'tone', tone);
    text('tnTitle', title);
    text('tnHint', hint);
    text('tnMyPoints', label(me));
    text('tnRivalPoints', label(rival.id));
    text('tnGames', over ? tr('Games##tennis') : gamesToWin > 1 ? tr('Games {a} \u2013 {b}', { a: games(me), b: games(rival.id) }) : '');
    text('tnRivalName', rival.name);
    mark(el('tnMine'), 'serving', String(!over && serverId === state.playerId));
    mark(el('tnTheirs'), 'serving', String(!over && serverId === rival.id));
    hide('tnScore', !counting);
    hide('tnCentre', !tn.aimed || tn.motion === 'denied' || over);
    hide('tnSkip', !tn.aimed || over || (tn.step !== 'warmup' && tn.step !== 'replay'));
    const skip = el('tnSkip'), waiting = ms() - tn.skipAt < SKIP_MS;
    if (skip && skip.disabled !== waiting) { skip.disabled = waiting; text('tnSkip', tr(waiting ? 'Skipping' : 'Skip')); }
  }

  /** A game is won, the last point may be next, or the match is over: felt once, after the point itself. */
  function moments(msg) {
    const me = state.playerId, rival = rivalOf().id, over = msg.phase === 'finished', stake = stakeOf(count('points', me), count('points', rival), rival);
    const sum = count('games', me) + count('games', rival), before = tn.games;
    tn.games = { sum, mine: count('games', me) };
    if (!over && before && sum === before.sum + 1) {
      const mine = tn.games.mine > before.mine;
      say(mine ? tr('Your game!') : tr('Game, {name}', { name: rivalOf().name }), tr('Games {a} \u2013 {b}', { a: count('games', me), b: count('games', rival) }), mine ? 'sun' : '');
      if (mine) after('moment', 350, () => vibrate(BUZZ.game));
    }
    const now = over ? 'over' : stake && stake.match ? `point ${msg.pointSerial}` : '';
    if (now === tn.called) return;
    const first = tn.called === null;                 // a phone that has just loaded says nothing
    tn.called = now;
    if (!now || first) return;
    after('moment', over ? 350 : 900, () => {
      if (over) { if (msg.winner === me) vibrate(BUZZ.win); return; }
      vibrate(BUZZ.matchPoint);
      if (!navigator.vibrate) audio.matchPoint();     // an iPhone cannot be felt, so it is heard
    });
  }

  function measure() { const pad = el('tnPad'); if (pad) tn.size = [pad.clientWidth, pad.clientHeight]; }

  function bind() {
    const pad = el('tnPad');
    if (tn.bound || !pad) return;
    tn.bound = true;
    // Measured here and not when a ball is hit: that would make the page lay itself out during a swing.
    if (typeof ResizeObserver === 'function') new ResizeObserver(measure).observe(pad); else window.addEventListener('resize', measure);
    pad.addEventListener('contextmenu', e => e.preventDefault());
    pad.addEventListener('pointerdown', e => {
      audio.wake();
      if (e.target.closest('button')) return;          // its own touch: not a swipe
      e.preventDefault();
      tn.down = { x: e.clientX, y: e.clientY, at: ms() };
    });
    pad.addEventListener('pointercancel', () => { tn.down = null; });
    pad.addEventListener('pointerup', e => {
      const d = tn.down;
      tn.down = null;
      if (!d) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (tn.motion === 'denied' && Math.hypot(dx, dy) > 30) swipe(dx, dy, ms() - d.at);
    });
    el('tnCentre').addEventListener('click', () => ready.again());
    el('tnSkip').addEventListener('click', () => {
      if (ms() - tn.skipAt < SKIP_MS) return;
      tn.skipAt = ms();
      tell({ type: 'skip' });
      vibrate(BUZZ.tap);
      after('skip', SKIP_MS + 20, show);
      show();
    });
  }

  /**
   * For a phone without motion: the swipe is the stroke, and its slant is where the ball goes. Slowly up is a lob,
   * slowly down a drop shot. It has no side: the player takes the ball with the one it needs, and the TV turns the racket.
   */
  function swipe(dx, dy, took) {
    const far = Math.hypot(dx, dy), serving = tn.game.serverId === state.playerId && !tn.rally;
    const pace = clamp(2.2 + far / Math.max(40, took) * 4, serving ? SERVES : 0, 14), steep = 0.5 + 0.7 * clamp((6 - pace) / 2.5, 0, 1);
    const q = about([0, 1, 0], Math.PI - clamp(dx / 140, -1.1, 1.1)), v = [dx / far * 0.9, -dy / far * steep, -0.8], long = Math.hypot(...v);
    tell({ type: 'stroke', v: short(v.map(c => c / long * pace)), q: short(q), speed: Math.round(pace * 100) / 100 });
  }

  function render(msg) {
    bind();
    // When somebody gave up, the game's own view still says 'playing'.
    if (msg.winner && msg.phase === 'playing') msg = { ...msg, phase: 'finished' };
    tn.active = msg.phase === 'playing';
    tn.game = msg;
    // Points are played: the word that the warm-up is over was lost on the way.
    if (msg.pointSerial > 0 && tn.step === 'warmup') tn.step = 'play';
    // The seat is the platform's, the character the game's own: the page's result list should say the same.
    const seat = msg.rival && msg.players.find(id => String(id).startsWith('bot_'));
    if (seat && msg.playerNames) msg.playerNames[seat] = msg.rival;
    if (msg.phase === 'finished') { tn.said = null; tn.second = false; }
    if (tn.active) { audio.wake(); link.start(); ready.start(); motion.start(); } else { motion.stop(); ready.stop(); }
    moments(msg);
    soon();
  }

  // --- The lobby
  /** The court as its player sees it, in the colours of the place. */
  const scene = (sky, more, ground, court) => `<svg viewBox="0 0 80 50" class="block w-full rounded-lg" aria-hidden="true"><path fill="${sky}" d="M0 0h80v50H0z"/>${more}<path fill="${ground}" d="M0 21h80v29H0z"/><path d="M29 23h22l19 24H10z" fill="${court}" stroke="#fff" stroke-width="1.3"/><path d="M40 26v21" stroke="#fff" stroke-width="1.1"/><path d="M13 28h54v6H13z" fill="#0b1530" opacity=".6"/><path d="M12 28h56" stroke="#fff" stroke-width="1.5"/><circle cx="40" cy="17" r="3" fill="#dcf52c"/></svg>`;
  const PLACES = [
    ['surprise', trKey('Surprise##tennis'), trKey('Any place'), () => '<svg viewBox="0 0 80 50" class="block w-full rounded-lg" aria-hidden="true"><path fill="#38bdf8" d="M0 0h20v50H0z"/><path fill="#a78bfa" d="M20 0h20v50H20z"/><path fill="#fb7185" d="M40 0h20v50H40z"/><path fill="#facc15" d="M60 0h20v50H60z"/><circle cx="40" cy="25" r="15" fill="#0b1530"/><text x="40" y="32" text-anchor="middle" font-size="21" font-weight="700" fill="#fff">?</text></svg>'],
    ['stadium', trKey('Stadium##tennis'), trKey('At night##tennis'), () => scene('#11183c', '<path d="M0 10l14 6h52l14-6v14H0z" fill="#33438a"/><path d="M0 15l14 4h52l14-4v2l-14 4H14L0 17z" fill="#5b6cc0"/><path d="M8 2h9v4H8zM63 2h9v4h-9z" fill="#fef3c7"/><path d="M12 6v7M68 6v7" stroke="#94a3b8"/>', '#234a9e', '#6141cc')],
    ['seaside', trKey('Seaside##tennis'), trKey('On clay'), () => scene('#fdba74', '<circle cx="60" cy="10" r="6" fill="#fff3c4"/><path fill="#1f9fb4" d="M0 15h80v9H0z"/><path d="M6 24V11M6 11l-5 2M6 11l5 2M6 11l-3-3M6 11l4-3" stroke="#14532d" stroke-width="1.8"/>', '#a8523a', '#c4643f')],
    ['city', trKey('City##tennis'), trKey('Fast balls'), () => scene('#a5d8ff', '<path d="M0 8h12v16H0zM14 4h11v20H14zM56 6h10v18H56zM68 10h12v14H68z" fill="#d97757"/><path d="M0 8l6-4 6 4zM56 6l5-4 5 4z" fill="#7c2d12"/><path d="M17 8h2v3h-2zM21 8h2v3h-2zM17 14h2v3h-2zM59 10h2v3h-2zM72 14h2v3h-2zM4 12h2v3H4z" fill="#fef3c7"/><circle cx="33" cy="17" r="6" fill="#2f9e60"/><circle cx="48" cy="18" r="5" fill="#2f9e60"/>', '#3d3c92', '#2c68cc')],
  ];
  const LEVELS = [['easy', trKey('Easy'), trKey('Slow and kind')], ['normal', trKey('Normal'), trKey('A fair fight')], ['hard', trKey('Hard'), trKey('Fast and wide')]];
  const LENGTHS = [['short', trKey('Short##tennis'), trKey('1 game##tennis')], ['normal', trKey('Normal'), trKey('First to 2 games')], ['long', trKey('Long##tennis'), trKey('First to 3 games')]];

  function lobbyOptions(config) {
    const chosen = (list, value, other) => (list.some(o => o[0] === value) ? value : other);
    const place = chosen(PLACES, config.place, 'surprise'), level = chosen(LEVELS, config.level, 'normal'), length = chosen(LENGTHS, config.length, 'normal');
    const button = (patch, on, body, cls) => `<button onclick="setGameOption(${patch})" aria-pressed="${on}" class="${cls} rounded-xl border-2 text-xs font-extrabold transition ${
      on ? 'bg-sky-50 border-sky-500 text-sky-900 shadow-sm' : 'bg-white/90 border-sky-200 text-slate-700'}">${body}</button>`;
    const both = (name, more) => `<span class="block text-sm">${tr(name)}</span><span class="block font-semibold text-slate-600 leading-tight">${tr(more)}</span>`;
    const row = (title, key, list, now) => `<div class="mt-3 mb-1 text-xs font-extrabold text-slate-700">${title}</div><div class="grid grid-cols-3 gap-2">${list.map(([id, name, more]) => button(`{ ${key}: '${id}' }`, now === id, both(name, more), 'px-1 py-2 min-h-[48px]')).join('')}</div>`;
    const places = PLACES.map(([id, name, more, picture]) => button(`{ place: '${id}' }`, place === id, `${picture()}<span class="block pt-1">${both(name, more)}</span>`, 'p-1')).join('');
    // Two people play each other: the level is the computer's.
    const pair = typeof connectedCount === 'function' && connectedCount() > 1;
    return `<div class="grid grid-cols-4 gap-2">${places}</div>${pair ? '' : row(tr('Computer'), 'level', LEVELS, level)}${row(tr('Match##tennis'), 'length', LENGTHS, length)}`;
  }

  SH.registerGame('tennis', {
    section: 'tennisSection',
    render,
    redraw: () => soon(),
    lobbyOptions,
    onRtcSignal(msg) {
      const sig = msg.signal;
      if (!sig || ready.signal(sig)) return;
      if (sig.tnPoint) send({ type: 'GAME_ACTION', action: { type: 'reportPoint', ...sig.tnPoint } });
      else if (sig.tnOut) fromTv(sig.tnOut);
      else link.signal(sig);
    },
    reset() {
      Object.values(timers).forEach(clearTimeout);
      tn.active = tn.aimed = false;
      Object.assign(tn, fresh());
      tn.racket = createRacket({ left: tn.left });
      motion.stop();
      ready.stop();
      window.removeEventListener('deviceorientation', onOrient);
      window.removeEventListener('devicemotion', onMove);
      tn.listening = false;
      link.close();
      audio.stop();
    },
  });
})();
