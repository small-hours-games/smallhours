import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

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
    expect(runnerPhoneHtml).not.toContain('rnMotionToggle');
    expect(runnerPhoneHtml).not.toContain('Tilt:');
    expect(runnerPhoneHtml).toContain('id="rnLeftBtn"');
    expect(runnerPhoneHtml).toContain('id="rnJumpBtn"');
    expect(runnerPhoneHtml.indexOf('id="rnJumpBtn"')).toBeGreaterThan(runnerPhoneHtml.indexOf('id="rnRightBtn"'));   // its own row, below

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
