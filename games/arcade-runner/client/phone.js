// Midnight Runner on the phone: swipe or tap the arrows to change lane, tap or raise the phone to jump,
// swipe down to slide.
// The TV runs the race and tells the phone how it stands ("st") and what just happened ("ev"),
// on the fast channel and over the WebSocket alike; the phone only shows it.
(function () {
  'use strict';

  const WORD = 'HOURS';
  const HUD_START = '❤️❤️❤️ • 💎 0';
  const HELLO_MS = 2000;          // ask the TV for the state this often ...
  const HELLO_QUIET_MS = 2500;    // ... while nothing has come for this long
  const SERVER_AFTER_MS = 3000;   // then the server's checkpoint fills in the numbers
  const READY_HOLD_MS = 1500;     // "READY!" at once after the own jump, then what the TV says
  const TAP_MS = 350, TAP_PX = 12;
  const UPWARDS = 1.6;            // a swipe jumps or slides only when it goes this much more up or down than sideways
  const DODGE_QUIET_MS = 300;     // changing lane or sliding jolts the phone: that is not a raise
  const REMEMBERED_EVENTS = 48;

  // Buzzes in ms. A phone that cannot buzz flashes instead: rose for trouble, gold for good news.
  const BUZZ = {
    press: 20, count: 40, go: [60, 40, 120], stumble: 60, hit: 180, down: [200, 80, 200], up: [40, 40, 40],
    bump: [50, 30, 50], shove: 30, gem: 25, bounce: 30, smash: 30, letter: [30, 30, 60],
    word: [60, 40, 60, 40, 200], powerEnd: 40, finish: [100, 60, 100, 60, 300],
    power: [30, 40, 30, 40, 90], shieldBreak: [140, 40, 60], near: [12, 30, 12],
  };
  const FLASH = { stumble: 'rose', hit: 'rose', down: 'rose', bump: 'rose', letter: 'gold', word: 'gold', finish: 'gold', power: 'gold', shieldBreak: 'rose' };

  // The hour in minutes after midnight at a part of the race: the same stops as the TV's sky (HOURS in tv-lib/0-kit.js).
  const HOURS = [[0, 0], [30, 120], [58, 220], [80, 290], [100, 345]];

  const blank = () => ({
    phase: null,                  // ready | count | run | finale | over, told by the TV; null before that
    n: 0, left: 0, ready: false, readyN: 0, total: 0, alive: true, down: 0,
    lives: 3, gems: 0, letters: 0, score: 0, combo: 0, power: 0, lane: 0, place: 0, of: 0,
    pct: 0, shield: 0, jet: 0, pull: 0,   // a TV page from before these existed leaves them at 0
  });

  const rn = {
    active: false, over: false, bound: false,
    s: blank(),
    run: '', v: 0, stAt: -1e9, upAt: -1e9, evIds: [],
    readyUntil: 0, readyTimer: null, helloTimer: null, jumpTimer: null, pulseTimer: null, flashTimer: null, fitTimer: null,
    motion: 'on', sensed: false,
    pointers: new Map(), dodgedAt: -1e9,
    chips: null, mask: -1, lane: null, pct: -1, avatar: null, resultHtml: null, players: null, doneMsg: null,
    scroll: null,                 // the page's own overscroll style while the controller has it
  };

  const el = id => document.getElementById(id);
  const text = (id, value) => { const e = el(id); if (e && e.textContent !== value) e.textContent = value; };
  const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
  const int = (v, lo, hi, or) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : or);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mult = combo => `×${(1 + combo * 0.1).toFixed(1)}`;
  const clockAt = pct => {
    let i = 1;
    while (i < HOURS.length - 1 && pct > HOURS[i][0]) i++;
    const [a, from] = HOURS[i - 1], [b, to] = HOURS[i], m = Math.floor(from + (to - from) * (pct - a) / (b - a));
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  };
  const myId = () => (typeof state !== 'undefined' && state ? state.playerId : null);

  // ---- Raising the phone -------------------------------------------------------------------

  // Raising the phone fast is a jump. What counts is the speed upwards, not the jolt: a tap on the
  // button jolts the phone but hardly moves it, and lowering it ends in an upward jolt too.
  const LIFT_SPEED = 0.75;      // m/s upwards
  const LIFT_AGAIN = 0.2;       // slower than this before the next one counts
  const LIFT_REST_MS = 450;
  const FORGET_S = 0.6;         // sensor errors add up, so old movement fades

  /** Feed it devicemotion events; true at the moment the phone is raised fast. */
  function liftDetector() {
    let g = null, speed = 0, last = 0, armed = true, firedAt = -1e9;
    return function (e, now) {
      const all = e.accelerationIncludingGravity, own = e.acceleration;
      if (!all || all.x == null) return false;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      const first = !last;
      last = now;
      if (own && own.x != null) g = [all.x - own.x, all.y - own.y, all.z - own.z];
      else if (!g) g = [all.x, all.y, all.z];
      else { const k = Math.min(1, dt / 1.5); g = [g[0] + (all.x - g[0]) * k, g[1] + (all.y - g[1]) * k, g[2] + (all.z - g[2]) * k]; }
      const size = Math.hypot(g[0], g[1], g[2]);
      if (first || size < 4) return false;
      // Movement along gravity. iPhones turn every sign around, which cancels out here.
      const up = ((all.x - g[0]) * g[0] + (all.y - g[1]) * g[1] + (all.z - g[2]) * g[2]) / size;
      speed = (speed + up * dt) * Math.exp(-dt / FORGET_S);
      if (!armed && speed < LIFT_AGAIN && now - firedAt > LIFT_REST_MS) armed = true;
      if (!armed || speed < LIFT_SPEED) return false;
      armed = false;
      firedAt = now;
      return true;
    };
  }
  SH.runnerLiftDetector = liftDetector;

  let lifted = null;
  function onMotion(e) {
    if (!rn.active || !lifted || !e) return;
    // Only a phone whose sensor really answers is told that raising it jumps.
    if (!rn.sensed && e.accelerationIncludingGravity && e.accelerationIncludingGravity.x != null) { rn.sensed = true; paint(); }
    const t = typeof e.timeStamp === 'number' && Number.isFinite(e.timeStamp) && e.timeStamp > 0 ? e.timeStamp : now();
    if (lifted(e, t) && now() - rn.dodgedAt > DODGE_QUIET_MS) sendCmd('jump');
  }
  function motionOff() { window.removeEventListener('devicemotion', onMotion); lifted = null; }

  const motion = SH.motionAccess({
    onReady() {
      motionOff();
      lifted = liftDetector();
      window.addEventListener('devicemotion', onMotion);
    },
    onState(s) { rn.motion = s; paint(); },
  });

  // ---- Feedback ----------------------------------------------------------------------------

  function buzz(kind) {
    const pattern = BUZZ[kind];
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(pattern); } catch { /* blocked before the first touch */ }
      return;
    }
    const tone = FLASH[kind], wrap = el('rnWrap');
    if (!tone || !wrap) return;
    wrap.classList.remove('rn-flash-rose', 'rn-flash-gold');
    wrap.classList.add(`rn-flash-${tone}`);
    clearTimeout(rn.flashTimer);
    rn.flashTimer = setTimeout(() => { rn.flashTimer = null; wrap.classList.remove('rn-flash-rose', 'rn-flash-gold'); }, 250);
  }

  function setLinkDot(isP2p) { el('rnLinkPill')?.classList.toggle('is-p2p', !!isP2p); }

  // ---- What the TV says --------------------------------------------------------------------

  function newRun(run) {
    rn.run = run;
    rn.v = 0;
    rn.evIds.length = 0;
    rn.readyUntil = 0;
  }

  function applyState(d) {
    if (d.run !== rn.run) newRun(d.run);
    else if (!(d.v > rn.v)) return;
    rn.v = typeof d.v === 'number' ? d.v : 0;
    rn.stAt = now();
    const s = rn.s;
    s.phase = ['ready', 'count', 'run', 'finale', 'over'].includes(d.phase) ? d.phase : s.phase || 'ready';
    s.n = int(d.n, 0, 3, 0);
    s.left = int(d.left, 0, 99, 0);
    s.ready = !!d.ready;
    s.readyN = int(d.readyN, 0, 99, 0);
    s.total = int(d.total, 0, 99, 0);
    s.alive = d.alive !== false;
    // The "up" event may overtake a state that was made a moment before it.
    s.down = rn.stAt - rn.upAt < 700 ? 0 : int(d.down, 0, 3, 0);
    s.lives = int(d.lives, 0, 3, s.lives);
    s.gems = int(d.gems, 0, 999, s.gems);
    s.letters = int(d.letters, 0, 31, s.letters);
    s.score = int(d.score, 0, 99999, s.score);
    s.combo = int(d.combo, 0, 20, 0);
    s.power = int(d.power, 0, 6, 0);
    s.lane = int(d.lane, -2, 2, s.lane);
    s.place = int(d.place, 0, 99, 0);
    s.of = int(d.of, 0, 99, 0);
    s.pct = int(d.pct, 0, 100, s.pct);
    s.shield = int(d.shield, 0, 1, 0);
    s.jet = int(d.jet, 0, 99, 0);
    s.pull = int(d.pull, 0, 99, 0);
    paint();
  }

  function applyEvent(d) {
    if (d.run !== rn.run) newRun(d.run);
    if (rn.evIds.includes(d.id)) return;
    rn.evIds.push(d.id);
    if (rn.evIds.length > REMEMBERED_EVENTS) rn.evIds.shift();
    const s = rn.s, kind = d.kind;
    if (!Object.prototype.hasOwnProperty.call(BUZZ, kind) || kind === 'press') return;
    if (kind === 'count') { s.phase = 'count'; s.n = int(d.n, 0, 3, 0); }
    else if (kind === 'go') { s.phase = 'run'; s.n = 0; }
    else if (kind === 'down') { s.phase = 'run'; s.down = int(d.n, 1, 3, 3); s.combo = 0; s.shield = s.jet = s.pull = 0; }
    else if (kind === 'up') { s.down = 0; rn.upAt = now(); }
    else if (kind === 'hit') s.combo = 0;
    else if (kind === 'letter') s.letters |= 1 << int(d.idx, 0, 4, 0);
    else if (kind === 'word') { s.letters = 0; s.power = 6; }
    else if (kind === 'powerEnd') s.power = 0;
    // The seconds come with the next state; until then it only shows that it is there.
    else if (kind === 'power') { const key = { shield: 'shield', jet: 'jet', magnet: 'pull' }[d.what]; if (key) s[key] = Math.max(1, s[key]); }
    else if (kind === 'shieldBreak') s.shield = 0;
    else if (kind === 'finish') { s.phase = 'finale'; s.pct = 100; s.place = int(d.place, 0, 99, s.place); s.of = int(d.of, 0, 99, s.of); }
    buzz(kind);
    paint();
  }

  /** After somebody gave up, the TV says once more how it stood when it stopped: the numbers on its board. */
  function lastWord(d) {
    if (!rn.doneMsg || !rn.doneMsg.surrenderedBy || d.type !== 'st' || (rn.run && d.run !== rn.run) || !(d.v > rn.v)) return;
    rn.v = d.v;
    const s = rn.s, score = int(d.score, 0, 99999, 0), gems = int(d.gems, 0, 999, 0);
    if (score <= s.score && gems <= s.gems) return;
    s.score = Math.max(s.score, score);
    s.gems = Math.max(s.gems, gems);
    showResult(rn.doneMsg);
  }

  function fromTv(d) {
    if (!d || typeof d !== 'object') return;
    if (rn.over) { lastWord(d); return; }
    if (!rn.active) return;
    if (d.type === 'st') applyState(d);
    else if (d.type === 'ev') applyEvent(d);
  }

  const link = SH.phoneLink({ onState: setLinkDot, onMessage: fromTv });

  /** A phone on the WebSocket alone, or one that reloaded, asks the TV how the race stands. */
  function hello() {
    rn.helloTimer = null;
    if (!rn.active) return;
    if (now() - rn.stAt >= HELLO_QUIET_MS) send({ type: 'RTC_SIGNAL', signal: { rnHello: 1 } });
    rn.helloTimer = setTimeout(hello, HELLO_MS);
  }

  // ---- The picture -------------------------------------------------------------------------

  function viewOf() {
    if (rn.over) return 'over';
    if (!rn.active) return rn.players ? 'watch' : 'wait';
    const s = rn.s;
    if (!s.phase) return 'wait';
    if (s.phase === 'run') return s.down > 0 ? 'down' : 'run';
    if (s.phase === 'over') return 'finale';      // the race is run; the server's result is on its way
    return s.phase;
  }

  function hint() {
    if (rn.motion === 'denied') return tr('Motion is blocked: use the button');
    if (rn.motion === 'touch') return tr('Touch the screen once to turn on motion');
    return rn.sensed ? tr('Swipe to dodge, down to slide · tap or raise the phone to jump') : tr('Swipe to dodge, down to slide · tap to jump');
  }

  function paint() {
    const s = rn.s, view = viewOf(), wrap = el('rnWrap');
    const racing = view === 'run' || view === 'down' || view === 'finale';
    const ready = view === 'ready' && (s.ready || now() < rn.readyUntil);
    const rush = (view === 'run' || view === 'down') && s.power > 0;
    if (wrap) {
      if (wrap.dataset && wrap.dataset.state !== view) wrap.dataset.state = view;
      wrap.classList.toggle('is-ready', ready);
      wrap.classList.toggle('is-rush', rush);
      // A bubble for the shield, a flame for the jet and rings for the magnet, on the runner and in words.
      const on = view === 'run';
      wrap.classList.toggle('has-shield', on && s.shield > 0);
      wrap.classList.toggle('has-jet', on && s.jet > 0);
      wrap.classList.toggle('has-pull', on && s.pull > 0);
      if (wrap.dataset && wrap.dataset.lives !== String(s.lives)) wrap.dataset.lives = String(s.lives);
    }

    let title = tr('Get ready…'), sub = tr('Waiting for the TV'), jump = tr('JUMP'), count = '';
    if (view === 'ready') {
      title = ready ? tr('Ready! Waiting for the others') : tr('Jump when you are ready!');
      sub = s.total > 0 ? tr('{n} of {total} ready · starts in {s} s', { n: s.readyN, total: s.total, s: s.left }) : hint();
      jump = ready ? tr('READY!') : tr('JUMP TO START');
    } else if (view === 'count') {
      title = tr('Get set!');
      sub = hint();
      count = s.n > 0 ? String(s.n) : '';
    } else if (view === 'run') {
      title = rush ? tr('HOURS RUSH!') : s.jet > 0 ? tr('Fly!') : tr('Run!');
      sub = rush ? tr('Smash everything · {n} s', { n: s.power }) : hint();
    } else if (view === 'down') {
      title = tr('Knocked down');
      sub = tr('Back in {n}…', { n: Math.max(1, s.down) });
    } else if (view === 'finale') {
      title = s.place > 0 && s.of > 0 ? tr('Finish! {n} of {total}', { n: s.place, total: s.of }) : tr('Finish!');
      sub = tr('Look at the TV');
    } else if (view === 'watch') {
      title = tr('Race in progress');
      sub = tr('You are in the next one');
    } else if (view === 'over') {
      title = '';
      sub = '';
    }
    text('rnPadTitle', title);
    text('rnPadHint', sub);
    text('rnJumpLabel', jump);
    text('rnCount', count);
    const digit = el('rnCount');
    if (digit && digit.dataset && digit.dataset.n !== count) digit.dataset.n = count;

    // Somebody who came in during the race watched it: no hearts, gems or score of their own, at the end either.
    const watching = view === 'watch' || (view === 'over' && !(rn.players || []).includes(myId()));
    const mine = rn.active || rn.over;
    text('rnMyLives', watching ? tr('Watching') : mine ? `${'❤️'.repeat(s.lives)}${'🖤'.repeat(3 - s.lives)} • 💎 ${s.gems}` : HUD_START);
    text('rnGems', String(s.gems));
    text('rnShield', tr('Shield'));
    text('rnJet', tr('Jet {n}', { n: s.jet }));
    text('rnPull', tr('Magnet {n}', { n: s.pull }));
    text('rnMyScore', watching ? '' : String(s.score));
    text('rnCombo', racing && s.combo > 0 ? mult(s.combo) : '');
    text('rnPlace', racing && s.place > 0 && s.of > 1 ? `${s.place} / ${s.of}` : '');

    const mask = watching ? 0 : s.letters;
    if (mask !== rn.mask) {
      rn.mask = mask;
      if (!rn.chips) rn.chips = document.querySelectorAll('#rnLettersBar .rn-letter-chip');
      rn.chips.forEach((chip, i) => chip.classList.toggle('got', !!(mask & (1 << i))));
    }
    if (s.pct !== rn.pct) {
      rn.pct = s.pct;
      const sky = el('rnSky'), way = el('rnWay');
      if (sky && sky.style.setProperty) sky.style.setProperty('--rn-h', String(s.pct / 100));
      if (way) way.style.transform = `translateX(${s.pct - 100}%)`;
      text('rnClock', clockAt(s.pct));
    }
    if (s.lane !== rn.lane) {
      rn.lane = s.lane;
      const pct = `${50 + s.lane * 18}%`, orb = el('rnCssOrb'), shadow = el('rnCssOrbShadow');
      if (orb) orb.style.left = pct;
      if (shadow) shadow.style.left = pct;
    }
  }

  /** The controller ends at the bottom of the screen: tell the stylesheet where the controller starts. */
  function fit() {
    const wrap = el('rnWrap');
    if (!wrap || !wrap.parentElement) return;
    const section = wrap.parentElement;
    if (!section.classList.contains('active') || !section.parentElement) return;
    let top = 0;
    for (let e = wrap; e; e = e.offsetParent) top += e.offsetTop || 0;
    wrap.style.setProperty('--rn-top', `${Math.round(top)}px`);
  }

  function holdPage(on) {
    const root = document.documentElement;
    if (!root || !root.style) return;
    if (on && rn.scroll === null) { rn.scroll = root.style.overscrollBehavior || ''; root.style.overscrollBehavior = 'none'; }
    else if (!on && rn.scroll !== null) { root.style.overscrollBehavior = rn.scroll; rn.scroll = null; }
  }

  // ---- Input -------------------------------------------------------------------------------

  function restOrb() {
    for (const id of ['rnCssOrb', 'rnCssOrbShadow']) el(id)?.classList.remove('jumping', 'sliding');
  }

  function sendCmd(cmd) {
    if (!rn.active) return;
    link.input({ cmd }, { rnCmd: cmd });
    buzz('press');
    if (cmd !== 'jump') rn.dodgedAt = now();

    const pad = el('rnSwipePad');
    if (pad) {
      if (pad.dataset) pad.dataset.cue = cmd;
      pad.classList.add('pulsing');
      clearTimeout(rn.pulseTimer);
      rn.pulseTimer = setTimeout(() => { rn.pulseTimer = null; pad.classList.remove('pulsing'); }, 200);
    }
    if (cmd === 'left' || cmd === 'right') return;
    const orb = el('rnCssOrb'), shadow = el('rnCssOrbShadow');
    if (orb && shadow) {
      restOrb();
      for (const e of [orb, shadow]) e.classList.add(cmd === 'jump' ? 'jumping' : 'sliding');
      clearTimeout(rn.jumpTimer);
      rn.jumpTimer = setTimeout(() => { rn.jumpTimer = null; restOrb(); }, cmd === 'jump' ? 300 : 500);
    }
    if (cmd !== 'jump') return;
    // The jump that says "I am ready" shows at once; after a moment the TV's word counts again.
    if (rn.s.phase === 'ready' && !rn.s.ready) {
      rn.readyUntil = now() + READY_HOLD_MS;
      clearTimeout(rn.readyTimer);
      rn.readyTimer = setTimeout(() => { rn.readyTimer = null; paint(); }, READY_HOLD_MS + 20);
      paint();
    }
  }

  function onKeyDown(e) {
    if (!rn.active || e.repeat) return;
    const k = e.key;
    const cmd = k === 'ArrowLeft' || k === 'a' || k === 'A' ? 'left'
      : k === 'ArrowRight' || k === 'd' || k === 'D' ? 'right'
      : k === 'ArrowUp' || k === ' ' || k === 'w' || k === 'W' ? 'jump'
      : k === 'ArrowDown' || k === 's' || k === 'S' ? 'slide' : null;
    if (!cmd) return;
    e.preventDefault?.();
    sendCmd(cmd);
  }

  const stamp = e => (typeof e.timeStamp === 'number' && Number.isFinite(e.timeStamp) && e.timeStamp > 0 ? e.timeStamp : now());
  const finger = e => (e.pointerId == null ? 0 : e.pointerId);

  /** What a finger that moved this far means: a lane change wins unless the swipe is clearly up or down. */
  function swipeOf(dx, dy, side) {
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if (ax >= side && ay <= ax * UPWARDS) return dx < 0 ? 'left' : 'right';
    if (ay >= side * 2 && ay > ax * UPWARDS) return dy < 0 ? 'jump' : 'slide';
    return null;
  }

  function bindUi() {
    if (rn.bound) return;
    rn.bound = true;

    const press = (id, cmd) => el(id)?.addEventListener('pointerdown', e => { e.preventDefault(); sendCmd(cmd); });
    press('rnLeftBtn', 'left');
    press('rnRightBtn', 'right');
    press('rnJumpBtn', 'jump');
    press('rnSlideBtn', 'slide');
    // A swipe that happens to begin on the jump or slide button still changes lane.
    for (const id of ['rnJumpBtn', 'rnSlideBtn']) {
      const btn = el(id);
      let from = null;
      btn?.addEventListener('pointerdown', e => { from = { id: finger(e), x: e.clientX, y: e.clientY }; });
      btn?.addEventListener('pointermove', e => {
        if (!from || from.id !== finger(e)) return;
        const cmd = swipeOf(e.clientX - from.x, e.clientY - from.y, 24);
        if (cmd !== 'left' && cmd !== 'right') return;
        from = null;
        sendCmd(cmd);
      });
      for (const type of ['pointerup', 'pointercancel']) btn?.addEventListener(type, () => { from = null; });
    }
    window.addEventListener('keydown', onKeyDown);
    el('rnBackBtn')?.addEventListener('click', () => { if (typeof returnToLobby === 'function') returnToLobby(); });

    // The whole pad is one gesture surface: each finger gives one command, then waits until it lifts.
    const pad = el('rnSwipePad');
    if (!pad) return;
    pad.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (!rn.active) return;
      const width = pad.clientWidth || 0;
      rn.pointers.set(finger(e), { x: e.clientX, y: e.clientY, t: stamp(e), side: Math.max(18, width * 0.05), fired: false });
      try { pad.setPointerCapture?.(e.pointerId); } catch { /* the finger is already gone */ }
    });
    pad.addEventListener('pointermove', e => {
      const p = rn.pointers.get(finger(e));
      if (!p || p.fired) return;
      const cmd = swipeOf(e.clientX - p.x, e.clientY - p.y, p.side);
      if (!cmd) return;
      p.fired = true;
      sendCmd(cmd);
    });
    pad.addEventListener('pointerup', e => {
      const p = rn.pointers.get(finger(e));
      if (!p) return;
      rn.pointers.delete(finger(e));
      if (p.fired || stamp(e) - p.t > TAP_MS) return;
      // A flick too short for a swipe is a lane change when it went sideways, never a jump.
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (Math.hypot(dx, dy) < TAP_PX) sendCmd('jump');
      else if (Math.abs(dx) >= TAP_PX && Math.abs(dx) > Math.abs(dy)) sendCmd(dx < 0 ? 'left' : 'right');
    });
    pad.addEventListener('pointercancel', e => { rn.pointers.delete(finger(e)); });
  }

  // ---- The end -----------------------------------------------------------------------------

  function nameOf(id, msg) {
    const bot = SH.aiPersona ? SH.aiPersona(id) : null;
    if (bot && bot.name) return bot.name;
    const names = msg.playerNames || (typeof state !== 'undefined' && state && state.playerNames) || {};
    return names[id] || tr('Runner');
  }

  function resultHtml(msg) {
    const me = myId();
    const scores = msg.scores && typeof msg.scores === 'object' ? msg.scores : {};
    let order = Array.isArray(msg.ranking) ? msg.ranking.slice()
      : Object.keys(scores).sort((a, b) => (scores[b] || 0) - (scores[a] || 0));
    const gaveUp = msg.surrenderedBy || null;
    if (gaveUp && order.includes(gaveUp)) order = order.filter(id => id !== gaveUp).concat(gaveUp);
    const winner = msg.winner || order[0] || null;
    if (winner && order[0] !== winner) order = [winner].concat(order.filter(id => id !== winner));

    const inRace = (msg.players || rn.players || []).includes(me) && order.includes(me);
    const st = (msg.stats && msg.stats[me]) || {};
    const num = (v, or) => (typeof v === 'number' && Number.isFinite(v) ? v : or);
    const parts = [];
    if (inRace) {
      const place = order.indexOf(me) + 1;
      parts.push(`<div class="rn-result-place${me === winner ? ' is-win' : ''}">${me === winner ? tr('You win!') : tr('{n} of {total}', { n: place, total: order.length })}</div>`);
      // After a surrender the server only has the last checkpoint; what the TV said since is newer (see showResult).
      parts.push(`<div class="rn-result-score">${gaveUp ? rn.s.score : num(scores[me], rn.s.score)}</div>`);
      const cell = (label, value) => `<div class="rn-result-cell"><b>${value}</b><span>${label}</span></div>`;
      parts.push(`<div class="rn-result-grid">${cell(tr('Gems'), gaveUp ? rn.s.gems : num(st.gems, rn.s.gems))}${cell(tr('Words'), `HOURS ×${num(st.words, 0)}`)}${
        cell(tr('Best combo'), mult(num(st.best, 0)))}${cell(tr('Knock-downs'), num(st.kos, 0))}</div>`);
      const pts = msg.sessionPoints ? msg.sessionPoints[me] : null;
      if (typeof pts === 'number' && pts > 0) parts.push(`<div class="rn-result-points">${tr('+{n} lobby points', { n: pts })}</div>`);
    }
    if (winner && !(inRace && winner === me)) {
      const score = num(scores[winner], null);
      parts.push(`<div class="rn-result-winner">🏆 ${score == null ? tr('{name} wins', { name: esc(nameOf(winner, msg)) }) : tr('{name} wins · {score}', { name: esc(nameOf(winner, msg)), score })}</div>`);
    }
    if (gaveUp) parts.push(`<div class="rn-result-note">${gaveUp === me ? tr('You gave up') : tr('{name} gave up', { name: esc(nameOf(gaveUp, msg)) })}</div>`);
    if (!parts.length) parts.push(`<div class="rn-result-winner">${tr('Race over')}</div>`);
    return parts.join('');
  }

  function letGo() {
    for (const t of ['readyTimer', 'helloTimer', 'jumpTimer', 'pulseTimer', 'flashTimer', 'fitTimer']) { clearTimeout(rn[t]); rn[t] = null; }
    rn.pointers.clear();
    motion.stop();
    motionOff();
    link.close();
    holdPage(false);
    el('rnSwipePad')?.classList.remove('pulsing');
    el('rnWrap')?.classList.remove('rn-flash-rose', 'rn-flash-gold');
    restOrb();
  }

  function showResult(msg) {
    if (rn.active || !rn.over) letGo();
    rn.active = false;
    rn.over = true;
    rn.doneMsg = msg;
    if (!rn.players && Array.isArray(msg.players)) rn.players = msg.players;   // a phone that loaded after the end
    // The last word on the numbers is the server's. But when somebody gave up, the server ended the race
    // from a checkpoint up to 2 s old, and the TV shows its own numbers: score and gems only grow, so the larger is the newer.
    const me = myId(), s = rn.s, st = msg.stats && msg.stats[me];
    const newer = (mine, servers) => (msg.surrenderedBy ? Math.max(mine, servers) : servers);
    if (msg.scores) s.score = newer(s.score, int(msg.scores[me], 0, 99999, s.score));
    if (st) { s.lives = int(st.lives, 0, 3, s.lives); s.gems = newer(s.gems, int(st.gems, 0, 999, s.gems)); s.letters = int(st.letters, 0, 31, s.letters); }
    const html = resultHtml(msg), box = el('rnResult');
    if (box && rn.resultHtml !== html) box.innerHTML = html;
    rn.resultHtml = html;
    paint();
  }

  function fresh() {
    rn.s = blank();
    Object.assign(rn, { active: false, over: false, run: '', v: 0, stAt: -1e9, upAt: -1e9, readyUntil: 0, sensed: false, resultHtml: null, players: null, doneMsg: null });
    rn.evIds.length = 0;
    const box = el('rnResult');
    if (box && box.innerHTML) box.innerHTML = '';
  }

  function render(msg) {
    bindUi();
    if (!msg) return;
    if (msg.phase === 'finished') { showResult(msg); return; }
    const me = myId();
    const playing = msg.phase === 'playing';
    if (playing && rn.over) fresh();            // the next race began before "Back to lobby"
    if (playing) rn.players = msg.players || [];
    const active = playing && (msg.players || []).includes(me) && !(msg.forfeited || []).includes(me);

    if (active && !rn.active) {
      rn.active = true;
      link.start();
      motion.start();
      holdPage(true);
      clearTimeout(rn.helloTimer);
      hello();
      clearTimeout(rn.fitTimer);
      rn.fitTimer = setTimeout(() => { rn.fitTimer = null; fit(); }, 60);
    } else if (!active && rn.active) {
      rn.active = false;
      letGo();
    }

    // No word from the TV for a while (it reloads, or its messages are lost): the server's numbers.
    if (active && now() - rn.stAt > SERVER_AFTER_MS) {
      const s = rn.s, st = msg.stats && msg.stats[me];
      if (msg.scores) s.score = int(msg.scores[me], 0, 99999, s.score);
      if (st) { s.lives = int(st.lives, 0, 3, s.lives); s.gems = int(st.gems, 0, 999, s.gems); s.letters = int(st.letters, 0, 31, s.letters); }
    }

    const people = (typeof state !== 'undefined' && state && state.players) || [];
    const avatar = people.find(p => p.playerId === me)?.avatar || '\u{26A1}';
    if (avatar !== rn.avatar && SH.avatarSvg) {
      const av = el('rnMyAvatar');
      if (av) {
        const face = SH.avatarSvg(avatar, { size: 44 }), orb = el('rnOrbFace');
        av.innerHTML = face;
        if (orb) orb.innerHTML = face;           // the runner on the pad is the player
        rn.avatar = avatar;
      }
    }
    text('rnMyName', (typeof state !== 'undefined' && state && state.name) || tr('Runner'));
    paint();
  }

  // ---- The lobby ---------------------------------------------------------------------------

  const LENGTHS = [['short', trKey('Sprint##runner'), '1500 m · 50 s'], ['normal', trKey('Classic##runner'), '2400 m · 80 s'], ['long', trKey('Marathon'), '3600 m · 2 min']];

  function lobbyOptions(config) {
    const asked = config && config.length;
    const chosen = LENGTHS.some(o => o[0] === asked) ? asked : 'normal';
    const button = ([id, name, more]) => `<button onclick="setGameOption({ length: '${id}' })" aria-pressed="${chosen === id}" class="px-1 py-2 min-h-[48px] rounded-xl border-2 text-xs font-extrabold transition ${
      chosen === id ? 'bg-sky-50 border-sky-500 text-sky-900 shadow-sm' : 'bg-white/90 border-sky-200 text-slate-700'}"><span class="block text-sm">${tr(name)}</span><span class="block font-semibold text-slate-600 leading-tight">${more}</span></button>`;
    return `<div class="mt-3 mb-1 text-xs font-extrabold text-slate-700">${tr('Race length')}</div><div class="grid grid-cols-3 gap-2">${LENGTHS.map(button).join('')}</div>`;
  }

  SH.registerGame('runner', {
    section: 'runnerSection',
    ownEnding: true,
    render,
    lobbyOptions,
    onEnter() { fit(); },
    redraw() { fit(); paint(); },
    onRtcSignal(msg) {
      const sig = msg && msg.signal;
      if (!sig) return;
      if (sig.rnTv) { fromTv(sig.rnTv); return; }
      if (rn.active) link.signal(sig);
    },
    reset() {
      letGo();
      fresh();
      rn.motion = 'on';
      paint();
    },
  });
})();
