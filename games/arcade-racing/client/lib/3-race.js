// Small Hours Racing: a race. Cars on a track: walls, bumps between cars, slipstream, laps, places and
// the computer's driving. Steps of a fixed length, so a slow picture never changes how a car drives.
(function () {
  'use strict';

  const { createCar, DT, G, clamp, ramp } = window.SH_RACE_CAR;
  const COUNTDOWN = 3, STUCK_S = 2.4, NOBODY_S = 1.2;
  const GRID_BACK = 7.5, GRID_SIDE = 3.1;

  function seeded(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  /** A driver for a car without a person. skill: about 0.8 (calm) to 1 (as fast as the track allows). */
  function createDriver(track, skill, rand) {
    const S = track.samples, lane = (rand() - 0.5) * 0.9;
    const out = { steer: 0, throttle: 0, brake: 0 };
    let weave = rand() * 9;
    return function drive(car, cars) {
      weave += DT;
      const u = Math.max(4, car.u);
      // Aim at a point further ahead the faster it goes, on the inside of the bend that comes.
      const reach = 6 + u * 0.55, aim = S[track.wrap((car.at || 0) + Math.round(reach / track.gap))];
      const inside = clamp(aim.bend * 60, -1, 1) * (aim.half - 2.4) * 0.75;
      let off = clamp(inside + lane * 3 + Math.sin(weave * 0.35) * 0.8, -aim.half + 1.8, aim.half - 1.8);
      // Someone slower right in front: go round.
      for (const other of cars) {
        if (other === car) continue;
        const dx = other.x - car.x, dz = other.z - car.z, f = dx * Math.sin(car.h) + dz * Math.cos(car.h), l = dx * Math.cos(car.h) - dz * Math.sin(car.h);
        if (f > 0 && f < 16 && Math.abs(l) < 2.4 && other.u < car.u + 1) off = clamp(off + (l > 0 ? -3.4 : 3.4), -aim.half + 1.4, aim.half - 1.4);
      }
      const tx = aim.x + aim.tz * off - car.x, tz = aim.z - aim.tx * off - car.z;
      let turn = Math.atan2(tx, tz) - car.h;
      turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
      const steer = clamp(-turn * 2.9 + car.r * 0.12, -1, 1);
      // The highest speed now that still lets it brake for every bend ahead.
      let top = 90;
      for (let d = 0; d < 130; d += track.gap * 3) {
        const p = S[track.wrap((car.at || 0) + Math.round(d / track.gap))];
        const corner = Math.sqrt(car.spec.grip * car.spec.bite * G * 0.55 * skill * skill / Math.max(0.0022, Math.abs(p.bend)));
        top = Math.min(top, Math.sqrt(corner * corner + 2 * 9.5 * skill * d));
      }
      const spare = top - car.u;
      out.steer += (steer - out.steer) * 0.16;
      out.throttle = spare > 0 ? clamp(0.35 + spare * 0.3, 0, 1) * (Math.abs(car.drift.angle) > 0.4 ? 0.6 : 1) : 0;
      out.brake = spare < -0.8 ? clamp(-spare * 0.16, 0, 1) : 0;
      if (Math.abs(turn) > 2 && car.u < 5) { out.throttle = 0.5; out.steer = turn > 0 ? -1 : 1; }
      return out;
    };
  }

  /** entries: [{ id, bot, skill }] in grid order. */
  function createRace(track, entries, opts) {
    const laps = opts?.laps ?? 3, rand = seeded(opts?.seed ?? 1), solid = {}, input = { steer: 0, throttle: 0, brake: 0 };
    let left = 0;
    const race = { track, laps, clock: 0, countdown: opts?.countdown ?? COUNTDOWN, phase: 'grid', cars: [], order: [], events: [] };

    race.cars = entries.map((e, i) => {
      const car = createCar(e.spec), putDown = car.place;
      const back = 8 + i * GRID_BACK, at = track.place(track.length - back, i % 2 ? -GRID_SIDE : GRID_SIDE);
      car.place(at.x, at.y, at.z, at.h);
      Object.assign(car, {
        id: e.id, index: i, bot: !!e.bot, at: at.i, lap: 0, along: -back, best: -back, finished: 0, place: i + 1, putBack: 0,
        input: { steer: 0, throttle: 0, brake: 0 }, heard: -99, away: false, stuck: 0, wrong: 0, lapAt: 0, bestLap: 0, hitAt: -9,
        was: { x: at.x, y: at.y, z: at.z, h: at.h },
      });
      car.reset = putDown;
      car.driver = createDriver(track, e.skill ?? 0.93, rand);
      return car;
    });

    /** Newest input from a person's phone. */
    /** rate: how fast the wheel is being turned, a second; it bridges the moment until the next message. */
    race.drive = (id, steer, throttle, brake, rate) => {
      const car = race.cars.find(c => c.id === id);
      if (!car || car.bot) return;
      car.input.steer = clamp(steer, -1, 1); car.input.throttle = clamp(throttle, 0, 1); car.input.brake = clamp(brake, 0, 1);
      car.input.rate = clamp(rate || 0, -12, 12);
      car.heard = race.clock;
    };

    /** An impulse on a car at a point relative to its middle. */
    function push(car, jx, jz, rx, rz) {
      const s = Math.sin(car.h), c = Math.cos(car.h), m = car.spec.mass;
      car.u += (jx * s + jz * c) / m;
      car.v += (jx * c - jz * s) / m;
      car.r = clamp(car.r + (jx * rz - jz * rx) / car.spec.inertia, -3.2, 3.2);
    }
    const worldX = car => Math.sin(car.h) * car.u + Math.cos(car.h) * car.v;
    const worldZ = car => Math.cos(car.h) * car.u - Math.sin(car.h) * car.v;

    /** Walls guide a car along rather than stop it: hit at an angle it costs speed, brushed it costs little. */
    function walls(car) {
      const s = Math.sin(car.h), c = Math.cos(car.h), L = car.spec.halfL, W = car.spec.halfW;
      let worst = 0;
      for (let k = 0; k < 4; k++) {
        const f = k < 2 ? L : -L, l = k % 2 ? W : -W, rx = s * f + c * l, rz = c * f - s * l;
        track.wall(car.x + rx, car.z + rz, car.at, solid);
        if (!solid.deep) continue;
        const { nx, nz, deep } = solid;
        car.x += nx * deep; car.z += nz * deep;
        const vx = worldX(car) + car.r * rz, vz = worldZ(car) - car.r * rx, into = -(vx * nx + vz * nz);
        if (into <= 0) continue;
        const arm = rx * nz - rz * nx, j = into * 1.22 / (1 / car.spec.mass + arm * arm / car.spec.inertia);
        push(car, nx * j, nz * j, rx, rz);
        const tx = -nz, tz = nx, along = vx * tx + vz * tz, rub = -Math.sign(along) * Math.min(j * 0.1, Math.abs(along) * car.spec.mass * 0.2);
        push(car, tx * rub, tz * rub, 0, 0);
        worst = Math.max(worst, into);
      }
      if (worst > 1.5 && race.clock - car.hitAt > 0.25) {
        car.hitAt = race.clock;
        race.events.push({ type: 'wall', id: car.id, power: ramp(worst, 1.5, 14) });
        if (worst > 6) car.drift.charge = car.drift.tier = 0;
      }
    }

    /** Two cars touch where two of their round parts (nose, middle, tail) overlap most. */
    function bump(a, b) {
      const dx = b.x - a.x, dz = b.z - a.z;
      if (dx * dx + dz * dz > 25 || Math.abs(a.y - b.y) > 1.6) return;
      const R = 0.96;
      let deep = 0, nx = 0, nz = 0, px = 0, pz = 0;
      for (let i = -1; i <= 1; i++) {
        const ax = a.x + Math.sin(a.h) * i * 1.08, az = a.z + Math.cos(a.h) * i * 1.08;
        for (let k = -1; k <= 1; k++) {
          const ex = b.x + Math.sin(b.h) * k * 1.08 - ax, ez = b.z + Math.cos(b.h) * k * 1.08 - az, d = Math.hypot(ex, ez), over = 2 * R - d;
          if (over <= deep) continue;
          deep = over;
          if (d > 0.01) { nx = ex / d; nz = ez / d; } else { nx = Math.cos(a.h); nz = -Math.sin(a.h); }
          px = ax + nx * R; pz = az + nz * R;
        }
      }
      if (!deep) return;
      a.x -= nx * deep / 2; a.z -= nz * deep / 2; b.x += nx * deep / 2; b.z += nz * deep / 2;
      const ax = px - a.x, az = pz - a.z, bx = px - b.x, bz = pz - b.z;
      const vx = worldX(b) + b.r * bz - worldX(a) - a.r * az, vz = worldZ(b) - b.r * bx - worldZ(a) + a.r * ax, into = -(vx * nx + vz * nz);
      if (into <= 0) return;
      // Turning is damped (0.45): a nudge should push a car, not end its race.
      const ra = ax * nz - az * nx, rb = bx * nz - bz * nx;
      const j = into * 1.35 / (1 / a.spec.mass + 1 / b.spec.mass + 0.45 * (ra * ra / a.spec.inertia + rb * rb / b.spec.inertia));
      push(a, -nx * j, -nz * j, ax * 0.45, az * 0.45);
      push(b, nx * j, nz * j, bx * 0.45, bz * 0.45);
      if (into > 1.2 && race.clock - Math.max(a.hitAt, b.hitAt) > 0.25) {
        a.hitAt = b.hitAt = race.clock;
        race.events.push({ type: 'bump', id: a.id, other: b.id, power: ramp(into, 1.2, 12) });
      }
    }

    /** Close behind another car the air is thinner. */
    function tow(car) {
      let best = 0;
      if (car.u > 18) for (const o of race.cars) {
        if (o === car) continue;
        const dx = o.x - car.x, dz = o.z - car.z, f = dx * Math.sin(car.h) + dz * Math.cos(car.h), l = Math.abs(dx * Math.cos(car.h) - dz * Math.sin(car.h));
        if (f > 3 && f < 24 && l < 2.3 && o.u > 14) best = Math.max(best, (1 - ramp(f, 12, 24)) * (1 - ramp(l, 1.3, 2.3)));
      }
      car.tow += (best - car.tow) * 0.03;
    }

    function putBack(car) {
      const at = track.place(track.samples[car.at].s, 0);
      const place = car.place;          // its place in the race, not the function
      car.reset(at.x, at.y, at.z, at.h);
      car.place = place;
      car.at = at.i; car.stuck = car.wrong = 0; car.putBack = race.clock;
      Object.assign(car.was, { x: car.x, y: car.y, z: car.z, h: car.h });
      race.events.push({ type: 'putBack', id: car.id });
    }

    function progress(car) {
      const p = track.samples[car.at], before = car.along, spot = p.s;
      // Metres since the start line of lap one. Follows the car across the line, both ways.
      let now = Math.floor(before / track.length) * track.length + spot;
      if (now - before > track.length / 2) now -= track.length;
      if (before - now > track.length / 2) now += track.length;
      car.along = now;
      // A new lap counts only for road not driven before: turning back over the line gives nothing.
      if (now > car.best) car.best = now;
      const lap = Math.floor(car.best / track.length);
      if (lap > car.lap && !car.finished) {
        const time = race.clock - car.lapAt;
        car.lap = lap;
        car.lapAt = race.clock;
        if (!car.bestLap || time < car.bestLap) car.bestLap = time;
        if (lap >= laps) { car.finished = race.clock; race.events.push({ type: 'finish', id: car.id, time: race.clock }); }
        else race.events.push({ type: 'lap', id: car.id, lap: lap + 1, time });
      } else if (car.lap === 0 && before < 0 && now >= 0) car.lapAt = Math.min(car.lapAt, race.clock);
      const facing = Math.sin(car.h) * p.tx + Math.cos(car.h) * p.tz;
      car.wrong = facing < -0.3 && car.u > 3 ? car.wrong + DT : 0;
    }

    function step() {
      if (race.phase === 'grid') {
        race.countdown -= DT;
        if (race.countdown <= 0) { race.phase = 'race'; race.events.push({ type: 'go' }); }
      } else race.clock += DT;
      const racing = race.phase !== 'grid';
      for (const car of race.cars) {
        const w = car.was;
        w.x = car.x; w.y = car.y; w.z = car.z; w.h = car.h;
        if (!racing) { car.throttle += (car.input.throttle - car.throttle) * 0.2; car.at ??= 0; continue; }
        // Nobody holds this phone any more, or the race is run: the computer drives.
        car.away = !car.bot && race.clock - car.heard > NOBODY_S && race.clock > NOBODY_S;
        const self = car.bot || car.away || car.finished;
        const wish = self ? car.driver(car, race.cars) : car.input;
        const ahead = wish === car.input && wish.rate ? wish.rate * Math.min(0.08, race.clock - car.heard + 0.03) : 0;
        input.steer = clamp(wish.steer + ahead, -1, 1); input.brake = wish.brake; input.throttle = car.finished ? wish.throttle * 0.6 : wish.throttle;
        tow(car);
        const mark = race.events.length;
        car.step(input, track.ground, race.events);
        for (let i = mark; i < race.events.length; i++) race.events[i].id = car.id;
        walls(car);
        progress(car);
        const pushing = input.throttle > 0.25 || input.brake > 0.25;
        car.stuck = pushing && car.speed() < 1.4 ? car.stuck + DT : Math.max(0, car.stuck - DT * 3);
        if (car.stuck > STUCK_S || car.wrong > 3.5) putBack(car);
      }
      if (!racing) return;
      for (let i = 0; i < race.cars.length; i++) for (let k = i + 1; k < race.cars.length; k++) bump(race.cars[i], race.cars[k]);
      race.order = race.cars.slice().sort((a, b) => (a.finished && b.finished ? a.finished - b.finished : a.finished ? -1 : b.finished ? 1 : b.along - a.along));
      race.order.forEach((car, i) => { car.place = i + 1; });
    }

    /** Moves the race on by dt seconds and returns what happened. race.mix is how far between two steps the picture is. */
    race.advance = dt => {
      race.events = [];
      left += Math.min(dt, 0.1);
      while (left >= DT) { left -= DT; step(); }
      race.mix = left / DT;
      return race.events;
    };
    race.mix = 0;
    race.order = race.cars.slice();
    return race;
  }

  window.SH_RACE = { createRace, createDriver, COUNTDOWN };
})();
