// Small Hours Racing: a race. Cars on a track: walls, bumps between cars, slipstream, laps, places and
// the computer's driving. Steps of a fixed length, so a slow picture never changes how a car drives.
//
// Events, all with the id of the car: go, start { quality: perfect | good | early }, lap, finish, wall, bump { other },
// boost { tier }, land, slipstream, overtake { other } (people only), beam, putBack.
(function () {
  'use strict';

  const { createCar, DT, G, clamp, ramp } = window.SH_RACE_CAR;
  const COUNTDOWN = 3, STUCK_S = 1.6, WRONG_S = 2.5, NOBODY_S = 1.2;
  // The start: seconds before GO that the throttle was pressed, and what it gives. Earlier than `good` spins the wheels.
  const START = { perfect: 0.4, good: 0.85, late: 0.1, boost: { perfect: 0.75, good: 0.35 }, spin: 0.6 };
  const GHOST_S = 1.6;                                 // no bumps after being put back
  const BEAM = { lasts: 0.9, again: 6, high: 7, warn: 1.5, grace: 0.3 };
  const GRID_BACK = 7.5, GRID_SIDE = 3.1;

  function seeded(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  // The computer's drivers. room: metres it leaves to a car it passes; block: gets in the way of who is behind;
  // tow: sits in the slipstream before it passes; drift: throws the car into the longer bends for the boost;
  // roam: metres it wanders across the road; wits: how it drives against its skill.
  const STYLES = {
    calm: { room: 3.1, roam: 0.5, wits: 0.98 },
    wild: { room: 2.6, roam: 1.2, wits: 1, drift: true },
    block: { room: 2.8, roam: 0.4, wits: 0.99, block: true },
    slip: { room: 2.7, roam: 0.5, wits: 1, tow: true },
    racer: { room: 2.7, roam: 0.8, wits: 1 },
  };
  const ORDER = ['wild', 'block', 'slip', 'calm', 'racer'];
  // Where a computer car likes to be against the person it races: metres ahead.
  const HOMES = [35, 12, -4, -14, -30];

  /** A driver for a car without a person. skill: about 0.8 (calm) to 1 (as fast as the track allows). */
  function createDriver(track, skill, rand, name) {
    const S = track.samples, style = STYLES[name] || STYLES.racer, lane = (rand() - 0.5) * 0.9, late = rand() * 0.3;
    const out = { steer: 0, throttle: 0, brake: 0 };
    let weave = rand() * 9, line = null, side = 0, sideFor = 0, guard = 0, tick = 0, top = 90;
    let slide = null, slideFor = 0, slideRest = 2, thinks = null, sleepy = false;
    const at = (car, metres) => S[track.wrap((car.at || 0) + Math.round(metres / track.gap))];
    /** Metres along the road from this car to another place on the lap, the short way round. */
    function ahead(car, i) {
      let d = (i - (car.at || 0)) * track.gap;
      d -= Math.round(d / track.length) * track.length;
      return d;
    }

    /** The highest speed now that still lets it brake for every bend ahead. */
    function limit(car, pace) {
      const good = Math.min(1.13, skill * style.wits * pace);
      let most = pace < 1 ? 62 * pace * pace : 90;
      for (let d = 0; d < 130; d += track.gap * 3) {
        const p = at(car, d), corner = Math.sqrt(car.spec.grip * car.spec.bite * G * 0.55 * good * good / Math.max(0.0022, Math.abs(p.bend)));
        most = Math.min(most, Math.sqrt(corner * corner + 2 * 9.5 * Math.min(1, good) * d));
      }
      return most;
    }

    /** About the most speed that a sliding car holds through the bends of the next metres. */
    function holds(car, metres) {
      let most = 0.004;
      for (let d = 0; d < metres; d += track.gap * 2) most = Math.max(most, Math.abs(at(car, d).bend));
      return Math.sqrt(22 * (1 / most + 4)) * (0.4 + 0.6 * skill);
    }

    /** A drift through a bend that is long enough for it: in with the brake, held with the wheel, out before the bend ends. */
    function drifts(car, turn, near, busy) {
      slideFor += DT; slideRest -= DT;
      const u = car.u;
      if (!slide) {
        if (slideRest > 0 || near || busy || u < 16 || u > 40 || car.air || car.beam > 0) return false;
        const p = at(car, u * 0.25), way = Math.sign(p.bend);
        let angle = 0;
        const most = holds(car, u * 1.3);
        if (u > most + 4 * ramp(most, 21.5, 24.5)) return false;     // brake first, throw it in when it fits
        for (let d = 0; d < u * 1.5; d += track.gap * 2) { const q = at(car, d); if (d < u * 1.2 && q.bend * way < 0.008) return false; angle += q.bend * way * track.gap * 2; }
        if (angle < 0.75) return false;
        slide = { way, hold: false }; slideFor = 0;
      }
      const { way } = slide, angle = -car.drift.angle * way;
      let left = 0;
      for (let d = 0; d < u * 0.7; d += track.gap * 2) left += at(car, d).bend * way * track.gap * 2;
      const over = slide.hold ? left < 0.16 || angle < 0.08 && slideFor > 0.7 || car.off * way > at(car, 0).half - 1.2 : slideFor > 0.6;
      if (over || near && slideFor > 0.5 && !slide.hold || u < 12) { slide = null; slideRest = 1.5; return false; }
      if (!slide.hold && angle > 0.2) slide.hold = true;
      if (!slide.hold) { out.steer += (-way - out.steer) * 0.3; out.brake = 0.75; out.throttle = 0; return true; }
      // The wheel sets the angle and the angle the bend. It looks along the way the car moves, not where it points.
      const err = (turn - car.drift.angle) * way;
      out.steer += (-way * clamp(0.5 + err * 2.6, 0.14, 1) - out.steer) * 0.2;
      const spare = holds(car, u) - u;
      out.throttle = clamp(0.75 + spare * 0.12, 0.25, 1);
      out.brake = spare < -2 ? 0.45 : 0;
      if (-car.off * way > at(car, 0).half - 1) { out.throttle = 0.3; out.brake = Math.max(out.brake, 0.3); }   // running wide
      return true;
    }

    return function drive(car, cars, race) {
      weave += DT; sideFor -= DT; guard -= DT;
      const u = Math.max(4, car.u), pace = car.pace ?? 1;
      if (tick++ % 4 === 0) top = limit(car, pace);
      // Aim at a point further ahead the faster it goes, on the inside of the bend that comes.
      const reach = 6 + u * 0.55, aim = at(car, reach), edge = aim.half - 1.4, mine = car.off ?? 0;
      let most = top, near = false, tow = null;
      let off = clamp(clamp(aim.bend * 60, -1, 1) * (aim.half - 2.4) * 0.75 + lane * 3 + Math.sin(weave * 0.35) * style.roam, -aim.half + 1.8, aim.half - 1.8);

      // The car it would reach first, and whoever is right behind.
      let block = null, gap = 99, soon = 99, behind = null, tail = 16;
      for (const o of cars) {
        if (o === car || o.ghost > 0 || Math.abs(o.y - car.y) > 3) continue;
        const d = ahead(car, o.at || 0), closing = car.u - o.u;
        if (Math.abs(d) < 7.5 && Math.abs(o.off - mine) < 4.5) near = true;
        if (d > 0 && d < clamp(9 + closing * 2.2, 11, 80) && (d > 7 ? Math.abs(o.off - mine) < 6 || d < 20 : Math.abs(o.off - mine) < 2.1)) { const t = d / Math.max(2, closing + 2); if (t < soon) { soon = t; gap = d; block = o; } }
        if (style.tow && d > 7 && d < 40 && o.u > 16 && Math.abs(aim.bend) < 0.012 && o.u > car.u - 5) { tow = o; off = clamp(o.off, -edge, edge); }
        if (d < -4.5 && -d < tail && o.u > car.u - 1) { tail = -d; behind = o; }
      }
      if (style.block && behind && Math.abs(aim.bend) < 0.02) {
        // In the way for a moment, then it lets go: hard to pass, not impossible.
        if (guard < -4.5) guard = 2.4;
        if (guard > 0) off = clamp(behind.off, -edge, edge);
      }
      if (block && !(tow === block && gap > 9)) {
        const o = block, room = style.room;
        if (sideFor < 0) side = 0;
        if (side || o.off > Math.min(mine, off) - room && o.off < Math.max(mine, off) + room) {
          let cost = 99, pick = 0;
          for (const k of [1, -1]) {
            const to = o.off + k * room;
            if (Math.abs(to) > edge + 0.5) continue;
            const over = Math.abs(to - mine);
            let c = over + Math.abs(to - off) * 0.3 - (k === side ? 4 : 0) + (over > 1 && over / 7 + 0.3 > gap / Math.max(1, car.u - o.u) ? 7 : 0);   // no time to cross over
            for (const x of cars) if (x !== car && x !== o && Math.abs(x.off - to) < 2.3) { const d = ahead(car, x.at || 0); if (Math.abs(d) < 7 || d > 0 && d < gap + 12 && x.u < o.u + 6) c += 9; }
            if (c < cost) { cost = c; pick = k; }
          }
          if (pick && cost < 12) { if (pick !== side) sideFor = 1.4; side = pick; off = pick > 0 ? Math.max(off, o.off + room) : Math.min(off, o.off - room); }
          else most = Math.min(most, o.u + (gap - 7) * 0.6);
        }
      }
      // A light beam that will be on when it gets there: round it, unless it is not paying attention.
      if (race) for (const h of race.hazards) {
        const d = ahead(car, h.i);
        if (d < -h.radius || d > 25 + u * 1.6) continue;
        if (thinks !== h) { thinks = h; sleepy = rand() < 0.2; }
        const t = (race.clock + h.from + Math.max(0, d) / u) % h.every;
        if (sleepy || t < h.every - h.lasts - 0.4) continue;
        off = h.off > 0 ? Math.min(off, Math.max(-aim.half + 0.8, h.off - h.radius - 1.4)) : Math.max(off, Math.min(aim.half - 0.8, h.off + h.radius + 1.4));
      }
      // Whoever is alongside gets a car's width.
      for (const o of cars) {
        if (o === car || o.ghost > 0 || Math.abs(ahead(car, o.at || 0)) > 5 || Math.abs(o.y - car.y) > 3) continue;
        if (o.off > mine) off = Math.min(off, o.off - 2.4); else off = Math.max(off, o.off + 2.4);
      }
      off = clamp(off, -aim.half + 1, aim.half - 1);
      // Never into the back of anybody: brake when there is no way past, or no time left to take it.
      if (block) {
        const clear = Math.abs(block.off - mine), needs = 2.3 - clear, time = (gap - 4.5) / Math.max(1, car.u - block.u);
        if (Math.abs(block.off - off) < 2.1 && clear < 4 || needs > 0 && time < needs / 5 + 0.45) most = Math.min(most, gap < 6 ? block.u - 2 : Math.sqrt(Math.max(0, block.u) ** 2 + 16 * (gap - 6)));
      }
      if (line == null) line = mine;
      line += clamp(off - line, -7 * DT, 7 * DT);

      const tx = aim.x + aim.tz * line - car.x, tz = aim.z - aim.tx * line - car.z;
      let turn = Math.atan2(tx, tz) - car.h;
      turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
      if (style.drift && drifts(car, turn, near, soon < 2.5)) return out;
      const steer = clamp(-turn * 2.9 + car.r * 0.12, -1, 1), spare = most - car.u;
      out.steer += (steer - out.steer) * 0.16;
      out.throttle = spare > 0 ? clamp(0.35 + spare * 0.3, 0, 1) * (Math.abs(car.drift.angle) > 0.4 ? 0.6 : 1) : 0;
      out.brake = spare < -0.8 ? clamp(-spare * 0.16, 0, 1) : 0;
      if (race && race.clock < late) out.throttle = 0;
      if (Math.abs(turn) > 2 && car.u < 5) { out.throttle = 0.5; out.steer = turn > 0 ? -1 : 1; }
      return out;
    };
  }

  /** entries: [{ id, bot, skill, style }] in grid order. style: see STYLES; the computer's cars get different ones by themselves. */
  function createRace(track, entries, opts) {
    const laps = opts?.laps ?? 3, rand = seeded(opts?.seed ?? 1), solid = {}, input = { steer: 0, throttle: 0, brake: 0 };
    let left = 0, robots = 0, bandAt = 0;
    const race = { track, laps, clock: 0, countdown: opts?.countdown ?? COUNTDOWN, phase: 'grid', cars: [], order: [], events: [], hazards: [] };
    const lights = race.countdown >= 1;                // without a countdown there is no start to time

    race.cars = entries.map((e, i) => {
      const car = createCar(e.spec), putDown = car.place;
      const back = 8 + i * GRID_BACK, at = track.place(track.length - back, i % 2 ? -GRID_SIDE : GRID_SIDE);
      car.place(at.x, at.y, at.z, at.h);
      Object.assign(car, {
        id: e.id, index: i, bot: !!e.bot, at: at.i, lap: 0, along: -back, best: -back, finished: 0, place: i + 1, putBack: 0,
        input: { steer: 0, throttle: 0, brake: 0 }, heard: -99, away: false, stuck: 0, wrong: 0, lapAt: 0, bestLap: 0, hitAt: -9,
        was: { x: at.x, y: at.y, z: at.z, h: at.h },
        off: i % 2 ? -GRID_SIDE : GRID_SIDE,           // metres left of the middle
        pressed: -1, letGo: 99,                        // the throttle before GO, in seconds left; -1 is not pressed
        spin: 0, ghost: 0, beam: 0, beamAt: -99, streamAt: -99, streaming: false, pace: 1,
        style: e.bot ? e.style || ORDER[robots++ % ORDER.length] : 'racer',
      });
      car.reset = putDown;
      car.driver = createDriver(track, e.skill ?? 0.93, rand, car.style);
      return car;
    });

    const people = race.cars.filter(c => !c.bot), bots = race.cars.filter(c => c.bot);
    /** passed[person][car]: seconds this person has been on the other side of that car than `ahead` says. */
    const passed = people.map(p => race.cars.map(c => ({ ahead: p.index < c.index, time: 0 })));

    race.hazards = (track.map.hazards || []).map((d, i) => {
      const at = track.place(d.at * track.length, d.off || 0);
      return { type: d.type, x: at.x, y: at.y, z: at.z, h: at.h, i: at.i, off: d.off || 0, radius: d.radius, on: false, t: 0, warn: 0, every: d.every, lasts: d.lasts, from: i * 2.3 };
    });
    /** A hazard rests first, then acts. warn grows 0..1 just before it does. Only the clock of the race decides. */
    function hazards() {
      for (const h of race.hazards) {
        const rests = h.every - h.lasts, t = (race.clock + h.from) % h.every;
        h.on = t >= rests;
        h.t = h.on ? t - rests : t;
        h.warn = h.on ? 0 : clamp(1 - (rests - t) / BEAM.warn, 0, 1);
      }
    }

    /** Newest input from a person's phone.
     *  rate: how fast the wheel is being turned, a second; it bridges the moment until the next message. */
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
      if (a.ghost > 0 || b.ghost > 0) return;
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
      a.touched = b.touched = true;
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
      if (car.tow < 0.25) car.streaming = false;
      else if (car.tow > 0.6 && !car.streaming && race.clock - car.streamAt > 3) {
        car.streaming = true; car.streamAt = race.clock;
        race.events.push({ type: 'slipstream', id: car.id });
      }
    }

    /** In a light beam: the engine coughs and the wheel shakes for a moment, as much to one side as to the other. It cannot hit the same car again at once. */
    function beams(car) {
      if (car.beam > 0) car.beam = Math.max(0, car.beam - DT);
      if (car.ghost > 0 || race.clock - car.beamAt < BEAM.again) return;
      for (const h of race.hazards) {
        if (h.type !== 'beam' || !h.on || h.t < BEAM.grace) continue;
        const dx = car.x - h.x, dz = car.z - h.z;
        if (dx * dx + dz * dz > h.radius * h.radius || Math.abs(car.y - h.y) > BEAM.high) continue;
        car.beam = BEAM.lasts; car.beamAt = race.clock;
        race.events.push({ type: 'beam', id: car.id });
      }
    }

    /** What the race itself does to the pedals and the wheel. A car it leaves alone gets its input untouched. */
    function troubles(car) {
      if (car.spin > 0) { car.spin = Math.max(0, car.spin - DT); input.throttle *= 0.5; }
      if (car.beam > 0) {
        const k = Math.sin(Math.PI * car.beam / BEAM.lasts);
        input.throttle *= 1 - 0.8 * k;
        input.steer = clamp(input.steer + Math.sin((BEAM.lasts / 2 - car.beam) * 27) * 0.42 * k, -1, 1);
        if (car.u > 12) car.u -= car.u * 0.7 * k * DT;
      }
    }

    /** The throttle in the last moment before GO is a rocket start; much too early, the wheels spin. */
    function atLights(car) {
      const on = car.input.throttle > 0.3;
      // Letting go for a blink is still the same press, so drumming on the pedal does not help.
      if (on && car.pressed < 0) car.pressed = car.letGo - race.countdown < 0.3 ? car.first : race.countdown;
      if (on) car.first = car.pressed;
      else if (car.pressed >= 0) { car.pressed = -1; car.letGo = race.countdown; }
    }
    function launch(car, before) {
      const quality = before <= START.perfect ? 'perfect' : before <= START.good ? 'good' : 'early';
      if (quality === 'early') car.spin = START.spin; else car.boost = Math.max(car.boost, START.boost[quality]);
      race.events.push({ type: 'start', id: car.id, quality });
    }

    /** A person has really gained a place on somebody when it lasts for a second. */
    function overtakes() {
      people.forEach((p, k) => {
        if (p.finished) return;
        for (const c of race.cars) {
          const s = passed[k][c.index];
          if (c === p || c.finished) continue;
          const ahead = p.along > c.along;
          if (ahead === s.ahead) { s.time = 0; continue; }
          s.time += DT;
          if (s.time < 1) continue;
          s.ahead = ahead; s.time = 0;
          if (ahead && !p.away) race.events.push({ type: 'overtake', id: p.id, other: c.id });
        }
      });
    }

    /** Company for everybody: each computer car keeps an eye on one person, and hurries or takes it easy.
     *  It only drives better or worse; the car itself is the same as everybody's. */
    function company() {
      const who = people.filter(p => !p.away && !p.finished).sort((a, b) => a.along - b.along);
      bots.forEach((bot, k) => {
        let want = 1;
        if (who.length) {
          // The last person first, then the first one, then those between.
          const j = k % who.length, mate = who[j === 0 ? 0 : who.length - j], late = ramp(mate.along / (laps * track.length), 0.55, 0.95);
          const home = who.length === 1 ? HOMES[k % HOMES.length] : j === 0 ? -8 : 10 - 14 * Math.floor(k / who.length);
          const gap = bot.along - mate.along - (home > 0 ? home * (1 - 0.8 * late) : home);
          want = gap > 0 ? 1 - 0.52 * ramp(gap, 0, 62) : 1 + 0.3 * ramp(-gap, 5, 65);
        }
        bot.pace += clamp(want - bot.pace, -0.04, 0.04);
      });
    }

    /** Back on the road where it left it, facing the right way and rolling, in the lane with the most room. */
    function putBack(car) {
      const s = track.samples[car.at].s, side = Math.min(3.4, track.samples[car.at].half - 2);
      let best = 0, most = -1;
      for (const off of [0, side, -side]) {
        const p = track.place(s, off);
        let room = 12;
        for (const o of race.cars) if (o !== car) room = Math.min(room, Math.hypot(o.x - p.x, o.z - p.z));
        for (const h of race.hazards) room = Math.min(room, Math.max(0, Math.hypot(h.x - p.x, h.z - p.z) - h.radius));
        if (room > most + 0.5) { most = room; best = off; }
      }
      const at = track.place(s, best);
      car.reset(at.x, at.y, at.z, at.h);
      car.u = 9;
      car.at = at.i; car.off = best; car.stuck = car.wrong = car.tow = car.beam = car.spin = 0; car.putBack = race.clock; car.ghost = GHOST_S;
      Object.assign(car.was, { x: car.x, y: car.y, z: car.z, h: car.h });
      race.events.push({ type: 'putBack', id: car.id });
    }
    /** Solid again after a moment, but never inside another car. */
    function fade(car) {
      car.ghost -= DT;
      if (car.ghost > 0) return;
      car.ghost = 0;
      for (const o of race.cars) if (o !== car && Math.abs(o.y - car.y) < 1.6 && (o.x - car.x) ** 2 + (o.z - car.z) ** 2 < 20) car.ghost = DT;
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
      car.off = (car.x - p.x) * p.tz - (car.z - p.z) * p.tx;
      const facing = Math.sin(car.h) * p.tx + Math.cos(car.h) * p.tz;
      car.wrong = facing < -0.3 && car.u > 3 ? car.wrong + DT : 0;
    }

    const first = (a, b) => (a.finished && b.finished ? a.finished - b.finished : a.finished ? -1 : b.finished ? 1 : b.along - a.along || a.index - b.index);

    function step() {
      if (race.phase === 'grid') {
        race.countdown -= DT;
        if (lights) people.forEach(atLights);
        if (race.countdown <= 0) {
          race.phase = 'race'; race.events.push({ type: 'go' });
          for (const car of people) if (car.pressed >= 0) launch(car, car.pressed);
        }
      } else race.clock += DT;
      const racing = race.phase !== 'grid';
      if (racing) {
        hazards();
        if (bots.length && race.clock >= bandAt) { bandAt = race.clock + 0.25; company(); }
      }
      for (const car of race.cars) {
        const w = car.was;
        w.x = car.x; w.y = car.y; w.z = car.z; w.h = car.h;
        if (!racing) { car.throttle += (car.input.throttle - car.throttle) * 0.2; car.at ??= 0; continue; }
        // The message with a throttle pressed right on GO needs a moment to get here.
        if (lights && !car.bot && car.pressed < 0 && race.clock < START.late && car.input.throttle > 0.3) { car.pressed = 0; launch(car, car.letGo < 0.3 ? car.first : START.perfect + 0.01); }
        // Nobody holds this phone any more, or the race is run: the computer drives.
        car.away = !car.bot && race.clock - car.heard > NOBODY_S && race.clock > NOBODY_S;
        const self = car.bot || car.away || car.finished;
        const wish = self ? car.driver(car, race.cars, race) : car.input;
        const ahead = wish === car.input && wish.rate ? wish.rate * Math.min(0.08, race.clock - car.heard + 0.03) : 0;
        input.steer = clamp(wish.steer + ahead, -1, 1); input.brake = wish.brake; input.throttle = car.finished ? wish.throttle * 0.6 : wish.throttle;
        tow(car);
        beams(car);
        troubles(car);
        const mark = race.events.length;
        car.step(input, track.ground, race.events);
        for (let i = mark; i < race.events.length; i++) race.events[i].id = car.id;
        if (car.spin > 0) car.wheels[2].slide = car.wheels[3].slide = 1;
        walls(car);
        progress(car);
        if (car.ghost > 0) fade(car);
        const pushing = input.throttle > 0.25 || input.brake > 0.25;
        car.stuck = pushing && car.speed() < 1.4 ? car.stuck + DT : Math.max(0, car.stuck - DT * 3);
        if (car.stuck > STUCK_S || car.wrong > WRONG_S) putBack(car);
      }
      if (!racing) return;
      for (let i = 0; i < race.cars.length; i++) for (let k = i + 1; k < race.cars.length; k++) bump(race.cars[i], race.cars[k]);
      // Nobody is pushed through a wall.
      for (const car of race.cars) if (car.touched) { car.touched = false; walls(car); }
      race.order.sort(first);
      race.order.forEach((car, i) => { car.place = i + 1; });
      overtakes();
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

  window.SH_RACE = { createRace, createDriver, STYLES, COUNTDOWN };
})();
