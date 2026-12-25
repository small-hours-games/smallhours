// The singer of the lobby show: a jointed 3D character (elbows, knees, spine), her choreography,
// and a ponytail that swings by itself. lobby-stage.js puts her in the top bar.
//
// lobbySinger.pose(loc, ctx)      her pose at a located moment of the song (songLocate); pure
// lobbySinger.legReach(o, side)   how far below the hip a foot is, so she always stands on the floor
// lobbySinger.create(THREE, scene)  { apply(pose, dt, ctx), at, feet, group }
(function () {
  'use strict';

  var TAU = Math.PI * 2, THIGH = 0.42, SHIN = 0.5;
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ease(x) { x = clamp(x); return x * x * (3 - 2 * x); }
  function mix(a, b, k) { return a + (b - a) * k; }
  function hash(a, b) {
    var h = (a * 374761393 + b * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  // x, y, z: metres from the middle of the stage, y above the floor. turn/flip: whole body.
  // hip: hips to the side. lean/tip/twist: upper body. L is the left of the screen.
  // aL out and up from the side (3 = straight up), sL swings forward, eL elbow up, fL elbow forward.
  // hL lifts the leg forward, wL out to the side, kL bends the knee.
  function blank() {
    return { x: 0, y: 0, z: 0, turn: 0, flip: 0, hip: 0, lean: 0, tip: 0, twist: 0, headX: 0, headY: 0, headZ: 0,
      aL: 0.25, sL: 0, eL: 0.2, fL: 0.35, aR: 0.25, sR: 0, eR: 0.2, fR: 0.35,
      hL: 0, wL: 0.1, kL: 0, hR: 0, wR: 0.1, kR: 0, sway: 0, show: 1, shades: 0 };
  }
  function crouch(o, c) { o.hL += c * 0.95; o.kL += c * 1.95; o.hR += c * 0.95; o.kR += c * 1.95; o.tip += c * 0.35; }
  function arms(o, a, e, f, s) { o.aL = o.aR = a; o.eL = o.eR = e; o.fL = o.fR = f || 0; o.sL = o.sR = s || 0; }
  /** Fields of the raised side written to the other one: s < 0 swaps left and right. */
  function side(o, s, limb, values) { Object.keys(values).forEach(function (k) { o[k + ((s < 0) === (limb === 'near') ? 'L' : 'R')] = values[k]; }); }

  // m: { b beat in the bar 0..4, n beat number, p phase, h 1 on the beat, air 0..1..0, s ±1 by beat, load crouch }
  // Jumps that open a drop.
  var OPENERS = [
    function starJump(o, m) {
      o.y = 0.62 * m.air; crouch(o, 0.75 * m.load);
      arms(o, mix(0.5, 2.35, m.air), 0.15); o.wL = o.wR = 0.1 + 0.75 * m.air; o.headX = -0.25 * m.air;
    },
    function tuckJump(o, m) {
      // One high jump over two beats, knees to the chest, a fist in the air.
      var q = (m.b % 2) / 2, up = Math.sin(Math.PI * clamp((q - 0.12) / 0.76)), load = q < 0.12 ? 1 - q / 0.12 : q > 0.88 ? (q - 0.88) / 0.12 : 0;
      var s = m.b < 2 ? 1 : -1;
      o.y = 0.95 * up; crouch(o, 0.8 * load);
      o.hL += 1.75 * up; o.kL += 2.2 * up; o.hR += 1.45 * up; o.kR += 2.3 * up; o.tip += 0.2 * up;
      side(o, s, 'near', { a: mix(0.5, 3, up), e: 0.1, f: 0 }); side(o, s, 'far', { a: 1, e: 1.6, f: 0.3 });
      o.turn = s * 0.35 * up;
    },
  ];
  function flip(o, m) {
    // Two steps, a front flip over a beat and a half, and a pose for the landing.
    var b = m.b, k = clamp((b - 1.1) / 1.6), up = Math.sin(Math.PI * k);
    if (b < 1.1) { crouch(o, 0.9 * ease((b - 0.4) / 0.6)); arms(o, 0.5 + 2.2 * (1 - ease(b)), 0.2); return; }
    o.y = 1.0 * up; o.flip = TAU * ease(k); crouch(o, 0.95 * up); arms(o, mix(2.8, 0.9, up), 0.4, 1.2 * up);
    if (b > 2.7) { var l = Math.pow(1 - (b - 2.7) / 1.3, 2); crouch(o, 0.9 * l); o.wL = o.wR = 0.35; o.aL = 2.5; o.eL = 0.15; o.fL = 0; o.aR = 0.9; o.eR = -1.7; o.fR = 0; o.headX = -0.2; }
  }

  // ---- The dance: poses held on the beat, after the moves of a K-pop routine ----

  // One arm per name: [a, s, e, f]. Worked out from where the hand should be, with her arm's lengths.
  var ARM = {
    guard: [0, -1.71, -0.9, 0.96],         // forearm crossed in front of the face
    push: [0.02, -1.69, -0.33, 0.21],      // flat hand towards the room
    open: [0.87, -1.17, 0.17, 0.84],       // offered to the room, wide
    high: [2.75, 0, 0.36, 0],            // straight up, clear of the head
    halo: [2.35, 0, 1.05, 0],              // half a circle over the head
    wide: [1.57, -0.08, 0.21, 0.23],       // straight out
    fling: [0.96, 0.85, 0.03, 0.5],        // thrown low and back
    behind: [2.27, -0.56, 1.68, 0.25],     // hand behind the head, elbow out
    cheek: [0.46, -1.27, -0.16, 2.13],     // hand at the cheek
    hold: [0, -0.64, -1.29, 1.28],         // across the waist, to the other elbow
    rollHi: [0.07, -1.86, -0.53, 0.31], rollLo: [0.12, -0.92, -0.44, 0.56],   // forward, high and low
    sweep: [2.52, -0.3, 0.2, 0.17],        // up and out, diagonal
    low: [0.57, -0.13, -0.23, 0.2],
    hip: [0.89, 0.13, -1.04, 1.98],
    chest: [0, -0.85, -1.08, 1.72],
    knees: [0.63, -0.36, -0.80, 0.29],         // on her knees in a squat
    hair: [2.51, 0.10, 1.17, -0.10],           // in her hair, elbow up
    mouth: [0.01, -1.42, -0.64, 1.48],        // over the mouth
    pulled: [0.55, 0.71, -0.09, 1.81],        // fist at the hip, elbow back
    cross: [0.00, -1.42, -1.33, 1.38],        // over the chest to the other shoulder
  };

  function arm(o, L, name) { var v = ARM[name]; o['a' + L] = v[0]; o['s' + L] = v[1]; o['e' + L] = v[2]; o['f' + L] = v[3]; }
  /** Both arms by name: the near one is on side s. */
  function hold(o, s, near, far) { arm(o, s < 0 ? 'L' : 'R', near); arm(o, s < 0 ? 'R' : 'L', far); }
  /** Weight on the bent leg of side s, the other one stretched far out. Both feet stay on the floor. */
  function lunge(o, s, w) {
    var bent = Math.acos(clamp(Math.cos(w) / Math.cos(0.3)));
    side(o, s, 'near', { w: 0.3, h: bent, k: 2 * bent }); side(o, s, 'far', { w: w, h: 0, k: 0 });
    o.lean = 0.12 * s;
  }

  /** A wide stance with the weight on side s. The feet stay where they are, the body goes over. */
  function rock(o, s, w) {
    lunge(o, s, w);
    o.sway = s * 0.42 * (Math.sin(w) - Math.cos(o.hL || o.hR) * Math.sin(0.3));
  }
  function squat(o, d) { o.wL = o.wR = 0.5; o.hL = o.hR = 0.95 * d; o.kL = o.kR = 1.9 * d; }

  // A move writes the pose of one beat, n = 0..3. s is the side it starts on (−1 is left).
  // go: how much of the way to her next spot she takes after each beat (STAY: none, her feet are planted).
  // slow: she glides, never snaps. A move with half: [beats] also has a pose on the off-beat of those, n = 1.5.
  function move(go, write, slow) { write.go = go; write.slow = !!slow; return write; }
  function halves(write, beats) { write.half = beats; return write; }
  var STAY = [0, 0, 0, 0];
  var EVEN = [0.25, 0.25, 0.25, 0.25];

  var pushOut = move(EVEN, function pushOut(o, n, s) {
    if (n === 0) { hold(o, s, 'guard', 'guard'); o.tip = 0.14; o.headX = 0.22; crouch(o, 0.32); }
    if (n === 1) { hold(o, s, 'push', 'push'); o.tip = 0.1; o.hip = 0.12 * s; crouch(o, 0.16); o.headX = -0.1; }
    if (n === 2) { hold(o, s, 'guard', 'chest'); o.twist = 0.3 * s; o.hip = -0.16 * s; crouch(o, 0.3); o.headZ = 0.16 * s; }
    if (n === 3) { hold(o, s, 'open', 'open'); o.tip = -0.16; o.hip = 0.12 * s; o.headX = -0.24; crouch(o, 0.08); }
  });
  var longLunge = move([0, 0.5, 0, 0.5], function longLunge(o, n, s) {
    if (n === 0) { lunge(o, s, 0.68); hold(o, s, 'low', 'sweep'); o.twist = -0.3 * s; o.headZ = -0.14 * s; }
    if (n === 1) { hold(o, s, 'chest', 'guard'); o.hip = -0.14 * s; crouch(o, 0.2); o.headX = 0.14; }
    if (n === 2) { lunge(o, s, 0.8); hold(o, s, 'sweep', 'fling'); o.twist = 0.35 * s; o.headX = -0.2; o.headZ = 0.16 * s; }
    if (n === 3) { hold(o, s, 'hip', 'low'); o.hip = 0.2 * s; crouch(o, 0.14); }
  });
  var halo = move([0.25, 0.25, 0, 0.5], function halo(o, n, s) {
    if (n === 0) { hold(o, s, 'halo', 'halo'); o.hip = 0.18 * s; crouch(o, 0.14); o.headZ = -0.12 * s; }
    if (n === 1) { hold(o, s, 'halo', 'halo'); o.hip = -0.18 * s; crouch(o, 0.14); o.headZ = 0.12 * s; }
    if (n === 2) { hold(o, s, 'wide', 'wide'); o.wL = o.wR = 0.4; o.tip = -0.1; o.headX = -0.16; }
    if (n === 3) { hold(o, s, 'fling', 'fling'); o.tip = -0.2; o.headX = -0.32; o.hip = 0.14 * s; crouch(o, 0.24); }
  });
  var handsHigh = move(EVEN, function handsHigh(o, n, s) {
    var to = n % 2 ? -s : s;
    hold(o, s, 'high', 'high'); o.hip = 0.24 * to; crouch(o, n === 2 ? 0.26 : 0.1); o.headZ = -0.1 * to; o.headX = -0.1;
    side(o, to, 'far', { h: 0.45, k: 0.9 });
    if (n === 3) hold(o, s, 'sweep', 'hip');
  });
  var sideReach = move(EVEN, function sideReach(o, n, s) {
    o.turn = 0.95 * s; crouch(o, n % 2 ? 0.42 : 0.26); o.hip = 0;
    hold(o, s, n % 2 ? 'rollLo' : 'rollHi', n % 2 ? 'rollHi' : 'rollLo'); o.tip = n % 2 ? 0.2 : -0.08;
    if (n === 3) { hold(o, s, 'wide', 'chest'); o.turn = 0.3 * s; o.twist = 0.2 * s; }
  });
  var elbowsWide = move(EVEN, function elbowsWide(o, n, s) {
    var to = n % 2 ? -s : s;
    hold(o, s, 'behind', 'behind'); o.hip = 0.22 * to; crouch(o, 0.16 + 0.1 * (n % 2)); o.twist = 0.16 * to; o.headZ = -0.14 * to; o.headX = -0.08;
  }, true);
  var handToCheek = move(EVEN, function handToCheek(o, n, s) {
    var late = n > 1;
    o.turn = -0.7 * s; hold(o, s, 'cheek', 'hold'); o.hip = (late ? -0.1 : 0.12) * s; o.headZ = (late ? 0.16 : -0.06) * s; o.headY = 0.16 * s; crouch(o, n % 2 ? 0.16 : 0.08);
    if (n === 3) { hold(o, s, 'open', 'hold'); o.turn = -0.3 * s; }
  }, true);
  var slowHalo = move(EVEN, function slowHalo(o, n, s) {
    if (n === 0) hold(o, s, 'open', 'open'); else if (n === 3) hold(o, s, 'wide', 'wide'); else hold(o, s, 'halo', 'halo');
    o.hip = 0.12 * (n % 2 ? -s : s); o.lean = 0.06 * (n % 2 ? -s : s); o.headX = n === 1 || n === 2 ? -0.16 : 0; crouch(o, n % 2 ? 0.14 : 0.06);
  }, true);
  var floorDrop = move([0.5, 0, 0, 0.5], function floorDrop(o, n, s) {
    if (n === 0) { hold(o, s, 'sweep', 'chest'); o.hip = 0.16 * s; crouch(o, 0.2); }
    if (n === 1) { crouch(o, 1.08); hold(o, s, 'low', 'low'); o.wL = o.wR = 0.3; o.headX = 0.5; o.headZ = 0.35 * s; o.twist = 0.4 * s; o.turn = 0.3 * s; }
    if (n === 2) { crouch(o, 0.95); hold(o, s, 'low', 'low'); o.wL = o.wR = 0.3; o.headX = -0.1; o.headZ = -0.4 * s; o.twist = -0.45 * s; o.turn = -0.3 * s; }
    if (n === 3) { hold(o, s, 'high', 'hip'); o.hip = 0.2 * s; o.tip = -0.12; o.headX = -0.22; o.wL = o.wR = 0.24; }
  });

  // The second dance, after "No Lie": low and heavy, where the first is bright and high.
  var powerStance = move(STAY, function powerStance(o, n, s) {
    var to = n % 2 ? -s : s;
    rock(o, to, n > 1 ? 0.66 : 0.56); hold(o, to, 'pulled', n > 1 ? 'low' : 'pulled');
    o.twist = 0.26 * to; o.headZ = 0.14 * to; o.headX = n === 3 ? -0.18 : 0.08;
  });
  var crossPull = halves(move([0, 0.5, 0, 0.5], function crossPull(o, n, s) {
    if (n === 0) { hold(o, s, 'cross', 'cross'); o.wL = o.wR = 0.34; o.headX = 0.26; o.tip = 0.1; }
    if (n === 0.5) { hold(o, s, 'pulled', 'pulled'); squat(o, 0.55); o.headX = -0.16; o.tip = -0.08; }
    if (n === 1) { hold(o, s, 'pulled', 'pulled'); squat(o, 0.4); o.hip = 0.16 * s; o.headX = -0.1; }
    if (n === 2) { hold(o, -s, 'cross', 'cross'); o.wL = o.wR = 0.34; o.twist = -0.3 * s; o.headX = 0.2; }
    if (n === 2.5) { hold(o, s, 'pulled', 'open'); squat(o, 0.5); o.twist = 0.3 * s; o.headX = -0.16; }
    if (n === 3) { hold(o, s, 'pulled', 'open'); crouch(o, 0.2); o.hip = -0.18 * s; o.twist = 0.2 * s; }
  }), [0, 2]);
  var handsInHair = move(STAY, function handsInHair(o, n, s) {
    var to = n % 2 ? -s : s;
    rock(o, to, 0.6); hold(o, s, 'hair', 'hair'); o.lean = 0.2 * to; o.headZ = 0.2 * to; o.headX = n === 2 ? -0.24 : 0.06;
    if (n === 3) hold(o, to, 'hair', 'fling');
  });
  var kneeStep = move([0.5, 0, 0.5, 0], function kneeStep(o, n, s) {
    var to = n < 2 ? s : -s;
    if (n % 2) { rock(o, to, 0.62); hold(o, to, 'pulled', 'wide'); o.twist = 0.2 * to; return; }
    side(o, to, 'near', { h: 1.35, k: 1.7, w: 0.2 }); side(o, to, 'far', { h: 0.12, k: 0.24 });
    hold(o, to, 'chest', 'sweep'); o.lean = -0.12 * to; o.twist = -0.24 * to; o.headX = -0.1;
  });
  var lowSquat = move(STAY, function lowSquat(o, n, s) {
    var to = n % 2 ? -s : s;
    if (n < 2) { squat(o, n ? 1.02 : 0.9); hold(o, s, 'knees', 'knees'); o.tip = 0.34; o.headX = -0.2; o.headZ = 0.16 * to; o.twist = 0.12 * to; }
    if (n === 2) { squat(o, 0.62); hold(o, s, 'low', 'low'); o.tip = 0.06; o.hip = 0.14 * s; o.headX = 0.1; }
    if (n === 3) { squat(o, 0.1); hold(o, s, 'hair', 'pulled'); o.tip = -0.14; o.hip = 0.12 * -s; o.headX = -0.24; }
  });
  var pointAndCover = move(STAY, function pointAndCover(o, n, s) {
    var to = n < 2 ? s : -s;
    rock(o, -to, n % 2 ? 0.7 : 0.56); hold(o, to, 'wide', 'mouth'); o.headY = 0.3 * to; o.headZ = 0.1 * to; o.twist = 0.12 * to;
    if (n === 3) { hold(o, to, 'wide', 'pulled'); o.headX = -0.18; }
  });
  var hairWhip = halves(move(STAY, function hairWhip(o, n, s) {
    if (n === 0) { rock(o, s, 0.62); hold(o, s, 'hair', 'low'); o.headZ = 0.3 * s; o.headX = -0.2; }
    if (n === 1) { squat(o, 0.7); hold(o, s, 'knees', 'knees'); o.tip = 0.55; o.headX = 0.6; o.headZ = 0.4 * s; o.twist = 0.4 * s; }
    if (n === 1.5) { squat(o, 0.78); hold(o, s, 'knees', 'knees'); o.tip = 0.6; o.headX = 0.6; o.headZ = -0.4 * s; o.twist = -0.4 * s; }
    if (n === 2) { rock(o, -s, 0.62); hold(o, s, 'fling', 'fling'); o.tip = -0.2; o.headX = -0.45; o.headZ = -0.2 * s; }
    if (n === 3) { rock(o, s, 0.5); hold(o, s, 'pulled', 'cheek'); o.headX = 0.06; }
  }), [1]);
  // Her back to the room for one beat, a look over the shoulder, all the way round, and a point that holds.
  var turnAway = move(STAY, function turnAway(o, n, s) {
    if (n === 0) { o.turn = 3 * s; hold(o, s, 'fling', 'fling'); o.wL = o.wR = 0.26; o.hip = 0.16 * s; }
    if (n === 1) { o.turn = 4.1 * s; hold(o, s, 'hip', 'low'); o.hip = -0.2 * s; o.wL = o.wR = 0.2; o.headY = 1.15 * s; crouch(o, 0.12); }
    if (n > 1) { o.turn = TAU * s; rock(o, -s, n > 2 ? 0.66 : 0.6); hold(o, s, 'open', 'pulled'); o.twist = -0.2 * s; o.headX = 0.06; }
  });

  var SECOND = [powerStance, crossPull, pointAndCover, kneeStep, lowSquat, handsInHair, hairWhip, turnAway];
  var ROUTINE = [pushOut, longLunge, halo, handsHigh, sideReach, longLunge, floorDrop, flip];
  var GROOVE = [powerStance, elbowsWide, handsInHair, sideReach, handsHigh], CALM = [handToCheek, slowHalo];

  // A drop this long has both dances: a full round of the first, then the second.
  var LONG = 12;

  /**
   * Her move in a bar of the song. bars: the kind of every bar ('d' drop, 'g' groove, 'b' break).
   * The drops take turns between the two dances. One of six bars or more starts at the top and always
   * gets the ending of its dance; short ones take a piece, not always the same one.
   */
  function moveOf(bars, bar) {
    var kind = bars.charAt(bar);
    if (kind === 'g') return GROOVE[Math.floor(bar / 2) % GROOVE.length];
    if (kind !== 'd') return CALM[Math.floor(Math.max(0, bar) / 2) % CALM.length];
    var from = bar, to = bar + 1, turn = 0, len = 0, i;
    while (from > 0 && bars.charAt(from - 1) === 'd') from--;
    while (bars.charAt(to) === 'd') to++;
    // Which of the drops this is, the long ones not counted.
    for (i = 0; i < from; i++) {
      if (bars.charAt(i) === 'd') len++;
      else { if (len && len < LONG) turn++; len = 0; }
    }
    if (len && len < LONG) turn++;
    var set = turn % 2 ? SECOND : ROUTINE;
    if (to - from >= LONG) {
      if (bar - from < 8) return ROUTINE[bar - from];
      set = SECOND; from += 8;
    }
    if (to - from < 6) return set[(bar - from + 2 * (from % 3)) % 6];
    // Where a full round ends just before the finale, the finale comes once.
    if (bar >= to - 2) return set[6 + bar - (to - 2)];
    var n = (bar - from) % set.length;
    return n >= 6 && to - 2 - bar < 3 ? set[n - 4] : set[n];
  }
  // Where she is at the start of a bar: she covers the middle of the stage, a new spot after every bar
  // in which her feet are free.
  function spotOf(bars, bar) {
    while (bar > 0 && !isRiser(bars, bar - 1) && moveOf(bars, bar - 1).go === STAY) bar--;
    return (bar % 2 ? 1 : -1) * (0.32 + 0.5 * hash(bar, 21));
  }

  /** A bar as a riser: the last one before a drop, as in songLocate. */
  function isRiser(bars, bar) { return bars.charAt(bar) !== 'd' && bars.charAt(bar + 1) === 'd'; }
  function startsDrop(bars, bar) { return bar > 0 && bars.charAt(bar) === 'd' && bars.charAt(bar - 1) !== 'd'; }
  /** The jump into a drop: null when the bar has none. The bar she lands in starts with the dance. */
  function openerOf(loc, bar) { return startsDrop(loc.bars, bar) && bar !== loc.landBar ? OPENERS[bar % OPENERS.length] : null; }

  var m = {};
  function meter(n, p) {
    m.b = n + p; m.n = n; m.p = p; m.h = Math.pow(1 - p, 3); m.air = Math.sin(Math.PI * clamp((p - 0.1) / 0.8)); m.s = n % 2 ? -1 : 1;
    m.load = Math.max(Math.pow(1 - clamp(p / 0.3), 2), Math.pow(clamp((p - 0.86) / 0.14), 2));
    return m;
  }
  function riser(o, b, t) {
    // Crouching lower and trembling: the drop throws her up.
    var r = b / 4;
    crouch(o, 0.75 * r); arms(o, 0.9, -1.2 + 0.4 * r, 0.5); o.headX = 0.3 * r; o.sway = 0.025 * r * Math.sin(t * 70);
  }
  /** The pose of beat n in a bar, as it is struck. */
  function strike(o, loc, bar, n, p) {
    if (n >= 4) { bar += 1; n = 0; }
    var kind = loc.bars.charAt(bar), jump = openerOf(loc, bar), len = jump === OPENERS[0] ? 1 : 2;
    if (kind !== 'd' && isRiser(loc.bars, bar)) { riser(o, n + p, loc.t); return null; }
    if (jump && n < len) { jump(o, meter(n, p)); return jump; }
    var go = moveOf(loc.bars, bar);
    if (go === flip) { flip(o, meter(n, p)); return flip; }
    go(o, n, bar % 4 < 2 ? 1 : -1);
    return go;
  }

  var after = blank();

  /** ctx: { reduced, sings, out }. */
  function pose(loc, ctx) {
    var c = ctx || {}, o = c.out ? Object.assign(c.out, blank()) : blank();
    var b = loc.beatInBar + loc.phase, p = loc.phase;
    if (c.reduced) {
      if (loc.stage === 'intro' || loc.stage === 'fall') o.show = 0;
      o.hip = 0.05 * Math.sin(Math.PI * b / 2); o.aR = 0.95; o.eR = -1.75; o.fR = 0;
      return o;
    }
    if (loc.stage === 'intro') { o.show = 0; return o; }
    o.shades = loc.kind === 'd' ? 1 : 0;
    if (loc.stage === 'fall') {
      var f = clamp(loc.fallProgress);
      o.y = 4.4 * (1 - f * f); o.flip = TAU * (1 - ease(1 - f)); crouch(o, 0.9 * (1 - f)); arms(o, 2.4, 0.2); o.shades = 1;
      return o;
    }
    if (loc.stage === 'outro') { o.aL = 2.6 + 0.35 * Math.sin(loc.t * 9); o.eL = 0.3; o.fL = 0; o.hip = 0.08 * Math.sin(loc.t * 3); o.headZ = 0.12; return o; }
    var n = loc.beatInBar, going = strike(o, loc, loc.bar, n, p), dance = going && going.go, slow = dance && going.slow;
    // She holds the pose, then flows into the next one and strikes it on the beat.
    var k = slow ? ease((p - 0.08) / 0.88) : dance ? ease((p - 0.42) / 0.52) : ease((p - 0.72) / 0.25), next = n + 1, done = k;
    if (dance && going.half && going.half.indexOf(n) >= 0) {
      // Twice as fast: one more pose on the off-beat.
      if (p < 0.5) { next = n + 0.5; k = ease((p - 0.2) / 0.27); done = k / 2; }
      else { strike(Object.assign(o, blank(), { shades: o.shades }), loc, loc.bar, n + 0.5, 0); k = ease((p - 0.7) / 0.26); done = 0.5 + k / 2; }
    }
    var last = dance || going === flip && n === 3 || going === OPENERS[0] || going === OPENERS[1] && n === 1;
    if (last && k > 0) {
      strike(Object.assign(after, blank()), loc, loc.bar, next, 0);
      after.shades = o.shades;
      if (going === flip) o.flip = 0;   // all the way round: upright again, not back the way she came
      // The short way round, also from a full turn.
      after.turn = o.turn + Math.atan2(Math.sin(after.turn - o.turn), Math.cos(after.turn - o.turn));
      for (var part in o) o[part] = mix(o[part], after[part], k);
    }
    // To the next spot: in the steps between the poses of a dance, otherwise while she is in the air.
    var from = spotOf(loc.bars, loc.bar), way = spotOf(loc.bars, loc.bar + 1) - from, gone = 0, i;
    if (dance) { for (i = 0; i < n; i++) gone += going.go[i]; gone += going.go[n] * done; }
    else gone = (n + ease((p - 0.1) / 0.8)) / 4;
    o.x = from + way * gone + o.sway;
    if (dance) {
      // The step itself: one foot leaves the floor, and the knees give on the beat.
      var step = Math.sin(Math.PI * done) * (going.go[n] ? 1 : 0), foot = n % 2 ? 'L' : 'R', hit = Math.pow(1 - p, 3) * (loc.kick == null ? 1 : loc.kick);
      o['h' + foot] += 0.35 * step; o['k' + foot] += 0.8 * step;
      if (!slow) o.y += 0.05 * step;
      o.tip += 0.05 * hit;
    } else o.y *= (0.85 + 0.2 * loc.energy) * (0.82 + 0.18 * (loc.kick == null ? 1 : loc.kick));
    if (loc.riser) o.shades = b / 4;
    if (loc.sectionStart && !o.flip) o.turn += TAU * ease(p);
    // She always looks at the room, however she turns.
    var away = Math.atan2(Math.sin(o.turn), Math.cos(o.turn));
    o.headY -= (away * 0.75 + o.twist * 0.6) * (1 - ease((Math.abs(away) - 1.1) / 0.8));
    if (c.sings) o.headX -= 0.08;
    return o;
  }

  function legReach(o, s) {
    var h = s < 0 ? o.hL : o.hR, k = s < 0 ? o.kL : o.kR, w = s < 0 ? o.wL : o.wR;
    return (THIGH * Math.cos(h) + (SHIN - 0.08) * Math.cos(h - k)) * Math.cos(w) + 0.08;
  }

  // ---- The model ----
  function build(THREE) {
    var T = SH.toon, toon = T.material(THREE, { rim: '#ff9be0' }), mats = {}, segs = [];
    var SKIN = '#ffcfab', HAIR = '#8b3dff', DEEP = '#5b21b6', PINK = '#ff3d9a', WHITE = '#f8fafc', INK = '#171335', SUN = '#facc15', SKY = '#38bdf8', LILA = '#a78bfa', ROSE = '#fb7185';
    function mat(color, glow) {
      var key = color + (glow ? 'g' : '');
      return mats[key] || (mats[key] = glow ? new THREE.MeshBasicMaterial({ color: color }) : new THREE.MeshLambertMaterial({ color: color }));
    }
    function seg(parent, x, y, z) { var g = new THREE.Group(); g.position.set(x, y, z); if (parent) parent.add(g); segs.push(g); return g; }
    function add(to, geo, color, x, y, z, glow) { var m = new THREE.Mesh(geo, mat(color, glow)); m.position.set(x, y, z); to.add(m); return m; }
    function ball(r) { return new THREE.SphereGeometry(r, r > 0.1 ? 26 : 14, r > 0.1 ? 18 : 10); }
    function tube(top, bottom, len) { return new THREE.CylinderGeometry(top, bottom, len, 18); }
    function lathe(points) { return new THREE.LatheGeometry(points.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 26); }
    /** A lock of hair: round at the root, pointed at the end (up). */
    function drop(r, len) { return lathe([[0, -len / 2], [r * 0.6, -len / 2 + r * 0.2], [r, -len / 2 + r * 0.8], [r * 0.85, 0], [r * 0.45, len * 0.3], [0, len / 2]]); }
    function arc(r, t, len) { return new THREE.TorusGeometry(r, t, 8, 18, len); }

    var root = seg(null, 0, 0.92, 0);
    // Hips in black shorts, belt with a sun buckle
    add(root, lathe([[0, -0.13], [0.1, -0.12], [0.17, -0.05], [0.175, 0.01], [0.13, 0.11], [0, 0.11]]), INK, 0, 0, 0).scale.z = 0.82;
    add(root, tube(0.142, 0.15, 0.04), SUN, 0, 0.085, 0).scale.z = 0.84;
    add(root, ball(0.04), WHITE, 0, 0.085, 0.122, true).scale.z = 0.4;

    function leg(s) {
      var hip = seg(root, s * 0.095, -0.02, 0);
      add(hip, tube(0.088, 0.066, 0.36), SKIN, 0, -0.17, 0); add(hip, ball(0.088), INK, 0, -0.01, 0);
      add(hip, tube(0.098, 0.093, 0.09), INK, 0, -0.05, 0);
      add(hip, tube(0.078, 0.07, 0.11), PINK, 0, -0.33, 0); add(hip, tube(0.081, 0.081, 0.022), WHITE, 0, -0.275, 0, true);
      var knee = seg(hip, 0, -THIGH + 0.02, 0);
      add(knee, ball(0.071), PINK, 0, 0, 0); add(knee, tube(0.072, 0.052, 0.4), PINK, 0, -0.2, 0);
      add(knee, ball(0.036), SUN, 0, 0, 0.06, true).scale.z = 0.4;
      var foot = seg(knee, 0, -(SHIN - 0.08), 0);
      add(foot, ball(0.056), PINK, 0, 0.015, 0); add(foot, ball(0.075), PINK, 0, -0.005, 0.045).scale.set(0.85, 0.75, 1.55);
      add(foot, new THREE.BoxGeometry(0.125, 0.055, 0.25), WHITE, 0, -0.052, 0.035);
      return [hip, knee, foot];
    }
    var legL = leg(-1), legR = leg(1);

    // Waist, black crop top with the four cards, open white bomber jacket
    var chest = seg(root, 0, 0.1, 0);
    add(chest, lathe([[0, 0], [0.128, 0], [0.112, 0.08], [0.125, 0.15], [0, 0.15]]), SKIN, 0, 0, 0).scale.z = 0.8;
    add(chest, lathe([[0, 0.13], [0.132, 0.13], [0.158, 0.23], [0.15, 0.31], [0.07, 0.36], [0, 0.36]]), INK, 0, 0, 0.005).scale.z = 0.84;
    [SKY, LILA, ROSE, SUN].forEach(function (color, i) {
      var card = add(chest, new THREE.BoxGeometry(0.036, 0.062, 0.012), color, (i - 1.5) * 0.031, 0.232 - Math.abs(i - 1.5) * 0.006, 0.138, true);
      card.rotation.z = -(i - 1.5) * 0.24;
    });
    var coat = new THREE.CylinderGeometry(0.182, 0.178, 0.23, 22, 1, true, 0.62, TAU - 1.24);
    mats.coat = new THREE.MeshLambertMaterial({ color: WHITE, side: THREE.DoubleSide });
    var jacket = new THREE.Mesh(coat, mats.coat); jacket.position.set(0, 0.24, -0.005); jacket.scale.z = 0.86; chest.add(jacket);
    var collar = add(chest, new THREE.TorusGeometry(0.098, 0.026, 10, 22, TAU - 1.7), WHITE, 0, 0.362, -0.005); collar.rotation.set(-Math.PI / 2 + 0.15, 0, -Math.PI / 2 + 0.85);
    [-1, 1].forEach(function (s) {
      add(chest, new THREE.BoxGeometry(0.026, 0.25, 0.03), PINK, s * 0.107, 0.24, 0.124, true).rotation.y = s * 0.5;
      add(chest, ball(0.078), WHITE, s * 0.185, 0.325, 0);
    });
    add(chest, tube(0.181, 0.176, 0.028), PINK, 0, 0.125, -0.005).scale.z = 0.86;
    add(chest, tube(0.048, 0.056, 0.12), SKIN, 0, 0.4, 0); add(chest, tube(0.054, 0.056, 0.024), INK, 0, 0.415, 0); add(chest, ball(0.017), SUN, 0, 0.405, 0.055, true);

    function arm(s) {
      var shoulder = seg(chest, s * 0.2, 0.325, 0);
      add(shoulder, tube(0.069, 0.058, 0.22), WHITE, 0, -0.11, 0); add(shoulder, tube(0.0665, 0.064, 0.022), SKY, 0, -0.1, 0, true); add(shoulder, tube(0.0645, 0.062, 0.022), PINK, 0, -0.135, 0, true);
      var elbow = seg(shoulder, 0, -0.23, 0);
      add(elbow, ball(0.06), WHITE, 0, 0, 0); add(elbow, tube(0.06, 0.05, 0.1), WHITE, 0, -0.05, 0); add(elbow, tube(0.052, 0.052, 0.025), PINK, 0, -0.105, 0);
      add(elbow, tube(0.038, 0.032, 0.09), SKIN, 0, -0.15, 0); add(elbow, tube(0.043, 0.041, 0.045), INK, 0, -0.2, 0);
      add(elbow, ball(0.047), SKIN, 0, -0.245, 0).scale.set(0.8, 1.1, 0.7);
      add(elbow, ball(0.02), SKIN, -s * 0.036, -0.23, 0.02); add(elbow, tube(0.015, 0.013, 0.07), SKIN, -s * 0.012, -0.3, 0); add(elbow, tube(0.015, 0.013, 0.06), SKIN, s * 0.018, -0.29, 0);
      return [shoulder, elbow];
    }
    var armL = arm(-1), armR = arm(1);

    var head = seg(chest, 0, 0.62, 0.005);
    add(head, ball(0.215), SKIN, 0, 0, 0).scale.set(0.97, 1, 0.95);
    add(head, ball(0.12), SKIN, 0, -0.115, 0.055).scale.set(0.95, 0.85, 0.95);
    // Hair: pulled up tight to a high ponytail, a swept fringe, pink strands down both sides
    add(head, ball(0.236), HAIR, 0, 0.035, -0.035).scale.set(1, 1, 0.97);
    [[-0.168, 0.075, 0.118, 0.42, 0.19, HAIR], [-0.115, 0.115, 0.168, 0.72, 0.21, HAIR], [-0.045, 0.135, 0.19, 0.95, 0.22, LILA], [0.035, 0.14, 0.19, 1.12, 0.22, HAIR], [0.11, 0.128, 0.165, 1.25, 0.2, HAIR], [0.17, 0.085, 0.115, -0.3, 0.17, HAIR]].forEach(function (f) {
      var lock = add(head, drop(0.05, f[4]), f[5], f[0], f[1], f[2]); lock.scale.z = 0.5; lock.rotation.set(-0.25, 0, Math.PI - f[3]);
    });
    [-1, 1].forEach(function (s) {
      add(head, ball(0.055), HAIR, s * 0.196, 0.0, 0.07).scale.set(0.55, 1.5, 0.85);
      var strand = add(head, drop(0.036, 0.24), PINK, s * 0.205, -0.15, 0.075); strand.scale.z = 0.7; strand.rotation.z = Math.PI + s * 0.12;
      add(head, arc(0.036, 0.008, TAU), SUN, s * 0.212, -0.115, 0.01, true).rotation.y = 0.9;
      var brow = add(head, arc(0.06, 0.0095, 1.5), DEEP, s * 0.085, 0.045, 0.2); brow.rotation.z = Math.PI / 2 - 0.75 - s * 0.16;
      add(head, ball(0.034), '#ff8fa8', s * 0.128, -0.06, 0.15).scale.set(1, 0.55, 0.4);
    });
    add(head, ball(0.013), '#e09b74', 0, -0.045, 0.213);
    add(head, tube(0.062, 0.05, 0.06), PINK, 0, 0.235, -0.1, true).rotation.x = -0.7;
    // Headset microphone: both hands are free to dance
    add(head, ball(0.036), INK, 0.212, -0.02, 0.02).scale.x = 0.5;
    var boom = add(head, new THREE.CapsuleGeometry(0.008, 0.19, 3, 8), INK, 0.158, -0.11, 0.115); boom.rotation.set(0.95, 0, 0.62);
    add(head, ball(0.024), SKY, 0.088, -0.15, 0.195, true);

    var eyes = seg(head, 0, -0.005, 0.172);
    [-1, 1].forEach(function (s) {
      add(eyes, ball(0.056), WHITE, s * 0.082, 0, 0).scale.set(0.92, 1.12, 0.5);
      add(eyes, ball(0.04), '#7c3aed', s * 0.08, 0, 0.018).scale.set(0.9, 1.15, 0.4);
      add(eyes, ball(0.022), INK, s * 0.08, 0, 0.0325).scale.set(0.9, 1.15, 0.35);
      add(eyes, ball(0.0125), WHITE, s * 0.08 + 0.014, 0.02, 0.039, true).scale.z = 0.4;
      var lash = add(eyes, arc(0.055, 0.0115, 2.1), INK, s * 0.082, 0.008, 0.013); lash.rotation.z = Math.PI / 2 - 1.05 - s * 0.14; lash.scale.y = 1.1;
      var wing = add(eyes, new THREE.ConeGeometry(0.012, 0.045, 6), INK, s * 0.14, 0.032, 0.004); wing.rotation.z = -s * 1.05;
    });
    var smile = seg(head, 0, -0.088, 0.198);
    add(smile, arc(0.042, 0.009, 1.9), '#d6296f', 0, 0, 0).rotation.z = -Math.PI / 2 - 0.95;
    var mouth = seg(head, 0, -0.118, 0.186);
    add(mouth, ball(0.045), '#d6296f', 0, 0, 0).scale.set(1.1, 1, 0.42); add(mouth, ball(0.036), '#4a0d2b', 0, 0, 0.012).scale.set(1.08, 1, 0.35);
    add(mouth, new THREE.BoxGeometry(0.044, 0.01, 0.008), WHITE, 0, 0.024, 0.022, true); add(mouth, ball(0.02), '#ff6b9d', 0, -0.018, 0.019).scale.set(1.1, 0.6, 0.4);
    // Shades: up in her hair in the verses, down for the drops
    var shades = seg(head, 0, 0, 0);
    [-1, 1].forEach(function (s) {
      var lens = add(shades, ball(0.075), INK, s * 0.083, 0, 0.2); lens.scale.set(1.02, 0.66, 0.24); lens.rotation.set(0, s * 0.28, s * 0.2);
      var rim = add(shades, arc(0.069, 0.009, TAU), SUN, s * 0.083, 0, 0.2, true); rim.scale.set(1.08, 0.72, 1); rim.rotation.set(0, s * 0.28, s * 0.2);
      var shine = add(shades, new THREE.BoxGeometry(0.012, 0.055, 0.004), SKY, s * 0.083 - 0.015, 0.008, 0.222, true); shine.rotation.z = -0.5;
    });
    add(shades, new THREE.BoxGeometry(0.03, 0.01, 0.01), SUN, 0, 0.012, 0.222, true);

    // One mesh for each part that moves
    segs.forEach(function (g) {
      var own = g.children.filter(function (c) { return c.isMesh; });
      if (!own.length) return;
      var tmp = new THREE.Group();
      own.forEach(function (c) { tmp.add(c); });
      g.add(T.merge(THREE, tmp, toon).children[0]);
    });
    // The ponytail: links that hang from the hair tie and are moved by their own weight
    var links = [], LEN = 0.115, N = 8;
    for (var i = 0; i < N; i++) {
      var fat = [0.062, 0.082, 0.09, 0.088, 0.08, 0.068, 0.052, 0.032][i], one = new THREE.Group();
      add(one, ball(fat), i > 5 ? PINK : i % 2 ? '#7a2ff0' : HAIR, 0, 0, 0).scale.set(1, 1, LEN / fat * 0.95);
      links.push(T.merge(THREE, one, toon).children[0]);
    }
    return { root: root, chest: chest, head: head, eyes: eyes, mouth: mouth, smile: smile, shades: shades, armL: armL, armR: armR, legL: legL, legR: legR, links: links, linkLength: LEN, toon: toon };
  }

  function create(THREE, scene) {
    var B = build(THREE), group = new THREE.Group();
    group.add(B.root);
    scene.add(group);
    B.links.forEach(function (l) { scene.add(l); });
    var N = B.links.length, now = [], was = [], i;
    for (i = 0; i <= N; i++) { now.push(new THREE.Vector3(0, 2 - i * 0.1, -0.2)); was.push(now[i].clone()); }
    var tie = new THREE.Vector3(), skull = new THREE.Vector3(), front = new THREE.Vector3(), d = new THREE.Vector3();
    var shown = null, blink = 2, open = 0, wide = 0.5, shade = 0, fresh = true;
    // Everything glides into the next pose except what goes full circle.
    var SKIP = { turn: 1, flip: 1, show: 1, shades: 1, x: 1, y: 1, z: 1 };

    function hair(dt) {
      B.head.updateWorldMatrix(true, false);
      tie.set(0, 0.255, -0.125).applyMatrix4(B.head.matrixWorld);
      skull.set(0, 0.02, -0.02).applyMatrix4(B.head.matrixWorld);
      front.set(0, 0, 1).transformDirection(B.head.matrixWorld);
      if (fresh) { for (i = 0; i <= N; i++) { now[i].set(tie.x, tie.y - i * 0.1, tie.z - 0.1); was[i].copy(now[i]); } fresh = false; }
      var steps = dt > 0.02 ? 2 : 1, h = dt / steps, drag = Math.exp(-2.6 * h);
      for (var s = 0; s < steps; s++) {
        for (i = 1; i <= N; i++) {
          d.copy(now[i]).sub(was[i]).multiplyScalar(drag);
          was[i].copy(now[i]);
          now[i].add(d); now[i].y -= 11 * h * h;
        }
        now[0].copy(tie);
        for (var r = 0; r < 4; r++) for (i = 1; i <= N; i++) {
          d.copy(now[i]).sub(now[i - 1]);
          var far = d.length() || 0.001;
          now[i].copy(now[i - 1]).addScaledVector(d, B.linkLength / far);   // pulled along from the tie
          d.copy(now[i]).sub(skull);
          far = d.length();
          if (far < 0.29) now[i].copy(skull).addScaledVector(d, 0.29 / Math.max(0.01, far));
          far = d.copy(now[i]).sub(skull).dot(front) + 0.06;               // never over her face
          if (far > 0) now[i].addScaledVector(front, -far);
          if (now[i].y < 0.06) now[i].y = 0.06;
        }
      }
      for (i = 0; i < N; i++) {
        B.links[i].position.copy(now[i]).add(now[i + 1]).multiplyScalar(0.5);
        B.links[i].lookAt(now[i + 1]);
      }
    }

    return {
      group: group, parts: B, at: group.position, hair: now,
      /** ctx: { mouth 0..1 open, wide 0 round..1 stretched } */
      apply: function (o, dt, ctx) {
        var on = o.show > 0.5;
        group.visible = on;
        for (i = 0; i < N; i++) B.links[i].visible = on;
        if (!on) { fresh = true; shown = null; return; }
        if (!shown) shown = Object.assign({}, o);
        var k = 1 - Math.exp(-dt * 26);
        for (var key in o) shown[key] = SKIP[key] ? o[key] : shown[key] + (o[key] - shown[key]) * k;
        var q = shown;
        var hip = Math.max(legReach(q, -1), legReach(q, 1));
        group.position.set(q.x, q.y, q.z);
        B.root.position.set(q.hip * 0.35, hip + 0.02, 0);
        B.root.rotation.set(q.flip, q.turn, q.hip * 0.8);
        B.chest.rotation.set(q.tip, q.twist, -q.hip * 1.5 + q.lean);
        B.head.rotation.set(q.headX - q.tip * 0.6, q.headY, q.headZ + q.hip * 0.5 - q.lean * 0.5);
        B.armL[0].rotation.set(q.sL, 0, -q.aL); B.armL[1].rotation.set(-q.fL, 0, -q.eL);
        B.armR[0].rotation.set(q.sR, 0, q.aR); B.armR[1].rotation.set(-q.fR, 0, q.eR);
        B.legL[0].rotation.set(-q.hL, 0, -q.wL); B.legL[1].rotation.x = q.kL;
        B.legR[0].rotation.set(-q.hR, 0, q.wR); B.legR[1].rotation.x = q.kR;
        // Feet flat on the floor, toes pointed in the air
        var toes = clamp(q.y * 4) * 0.7;
        B.legL[2].rotation.set((q.hL - q.kL) * (1 - toes) + toes, 0, q.wL * (1 - toes)); B.legR[2].rotation.set((q.hR - q.kR) * (1 - toes) + toes, 0, -q.wR * (1 - toes));
        open += ((ctx.mouth || 0) - open) * Math.min(1, dt * 60);
        wide += ((ctx.wide == null ? 0.5 : ctx.wide) - wide) * Math.min(1, dt * 30);
        B.mouth.visible = open > 0.08; B.smile.visible = !B.mouth.visible;
        B.mouth.scale.set(0.72 + 0.62 * wide, 0.22 + 1.15 * open * (1.1 - 0.3 * wide), 1);
        shade += (o.shades - shade) * Math.min(1, dt * 11);
        B.shades.position.set(0, 0.115 * (1 - shade), 0.012 * (1 - shade)); B.shades.rotation.x = -0.5 * (1 - shade);
        blink -= dt;
        if (blink < -0.12) blink = 1.4 + Math.random() * 3;
        B.eyes.scale.y = blink < 0 ? 0.1 : 1;
        hair(Math.min(0.04, dt));
      },
      flash: function (v) { B.toon.uniforms.uFlash.value = v; },
    };
  }

  var api = { SECOND: SECOND, pose: pose, moveOf: moveOf, spotOf: spotOf, legReach: legReach, create: create, ROUTINE: ROUTINE, GROOVE: GROOVE, CALM: CALM, OPENERS: OPENERS, flip: flip, opens: function (loc) { return !!openerOf(loc, loc.bar); } };
  if (typeof SH !== 'undefined') SH.lobbySinger = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
