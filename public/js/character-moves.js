// How the characters (character-3d.js) move: weight, steps with knees, arms with elbows, a face, and ears and tails
// that follow a moment later. A species changes it with a few numbers in its file (`moves` in about()).
//
//   SH.characterMoves.animate(c, pose)    turns the bones and the face; c.animate(pose) calls it and then c.update()
//     dt            seconds
//     side, ahead   speed along the figure's own x and z, about -1..1      rate   speed of the steps, 1 is normal
//     mood          'ready' | 'win' | 'lose' | ''                          twist  turn of the upper body (a swing)
//     lookX, lookY  the head: down (+) and to its left (+), radians        air    0..1 in a jump: how high, 1 is the top
//   and new, all optional:
//     speed         metres per second over the ground, in the direction of side and ahead: the feet stand still then
//     world: true   instead of side, ahead and speed: measured from how the game moves and turns c.group (or what it is in)
//     land          0..1 on the frame it lands: knees give, ears and tail go on. Without it: by itself when air ends
//     duck          0..1 bent low, for something overhead (no game uses it yet)      crouch   metres lower, adds to the rest
//     bump          0..1 on the frame something hits it, with bumpX and bumpZ, the way it is thrown (else backwards):
//                   it reels, waves its arms and takes a step to stay up
//     watch         a Vector3 in the world (the ball): eyes first, then the head
//     gaze          { x, y } -1..1: where the eyes go; without watch and gaze they wander
//     variant       0, 1, 2: which joy (jump, fists, dance) or sorrow (slump, hands to the face, kicks the ground).
//                   Without it they take turns, in the species' order (moves.glad, moves.sad)
//     free          ['armR', ...] limbs the game places itself (reach, hold): left alone here
//   c.group is never touched: where a figure stands and which way it looks is the game's business.
//
// Feet: each has a place on the ground. While it stands, that place moves with the ground under the figure and nothing
// else moves it; then the foot swings to where the body will be. So it does not slide in a start, a stop or a turn.
(function () {
  'use strict';

  // One species' own way. All optional.
  var USUAL = {
    stride: 0.30,     // length of half a running step, metres
    lift: 0.15,       // how high a foot comes
    tempo: 1,         // quickness of the steps
    bounce: 0.05,     // hips up and down
    sway: 0.06,       // hips from side to side, and leaning with it: a waddle has 0.2
    lean: 0.24,       // forward when running
    yaw: 0.20,        // hips and chest turning against each other
    turn: 0.85,       // how far the hips turn into a run to the side, radians; 0: side steps only (a crab)
    arms: 0.85,       // how far arms swing
    elbow: 1.35,      // bent arms when running
    hang: 0.30,       // how far arms at rest come in from where they were sculpted, radians
    hop: 0,           // 1: both feet at once; 0.35: one a little after the other, like a frog
    flap: 0,          // 1: arms are wings: they beat instead of swinging
    crouch: 0.004,    // knees at rest
    squat: 0.52,      // how far the hips go down when it ducks, share of the leg
    soft: 1,          // how much ears, tail and other soft things go on
    wag: 0.25,        // the tail at rest
    head: 1,          // how much the head joins in
    jump: 0.36,       // how high it jumps for joy
    idle: 1,          // how lively it stands
    toe: 1,           // how much the foot rolls from heel to toe
    ball: 0.09,       // how far before the ankle the foot rolls, metres
    cheer: 1.5,       // how high the arms go for joy, radians outwards from where they were sculpted
    glad: [0, 1, 2],  // its joys, the first one first: 0 jumps, 1 fists, 2 dances
    sad: [0, 1, 2],   // its sorrows: 0 hangs its head, 1 hides its face, 2 kicks the ground
    wing: 'y',        // bones called wing*: 'y' open and close like a butterfly's, 'z' beat like a bird's
    wings: 1,         // how far they beat
    hide: 0,          // how much higher the hands go when it hides its face, metres
    sleepy: 0,        // how heavy the eyelids are when nothing happens, 0..1
  };

  // What goes for one species without being said in its file
  var HABITS = { crab: { turn: 0 } };

  var sin = Math.sin, cos = Math.cos, exp = Math.exp, abs = Math.abs, sqrt = Math.sqrt, PI = Math.PI, TAU = PI * 2;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mix(a, b, k) { return a + (b - a) * k; }
  function step(v, a, b) { var k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); }
  /** Which share of the way to its goal a value goes in dt. */
  function toward(dt, rate) { return 1 - exp(-dt * rate); }

  /** A value on a spring ([value, speed]): it goes past and comes back. */
  function go(x, target, dt, stiff, damp) {
    for (var t = dt; t > 1e-6; t -= 0.012) {
      var h = t < 0.012 ? t : 0.012;
      x[1] += ((target - x[0]) * stiff - x[1] * damp) * h;
      x[0] += x[1] * h;
    }
    return x[0];
  }
  /** The same by name, for OWN. */
  function spring(s, name, target, dt, stiff, damp) { return go(s.springs[name] || (s.springs[name] = [target, 0]), target, dt, stiff, damp); }

  // Bones that move by themselves when the species has them: how stiff, how quickly at rest, how much they give way.
  // tail1, tail2, tail3 are a chain, each with the one before as its parent; L and R are mirrored.
  var SOFT = {
    ear: [210, 11, 1], tail: [150, 10, 1], fin: [160, 10, 0.6], antenna: [120, 6, 1.3], feeler: [120, 6, 1.3], stalk: [190, 8, 0.7], crest: [150, 8, 1],
    plume: [130, 7, 1.1], tuft: [150, 8, 1], mane: [120, 9, 0.6], hair: [130, 8, 0.9], hat: [170, 11, 0.5], cape: [70, 7, 1.2], trunk: [90, 7, 1], beard: [140, 9, 0.8], belly: [150, 9, 1], cheek: [230, 11, 1],
  };

  // What only one species does, with the bones only it has: OWN.octopus(c, state, pose, dt)
  var OWN = {
    // Four arms hang around it like a skirt: each a chain of three, a wave runs down them
    octopus: function (c, s, pose, dt) {
      var t = s.clock, list = s.own;
      if (!list) {
        list = s.own = [];
        for (var a = 1; a <= 2; a++) for (var q = 0; q < 2; q++) for (var n = 1; n <= 3; n++) list.push({ bone: c.bones['arm' + a + (q ? 'R' : 'L') + n], i: a, q: q, j: n, x: [0, 0] });
      }
      for (var m = 0; m < list.length; m++) {
        var o = list[m], i = o.i, j = o.j;
        var up = sin(t * 2.1 - j * 0.9 + i * 1.7 + o.q * 2.6) * (0.10 + 0.05 * j) * (1 - s.lose * 0.7) + sin(s.phase * 2 - j * 0.8 + i * 2 + o.q) * 0.16 * s.run;
        up += s.win * (i === 1 ? 0.12 : 0.34) + s.win * 0.2 * sin(t * 9 - j + i + o.q * 2) + s.air * (i === 1 ? 0.2 : 0.42) - s.vy * 0.05 * j - s.run * 0.05 + s.daze * 0.3 * sin(t * 14 + j + i * 2);
        var was = go(o.x, up, dt, 130 - j * 22, 11);
        o.bone.rotation.set((i === 1 ? -1 : 1) * was * 0.4, 0, (o.q ? 1 : -1) * was * 0.95);
      }
    },
  };

  // The crab: four small legs at its sides, two on each. They walk with the others and keep to the ground when it bobs.
  OWN.crab = function (c, s, pose, dt) {
    var list = s.own, t = s.clock;
    if (!list) {
      list = s.own = [];
      for (var a = 1; a <= 2; a++) for (var q = 0; q < 2; q++) {
        var name = 'side' + a + (q ? 'R' : 'L');
        if (c.bones[name + 1]) list.push({ upper: c.bones[name + 1], lower: c.bones[name + 2], k: q ? 1 : -1, at: a * 0.5 + q * 0.25, a: a, x: [0, 0] });
      }
    }
    for (var i = 0; i < list.length; i++) {
      var o = list[i], ph = s.phase * 1.0 + o.at * TAU, high = Math.max(0, sin(ph)) * s.run, go1 = cos(ph) * s.run, drum = s.run < 0.1 && s.win < 0.1 ? Math.max(0, sin(t * 7 - i * 1.3)) * step(sin(t * 0.7), 0.8, 0.95) * 0.22 : 0;
      var up = high * 0.42 + drum - s.hipsY * 2.4 + s.air * 0.45 + s.win * (0.22 + 0.22 * sin(t * 11 + i * 1.7)) + s.daze * 0.3 * sin(t * 17 + i * 2);
      up = go(o.x, clamp(up, -0.5, 0.9), dt, 420, 30);
      o.upper.rotation.set(0, o.k * go1 * 0.34 * clamp(s.ahead, -1, 1), o.k * up + go1 * 0.22 * s.side);
      o.lower.rotation.set(0, 0, o.k * (-up * 0.55 - high * 0.35) - go1 * 0.30 * s.side - o.k * s.lose * 0.1);
    }
    // Its claws snap: twice now and then, and all the time for joy
    for (i = 0; i < 2; i++) {
      var snap = s.win > 0.3 ? sin(t * 13 + i * 2) : sin(t * 0.9 + i * 1.8) > 0.95 ? sin(t * 16) : 0;
      if (snap > 0 && !(pose.free && pose.free.indexOf(s.arms[i].name) >= 0)) c.fist(i, Math.max(s.arms[i].fist, snap));
    }
  };

  // --- The sculpted robots (public/characters/nova-7.bin and so on, sculpted in scripts/characters/robots): what only
  // they have. Their face is made of lamps on glass, one bone each: eyeL, eyeR (open eyes), glad (happy arcs), and the
  // mouths smile, frown and oh. A lamp that is off is folded to nothing. The mood of the game picks them:
  // win: glad, lose: sad, a jump or a hit (c.flash, pose.bump): surprised, ready: narrow eyes. pose.face ('glad', 'sad', 'oh') decides over it.
  // antenna: ant1, ant2 swing after; lid: how far a robot with real eyes keeps them shut (Prof. Byte).
  function robot(own) {
    return function (c, s, pose, dt) {
      var b = c.bones, t = s.clock;
      var hit = c.material.uniforms.uFlash.value > 0.15, want = pose.face || (hit || s.air > 0.45 || s.daze > 0.2 ? 'oh' : s.win > 0.45 ? 'glad' : s.lose > 0.4 ? 'sad' : '');
      var glad = want === 'glad', sad = want === 'sad', oh = want === 'oh';
      if (b.eyeL) {
        var shut = s.blinkIn < 0 && !glad ? sin(Math.min(1, -s.blinkIn / 0.18) * PI) : 0;
        var open = spring(s, 'fEye', glad ? 0 : 1, dt, 900, 38), tall = spring(s, 'fTall', oh ? 1.28 : sad ? 0.80 : 1 - 0.36 * s.ready, dt, 420, 24), slant = spring(s, 'fSlant', sad ? 0.30 : -0.16 * s.ready, dt, 300, 26);
        open = Math.max(0, open);
        for (var i = 0; i < 2; i++) {
          var k = i ? 1 : -1, eye = b[i ? 'eyeR' : 'eyeL'], home = eye.userData.home || (eye.userData.home = eye.position.clone());
          eye.scale.set(open * (1 + 0.12 * shut) * (oh ? 1.08 : 1), Math.max(0.001, open * tall * (1 - 0.90 * shut)), open);
          eye.rotation.z = -slant * k;
          eye.position.set(home.x + s.gx * 0.013 * (own.gaze || 1), home.y + s.gy * 0.011 * (own.gaze || 1) - (sad ? 0.006 : 0), home.z);
        }
        lamp(s, b.glad, 'glad', glad, dt, 1 + 0.06 * sin(t * 11));
      }
      if (b.smile) {
        // A mouth that never stands quite still: it hums along, and grows when it is glad.
        lamp(s, b.smile, 'smile', !sad && !oh, dt, 1);
        b.smile.scale.x *= 1 + 0.18 * s.win; b.smile.scale.y *= (1 + 0.10 * sin(t * 3.1) + s.win * (0.45 + 0.25 * sin(t * 13))) * (1 - 0.35 * s.ready);
        lamp(s, b.frown, 'frown', sad, dt, 1); lamp(s, b.oh, 'oh', oh, dt, 1);
      }
      if (b.ant1) {
        var x = spring(s, 'antX', s.vy * 0.12 - s.run * s.ahead * 0.22 - s.lose * -0.35, dt, 160, 7), z = spring(s, 'antZ', s.side * s.run * 0.25 + sin(t * 1.3) * 0.03 + s.win * sin(t * 11) * 0.16 - s.headY * 0.1, dt, 160, 7);
        b.ant1.rotation.set(x, 0, z); b.ant2.rotation.set(x * 1.4, 0, z * 1.4);
      }
      if (own.more) own.more(c, s, pose, dt);
    };
  }
  /** Lights or folds one lamp, with a little too much on the way up. */
  function lamp(s, bone, name, on, dt, size) {
    var k = Math.max(0, spring(s, 'f' + name, on ? 1 : 0, dt, 700, 32));
    bone.scale.setScalar(on || k > 0.06 ? k * size : 0);
  }

  var robotMoves = {
    nova: robot({}),
    glitch: robot({ more: function (c, s) {
      // A hiccup now and then: the head jumps a finger's width to the side and back.
      var beat = (s.clock * 0.31) % 1, jerk = beat < 0.035 ? (Math.floor(beat * 170) % 2 ? 1 : -1) : 0;
      c.bones.head.rotation.z += jerk * 0.07; c.bones.eyeL.scale.x *= 1 + jerk * 0.4; c.bones.smile.scale.x *= 1 - jerk * 0.3;
    } }),
    byte: robot({ more: function (c, s, pose, dt) {
      var b = c.bones, sad = s.lose > 0.4, calm = 1 - Math.max(s.win, s.air, s.ready), U = c.material.uniforms.uLid.value;
      if (U.x > 0.3) U.x += (0.34 - U.x) * calm * (1 - s.lose) * 0.8;             // a professor's heavy lids
      b.brain.scale.setScalar(1 + 0.018 * sin(s.clock * 2.6) + 0.03 * s.win * sin(s.clock * 14));
      b.brain.rotation.set(spring(s, 'brX', s.vy * 0.05 - s.run * s.ahead * 0.08, dt, 190, 7), 0, spring(s, 'brZ', s.side * s.run * 0.12 + s.twist * 0.1, dt, 190, 7));
      var up = spring(s, 'mous', s.win * 0.30 - (sad ? 0.42 : 0) + s.ready * -0.10 + s.run * 0.10 * sin(s.phase * 2) + sin(s.clock * 1.9) * 0.03 * calm, dt, 240, 11);
      b.whiskerL.rotation.z = -up; b.whiskerR.rotation.z = up;
    } }),
    turbo: robot({ more: function (c, s, pose, dt) {
      // The head is half the hull: it nods less, or the seam would gape
      var h = c.bones.head.rotation, n = c.bones.neck.rotation;
      h.x *= h.x < 0 ? 0.3 : 0.6; n.x *= n.x < 0 ? 0.3 : 0.6;
      // Fire under the hull, only while it is in the air
      var up = Math.max(s.air, s.win > 0.4 && s.vy > 0.2 ? 1 : 0), k = Math.max(0, spring(s, 'fire', up, dt, 500, 30)), f = c.bones.flame;
      f.scale.set(k * (0.92 + 0.08 * sin(s.clock * 61)), k * (0.86 + 0.20 * sin(s.clock * 47)), k * (0.92 + 0.08 * sin(s.clock * 53)));
      if (k < 0.03) f.scale.setScalar(0);
    } }),
    echo: robot({ more: function (c, s, pose, dt) {
      var b = c.bones, open = spring(s, 'wing', s.win * 0.55 + s.air * 0.6 - s.lose * 0.55 - s.run * 0.25 + s.vy * -0.10 + sin(s.clock * 1.1) * 0.05, dt, 130, 9);
      b.wingL.rotation.set(0, s.run * 0.35, -open); b.wingR.rotation.set(0, -s.run * 0.35, open);
      b.dish.rotation.set(-0.10 * s.win, s.clock * 0.5 % (2 * PI) * (1 - s.lose) , 0);
    } }),
  };
  OWN['nova-7'] = OWN['nova-7-knit'] = robotMoves.nova; OWN.glitch = robotMoves.glitch; OWN['prof-byte'] = robotMoves.byte; OWN.turbo = OWN['turbo-blue'] = robotMoves.turbo; OWN.echo = robotMoves.echo;

  function begin(c) {
    var n = Object.assign({}, USUAL, HABITS[c.id], c.moves), b = c.bones, r = c.rest, P = b.hips.position.constructor, Q = b.hips.quaternion.constructor;
    var side = function (S, i) { return { i: i, k: i ? 1 : -1, S: S }; };
    var legs = ['L', 'R'].map(function (S, i) {
      var a = r['foot' + S];
      return Object.assign(side(S, i), { name: 'leg' + S, rest: a, hip: r['leg' + S], x: a.x, z: a.z, yaw: 0, up: false, w: 1, fx: 0, fz: 0, fyaw: 0, pitch: 0, turn: new Q() });
    });
    var arms = ['L', 'R'].map(function (S, i) {
      var g = c.grip, axis = g ? new P(g.thumb[0] * (i ? 1 : -1), g.thumb[1], g.thumb[2]) : null, e = (c.eyes || []).filter(function (x) { return (x.at[0] > 0) === !!i; })[0];
      return Object.assign(side(S, i), {
        name: 'arm' + S, arm: b['arm' + S], elbow: b['elbow' + S], hand: b['hand' + S], shoulder: b['shoulder' + S], fingers: b['fingers' + S], axis: axis, fist: 0,
        face: e ? new P(e.at[0] * 1.1 - r.head.x, e.at[1] - 0.10 + n.hide - r.head.y, e.at[2] + e.size[2] + 0.035 - r.head.z) : null, out: [-n.hang, 0], loose: [0, 0], q1: new Q(), q2: new Q(), q3: new Q(),
      });
    });
    var soft = [], wings = [];
    Object.keys(b).forEach(function (name) {
      var m = /^([a-z]+?)([LR]?)(\d*)$/.exec(name);
      if (!m) return;
      var k = m[2] === 'L' ? -1 : m[2] === 'R' ? 1 : 0, chain = 0, up = c.from[name], kind = m[1], down = false;
      while (up && up.indexOf(kind) === 0) { chain++; up = c.from[up]; }
      if (kind === 'tail' && up === 'head') kind = 'hair';                                  // a pony-tail
      if (kind === 'hair' || kind === 'mane' || kind === 'cape' || kind === 'beard' || kind === 'trunk' || kind === 'fin') down = true;
      if (kind === 'wing') wings.push({ bone: b[name], k: k, chain: chain, x: [0, 0] });
      else if (SOFT[kind]) soft.push({ bone: b[name], kind: kind, k: k, sign: down ? 1 : -1, chain: chain, how: SOFT[kind], x: [0, 0], z: [0, 0], y: b[name].position.y, twitch: 0 });
    });
    return c.life = {
      n: n, phase: Math.random() * TAU, clock: Math.random() * 9, run: 0, ready: 0, win: 0, lose: 0, blinkIn: 1 + Math.random() * 2,
      gx: 0, gy: 0, tx: 0, ty: 0, next: 0, land: 0, landV: 0, twist: 0, side: 0, ahead: 0, air: 0, airWas: 0, rise: 0, peak: 0, hipsY: 0, vy: 0, lastY: 0, dropY: 0, tall: 0,
      fastX: 0, fastZ: 0, slowX: 0, slowZ: 0, hipYaw: 0, bumpX: [0, 0], bumpZ: [0, 0], daze: 0, duck: 0, gait: 1,
      joy: 0, joyIn: 0, joyAt: 0, glad: [1, 0, 0], sad: [1, 0, 0], spins: false, beatWas: 0, moodWas: '', fidget: 0, fidgetIn: 3 + Math.random() * 5, fidgetKind: 0,
      headX: 0, headY: 0, nod: [0, 0], tilt: [0, 0], jaw: [0, 0], point: new P(), pole: new P(), eye: new P(), matrix: c.where('head', new c.group.matrix.constructor()), springs: {}, opts: { pole: null, turn: null, stretch: 1.06 },
      legs: legs, arms: arms, soft: soft, wings: wings, moveX: 0, moveZ: 0, turned: 0, seen: false, wasX: 0, wasZ: 0, wasYaw: 0,
    };
  }

  /** How the game has moved the figure since the last frame, in the figure's own directions. */
  function measure(c, s, dt) {
    c.group.updateWorldMatrix(true, false);
    var e = c.group.matrixWorld.elements, yaw = Math.atan2(e[8], e[10]), x = e[12], z = e[14], dx = x - s.wasX, dz = z - s.wasZ, size = Math.hypot(e[8], e[10]) || 1;
    var dyaw = yaw - s.wasYaw;
    if (dyaw > PI) dyaw -= TAU; else if (dyaw < -PI) dyaw += TAU;
    s.wasX = x; s.wasZ = z; s.wasYaw = yaw;
    if (!s.seen || dt <= 0 || dx * dx + dz * dz > 1.2) { s.seen = true; s.moveX = s.moveZ = s.turned = 0; return; }          // put somewhere else, not walked there
    var C = cos(yaw), S = sin(yaw);
    s.moveX = (dx * C - dz * S) / dt / size; s.moveZ = (dx * S + dz * C) / dt / size; s.turned = dyaw;
  }

  /** Today's figure does not measure how it is moved: here it is told. */
  function animateOld(c, pose) {
    if (!pose.world) return SH.toon.animate(c.old, pose);
    var o = c.life || (c.life = { seen: false, moveX: 0, moveZ: 0, turned: 0, wasX: 0, wasZ: 0, wasYaw: 0, pose: {} }), p = Object.assign(o.pose, pose);
    measure(c, o, pose.dt || 0);
    var k = 1 / Math.max(2.9, Math.hypot(o.moveX, o.moveZ));
    p.side = o.moveX * k; p.ahead = o.moveZ * k;
    return SH.toon.animate(c.old, p);
  }

  function animate(c, pose) {
    if (c.fallback) return animateOld(c, pose);
    var s = c.life || begin(c), n = s.n, b = c.bones, r = c.rest, dt = clamp(pose.dt || 0, 0, 0.1), mood = pose.mood || '', free = pose.free, i, f, k;
    var ease = toward(dt, 12), slow = toward(dt, 6);
    s.clock += dt;
    var t = s.clock, side = pose.side || 0, ahead = pose.ahead || 0, amount = Math.min(1, Math.hypot(side, ahead)), top = 12 * n.stride * n.tempo, vx, vz, turned = 0;
    if (pose.world) {
      measure(c, s, dt);
      vx = s.moveX; vz = s.moveZ; turned = s.turned;
      amount = Math.min(1, Math.hypot(vx, vz) / (top * 0.8));
      k = amount / (Math.hypot(vx, vz) || 1); side = vx * k; ahead = vz * k;
    } else {
      k = pose.speed === undefined ? top * (pose.rate || 1) : pose.speed / (amount || 1);
      vx = side * k; vz = ahead * k;
      if (pose.speed !== undefined && amount) { k = Math.min(1, pose.speed / (top * 0.8)) / amount; side *= k; ahead *= k; amount *= k; }
    }
    var v = Math.hypot(vx, vz), moving = v > 0.10;
    s.run += (amount - s.run) * ease;
    s.side += (side - s.side) * ease; s.ahead += (ahead - s.ahead) * ease;
    s.ready += ((mood === 'ready' ? 1 : 0) - s.ready) * slow;
    s.win += ((mood === 'win' ? 1 : 0) - s.win) * toward(dt, 9);
    s.lose += ((mood === 'lose' ? 1 : 0) - s.lose) * toward(dt, 4.5);
    s.twist += ((pose.twist || 0) - s.twist) * toward(dt, 26);
    s.duck += ((pose.duck || 0) - s.duck) * toward(dt, 18);
    // Start and stop: the body leans into a change of speed, and out of it again
    s.fastX += (vx - s.fastX) * toward(dt, 14); s.fastZ += (vz - s.fastZ) * toward(dt, 14);
    s.slowX += (vx - s.slowX) * toward(dt, 4.5); s.slowZ += (vz - s.slowZ) * toward(dt, 4.5);
    var pushX = clamp((s.fastX - s.slowX) * 0.17, -0.42, 0.42), pushZ = clamp((s.fastZ - s.slowZ) * 0.17, -0.42, 0.42);

    // A jump: on the way up long, at the top gathered, on the way down the feet look for the ground
    var airNow = clamp(pose.air || 0, 0, 1);
    s.air += (airNow - s.air) * toward(dt, 20);
    if (dt > 0) s.rise += (clamp((airNow - s.airWas) / dt * 0.25, -1, 1) - s.rise) * toward(dt, 14);
    s.peak = airNow > 0 ? Math.max(s.peak, airNow) : 0;
    if (pose.land) s.landV = Math.max(s.landV, pose.land * 2.4); else if (s.airWas > 0 && airNow === 0) s.landV = Math.max(s.landV, 2.0 * Math.min(1, s.airWas * 2 + 0.35));
    s.airWas = airNow;
    s.landV += (-s.land * 260 - s.landV * 22) * dt; s.land = clamp(s.land + s.landV * dt * 4, -0.1, 0.4);
    var air = s.air, falling = air * clamp(-s.rise * 1.6, 0, 1), rising = air * clamp(s.rise * 1.6, 0, 1);

    // Something hits it
    if (pose.bump) {
      var thrownX = pose.bumpX || 0, thrownZ = pose.bumpZ === undefined ? (thrownX ? 0 : -1) : pose.bumpZ;
      s.bumpX[1] = clamp(s.bumpX[1] + thrownX * pose.bump * 6.5, -6.5, 6.5); s.bumpZ[1] = clamp(s.bumpZ[1] + thrownZ * pose.bump * 6.5, -6.5, 6.5); s.daze = Math.max(s.daze, pose.bump);
    }
    s.daze = Math.max(0, s.daze - dt * 1.15);
    var hitX = go(s.bumpX, 0, dt, 85, 7), hitZ = go(s.bumpZ, 0, dt, 85, 7), daze = step(s.daze, 0, 0.7);

    var run = s.run, win = s.win, lose = s.lose, ready = s.ready * (1 - run), calm = (1 - run) * (1 - win), quick = run * run * (3 - 2 * run), still = calm * (1 - lose) * (1 - s.ready) * (1 - daze);

    // --- Which joy, which sorrow
    if (mood !== s.moodWas) {
      s.moodWas = mood; s.joyIn = mood === 'win' ? 3.43 : 4.2; s.joy = 0;
      if (mood && win < 0.05 && !s.spins) s.joyAt = t;       // a jump that has begun comes down, whatever comes next
    }
    s.joyIn -= dt;
    if (s.joyIn < 0) { s.joyIn = mood === 'win' ? 3.43 : 4.2; s.joy++; }
    var order = mood === 'lose' ? n.sad : n.glad, which = pose.variant === undefined ? order[s.joy % order.length] : pose.variant % 3, change = toward(dt, 8);
    for (i = 0; i < 3; i++) { if (mood === 'win') s.glad[i] += ((which === i ? 1 : 0) - s.glad[i]) * change; else if (mood === 'lose') s.sad[i] += ((which === i ? 1 : 0) - s.sad[i]) * change; }
    var leap = win * s.glad[0], fists = win * s.glad[1], dance = win * s.glad[2], slump = lose * s.sad[0], hide = lose * s.sad[1], kick = lose * s.sad[2];
    // Two beats a second: down, up, down with weight. Every third jump goes once round.
    var beats = (t - s.joyAt) * 1.75, j = beats % 1, up = j < 0.3 ? 0 : sin((j - 0.3) / 0.7 * PI), dip = j < 0.3 ? sin(j / 0.3 * PI) : 0, jump = up * n.jump * leap;
    if (Math.floor(beats) % 3 !== 1 || j < 0.3) s.spins = false; else if (s.beatWas < 0.3 && leap > 0.9) s.spins = true;
    s.beatWas = j;
    var spin = s.spins ? step(j, 0.3, 0.98) * TAU : 0, beat2 = sin(beats * PI), pump = abs(beat2);
    if (spin >= TAU - 0.001) spin = 0;

    // --- Now and then, when nothing happens: 0 stretches, 1 looks behind itself, 2 taps a foot
    s.fidgetIn -= dt;
    if (s.fidgetIn < 0) { if (s.fidgetIn < -1.7 || still < 0.8) { s.fidgetIn = 4 + Math.random() * 6; s.fidgetKind = Math.floor(Math.random() * 3); } }
    var fid = s.fidgetIn < 0 ? step(-s.fidgetIn, 0, 0.45) * (1 - step(-s.fidgetIn, 1.15, 1.7)) * still * Math.min(1, n.idle) : 0;
    var stretch = s.fidgetKind === 0 ? fid : 0, behind = s.fidgetKind === 1 ? fid : 0, tap = s.fidgetKind === 2 ? fid : 0;

    // --- The hips turn into a run to the side: no crossed legs. Backwards they stay.
    var aside = v > 0.05 ? vx / v : 0, wantYaw = aside * n.turn * clamp(run * 1.5 - 0.25, 0, 1) * (vz < 0 ? 1 + 0.8 * vz / v : 1) * (1 - s.ready * 0.25);
    s.hipYaw += (wantYaw - s.hipYaw) * toward(dt, 9);
    var face = s.hipYaw + spin, fc = cos(face), fs = sin(face);

    var legs = c.length.legR + c.length.kneeR;
    // --- The gait: how long a foot stands and how quick the steps are, from the speed
    var pace = v / top, half = n.stride * clamp(0.42 + 0.62 * pace, 0.42, 1.12), stance = mix(mix(0.62, 0.40, step(pace, 0.2, 0.7)), 0.45, n.hop), later = 0.5 - 0.48 * n.hop, quickest = 19 * n.tempo;
    var beat = stance * PI * v / half;
    beat = clamp(beat, 4.5, quickest);
    if (moving) stance = clamp(Math.min(half, legs * (0.62 - 0.08 * quick)) * beat / (PI * v), 0.18, stance);        // no further than the leg reaches: the rest of the way it flies
    var reach = moving ? stance * PI / beat : 0;             // seconds: half the time a foot stands
    var going = moving && airNow < 0.05;
    if (going && s.gait === 0) {                             // the start: the foot that is behind goes first
      var l = s.legs[0], rr = s.legs[1], first = abs(aside) > 0.6 ? (aside > 0 ? 1 : 0) : l.x * vx + l.z * vz < rr.x * vx + rr.z * vz ? 0 : 1;
      s.phase = (stance + 0.02 + (first ? 1 - later : 0)) * TAU;
    }
    s.gait = going ? 1 : 0;
    if (moving) s.phase += dt * beat;
    if (s.phase > TAU * 64) s.phase -= TAU * 64;
    var ph = s.phase, mid = stance * PI, both = n.hop, wave = cos(ph + 0.3) * (1 - both), over = cos(ph - mid) * (1 - both), breath = sin(t * 2.3);

    // --- Where the feet stand
    var wide = ready * 0.035 + s.duck * 0.03 + leap * 0.02 + daze * 0.03, cap = 9, feetUp = 0;
    for (i = 0; i < 2; i++) {
      f = s.legs[i];
      if (!f.up) {                                           // the ground takes it along
        if (turned) { var ct = cos(turned), st = sin(turned), ox = f.x; f.x = ox * ct - f.z * st; f.z = ox * st + f.z * ct; f.yaw -= turned; }
        f.x -= vx * dt; f.z -= vz * dt;
      }
      var sx = f.rest.x + f.k * wide, sz = f.rest.z + quick * 0.02 + (f.i ? -1 : 1) * ready * 0.02;
      sx += f.k * 0.02 * quick * both;
      var homeX = sx * fc + sz * fs + hitX * 0.35, homeZ = -sx * fs + sz * fc + hitZ * 0.35, own = ph / TAU + (i ? later : 0);
      own -= Math.floor(own);
      if (dance > 0.02) homeX += sin(beats * PI) * 0.05 * dance;
      var due = (own - stance) / (1 - stance), off = Math.hypot(f.x - homeX, f.z - homeZ), other = s.legs[1 - i], most = Math.max(n.stride * 1.45, legs * 0.62);
      if (!f.up) {
        var lift = going ? (due > 0 && due < 0.45) || off > most : (off > 0.045 || abs(f.yaw - s.hipYaw) > 0.4) && (!other.up || other.w > 0.75);
        if (lift || (off > most * 1.6)) { f.up = true; f.w = 0; f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; }
      }
      if (f.up) {
        var rate = going ? beat / TAU / (1 - stance) * (due > 0 ? clamp((1 - f.w) / (1.001 - due), 0.6, 2.5) : 2.2) : 4.4 + clamp(off * 6, 0, 3);
        f.w += dt * rate;
        var toX = homeX + vx * reach, toZ = homeZ + vz * reach;
        if (f.w >= 1) { f.up = false; f.w = 1; f.x = toX; f.z = toZ; f.yaw = s.hipYaw; }
        else {
          var w = f.w, w2 = w * w, w3 = w2 * w, h1 = 3 * w2 - 2 * w3, hm = ((w3 - 2 * w2 + w) * 0.6 + w3 - w2) * (going ? -(1 - stance) * TAU / beat : 0);          // comes down as quick as the ground
          f.x = f.fx + (toX - f.fx) * h1 + vx * hm; f.z = f.fz + (toZ - f.fz) * h1 + vz * hm; f.yaw = f.fyaw + (s.hipYaw - f.fyaw) * h1;
        }
      }
      if (airNow > 0.05 || spin) { k = spin ? 1 : toward(dt, 16); f.x += (homeX - f.x) * k; f.z += (homeZ - f.z) * k; f.yaw += (s.hipYaw - f.yaw) * k; f.up = airNow > 0.05; f.w = 0.8; f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; }
      feetUp += f.up ? 1 : 0;
      // How the foot rolls: heel first, off with the toes
      var along = v > 0.05 ? clamp((vx * sin(f.yaw) + vz * cos(f.yaw)) / v, -0.45, 1) : 1, roll;
      if (f.up) roll = going || run > 0.3 ? mix(1.25, -0.25, step(f.w, 0.25, 0.9)) * quick * along : 0.3 * sin(PI * f.w);
      else roll = going && due < 0 ? (step(own / stance, 0.5, 1) * 0.70 - (1 - step(own / stance, 0, 0.22)) * 0.20) * run * along : 0;
      f.pitch += (roll * n.toe - f.pitch) * toward(dt, 42);
      if (!f.up && jump < 0.01) {                            // hips no higher than this leg can reach
        var hx = f.hip.x * fc - f.x, hz = -f.hip.x * fs - f.z, room = legs * legs * 1.05 - hx * hx - hz * hz;
        cap = Math.min(cap, (room > 0 ? sqrt(room) : 0) + f.rest.y + sin(Math.max(0, f.pitch)) * n.ball - f.hip.y);
      }
    }

    // --- Hips: weight
    var bob = -cos(2 * (ph - mid)) * n.bounce * mix(-0.35, 1, step(pace, 0.25, 0.7)) * quick;
    if (both) bob = mix(bob, (-cos(ph - mid + later * PI) * 0.5 + 0.35) * n.bounce * 2.4 * quick, Math.min(1, both * 1.8));
    var sorrow = slump * 0.045 + hide * 0.06 + kick * 0.025;
    var low = n.crouch + ready * (0.045 + 0.016 * sin(t * 10.4)) + 0.008 * still * (0.5 + 0.5 * sin(t * 1.1)) * n.idle + run * 0.045 + dip * 0.10 * leap + fists * (0.055 - 0.045 * beat2) + dance * (0.02 + 0.04 * (1 - pump)) + sorrow
      + s.land * 0.55 + daze * 0.05 + abs(pushX) * 0.12 + abs(pushZ) * 0.12 + s.duck * legs * n.squat - stretch * 0.012 + (pose.crouch || 0);
    var sideShift = sin(t * 0.9) * 0.026 * still * n.idle + sin(t * 5.2) * 0.022 * ready + beat2 * 0.055 * dance + kick * -0.035 + tap * -0.03;
    var sway = -over * n.sway * quick, tall = -Math.min(low, legs * 0.66) + bob;
    s.dropY += (Math.min(0, cap - tall) - s.dropY) * toward(dt, 20);
    k = 2.8 * dt; s.tall = dt > 0 ? clamp(tall + s.dropY, s.tall - k, s.tall + k) : tall;          // never quicker than a body falls
    s.hipsY = s.tall + jump;
    if (dt > 0) s.vy += (clamp((s.hipsY - s.lastY) / dt, -4, 4) - s.vy) * ease;
    s.lastY = s.hipsY;

    // --- Hips, spine, chest, head: against each other. leanX, leanZ: which way the top goes, in the figure's own directions
    var hips = b.hips, turn = wave * n.yaw * quick * (1 - 0.4 * abs(aside)) * (s.ahead < -0.1 ? -0.6 : 1);
    hips.position.set(r.hips.x + sway * 0.55 + sideShift + hitX * 0.18, r.hips.y + s.hipsY, r.hips.z + hitZ * 0.18 - s.duck * 0.05 - hide * 0.02);
    var bow = ready * 0.15 + slump * 0.18 + hide * 0.24 + kick * 0.12 + s.duck * 0.88 + leap * (dip * 0.2 - up * 0.10) + fists * (pump * 0.10 - 0.06) - air * 0.04 + falling * 0.14 - rising * 0.06 + s.land * 0.6 - stretch * 0.10;
    var leanZ = n.lean * 1.9 * s.ahead * run * (1 - s.duck * 0.75) + pushZ + hitZ + bow, leanX = s.side * 0.20 * run + pushX + hitX;
    hips.rotation.set((leanX * fs + leanZ * fc) * 0.42, face + turn + s.twist * 0.22, -(leanX * fc - leanZ * fs) * 0.42 - sway * 0.9 + sideShift * 1.2 + beat2 * dance * 0.06);
    var yc = cos(s.hipYaw * 0.6), ys = sin(s.hipYaw * 0.6);
    if (spin) { yc = cos(spin); ys = sin(spin); }
    b.spine.rotation.set((leanX * ys + leanZ * yc) * 0.32, -turn * 0.8 - s.hipYaw * 0.35 + s.twist * 0.33, -(leanX * yc - leanZ * ys) * 0.30 + sway * 0.5 - sideShift * 1.5 - beat2 * dance * 0.10);
    b.chest.rotation.set(leanZ * 0.26 + breath * 0.014 * calm - stretch * 0.10, -turn * 1.2 - s.hipYaw * 0.35 + s.twist * 0.45 + behind * 0.22 + fists * beat2 * 0.16, -leanX * 0.22 + sway * 0.35 - sideShift + beat2 * dance * 0.12);
    var fat = 1 + (breath * 0.014 + stretch * 0.03) * calm * n.idle - s.land * 0.28 + up * leap * 0.03 + rising * 0.03, thin = 1 / sqrt(fat);
    b.chest.scale.set(thin, fat, thin);

    // --- The eyes find something first, the head follows
    s.next -= dt;
    if (s.next < 0) { s.next = 0.7 + Math.random() * 2.4; if (Math.random() < 0.35) s.tx = s.ty = 0; else { s.tx = (Math.random() - 0.5) * 1.7; s.ty = (Math.random() - 0.5) * 0.8; } if (Math.random() < 0.3 && s.blinkIn > 0.1) s.blinkIn = 0; }
    var gx, gy, lookX = pose.lookX || 0, lookY = pose.lookY || 0, cross = 0.10, dart = toward(dt, 28);
    if (pose.watch) {
      var p = c.group.worldToLocal(s.eye.copy(pose.watch)), dx = p.x - hips.position.x, dy = p.y - r.head.y - 0.2 - s.hipsY, dz = p.z - r.head.z - hips.position.z, flat = Math.hypot(dx, dz), wantY = clamp(Math.atan2(dx, dz), -1.9, 1.9), wantX = clamp(-Math.atan2(dy, flat), -0.8, 0.7);
      lookY += clamp(wantY * 0.7, -1.0, 1.0); lookX += clamp(wantX * 0.65, -0.5, 0.45);
      gx = clamp((wantY - s.headY) * 1.25, -1, 1); gy = clamp(-(wantX - s.headX) * 1.4, -1, 1); cross = 0.07 + clamp(0.10 / (flat + 0.1), 0, 0.12);
    } else if (pose.gaze) { gx = pose.gaze.x; gy = pose.gaze.y; }
    else {
      gx = s.tx * calm + behind * 0.9; gy = s.ty * calm - lose * 0.5 + leap * 0.15 - kick * 0.2;
      lookY += s.tx * 0.32 * calm * n.idle * (1 - lose) + behind * 0.75; lookX -= s.ty * 0.12 * calm;
    }
    s.gx += (clamp(gx, -1, 1) - s.gx) * dart; s.gy += (clamp(gy, -1, 1) - s.gy) * dart;
    s.headY += (lookY - s.twist * 0.6 - s.headY) * toward(dt, 8); s.headX += (lookX - s.headX) * toward(dt, 9);
    var nod = go(s.nod, clamp(-s.vy * 0.07, -0.25, 0.25) + s.land * 0.5 + hitZ * -0.5, dt, 170, 13) * n.head, tilt = go(s.tilt, -hitX * 0.6 + pushX * 0.4, dt, 150, 11) * n.head;
    var no = hide * sin(t * 4.2) * 0.20 + slump * sin(t * 1.7) * 0.14, level = -leanZ * 0.95 + bow * 0.25;
    b.neck.rotation.set(level * 0.45 + slump * 0.24 + hide * 0.12 + kick * 0.22 + s.headX * 0.4 + nod * 0.5, s.headY * 0.4 + turn * 0.4 - s.hipYaw * 0.12 + no * 0.4, -sway * 0.2 + leanX * 0.3 + tilt * 0.4);
    b.head.rotation.set(level * 0.5 + slump * 0.36 + hide * 0.16 + kick * 0.24 + s.headX * 0.6 + nod - leap * 0.10 - fists * (0.14 - pump * 0.22) - stretch * 0.16, s.headY * 0.6 + turn * 0.4 - s.hipYaw * 0.12 + no * 0.6,
      -sway * 0.35 + leap * sin(t * 5.5) * 0.10 + dance * beat2 * -0.20 + sideShift * 1.2 + leanX * 0.35 + tilt + sin(t * 0.63) * 0.04 * calm * n.idle + daze * sin(t * 13) * 0.10);

    // --- Legs: hip and knee follow the ankle
    for (i = 0; i < 2; i++) {
      f = s.legs[i]; k = f.k;
      if (free && free.indexOf(f.name) >= 0) continue;
      var pitch = f.pitch + jump * 1.6 + stretch * 0.16, leg = Math.min(1.1, legs / 0.38), yaw = f.yaw + spin, high = f.up && airNow < 0.05 ? sqrt(sin(PI * Math.pow(f.w, 0.85))) * n.lift * mix(0.32, 1.25 - 0.35 * f.w, quick) : 0;
      if (tap && i) pitch -= Math.max(0, sin(t * 16)) * 0.32 * tap;
      var x = f.x, y = f.rest.y + high, z = f.z, scuff = i ? kick * Math.max(0, sin((t - s.joyAt) * 3.1)) : 0;
      if (scuff) { z += scuff * 0.24 * sin((t - s.joyAt) * 6.2 + 2.6); y += scuff * 0.11; pitch += scuff * 0.45; }
      if (fists && (beat2 > 0) === !!i) { y += fists * pump * 0.07; pitch += fists * pump * 0.3; }
      if (dance && (beat2 < 0) === !!i) { y += dance * pump * 0.05; pitch += dance * pump * 0.55; }
      if (jump > 0) { y += jump * 0.9 + up * leap * 0.05; x += k * 0.05 * up * leap * fc; z -= up * leap * 0.05; }
      if (air > 0.01) {                                      // front knee up, the other foot behind; down again they come together
        var tuck = air * (1 - falling * 0.65), fore = i ? 0.15 : -0.20;
        z += (tuck * fore * 1.25 + falling * (i ? 0.10 : 0.03) - rising * 0.06) * leg; y += (tuck * (i ? 0.24 : 0.16) + falling * 0.03) * leg;
        pitch = mix(pitch, (i ? 0.20 : 0.95) * n.toe * (1 - falling) - falling * 0.12, Math.min(1, air * 1.5));
      }
      // The foot rolls over its ball or its heel, and that point stays where it is
      var pivot = pitch > 0 ? n.ball : -n.ball * 0.55, cp = cos(pitch), sp = sin(pitch), ay = f.rest.y, fwd = pivot + ay * sp - pivot * cp;
      y += ay * cp + pivot * sp - ay;
      x += fwd * sin(yaw); z += fwd * cos(yaw);
      s.point.set(x, y, z);
      var cy = cos(yaw / 2), sy = sin(yaw / 2), hp = cos(pitch / 2), sq = sin(pitch / 2);
      f.turn.set(cy * sq, sy * hp, -sy * sq, cy * hp);
      var open = k * (0.16 + ready * 0.16 + leap * up * 0.3 + s.duck * 0.55 + dance * 0.2);
      s.pole.set(open * cos(yaw) + sin(yaw), 0, cos(yaw) - open * sin(yaw));
      s.opts.pole = s.pole; s.opts.turn = f.turn; s.opts.stretch = 1.06;
      c.reach(f.name, s.point, s.opts);
    }

    // --- Arms: from the shoulder, elbows bent when it runs. out: away from the body, F: forward, el: elbow.
    // Arms that swing and bend little (wings, claws held high) do so in every pose.
    var loose = Math.min(1, n.arms / 0.6), bendy = Math.min(1, n.elbow / 0.9);
    for (i = 0; i < 2; i++) {
      var a = s.arms[i], o = a.k, swing = o * wave - cos(ph - mid) * both, only = i ? 1 : 0.35;
      if (a.fingers && a.axis) {                             // the fist closes: rest 0, open below, shut 1
        var shut = free && free.indexOf(a.name) >= 0 ? 0.6 : clamp(0.55 * quick + 0.25 * ready + fists * 1.0 - leap * 0.7 - dance * 0.6 - air * 0.6 - daze * 0.7 - hide * 0.3 + kick * 0.8 - stretch * 0.5 - s.duck * 0.2, -0.7, 1);
        a.fist += (shut - a.fist) * ease;
        c.fist(i, a.fist);
      }
      if (free && free.indexOf(a.name) >= 0) continue;
      var F = 0.06 + breath * 0.02 * calm + swing * n.arms * quick * (s.ahead < -0.2 ? 0.6 : 1), out = -n.hang * (1 - quick * 0.35), el = 0.22 + breath * 0.03 * calm + quick * n.elbow * (0.85 + 0.25 * swing), twist = 0;
      F += ready * (0.62 + sin(t * 5.2 + o) * 0.06) * loose; el += ready * 0.85 * bendy; out += ready * 0.10;
      out += s.land * 1.4 + (abs(pushX) + Math.max(0, -pushZ)) * 1.1 + run * abs(s.side) * 0.15; F += Math.max(0, -pushZ) * 0.8;
      if (behind) { F -= behind * 0.15 * o; }
      if (stretch) { F = mix(F, -0.65, stretch); out = mix(out, 0.45, stretch); el = mix(el, 0.05, stretch); }
      if (lose > 0.01) {
        F = mix(F, mix(-0.08, 0.10, s.sad[2]), lose); el = mix(el, mix(0.10, 0.9, s.sad[2]), lose); out = mix(out, -n.hang * 1.1 + s.sad[2] * 0.30, lose);
        twist += kick * -0.5;
      }
      if (n.flap) { out += quick * (0.55 + sin(ph * 2) * 0.5) * n.flap; F *= 1 - n.flap * 0.7; el *= 1 - n.flap * 0.6; }
      if (air > 0.01) { out = mix(out, 0.75 + falling * 0.55 + n.flap * 0.5 * sin(t * 26), air); F = mix(F, rising * 0.7 - o * 0.35 * (1 - falling), air); el = mix(el, 0.6 - falling * 0.3, air); }
      if (s.duck > 0.01) { F = mix(F, 1.35, s.duck); el = mix(el, 1.5 * bendy, s.duck); out = mix(out, 0.05, s.duck); }
      if (win > 0.01) {
        var hit = fists * (i ? 1 : 0.35);
        var wo = leap * (n.cheer + sin(t * 11 + o) * 0.16 - dip * 0.8) + fists * (i ? n.cheer * (0.55 + 0.40 * beat2) : 0.05) + dance * (n.cheer * 0.85 + o * beat2 * 0.45);
        var wf = leap * 0.25 + hit * loose * (0.75 - 0.45 * beat2) + fists * (1 - i) * 0.35 * loose + dance * 0.25, we = leap * (0.55 + sin(t * 11 + i) * 0.3) + fists * (i ? 1.35 - 0.95 * beat2 : 1.7) + dance * (0.7 + o * beat2 * 0.35);
        out = out * (1 - win) + wo; F = F * (1 - win) + wf; el = el * (1 - win) + we * (0.25 + 0.75 * bendy); twist += leap * 0.4 + dance * 0.4 + fists * 0.15;
      }
      if (daze > 0.01) { F = mix(F, 0.5 + 0.9 * sin(t * 15 + i * 2.6), daze * 0.8); out = mix(out, 0.9 + 0.35 * cos(t * 15 + i * 2.6), daze * 0.8); el = mix(el, 0.4, daze * 0.8); }
      out = go(a.out, out, dt, 420, 34);
      a.arm.rotation.set(-F, twist * o, out * o);
      k = Math.min(1, leap + dance);
      a.elbow.rotation.set(-el * (1 - k * 0.75), 0, el * k * 0.8 * o);
      a.hand.rotation.set(-0.12 * calm + 0.15 * quick + fists * -0.2, 0, go(a.loose, out * 0.2 - s.vy * 0.05, dt, 90, 9) * o * -0.8 + 0.1 * o);
      if (a.shoulder) a.shoulder.rotation.z = (win * 0.25 - lose * 0.2) * o;
      if (hide > 0.01 && a.face) {                           // both hands before the eyes
        a.q1.copy(a.arm.quaternion); a.q2.copy(a.elbow.quaternion); a.q3.copy(a.hand.quaternion);
        s.point.copy(a.face).applyMatrix4(c.where('head', s.matrix));
        s.pole.set(o * 0.9, -0.8, 0.25); s.opts.pole = s.pole; s.opts.turn = null; s.opts.stretch = 1 + 0.22 * hide;
        c.reach(a.name, s.point, s.opts);
        a.q1.slerp(a.arm.quaternion, hide); a.arm.quaternion.copy(a.q1); a.q2.slerp(a.elbow.quaternion, hide); a.elbow.quaternion.copy(a.q2); a.q3.slerp(a.hand.quaternion, hide); a.hand.quaternion.copy(a.q3);
      } else if (a.long) c.loosen(a.name);
      a.long = hide > 0.01;
    }

    // --- What goes on a moment later
    var drag = clamp(s.vy * 0.28 + hitZ * 0.8 + s.land * -1.5, -0.9, 0.9) * n.soft, blow = run * Math.max(0, s.ahead) * 0.45 * n.soft, sideways = clamp((s.side * run) * 0.4 - sway * 2 + pushX * 1.5 + hitX * 1.2, -0.7, 0.7) * n.soft;      // they stay behind
    var wag = sin(t * (2.2 + win * 9)) * n.wag * (0.6 + win * 1.3) * (1 - quick * 0.6) * (1 - lose * 0.8) - turn * 0.9 - s.hipYaw * 0.3, lifted = drag * 0.8 - lose * 0.45 + win * 0.25 + blow * 0.5 - pushZ * 0.8 + falling * 0.5;
    for (i = 0; i < s.soft.length; i++) {
      var q = s.soft[i], h = q.how, stiff = h[0] * (1 - q.chain * 0.21), damp = h[1] * (1 - q.chain * 0.1), give = h[2];
      if (q.kind === 'tail') {
        wag = go(q.z, wag * (q.chain ? 1.12 : 1) + sideways * (q.chain ? 0 : 0.5), dt, stiff, damp);
        lifted = go(q.x, lifted, dt, stiff, damp);
        q.bone.rotation.set(lifted * 0.6, wag * 0.75, 0);
      } else if (q.kind === 'ear') {
        q.twitch -= dt;
        if (q.twitch < -0.28) q.twitch = 1.5 + Math.random() * 7;
        var flick = q.twitch < 0 ? sin(q.twitch * 45) * 0.16 * calm : 0;
        q.bone.rotation.set(-go(q.x, drag * 0.7 + blow * 0.75 + lose * 0.75 - win * 0.1 + daze * 0.4 + s.duck * 0.6 - air * 0.2, dt, stiff, damp), 0, go(q.z, sideways * 0.35, dt, stiff, damp) - q.k * (lose * 0.5 + blow * 0.2) + flick);
      } else if (q.kind === 'belly' || q.kind === 'cheek') q.bone.position.y = q.y + go(q.x, clamp(s.vy * -0.012 - s.land * 0.05, -0.03, 0.03) * n.soft, dt, stiff, damp);
      else q.bone.rotation.set(q.sign * go(q.x, (drag * 0.6 + blow * 0.6 + sin(t * 1.9 + i) * 0.05 * calm) * give, dt, stiff, damp), 0, -q.sign * go(q.z, (sideways * 0.6 + sin(t * 1.3 + i * 2) * 0.05 * calm) * give, dt, stiff, damp));
    }
    if (s.wings.length) {
      var busy = Math.min(1, quick * 0.8 + win + air + daze), beatOf = sin(t * 1.7) * 0.5 + 0.5, fast = sin(t * 21) * 0.5 + 0.5;
      for (i = 0; i < s.wings.length; i++) {
        var g = s.wings[i], open2 = go(g.x, (mix(beatOf * 0.55, fast * 0.95, busy) + lose * 0.25) * n.wings * (g.chain ? 0.45 : 1), dt, 900 - g.chain * 380, 42 - g.chain * 16);
        g.bone.rotation.set(0, n.wing === 'y' ? open2 * g.k : 0, n.wing === 'z' ? open2 * g.k : 0);
      }
    }
    if (b.jaw) b.jaw.rotation.x = go(s.jaw, leap * (0.16 + 0.10 * up) + fists * (0.10 + 0.12 * pump) + dance * 0.18 + air * 0.12 + quick * 0.05 + daze * 0.24 - lose * 0.20 - 0.04 * calm * (1 - lose), dt, 260, 20);

    // --- The face
    s.blinkIn -= dt;
    if (win > 0.3 && s.blinkIn > 0) s.blinkIn = Math.max(s.blinkIn, 0.3);                // nobody blinks for joy
    if (s.blinkIn < -0.18) s.blinkIn = Math.random() < 0.2 ? 0.12 : 1.4 + Math.random() * 3.2;
    k = clamp(-s.blinkIn / 0.18, 0, 1);
    var closed = k < 0.35 ? step(k, 0, 0.35) : 1 - step(k, 0.35, 1);                      // quickly shut, slower open
    closed = Math.max(s.blinkIn < 0 ? closed : 0, step(s.daze, 0.72, 0.9), hide * 0.95);
    var eyeX = clamp(s.gx * 0.30 + s.headY * 0.1, -0.36, 0.36), eyeY = clamp(s.gy * 0.26, -0.3, 0.26);
    var upper = 0.92 - n.sleepy * still - lose * 0.55 - ready * 0.24 + win * 0.2 + air * 0.4 - quick * 0.12 - s.duck * 0.2 + daze * 0.3 + Math.min(0, eyeY) * 0.8 - stretch * 0.9;
    var lower = -1.4 + win * 0.95 + ready * 0.35 + lose * 0.15 + stretch * 0.7, slant = ready * 0.10 - lose * 0.42 + quick * 0.08 + s.duck * 0.1, meet = Math.max(lower, -0.34);
    c.look(eyeX, eyeY, cross);
    c.lids(mix(Math.max(upper, meet), meet - 0.02, closed), mix(lower, meet, closed), slant * (1 - closed), win * -0.05);
    c.pupils(1 + air * 0.12 - ready * 0.06 + win * 0.12 - daze * 0.25 + lose * 0.08);
    if (OWN[c.id]) OWN[c.id](c, s, pose, dt);
  }

  if (typeof SH !== 'undefined') SH.characterMoves = { animate: animate, USUAL: USUAL, SOFT: SOFT, OWN: OWN, spring: spring, go: go };
})();
