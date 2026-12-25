// Small Hours Racing on the phone: held sideways it is the wheel, right thumb throttle, left thumb
// brake, both 0-100 %. The values go to the TV with every reading of the motion sensor, not with every frame:
// many phones draw a page at 24-30 frames a second to save power, and that was felt as a delay.
(function () {
  'use strict';

  const { createWheel, createCalibration, pageTurn, pedal, RANGE } = window.SH_RACE_WHEEL;
  const LINK_MS = 11, WS_MS = 45;              // the server takes 30 messages a second from a phone
  const SWAP_KEY = 'sh-race-swap', RANGE_KEY = 'sh-race-range';

  const rc = { active: false, bound: false, listening: false, wheel: createWheel(), motion: 'on', swap: false, range: 0, cal: null, steerAt: null, rate: 0, sentAt: 0, echo: 0, flipped: false, pads: { left: 0, right: 0 }, touch: 0, raf: null, turn: 0, told: false, game: {}, info: {} };
  const el = id => document.getElementById(id);
  const text = (id, v) => { const e = el(id); if (e && e.textContent !== v) e.textContent = v; };
  const clock = () => performance.now() / 1000;
  const link = SH.phoneLink({ onState() {}, onMessage: fromTv });

  try {
    rc.swap = localStorage.getItem(SWAP_KEY) === '1';
    const saved = Number(localStorage.getItem(RANGE_KEY));
    if (saved >= RANGE.least && saved <= RANGE.most) rc.range = saved;
  } catch { /* private window */ }

  /** How far the phone is turned for full lock. */
  function setRange() { rc.wheel.full = (rc.range || RANGE.first) * Math.PI / 180; }
  setRange();

  function vibrate(p) { if (navigator.vibrate) { try { navigator.vibrate(p); } catch { /* not allowed */ } } }
  const gas = () => (rc.swap ? rc.pads.left : rc.pads.right);
  const stop = () => (rc.swap ? rc.pads.right : rc.pads.left);
  const steer = () => (rc.motion === 'denied' ? rc.touch : rc.cal ? 0 : rc.wheel.steer());

  const onOrient = e => { rc.wheel.orient(e, clock()); calibrate(); sendDrive(); };
  const onMotion = e => { rc.wheel.spin(e, clock()); sendDrive(); };
  const motion = SH.motionAccess({
    onReady() {
      if (rc.listening) return;
      rc.listening = true;
      window.addEventListener('deviceorientation', onOrient);
      window.addEventListener('devicemotion', onMotion);
    },
    onState(state) { rc.motion = state; show(); },
  });

  /** Hold still, turn left, turn right. Somebody who has done it before only holds still. */
  function calibrate() {
    if (!rc.cal) return;
    const before = rc.cal.step, step = rc.cal.update(clock());
    if (step === before) return;
    vibrate(25);
    if (step === 'done') calibrated(); else show();
  }
  function calibrated() {
    if (rc.cal && rc.cal.range) {
      rc.range = rc.cal.range;
      try { localStorage.setItem(RANGE_KEY, rc.range); } catch { /* private window */ }
    }
    rc.cal = null;
    rc.told = true;
    rc.steerAt = null;
    setRange();
    show();
  }

  function sendDrive() {
    const now = performance.now(), direct = link.isOpen();
    if (!rc.active || now - rc.sentAt < (direct ? LINK_MS : WS_MS)) return;
    // How fast the wheel is turned, a little smoothed: the TV uses it until the next message.
    const s = steer(), dt = (now - rc.sentAt) / 1000;
    rc.rate = rc.steerAt === null || dt > 0.2 ? 0 : rc.rate * 0.5 + (s - rc.steerAt) / dt * 0.5;
    rc.steerAt = s;
    rc.sentAt = now;
    const d = { w: Math.round(rc.rate * 100) / 100, c: rc.cal ? rc.cal.step : '', e: rc.echo || undefined, type: 'drive', s: Math.round(steer() * 1000) / 1000, g: Math.round(gas() * 100) / 100, b: Math.round(stop() * 100) / 100, a: rc.told ? 1 : 0 };
    rc.echo = 0;
    if (!direct || !link.stream(d)) send({ type: 'RTC_SIGNAL', signal: { rcIn: d } });
  }

  function screenAngle() {
    const a = screen.orientation?.angle ?? window.orientation ?? 0;
    return ((a % 360) + 360) % 360;
  }

  /** The page may be upright while the phone lies on its side, with the phone's own rotation locked. */
  function layout() {
    const pad = el('rcPad'), box = el('rcTurn');
    if (!pad || !box) return;
    const w = pad.clientWidth, h = pad.clientHeight, wide = w > h;
    const turn = rc.wheel.hasPose ? pageTurn(screenAngle(), rc.wheel.side) : wide ? 0 : 90;
    const key = `${turn}|${w}|${h}`;
    if (rc.layout === key) return;
    // An iPhone without rotation lock flips the page when the wheel is turned far.
    if (rc.layout && rc.told && rc.wheel.hasPose && !rc.flipped && Number(rc.layout.split('|')[0]) !== turn) { rc.flipped = true; show(); }
    rc.layout = key;
    rc.turn = turn;
    const side = Math.abs(turn) === 90;
    box.style.width = `${side ? h : w}px`;
    box.style.height = `${side ? w : h}px`;
    box.style.transform = `translate(-50%, -50%) rotate(${turn}deg)`;
  }

  /** A touch in the turned box: { x, y } as parts of its width and height, y from the bottom. */
  function inside(e) {
    const r = el('rcPad').getBoundingClientRect(), box = el('rcTurn'), a = -rc.turn * Math.PI / 180;
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    return { x: 0.5 + (dx * Math.cos(a) - dy * Math.sin(a)) / box.clientWidth, y: 0.5 - (dx * Math.sin(a) + dy * Math.cos(a)) / box.clientHeight };
  }

  const held = new Map();        // pointerId -> 'left' | 'right' | { x }
  function onDown(e) {
    if (e.target.closest('button')) return;
    e.preventDefault();
    const p = inside(e);
    try { el('rcPad').setPointerCapture(e.pointerId); } catch { /* gone already */ }
    // Without a motion sensor the middle is the wheel: slide a thumb from side to side.
    if (rc.motion === 'denied' && p.x > 0.36 && p.x < 0.64) held.set(e.pointerId, { x: p.x });
    else held.set(e.pointerId, p.x < 0.5 ? 'left' : 'right');
    onSlide(e);
  }
  function onSlide(e) {
    const what = held.get(e.pointerId);
    if (!what) return;
    const p = inside(e);
    if (typeof what === 'object') rc.touch = Math.max(-1, Math.min(1, (p.x - what.x) * 7));
    else rc.pads[what] = pedal(p.y);
  }
  function onUp(e) {
    const what = held.get(e.pointerId);
    held.delete(e.pointerId);
    if (typeof what === 'object') rc.touch = 0;
    // The other thumb may have landed on the same side.
    else if (what && ![...held.values()].includes(what)) rc.pads[what] = 0;
  }
  function letGo() { held.clear(); rc.pads.left = rc.pads.right = rc.touch = 0; }

  function loop() {
    rc.raf = requestAnimationFrame(loop);
    layout();
    if (rc.motion === 'denied' && !rc.told) calibrated();
    if (performance.now() - rc.sentAt > 30) sendDrive();       // no sensor, or it is resting
    for (const side of ['left', 'right']) {
      const box = el(side === 'left' ? 'rcLeft' : 'rcRight'), v = rc.pads[side];
      box.firstElementChild.style.transform = `scaleY(${v})`;
      const label = `${Math.round(v * 100)}`;
      if (box.children[1].textContent !== label) box.children[1].textContent = label;
    }
    if (rc.cal) el('rcDial').style.setProperty('--p', `${Math.round(rc.cal.progress * 100)}%`);
    el('rcWheel').style.transform = `rotate(${(rc.motion === 'denied' ? rc.touch * rc.range : rc.wheel.turned() * 180 / Math.PI).toFixed(1)}deg)`;
  }

  /** From the TV: { type: 'state' | 'hit' | 'boost' | 'go' } */
  function fromTv(d) {
    if (d.type === 'state') { rc.echo = d.t; rc.info = d; show(); }
    else if (d.type === 'hit') vibrate(Math.round(20 + (d.power || 0) * 90));
    else if (d.type === 'boost') vibrate([20, 20, 40]);
    else if (d.type === 'go') vibrate(120);
  }

  const STEPS = {
    centre: ['Hold the phone sideways', 'Like a steering wheel, and still for a second'],
    left: ['Turn left', 'As far as is comfortable'],
    right: ['Now turn right', 'As far as is comfortable'],
  };

  function show() {
    const pad = el('rcPad');
    if (!pad) return;
    const over = rc.game.phase === 'finished';
    pad.dataset.step = over ? 'over' : rc.cal ? 'aim' : 'drive';
    pad.dataset.motion = rc.motion;
    for (const [id, isGas] of [['rcLeft', rc.swap], ['rcRight', !rc.swap]]) {
      el(id).className = `rc-pedal ${isGas ? 'rc-gas' : 'rc-stop'}`;
      el(id).children[2].textContent = isGas ? 'Throttle' : 'Brake';
    }
    const mine = (rc.game.results || []).find(r => r.id === state.playerId);
    if (over) { text('rcTitle', mine ? `Place ${mine.place}` : 'Race over'); text('rcHint', ''); }
    else if (rc.motion === 'touch' && !rc.wheel.hasPose) { text('rcTitle', 'Touch the screen'); text('rcHint', 'to turn on the steering'); }
    else if (rc.cal) {
      const [title, hint] = STEPS[rc.cal.step] || STEPS.centre;
      text('rcTitle', title); text('rcHint', hint);
    }
    else { text('rcTitle', rc.info.call || ''); text('rcHint', rc.info.call ? '' : rc.motion === 'denied' ? 'Slide here to steer' : rc.flipped ? 'Turn on rotation lock on your phone' : 'Brake into a corner to drift'); }
    text('rcPlace', rc.info.place ? `Place ${rc.info.place}/${rc.info.of}` : '');
    text('rcLap', rc.info.lap ? `Lap ${rc.info.lap}/${rc.info.laps}` : '');
  }

  function bind() {
    const pad = el('rcPad');
    if (rc.bound || !pad) return;
    rc.bound = true;
    pad.addEventListener('pointerdown', onDown);
    pad.addEventListener('pointermove', onSlide);
    for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, onUp);
    pad.addEventListener('contextmenu', e => e.preventDefault());
    el('rcCentre').addEventListener('click', () => { rc.wheel.centre(); vibrate(15); });
    el('rcAgain').addEventListener('click', () => { if (rc.motion !== 'denied') { rc.cal = createCalibration(rc.wheel, false); show(); } });
    el('rcSkip').addEventListener('click', () => { if (rc.cal) { rc.cal.skip(); calibrated(); } });
    el('rcSwap').addEventListener('click', () => {
      rc.swap = !rc.swap;
      try { localStorage.setItem(SWAP_KEY, rc.swap ? '1' : '0'); } catch { /* private window */ }
      show();
    });
    el('rcQuit').addEventListener('click', () => { if (typeof openSurrenderModal === 'function') openSurrenderModal(); });
    document.addEventListener('visibilitychange', letGo);
  }

  function render(msg) {
    bind();
    rc.game = msg;
    const on = msg.phase === 'playing';
    if (on && !rc.active) {
      rc.active = true;
      rc.cal = createCalibration(rc.wheel, rc.range > 0);
      document.body.classList.add('rc-on');
      link.start(); motion.start(); if (rc.raf === null) loop(); }
    if (!on && rc.active) {
      rc.active = false;
      document.body.classList.remove('rc-on');
      letGo(); motion.stop(); }
    show();
  }

  SH.registerGame('arcade-racing', {
    section: 'racingSection',
    render,
    onRtcSignal(msg) {
      const sig = msg.signal;
      if (!sig) return;
      if (sig.rcResult) send({ type: 'GAME_ACTION', action: { type: 'reportRace', ...sig.rcResult } });
      else if (sig.rcOut) fromTv(sig.rcOut);
      else link.signal(sig);
    },
    lobbyOptions(config) {
      const laps = config.laps || 3;
      return '<div class="grid grid-cols-3 gap-2">' + [1, 3, 5].map(n =>
        `<button onclick="setGameOption({ laps: ${n} })" aria-pressed="${laps === n}" class="p-2.5 rounded-xl border-2 text-xs font-extrabold transition ${
          laps === n ? 'bg-sky-50 border-sky-500 text-sky-900 shadow-sm' : 'bg-white/90 border-sky-200 text-slate-700'}">${n} lap${n > 1 ? 's' : ''}</button>`).join('') + '</div>';
    },
    reset() {
      if (rc.raf !== null) cancelAnimationFrame(rc.raf);
      motion.stop();
      window.removeEventListener('deviceorientation', onOrient);
      window.removeEventListener('devicemotion', onMotion);
      letGo();
      link.close();
      document.body.classList.remove('rc-on');
      Object.assign(rc, { active: false, listening: false, wheel: createWheel(), motion: 'on', raf: null, told: false, cal: null, steerAt: null, rate: 0, sentAt: 0, echo: 0, flipped: false, layout: null, game: {}, info: {} });
      setRange();
    },
  });
})();
