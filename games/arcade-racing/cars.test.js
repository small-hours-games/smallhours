import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'fs';

const window = {};
new Function('window', readFileSync(new URL('./client/lib/cars.js', import.meta.url), 'utf8'))(window);
const { LIST, find, size, draw, model, thumb, build, wheels, eachView, close } = window.SH_RACE_CARS;

describe('the cars', () => {
  it('are six, each with its own name, colour and engine recording', () => {
    expect(LIST.map(c => c.id)).toEqual(['comet', 'pickup', 'rally', 'muscle', 'racer', 'van']);
    for (const key of ['name', 'color']) expect(new Set(LIST.map(c => c[key])).size).toBe(6);
    expect(find('nothing').id).toBe('comet');
  });
  it('are all as big as the bumps in the race, and stand on their wheels', () => {
    for (const { id } of LIST) {
      const pts = draw(id).tris.flatMap(t => t.v), span = k => [Math.min(...pts.map(p => p[k])), Math.max(...pts.map(p => p[k]))];
      const [left, right] = span(0), [low, high] = span(1), [back, front] = span(2);
      expect(right - left, id).toBeGreaterThan(1.6); expect(right - left, id).toBeLessThan(2.05);
      expect(front - back, id).toBeGreaterThan(4); expect(front - back, id).toBeLessThan(4.35);
      expect(low, id).toBeGreaterThan(0.05); expect(high, id).toBeLessThan(2.4);
      expect(size(id).radius).toBeGreaterThan(0.3); expect(size(id).radius).toBeLessThan(0.45);
    }
  });
  it('stay cheap for the TV: the six together with their wheels under 9,000 triangles', () => {
    const each = LIST.map(c => draw(c.id).tris.length);
    expect(Math.max(...each)).toBeLessThan(1600);
    expect(each.reduce((a, b) => a + b)).toBeLessThan(9000 - 24 * 76);
  });
  it('have whole numbers for the mesh: unit normals, known corners, brake lights and pictures', () => {
    for (const { id, color } of LIST) {
      const m = model(id, color), n = m.position.length / 3;
      expect(m.position.every(Number.isFinite) && m.normal.every(Number.isFinite), id).toBe(true);
      for (let i = 0; i < n; i++) expect(Math.hypot(...m.normal.slice(i * 3, i * 3 + 3))).toBeCloseTo(1, 5);
      expect(Math.max(...m.index)).toBe(n - 1);
      expect(m.paint).toContain(color);
      expect(m.kind.filter((_, i) => i % 3 === 1), id).toContain(1);
      expect(draw(id).parts.filter(p => p.tile && p.faces.length).length, id).toBeGreaterThanOrEqual(4);
      expect(m.exhausts).toHaveLength(2);
      expect(model(id, color)).toBe(m);
    }
  });
  it('have a side view for the phone', () => {
    const all = LIST.map(c => thumb(c.id));
    expect(new Set(all).size).toBe(6);
    for (const svg of all) { expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 120 60"/); expect(svg).not.toMatch(/NaN|undefined| id=/); expect(svg.length).toBeLessThan(10000); }
  });
  it('have a simple twin for afar: about 400 triangles, the same size', () => {
    for (const { id } of LIST) {
      const near = draw(id).tris, far = draw(id, undefined, true).tris, m = model(id, 0x123456);
      expect(far.length, id).toBeGreaterThan(300); expect(far.length, id).toBeLessThan(500);
      for (const k of [0, 1, 2]) for (const f of [Math.min, Math.max]) {
        const end = tris => tris.reduce((a, t) => f(a, ...t.v.map(v => v[k])), f(9, -9) === 9 ? -9 : 9);
        expect(Math.abs(end(near) - end(far)), id).toBeLessThan(0.15);
      }
      expect(m.near).toBe(near.length * 3); expect(m.index.length).toBe((near.length + far.length) * 3);
    }
  });
});

describe('the cars in a scene', () => {
  let THREE;
  beforeAll(async () => {
    THREE = await import(new URL('../../public/vendor/three/three.module.min.js', import.meta.url));
    vi.stubGlobal('SH', { stage3d: { canvasTexture: T => new T.Texture() } });
  });
  afterAll(() => vi.unstubAllGlobals());

  it('are drawn simply for the player who is far away, and only for that one', () => {
    const bodies = LIST.map((c, i) => ({ x: 0, y: 0, z: i * 12, look: build(THREE, c.id, c.color, { index: i }) }));
    const camera = z => ({ camera: { position: new THREE.Vector3(0, 2, z) } });
    const count = () => bodies.map(b => b.look.body.geometry.drawRange.count / 3);
    eachView(camera(-6), bodies);
    const first = count();
    first.forEach((n, i) => (i < 3 ? expect(n).toBeGreaterThan(800) : expect(n).toBeLessThan(500)));
    eachView(camera(66), bodies);
    expect(count()[0]).toBeLessThan(500); expect(count()[5]).toBeGreaterThan(800);
    eachView(camera(-6), bodies);
    expect(count()).toEqual(first);
  });

  it('let go of the last wheels when the race is over', () => {
    const rack = wheels(THREE, 4), car = { index: 0, brake: 0, u: 20 }, rim = rack.geometry.attributes.rim;
    expect(rack.geometry.index.count / 3).toBe(76);
    build(THREE, 'van', 0xffffff, car).update(0.1, car);
    expect(rim.owner[0]).toBe(size('van'));
    close();
    rim.owner[0] = null;
    build(THREE, 'van', 0xffffff, car).update(0.1, car);
    expect(rim.owner[0]).toBe(null);
  });
});
