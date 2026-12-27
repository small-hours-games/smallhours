import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';

const inputLinkJs = readFileSync(new URL('../../public/js/input-link.js', import.meta.url), 'utf8');
const motionAccessJs = readFileSync(new URL('../../public/js/motion-access.js', import.meta.url), 'utf8');
const tennisPhoneJs = readFileSync(new URL('../../games/arcade-tennis/client/phone.js', import.meta.url), 'utf8');
const tennisPhoneHtml = readFileSync(new URL('../../games/arcade-tennis/client/phone.html', import.meta.url), 'utf8');
const tennisLibJs = ['1-racket', 'sounds', 'audio'].map(f => readFileSync(new URL(`../../games/arcade-tennis/client/lib/${f}.js`, import.meta.url), 'utf8')).join('\n');
const runnerPhoneJs = readFileSync(new URL('../../games/arcade-runner/client/phone.js', import.meta.url), 'utf8');
const runnerPhoneHtml = readFileSync(new URL('../../games/arcade-runner/client/phone.html', import.meta.url), 'utf8');
const tiltBallPhoneJs = readFileSync(new URL('../../games/arcade-tilt-ball/client/phone.js', import.meta.url), 'utf8');

function makeEl(id, dataset = {}) {
  const listeners = {};
  const classes = new Set();
  return {
    id,
    dataset,
    textContent: '',
    innerHTML: '',
    hidden: false,
    disabled: false,
    clientWidth: 200,
    offsetWidth: 38,
    style: {
      setProperty: vi.fn(),
    },
    classList: {
      add: (...cs) => cs.forEach(c => classes.add(c)),
      remove: (...cs) => cs.forEach(c => classes.delete(c)),
      toggle: (c, force) => {
        const on = force === undefined ? !classes.has(c) : Boolean(force);
        if (on) classes.add(c);
        else classes.delete(c);
        return on;
      },
      contains: c => classes.has(c),
    },
    addEventListener(type, fn) {
      (listeners[type] = listeners[type] || []).push(fn);
    },
    removeEventListener(type, fn) {
      if (!listeners[type]) return;
      listeners[type] = listeners[type].filter(f => f !== fn);
    },
    trigger(type, ev = {}) {
      const eventObj = { preventDefault: vi.fn(), ...ev };
      for (const fn of [...(listeners[type] || [])]) fn(eventObj);
    },
    setPointerCapture: vi.fn(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200 }),
  };
}

/** The step before the game, done at once: tests/frontend/get-ready.test.js covers the step itself. */
function readyAtOnce(orient = null, left = false) {
  return opts => {
    let done = false;
    return {
      start() { if (!done) { done = true; opts.onReady({ how: orient ? 'still' : 'none', left, orient }); } },
      motion() {}, again() {}, isOpen: () => false, signal: sig => !!sig?.getReady, stop() { done = false; },
    };
  };
}

function setupTennisPhone({ iosPermission = false, orient = null, left = false } = {}) {
  let nowMs = 1000;
  let touched = false;
  const docEl = makeEl('document');
  const winListeners = {};
  const els = {};
  // Every id the phone page has, and no other: a renamed element fails here.
  for (const [, id] of tennisPhoneHtml.matchAll(/id="(\w+)"/g)) els[id] = makeEl(id);

  const dcSent = [];
  const wsSent = [];
  let registered = null;

  const DeviceMotionEvent = iosPermission
    ? { requestPermission: vi.fn(async () => { if (!touched) throw new Error('needs a touch'); return 'granted'; }) }
    : function DeviceMotionEvent() {};
  const DeviceOrientationEvent = iosPermission
    ? { requestPermission: vi.fn(async () => { if (!touched) throw new Error('needs a touch'); return 'granted'; }) }
    : function DeviceOrientationEvent() {};

  let pcInstance = null;
  class FakeRTCPeerConnection {
    constructor() {
      this.ondatachannel = null;
      this.onicecandidate = null;
      this.close = vi.fn();
      pcInstance = this;
    }
  }

  const windowObj = {
    addEventListener(type, fn) {
      (winListeners[type] = winListeners[type] || []).push(fn);
    },
    removeEventListener(type, fn) {
      if (!winListeners[type]) return;
      winListeners[type] = winListeners[type].filter(f => f !== fn);
    },
    emit(type, ev) {
      for (const fn of [...(winListeners[type] || [])]) fn(ev);
    },
    listeners: winListeners,
  };

  const context = {
    window: windowObj,
    document: {
      getElementById: id => els[id] || null,
      querySelectorAll: () => [],
      addEventListener: docEl.addEventListener,
      removeEventListener: docEl.removeEventListener,
    },
    navigator: { vibrate: vi.fn() },
    performance: { now: () => nowMs },
    requestAnimationFrame: fn => fn(),
    setTimeout,
    clearTimeout,
    DeviceMotionEvent,
    DeviceOrientationEvent,
    RTCPeerConnection: FakeRTCPeerConnection,
    RTCSessionDescription: function (x) { return x; },
    RTCIceCandidate: function (x) { return x; },
    SH: {
      registerGame: (_id, def) => { registered = def; },
      avatarSvg: () => '<svg></svg>',
      getReady: readyAtOnce(orient, left),
    },
    state: { playerId: 'p1', name: 'Alice', playerNames: { p1: 'Alice', p2: 'Bo' } },
    send: msg => wsSent.push(msg),
    showToast: vi.fn(),
    Math,
    Number,
    String,
    Boolean,
    JSON,
    Promise,
  };

  runInNewContext([inputLinkJs, motionAccessJs, tennisLibJs, tennisPhoneJs].join('\n'), context);

  function openDataChannel() {
    if (!pcInstance || !pcInstance.ondatachannel) return;
    const dc = {
      readyState: 'open',
      send: raw => dcSent.push(JSON.parse(raw)),
      close: vi.fn(),
    };
    pcInstance.ondatachannel({ channel: dc });
    dc.onopen?.();
  }

  return {
    registered,
    els,
    vibrate: context.navigator.vibrate,
    /** A message from the TV, the slow way. */
    fromTv: d => registered.onRtcSignal({ signal: { tnOut: d } }),
    windowObj,
    dcSent,
    wsSent,
    DeviceMotionEvent,
    DeviceOrientationEvent,
    openDataChannel,
    touchScreen() { touched = true; docEl.trigger('touchend'); },
    advanceTime(ms) { nowMs += ms; },
    setTime(ms) { nowMs = ms; },
  };
}

describe('Tennis 1:1 gyro + accelerometer controller', () => {
  it('auto-activates sensors immediately on Android and on first touch anywhere on iOS', async () => {
    const android = setupTennisPhone({ iosPermission: false });
    android.registered.render({ phase: 'playing', players: ['p1', 'p2'], serverId: 'p2' });
    expect((android.windowObj.listeners.devicemotion || []).length).toBe(1);
    expect((android.windowObj.listeners.deviceorientation || []).length).toBe(1);

    const ios = setupTennisPhone({ iosPermission: true });
    ios.registered.render({ phase: 'playing', players: ['p1', 'p2'], serverId: 'p2' });
    await new Promise(r => setTimeout(r, 10));
    expect(ios.windowObj.listeners.deviceorientation).toHaveLength(1); // only the check for data

    // The first touch anywhere on the page asks for both sensors and attaches them.
    ios.touchScreen();
    await new Promise(r => setTimeout(r, 10));
    expect(ios.DeviceMotionEvent.requestPermission).toHaveBeenCalledTimes(2);
    expect(ios.DeviceOrientationEvent.requestPermission).toHaveBeenCalledTimes(2);
    expect((ios.windowObj.listeners.devicemotion || []).length).toBe(1);
    expect((ios.windowObj.listeners.deviceorientation || []).length).toBe(1);
  });

  const game = more => ({ phase: 'playing', players: ['p1', 'p2'], serverId: 'p2', pointSerial: 0, points: { p1: 0, p2: 0 }, pointLabels: { p1: '0', p2: '0' }, games: { p1: 0, p2: 0 }, gamesToWin: 2, ...more });
  const READING = { alpha: 0, beta: 48, gamma: 0 };
  const start = opts => { const h = setupTennisPhone({ orient: READING, ...opts }); h.registered.render(game()); h.openDataChannel(); return h; };

  it('streams how the racket is held with every sensor event, from straight ahead', () => {
    const h = start();
    for (let i = 0; i < 10; i++) { h.advanceTime(8); h.windowObj.emit('deviceorientation', { alpha: 120, beta: 44, gamma: 0 }); }
    const poses = h.dcSent.filter(m => m.type === 'racket');
    expect(poses).toHaveLength(10);                      // none held back, also at 120 Hz
    expect(poses[9].t - poses[0].t).toBeCloseTo(0.072, 3);
    // Whatever the compass says, the glass looks back at the player: no turn to the side.
    const [x, y, z, w] = poses[9].q;
    expect(Math.abs(2 * (x * z + w * y))).toBeLessThan(0.02);
    expect(1 - 2 * (x * x + y * y)).toBeGreaterThan(0.3);
  });

  /** Plays a recorded real swing (fixtures/tennis-swings, ~60 Hz) with its own timestamps. */
  function replaySwing(name, { gravityOnly = false, left = false } = {}) {
    const { events } = JSON.parse(readFileSync(new URL(`./fixtures/tennis-swings/${name}.json`, import.meta.url), 'utf8'));
    const h = start({ left }), up = { x: 0, y: 7, z: 6.9 }, m = left ? -1 : 1;
    for (const e of events) {
      h.setTime(1000 + e[0]);
      if (e[1] === 'o') h.windowObj.emit('deviceorientation', { alpha: e[2] * m, beta: e[3], gamma: e[4] * m });
      else {
        const a = { x: e[2] * m, y: e[3], z: e[4] };
        h.windowObj.emit('devicemotion', { acceleration: gravityOnly ? null : a, accelerationIncludingGravity: { x: a.x + up.x, y: a.y + up.y, z: a.z + up.z }, rotationRate: { alpha: e[5], beta: e[6] * m, gamma: e[7] * m } });
      }
    }
    return h.dcSent.filter(d => d.type === 'stroke');
  }
  const best = list => list.reduce((a, b) => (b.speed > a.speed ? b : a));

  it('reads real recorded swings with the right wing, for either hand, and a phone at rest as nothing', () => {
    for (const left of [false, true]) {
      for (const [name, side] of Object.entries({ 'fh-drive': 'fh', 'fh-topspin': 'fh', 'fh-soft': 'fh', 'fh-hard': 'fh', 'bh-drive': 'bh', 'bh-topspin': 'bh' })) {
        const strokes = replaySwing(name, { left });
        expect(strokes.length, `${name} is detected`).toBeGreaterThan(0);
        expect(best(strokes).side, `${name} ${left ? 'left' : 'right'}`).toBe(side);
      }
      expect(replaySwing('still', { left })).toHaveLength(0);
    }
  });

  it('reads a gentle swing as a slower stroke than a full one', () => {
    expect(best(replaySwing('fh-soft')).speed).toBeLessThan(best(replaySwing('fh-hard')).speed * 0.8);
  });

  it('reads the same strokes from a phone that only gives acceleration with gravity in it', () => {
    for (const name of ['fh-drive', 'bh-drive']) expect(best(replaySwing(name, { gravityOnly: true })).side, name).toBe(best(replaySwing(name)).side);
  });

  it('sends a stroke both ways with one id, so that it arrives and counts once', () => {
    const h = setupTennisPhone({ iosPermission: true });     // no motion yet: a swipe swings
    h.registered.render(game());
    h.openDataChannel();
    h.els.tnPad.trigger('pointerdown', { clientX: 100, clientY: 300, target: { closest: () => null } });
    h.advanceTime(120);
    h.els.tnPad.trigger('pointerup', { clientX: 190, clientY: 200 });
    const [direct] = h.dcSent.filter(m => m.type === 'stroke'), slow = h.wsSent.map(m => m.signal).find(s => s?.tnIn?.type === 'stroke');
    expect(direct.iid).toBe(slow.iid);
    expect(direct.v[0]).toBeGreaterThan(0);              // to the right, up, and towards the net
    expect(direct.v[1]).toBeGreaterThan(0);
    expect(direct.v[2]).toBeLessThan(0);
    expect(direct.side).toBeUndefined();                 // the player takes it with the wing it needs
    expect(h.wsSent.some(m => m.signal?.tnIn?.type === 'touch' && m.signal.tnIn.on)).toBe(true);
    expect(h.els.tnCentre.hidden).toBe(true);
  });

  it('is felt differently for a clean hit, the frame, the net, a fault, a point and the match', () => {
    const h = start(), felt = d => { h.vibrate.mockClear(); h.fromTv(d); return JSON.stringify(h.vibrate.mock.calls[0]?.[0]); };
    h.fromTv({ type: 'step', step: 'play' });
    const soft = felt({ type: 'hit', kind: 'flat', power: 0.1, clean: 0.9 }), hard = felt({ type: 'hit', kind: 'flat', power: 1, clean: 0.9 });
    expect(Number(hard)).toBeGreaterThan(Number(soft) + 10);
    const all = [soft, hard, felt({ type: 'hit', kind: 'flat', power: 0.5, clean: 0.2 }), felt({ type: 'hit', kind: 'smash', power: 1, clean: 1 }), felt({ type: 'net' }),
      felt({ type: 'fault' }), felt({ type: 'point', won: true, why: 'winner' }), felt({ type: 'point', won: false, why: 'out' })];
    expect(new Set(all).size).toBe(all.length);
  });

  it('says the score in tennis words, the second serve, break and match points', () => {
    const h = start(), says = more => { h.registered.render(game(more)); return [h.els.tnTitle.textContent, h.els.tnHint.textContent, h.els.tnMyPoints.textContent]; };
    h.fromTv({ type: 'step', step: 'play' });
    expect(says({ serverId: 'p1' })).toEqual(['Your serve', 'Lift to toss, then swing', '0']);
    h.fromTv({ type: 'fault' });
    expect(h.els.tnHint.textContent).toBe('Second serve');
    h.fromTv({ type: 'point', won: true, why: 'winner' });
    expect(says({ serverId: 'p1', pointSerial: 1, points: { p1: 1, p2: 0 }, pointLabels: { p1: '15', p2: '0' } })).toEqual(['Your point!', 'Fifteen love', '15']);

    const later = start(), title = more => { later.registered.render(game(more)); return later.els.tnTitle.textContent; };
    later.fromTv({ type: 'step', step: 'play' });
    expect(title({ pointSerial: 3, points: { p1: 3, p2: 0 } })).toBe('Break point!');
    expect(title({ pointSerial: 3, points: { p1: 3, p2: 0 }, serverId: 'p1' })).toBe('Game point!');
    expect(title({ pointSerial: 6, points: { p1: 3, p2: 3 } })).toBe('Deuce');
    expect(title({ pointSerial: 9, points: { p1: 3, p2: 0 }, games: { p1: 1, p2: 0 } })).toBe('Your game!');
  });

  it('knows a match point, the end, and starts afresh the next time', () => {
    const h = start(), title = more => { h.registered.render(game(more)); return h.els.tnTitle.textContent; }, games = { p1: 1, p2: 1 };
    h.fromTv({ type: 'step', step: 'play' });
    expect(title({ pointSerial: 9, points: { p1: 3, p2: 0 }, games })).toBe('Match point!');
    expect(title({ pointSerial: 9, points: { p1: 0, p2: 3 }, games })).toBe('Save this one!');
    expect(title({ phase: 'finished', winner: 'p1', pointSerial: 10, games: { p1: 2, p2: 1 } })).toBe('You win!');
    expect(String(h.els.tnMyPoints.textContent)).toBe('2');
    h.registered.reset();
    expect(h.windowObj.listeners.deviceorientation).toHaveLength(0);
    expect(title()).toBe('Warm up!');
    expect(h.els.tnSkip.hidden).toBe(false);
  });

  it('skips the warm-up once per press', () => {
    const h = start();
    h.els.tnSkip.trigger('click');
    h.els.tnSkip.trigger('click');
    expect(h.dcSent.filter(m => m.type === 'skip')).toHaveLength(1);
  });

  it('marks the usual choices in the lobby when nobody chose', () => {
    const { registered } = setupTennisPhone(), html = registered.lobbyOptions({}), on = [...html.matchAll(/setGameOption\(\{ (\w+): '(\w+)' \}\)" aria-pressed="true"/g)].map(m => m.slice(1).join(' '));
    expect(on).toEqual(['place surprise', 'level normal', 'length normal']);
    expect(registered.lobbyOptions({ place: 'city', level: 'hard', length: 'short' }).match(/aria-pressed="true"/g)).toHaveLength(3);
  });

  it('passes a point of the TV on to the server', () => {
    const h = start();
    h.registered.onRtcSignal({ signal: { tnPoint: { winnerId: 'p1', serial: 4 } } });
    expect(h.wsSent).toContainEqual({ type: 'GAME_ACTION', action: { type: 'reportPoint', winnerId: 'p1', serial: 4 } });
  });
});

describe('Runner controller: arrows, a big jump button, and raising the phone', () => {
  it('sends left, jump and right, and a jump when the phone is raised fast', () => {
    expect(runnerPhoneHtml).toContain('id="rnSlideBtn"');
    expect(runnerPhoneHtml).not.toContain('rnMotionToggle');
    expect(runnerPhoneHtml).not.toContain('Tilt:');
    expect(runnerPhoneHtml).toContain('id="rnLeftBtn"');
    expect(runnerPhoneHtml).toContain('id="rnJumpBtn"');

    const winListeners = {};
    const els = {
      runnerSection: makeEl('runnerSection'),
      rnLinkPill: makeEl('rnLinkPill'),
      rnMyAvatar: makeEl('rnMyAvatar'),
      rnMyName: makeEl('rnMyName'),
      rnMyLives: makeEl('rnMyLives'),
      rnMyScore: makeEl('rnMyScore'),
      rnSwipePad: makeEl('rnSwipePad'),
      rnCssOrb: makeEl('rnCssOrb'),
      rnCssOrbShadow: makeEl('rnCssOrbShadow'),
      rnLeftBtn: makeEl('rnLeftBtn'),
      rnJumpBtn: makeEl('rnJumpBtn'),
      rnRightBtn: makeEl('rnRightBtn'),
    };
    const wsSent = [];
    let registered = null;

    const context = {
      window: {
        addEventListener(type, fn) { (winListeners[type] = winListeners[type] || []).push(fn); },
        removeEventListener() {},
        emit(type, ev) { for (const fn of winListeners[type] || []) fn(ev); },
      },
      document: {
        getElementById: id => els[id] || null,
        querySelectorAll: () => [],
      },
      navigator: { vibrate: vi.fn() },
      requestAnimationFrame: fn => fn(),
      setTimeout,
      clearTimeout,
      RTCPeerConnection: function () {},
      RTCSessionDescription: function (x) { return x; },
      RTCIceCandidate: function (x) { return x; },
      SH: {
        registerGame: (_id, def) => { registered = def; },
        avatarSvg: () => '<svg></svg>',
      },
      state: { playerId: 'p1', name: 'Runner1', players: [{ playerId: 'p1', avatar: '⚡' }] },
      send: msg => wsSent.push(msg),
      showToast: vi.fn(),
      Math,
      Number,
      String,
      Boolean,
      JSON,
      Promise,
    };

    let now = 1000;
    Object.assign(context, { performance: { now: () => now } });
    context.SH.motionAccess = opts => ({ start: () => { opts.onState('on'); opts.onReady(); }, stop() {} });
    runInNewContext(inputLinkJs + runnerPhoneJs, context);
    registered.render({ phase: 'playing', players: ['p1'] });

    // The phone lies tilted in the hand; `up` is the jolt along gravity in m/s².
    const g = [0, 6.9, 6.9], down = Math.hypot(...g);
    const play = (ups, { sign = 1, own = true, pause = 40 } = {}) => {
      const before = wsSent.length;
      for (const up of [...ups, ...Array(pause).fill(0)]) {
        now += 16;
        const at = (i, grav) => sign * (up * g[i] / down + (grav ? g[i] : 0));
        const v = grav => ({ x: at(0, grav), y: at(1, grav), z: at(2, grav) });
        context.window.emit('devicemotion', { accelerationIncludingGravity: v(true), acceleration: own ? v(false) : null });
      }
      return wsSent.slice(before).filter(m => m.signal?.rnCmd === 'jump').length;
    };
    const wave = (peak, n) => Array.from({ length: n }, (_, i) => peak * Math.sin(i / n * 2 * Math.PI));
    expect(play([0, 0, 0])).toBe(0);
    expect(play(wave(14, 18))).toBe(1);                       // up 20 cm in 0.3 s, and stop
    expect(play(wave(14, 18), { own: false })).toBe(1);       // a phone that cannot tell gravity apart
    expect(play(wave(14, 18), { sign: -1 })).toBe(1);         // an iPhone has every sign the other way
    expect(play(wave(-14, 18))).toBe(0);                      // lowered again just as fast
    expect(play(wave(4, 40))).toBe(0);                        // lifted slowly
    expect(play([18, -18, 9, -9, 0, 0, 20, -20])).toBe(0);    // taps on the glass
    expect(play([...wave(14, 18), ...wave(-14, 18), ...Array(12).fill(0), ...wave(14, 18)])).toBe(2);
    wsSent.length = 0;

    // Arrow buttons emit left, jump, right
    els.rnLeftBtn.trigger('pointerdown');
    els.rnJumpBtn.trigger('pointerdown');
    els.rnRightBtn.trigger('pointerdown');
    expect(wsSent.map(m => m.signal?.rnCmd)).toEqual(['left', 'jump', 'right']);

    // Keyboard arrow keys emit left, jump, right
    wsSent.length = 0;
    context.window.emit('keydown', { key: 'ArrowLeft', preventDefault: vi.fn() });
    context.window.emit('keydown', { key: 'ArrowUp', preventDefault: vi.fn() });
    context.window.emit('keydown', { key: 'ArrowRight', preventDefault: vi.fn() });
    expect(wsSent.map(m => m.signal?.rnCmd)).toEqual(['left', 'jump', 'right']);
  });

  // The state and the events the TV sends, as the contract spells them (games/arcade-runner/wire.test.js uses the same).
  const ST = { type: 'st', run: 'k3x9qa', v: 7, phase: 'run', n: 0, left: 0, ready: true, readyN: 2, total: 2, alive: true, down: 0, lives: 2, gems: 14, letters: 5, score: 3120, combo: 12, power: 0, lane: -1, place: 1, of: 3, pct: 41 };
  const EV = {
    count: { type: 'ev', run: 'k3x9qa', id: 4, kind: 'count', n: 3 },
    down: { type: 'ev', run: 'k3x9qa', id: 22, kind: 'down', n: 3 },
    hit: { type: 'ev', run: 'k3x9qa', id: 31, kind: 'hit' },
    letter: { type: 'ev', run: 'k3x9qa', id: 40, kind: 'letter', idx: 2 },
    finish: { type: 'ev', run: 'k3x9qa', id: 58, kind: 'finish', place: 2, of: 3 },
  };

  /** A phone on the WebSocket alone (no WebRTC in the page), with a clock and timers the test moves. */
  function runnerPhone({ vibrate = true } = {}) {
    const winListeners = {};
    const els = {};
    for (const [, id] of runnerPhoneHtml.matchAll(/id="(\w+)"/g)) els[id] = makeEl(id);
    els.rnWrap.dataset.state = 'wait';
    const chips = [...'HOURS'].map(c => makeEl(c));
    const wsSent = [];
    let registered = null, now = 1000, timerId = 0;
    const timers = new Map();
    const motion = { start: vi.fn(), stop: vi.fn() };
    const context = {
      window: {
        addEventListener(type, fn) { (winListeners[type] = winListeners[type] || []).push(fn); },
        removeEventListener() {},
        emit(type, ev) { for (const fn of winListeners[type] || []) fn(ev); },
      },
      document: {
        getElementById: id => els[id] || null,
        querySelectorAll: sel => (sel.includes('rn-letter-chip') ? chips : []),
      },
      navigator: vibrate ? { vibrate: vi.fn() } : {},
      setTimeout: (fn, ms) => { timers.set(++timerId, { fn, at: now + (ms || 0) }); return timerId; },
      clearTimeout: id => { timers.delete(id); },
      performance: { now: () => now },
      SH: {
        registerGame: (_id, def) => { registered = def; },
        avatarSvg: vi.fn(() => '<svg></svg>'),
        aiPersona: id => (String(id).startsWith('bot_') ? { name: 'Robo' } : null),
        motionAccess: opts => ({ start: () => { motion.start(); opts.onState('on'); opts.onReady(); }, stop: motion.stop }),
      },
      state: { playerId: 'p1', name: 'Runner1', players: [{ playerId: 'p1', avatar: '⚡' }], playerNames: { p1: 'Runner1', p2: 'Bo' } },
      send: msg => wsSent.push(msg),
      showToast: vi.fn(),
      returnToLobby: vi.fn(),
    };
    runInNewContext(inputLinkJs + runnerPhoneJs, context);
    const advance = ms => {
      const end = now + ms;
      for (;;) {
        const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = Math.max(now, due[1].at);
        due[1].fn();
      }
      now = end;
    };
    const pad = els.rnSwipePad;
    return {
      els, chips, wsSent, context, motion, advance, pad,
      get plugin() { return registered; },
      play: (players = ['p1', 'p2']) => registered.render({ phase: 'playing', players, scores: {}, stats: {}, forfeited: [] }),
      tv: d => registered.onRtcSignal({ signal: { rnTv: d } }),
      cmds: () => wsSent.map(m => m.signal?.rnCmd).filter(Boolean),
      hellos: () => wsSent.filter(m => m.signal?.rnHello === 1).length,
      rtcHellos: () => wsSent.filter(m => m.signal?.rtcHello).length,
      drag: (pointerId, points) => {
        pad.trigger('pointerdown', { pointerId, clientX: points[0][0], clientY: points[0][1] });
        for (const [clientX, clientY] of points.slice(1)) pad.trigger('pointermove', { pointerId, clientX, clientY });
        const [clientX, clientY] = points[points.length - 1];
        pad.trigger('pointerup', { pointerId, clientX, clientY });
      },
    };
  }

  it('gives one command for each touch on the pad, and none for a held key', () => {
    const h = runnerPhone();
    h.play();
    h.drag(1, [[150, 100], [120, 100], [80, 101], [30, 102]]);       // 120 px to the left, in steps
    expect(h.cmds()).toEqual(['left']);
    h.drag(1, [[40, 100], [100, 85], [160, 60]]);                     // to the right, drifting upwards
    expect(h.cmds()).toEqual(['left', 'right']);
    h.drag(1, [[100, 100], [101, 99]]);                               // a tap
    expect(h.cmds()).toEqual(['left', 'right', 'jump']);
    h.drag(1, [[100, 150], [103, 100], [104, 40]]);                   // a swipe upwards
    expect(h.cmds()).toEqual(['left', 'right', 'jump', 'jump']);
    h.drag(1, [[100, 40], [98, 80], [102, 150]]);                     // a swipe downwards
    expect(h.cmds()).toEqual(['left', 'right', 'jump', 'jump', 'slide']);

    // Two fingers at once: each is its own gesture.
    h.wsSent.length = 0;
    h.pad.trigger('pointerdown', { pointerId: 1, clientX: 150, clientY: 100 });
    h.pad.trigger('pointerdown', { pointerId: 2, clientX: 50, clientY: 150 });
    h.pad.trigger('pointermove', { pointerId: 1, clientX: 90, clientY: 100 });
    h.pad.trigger('pointerup', { pointerId: 2, clientX: 50, clientY: 150 });
    h.pad.trigger('pointermove', { pointerId: 1, clientX: 20, clientY: 100 });
    h.pad.trigger('pointerup', { pointerId: 1, clientX: 20, clientY: 100 });
    expect(h.cmds()).toEqual(['left', 'jump']);
    expect(h.pad.setPointerCapture).toHaveBeenCalled();

    // A finger that rested on the glass is not a tap, and a cancelled touch is nothing.
    h.wsSent.length = 0;
    h.pad.trigger('pointerdown', { pointerId: 3, clientX: 100, clientY: 100 });
    h.advance(500);
    h.pad.trigger('pointerup', { pointerId: 3, clientX: 100, clientY: 100 });
    h.pad.trigger('pointerdown', { pointerId: 4, clientX: 100, clientY: 100 });
    h.pad.trigger('pointercancel', { pointerId: 4 });
    h.pad.trigger('pointerup', { pointerId: 4, clientX: 100, clientY: 100 });
    expect(h.cmds()).toEqual([]);

    h.context.window.emit('keydown', { key: 'ArrowLeft', repeat: true, preventDefault: vi.fn() });
    expect(h.cmds()).toEqual([]);
    h.context.window.emit('keydown', { key: 'ArrowLeft', preventDefault: vi.fn() });
    expect(h.cmds()).toEqual(['left']);
    expect(h.context.navigator.vibrate).toHaveBeenLastCalledWith(20);
  });

  it('does not take a lane change for a jump', () => {
    const h = runnerPhone();
    h.play();
    h.drag(1, [[100, 100], [114, 96]]);                               // a very short flick
    h.drag(1, [[100, 100], [85, 80], [70, 62]]);                      // a thumb's arc, more up than sideways
    h.drag(1, [[100, 100], [102, 75], [130, 70]]);                    // starts upwards, then turns
    expect(h.cmds()).toEqual(['right', 'left', 'right']);

    // A swipe that begins on the jump button still changes lane, once.
    h.wsSent.length = 0;
    const jump = h.els.rnJumpBtn;
    jump.trigger('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 });
    jump.trigger('pointermove', { pointerId: 1, clientX: 60, clientY: 98 });
    jump.trigger('pointermove', { pointerId: 1, clientX: 10, clientY: 98 });
    jump.trigger('pointerup', { pointerId: 1, clientX: 10, clientY: 98 });
    expect(h.cmds()).toEqual(['jump', 'left']);

    // The jolt of a press on an arrow is not a raise; the same movement on its own is.
    const jolt = () => {
      for (let i = 0; i < 18; i++) {
        h.advance(16);
        const up = 14 * Math.sin(i / 18 * 2 * Math.PI);
        h.context.window.emit('devicemotion', { accelerationIncludingGravity: { x: 0, y: 0, z: 9.8 + up }, acceleration: { x: 0, y: 0, z: up } });
      }
    };
    h.wsSent.length = 0;
    h.els.rnLeftBtn.trigger('pointerdown');
    jolt();
    expect(h.cmds()).toEqual(['left']);
    h.advance(1000);
    jolt();
    expect(h.cmds()).toEqual(['left', 'jump']);
  });

  it('slides on the button, the arrow key and a clear swipe downwards, and never in place of a lane change', () => {
    const h = runnerPhone();
    h.play();
    h.tv(ST);
    h.els.rnSlideBtn.trigger('pointerdown', { pointerId: 1, clientX: 300, clientY: 100 });
    for (const key of ['ArrowDown', 's']) h.context.window.emit('keydown', { key, preventDefault: vi.fn() });
    expect(h.cmds()).toEqual(['slide', 'slide', 'slide']);
    expect(h.pad.dataset.cue).toBe('slide');
    expect(h.els.rnCssOrb.classList.contains('sliding')).toBe(true);
    h.els.rnJumpBtn.trigger('pointerdown');                           // a jump ends the slide on the pad too
    expect(h.els.rnCssOrb.classList.contains('sliding')).toBe(false);
    expect(h.els.rnCssOrb.classList.contains('jumping')).toBe(true);
    h.advance(300);
    expect(h.els.rnCssOrb.classList.contains('jumping')).toBe(false);

    h.wsSent.length = 0;
    h.drag(1, [[100, 100], [86, 104]]);                               // a very short flick
    h.drag(1, [[100, 100], [115, 120], [130, 138]]);                  // a thumb's arc, more down than sideways
    h.drag(1, [[100, 100], [98, 125], [70, 130]]);                    // starts downwards, then turns
    h.drag(1, [[100, 100], [101, 115]]);                              // too short to mean anything
    expect(h.cmds()).toEqual(['left', 'right', 'left']);

    // A swipe that begins on the slide button still changes lane, once.
    h.wsSent.length = 0;
    const slide = h.els.rnSlideBtn;
    slide.trigger('pointerdown', { pointerId: 1, clientX: 300, clientY: 100 });
    slide.trigger('pointermove', { pointerId: 1, clientX: 260, clientY: 102 });
    slide.trigger('pointermove', { pointerId: 1, clientX: 200, clientY: 102 });
    slide.trigger('pointerup', { pointerId: 1, clientX: 200, clientY: 102 });
    expect(h.cmds()).toEqual(['slide', 'left']);
  });

  it('shows the shield, the jet and the magnet while they last, and the hour of the race', () => {
    const h = runnerPhone();
    const has = () => ['has-shield', 'has-jet', 'has-pull'].map(c => h.els.rnWrap.classList.contains(c));
    const buzz = h.context.navigator.vibrate;
    h.play();
    h.tv(ST);                                                         // a TV page from before they existed
    expect(has()).toEqual([false, false, false]);
    expect(h.els.rnClock.textContent).toBe('02:39');
    expect(h.els.rnWay.style.transform).toBe('translateX(-59%)');
    expect(h.els.rnWrap.dataset.lives).toBe('2');
    expect(h.els.rnGems.textContent).toBe('14');
    h.tv({ ...ST, v: 8, shield: 1, jet: 4, pull: 7, pct: 100 });
    expect(has()).toEqual([true, true, true]);
    expect(h.els.rnPadTitle.textContent).toBe('Fly!');
    expect([h.els.rnJet.textContent, h.els.rnPull.textContent]).toEqual(['Jet 4', 'Magnet 7']);
    expect(h.els.rnClock.textContent).toBe('05:45');
    h.tv({ type: 'ev', run: 'k3x9qa', id: 60, kind: 'shieldBreak' });
    expect(has()).toEqual([false, true, true]);
    expect(buzz).toHaveBeenLastCalledWith([140, 40, 60]);
    h.tv({ ...ST, v: 9 });
    expect(has()).toEqual([false, false, false]);

    // The event shows it before the next state brings the seconds; an unknown one changes nothing.
    for (const [i, what] of ['magnet', 'jet', 'shield', 'other'].entries()) h.tv({ type: 'ev', run: 'k3x9qa', id: 61 + i, kind: 'power', what });
    expect(has()).toEqual([true, true, true]);
    expect(buzz).toHaveBeenLastCalledWith([30, 40, 30, 40, 90]);
    h.tv({ type: 'ev', run: 'k3x9qa', id: 70, kind: 'near' });
    expect(buzz).toHaveBeenLastCalledWith([12, 30, 12]);
    h.tv({ ...EV.down, id: 71 });                                     // knocked down: all of it is gone
    h.tv({ type: 'ev', run: 'k3x9qa', id: 72, kind: 'up' });
    expect(has()).toEqual([false, false, false]);
  });

  it('shows what the TV says when it comes over the WebSocket alone', () => {
    const h = runnerPhone();
    h.play();
    expect(h.els.rnWrap.dataset.state).toBe('wait');
    expect(h.els.rnPadTitle.textContent).toBe('Get ready…');
    expect(h.els.rnPadHint.textContent).toBe('Waiting for the TV');

    h.tv(ST);
    expect(h.els.rnWrap.dataset.state).toBe('run');
    expect(h.els.rnMyLives.textContent).toBe('❤️❤️🖤 • 💎 14');
    expect(h.els.rnMyScore.textContent).toBe('3120');
    expect(h.chips.map(c => c.classList.contains('got'))).toEqual([true, false, true, false, false]);   // mask 5: H and U
    expect(h.els.rnCombo.textContent).toBe('×2.2');
    expect(h.els.rnPlace.textContent).toBe('1 / 3');
    expect(h.els.rnCssOrb.style.left).toBe('32%');
    expect(h.els.rnPadTitle.textContent).toBe('Run!');

    h.tv({ ...ST, v: 6, lives: 1, score: 1 });                       // older than what is shown
    expect(h.els.rnMyLives.textContent).toBe('❤️❤️🖤 • 💎 14');
    h.tv({ ...ST, v: 8, power: 5 });
    expect(h.els.rnPadTitle.textContent).toBe('HOURS RUSH!');
    expect(h.els.rnWrap.classList.contains('is-rush')).toBe(true);
    h.tv({ ...ST, v: 9, down: 2 });
    expect(h.els.rnWrap.dataset.state).toBe('down');
    expect(h.els.rnPadHint.textContent).toBe('Back in 2…');
    h.tv({ ...ST, v: 10, phase: 'finale', place: 2 });
    expect(h.els.rnPadTitle.textContent).toBe('Finish! 2 of 3');

    // The raise is only promised to a phone whose sensor has answered.
    h.tv({ ...ST, v: 11 });
    expect(h.els.rnPadHint.textContent).toBe('Swipe to dodge, down to slide · tap to jump');
    h.context.window.emit('devicemotion', { accelerationIncludingGravity: { x: 0, y: 6.9, z: 6.9 }, acceleration: { x: 0, y: 0, z: 0 } });
    expect(h.els.rnPadHint.textContent).toBe('Swipe to dodge, down to slide · tap or raise the phone to jump');
  });

  it('is ready when the TV says so, and a new race on the TV starts it over', () => {
    const h = runnerPhone();
    h.play();
    h.tv({ ...ST, run: 'first1', v: 3, phase: 'ready', ready: false, readyN: 0, left: 12 });
    expect(h.els.rnWrap.dataset.state).toBe('ready');
    expect(h.els.rnPadTitle.textContent).toBe('Jump when you are ready!');
    expect(h.els.rnPadHint.textContent).toBe('0 of 2 ready · starts in 12 s');
    expect(h.els.rnJumpLabel.textContent).toBe('JUMP TO START');

    // The own jump shows at once; when the TV never heard it, the phone asks again.
    h.els.rnJumpBtn.trigger('pointerdown');
    expect(h.els.rnJumpLabel.textContent).toBe('READY!');
    h.advance(1600);
    expect(h.els.rnJumpLabel.textContent).toBe('JUMP TO START');

    h.tv({ ...ST, run: 'first1', v: 4, phase: 'ready', ready: true, readyN: 1, left: 9 });
    expect(h.els.rnPadTitle.textContent).toBe('Ready! Waiting for the others');
    expect(h.els.rnWrap.classList.contains('is-ready')).toBe(true);

    h.tv({ ...ST, run: 'second', v: 1, phase: 'ready', ready: false, readyN: 0, left: 15 });   // the TV page was reloaded
    expect(h.els.rnJumpLabel.textContent).toBe('JUMP TO START');
    expect(h.els.rnWrap.classList.contains('is-ready')).toBe(false);
  });

  it('plays each event once, on whichever line it comes first', () => {
    const h = runnerPhone();
    const buzz = h.context.navigator.vibrate;
    h.play();
    h.tv(ST);
    h.tv(EV.hit);
    h.tv(EV.hit);
    expect(buzz.mock.calls.filter(c => c[0] === 180)).toHaveLength(1);

    h.tv(EV.count);
    expect(h.els.rnWrap.dataset.state).toBe('count');
    expect(h.els.rnCount.textContent).toBe('3');
    expect(buzz).toHaveBeenLastCalledWith(40);
    h.tv({ type: 'ev', run: 'k3x9qa', id: 5, kind: 'go' });
    expect(h.els.rnWrap.dataset.state).toBe('run');
    expect(h.els.rnCount.textContent).toBe('');

    h.tv(EV.down);
    expect(h.els.rnWrap.dataset.state).toBe('down');
    expect(h.els.rnPadTitle.textContent).toBe('Knocked down');
    expect(h.els.rnPadHint.textContent).toBe('Back in 3…');
    h.tv({ type: 'ev', run: 'k3x9qa', id: 23, kind: 'up' });
    expect(h.els.rnWrap.dataset.state).toBe('run');

    h.tv(EV.letter);                                                  // U, which mask 5 already has: nothing new
    h.tv({ ...EV.letter, id: 41, idx: 1 });
    expect(h.chips.map(c => c.classList.contains('got'))).toEqual([true, true, true, false, false]);
    h.tv(EV.finish);
    expect(h.els.rnPadTitle.textContent).toBe('Finish! 2 of 3');
    expect(buzz).toHaveBeenLastCalledWith([100, 60, 100, 60, 300]);
  });

  it('flashes the screen on a phone that cannot buzz', () => {
    const h = runnerPhone({ vibrate: false });
    h.play();
    h.tv(ST);
    h.tv(EV.hit);
    expect(h.els.rnWrap.classList.contains('rn-flash-rose')).toBe(true);
    h.advance(250);
    expect(h.els.rnWrap.classList.contains('rn-flash-rose')).toBe(false);
    h.tv(EV.letter);
    expect(h.els.rnWrap.classList.contains('rn-flash-gold')).toBe(true);
  });

  it('asks the TV how the race stands until it hears from it, and shows the server\'s numbers meanwhile', () => {
    const h = runnerPhone();
    h.play();
    expect(h.wsSent).toContainEqual({ type: 'RTC_SIGNAL', signal: { rnHello: 1 } });
    expect(h.hellos()).toBe(1);
    h.plugin.render({ phase: 'playing', players: ['p1', 'p2'], scores: { p1: 900 }, stats: { p1: { lives: 1, gems: 7, letters: 2 } } });
    expect(h.hellos()).toBe(1);                                       // a checkpoint is no reason to ask again
    expect(h.els.rnMyScore.textContent).toBe('900');
    expect(h.els.rnMyLives.textContent).toBe('❤️🖤🖤 • 💎 7');
    expect(h.chips.map(c => c.classList.contains('got'))).toEqual([false, true, false, false, false]);
    h.advance(2000);
    expect(h.hellos()).toBe(2);
    h.tv(ST);
    h.advance(2000);
    expect(h.hellos()).toBe(2);
    h.plugin.render({ phase: 'playing', players: ['p1', 'p2'], scores: { p1: 1 }, stats: { p1: { lives: 3, gems: 0, letters: 0 } } });
    expect(h.els.rnMyScore.textContent).toBe('3120');                 // the TV's word is newer
    h.advance(2000);                                                  // and then the TV falls silent
    expect(h.hellos()).toBe(3);
  });

  it('lets a late joiner watch: no controls, no link, no questions', () => {
    const h = runnerPhone();
    h.play(['p2', 'p3']);
    expect(h.els.rnWrap.dataset.state).toBe('watch');
    expect(h.els.rnPadTitle.textContent).toBe('Race in progress');
    expect(h.els.rnPadHint.textContent).toBe('You are in the next one');
    h.drag(1, [[100, 100], [100, 100]]);
    h.drag(1, [[150, 100], [20, 100]]);
    h.els.rnJumpBtn.trigger('pointerdown');
    h.context.window.emit('keydown', { key: 'ArrowUp', preventDefault: vi.fn() });
    h.tv(ST);
    h.plugin.onRtcSignal({ signal: { candidate: { candidate: 'x' } } });
    h.advance(60000);
    expect(h.wsSent).toEqual([]);
    expect(h.motion.start).not.toHaveBeenCalled();
    expect(h.els.rnWrap.dataset.state).toBe('watch');

    // Somebody who gave up in a race that goes on is out of it too.
    const g = runnerPhone();
    g.play();
    g.plugin.render({ phase: 'playing', players: ['p1', 'p2', 'p3'], forfeited: ['p1'] });
    g.wsSent.length = 0;
    g.els.rnJumpBtn.trigger('pointerdown');
    g.advance(60000);
    expect(g.wsSent).toEqual([]);
    expect(g.els.rnWrap.dataset.state).toBe('watch');
  });

  it('ends with the own place and numbers, and lets go of the TV', () => {
    const h = runnerPhone();
    expect(h.plugin.ownEnding).toBe(true);
    h.play();
    h.tv(ST);
    const done = {
      phase: 'finished', players: ['p1', 'p2', 'bot_1'], winner: 'p2', ranking: ['p2', 'p1', 'bot_1'], forfeited: [],
      scores: { p1: 3120, p2: 5000, bot_1: 2000 },
      stats: { p1: { lives: 2, gems: 14, letters: 5, words: 2, hits: 3, kos: 1, combo: 0, best: 14, alive: true } },
      sessionPoints: { p1: 60, p2: 100 }, playerNames: { p1: 'Runner1', p2: '<Bo>' },
    };
    h.plugin.render(done);
    expect(h.els.rnWrap.dataset.state).toBe('over');
    const html = h.els.rnResult.innerHTML;
    for (const part of ['2 of 3', '>3120<', '>14<', 'HOURS ×2', '×2.4', '>1<', '+60 lobby points', '&lt;Bo&gt; wins · 5000']) expect(html).toContain(part);
    expect(h.motion.stop).toHaveBeenCalled();
    expect(h.els.rnMyScore.textContent).toBe('3120');

    h.wsSent.length = 0;
    const buzzes = h.context.navigator.vibrate.mock.calls.length;
    h.plugin.render(done);                                            // the same message again changes nothing
    h.plugin.onRtcSignal({ signal: { candidate: { candidate: 'x' } } });
    h.tv({ ...ST, v: 99, score: 1 });
    h.els.rnJumpBtn.trigger('pointerdown');
    h.advance(120000);
    expect(h.wsSent).toEqual([]);                                     // no rtcHello, no rnHello, no command
    expect(h.els.rnResult.innerHTML).toBe(html);
    expect(h.context.navigator.vibrate.mock.calls.length).toBe(buzzes);
    expect(h.els.rnMyScore.textContent).toBe('3120');

    h.els.rnBackBtn.trigger('click');
    expect(h.context.returnToLobby).toHaveBeenCalledTimes(1);

    // The winner, a robot, somebody who gave up, and somebody who was never in the race.
    const win = runnerPhone();
    win.play();
    win.plugin.render({ ...done, winner: 'p1', ranking: ['p1', 'p2', 'bot_1'] });
    expect(win.els.rnResult.innerHTML).toContain('You win!');
    const robot = runnerPhone();
    robot.play();
    robot.plugin.render({ ...done, winner: 'bot_1', ranking: undefined, scores: { p1: 10, p2: 5, bot_1: 2000 } });
    expect(robot.els.rnResult.innerHTML).toContain('Robo wins · 2000');
    expect(robot.els.rnResult.innerHTML).toContain('2 of 3');
    const quit = runnerPhone();
    quit.play();
    quit.plugin.render({ phase: 'finished', players: ['p1', 'p2'], winner: 'p1', surrenderedBy: 'p2', ranking: ['p2', 'p1'], scores: { p1: 0, p2: 400 }, stats: {} });
    expect(quit.els.rnResult.innerHTML).toContain('You win!');
    expect(quit.els.rnResult.innerHTML).toContain('Bo gave up');
    const late = runnerPhone();
    late.plugin.render({ ...done, players: ['p2', 'bot_1'], ranking: ['p2', 'bot_1'] });
    expect(late.els.rnResult.innerHTML).toBe('<div class="rn-result-winner">🏆 &lt;Bo&gt; wins · 5000</div>');
    // ... who has no hearts, gems or score of their own to show, having watched or not.
    const watched = runnerPhone();
    watched.play(['p2', 'bot_1']);
    for (const x of [late, watched]) {
      x.plugin.render({ ...done, players: ['p2', 'bot_1'], ranking: ['p2', 'bot_1'], stats: { p1: { lives: 3, gems: 0, letters: 5 } } });
      expect(x.els.rnWrap.dataset.state).toBe('over');
      expect(x.els.rnMyLives.textContent).toBe('Watching');
      expect(x.els.rnMyScore.textContent).toBe('');
      expect(x.chips.some(c => c.classList.contains('got'))).toBe(false);
    }
  });

  it('keeps what the TV last said when somebody gave up, and the server\'s result otherwise', () => {
    // A surrender ends the game from the last checkpoint, up to 2 s old; the TV's board shows its own, newer numbers.
    const end = { phase: 'finished', players: ['p1', 'p2'], winner: 'p1', ranking: ['p1', 'p2'], scores: { p1: 2900, p2: 400 }, stats: { p1: { lives: 2, gems: 12, words: 0, best: 3, kos: 0 } } };
    const h = runnerPhone();
    h.play();
    h.tv(ST);                                                         // score 3120, 14 gems
    h.plugin.render({ ...end, surrenderedBy: 'p2' });
    expect(h.els.rnMyScore.textContent).toBe('3120');
    expect(h.els.rnMyLives.textContent).toBe('❤️❤️🖤 • 💎 14');
    for (const part of ['You win!', '>3120<', '>14<', 'Bo gave up']) expect(h.els.rnResult.innerHTML).toContain(part);
    const html = h.els.rnResult.innerHTML;
    h.plugin.render({ ...end, surrenderedBy: 'p2' });
    expect(h.els.rnResult.innerHTML).toBe(html);
    // The TV ran on for a moment before it heard of the end, and says once more where it stopped.
    h.tv({ ...ST, run: 'other1', v: 90, score: 9000 });               // not this race
    h.tv({ ...ST, v: 7, score: 9000 });                               // not newer
    expect(h.els.rnResult.innerHTML).toBe(html);
    h.tv({ ...ST, v: 8, score: 3180, gems: 15, lives: 1, phase: 'ready' });
    expect(h.els.rnMyScore.textContent).toBe('3180');
    expect(h.els.rnMyLives.textContent).toBe('❤️❤️🖤 • 💎 15');           // score and gems only
    expect(h.els.rnWrap.dataset.state).toBe('over');
    for (const part of ['You win!', '>3180<', '>15<']) expect(h.els.rnResult.innerHTML).toContain(part);
    h.plugin.render({ ...end, surrenderedBy: 'p2' });
    expect(h.els.rnResult.innerHTML).toContain('>3180<');

    const ahead = runnerPhone();                                      // the checkpoint is the newer one: the TV fell silent
    ahead.play();
    ahead.tv({ ...ST, score: 2000, gems: 3 });
    ahead.plugin.render({ ...end, surrenderedBy: 'p2' });
    for (const part of ['>2900<', '>12<']) expect(ahead.els.rnResult.innerHTML).toContain(part);

    const line = runnerPhone();                                       // a race that ended at the line: the server has it all
    line.play();
    line.tv(ST);
    line.plugin.render(end);
    expect(line.els.rnMyScore.textContent).toBe('2900');
    for (const part of ['>2900<', '>12<']) expect(line.els.rnResult.innerHTML).toContain(part);
  });

  it('offers the race length in the lobby', () => {
    const h = runnerPhone();
    const pressed = html => [...html.matchAll(/setGameOption\(\{ length: '(\w+)' \}\)" aria-pressed="true"/g)].map(m => m[1]);
    const long = h.plugin.lobbyOptions({ length: 'long' });
    expect(pressed(long)).toEqual(['long']);
    expect(long.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(long).toContain('Marathon');
    expect(long).toContain('Race length');
    expect(pressed(h.plugin.lobbyOptions({}))).toEqual(['normal']);
    expect(pressed(h.plugin.lobbyOptions({ length: 'toString' }))).toEqual(['normal']);
    expect(pressed(h.plugin.lobbyOptions())).toEqual(['normal']);
  });

  it('forgets the race on reset', () => {
    const h = runnerPhone();
    h.play();
    h.tv(ST);
    h.plugin.reset();
    expect(h.els.rnMyScore.textContent).toBe('0');
    expect(h.els.rnMyLives.textContent).toBe('❤️❤️❤️ • 💎 0');
    expect(h.els.rnWrap.dataset.state).toBe('wait');
    expect(h.chips.some(c => c.classList.contains('got'))).toBe(false);
    expect(h.els.rnCssOrb.style.left).toBe('50%');
    expect(h.els.rnCombo.textContent).toBe('');
    h.wsSent.length = 0;
    h.els.rnJumpBtn.trigger('pointerdown');
    h.advance(60000);
    expect(h.wsSent).toEqual([]);

    // The next race starts clean, and the avatar is drawn once for all of it.
    h.play();
    expect(h.els.rnWrap.dataset.state).toBe('wait');
    h.tv({ ...ST, v: 1 });
    expect(h.els.rnMyScore.textContent).toBe('3120');
    h.play();
    expect(h.context.SH.avatarSvg).toHaveBeenCalledTimes(1);
  });
});

describe('Tilt-Ball auto-zero neutral grip', () => {
  it('auto-calibrates neutral holding angle on the first orientation event', () => {
    const winListeners = {};
    const els = {
      tiltBallSection: makeEl('tiltBallSection'),
      tbPad: makeEl('tbPad'),
      tbPadDot: makeEl('tbPadDot'),
      tbLinkPill: makeEl('tbLinkPill'),
      tbBoostBtn: makeEl('tbBoostBtn'),
      tbRoundPill: makeEl('tbRoundPill'),
      tbScorePill: makeEl('tbScorePill'),
      tbNextBtn: makeEl('tbNextBtn'),
    };
    const wsSent = [];
    const timers = [];
    let registered = null;
    let nowMs = 1000;

    const context = {
      window: {
        addEventListener(type, fn) { (winListeners[type] = winListeners[type] || []).push(fn); },
        removeEventListener() {},
        emit(type, ev) { for (const fn of winListeners[type] || []) fn(ev); },
      },
      document: { getElementById: id => els[id] || null, addEventListener() {}, removeEventListener() {} },
      navigator: { vibrate: vi.fn() },
      performance: { now: () => nowMs },
      Date: { now: () => nowMs },
      setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
      clearTimeout: () => {},
      setInterval: () => 1,
      clearInterval: () => {},
      DeviceOrientationEvent: function () {},
      SH: { registerGame: (_id, def) => { registered = def; }, getReady: readyAtOnce() },
      state: { playerId: 'p1' },
      send: msg => wsSent.push(msg),
      showToast: vi.fn(),
      tcNum: n => String(n),
      tcName: () => 'Bot',
      tcSetStatus: vi.fn(),
      Math,
      Number,
      String,
      Boolean,
      JSON,
      Promise,
    };

    runInNewContext(motionAccessJs + tiltBallPhoneJs, context);
    registered.render({ phase: 'playing', round: 1, maxRounds: 3, scores: { p1: 0 } });

    // First reading at natural 42° pitch, -6° roll auto-zeros to (0, 0)
    wsSent.length = 0;
    nowMs += 500;
    context.window.emit('deviceorientation', { beta: 42, gamma: -6 });
    const firstAction = wsSent.find(m => m.signal?.tbTilt)?.signal.tbTilt;
    expect(firstAction).toMatchObject({ x: 0, y: 0, boost: 0 });

    // Tilting +17.5° right from neutral yields x = 0.5
    wsSent.length = 0;
    nowMs += 500;
    context.window.emit('deviceorientation', { beta: 42, gamma: 11.5 });
    const secondAction = wsSent.find(m => m.signal?.tbTilt)?.signal.tbTilt;
    expect(secondAction.x).toBeCloseTo(0.5, 2);
    expect(secondAction.y).toBeCloseTo(0, 2);

    // A move that ends inside the send interval still reaches the TV, once, with its last value.
    wsSent.length = 0;
    timers.length = 0;
    nowMs += 10;
    context.window.emit('deviceorientation', { beta: 42, gamma: 15 });
    context.window.emit('deviceorientation', { beta: 42, gamma: 29 });
    expect(wsSent).toHaveLength(0);
    expect(timers).toHaveLength(1);
    nowMs += timers[0].ms;
    timers[0].fn();
    expect(wsSent.filter(m => m.signal?.tbTilt).map(m => m.signal.tbTilt.x)).toEqual([1]);
    // Tilts go to the TV only; a game action would send the whole state to every phone.
    expect(wsSent.some(m => m.type === 'GAME_ACTION')).toBe(false);
  });
});
