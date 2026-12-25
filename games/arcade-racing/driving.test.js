import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import defineGame from './index.js';
import { defaultSdk, createTestGame, act, isOver, manifestProblem } from '../_sdk/index.js';

const window = {};
const lib = new URL('./client/lib/', import.meta.url);
for (const f of readdirSync(lib).filter(n => /^[1-4]-/.test(n)).sort()) new Function('window', readFileSync(new URL(f, lib), 'utf8'))(window);
const { createCar, DT, G } = window.SH_RACE_CAR;
const { createTrack, MAPS } = window.SH_RACE_TRACK;
const { createRace } = window.SH_RACE;

const flat = () => ({ y: 0, slope: 0, bank: 0, surface: 'road' });
const deg = a => a * 180 / Math.PI;
function drive(car, seconds, input, ground = flat) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) car.step(typeof input === 'function' ? input(i * DT, car) : input, ground, events);
  return events;
}
const at = u => Object.assign(createCar(), { u });
/** Brake and turn for half a second, then `then`. */
const flick = (side, then) => t => (t < 0.5 ? { steer: side, brake: 0.8 } : then);

describe('driving', () => {
  it('accelerates, tops out and stops as a quick cartoon car', () => {
    const car = createCar();
    let t = 0;
    while (car.u < 27.8) { car.step({ throttle: 1 }, flat); t += DT; }
    expect(t).toBeGreaterThan(2.4);
    expect(t).toBeLessThan(4);
    drive(car, 25, { throttle: 1 });
    expect(car.u * 3.6).toBeGreaterThan(195);
    expect(car.u * 3.6).toBeLessThan(235);
    Object.assign(car, { u: 27.8, z: 0 });
    while (car.u > 0.3) car.step({ brake: 1 }, flat);
    expect(car.z).toBeGreaterThan(18);
    expect(car.z).toBeLessThan(34);
    expect(Math.abs(deg(car.h))).toBeLessThan(0.5);
  });

  it('answers the pedals in between: half throttle and half brake do about half', () => {
    const half = at(15), full = at(15);
    drive(half, 1, { throttle: 0.5 }); drive(full, 1, { throttle: 1 });
    expect((half.u - 15) / (full.u - 15)).toBeGreaterThan(0.4);
    expect((half.u - 15) / (full.u - 15)).toBeLessThan(0.6);
    const soft = at(30), hard = at(30);
    drive(soft, 0.6, { brake: 0.5 }); drive(hard, 0.6, { brake: 1 });
    expect((30 - soft.u) / (30 - hard.u)).toBeGreaterThan(0.4);
    expect((30 - soft.u) / (30 - hard.u)).toBeLessThan(0.75);
  });

  it('drives straight, the same to both sides, and stands still', () => {
    const car = at(40);
    drive(car, 5, { throttle: 1 });
    expect(Math.abs(car.x)).toBeLessThan(0.01);
    const l = at(25), r = at(25);
    drive(l, 2, { steer: -0.7, throttle: 0.5 }); drive(r, 2, { steer: 0.7, throttle: 0.5 });
    expect(l.x).toBeCloseTo(-r.x, 5);
    expect(l.x).toBeGreaterThan(5);     // left is +x when driving towards +z
    const parked = createCar();
    drive(parked, 5, { steer: 1 });
    expect(Math.hypot(parked.x, parked.z)).toBeLessThan(0.02);
  });

  it('holds the road without the brake: full lock at any speed never throws the tail out', () => {
    for (const u of [15, 20, 30, 40, 55]) for (const throttle of [0.4, 0.7, 1]) {
      const car = at(u);
      let worst = 0;
      drive(car, 2.5, (t, c) => { if (c.u > 15) worst = Math.max(worst, Math.abs(deg(c.drift.angle))); return { steer: 1, throttle }; });
      expect(worst, `${u} m/s, throttle ${throttle}`).toBeLessThan(11);
      expect(Math.abs(car.r) * car.speed() / G, `${u} m/s`).toBeGreaterThan(0.7);
    }
  });

  it('answers the wheel at once and turns hard', () => {
    for (const [u, rate] of [[20, 70], [30, 50], [42, 36]]) {
      const car = at(u), turned = [];
      drive(car, 1, (t, c) => { turned.push(Math.abs(deg(c.r))); return { steer: 1, throttle: 0.6 }; });
      const most = turned.at(-1);
      expect(most, `${u} m/s`).toBeGreaterThan(rate);
      expect(turned.findIndex(r => r > most * 0.8) * DT, `${u} m/s`).toBeLessThan(0.12);
    }
  });

  it('a little more wheel is always a tighter turn', () => {
    for (const u of [15, 25, 35]) {
      const turned = [0.15, 0.3, 0.45, 0.6].map(steer => { const c = at(u); drive(c, 1.2, { steer, throttle: 0.4 }); return -c.h; });
      for (let i = 1; i < turned.length; i++) expect(turned[i], `${u} m/s`).toBeGreaterThan(turned[i - 1] * 1.03);
    }
  });
});

describe('drifting', () => {
  it('starts by braking into the turn, and the wheel sets the angle', () => {
    for (const u of [18, 26, 34]) for (const side of [-1, 1]) {
      const angle = steer => { const c = at(u); drive(c, 2.4, flick(side, { steer: steer * side, throttle: 0.9 })); return deg(c.drift.angle) * side; };
      expect(angle(1), `full lock, ${u}`).toBeGreaterThan(28);
      expect(angle(1), `full lock, ${u}`).toBeLessThan(48);
      expect(angle(0.5), `half lock, ${u}`).toBeGreaterThan(17);
      expect(angle(0.5), `half lock, ${u}`).toBeLessThan(angle(1) - 4);
    }
  });

  it('stays steady while it is held', () => {
    const c = at(28), seen = [];
    drive(c, 4, (t, car) => { if (t > 1.6) seen.push(deg(car.drift.angle)); return flick(1, { steer: 0.6, throttle: 0.9 })(t); });
    expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(6);
    expect(c.u).toBeGreaterThan(18);
  });

  it('ends when the wheel is straightened, without a swing to the other side', () => {
    for (const steer of [0, -0.4]) {
      const c = at(28);
      let other = 0;
      drive(c, 2.6, (t, car) => { if (t > 1.5) other = Math.min(other, deg(car.drift.angle)); return t < 1.5 ? flick(1, { steer: 0.8, throttle: 0.9 })(t) : { steer, throttle: 0.9 }; });
      expect(Math.abs(deg(c.drift.angle)), `steer ${steer}`).toBeLessThan(8);
      expect(other, `steer ${steer}`).toBeGreaterThan(-9);
    }
  });

  it('swings over into a drift the other way on full opposite lock, and keeps the charge', () => {
    const c = at(30);
    let least = 9;
    drive(c, 3.2, (t, car) => { if (t > 1.6) least = Math.min(least, car.drift.charge); return t < 1.5 ? flick(1, { steer: 0.8, throttle: 0.9 })(t) : { steer: -1, throttle: 0.9 }; });
    expect(deg(c.drift.angle)).toBeLessThan(-15);
    expect(least).toBeGreaterThan(0.3);
  });

  it('never spins the car round, whatever a child does with the phone', () => {
    let s = 5;
    const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let k = 0; k < 120; k++) {
      const c = at(10 + rand() * 45);
      let input = {}, worst = 0;
      drive(c, 8, (t, car) => {
        if (Math.round(t / DT) % 30 === 0) input = { steer: rand() * 2.4 - 1.2, throttle: rand() > 0.3 ? 1 : 0, brake: rand() > 0.6 ? 1 : 0 };
        if (car.u > 6) worst = Math.max(worst, Math.abs(deg(car.drift.angle)));
        return input;
      });
      expect(worst).toBeLessThan(80);
      expect(Number.isFinite(c.x + c.z + c.h + c.u)).toBe(true);
    }
  });

  it('charges a boost while it lasts, and gives it at the end', () => {
    const c = at(28);
    const events = drive(c, 3.6, t => (t < 2.4 ? flick(1, { steer: 0.8, throttle: 0.9 })(t) : { steer: 0, throttle: 1 }));
    expect(events.filter(e => e.type === 'boost')).toHaveLength(1);
    expect(events[0].tier).toBeGreaterThanOrEqual(1);
    const plain = at(28);
    expect(drive(plain, 3.6, t => ({ steer: t < 2.4 ? 0.8 : 0, throttle: 0.9 })).filter(e => e.type === 'boost')).toEqual([]);
  });
});

describe('the ground', () => {
  it('grass is slower and looser than the road', () => {
    const grass = () => ({ ...flat(), surface: 'grass' });
    const a = at(35), b = at(35);
    drive(a, 2, { throttle: 1 }); drive(b, 2, { throttle: 1 }, grass);
    expect(b.u).toBeLessThan(a.u - 6);
    expect(b.u).toBeGreaterThan(10);
  });

  it('flies over a sharp crest and lands again', () => {
    const hill = (x, z) => (z < 60 ? { ...flat(), slope: 0.16, y: z * 0.16 } : { ...flat(), slope: -0.1, y: 9.6 - (z - 60) * 0.1 });
    const c = at(38);
    let high = 0;
    const events = drive(c, 4, (t, car) => { high = Math.max(high, car.y - hill(0, car.z).y); return { throttle: 1 }; }, hill);
    expect(high).toBeGreaterThan(0.4);
    expect(high).toBeLessThan(8);
    expect(events.some(e => e.type === 'land')).toBe(true);
    expect(c.air).toBe(false);
  });

  it('the road is one smooth closed line with room beside it', () => {
    const t = createTrack(MAPS.test), S = t.samples;
    expect(t.length).toBeGreaterThan(1200);
    S.forEach((p, i) => {
      const n = S[t.wrap(i + 1)];
      expect(Math.hypot(n.x - p.x, n.z - p.z)).toBeLessThan(t.gap * 1.05);
      expect(Math.abs(n.slope - p.slope)).toBeLessThan(0.03);
      expect(1 / Math.max(1e-6, Math.abs(p.bend))).toBeGreaterThan(p.half + 4);
    });
    for (const off of [-9, 0, 7]) { const p = t.place(400, off); expect(t.find(p.x, p.z).off).toBeCloseTo(off, 0); }
  });
});

describe('a race', () => {
  const track = createTrack(MAPS.test);
  const bots = n => Array.from({ length: n }, (_, i) => ({ id: 'b' + i, bot: true, skill: 0.85 + i * 0.03 }));
  function run(race, seconds, fps = 60, each = () => {}) {
    const seen = [];
    for (let i = 0; i < seconds * fps; i++) { each(race, i / fps); seen.push(...race.advance(1 / fps)); }
    return seen;
  }

  it('six computer cars get round, on the road and in one piece', () => {
    const race = createRace(track, bots(6), { laps: 2 });
    let off = 0, seenCars = 0;
    const seen = run(race, 150, 60, r => { for (const c of r.cars) { seenCars++; if (c.wheels.filter(w => w.surface === 'grass').length > 1) off++; } });
    expect(race.cars.every(c => c.finished > 0)).toBe(true);
    expect(off / seenCars).toBeLessThan(0.03);
    expect(seen.filter(e => e.type === 'putBack')).toEqual([]);
    expect(race.order.map(c => c.place)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('drives the same at 30, 60 and 144 frames a second', () => {
    const ends = [30, 60, 144].map(fps => {
      const race = createRace(track, [{ id: 'me' }, ...bots(2)], { laps: 3 });
      run(race, 20, fps, r => r.drive('me', 0, 0.8, 0));
      const c = race.cars[1];
      return [c.x, c.z, c.along];
    });
    for (const e of ends) { expect(Math.hypot(e[0] - ends[0][0], e[1] - ends[0][1])).toBeLessThan(1.5); }
  });

  it('nobody moves before the start, and the computer takes over a silent phone', () => {
    const race = createRace(track, [{ id: 'me' }], { laps: 3 });
    const z = race.cars[0].z;
    run(race, 2.5, 60, r => r.drive('me', 0, 1, 0));
    expect(race.cars[0].z).toBe(z);
    run(race, 12);
    expect(race.cars[0].away).toBe(true);
    expect(race.cars[0].along).toBeGreaterThan(80);
    run(race, 0.2, 60, r => r.drive('me', 0, 0, 1));
    expect(race.cars[0].away).toBe(false);
  });

  it('walls hold a car at any speed and angle, and it can drive on', () => {
    for (const s of [100, 500, 900]) for (const turn of [0.3, 0.9, 1.5]) {
      const race = createRace(track, [{ id: 'me' }], { countdown: 0 }), c = race.cars[0], p = track.place(s, 0);
      Object.assign(c, { x: p.x, y: p.y, z: p.z, h: p.h + turn, u: 55, at: p.i });
      run(race, 1, 60, r => r.drive('me', 0, 1, 0));
      const o = track.find(c.x, c.z, c.at);
      expect(Math.abs(o.off)).toBeLessThan(track.samples[o.i].half + track.kerb + track.grass + 0.5);
      expect(Math.abs(c.r)).toBeLessThan(4);
      run(race, 9);
      expect(c.speed()).toBeGreaterThan(8);
    }
  });

  it('a car hit from behind is pushed, not launched, and the two do not stick together', () => {
    const race = createRace(track, [{ id: 'a' }, { id: 'b' }], { countdown: 0 }), [a, b] = race.cars;
    const p = track.place(60, 0), q = track.place(75, 0.4);
    Object.assign(a, { x: p.x, y: p.y, z: p.z, h: p.h, u: 40, at: p.i });
    Object.assign(b, { x: q.x, y: q.y, z: q.z, h: q.h, u: 15, at: q.i });
    const both = r => { r.drive('a', 0, 0, 0); r.drive('b', 0, 0, 0); };
    const seen = run(race, 1.2, 60, both);
    expect(seen.some(e => e.type === 'bump')).toBe(true);
    expect(b.u).toBeGreaterThan(22);
    expect(b.u).toBeLessThan(40);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.8);
  });

  it('counts laps only for road that was driven: going back over the line gives nothing', () => {
    const race = createRace(track, [{ id: 'me' }], { countdown: 0 }), c = race.cars[0];
    for (let k = 0; k < 4; k++) for (const s of [track.length - 5, 5, track.length - 5]) {
      const p = track.place(s, 0);
      Object.assign(c, { x: p.x, y: p.y, z: p.z, h: p.h, u: 0, v: 0, at: p.i });
      run(race, 0.05, 60, r => r.drive('me', 0, 0, 0));
    }
    expect(c.lap).toBe(0);
  });
});

describe('the result', () => {
  const manifest = defineGame(defaultSdk);
  it('is a hidden game for one to four', () => {
    expect(manifestProblem(manifest, 'arcade-racing')).toBeNull();
    expect(manifest.hidden).toBe(true);
  });
  it('takes a full and sensible finishing order, once', () => {
    const g = createTestGame(manifest, ['a', 'b']);
    for (const places of [null, {}, { a: 1 }, { a: 1, b: 1 }, { a: 0, b: 2 }, { a: 1, b: '2' }]) expect(act(g, 'reportRace', 'a', { places }).game.state.phase).toBe('playing');
    const over = act(g, 'reportRace', 'a', { places: { a: 4, b: 2 }, times: { a: 190.123, b: 'x' } }).game;
    expect(isOver(over)).toEqual({ winner: 'b', scores: { a: 5, b: 8 } });
    expect(over.state.results).toEqual([{ id: 'b', place: 2, time: null }, { id: 'a', place: 4, time: 190.12 }]);
    expect(act(over, 'reportRace', 'a', { places: { a: 1, b: 2 } }).game.state.winner).toBe('b');
  });
});
