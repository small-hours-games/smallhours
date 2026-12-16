import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./client/lib/radar-dsp.js', import.meta.url), 'utf8');
function load() {
  const context = {};
  runInNewContext(source, context);
  return context.RadarDsp;
}

// Deterministic noise so the tests never flake.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32 - 0.5;
  };
}

// Feed one link at `rateHz` for `sec` seconds starting at `t0`, ticking the room every 0.4 s.
function run(dsp, radar, id, rateHz, t0, sec, valueAt) {
  const ticks = [];
  let nextTick = t0;
  const n = Math.round(sec * rateHz);
  for (let i = 0; i < n; i++) {
    const t = t0 + i / rateHz;
    radar.push(id, valueAt(t), t);
    while (nextTick <= t) {
      ticks.push(radar.tick(nextTick));
      nextTick += dsp.TICK_S;
    }
  }
  return ticks;
}

describe('radar DSP (RavenScope port)', () => {
  it('converts RTT to pseudo-dB like RavenScope ping mode', () => {
    const dsp = load();
    expect(dsp.rttToPseudoDb(0)).toBe(-50);
    expect(dsp.rttToPseudoDb(4)).toBe(-51);
    expect(dsp.rttToPseudoDb(1000)).toBe(-100);
  });

  it('Hampel replaces a lone spike with the local median', () => {
    const dsp = load();
    const h = dsp.createHampel(7, 3);
    for (const v of [-50, -51, -50, -51, -50]) h.push(v);
    expect(h.push(-80)).toBeCloseTo(-50.5, 5);
    expect(h.push(-50)).toBe(-50);
  });

  it('sets windows in seconds from the link rate, not in samples', () => {
    const dsp = load();
    const slow = dsp.createLink('a', { rateHz: 2.5 });
    const fast = dsp.createLink('b', { rateHz: 30 });
    expect(slow.windows.motion).toBe(16);
    expect(slow.windows.hampel).toBe(7);
    expect(fast.windows.motion).toBe(192);
    // Same 20 s baseline time constant at both rates
    expect(-1 / Math.log(1 - slow.windows.alpha) / 2.5).toBeCloseTo(20, 5);
    expect(-1 / Math.log(1 - fast.windows.alpha) / 30).toBeCloseTo(20, 5);
  });

  it('stays quiet on calibrated noise and wakes on a burst, with one debounced anomaly', () => {
    const dsp = load();
    const radar = dsp.createRadar({ calibrateSec: 30 });
    radar.addLink('rssi', { rateHz: 2.5 });
    const noise = rng(1);
    const quiet = t => -55 + Math.round(noise() * 1.2);
    const calm = run(dsp, radar, 'rssi', 2.5, 0, 90, quiet);
    const after = calm.filter(x => !x.calibrating);
    expect(after.every(x => x.state === 'EMPTY' || x.state === 'STILL')).toBe(true);
    expect(after.some(x => x.anomaly)).toBe(false);

    const motion = run(dsp, radar, 'rssi', 2.5, 90, 20, t => -55 + 6 * Math.sin(t * 5) + noise() * 2);
    expect(motion.some(x => x.state === 'MOTION' || x.state === 'ACTIVE')).toBe(true);
    expect(motion.filter(x => x.anomaly).length).toBe(1);
  });

  it('works the same on a 30 Hz RTT link', () => {
    const dsp = load();
    const radar = dsp.createRadar({ calibrateSec: 30 });
    radar.addLink('rtt:p1', { rateHz: 30 });
    const noise = rng(7);
    const quiet = run(dsp, radar, 'rtt:p1', 30, 0, 60, () => dsp.rttToPseudoDb(4 + noise() * 2));
    expect(quiet.filter(x => !x.calibrating).every(x => x.state !== 'MOTION' && x.state !== 'ACTIVE')).toBe(true);
    const busy = run(dsp, radar, 'rtt:p1', 30, 60, 10, t => dsp.rttToPseudoDb(4 + 30 * Math.abs(Math.sin(t * 3)) + noise() * 4));
    expect(busy.some(x => x.state === 'MOTION' || x.state === 'ACTIVE')).toBe(true);
  });

  it('needs three ticks to change state and steps down only past the hysteresis band', () => {
    const dsp = load();
    const room = dsp.createRoomState();
    expect(room.update(0.3, 0).state).toBe('EMPTY');
    expect(room.update(0.3, 0.4).state).toBe('EMPTY');
    const r = room.update(0.3, 0.8);
    expect(r.state).toBe('MOTION');
    expect(r.transition).toBe('EMPTY->MOTION');
    // 0.25 is below motionEnter (0.28) but inside the hysteresis band: stay MOTION
    for (let i = 0; i < 5; i++) expect(room.update(0.25, 1.2 + i * 0.4).state).toBe('MOTION');
    // 0.15 is clearly below: step down to STILL after the debounce
    room.update(0.15, 4); room.update(0.15, 4.4);
    expect(room.update(0.15, 4.8).state).toBe('STILL');
  });

  it('holds STILL for 6 s of quiet before declaring EMPTY', () => {
    const dsp = load();
    const room = dsp.createRoomState();
    for (let i = 0; i < 3; i++) room.update(0.2, i * 0.4);
    expect(room.state).toBe('STILL');
    let t = 1.2;
    while (t < 6.5) { expect(room.update(0, t).state).toBe('STILL'); t += 0.4; }
    for (let i = 0; i < 4; i++) { room.update(0, t); t += 0.4; }
    expect(room.state).toBe('EMPTY');
  });

  it('fuses toward the strongest reliable link', () => {
    const dsp = load();
    const f = dsp.fuse([
      { samples: 20, reliable: true, energy: 0.1 },
      { samples: 20, reliable: true, energy: 0.7 },
      { samples: 20, reliable: false, energy: 0.9 },
      { samples: 2, reliable: true, energy: 1 },
    ]);
    expect(f.energy).toBe(0.7);
    expect(f.reliable).toBe(3);
  });
});
