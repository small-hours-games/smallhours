// Small Hours Ping Pong: the hand that carries a racket on the TV. A phone knows how it is turned but
// not where it is, so the racket glides to the ball by itself and the player's turning is added on top.
(function () {
  'use strict';

  const { turn, mul, about, mix } = window.SH_PONG_RACKET;
  const BLADE_UP = 0.29;            // from the hand to the middle of the blade, as drawn
  const BLADE_R = 0.14;
  // As in real table tennis a player stands towards the backhand corner, with the forehand side open:
  // the body BODY_X from the middle of the table, the racket out on its own side. Mirrored for a left hand.
  const BODY_X = -0.28;
  const HOME = { x: 0.2, y: 1.0, z: 1.72 };

  // A swing carries the blade away from where the racket glided to. With a ball on its way at most CLOSE
  // (metres), or the racket is drawn far from the ball it hits; afterwards it swings out freely, up to FREE.
  const CLOSE = 0.1, FREE = 0.9, CLOSE_RATE = 9, FREE_RATE = 7;

  function createHand() {
    let most = FREE, lean = null, base = [HOME.x, HOME.y - BLADE_UP, HOME.z];
    const h = { at: base, blade: [HOME.x, HOME.y, HOME.z], home: HOME };
    /** The side of the body the racket waits on. */
    h.setLeft = left => { h.home = left ? { ...HOME, x: -HOME.x } : HOME; h.body = left ? -BODY_X : BODY_X; };
    h.body = BODY_X;
    /**
     * Moves the blade towards `to`, sideways at most `fastest` m/s. pose: { q, p } from the phone.
     * close: `to` is where a ball will be met, so the player's own swing stays near it.
     * Left out for a computer: its arm knows itself how far to reach.
     */
    h.move = function (dt, pose, to, fastest, close) {
      const arm = turn(pose.q, [0, BLADE_UP, 0]), k = 1 - Math.exp(-dt * 11), step = (fastest || 9) * dt;
      // Only the slow part of the turning is taken back, so that a swing is seen as a swing.
      lean = lean ? lean.map((v, i) => v + (arm[i] - v) * (1 - Math.exp(-dt * 4))) : arm.slice();
      const goal = [to.x - lean[0], to.y - lean[1], to.z - lean[2]];
      base = base.map((v, i) => v + Math.max(-step, Math.min(step, (goal[i] - v) * k)));
      most += ((close ? CLOSE : FREE) - most) * (1 - Math.exp(-dt * (close ? CLOSE_RATE : FREE_RATE)));
      const swing = arm.map((v, i) => v - lean[i] + pose.p[i] * 0.8), far = Math.hypot(swing[0], swing[1], swing[2]);
      const share = close === undefined ? 1 : most / Math.hypot(most, far);
      h.blade = base.map((v, i) => v + lean[i] + swing[i] * share);
      h.at = h.blade.map((v, i) => v - arm[i]);
    };
    /** Where the racket itself was carried to, without the player's own turning. */
    h.reach = () => base[0] + (lean ? lean[0] : 0);
    return h;
  }

  const LEAN = 0.2;                 // the tip leans out to the side that is played, radians
  const WIDE = 0.2;                 // and a racket that waits for the ball is held this much further out
  const NEAR = 0.55, FAR = 1.5;     // how far the ball is from the blade: closer than NEAR nothing is moved
  const SWINGS = 2.5;               // m/s at the blade
  const HOLD_S = 0.55;              // a stroke is seen to its end before the next side shows
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /**
   * Where the tip is drawn when the phone's points along `tip`. A racket drawn back points at the
   * player, and so at the camera, which looks down on it: seen like that its blade hangs below the
   * handle, as if held upside down. So on the picture the tip never sinks, and rises instead of
   * coming at the camera. Forwards, sideways and up it is drawn as it is held.
   */
  function shownTip(tip) {
    const back = clamp(tip[2] / 0.5, 0, 1), least = 0.04 + 0.5 * back * back * (3 - 2 * back), over = tip[1] - least;
    const y = least + (over + Math.sqrt(over * over + 0.004)) / 2, z = tip[2] > 0 ? tip[2] * 0.3 : tip[2], n = Math.hypot(tip[0], y, z);
    return [tip[0] / n, y / n, z / n];
  }
  /** The shortest turn from one direction to another. */
  function between(a, b) {
    const w = 1 + a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    if (w < 1e-4) return [1, 0, 0, 0];                         // straight down to straight up
    const q = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], w], n = Math.hypot(q[0], q[1], q[2], q[3]);
    return q.map(v => v / n);
  }

  /**
   * How a racket and its player look while playing forehand or backhand. Only for the picture: the
   * match never sees it, and with the ball close by the blade is drawn exactly where the match has it.
   */
  function createStance({ bot = false } = {}) {
    let hand = 1, out = 0, face = 0, side = 1, chosen = false, hold = 0, swung = 0, coil = 0, ready = 0;
    // wing: 1 forehand, -1 backhand, between them when neither. twist: the turn of the upper body.
    // stand: where the body is, sideways from the blade.
    const s = { wing: 0, q: null, at: [0, 0, 0], twist: 0, stand: 0, side: 'fh' };
    s.setLeft = left => { hand = left ? -1 : 1; };
    /** The ball was struck, or the phone was swung: now the side is known. */
    s.struck = wing => {
      if (!bot && wing) side = wing === 'bh' ? -1 : 1;
      hold = HOLD_S;
      swung = 1;
    };
    /** What the player seems to be getting ready for, -1..1. */
    function guess(pose, x) {
      const ball = clamp((x * hand - BODY_X) / 0.35, -1, 1);
      if (bot) {                                   // decides once for each ball
        if (!chosen) side = ball > -0.2 ? 1 : -1;
        return side;
      }
      // Drawn back for a forehand, the tip points out to the racket's side and the glass looks at the
      // table; for a backhand the tip points across the body and the glass looks away.
      // Once it swings the pose tells nothing more: the last guess stands until the stroke is known.
      if (Math.hypot(pose.v[0], pose.v[1], pose.v[2]) > SWINGS) return ready;
      const tip = turn(pose.q, [0, 1, 0]), glass = turn(pose.q, [0, 0, 1]);
      return ready = clamp((tip[0] * hand - glass[2] - 0.4) * 1.2 + ball * 0.5, -1, 1);
    }
    /**
     * body: the createHand() that carries the racket. x: where a ball that is on its way will be met,
     * or null. far: from the ball to the blade.
     */
    s.step = function (dt, pose, body, x, far) {
      hold = Math.max(0, hold - dt);
      let goal = 0;
      if (hold > 0) goal = side;
      else if (x != null) { goal = guess(pose, x); if (!bot && Math.abs(goal) > 0.2) side = Math.sign(goal); }
      chosen = x != null && hold === 0;            // during the hold no side was picked for this ball
      if (x == null) ready = 0;
      s.side = side > 0 ? 'fh' : 'bh';
      s.wing += (goal - s.wing) * (1 - Math.exp(-dt * 8));
      // Coming in close the way out shrinks with the distance; afterwards it grows back slowly.
      const room = clamp((far - NEAR) / (FAR - NEAR), 0, 1);
      out = Math.min(room, out + (room - out) * (1 - Math.exp(-dt * 4)));

      let q = pose.q;
      if (bot) {
        // The AI only knows a forehand: its backhand is the mirror image, with the other rubber.
        face += ((side < 0 ? 1 : 0) - face) * (1 - Math.exp(-dt * 12));
        q = mul(mix(q, [q[0], -q[1], -q[2], q[3]], face), about([0, 1, 0], Math.PI * face));
      }
      // Turned in the room, not in the hand, so that the player's own turning is still seen.
      const held = mul(about([0, 0, 1], -hand * s.wing * LEAN), q), tip = turn(held, [0, 1, 0]), shown = shownTip(tip);
      s.q = mul(between(tip, shown), held);
      // While the ball is far away the blade also goes where the drawn tip carries it.
      for (let i = 0; i < 3; i++) s.at[i] = body.blade[i] + ((shown[i] - tip[i]) * out - shown[i]) * BLADE_UP;
      s.at[0] += hand * s.wing * WIDE * out;

      // The body turns away with the racket, comes round with the stroke and is square again after it.
      swung = Math.max(0, swung - dt / HOLD_S);
      coil += ((swung > 0 ? -0.9 * swung : 1) - coil) * (1 - Math.exp(-dt * 16));
      s.twist = -hand * s.wing * 0.55 * coil;
      s.stand = -hand * (0.36 + 0.24 * s.wing);
    };
    return s;
  }

  window.SH_PONG_HAND = { createHand, createStance, BLADE_UP, BLADE_R, HOME, BODY_X };
})();
