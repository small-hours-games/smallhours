// Small Hours Ping Pong: the match. One ball, two ends, the rules of a point and the computer's racket.
// No page and no picture: tv.js feeds it poses and strokes and draws what it says.
// createMatch({ bots, random, level: 'easy' | 'normal' | 'hard', rivals: [null, 'Turbo'] }); who they are
// and what they want is in rivals.js. A hit by one that had to stretch has `stretch`, and a point it gave
// away has `slip`: 'pace', 'reach', 'spin', 'tired' or 'own'.
//
// End 0 plays from +z, end 1 from -z. Each end sees the table from its own side: `local()` turns
// the ball half around for end 1, so every stroke is worked out as if it came from +z.
(function () {
  'use strict';

  const { about, mul, faceOf } = window.SH_PONG_RACKET;
  const { TABLE, R, GRAVITY, HOLD, clamp, ramp, fly, bounce, overTable, aimAt, shotFrom, serveFrom, chase, CHASE, offFor } = window.SH_PONG_BALL;
  const { createHand, BLADE_R, HOME } = window.SH_PONG_HAND;

  const HELP = 0.7;
  const MEET_Z = 1.52;               // where a ball is best met
  // Before it, only a swing that is still going through when the ball arrives. The phone is quick
  // enough: nobody needs to swing at a ball that is not there yet. The strokes of one player come up to
  // 0.05 s before and after the hardest turning, so even in a hot rally there is room for that.
  const EARLY_S = 0.15, EARLY_LEAST_S = 0.1;
  const GOOD_S = 0.02;               // this far off is still in time: no hand and no phone is more exact
  const NEAR_M = 0.3;                // the racket goes out this far to a ball that a swing is waiting for
  const BACK_M = 0.4;                // and follows a late one this far back, so that it is struck by the blade
  const STILL = 1.5;                 // m/s at the blade
  const SPIN_FELT = 0.6;             // the share of the ball's spin a racket has to answer
  const BEND_S = 0.3;                // a ball that gets another shot bends over to it for this long
  const TAKEOVER_S = 0.15;           // the real swing may come this soon after a wind-up that touched the ball
  // How long after the best moment a swing still hits, and how much of a player's usual delay, learned
  // stroke by stroke, is forgiven on top. Straight from the phone only the TV's picture is behind; a
  // swing that came round by the server (WebSocket) gets more. block: no swing by then, and the ball
  // meets the racket as it is held.
  const DIRECT = { late: 0.14, lag: 0.06, block: 0.11 }, RELAYED = { late: 0.18, lag: 0.13, block: 0.15 };
  const LATE_LEAST_S = 0.05;         // however hot the rally
  // Nobody swings along the same line as the next: most of what a player's strokes have in common, side by side, is taken
  // out, so that what differs from stroke to stroke steers. It is found in the first strokes of each side; after that it
  // hardly moves, or aiming at one corner would soon stop working.
  const LINE_FIRST = 12, LINE_LEARN = 0.01, LINE_SHARE = 0.9, LINE_MOST = 0.9;          // radians
  const LAG_FIRST = 0.02, LAG_LEAST = -0.05, LAG_LEARN = 0.25;
  const SAFE_CLEAN = 0.6;            // on easy, a hit less clean than this is played safely
  const GLIDE = 2.7;                 // m/s sideways: a wide, fast ball can be out of reach
  const REACH_X = 0.4;
  const TOSS_V = 2.15, SERVE_WAIT_S = 14;
  const AWAY_WAIT_S = 3;             // for a phone that is gone
  const LEFT_HOME = 0.03;            // easy: the rival waits here for a left-hander, whose balls go to its other side
  const TOSS_HIT_S = 0.62;           // when the AI strikes its toss
  const TOSS_SPEED = 2.2, CLEAR_SPEED = 3.5;   // m/s: what serves a tossed ball, and what serves without a toss
  const POINT_S = 1.7;
  const TO_BALL_S = 0.1;             // a serve waits this long at most for the racket to come to the ball
  const SWINGS = 2.5;                // m/s at the blade: a phone that is on its way to strike
  // The computer's arm: beyond EASY_M from its racket it has to stretch, beyond ARM_M the ball is gone.
  const EASY_M = 0.15, ARM_M = 0.38, LUNGE_S = 0.2;
  const other = i => 1 - i;

  // A racket held up, its red or black side to the table.
  const UPRIGHT = mul(about([0, 0, 1], -0.3), mul(about([0, 1, 0], Math.PI), about([1, 0, 0], 0.12)));

  function createMatch({ bots = [false, false], random = Math.random, level = 'normal', rivals = [] } = {}) {
    const RIVALS = window.SH_PONG_RIVALS, grade = RIVALS.levelOf(level);      // loaded after this file
    const gravity = grade.gravity || GRAVITY;
    const ball = { x: 0, y: -1, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, g: gravity };
    const ends = bots.map((bot, i) => ({ bot, rival: bot ? RIVALS.pick(rivals[i]) : null, hand: createHand(), stroke: null, serve: null, swungAt: -9, swing: 0, q: UPRIGHT, plan: null, lead: 0, arm: [0, 0, 0], idle: 0, lags: { fh: LAG_FIRST, bh: LAG_FIRST }, usual: { fh: 0, bh: 0 }, known: { fh: 0, bh: 0 }, line: DIRECT }));
    const m = { ball, ends, phase: 'idle', server: 0, rally: 0, longest: 0, clock: 0, pointWinner: null, inPlay: false };
    let hitter = 0, last = null, since = 0, onOwn = false, landed = 0, meet = null, serving = false, dropped = false, bend = null, out = [];

    const sign = i => (i === 0 ? 1 : -1);
    const local = (b, i) => ({ x: b.x * sign(i), y: b.y, z: b.z * sign(i), vx: b.vx * sign(i), vy: b.vy, vz: b.vz * sign(i), spin: b.spin, g: b.g });
    function launch(i, shot) {
      ball.vx = shot.vx * sign(i);
      ball.vy = shot.vy;
      ball.vz = shot.vz * sign(i);
      ball.spin = shot.spin;
      bend = null;
    }
    /**
     * A ball that is already on its way gets another shot: it flies as the new one, but goes over to that
     * path in a short curve instead of with a corner. Done before the net, so that it lands where it should.
     */
    function redirect(i, shot, extra) {
      const was = [ball.vx, ball.vy, ball.vz];
      sent(i, shot, extra);
      bend = { t: 0, by: [was[0] - ball.vx, was[1] - ball.vy, was[2] - ball.vz], over: Math.min(BEND_S, 0.9 * Math.abs(ball.z / ball.vz)) };
    }
    function bending(h) {
      const at = t => { const k = Math.max(0, 1 - t / bend.over); return t * k * k; }, more = at(bend.t + h) - at(bend.t);
      ball.x += bend.by[0] * more;
      ball.y += bend.by[1] * more;
      ball.z += bend.by[2] * more;
      bend.t += h;
      if (bend.t >= bend.over) bend = null;
    }
    /** A rally heats up: every stroke is a little faster, and the moment to hit gets shorter. */
    const haste = () => 1 + Math.min(0.5, 0.028 * m.rally);
    const calm = () => clamp(4 / Math.max(1, Math.hypot(ball.vx, ball.vz)), 0.6, 1) * (1 - Math.min(0.6, 0.03 * Math.max(0, m.rally - 3)));
    const early = () => Math.max(EARLY_LEAST_S, EARLY_S * calm());
    const lateBy = e => Math.max(LATE_LEAST_S, e.line.late * calm());
    /** A player's usual delay. A forehand is read sooner after its hardest turning than a backhand, so each side has its own. */
    const wingOf = st => (st && st.side === 'bh' ? 'bh' : 'fh');
    // Whether a swing still counts goes by the later side, so that the quicker one gets no less time.
    const slowest = e => Math.max(e.lags.fh, e.lags.bh);
    const face = i => (ends[i].bot ? ends[i].q : ends[i].pose.q);

    /** Where and when end i can best meet the ball that is on its way: { x, y, z, vx, vy, vz, at }, or null. */
    function whereToMeet(i) {
      const b = local(ball, i);
      let touched = 0;
      for (let t = 0; t < 3; t += 1 / 240) {
        const z = b.z;
        fly(b, 1 / 240);
        if (z < 0 && b.z >= 0 && b.y - R < TABLE.top + TABLE.net && Math.abs(b.x) < TABLE.halfW + 0.15) return null;
        if (b.vy < 0 && b.y <= TABLE.top + R && overTable(b)) {
          if (b.z < 0) { if (!serving || touched) return null; bounce(b); continue; }
          if (touched) return null;
          touched = 1;
          bounce(b);
        }
        // A short ball would come down again before it gets here: take it at the top of its jump.
        const short = touched && b.vy < 0 && b.z < MEET_Z && b.z + b.vz * ((b.vy + Math.sqrt(b.vy * b.vy + 2 * gravity * Math.max(0, b.y - TABLE.top))) / gravity) < TABLE.halfL;
        if (touched && (b.z >= MEET_Z || short)) return { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, at: m.clock + t };
        if (b.y < 0.3) return null;
      }
      return null;
    }

    function sent(i, shot, extra) {
      launch(i, shot);
      hitter = i;
      landed = 0;
      onOwn = false;
      since = m.clock;
      const again = extra.again;
      if (!again) m.rally += 1;
      last = { by: i, speed: extra.speed || 0, at: m.clock };
      meet = whereToMeet(other(i));
      if (ends[other(i)].bot) plan(other(i));
      const e = Object.assign({ type: 'hit', by: i, kind: shot.kind, power: shot.power || 0, spin: shot.spin, side: shot.side || 1, pace: Math.hypot(shot.vx, shot.vy, shot.vz), clean: 1, x: 0, y: 0 }, extra);
      out.push(e);
    }

    /** What a person's stroke does to the ball b, and what it tells about their usual line. */
    function strokeShot(e, st, b) {
      if (!st.side) return shotFrom(st, b, HELP, haste());
      const mine = e.usual[st.side], shot = shotFrom({ ...st, usual: mine }, b, HELP, haste());
      const n = e.known[st.side]++, learn = n < LINE_FIRST ? 1 / (n + 4) : LINE_LEARN;
      e.usual[st.side] = clamp(mine + (clamp(shot.off + mine, -1, 1) * LINE_SHARE - mine) * learn, -LINE_MOST, LINE_MOST);
      return shot;
    }

    // --- The computer's racket
    function plan(i) {
      const e = ends[i];
      e.plan = null;
      if (!meet) return;
      const { read, feet } = e.rival, time = meet.at - m.clock - read - grade.read;
      // The last 0.1 s go to slowing down, and what is left after that has to be stretched for.
      const wide = Math.max(0, Math.abs(meet.x - e.hand.reach()) - Math.max(0, time - 0.1) * feet * grade.feet - EASY_M);
      e.plan = RIVALS.decide(e.rival, grade, meet, { pace: Math.hypot(ball.vx, ball.vz), spin: ball.spin, wide, rally: m.rally, lead: e.lead, now: m.clock }, random);
      // It reaches for where the ball will be when it strikes, not for the best place.
      const off = e.plan.at - meet.at;
      e.plan.to = { x: meet.x + meet.vx * off, y: meet.y + meet.vy * off, z: meet.z + meet.vz * off };
      if (e.plan.how === 'late') e.plan.at += 0.13;            // it does swing, but the ball has gone by
    }

    /** The one across the table, seen from end i. */
    const facing = i => { const h = ends[other(i)].hand; return { open: -Math.sign(h.home.x), body: -h.body, reach: -h.reach() }; };
    function botHits(i) {
      const e = ends[i], p = e.plan, b = local(ball, i), dx = Math.abs(b.x - e.hand.reach());
      if (dx > ARM_M) { p.how = 'late'; p.cause = 'reach'; return; }
      const stretch = dx > EASY_M, to = RIVALS.aim(e.rival, grade, p.shot, stretch, b.x, facing(i), random);
      const shot = aimAt(b, to.x, to.z, to.pace * (p.shot.kind === 'smash' || stretch ? 1 : haste()), to.spin, to.clear);
      if (p.how === 'net') { shot.vy -= 0.75; shot.vz *= 0.9; } else if (p.how === 'long') { shot.vy += 0.9; shot.vz *= 1.25; } else if (p.how === 'wide') shot.vx += (to.x < 0 ? -1 : 1) * 1.6;
      serving = false;
      sent(i, { vx: shot.vx, vy: shot.vy, vz: shot.vz, spin: to.spin, kind: stretch ? 'block' : p.shot.kind, power: clamp((to.pace - 3) / 3, 0, 1) }, { stretch });
    }

    /** How the computer holds its racket: ready, back, through the ball, and the arm out to reach it. */
    function botPose(i) {
      const e = ends[i], pl = e.plan, arm = [0, 0, 0];
      let a = 0;
      if (pl) {
        const t = m.clock - pl.at;
        if (t > -0.32 && t < 0) a = -Math.sin((t + 0.32) / 0.32 * Math.PI) * 0.9 + Math.max(0, (t + 0.08) / 0.08) * 0.6;
        else if (t >= 0 && t < 0.35) a = 0.6 + Math.sin(t / 0.35 * Math.PI) * 0.7 - t / 0.35 * 0.6;
        if (pl.to && t > -LUNGE_S && t < 0.35) {
          const out = t < 0 ? 1 + t / LUNGE_S : 1 - t / 0.35, k = out * out * (3 - 2 * out), at = [pl.to.x, pl.to.y, pl.to.z];
          if (t < 0 || !pl.gap) pl.gap = at.map((v, n) => v - (e.hand.blade[n] - e.arm[n] * 0.8));
          const far = Math.hypot(...pl.gap), most = Math.min(1, (ARM_M + 0.04) / Math.max(far, 0.01));
          // It brushes up for topspin, cuts down for a chop and comes down on a smash.
          const brush = { topspin: 0.7, chop: -0.6, smash: -0.9 }[pl.shot.kind] || 0;
          for (let n = 0; n < 3; n++) arm[n] = pl.gap[n] * most * k / 0.8;
          arm[1] += clamp(t, -0.15, 0.2) * brush * k;
        }
      }
      e.arm = arm;
      e.q = mul(about([0, 1, 0], a), mul(about([1, 0, 0], -a * 0.35), UPRIGHT));
      return { q: e.q, p: arm, v: [0, 0, 0] };
    }
    /** Nobody stands quite still while waiting. */
    const sway = (e, i) => ({ x: (grade.safe && ends[other(i)].hand.home.x < 0 ? LEFT_HOME : e.hand.home.x) + Math.sin(m.clock * 2.6) * 0.045, y: e.hand.home.y + Math.sin(m.clock * 5.2) * 0.012, z: e.hand.home.z });

    // --- People
    /** Once the ball is there the racket stays with it, until it is struck or out of reach. False before that. */
    function follow(e, i, dt) {
      if (!landed || (serving && !onOwn)) return false;
      const b = local(ball, i);
      fly(b, e.stroke ? 1 / 240 : dt);                 // where it is struck, or where it is seen next
      if (b.z < meet.z + (e.stroke ? -NEAR_M : HOLD)) return false;
      chase(e.hand, dt, e.pose, b.x, Math.max(b.y, 0.6), Math.min(b.z, meet.z + BACK_M), GLIDE);
      return true;
    }
    function swingAt(i) {
      const e = ends[i], st = e.stroke, wing = wingOf(st), off = st.at - meet.at, late = off - e.lags[wing];
      e.stroke = null;
      e.lags[wing] = clamp(e.lags[wing] + (off - e.lags[wing]) * LAG_LEARN, LAG_LEAST, e.line.lag);
      const b = local(ball, i), dx = b.x - e.hand.reach();
      if (Math.abs(dx) > REACH_X) return;                     // out of reach: the swing goes past it
      const clean = clamp(1 - Math.max(0, Math.abs(late) - GOOD_S) / (late < 0 ? early() : lateBy(e)) * 0.75 - Math.max(0, Math.abs(dx) - 0.12) * 1.2, 0, 1);
      const shot = strokeShot(e, st, b);
      // A flat stroke takes on what the ball brings: backspin pulls it down, topspin carries it on.
      const felt = b.spin * SPIN_FELT;
      shot.vy += (Math.min(0, felt + 0.35) * 0.9 + Math.max(0, felt - 0.5) * 0.7) * shot.plain;
      if (grade.safe && clean < SAFE_CLEAN) {
        // Easy: a little too soon or too late still counts as a hit, but only a careful one.
        const k = clean / SAFE_CLEAN;
        shot.spin *= 0.3 + 0.5 * k;
        Object.assign(shot, aimAt(b, shot.x * (0.4 + 0.5 * k), -0.78, 2.9 + 0.8 * k, shot.spin, 0.12));
      } else if (clean < 0.35) {
        // Off the edge: slower and not quite where it was meant to go. Hit hard, it flies off.
        const wild = (0.35 - clean) / 0.35;
        shot.vx += (random() - 0.5) * wild * 1.3;
        shot.vy += (random() - 0.35) * wild * (0.35 + shot.power * 1.1);
        shot.vz *= 1 - wild * 0.18;
      } else if (clean < 0.5) shot.vy += (0.5 - clean) * 2.4 * ramp(shot.effort, 0.7, 0.9);   // hard and badly timed: long
      const again = hitter === i;
      sent(i, shot, { wing: st.side, speed: st.speed, clean, again, kind: clean < 0.35 ? 'edge' : shot.kind, shot: shot.kind, x: clamp(dx / 0.3, -1, 1), y: clamp((b.y - e.hand.blade[1]) / 0.3, -1, 1) });
    }

    /** No swing is on its way from this phone, so there is nothing to wait for. */
    const still = p => speedOf(p) < STILL;

    /** The ball meets a racket that is only held out. A soft ball comes back; spin has to be answered. */
    function block(i) {
      const e = ends[i], b = local(ball, i), { n } = faceOf(face(i)), dx = b.x - e.hand.blade[0], dy = b.y - e.hand.blade[1];
      if (b.z - e.hand.blade[2] > BLADE_R) return false;       // it is already past
      if (n[2] > -0.35 || Math.abs(dx) > BLADE_R * 1.7 || Math.abs(dy) > BLADE_R * 2.4) return false;
      const soft = grade.safe ? 0.8 : 1, pace = Math.hypot(b.vx, b.vz), spin = b.spin * SPIN_FELT * soft - (n[1] < -0.2 ? 0.45 : 0) + (n[1] > 0.25 ? 0.35 : 0);
      const shot = aimAt(b, clamp(n[0] * 0.8, -0.7, 0.7), -clamp(0.45 + pace * 0.1, 0.5, 1.05), 2.5 + pace * 0.12, 0, 0.09);
      if (spin > 0.22) { shot.vy += spin * 1.1; shot.vz *= 1 + spin * 0.5; } else if (spin < -0.22) shot.vy += spin * 1.5;
      if (pace > 3.1) { shot.vy += (pace - 3.1) * 0.55 * soft; shot.vz *= 1 + (pace - 3.1) * 0.25 * soft; }
      sent(i, { vx: shot.vx, vy: shot.vy, vz: shot.vz, spin: 0, kind: 'block', power: 0 }, { x: clamp(dx / BLADE_R, -1, 1), y: clamp(dy / BLADE_R, -1, 1) });
      return true;
    }

    // --- The serve
    const holdAt = i => { const { home } = ends[i].hand; return { x: home.x - Math.sign(home.x) * 0.24, y: HOME.y + 0.02, z: HOME.z - 0.16 }; };
    function hold() {
      const at = holdAt(m.server), s = sign(m.server);
      Object.assign(ball, { x: at.x * s, y: at.y, z: at.z * s, vx: 0, vy: 0, vz: 0, spin: 0 });
    }
    function toss() {
      m.phase = 'toss';
      since = m.clock;
      ball.vy = TOSS_V * gravity / GRAVITY;             // as long in the air, however hard it falls
      ball.vx = 0.216 * sign(m.server) * Math.sign(ends[m.server].hand.home.x);     // towards the racket
      out.push({ type: 'toss', by: m.server });
      if (ends[m.server].bot) {
        const b = local(ball, m.server), t = TOSS_HIT_S;       // where its racket has to be by then
        ends[m.server].plan = { at: m.clock + t, how: 'serve', shot: {}, to: { x: b.x + b.vx * t, y: b.y + (b.vy - gravity / 2 * t) * t, z: b.z } };
      }
    }
    function botServe(e) {
      const s = RIVALS.serve(e.rival, grade, facing(m.server), random);
      // Turned as far as shotFrom needs it for the ball to go to s.x.
      const x = 1.8 * offFor((s.x + 0.03) / 1.365);
      return { v: [x * s.speed * 0.5, s.spin * s.speed, -s.speed * 0.8], q: mul(about([0, 1, 0], -x * 0.5), UPRIGHT), speed: s.speed };
    }
    const speedOf = p => Math.hypot(p.v[0], p.v[1], p.v[2]);
    /** A person's serve is struck when the racket is at the ball, a moment later. A wind-up gives way to the real stroke. */
    function serveSoon(e, st) {
      if (!e.serve) e.serve = { st, by: m.clock + TO_BALL_S }; else if (st.speed > e.serve.st.speed) e.serve.st = st;
    }
    /** The racket of a person who serves: beside the ball while that is in the air, at it when the phone swings. */
    function reachForServe(e, i, dt) {
      const b = local(ball, i), toss = m.phase === 'toss';
      if (toss) b.y += (b.vy - gravity / 2 * dt) * dt;
      if (e.serve || (e.pose.live && speedOf(e.pose) > SWINGS)) chase(e.hand, dt, e.pose, b.x, b.y, b.z + HOLD, CHASE);
      else if (toss) e.hand.move(dt, e.pose, { x: b.x + Math.sign(e.hand.home.x) * 0.12, y: clamp(b.y, HOME.y, HOME.y + 0.25), z: b.z + 0.15 }, GLIDE, true);
      else return false;
      return true;
    }
    function serveIfThere(e) {
      const b = local(ball, m.server), at = e.hand.blade;
      if (e.serve && (m.clock >= e.serve.by || Math.hypot(b.x - at[0], b.y - at[1], b.z - at[2]) < HOLD * 2)) { const { st } = e.serve; e.serve = null; serveNow(st); return true; }
      return !!e.serve;
    }
    function serveNow(st) {
      const i = m.server, b = local(ball, i), up = Math.abs(b.y - (HOME.y + 0.25));
      m.phase = 'rally';
      m.inPlay = true;
      serving = true;
      const shot = serveFrom(ends[i].bot ? st : { ...st, usual: ends[i].usual[st.side] }, b, HELP);
      sent(i, shot, { wing: st.side, speed: st.speed, clean: clamp(1 - up, 0.4, 1) });
    }

    function point(winner, why) {
      if (m.phase !== 'rally') return;
      m.phase = 'point';
      m.inPlay = false;
      m.pointWinner = winner;
      since = m.clock;
      m.longest = Math.max(m.longest, m.rally);
      const ace = m.rally === 1 && winner === m.server;
      const lost = ends[other(winner)], e = { type: 'point', winner, why: ace ? 'ace' : why, rally: m.rally };
      if (lost.bot && lost.plan && lost.plan.cause) e.slip = lost.plan.cause;
      out.push(e);
    }

    /** One small step of the ball, with net, table and floor. */
    function move(h) {
      const z = ball.z, wasUp = ball.y;
      fly(ball, h);
      if (bend) bending(h);
      if (z * ball.z <= 0 && z !== ball.z && Math.abs(ball.x) < TABLE.halfW + 0.15 && ball.y > TABLE.top - 0.05) {
        const over = ball.y - R - TABLE.top - TABLE.net;
        if (over < -0.018) {
          ball.z = z;
          ball.vz *= -0.12;
          ball.vx *= 0.3;
          ball.spin = 0;
          out.push({ type: 'net' });
          meet = null;
        } else if (over < 0) {
          // The net cord: it trickles over.
          ball.vz *= 0.6;
          ball.vy = 0.75;
          out.push({ type: 'cord' });
          if (m.phase === 'rally') { meet = whereToMeet(other(hitter)); if (ends[other(hitter)].bot) plan(other(hitter)); }
        }
      }
      if (ball.vy < 0 && ball.y <= TABLE.top + R && wasUp > TABLE.top - 0.05 && overTable(ball)) {
        const side = ball.z > 0 ? 0 : 1;
        bounce(ball);
        out.push({ type: 'table', side, x: ball.x, z: ball.z, live: m.phase === 'rally' });
        if (m.phase !== 'rally') return;
        if (side === hitter) {
          if (serving && !onOwn) onOwn = true;
          else point(other(hitter), 'net');
        } else {
          landed += 1;
          if (serving && !onOwn) point(other(hitter), 'fault');
          else if (landed === 2) point(hitter, 'winner');
        }
      }
      if (ball.y < R) {
        ball.y = R;
        ball.vy = Math.abs(ball.vy) * 0.62;
        ball.vx *= 0.7;
        ball.vz *= 0.7;
        if (ball.vy > 0.5) out.push({ type: 'floor', x: ball.x, z: ball.z });
        point(landed ? hitter : other(hitter), landed ? 'winner' : 'out');
      }
      if (Math.abs(ball.z) > 6 || Math.abs(ball.x) > 5) point(landed ? hitter : other(hitter), landed ? 'winner' : 'out');
    }

    function advance(dt, poses) {
      m.clock += dt;
      ends.forEach((e, i) => {
        e.pose = e.bot ? botPose(i) : poses[i];
        if (!e.bot && e.pose.live && (m.phase === 'point' || m.phase === 'idle')) e.hand.rest(dt, e.pose);
        const mine = m.phase === 'rally' && hitter !== i, near = mine && meet && (e.bot ? e.plan && m.clock > e.plan.go : m.clock - since > 0.1);
        let to = e.bot ? sway(e, i) : e.hand.home;
        if (near) to = { x: clamp(meet.x, -1.1, 1.1), y: clamp(meet.y, 0.84, 1.4), z: clamp(meet.z + (e.bot ? 0.1 : HOLD), 0.9, HOME.z) };
        if (e.bot) e.hand.move(dt, e.pose, to, e.rival.feet * grade.feet); else if (!(i === m.server && (m.phase === 'serve' || m.phase === 'toss') ? reachForServe(e, i, dt) : near && follow(e, i, dt))) e.hand.move(dt, e.pose, to, GLIDE, !!near);
      });

      if (m.phase === 'serve') {
        hold();
        const wait = m.clock - since;
        const e = ends[m.server];
        if (serveIfThere(e)) return;
        if (e.bot ? wait > e.rival.calm : wait > (poses[m.server].away ? AWAY_WAIT_S : SERVE_WAIT_S)) { e.idle += 1; toss(); }
        return;
      }
      if (m.phase === 'toss') {
        const e = ends[m.server], b = ball;
        b.y += b.vy * dt - gravity / 2 * dt * dt;
        b.vy -= gravity * dt;
        b.x += b.vx * dt;
        // Its phone is gone, or nobody touches it: a toss made for them once is theirs to hit, after that the match goes on.
        const auto = !e.bot && (!poses[m.server].live || e.idle > 1);
        if (e.bot || auto) {
          if (e.bot && m.clock - since > TOSS_HIT_S) { serveNow(botServe(e)); return; }
          if (!e.bot && !e.serve && m.clock - since > TOSS_HIT_S - 0.05) serveSoon(e, { v: [(random() - 0.5) * 2, (random() - 0.5) * 4, -4], q: mul(about([0, 1, 0], (random() - 0.5) * 0.9), UPRIGHT), speed: 2.5 + random() * 3 });
        }
        if (serveIfThere(e)) return;
        if (!e.bot && b.y < HOME.y - 0.12) { m.phase = 'serve'; since = m.clock; dropped = true; hold(); out.push({ type: 'dropped', by: m.server }); }
        return;
      }
      if (m.phase === 'idle') return;

      for (let left = dt; left > 1e-6; left -= 1 / 240) {
        move(Math.min(left, 1 / 240));
        if (m.phase !== 'rally') continue;
        const i = other(hitter), e = ends[i];
        // The hitter's real swing just after a wind-up that touched the ball
        const h = ends[hitter];
        if (h.stroke && last && last.by === hitter && !serving) {
          if (h.stroke.at - last.at < TAKEOVER_S && h.stroke.speed > last.speed * 1.35 && !landed) {
            const st = h.stroke, b = local(ball, hitter);
            h.stroke = null;
            if (b.z > 0.5) { const shot = strokeShot(h, st, b); redirect(hitter, shot, { wing: st.side, speed: st.speed, again: true, shot: shot.kind }); }
          } else h.stroke = null;
        }
        if (e.stroke && !e.bot && meet && e.stroke.at < meet.at + Math.min(0, e.lags[wingOf(e.stroke)]) - early()) {
          e.stroke = null;
          out.push({ type: 'early', by: i });
        }
        if (!meet || !landed || (serving && !onOwn)) {
          if (e.stroke && m.clock - e.stroke.at > EARLY_S) e.stroke = null;
          continue;
        }
        const t = m.clock - meet.at - slowest(e);
        if (e.bot) {
          if (e.plan && e.plan.how !== 'late' && m.clock >= e.plan.at) botHits(i);
          continue;
        }
        const z = local(ball, i).z;
        if (z < meet.z - NEAR_M || z < e.hand.blade[2] - HOLD || t > e.line.late) continue;
        if (e.stroke && t <= lateBy(e)) { serving = false; swingAt(i); } else if ((t > e.line.block || (z > meet.z + BACK_M && still(e.pose))) && e.pose.live && m.clock - e.swungAt > 0.35) {
          serving = block(i) ? false : serving;
        }
      }
      if (m.phase === 'point' && m.clock - since > POINT_S) { m.phase = 'idle'; out.push({ type: 'ready' }); }
    }

    return Object.assign(m, {
      /** The next point. leads: how many points each end is ahead. */
      serve(i, leads) {
        m.phase = 'serve';
        m.server = i;
        m.rally = 0;
        m.inPlay = false;
        dropped = false;
        since = m.clock;
        meet = null;
        serving = false;
        bend = null;
        ends.forEach((e, k) => { e.stroke = null; e.serve = null; e.plan = null; e.lead = leads ? leads[k] : 0; });
        hold();
      },
      stroke(i, st) {
        const e = ends[i];
        if (e.bot) return;
        e.idle = 0;
        e.swungAt = m.clock;
        e.swing = st.speed;
        e.line = st.relayed ? RELAYED : DIRECT;
        for (const k of ['fh', 'bh']) e.lags[k] = Math.min(e.lags[k], e.line.lag);
        if (e.serve) { serveSoon(e, st); return; }
        const clear = st.speed > CLEAR_SPEED;
        // The start of a swing can pass for a toss, so a clear one needs no wait after it.
        if (m.server === i && m.phase === 'toss' && (clear || (st.speed > TOSS_SPEED && m.clock - since > 0.12))) { serveSoon(e, st); return; }
        // No toss: a clear swing serves too. Nobody has to learn it first. The wait keeps out the end of
        // the last point; after a toss that came down there is none.
        if (m.server === i && m.phase === 'serve' && clear && (dropped || m.clock - since > 0.7)) { serveSoon(e, st); return; }
        if (m.phase === 'rally') e.stroke = { v: st.v, q: st.q, side: st.side, left: st.left, speed: st.speed, at: m.clock };
      },
      lift(i) {
        ends[i].idle = 0;
        if (m.phase === 'serve' && m.server === i && !ends[i].bot && !ends[i].serve && m.clock - since > (dropped ? 0.2 : 0.5)) toss();
      },
      meeting: () => meet,
      /** The usual delay of this end's strokes on that side ('fh' or 'bh'), in seconds. */
      lag: (i, side) => ends[i].lags[wingOf({ side })],

      /** poses: for each end { q, p, v, live, away }, live false while a phone is silent, away true when it is gone. */
      step(dt, poses) {
        advance(dt > 0 ? dt : 0, poses);
        const seen = out;         // with what a stroke or a lift did since the last step
        out = [];
        return seen;
      },
    });
  }

  window.SH_PONG_MATCH = { createMatch, UPRIGHT };
})();
