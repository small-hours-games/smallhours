import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./client/lib/freeze-motion.js', import.meta.url), 'utf8');
function meter(opts) {
  const ctx = {};
  runInNewContext(source, ctx);
  return ctx.FreezeMotion.createMeter(opts);
}
// Feed `ms` of 60 Hz samples of magnitude `amp` (alternating sign), checking moved() every 100 ms.
function feed(m, t0, ms, amp) {
  let fired = 0;
  for (let t = t0; t < t0 + ms; t += 16) {
    const s = (Math.floor(t / 16) % 2 ? 1 : -1) * amp;
    m.push(s, s * 0.5, 0, t);
    if (Math.floor(t / 100) !== Math.floor((t + 16) / 100) && m.moved(t)) fired += 1;
  }
  return fired;
}

describe('freeze motion meter', () => {
  it('reads a still hand as frozen and a shake as moved, once', () => {
    const m = meter();
    m.startFreeze(0);
    expect(feed(m, 0, 2000, 0.15)).toBe(0);
    expect(feed(m, 2000, 1000, 3)).toBe(1);
    expect(feed(m, 3000, 1000, 3)).toBe(0);
  });

  it('gives the grace time to stop after FREEZE! appears', () => {
    const m = meter();
    m.startFreeze(0);
    expect(feed(m, 0, 600, 4)).toBe(0);
    expect(feed(m, 600, 600, 4)).toBe(1);
  });

  it('ignores one bump shorter than the sustain window', () => {
    const m = meter();
    m.startFreeze(0);
    feed(m, 0, 1000, 0.1);
    m.push(8, 0, 0, 1000);
    expect(m.moved(1010)).toBe(false);
    expect(feed(m, 1016, 1000, 0.1)).toBe(0);
    // ...but a real move afterwards still counts
    expect(feed(m, 2016, 600, 3)).toBe(1);
  });

  it('turns shaking into dance energy between 0 and 1', () => {
    const m = meter();
    feed(m, 0, 1500, 0.1);
    const calm = m.energy();
    feed(m, 1500, 2000, 6);
    expect(calm).toBeLessThan(0.05);
    expect(m.energy()).toBeGreaterThan(0.8);
    expect(m.energy()).toBeLessThanOrEqual(1);
  });

  it('counts a touch during a freeze as moving, after the grace', () => {
    const m = meter();
    m.startFreeze(0);
    expect(m.touched(300)).toBe(false);
    expect(m.touched(900)).toBe(true);
    expect(m.touched(1000)).toBe(false);
    m.stopFreeze();
    expect(m.touched(2000)).toBe(false);
  });
});
