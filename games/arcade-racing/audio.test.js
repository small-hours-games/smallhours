import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const window = {};
new Function('window', readFileSync(new URL('./client/lib/audio.js', import.meta.url), 'utf8'))(window);
const { BAKE, MAPS, RATE } = window.SH_RACE_AUDIO;
const LOOPS = ['squealA', 'squealB', 'squealC', 'grass', 'gravel', 'snow', 'ice', 'kerb', 'scrape', 'ufo', 'waves', 'city', 'wind', 'music0', 'music1'];
const made = Object.fromEntries(Object.keys(BAKE).map(name => [name, BAKE[name]()]));
const peak = d => d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const step = d => { let m = 0; for (let i = 1; i < d.length; i++) m = Math.max(m, Math.abs(d[i] - d[i - 1])); return m; };

describe('the sounds made in code', () => {
  it('are all real numbers, heard, and never too loud', () => {
    for (const [name, d] of Object.entries(made)) {
      expect(d.every(Number.isFinite), name).toBe(true);
      expect(peak(d), name).toBeLessThanOrEqual(1);
      expect(peak(d), name).toBeGreaterThan(0.15);
    }
  });
  it('end in silence when they play once', () => {
    for (const [name, d] of Object.entries(made)) if (!LOOPS.includes(name) && name !== 'noise') { expect(Math.abs(d[0]), name).toBeLessThan(0.001); expect(Math.abs(d[d.length - 1]), name).toBeLessThan(0.001); }
  });
  it('go round without a click', () => {
    for (const name of LOOPS) { const d = made[name]; expect(Math.abs(d[0] - d[d.length - 1]), name).toBeLessThanOrEqual(step(d) * 1.05); }
  });
  it('are short: a boost lasts as long as the push, the music is eight bars', () => {
    [0.9, 1.6, 2.4].forEach((s, i) => expect(made['boost' + (i + 1)].length / RATE).toBeCloseTo(s + 0.25, 2));
    expect(made.music0.length).toBe(made.music1.length);
    expect(made.music0.length / RATE).toBeCloseTo(20, 2);
  });
  it('are there for every map', () => {
    for (const id of ['test', 'coast', 'city', 'snow']) for (const name of [MAPS[id].off, MAPS[id].bed, ...MAPS[id].now.map(n => n[0]), ...(MAPS[id].more || [])]) if (name) expect(BAKE[name], name).toBeTypeOf('function');
  });
});
