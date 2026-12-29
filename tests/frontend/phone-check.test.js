import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const SH = {};
new Function('SH', readFileSync(new URL('../../games/dev-sensor-lab/client/lib/controls.js', import.meta.url), 'utf8'))(SH);
const C = SH.controlTests;
const until = (ms, skip = () => false) => Array.from({ length: Math.floor(ms / 16) }, (_, i) => ['o', i * 16, 0, 0, 0]).filter(r => !skip(r[1]));

describe('the Phone Check', () => {
  it('sees readings that stopped: a real phone stopped at 25.7 s and was called good', () => {
    expect(C.cutShort(until(39000), 39000)).toBe(false);
    expect(C.cutShort(until(39000, t => t > 9000 && t < 9620), 39000)).toBe(false);   // a short hiccup, also seen
    expect(C.cutShort(until(25700), 39000)).toBe(true);
    expect(C.cutShort(until(39000, t => t > 9000 && t < 12000), 39000)).toBe(true);
  });

  it('says so instead of a verdict', () => {
    expect(C.sum('phone', { verdict: 'stopped', angles: 59, gyro: true, share: 1.01, behind: 8 })).toMatch(/^The readings stopped halfway/);
  });
});
