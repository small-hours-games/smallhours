// Small Hours Ping Pong: trying the racket out. Hold it flat and a ball jumps on it, hold it up and
// balls come over the net to hit back. One player's own ball, seen from that player's end. No picture.
// They come to the forehand and the backhand in turns: lesson says which ('fh', 'bh' or null), and
// learned is true once a ball of each kind was hit with its own side of the racket.
(function () {
  'use strict';

  const { turn, faceOf } = window.SH_PONG_RACKET;
  const { TABLE, R, HOLD, clamp, fly, bounce, overTable, aimAt, shotFrom, tapUp, chase } = window.SH_PONG_BALL;
  const { createHand, BLADE_R, HOME } = window.SH_PONG_HAND;
  const HIT_FROM = 1.22, HIT_TO = 2.0;  // the ball can be struck between these
  const BEST_Z = 1.5, BACK_Z = 1.85;    // where the racket waits for it, and how far back it follows a late one
  const EARLY_S = 0.1;              // a swing this much too early is still going through when the ball comes
  const HELP = 0.7;
  const FLAT = 0.88;                // held flatter than this (28 degrees) the ball jumps on it; in reading it is steeper
  const WIDE = 0.32;                // how far to the side the balls come
  const TAKEOVER_S = 0.15;          // the real swing may come this soon after a wind-up that touched the ball

  /** gravity: that of the match it warms up for; left out it is the usual one. */
  function createPractice({ gravity } = {}) {
    const ball = { x: 0, y: -1, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, g: gravity };
    let wait = 0.8, early = null, last = null, clock = 0, forehand = false;
    const hand = createHand();
    const s = { ball, phase: 'wait', hand, lesson: null, learned: false }, done = { fh: false, bh: false };
    let swung = null;                 // the hardest swing at this ball: how long after the best moment it came

    function rest(seconds) { s.phase = 'wait'; s.lesson = null; wait = seconds; }

    function next(q) {
      early = swung = null;
      if (Math.abs(turn(q, [0, 0, 1])[1]) > FLAT) {
        s.phase = 'jump';
        Object.assign(ball, { x: hand.blade[0], y: hand.blade[1] + 0.45, z: hand.blade[2], vx: 0, vy: 0, vz: 0, spin: 0 });
        return;
      }
      s.phase = 'feed';
      // One to the forehand, one to the backhand. The forehand is on the side of the hand that plays.
      forehand = !forehand;
      s.lesson = forehand ? 'fh' : 'bh';
      const side = (forehand ? 1 : -1) * (hand.home.x < 0 ? -1 : 1);
      Object.assign(ball, { x: 0.1 * side, y: 1.0, z: -1.5, spin: 0.1 });
      Object.assign(ball, pick(aimAt(ball, WIDE * side, 0.78, 2.7, 0.1, 0.08)));
    }
    const pick = v => ({ vx: v.vx, vy: v.vy, vz: v.vz });

    /** The racket glides to the ball; the hand adds the turning and the reach. */
    function glide(dt, pose) {
      const follow = s.phase === 'jump' || (s.phase === 'feed' && ball.vz > 0);
      const x = follow ? clamp(ball.x, -0.95, 0.95) : hand.home.x;
      const y = s.phase === 'feed' && ball.z > 0.7 ? clamp(ball.y, 0.86, 1.35) : HOME.y;
      const z = s.phase === 'jump' ? clamp(ball.z, 1.5, 1.95) : s.phase === 'feed' ? BEST_Z + HOLD : HOME.z;
      if (s.phase === 'feed' && ball.vz > 0) {
        // As in the match: the racket goes out to a ball that a swing waits for, and stays with a late one.
        const at = { ...ball };
        fly(at, early ? 1 / 240 : dt);
        if (at.z > (early ? HIT_FROM : BEST_Z + HOLD) && at.z < HIT_TO) { chase(hand, dt, pose, at.x, at.y, Math.min(at.z, BACK_Z), 9); return; }
      }
      hand.move(dt, pose, { x, y, z }, 0, follow);
    }

    function hit(stroke) {
      const shot = shotFrom(stroke, ball, HELP);
      const off = [clamp((ball.x - hand.blade[0]) / BLADE_R, -1, 1), clamp((ball.y - hand.blade[1]) / BLADE_R, -1, 1)];
      Object.assign(ball, pick(shot), { spin: shot.spin });
      const again = s.phase === 'away';
      s.phase = 'away';
      early = null;
      last = { speed: stroke.speed, at: clock };
      // A swipe on the glass has no side: it counts for the one the ball came to.
      if (s.lesson && (stroke.side || s.lesson) === s.lesson) { done[s.lesson] = true; s.learned = done.fh && done.bh; }
      return { type: 'hit', wing: stroke.side, again, kind: shot.kind, power: shot.power, spin: shot.spin, pace: Math.hypot(shot.vx, shot.vy, shot.vz), side: shot.side, x: off[0], y: off[1] };
    }

    return Object.assign(s, {
      /** A stroke of the phone. It lands with the next step, if there is a ball to hit. */
      stroke(st) {
        early = { st, at: clock };
        if (s.phase === 'feed' && ball.vz > 0 && (!swung || st.speed > swung.speed)) swung = { speed: st.speed, off: (ball.z - BEST_Z) / ball.vz };
      },

      /** Returns what happened: tap, hit, table, missed (with off, seconds too early or late, if there was a swing). */
      step(dt, pose) {
        const out = [];
        clock += dt;
        glide(dt, pose);
        if (s.phase === 'wait') {
          wait -= dt;
          if (wait <= 0) next(pose.q);
          return out;
        }
        for (let left = dt; left > 1e-6; left -= 1 / 240) {
          const h = Math.min(left, 1 / 240), wasUp = ball.y;
          fly(ball, h);
          if (early && clock - early.at > EARLY_S) early = null;
          const real = s.phase === 'away' && early && early.at - last.at < TAKEOVER_S && early.st.speed > last.speed * 1.35;
          const reach = real || (s.phase === 'jump' ? ball.y > hand.blade[1] - 0.3 : s.phase === 'feed' && ball.vz > 0 && ball.z > HIT_FROM && ball.z > hand.blade[2] - HOLD && ball.z < HIT_TO);
          if (early && reach) { out.push(hit(early.st)); continue; }
          if (s.phase === 'jump' && ball.vy < 0) {
            const n = faceOf(pose.q).n, up = n[1] < 0 ? -1 : 1, dx = ball.x - hand.blade[0], dz = ball.z - hand.blade[2];
            const plane = Math.abs(n[1]) > 0.3 ? hand.blade[1] - (n[0] * dx + n[2] * dz) / n[1] : -9;
            if (ball.y - R <= plane && wasUp - R > plane - 0.09 && Math.hypot(dx, dz) < BLADE_R * 1.25 && tapUp(ball, pose.q, pose.v[1])) {
              ball.y = plane + R;
              ball.vx *= 0.8;
              ball.vz *= 0.8;
              out.push({ type: 'tap', kind: 'tap', power: clamp(ball.vy / 5, 0, 1), x: clamp(dx / BLADE_R, -1, 1), y: clamp(-dz * up / BLADE_R, -1, 1) });
            }
          }
          if (ball.vy < 0 && ball.y <= TABLE.top + R && wasUp > TABLE.top - 0.05 && overTable(ball)) { bounce(ball); out.push({ type: 'table', x: ball.x, z: ball.z }); }
          if (ball.y < 0.2 || Math.abs(ball.z) > 4.5) {
            if (s.phase !== 'away') out.push({ type: 'missed', off: swung ? swung.off : null });
            rest(0.7);
            break;
          }
        }
        return out;
      },
    });
  }

  window.SH_PONG_PRACTICE = { createPractice };
})();
