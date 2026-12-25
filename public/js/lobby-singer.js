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
  // vL, uL: the wrist, up and forward like eL and fL.
  // hL lifts the leg forward, wL out to the side, kL bends the knee.
  // While she dances (grip 1) her feet stand on the floor and the legs follow from there: gxL, gyL, gzL is where
  // the foot is on the stage, tL how far its heel is up. The wave through her body: hr, hy, hp roll, turn and
  // pitch the hips, bl and bp bend the waist, cl and cp the chest.
  function blank() {
    return { x: 0, y: 0, z: 0, turn: 0, flip: 0, hip: 0, lean: 0, tip: 0, twist: 0, headX: 0, headY: 0, headZ: 0,
      aL: 0.25, sL: 0, eL: 0.2, fL: 0.35, aR: 0.25, sR: 0, eR: 0.2, fR: 0.35,
      hL: 0, wL: 0.1, kL: 0, hR: 0, wR: 0.1, kR: 0, vL: 0, uL: 0, vR: 0, uR: 0, sway: 0, show: 1, shades: 0,
      grip: 0, gxL: 0, gyL: 0, gzL: 0, tL: 0, gxR: 0, gyR: 0, gzR: 0, tR: 0, hr: 0, hy: 0, hp: 0, bl: 0, bp: 0, cl: 0, cp: 0 };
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

  // ---- The dance: poses struck on the beat, after the moves of a K-pop routine ----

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
  // A move with half: [beats] has its own pose on the off-beat of those, n = 1.5; between() makes the others.
  function move(go, write) { write.go = go; return write; }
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
  });
  var handToCheek = move(EVEN, function handToCheek(o, n, s) {
    var late = n > 1;
    o.turn = -0.7 * s; hold(o, s, 'cheek', 'hold'); o.hip = (late ? -0.1 : 0.12) * s; o.headZ = (late ? 0.16 : -0.06) * s; o.headY = 0.16 * s; crouch(o, n % 2 ? 0.16 : 0.08);
    if (n === 3) { hold(o, s, 'open', 'hold'); o.turn = -0.3 * s; }
  });
  var slowHalo = move(EVEN, function slowHalo(o, n, s) {
    if (n === 0) hold(o, s, 'open', 'open'); else if (n === 3) hold(o, s, 'wide', 'wide'); else hold(o, s, 'halo', 'halo');
    o.hip = 0.12 * (n % 2 ? -s : s); o.lean = 0.06 * (n % 2 ? -s : s); o.headX = n === 1 || n === 2 ? -0.16 : 0; crouch(o, n % 2 ? 0.14 : 0.06);
  });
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

  var ZERO = blank(), after = blank(), trail = blank(), other = blank();
  function near(a, b) { return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)); }      // the short way round
  /** On a curve through four poses, p of the way from b to c: no stop in between. accent: how much slower through the pose itself. */
  function curve(o, a, b, c, d, p, accent) {
    var ta = near(b.turn, a.turn), tc = near(b.turn, c.turn), td = near(tc, d.turn), part;
    p -= accent * Math.sin(TAU * p);
    var p2 = p * p, p3 = p2 * p;
    function at(a, b, c, d) { return b + 0.5 * ((c - a) * p + (2 * a - 5 * b + 4 * c - d) * p2 + (3 * b - a - 3 * c + d) * p3); }
    for (part in b) o[part] = part === 'turn' ? at(ta, b.turn, tc, td) : at(a[part], b[part], c[part], d[part]);
    o.y = Math.max(0, o.y); o.kL = Math.max(0, o.kL); o.kR = Math.max(0, o.kR);
    return o;
  }
  /** The off-beat of a drop: down in the knees, elbows folded, shoulders the other way. */
  function between(o, n) {
    var to = n % 2 ? 1 : -1, low = (o.kL + o.kR) / 2;
    if (low > 1.2) { o.hL *= 0.72; o.kL *= 0.72; o.hR *= 0.72; o.kR *= 0.72; } else { o.hL += 0.24; o.kL += 0.48; o.hR += 0.24; o.kR += 0.48; }
    o.twist += 0.16 * to; o.headZ -= 0.1 * to; o.headX += 0.1;
    o.fL += 0.45; o.fR += 0.45; o.aL += 0.14 * to; o.aR -= 0.14 * to;
  }
  /** The pose at beat x of a bar, a whole or a half beat, also just outside the bar. Returns the move, or null where she does not dance. */
  function keyAt(o, loc, bar, x) {
    if (x >= 4) { bar += 1; x -= 4; } else if (x < 0) { bar -= 1; x += 4; }
    Object.assign(o, ZERO);
    if (bar < loc.landBar) return null;
    var n = Math.floor(x), go = strike(o, loc, bar, n, x - n);
    if (!go || !go.go) return null;
    if (x === n) return go;
    var s = bar % 4 < 2 ? 1 : -1;
    Object.assign(o, ZERO);
    if (go.half && go.half.indexOf(n) >= 0) { go(o, n + 0.5, s); return go; }
    go(o, n, s);
    strike(Object.assign(other, ZERO), loc, bar, n + 1, 0);
    other.turn = near(o.turn, other.turn);
    for (var part in o) o[part] = mix(o[part], other[part], 0.5);
    if (loc.bars.charAt(bar) === 'd') between(o, n);
    return go;
  }
  // The four poses around a stretch between two beats stay the same for all of it: the last few stretches are
  // kept, for her, for what trails behind her, and for the robots half a beat later.
  var kept = [], turnOf = 0;
  for (var slot = 0; slot < 12; slot++) kept.push({ bars: null, at: 0, d: 0, land: 0, keys: [blank(), blank(), blank(), blank()], before: false, next: false });
  function stretch(loc, x0, d) {
    var at = loc.bar * 4 + x0, one, n;
    for (n = 0; n < kept.length; n++) { one = kept[n]; if (one.at === at && one.d === d && one.bars === loc.bars && one.land === loc.landBar) return one; }
    one = kept[turnOf = (turnOf + 1) % kept.length];
    one.bars = loc.bars; one.at = at; one.d = d; one.land = loc.landBar;
    var k = one.keys;
    keyAt(k[1], loc, loc.bar, x0);
    // Next to a jump, a flip or a riser there is no pose to swing through.
    one.before = !!keyAt(k[0], loc, loc.bar, x0 - d);
    one.next = !!keyAt(k[2], loc, loc.bar, x0 + d);
    if (!one.before) Object.assign(k[0], k[1]);
    if (!one.next || !keyAt(k[3], loc, loc.bar, x0 + 2 * d)) Object.assign(k[3], k[2]);
    return one;
  }
  /** Her pose at beat x of the bar, while she dances: a pose every half-beat in a drop, every beat elsewhere. */
  function flow(o, loc, x, d) {
    var x0 = Math.floor(x / d) * d, k = stretch(loc, x0, d).keys;
    return curve(o, k[0], k[1], k[2], k[3], (x - x0) / d, 0.06);
  }
  // What hangs on the end comes a little after: forearms and head, and the wrists after those.
  var TRAILS = ['eL', 'eR', 'fL', 'fR', 'headX', 'headZ'], LAG = 0.09;
  function bend(v) { return Math.max(-0.7, Math.min(0.7, v)); }
  function danceAt(o, loc, x, d) {
    var x0 = Math.floor(x / d) * d, p = (x - x0) / d, lag = LAG;
    var here = stretch(loc, x0, d);
    if (!here.next) lag *= Math.min(1, 2 * (1 - p));
    var from = x - lag;
    if (from < x0 && !here.before) from = x0;
    flow(o, loc, x, d);
    flow(trail, loc, from, d);
    o.vL = bend(1.5 * (trail.eL - o.eL)); o.uL = bend(1.5 * (trail.fL - o.fL)); o.vR = bend(1.5 * (trail.eR - o.eR)); o.uR = bend(1.5 * (trail.fR - o.fR));
    TRAILS.forEach(function (part) { o[part] = trail[part]; });
    wave(o, loc, x, d, p, here);
    return o;
  }

  // The wave: her hips are ahead of the beat, her chest behind it, and only the arms are right on it. So a
  // change of weight runs up through her body, instead of all of her arriving at once.
  var LEAD = 0.14, BEHIND = 0.13, hips = blank(), ribs = blank();
  function weight(o) { return o.hip + 1.1 * o.sway; }
  function wave(o, loc, x, d, p, here) {
    var x0 = x - p * d, late = x - BEHIND * (here.next ? 1 : Math.min(1, 2 * (1 - p)));
    flow(hips, loc, here.next ? x + LEAD : Math.min(x + LEAD, x0 + d * 0.999), d);
    flow(ribs, loc, late < x0 && !here.before ? x0 : late, d);
    var over = weight(hips), after = weight(ribs), roll = 1.2 * over, slide = Math.max(-0.2, Math.min(0.2, 0.7 * (over - after)));
    o.hip = 1.15 * hips.hip; o.sway = 1.35 * hips.sway; o.lean = ribs.lean; o.tip = ribs.tip; o.twist = ribs.twist;
    o.hL = hips.hL; o.kL = hips.kL; o.wL = hips.wL; o.hR = hips.hR; o.kR = hips.kR; o.wR = hips.wR;
    o.hr = roll;
    // Hips in a circle: they turn into the side they are on their way to.
    o.hy = Math.max(-0.4, Math.min(0.4, 1.5 * (over - after))) - 0.3 * o.twist;
    var rest = o.lean - 0.45 * after - roll;
    o.bl = 0.6 * rest - slide; o.cl = 0.4 * rest + slide;
    // And from front to back, most to see when she stands sideways.
    var a = (d < 1 ? 0.09 : 0.07) * (1 + 0.9 * Math.abs(Math.sin(o.turn))), at = TAU * x * (d < 1 ? 1 : 0.5);
    o.hp = a * Math.sin(at); o.bp = -1.6 * a * Math.sin(at - 0.9); o.cp = 1.3 * a * Math.sin(at - 1.8);
  }

  // ---- Her feet ----
  var UPPER = 0.4, LOWER = 0.42, ANKLE = 0.08, WIDE = 0.095;
  /** Where the angles of a pose put the foot of side s, seen from her hips: x, y and z in out. */
  function footOf(o, s, out) {
    var h = s < 0 ? o.hL : o.hR, k = s < 0 ? o.kL : o.kR, w = s < 0 ? o.wL : o.wR, down = UPPER + LOWER * Math.cos(k), back = LOWER * Math.sin(k);
    out.x = s * (WIDE + Math.sin(w) * down) + o.sway;
    out.y = -Math.cos(w) * down * Math.cos(h) - back * Math.sin(h);
    out.z = Math.cos(w) * down * Math.sin(h) - back * Math.cos(h);
    return out;
  }
  function spotAt(loc, bar, n) {
    if (n >= 4) { bar += 1; n = 0; }
    var from = spotOf(loc.bars, bar), gone = 0, go = moveOf(loc.bars, bar).go || EVEN;
    for (var i = 0; i < n; i++) gone += go[i];
    return from + (spotOf(loc.bars, bar + 1) - from) * gone;
  }
  var a0 = {}, a1 = {}, b0 = {}, b1 = {};
  function stepped(o, L, from, to, p, begin, end, turn, way0, way1) {
    var k = ease((p - begin) / (end - begin)), far = Math.hypot(to.x + way1 - from.x - way0, to.z - from.z), up = Math.sin(Math.PI * clamp((p - begin) / (end - begin)));
    var x = mix(from.x, to.x, k), z = mix(from.z, to.z, k);
    o['gx' + L] = mix(way0, way1, k) + x * Math.cos(turn) + z * Math.sin(turn);
    o['gz' + L] = z * Math.cos(turn) - x * Math.sin(turn);
    o['gy' + L] = mix(from.up, to.up, k) + Math.min(0.1, 0.4 * far) * up * up;
  }
  /** From the pose of one beat to the next: a foot leaves the floor only to go somewhere, one at a time. */
  function feet(o, loc, n, p) {
    var k = stretch(loc, n, 1).keys, way0 = spotAt(loc, loc.bar, n), way1 = spotAt(loc, loc.bar, n + 1);
    [[k[1], a0, b0], [k[2], a1, b1]].forEach(function (one) {
      footOf(one[0], -1, one[1]); footOf(one[0], 1, one[2]);
      var low = Math.min(one[1].y, one[2].y);
      one[1].up = one[1].y - low < 0.05 ? 0 : one[1].y - low; one[2].up = one[2].y - low < 0.05 ? 0 : one[2].y - low;
    });
    // First the foot that is in the air, last the one that ends there, otherwise the one on the side she goes to.
    var first = a0.up !== b0.up ? (a0.up > b0.up ? -1 : 1) : a1.up !== b1.up ? (a1.up > b1.up ? 1 : -1) : way1 + a1.x + b1.x < way0 + a0.x + b0.x ? -1 : 1;
    stepped(o, 'L', a0, a1, p, first < 0 ? 0 : 0.45, first < 0 ? 0.55 : 1, o.turn, way0, way1);
    stepped(o, 'R', b0, b1, p, first < 0 ? 0.45 : 0, first < 0 ? 1 : 0.55, o.turn, way0, way1);
    // The leg without her weight comes up on its toes, and the knee gives.
    // On a long way the feet keep up with her.
    o.gxL = Math.max(o.x - 0.62, Math.min(o.x + 0.3, o.gxL)); o.gxR = Math.max(o.x - 0.3, Math.min(o.x + 0.62, o.gxR));
    var over = weight(o), narrow = 1 - ease((mix(b0.x - a0.x, b1.x - a1.x, p) - 0.42) / 0.25);
    o.tL = 0.75 * narrow * ease(over / 0.22); o.tR = 0.75 * narrow * ease(-over / 0.22);
    o.grip = 1;
  }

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
    var n = loc.beatInBar, shades = o.shades, going = strike(o, loc, loc.bar, n, p), dance = going && going.go, fast = loc.kind === 'd', done = ease(p);
    if (dance) danceAt(o, loc, b, fast ? 0.5 : 1);
    else if ((going === flip && n === 3) || going === OPENERS[0] || (going === OPENERS[1] && n === 1)) {
      // Out of a jump, into the first pose after it.
      var k = ease((p - 0.72) / 0.25);
      if (k > 0) {
        strike(Object.assign(after, ZERO), loc, loc.bar, n + 1, 0);
        if (going === flip) o.flip = 0;   // all the way round: upright again, not back the way she came
        after.turn = near(o.turn, after.turn);
        for (var part in o) o[part] = mix(o[part], after[part], k);
      }
    }
    o.show = 1; o.shades = shades;
    // To the next spot: in the steps between the poses of a dance, otherwise while she is in the air.
    var from = spotOf(loc.bars, loc.bar), way = spotOf(loc.bars, loc.bar + 1) - from, gone = 0, i;
    if (dance) { for (i = 0; i < n; i++) gone += going.go[i]; gone += going.go[n] * done; }
    else { var go = going === flip || !going ? EVEN : moveOf(loc.bars, loc.bar).go || EVEN; for (i = 0; i < n; i++) gone += go[i]; gone += go[n] * ease((p - 0.1) / 0.8); }
    o.x = from + way * gone + o.sway;
    if (dance) {
      // The step itself: one foot leaves the floor, on every half-beat in a drop.
      var pace = fast ? 2 * p : p, step = going.go[n] ? Math.pow(Math.sin(Math.PI * pace), 2) : 0, foot = (fast ? Math.floor(pace) : n) % 2 ? 'L' : 'R';
      o['h' + foot] += 0.3 * step; o['k' + foot] += 0.7 * step;
    } else o.y *= (0.85 + 0.2 * loc.energy) * (0.82 + 0.18 * (loc.kick == null ? 1 : loc.kick));
    if (loc.riser) o.shades = b / 4;
    if (loc.sectionStart && !o.flip) o.turn += TAU * ease(p);
    if (dance) feet(o, loc, n, p);
    else { footOf(o, -1, a0); footOf(o, 1, b0); o.gxL = o.x + a0.x - o.sway; o.gxR = o.x + b0.x - o.sway; o.gzL = a0.z; o.gzR = b0.z; }   // ready for the next dance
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
    var waist = seg(root, 0, 0.08, 0), chest = seg(waist, 0, 0.1, 0);
    add(waist, lathe([[0, -0.02], [0.126, -0.01], [0.128, 0.02], [0.113, 0.1], [0.108, 0.15], [0, 0.19]]), SKIN, 0, 0, 0).scale.z = 0.8;
    // Her chest is built from the hips up; it turns around the middle of her body.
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
      var hand = seg(elbow, 0, -0.205, 0);
      add(hand, ball(0.047), SKIN, 0, -0.04, 0).scale.set(0.8, 1.1, 0.7);
      add(hand, ball(0.02), SKIN, -s * 0.036, -0.025, 0.02); add(hand, tube(0.015, 0.013, 0.07), SKIN, -s * 0.012, -0.095, 0); add(hand, tube(0.015, 0.013, 0.06), SKIN, s * 0.018, -0.085, 0);
      return [shoulder, elbow, hand];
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

    chest.children.forEach(function (c) { c.position.y -= 0.08; });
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
    return { root: root, waist: waist, chest: chest, head: head, eyes: eyes, mouth: mouth, smile: smile, shades: shades, armL: armL, armR: armR, legL: legL, legR: legR, links: links, linkLength: LEN, toon: toon };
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
    var SKIP = { turn: 1, flip: 1, show: 1, shades: 1, x: 1, y: 1, z: 1, gxL: 1, gxR: 1, gzL: 1, gzR: 1 };

    var rootQ = new THREE.Quaternion(), legQ = new THREE.Quaternion(), kneeQ = new THREE.Quaternion(), footQ = new THREE.Quaternion(), basis = new THREE.Matrix4(), turnE = new THREE.Euler(0, 0, 0, 'YXZ');
    var hipAt = new THREE.Vector3(), to = new THREE.Vector3(), knee = new THREE.Vector3(), ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3(), RIGHT = new THREE.Vector3(1, 0, 0);
    /** How high her hips can be with the foot of side s where it is: the leg is only so long. */
    function reachOf(q, s) {
      var L = s < 0 ? 'L' : 'R';
      hipAt.set(s * WIDE, -0.02, 0).applyQuaternion(rootQ);
      var x = q['gx' + L] - q.x - B.root.position.x - hipAt.x, z = q['gz' + L] - q.z - hipAt.z, long = (UPPER + LOWER) * 0.997;
      return Math.sqrt(Math.max(0.05, long * long - x * x - z * z)) + ANKLE + q['gy' + L] + 0.07 * q['t' + L] - hipAt.y;
    }
    /** Bends hip, knee and ankle so that the foot is where it stands, whatever her hips do. */
    function stand(q, leg, s) {
      var L = s < 0 ? 'L' : 'R', heel = q['t' + L], lift = q['gy' + L];
      hipAt.set(s * WIDE, -0.02, 0).applyQuaternion(rootQ).add(B.root.position);
      to.set(q['gx' + L] - q.x, ANKLE + lift + 0.07 * heel, q['gz' + L] - q.z).sub(hipAt);
      var far = Math.min((UPPER + LOWER) * 0.999, Math.max(0.12, to.length()));
      to.normalize();
      var wide = clamp((Math.abs(to.x) - 0.1) / 0.5), out = q.turn + 0.6 * q.hy + s * (0.16 + 0.55 * wide + 0.9 * clamp(lift * 2.5) - 0.5 * heel);
      // The knee points where her toes do.
      az.set(Math.sin(out), 0, Math.cos(out)); az.addScaledVector(to, -az.dot(to)).normalize();
      var bend = Math.acos(Math.max(-1, Math.min(1, (UPPER * UPPER + far * far - LOWER * LOWER) / (2 * UPPER * far))));
      knee.copy(to).multiplyScalar(Math.cos(bend)).addScaledVector(az, Math.sin(bend));
      ay.copy(knee).negate(); az.addScaledVector(knee, -az.dot(knee)).normalize(); ax.crossVectors(ay, az);
      legQ.setFromRotationMatrix(basis.makeBasis(ax, ay, az));
      kneeQ.setFromAxisAngle(RIGHT, Math.PI - Math.acos(Math.max(-1, Math.min(1, (UPPER * UPPER + LOWER * LOWER - far * far) / (2 * UPPER * LOWER)))));
      footQ.setFromEuler(turnE.set(heel + 0.8 * clamp(lift * 4), out, 0));
      footQ.premultiply(kneeQ.clone().premultiply(legQ).invert());
      legQ.premultiply(rootQ.clone().invert());
      leg[0].quaternion.slerp(legQ, q.grip); leg[1].quaternion.slerp(kneeQ, q.grip); leg[2].quaternion.slerp(footQ, q.grip);
    }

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
        var k = 1 - Math.exp(-dt * 60);     // only takes the edge off: more would bring her behind the beat
        for (var key in o) shown[key] = SKIP[key] ? o[key] : shown[key] + (o[key] - shown[key]) * (key === 'grip' ? k * 0.4 : k);
        var q = shown, g = q.grip, side = q.lean - 1.5 * q.hip;
        var hip = Math.max(legReach(q, -1), legReach(q, 1));
        group.position.set(q.x, q.y, q.z);
        B.root.position.set(q.hip * 0.35, hip + 0.02, 0);
        B.root.rotation.set(q.flip + g * q.hp, q.turn + g * q.hy, mix(q.hip * 0.8, q.hr, g));
        B.waist.rotation.set(0.4 * q.tip + g * q.bp, 0.4 * q.twist - 0.5 * g * q.hy, mix(0.5 * side, q.bl, g));
        B.chest.rotation.set(0.6 * q.tip + g * q.cp, 0.6 * q.twist - 0.5 * g * q.hy, mix(0.5 * side, q.cl, g));
        B.head.rotation.set(q.headX - q.tip * 0.6 - g * (q.hp + q.bp + q.cp), q.headY, q.headZ + mix(q.hip * 0.5 - q.lean * 0.5, -0.5 * (q.hr + q.bl + q.cl), g));
        B.armL[0].rotation.set(q.sL, 0, -q.aL); B.armL[1].rotation.set(-q.fL, 0, -q.eL);
        B.armR[0].rotation.set(q.sR, 0, q.aR); B.armR[1].rotation.set(-q.fR, 0, q.eR);
        B.armL[2].rotation.set(-q.uL, 0, -q.vL); B.armR[2].rotation.set(-q.uR, 0, q.vR);
        B.legL[0].rotation.set(-q.hL, 0, -q.wL); B.legL[1].rotation.x = q.kL;
        B.legR[0].rotation.set(-q.hR, 0, q.wR); B.legR[1].rotation.x = q.kR;
        // Feet flat on the floor, toes pointed in the air
        var toes = clamp(q.y * 4) * 0.7;
        B.legL[2].rotation.set((q.hL - q.kL) * (1 - toes) + toes, 0, q.wL * (1 - toes)); B.legR[2].rotation.set((q.hR - q.kR) * (1 - toes) + toes, 0, -q.wR * (1 - toes));
        if (g > 0.01) {
          rootQ.setFromEuler(B.root.rotation);
          var top = Math.min(reachOf(q, -1), reachOf(q, 1)), high = B.root.position.y;
          B.root.position.y = mix(high, Math.min(high, top), g);
          stand(q, B.legL, -1); stand(q, B.legR, 1);
        }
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

  var api = { curve: curve, SECOND: SECOND, pose: pose, moveOf: moveOf, spotOf: spotOf, legReach: legReach, create: create, ROUTINE: ROUTINE, GROOVE: GROOVE, CALM: CALM, OPENERS: OPENERS, flip: flip, opens: function (loc) { return !!openerOf(loc, loc.bar); } };
  if (typeof SH !== 'undefined') SH.lobbySinger = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
