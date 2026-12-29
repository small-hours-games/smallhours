import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

// The models made with Sculta: the packed file, and that they fit where the old shapes were.
const lib = new URL('./client/lib/', import.meta.url), bytes = readFileSync(new URL('./client/models/racing.bin', import.meta.url));
const buffer = () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
const window = {}, run = url => new Function('window', readFileSync(url, 'utf8'))(window);
for (const f of [...readdirSync(lib).filter(n => /^[1-3]-/.test(n)).sort(), 'cars.js', 'road.js', '5-map-city.js']) run(new URL(f, lib));
run(new URL('./client/tv-lib/models.js', import.meta.url));
const M = window.SH_RACE_MODELS, cars = window.SH_RACE_CARS, models = M.read(buffer());
const span = (m, k) => { const all = m.corners.map(c => c.p[k]); return [Math.min(...all), Math.max(...all)]; };

describe('the models of Racing', () => {
  it('are all there, whole and small', () => {
    const scripts = readdirSync(new URL('../../scripts/models/', import.meta.url)).filter(f => /^[a-z].*\.sculta$/.test(f)).map(f => f.slice(0, -7)).sort();
    expect(Object.keys(models).sort()).toEqual(scripts);
    expect(bytes.length).toBeLessThan(300_000);
    for (const [name, m] of Object.entries(models)) {
      expect(m.faces.length / 3, name).toBeLessThan(name.endsWith('-far') ? 200 : name.startsWith('car') ? 3200 : 1250);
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
    const { createTrack, MAPS } = window.SH_RACE_TRACK, track = createTrack(MAPS.city), feet = track.samples[0].half + track.kerb + track.grass + 1.1;
    expect(span(models.arch, 0)[1]).toBeCloseTo(feet + 1.25, 1);       // a foot is 2.5 m wide
    // Under the arch only the board and the lights: nothing low between the feet.
    expect(models.arch.corners.filter(c => Math.abs(c.p[0]) < feet - 1.3).every(c => c.p[1] > 7.9)).toBe(true);
    for (const name of ['lighthouse', 'church']) expect(Math.abs(span(models[name + '-far'], 0)[1] - span(models[name], 0)[1]), name).toBeLessThan(1);
  });
});


describe('a car made with Sculta', () => {
  const made = cars.LIST.map(c => c.id).filter(id => models['car-' + id]);

  it('is as big as the one it replaces, and stays above the road', () => {
    expect(made.length).toBeGreaterThan(0);
    for (const id of made) {
      const old = cars.draw(id).tris.flatMap(t => t.v), m = models['car-' + id];
      for (const k of [0, 1, 2]) {
        expect(Math.abs(span(m, k)[0] - Math.min(...old.map(v => v[k]))), `${id} ${k}`).toBeLessThan(0.12);
        expect(Math.abs(span(m, k)[1] - Math.max(...old.map(v => v[k]))), `${id} ${k}`).toBeLessThan(0.12);
      }
      expect(span(m, 1)[0], id).toBeGreaterThan(0.09);
    }
  });

  it('is drawn close by, the old one further away, and the old one when there is no file', () => {
    M.use(models);
    for (const id of made) {
      const m = cars.model(id, 0x112233), [fine, near, far] = m.levels;
      expect(m.levels).toHaveLength(3); expect(fine.from).toBe(0); expect(near.from).toBe(fine.size); expect(far.from + far.size).toBe(m.index.length);
      expect(fine.panes, id).toBeGreaterThan(0);                       // somebody sits behind the glass
      expect(m.paint).toContain(0x112233);                             // the player's colour
      expect(m.kind.filter((_, i) => i % 3 === 1).some(v => v === 1)).toBe(true);    // brake lights
      const look = { levels: m.levels, driver: false, open: { value: 0 }, windows: { visible: false }, body: { geometry: { setDrawRange(...a) { this.at = a; } } } };
      const from = (z, area) => { cars.eachView({ camera: { position: { x: 0, y: 0, z: 0 } }, area }, [{ x: 0, y: 0, z, look }]); return look.body.geometry.at[0]; };
      expect([from(6), from(20), from(60), from(10), from(10, [0, 0, 0.5, 0.5])]).toEqual([fine.from, near.from, far.from, fine.from, near.from]);
    }
    M.use(null);
    expect(cars.model(made[0], 0x445566).levels).toHaveLength(2);
  });
});
