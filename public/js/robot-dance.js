// The robots' own dance: Nova-7, Glitch and Turbo next to the logo through a whole song (lobby-show.js
// runs it, lobby-stage.js draws it). For songs whose beat map has `drops` (scripts/steady-beatmap.py).
//
// robotDance.pose(map, loc, who, ctx)   where a robot is at this moment (pure). x is metres right of the first one's spot.
// robotDance.moveOf(map, bar)           the move of a bar, or null where they only groove
//
// In the parts with bass they dance double time: a new pose on every half-beat, eight to a bar.
// Nothing is held: they flow through the poses on one smooth curve that passes each pose on its beat, and
// forearms and head trail a little behind the body. In the quiet parts they groove at the back, one pose a beat, and
// they jump forward on the bass hit of a drop. The first drop is their entrance: before it the floor is empty.
// Angles: h thigh forward, k knee bent, w leg out to the side; a arm out and up, s arm forward,
// e forearm forward, f forearm curled up. L is the robot's side on screen left.
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ease(x) { x = clamp(x); return x * x * (3 - 2 * x); }

  var LINE = ['glitch', 'nova', 'turbo'];      // from the logo outwards
  var GAP = 1.75, BACK = -1.6, FRONT = 0.3;    // metres between them; where they groove, and where they dance
  var REACH = 1.1;                             // how far a step goes to the right
  var POP = 0.12;                              // seconds in which they grow to full size at the first drop
  var CROUCH = 0.42;                           // seconds before a drop in which they go down

  function blank(o) {
    o.x = o.y = o.z = o.lean = o.tip = o.turn = o.twist = o.headX = o.headY = o.headZ = 0;
    o.hL = o.hR = 0.1; o.kL = o.kR = 0.2; o.wL = o.wR = 0.08;
    o.aL = o.aR = 0.15; o.sL = o.sR = 0; o.eL = o.eR = 0.3; o.fL = o.fR = 0;
    o.show = 1; o.hop = 0;
    return o;
  }
  function leg(o, s, h, k, w) { var L = s > 0 ? 'R' : 'L'; o['h' + L] = h; o['k' + L] = k; if (w != null) o['w' + L] = w; }
  function arm(o, s, a, fwd, e, f) { var L = s > 0 ? 'R' : 'L'; o['a' + L] = a; o['s' + L] = fwd; o['e' + L] = e; o['f' + L] = f || 0; }
  function squat(o, d, w) { leg(o, 1, 0.95 * d, 1.75 * d, w); leg(o, -1, 0.95 * d, 1.75 * d, w); }

  // One bar each: the pose struck on half-beat n (0..7). m is 1, or -1 for the mirror image.
  // hop: how far they leave the floor on the way to the next pose.
  function heelHop(o, n, m) {
    // Sideways in a line, a heel kicked up behind. Turned to the side, or the kick is not seen.
    var dir = n < 4 ? 1 : -1, s = n % 2 ? 1 : -1;
    o.turn = 0.9 * dir; o.x = REACH * (n < 4 ? n + 1 : 7 - n) / 4; o.tip = 0.18; o.hop = 0.09;
    leg(o, s, -0.35, 1.9); leg(o, -s, 0.3, 0.45);
    arm(o, s, 0.2, 0.8, 1.1); arm(o, -s, 0.2, -0.7, 0.8); o.headX = 0.08;
  }
  function runningMan(o, n, m) {
    var s = n % 2 ? m : -m;
    o.turn = 0.7 * m; o.hop = 0.05; o.tip = 0.1;
    if (n % 2) o.x = 0.12 * m;
    leg(o, s, 1.35, 1.6); leg(o, -s, -0.45, 0.25);
    arm(o, s, 0.25, -0.5, 1.3); arm(o, -s, 0.25, 1, 1.4); o.headX = n % 2 ? 0.1 : -0.06;
  }
  function handOnHead(o, n, m) {
    // Feet wide and together, one hand on the head; the other hand after half a bar.
    var s = n < 4 ? m : -m, to = n % 4 < 2 ? 1 : -1;
    arm(o, s, 1.75, 0, 0.2, 1.75);
    if (n % 2) { squat(o, 0.12, 0.05); arm(o, -s, 0.4, 0.4, 1); } else { squat(o, 0.62, 0.55); arm(o, -s, 1.2, 0, 0.1, -0.7); o.lean = 0.12 * to; o.x = 0.14 * to; o.headZ = -0.2 * to; }
  }
  function elbowToKnee(o, n, m) {
    // Knee up on the beat with the opposite elbow down to it, tall in between.
    var s = n % 4 < 2 ? m : -m;
    if (n % 2) { squat(o, 0.18, 0.14); arm(o, 1, 1.9, 0, 0.2, 1); arm(o, -1, 1.9, 0, 0.2, 1); o.headX = -0.15; return; }
    leg(o, s, 1.6, 1.7, 0.1); leg(o, -s, 0.25, 0.5, 0.08);
    arm(o, -s, 0.35, 1.2, 1.2); arm(o, s, 1.5, 0, 0.1, 1.1);
    o.twist = -0.4 * s; o.tip = 0.2; o.lean = -0.08 * s; o.headX = 0.12;
  }
  function cactus(o, n, m) {
    // The robot: arms straight out, one forearm up and one down, and they swap on every half-beat.
    var s = n % 2 ? m : -m, late = n > 3;
    arm(o, s, 1.35, 0, 0, 1.5); arm(o, -s, 1.35, 0, 0, -1.4);
    squat(o, late ? 0.55 : 0.2, late ? 0.42 : 0.2); o.lean = 0.14 * s; o.headZ = -0.24 * s; o.x = 0.1 * s;
  }
  function rock(o, n, m) {
    // Leaning together: two to one side, the second one deeper, and over.
    var s = n % 4 < 2 ? m : -m, deep = n % 2;
    leg(o, s, deep ? 0.95 : 0.6, deep ? 1.7 : 1.1, 0.3); leg(o, -s, 0.05, 0.08, deep ? 0.62 : 0.5);
    o.lean = (deep ? 0.3 : 0.2) * s; o.x = (deep ? 0.34 : 0.22) * s; o.headZ = -0.2 * s;
    arm(o, s, 1.1, 0.5, 0.2, deep ? 1.5 : 0.6); arm(o, -s, 0.7, 0, 0.6, deep ? -0.3 : 0.4);
  }
  function dropLow(o, n, m) {
    // Down in four, up in four, knees opening, fists pumping one after the other.
    var d = [0.35, 0.6, 0.85, 1.05, 0.85, 0.6, 0.35, 0.1][n], s = n % 2 ? m : -m;
    squat(o, d, 0.12 + 0.42 * d); o.tip = 0.1 + 0.12 * d; o.twist = 0.28 * s; o.headZ = 0.16 * s;
    arm(o, s, 0.5, 1.3, 0.7); arm(o, -s, 0.5, 0.3, 1.5);
  }
  function spinJump(o, n, m) {
    // Round in three, a clap over the head, down, up in the air, down, and the pose.
    if (n < 3) { o.turn = TAU * m * n / 3; arm(o, 1, 1.3, 0, 0.1, 0.4); arm(o, -1, 1.3, 0, 0.1, 0.4); squat(o, 0.15, 0.1); o.hop = 0.05; }
    if (n === 3) { o.turn = TAU * m; arm(o, 1, 2.2, 0, 0.1, 0.9); arm(o, -1, 2.2, 0, 0.1, 0.9); squat(o, 0.05, 0.16); o.headX = -0.2; }
    if (n === 4) { squat(o, 0.95, 0.25); arm(o, 1, 0.4, -0.9, 0.3); arm(o, -1, 0.4, -0.9, 0.3); o.tip = 0.25; o.headX = 0.1; }
    if (n === 5) { o.y = 0.5; leg(o, 1, 0.9, 1.7, 0.4); leg(o, -1, 0.9, 1.7, 0.4); arm(o, 1, 2.3, 0, 0, 0.3); arm(o, -1, 2.3, 0, 0, 0.3); o.headX = -0.2; }
    if (n === 6) { squat(o, 0.8, 0.4); arm(o, 1, 1, 0.3, 0.5); arm(o, -1, 1, 0.3, 0.5); o.tip = 0.15; }
    if (n === 7) { squat(o, 0.25, 0.4); arm(o, m, 2.2, 0, 0, 0.1); arm(o, -m, 0.6, 0, 0.3, 1.9); o.lean = -0.1 * m; o.headZ = 0.14 * m; }
  }
  var ROUTINE = [heelHop, handOnHead, runningMan, cactus, elbowToKnee, rock, dropLow, spinJump];

  /** Between the drops: step and touch at the back, one step a beat with a dip on the half-beat, elbows bent. */
  function groove(o, q) {
    var n = Math.floor(q / 2), s = n % 2 ? 1 : -1, high = ((n % 4) + 4) % 4 > 1;
    if (q % 2) { squat(o, 0.42, 0.24); arm(o, 1, 0.45, 0.3, 1.3, 0.2); arm(o, -1, 0.45, 0.3, 1.3, 0.2); o.headX = 0.2; o.tip = 0.08; return; }
    o.x = 0.24 * s; o.lean = 0.12 * s; o.headZ = -0.14 * s; o.headX = 0.02; o.twist = 0.22 * s;
    leg(o, s, 0.2, 0.3, 0.2); leg(o, -s, 0.5, 1, 0.3);
    arm(o, s, high ? 1.5 : 0.4, high ? 0 : 0.7, high ? 0.1 : 1.1, high ? 1.4 : 0); arm(o, -s, 0.35, -0.4, 0.7);
  }
  /** The end: Nova-7 in the middle with both arms up, the others leaning in and pointing at it. */
  function finale(o, i) {
    blank(o);
    if (i === 1) { squat(o, 0.3, 0.4); arm(o, 1, 2.2, 0, 0, 0.3); arm(o, -1, 2.2, 0, 0, 0.3); o.headX = -0.2; return; }
    var s = i ? -1 : 1;
    leg(o, s, 0.6, 1.1, 0.3); leg(o, -s, 0.05, 0.08, 0.5);
    arm(o, s, 1.75, 0, 0, 0.1); arm(o, -s, 0.6, 0, 0.3, 1.6); o.lean = 0.14 * s; o.headZ = -0.12 * s; o.turn = 0.25 * s;
  }

  function dances(map, bar) { return map.bars.charAt(bar) === 'd'; }
  /** Bars into its part of the song, and whether the part ends with this bar. */
  function placeOf(map, bar) {
    var from = bar;
    while (from > 0 && dances(map, from - 1)) from--;
    return { n: bar - from, last: !dances(map, bar + 1) };
  }
  /** The routine from the top, eight bars; every second time mirrored and in another order. */
  function moveOf(map, bar) {
    if (!dances(map, bar)) return null;
    var p = placeOf(map, bar), round = Math.floor(p.n / 8), n = p.n % 8;
    if (p.last || (n === 7 && dances(map, bar + 2))) return ROUTINE[7];
    return ROUTINE[(n * (round % 2 ? 3 : 1) + 2 * (round >> 1)) % 7];
  }
  function lastBeat(map) { return map.beats.length - 4; }

  /** The pose struck on half-beat q of the song (0 is the first beat of the first bar). */
  function strike(o, map, q, i) {
    blank(o);
    if (q >= 2 * lastBeat(map)) { finale(o, i); o.z = FRONT; return o; }
    var bar = Math.floor(q / 8), move = q < 0 ? null : moveOf(map, bar);
    if (!move) { groove(o, q); o.z = BACK; return o; }
    move(o, ((q % 8) + 8) % 8, Math.floor(placeOf(map, bar).n / 8) % 2 ? -1 : 1);
    o.z = FRONT;
    return o;
  }
  /** The jump into a drop, from the crouch to the landing: { jump, land, q: the half-beat they land on }, or null. */
  function dropAt(map, t) {
    for (var i = 0; i < map.drops.length; i++) {
      var d = map.drops[i], first = map.beats[d.beat];
      // Down on the first beat; where the drop itself is that beat, on the one after.
      var on = first - d.jump > 0.25 ? d.beat : d.beat + 1;
      if (t >= d.jump - CROUCH && t < map.beats[on]) return { drop: d, jump: d.jump, land: map.beats[on], q: 2 * on };
    }
    return null;
  }

  var next = {}, keys = [{}, {}, {}, {}], trail = {};
  var TRAILS = ['eL', 'eR', 'fL', 'fR', 'headX', 'headZ'], LAG = 0.16;     // half-beats the forearms and the head come after
  function near(a, b) { return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)); }      // the short way round
  /** The pose at half-beat q (with a fraction), on a curve through the poses around it: no stops in between. */
  function flow(o, map, q, i) {
    var at = Math.floor(q), p = q - at, n, part;
    for (n = 0; n < 4; n++) strike(keys[n], map, at - 1 + n, i);
    var a = keys[0], b = keys[1], c = keys[2], d = keys[3];
    a.turn = near(b.turn, a.turn); c.turn = near(b.turn, c.turn); d.turn = near(c.turn, d.turn);
    p -= 0.07 * Math.sin(TAU * p);                 // a touch slower through the pose itself: that is the accent
    var p2 = p * p, p3 = p2 * p;
    for (part in b) o[part] = b[part] + 0.5 * ((c[part] - a[part]) * p + (2 * a[part] - 5 * b[part] + 4 * c[part] - d[part]) * p2 + (3 * b[part] - a[part] - 3 * c[part] + d[part]) * p3);
    o.y = Math.max(0, o.y) + Math.max(0, b.hop) * Math.sin(Math.PI * p);
    o.kL = Math.max(0.03, o.kL); o.kR = Math.max(0.03, o.kR);
    o.z = Math.min(FRONT, Math.max(BACK, o.z));
    return o;
  }
  function dance(o, map, q, i) {
    flow(o, map, q, i);
    flow(trail, map, q - LAG, i);
    TRAILS.forEach(function (part) { o[part] = trail[part]; });
    return o;
  }
  function blend(o, k, slide) {
    next.turn = near(o.turn, next.turn);
    for (var part in next) if (part !== 'z') o[part] += (next[part] - o[part]) * k;
    o.z += (next.z - o.z) * slide;
  }

  /** loc: songLocate. ctx: { reduced, out }. */
  function pose(map, loc, who, ctx) {
    var c = ctx || {}, i = LINE.indexOf(who), t = loc.t, o = blank(c.out || {});
    if (i < 0) return null;
    // Nobody there until the music drops; then they pop up on the very hit.
    var show = ease((t - map.drops[0].jump) / POP + 0.35);
    if (t < map.drops[0].jump) show = 0;
    if (c.reduced) { o.lean = 0.05 * Math.sin(Math.PI * (loc.i + loc.phase) / 2); o.x = i * GAP; o.show = show && 1; return o; }
    var drop = dropAt(map, t), q = 2 * (loc.i + loc.phase), k;
    if (drop && t >= drop.jump) {
      // Off the floor on the hit, down on the beat.
      k = (t - drop.jump) / (drop.land - drop.jump);
      down(o);
      dance(next, map, Math.max(drop.q, q), i);
      var up = ease(k / 0.3), at = ease((k - 0.6) / 0.4), z = o.z;
      var squatting = 1 - ease(k / 0.32), tuck = 0.75 * Math.sin(Math.PI * clamp((k - 0.1) / 0.75));
      squat(o, 0.95 * squatting + tuck, 0.25);
      arm(o, 1, 0.3 + 1.9 * up, -0.9 * (1 - up), 0.3, 0.4 * up); arm(o, -1, 0.3 + 1.9 * up, -0.9 * (1 - up), 0.3, 0.4 * up);
      o.headX = 0.1 - 0.3 * up; o.tip = 0.25 * (1 - up);
      blend(o, at, 0);
      o.y = 0.6 * Math.sin(Math.PI * k); o.z = z + (FRONT - z) * ease(k / 0.95);
    } else {
      dance(o, map, q, i);
      if (drop) {
        k = ease(1 - (drop.jump - t) / CROUCH);
        down(next);
        blend(o, k, k);
        o.y *= 1 - k;
      }
    }
    o.x += i * GAP;
    o.show = show;
    return o;
  }
  /** Low, arms back: ready to jump. */
  function down(o) { blank(o); squat(o, 0.95, 0.25); arm(o, 1, 0.3, -0.9, 0.3); arm(o, -1, 0.3, -0.9, 0.3); o.tip = 0.25; o.headX = 0.1; o.z = BACK; return o; }

  var api = { pose: pose, moveOf: moveOf, dropAt: dropAt, ROUTINE: ROUTINE, LINE: LINE, GAP: GAP, REACH: REACH, FRONT: FRONT, BACK: BACK };
  if (typeof SH !== 'undefined') SH.robotDance = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
