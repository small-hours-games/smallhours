// Small Hours Tennis: the match. One ball, two ends, running, the rules of a point and the computer's player.
// No page and no picture: the TV feeds it strokes and draws what it says. Same input and random, same match.
//
//   const m = SH_TENNIS_MATCH.createMatch({ bots: [false, true], random, level: 'normal', rivals: [null, 'Turbo'], place: 'seaside' });     // the place decides how the ball bounces
//   m.serve(server, { second, side: 'right' | 'left', leads: [points ahead, ..] });     // the next serve
//   m.lift(i); m.stroke(i, { v, q, speed, side (none: a swipe), swipe, relayed }); m.setLeft(i, on);
//   for (const e of m.step(dt, [{ live, away }, ..])) ...     // live: its phone is heard, away: it is gone
//   Against the computer nothing is served while the person is away; with two people that waits only briefly.
//
// All places are on the court (x right, z towards end 0), for both ends. ends[i]: { x, z, vx, vz, home { x, z },
// left, lag, bot, rival, side: 'fh' | 'bh' (what the ball will need), reach: 0 easy .. 1 full stretch .. more:
// it will not get there, swing: { at, wing, kind, power, hit } (the last one), plan (a rival's: at, shot) }.
// meeting(): { at, x, y, z, end, volley } or null. Compare m.clock with at.
// Events: toss, dropped { by }, hit { by, x, y, z, kind, wing, clean, off, power, speed, spin, again, serve, stretch, volley, wrong },
// miss { by, wing, off, why: 'early' | 'late' | 'reach' }, bounce { x, z, in (always, from the second one on), end, live, n, serve, power }, net, cord { x, y },
// fault { by, second, why }, point { winner, why, rally, off (seconds, when the loser swung past it), slip (why a
// rival failed: 'own' | 'pace' | 'reach' | 'spin' | 'tired') }, and ready { second }: call serve() now, with second.
// A swing without a toss serves from y 1.75, so there the ball jumps up from the hand.
(function () {
  'use strict';

  const { COURT, R, clamp, netAt, fly, bounce, aimAt, shotFrom, serveFrom } = window.SH_TENNIS_BALL;

  // Around the best moment a swing hits. Before it the ball is met further in front, after it beside the body.
  const EARLY_S = 0.21, EARLY_LEAST_S = 0.09, GOOD_S = 0.02, NEAR_M = 1.1;
  // How long after it a swing still hits, and how much of a player's usual delay, learned stroke by stroke,
  // is forgiven on top. Straight from the phone only the TV's picture is behind; a swing that came round
  // by the server (WebSocket) gets more.
  const DIRECT = { late: 0.19, lag: 0.06 }, RELAYED = { late: 0.23, lag: 0.13 };
  const LATE_LEAST_S = 0.085, LAG_FIRST = 0.02, LAG_LEAST = -0.05, LAG_LEARN = 0.25;
  const TAKEOVER_S = 0.15;           // the real swing may come this soon after a wind-up that touched the ball
  const CLOSE_M = 0.4;               // a ball this near the body may be played with either side
  // A swipe costs nothing, so many of them must not be better than one in time: an empty one takes a moment,
  // and the ball is harder to catch after it.
  const SWIPE_REST_S = 0.35, SWIPE_LESS = 0.9, SWIPE_LEAST = 0.8;
  // Running. Nobody starts or stops at once.
  const FEET = 3.4, HURRY = 12, BACK_FEET = 2.3, WALK = 3.6, READ_S = 0.14, FOLLOW_S = 0.28;
  const ARM = 0.8, FRONT = 0.7, EASY_M = 1, REACH_M = 1.65;     // from the body to the ball: to the side, in front, without and with a lunge
  const OPEN = 0.45, WAIT_Z = 12.5;  // where people wait: a little to the backhand side, so the forehand has room
  // The toss floats a little: from 0.3 to 1.1 s after it there is something to hit, best at 0.8.
  const HAND_Y = 1.2, TOSS_V = 4.55, TOSS_G = 7, TOSS_BEST_S = 0.78, LOW_Y = 1.75;
  const TOSS_SPEED = 2.2, CLEAR_SPEED = 3.5;         // m/s: what serves a tossed ball, and what serves without a toss
  // The racket goes up and back before a hard serve, and that can look like a soft stroke: soon after the toss, or
  // with the back of the phone. Such a one waits for the real swing, and serves only if none comes.
  const WINDUP_SPEED = 7, WINDUP_S = 0.3, RISING_S = 0.45, HIGH_S = 1;
  /** How long a stroke waits, t seconds after the toss (null: there was none). 0: it is the serve. */
  const holdFor = (st, t) => (!st.side || st.swipe || st.speed >= WINDUP_SPEED ? 0 : Math.max(st.side === 'bh' ? WINDUP_S : 0, t !== null && t < RISING_S ? HIGH_S - t : 0));
  const RISK = 0.6, BACK_S = 1.5;    // how often a very hard first serve far from the best moment fails; after a phone came back
  const SERVE_WAIT_S = 14, AWAY_WAIT_S = 3, POINT_S = 2.1, FAULT_S = 1.3;
  const other = i => 1 - i, sign = i => (i === 0 ? 1 : -1);
  const SURFACE = { stadium: 'hard', seaside: 'clay', city: 'fast', clay: 'clay', fast: 'fast' };

  function createMatch({ bots = [false, false], random = Math.random, level = 'normal', rivals = [], surface, place } = {}) {
    const RIVALS = window.SH_TENNIS_RIVALS, grade = RIVALS.levelOf(level), solo = bots.some(Boolean);      // loaded after this file
    const floor = SURFACE[place] || SURFACE[surface] || 'hard', help = solo ? grade.help : 0.6;
    const ball = { x: 0, y: HAND_Y, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 };
    const ends = bots.map((bot, i) => ({
      bot, rival: bot ? RIVALS.pick(rivals[i]) : null, x: 0, z: WAIT_Z * sign(i), vx: 0, vz: 0, home: { x: 0, z: WAIT_Z * sign(i) }, left: false,
      lag: LAG_FIRST, line: DIRECT, side: 'fh', reach: 0, stroke: null, missed: null, less: 1, restTill: 0, gift: false, swing: { at: -9, wing: 'fh', kind: 'flat', power: 0, hit: false }, plan: null, come: false, lead: 0, idle: 0,
    }));
    const m = { ball, ends, phase: 'idle', server: 0, side: 'right', second: false, rally: 0, longest: 0, clock: 0, pointWinner: null, inPlay: false, surface: floor };
    let hitter = 0, last = null, since = 0, landed = 0, meet = null, serving = false, dropped = false, down = false, walk = null, goesOn = 0, windup = null, waitTill = 0, missing = [false, false], out = [];

    const local = (b, i) => ({ x: b.x * sign(i), y: b.y, z: b.z * sign(i), vx: (b.vx || 0) * sign(i), vy: b.vy, vz: (b.vz || 0) * sign(i), spin: b.spin });
    const hand = i => (ends[i].left ? -1 : 1);
    const launch = shot => { ball.vx = shot.vx; ball.vy = shot.vy; ball.vz = shot.vz; ball.spin = shot.spin; };
    /** A rally heats up: every stroke is a little faster, and the moment to hit gets shorter. */
    const haste = () => 1 + Math.min(0.5, 0.045 * Math.max(0, m.rally - 1));
    const calm = () => clamp(24 / Math.max(1, Math.hypot(ball.vx, ball.vz)), 0.8, 1) * (1 - Math.min(0.65, 0.05 * Math.max(0, m.rally - 4)));
    const early = () => Math.max(EARLY_LEAST_S, EARLY_S * calm()), lateBy = e => Math.max(LATE_LEAST_S, e.line.late * calm());
    const inCourt = b => Math.abs(b.x) <= COURT.halfW + R && Math.abs(b.z) <= COURT.halfL + R;
    /** The service box across from the server. */
    const inBox = b => {
      const x = b.x * sign(m.server) * (m.side === 'right' ? -1 : 1), z = -b.z * sign(m.server);
      return x >= -R && x <= COURT.halfW + R && z > 0 && z <= COURT.service + R;
    };

    /**
     * Where and when end i best meets the ball on its way: about hip high, or over the head for a high one,
     * after the bounce or at the net before it, and where the feet can be in time. null: it will not come in.
     */
    function whereToMeet(i) {
      const b = local(ball, i), p = local(ends[i], i), bot = ends[i].rival;
      const feet = bot ? bot.feet * grade.feet : FEET, read = bot ? Math.max(0.12, bot.read + grade.read + (serving ? 0.12 : 0)) : READ_S;
      let hops = landed, best = null, least = 99, peak = b.y;
      for (let t = 1 / 120; t < 4; t += 1 / 120) {
        const z = b.z;
        fly(b, 1 / 120);
        if (z < 0 && b.z >= 0 && b.y - R < netAt(b.x)) break;
        if (b.vy < 0 && b.y <= R) {
          if (hops || b.z < 0 || !(serving ? inBox(local(b, i)) : inCourt(b))) break;
          hops = 1;
          bounce(b, floor);
        }
        peak = Math.max(peak, b.y);
        if (b.z < 1 || b.z > 14.2 || b.y < 0.3 || b.y > 2.7) continue;
        const air = !hops, high = b.vy < 0 && b.y > 1.9;
        if (air && (serving || !(p.z < 8.5 || (high && peak > 3.8 && b.z < 9.5)))) continue;
        const far = Math.hypot(Math.max(0, Math.abs(b.x - p.x) - ARM), b.z + FRONT - p.z), late = far / feet + (far > 0.3 ? 0.2 : 0) + read - t;
        const cost = Math.min(Math.abs(b.y - 1.05), high ? Math.abs(b.y - 2.3) + 0.3 : 9) + Math.max(0, b.z - 12.4) * 0.4 + Math.max(0, 11.6 - b.z) * 0.04
          + (air ? 0.2 : 0) + (b.vy > 1.5 ? 0.12 : 0) + Math.max(0, late) * 6;
        if (cost < least) { least = cost; best = { x: b.x, y: b.y, z: b.z, at: m.clock + t, end: i, volley: air, late }; }
      }
      // A ball that is going out is left alone, also at the net.
      if (!best || (best.volley && !hops && !landsIn(i))) return null;
      return best;
    }
    function landsIn(i) {
      const b = local(ball, i);
      for (let t = 0; t < 4 && b.y > R; t += 1 / 120) fly(b, 1 / 120);
      return inCourt(b);
    }

    function getReady(i) {
      const e = ends[i], s = sign(i);
      meet = whereToMeet(i);
      e.stroke = null;
      e.missed = null;
      e.less = 1;
      e.plan = null;
      goesOn = m.clock + READ_S;
      if (meet) {
        // With a little time they run round the ball to play a forehand.
        const p = local(e, i), rel = (meet.x - p.x) * hand(i), spare = meet.at - m.clock - READ_S - 0.2 - Math.max(0, ARM - rel) / FEET;
        e.side = rel > (spare > 0.1 ? -0.45 : 0) ? 'fh' : 'bh';
        meet.x *= s;
        meet.z *= s;
        const side = (e.side === 'fh' ? 1 : -1) * hand(i) * s * (meet.y > 1.9 ? 0.35 : 1);
        meet.stand = { x: meet.x - ARM * side, z: meet.z + FRONT * s };
        if (e.bot) plan(i);
      }
    }

    function sent(i, shot, extra) {
      const from = { x: ball.x, y: ball.y, z: ball.z };
      launch(shot);
      hitter = i;
      ends[i].gift = !!extra.wrong;
      landed = 0;
      down = false;
      since = m.clock;
      if (!extra.again) m.rally += 1;
      const e = ends[i];
      last = { by: i, speed: extra.stroke || 0, at: m.clock };
      const wing = extra.wing || e.side;
      e.swing = { at: m.clock, wing, kind: shot.kind, power: shot.power, hit: true };
      // Back towards the middle of what can come now.
      const s = sign(i), x = clamp(-shot.x * s * 0.14, -0.6, 0.6) - hand(i) * (e.bot ? 0.25 : OPEN);
      e.home = { x: x * s, z: (e.come ? 3.6 : WAIT_Z + (e.bot ? e.rival.deep : 0)) * s };
      ends[i].missed = null;                                 // it was hit after all
      getReady(other(i));
      out.push({ type: 'hit', by: i, ...from, kind: shot.kind, wing, clean: 1, off: 0, power: shot.power, spin: shot.spin, speed: Math.round(Math.hypot(shot.vx, shot.vy, shot.vz) * 3.6), again: false, serve: shot.kind === 'serve', stretch: 0, volley: false, wrong: false, ...extra, stroke: undefined });
    }
    const missed = (i, off, why, wing) => {
      // The swing that came nearest says why: not the take-back before it, nor the way back after it.
      const was = ends[i].missed;
      if (!was || (was.why !== 'reach' && Math.abs(off) < Math.abs(was.off))) ends[i].missed = { off, why };
      ends[i].swing = { at: m.clock, wing: wing || ends[i].side, kind: 'flat', power: 0.5, hit: false };
      out.push({ type: 'miss', by: i, wing: wing || ends[i].side, off, why });
    };

    // --- The computer's player
    /** The one across the net, seen from end i. */
    const facing = i => { const o = other(i), p = local(ends[o], i), home = local(ends[o].home, i); return { open: -hand(o), x: p.x + (home.x - p.x) * 0.5, near: -p.z < 7 }; };
    function plan(i) {
      const e = ends[i];
      e.plan = RIVALS.decide(e.rival, grade, { y: meet.y, z: meet.z * sign(i), at: meet.at, volley: meet.volley }, { serve: serving, smash: ends[hitter].swing.kind === 'smash', pace: Math.hypot(ball.vx, ball.vz), spin: ball.spin, late: meet.late, rally: m.rally, lead: e.lead, now: m.clock, facing: facing(i), gift: ends[hitter].gift }, random);
      goesOn = e.plan.go;
    }
    const reachOf = e => Math.abs(ball.x - e.x);
    const stretchOf = d => clamp((d - EASY_M) / (REACH_M - EASY_M), 0, 1);
    function botHits(i) {
      const e = ends[i], p = e.plan, b = local(ball, i), d = Math.hypot(reachOf(e), Math.max(0, Math.abs(ball.z - e.z) - 0.8));
      if (p.how === 'late') { if (m.clock > p.at + 0.13) { p.over = true; missed(i, 0.15, 'late'); } return; }
      p.over = true;
      if (d > REACH_M) { p.cause = 'reach'; if (d < REACH_M + 0.8) missed(i, 0, 'reach'); return; }
      const stretch = stretchOf(d), to = RIVALS.aim(e.rival, grade, p.shot, stretch, b, facing(i), random);
      if (p.how === 'long') to.z = -(12.7 + random() * 1.4);
      else if (p.how === 'wide') to.x = (to.x < 0 ? -1 : 1) * (4.6 + random() * 0.8);
      const calmly = p.shot.kind === 'smash' || p.shot.kind === 'lob' || p.shot.kind === 'drop' || stretch > 0.45;
      const shot = aimAt(b, to.x, to.z, to.pace * (calmly ? 1 : haste()), to.spin, to.clear);
      if (p.how === 'net') intoNet(b, shot);
      serving = false;
      e.come = p.come || (e.come && meet && meet.volley);
      sent(i, { vx: shot.vx * sign(i), vy: shot.vy, vz: shot.vz * sign(i), spin: to.spin, kind: stretch > 0.45 && p.shot.kind !== 'lob' ? 'slice' : p.shot.kind, power: clamp((to.pace - 13) / 13, 0, 1), x: to.x * sign(i) }, { stretch, volley: p.shot.volley });
    }
    /** Bends a shot down so that it ends in the net. For the near player. */
    function intoNet(b, shot) {
      const t = b.z / Math.max(1, -shot.vz), x = { ...b, ...shot };
      fly(x, t);
      shot.vy -= Math.max(0, x.y - 0.35 - random() * 0.4) / t;
    }

    // --- People
    function swingAt(i) {
      const e = ends[i], st = e.stroke, off = st.at - meet.at, late = off - e.lag, room = (late < 0 ? early() : lateBy(e)) * e.less;
      e.stroke = null;
      e.lag = clamp(e.lag + (off - e.lag) * LAG_LEARN, LAG_LEAST, e.line.lag);
      const d = reachOf(e);
      if (d > REACH_M || Math.abs(ball.z - e.z) > 3) { missed(i, late, 'reach', st.side); return; }
      const timing = clamp(Math.sign(late) * Math.max(0, Math.abs(late) - GOOD_S) / (room - GOOD_S), -1, 1), stretch = stretchOf(d), wrong = st.side !== e.side && meet.y < 1.9 && d > CLOSE_M;
      const shot = shotFrom(st, ball, { timing, help, haste: haste(), end: i, stretch, hand: hand(i), wrong, stray: wrong ? random() * 2 - 1 : 0 });
      const clean = clamp(1 - Math.pow(Math.abs(timing), 1.4) * 0.8 - stretch * 0.25 - (wrong ? 0.35 : 0), 0, 1);
      serving = false;
      sent(i, shot, { wing: st.side, stroke: st.speed, clean, off: late, stretch, wrong, volley: meet.volley });
    }

    // --- The serve
    const spotOf = i => {
      const s = sign(i), side = m.side === 'right' ? 1 : -1, deep = ends[i].bot ? ends[i].rival.deep * 0.6 : 0;
      return i === m.server ? { x: side * 1.1 * s, z: 12.15 * s } : { x: (side * 3.1 - hand(i) * OPEN) * s, z: (12.6 + deep) * s };
    };
    function hold() {
      const e = ends[m.server], s = sign(m.server);
      Object.assign(ball, { x: e.x + 0.25 * hand(m.server) * s, y: HAND_Y, z: e.z - 0.4 * s, vx: 0, vy: 0, vz: 0, spin: 0 });
    }
    function toss() {
      m.phase = 'toss';
      since = m.clock;
      ball.vy = TOSS_V;
      out.push({ type: 'toss', by: m.server });
      if (ends[m.server].bot) ends[m.server].plan = { at: m.clock + TOSS_BEST_S, how: 'serve', shot: { kind: 'serve' } };
    }
    /** at: when it was swung. */
    function serveNow(st, timing, at = m.clock) {
      const i = m.server, off = at - since - TOSS_BEST_S, tossed = m.phase === 'toss';
      windup = null;
      m.phase = 'rally';
      m.inPlay = true;
      serving = true;
      ball.y = Math.max(ball.y, LOW_Y);
      // As hard as one can and not quite in time is a risk. A calmer one goes in, and so does the second.
      const risk = m.second || !tossed ? 0 : RISK * clamp((clamp((st.speed - 2.5) / 13.5, 0, 1) - 0.72) / 0.2, 0, 1) * clamp((Math.abs(off - ends[i].lag) - 0.1) / 0.15, 0, 1);
      const shot = serveFrom(st, ball, { box: m.side, second: m.second, timing, help, end: i, hand: hand(i), wild: risk > 0 && random() < risk });
      sent(i, shot, { wing: st.side, stroke: st.speed, clean: 1 - Math.abs(timing) * 0.7, off, side: m.side, second: m.second });
    }
    function botServes(i) {
      const e = ends[i], b = local(ball, i), to = m.side === 'right' ? -1 : 1;
      // Seen by the one who waits for it, the outside of the box is on this side.
      const s = RIVALS.serve(e.rival, grade, m.second, random, hand(other(i)) === -to ? 1 : -1), x = to * s.x * COURT.halfW;
      const shot = aimAt(b, x, s.how === 'long' ? -7.4 - random() : s.z, s.pace, s.spin, 0.15);
      if (s.how === 'net') intoNet(b, shot);
      m.phase = 'rally';
      m.inPlay = true;
      serving = true;
      e.come = !m.second && random() < e.rival.net * 0.5;
      sent(i, { vx: shot.vx * sign(i), vy: shot.vy, vz: shot.vz * sign(i), spin: s.spin, kind: 'serve', power: clamp((s.pace - 18) / 18, 0, 1), x: x * sign(i) }, { wing: 'fh', side: m.side, second: m.second });
    }

    function point(winner, why) {
      if (m.phase !== 'rally') return;
      m.phase = 'point';
      m.inPlay = false;
      m.pointWinner = winner;
      since = m.clock;
      m.longest = Math.max(m.longest, m.rally);
      const lost = ends[other(winner)], e = { type: 'point', winner, why, rally: m.rally };
      if (why === 'winner') {
        // Swung and missed is not the same as beaten: the player wants to know which.
        if (m.rally === 1 && (lost.bot || !lost.missed)) e.why = 'ace';
        else if (lost.missed && lost.missed.why !== 'reach') e.why = 'missed';
      }
      if (lost.missed && !lost.bot) e.off = lost.missed.off;
      if (lost.bot && lost.plan && lost.plan.cause) e.slip = lost.plan.cause;
      m.second = false;
      out.push(e);
    }
    function fault(why) {
      const by = m.server;
      out.push({ type: 'fault', by, second: m.second, why });
      if (m.second) { point(other(by), 'double'); return; }
      m.phase = 'point';
      m.inPlay = false;
      m.pointWinner = null;
      m.second = true;
      since = m.clock;
    }

    /** One small step of the ball, with net, court and fence. */
    function move(h) {
      const z = ball.z;
      fly(ball, h);
      if (z * ball.z <= 0 && z !== ball.z && Math.abs(ball.x) < COURT.postX && !down) {
        const over = ball.y - netAt(ball.x);
        if (over < 0) {
          ball.z = z;
          ball.vz *= -0.08;
          ball.vx *= 0.2;
          ball.vy = Math.min(0, ball.vy) * 0.3;
          ball.spin = 0;
          down = true;
          meet = null;
          out.push({ type: 'net', x: ball.x, y: ball.y });
        } else if (over < R) {
          // The net cord: it trickles over.
          ball.vz *= 0.5;
          ball.vy = 1.8;
          out.push({ type: 'cord', x: ball.x, y: ball.y });
          if (m.phase === 'rally') getReady(other(hitter));
        }
      }
      if (ball.y <= R && ball.vy < 0) {
        const end = ball.z > 0 ? 0 : 1, live = m.phase === 'rally', box = live && serving && !landed, good = end !== hitter && (box ? inBox(ball) : inCourt(ball));
        const hard = -ball.vy;
        bounce(ball, floor);
        if (hard < 0.6) ball.vy = 0;
        else out.push({ type: 'bounce', x: ball.x, z: ball.z, in: good || landed > 0, end, live, n: landed + 1, serve: box, power: clamp(hard / 10, 0, 1) });
        if (live) {
          if (end === hitter && !landed) { if (serving) fault('net'); else point(other(hitter), 'net'); } else if (landed) point(hitter, 'winner');
          else if (!good) { if (serving) fault('out'); else point(other(hitter), 'out'); }
        }
        landed += 1;
      }
      // The fence
      if (Math.abs(ball.z) > 19 || Math.abs(ball.x) > 9) {
        if (m.phase === 'rally') { if (landed) point(hitter, 'winner'); else if (serving) fault('out'); else point(other(hitter), 'out'); }
        if (Math.abs(ball.z) > 19) { ball.z = Math.sign(ball.z) * 19; ball.vz *= -0.3; } else { ball.x = Math.sign(ball.x) * 9; ball.vx *= -0.3; }
      }
    }

    // --- Feet
    function run(e, dt, to, most) {
      const dx = to.x - e.x, dz = to.z - e.z, far = Math.hypot(dx, dz), want = far < 0.02 ? 0 : Math.min(most, Math.sqrt(2 * HURRY * 0.8 * far));
      const ax = (far ? dx / far * want : 0) - e.vx, az = (far ? dz / far * want : 0) - e.vz, a = Math.hypot(ax, az), k = a > HURRY * dt ? HURRY * dt / a : 1;
      e.vx += ax * k;
      e.vz += az * k;
      e.x += e.vx * dt;
      e.z += e.vz * dt;
    }
    function feet(dt) {
      ends.forEach((e, i) => {
        const fast = e.bot ? e.rival.feet * grade.feet : FEET, toBall = m.phase === 'rally' && hitter !== i && meet;
        if (m.phase === 'toss' && i === m.server) run(e, dt, { x: e.x, z: e.z }, 0);
        else if (toBall && m.clock > goesOn) {
          // Late already: they step back with the ball.
          const past = Math.max(0, (ball.z - meet.z) * sign(i));
          run(e, dt, past ? { x: meet.stand.x, z: meet.stand.z + Math.min(past, 1.2) * sign(i) } : meet.stand, fast);
        }
        else if (toBall || m.clock - e.swing.at < FOLLOW_S || (m.phase === 'point' && m.clock - since < 0.7)) run(e, dt, { x: e.x, z: e.z }, 0);
        else if (m.phase === 'rally') run(e, dt, e.home, e.come ? fast : e.bot ? fast * 0.68 : BACK_FEET);
        else run(e, dt, walk ? walk[i] : e.bot ? { x: 0, z: WAIT_Z * sign(i) } : { x: e.x, z: e.z }, WALK);
        e.reach = toBall ? Math.max(0, meet.late * 3) + stretchOf(Math.abs(meet.x - e.x) - Math.max(0, meet.at - m.clock - 0.15) * fast) : 0;
      });
    }

    function advance(dt, poses) {
      m.clock += dt;
      missing = ends.map((e, i) => !e.bot && !!(poses[i] || {}).away);
      feet(dt);
      if (m.phase === 'idle') return;
      const e = ends[m.server], phone = poses[m.server] || {};
      if (windup && m.clock >= windup.until) { serveNow(windup.st, windup.timing, windup.at); return; }
      if (m.phase === 'serve') {
        hold();
        if (solo && missing.some(Boolean)) { since = m.clock; waitTill = m.clock + BACK_S; return; }
        if (m.clock < waitTill) return;
        const wait = m.clock - since;
        if (e.bot ? wait > e.rival.calm && (wait > 3.5 || ends.every((p, k) => Math.hypot(p.x - walk[k].x, p.z - walk[k].z) < 0.15)) : wait > (phone.away ? AWAY_WAIT_S : SERVE_WAIT_S)) { e.idle += 1; toss(); }
        return;
      }
      if (m.phase === 'toss') {
        ball.y += ball.vy * dt - TOSS_G / 2 * dt * dt;
        ball.vy -= TOSS_G * dt;
        const t = m.clock - since;
        // Its phone is gone, or nobody touches it: a toss made for them once is theirs to hit, after that the match goes on.
        if (e.bot || (phone.live === false && !(solo && phone.away)) || e.idle > 1) {
          if (t < TOSS_BEST_S) return;
          if (e.bot) botServes(m.server); else serveNow({ v: [(random() - 0.7) * 5, 0, -6], q: [0, 1, 0, 0], speed: 5 + random() * 3, side: 'fh' }, 0);
        } else if (windup && ball.y < 1.15 && ball.vy < 0) serveNow(windup.st, windup.timing, windup.at);
        else if (ball.y < 1 && ball.vy < 0) { m.phase = 'serve'; since = m.clock; dropped = true; hold(); out.push({ type: 'dropped', by: m.server }); }
        return;
      }

      for (let left = dt; left > 1e-6; left -= 1 / 240) {
        move(Math.min(left, 1 / 240));
        if (m.phase !== 'rally') { ends[0].stroke = ends[1].stroke = null; continue; }
        takeOver();
        const i = other(hitter), p = ends[i];
        if (p.bot) { if (p.plan && !p.plan.over && meet && m.clock >= p.plan.at) botHits(i); continue; }
        if (!p.stroke) continue;
        if (!meet) { p.stroke = null; continue; }
        const late = p.stroke.at - meet.at - p.lag;
        if (late < -early() * p.less) empty(i, late, 'early'); else if (late > lateBy(p) * p.less) empty(i, late, 'late');
        else if (ball.z * sign(i) >= Math.abs(meet.z) - NEAR_M && (landed || meet.volley)) swingAt(i);
      }
      if (m.phase === 'point' && m.clock - since > (m.second ? FAULT_S : POINT_S)) { m.phase = 'idle'; out.push({ type: 'ready', second: m.second }); }
    }

    function empty(i, late, why) {
      const e = ends[i];
      missed(i, late, why, e.stroke.side);
      if (e.stroke.swipe) { e.less = Math.max(SWIPE_LEAST, e.less * SWIPE_LESS); e.restTill = m.clock + SWIPE_REST_S; }
      e.stroke = null;
    }

    /** The hitter's real swing just after a wind-up that touched the ball. */
    function takeOver() {
      const i = hitter, e = ends[i], st = e.stroke;
      if (e.bot || !st || !last || last.by !== i) return;
      e.stroke = null;
      if (serving || landed || st.at - last.at > TAKEOVER_S || st.speed < last.speed * 1.35 || ball.z * sign(i) < 1) return;
      const shot = shotFrom(st, ball, { help, haste: haste(), end: i, hand: hand(i) });
      sent(i, shot, { wing: st.side, stroke: st.speed, again: true });
    }

    /** A person whose opponent's phone is gone waits a little before serving at nobody. */
    const waiting = i => missing[other(i)] && m.clock - since < AWAY_WAIT_S;

    return Object.assign(m, {
      serve(i, { second = false, side = 'right', leads = null } = {}) {
        Object.assign(m, { phase: 'serve', server: i, side: side === 'left' ? 'left' : 'right', second: !!second, rally: 0, inPlay: false });
        dropped = !!second;
        windup = null;
        waitTill = 0;
        since = m.clock;
        meet = null;
        serving = false;
        walk = [spotOf(0), spotOf(1)];
        ends.forEach((e, k) => { e.stroke = null; e.missed = null; e.plan = null; e.come = false; e.lead = leads ? leads[k] : 0; });
        // The very first time they are there already, unless a warm-up went before it.
        if (!m.clock) ends.forEach((e, k) => { if (!e.vx && !e.vz) { e.x = walk[k].x; e.z = walk[k].z; } });
        last = last || { by: -1, speed: 0, at: -9 };
        hold();
      },
      stroke(i, st) {
        const e = ends[i];
        if (e.bot) return;
        e.idle = 0;
        e.line = st.relayed ? RELAYED : DIRECT;
        e.lag = Math.min(e.lag, e.line.lag);
        const clear = st.speed > CLEAR_SPEED, t = m.clock - since, swipe = !!st.swipe || !st.side;
        if (m.server === i && (m.phase === 'toss' || m.phase === 'serve')) {
          const tossed = m.phase === 'toss', off = t - TOSS_BEST_S - e.lag;
          // The start of a swing can pass for a toss, so a clear one needs no wait after it. No toss: a clear swing
          // serves too, from lower down and so slower. Nobody has to learn it first.
          if (tossed ? !clear && (st.speed <= TOSS_SPEED || t <= 0.12) : !clear || t <= (dropped ? 0.3 : 0.7) || waiting(i)) return;
          const timing = tossed ? clamp(off / (off < 0 ? 0.95 : 0.5), -1, 1) : 0.2;
          const hold = holdFor(st, tossed ? t : null);
          if (!hold) serveNow(st, timing);
          else if (!windup || st.speed > windup.st.speed) windup = { st, timing, at: m.clock, until: Math.max(m.clock + hold, windup ? windup.until : 0) };
          return;
        }
        if (m.phase === 'rally' && !(swipe && m.clock < e.restTill)) e.stroke = { v: st.v, q: st.q, side: st.side || e.side, speed: st.speed, at: m.clock, swipe };
      },
      lift(i) {
        ends[i].idle = 0;
        if (m.phase === 'serve' && m.server === i && !ends[i].bot && m.clock - since > (dropped ? 0.2 : 0.5) && !waiting(i)) { windup = null; toss(); }
      },
      meeting: () => meet,
      setLeft(i, on) { ends[i].left = !!on; },
      step(dt, poses = []) {
        advance(dt, poses);
        const seen = out;         // with what a stroke or a lift did since the last step
        out = [];
        return seen;
      },
    });
  }

  /** The toss, for the warm-up: it is the same one. */
  const TOSS = { y: HAND_Y, v: TOSS_V, g: TOSS_G, best: TOSS_BEST_S, low: LOW_Y, speed: TOSS_SPEED, clear: CLEAR_SPEED, holdFor };
  window.SH_TENNIS_MATCH = { createMatch, TOSS };
})();
