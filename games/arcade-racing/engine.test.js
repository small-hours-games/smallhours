import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';

const window = {};
new Function('window', readFileSync(new URL('./client/lib/engine.js', import.meta.url), 'utf8'))(window);
const { mix, createGearbox, IDLE } = window.SH_RACE_ENGINE;
const LOOPS = [35, 54, 73, 100].map((f, i) => ({ f, start: i, length: 0.5 }));
const folder = new URL('./client/sounds/', import.meta.url), list = new URL('engines.json', folder);

describe('the engine sound', () => {
  it('climbs without steps: the note, how loud each loop is and the whole', () => {
    let was = mix(LOOPS, 0);
    for (let rev = 0.002; rev <= 1; rev += 0.002) {
      const m = mix(LOOPS, rev);
      expect(m.note).toBeGreaterThan(was.note);
      expect(m.note / was.note).toBeLessThan(1.01);
      m.gains.forEach((g, i) => expect(Math.abs(g - was.gains[i])).toBeLessThan(0.03));
      expect(m.gains.reduce((a, g) => a + g * g, 0)).toBeCloseTo(1, 5);
      was = m;
    }
  });
  it('never plays a loop far from its own speed', () => {
    for (let rev = 0; rev <= 1; rev += 0.01) {
      const m = mix(LOOPS, rev);
      m.gains.forEach((g, i) => { if (g > 0.05) { expect(m.rates[i]).toBeGreaterThan(0.6); expect(m.rates[i]).toBeLessThan(1.6); } });
    }
  });
  it('changes gear on the way up, and the revs move but never jump', () => {
    const box = createGearbox(), dt = 1 / 60, gears = new Set();
    let was = box.rev, drops = 0, falling = false;
    for (let t = 0; t < 16; t += dt) {
      const rev = box.update({ u: 60 * (1 - Math.exp(-t / 5)), throttle: 1, boost: 0 }, dt);
      gears.add(box.gear);
      expect(Math.abs(rev - was)).toBeLessThan(0.07);
      if (rev < was && !falling) drops++;
      falling = rev < was; was = rev;
    }
    expect([...gears]).toEqual([1, 2, 3, 4, 5]);
    expect(drops).toBeGreaterThanOrEqual(4);
  });
  it('can be revved on the start line, and falls back to idle', () => {
    const box = createGearbox(), run = (throttle, s) => { for (let t = 0; t < s; t += 1 / 60) box.update({ u: 0, throttle, boost: 0 }, 1 / 60); return box.rev; };
    expect(run(0, 1)).toBeCloseTo(IDLE, 2);
    expect(run(1, 1)).toBeGreaterThan(0.85);
    expect(run(0, 3)).toBeLessThan(IDLE + 0.03);
  });
  it('takes the power off for a moment in every gear change up, and says so once', () => {
    const box = createGearbox(), dt = 1 / 60;
    let ups = 0, cuts = 0, off = false, frames = 0;
    for (let t = 0; t < 16; t += dt) {
      box.update({ u: 60 * (1 - Math.exp(-t / 5)), throttle: 1, boost: 0 }, dt);
      if (box.shifted) ups++;
      if (box.cut) frames++;
      if (box.cut && !off) cuts++;
      off = box.cut;
    }
    expect([ups, cuts]).toEqual([4, 4]);
    expect(frames / cuts * dt).toBeLessThan(0.12);
  });
  it('crackles once when the driver lifts off a hot engine, never when it was idling', () => {
    const box = createGearbox(), dt = 1 / 60, count = (u, throttle, s) => { let n = 0; for (let t = 0; t < s; t += dt) { box.update({ u, throttle, boost: 0 }, dt); if (box.pops) n++; } return n; };
    expect(count(44, 1, 2)).toBe(0);
    expect(count(43, 0, 2)).toBe(1);
    expect(count(5, 0.2, 2) + count(5, 0, 1)).toBe(0);
  });
  it.skipIf(!existsSync(list))('has a file for each recorded engine, with loops in rising order', () => {
    const engines = JSON.parse(readFileSync(list, 'utf8'));
    // Players sit last on a grid of six, and a car's engine is its place in the list: four players, four engines.
    expect(new Set([2, 3, 4, 5].map(i => i % engines.length)).size).toBe(4);
    for (const e of engines) {
      expect(existsSync(new URL(e.file, folder))).toBe(true);
      e.loops.forEach((l, i) => { expect(l.length).toBeGreaterThan(0.3); if (i) expect(l.f).toBeGreaterThan(e.loops[i - 1].f); });
    }
  });
});
