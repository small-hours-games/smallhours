// Small Hours Ping Pong: the match. One ball, two ends, the rules of a point and the AI racket.
// No page and no picture: tv.js feeds it poses and strokes and draws what it says.
//
// End 0 plays from +z, end 1 from -z. Each end sees the table from its own side: `local()` turns
// the ball half around for end 1, so every stroke is worked out as if it came from +z.
(function () {
  'use strict';

  const { about, mul, faceOf } = window.SH_PONG_RACKET;
  const { TABLE, R, fly, bounce, overTable, aimAt, shotFrom, serveFrom } = window.SH_PONG_BALL;
  const { createHand, BLADE_R, HOME } = window.SH_PONG_HAND;

  const HELP = 0.7;
  const MEET_Z = 1.52;               // where a ball is best met
  // Before it, only a swing that is still going through when the ball arrives. The phone is quick
  // enough: nobody needs to swing at a ball that is not there yet. The strokes of one player come up to
  // 0.05 s before and after the hardest turning, so even in a hot rally there is room for that.
  const EARLY_S = 0.15, EARLY_LEAST_S = 0.1;
  const GOOD_S = 0.02;               // this far off is still in time: no hand and no phone is more exact
  const NEAR_M = 0.3;                // and the ball is struck at the racket, never further out
  const TAKEOVER_S = 0.15;           // the real swing may come this soon after a wind-up that touched the ball
  // How long after the best moment a swing still hits, and how much of a player's usual delay, learned
  // stroke by stroke, is forgiven on top. Straight from the phone only the TV's picture is behind; a
  // swing that came round by the server (WebSocket) gets more. block: no swing by then, and the ball
  // meets the racket as it is held.
  const DIRECT = { late: 0.13, lag: 0.06, block: 0.11 }, RELAYED = { late: 0.18, lag: 0.13, block: 0.15 };
  const LATE_LEAST_S = 0.05;         // however hot the rally
  const LAG_FIRST = 0.02, LAG_LEAST = -0.05, LAG_LEARN = 0.25;
  const GLIDE = 2.7;                 // m/s sideways: a wide, fast ball can be out of reach
  const REACH_X = 0.4;
  const TOSS_V = 2.15, SERVE_WAIT_S = 14;
  const TOSS_HIT_S = 0.62;           // when the AI strikes its toss
  const TOSS_SPEED = 2.2, CLEAR_SPEED = 3.5;   // m/s: what serves a tossed ball, and what serves without a toss
  const POINT_S = 1.7;
  const OPEN_SIDE = 0.1;             // the AI plays a little more to the forehand side, as people do
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const other = i => 1 - i;

  // A racket held up, its red or black side to the table.
  const UPRIGHT = mul(about([0, 0, 1], -0.3), mul(about([0, 1, 0], Math.PI), about([1, 0, 0], 0.12)));

  function createMatch({ bots = [false, false], random = Math.random } = {}) {
    const ball = { x: 0, y: -1, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 };
    const ends = bots.map(bot => ({ bot, hand: createHand(), stroke: null, swungAt: -9, swing: 0, q: UPRIGHT, plan: null, lead: 0, lag: LAG_FIRST, line: DIRECT }));
    const m = { ball, ends, phase: 'idle', server: 0, rally: 0, longest: 0, clock: 0, pointWinner: null, inPlay: false };
    let hitter = 0, last = null, since = 0, onOwn = false, landed = 0, meet = null, serving = false, dropped = false, out = [];

    const sign = i => (i === 0 ? 1 : -1);
    const local = (b, i) => ({ x: b.x * sign(i), y: b.y, z: b.z * sign(i), vx: b.vx * sign(i), vy: b.vy, vz: b.vz * sign(i), spin: b.spin });
    function launch(i, shot) {
      ball.vx = shot.vx * sign(i);
      ball.vy = shot.vy;
      ball.vz = shot.vz * sign(i);
      ball.spin = shot.spin;
    }
    /** A rally heats up: every stroke is a little faster, and the moment to hit gets shorter. */
    const haste = () => 1 + Math.min(0.5, 0.028 * m.rally);
    const calm = () => clamp(4 / Math.max(1, Math.hypot(ball.vx, ball.vz)), 0.6, 1) * (1 - Math.min(0.6, 0.035 * Math.max(0, m.rally - 3)));
    const early = () => Math.max(EARLY_LEAST_S, EARLY_S * calm());
    const lateBy = e => Math.max(LATE_LEAST_S, e.line.late * calm());
    const face = i => (ends[i].bot ? ends[i].q : ends[i].pose.q);

    /** Where and when end i can best meet the ball that is on its way: { x, y, z, at }, or null. */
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
        const short = touched && b.vy < 0 && b.z < MEET_Z && b.z + b.vz * ((b.vy + Math.sqrt(b.vy * b.vy + 2 * 5.2 * Math.max(0, b.y - TABLE.top))) / 5.2) < TABLE.halfL;
        if (touched && (b.z >= MEET_Z || short)) return { x: b.x, y: b.y, z: b.z, at: m.clock + t };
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

    // --- The AI racket
    function plan(i) {
      const p = ends[i].plan = { at: 0, how: 'rest' };
      if (!meet) return;
      const pace = Math.hypot(ball.vx, ball.vz);
      // Long rallies, fast balls, wide balls and spin wear it down; far ahead it takes it easier.
      const risk = 0.05 + 0.007 * m.rally + Math.max(0, pace - 4.2) * 0.04 + Math.max(0, Math.abs(meet.x) - 0.42) * 0.22 + Math.abs(ball.spin) * 0.04 + clamp(ends[i].lead, -5, 7) * 0.018;
      p.at = meet.at + (random() - 0.5) * 0.05;
      p.how = random() < clamp(risk, 0.015, 0.6) ? ['late', 'net', 'long'][Math.floor(random() * 3)] : 'good';
    }

    function botShot(i) {
      const b = local(ball, i), how = ends[i].plan.how, they = ends[other(i)];
      const away = -clamp(-they.hand.reach(), -0.5, 0.5);
      const x = clamp((random() - 0.5) * 1.2 + away * 0.35 - Math.sign(they.hand.home.x) * OPEN_SIDE, -0.66, 0.66), high = b.y > TABLE.top + 0.4;
      const spin = high ? 0.1 : clamp((random() - 0.35) * 1.1, -0.45, 0.6), pace = high ? 5 : (3.2 + random() * 1.3) * haste();
      const shot = aimAt(b, x, -(0.65 + random() * 0.45), pace, spin, 0.05);
      if (how === 'net') { shot.vy -= 0.75; shot.vz *= 0.9; } else if (how === 'long') { shot.vy += 0.9; shot.vz *= 1.25; }
      return { vx: shot.vx, vy: shot.vy, vz: shot.vz, spin, kind: high ? 'smash' : spin > 0.3 ? 'topspin' : spin < -0.3 ? 'chop' : 'drive', power: clamp((pace - 3) / 3, 0, 1) };
    }

    /** How the AI holds its racket: ready, back, through the ball. */
    function botPose(i) {
      const e = ends[i], p = e.plan;
      let a = 0;
      if (p && p.at) {
        const t = m.clock - p.at;
        if (t > -0.32 && t < 0) a = -Math.sin((t + 0.32) / 0.32 * Math.PI) * 0.9 + Math.max(0, (t + 0.08) / 0.08) * 0.6;
        else if (t >= 0 && t < 0.35) a = 0.6 + Math.sin(t / 0.35 * Math.PI) * 0.7 - t / 0.35 * 0.6;
      }
      e.q = mul(about([0, 1, 0], a), mul(about([1, 0, 0], -a * 0.35), UPRIGHT));
      return { q: e.q, p: [0, 0, 0], v: [0, 0, 0] };
    }

    // --- People
    function swingAt(i) {
      const e = ends[i], st = e.stroke, off = st.at - meet.at, late = off - e.lag;
      e.stroke = null;
      e.lag = clamp(e.lag + (off - e.lag) * LAG_LEARN, LAG_LEAST, e.line.lag);
      const b = local(ball, i), dx = b.x - e.hand.reach();
      if (Math.abs(dx) > REACH_X) return;                     // out of reach: the swing goes past it
      const clean = clamp(1 - Math.max(0, Math.abs(late) - GOOD_S) / (late < 0 ? early() : lateBy(e)) * 0.75 - Math.max(0, Math.abs(dx) - 0.12) * 1.2, 0, 1);
      const shot = shotFrom(st, b, HELP, haste());
      if (shot.kind === 'drive') {
        // A flat stroke takes on what the ball brings: backspin pulls it down, topspin carries it on.
        if (b.spin < -0.35) shot.vy += (b.spin + 0.35) * 0.9;
        else if (b.spin > 0.5) shot.vy += (b.spin - 0.5) * 0.7;
      }
      if (clean < 0.35) {
        // Off the edge: slower and not quite where it was meant to go. Hit hard, it flies off.
        const wild = (0.35 - clean) / 0.35;
        shot.vx += (random() - 0.5) * wild * 1.3;
        shot.vy += (random() - 0.35) * wild * (0.35 + shot.power * 1.1);
        shot.vz *= 1 - wild * 0.18;
      } else if (shot.power > 0.8 && clean < 0.5) shot.vy += (0.5 - clean) * 2.4;   // hard and badly timed: long
      const again = hitter === i;
      sent(i, shot, { wing: st.side, speed: st.speed, clean, again, kind: clean < 0.35 ? 'edge' : shot.kind, shot: shot.kind, x: clamp(dx / 0.3, -1, 1), y: clamp((b.y - e.hand.blade[1]) / 0.3, -1, 1) });
    }

    /** The ball meets a racket that is only held out. A soft ball comes back; spin has to be answered. */
    function block(i) {
      const e = ends[i], b = local(ball, i), { n } = faceOf(face(i)), dx = b.x - e.hand.blade[0], dy = b.y - e.hand.blade[1];
      if (n[2] > -0.35 || Math.abs(dx) > BLADE_R * 1.7 || Math.abs(dy) > BLADE_R * 2.4) return false;
      const pace = Math.hypot(b.vx, b.vz), spin = b.spin - (n[1] < -0.2 ? 0.45 : 0) + (n[1] > 0.25 ? 0.35 : 0);
      const shot = aimAt(b, clamp(n[0] * 0.8, -0.7, 0.7), -clamp(0.45 + pace * 0.1, 0.5, 1.05), 2.5 + pace * 0.12, 0, 0.09);
      if (spin > 0.22) { shot.vy += spin * 1.1; shot.vz *= 1 + spin * 0.5; } else if (spin < -0.22) shot.vy += spin * 1.5;
      if (pace > 3.6) { shot.vy += (pace - 3.6) * 0.55; shot.vz *= 1 + (pace - 3.6) * 0.25; }
      sent(i, { vx: shot.vx, vy: shot.vy, vz: shot.vz, spin: 0, kind: 'block', power: 0 }, { x: clamp(dx / BLADE_R, -1, 1), y: clamp(dy / BLADE_R, -1, 1) });
      return true;
    }

    // --- The serve
    const holdAt = i => { const h = ends[i].hand; return { x: h.reach() - Math.sign(h.home.x) * 0.24, y: HOME.y + 0.02, z: HOME.z - 0.16 }; };
    function hold() {
      const at = holdAt(m.server), s = sign(m.server);
      Object.assign(ball, { x: at.x * s, y: at.y, z: at.z * s, vx: 0, vy: 0, vz: 0, spin: 0 });
    }
    function toss() {
      m.phase = 'toss';
      since = m.clock;
      ball.vy = TOSS_V;
      ball.vx = 0.216 * sign(m.server) * Math.sign(ends[m.server].hand.home.x);     // towards the racket
      out.push({ type: 'toss', by: m.server });
      if (ends[m.server].bot) ends[m.server].plan = { at: m.clock + TOSS_HIT_S, how: 'serve' };
    }
    function serveNow(st) {
      const i = m.server, b = local(ball, i), up = Math.abs(b.y - (HOME.y + 0.25));
      m.phase = 'rally';
      m.inPlay = true;
      serving = true;
      const shot = serveFrom(st, b, HELP);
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
      out.push({ type: 'point', winner, why: ace ? 'ace' : why, rally: m.rally });
    }

    /** One small step of the ball, with net, table and floor. */
    function move(h) {
      const z = ball.z, wasUp = ball.y;
      fly(ball, h);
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
        const mine = m.phase === 'rally' && hitter !== i, near = mine && meet && m.clock - since > 0.1;
        let to = e.hand.home;
        if (near) to = { x: clamp(meet.x, -1.1, 1.1), y: clamp(meet.y, 0.84, 1.4), z: clamp(meet.z + 0.1, 0.9, HOME.z) };
        e.hand.move(dt, e.pose, to, e.bot && e.plan && e.plan.how !== 'late' ? 5 : GLIDE);
      });

      if (m.phase === 'serve') {
        hold();
        const wait = m.clock - since;
        if (ends[m.server].bot ? wait > 1.2 : wait > SERVE_WAIT_S) toss();
        return;
      }
      if (m.phase === 'toss') {
        const e = ends[m.server], b = ball;
        b.y += b.vy * dt - 2.6 * dt * dt;
        b.vy -= 5.2 * dt;
        b.x += b.vx * dt;
        const auto = !e.bot && !poses[m.server].live;       // its phone is gone: the match goes on
        if (e.bot || auto) {
          if (m.clock - since > TOSS_HIT_S) serveNow({ v: [(random() - 0.5) * 2, (random() - 0.5) * 4, -4], q: mul(about([0, 1, 0], (random() - 0.5) * 0.9), UPRIGHT), speed: 2.5 + random() * 3 });
        } else if (b.y < HOME.y - 0.12) { m.phase = 'serve'; since = m.clock; dropped = true; hold(); out.push({ type: 'dropped', by: m.server }); }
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
            if (b.z > 0.2) { const shot = shotFrom(st, b, HELP, haste()); sent(hitter, shot, { wing: st.side, speed: st.speed, again: true, shot: shot.kind }); }
          } else h.stroke = null;
        }
        if (e.stroke && !e.bot && meet && e.stroke.at < meet.at + Math.min(0, e.lag) - early()) {
          e.stroke = null;
          out.push({ type: 'early', by: i });
        }
        if (!meet || !landed || (serving && !onOwn)) {
          if (e.stroke && m.clock - e.stroke.at > EARLY_S) e.stroke = null;
          continue;
        }
        const t = m.clock - meet.at - e.lag;
        if (e.bot) {
          if (e.plan && e.plan.how !== 'late' && m.clock >= e.plan.at) { serving = false; sent(i, botShot(i), {}); }
          continue;
        }
        if (local(ball, i).z < meet.z - NEAR_M || t > e.line.late) continue;
        if (e.stroke && t <= lateBy(e)) { serving = false; swingAt(i); } else if (t > e.line.block && e.pose.live && m.clock - e.swungAt > 0.35) {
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
        ends.forEach((e, k) => { e.stroke = null; e.plan = null; e.lead = leads ? leads[k] : 0; });
        hold();
      },
      stroke(i, st) {
        const e = ends[i];
        if (e.bot) return;
        e.swungAt = m.clock;
        e.swing = st.speed;
        e.line = st.relayed ? RELAYED : DIRECT;
        e.lag = Math.min(e.lag, e.line.lag);
        const clear = st.speed > CLEAR_SPEED;
        // The start of a swing can pass for a toss, so a clear one needs no wait after it.
        if (m.server === i && m.phase === 'toss' && (clear || (st.speed > TOSS_SPEED && m.clock - since > 0.12))) { serveNow(st); return; }
        // No toss: a clear swing serves too. Nobody has to learn it first. The wait keeps out the end of
        // the last point; after a toss that came down there is none.
        if (m.server === i && m.phase === 'serve' && clear && (dropped || m.clock - since > 0.7)) { serveNow(st); return; }
        if (m.phase === 'rally') e.stroke = { v: st.v, q: st.q, side: st.side, speed: st.speed, at: m.clock };
      },
      lift(i) {
        if (m.phase === 'serve' && m.server === i && !ends[i].bot && m.clock - since > (dropped ? 0.2 : 0.5)) toss();
      },
      meeting: () => meet,

      /** poses: for each end { q, p, v, live }, live false while a phone is silent. */
      step(dt, poses) {
        advance(dt, poses);
        const seen = out;         // with what a stroke or a lift did since the last step
        out = [];
        return seen;
      },
    });
  }

  window.SH_PONG_MATCH = { createMatch, UPRIGHT };
})();
