// Small Hours Ping Pong: the hand that carries a racket on the TV. A phone knows how it is turned but
// not where it is, so the racket glides to the ball by itself and the player's turning is added on top.
(function () {
  'use strict';

  const { turn } = window.SH_PONG_RACKET;
  const BLADE_UP = 0.29;            // from the hand to the middle of the blade, as drawn
  const BLADE_R = 0.14;
  const HOME = { x: 0.12, y: 1.0, z: 1.72 };

  function createHand() {
    let lean = null, base = [HOME.x, HOME.y - BLADE_UP, HOME.z];
    const h = { at: base, blade: [HOME.x, HOME.y, HOME.z], home: HOME };
    /** The side of the body the racket waits on. */
    h.setLeft = left => { h.home = left ? { ...HOME, x: -HOME.x } : HOME; };
    /** Moves the blade towards `to`, sideways at most `fastest` m/s. pose: { q, p } from the phone. */
    h.move = function (dt, pose, to, fastest) {
      const arm = turn(pose.q, [0, BLADE_UP, 0]), k = 1 - Math.exp(-dt * 11), most = (fastest || 9) * dt;
      // Only the slow part of the turning is taken back, so that a swing is seen as a swing.
      lean = lean ? lean.map((v, i) => v + (arm[i] - v) * (1 - Math.exp(-dt * 4))) : arm.slice();
      const goal = [to.x - lean[0], to.y - lean[1], to.z - lean[2]];
      base = base.map((v, i) => v + Math.max(-most, Math.min(most, (goal[i] - v) * k)));
      h.at = base.map((v, i) => v + pose.p[i] * 0.8);
      h.blade = h.at.map((v, i) => v + arm[i]);
    };
    /** Where the racket itself was carried to, without the player's own turning. */
    h.reach = () => base[0] + (lean ? lean[0] : 0);
    return h;
  }

  window.SH_PONG_HAND = { createHand, BLADE_UP, BLADE_R, HOME };
})();
