// The concert stage behind the lobby while a song with a beat map plays (lobby-show.js runs it).
// One Three.js scene, drawn once per frame, built like the full-screen games (Tennis, Runner):
// characters baked by SH.toon, light worked out per vertex, nothing allocated per frame.
//
// lobbyStage.pose(loc, who, ctx)    how a performer moves at this moment in the song (pure)
// lobbyStage.crash(u, who, spot)    where a robot is during the Board Crash (pure)
// lobbyStage.create(THREE, el)      the scene: { render(frame), headOf(who, out), dispose() }
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ease(x) { x = clamp(x); return x * x * (3 - 2 * x); }
  function mix(a, b, k) { return a + (b - a) * k; }
  function hash(a, b) {
    var h = (a * 374761393 + b * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  // Where everyone stands. The singer is in front in the middle; the lobby covers the sides.
  var CAST = {
    singer: { x: 0, y: 0, z: 0.9, size: 1.5 },
    nova: { x: -1.95, y: 0, z: -0.5, size: 1.12, persona: 'Nova-7' },
    glitch: { x: -3.65, y: 0, z: 0.1, size: 1.12, persona: 'Glitch' },
    byte: { x: 1.95, y: 0, z: -0.5, size: 1.12, persona: 'Prof. Byte' },
    turbo: { x: 3.65, y: 0, z: 0.1, size: 1.12, persona: 'Turbo' },
    lion: { x: -2.9, y: 0.75, z: -3, size: 1.12, avatar: 'lion' },
    frog: { x: 2.9, y: 0.75, z: -3, size: 1.12, avatar: 'frog' },
  };
  var ORDER = Object.keys(CAST);
  var CREW = ['nova', 'glitch', 'byte', 'turbo'];

  // The same steps for everybody, each in their own way: how late, how big, how stiff.
  var STYLE = {
    singer: { late: 0, big: 0.9 }, nova: { late: 0, big: 0.95, stiff: 4 }, glitch: { late: 0, big: 1.05, twitch: true },
    byte: { late: 0.2, big: 0.72 }, turbo: { late: -0.04, big: 1.3 }, lion: { late: 0, big: 1 }, frog: { late: 0, big: 1.1, mirror: true },
  };

  function blank() {
    return { x: 0, y: 0, z: 0, squash: 0, lean: 0, tip: 0, turn: 0, twist: 0, headX: 0, headY: 0, headZ: 0,
      armL: 0.2, armR: 0.2, swingL: 0, swingR: 0, legL: 0, legR: 0, spread: 0.06, show: 1 };
  }

  // Each step takes the time in the bar (0..4 beats) and writes the pose. `h` is 1 on the beat.
  var STEPS = [
    function punch(o, b, h, air) {
      var up = Math.floor(b) % 2;
      o.y = 0.34 * air; o.squash = 0.16 * h;
      o.armL = up ? 2.7 : 0.7; o.armR = up ? 0.7 : 2.7;
      o.lean = (up ? 1 : -1) * 0.12 * air; o.spread = 0.2 * air + 0.06;
    },
    function sideStep(o, b, h, air) {
      var s = Math.sin(Math.PI * b / 2);
      o.x = 0.42 * s; o.y = 0.08 * air; o.lean = -0.16 * s; o.squash = 0.1 * h;
      o.swingL = 0.9 * s; o.swingR = -0.9 * s; o.legL = 0.4 * s; o.legR = -0.4 * s; o.headZ = 0.15 * s;
    },
    function wave(o, b, h) {
      var s = Math.sin(Math.PI * b / 2);
      o.lean = 0.16 * s; o.armL = 2.6 - 0.45 * s; o.armR = 2.6 + 0.45 * s; o.squash = 0.12 * h; o.headZ = -0.14 * s;
    },
    function twist(o, b, h) {
      var s = Math.cos(Math.PI * b);
      o.twist = 0.6 * s; o.armL = 1.25; o.armR = 1.25; o.swingL = 0.5 * s; o.swingR = -0.5 * s;
      o.squash = 0.14 * h; o.legL = 0.22 * s; o.legR = -0.22 * s; o.headY = -0.35 * s;
    },
    function clap(o, b, h, air) {
      var off = Math.floor(b) % 2;
      o.y = off ? 0.16 * air : 0; o.squash = 0.12 * h;
      o.armL = o.armR = off ? 2.95 - 0.3 * (1 - h) : 1.5; o.headX = off ? -0.2 : 0.12 * h;
    },
    function march(o, b, h, air) {
      var up = Math.floor(b) % 2;
      o.legL = up ? -1.05 * air : 0; o.legR = up ? 0 : -1.05 * air;
      o.swingL = up ? 0.8 * air : -0.8 * air; o.swingR = -o.swingL; o.y = 0.06 * air; o.squash = 0.08 * h;
    },
  ];

  /** The step the whole cast does in this bar: a new one every two bars, never twice in a row. */
  function stepOf(bar) {
    var k = Math.floor(Math.max(0, bar) / 2);
    return (k * 2 + Math.floor(hash(Math.floor(k / STEPS.length), 11) * 2) + Math.floor(k / 3)) % STEPS.length;
  }

  /**
   * A performer's pose at a located moment (songLocate). ctx: { talk: has a line now, reduced }.
   * x, y, z are metres from the spot; angles in radians; armL/armR 0 hangs down, 3 points up.
   */
  function pose(loc, who, ctx) {
    var c = ctx || {}, o = c.out ? Object.assign(c.out, blank()) : blank();
    var style = STYLE[who], singer = who === 'singer';
    var b = loc.beatInBar + loc.phase;
    if (c.reduced) {
      o.lean = 0.05 * Math.sin(Math.PI * b / 2);
      if (singer && (loc.stage === 'intro' || loc.stage === 'fall')) o.show = 0;
      return o;
    }
    if (loc.stage === 'intro') {
      // In the dark before the drop: nodding along, the singer not on stage yet.
      var nod = Math.pow(1 - loc.phase, 3);
      o.headX = 0.22 * nod; o.squash = 0.04 * nod;
      if (singer) o.show = 0;
      return o;
    }
    if (loc.stage === 'fall') {
      var f = clamp(loc.fallProgress);
      if (singer) { o.y = 6 * (1 - f * f); o.armL = 2.8; o.armR = 2.4; o.spread = 0.3; } else { o.squash = 0.2 * f; o.headX = -0.35; o.armL = o.armR = 0.7; }
      return o;
    }
    if (loc.stage === 'outro') {
      o.armL = 2.5 + 0.35 * Math.sin(loc.t * 9 + ORDER.indexOf(who)); o.headZ = 0.1; o.lean = 0.05 * Math.sin(loc.t * 3);
      return o;
    }
    var late = style.late;
    b = (b - late + 4) % 4;
    var p = b % 1;
    if (style.stiff) { p = Math.min(1, Math.floor(p * style.stiff * 1.0001) / (style.stiff - 1)); b = Math.floor(b) + Math.min(0.99, p); }
    var h = Math.pow(1 - p, 3), air = Math.sin(Math.PI * Math.min(1, p / 0.88));
    if (loc.riser) {
      // Everyone crouches lower and lower, trembling, then the drop throws them up.
      var r = (loc.beatInBar + loc.phase) / 4;
      o.squash = 0.3 * r; o.headX = 0.25 * r; o.armL = o.armR = 0.4 + 0.5 * r;
      o.x = 0.03 * r * Math.sin(loc.t * 70 + ORDER.indexOf(who));
    } else if (loc.kind === 'b') {
      // Quiet parts: slow swaying together, one arm up like a lighter.
      var s = Math.sin(Math.PI * b / 2);
      o.lean = 0.11 * s; o.headZ = -0.12 * s; o.x = 0.12 * s; o.squash = 0.04 * Math.pow(1 - (b % 2) / 2, 3);
      o.armL = c.talk || singer ? 1.1 + 0.5 * s : 2.5 - 0.3 * s; o.armR = 0.25;
    } else {
      STEPS[stepOf(loc.bar)](o, b, h, air);
      var size = style.big * (loc.kind === 'd' ? 0.75 + 0.35 * loc.energy : 0.62) * (0.7 + 0.3 * (loc.kick == null ? 1 : loc.kick));
      ['x', 'y', 'lean', 'twist', 'legL', 'legR', 'swingL', 'swingR', 'headZ', 'headX', 'headY'].forEach(function (k) { o[k] *= size; });
      o.squash *= Math.min(1.2, size);
      if (loc.sectionStart) o.turn = TAU * ease(loc.phase);            // a spin into every drop
      if (who === 'turbo' && loc.bar % 4 === 3) o.turn = TAU * ease(b / 4);
    }
    if (style.mirror) {
      o.x = -o.x; o.lean = -o.lean; o.twist = -o.twist; o.headZ = -o.headZ;
      var a = o.armL; o.armL = o.armR; o.armR = a;
    }
    if (style.twitch && hash(loc.i * 2 + (loc.phase > 0.5 ? 1 : 0), 5) > 0.72) { o.x += 0.09; o.headZ += 0.3; o.twist -= 0.25; }
    if (loc.sinceDrop < loc.beatLen) {
      var up = Math.sin(Math.PI * loc.sinceDrop / loc.beatLen);
      if (singer) o.squash = 0.34 * (1 - loc.sinceDrop / loc.beatLen); else { o.y = 0.5 * up; o.armL = o.armR = 2.8; }
    }
    if (singer) o.z = 0.12 * air * (loc.kind === 'd' ? 1 : 0);
    // Whoever has a line steps up to the front.
    if (c.talk && !singer) { o.z += 0.9 * clamp(c.talk); o.headY *= 0.3; }
    return o;
  }

  // ---- Board Crash: a story of 16.4 seconds, on the song's own words. u: seconds since its cue. ----
  // The game board is the shelf along the bottom of the screen, in front of the stage.
  var CRASH = { pre: 1, len: 16.4, hit: 0.85, cards: 9.2, lastCard: 14 };
  var FRONT = { nova: { x: -1.35, z: 3.1 }, glitch: { x: -2.7, z: 3 }, byte: { x: 2.2, z: 3 }, turbo: { x: 3.1, z: 2.9 } };

  /** Seconds after the cue that game card j of n is back in place. */
  function cardBack(j, n) { return CRASH.cards + (n > 1 ? j / (n - 1) : 0) * (CRASH.lastCard - CRASH.cards); }

  /**
   * What the crash adds for one robot: null while it just dances, otherwise a pose whose x, y, z
   * are on the stage itself. Turbo dives into the board, Nova-7 frets, Glitch and Prof. Byte repair it.
   */
  function crash(u, who, out) {
    if (u < -CRASH.pre || u >= CRASH.len || CREW.indexOf(who) < 0) return null;
    var home = CAST[who], at = FRONT[who], o = out ? Object.assign(out, blank()) : blank();
    o.x = home.x; o.y = home.y; o.z = home.z;
    var k, jump = Math.sin(Math.PI * clamp((u - CRASH.hit) / 0.5));
    function goTo(a, b, t, lift) { o.x = mix(a.x, b.x, t); o.z = mix(a.z, b.z, t); o.y = (lift || 0) * Math.sin(Math.PI * t); }
    if (who === 'turbo') {
      if (u < 0) { k = u + 1; o.squash = 0.28 * k; o.x += 0.05 * k * Math.sin(u * 70); o.boost = k; o.armL = o.armR = 0.5; }
      else if (u < CRASH.hit) {
        k = u / CRASH.hit;                                             // up in an arc, then nose first into the board
        o.x = mix(home.x, 0.3, ease(k)); o.z = mix(home.z, 3.6, k); o.y = 3.3 * Math.sin(Math.PI * 0.92 * k) - 2 * k * k;
        o.lean = mix(0, Math.PI * 0.86, ease(k)); o.boost = 1; o.armL = o.armR = 0.1;
      } else if (u < 2) {
        k = ease((u - CRASH.hit) / 1.15);
        o.x = mix(0.3, at.x, k); o.z = mix(3.6, at.z, k); o.y = 1.5 * Math.sin(Math.PI * k) - 1.2 * (1 - k); o.lean = mix(Math.PI * 0.86, TAU + 1.45, k);
      } else if (u < 5) { o.x = at.x; o.z = at.z; o.y = 0.3; o.lean = 1.45 + 0.05 * Math.sin(u * 6); o.legL = 0.3 * Math.sin(u * 9); o.smoke = 1; }
      else if (u < 6.4) { k = ease((u - 5) / 1.4); goTo(at, home, k, 1.2); o.y += 0.3 * (1 - k); o.lean = 1.45 * (1 - ease(k * 2)); o.boost = 1 - k; }
      else { o.headX = 0.5; o.tip = 0.18; o.turn = 0.7; if (u > 10 && u < 10.9) { o.y = 0.3 * Math.sin(Math.PI * clamp((u - 10) / 0.5)); o.turn = -0.5; o.headX = 0; } }
      return o;
    }
    if (who === 'nova') {
      if (u < CRASH.hit) return null;
      if (u < 1.9) { o.y = 0.45 * jump; o.armL = o.armR = 1.6; o.headX = 0.3; }
      else if (u < 14.4) {
        goTo(home, at, ease((u - 1.9) / 0.8), 0.8);
        if (u > 2.7) {
          var calm = 1 - ease((u - 6.1) / 0.9);                       // walking up and down the edge
          o.x = at.x + Math.sin((u - 2.7) * 1.7) * 0.65 * calm; o.turn = 1.1 * Math.cos((u - 2.7) * 1.7) * calm;
          if (u < 7) { o.legL = 0.6 * Math.sin(u * 10); o.legR = -o.legL; o.armL = o.armR = 2.3 + 0.12 * Math.sin(u * 16); }
          else if (u < 9.2) { o.tip = 0.42; o.headX = 0.35; o.armL = o.armR = 0.9; }                 // peering down at the board
          else if (u < 10) { o.armL = o.armR = 1.5; }
          else if (u < 11.6) { o.turn = 1.1; o.armR = 1.7 + 0.25 * Math.sin(u * 22); o.swingR = -1.2; o.y = 0.08 * Math.abs(Math.sin(u * 11)); }  // telling Turbo off
          else { o.headX = 0.2; o.armL = o.armR = 0.8 + 0.3 * Math.sin(u * 9); }
        }
      } else goTo(at, home, ease((u - 14.4) / 1), 0.8);
      return o;
    }
    // The repair crew: Glitch flickers down to the front, Prof. Byte trundles there; both throw cards back.
    var toss = 0, beat = (CRASH.lastCard - CRASH.cards) / 5, mine = who === 'glitch' ? 0 : 0.5;
    if (u > CRASH.cards - 0.3 && u < CRASH.lastCard + 0.3) toss = Math.pow(Math.sin(Math.PI * ((u - CRASH.cards) / beat + mine)), 2);
    if (who === 'glitch') {
      if (u < 8.4 || u >= 14.7) {
        if (u >= CRASH.hit && u < 2.4) { o.y = 0.4 * jump; o.headZ = 0.4; } else if (u >= CRASH.hit && u < 8.2) { o.headZ = 0.25 * Math.sin(u * 5); o.headX = 0.2; } else if (u < 8.2) return null;
        o.show = (u >= 8.2 && u < 8.6) || (u >= 14.5 && u < 15) ? (Math.floor(u * 24) % 2 ? 0 : 1) : 1;
        return o;
      }
      o.x = at.x; o.z = at.z; o.tip = 0.3 * (1 - toss); o.armL = 0.6 + 2.1 * toss; o.armR = 0.4 + 1.2 * toss; o.squash = 0.12 * (1 - toss);
      o.show = u < 8.6 || u >= 14.5 ? (Math.floor(u * 24) % 2 ? 0 : 1) : 1;
      return o;
    }
    if (u < CRASH.hit) return null;
    if (u < 7.4) { o.lean = 0.35 * (1 - clamp((u - CRASH.hit) / 1.1)) * Math.sin(u * 14); o.headX = 0.25; o.armR = 1.1 + 0.2 * Math.sin(u * 12); o.swingR = -0.9; return o; }
    if (u < 8.9) { k = ease((u - 7.4) / 1.5); goTo(home, at, k, 0.25); o.lean = 0.22 * Math.sin(u * 8); o.legL = 0.6 * Math.sin(u * 14); o.legR = -o.legL; }
    else if (u < 14.6) { o.x = at.x; o.z = at.z; o.tip = 0.28 * (1 - toss); o.armR = 0.6 + 2.1 * toss; o.armL = 0.4 + 1.2 * toss; o.squash = 0.12 * (1 - toss); }
    else { k = ease((u - 14.6) / 1.4); goTo(at, home, k, 0.25); o.legL = 0.6 * Math.sin(u * 14); o.legR = -o.legL; }
    return o;
  }

  // ---- The singer: the violet-haired idol of the lobby show as a 3D character ----
  function singerRig(THREE) {
    var mats = {};
    function mat(color, glow) {
      var key = color + (glow ? 'g' : '');
      return mats[key] || (mats[key] = glow ? new THREE.MeshBasicMaterial({ color: color }) : new THREE.MeshLambertMaterial({ color: color }));
    }
    function add(parent, geo, color, x, y, z, glow) {
      var m = new THREE.Mesh(geo, mat(color, glow));
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    }
    var ball = function (r) { return new THREE.SphereGeometry(r, r > 0.12 ? 22 : 12, r > 0.12 ? 15 : 9); };
    var up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
    function limb(parent, a, b, r, color) {
      dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      var m = add(parent, new THREE.CapsuleGeometry(r, dir.length(), 4, 12), color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      m.quaternion.setFromUnitVectors(up, dir.normalize());
      return m;
    }
    var SKIN = '#f7cfa8', HAIR = '#8b5cf6', DEEP = '#6d28d9', JACKET = '#1d2b52', ROSE = '#fb7185', SKY = '#38bdf8', SUN = '#facc15', WHITE = '#f8fafc', INK = '#0b1530';
    var group = new THREE.Group();

    var legs = [-1, 1].map(function (s) {
      var leg = new THREE.Group();
      leg.position.set(s * 0.105, 0.62, 0);
      group.add(leg);
      limb(leg, [0, -0.02, 0], [0, -0.32, 0], 0.062, SKIN);
      limb(leg, [0, -0.36, 0], [0, -0.5, 0], 0.085, SKY);
      add(leg, new THREE.CylinderGeometry(0.1, 0.1, 0.035, 14), WHITE, 0, -0.33, 0);
      add(leg, ball(0.1), SKY, 0, -0.53, 0.05).scale.set(0.95, 0.7, 1.35);
      add(leg, new THREE.BoxGeometry(0.19, 0.05, 0.3), WHITE, 0, -0.595, 0.045);
      return leg;
    });

    // Skirt, belt, cropped jacket with the four card colours on the collar
    add(group, new THREE.CylinderGeometry(0.16, 0.36, 0.27, 22), ROSE, 0, 0.7, 0);
    add(group, new THREE.CylinderGeometry(0.362, 0.372, 0.035, 22), '#ffe4e6', 0, 0.565, 0);
    add(group, new THREE.CylinderGeometry(0.172, 0.172, 0.05, 20), SUN, 0, 0.835, 0);
    add(group, new THREE.CylinderGeometry(0.21, 0.165, 0.24, 20), JACKET, 0, 0.975, 0);
    add(group, ball(0.212), JACKET, 0, 1.08, 0).scale.set(1, 0.5, 0.9);
    [SKY, HAIR, ROSE, SUN].forEach(function (color, i) {
      var card = add(group, new THREE.BoxGeometry(0.042, 0.075, 0.014), color, (i - 1.5) * 0.036, 1.0 - Math.abs(i - 1.5) * 0.008, 0.2, true);
      card.rotation.z = -(i - 1.5) * 0.24;
    });
    add(group, new THREE.CylinderGeometry(0.055, 0.06, 0.1, 12), SKIN, 0, 1.17, 0);

    var armL = new THREE.Group(), armR = new THREE.Group();
    armL.position.set(-0.215, 1.09, 0);
    armR.position.set(0.215, 1.09, 0);
    group.add(armL, armR);
    limb(armL, [0, 0, 0], [-0.03, -0.2, 0], 0.062, JACKET);
    limb(armL, [-0.03, -0.22, 0], [-0.04, -0.38, 0.03], 0.045, SKIN);
    add(armL, new THREE.TorusGeometry(0.05, 0.016, 8, 16), SUN, -0.04, -0.34, 0.025).rotation.x = Math.PI / 2;
    add(armL, ball(0.058), SKIN, -0.045, -0.44, 0.04);
    // The other arm is always bent, with the microphone at her mouth; it swings down between lines.
    limb(armR, [0, 0, 0], [0.11, -0.17, 0.1], 0.062, JACKET);
    limb(armR, [0.11, -0.17, 0.1], [-0.1, 0.03, 0.34], 0.045, SKIN);
    add(armR, ball(0.058), SKIN, -0.115, 0.045, 0.355);
    limb(armR, [-0.1, -0.03, 0.36], [-0.15, 0.1, 0.37], 0.024, INK);
    add(armR, ball(0.052), '#cbd5e1', -0.165, 0.145, 0.372);
    add(armR, new THREE.TorusGeometry(0.045, 0.012, 8, 16), SUN, -0.155, 0.11, 0.37).rotation.set(Math.PI / 2, 0.3, 0);

    var head = new THREE.Group();
    head.position.set(0, 1.44, 0);
    group.add(head);
    add(head, ball(0.29), SKIN, 0, 0, 0).scale.set(1, 0.95, 0.96);
    // Hair: a cap, a fringe swept to one side, two locks, and a tie for the ponytail
    add(head, ball(0.325), HAIR, 0, 0.055, -0.05).scale.set(1.02, 0.98, 0.95);
    [[-0.19, 0.17, 0.19, 0.5], [-0.07, 0.205, 0.235, 0.2], [0.07, 0.205, 0.235, -0.2], [0.19, 0.17, 0.19, -0.5]].forEach(function (f, i) {
      var lock = add(head, ball(0.1), i % 2 ? HAIR : '#a78bfa', f[0], f[1], f[2]);
      lock.scale.set(0.85, 1.15, 0.6); lock.rotation.z = f[3];
    });
    [-1, 1].forEach(function (s) {
      add(head, ball(0.09), HAIR, s * 0.272, -0.09, 0.06).scale.set(0.62, 2, 0.8);
      add(head, ball(0.032), SUN, s * 0.29, -0.22, 0.1, true);
      var z = 0.262;
      [[0.082, WHITE, 0, 0], [0.056, '#2563eb', 0.034, 0], [0.034, INK, 0.056, 0], [0.018, WHITE, 0.078, 0.03, true]].forEach(function (e) {
        var part = add(head, ball(e[0]), e[1], s * 0.112 + (e[3] ? 0.018 : 0), 0.015 + e[3], z - 0.03 + e[2], e[4]);
        part.scale.set(0.86, 1.12, 0.55);
        part.userData.eye = true;
      });
      add(head, ball(0.045), '#fda4af', s * 0.185, -0.085, 0.2).scale.set(1, 0.6, 0.45);
    });
    add(head, ball(0.02), '#eab38a', 0, -0.045, 0.285);

    // Parts with their own movement, put on the head after it is baked.
    var mouth = new THREE.Group();
    mouth.position.set(0, -0.118, 0.252);
    add(mouth, ball(0.052), '#7f1d3a', 0, 0, 0).scale.set(1, 1, 0.5);
    add(mouth, ball(0.032), '#fb7185', 0, -0.022, 0.012).scale.set(1, 0.6, 0.6);
    var tail = [];
    var from = null;
    for (var i = 0; i < 4; i++) {
      var link = new THREE.Group();
      if (i === 0) { link.position.set(0.2, 0.25, -0.16); add(link, new THREE.TorusGeometry(0.06, 0.026, 8, 16), SUN, 0, 0, 0).rotation.y = 0.7; } else link.position.set(0, -0.15, 0);
      add(link, ball(0.115 - i * 0.016), i % 2 ? DEEP : HAIR, 0, -0.075, 0).scale.set(0.85, 1.2, 0.85);
      if (from) from.add(link);
      tail.push(link);
      from = link;
    }
    return { group: group, head: head, legL: legs[0], legR: legs[1], armL: armL, armR: armR, mouth: mouth, tail: tail, meta: { rim: '#f0abfc' }, shoulderY: 1.09 };
  }

  // The lion and the frog of the lobby's card duel, with their crowns.
  function mascotRig(THREE, kind) {
    var rig = SH.avatarRig(THREE, kind === 'lion' ? '🦁' : '🐸', { smooth: true });
    function on(geo, color, x, y, z) {
      var m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: color }));
      m.position.set(x, y, z);
      rig.head.add(m);
      return m;
    }
    var i, a;
    if (kind === 'lion') {
      for (i = 0; i < 13; i++) {
        a = i / 13 * TAU;
        on(new THREE.SphereGeometry(0.135, 12, 9), i % 2 ? '#7c3a10' : '#a04a14', Math.sin(a) * 0.33, Math.cos(a) * 0.33, -0.1).scale.z = 0.7;
      }
    }
    on(new THREE.CylinderGeometry(0.17, 0.15, 0.09, 18), '#facc15', 0, 0.41, 0);
    for (i = 0; i < 6; i++) {
      a = i / 6 * TAU;
      on(new THREE.ConeGeometry(0.052, 0.13, 8), '#facc15', Math.sin(a) * 0.13, 0.5, Math.cos(a) * 0.13);
    }
    return rig;
  }

  // ---- The scene ----
  function create(THREE, el, opts) {
    var S = SH.stage3d, T = SH.toon, low = S.lowPower;
    var renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setClearColor('#080e22');
    el.appendChild(renderer.domElement);
    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(30, 16 / 9, 1, 60);
    scene.add(new THREE.HemisphereLight('#dbe4ff', '#3b2f7a', 2.1));
    var sun = new THREE.DirectionalLight('#fff4e0', 1.9);
    sun.position.set(4, 6, 6);
    scene.add(sun);

    var fan = S.FAN.map(function (c) { return new THREE.Color(c); });
    var beat = { uHit: { value: 0 }, uLive: { value: 0 }, uTime: { value: 0 }, uBeat: { value: 0 } };
    var i, j;

    // Night behind it all, coloured per vertex.
    var skyGeo = new THREE.PlaneGeometry(64, 36, 8, 12), at = skyGeo.attributes.position, tint = new Float32Array(at.count * 3), c = new THREE.Color();
    var lowSky = new THREE.Color('#2b1860'), highSky = new THREE.Color('#080e22');
    for (i = 0; i < at.count; i++) c.copy(lowSky).lerp(highSky, clamp((at.getY(i) + 9) / 15)).convertLinearToSRGB().toArray(tint, i * 3);
    skyGeo.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    var sky = new THREE.Mesh(skyGeo, T.paintMaterial(THREE, { depthWrite: false }));
    sky.position.set(0, 4, -16);
    sky.renderOrder = -10;
    scene.add(sky);

    // Cells lit in the vertex shader: the wall is an equaliser, the floor a dance floor. One draw each.
    function cells(cols, rows, w, h, gap, place, vertex, uniforms) {
      var pos = [], cell = [], idx = [];
      for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) {
        var x0 = (x / cols - 0.5) * w + gap, x1 = ((x + 1) / cols - 0.5) * w - gap, y0 = y / rows * h + gap, y1 = (y + 1) / rows * h - gap, n = pos.length / 3;
        [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(function (p) { pos.push.apply(pos, place(p[0], p[1])); cell.push(x, y); });
        idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('cell', new THREE.Float32BufferAttribute(cell, 2));
      geo.setIndex(idx);
      var mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: Object.assign({ uFan: { value: fan } }, beat, uniforms),
        vertexShader: 'attribute vec2 cell; uniform vec3 uFan[4]; uniform float uHit, uLive, uTime, uBeat; varying mediump vec3 vC;\n' +
          'float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n' + vertex,
        fragmentShader: 'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0);\n#include <colorspace_fragment>\n}',
      }));
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    }
    var BARS = 28, levels = new Float32Array(BARS);
    cells(BARS, 14, 21, 7.4, 0.045, function (x, y) { return [x, y + 0.5, -7 + Math.abs(x) * Math.abs(x) * 0.025]; }, [
      'uniform float uLevel[' + BARS + '];',
      'void main(){ float lvl = uLevel[int(cell.x)] * 14.0; float on = clamp(lvl - cell.y, 0.0, 1.0);',
      '  float k = cell.y / 13.0; vec3 col = k < 0.33 ? mix(uFan[0], uFan[1], k * 3.0) : k < 0.66 ? mix(uFan[1], uFan[2], (k - 0.33) * 3.0) : mix(uFan[2], uFan[3], (k - 0.66) * 3.0);',
      '  vC = mix(vec3(0.012, 0.018, 0.062), col * (0.34 + 0.3 * uHit), on);',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    ].join('\n'), { uLevel: { value: levels } });
    cells(18, 10, 14, 8.6, 0.03, function (x, y) { return [x, 0, 4.6 - y]; }, [
      'void main(){ float r = rnd(cell + floor(uBeat) * 3.7), pick = rnd(cell * 1.7 + floor(uBeat));',
      '  vec3 col = pick < 0.25 ? uFan[0] : pick < 0.5 ? uFan[1] : pick < 0.75 ? uFan[2] : uFan[3];',
      '  float ring = 1.0 - clamp(abs(length((cell - vec2(8.5, 4.0)) * vec2(0.8, 1.0)) - (1.0 - uHit) * 11.0) * 0.7, 0.0, 1.0);',
      '  float lit = (step(0.62, r) * (0.25 + 0.75 * uHit) + ring * 0.7) * uLive;',
      '  vC = mix(vec3(0.022, 0.03, 0.1), col, clamp(lit, 0.0, 1.0) * 0.62);',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    ].join('\n'));

    // The edge of the stage, and a riser for the lion and the frog. Lit once.
    var built = new THREE.Group();
    function block(w, h, d, color, x, y, z, glow) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glow ? new THREE.MeshBasicMaterial({ color: color }) : new THREE.MeshLambertMaterial({ color: color }));
      m.position.set(x, y, z);
      built.add(m);
    }
    block(14.2, 1.4, 0.3, '#16224c', 0, -0.72, 4.75);
    for (i = 0; i < 24; i++) block(0.54, 0.09, 0.05, S.FAN[i % 4], (i - 11.5) * 0.585, -0.1, 4.92, true);
    [-1, 1].forEach(function (s) {
      block(2.4, 0.75, 1.8, '#1c2a5c', s * 2.9, 0.37, -3);
      block(2.4, 0.06, 0.05, s < 0 ? S.FAN[3] : S.FAN[0], s * 2.9, 0.7, -2.08, true);
      // Speaker stacks at the sides
      for (j = 0; j < 3; j++) { block(1.25, 1.15, 0.9, j % 2 ? '#182450' : '#111b3e', s * 5.6, 0.6 + j * 1.2, -2.2); block(0.8, 0.07, 0.04, S.FAN[(j + (s > 0 ? 2 : 0)) % 4], s * 5.6, 0.14 + j * 1.2, -1.73, true); }
    });
    var scenery = T.merge(THREE, built, T.paintMaterial(THREE));
    T.lightOnce(THREE, scenery.children[0].geometry);
    scene.add(scenery);

    // The four cards of the logo, big behind the singer: closed until the drop, then a fan.
    var cards = S.FAN.map(function (color, n) {
      var hinge = new THREE.Group();
      hinge.position.set(0, -0.5, -4.6 + n * 0.05);
      var tex = S.canvasTexture(THREE, 256, 368, function (ctx) { S.drawCard(ctx, 256, 368, color, { moon: n === 3 }); });
      var m = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.35, alphaToCoverage: true });
      var card = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 4.17), m);
      card.position.y = 3.6;
      hinge.add(card);
      scene.add(hinge);
      return { hinge: hinge, material: m };
    });

    // Beams of light from above: narrow, additive, faded per vertex.
    var beamGeo = new THREE.PlaneGeometry(1, 11, 1, 1);
    beamGeo.translate(0, -5.5, 0);
    var bp = beamGeo.attributes.position, fade = new Float32Array(bp.count * 2);
    for (i = 0; i < bp.count; i++) { var top = bp.getY(i) > -1; fade[i * 2] = bp.getX(i) > 0 ? 1 : -1; fade[i * 2 + 1] = top ? 1 : 0; bp.setX(i, bp.getX(i) * (top ? 0.25 : 2.1)); }
    beamGeo.setAttribute('fade', new THREE.BufferAttribute(fade, 2));
    var beams = [];
    for (i = 0; i < (low ? 4 : 6); i++) {
      var bm = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uColor: { value: fan[i % 4] }, uAlpha: { value: 0 } },
        vertexShader: 'attribute vec2 fade; varying mediump vec2 vF; void main(){ vF = fade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform mediump vec3 uColor; uniform mediump float uAlpha; varying mediump vec2 vF; void main(){ gl_FragColor = vec4(uColor, uAlpha * vF.y * (1.0 - vF.x * vF.x)); }',
      });
      var beam = new THREE.Mesh(beamGeo, bm);
      var side = i % 2 ? 1 : -1, far = Math.floor(i / 2);
      beam.position.set(side * (1.6 + far * 2.1), 8.4, -2 - far * 0.6);
      beam.userData.base = side * (0.1 + far * 0.16);
      beam.renderOrder = 5;
      scene.add(beam);
      beams.push(beam);
    }

    // Particles that live in the shader: fire from the edge of the stage, and confetti.
    function points(n, attrs, uniforms, vertex, fragment, additive) {
      var geo = new THREE.BufferGeometry(), seeds = new Float32Array(n * 4), rand = S.seeded(attrs);
      for (var k = 0; k < seeds.length; k++) seeds[k] = rand();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
      var p = new THREE.Points(geo, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: Object.assign({ uTime: beat.uTime, uPx: px }, uniforms),
        vertexShader: 'attribute vec4 seed; uniform float uTime, uPx; varying mediump vec4 vC;\n' + vertex, fragmentShader: 'varying mediump vec4 vC;\n' + fragment,
      }));
      p.frustumCulled = false;
      p.renderOrder = 6;
      scene.add(p);
      return p;
    }
    var px = { value: 1 }, heat = { value: 0 }, burst = { value: 99 };
    var fire = points(low ? 130 : 220, 7, { uHeat: heat }, [
      'uniform float uHeat;',
      'void main(){ float jet = floor(seed.w * 4.0), side = jet < 2.0 ? -1.0 : 1.0; float inner = mod(jet, 2.0);',
      '  float a = fract(uTime * (0.9 + seed.y * 0.7) + seed.x);',
      '  vec3 p = vec3(side * (inner > 0.5 ? 4.75 : 6.5) + (seed.z - 0.5) * (0.28 + a * 0.5), 0.05 + a * (1.0 + 2.7 * uHeat), inner > 0.5 ? -2.6 : -0.6);',
      '  float glow = (1.0 - a) * min(1.0, a * 9.0) * step(0.02, uHeat);',
      '  vC = vec4(mix(vec3(1.0, 0.82, 0.35), vec3(0.95, 0.18, 0.12), a) * glow * 0.75, 1.0);',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); gl_PointSize = uPx * (62.0 - 34.0 * a) * (0.45 + 0.55 * uHeat); }',
    ].join('\n'), 'void main(){ mediump float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vC.rgb * smoothstep(0.5, 0.0, d), 1.0); }', true);
    var confetti = points(low ? 110 : 180, 9, { uAge: burst, uFan: { value: fan } }, [
      'uniform float uAge; uniform vec3 uFan[4];',
      'void main(){ float side = seed.w < 0.5 ? -1.0 : 1.0; float t = uAge;',
      '  float out1 = 1.0 - exp(-t * 2.2);',
      '  vec3 p = vec3(side * (5.0 - (1.5 + seed.x * 5.5) * out1) + sin(t * 3.0 + seed.y * 20.0) * 0.25, 0.4 + (3.5 + seed.y * 4.5) * out1 - t * (0.75 + seed.z * 0.6), -1.5 + seed.z * 3.4);',
      '  float pick = fract(seed.x * 7.3); vec3 col = pick < 0.25 ? uFan[0] : pick < 0.5 ? uFan[1] : pick < 0.75 ? uFan[2] : uFan[3];',
      '  vC = vec4(col * (0.75 + 0.45 * sin(t * 9.0 + seed.x * 40.0)), step(0.0, p.y) * smoothstep(6.0, 5.0, t));',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); gl_PointSize = uPx * (9.0 + 6.0 * seed.y); }',
    ].join('\n'), 'void main(){ if (vC.a < 0.02) discard; gl_FragColor = vC;\n#include <colorspace_fragment>\n}', false);
    var sparks = S.createSparkPool(THREE, scene, low ? 28 : 48, new THREE.OctahedronGeometry(0.07), { glow: true });

    // ---- The cast ----
    var actors = {}, spare = {};
    ORDER.forEach(function (who, n) {
      var d = CAST[who], rig = null;
      if (who === 'singer') rig = singerRig(THREE);
      else if (d.persona) rig = (SH.aiRobotRig && SH.aiRobotRig(THREE, d.persona)) || SH.avatarRig(THREE, '🤖', { smooth: true });
      else rig = mascotRig(THREE, d.avatar);
      var body = T.bake(THREE, rig);
      var holder = new THREE.Group();
      holder.add(body.group);
      holder.scale.setScalar(d.size);
      scene.add(holder);
      var mark = null;
      if (n < 5) {
        mark = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2), T.groundMark(THREE, who === 'singer' ? '#facc15' : (rig.meta && rig.meta.rim) || '#38bdf8'));
        mark.scale.setScalar(d.size * 0.42);
        mark.renderOrder = 3;
        scene.add(mark);
      }
      if (rig.mouth) {
        body.head.add(rig.mouth);
        body.head.add(rig.tail[0]);
        body.mouth = rig.mouth;
        body.tail = rig.tail;
      }
      actors[who] = { body: body, holder: holder, mark: mark, def: d, talk: 0, blink: 1 + n * 0.7, at: new THREE.Vector3(), lastX: 0 };
      spare[who] = {};
    });

    function apply(who, o, dt, frame) {
      var a = actors[who], b = a.body, d = a.def, onStage = o.stage;
      var x = onStage ? o.x : d.x + o.x, y = onStage ? o.y : d.y + o.y, z = onStage ? o.z : d.z + o.z;
      a.holder.visible = o.show > 0.5;
      if (a.mark) { a.mark.visible = o.show > 0.5; a.mark.position.set(x, 0.02, z); a.mark.material.uniforms.uLift.value = Math.max(0, y); }
      if (o.show <= 0.5) return;
      var sq = o.squash;
      // Knees: the body comes down and the legs fold out a little, instead of sinking into the floor.
      b.group.position.set(0, 0, 0);
      a.holder.position.set(x, y, z);
      a.holder.rotation.set(0, o.turn, o.lean > 0.5 || o.lean < -0.5 ? o.lean : o.lean * 0.45);
      b.torso.position.y = -sq * 0.42;
      b.torso.scale.set(1 + sq * 0.12, 1 - sq * 0.16, 1 + sq * 0.12);
      b.torso.rotation.set(o.tip, o.twist, Math.abs(o.lean) > 0.5 ? 0 : o.lean * 0.7);
      b.legL.scale.y = b.legR.scale.y = 1 - sq * 0.72;
      b.legL.position.y = a.legY != null ? a.legY - sq * 0.42 : (a.legY = b.legL.position.y) - sq * 0.42;
      b.legR.position.y = b.legL.position.y;
      b.legL.rotation.set(o.legL, 0, -o.spread - sq * 0.4);
      b.legR.rotation.set(o.legR, 0, o.spread + sq * 0.4);
      b.armL.rotation.set(o.swingL, 0, -o.armL);
      if (b.mouth) {
        a.mic = (a.mic == null ? 0 : a.mic) + ((frame.mouth > 0 || a.talk > 0.2 ? 1 : 0) - (a.mic || 0)) * Math.min(1, dt * 9);
        b.armR.rotation.set(0.95 * (1 - a.mic) + o.swingR * 0.1, 0, 0.1 + 0.25 * (1 - a.mic));
        a.open = (a.open || 0) + ((frame.mouth || 0) - (a.open || 0)) * Math.min(1, dt * 26);
        b.mouth.scale.set(1.15 - 0.3 * a.open, 0.22 + 1.05 * a.open, 1);
        // The ponytail lags behind: a spring on the way she moves.
        var vx = (x + o.lean * 1.4 - a.lastX) / Math.max(dt, 0.004);
        a.lastX = x + o.lean * 1.4;
        a.sv = ((a.sv || 0) + (-vx * 1.6 - (a.sw || 0) * 60) * dt) * Math.exp(-3.4 * dt);
        a.sw = Math.max(-0.9, Math.min(0.9, (a.sw || 0) + a.sv * dt * 3));
        for (var n = 0; n < b.tail.length; n++) b.tail[n].rotation.set(-0.12 - o.y * 0.25, 0, (n === 0 ? 0.75 : -0.12) + a.sw * (0.5 + n * 0.22));
      } else b.armR.rotation.set(o.swingR, 0, o.armR);
      // A robot with a line looks up and nods on its words.
      b.head.rotation.set(o.headX - (who !== 'singer' && a.talk ? 0.14 * frame.wordHit * a.talk : 0), o.headY - o.twist * 0.5, o.headZ);
      a.blink -= dt;
      if (a.blink < -0.13) a.blink = 1.6 + Math.random() * 3.4;
      b.eyes.scale.y = a.blink < 0 ? 0.12 : 1;
      if (o.boost > 0.2 && frame.no % 2 === 0) sparks.burst(a.holder.position, 0xffa53a, 1, 2, 0.5, 14);
      if (o.smoke && frame.no % 9 === 0) { a.at.set(x, y + 0.5, z); sparks.burst(a.at, 0x8fa3cf, 1, 0.8, 1.6, -1); }
    }

    var pixels, governor = S.createFrameGovernor(function (p) { pixels = p; fit(); }, 2);
    pixels = governor.pixels();
    var wide = 1, high = 1; // read once: asking in every frame makes the page lay itself out again
    function fit() {
      S.fit(renderer, camera, el, pixels);
      wide = el.clientWidth; high = el.clientHeight;
      px.value = renderer.domElement.height / 1080;
      // Wide enough for the whole cast between the panels, whatever the shape of the screen.
      camera.position.set(0, 3.5, 17.2 * Math.max(1, 1.72 / camera.aspect));
      camera.lookAt(0, 1.05, 0);
    }
    fit();
    window.addEventListener('resize', fit);
    var probe = new THREE.Vector3(), tables = {}, live = 0, open = 0, lastDrop = -1, crashed = false;

    return {
      renderer: renderer, scene: scene, camera: camera, actors: actors,
      /**
       * frame: { loc, dt, ms, no, reduced, talk: { who: true }, mouth 0..1, wordHit 0..1, crashAt: u or null }
       */
      render: function (frame) {
        var loc = frame.loc, dt = frame.dt, p = loc.phase, hit = Math.pow(1 - p, 2.4) * (0.45 + 0.55 * (loc.kick == null ? 1 : loc.kick));
        if (frame.reduced) hit = 0.35;
        var target = loc.stage === 'intro' ? 0.22 + 0.4 * clamp(loc.t / 20) : loc.stage === 'fall' ? 0.15 : loc.kind === 'd' ? 1 : loc.kind === 'g' ? 0.72 : 0.5;
        live += (target - live) * Math.min(1, dt * (target > live ? 12 : 3));
        beat.uHit.value = hit; beat.uLive.value = live; beat.uTime.value = loc.t % 1000; beat.uBeat.value = Math.max(0, loc.i);
        for (var n = 0; n < BARS; n++) {
          var mid = 1 - Math.abs(n - (BARS - 1) / 2) / BARS;
          var want = live * (0.12 + (0.3 + 0.7 * hash(Math.max(0, loc.i), Math.min(n, BARS - 1 - n))) * (0.3 + 0.7 * hit) * (0.45 + 0.55 * loc.energy) * mid * 1.35);
          levels[n] += (want - levels[n]) * Math.min(1, dt * (want > levels[n] ? 26 : 7));
        }
        var landed = loc.stage === 'dance' || loc.stage === 'outro';
        open += ((landed ? 1 : 0) - open) * Math.min(1, dt * 7);
        for (n = 0; n < 4; n++) {
          var sway = landed && !frame.reduced ? 0.045 * Math.sin(Math.PI * (loc.beatInBar + p) / 2 + n * 0.5) : 0;
          cards[n].hinge.rotation.z = -(n - 1.5) * (0.05 + 0.42 * open) - sway;
          cards[n].hinge.scale.setScalar(1 + 0.035 * hit * live);
          cards[n].material.color.setScalar(0.12 + (0.3 + 0.24 * hit) * live);
        }
        for (n = 0; n < beams.length; n++) {
          beams[n].rotation.z = beams[n].userData.base + (frame.reduced ? 0 : 0.26 * Math.sin(loc.t * 0.9 + n * 1.3) + 0.05 * hit * (n % 2 ? 1 : -1));
          beams[n].material.uniforms.uAlpha.value = (0.05 + 0.3 * live * (0.45 + 0.55 * hit));
        }
        var hot = landed && loc.ignited && loc.kind === 'd' && !frame.reduced ? 0.35 + 0.65 * hit : 0;
        heat.value += (hot - heat.value) * Math.min(1, dt * (hot > heat.value ? 14 : 4));
        fire.visible = heat.value > 0.02;
        // Confetti on her landing and whenever a drop follows a quieter part.
        if (landed && !frame.reduced && loc.i !== lastDrop && (loc.sectionStart || loc.sinceDrop < loc.beatLen)) { lastDrop = loc.i; burst.value = 0; }
        burst.value += dt;
        confetti.visible = burst.value < 6;

        var u = frame.crashAt;
        for (n = 0; n < ORDER.length; n++) {
          var who = ORDER[n], a = actors[who], talks = !!(frame.talk && (frame.talk[who] || (frame.talk.all && who !== 'lion' && who !== 'frog')));
          a.talk += ((talks ? 1 : 0) - a.talk) * Math.min(1, dt * 6);
          var o = u != null && !frame.reduced ? crash(u, who, spare[who]) : null;
          if (o) o.stage = true;
          else { tables.talk = a.talk; tables.reduced = frame.reduced; tables.out = spare[who]; o = pose(loc, who, tables); o.stage = false; }
          apply(who, o, dt, frame);
        }
        if (u != null && u >= CRASH.hit && u < CRASH.hit + 0.5) {
          if (!crashed) { crashed = true; probe.set(0.3, 0.2, 4.2); for (n = 0; n < 4; n++) sparks.burst(probe, [0xfacc15, 0xfb7185, 0x38bdf8, 0xffffff][n], low ? 6 : 10, 9, 6, 12); }
        } else crashed = false;
        sparks.update(dt);
        renderer.render(scene, camera);
        governor.tick(frame.ms);
      },
      /** Screen position (CSS px) of the top of a performer's head, for a speech bubble. */
      headOf: function (who, out) {
        var a = actors[who];
        if (!a) return null;
        probe.setFromMatrixPosition(a.body.head.matrixWorld);
        probe.y += 0.62 * a.def.size;
        probe.project(camera);
        out.x = (probe.x * 0.5 + 0.5) * wide;
        out.y = (0.5 - probe.y * 0.5) * high;
        return out;
      },
      pixels: function () { return pixels; },
      dispose: function () {
        window.removeEventListener('resize', fit);
        S.dispose({ renderer: renderer, scene: scene, camera: camera });
        el.textContent = '';
      },
    };
  }

  var api = { pose: pose, crash: crash, cardBack: cardBack, stepOf: stepOf, singerRig: singerRig, create: create, CAST: CAST, CREW: CREW, CRASH: CRASH, STEPS: STEPS.length };
  if (typeof SH !== 'undefined') SH.lobbyStage = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
