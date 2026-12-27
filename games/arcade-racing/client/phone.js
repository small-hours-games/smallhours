// Small Hours Racing on the phone: held sideways it is the wheel, right thumb throttle, left thumb
// brake, both 0-100 %. The values go to the TV with every reading of the motion sensor, not with every frame:
// many phones draw a page at 24-30 frames a second to save power, and that was felt as a delay.
(function () {
  'use strict';

  const { createWheel, createCalibration, pageTurn, pedals, RANGE } = window.SH_RACE_WHEEL;
  const { createGarage, mapPicture, mapList, wheelSvg, lightsSvg, REVS } = window.SH_RACE_DASH;
  const cars = window.SH_RACE_CARS?.LIST || [];
  const LINK_MS = 11, WS_MS = 45;              // the server takes 30 messages a second from a phone
  const SWAP_KEY = 'sh-race-swap', RANGE_KEY = 'sh-race-range', CAR_KEY = 'sh-race-car';
  const MENU_S = 6;                            // the menu closes by itself: Leave is in it

  /** What the dashboard shows and forgets after a race. */
  function fresh() { return { going: false, rev: 0, revs: -1, tier: 0, frameAt: 0, shout: '', shoutUntil: 0, menuUntil: 0, buzzUntil: 0, painted: null }; }

  const rc = { active: false, bound: false, listening: false, wheel: createWheel(), motion: 'on', swap: false, range: 0, cal: null, steerAt: null, rate: 0, sentAt: 0, echo: 0, flipped: false, pads: { left: 0, right: 0 }, touch: 0, raf: null, turn: 0, told: false, game: {}, info: {}, ...fresh() };
  const el = id => document.getElementById(id);
  const text = (id, v) => { const e = el(id); if (e && e.textContent !== v) e.textContent = v; };
  const clock = () => performance.now() / 1000;
  const link = SH.phoneLink({ onState() {}, onMessage: fromTv });

  let savedCar = null;
  try {
    rc.swap = localStorage.getItem(SWAP_KEY) === '1';
    const saved = Number(localStorage.getItem(RANGE_KEY));
    if (saved >= RANGE.least && saved <= RANGE.most) rc.range = saved;
    savedCar = localStorage.getItem(CAR_KEY);
  } catch { /* private window */ }

  let garage = createGarage(cars, savedCar);
  /** A car can be chosen until the start. The TV may say so itself: state.pick. */
  const choosing = () => cars.length > 0 && rc.game.phase !== 'finished' && !rc.going && (rc.info.pick === undefined || !!rc.info.pick);

  /** How far the phone is turned for full lock. */
  function setRange() { rc.wheel.full = (rc.range || RANGE.first) * Math.PI / 180; }
  setRange();

  function vibrate(p) { if (navigator.vibrate) { try { navigator.vibrate(p); } catch { /* not allowed */ } } }
  /** Kerbs and drifts only tick when nothing stronger is being felt: a new pattern cuts off the old one. */
  function buzz(p, small) {
    if (small && clock() < rc.buzzUntil) return;
    rc.buzzUntil = small ? 0 : clock() + [].concat(p).reduce((a, b) => a + b, 0) / 1000;
    vibrate(p);
  }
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
    if (choosing() && garage.car) d.k = garage.car;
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

  const held = new Map();        // pointerId -> { side: 'left' | 'right', y } | { x }
  function onDown(e) {
    if (e.target.closest('button')) return;
    e.preventDefault();
    const p = inside(e);
    try { el('rcPad').setPointerCapture(e.pointerId); } catch { /* gone already */ }
    // Without a motion sensor the middle is the wheel: slide a thumb from side to side.
    if (rc.motion === 'denied' && p.x > 0.36 && p.x < 0.64) held.set(e.pointerId, { x: p.x });
    else held.set(e.pointerId, { side: p.x < 0.5 ? 'left' : 'right', y: p.y });
    onSlide(e);
  }
  function onSlide(e) {
    const what = held.get(e.pointerId);
    if (!what) return;
    const p = inside(e);
    if (!what.side) { rc.touch = Math.max(-1, Math.min(1, (p.x - what.x) * 7)); return; }
    // A palm or a second finger on the same pedal must not take it from the thumb: the deepest touch counts.
    what.y = p.y;
    rc.pads = pedals(held.values());
  }
  function onUp(e) {
    const what = held.get(e.pointerId);
    held.delete(e.pointerId);
    if (what && !what.side) rc.touch = 0;
    else rc.pads = pedals(held.values());
  }
  function letGo() { held.clear(); rc.pads.left = rc.pads.right = rc.touch = 0; }

  function loop() {
    rc.raf = requestAnimationFrame(loop);
    layout();
    if (rc.motion === 'denied' && !rc.told) calibrated();
    if (performance.now() - rc.sentAt > 30) sendDrive();       // no sensor, or it is resting
    for (const side of ['left', 'right']) {
      const box = el(side === 'left' ? 'rcLeft' : 'rcRight'), v = Math.round(rc.pads[side] * 100) / 100;
      if (box.shown === v) continue;
      box.shown = v;
      box.children[0].style.transform = `scaleY(${v})`;
      box.children[1].textContent = `${Math.round(v * 100)}`;
      box.children[2].style.transform = `perspective(700px) rotateX(${(v * 24).toFixed(1)}deg)`;
    }
    if (rc.cal) el('rcDial').style.setProperty('--p', `${Math.round(rc.cal.progress * 100)}%`);
    const turn = `rotate(${(rc.motion === 'denied' ? rc.touch * (rc.range || RANGE.first) : rc.wheel.turned() * 180 / Math.PI).toFixed(1)}deg)`;
    if (rc.turnShown !== turn) el('rcWheel').style.transform = rc.turnShown = turn;
    lights();
    if (rc.menuUntil && clock() > rc.menuUntil) menu(false);
    if (rc.shout && clock() > rc.shoutUntil) { rc.shout = ''; show(); }
  }

  /** Rev lights: they follow the throttle at once and the real speed when the TV tells it. Only a lamp that changes is drawn. */
  function lights() {
    const now = clock(), dt = Math.min(0.1, now - rc.frameAt), v = rc.info.speed;
    rc.frameAt = now;
    const want = Number.isFinite(v) ? Math.min(1, 0.72 * v / 200 + 0.34 * gas()) : gas();
    rc.rev += (want - rc.rev) * (1 - Math.exp(-dt * (want > rc.rev ? 3.2 : 4.5)));
    const n = Math.round(rc.rev * REVS);
    if (n === rc.revs) return;
    rc.revs = n;
    el('rcLights').querySelectorAll('.rc-rev').forEach((e, i) => { if (e.classList.contains('is-on') !== i < n) e.classList.toggle('is-on', i < n); });
  }
  function driftTier(tier) {
    if (tier === rc.tier) return;
    if (tier > rc.tier) buzz(8 + tier * 8, true);
    rc.tier = tier;
    const box = el('rcLights');
    if (box) box.dataset.tier = tier;
  }

  // Short moves run outside the page's own drawing. Nothing keeps moving afterwards.
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  function move(id, frames, ms) { if (!calm?.matches) el(id)?.animate?.(frames, { duration: ms, easing: 'ease-out' }); }
  function flash(color, strength, ms) {
    const e = el('rcFlash');
    if (!e) return;
    e.style.background = color;
    move('rcFlash', [{ opacity: strength }, { opacity: 0 }], ms);
  }
  function shake(power) {
    const p = 3 + Math.min(1, power) * 10;
    move('rcDash', [[0, 0], [-p, p * 0.5], [p * 0.8, -p * 0.4], [-p * 0.4, p * 0.2], [0, 0]].map(([x, y]) => ({ transform: `translate(${x}px, ${y}px)` })), 260);
  }
  function shout(words, seconds) { rc.shout = words; rc.shoutUntil = clock() + seconds; show(); }

  /**
   * From the TV: { type: 'state', t, car, place, of, lap, laps, speed?, pick? }, 'go', { type: 'hit', power },
   * { type: 'boost', tier? }, { type: 'drift', tier } when it changes, 'kerb' now and then while on one.
   */
  function fromTv(d) {
    if (d.type === 'state') {
      const was = rc.info;
      rc.echo = d.t; rc.info = d;
      if (d.lap > 1) rc.going = true;                 // back in a race that runs
      if (choosing()) { if (garage.told(d.car, clock())) rc.noteUntil = clock() + 4; } else garage.settle(d.car);
      if (Number.isInteger(d.tier)) driftTier(d.tier);
      if (rc.going && was.place > d.place) move('rcPlace', [{ transform: 'scale(1.45)' }, { transform: 'scale(1)' }], 350);
      show();
    }
    else if (d.type === 'hit') {
      const power = Math.min(1, d.power || 0);
      buzz(power > 0.5 ? [Math.round(20 + power * 90), 30, 35] : Math.round(20 + power * 90));
      shake(power);
      if (power > 0.35) flash('#fb7185', 0.35 * power, 220);
    }
    else if (d.type === 'boost') { driftTier(0); buzz([20, 20, 40, 20, 60]); flash(['#67e8f9', '#38bdf8', '#facc15', '#fb7185'][d.tier] || '#67e8f9', 0.5, 380); shout(tr('Boost!'), 0.9); }
    else if (d.type === 'drift') driftTier(d.tier || 0);
    else if (d.type === 'kerb') buzz([9, 45, 9, 45, 9], true);
    else if (d.type === 'go') { rc.going = true; buzz(120); shout(tr('Go!'), 0.9); }
  }

  const STEPS = {
    centre: [trKey('Hold the phone sideways'), trKey('Like a steering wheel, and still for a second')],
    left: [trKey('Turn left'), trKey('As far as is comfortable')],
    right: [trKey('Now turn right'), trKey('As far as is comfortable')],
  };

  const PLACES = ['', trKey('1st place'), trKey('2nd place'), trKey('3rd place'), trKey('4th place'), trKey('5th place'), trKey('6th place'), trKey('7th place'), trKey('8th place')];

  function menu(open) {
    rc.menuUntil = open ? clock() + MENU_S : 0;
    const pad = el('rcPad');
    if (!pad) return;
    pad.dataset.menu = open ? 'open' : '';
    el('rcMenu').setAttribute('aria-expanded', String(open));
  }

  /** The chosen car: its picture, name and colour. */
  function showCar() {
    const car = cars.find(c => c.id === garage.car), key = car ? car.id : '';
    text('rcNote', garage.note && clock() < (rc.noteUntil || 0) ? garage.note : '');
    if (rc.painted === key) return;
    rc.painted = key;
    el('rcPad').style.setProperty('--car', car ? '#' + car.color.toString(16).padStart(6, '0') : '#facc15');
    let picture = '';
    try { picture = (car && window.SH_RACE_CARS.thumb?.(car.id)) || ''; } catch { /* the name will do */ }
    el('rcCar').innerHTML = picture;
    text('rcCarName', car ? car.name : tr('Your car'));
  }
  function pick(dir) {
    if (!choosing() || !garage.step(dir, clock())) return;
    try { localStorage.setItem(CAR_KEY, garage.car); } catch { /* private window */ }
    vibrate(12);
    show();
    move('rcCar', [{ transform: `translateX(${dir * 40}px)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], 160);
  }

  function show() {
    const pad = el('rcPad');
    if (!pad) return;
    const over = rc.game.phase === 'finished';
    // Still waiting for somebody: the cars stay on the table. Only when the TV says it listens.
    const step = over ? 'over' : rc.cal ? 'aim' : choosing() && rc.info.pick ? 'wait' : 'drive';
    if (pad.dataset.step !== step) { pad.dataset.step = step; menu(false); }
    pad.dataset.car = choosing() && step !== 'drive' ? 'pick' : over && garage.car ? 'show' : '';
    showCar();
    pad.dataset.motion = rc.motion;
    for (const [id, isGas] of [['rcLeft', rc.swap], ['rcRight', !rc.swap]]) {
      el(id).className = `rc-pedal ${isGas ? 'rc-gas' : 'rc-stop'}`;
      el(id).querySelector('span').textContent = isGas ? tr('Throttle') : tr('Brake');
    }
    const mine = (rc.game.results || []).find(r => r.id === state.playerId);
    if (over) { text('rcTitle', mine ? tr(PLACES[mine.place]) : tr('Race over')); text('rcHint', ''); }
    else if (rc.motion === 'touch' && !rc.wheel.hasPose) { text('rcTitle', tr('Touch the screen')); text('rcHint', tr('to turn on the steering')); }
    else if (rc.cal) {
      const [title, hint] = STEPS[rc.cal.step] || STEPS.centre;
      text('rcTitle', tr(title)); text('rcHint', tr(hint));
    }
    else if (step === 'wait') { text('rcTitle', tr('Ready!')); text('rcHint', tr('Waiting for the others')); }
    else { const say = rc.shout || rc.info.call || ''; text('rcTitle', say); text('rcHint', say ? '' : rc.motion === 'denied' ? tr('Slide here to steer') : rc.flipped ? tr('Turn on rotation lock on your phone') : rc.info.lap > 1 ? '' : tr('Brake into a corner to drift')); }
    text('rcPlace', rc.info.place ? `${rc.info.place}/${rc.info.of}` : '');
    text('rcLap', rc.info.lap ? `${rc.info.lap}/${rc.info.laps}` : '');
  }

  function bind() {
    const pad = el('rcPad');
    if (rc.bound || !pad) return;
    rc.bound = true;
    el('rcWheel').innerHTML = wheelSvg();
    el('rcLights').innerHTML = lightsSvg();
    pad.addEventListener('pointerdown', onDown);
    pad.addEventListener('pointermove', onSlide);
    for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, onUp);
    pad.addEventListener('contextmenu', e => e.preventDefault());
    el('rcCentre').addEventListener('click', () => { rc.wheel.centre(); vibrate(15); });
    el('rcAgain').addEventListener('click', () => { if (rc.motion !== 'denied') { rc.cal = createCalibration(rc.wheel, false); show(); } menu(false); });
    el('rcMenu').addEventListener('click', () => menu(!rc.menuUntil));
    el('rcBack').addEventListener('click', () => menu(false));
    el('rcPrev').addEventListener('click', () => pick(-1));
    el('rcNext').addEventListener('click', () => pick(1));
    el('rcSkip').addEventListener('click', () => { if (rc.cal) { rc.cal.skip(); calibrated(); } });
    el('rcSwap').addEventListener('click', () => {
      rc.swap = !rc.swap;
      try { localStorage.setItem(SWAP_KEY, rc.swap ? '1' : '0'); } catch { /* private window */ }
      menu(false);
      show();
    });
    el('rcQuit').addEventListener('click', () => { menu(false); if (typeof openSurrenderModal === 'function') openSurrenderModal(); });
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
      const laps = config.laps || 3, maps = mapList(window.SH_RACE_TRACK.MAPS), map = maps.some(m => m.id === config.map) || config.map === 'random' ? config.map : 'coast';
      const button = (patch, on, body, cls) => `<button onclick="setGameOption(${patch})" aria-pressed="${on}" class="${cls} rounded-xl border-2 text-xs font-extrabold transition ${
        on ? 'bg-sky-50 border-sky-500 text-sky-900 shadow-sm' : 'bg-white/90 border-sky-200 text-slate-700'}">${body}</button>`;
      const pictures = [...maps, { id: 'random', name: trKey('Surprise') }].map(m =>
        button(`{ map: '${m.id}' }`, map === m.id, `${mapPicture(m.id, window.SH_RACE_TRACK.MAPS[m.id])}<span class="block pt-1">${tr(m.name)}</span>`, 'p-1.5')).join('');
      return `<div class="grid grid-cols-2 gap-2">${pictures}</div><div class="grid grid-cols-3 gap-2 mt-2">${
        [1, 3, 5].map(n => button(`{ laps: ${n} }`, laps === n, n > 1 ? tr('{n} laps', { n }) : tr('1 lap'), 'p-2.5 min-h-[44px]')).join('')}</div>`;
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
      Object.assign(rc, fresh(), { noteUntil: 0 });
      garage = createGarage(cars, garage.wish ?? garage.car);
      setRange();
    },
  });
})();
