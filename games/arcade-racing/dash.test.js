import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';

let D;
beforeAll(() => {
  const window = {};
  new Function('window', readFileSync(new URL('./client/lib/dash.js', import.meta.url), 'utf8'))(window);
  D = window.SH_RACE_DASH;
});
const CARS = [{ id: 'a', name: 'Ant' }, { id: 'b', name: 'Bee' }, { id: 'c', name: 'Cat' }];

describe('racing: choosing a car on the phone', () => {
  it('takes the car the TV gives until the player chooses', () => {
    const g = D.createGarage(CARS, null);
    expect(g.told('b', 0)).toBe(true);
    expect([g.car, g.note, g.wish]).toEqual(['b', '', null]);
    g.step(1, 1);
    expect([g.car, g.wish]).toEqual(['c', 'c']);
    g.step(1, 1);
    expect(g.car).toBe('a');
  });
  it('does not give in to an answer that is older than the choice', () => {
    const g = D.createGarage(CARS, 'c');
    expect(g.told('a', 10)).toBe(false);
    expect(g.told('a', 10.5)).toBe(false);
    expect(g.told('c', 11)).toBe(false);
    expect(g.car).toBe('c');
  });
  it('says so when the car is taken, and the arrows jump over it for a while', () => {
    const g = D.createGarage(CARS, 'a');
    g.step(1, 0);
    expect(g.told('a', 2)).toBe(true);
    expect([g.car, g.note, g.wish]).toEqual(['a', 'Bee is taken', 'b']);
    g.step(1, 3);
    expect(g.car).toBe('c');
    g.step(-1, 20);
    expect(g.car).toBe('b');
  });
  it('steps back from no car to the last one, ignores unknown cars, and copes with none', () => {
    const g = D.createGarage(CARS, 'gone');
    expect(g.car).toBe(null);
    expect(g.told('x', 0)).toBe(false);
    g.step(-1, 0);
    expect(g.car).toBe('c');
    expect(D.createGarage([], 'a').step(1, 0)).toBe(false);
  });
});

describe('racing: small pictures', () => {
  it('keeps a map inside its picture and lays a tall one on its side', () => {
    const { d } = D.mapPath([[0, 0], [10, 400], [100, 420], [90, 10]], 100, 60, 8);
    const [xs, ys] = [0, 1].map(j => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)(?=[CLZ])/g)].map(m => +m[j + 1]));
    expect(Math.min(...xs)).toBeCloseTo(8, 0);
    expect(Math.max(...xs)).toBeCloseTo(92, 0);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(8);
    expect(Math.max(...ys)).toBeLessThanOrEqual(52);
    expect(d).not.toContain('NaN');
  });
  it('offers maps with a name, but not the test track', () => {
    expect(D.mapList({ test: { name: 'Test', points: [] }, coast: { name: 'Coast', points: [] }, raw: { points: [] } })).toEqual([{ id: 'coast', name: 'Coast' }]);
    expect(D.mapPicture('random')).toContain('<svg');
  });
});
