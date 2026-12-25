import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const window = {};
new Function('window', readFileSync(new URL('./client/lib/4-wheel.js', import.meta.url), 'utf8'))(window);
const { createWheel, pageTurn, pedal, curve, RANGES } = window.SH_RACE_WHEEL;
const RAD = Math.PI / 180;

/** Sensor angles of a phone whose screen leans back by `lean` and is turned clockwise by `turn` from sideways (right side up). */
function pose(turn, lean, side = 1) {
  const a = turn * RAD + (side > 0 ? 0 : Math.PI), flat = Math.cos(lean * RAD);
  const x = Math.cos(a) * flat, y = Math.sin(a) * flat, z = Math.sin(lean * RAD);
  return { beta: Math.asin(y) / RAD, gamma: Math.atan2(-x, z) / RAD };
}
/** angle(t) in degrees; gyro 1 as the standard says, -1 the other way round, 0 none. */
function hold(wheel, seconds, angle, { lean = 30, side = 1, gyro = 1, from = 0 } = {}) {
  for (let t = from; t < from + seconds; t += 1 / 60) {
    if (gyro) wheel.spin({ rotationRate: { alpha: -gyro * (angle(t) - angle(t - 1 / 60)) * 60 } }, t);
    wheel.orient(pose(angle(t), lean, side), t);
  }
}

describe('the phone as a wheel', () => {
  it('finds straight ahead by itself, with either side up', () => {
    for (const side of [1, -1]) {
      const w = createWheel();
      hold(w, 1.2, () => 6, { side });
      expect(w.ready).toBe(true);
      expect(w.side).toBe(side);
      expect(w.steer()).toBe(0);
    }
  });
  it('waits while the phone is upright or moving', () => {
    const w = createWheel();
    hold(w, 2, () => 85);
    expect(w.ready).toBe(false);
    hold(w, 2, t => Math.sin(t * 9) * 20, { from: 2 });
    expect(w.ready).toBe(false);
  });
  it('clockwise is right, further is more, and full lock comes at a quarter turn', () => {
    for (const side of [1, -1]) for (const gyro of [1, 0]) {
      const got = [-90, -35, 35, 65, 91].map(to => { const w = createWheel(); hold(w, 1, () => 0, { side, gyro }); hold(w, 1, t => to * Math.min(1, (t - 1) * 4), { side, gyro, from: 1 }); return w.steer(); });
      expect(got[3]).toBeLessThan(0.75);
      expect(got[0]).toBeCloseTo(-1, 1);
      expect(got[1]).toBeCloseTo(-got[2], 1);
      expect(got[2]).toBeGreaterThan(0.15);
      expect(got[3]).toBeGreaterThan(got[2] + 0.2);
      expect(got[4]).toBeCloseTo(1, 1);
    }
  });
  it('works for a phone held almost flat, and for one with its gyro the other way round', () => {
    const flat = createWheel();
    hold(flat, 1.2, () => 0, { lean: 62 });
    hold(flat, 0.5, t => (t - 1.2) * 60, { lean: 62, from: 1.2 });
    expect(flat.steer()).toBeGreaterThan(0.2);
    const odd = createWheel(), wave = t => Math.sin(t * 3) * 40;
    hold(odd, 1, () => 0, { gyro: -1 });
    hold(odd, 4, t => wave(t - 1), { gyro: -1, from: 1 });
    expect(odd.steer()).toBeCloseTo(curve(wave(4) * RAD), 0);
  });
  it('can be set to need less or more turning', () => {
    const at60 = RANGES.map(r => { const w = createWheel(); w.full = r * RAD; hold(w, 1, () => 0); hold(w, 1, t => 60 * Math.min(1, (t - 1) * 2), { from: 1 }); return w.steer(); });
    expect(at60[0]).toBeCloseTo(1, 1);
    expect(at60[1]).toBeLessThan(0.7);
    expect(at60[2]).toBeLessThan(at60[1] - 0.1);
  });
  it('stays at full lock when turned past upside down, and comes back', () => {
    for (const way of [1, -1]) {
      const w = createWheel(), angle = t => way * 215 * Math.sin(Math.min(1, (t - 1) / 3) * Math.PI);
      hold(w, 1, () => 0);
      for (let t = 1; t < 4.3; t += 0.1) {
        hold(w, 0.1, angle, { from: t });
        if (Math.abs(angle(t + 0.09)) > 95) expect(w.steer()).toBe(way);
      }
      expect(Math.abs(w.steer())).toBeLessThan(0.05);
    }
  });
  it('follows within a frame when the gyro is there', () => {
    const w = createWheel();
    hold(w, 1.2, () => 0);
    hold(w, 0.1, t => (t - 1.2) * 300, { from: 1.2 });
    expect(w.angle / RAD).toBeGreaterThan(22);
  });
  it('turns the page upright whatever the browser did', () => {
    expect(pageTurn(0, 1)).toBe(90);
    expect(pageTurn(0, -1)).toBe(-90);
    expect(pageTurn(90, 1)).toBe(0);
    expect(pageTurn(270, -1)).toBe(0);
    expect(Math.abs(pageTurn(270, 1))).toBe(180);
  });
  it('gives the whole range of a pedal without stretching the thumb', () => {
    expect(pedal(0.05)).toBe(0);
    expect(pedal(0.48)).toBeCloseTo(0.5, 1);
    expect(pedal(0.85)).toBe(1);
  });
});
