import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readdirSync, readFileSync } from 'fs';

const window = {};
const lib = new URL('./client/lib/', import.meta.url);
for (const f of ['2-track.js', 'kit.js', 'road.js', ...readdirSync(lib).filter(n => /^5-map-.*\.js$/.test(n))]) new Function('window', readFileSync(new URL(f, lib), 'utf8'))(window);
const { createTrack, MAPS } = window.SH_RACE_TRACK;
const { edges, plan, build, prepare } = window.SH_RACE_ROAD;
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

describe('building the road', () => {
  let THREE, painted;
  const ctx = (id, more) => ({ THREE, scene: new THREE.Scene(), track: createTrack(MAPS[id]), style: window.SH_RACE_SCENES[id]?.road, race: { cars: [1, 2, 3, 4, 5, 6] }, ...more });
  const tiles = scene => scene.children[0].material.map;
  beforeAll(async () => {
    THREE = await import(new URL('../../public/vendor/three/three.module.min.js', import.meta.url));
    // A canvas that takes everything and shows an even grey
    const nothing = new Proxy({}, { get: (t, k) => t[k] ?? (k === 'getImageData' ? (x, y, w, h) => (painted++, { data: new Uint8ClampedArray(w * h * 4).fill(128) }) : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => nothing }) });
    vi.stubGlobal('SH', { stage3d: { LOGO: '', image: () => new Promise(() => {}), drawFanStrip() {}, seeded: seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647 } });
  });
  afterAll(() => vi.unstubAllGlobals());

  it('happens in many small steps, and build() uses them', () => {
    const c = ctx('test', { renderer: { initTexture: vi.fn() } });
    painted = 0;
    let steps = 0;
    for (const _ of prepare(c)) steps++;
    expect(steps).toBeGreaterThan(15);
    expect(painted).toBe(4);
    expect(c.renderer.initTexture).toHaveBeenCalledTimes(1);
    expect(c.scene.children).toHaveLength(0);
    build(c);
    expect(painted).toBe(4);
    expect(c.scene.children.length).toBeGreaterThan(5);
  });

  it('gives the same road without prepare, after half of it, and a new one the second time', () => {
    const shape = c => { build(c); return c.scene.children.map(m => [m.geometry.index.count, m.geometry.attributes.position.count]); };
    const whole = ctx('test'), half = ctx('test'), steps = prepare(half), all = shape(whole);
    for (let i = 0; i < 9; i++) steps.next();
    expect(shape(half)).toEqual(all);
    const again = { ...whole, scene: new THREE.Scene() };
    expect(shape(again)).toEqual(all);
    expect(tiles(again.scene)).not.toBe(tiles(whole.scene));
  });

  it('paints ice only for a map that has some', () => {
    for (const [id, layers] of [['snow', 5], ['coast', 4], ['city', 4]]) { const c = ctx(id); build(c); expect(tiles(c.scene).image.depth, id).toBe(layers); }
  });
});
