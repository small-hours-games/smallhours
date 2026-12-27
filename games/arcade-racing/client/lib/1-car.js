// Small Hours Racing: how a car drives. No drawing here, so tests can run laps by the thousand.
//
// The car is a body on four tyres. Every step works out, for each wheel, how much weight it carries
// (braking loads the front, cornering the outside), how far it slides, and what grip is left when
// braking or driving already uses some of it. Drifting is not a special mode: braking while turning
// takes grip from the rear and it lets go. Three aids make that fun with a phone, and all are in AID.
//
// Axes: x and z on the ground, y up. Heading h turns forward (0,0,1) towards +x, which is LEFT.
// u = speed forwards, v = speed to the left, r = turning speed to the left. steer: -1 left .. 1 right.
(function () {
  'use strict';

  const G = 9.81, DT = 1 / 120;
  const CAR = {
    mass: 1150, inertia: 1750, front: 1.22, rear: 1.32, track: 1.62, cg: 0.32,
    halfL: 2.05, halfW: 0.92,
    power: 285e3, pull: 10800, drag: 1.28, roll: 190, brake: 17800, reverse: 5200,
    grip: 1.62,                // tyres of a cartoon car: about one and a half times real road tyres
    bite: 1.9,                 // and that much more of it sideways: it turns harder than it brakes
    lock: 0.58,                // most the front wheels turn, radians
    boost: 6200,
  };
  const AID = {
    counter: 0.78,             // the front wheels follow the slide by themselves, as castor does, only more
    counterFrom: 0.05, counterFull: 0.2,
    spinFrom: 0.72, spinHold: 9,  // past this angle the car is held back from spinning round
    rearBrake: 0.3, rearBrakeTurn: 0.34,   // share of the braking at the rear: straight on, and more with the wheel turned
    rearSure: 1.16, rearLoose: 0.86,   // grip of the rear against the front: planted, and once it has been provoked
    angle: 0.2, angleTurn: 0.47,       // angle of a drift: a little turn of the wheel holds a small one, full lock a big one
    turnIn: 11, turnMost: 2.5,         // while the rear grips the car turns as fast as the wheel asks: how firmly, and the limit (rad/s)
    hold: 26, calm: 7,                 // how firmly it does
    slideKeep: 0.55,           // how much of the speed a drift would cost is given back while on the throttle
  };
  const SURFACE = {
    road: { grip: 1, drag: 0 }, kerb: { grip: 0.94, drag: 0 },
    grass: { grip: 0.62, drag: 0.22 }, ice: { grip: 0.62, drag: 0 },
  };
  // The boost after a drift, by level: the charge it takes, its seconds and its push. A good drifter must beat a clean
  // driver (the owner's rule), so levels 2 and 3 give much; level 1 is mild, because beginners get it by accident.
  // It pushes only with the throttle down and off the brake, and fades out at the top speed (fade, m/s).
  const DRIFT = { from: 0.17, keep: 0.09, speed: 11, tiers: [0.8, 1.5, 2.4], gives: [0.9, 1.6, 2.4], push: [9000, 16000, 21000], fade: [58, 70] };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ramp = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /** Sideways grip for a slip angle: 1 at the best angle (about 8 degrees), then a gentle fall. */
  function tyre(slip) {
    const s = Math.abs(slip) / 0.14;
    const g = s < 1 ? s * (1.5 - 0.5 * s * s) : 0.84 + 0.16 / (1 + (s - 1) * (s - 1) * 0.55);
    return slip < 0 ? -g : g;
  }

  function createCar(spec) {
    const c = Object.assign({}, CAR, spec);
    const base = c.front + c.rear;
    const WX = [c.front, c.front, -c.rear, -c.rear], WY = [c.track / 2, -c.track / 2, c.track / 2, -c.track / 2];
    const still = c.mass * G / 4;

    const car = {
      spec: c,
      x: 0, y: 0, z: 0, h: 0, u: 0, v: 0, r: 0, vy: 0,
      turn: 0,                       // where the front wheels point, radians, left is positive
      ax: 0, ay: 0,                  // felt acceleration, smoothed as the springs smooth it
      pitch: 0, roll: 0, pitchV: 0, rollV: 0, lift: 0,   // of the body on its springs, for the picture
      air: false, airTime: 0, landed: 0,
      wheels: [0, 1, 2, 3].map(() => ({ load: still, slide: 0, surface: 'road', spin: 0, locked: false })),
      drift: { on: false, side: 0, time: 0, charge: 0, tier: 0, angle: 0, push: 0 },
      boost: 0, reverse: false, stopped: 0, tow: 0,
      loose: 0,                      // 0 the rear grips, 1 it has been made to slide
      throttle: 0, brake: 0, steer: 0, clock: 0,
    };

    car.speed = () => Math.hypot(car.u, car.v);

    /** Puts the car somewhere, standing still. */
    car.place = (x, y, z, h) => {
      Object.assign(car, { x, y, z, h, u: 0, v: 0, r: 0, vy: 0, turn: 0, ax: 0, ay: 0, pitch: 0, roll: 0, pitchV: 0, rollV: 0, lift: 0, air: false, airTime: 0, landed: 0, boost: 0, reverse: false, stopped: 0, loose: 0, hop: 0 });
      Object.assign(car.drift, { on: false, side: 0, time: 0, charge: 0, tier: 0, angle: 0, push: 0 });
    };

    function drifting(events) {
      const d = car.drift, slide = car.u > 3 ? Math.atan2(car.v, car.u) : 0, size = Math.abs(slide);
      d.angle = slide;
      const starts = size > DRIFT.from && car.u > DRIFT.speed && !car.air;
      const keeps = d.on && size > DRIFT.keep && car.u > DRIFT.speed * 0.7;
      if (starts || keeps) {
        const side = slide > 0 ? 1 : -1;
        if (!d.on || side !== d.side && size > DRIFT.from) { d.on = true; d.side = side; d.time = 0; }
        d.time += DT;
        // A bigger angle and more speed charge faster, up to a point.
        d.charge += DT * (0.55 + ramp(size, DRIFT.from, 0.5) * 0.75) * (0.6 + ramp(car.u, 11, 34) * 0.6);
        d.tier = d.charge > DRIFT.tiers[2] ? 3 : d.charge > DRIFT.tiers[1] ? 2 : d.charge > DRIFT.tiers[0] ? 1 : 0;
        d.rest = 0;
      } else if (d.on || d.charge) {
        // A flick from one side to the other keeps the charge; straight driving cashes it in.
        d.on = false;
        d.rest = (d.rest || 0) + DT;
        if (d.rest > (Math.abs(car.steer) > 0.75 && car.loose > 0 ? 0.6 : 0.22)) {
          if (d.tier) { car.boost = Math.max(car.boost, DRIFT.gives[d.tier - 1]); d.push = Math.max(d.push, DRIFT.push[d.tier - 1]); events?.push({ type: 'boost', tier: d.tier }); }
          d.charge = d.tier = d.time = d.rest = 0;
        }
      }
    }

    /**
     * One step of DT seconds. input: { steer, throttle, brake } (-1..1, 0..1, 0..1).
     * ground(x, z, car) -> { y, slope, bank, surface } under a point; events collects { type }.
     */
    car.step = (input, ground, events) => {
      car.clock += DT;
      const steer = clamp(input.steer || 0, -1, 1), throttle = clamp(input.throttle || 0, 0, 1), brake = clamp(input.brake || 0, 0, 1);
      car.steer = steer;
      const sin = Math.sin(car.h), cos = Math.cos(car.h), fast = Math.abs(car.u);

      // Standing still with the brake held is reverse gear.
      if (fast < 0.6 && brake > 0.15 && throttle < 0.05) car.stopped += DT; else if (!car.reverse) car.stopped = 0;
      if (car.stopped > 0.28) car.reverse = true;
      if (car.reverse && (throttle > 0.05 || brake < 0.05)) { car.reverse = false; car.stopped = 0; }
      car.throttle += (throttle - car.throttle) * 0.22;
      car.brake += (brake - car.brake) * 0.3;

      // --- Steering. Full lock asks for the most the tyres can give at this speed, never more, so the
      // whole turn of the phone is useful at any speed.
      const slide = fast > 2 ? Math.atan2(car.v, fast) : 0;
      const limit = Math.min(c.lock, 0.12 + base * c.grip * c.bite * G / Math.max(20, car.u * car.u));
      const follow = AID.counter * ramp(Math.abs(slide), AID.counterFrom, AID.counterFull) * (car.u > 0 ? 1 : 0);
      const want = clamp(-steer * limit + slide * follow, -c.lock, c.lock);
      car.turn += clamp((want - car.turn) * 0.45, -0.12, 0.12);

      // --- Ground
      const under = ground(car.x, car.z, car);
      const floor = under.y;
      if (car.air) {
        car.vy -= G * 1.25 * DT;
        car.y += car.vy * DT;
        car.airTime += DT;
        if (car.y <= floor) {
          car.landed = clamp((under.slope * car.u - car.vy) / 9, 0, 1);
          car.y = floor; car.air = false;
          car.pitchV -= car.landed * 1.2;
          if (car.airTime > 0.15) events?.push({ type: 'land', power: car.landed });
          car.airTime = 0;
        }
      } else {
        const climb = under.slope * car.u;
        // The road falls away faster than the car can: it flies.
        if (climb < car.vy - G * 1.25 * DT - 0.03 && car.u > 14) { car.air = true; car.y += (car.vy -= G * 1.25 * DT) * DT; }
        else { car.vy = climb; car.y = floor; }
      }

      // --- Weight on each wheel
      const along = c.mass * car.ax * c.cg / base / 2, across = c.mass * car.ay * c.cg / c.track / 2;
      const steering = Math.abs(steer) * ramp(car.u, 6, 14);
      const stop = car.reverse ? 0 : brake * c.brake;
      // Braking while turning lets the rear go, and so does a full boot of throttle in a slow, tight turn.
      const provoke = Math.max(ramp(brake * steering, 0.12, 0.45), ramp(throttle * Math.abs(steer), 0.75, 1) * (1 - ramp(car.u, 9, 15)) * ramp(car.u, 4, 7) * 0.8);
      const size0 = Math.abs(slide), kept = car.drift.on && size0 > DRIFT.keep && (throttle > 0.2 || size0 > 0.3) && steer * slide > 0.05 * size0;
      if (provoke > car.loose) car.loose += (provoke - car.loose) * 0.16;
      // Thrown over to the other side with full opposite lock, the tail stays loose on its way.
      else if (!kept) car.loose = Math.max(0, car.loose - DT * (car.drift.charge > 0 && throttle > 0.2 && Math.abs(steer) > 0.75 && steer * slide < 0 ? 0.5 : 2.6));
      const rearShare = AID.rearBrake + AID.rearBrakeTurn * steering;
      const drive = car.reverse ? -brake * c.reverse * (car.u < -9 ? 0 : 1) : throttle * Math.min(c.pull, c.power / Math.max(8, fast)) * (car.u < -0.5 ? 1.6 : 1);
      const push = car.boost <= 0 ? 0 : car.drift.push ? car.drift.push * throttle * (1 - brake) * (1 - ramp(car.u, DRIFT.fade[0], DRIFT.fade[1])) : c.boost;

      const ay0 = car.ay;
      let fx = 0, fy = 0, spin = 0, dragging = 0;
      for (let i = 0; i < 4; i++) {
        const w = car.wheels[i], front = i < 2, lx = WX[i], ly = WY[i];
        w.load = car.air ? 0 : Math.max(still * 0.12, c.mass * G * (front ? c.rear : c.front) / base / 2 + (front ? -along : along) + (ly > 0 ? -across : across));
        const at = ground(car.x + sin * lx + cos * ly, car.z + cos * lx - sin * ly, car, true);
        w.surface = at.surface;
        const s = SURFACE[at.surface] || SURFACE.road;
        dragging += s.drag * w.load;
        // Speed of the tyre over the ground, turned into the wheel's own direction
        const px = car.u - car.r * ly, py = car.v + car.r * lx, a = front ? car.turn : 0, ca = Math.cos(a), sa = Math.sin(a);
        const roll = px * ca + py * sa, side = py * ca - px * sa;
        const slip = Math.atan2(side, Math.max(3, Math.abs(roll)));
        const sure = front ? 1 : (AID.rearSure + ramp(car.u, 36, 56) * 0.16) * (1 - car.loose) + AID.rearLoose * car.loose;
        const hold = c.grip * sure * s.grip * w.load * (1.06 - 0.06 * w.load / still);
        // Rear wheels drive; both ends brake. Never brake through zero.
        let asks = front ? 0 : drive / 2;
        const stopping = Math.min(stop * (front ? 1 - rearShare : rearShare) / 2, c.mass / 4 * Math.abs(roll) / DT * 0.5);
        asks -= Math.sign(roll) * stopping;
        const most = front ? 0.86 * hold : 0.98 * hold;     // the front keeps some grip for steering, as with ABS
        const used = hold > 0 ? Math.abs(asks) / hold : 0;
        const gives = clamp(asks, -most, most);
        // What is left for holding the line. Spinning or locked rear wheels keep about a third.
        const left = front ? Math.sqrt(1 - Math.min(0.8, used * used * 0.8)) : Math.sqrt(1 - Math.min(0.9, used * used * (0.22 + 0.6 * car.loose)));
        const holds = -hold * c.bite * (1 - (0.3 + 0.12 * (1 - ramp(car.u, 14, 25))) * car.loose) * left * tyre(slip);
        w.locked = used > 0.98;
        w.slide = car.air ? 0 : Math.min(1, Math.max(ramp(Math.abs(slip), 0.13, 0.42), w.locked ? ramp(used, 0.98, 1.5) * 0.8 : 0)) * ramp(Math.abs(px) + Math.abs(py), 2, 9);
        w.spin = roll;
        const wx = gives * ca - holds * sa, wy = gives * sa + holds * ca;
        fx += wx; fy += wy;
        spin += lx * wy - ly * wx;
      }
      if (car.air) { fx = fy = spin = 0; }

      // --- Air, rolling, slopes and boost
      const towed = 1 - 0.42 * car.tow;
      fx -= c.drag * towed * car.u * fast + (car.air ? 0 : clamp(car.u * 200, -c.roll, c.roll) + clamp(car.u * 900, -1, 1) * dragging * (0.45 + 0.1 * fast));
      fy -= c.drag * 1.4 * car.v * Math.abs(car.v);
      if (!car.air) {
        fx += push - c.mass * G * under.slope * 0.85;
        fy -= c.mass * G * under.bank;
        // Sliding sideways eats speed. On the throttle a good part of it comes back: a drift is quick.
        const size = Math.abs(slide);
        if (car.u > 8 && size > 0.1) fx += AID.slideKeep * throttle * c.mass * c.grip * G * Math.sin(Math.min(size, 0.7)) * 0.62;
        // In a drift the steering sets the angle: turn in for more, straighten or steer out to end it.
        if (car.drift.on && car.loose > 0.05 && car.u > 5) {
          const side = Math.sign(slide), into = steer * side, power = 0.45 + 0.55 * throttle;
          const wants = ramp(into, 0.02, 0.14) * (AID.angle + AID.angleTurn * into) * power;
          const grows = (car.r - ay0 / Math.max(6, car.u)) * -side;    // how fast the angle is opening
          spin -= side * c.inertia * car.loose * ((wants - size) * AID.hold - grows * AID.calm) * ramp(car.u, 5, 12);
        }
        if (size > AID.spinFrom && car.u > 4) {
          const over = size - AID.spinFrom, away = Math.sign(car.r) === -Math.sign(slide) ? 1 : 0.25;
          spin -= c.inertia * car.r * AID.spinHold * Math.min(1, over * 3) * away;
          spin += c.inertia * Math.sign(slide) * Math.min(1, over * 2) * 7;
        }
      }
      spin -= c.inertia * car.r * (car.air ? 0.6 : 0.9);
      // The whole wheel counts: half the wheel is half of what the tyres can do at this speed.
      if (!car.air && car.u > 3) {
        const holdsRoad = (SURFACE[car.wheels[0].surface] || SURFACE.road).grip * (1 - 0.45 * brake);
        const asked = -steer * Math.min(AID.turnMost, 0.88 * c.bite * c.grip * G * holdsRoad / car.u, car.u / 6);
        spin += c.inertia * (asked - car.r) * AID.turnIn * (1 - Math.max(car.loose, provoke)) * (car.drift.on ? 1 - ramp(car.loose, 0, 0.25) : 1) * ramp(car.u, 3, 7);
      }

      const ax = fx / c.mass, ay = fy / c.mass;
      car.u += (ax + car.r * car.v) * DT;
      car.v += (ay - car.r * car.u) * DT;
      car.r = clamp(car.r + spin / c.inertia * DT, -4.2, 4.2);
      if (fast < 0.35 && throttle < 0.03 && !car.reverse) { car.u *= 0.9; car.v *= 0.8; car.r *= 0.8; }
      car.h += car.r * DT;
      car.x += (Math.sin(car.h) * car.u + Math.cos(car.h) * car.v) * DT;
      car.z += (Math.cos(car.h) * car.u - Math.sin(car.h) * car.v) * DT;

      // Weight takes a moment to move: this is what makes a flick work.
      car.ax += (ax - car.ax) * 0.085;
      car.ay += (ay - car.ay) * 0.085;
      // The body on its springs
      car.pitchV += ((-car.ax * 0.0072 - car.pitch) * 95 - car.pitchV * 11) * DT;
      car.rollV += ((car.ay * 0.0062 - car.roll) * 95 - car.rollV * 11) * DT;
      car.pitch += car.pitchV * DT;
      car.roll += car.rollV * DT;

      if (car.boost > 0) car.boost = Math.max(0, car.boost - DT); else car.drift.push = 0;
      drifting(events);
    };
    return car;
  }

  window.SH_RACE_CAR = { createCar, tyre, CAR, AID, DRIFT, SURFACE, DT, G, clamp, ramp };
})();
