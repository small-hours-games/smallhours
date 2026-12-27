import { describe, it, expect, onTestFinished } from 'vitest';
import { readdirSync, readFileSync } from 'fs';

const window = {};
const lib = new URL('./client/lib/', import.meta.url);
for (const f of readdirSync(lib).filter(n => /^[1-5]-/.test(n)).sort()) new Function('window', readFileSync(new URL(f, lib), 'utf8'))(window);
const { createCar, DT, G, DRIFT, clamp } = window.SH_RACE_CAR;
const { createTrack, MAPS } = window.SH_RACE_TRACK;
const { createRace, createDriver, STYLES } = window.SH_RACE;

/** Moves a race on and returns what happened. each(race, seconds) comes before every frame. */
function run(race, seconds, fps = 60, each = () => {}) {
  const seen = [];
  for (let i = 0; i < seconds * fps; i++) { each(race, i / fps); seen.push(...race.advance(1 / fps)); }
  return seen;
}
const set = (track, c, s, off, more) => { const p = track.place(s, off); Object.assign(c, { x: p.x, y: p.y, z: p.z, h: p.h, at: p.i, off, along: p.i * track.gap, best: p.i * track.gap }, more); };
const count = (seen, type, id) => seen.filter(e => e.type === type && (id === undefined || e.id === id)).length;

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

describe('the boost after a drift', () => {
  const after = (tier, input) => { const c = at(28); Object.assign(c, { boost: DRIFT.gives[tier - 1] }); c.drift.push = DRIFT.push[tier - 1]; drive(c, 2.4, input); return c.u; };

  it('gives more the better the drift was, and only with the throttle down and off the brake', () => {
    const plain = at(28); drive(plain, 2.4, { throttle: 1 });
    const [one, two, three] = [1, 2, 3].map(t => after(t, { throttle: 1 }) - plain.u);
    expect(one).toBeGreaterThan(3); expect(two).toBeGreaterThan(one * 2); expect(three).toBeGreaterThan(two + 5);
    const lifts = at(28), brakes = at(28); drive(lifts, 2.4, {}); drive(brakes, 0.8, { throttle: 1, brake: 1 });
    expect(after(3, {})).toBeCloseTo(lifts.u, 0);
    const c = at(28); Object.assign(c, { boost: 2.4 }); c.drift.push = DRIFT.push[2]; drive(c, 0.8, { throttle: 1, brake: 1 });
    expect(c.u).toBeLessThan(brakes.u + 1.5);
  });

  it('never drives a car faster than the tracks are made for', () => {
    const c = at(60); Object.assign(c, { boost: 9 }); c.drift.push = DRIFT.push[2]; drive(c, 9, { throttle: 1 });
    expect(c.u).toBeLessThan(70);
  });

  // The owner's rule: a good drifter is better than a driver on the perfect clean line. Both take the same bend from the
  // same place at the same speed, and drive on for 220 m. s: metres before the bend where the car is thrown in.
  it.each([['city', 743, -18, 0.12, 0.5], ['coast', 1178, -18, 0.12, 0.3], ['snow', 1261, -30, 0.12, 0.4]])('beats the perfect clean line: %s, bend at %i', (map, bend, s, out, wins) => {
    const track = createTrack(MAPS[map]), { samples: S, gap, count: n } = track, way = Math.sign(S[track.wrap(bend + 6)].bend), from = bend - Math.round(90 / gap);
    let end = bend; while (S[track.wrap(end)].bend * way > 0.006) end++;
    // A flying lap of the clean driver, for its line and its speed.
    const lap = createRace(track, [{ id: 'a', bot: true, skill: 1, style: 'racer' }], { laps: 3, seed: 3 }), clean = lap.cars[0], line = [];
    while (clean.along < 2 * track.length) { lap.advance(1 / 60); if (clean.along > track.length) line[clean.at] ??= { x: clean.x, y: clean.y, z: clean.z, u: clean.u, v: clean.v, r: clean.r, h: clean.h, off: clean.off, at: clean.at }; }
    const there = i => { for (let k = 0; ; k++) if (line[track.wrap(i - k)]) return line[track.wrap(i - k)]; };
    const time = drifts => {
      const race = createRace(track, [{ id: 'me' }], { countdown: 0, seed: 3 }), c = race.cars[0], d = createDriver(track, 1, () => 0.5, 'racer');
      Object.assign(c, there(from));
      let phase = drifts ? 'before' : 'clean', since = 0;
      for (let i = 0; i < 60 * 20; i++) {
        d(c, race.cars, race);
        let { steer, throttle, brake } = d(c, race.cars, race);
        const gone = ((c.at - from) % n + n) % n;
        if (gone < n / 2 && gone >= end - from + Math.round(220 / gap)) return i / 60;
        if (phase === 'before' && gone < n / 2 && (gone + from - bend) * gap >= s) { phase = 'throw'; since = i; }
        if (phase === 'throw') { steer = -way; brake = 0.6; throttle = 0; if (i - since >= 12) phase = 'hold'; }
        else if (phase === 'hold') {
          const far = c.at + Math.round((5 + c.u * 0.5) / gap), a = S[track.wrap(far)], off = clamp(there(far).off, -a.half + 1.6, a.half - 1.6);
          let turn = Math.atan2(a.x + a.tz * off - c.x, a.z - a.tx * off - c.z) - c.h, left = 0;
          turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
          steer = -way * clamp((map === 'coast' ? 0.6 : 0.35) + (turn - c.drift.angle) * way * 2.6, 0.12, 1); throttle = 1; brake = 0;
          for (let k = c.at; k < c.at + c.u * 0.6 / gap; k++) left += S[track.wrap(k)].bend * way * gap;
          if (left < out || i - since > 54 && !c.drift.on) phase = 'clean';
        }
        race.drive('me', steer, throttle, brake, 0);
        expect(race.advance(1 / 60).filter(e => e.type === 'wall' && e.power > 0.25)).toEqual([]);
      }
      return Infinity;
    };
    expect(time(false) - time(true)).toBeGreaterThan(wins);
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

/** A person alone: follows the road roughly, brakes for bends, throws the car into drifts and brushes a wall now and then. */
function lonely(track, c, t) {
  const p = track.samples[track.wrap(c.at + 14)], q = track.samples[track.wrap(c.at + 30)], wide = 9 * Math.sin(t * 0.4);
  let turn = Math.atan2(p.x + p.tz * wide - c.x, p.z - p.tx * wide - c.z) - c.h;
  turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
  const k = t % 9, side = -Math.sign(q.bend) || 1, fast = c.u > (Math.abs(q.bend) > 0.015 ? 24 : 45);
  if (k > 6 && k < 7.7 && c.u > 14) return k < 6.4 ? { steer: side, throttle: 0, brake: 0.8 } : { steer: side * 0.55, throttle: 0.9, brake: 0 };
  return { steer: Math.max(-1, Math.min(1, -turn * 2.4)), throttle: fast ? 0 : 0.5 + 0.5 * Math.sin(t) ** 2, brake: fast ? 0.6 : 0 };
}

describe('a person alone on the road', () => {
  // Recorded before the computer drivers, starts and hazards were made: x, z, h, u every eight seconds.
  // The driving has been approved. If this fails, a change reached the cars of people. The boost after a drift was
  // made stronger later, at the owner's wish; here it is as it was (no push of its own), so all the rest is compared.
  const THEN = { tiers: [0.9, 2.0, 3.4], gives: [0.7, 1.25, 2.0], push: [0, 0, 0] };
  const BEFORE = [
    [-11.79294, 40.3576, -1.12129, 18.15477],
    [-3.78512, 164.18003, 0.28031, 25.51109],
    [77.80697, 297.18627, 1.21322, 29.82389],
    [239.04712, 175.21696, 1.96255, 29.33479],
    [318.6641, 291.45247, -0.09712, 24.0303],
    [438.08736, 268.75447, 3.41404, 32.20146],
    [434.8765, 64.90532, 2.50844, 30.71706],
    [316.61782, -33.09675, 5.2246, 32.09178],
    [156.17048, -27.77429, 3.19731, 16.23572],
    [20.69005, -60.00168, 6.34307, 25.24517],
  ];
  it('drives exactly as when the driving was approved', () => {
    const today = { ...DRIFT };
    Object.assign(DRIFT, THEN);
    onTestFinished(() => { Object.assign(DRIFT, today); });
    const track = createTrack(MAPS.test), race = createRace(track, [{ id: 'me' }], { seed: 1 }), c = race.cars[0], now = [], seen = [];
    for (let i = 0; i < 60 * 80; i++) {
      const t = i / 60, q = t < 3.3 ? { steer: 0, throttle: 0, brake: 0 } : lonely(track, c, t);
      race.drive('me', q.steer, q.throttle, q.brake, q.steer * 0.5);
      seen.push(...race.advance(1 / 60));
      if (i % 480 === 479) now.push([c.x, c.z, c.h, c.u]);
    }
    expect(count(seen, 'boost')).toBeGreaterThan(2);
    expect(count(seen, 'wall')).toBeGreaterThan(1);
    expect(count(seen, 'putBack')).toBe(0);
    now.forEach((row, i) => row.forEach((v, k) => expect(v, `${(i + 1) * 8} s`).toBeCloseTo(BEFORE[i][k], 3)));
  });
});

describe('the start', () => {
  const track = createTrack(MAPS.test);
  /** pedal(seconds left until GO) -> throttle */
  function start(pedal) {
    const race = createRace(track, [{ id: 'me' }]), seen = run(race, 8, 60, (r, t) => r.drive('me', 0, pedal(3 - t), 0));
    return { quality: seen.find(e => e.type === 'start')?.quality, metres: race.cars[0].along };
  }
  it('rewards the throttle in the last moment, and spins the wheels when it comes just too soon', () => {
    const at = s => start(left => (left <= s ? 1 : 0)), [early, good, perfect, late] = [1.2, 0.7, 0.25, -0.3].map(at);
    expect([early, good, perfect, late].map(r => r.quality)).toEqual(['early', 'good', 'perfect', undefined]);
    expect(perfect.metres).toBeGreaterThan(good.metres + 3);
    expect(good.metres).toBeGreaterThan(early.metres + 3);
    expect(perfect.metres - early.metres).toBeLessThan(35);      // less than a second
    expect(at(-0.05).quality).toBe('good');                      // the message was on its way
  });
  it('is a normal one for a child who holds the throttle all the time: no bonus, no wheelspin', () => {
    const held = start(() => 1), early = start(left => (left <= 1.2 ? 1 : 0)), good = start(left => (left <= 0.7 ? 1 : 0));
    expect(held.quality).toBeUndefined();
    expect(held.metres).toBeGreaterThan(early.metres + 3);
    expect(held.metres).toBeLessThan(good.metres - 3);
    expect(start(left => (left <= 2.5 ? 1 : 0)).quality).toBeUndefined();
  });
  it('cannot be had by drumming on the pedal', () => {
    expect(start(left => (left < 0 || Math.floor(left * 8) % 2 ? 1 : 0)).quality).toBeUndefined();
    expect(start(left => (left < 1.4 && (left < 0 || Math.floor(left * 8) % 2) ? 1 : 0)).quality).toBe('early');
    expect(start(left => (left > 2 || left < 0.3 ? 1 : 0)).quality).toBe('perfect');   // let go and tried again
  });
});

describe('the grid', () => {
  const track = createTrack(MAPS.test), four = ['a', 'b', 'c', 'd'], entries = [{ id: 'x', bot: true }, { id: 'y', bot: true }, ...four.map(id => ({ id }))];
  it('people draw lots for their places; the cars keep their order and the computer stays in front', () => {
    const firsts = {};
    for (let seed = 0; seed < 200; seed++) {
      const race = createRace(track, entries, { seed });
      expect(race.cars.map(c => [c.id, c.index])).toEqual(entries.map((e, i) => [e.id, i]));
      expect(race.order.map(c => c.place)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(race.order.slice(0, 2).map(c => c.id)).toEqual(['x', 'y']);
      race.order.forEach((c, i) => { if (i) expect(c.along).toBeLessThan(race.order[i - 1].along); });
      firsts[race.order[2].id] = (firsts[race.order[2].id] || 0) + 1;
    }
    for (const id of four) expect(firsts[id], id).toBeGreaterThan(25);
    const order = () => createRace(track, entries, { seed: 9 }).order.map(c => c.id);
    expect(order()).toEqual(order());
  });
});

describe('the end of a race', () => {
  const track = createTrack(MAPS.test);
  const quiet = (...ids) => r => ids.forEach(id => r.drive(id, 0, 0, 0));
  const home = (race, id, s = race.clock) => { const c = race.cars.find(x => x.id === id); c.finished = s; c.lap = race.laps; };
  /** Seconds until the race is over, at most `most`. */
  function until(race, each, most) { let t = 0; while (!race.over && t < most) { run(race, 0.5, 30, each); t += 0.5; } return race.over ? race.clock : null; }

  it('comes when all people are in, or 40 s after the first of them', () => {
    const race = createRace(track, [{ id: 'a' }, { id: 'b' }], { countdown: 0 }), each = quiet('a', 'b');
    run(race, 5, 30, each);
    expect(race.over).toBe(false);
    home(race, 'a');
    const at = until(race, each, 60);
    expect(at).toBeGreaterThan(44); expect(at).toBeLessThan(46.5);
    const both = createRace(track, [{ id: 'a' }, { id: 'b' }, { id: 'c', bot: true }], { countdown: 0 });
    run(both, 5, 30, each); home(both, 'a'); home(both, 'b');
    expect(until(both, each, 5)).toBeLessThan(6);
  });

  it('comes 60 s after the third computer car, and after six minutes in any case', () => {
    const race = createRace(track, [{ id: 'a' }, ...['x', 'y', 'z'].map(id => ({ id, bot: true }))], { countdown: 0 }), each = quiet('a');
    run(race, 3, 30, each); home(race, 'x'); home(race, 'y');
    run(race, 5, 30, each); home(race, 'z');
    const at = until(race, each, 90);
    expect(at).toBeGreaterThan(67); expect(at).toBeLessThan(69.5);
    const alone = createRace(track, [{ id: 'a' }], { countdown: 0 });
    alone.clock = 350;
    const last = until(alone, each, 20);
    expect(last).toBeGreaterThanOrEqual(360); expect(last).toBeLessThan(361);
  });

  it('nobody waits for a sleeper, and those who did not finish have their places by how far they got', () => {
    const race = createRace(track, [...[0, 1, 2].map(i => ({ id: 'cpu' + i, bot: true, skill: 0.9 })), { id: 'asleep' }, { id: 'half' }], { seed: 2 });
    set(track, race.cars[4], 400, 6, { u: 0 });
    const at = until(race, quiet('asleep', 'half'), 330);
    expect(at).toBeLessThan(300);
    expect(race.cars.map(c => c.finished > 0)).toEqual([true, true, true, false, false]);
    expect(race.cars.slice(3).map(c => c.place)).toEqual([5, 4]);
    set(track, race.cars[3], 900, 0, {});
    run(race, 1, 30, quiet('asleep', 'half'));
    expect(race.cars[3].place).toBe(5);                          // told is told
  }, 20000);
});

describe('help', () => {
  const track = createTrack(MAPS.test);
  it('comes for somebody who is lost, and goes away again', () => {
    const race = createRace(track, [{ id: 'a' }], { countdown: 0 }), c = race.cars[0], helped = [];
    // Turns the wheel to one side for ever: into the wall, and round.
    const seen = run(race, 60, 60, r => { r.drive('a', 0.9, 1, 0); helped.push(c.best < c.more.helpTo); });
    expect(count(seen, 'putBack')).toBeGreaterThan(2);
    expect(helped.slice(0, 200).some(Boolean)).toBe(false);
    expect(helped.some(Boolean)).toBe(true);
    const from = c.best;
    c.more.helpTo = from + 5;
    run(race, 25, 60, r => { const p = track.samples[track.wrap(c.at + 12)]; let d = Math.atan2(p.x - c.x, p.z - c.z) - c.h; d -= Math.round(d / 2 / Math.PI) * 2 * Math.PI; r.drive('a', Math.max(-1, Math.min(1, -d * 2)), 0.6, 0); });
    expect(c.best).toBeGreaterThan(from + 100);
    expect(c.best < c.more.helpTo).toBe(false);
  });
  it('is not for somebody who is put back now and then but gets on', () => {
    const race = createRace(track, [{ id: 'a' }], { countdown: 0 }), c = race.cars[0];
    for (let k = 1; k < 6; k++) {
      set(track, c, 200 * k, 0, { u: 0, h: 0 });
      c.stuck = 9;
      expect(count(run(race, 0.05, 60, r => r.drive('a', 0, 1, 0)), 'putBack', 'a')).toBe(1);
      expect(c.best < c.more.helpTo).toBe(false);
    }
  });
});

describe('light beams', () => {
  const beam = { type: 'beam', at: 0.1, off: 0, radius: 5, every: 9, lasts: 5 };
  const track = createTrack({ ...MAPS.test, hazards: [beam, { ...beam, at: 0.5 }] });

  it('rest, warn and act by the clock of the race, the same at any frame rate', () => {
    const states = [30, 144].map(fps => {
      const race = createRace(track, [{ id: 'me' }], { countdown: 0 }), h = race.hazards[0], seen = [];
      for (let s = 0; s < 18; s++) { run(race, 1, fps, r => r.drive('me', 0, 0, 0)); seen.push([h.on, h.warn > 0, Math.round(h.t)]); }
      return seen;
    });
    expect(states[0]).toEqual(states[1]);
    expect(states[0].filter(s => s[0]).length).toBeGreaterThan(8);
    expect(states[0].some(s => s[1])).toBe(true);
    const race = createRace(track, [{ id: 'me' }]), h = race.hazards[0], p = track.place(0.1 * track.length, 0);
    expect(h).toMatchObject({ type: 'beam', x: p.x, y: p.y, z: p.z, h: p.h, radius: 5, on: false });
  });

  for (const u of [15, 30, 50]) it(`slow a car at ${u} m/s for a moment, without a spin, and not again at once`, () => {
    const through = hit => {
      const race = createRace(track, [{ id: 'me' }], { countdown: 0 }), c = race.cars[0], from = 0.1 * track.length - 25;
      race.clock = hit ? 5 : 0;                                   // it is on from second 4 to 9
      set(track, c, from, 0, { u });
      const seen = [], { h } = c;
      let worst = 0, t = 0;
      for (; c.along < from + 60 && t < 20; t += 1 / 60) {
        seen.push(...run(race, 1 / 60, 60, r => r.drive('me', 0, 0.8, 0)));
        if (c.beam > 0) worst = Math.max(worst, Math.abs(deg(c.drift.angle)));
      }
      return { t, worst, hits: count(seen, 'beam', 'me'), turned: deg(c.h - h) };
    };
    const free = through(false), hit = through(true);
    expect([free.hits, hit.hits]).toEqual([0, 1]);
    expect(hit.t - free.t).toBeGreaterThan(0.1);
    expect(hit.t - free.t).toBeLessThan(1.1);
    expect(hit.worst).toBeGreaterThan(0.5);                       // it wobbles
    expect(hit.worst).toBeLessThan(9);
    expect(Math.abs(hit.turned - free.turned)).toBeLessThan(3);  // and goes on where it was heading
  });
});

describe('cars together', () => {
  const track = createTrack(MAPS.test);

  it('a slipstream and a real overtake are told once, a wheel in front is not an overtake', () => {
    const race = createRace(track, [{ id: 'a' }, { id: 'b' }], { countdown: 0 }), [a, b] = race.cars;
    set(track, a, 35, 0, { u: 32 }); set(track, b, 20, 0, { u: 32 });
    let seen = run(race, 1.5, 60, r => { r.drive('a', 0, 0.5, 0); r.drive('b', 0, 0.5, 0); });
    expect(count(seen, 'slipstream', 'b')).toBe(1);
    expect(count(seen, 'slipstream', 'a')).toBe(0);
    const hold = gap => r => { set(track, a, 100, 3, { u: 0, v: 0 }); set(track, b, 100 + gap, -3, { u: 0, v: 0 }); r.drive('a', 0, 0, 0); r.drive('b', 0, 0, 0); };
    seen = [...run(race, 0.6, 60, hold(4)), ...run(race, 0.6, 60, hold(-4)), ...run(race, 0.6, 60, hold(4))];
    expect(count(seen, 'overtake')).toBe(0);
    seen = [...run(race, 1.5, 60, hold(4)), ...run(race, 0.5, 60, hold(-4)), ...run(race, 3, 60, hold(4))];
    expect(seen.filter(e => e.type === 'overtake')).toEqual([{ type: 'overtake', id: 'b', other: 'a' }]);
  });

  it('leaning on another car is no wall: both keep their speed', () => {
    const race = createRace(track, [{ id: 'a' }, { id: 'b' }], { countdown: 0 }), [a, b] = race.cars;
    set(track, a, 20, 1.6, { u: 30 }); set(track, b, 20, -1.6, { u: 30 });
    const seen = run(race, 2, 60, r => { r.drive('a', 0.12, 1, 0); r.drive('b', -0.12, 1, 0); });
    expect(count(seen, 'bump')).toBeGreaterThan(0);
    for (const c of [a, b]) { expect(c.u).toBeGreaterThan(32); expect(Math.abs(deg(c.drift.angle))).toBeLessThan(12); }
  });

  it('scraping along a wall is told now and then, a real hit at once', () => {
    const race = createRace(track, [{ id: 'a' }], { countdown: 0 }), c = race.cars[0], room = track.samples[0].half + track.kerb + track.grass, told = [];
    const hit = into => { set(track, c, 60, room - 0.9, { u: 20, v: into, r: 0 }); for (const e of run(race, 0.1, 60, r => r.drive('a', 0, 0, 0))) if (e.type === 'wall') told.push([race.clock, e.power]); };
    for (let k = 0; k < 40; k++) hit(3);
    expect(told.length).toBeGreaterThan(2);
    for (let k = 1; k < told.length; k++) { expect(told[k][1]).toBeLessThan(0.25); expect(told[k][0] - told[k - 1][0]).toBeGreaterThan(0.75); }
    const before = told.length;
    run(race, 0.3, 60, r => { set(track, c, 60, 0, { u: 0, v: 0, r: 0 }); r.drive('a', 0, 0, 0); });
    hit(11);
    expect(told.length).toBe(before + 1);
    expect(told.at(-1)[1]).toBeGreaterThan(0.25);
  });

  it('computer cars get away from a grid where people are asleep', () => {
    for (const map of ['test', 'snow']) {
      const t = createTrack(MAPS[map]), race = createRace(t, [...[0, 1, 2].map(i => ({ id: 'cpu' + i, bot: true, skill: 0.9 })), ...['p', 'q', 'r'].map(id => ({ id }))], { seed: 13, laps: 2 });
      const seen = run(race, 115, 30, r => ['p', 'q', 'r'].forEach(id => r.drive(id, 0, 0, 0)));
      expect(count(seen, 'putBack'), map).toBe(0);
      for (const c of race.cars) if (c.bot) expect(c.along, map).toBeGreaterThan(t.length * 1.1);   // past them once more
    }
  }, 20000);

  it('a car put back behind one that stands there goes through it', () => {
    const race = createRace(track, [{ id: 'cpu', bot: true, skill: 0.9 }, { id: 'p' }], { countdown: 0 }), [c, p] = race.cars;
    set(track, p, 70, 0, { u: 0 }); set(track, c, 62, 0, { u: 0 });
    c.stuck = 9;
    const seen = run(race, 8, 60, r => r.drive('p', 0, 0, 0));
    expect(count(seen, 'putBack')).toBe(1);
    expect(c.along).toBeGreaterThan(120);
    expect(c.ghost).toBe(0);
  });

  it('nobody is pushed through a wall or held there', () => {
    const race = createRace(track, [{ id: 'a' }, { id: 'b' }], { countdown: 0 }), [a, b] = race.cars, room = track.samples[0].half + track.kerb + track.grass;
    set(track, a, 60, room - 1.2, { u: 20 }); set(track, b, 60, room - 4, { u: 20 });
    let most = 0;
    run(race, 4, 60, r => { r.drive('a', 0, 0.8, 0); r.drive('b', -0.5, 1, 0); for (const c of r.cars) most = Math.max(most, Math.abs(track.find(c.x, c.z, c.at).off)); });
    expect(most).toBeLessThan(room);
    run(race, 6, 60, r => r.drive('b', 0, 0, 1));
    expect(a.along).toBeGreaterThan(b.along + 20);
  });

  it('putting a car back is quick, on the road, facing right, and nothing can bump it at first', () => {
    const race = createRace(track, [{ id: 'a' }, { id: 'b' }], { countdown: 0 }), [a, b] = race.cars, p = track.place(60, 0);
    set(track, a, 60, 13, { u: 0, h: p.h + Math.PI / 2 }); set(track, b, 62, 0, { u: 0 });
    let t = 0, seen = [];
    while (!count(seen, 'putBack') && t < 6) { seen = run(race, 1 / 60, 60, r => { r.drive('a', 0, 1, 0); r.drive('b', 0, 0, 0); }); t += 1 / 60; }
    expect(t).toBeLessThan(3);
    expect(Math.abs(track.find(a.x, a.z, a.at).off)).toBeLessThan(track.samples[a.at].half - 1);
    expect(Math.cos(a.h - track.samples[a.at].h)).toBeGreaterThan(0.99);
    expect(a.u).toBeGreaterThan(5);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(2);
    set(track, b, a.along, a.off, { u: 0 });
    seen = run(race, 1, 60, r => { r.drive('a', 0, 0, 1); r.drive('b', 0, 0, 1); });
    expect(count(seen, 'bump')).toBe(0);
    run(race, 4, 60, r => { r.drive('a', 0, 0.5, 0); r.drive('b', 0, 0, 1); });
    expect(a.ghost).toBe(0);
  });

  it('driving the wrong way is put right soon', () => {
    const race = createRace(track, [{ id: 'a' }], { countdown: 0 }), c = race.cars[0];
    set(track, c, 180, 0, { u: 12 }); c.h += Math.PI;
    expect(count(run(race, 3.5, 60, r => r.drive('a', 0, 0.5, 0)), 'putBack')).toBe(1);
  });
});

describe.each(Object.keys(MAPS))('the computer on %s', id => {
  const track = createTrack(MAPS[id]);
  /** People of a kind: skill, and the most throttle they dare. */
  const PEOPLE = { child: [0.6, 0.6], slow: [0.6, 1], middling: [0.78, 1], good: [0.95, 1] };
  function race(kinds, laps = 2) {
    const n = 6 - kinds.length, r = createRace(track, [...Array.from({ length: n }, (_, i) => ({ id: 'cpu' + i, bot: true, skill: 0.95 - (n - 1 - i) * 0.025 })), ...kinds.map(k => ({ id: k }))], { laps, seed: 7 });
    const drivers = kinds.map(k => window.SH_RACE.createDriver(track, PEOPLE[k][0], () => 0.5));
    let top = 0, near = 0, n1 = 0;
    const seen = [];
    for (let i = 0; i < 60 * 260 && !r.cars.every(c => c.finished || kinds.length && c.bot); i++) {
      kinds.forEach((k, j) => { const c = r.cars[n + j]; let q; for (let z = 0; z < 2; z++) q = drivers[j](c, r.cars, r); r.drive(k, q.steer, Math.min(q.throttle, PEOPLE[k][1]), q.brake); });
      seen.push(...r.advance(1 / 60));
      for (const c of r.cars) if (c.bot) top = Math.max(top, c.u);
      if (kinds.length && r.clock > 15) { const c = r.cars[n]; n1++; if (r.cars.some(b => b.bot && Math.abs(b.along - c.along) < 60)) near++; }
    }
    return { r, seen, top, near: near / n1, me: r.cars[n] };
  }

  it('every kind of driver gets round alone, in one piece, and the wild one drifts', () => {
    for (const style of Object.keys(STYLES)) {
      const r = createRace(track, [{ id: 'a', bot: true, skill: 0.95, style }], { laps: 1, seed: 3 }), seen = [];
      while (!r.cars[0].finished && r.clock < 120) seen.push(...r.advance(1 / 60));
      expect(r.cars[0].finished, style).toBeGreaterThan(40);
      expect(count(seen, 'putBack'), style).toBe(0);
      expect(seen.filter(e => e.type === 'wall' && e.power > 0.3), style).toEqual([]);
      if (style === 'wild') expect(count(seen, 'boost')).toBeGreaterThan(1);
    }
  });

  it('the better a person drives, the better the place, one at a time, and the field is spread out at the finish', () => {
    const done = ['slow', 'middling', 'good'].map(kind => race([kind], 3)), places = done.map(d => d.me.place);
    expect(places[0]).toBeGreaterThanOrEqual(5);
    expect(places[1]).toBeGreaterThan(1); expect(places[1]).toBeLessThan(5);
    expect(places[2]).toBeLessThanOrEqual(2);
    const { r } = done[0];
    run(r, 30, 60, x => x.drive('slow', 0, 0, 0));
    const times = r.cars.map(c => c.finished).filter(Boolean).sort((a, b) => a - b);
    expect(times.at(-1) - times[0]).toBeGreaterThan(5);
  }, 30000);

  it('six of them race each other fairly', () => {
    const { r, seen } = race([]);
    expect(r.cars.every(c => c.finished > 0)).toBe(true);
    expect(count(seen, 'putBack')).toBe(0);
    expect(seen.filter(e => e.type === 'bump' && e.power > 0.4).length).toBeLessThan(4);
    expect(count(seen, 'bump')).toBeLessThan(45);
  }, 20000);

  it('a child in last place has company, and so has a good driver; nobody drives faster than a car can', () => {
    for (const kind of ['child', 'good']) {
      const { near, top, seen, me } = race([kind]);
      expect(me.finished, kind).toBeGreaterThan(0);
      expect(near, kind).toBeGreaterThan(0.75);
      expect(top, kind).toBeLessThan(66);
      expect(seen.filter(e => e.type === 'putBack' && e.id !== kind), kind).toEqual([]);
    }
  }, 20000);

  it('goes round a car that stands on the road', () => {
    let hard = 0;
    for (const off of [-3, 0, 3]) {
      const r = createRace(track, [...Array.from({ length: 5 }, (_, i) => ({ id: 'c' + i, bot: true, skill: 0.93 })), { id: 'me' }], { countdown: 0, seed: 4 }), me = r.cars[5];
      set(track, me, 160, off, { u: 0 });
      const seen = run(r, 16, 60, x => { x.drive('me', 0, 0, me.u > 0.5 ? 1 : 0); });
      for (const c of r.cars) if (c.bot) expect(c.along, `${c.style}, ${off}`).toBeGreaterThan(220);
      hard += seen.filter(e => e.type === 'bump' && e.power > 0.5).length;
    }
    expect(hard).toBeLessThan(3);                                 // of fifteen cars at full speed
  });
});
