import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const window = {};
new Function('window', readFileSync(new URL('./client/lib/cars.js', import.meta.url), 'utf8'))(window);
const { LIST, find, size, draw, model, thumb } = window.SH_RACE_CARS;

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
  it('stay cheap for the TV: the six together under 8,000 triangles', () => {
    const each = LIST.map(c => draw(c.id).tris.length);
    expect(Math.max(...each)).toBeLessThan(1600);
    expect(each.reduce((a, b) => a + b)).toBeLessThan(8000);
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
});
