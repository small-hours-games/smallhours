import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

// The models made with Sculta: the packed file, and that they fit where the old shapes were.
const lib = new URL('./client/lib/', import.meta.url), packed = readFileSync(new URL('./client/models/racing.bin', import.meta.url)), bytes = gunzipSync(packed);
const buffer = () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
const window = {}, run = url => new Function('window', readFileSync(url, 'utf8'))(window);
for (const f of [...readdirSync(lib).filter(n => /^[1-3]-/.test(n)).sort(), 'cars.js', 'road.js', '5-map-city.js', '5-map-coast.js', '5-map-snow.js']) run(new URL(f, lib));
run(new URL('./client/tv-lib/models.js', import.meta.url));
const M = window.SH_RACE_MODELS, cars = window.SH_RACE_CARS, models = M.read(buffer());
const span = (m, k) => { const all = m.corners.map(c => c.p[k]); return [Math.min(...all), Math.max(...all)]; };

describe('the models of Racing', () => {
  it('are all there, whole and small', () => {
    const scripts = readdirSync(new URL('../../scripts/models/', import.meta.url)).filter(f => /^[a-z].*\.sculta$/.test(f)).map(f => f.slice(0, -7)).sort();
    expect(Object.keys(models).sort()).toEqual(scripts);
    expect(packed.length).toBeLessThan(300_000);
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
    const { createTrack, MAPS } = window.SH_RACE_TRACK;
    for (const [map, name, foot, low] of [['city', 'arch', 1.25, 7.9], ['coast', 'arch-coast', 1.6, 4.5], ['snow', 'arch-snow', 2.2, 7]]) {      // half a foot; the sun hangs behind the board
      const track = createTrack(MAPS[map]), feet = track.samples[0].half + track.kerb + track.grass + 1.1;
      expect(window.SH_RACE_SCENES[map].road.arch).toBe(name);
      expect(Math.abs(span(models[name], 0)[1] - feet - foot), name).toBeLessThan(0.15);
      // Under the arch only the board and the lights: nothing low between the feet.
      expect(models[name].corners.filter(c => Math.abs(c.p[0]) < feet - foot - 0.05).every(c => c.p[1] > low), name).toBe(true);
      // The start lights hang at 3 to 6 m, 0.4 m towards the drivers (-z): nothing in front of them.
      expect(models[name].corners.filter(c => Math.abs(c.p[0]) < 4 && c.p[1] < 6).every(c => c.p[2] > 0), name).toBe(true);
    }
    for (const name of ['lighthouse', 'church', 'stand', 'beachbar']) expect(Math.abs(span(models[name + '-far'], 0)[1] - span(models[name], 0)[1]), name).toBeLessThan(1);
  });
});


describe('Sunny Coast and its models', () => {
  const text = readFileSync(new URL('5-map-coast.js', lib), 'utf8');

  it('asks only for models that are in the file', () => {
    const asked = [...text.matchAll(/'((?:villa|chapel|beachbar|stand|ferris|flamingo|yacht|lighthouse|arch)-?[a-z]*(?:-far)?)'/g)].map(m => m[1]).filter(n => !n.endsWith('-') && n !== 'ferris');
    expect(asked.length).toBeGreaterThan(10);
    for (const name of [...asked, 'villa-a', 'villa-b', 'villa-c']) expect(models, name).toHaveProperty([name]);
  });

  it('has walls, roofs and boats that take another colour', () => {
    const has = (name, kind) => models[name].corners.some(c => M.KINDS[c.kind] === kind);
    for (const v of ['villa-a', 'villa-b', 'villa-c', 'villa-far']) { expect(has(v, 'wall'), v).toBe(true); expect(has(v, 'roof'), v).toBe(true); }
    for (const b of ['yacht', 'ferris-gondola']) expect(has(b, 'body'), b).toBe(true);
  });

  it('keeps the grandstands behind the barrier: 7 m back, and the roof reaches 3.6 m forward', () => {
    expect(span(models.stand, 0)[1]).toBeLessThan(4);
    expect(span(models['stand-far'], 0)[1]).toBeLessThan(4);
  });
});

describe('Midnight City and its models', () => {
  it('has a model, and a simple one for afar, for every place it keeps', () => {
    for (const [, , name, w, d] of window.SH_RACE_CITY.SHOWS) {
      expect(models).toHaveProperty([name]); expect(models).toHaveProperty([name + '-far']);
      expect(span(models[name], 2)[1] - span(models[name], 2)[0], name).toBeLessThan(w + 1);
      expect(span(models[name], 0)[0], name).toBeGreaterThan(-d / 2 - 1.1);
    }
    for (const n of ['noodles', 'cocoa', 'owl', 'arcade', 'diner']) expect(models).toHaveProperty(['roof-' + n]);
    for (const n of ['tower', 'foodtruck']) expect(models).toHaveProperty([n]);
  });
});

describe('Snowy Peak and its models', () => {
  it('has every model it asks for, and walls and scarves that take another colour', () => {
    const text = readFileSync(new URL('./client/lib/5-map-snow.js', import.meta.url), 'utf8'), has = (name, kind) => models[name].corners.some(c => M.KINDS[c.kind] === kind);
    const asked = [...text.matchAll(/(?:model|get)\((?:\w+\.far \? '([a-z-]+)' : )?'([a-z-]+)'[,)]/g)].flatMap(m => [m[1], m[2]]).filter(Boolean).filter(n => !n.endsWith('-'));
    expect(asked.length).toBeGreaterThan(10);
    for (const n of [...asked, 'chalet-a', 'chalet-b', 'chalet-c']) expect(models, n).toHaveProperty([n]);
    for (const n of ['chalet-a', 'chalet-b', 'chalet-c']) expect(has(n, 'wall'), n).toBe(true);
    for (const n of ['penguin', 'stall', 'groomer', 'balloon', 'gondola']) expect(has(n, 'body'), n).toBe(true);
  });
});

describe('a car made with Sculta', () => {
  const made = cars.LIST.map(c => c.id).filter(id => models['car-' + id]);

  it('is as big as the one it replaces, and stays above the road', () => {
    expect(made).toHaveLength(6);
    M.use(models);
    for (const id of made) {
      const old = cars.draw(id).tris.flatMap(t => t.v), m = models['car-' + id], whole = cars.model(id, 0x112233), size = whole.index.slice(0, whole.levels[0].size).map(i => whole.position.slice(i * 3, i * 3 + 3));
      for (const k of [0, 1, 2]) {
        expect(Math.abs(Math.min(...size.map(p => p[k])) - Math.min(...old.map(v => v[k]))), `${id} ${k}`).toBeLessThan(0.12);
        expect(Math.abs(Math.max(...size.map(p => p[k])) - Math.max(...old.map(v => v[k]))), `${id} ${k}`).toBeLessThan(0.12);
      }
      expect(span(m, 1)[0], id).toBeGreaterThan(0.09);
    }
    M.use(null);
  });

  it('is drawn for the nearest car only: at the start all six stand together', () => {
    M.use(models);
    const bodies = made.map((id, i) => { const l = { levels: cars.model(id, 0x112233).levels, driver: false, open: { value: 0 }, windows: { visible: false }, body: { geometry: { setDrawRange(...a) { this.at = a; } } } }; return { x: i % 2, y: 0, z: 5 + i, look: l }; });
    cars.eachView({ camera: { position: { x: 0, y: 0, z: 0 } } }, bodies);
    expect(bodies.map(b => b.look.body.geometry.at[0] === 0)).toEqual([true, false, false, false, false, false]);
    M.use(null);
  });

  it('stays on the car of the player whose picture it is, whoever drives past the camera', () => {
    M.use(models);
    const bodies = made.map((id, i) => { const l = { levels: cars.model(id, 0x112233).levels, driver: false, open: { value: 0 }, windows: { visible: false }, body: { geometry: { setDrawRange(...a) { this.at = a; } } } }; return { x: 0, y: 0, z: 3 + i, look: l }; });
    for (const area of [undefined, [0, 0, 0.5, 0.5]]) for (const z of [6, 8.5, 13]) {
      bodies[4].z = z;
      cars.eachView({ car: { index: 4 }, area, camera: { position: { x: 0, y: 0, z: 0 } } }, bodies);
      expect(bodies.map(b => b.look.body.geometry.at[0] === 0)).toEqual([false, false, false, false, true, false]);
    }
    M.use(null);
  });

  it('has the same back as the simple one: a number plate, and tail lights in the same places', () => {
    M.use(models);
    cars.LIST.forEach(({ id }, n) => {
      const m = cars.model(id, 0x112233), [left, top] = [8 + (n % 3) * 166, 256 + Math.floor(n / 3) * 60];
      const seen = m.levels.slice(0, 2).map(l => {
        const all = m.index.slice(l.from, l.from + l.size), uv = i => [m.uv[i * 2] * 512, (1 - m.uv[i * 2 + 1]) * 512];
        const lamps = all.filter(i => Math.round(m.kind[i * 3 + 1]) === 1).map(i => m.position.slice(i * 3, i * 3 + 3));
        return { plate: all.filter(i => { const [u, v] = uv(i); return u >= left - 1 && u <= left + 157 && v >= top - 1 && v <= top + 51; }).length, wide: Math.max(...lamps.map(p => p[0])), high: Math.max(...lamps.map(p => p[1])), low: Math.min(...lamps.map(p => p[1])) };
      });
      for (const s of seen) expect(s.plate, `${id} plate`).toBe(6);
      for (const k of ['wide', 'high', 'low']) expect(Math.abs(seen[0][k] - seen[1][k]), `${id} ${k}`).toBeLessThan(0.07);
    });
    M.use(null);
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
