import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = name => readFileSync(new URL(`./client/lib/${name}`, import.meta.url), 'utf8');
const window = {};
new Function('window', read('sounds.js'))(window);
const { BAKE, bake } = window.SH_PONG_SOUNDS.kitchen();
const audio = read('audio.js');
const LOOPS = ['clap', 'hush', 'hall', 'rooftop', 'beach'];

describe('ping pong sounds', () => {
  it('has every sound that audio.js asks for', () => {
    const lists = [...audio.matchAll(/const (?:BALL|EVENT) = \[(.*?)\]/g)].map(m => m[1]).join(',') + [...audio.matchAll(/(?:play|loop|source)\('(\w+)'/g)].map(m => `'${m[1]}'`).join(',');
    const names = [...lists.matchAll(/'(\w+)'/g)].map(m => m[1]);
    expect(names.length).toBeGreaterThan(30);
    expect(names.filter(n => !BAKE[n])).toEqual([]);
  });

  it('makes sounds that are whole, not too loud, and start and end in silence', () => {
    for (const name of Object.keys(BAKE)) {
      const { data } = bake(name);
      let top = 0;
      for (const v of data) { if (!Number.isFinite(v)) throw new Error(`${name} is broken`); top = Math.max(top, Math.abs(v)); }
      expect(top, name).toBeGreaterThan(0.3);
      expect(top, name).toBeLessThanOrEqual(0.901);
      if (LOOPS.includes(name)) expect(Math.abs(data[0] - data[data.length - 1]), name).toBeLessThan(0.25);
      else expect(Math.abs(data[0]) + Math.abs(data[data.length - 1]), name).toBeLessThan(0.01);
    }
  }, 30000);

  it('can be sent to a worker as text', () => {
    const { bake: again } = new Function(`return (${window.SH_PONG_SOUNDS.kitchen})()`)();
    expect(again('table').data.length).toBeGreaterThan(1000);
  });
});
