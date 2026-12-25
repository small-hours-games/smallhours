// Small Hours Ping Pong: trying the racket out. Hold it flat and a ball jumps on it, hold it up and
// balls come over the net to hit back. One player's own ball, seen from that player's end. No picture.
(function () {
  'use strict';

  const { turn, faceOf } = window.SH_PONG_RACKET;
  const { TABLE, R, fly, bounce, overTable, aimAt, shotFrom, tapUp } = window.SH_PONG_BALL;
  const BLADE_UP = 0.29;            // from the hand to the middle of the blade, as drawn
  const BLADE_R = 0.14;
  const HOME = { x: 0.12, y: 1.0, z: 1.72 };
  const HIT_FROM = 1.02, HIT_TO = 2.0;  // the ball can be struck between these
  const EARLY_S = 0.16;             // a swing this much too early still meets the ball
  const HELP = 0.7;
  const TAKEOVER_S = 0.15;          // the real swing may come this soon after a wind-up that touched the ball
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function createPractice() {
    const ball = { x: 0, y: -1, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 };
    let wait = 0.8, early = null, last = null, clock = 0, side = 1, lean = null;
    const s = { ball, phase: 'wait', hand: [HOME.x, HOME.y - BLADE_UP, HOME.z], blade: [HOME.x, HOME.y, HOME.z] };

    function rest(seconds) { s.phase = 'wait'; wait = seconds; }

    function next(q) {
      early = null;
      if (Math.abs(turn(q, [0, 0, 1])[1]) > 0.6) {
        s.phase = 'jump';
        Object.assign(ball, { x: s.blade[0], y: s.blade[1] + 0.45, z: s.blade[2], vx: 0, vy: 0, vz: 0, spin: 0 });
        return;
      }
      s.phase = 'feed';
      side = -side;
      Object.assign(ball, { x: 0.1 * side, y: 1.0, z: -1.5, spin: 0.1 });
      Object.assign(ball, pick(aimAt(ball, 0.22 * side, 0.78, 2.7, 0.1, 0.08)));
    }
    const pick = v => ({ vx: v.vx, vy: v.vy, vz: v.vz });

    /** The racket glides to the ball; the hand adds the turning and the reach. */
    function glide(dt, pose) {
      const follow = s.phase === 'jump' || (s.phase === 'feed' && ball.vz > 0);
      const x = follow ? clamp(ball.x, -0.95, 0.95) : HOME.x;
      const y = s.phase === 'feed' && ball.z > 0.7 ? clamp(ball.y, 0.86, 1.35) : HOME.y;
      const z = s.phase === 'jump' ? clamp(ball.z, 1.5, 1.95) : HOME.z;
      const arm = turn(pose.q, [0, BLADE_UP, 0]);
      // Only the slow part of the turning is taken back, so that a swing is seen as a swing.
      lean = lean ? lean.map((v, i) => v + (arm[i] - v) * (1 - Math.exp(-dt * 4))) : arm.slice();
      const to = [x - lean[0], y - lean[1], z - lean[2]], k = 1 - Math.exp(-dt * 11);
      s.hand = s.hand.map((v, i) => v + (to[i] - v) * k);
      s.at = s.hand.map((v, i) => v + pose.p[i] * 0.8);
      s.blade = s.at.map((v, i) => v + arm[i]);
    }

    function hit(stroke) {
      const shot = shotFrom(stroke, ball, HELP);
      const off = [clamp((ball.x - s.blade[0]) / BLADE_R, -1, 1), clamp((ball.y - s.blade[1]) / BLADE_R, -1, 1)];
      Object.assign(ball, pick(shot), { spin: shot.spin });
      const again = s.phase === 'away';
      s.phase = 'away';
      early = null;
      last = { speed: stroke.speed, at: clock };
      return { type: 'hit', again, kind: shot.kind, power: shot.power, spin: shot.spin, pace: Math.hypot(shot.vx, shot.vy, shot.vz), side: shot.side, x: off[0], y: off[1] };
    }

    return Object.assign(s, {
      /** A stroke of the phone. It lands with the next step, if there is a ball to hit. */
      stroke(st) { early = { st, at: clock }; },

      /** Returns what happened: tap, hit, table, missed. */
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
          const reach = real || (s.phase === 'jump' ? ball.y > s.blade[1] - 0.3 : s.phase === 'feed' && ball.vz > 0 && ball.z > HIT_FROM && ball.z < HIT_TO);
          if (early && reach) { out.push(hit(early.st)); continue; }
          if (s.phase === 'jump' && ball.vy < 0) {
            const n = faceOf(pose.q).n, up = n[1] < 0 ? -1 : 1, dx = ball.x - s.blade[0], dz = ball.z - s.blade[2];
            const plane = Math.abs(n[1]) > 0.3 ? s.blade[1] - (n[0] * dx + n[2] * dz) / n[1] : -9;
            if (ball.y - R <= plane && wasUp - R > plane - 0.09 && Math.hypot(dx, dz) < BLADE_R * 1.25 && tapUp(ball, pose.q, pose.v[1])) {
              ball.y = plane + R;
              ball.vx *= 0.8;
              ball.vz *= 0.8;
              out.push({ type: 'tap', kind: 'tap', power: clamp(ball.vy / 5, 0, 1), x: clamp(dx / BLADE_R, -1, 1), y: clamp(-dz * up / BLADE_R, -1, 1) });
            }
          }
          if (ball.vy < 0 && ball.y <= TABLE.top + R && wasUp > TABLE.top - 0.05 && overTable(ball)) { bounce(ball); out.push({ type: 'table', x: ball.x, z: ball.z }); }
          if (ball.y < 0.2 || Math.abs(ball.z) > 4.5) {
            if (s.phase !== 'away') out.push({ type: 'missed' });
            rest(0.7);
            break;
          }
        }
        return out;
      },
    });
  }

  window.SH_PONG_PRACTICE = { createPractice, BLADE_UP, BLADE_R };
})();
