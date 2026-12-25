// Small Hours Racing: the phone as a steering wheel. How far the phone is turned is known from two
// sensors: the angle to gravity never drifts but is slow and worthless when the phone lies flat, the
// gyro is instant but drifts. Together they give a wheel without delay that always finds its way back.
(function () {
  'use strict';

  const RAD = Math.PI / 180;
  const RANGES = [60, 90, 130];  // degrees to full lock; the player chooses, 90 to begin with
  const DEAD = 1.6 * RAD;        // hands are never quite still
  const STILL_S = 0.7;
  const near = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

  /** Small turns steer gently, so the car can be placed; the last part comes quickly. */
  function curve(angle, full) {
    const a = Math.abs(angle);
    if (a <= DEAD) return 0;
    const t = Math.min(1, (a - DEAD) / ((full || RANGES[1] * RAD) - DEAD));
    return Math.sign(angle) * (0.62 * t + 0.38 * t * t);
  }

  function createWheel() {
    const w = {
      side: 1,             // which long side is up: 1 the right one, -1 the left one
      angle: 0,            // how far the phone is turned, clockwise, radians
      middle: 0,           // the player's own straight ahead
      full: RANGES[1] * RAD, // turned this far is full lock
      ready: false, upright: false, flat: false, hasPose: false, still: 0,
    };
    let turned = 0;
    let at = null, gyroAt = null, last = null, gyro = 0, gyroSign = 1, agree = 0, chosen = false;

    /** deviceorientation. now in seconds. */
    w.orient = (e, now) => {
      if (e.beta == null || e.gamma == null) return;
      w.hasPose = true;
      const b = e.beta * RAD, g = e.gamma * RAD;
      // "Up" as the phone sees it: x to its right edge, y to its top edge
      const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b), size = Math.hypot(x, y);
      const dt = at === null ? 0 : Math.min(0.1, now - at);
      at = now;
      w.flat = size < 0.3;
      if (!chosen && size > 0.35 && Math.abs(x) > Math.abs(y) * 1.4) w.side = x > 0 ? 1 : -1;
      const seen = near(Math.atan2(y, x) - (w.side > 0 ? 0 : Math.PI));
      if (last === null) { last = seen; w.angle = seen; }
      // Does the gyro turn the way gravity says? Some phones report it the other way round.
      const moved = near(seen - last);
      last = seen;
      if (size > 0.5 && dt > 0 && Math.abs(moved) < 0.5) { agree = agree * 0.98 + moved / dt * gyro; if (agree < -3) { gyroSign = -gyroSign; agree = 0; } }
      const live = gyroAt !== null && now - gyroAt < 0.1;
      const trust = Math.min(1, Math.max(0, (size - 0.2) / 0.5));
      w.angle += near(seen - w.angle) * (live ? 1 - Math.exp(-dt * 5 * trust * trust) : size > 0.2 ? 1 - Math.exp(-dt * 28) : 0);
      w.angle = near(w.angle);
      w.upright = size > 0.35 && Math.abs(seen) < 28 * RAD;
      // Straight ahead: held sideways and still for a moment
      if (!w.ready) {
        w.still = w.upright && Math.abs(moved) < 0.02 ? w.still + dt : 0;
        if (w.still > STILL_S) w.centre();
      }
    };

    /** devicemotion: the turning speed around the axis out of the screen, degrees a second. */
    w.spin = (e, now) => {
      const rate = e.rotationRate && e.rotationRate.alpha;
      if (rate == null || !Number.isFinite(rate)) return;
      const dt = gyroAt === null ? 0 : Math.min(0.05, now - gyroAt);
      gyroAt = now;
      gyro = -rate * RAD * gyroSign;      // the axis points at the player: clockwise is negative
      if (w.hasPose) w.angle = near(w.angle + gyro * dt);
    };

    w.centre = () => { w.middle = Math.max(-0.4, Math.min(0.4, w.angle)); w.ready = chosen = true; };
    /** How far the wheel is turned from straight ahead. Past half a turn it stays on its own side. */
    w.turned = () => {
      if (!w.ready) return 0;
      const a = near(w.angle - w.middle);
      turned = Math.abs(turned) > 1.9 && Math.abs(a) > 1.9 && Math.sign(a) !== Math.sign(turned) ? a - Math.sign(a) * 2 * Math.PI : a;
      return turned;
    };
    /** -1 full left .. 1 full right */
    w.steer = () => curve(w.turned(), w.full);
    return w;
  }

  /**
   * How far the page must be turned (degrees, clockwise) to stand upright for someone holding the
   * phone with `side` up, when the browser itself has turned it by screenAngle.
   */
  function pageTurn(screenAngle, side) {
    const pageUp = 90 - screenAngle, wanted = side > 0 ? 0 : 180;
    return ((pageUp - wanted) % 360 + 540) % 360 - 180;
  }

  /** A pedal: where on its height the thumb is, 0 at the bottom. The outer parts are all or nothing. */
  function pedal(part) { return Math.max(0, Math.min(1, (part - 0.14) / 0.68)); }

  window.SH_RACE_WHEEL = { createWheel, curve, pageTurn, pedal, RANGES };
})();
