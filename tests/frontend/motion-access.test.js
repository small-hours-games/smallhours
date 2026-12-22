import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const js = readFileSync(new URL('../../public/js/motion-access.js', import.meta.url), 'utf8');

/** `answer()` is what requestPermission does; leave it out for a browser without that function. */
function setup(answer) {
  const targets = { window: {}, document: {} };
  const target = name => ({
    addEventListener(type, fn) { (targets[name][type] ||= new Set()).add(fn); },
    removeEventListener(type, fn) { targets[name][type]?.delete(fn); },
  });
  const fire = (name, type, ev = {}) => [...(targets[name][type] || [])].forEach(fn => fn(ev));
  const requestPermission = answer && vi.fn(answer);
  const Kind = answer ? { requestPermission } : function Kind() {};
  const SH = {};
  runInNewContext(js, { SH, window: target('window'), document: target('document'), DeviceMotionEvent: Kind, DeviceOrientationEvent: Kind, Promise, setTimeout, clearTimeout });
  const states = [];
  const onReady = vi.fn();
  const make = () => SH.motionAccess({ onReady, onState: s => states.push(s) });
  return {
    motion: make(), make, states, onReady, requestPermission,
    touch: async () => { fire('document', 'touchend'); await vi.advanceTimersByTimeAsync(0); },
    data: () => fire('window', 'deviceorientation', { beta: 10, gamma: 2 }),
    emptyData: () => fire('window', 'devicemotion', { acceleration: { x: null }, accelerationIncludingGravity: { x: null } }),
    listeners: () => Object.values(targets).flatMap(t => Object.values(t)).reduce((n, set) => n + set.size, 0),
  };
}

describe('SH.motionAccess', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('starts at once, and once, in a browser that never asks', () => {
    const h = setup();
    h.motion.start();
    h.motion.start();
    expect(h.onReady).toHaveBeenCalledTimes(1);
    expect(h.states).toEqual(['on']);
  });

  it('starts on sensor data when Chrome only answers "prompt", without a hint', async () => {
    const h = setup(async () => 'prompt');
    h.motion.start();
    await vi.advanceTimersByTimeAsync(100);
    h.emptyData();
    expect(h.onReady).not.toHaveBeenCalled();
    h.data();
    await vi.advanceTimersByTimeAsync(2000);
    expect(h.onReady).toHaveBeenCalledTimes(1);
    expect(h.states).toEqual(['on']);
    expect(h.listeners()).toBe(0);
  });

  it('asks on the first touch on an iPhone, and not again in the next game', async () => {
    let touched = false;
    const h = setup(async () => { if (!touched) throw new Error('NotAllowedError'); return 'granted'; });
    h.motion.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.states).toEqual(['touch']);
    touched = true;
    await h.touch();
    expect(h.states).toEqual(['touch', 'on']);
    expect(h.listeners()).toBe(0);

    const asked = h.requestPermission.mock.calls.length;
    h.make().start();
    expect(h.onReady).toHaveBeenCalledTimes(2);
    expect(h.requestPermission).toHaveBeenCalledTimes(asked);
  });

  it('stops asking after a no, and after three touches without an answer', async () => {
    const no = setup(async () => 'denied');
    no.motion.start();
    await vi.advanceTimersByTimeAsync(1000);
    await no.touch();
    expect(no.states).toEqual(['denied']);
    expect(no.requestPermission).toHaveBeenCalledTimes(2);

    const dismissed = setup(async () => 'prompt');
    dismissed.motion.start();
    await vi.advanceTimersByTimeAsync(0);
    for (let i = 0; i < 6; i++) await dismissed.touch();
    expect(dismissed.requestPermission).toHaveBeenCalledTimes(2 + 3 * 2);
  });

  it('leaves nothing behind when the game ends', async () => {
    const h = setup(async () => 'prompt');
    h.motion.start();
    await vi.advanceTimersByTimeAsync(0);
    h.motion.stop();
    await vi.advanceTimersByTimeAsync(2000);
    expect(h.states).toEqual([]);
    expect(h.listeners()).toBe(0);
  });
});
