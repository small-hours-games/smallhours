import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'fs';

const window = {};
const lib = new URL('./client/lib/', import.meta.url);
for (const f of ['1-car.js', '2-track.js', '3-race.js', 'fx.js']) new Function('window', readFileSync(new URL(f, lib), 'utf8'))(window);
const { create, weather } = window.SH_RACE_FX;

let THREE;
beforeAll(async () => { THREE = await import(new URL('../../public/vendor/three/three.module.min.js', import.meta.url)); });

function stage(persons) {
  const track = window.SH_RACE_TRACK.createTrack(window.SH_RACE_TRACK.MAPS.test);
  const race = window.SH_RACE.createRace(track, Array.from({ length: 6 }, (_, i) => ({ id: 'c' + i, bot: i < 6 - persons })), { laps: 3, seed: 5, countdown: 0.01 });
  const people = race.cars.filter(c => !c.bot), scene = new THREE.Scene();
  const bodies = race.cars.map(() => ({ g: new THREE.Group(), x: 0, y: 0, z: 0, h: 0, slope: 0, look: { exhausts: [[0.4, 0.4, -2], [-0.4, 0.4, -2]] }, feet: [[0, 0], [0, 0], [0, 0], [0, 0]] }));
  const fx = create({ THREE, scene, race, track, people, bodies });
  const frame = dt => {
    race.advance(dt).forEach(e => fx.event(e, race.cars.find(c => c.id === e.id)));
    race.cars.forEach((car, i) => {
      const b = bodies[i], s = Math.sin(car.h), c = Math.cos(car.h);
      Object.assign(b, { x: car.x, y: car.y, z: car.z, h: car.h });
      b.feet.forEach((f, k) => { const a = k < 2 ? 1.2 : -1.3, l = k % 2 ? -0.84 : 0.84; f[0] = car.x + s * a + c * l; f[1] = car.z + c * a - s * l; });
      fx.car(dt, i, car, b, b.feet);
    });
    fx.update(dt);
    for (const car of people) fx.eachView({ car, camera: { aspect: 1.78 } });
  };
  return { race, people, scene, fx, frame, meshes: scene.children };
}
const numbers = m => Object.values(m.geometry.attributes).flatMap(a => Array.from((a.data || a).array));
const triangles = m => m.geometry.index.count / 3 * (m.geometry.isInstancedBufferGeometry ? m.geometry.attributes.aPos.data.count : 1);

describe('racing effects', () => {
  it('loads without a browser and knows the weather of a map', () => {
    expect(weather('coast', { sky: 0x8fd3ff }).spray).toBe('none');
    expect(weather('x', { fx: { spray: 'snow' } }).spray).toBe('snow');
    expect(weather('city', { sky: 0x0b1530, fx: { spray: 'none' } }).spray).toBe('none');
    const own = weather('snow', { sky: 0x8fd3ff, fx: { spray: 'water', dust: 1, smoke: 2, clod: 3, water: 4, skid: 5 } });
    expect(own).toEqual({ spray: 'water', dust: 1, smoke: 2, clod: 3, water: 4, skid: [5, 0.34] });
    const lum = c => (c >> 16 & 255) + (c >> 8 & 255) + (c & 255);
    expect(lum(weather('x', { sky: 0x0b1530 }).smoke)).toBeLessThan(lum(weather('x', { sky: 0x8fd3ff }).smoke));
  });

  it('never needs more than 4 draw calls and 2,000 triangles', () => {
    const { meshes } = stage(4);
    expect(meshes.length).toBeLessThanOrEqual(4);
    expect(meshes.reduce((n, m) => n + triangles(m), 0)).toBeLessThanOrEqual(2000);
  });

  it('runs a wild race on its fixed pools and never writes a broken number', () => {
    const { race, people, meshes, frame } = stage(4), sizes = meshes.map(m => numbers(m).length);
    for (let i = 0; i < 60 * 25; i++) {
      const t = i / 60 % 4;
      people.forEach((c, k) => { race.drive(c.id, t < 2 ? 0.8 : -0.7, 1, t % 2 < 0.5 ? 0.8 : 0); if (i % 200 === k * 30) c.boost = 1.5; });
      frame(1 / 60);
    }
    expect(meshes.map(m => numbers(m).length)).toEqual(sizes);
    for (const m of meshes) expect(numbers(m).every(Number.isFinite)).toBe(true);
  });

  it('shows the lines of speed only in the picture of the player who is fast', () => {
    const { people, fx, frame, meshes } = stage(2), lines = meshes[meshes.length - 1];
    for (let i = 0; i < 60; i++) { people[0].boost = 1; people[1].u = Math.min(people[1].u, 20); frame(1 / 60); }
    fx.eachView({ car: people[0], camera: { aspect: 1 } });
    expect(lines.visible).toBe(true);
    people[1].tow = 0;
    fx.eachView({ car: people[1], camera: { aspect: 1 } });
    expect(lines.visible).toBe(false);
  });

  it('is quiet when nothing happens', () => {
    const { race, frame, meshes, people } = stage(1);
    for (const c of race.cars) { c.input.throttle = 0; c.driver = () => ({ steer: 0, throttle: 0, brake: 0 }); }
    for (let i = 0; i < 200; i++) { race.drive(people[0].id, 0, 0, 0); frame(1 / 60); }
    expect(meshes.some(m => m.visible)).toBe(false);
  });
});
