import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const inputLinkJs = readFileSync(new URL('../../public/js/input-link.js', import.meta.url), 'utf8');
const motionAccessJs = readFileSync(new URL('../../public/js/motion-access.js', import.meta.url), 'utf8');
const tennisPhoneJs = readFileSync(new URL('../../games/arcade-tennis/client/phone.js', import.meta.url), 'utf8');
const tennisPhoneHtml = readFileSync(new URL('../../games/arcade-tennis/client/phone.html', import.meta.url), 'utf8');
const tennisTvJs = readFileSync(new URL('../../games/arcade-tennis/client/tv.js', import.meta.url), 'utf8');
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
  const els = {
    tennisSection: makeEl('tennisSection'),
    tnLinkPill: makeEl('tnLinkPill'),
    tnTossBtn: makeEl('tnTossBtn'),
    tnRacketPad: makeEl('tnRacketPad'),
    tnSensorReadout: makeEl('tnSensorReadout'),
    tnMyAvatar: makeEl('tnMyAvatar'),
    tnMyName: makeEl('tnMyName'),
    tnScorePill: makeEl('tnScorePill'),
    tnGamesPill: makeEl('tnGamesPill'),
    tnStatusText: makeEl('tnStatusText'),
  };
  const shotBtns = ['auto', 'topspin', 'slice', 'lob', 'smash'].map(s => makeEl(`shot_${s}`, { tnShot: s }));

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
      querySelectorAll: sel => (sel === '[data-tn-shot]' ? shotBtns : []),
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
    state: { playerId: 'p1', name: 'Alice', players: [{ playerId: 'p1', avatar: '🦊' }] },
    send: msg => wsSent.push(msg),
    showToast: vi.fn(),
    Math,
    Number,
    String,
    Boolean,
    JSON,
    Promise,
  };

  runInNewContext(inputLinkJs + motionAccessJs + tennisPhoneJs, context);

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
    shotBtns,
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

  it('auto-zeros initial phone holding posture and streams 1:1 racket orientation over P2P', () => {
    const h = setupTennisPhone();
    h.registered.render({ phase: 'playing', players: ['p1', 'p2'], serverId: 'p2', pointSerial: 0 });
    h.openDataChannel();

    // Initial couch holding angle (beta=44 deg pitch, gamma=-10 deg roll, alpha=120 deg yaw) -> auto-zeros to 0
    h.windowObj.emit('deviceorientation', { alpha: 120, beta: 44, gamma: -10 });
    const firstPose = h.dcSent.find(m => m.type === 'racket');
    expect(firstPose).toBeDefined();
    expect(firstPose.aim).toBeCloseTo(0, 2);
    expect(firstPose.pitch).toBeCloseTo(0, 2);
    expect(firstPose.roll).toBeCloseTo(0, 2);
    expect(firstPose.yaw).toBeCloseTo(0, 2);

    // Tilting +18 deg right and pitching +15 deg forward streams 1:1 relative pose
    h.dcSent.length = 0;
    h.advanceTime(30);
    h.windowObj.emit('deviceorientation', { alpha: 105, beta: 59, gamma: 8 });
    const secondPose = h.dcSent.find(m => m.type === 'racket');
    expect(secondPose).toBeDefined();
    expect(secondPose.aim).toBeGreaterThan(0.35);
    expect(secondPose.pitch).toBeGreaterThan(0.25);
    expect(secondPose.roll).toBeGreaterThan(0.35);
    expect(secondPose.yaw).toBeLessThan(-0.2);

    // Within a point the zero stays put, however long the racket rests.
    const still = { acceleration: { x: 0.1, y: 0, z: 0 }, rotationRate: {} };
    const rest = () => { for (let i = 0; i < 20; i++) { h.advanceTime(30); h.windowObj.emit('devicemotion', still); } };
    rest();
    h.dcSent.length = 0;
    h.windowObj.emit('deviceorientation', { alpha: 105, beta: 59, gamma: 8 });
    expect(h.dcSent.find(m => m.type === 'racket').aim).toBeGreaterThan(0.35);

    // A new point recenters on the current grip once the racket is held still.
    h.registered.render({ phase: 'playing', players: ['p1', 'p2'], serverId: 'p2', pointSerial: 1 });
    rest();
    h.dcSent.length = 0;
    h.advanceTime(30);
    h.windowObj.emit('deviceorientation', { alpha: 105, beta: 59, gamma: 8 });
    const recentered = h.dcSent.find(m => m.type === 'racket');
    expect(recentered.aim).toBeCloseTo(0, 2);
    expect(recentered.pitch).toBeCloseTo(0, 2);
    expect(recentered.roll).toBeCloseTo(0, 2);
  });

  /**
   * Plays a recorded real swing (tests/frontend/fixtures/tennis-swings, Swing Lab, ~60 Hz) through
   * the phone controller with its own timestamps and returns the swings it sent to the TV.
   */
  function replaySwing(name, opts) {
    const { events } = JSON.parse(readFileSync(new URL(`./fixtures/tennis-swings/${name}.json`, import.meta.url), 'utf8'));
    const h = setupTennisPhone(opts);
    h.registered.render({ phase: 'playing', players: ['p1', 'p2'], serverId: 'p2' });
    h.openDataChannel();
    for (const e of events) {
      h.setTime(1000 + e[0]);
      if (e[1] === 'o') h.windowObj.emit('deviceorientation', { alpha: e[2], beta: e[3], gamma: e[4] });
      else h.windowObj.emit('devicemotion', { acceleration: { x: e[2], y: e[3], z: e[4] }, rotationRate: { alpha: e[5], beta: e[6], gamma: e[7] } });
    }
    return h.dcSent.filter(m => m.type === 'swing');
  }

  it('reads the same shots after the get-ready step, with either hand', () => {
    // The screen faces the sky on both hands' forehand, so the hand changes nothing here.
    for (const left of [false, true]) {
      for (const name of ['fh-drive', 'fh-topspin', 'bh-drive', 'bh-slice', 'smash']) {
        const plain = replaySwing(name)[0], after = replaySwing(name, { orient: { alpha: 0, beta: 48, gamma: 0 }, left })[0];
        for (const k of ['side', 'shotType', 'speed', 'lift']) expect(after[k], `${name} ${k}`).toBe(plain[k]);
      }
    }
  });

  it('mirrors a swipe on the pad for a left-hander', () => {
    const swipe = left => {
      const h = setupTennisPhone({ left });
      h.registered.render({ phase: 'playing', players: ['p1', 'p2'], serverId: 'p2' });
      h.openDataChannel();
      h.els.tnRacketPad.trigger('pointerdown', { clientX: 40, clientY: 100 });
      h.advanceTime(60);
      h.els.tnRacketPad.trigger('pointermove', { clientX: 150, clientY: 100 });
      return h.dcSent.find(m => m.type === 'swing').side;
    };
    expect(swipe(false)).toBe('backhand');
    expect(swipe(true)).toBe('forehand');
  });

  it('reads real recorded swings as one hit each, with the right wing, shot and power', () => {
    const cases = {
      'fh-drive': { side: 'forehand', shotType: 'flat' },
      'fh-topspin': { side: 'forehand', shotType: 'topspin' },
      'fh-slice': { side: 'forehand', shotType: 'slice' },
      'bh-drive': { side: 'backhand' },
      'bh-topspin': { side: 'backhand', shotType: 'topspin' },
      'bh-slice': { side: 'backhand', shotType: 'slice' },
      lob: { side: 'forehand', shotType: 'lob' },
      smash: { shotType: 'smash' },
    };
    for (const [name, want] of Object.entries(cases)) {
      const [first] = replaySwing(name);
      expect(first, `${name} is detected`).toBeDefined();
      if (want.side) expect(first.side, `${name} wing`).toBe(want.side);
      if (want.shotType) expect(first.shotType, `${name} shot`).toBe(want.shotType);
    }
    // One movement is one hit, not a burst of them (the old 28 ms window fired 8-12 times).
    expect(replaySwing('fh-drive')).toHaveLength(1);
    expect(replaySwing('smash')).toHaveLength(1);
    expect(replaySwing('still')).toHaveLength(0);
  });

  it('maps a gentle real swing to a soft shot and a full real swing to a hard one', () => {
    const [soft] = replaySwing('fh-soft');
    const [hard] = replaySwing('fh-hard');
    expect(soft.speed).toBeLessThan(0.85);
    expect(hard.speed).toBeGreaterThan(1.7);
    expect(replaySwing('smash')[0].speed).toBeGreaterThan(1.5);
  });

  it('strips gravity accurately when only accelerationIncludingGravity is available and never misfires toss mid-rally', () => {
    const h = setupTennisPhone();
    // p2 is serving -> p1 is returning a rally (not serving)
    h.registered.render({ phase: 'playing', players: ['p1', 'p2'], serverId: 'p2' });
    h.openDataChannel();

    // Settle gravity baseline at ~45 deg tilt (gy=6.9, gz=6.9)
    for (let i = 0; i < 12; i++) {
      h.advanceTime(16);
      h.windowObj.emit('devicemotion', {
        acceleration: null,
        accelerationIncludingGravity: { x: 0, y: 6.9, z: 6.9 },
        rotationRate: { alpha: 0, beta: 0, gamma: 0 },
      });
    }

    // A real-strength upward swing during the rally must emit SWING, never TOSS
    for (const [dt, a] of [[200, { x: -20, y: 30, z: 7 }], [16, { x: -45, y: 60, z: 8 }], [25, { x: -4, y: 8, z: 7 }]]) {
      h.advanceTime(dt);
      h.windowObj.emit('devicemotion', {
        acceleration: null,
        accelerationIncludingGravity: a,
        rotationRate: { alpha: -240, beta: 210, gamma: -260 },
      });
    }

    expect(h.dcSent.some(m => m.type === 'toss')).toBe(false);
    const rallySwing = h.dcSent.find(m => m.type === 'swing');
    expect(rallySwing).toBeDefined();
    expect(rallySwing.side).toBe('forehand'); // no orientation sensor: the sideways push decides
  });

  /** One synthetic swing at real strength: calm, onset, peak 14 ms later, then decay past the peak. */
  function swing(h, peak) {
    const scale = (v, k) => ({ x: v.x * k, y: v.y * k, z: v.z * k });
    const still = { alpha: 0, beta: 0, gamma: 0 };
    for (let i = 0; i < 3; i++) {
      h.advanceTime(100);
      h.windowObj.emit('devicemotion', { acceleration: { x: 0.2, y: -0.1, z: 0.3 }, rotationRate: still }); // at rest (sensor noise)
    }
    h.advanceTime(16);
    h.windowObj.emit('devicemotion', { acceleration: scale(peak, 0.6), rotationRate: still });
    h.advanceTime(14);
    h.windowObj.emit('devicemotion', { acceleration: peak, rotationRate: still });
    h.advanceTime(25);
    h.windowObj.emit('devicemotion', { acceleration: scale(peak, 0.2), rotationRate: still });
    const sent = h.dcSent.filter(m => m.type === 'swing');
    return sent[sent.length - 1];
  }

  it('screen up swings are forehands and screen down swings are backhands', () => {
    const h = setupTennisPhone();
    h.registered.render({ phase: 'playing', players: ['p1', 'p2'], serverId: 'p2' });
    h.openDataChannel();

    h.windowObj.emit('deviceorientation', { alpha: 0, beta: 10, gamma: 5 }); // screen to the sky
    const fore = swing(h, { x: 70, y: 10, z: 5 }); // pushed to the left: the old rule said backhand
    expect(fore.side).toBe('forehand');
    expect(fore.faceUp).toBeGreaterThan(0.8);

    h.windowObj.emit('deviceorientation', { alpha: 0, beta: 170, gamma: 5 }); // screen to the ground
    const back = swing(h, { x: -70, y: 10, z: 5 }); // pushed to the right: the old rule said forehand
    expect(back.side).toBe('backhand');
    expect(back.faceUp).toBeLessThan(-0.8);
  });

  it('reads lob, slice and smash from the swing direction in Auto, and a chosen shot overrides it', () => {
    const h = setupTennisPhone();
    h.registered.render({ phase: 'playing', players: ['p1', 'p2'], serverId: 'p2' });
    h.openDataChannel();
    h.windowObj.emit('deviceorientation', { alpha: 0, beta: 0, gamma: 0 }); // flat: world up is the screen normal

    const lob = swing(h, { x: 16, y: 12, z: 60 }); // slow and brushed steeply upwards
    expect(lob.shotType).toBe('lob');
    expect(lob.lift).toBeGreaterThan(0.8);
    expect(lob.spin).toBeGreaterThan(0);

    const topspin = swing(h, { x: 120, y: 30, z: 70 }); // fast and upwards
    expect(topspin.shotType).toBe('topspin');

    const slice = swing(h, { x: 48, y: 16, z: -28 }); // chopped down
    expect(slice.shotType).toBe('slice');
    expect(slice.spin).toBeLessThan(0);

    const smash = swing(h, { x: 56, y: 28, z: -210 }); // hard and steeply down
    expect(smash.shotType).toBe('smash');
    expect(smash.speed).toBeGreaterThan(1.3);

    const flat = swing(h, { x: 60, y: 12, z: 2 }); // level
    expect(flat.shotType).toBe('flat');

    // Picking Topspin by hand wins over what the swing looked like, but the lift still travels.
    h.shotBtns.find(b => b.dataset.tnShot === 'topspin').trigger('click');
    const forced = swing(h, { x: 16, y: 12, z: 60 });
    expect(forced.shotType).toBe('topspin');
    expect(forced.lift).toBeGreaterThan(0.8);
  });

  it('replicates 1:1 swing speed and live racket pose in Tennis TV simulation', () => {
    expect(tennisTvJs).toContain("d.type === 'racket'");
    expect(tennisTvJs).toContain('liveRacket');
    // Swing duration scales inversely with 1:1 shot speed
    expect(tennisTvJs).toMatch(/swingDuration\s*=\s*Math\.max\(/);
    expect(tennisPhoneHtml).toContain('id="tnTossBtn"');
    expect(tennisPhoneHtml).not.toContain('tnSensorBtn');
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
