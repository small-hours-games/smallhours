import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const window = {};
new Function('window', fs.readFileSync(new URL('./client/lib/dials.js', import.meta.url), 'utf8'))(window);
const { layout } = window.SH_RACE_DIALS;
const AREAS = { 1: [[0, 0, 1, 1]], 2: [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]], 3: [[0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5], [0, 0, 0.5, 0.5]], 4: [[0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5], [0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5]] };

describe('the map and the speed rings on the TV', () => {
  for (const [w, h] of [[1920, 1080], [1280, 720], [1024, 768]]) for (const n of [1, 2, 3, 4]) {
    it(`${n} player(s) at ${w}x${h}: every ring is inside its own picture and clear of the map`, () => {
      const { dials, map } = layout(w, h, n, AREAS[n]);
      expect(map.x).toBeGreaterThanOrEqual(0);
      expect(map.y).toBeGreaterThanOrEqual(0);
      expect(map.x + map.size).toBeLessThanOrEqual(w);
      expect(map.y + map.size).toBeLessThanOrEqual(h + 0.01);
      dials.forEach((d, i) => {
        const [l, b, aw, ah] = AREAS[n][i], r = 13.5 * d.u;
        expect(d.x - r).toBeGreaterThan(l * w);
        expect(d.x + r).toBeLessThan((l + aw) * w);
        expect(d.y - 4 * d.u).toBeGreaterThan(b * h);
        expect(d.y + r).toBeLessThan((b + ah) * h);
        const apart = d.x + r < map.x || d.x - r > map.x + map.size || d.y + r < map.y || d.y - 4 * d.u > map.y + map.size;
        expect(apart).toBe(true);
      });
    });
  }
});
