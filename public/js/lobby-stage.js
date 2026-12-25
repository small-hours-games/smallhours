// The show in the TV's top bar while a song with a beat map plays (lobby-show.js runs it): the
// singer (lobby-singer.js) in front, the four robots as her back-up dancers.
// One Three.js scene, drawn once per frame, built like the full-screen games (Tennis, Runner):
// characters baked by SH.toon, light worked out per vertex, nothing allocated per frame.
//
// lobbyStage.pose(loc, who, ctx)    how a robot moves at this moment in the song (pure)
// lobbyStage.crash(u, who, spot)    where a robot is during the Board Crash (pure)
// lobbyStage.create(THREE, el)      the scene: { render(frame), headOf(who, out), portrait(who, canvas), dispose() }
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

  // Where the robots stand: behind the singer, two on each side. The bar is wide and low, so the
  // stage is too: metres from the point under the singer's first landing.
  var CAST = {
    nova: { x: -2.7, y: 0, z: -1.1, size: 0.76, persona: 'Nova-7' },
    glitch: { x: -4.3, y: 0, z: -0.8, size: 0.76, persona: 'Glitch' },
    byte: { x: 2.7, y: 0, z: -1.1, size: 0.76, persona: 'Prof. Byte' },
    turbo: { x: 4.3, y: 0, z: -0.8, size: 0.76, persona: 'Turbo' },
  };
  var CREW = Object.keys(CAST);

  // The same steps for everybody, each in their own way: how late, how big, how stiff.
  var STYLE = { nova: { late: 0, big: 0.95, stiff: 4 }, glitch: { late: 0, big: 1.05, twitch: true }, byte: { late: 0.2, big: 0.72 }, turbo: { late: -0.04, big: 1.2 } };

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

  // In a drop the robots dance after her: her pose of half a beat ago, with what their joints can do.
  var echo = {}, echoCtx = { out: echo }, echoLoc = {}, echoOf = null;
  function follow(o, loc, h) {
    var her = echo;
    if (echoOf !== loc) {   // worked out once for all four
      var i = loc.beatInBar + loc.phase - 0.5;
      Object.assign(echoLoc, loc);
      echoLoc.sectionStart = false;
      if (i < 0 && loc.bars.charAt(loc.bar - 1) === 'd') { echoLoc.bar -= 1; i += 4; }
      i = Math.max(0, i);
      echoLoc.beatInBar = Math.floor(i); echoLoc.phase = i % 1;
      SH.lobbySinger.pose(echoLoc, echoCtx);
      echoOf = loc;
    }
    // Their arms have no elbows: a bent arm points where her hand is.
    o.armL = Math.max(0.1, Math.min(3, her.aL + 0.4 * her.eL)); o.armR = Math.max(0.1, Math.min(3, her.aR + 0.4 * her.eR));
    o.swingL = Math.max(-1.6, her.sL - 0.4 * her.fL); o.swingR = Math.max(-1.6, her.sR - 0.4 * her.fR);
    o.y = 0.4 * her.y; o.x = 0.5 * her.hip; o.lean = 0.5 * her.lean - 0.6 * her.hip; o.twist = her.twist; o.turn = her.flip ? 0 : 0.6 * her.turn;
    o.squash = 0.1 * h + 0.2 * Math.min(1, Math.min(her.kL, her.kR)); o.spread = 0.06 + 0.4 * Math.max(her.wL, her.wR) - 0.04;
    o.headZ = her.headZ; o.headX = 0.6 * her.headX;
  }

  /**
   * A performer's pose at a located moment (songLocate). ctx: { talk: has a line now, reduced }.
   * x, y, z are metres from the spot; angles in radians; armL/armR 0 hangs down, 3 points up.
   */
  function pose(loc, who, ctx) {
    var c = ctx || {}, o = c.out ? Object.assign(c.out, blank()) : blank();
    var style = STYLE[who];
    var b = loc.beatInBar + loc.phase;
    if (c.reduced) {
      o.lean = 0.05 * Math.sin(Math.PI * b / 2);
      return o;
    }
    if (loc.stage === 'intro') {
      // In the dark before the drop: nodding along, the singer is not on stage yet.
      var nod = Math.pow(1 - loc.phase, 3);
      o.headX = 0.22 * nod; o.squash = 0.04 * nod;
      return o;
    }
    if (loc.stage === 'fall') {
      var f = clamp(loc.fallProgress);
      o.squash = 0.2 * f; o.headX = -0.35; o.armL = o.armR = 0.7;
      return o;
    }
    if (loc.stage === 'outro') {
      o.armL = 2.5 + 0.35 * Math.sin(loc.t * 9 + CREW.indexOf(who)); o.headZ = 0.1; o.lean = 0.05 * Math.sin(loc.t * 3);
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
      o.x = 0.03 * r * Math.sin(loc.t * 70 + CREW.indexOf(who));
    } else if (loc.kind === 'b') {
      // Quiet parts: slow swaying together, one arm up like a lighter.
      var s = Math.sin(Math.PI * b / 2);
      o.lean = 0.11 * s; o.headZ = -0.12 * s; o.x = 0.12 * s; o.squash = 0.04 * Math.pow(1 - (b % 2) / 2, 3);
      o.armL = c.talk ? 1.1 + 0.5 * s : 2.5 - 0.3 * s; o.armR = 0.25;
    } else {
      var after = loc.kind === 'd' && loc.bars && SH.lobbySinger;
      if (after) follow(o, loc, h); else STEPS[stepOf(loc.bar)](o, b, h, air);
      var size = style.big * (loc.kind === 'd' ? 0.75 + 0.35 * loc.energy : 0.62) * (0.7 + 0.3 * (loc.kick == null ? 1 : loc.kick));
      ['x', 'y', 'lean', 'twist', 'legL', 'legR', 'swingL', 'swingR', 'headZ', 'headX', 'headY'].forEach(function (k) { o[k] *= size; });
      o.squash *= Math.min(1.2, size);
      if (loc.sectionStart) o.turn = TAU * ease(loc.phase);            // a spin into every drop
      if (who === 'turbo' && !after && loc.bar % 4 === 3) o.turn = TAU * ease(b / 4);
    }
    if (style.twitch && hash(loc.i * 2 + (loc.phase > 0.5 ? 1 : 0), 5) > 0.72) { o.x += 0.09; o.headZ += 0.3; o.twist -= 0.25; }
    if (loc.sinceDrop < loc.beatLen) {
      var up = Math.sin(Math.PI * loc.sinceDrop / loc.beatLen);
      o.y = 0.5 * up; o.armL = o.armR = 2.8;
    }
    // Whoever has a line steps up to the front.
    if (c.talk) { o.z += 0.6 * clamp(c.talk); o.headY *= 0.3; }
    return o;
  }

  // ---- Board Crash: a story of 16.4 seconds, on the song's own words. u: seconds since its cue. ----
  // Turbo flies out of the bar and over the page as a picture of itself (rocketAt in lobby-show.js);
  // the stage is without it from `off` to `home`.
  var CRASH = { pre: 2.2, off: -1.2, home: 6.3, through: 0.65, len: 16.4, hit: 0.85, cards: 9.2, lastCard: 14 };
  var FRONT = { nova: { x: -2.4, z: 1.3 }, glitch: { x: -3.9, z: 1.2 }, byte: { x: 3, z: 1.2 } };

  /** Seconds after the cue that Turbo ploughs through game card j of n. */
  function cardHit(j, n) { return CRASH.hit + CRASH.through * (j + 0.2) / Math.max(1, n); }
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
      if (u < CRASH.off) { k = (u + CRASH.pre) / (CRASH.pre + CRASH.off); o.squash = 0.3 * k; o.x += 0.05 * k * Math.sin(u * 70); o.boost = k; o.armL = o.armR = 0.5; }
      else if (u < CRASH.home) o.show = 0;
      else { o.headX = 0.5; o.tip = 0.18; o.turn = 0.7; if (u > 10 && u < 10.9) { o.y = 0.3 * Math.sin(Math.PI * clamp((u - 10) / 0.5)); o.turn = -0.5; o.headX = 0; } }
      return o;
    }
    if (who === 'nova') {
      if (u < CRASH.hit) return null;
      if (u < 1.9) { o.y = 0.45 * jump; o.armL = o.armR = 1.6; o.headX = 0.3; }
      else if (u < 14.4) {
        goTo(home, at, ease((u - 1.9) / 0.8), 0.5);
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

  // ---- The scene ----
  var WIDE = 2.4;        // metres from the top to the bottom of the bar when she dances
  var LENS = 6;          // degrees, top to bottom: long, or a bar ten times wider than high bends at the ends
  var MIDDLE = 0.5;      // where the stage's middle is across the bar
  // The small show, only the robots' own dance (robot-dance.js): a lower bar, no singer, no Prof. Byte.
  var SMALL = 2.25;
  /** opts.dance: a beat map with drops, for the small show. */
  function create(THREE, el, opts) {
    var dance = (opts && opts.dance) || null, crew = dance ? SH.robotDance.LINE : CREW;
    var S = SH.stage3d, T = SH.toon, low = S.lowPower;
    var singer = SH.lobbySinger;
    var renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setClearColor('#080e22');
    el.appendChild(renderer.domElement);
    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(LENS, 10, 1, 60);
    scene.add(new THREE.HemisphereLight('#dbe4ff', '#3b2f7a', 2.1));
    var sun = new THREE.DirectionalLight('#fff4e0', 1.9);
    sun.position.set(4, 6, 6);
    scene.add(sun);

    var fan = S.FAN.map(function (c) { return new THREE.Color(c); });
    var beat = { uHit: { value: 0 }, uLive: { value: 0 }, uTime: { value: 0 }, uBeat: { value: 0 } };
    var i, j;

    // Night behind it all, coloured per vertex.
    var skyGeo = new THREE.PlaneGeometry(90, 10, 8, 12), at = skyGeo.attributes.position, tint = new Float32Array(at.count * 3), c = new THREE.Color();
    var lowSky = new THREE.Color('#2b1860'), highSky = new THREE.Color('#080e22');
    for (i = 0; i < at.count; i++) c.copy(lowSky).lerp(highSky, clamp((at.getY(i) + 2) / 5)).convertLinearToSRGB().toArray(tint, i * 3);
    skyGeo.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    var sky = new THREE.Mesh(skyGeo, T.paintMaterial(THREE, { depthWrite: false }));
    sky.position.set(0, 1.5, -9);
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
    var BARS = 60, ROWS = 9, levels = new Float32Array(BARS);
    cells(BARS, ROWS, 42, 3.6, 0.04, function (x, y) { return [x, y, -5]; }, [
      'uniform float uLevel[' + BARS + '];',
      'void main(){ float lvl = uLevel[int(cell.x)] * ' + ROWS + '.0; float on = clamp(lvl - cell.y, 0.0, 1.0);',
      '  float k = cell.y / ' + (ROWS - 1) + '.0; vec3 col = k < 0.33 ? mix(uFan[0], uFan[1], k * 3.0) : k < 0.66 ? mix(uFan[1], uFan[2], (k - 0.33) * 3.0) : mix(uFan[2], uFan[3], (k - 0.66) * 3.0);',
      '  vC = mix(vec3(0.012, 0.018, 0.062), col * (0.2 + 0.2 * uHit), on);',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    ].join('\n'), { uLevel: { value: levels } });
    cells(54, 7, 42, 6.6, 0.03, function (x, y) { return [x, 0, 2 - y]; }, [
      'void main(){ float r = rnd(cell + floor(uBeat) * 3.7), pick = rnd(cell * 1.7 + floor(uBeat));',
      '  vec3 col = pick < 0.25 ? uFan[0] : pick < 0.5 ? uFan[1] : pick < 0.75 ? uFan[2] : uFan[3];',
      '  float ring = 1.0 - clamp(abs(length((cell - vec2(26.5, 1.0)) * vec2(0.8, 1.0)) - (1.0 - uHit) * 11.0) * 0.7, 0.0, 1.0);',
      '  float lit = (step(0.62, r) * (0.25 + 0.75 * uHit) + ring * 0.7) * uLive;',
      '  vC = mix(vec3(0.022, 0.03, 0.1), col, clamp(lit, 0.0, 1.0) * 0.62);',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    ].join('\n'));

    // The lit edge at the front of the stage.
    var built = new THREE.Group();
    for (i = 0; i < 72; i++) {
      var tile = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.09, 0.05), new THREE.MeshBasicMaterial({ color: S.FAN[i % 4] }));
      tile.position.set((i - 35.5) * 0.585, -0.06, 2.02);
      built.add(tile);
    }
    var edge = T.merge(THREE, built, T.paintMaterial(THREE));
    T.lightOnce(THREE, edge.children[0].geometry);
    scene.add(edge);

    // Beams of light from above: narrow, additive, faded per vertex.
    var beamGeo = new THREE.PlaneGeometry(1, 5, 1, 1);
    beamGeo.translate(0, -2.5, 0);
    var bp = beamGeo.attributes.position, fade = new Float32Array(bp.count * 2);
    for (i = 0; i < bp.count; i++) { var top = bp.getY(i) > -1; fade[i * 2] = bp.getX(i) > 0 ? 1 : -1; fade[i * 2 + 1] = top ? 1 : 0; bp.setX(i, bp.getX(i) * (top ? 0.25 : 2.1)); }
    beamGeo.setAttribute('fade', new THREE.BufferAttribute(fade, 2));
    var beams = [];
    for (i = 0; i < 7; i++) {
      var bm = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uColor: { value: fan[i % 4] }, uAlpha: { value: 0 } },
        vertexShader: 'attribute vec2 fade; varying mediump vec2 vF; void main(){ vF = fade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform mediump vec3 uColor; uniform mediump float uAlpha; varying mediump vec2 vF; void main(){ gl_FragColor = vec4(uColor, uAlpha * vF.y * (1.0 - vF.x * vF.x)); }',
      });
      var beam = new THREE.Mesh(beamGeo, bm);
      var side = i % 2 ? 1 : -1, far = Math.floor(i / 2);
      beam.position.set(side * (3.4 + far * 3.6), 4.6, -2.4);
      beam.userData.base = side * (0.1 + far * 0.1);
      if (i === 6) { beam.position.set(0, 4.7, 0.2); beam.scale.x = 0.9; bm.uniforms.uColor.value = new THREE.Color('#fff1c2'); }      // the spotlight that follows her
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
      '  vec3 p = vec3(side * (inner > 0.5 ? 5.6 : 10.4) + (seed.z - 0.5) * (0.24 + a * 0.4), 0.05 + a * (0.6 + 1.7 * uHeat), -1.8);',
      '  float glow = (1.0 - a) * min(1.0, a * 9.0) * step(0.02, uHeat);',
      '  vC = vec4(mix(vec3(1.0, 0.82, 0.35), vec3(0.95, 0.18, 0.12), a) * glow * 0.75, 1.0);',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); gl_PointSize = uPx * (30.0 - 17.0 * a) * (0.45 + 0.55 * uHeat); }',
    ].join('\n'), 'void main(){ mediump float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vC.rgb * smoothstep(0.5, 0.0, d), 1.0); }', true);
    var confetti = points(low ? 110 : 180, 9, { uAge: burst, uFan: { value: fan } }, [
      'uniform float uAge; uniform vec3 uFan[4];',
      'void main(){ float side = seed.w < 0.5 ? -1.0 : 1.0; float t = uAge;',
      '  float out1 = 1.0 - exp(-t * 2.2);',
      '  vec3 p = vec3(side * (9.0 - seed.x * 9.5 * out1) + sin(t * 3.0 + seed.y * 20.0) * 0.2, 0.3 + (2.2 + seed.y * 2.6) * out1 - t * (0.5 + seed.z * 0.5), -1.5 + seed.z * 2.6);',
      '  float pick = fract(seed.x * 7.3); vec3 col = pick < 0.25 ? uFan[0] : pick < 0.5 ? uFan[1] : pick < 0.75 ? uFan[2] : uFan[3];',
      '  vC = vec4(col * (0.75 + 0.45 * sin(t * 9.0 + seed.x * 40.0)), step(0.0, p.y) * smoothstep(6.0, 5.0, t));',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); gl_PointSize = uPx * (4.5 + 3.0 * seed.y); }',
    ].join('\n'), 'void main(){ if (vC.a < 0.02) discard; gl_FragColor = vC;\n#include <colorspace_fragment>\n}', false);
    var sparks = S.createSparkPool(THREE, scene, low ? 28 : 48, new THREE.OctahedronGeometry(0.05), { glow: true });

    // ---- The cast ----
    var actors = {}, spare = {}, star = dance ? null : singer.create(THREE, scene), starPose = {}, starCtx = { out: starPose };
    function ring(color, size) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2), T.groundMark(THREE, color));
      m.scale.setScalar(size);
      m.renderOrder = 3;
      scene.add(m);
      return m;
    }
    var starRing = ring('#facc15', 0.5);
    starRing.visible = false;
    // The small show is built in steps, while nothing of it is seen (lobby-show.js runs them one by one).
    var steps = [];
    function cast(who, n, rig) {
      var d = CAST[who];
      rig = rig || (SH.aiRobotRig && SH.aiRobotRig(THREE, d.persona)) || SH.avatarRig(THREE, '🤖', { smooth: true });
      var body = T.bake(THREE, rig, { joints: !!dance }), holder = new THREE.Group();
      holder.add(body.group);
      holder.scale.setScalar(d.size);
      scene.add(holder);
      actors[who] = { body: body, holder: holder, mark: ring((rig.meta && rig.meta.rim) || '#38bdf8', d.size * 0.36), def: d, talk: 0, blink: 1 + n * 0.7, at: new THREE.Vector3() };
      spare[who] = {};
    }
    crew.forEach(function (who, n) {
      if (!dance) { cast(who, n); return; }
      var rig = null;
      steps.push(function () { rig = SH.aiRobotRig(THREE, CAST[who].persona); }, function () { cast(who, n, rig); rig = null; });
    });
    if (dance) steps.push(
      function () { return renderer.compileAsync ? renderer.compileAsync(scene, camera) : null; },
      function () {
        // One picture with everything in it, for the textures and the shapes. Nobody sees it.
        var t = dance.drops[0].jump + 0.2;
        api.render({ loc: songLocate(dance, t), dt: 0.016, ms: 16, no: 0, talk: {} });
        lastDrop = -1; burst.value = 99; live = 0;
        renderer.clear();
      }
    );

    function apply(who, o, dt, frame) {
      var a = actors[who], b = a.body, d = a.def, onStage = o.stage;
      var near = onStage ? 1 : Math.min(1, ext / WIDE);
      // When the picture closes in on her, the robots keep their size and place in the bar.
      var x = onStage ? o.x : camX + (d.x + o.x) * near, y = onStage ? o.y : (1 - near) * (camY - 0.02) + o.y * near, z = onStage ? o.z : d.z + o.z;
      a.holder.scale.setScalar(d.size * near);
      a.holder.visible = o.show > 0.5;
      if (a.mark) { a.mark.visible = o.show > 0.5; a.mark.position.set(x, 0.02 + y - o.y * near, z); a.mark.material.uniforms.uLift.value = Math.max(0, o.y); }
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
      b.armR.rotation.set(o.swingR, 0, o.armR);
      // A robot with a line looks up and nods on its words.
      b.head.rotation.set(o.headX - 0.14 * frame.wordHit * a.talk, o.headY - o.twist * 0.5, o.headZ);
      a.blink -= dt;
      if (a.blink < -0.13) a.blink = 1.6 + Math.random() * 3.4;
      b.eyes.scale.y = a.blink < 0 ? 0.12 : 1;
      if (o.boost > 0.2 && frame.no % 2 === 0) sparks.burst(a.holder.position, 0xffa53a, 1, 2, 0.5, 14);
    }

    var wide = 1, high = 1, aspect = 10, ext = dance ? SMALL : WIDE, camY = dance ? 1.02 : 1.1, camX = 0, lastFeet = 0; // sizes are read once: asking in every frame makes the page lay itself out again
    function fit() {
      wide = el.clientWidth || 1280; high = el.clientHeight || 130; aspect = wide / high;
      // The bar is small, so it can be drawn at twice its size, which keeps her edges clean.
      renderer.setPixelRatio(Math.min(2, Math.max(1.5, Math.sqrt(1.6e6 / (wide * high)))));
      renderer.setSize(wide, high);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      px.value = renderer.domElement.height / 130;
    }
    // The small show: the line starts right of the logo. frame.logo: where that ends, 0..1 across the bar.
    var aside = {}, asideCtx = {};
    function danceFrame(frame, dt) {
      var far = ext / 2 / Math.tan(LENS * Math.PI / 360), across = ext * aspect, first = ((frame.logo || 0) - 0.5) * across + 1.15;
      camera.position.set(0, camY + far * 0.07, far);
      camera.lookAt(0, camY, 0);
      for (var n = 0; n < crew.length; n++) {
        asideCtx.reduced = frame.reduced; asideCtx.out = aside;
        var o = SH.robotDance.pose(dance, frame.loc, crew[n], asideCtx), x = first + o.x;
        // Far out to the side: turned to the camera, and not pushed outwards by coming closer.
        o.turn += Math.atan2(-x, far);
        o.x = x * (far - o.z) / far;
        if (actors[crew[n]]) bend(actors[crew[n]], o, dt);
      }
    }
    /** A robot with knees, feet and elbows (robot-dance.js has the angles). Its height follows from its legs. */
    function bend(a, o, dt) {
      var b = a.body, size = a.def.size, low = 0, reach = [0, 0];
      ['L', 'R'].forEach(function (L, n) {
        var h = o['h' + L], k = o['k' + L], w = o['w' + L];
        reach[n] = -b['knee' + L].position.y * Math.cos(h) * Math.cos(w) - b['foot' + L].position.y * (Math.cos(w) * Math.cos(h) * Math.cos(k) + Math.sin(h) * Math.sin(k));
        low = Math.max(low, reach[n]);
      });
      ['L', 'R'].forEach(function (L, n) {
        var side = n ? 1 : -1, h = o['h' + L], k = o['k' + L], flat = 1 - clamp((low - reach[n]) / 0.1);
        b['leg' + L].rotation.set(-h, 0, side * o['w' + L]);
        b['knee' + L].rotation.x = k;
        // Flat on the floor, toes down in the air.
        b['foot' + L].rotation.set((h - k) * flat + 0.45 * (1 - flat), 0, -side * o['w' + L] * flat);
        b['arm' + L].rotation.set(-o['s' + L], 0, side * o['a' + L]);
        b['elbow' + L].rotation.set(-o['e' + L], 0, side * o['f' + L]);
      });
      var hang = -b.kneeL.position.y - b.footL.position.y;
      a.holder.position.set(o.x, o.y + (low - hang) * size, o.z);
      a.holder.rotation.set(0, o.turn, 0);
      a.holder.visible = a.mark.visible = o.show > 0;
      a.holder.scale.setScalar(size * Math.max(0.01, o.show));
      b.torso.rotation.set(o.tip, o.twist, -o.lean);
      b.head.rotation.set(o.headX, o.headY - o.twist * 0.5, o.headZ);
      a.mark.position.set(o.x, 0.02, o.z);
      a.mark.material.uniforms.uLift.value = Math.max(0, o.y);
      a.blink -= dt;
      if (a.blink < -0.13) a.blink = 1.6 + Math.random() * 3.4;
      b.eyes.scale.y = a.blink < 0 ? 0.12 : 1;
    }
    // Close on her in the quiet parts, wide when she needs the room to jump.
    function film(loc, dt, crashing, o) {
      var close = !crashing && loc.stage === 'dance' && !loc.riser && (loc.kind === 'b' || (loc.kind === 'g' && loc.bar % 4 > 1));
      var wantExt = close ? 1.42 : loc.stage === 'fall' ? 3 : WIDE, wantY = close ? 1.33 : 1.1 + 0.62 * Math.max(0, o.y || 0);
      var k = 1 - Math.exp(-dt * 6);
      ext += (wantExt - ext) * k;
      camY += (wantY - camY) * (1 - Math.exp(-dt * (close ? 6 : 16)));
      camX += ((close ? star.at.x * 0.85 : 0) - camX) * k;
      var far = ext / 2 / Math.tan(LENS * Math.PI / 360), side = (0.5 - MIDDLE) * ext * aspect;
      camera.position.set(camX + side, camY + far * 0.07, far);
      camera.lookAt(camX + side, camY, 0);
    }
    fit();
    window.addEventListener('resize', fit);
    var sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;    // the bar opens up as the show starts
    if (sizes) sizes.observe(el);
    var probe = new THREE.Vector3(), tables = {}, live = 0, lastDrop = -1;

    var api = {
      steps: steps, renderer: renderer, scene: scene, camera: camera, actors: actors, star: star,
      /**
       * frame: { loc, dt, ms, no, reduced, talk: { who: true }, mouth 0..1, wordHit 0..1, crashAt: u or null }
       */
      render: function (frame) {
        var loc = frame.loc, dt = frame.dt, p = loc.phase, hit = Math.pow(1 - p, 2.4) * (0.45 + 0.55 * (loc.kick == null ? 1 : loc.kick));
        if (frame.reduced) hit = 0.35;
        var target = loc.stage === 'intro' ? 0.22 + 0.4 * clamp(loc.t / 20) : loc.stage === 'fall' ? 0.15 : loc.kind === 'd' ? 1 : loc.kind === 'g' ? 0.72 : 0.5;
        if (dance) target = loc.kind === 'd' ? 0.9 : 0.3;
        live += (target - live) * Math.min(1, dt * (target > live ? 12 : 3));
        beat.uHit.value = hit; beat.uLive.value = live; beat.uTime.value = loc.t % 1000; beat.uBeat.value = Math.max(0, loc.i);
        for (var n = 0; n < BARS; n++) {
          var mid = 1 - Math.abs(n - (BARS - 1) / 2) / BARS;
          var want = live * (0.12 + (0.3 + 0.7 * hash(Math.max(0, loc.i), Math.min(n, BARS - 1 - n))) * (0.3 + 0.7 * hit) * (0.45 + 0.55 * loc.energy) * mid * 1.35);
          levels[n] += (want - levels[n]) * Math.min(1, dt * (want > levels[n] ? 26 : 7));
        }
        var landed = loc.stage === 'dance' || loc.stage === 'outro';
        for (n = 0; n < 6; n++) {
          beams[n].rotation.z = beams[n].userData.base + (frame.reduced ? 0 : 0.26 * Math.sin(loc.t * 0.9 + n * 1.3) + 0.05 * hit * (n % 2 ? 1 : -1));
          beams[n].material.uniforms.uAlpha.value = (0.05 + 0.3 * live * (0.45 + 0.55 * hit));
        }
        if (dance) {
          beams[6].material.uniforms.uAlpha.value = 0;
          fire.visible = false;
          confetti.position.z = -3.4;       // behind them: it starts right where they jump
          var drop = SH.robotDance.dropAt(dance, loc.t);
          if (drop && !frame.reduced && loc.t >= drop.jump && lastDrop !== drop.drop.beat) { lastDrop = drop.drop.beat; burst.value = loc.t - drop.jump; }
          burst.value += dt;
          confetti.visible = burst.value < 6;
          danceFrame(frame, dt);
          sparks.update(dt);
          renderer.render(scene, camera);
          return;
        }
        var u = frame.crashAt;
        starCtx.reduced = frame.reduced; starCtx.sings = frame.mouth > 0;
        var her = singer.pose(loc, starCtx);
        star.apply(her, dt, frame);
        star.flash(loc.sinceDrop > 0 && loc.sinceDrop < 0.3 ? 0.7 * (1 - loc.sinceDrop / 0.3) : 0);
        starRing.visible = her.show > 0.5;
        starRing.position.set(her.x, 0.02, her.z);
        starRing.material.uniforms.uLift.value = Math.max(0, her.y);
        beams[6].position.x = her.x * 0.6 + 0.9;
        beams[6].rotation.z = Math.atan2(her.x - beams[6].position.x, 4.2);
        beams[6].material.uniforms.uAlpha.value = her.show > 0.5 ? 0.3 + 0.16 * hit : 0;
        // Sparks from her boots when she comes down from a jump.
        if (lastFeet > 0.12 && her.y <= 0.12 && !frame.reduced) { probe.set(her.x, 0.08, her.z); sparks.burst(probe, 0xfacc15, 3, 2.6, 1.6, 9); sparks.burst(probe, 0xff3d9a, 3, 2.6, 1.6, 9); }
        lastFeet = her.y;
        film(loc, dt, u != null, her);

        var hot = landed && loc.ignited && loc.kind === 'd' && !frame.reduced ? 0.35 + 0.65 * hit : 0;
        heat.value += (hot - heat.value) * Math.min(1, dt * (hot > heat.value ? 14 : 4));
        fire.visible = heat.value > 0.02;
        // Confetti on her landing and whenever a drop follows a quieter part.
        if (landed && !frame.reduced && loc.i !== lastDrop && (loc.sectionStart || loc.sinceDrop < loc.beatLen)) { lastDrop = loc.i; burst.value = 0; }
        burst.value += dt;
        confetti.visible = burst.value < 6;

        for (n = 0; n < CREW.length; n++) {
          var who = CREW[n], a = actors[who], talks = !!(frame.talk && (frame.talk[who] || frame.talk.all));
          a.talk += ((talks ? 1 : 0) - a.talk) * Math.min(1, dt * 6);
          var o = u != null && !frame.reduced ? crash(u, who, spare[who]) : null;
          if (o) o.stage = true;
          else { tables.talk = a.talk; tables.reduced = frame.reduced; tables.out = spare[who]; o = pose(loc, who, tables); o.stage = false; }
          apply(who, o, dt, frame);
        }
        sparks.update(dt);
        renderer.render(scene, camera);
      },
      /** Where a performer's head is in the bar, in CSS px: { x, y, r (its radius), m (px per metre) }. */
      headOf: function (who, out) {
        var a = actors[who];
        if (!a && who !== 'singer') return null;
        probe.setFromMatrixPosition((a ? a.body.head : star.parts.head).matrixWorld);
        out.m = high / ext;
        out.r = (a ? 0.3 * a.holder.scale.x : 0.25) * out.m;
        probe.project(camera);
        out.x = (probe.x * 0.5 + 0.5) * wide;
        out.y = (0.5 - probe.y * 0.5) * high;
        return out;
      },
      /** A picture of a robot on its own, standing, on a see-through ground: canvas is 2.1 metres of it high. */
      portrait: function (who, canvas) {
        var a = actors[who], w = canvas.width, h = canvas.height, hidden = [], px8 = new Uint8Array(w * h * 4);
        apply(who, Object.assign(blank(), { stage: true, armL: 0.35, armR: 0.35 }), 0, { no: 1, wordHit: 0 });
        scene.children.forEach(function (o) { if (o !== a.holder && !o.isLight && o.visible) { o.visible = false; hidden.push(o); } });
        a.holder.scale.setScalar(1);
        var eye = new THREE.OrthographicCamera(-1.05 * w / h, 1.05 * w / h, 1.95, -0.15, 0.1, 30);
        eye.position.set(0, 0, 10);
        var target = new THREE.WebGLRenderTarget(w, h, { samples: 4 });
        renderer.setClearColor('#000000', 0);
        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(scene, eye);
        renderer.readRenderTargetPixels(target, 0, 0, w, h, px8);
        renderer.setRenderTarget(null);
        renderer.setClearColor('#080e22', 1);
        target.dispose();
        hidden.forEach(function (o) { o.visible = true; });
        var ctx = canvas.getContext('2d'), img = ctx.createImageData(w, h);
        for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
          var from = ((h - 1 - y) * w + x) * 4, to = (y * w + x) * 4, alpha = px8[from + 3];
          // Out of the renderer in linear light, and mixed with nothing at the edges.
          for (var c = 0; c < 3; c++) img.data[to + c] = alpha ? 255 * Math.pow(Math.min(1, px8[from + c] / alpha), 1 / 2.2) : 0;
          img.data[to + 3] = alpha;
        }
        ctx.putImageData(img, 0, 0);
      },
      pixels: function () { return renderer.domElement.width * renderer.domElement.height; },
      dispose: function () {
        window.removeEventListener('resize', fit);
        if (sizes) sizes.disconnect();
        S.dispose({ renderer: renderer, scene: scene, camera: camera });
        el.textContent = '';
      },
    };
    return api;
  }

  var api = { pose: pose, crash: crash, cardBack: cardBack, cardHit: cardHit, stepOf: stepOf, create: create, CAST: CAST, CREW: CREW, CRASH: CRASH, STEPS: STEPS.length };
  if (typeof SH !== 'undefined') SH.lobbyStage = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
