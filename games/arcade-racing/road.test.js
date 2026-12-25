import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';

const window = {};
const lib = new URL('./client/lib/', import.meta.url);
for (const f of ['2-track.js', 'kit.js', 'road.js', ...readdirSync(lib).filter(n => /^5-map-.*\.js$/.test(n))]) new Function('window', readFileSync(new URL(f, lib), 'utf8'))(window);
const { createTrack, MAPS } = window.SH_RACE_TRACK;
const { edges, plan } = window.SH_RACE_ROAD;
const maps = Object.keys(MAPS).map(id => [id, createTrack(MAPS[id]), window.SH_RACE_SCENES[id]?.road]);

/** How deep a point lies on the tarmac of some other part of the lap at about the same height. */
function onOtherRoad(track, x, y, z, from) {
  let deep = 0;
  track.samples.forEach((p, i) => {
    const apart = Math.abs(i - from);
    if (Math.min(apart, track.count - apart) * track.gap < 40 || Math.abs(p.y - y) > 3) return;
    deep = Math.max(deep, p.half - Math.hypot(x - p.x, z - p.z));
  });
  return deep;
}

describe('the road in the picture', () => {
  it.each(maps)('%s: the ground never lies on another part of the lap', (id, track, style) => {
    const E = edges(track, style);
    for (const list of [E.left, E.right]) list.forEach((e, i) => {
      if (i % 5) return;
      const p = track.samples[i];
      expect(Number.isFinite(e.off) && Number.isFinite(e.y)).toBe(true);
      if (!e.deck) expect(onOtherRoad(track, p.x + p.tz * e.off, e.y, p.z - p.tx * e.off, i)).toBeLessThan(0.5);
    });
    expect(edges(track, style)).toBe(E);
  });

  it.each(maps)('%s: boards stand behind the barrier and off every road', (id, track, style) => {
    for (const b of plan(track, style).boards) {
      const p = track.samples[b.i];
      expect(Math.abs(b.off)).toBeGreaterThan(p.half + track.kerb + track.grass);
      expect(onOtherRoad(track, p.x + p.tz * b.off, p.y, p.z - p.tx * b.off, b.i)).toBe(0);
    }
  });

  it('warns on the outside of sharp bends', () => {
    const track = createTrack(MAPS.test), { bends } = plan(track);
    expect(bends.length).toBeGreaterThan(1);
    for (const b of bends) expect(Math.sign(track.samples[b.peak].bend)).toBe(-b.side);
    expect(Math.max(...bends.map(b => b.tier))).toBe(3);
  });
});
