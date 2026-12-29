import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

// The models made with Sculta: the packed file, and that they fit where the old shapes were.
const lib = new URL('./client/lib/', import.meta.url), bytes = readFileSync(new URL('./client/models/racing.bin', import.meta.url));
const buffer = () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
const window = {}, run = url => new Function('window', readFileSync(url, 'utf8'))(window);
for (const f of [...readdirSync(lib).filter(n => /^[1-3]-/.test(n)).sort(), 'cars.js', 'road.js', '5-map-city.js']) run(new URL(f, lib));
for (const f of ['models.js', 'wheels.js']) run(new URL(`./client/tv-lib/${f}`, import.meta.url));
const M = window.SH_RACE_MODELS, cars = window.SH_RACE_CARS, models = M.read(buffer());
const span = (m, k) => { const all = m.corners.map(c => c.p[k]); return [Math.min(...all), Math.max(...all)]; };

describe('the models of Racing', () => {
  it('are all there, whole and small', () => {
    const scripts = readdirSync(new URL('../../scripts/models/', import.meta.url)).filter(f => /^[a-z].*\.sculta$/.test(f)).map(f => f.slice(0, -7)).sort();
    expect(Object.keys(models).sort()).toEqual(scripts);
    expect(bytes.length).toBeLessThan(300_000);
    for (const [name, m] of Object.entries(models)) {
      expect(m.faces.length / 3, name).toBeLessThan(name.endsWith('-far') ? 200 : name.startsWith('wheel') ? 800 : 1250);
      expect(Math.max(...m.faces), name).toBeLessThan(m.corners.length);
      for (const c of m.corners) { expect(Math.hypot(...c.n)).toBeCloseTo(1, 4); expect(c.p.every(Number.isFinite)).toBe(true); }
    }
  });

  it('are refused when the file is damaged; then the old shapes are drawn', () => {
    const broken = buffer();
    new Uint8Array(broken)[5000] ^= 1;
    expect(() => M.read(broken)).toThrow('damaged');
    expect(M.get('arch')).toBe(null);
  });

  it('are as big as what they replace', () => {
    for (const { id } of cars.LIST) {
      const { radius, width } = cars.size(id), m = models['wheel-' + id], [low, high] = span(m, 1);
      expect(high, id).toBeCloseTo(radius, 2); expect(-low, id).toBeCloseTo(radius, 2);
      expect(span(m, 0)[0], id).toBeCloseTo(-width / 2, 2); expect(span(m, 0)[1], id).toBeLessThan(width / 2 + 0.02);
    }
    const { createTrack, MAPS } = window.SH_RACE_TRACK, track = createTrack(MAPS.city), feet = track.samples[0].half + track.kerb + track.grass + 1.1;
    expect(span(models.arch, 0)[1]).toBeCloseTo(feet + 1.25, 1);       // a foot is 2.5 m wide
    // Under the arch only the board and the lights: nothing low between the feet.
    expect(models.arch.corners.filter(c => Math.abs(c.p[0]) < feet - 1.3).every(c => c.p[1] > 7.9)).toBe(true);
    for (const name of ['lighthouse', 'church']) expect(Math.abs(span(models[name + '-far'], 0)[1] - span(models[name], 0)[1]), name).toBeLessThan(1);
  });
});

describe('the detailed wheels', () => {
  let THREE;
  beforeAll(async () => { THREE = await import(new URL('../../public/vendor/three/three.module.min.js', import.meta.url)); });

  it('are drawn for the cars near a camera, in place of the simple ones', () => {
    M.use(models);
    const rack = cars.wheels(THREE, 12), { fine } = rack, shown = () => rack.children.map(m => m.visible), hidden = rack.material.uniforms.uFine.value;
    expect(rack.children).toHaveLength(3);
    ['comet', 'van', 'racer'].forEach((id, i) => fine.wear(i, id, [1, 1, 1], 0));
    const view = { h: 0, camera: { position: { x: 0, y: 2, z: 0 } } };
    fine.eachView(view, [{ x: 0, z: 6 }, { x: 2, z: 60 }, { x: 0, z: -8 }]);       // near, far, behind the camera
    expect(shown()).toEqual([true, false, false]); expect(hidden).toEqual([1, 0, 0]);
    fine.on = false; fine.eachView(view, [{ x: 0, z: 6 }, { x: 2, z: 60 }, { x: 0, z: -8 }]);
    expect(shown()).toEqual([false, false, false]); expect(hidden).toEqual([0, 0, 0]);
    // The rims look out on both sides, and every normal still has length 1 on a wheel of this size.
    const g = rack.children[0].geometry, { radius, width } = cars.size('comet'), part = g.attributes.part, x = [0, 0];
    for (let i = 0; i < part.count; i++) if (part.getY(i) === 5) x[part.getX(i) % 2] += g.attributes.position.getX(i);
    expect(x[0]).toBeGreaterThan(0); expect(x[1]).toBeLessThan(0);
    const n = g.attributes.normal;
    for (let i = 0; i < n.count; i += 97) expect(Math.hypot(n.getX(i) * width, n.getY(i) * radius, n.getZ(i) * radius)).toBeCloseTo(1, 3);
    // A uniform in both shaders must have the same precision, or the program does not link on a real graphics chip.
    const names = s => [...s.matchAll(/uniform \w+ (\w+)/g)].map(q => q[1]);
    for (const m of [rack.material, rack.children[0].material]) expect(names(m.fragmentShader).filter(q => names(m.vertexShader).includes(q))).toEqual([]);
    M.use(null);
    expect(cars.wheels(THREE, 12).fine).toBe(null);                    // no models: the simple wheels, as before
    cars.close();
  });
});
