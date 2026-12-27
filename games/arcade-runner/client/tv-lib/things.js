// Midnight Runner: what the runners meet on the road. What it looks like is in things-models.js, its shaders and the
// workshop in things-kit.js. Here it is put on the road: which look, where, how it bobs, turns and flies away.
//
// All things of one look are ONE draw call: place() writes down where each thing is, and update() sends it to the
// graphics chip, one small list per look. Halos and contact shadows are one draw call each for everything together.
// Everything is made before the race; a thing on the road is only a set of numbers (its "mesh", from a pool).
(function () {
  'use strict';
  const { ROOF, LANE_W } = window.SH_RUNNER_RACE;
  const POOL = { barrier: 16, truck: 18, ramp: 10, wall: 16, slider: 8, barrel: 12, trampoline: 8, gem: 72, letter: 6, beam: 12, tram: 4, power: 5, finish: 1 };
  const FLY = 6;                // so many can tumble away at once
  const HALOS = 72, SHADOWS = 160, TWO_PI = Math.PI * 2;
  const TALL = { wall: 1, beam: 1, tram: 1 };
  const FAR = 118;              // further out the haze has all of it

  function create(THREE, kit) {
    const K = window.SH_RUNNER_THINGKIT, MODELS = window.SH_RUNNER_MODELS, looks = MODELS.build(THREE, kit), mats = K.materials(THREE, kit);
    const parts = [], all = [];  // every draw call; every look
    const srgb = hex => { const c = kit.srgb(hex); return [c.r, c.g, c.b]; };

    function layer(model, material, cap, order) {
      const { g, buf } = model.build(cap, K.STRIDE), mesh = new THREE.Mesh(kit.own(g), material);
      mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false;
      kit.scene.add(mesh);
      const p = { mesh, g, buf, a: buf.array, n: 0, cap, range: { start: 0, count: 0 } };
      parts.push(p);
      return p;
    }
    for (const type in looks) for (const look of looks[type]) {
      const cap = POOL[type] + (type === 'gem' ? 0 : FLY);
      look.type = type; look.halos = look.halos || [];
      look.body = layer(look.m, look.jewel ? mats.jewel : look.turns ? mats.turning : mats.solid, cap, 0);
      if (look.decal) look.flat = layer(look.decal, mats.decal, cap, 4);
      if (look.add) look.shine = layer(look.add, mats.light, cap, 6);
      for (const h of look.halos) h.push(srgb(h[4]));
      look.m = look.decal = look.add = null;
      all.push(look);
    }
    // A flat shape for each halo and shadow: iPos and iRot as in things-kit.js
    function field(points, index, cap, material, order) {
      const g = new THREE.InstancedBufferGeometry(), buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 8), 8);
      buf.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3)); g.setIndex(index);
      g.setAttribute('iPos', new THREE.InterleavedBufferAttribute(buf, 4, 0)); g.setAttribute('iRot', new THREE.InterleavedBufferAttribute(buf, 4, 4));
      g.instanceCount = 0;
      const mesh = new THREE.Mesh(kit.own(g), material);
      mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false;
      kit.scene.add(mesh);
      const p = { mesh, g, buf, a: buf.array, n: 0, cap, range: { start: 0, count: 0 } };
      parts.push(p);
      return p;
    }
    // A halo is three rings of ten corners, brightest in the middle (position.z is how bright)
    const HP = [0, 0, 1], HI = [], RING = [[0.22, 0.52], [0.52, 0.16], [1, 0]];
    for (const [r, b] of RING) for (let i = 0; i < 10; i++) HP.push(Math.cos(i / 10 * TWO_PI) * r, Math.sin(i / 10 * TWO_PI) * r, b);
    for (let i = 0; i < 10; i++) { const j = (i + 1) % 10; HI.push(0, 1 + i, 1 + j); for (const o of [1, 11]) HI.push(o + i, o + 10 + i, o + 10 + j, o + i, o + 10 + j, o + j); }
    const halos = field(HP, HI, HALOS, mats.halo, 6);
    // A shadow is a dark middle with a soft rim (position.y is how dark)
    const SP = [], SI = [], E = 0.001;
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) SP.push(x * E, 1, z * E);
    for (const [x, z] of [[-E, -1], [E, -1], [0.72, -0.72], [1, -E], [1, E], [0.72, 0.72], [E, 1], [-E, 1], [-0.72, 0.72], [-1, E], [-1, -E], [-0.72, -0.72]]) SP.push(x, 0, z);
    SI.push(0, 1, 2, 0, 2, 3, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 7, 1, 7, 8, 1, 8, 2, 2, 8, 9, 2, 9, 10, 2, 10, 11, 2, 11, 3, 3, 11, 12, 3, 12, 13, 3, 13, 14, 3, 14, 0, 0, 14, 15, 0, 15, 4);
    const shadows = field(SP, SI, SHADOWS, mats.shadow, 4.5);

    // --- What is on the road
    const thing = () => ({ look: looks.gem[0], on: false, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, size: 1, tall: 1, lean: 0, lamp: 1, hit: 0, phase: 0, floor: 0, from: 0, fly: 0, vx: 0, vy: 0, vz: 0, spin: 0, slot: -1, seen: false });
    const free = Array.from({ length: 200 }, thing), live = [], flying = Array.from({ length: FLY }, thing);
    let clock = 0, flyAt = 0;

    function put(p, t, x, y, z, rx, ry, rz, size) {
      if (p.n >= p.cap) return;
      const a = p.a, o = p.n++ * 12;
      a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = t.phase; a[o + 4] = rx; a[o + 5] = ry; a[o + 6] = rz; a[o + 7] = size; a[o + 8] = t.tall; a[o + 9] = t.lean; a[o + 10] = t.lamp; a[o + 11] = t.hit;
    }
    function spot(p, x, y, z, w, a, b, c, d) {
      if (p.n >= p.cap) return;
      const q = p.a, o = p.n++ * 8;
      q[o] = x; q[o + 1] = y; q[o + 2] = z; q[o + 3] = w; q[o + 4] = a; q[o + 5] = b; q[o + 6] = c; q[o + 7] = d;
    }
    function draw(t) {
      const look = t.look, type = look.type;
      if (t.z < -FAR - (type === 'finish' ? 30 : 0)) return;
      put(look.body, t, t.x, t.y, t.z, t.rx, t.ry, t.rz, t.size);
      if (t.fly > 0) return;
      const up = t.y < -0.05;                            // sinking out of the way: nothing of it stays on the road
      if (look.flat && !up) put(look.flat, t, type === 'slider' ? (t.from + 0.5) * LANE_W : t.x, 0, t.z, 0, 0, 0, 1);
      if (look.shine && !up) put(look.shine, t, t.x, t.y, t.z, 0, 0, 0, type === 'power' ? 1 + Math.sin(clock * 4 + t.phase) * 0.05 : 1);
      const hs = look.halos;
      if (t.z > -90 && t.z < 6 && !up) for (let i = 0; i < hs.length; i++) {
        const h = hs[i], c = h[h.length - 1], code = h.length > 6 ? h[5] : 0, beat = (clock + t.phase) * 1.6 % 1;
        const k = code === K.CODE.BLINK_A ? (beat >= 0.5 ? 0.75 : 0) : code === K.CODE.BLINK_B ? (beat < 0.5 ? 0.75 : 0) : code === K.CODE.HEAD ? 0.35 + 0.65 * t.lamp : 0.62;
        if (k > 0) spot(halos, t.x + h[0], t.y + h[1], t.z + h[2], h[3], c[0] * k, c[1] * k, c[2] * k, 0);
      }
      const s = look.shadow;
      if (s) { if (!up) spot(shadows, t.x, 0.02, t.z + s[2], 0, s[0], s[1], s[3], 0.38); }
      else if (type !== 'finish' && t.floor >= 0 && t.z < 4) { const r = type === 'gem' ? 0.16 : 0.34; spot(shadows, t.x, t.floor + 0.03, t.z, 0, r, r * 0.8, 0.42, 0.34); }
      // Now and then a gem sends a glint: a small star of light on its shoulder
      if (type === 'gem' && t.z > -60 && t.z < 3) { const g = Math.sin(clock * 3.1 + t.phase * 2.3); if (g > 0.55) { const k = (g - 0.55) * 2.2; spot(halos, t.x + 0.2, t.y + 0.26, t.z + 0.4, 0.2 + k * 0.4, k, k, k, 0); } }
    }
    function send() {
      for (let i = 0; i < parts.length; i++) parts[i].n = 0;
      for (let i = 0; i < live.length; i++) if (live[i].on) draw(live[i]);
      for (let i = 0; i < FLY; i++) if (flying[i].fly > 0) draw(flying[i]);
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        p.g.instanceCount = p.n;
        p.mesh.visible = p.n > 0;
        if (p.n) { p.range.count = p.n * p.buf.stride; p.buf.updateRanges.length = 0; p.buf.updateRanges.push(p.range); p.buf.needsUpdate = true; }
      }
    }
    /** What was run into, or smashed, tumbles away up the road. */
    function kick(it, r, hard) {
      const t = it.mesh;
      if (!t || !t.look || it.type === 'truck' || it.type === 'tram' || it.type === 'ramp') return;
      const f = flying[flyAt = (flyAt + 1) % FLY], side = Math.sign(t.x - (r ? r.x : 0)) || (it.id % 2 ? 1 : -1);
      f.look = t.look; f.x = t.x; f.y = Math.max(0, t.y); f.z = Math.min(t.z, -0.5); f.rx = t.rx; f.ry = 0; f.rz = 0; f.size = 1; f.tall = 1; f.lean = 0; f.lamp = 0; f.hit = 1; f.phase = t.phase; f.from = 0;
      f.fly = hard ? 1.1 : 0.8; f.vx = side * (hard ? 7 : 4); f.vy = hard ? 11 : 7; f.vz = hard ? -26 : -12; f.spin = hard ? 9 : 5;
    }

    return {
      POOL,
      /** The picture of one item: it.type, it.idx (letters 0..4), it.power ('shield' | 'jet' | 'magnet'), it.len, it.id */
      take(it) {
        const t = free.pop() || thing(), of = looks[it.type], id = it.id | 0;
        const which = it.type === 'letter' ? (it.idx | 0) % 5 : it.type === 'power' ? Math.max(0, MODELS.POWERS.indexOf(it.power)) : (id * 7 + (id >> 2) * 3) % of.length;
        t.look = of[which]; t.on = true; t.rx = t.ry = t.rz = t.lean = t.hit = 0; t.tall = 1; t.fly = 0; t.phase = id * 0.618 % 4;
        t.lamp = it.type === 'tram' ? 0.4 : 1; t.size = it.type === 'gem' ? (it.high ? 1.12 : 0.92) : 1; t.from = it.from ?? 0; t.seen = false;
        t.floor = it.type === 'gem' || it.type === 'letter' || it.type === 'power' ? (Math.abs(it.y - ROOF - 1) < 0.05 && !it.x ? ROOF : it.y < 2 ? 0 : -1) : 0;
        t.slot = live.length;
        live.push(t);
        return t;
      },
      give(type, t) {
        t.on = false;
        const last = live.pop();
        if (last !== t) { live[t.slot] = last; last.slot = t.slot; }
        free.push(t);
      },
      /** Every frame. z > 0: it has reached the runners. t: seconds. */
      place(it, z, time, dt) {
        const t = it.mesh, type = it.type, x = it.x ?? it.lane * LANE_W;
        t.on = it.active;
        t.z = z;
        if (type === 'slider') {
          // It leans into its way, and its eyes go ahead of it
          const v = t.seen && dt > 0 ? (x - t.x) / dt / 2.6 : 0;
          t.lean += (Math.max(-1, Math.min(1, v)) - t.lean) * Math.min(1, dt * 10);
          t.rz = -t.lean * 0.09; t.ry = t.lean * 0.2; t.from = it.from ?? t.from;
          t.tall = 1 + Math.sin(time * 14 + it.id) * 0.02;
        }
        t.x = x; t.seen = true;
        // What is tall and behind the runners would stand right in front of the camera: it sinks away.
        if (TALL[type]) t.y = -Math.max(0, z - (it.len || 0) - 0.6) * 3.5;
        else if (type === 'barrel') { t.y = 0.55; if (it.rolls) { t.rx = (t.rx + dt * 15) % TWO_PI; t.y += Math.abs(Math.sin(time * 9 + it.id)) * 0.05; } } else if (type === 'gem') { t.y = it.y + Math.sin(time * 3 + it.at * 0.25) * 0.09; t.ry = (time * 2.4 + it.at * 0.12) % TWO_PI; } else if (type === 'letter') { t.y = it.y + 0.15 + Math.sin(time * 2.6 + it.id) * 0.1; t.ry = Math.sin(time * 2.2 + it.id) * 0.5; t.rz = Math.sin(time * 1.7 + it.id) * 0.08; } else if (type === 'power') { t.y = it.y + 0.1 + Math.sin(time * 2.8 + it.id) * 0.12; t.ry = Math.sin(time * 2.2 + it.id) * 0.6; } else if (type === 'finish') t.y = 0;
        else t.y = type === 'truck' || type === 'ramp' ? 0 : it.y || 0;
        if (type === 'tram') t.lamp += ((it.rolls ? 1 : 0.4) - t.lamp) * Math.min(1, dt * 5);
        if (type === 'trampoline' && t.hit > 0) { t.hit = Math.max(0.001, t.hit - dt * 0.8); t.tall = 1 - Math.sin(t.hit * 34) * 0.55 * t.hit; }
      },
      on(what, r, it) {
        if (!it) return;
        if (what === 'smash') kick(it, r, true);
        else if (what === 'hit' || what === 'shieldBreak' || what === 'stumble') kick(it, r, false);
        else if (what === 'bounce' && it.mesh) it.mesh.hit = 1;
      },
      update(dt, sim) {
        clock += dt;
        for (let i = 0; i < FLY; i++) {
          const f = flying[i];
          if (f.fly <= 0) continue;
          f.fly -= dt; f.vy -= 26 * dt;
          f.x += f.vx * dt; f.y += f.vy * dt; f.z += (f.vz + sim.dz / Math.max(dt, 0.001) * 0.35) * dt;
          // Things have no back (nobody sees it on the road), so what flies cartwheels with its face to the camera. A barrel is whole.
          if (f.look.turns) f.rx -= f.spin * dt;
          else f.rx = -0.3 * Math.min(1, (f.from += dt) * 5);
          f.rz -= Math.sign(f.vx) * f.spin * (f.look.turns ? 0.5 : 0.8) * dt;
          f.size = Math.min(1, Math.max(0.01, f.fly * 3));
        }
        send();
      },
      warm(on) {
        if (!on) { send(); return; }
        for (const p of parts) { p.mesh.visible = true; p.g.instanceCount = Math.max(1, p.n); }
      },
    };
  }
  window.SH_RUNNER_THINGS = { create };
})();
