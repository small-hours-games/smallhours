// Small Hours Tennis: the warm-up. A ball to the forehand, one to the backhand, then a serve: one player's own
// balls, on that player's own half. No page, no picture. Everything is seen from that player's end: x to the right,
// z towards the player.
//
//   const p = SH_TENNIS_PRACTICE.createPractice({ surface });   p.setLeft(on)
//   p.stroke({ v, q, side, speed }); p.lift();                   // from the phone, as in the match
//   for (const e of p.step(dt)) ...
//     hit { x, y, z, wing, wrong, kind, power, spin, speed, clean, off, serve }, miss { off (seconds early - / late +), wing },
//     toss, dropped, bounce { x, z, n, in, power }, net { x, y }, over (the ball is out of play)
//   p.phase: 'wait' | 'feed' | 'away' | 'serve' | 'toss'; p.ball; p.on: is there a ball; p.x, p.z, p.side: the player
//   p.lesson 'fh' | 'bh' | 'serve', what comes now or next; p.learned: one hit with each side and one serve
//   p.meet { at, x, y, z } | null: when (p.clock) and where the ball is best hit; p.fedAt: when it was sent off
(function () {
  'use strict';

  const { COURT, R, clamp, netAt, fly, bounce, aimAt, shotFrom, serveFrom } = window.SH_TENNIS_BALL;
  const { TOSS } = window.SH_TENNIS_MATCH;
  const LESSONS = ['fh', 'bh', 'serve'];
  const WAIT_X = -0.45, WAIT_Z = 12.5, ARM = 0.8, FRONT = 0.7;       // as in the match: the forehand side is open
  const EARLY_S = 0.24, LATE_S = 0.21, LAG_S = 0.02, NEAR_M = 1.1, HELP = 0.8;
  const TRIES = 2;                   // of one lesson, before another one gets its turn
  const FEET = 3.4, HURRY = 12;

  function createPractice({ surface = 'hard' } = {}) {
    const ball = { x: 0, y: -1, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 }, done = { fh: false, bh: false, serve: false };
    const s = { ball, on: false, phase: 'wait', lesson: 'fh', learned: false, clock: 0, x: WAIT_X, z: WAIT_Z, side: 'fh', meet: null, fedAt: -9, stroke, lift, setLeft, step };
    let hand = 1, wait = 0.5, vx = 0, vz = 0, to = { x: WAIT_X, z: WAIT_Z }, swung = null, windup = null, tried = 0, since = 0, landed = 0, down = false, out = [];

    function setLeft(on) {
      const h = on ? -1 : 1;
      if (h === hand) return;
      hand = h;
      s.x = to.x = WAIT_X * hand;
      // The ball on its way was meant for the other hand.
      if (s.phase === 'feed') { s.phase = 'wait'; s.on = false; s.meet = null; wait = 0.4; }
    }
    function rest(seconds) { s.phase = 'wait'; s.on = false; s.meet = null; wait = seconds; to = { x: WAIT_X * hand, z: WAIT_Z }; choose(); out.push({ type: 'over' }); }

    /** What is not learned yet comes in turns; afterwards one to each side. */
    function choose() {
      const open = LESSONS.filter(l => !done[l]), list = open.length ? open : ['fh', 'bh'], has = list.indexOf(s.lesson);
      if (has >= 0 && tried < TRIES && open.length) return;
      s.lesson = list[has >= 0 ? (has + 1) % list.length : 0];
      tried = 0;
    }
    function next() {
      tried += 1;
      swung = windup = null;
      landed = 0;
      down = false;
      since = s.clock;
      s.on = true;
      if (s.lesson === 'serve') { s.phase = 'serve'; to = { x: 1.1, z: 12.15 }; hold(); return; }
      s.phase = 'feed';
      s.side = s.lesson;
      s.fedAt = s.clock;
      const way = (s.lesson === 'fh' ? 1 : -1) * hand, x = (WAIT_X * hand + way * (ARM + 0.25)) * 0.8, from = { x: 0.8, y: 1.1, z: 11.7 };
      // Thrown by somebody on the other side, for whom left and right are the other way round.
      const v = aimAt(from, -x, -7.6, 13, 0.15, 0.5);
      Object.assign(ball, { x: -from.x, y: from.y, z: -from.z, vx: -v.vx, vy: v.vy, vz: -v.vz, spin: 0.15 });
      s.meet = whereToMeet();
      to = { x: s.meet.x - ARM * way, z: s.meet.z + FRONT };
    }
    function whereToMeet() {
      const b = { ...ball };
      let best = null, least = 99, hops = 0;
      for (let t = 1 / 120; t < 4 && b.z < 13.5; t += 1 / 120) {
        fly(b, 1 / 120);
        if (b.vy < 0 && b.y <= R) { if (hops++) break; bounce(b, surface); }
        const cost = Math.abs(b.y - 1.05) + Math.abs(b.z - 11.8) * 0.2;
        if (hops && cost < least) { least = cost; best = { x: b.x, y: b.y, z: b.z, at: s.clock + t }; }
      }
      return best;
    }
    function hold() { Object.assign(ball, { x: s.x + 0.25 * hand, y: TOSS.y, z: s.z - 0.4, vx: 0, vy: 0, vz: 0, spin: 0 }); }

    function lift() {
      if (s.phase !== 'serve' || s.clock - since < 0.5) return;
      s.phase = 'toss';
      windup = null;
      since = s.clock;
      ball.vy = TOSS.v;
      out.push({ type: 'toss' });
    }

    function stroke(st) {
      if (s.phase === 'toss' || s.phase === 'serve') {
        const t = s.clock - since, tossed = s.phase === 'toss', clear = st.speed > TOSS.clear;
        if (tossed ? !clear && (st.speed < TOSS.speed || t < 0.12) : !clear || t < 0.7) return;
        const off = tossed ? t - TOSS.best - LAG_S : 0;
        // As in the match: a soft one may be the racket going back before the serve.
        const hold = TOSS.holdFor(st, tossed ? t : null);
        if (!hold) serveNow(st, off); else windup = windup || { st, off, until: s.clock + hold };
        return;
      }
      if (s.phase === 'feed') swung = { ...st, at: s.clock };
    }

    function serveNow(st, off) {
      windup = null;
      ball.y = Math.max(ball.y, TOSS.low);
      done.serve = true;
      send(serveFrom({ ...st, side: st.side || 'fh' }, ball, { box: 'right', timing: clamp(off / (off < 0 ? 0.95 : 0.5), -1, 1), help: HELP, hand }), st, { serve: true, clean: 0.8, off });
    }

    function send(shot, st, more) {
      const { x, y, z } = ball;
      ball.vx = shot.vx; ball.vy = shot.vy; ball.vz = shot.vz; ball.spin = shot.spin;
      s.phase = 'away';
      s.meet = null;
      since = s.clock;
      landed = 0;
      to = { x: WAIT_X * hand, z: WAIT_Z };
      s.learned = LESSONS.every(l => done[l]);
      out.push({ type: 'hit', x, y, z, wing: st.side || s.side, wrong: false, kind: shot.kind, power: shot.power, spin: shot.spin, speed: Math.round(Math.hypot(shot.vx, shot.vy, shot.vz) * 3.6), ...more });
    }

    /** As in the match: around the best moment a swing hits, and how far from it says where the ball goes. */
    function swing() {
      const late = swung.at - s.meet.at - LAG_S, st = swung;
      if (late < -EARLY_S || late > LATE_S) { swung = null; out.push({ type: 'miss', off: late, wing: st.side || s.side }); return; }
      if (ball.z < s.meet.z - NEAR_M) return;
      swung = null;
      const wing = st.side || s.lesson, timing = clamp(late / (late < 0 ? EARLY_S : LATE_S), -1, 1);
      if (wing === s.lesson) done[wing] = true;
      send(shotFrom({ ...st, side: wing }, ball, { timing, help: HELP, hand }), st, { wing, wrong: wing !== s.lesson, clean: clamp(1 - Math.abs(timing) ** 1.4 * 0.8, 0, 1), off: late });
    }

    function run(dt) {
      const dx = to.x - s.x, dz = to.z - s.z, far = Math.hypot(dx, dz), want = far < 0.02 ? 0 : Math.min(FEET, Math.sqrt(1.6 * HURRY * far));
      const ax = (far ? dx / far * want : 0) - vx, az = (far ? dz / far * want : 0) - vz, a = Math.hypot(ax, az), k = a > HURRY * dt ? HURRY * dt / a : 1;
      vx += ax * k;
      vz += az * k;
      s.x += vx * dt;
      s.z += vz * dt;
    }

    function move(h) {
      const z = ball.z;
      fly(ball, h);
      if (!down && z * ball.z < 0 && Math.abs(ball.x) < COURT.postX && ball.y < netAt(ball.x)) {
        out.push({ type: 'net', x: ball.x, y: ball.y });
        Object.assign(ball, { z, vx: ball.vx * 0.2, vy: Math.min(0, ball.vy) * 0.3, vz: ball.vz * -0.08, spin: 0 });
        down = true;
      }
      if (ball.y > R || ball.vy >= 0) return;
      const hard = -ball.vy;
      bounce(ball, surface);
      landed += 1;
      if (hard < 0.6) ball.vy = 0; else out.push({ type: 'bounce', x: ball.x, z: ball.z, n: landed, in: Math.abs(ball.x) <= COURT.halfW + R && Math.abs(ball.z) <= COURT.halfL + R, power: clamp(hard / 10, 0, 1) });
    }

    function step(dt) {
      s.clock += dt;
      run(dt);
      if (windup && (s.clock >= windup.until || (s.phase === 'toss' && ball.y < 1.15 && ball.vy < 0))) serveNow(windup.st, windup.off);
      if (s.phase === 'wait') { wait -= dt; if (wait <= 0) next(); }
      else if (s.phase === 'serve') hold();
      else if (s.phase === 'toss') {
        ball.y += ball.vy * dt - TOSS.g / 2 * dt * dt;
        ball.vy -= TOSS.g * dt;
        if (ball.y < 1 && ball.vy < 0) { s.phase = 'serve'; since = s.clock; hold(); out.push({ type: 'dropped' }); }
      } else {
        for (let left = dt; left > 1e-6; left -= 1 / 240) {
          move(Math.min(left, 1 / 240));
          if (s.phase === 'feed' && swung) swing();
        }
        if (s.phase === 'feed') { if (landed > 1 || ball.z > 17) rest(0.6); } else if (s.clock - since > 1.7 || landed > 1 || Math.abs(ball.z) > 19) rest(0.5);
      }
      const seen = out;
      out = [];
      return seen;
    }

    return s;
  }

  window.SH_TENNIS_PRACTICE = { createPractice };
})();
