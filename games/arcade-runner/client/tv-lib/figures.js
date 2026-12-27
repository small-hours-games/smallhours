// Midnight Runner: the runners as people see them. The race (lib/race.js) says where a runner is and what
// happens to it; here that becomes a body that runs, leaps, slides, flies, reels and falls. Nothing here is read by the race.
//
//   const kinds = await SH_RUNNER_FIGURES.load(THREE, runners)     runners: [{ avatar, persona }], persona: a robot's name
//   const f = SH_RUNNER_FIGURES.create(THREE, runner, kind, rim)   f.group stands on the road, looks along -z
//   f.move(dt, m)     every frame; see move() below
//   f.on(what, it)    what the race says happened to it (race.js: on): jump, bounce, land, lane, slide, power, word ...
//   f.jolt(how, side) something hits it: how hard 0..1, and which way it is thrown (-1 left, 1 right, 0 back)
//   f.fall(dt, t, x, y, soon)  knocked down or out of the race: head over heels, out at the lower edge of the picture
//   f.rise()          back on its feet after a fall; the next move() puts it where the race says
//   f.flash(v)  f.win()  f.dispose()  f.firm: by bone, whether it counts when it is asked how tall it is (figures.test.js)
//
// The characters are public/js/character-3d.js. character-moves.js makes them run, stand and be glad; after it, and before
// the picture is made, the layers in here turn some bones further: each has a weight 0..1 (W) that glides, so that any
// pose can go over into any other. The light mesh runs the race, seen from behind and small; the fine one is there when
// the camera is close: before "Go!" and on the podium. Without a character's file: the round figure from avatar-3d.js.
//
// How it hangs together: group (where the race puts it; leans about the feet) > pivot (turns about the hips: flips,
// slides, flight) > turn (which way it looks, its size, squash) > the character.
(function () {
  'use strict';

  const OLD_SIZE = 1.32;
  const TALL = 2.55, WIDE = 2.1;  // metres: as tall as the road's things ask for, and never wider than a lane
  const LEAP = 2.3;             // a jump this high above the road counts as the top of one, metres
  const TAU = Math.PI * 2;
  const JUMP_V = 12;            // m/s at the start of a jump (race.js); a trampoline gives more
  const BIG_V = 15;
  // A slide: how far across the lane it lies, radians; how high it may be (a beam hangs at 1.3 m), metres
  const ACROSS = 0.85, UNDER = 1.2;
  const FLY = 1.0;              // how far forward it lies in the air with a jet pack
  const GREET_S = 2.6;          // they wave for this long first, then they wait in their own ways

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (v, a, b) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const who = o => o.persona || o.avatar;

  /** Fetch only: needs no THREE yet, so it can run while that loads. */
  function preload(list) { if (SH.character) for (const o of list) SH.character.load(null, who(o)); }

  function load(THREE, list) {
    return Promise.all(list.map(o => (SH.character ? SH.character.load(THREE, who(o)) : null)));
  }

  function oldBody(THREE, o, rim) {
    const rig = (o.persona && SH.aiRobotRig && SH.aiRobotRig(THREE, o.persona)) || SH.avatarRig(THREE, o.avatar, { smooth: true });
    return SH.toon.bake(THREE, rig, { material: SH.toon.material(THREE, { rim }) });
  }

  /** Seen from behind and above, small steps drown in the body: here everybody lifts the feet and swings the arms more. */
  function figure(kind, rim, far) {
    const c = kind.create({ rim, far }), usual = SH.characterMoves.USUAL, n = Object.assign({}, usual, c.moves);
    c.moves = Object.assign({}, c.moves, {
      lift: n.lift * 1.55, stride: n.stride * 1.16, arms: n.arms * 1.25, lean: n.lean * 0.9, bounce: n.bounce * 1.7, sway: n.sway * 1.25, yaw: n.yaw * 1.3, head: n.head * 1.25,
    });
    return c;
  }
  const sizeOf = c => Math.min(clamp(TALL / c.size.height, 1.36, 1.52), WIDE / c.size.wide);

  // --- The jet pack: two bottles, a block between them, fins and nozzles; one mesh, its light painted in. The fire is a second one.
  /** parts: [geometry, x, y, z, colour, { rx, rz, tip }]; tip: the colour at the lower end */
  function merged(THREE, parts, lit) {
    const P = [], C = [], I = [], m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const v = new THREE.Vector3(), n = new THREE.Vector3(), key = new THREE.Vector3(-0.35, 0.75, -0.55).normalize(), c = new THREE.Color(), low = new THREE.Color();
    for (const [g, x, y, z, color, o = {}] of parts) {
      m.compose(at.set(x, y, z), q.setFromEuler(e.set(o.rx || 0, 0, o.rz || 0)), one);
      g.computeBoundingBox();
      const first = P.length / 3, pos = g.attributes.position, nor = g.attributes.normal, lo = g.boundingBox.min.y, hi = g.boundingBox.max.y;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        c.set(color);
        if (o.tip) c.lerp(low.set(o.tip), 1 - (v.y - lo) / (hi - lo || 1));
        v.applyMatrix4(m);
        n.fromBufferAttribute(nor, i).applyQuaternion(q);
        if (lit) { const l = 0.42 + 0.75 * Math.max(0, n.dot(key)) + 0.45 * Math.pow(Math.max(0, n.dot(key)), 12); c.multiplyScalar(l); c.b += 0.03; }
        P.push(v.x, v.y, v.z); C.push(c.r, c.g, c.b);
      }
      const idx = g.index;
      for (let i = 0; i < (idx ? idx.count : pos.count); i++) I.push(first + (idx ? idx.getX(i) : i));
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    out.setIndex(I);
    return out;
  }
  function jetPack(THREE, rim) {
    const parts = [], fire = [], cyl = (a, b, h, s, open) => new THREE.CylinderGeometry(a, b, h, s, 1, !!open);
    for (const k of [-1, 1]) {
      const x = k * 0.125;
      parts.push([cyl(0.105, 0.105, 0.27, 12), x, 0, -0.10, '#f4f6ff']);
      parts.push([cyl(0.109, 0.109, 0.07, 12), x, 0.03, -0.10, rim]);
      parts.push([new THREE.SphereGeometry(0.105, 12, 4, 0, TAU, 0, Math.PI / 2), x, 0.135, -0.10, rim]);
      parts.push([cyl(0.055, 0.092, 0.09, 10), x, -0.175, -0.10, '#3b4470']);
      parts.push([new THREE.BoxGeometry(0.13, 0.15, 0.025), k * 0.265, -0.07, -0.10, '#facc15', { rz: k * -0.5 }]);
      fire.push([new THREE.ConeGeometry(0.105, 0.80, 9, 1, true).rotateX(Math.PI), x, -0.60, -0.10, '#a48bff', { tip: '#2a1a70' }]);
      fire.push([new THREE.ConeGeometry(0.062, 0.44, 7, 1, true).rotateX(Math.PI), x, -0.42, -0.10, '#ffffff', { tip: '#5cc8ff' }]);
    }
    parts.push([new THREE.BoxGeometry(0.13, 0.24, 0.12), 0, 0.01, -0.06, '#26305c']);
    parts.push([new THREE.SphereGeometry(0.035, 8, 6), 0, 0.05, -0.125, '#a78bfa']);
    const group = new THREE.Group();
    const pack = new THREE.Mesh(merged(THREE, parts, true), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    const flames = new THREE.Mesh(merged(THREE, fire, false), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    flames.renderOrder = 6;
    // The fire grows out of the nozzles, not out of the middle of the pack
    flames.geometry.translate(0, 0.2, 0);
    flames.position.y = -0.2;
    group.add(pack, flames);
    group.visible = false;
    return { group, flames, dispose() { for (const m of [pack, flames]) { m.geometry.dispose(); m.material.dispose(); } } };
  }
  /** How far the back is behind the chest's joint, from the skin itself (tails, capes and wings are other bones). */
  function backOf(c) {
    const g = c.mesh && c.mesh.geometry, skin = g && g.attributes.skin, chest = c.rest.chest, names = Object.keys(c.bones), ci = names.indexOf('chest'), si = names.indexOf('spine');
    if (!skin || !chest) return 0.2;
    let far = 0.12;
    for (let i = 0, p = g.attributes.position; i < p.count; i++) {
      const a = skin.getX(i);
      if ((a === ci || a === si) && Math.abs(p.getX(i)) < 0.16 && Math.abs(p.getY(i) - chest.y - 0.03) < 0.12) far = Math.max(far, chest.z - p.getZ(i));
    }
    return Math.min(far, 0.42);
  }

  function create(THREE, o, kind, rim) {
    const group = new THREE.Group(), pivot = new THREE.Group(), turn = new THREE.Group();
    turn.rotation.y = Math.PI;             // characters face +z, the race goes toward -z
    pivot.rotation.order = 'YXZ';
    group.add(pivot);
    pivot.add(turn);
    const fresh = !!kind && !kind.fallback;
    const old = fresh ? null : oldBody(THREE, o, rim);
    const far = fresh ? figure(kind, rim, true) : null, near = fresh ? figure(kind, rim, false) : null;
    const size = fresh ? sizeOf(far) : OLD_SIZE, HIPS = fresh ? far.rest.hips.y * size : 0.9;
    turn.scale.setScalar(size);
    turn.position.y = -HIPS;
    pivot.position.y = HIPS;
    turn.add(fresh ? far.group : old.group);
    if (near) { turn.add(near.group); far.group.visible = false; }

    const pack = jetPack(THREE, rim);
    if (fresh) { far.attach('chest', pack.group); pack.group.position.set(0, 0.05, -backOf(far) + 0.02); }
    else { old.group.add(pack.group); pack.group.position.set(0, 0.95, -0.34); }

    // One pose for all frames: nothing is made while it runs.
    const pose = { dt: 0, side: 0, ahead: 0, rate: 1, mood: '', air: 0, crouch: 0, duck: 0, lookX: 0, lookY: 0, bump: 0, bumpX: 0, bumpZ: 0, world: false, variant: undefined };
    const W = { slide: 0, jet: 0, rush: 0, rise: 0, tuck: 0, dive: 0, cheer: 0, hurry: 0, clap: 0, wait: 0, set: 0, word: 0, glad: 0, since: 0 };
    const roll = [0, 0], squash = [0, 0], tip = [0, 0];      // springs: value, speed
    const Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'XYZ');
    const flip = { on: false, how: 0, v0: JUMP_V, angle: 0 };
    const low = { y: 0.42, lie: 1.3, size: 0.94, thin: 0.86 };                          // how this one lies on the road; measured below
    let body = near, air = 0, jolt = 0, joltX = 0, fallen = false, clock = 0, ran = false, jumps = 0, bounces = 0, wasUp = false, hop = 0, packSize = 0, rateWas = 0, slower = 0, burst = 0, lay = 1, greeted = false, along = false;
    // They do not all do the same thing at the same moment
    const seat = ((o.persona || o.avatar || '').length * 7 + (o.persona || o.avatar || 'x').charCodeAt(0)) % 5, own = seat * 0.37;

    function spring(x, target, dt, stiff, damp) {
      for (let t = dt; t > 1e-6; t -= 0.012) {
        const h = t < 0.012 ? t : 0.012;
        x[1] += ((target - x[0]) * stiff - x[1] * damp) * h;
        x[0] += x[1] * h;
      }
      return x[0];
    }
    const glide = (name, on, dt, up, down) => { const w = W[name]; return (W[name] = w + (on - w) * (1 - Math.exp(-dt * (on > w ? up : down)))); };

    // --- Layers. k: 0 left, 1 right.
    /** One bone goes over to this turn by the weight w. */
    function bone(name, x, y, z, w) {
      const b = body.bones[name];
      if (!b || w < 0.004) return;
      b.quaternion.slerp(Q.setFromEuler(E.set(x, y, z)), w > 1 ? 1 : w);
    }
    /** ahead: the arm swings forward; out: away from the body; bend: the elbow. */
    function arm(k, ahead, out, bend, w) {
      const s = k ? 'R' : 'L', d = k ? 1 : -1;
      bone('arm' + s, -ahead, 0, out * d, w);
      bone('elbow' + s, -bend, 0, 0, w);
      bone('hand' + s, 0, 0, 0, w);
    }
    /** ahead: the thigh forward; bend: the knee; toe: the foot down; out: to the side. */
    function leg(k, ahead, bend, toe, out, w) {
      const s = k ? 'R' : 'L', d = k ? 1 : -1;
      bone('leg' + s, -ahead, 0, out * d, w);
      bone('knee' + s, bend, 0, 0, w);
      bone('foot' + s, toe, 0, 0, w);
    }
    function add(name, x, y, z) { const b = body.bones[name]; if (b) { const r = b.rotation; r.set(r.x + x, r.y + y, r.z + z); } }

    /** One arm up high, to whoever sits in front of the TV. */
    function hello(w) {
      const k = seat & 1;
      arm(k, 0.25, 2.25 + Math.sin(clock * 13 + own * 9) * 0.32, 0.35, w);
      arm(1 - k, -0.25, 0.55, 1.5, w * 0.8);
      add('head', 0, 0, (k ? 1 : -1) * 0.14 * w);
    }
    /** What a runner does at the line before the others are there. */
    function waiting(w) {
      const t = clock + own, part = Math.floor(t / 2.6) + seat, u = (t / 2.6) % 1, k = w * smooth(u, 0, 0.16) * (1 - smooth(u, 0.84, 1)), beat = Math.sin(t * 13);
      switch (part % 5) {
        case 0:                                    // knees up on the spot
          hop = Math.max(hop, Math.abs(beat) * 0.09 * k);
          leg(0, Math.max(0, beat) * 1.35, Math.max(0, beat) * 1.6, 0.2, 0, k); leg(1, Math.max(0, -beat) * 1.35, Math.max(0, -beat) * 1.6, 0.2, 0, k);
          arm(0, -beat * 0.9, 0, 1.5, k); arm(1, beat * 0.9, 0, 1.5, k);
          break;
        case 1: {                                  // hands over the head, over to one side and the other
          const s = Math.sin(u * TAU) * 0.5;
          arm(0, 0.15, 2.5 + s * 0.3, 0.25, k); arm(1, 0.15, 2.5 - s * 0.3, 0.25, k);
          add('spine', 0, 0, -s * 0.55 * k); add('chest', 0, 0, -s * 0.45 * k); add('head', 0, 0, -s * 0.3 * k);
          break;
        }
        case 2: {                                  // looks round, and shakes the arms loose
          const s = Math.sin(u * TAU);
          add('head', 0, s * 0.75 * k, 0); add('neck', 0, s * 0.3 * k, 0); add('chest', 0, s * 0.25 * k, 0);
          arm(0, Math.sin(t * 19) * 0.22, 0.25, 0.3, k); arm(1, Math.cos(t * 19) * 0.22, 0.25, 0.3, k);
          break;
        }
        case 3: hello(k); break;
        default: {                                 // arms like a windmill
          const a = u * TAU * 2;
          arm(0, a, 0.25, 0.05, k); arm(1, a + Math.PI, 0.25, 0.05, k);
          add('chest', 0, Math.sin(a) * 0.25 * k, 0);
        }
      }
    }

    /** Everything on top of the moves of character-moves.js. The bones are turned, the picture is not made yet. */
    function layers(m, aside) {
      const t = clock, S = body.life, step = S ? Math.cos(S.phase + 0.3) : 0;
      const calmRun = m.pace * (1 - W.slide) * (1 - W.jet) * (1 - air);
      // The head keeps the beat: a small nod on every step, and it looks where it goes
      add('head', -0.05 * calmRun + Math.cos(S.phase * 2) * 0.07 * calmRun, 0, step * 0.07 * calmRun);
      if (calmRun > 0.01) { add('chest', 0.06 * calmRun, 0, 0); }

      if (W.wait > 0.01) waiting(W.wait);
      if (W.set > 0.01) {                          // on the mark: one foot back, low, arms ready
        const w = W.set, b = Math.sin(t * 6 + own * 5) * 0.05;
        leg(0, 0.95, 1.0, 0.05, 0.08, w * 0.9); leg(1, -0.55, 0.65, 0.55, 0.08, w * 0.9);
        arm(0, -0.9 + b, 0.15, 1.2, w); arm(1, 0.95 - b, 0.1, 1.3, w);
        add('spine', 0.22 * w, 0, 0); add('head', -0.3 * w, 0, 0); add('neck', -0.15 * w, 0, 0);
      }

      // A leap: long on the way up, one knee high and the fist after it; gathered at the top; feet out for the ground.
      if (W.rise > 0.01) {
        const w = W.rise, k = jumps & 1;
        leg(k, 1.45, 1.35, 0.2, 0.05, w); leg(1 - k, -0.75, 0.35, 0.8, 0.05, w);
        arm(1 - k, 2.75, 0.3, 0.2, w); arm(k, -1.0, 0.5, 0.5, w);
        add('spine', -0.12 * w, 0, 0); add('head', -0.12 * w, 0, 0);
      }
      if (W.tuck > 0.01) {
        const w = W.tuck;
        leg(0, 1.75, 2.0, 0.3, 0.12, w); leg(1, 1.75, 2.0, 0.3, 0.12, w);
        arm(0, 1.25, 0.15, 1.1, w); arm(1, 1.25, 0.15, 1.1, w);
        add('spine', 0.35 * w, 0, 0); add('chest', 0.2 * w, 0, 0); add('head', 0.25 * w, 0, 0);
      }
      if (W.dive > 0.01) {                         // on the way down: arms wide, feet forward and apart
        const w = W.dive, f = Math.sin(t * 24) * 0.12;
        arm(0, 0.35, 1.75 + f, 0.2, w); arm(1, 0.35, 1.75 - f, 0.2, w);
        leg(0, 0.75, 0.55, -0.1, 0.22, w); leg(1, 0.25, 0.6, 0.2, 0.22, w);
      }

      if (W.slide > 0.01) {                        // on its back, feet first: one leg out, the other knee up, a hand on the road, the other high
        const w = W.slide, shake = Math.sin(t * 47) * 0.03, under = lay > 0 ? 1 : 0;
        leg(under, 0.30 + shake, 0.05, -0.5, 0.12, w); leg(1 - under, 1.15, 1.35, 0.1, 0.2, w);
        arm(under, -0.35 + shake, 1.0, 0.15, w); arm(1 - under, 0.75, 1.6 + shake, 0.3, w);
        bone('spine', 0.12, 0, 0, w); bone('chest', 0.12, 0, 0, w);
        bone('neck', 0.30, 0, 0, w); bone('head', 0.42, -lay * 0.2, 0, w);
      }
      if (W.jet > 0.01) {                          // flying: arms like wings, legs behind, the head up
        const w = W.jet, a = Math.sin(t * 3.1 + own) * 0.10, kick = Math.sin(t * 9) * 0.14;
        arm(0, 0.15, 1.42 + a - aside * 0.12, 0.12, w); arm(1, 0.15, 1.42 - a + aside * 0.12, 0.12, w);
        leg(0, -0.18 + kick, 0.30 - kick * 0.6, 0.75, 0.10, w); leg(1, -0.18 - kick, 0.30 + kick * 0.6, 0.75, 0.10, w);
        bone('tail1', -1.0, 0, 0, w);              // out of the way of the pack and its fire
        bone('spine', -0.10, 0, 0, w); bone('chest', -0.12, 0, 0, w);
        bone('neck', -0.36, 0, 0, w); bone('head', -0.40, 0, -aside * 0.12, w);
      }
      if (W.rush > 0.01) {                         // a Rush: low and long, the arms straight back
        const w = W.rush * (1 - W.jet) * (1 - W.slide) * (1 - air * 0.6), f = Math.sin(t * 31) * 0.05;
        arm(0, -1.6 + f, 0.45, 0.06, w); arm(1, -1.6 - f, 0.45, 0.06, w);
        add('spine', 0.16 * w, 0, 0); add('head', -0.22 * w, 0, 0); add('neck', -0.12 * w, 0, 0);
      }
      if (W.cheer > 0.01) {                        // over the line, or a word spelled: both arms up while it runs on
        const w = W.cheer * (1 - W.slide), s = Math.sin(t * 12 + own) * 0.2;
        arm(0, 0.35 + s, 2.35, 0.25, w); arm(1, 0.35 - s, 2.35, 0.25, w);
        add('head', -0.12 * w, 0, 0);
      }
      if (W.clap > 0.01) {                         // beside the winner: hands together for the one in the middle
        const w = W.clap, c = Math.abs(Math.sin(t * 8.5));
        arm(0, 1.35, -0.05 + c * 0.45, 0.75, w); arm(1, 1.35, -0.05 + c * 0.45, 0.75, w);
        add('head', Math.sin(t * 4.2) * 0.06 * w, 0.32 * w, 0);
      }
    }

    /** From one mesh to the other without a jump: the new one gets ready out of sight, in the middle of the same step.
     *  At the start it has moved along since the count (`along`), so that "Go!" is a frame like any other. */
    function swap(to) {
      if (body === to) return;
      const was = body, dt = pose.dt, bump = pose.bump;
      if (was.life && !to.life) SH.characterMoves.animate(to, pose);
      to.life.phase = was.life.phase; to.life.clock = was.life.clock;
      pose.bump = 0;
      if (!along) { pose.dt = 1 / 14; for (let i = 0; i < 5; i++) SH.characterMoves.animate(to, pose); }
      to.life.phase = was.life.phase;
      pose.dt = dt; pose.bump = bump;
      was.group.visible = false;
      to.group.visible = true;
      to.flash(0);
      body = to;
      along = false;
    }

    function stopFlip() { flip.on = false; flip.angle = 0; }
    function startFlip(how, v0) { flip.on = true; flip.how = how; flip.v0 = v0; flip.angle = 0; }

    /** Leaves the ground: a trampoline always means a trick, a jump now and then. */
    function takeOff(v) {
      squash[1] += 3.2;                            // it stretches
      if (v > BIG_V) { startFlip(bounces % 3 === 2 ? 2 : bounces % 3 === 1 ? 1 : 0, v); bounces++; } else {
        jumps++;
        if ((jumps + seat) % 4 === 0) startFlip((jumps + seat) % 8 === 0 ? 0 : 1, v);
      }
    }

    /** Big heads, thin robots, round whales: each is laid down once, before the race, to see how low its hips go and how
     *  flat it must be to pass under a beam. Tails, capes and ears do not count: they give way. */
    const firm = [];                       // by bone: does it count
    function layDown() {
      const g = far.mesh.geometry, p = g.attributes.position, skin = g.attributes.skin, names = Object.keys(far.bones), M = names.map(() => new THREE.Matrix4()), v = new THREE.Vector3(), w = new THREE.Vector3(), out = new THREE.Vector3();
      for (const n of names) firm.push(/^(hips|spine|chest|neck|head|leg|knee|foot|brain)/.test(n));
      body = far;
      W.slide = 1;
      pose.dt = 1 / 60;
      SH.characterMoves.animate(far, pose);
      layers({ pace: 1 }, 0);
      names.forEach((n, i) => far.where(n, M[i]));
      const pts = [];
      for (let i = 0; i < p.count; i++) {
        const a = skin.getX(i), b = skin.getY(i), k = skin.getZ(i) / 255;
        if (!firm[a] || !firm[b]) continue;
        v.fromBufferAttribute(p, i);
        out.copy(v).sub(far.rest[names[a]]).applyMatrix4(M[a]).multiplyScalar(k).addScaledVector(w.copy(v).sub(far.rest[names[b]]).applyMatrix4(M[b]), 1 - k);
        pts.push((out.y - far.rest.hips.y) * size * low.size, out.z * size * low.size);
      }
      // As far up as fits under a beam; who does not fit even lying flat is pressed a little flatter
      for (low.lie = 0.95; ; low.lie = Math.min(1.4, low.lie + 0.06)) {
        const c = Math.cos(low.lie), d = Math.sin(low.lie) * low.thin;
        let lo = 9, hi = -9;
        for (let i = 0; i < pts.length; i += 2) { const y = pts[i] * c + pts[i + 1] * d; if (y < lo) lo = y; if (y > hi) hi = y; }
        low.y = 0.03 - lo;
        if (hi - lo + 0.03 <= UNDER || low.thin < 0.55) break;
        if (low.lie > 1.32) low.thin -= 0.05;
      }
      W.slide = 0;
      body = near;
    }
    if (fresh) layDown();

    return {
      group, fresh, firm,

      jolt(how, side) { jolt = Math.max(jolt, how); joltX = side || 0; if (!side) tip[1] += how * 2.2; else roll[1] += side * how * -2.6; },
      flash(v) { if (fresh) body.flash(v); else old.material.uniforms.uFlash.value = v; },

      on(what, it) {
        if (what === 'lane') { if (air < 0.05 && W.slide < 0.3) hop = 0.20; }
        else if (what === 'go') burst = 1;
        else if (what === 'ready') { W.glad = 1.4; hop = 0.20; }
        else if (what === 'land') { squash[1] -= 4.6 + (flip.on ? 1.5 : 0); }
        else if (what === 'word') W.word = 1.1;
        else if (what === 'power') W.word = 0.45;
        else if (what === 'hit' || what === 'down') stopFlip();
      },

      /**
       * m.x, y, z: where it stands; m.up: metres above what is under it; m.vx: speed to the side, m.vy upwards (race.js)
       * m.pace 0..1: standing to running; m.rate: speed of the steps; m.mood: 'ready' | 'win' | ''; m.jumping
       * m.slide, m.jet, m.power: seconds left of a slide, of flying, of a Rush
       * m.front: it stands facing the camera, as the runners beside the winner do; m.sorry: and hangs its head first
       * m.greet: it waits for the race facing the camera, waves and warms up, and is glad once it is ready
       */
      move(dt, m) {
        const won = m.mood === 'win', front = won || !!m.front, greet = !front && !!m.greet, aside = front ? 0 : greet ? -m.vx : m.vx, vy = m.vy || 0;
        clock += dt;
        const sliding = !front && m.slide > 0.1 ? 1 : 0, flying = !front && m.jet > 0 ? 1 : 0, rushing = !front && m.power > 0 && m.pace > 0 ? 1 : 0, up = m.jumping && !flying;
        group.position.set(m.x, m.y, m.z);

        // --- What it is doing, as weights that glide
        if (up && !wasUp && vy > 3) takeOff(vy);
        wasUp = up;
        if (sliding || flying || front) stopFlip();
        // Feet towards the middle of the road: there everybody sees them
        if (sliding && W.slide < 0.05) lay = m.x > 0.5 ? 1 : m.x < -0.5 ? -1 : seat & 1 ? 1 : -1;
        const slide = glide('slide', sliding, dt, 30, 15), jet = glide('jet', flying, dt, 9, 7), rush = glide('rush', rushing, dt, 9, 6);
        const turning = flip.on && flip.how !== 1 ? 1 : 0;
        glide('rise', up && vy > 1.5 && !turning ? 1 : 0, dt, 26, 9);
        glide('tuck', turning && flip.angle > 0.35 && flip.angle < 5.3 ? 1 : 0, dt, 22, 14);
        glide('dive', up && vy < -1 && !turning && m.up > 0.5 ? smooth(-vy, 1, 6) : 0, dt, 14, 26);
        W.word = Math.max(0, W.word - dt);
        W.glad = Math.max(0, W.glad - dt);
        if (greet && m.mood === 'ready' && W.glad === 0 && (clock + own * 2) % 4.2 < dt) W.glad = 1.2;      // and again now and then
        // Past the line the road only gets slower, and before it only faster: that is how the end is known here.
        if (m.pace > 0 && m.rate < rateWas - 1e-5) slower += dt; else if (m.rate > rateWas) slower = 0;
        rateWas = m.rate;
        glide('cheer', (m.pace > 0 && (slower > 0.12 || W.word > 0) && !up) || (greet && W.glad > 0) ? 1 : 0, dt, 12, 8);
        if (greet && W.cheer > 0.5 && !up) hop = Math.max(hop, Math.abs(Math.sin(clock * 9 + own)) * 0.1);
        if (greeted && !greet) hop = 0.20;         // round to the road in one hop
        greeted = greet;
        const idle = m.pace === 0 && !front && m.mood === '' ? 1 : 0;
        glide('hurry', m.z > 1.6 && m.pace > 0 ? 1 : 0, dt, 12, 4);
        burst = Math.max(0, burst - dt * 1.6);
        if (m.pace > 0 && !ran) { ran = true; burst = 1; }

        // --- The whole body: tricks, slides, flight, about the hips
        if (flip.on) {
          const p = clamp((flip.v0 - vy) / (2 * flip.v0), 0, 1), want = smooth(p, 0.10, 0.88) * TAU;
          flip.angle = up ? Math.max(flip.angle, want) : flip.angle + dt * 16;         // a roof came early: it gets round quickly
          if (flip.angle >= TAU - 0.01) stopFlip();
        }
        const a = flip.angle, bank = spring(roll, clamp(-(front ? 0 : m.vx) * 0.30, -0.42, 0.42), dt, 190, 15), nose = spring(tip, 0, dt, 130, 12);
        hop = Math.max(0, hop - dt * 0.85);
        const hopY = up ? 0 : Math.sin(clamp(hop / 0.20, 0, 1) * Math.PI) * 0.20;
        const s = clamp(spring(squash, 0, dt, 260, 15), -0.24, 0.22) * (1 - slide);
        const bob = Math.sin(clock * 3.4 + own * 4) * 0.10 * jet;
        const y = HIPS + (low.y - HIPS) * slide + hopY + bob;
        const lean = -(0.20 * rush + 0.10 * W.hurry + 0.16 * burst) * m.pace * (1 - jet) * (1 - slide);
        pivot.position.y = y;
        pivot.rotation.set(
          lean - nose * 0.5 + low.lie * slide - FLY * jet - (flip.how === 1 ? 0 : a),
          (flip.how === 1 ? a : 0) + ACROSS * slide * lay,
          bank * (1 + jet * 1.1) + (flip.how === 2 ? Math.sin(a / 2) * 0.5 : 0) + 0.16 * slide * lay);
        group.rotation.set(0, 0, front ? 0 : clamp(-m.vx * 0.07, -0.1, 0.1) * (1 - slide));
        const lying = size * (1 - (1 - low.size) * slide);
        turn.scale.set(lying * (1 - s * 0.55), lying * (1 + s), lying * (1 - s * 0.55) * (1 - (1 - low.thin) * slide));

        // The feet stay on the road when it is squashed or leans forward
        turn.position.y = -HIPS * (1 + s) * lying / size;

        const face = front || greet ? 0 : Math.PI - clamp(aside * 0.34, -0.42, 0.42) * (1 - jet);
        turn.rotation.y += (face - turn.rotation.y) * Math.min(1, dt * (front ? 5 : m.pace > 0 ? 16 : 9));

        // --- The pack on its back pops out and in; the fire flickers
        packSize += ((flying ? 1 : 0) - packSize) * Math.min(1, dt * (flying ? 14 : 9));
        pack.group.visible = packSize > 0.04;
        if (pack.group.visible) {
          pack.group.scale.setScalar(packSize * (1 + 0.35 * Math.sin(packSize * Math.PI)));
          const f = 0.9 + 0.18 * Math.sin(clock * 61) + 0.14 * Math.sin(clock * 37);
          pack.flames.scale.set(0.94 + 0.1 * Math.sin(clock * 53), f * (m.jet < 0.8 ? 0.45 + 0.4 * Math.abs(Math.sin(clock * 15)) : 1), 1);
        }

        if (!fresh) {
          SH.toon.animate(old, { dt, side: 0, ahead: front ? 0 : m.pace * (1 - slide) * (1 - jet), rate: m.rate, mood: won ? 'win' : '', air: up ? Math.min(1, m.up * 1.6) : jet });
          return;
        }

        // The road falls away under a runner who leaves a roof: into the air quickly, never in one frame.
        const high = up ? clamp(m.up / LEAP, 0, 1) : 0;
        air = high > air ? Math.min(high, air + dt * 7) : high;
        const steady = 1 - Math.max(slide, jet);
        pose.dt = dt;
        pose.side = clamp(-aside * 0.35, -0.6, 0.6) * steady;
        pose.ahead = m.pace * steady;
        pose.crouch = -0.035 * m.pace + 0.05 * W.set * near.length.legR;       // long legs
        pose.rate = m.rate * (1 + 0.22 * rush + 0.35 * W.hurry + 0.25 * burst);
        pose.air = air;
        pose.lookX = 0;
        pose.lookY = clamp(-aside * 0.5, -0.8, 0.8) * steady;
        pose.world = won;                    // it turns round to the camera on its own feet
        // Beside the winner: they clap, and the third is sorry for a while before that
        const sorry = front && !won && !!m.sorry && clock - (W.since || (W.since = clock)) < 4.5;
        pose.mood = front && !won ? (sorry ? 'lose' : '') : m.mood === 'ready' ? '' : m.mood;
        pose.variant = sorry ? 0 : undefined;
        glide('clap', front && !won && !sorry ? 1 : 0, dt, 6, 8);
        // Facing the camera at the start: a wave each, then the warm-up; on the mark when the count begins
        glide('set', m.mood === 'ready' && !front && !greet ? 1 : 0, dt, 7, 14);
        glide('wait', idle && clock > GREET_S ? 1 : 0, dt, 5, 12);
        pose.bump = jolt; pose.bumpX = -joltX; pose.bumpZ = joltX ? 0 : -1;
        jolt = 0;
        if (body.life && (slide > 0.1 || jet > 0.1)) body.life.fidgetIn = 5;        // no stretching on the way
        if (m.pace > 0 && body === near && burst < 0.75) swap(far);                    // the camera is behind them now
        else if (body === near && !front && !greet && (ran || m.mood === 'ready')) { SH.characterMoves.animate(far, pose); along = true; }
        SH.characterMoves.animate(body, pose);
        layers(m, aside);
        if (greet && clock < GREET_S + 0.4) hello(smooth(clock, 0.15 + own * 0.3, 0.5 + own * 0.3) * (1 - smooth(clock, GREET_S - 0.3, GREET_S + 0.2)) * (1 - W.cheer));
        body.update();
      },

      /** Knocked down, or out of the race: head over heels along the road, and out at the lower edge of the picture.
       *  t: seconds since; soon: the camera is already on its way to the winner and must not meet it. */
      fall(dt, t, x, y, soon) {
        const gone = t > (soon ? 0.45 : 0.9);
        group.visible = !gone;
        if (gone) return;
        clock += dt;
        // It is thrown up once, comes down, and rolls on: never up to where the camera is
        const high = t < 0.42 ? Math.sin(t / 0.42 * Math.PI) * 1.5 : Math.abs(Math.sin((t - 0.42) / 0.26 * Math.PI)) * 0.45;
        group.position.set(x, Math.max(0, y) * (1 - smooth(t, 0, 0.5)) + high, t * t * 9);
        group.rotation.set(0, 0, 0);
        pivot.position.y = HIPS;
        turn.position.y = -HIPS;
        turn.scale.setScalar(size);
        pivot.rotation.set(t * 11.5, Math.sin(t * 5) * 0.6, Math.sin(t * 7) * 0.5);
        pack.group.visible = false;
        if (!fresh) return;
        for (const k in W) W[k] = 0;
        packSize = 0; hop = 0;
        stopFlip();
        pose.dt = dt; pose.side = 0; pose.ahead = 0; pose.crouch = 0; pose.duck = 0; pose.mood = ''; pose.lookX = pose.lookY = 0; pose.world = false; pose.variant = undefined;
        pose.air = Math.min(0.8, t * 6);
        pose.bump = fallen ? 0 : 1; pose.bumpX = 0; pose.bumpZ = -1;
        fallen = true;
        SH.characterMoves.animate(body, pose);
        const f = t * 21;                          // arms and legs all over the place
        arm(0, 1.2 + Math.sin(f), 1.4 + Math.cos(f) * 0.6, 0.4, 0.85); arm(1, 1.2 + Math.cos(f), 1.4 - Math.sin(f) * 0.6, 0.4, 0.85);
        leg(0, 0.7 + Math.sin(f + 1) * 0.8, 0.9, 0.2, 0.3, 0.85); leg(1, 0.7 - Math.sin(f + 1) * 0.8, 0.9, 0.2, 0.3, 0.85);
        body.update();
      },

      /** Back on its feet: everything fall() turned and moved is put back, and it can be seen again. */
      rise() {
        pivot.position.y = HIPS;
        pivot.rotation.set(0, 0, 0);
        turn.position.y = -HIPS;
        group.rotation.set(0, 0, 0);
        group.visible = true;
        roll[0] = roll[1] = squash[0] = squash[1] = tip[0] = tip[1] = 0;
        stopFlip();
        fallen = wasUp = false;
        air = 0;
      },

      /** The camera comes close: from now on the fine mesh, already in the middle of the same step. */
      win() { if (fresh) swap(near); },

      /** All meshes at once, for the frame that takes them to the graphics chip before the race. */
      showAll(on) {
        if (fresh) { near.group.visible = on || body === near; far.group.visible = on || body === far; }
        pack.group.visible = on;
        if (on) pack.group.scale.setScalar(1);
      },
      dispose() { pack.dispose(); if (fresh) { far.dispose(); near.dispose(); } },
    };
  }

  window.SH_RUNNER_FIGURES = { preload, load, create };
})();
