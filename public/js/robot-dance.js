// The robots' own dance: Nova-7, Glitch and Turbo next to the logo when a song drops (lobby-show.js runs it,
// lobby-stage.js draws it). For songs whose beat map has `rounds` (scripts/steady-beatmap.py).
//
// robotDance.roundAt(map, t)            the round on show at t: { round, open, jump, land, end, close }, or null
// robotDance.pose(map, loc, who, ctx)   where a robot is then (pure). x is metres right of the first one's spot.
//
// Everything is counted from the map's beats. A step is a pose struck on the beat: the robot moves
// during the second half of the beat before, and is there when the beat comes.
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ease(x) { x = clamp(x); return x * x * (3 - 2 * x); }

  var LINE = ['glitch', 'nova', 'turbo'];      // from the logo outwards
  var GAP = 1.75, BACK = -1.7, FRONT = 0.3;    // metres between them; where they wait, and where they dance
  var LEAD = 4, TAIL = 4;                      // beats the bar is open before the first bar and after the last
  var REACH = 1.2;                             // how far a step goes to the right

  function blank(o) {
    o.x = o.y = o.z = o.squash = o.lean = o.tip = o.turn = o.twist = o.headX = o.headY = o.headZ = 0;
    o.armL = o.armR = 0.3; o.swingL = o.swingR = o.legL = o.legR = 0; o.spread = 0.08; o.hop = 0; o.show = 1;
    return o;
  }
  /** One side of the body: 1 is the robot's left on screen right, as in the rig (armR, legR). */
  function limb(o, part, s, v) { o[part + (s > 0 ? 'R' : 'L')] = v; }

  // Two bars each. A move writes the pose struck on beat n (0..7); hop is how high it goes on the way to the next.
  function heelHop(o, n) {
    // Sideways in a line, a heel kicked up behind on every beat. Turned to the side, or the kick is not seen.
    var dir = n < 4 ? 1 : -1, s = n % 2 ? 1 : -1;
    o.turn = 0.95 * dir; o.x = REACH * (n < 4 ? n + 1 : 7 - n) / 4; o.tip = 0.2; o.hop = 0.2; o.squash = 0.12;
    limb(o, 'leg', s, 1.25); limb(o, 'leg', -s, -0.12);
    limb(o, 'swing', s, -0.95); limb(o, 'swing', -s, 0.8); o.headX = 0.1;
  }
  function handOnHead(o, n) {
    // Feet wide and together, one hand on the head; the other hand after a bar.
    var s = n < 4 ? 1 : -1, wide = n % 2 === 0, to = n % 4 < 2 ? 1 : -1;
    limb(o, 'arm', s, 2.6); limb(o, 'arm', -s, wide ? 0.85 : 0.35);
    o.spread = wide ? 0.62 : 0.05; o.squash = wide ? 0.34 : 0.04; o.lean = wide ? 0.16 * to : 0; o.headZ = wide ? -0.2 * to : 0;
    o.x = wide ? 0.16 * to : 0; o.hop = 0.07;
  }
  function kneeLift(o, n) {
    // Knee and the opposite arm, six times, then all the way round.
    var s = n % 2 ? 1 : -1;
    if (n < 6) {
      limb(o, 'leg', s, -1.45); limb(o, 'swing', -s, -1.9); limb(o, 'swing', s, 0.7);
      o.twist = -0.3 * s; o.lean = -0.1 * s; o.hop = 0.12; o.squash = 0.08; o.headX = -0.08;
    } else { o.turn = TAU * (n - 5) / 3; o.armL = o.armR = 1.35; o.hop = 0.16; o.squash = 0.14; }
  }
  function leanAndClap(o, n) {
    var to = n % 2 ? -1 : 1;
    if (n < 4) {
      o.lean = 0.42 * to; o.x = 0.3 * to; o.squash = 0.2; o.headZ = -0.22 * to; o.spread = 0.4; o.hop = 0.05;
      limb(o, 'arm', to, 1.15); limb(o, 'arm', -to, 0.5);
    } else if (n < 6) { o.armL = o.armR = 2.85; o.squash = 0.06; o.headX = -0.22; o.spread = n % 2 ? 0.1 : 0.34; o.hop = 0.12; }
    else if (n === 6) { o.squash = 0.6; o.armL = o.armR = 0.55; o.swingL = o.swingR = 0.8; o.tip = 0.16; o.headX = 0.12; o.hop = 0.5; }
    else { o.armL = o.armR = 1.5; o.spread = 0.42; o.squash = 0.26; }
  }
  var MOVES = [heelHop, handOnHead, kneeLift, leanAndClap];

  /** The pose at the end: Nova-7 in the middle with both arms up, the others pointing at it. */
  function finale(o, i) {
    blank(o);
    o.spread = 0.46; o.squash = 0.16;
    if (i === 1) { o.armL = o.armR = 2.65; o.headX = -0.24; return; }
    var s = i ? -1 : 1;
    limb(o, 'arm', s, 1.95); limb(o, 'arm', -s, 0.95); o.lean = -0.16 * s; o.headZ = 0.12 * s; o.turn = 0.3 * s;
  }

  /** The pose struck on beat n of a round of `beats` beats. */
  function strike(o, n, beats, i) {
    blank(o);
    if (n >= beats - 1) finale(o, i);
    else MOVES[Math.floor(n / 8) % MOVES.length](o, n % 8);
    return o;
  }

  function roundAt(map, t) {
    var beats = map.beats, list = map.rounds || [];
    for (var i = 0; i < list.length; i++) {
      var r = list[i], first = beats[r.beat], last = r.beat + r.bars * 4;
      if (t < beats[r.beat - LEAD] || t >= beats[last + TAIL]) continue;
      // They come down on the first beat; where the drop itself is that beat, on the one after.
      return { round: r, open: beats[r.beat - LEAD], jump: r.jump, land: first - r.jump > 0.25 ? first : beats[r.beat + 1], end: beats[last], close: beats[last + TAIL] };
    }
    return null;
  }

  var next = {};
  /** loc: songLocate. ctx: { reduced, out }. Null when no round is on show. */
  function pose(map, loc, who, ctx) {
    var c = ctx || {}, i = LINE.indexOf(who), t = loc.t, at = i < 0 ? null : roundAt(map, t);
    if (!at) return null;
    var o = blank(c.out || {}), n = loc.i - at.round.beat, p = loc.phase, count = at.round.bars * 4, k, part;
    var down = Math.pow(1 - p, 3);
    if (c.reduced) { o.lean = 0.05 * Math.sin(Math.PI * (n + p) / 2); o.x = i * GAP; return o; }
    if (t < at.jump) {
      // Waiting at the back, nodding; the knees go down just before the hit.
      k = ease(1 - (at.jump - t) / 0.42);
      o.z = BACK; o.headX = 0.24 * down * (1 - k) + 0.15 * k; o.squash = 0.05 * down * (1 - k) + 0.62 * k; o.swingL = o.swingR = 0.9 * k;
    } else if (t < at.land) {
      // Off the floor on the hit, down on the beat.
      k = (t - at.jump) / (at.land - at.jump);
      strike(next, at.land > map.beats[at.round.beat] + 0.01 ? 1 : 0, count, i);
      var land = ease((k - 0.62) / 0.38);
      var up = ease(k / 0.3);     // arms thrown up in about a tenth of a second
      o.armL = o.armR = 0.3 + 2.4 * up; o.swingL = o.swingR = 0.9 * (1 - up); o.headX = 0.15 - 0.4 * up; o.spread = 0.08 + 0.27 * up; o.squash = 0.62 * Math.pow(1 - clamp(k / 0.3), 2);
      for (part in next) if (part !== 'hop') o[part] += (next[part] - o[part]) * land;
      o.y = 0.62 * Math.sin(Math.PI * k); o.z = BACK + (FRONT - BACK) * ease(k / 0.95);
    } else if (n < count) {
      strike(o, n, count, i);
      o.z = FRONT;
      if (n < count - 1) {
        strike(next, n + 1, count, i);
        k = ease((p - 0.38) / 0.58);
        var hop = o.hop, sit = o.squash;
        next.turn = o.turn + Math.atan2(Math.sin(next.turn - o.turn), Math.cos(next.turn - o.turn));
        next.z = FRONT;
        for (part in next) o[part] += (next[part] - o[part]) * k;
        o.y = hop * Math.pow(Math.sin(Math.PI * clamp((p - 0.12) / 0.88)), 1.2);
        // The bounce: down on the beat, and a little on the half-beat where the feet stay down.
        o.squash = sit * (0.45 + 0.55 * Math.pow(1 - clamp(p / 0.55), 2)) * (1 - k) + next.squash * k;
        if (hop < 0.1) o.squash += 0.1 * Math.pow(Math.max(0, Math.cos(TAU * p + Math.PI)), 6);
      }
    } else {
      // The pose stands for two beats, then a wave and a hop to the back as the bar closes.
      strike(o, count, count, i);
      k = ease((n - count + p - 1.6) / 2);
      o.z = FRONT + (BACK - FRONT) * k; o.y = 0.3 * Math.abs(Math.sin(TAU * k));
      if (k > 0) { o.armR += (2.5 + 0.35 * Math.sin((n + p) * TAU) - o.armR) * Math.min(1, k * 4); o.armL += (0.3 - o.armL) * k; o.lean *= 1 - k; }
    }
    o.x += i * GAP;
    return o;
  }

  var api = { pose: pose, roundAt: roundAt, LINE: LINE, GAP: GAP, REACH: REACH, FRONT: FRONT };
  if (typeof SH !== 'undefined') SH.robotDance = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
