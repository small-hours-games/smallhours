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
      hL: 0, wL: 0.1, kL: 0, hR: 0, wR: 0.1, kR: 0, show: 1, shades: 0 };
  }
  function crouch(o, c) { o.hL += c * 0.95; o.kL += c * 1.95; o.hR += c * 0.95; o.kR += c * 1.95; o.tip += c * 0.35; }
  function arms(o, a, e, f, s) { o.aL = o.aR = a; o.eL = o.eR = e; o.fL = o.fR = f || 0; o.sL = o.sR = s || 0; }
  /** Fields of the raised side written to the other one: s < 0 swaps left and right. */
  function side(o, s, limb, values) { Object.keys(values).forEach(function (k) { o[k + ((s < 0) === (limb === 'near') ? 'L' : 'R')] = values[k]; }); }

  // m: { b beat in the bar 0..4, n beat number, p phase, h 1 on the beat, air 0..1..0, s ±1 by beat, load crouch }
  var DROP = [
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
    function kicks(o, m) {
      o.y = 0.3 * m.air; crouch(o, 0.45 * m.load);
      side(o, m.s, 'near', { h: 1.75 * m.air, k: 0.25 * m.h, w: 0.25 }); side(o, m.s, 'far', { k: 0.5 * m.air, h: 0.25 * m.air });
      side(o, m.s, 'near', { a: 0.9, s: 0.9 * m.air, e: 0.3 }); side(o, m.s, 'far', { a: 1.1, s: -1.5 * m.air, e: 0.2, f: 0.2 });
      o.tip = -0.28 * m.air; o.twist = -0.4 * m.s * m.air; o.turn = 0.45 * m.s;
    },
    function spinJump(o, m) {
      if (m.n % 2) {
        o.y = 0.72 * m.air; o.turn = TAU * ease(m.p); arms(o, 2.9, 0.15); crouch(o, 0.6 * m.load);
        o.kL += 0.9 * m.air; o.hR += 0.3 * m.air;
      } else { o.hip = 0.2 * (m.b < 2 ? 1 : -1); arms(o, 1.1, 1.5, 0.4); crouch(o, 0.35 * m.h + 0.5 * ease((m.p - 0.6) / 0.4)); }
    },
    function highKnees(o, m) {
      o.y = 0.26 * m.air; crouch(o, 0.3 * m.load);
      side(o, m.s, 'near', { h: 1.7 * m.air, k: 1.9 * m.air });
      side(o, m.s, 'near', { a: 0.35, s: 0.9 * m.air, f: 1.4, e: 0 }); side(o, m.s, 'far', { a: 0.35, s: -1.3 * m.air, f: 1.5, e: 0 });
      o.turn = 0.6 * m.way; o.twist = 0.3 * m.s * m.air; o.headZ = 0.12 * m.s;
    },
    function airGuitar(o, m) {
      var strum = Math.sin(m.b * TAU);
      o.y = 0.16 * m.air; o.wL = o.wR = 0.5; crouch(o, 0.35 + 0.3 * m.h);
      o.aL = 1.25; o.sL = -0.5; o.eL = 0.5; o.fL = 0.6; o.aR = 0.45; o.sR = -0.35 + 0.35 * strum; o.eR = -1.1; o.fR = 1.2;
      o.tip += 0.15 + 0.35 * m.h; o.headX = 0.75 * m.h - 0.3; o.headZ = 0.25 * m.s * m.h; o.lean = -0.2; o.turn = -0.4;
    },
  ];
  function flip(o, m) {
    // Two steps, a front flip over a beat and a half, and a pose for the landing.
    var b = m.b, k = clamp((b - 1.1) / 1.6), up = Math.sin(Math.PI * k);
    if (b < 1.1) { crouch(o, 0.9 * ease((b - 0.4) / 0.6)); arms(o, 0.5 + 2.2 * (1 - ease(b)), 0.2); return; }
    o.y = 1.0 * up; o.flip = TAU * ease(k); crouch(o, 0.95 * up); arms(o, mix(2.8, 0.9, up), 0.4, 1.2 * up);
    if (b > 2.7) { var l = Math.pow(1 - (b - 2.7) / 1.3, 2); crouch(o, 0.9 * l); o.wL = o.wR = 0.35; o.aL = 2.5; o.eL = 0.15; o.fL = 0; o.aR = 0.9; o.eR = -1.7; o.fR = 0; o.headX = -0.2; }
  }
  var GROOVE = [
    function hipsAndPoint(o, m) {
      var s = Math.cos(Math.PI * m.b);
      o.hip = 0.2 * s; crouch(o, 0.16 + 0.12 * m.h); o.y = 0.1 * m.air;
      o.aR = 0.95; o.eR = -1.75; o.fR = 0; o.aL = 2.35 + 0.35 * m.h; o.eL = 0.15; o.fL = 0; o.headZ = -0.14 * s; o.headY = -0.25;
    },
    function bodyRoll(o, m) {
      var r = m.b * Math.PI;
      o.tip = 0.24 * Math.sin(r); crouch(o, 0.25 + 0.2 * Math.sin(r - 1.2)); o.headX = -0.32 * Math.sin(r - 0.7); o.hip = 0.12 * Math.cos(r / 2);
      o.aL = 2.2; o.eL = 1.7; o.fL = 0.3; o.aR = 0.8 + 0.3 * Math.sin(r); o.eR = -0.7; o.fR = 0.7; o.turn = 0.5;
    },
    function skipStep(o, m) {
      o.y = 0.3 * m.air; crouch(o, 0.35 * m.load); o.hip = 0.12 * m.s * m.air;
      side(o, m.s, 'near', { k: 1.7 * m.air, h: 0.15, a: 2.2 * m.air + 0.4, e: 0.5 }); side(o, m.s, 'far', { a: 0.8, e: 1.2, f: 0.5 });
      o.lean = 0.16 * m.s * m.air; o.headZ = 0.16 * m.s; o.turn = 0.35 * m.way;
    },
    function shoulders(o, m) {
      var q = Math.sin(m.b * TAU);
      o.twist = 0.3 * q; o.lean = 0.1 * m.s; crouch(o, 0.22 + 0.16 * m.h); o.y = 0.12 * m.air;
      o.aL = 0.7; o.sL = -1.25; o.fL = 0.15; o.eL = 0; o.aR = 0.9; o.eR = -1.75; o.fR = 0; o.headX = 0.12 * m.h; o.headY = 0.2;
    },
  ];

  /** Her move in a bar: a new one every bar of a drop, a flip in every eighth, slower changes elsewhere. */
  function moveOf(bar, kind) {
    if (kind !== 'd') return GROOVE[(Math.floor(bar / 2) + Math.floor(bar / 16)) % GROOVE.length];
    return bar % 8 === 7 ? flip : DROP[(bar + Math.floor(bar / 8) * 2) % DROP.length];
  }
  // Where she is at the start of a bar: she covers the middle of the stage, never two bars on one spot.
  function spotOf(bar) { return (bar % 2 ? 1 : -1) * (0.35 + 1.25 * hash(bar, 21)); }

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
    var m = { b: b, n: loc.beatInBar, p: p, h: Math.pow(1 - p, 3), air: Math.sin(Math.PI * clamp((p - 0.1) / 0.8)), s: loc.beatInBar % 2 ? -1 : 1 };
    m.load = Math.max(Math.pow(1 - clamp(p / 0.3), 2), Math.pow(clamp((p - 0.86) / 0.14), 2));
    // She crosses the stage in four steps, moving while she is in the air.
    var from = spotOf(loc.bar), to = spotOf(loc.bar + 1), k = (loc.beatInBar + ease((p - 0.1) / 0.8)) / 4;
    m.way = to > from ? 1 : -1;
    var calm = loc.kind === 'b' || loc.riser;
    o.x = mix(from, to, k);
    if (loc.riser) {
      // Crouching lower and trembling: the drop throws her up.
      var r = b / 4;
      crouch(o, 0.75 * r); o.x += 0.025 * r * Math.sin(loc.t * 70); arms(o, 0.9, -1.2 + 0.4 * r, 0.5); o.headX = 0.3 * r; o.shades = r;
    } else if (calm) {
      // Quiet: she sings to the room, a hand reaching out, and still bounces on the beat.
      var w = Math.sin(Math.PI * b / 2);
      o.hip = 0.12 * w; o.lean = 0.08 * w; crouch(o, 0.12 + 0.12 * m.h); o.headZ = -0.13 * w; o.headY = 0.25 * w;
      o.aL = 1.35 + 0.4 * w; o.sL = -0.5; o.eL = 0.35; o.fL = 0.3; o.aR = 0.55; o.sR = -0.3; o.eR = -1.5; o.fR = 1.1;
    } else {
      moveOf(loc.bar, loc.kind)(o, m);
      var punch = (loc.kind === 'd' ? 0.85 + 0.2 * loc.energy : 0.9) * (0.82 + 0.18 * (loc.kick == null ? 1 : loc.kick));
      o.y *= punch;
      if (loc.sectionStart && !o.flip) o.turn += TAU * ease(p);
    }
    // She always looks at the room, however she turns.
    var away = Math.atan2(Math.sin(o.turn), Math.cos(o.turn));
    if (Math.abs(away) < 1.2) o.headY -= away * 0.75 + o.twist * 0.6;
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

  var api = { pose: pose, moveOf: moveOf, spotOf: spotOf, legReach: legReach, create: create, DROP: DROP, GROOVE: GROOVE, flip: flip };
  if (typeof SH !== 'undefined') SH.lobbySinger = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
