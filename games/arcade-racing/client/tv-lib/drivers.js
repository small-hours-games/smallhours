// Small Hours Racing: who drives. The avatar of each player, and a robot in each computer car, sits behind
// the wheel and climbs on the car when it has won. TV only; cars.js asks for a driver for every car it builds.
//
// One draw call per car: the character's light mesh without what the car hides, with the steering wheel, the dark
// inside of the car and (in the open racer) a helmet in the same mesh. Cars far away get a rough copy of a few
// hundred triangles, and no driver at all where nobody could see one. Nothing here is read by the race.
// No character file: the car looks as it did before there were drivers.
(function () {
  'use strict';

  const ROBOTS = ['Nova-7', 'Glitch', 'Prof. Byte', 'Turbo', 'Echo'];
  // In metres of the car, left is +x. at: the middle of the neck line, sideways and along; belt: lower edge of the windows;
  // roof: under it; lean: how far the head hangs out; floor: the dark inside, [z, half width, y]; stand: where the winner dances.
  // sill: the outer hand rests there instead of on the wheel.
  const SEATS = {
    comet: { at: [0.6, -0.36], belt: 0.78, roof: 1.44, lean: 0.62, sill: [0.97, 0.86, -0.02], floor: [[-1.35, 0.6, 0.87], [-0.35, 0.64, 0.81], [0.62, 0.6, 0.77]], stand: [0, 1.17, -0.42] },
    pickup: { at: [0.32, 0.02], belt: 1.0, roof: 1.65, floor: [[-0.38, 0.74, 1.01], [0.25, 0.74, 1.04], [0.75, 0.7, 1.09]], stand: [0, 0.71, -1.25], sill: [0.95, 1.06, 0.3] },
    rally: { at: [0.3, -0.5], belt: 0.97, roof: 1.62, floor: [[-1.55, 0.68, 1.05], [-0.4, 0.72, 1.0], [0.65, 0.66, 1.0]], stand: [0, 1.7, -0.7] },
    muscle: { at: [0.3, -0.62], belt: 0.9, roof: 1.35, floor: [[-1.4, 0.66, 0.99], [-0.45, 0.72, 0.93], [0.42, 0.66, 0.93]], stand: [0, 1.38, -0.42] },
    racer: { at: [0, -0.06], open: true, stand: [0, 1.0, -0.12] },
    van: { at: [0.74, 0.42], belt: 0.95, roof: 1.74, lean: 0.62, floor: [[-1.75, 0.74, 0.95], [0, 0.8, 0.95], [1.4, 0.7, 0.95]], stand: [0.12, 2.06, -0.35], sill: [0.98, 0.99, 0.62] },
  };
  const NEAR = 12, GONE = 35, SMALL = 10, HOP_S = 0.55, WHEEL_R = 0.19, STAND = 1, LIMBS = ['armL', 'armR', 'legL', 'legR'];
  const COPIED = [['nor', 'normal'], ['tint', 'tint'], ['skin', 'skin'], ['matA', 'matA'], ['matB', 'matB']];
  const LEGS = /^(hips|leg|knee|foot|side\d|arm\d|flame)/, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /** Three or four players: small pictures, and every driver is drawn in each. They are posed less often, and
   *  behind windows only those close by are drawn; an open car always shows who drives. */
  const crowded = () => people > 2;

  let all = [], warm = false, round = 0, people = 0;          // the drivers of this race; round: goes up when a race is left

  /** The avatar of a player, or a robot. */
  function nameOf(car) {
    if (car.bot) return ROBOTS[(Number(/\d+$/.exec(car.id)?.[0]) || 0) % ROBOTS.length];
    const s = typeof state === 'undefined' ? null : state;
    return s?.playerAvatars?.[car.id] || s?.players?.find(p => p.playerId === car.id)?.avatar || ROBOTS[0];
  }
  /** Fetches the files, so that they are here when the cars are built. Safe to call at any time, more than once. */
  function preload(ids = []) {
    for (const who of [...ids.map(id => nameOf({ id })), ...ROBOTS]) window.SH?.character?.load(null, who);
  }

  // --- The mesh ---------------------------------------------------------------------------------------------
  /** Corners and triangles of one mesh in the making. */
  const list = () => ({ pos: [], nor: [], tint: [], skin: [], matA: [], matB: [], index: [] });
  function corner(m, p, n, tint, skin, kind) {
    m.pos.push(p[0], p[1], p[2]); m.nor.push(n[0] * 127, n[1] * 127, n[2] * 127, 0); m.tint.push(tint[0], tint[1], tint[2], tint[3]);
    m.skin.push(skin[0], skin[1], skin[2], 0); m.matA.push(...kind.a); m.matB.push(...kind.b);
    return m.pos.length / 3 - 1;
  }
  const look = name => { const S = window.SH.characterSkin, k = S.kinds([S.KINDS.findIndex(x => x[0] === name)]); return { a: Array.from(k.matA), b: Array.from(k.matB) }; };
  const rgb = (hex, ao = 255) => [hex >> 16 & 255, hex >> 8 & 255, hex & 255, ao];

  /** What the character is made of, once per driver: the parts a car can show, and what is needed to fit them in. */
  function measure(c) {
    const g = c.mesh.geometry, A = {}, names = Object.keys(c.bones);
    for (const k of ['position', 'normal', 'tint', 'skin', 'matA', 'matB']) A[k] = g.attributes[k].array;
    const n = A.position.length / 3, main = new Array(n), under = {};
    // A pony-tail hangs on the head, a tail on the hips: only the first is seen in a car.
    for (const name of names) { let up = name; while (/^tail/.test(up)) up = c.from[up]; under[name] = up; }
    let low = 9, high = -9, wide = 0, back = 9;
    const top = [];
    for (let i = 0; i < n; i++) {
      const s = i * 4, name = names[A.skin[s + 2] >= 128 ? A.skin[s] : A.skin[s + 1]];
      main[i] = under[name] || name;
      if (main[i] !== 'head' || /^tail/.test(name)) continue;
      const [x, y, z] = A.position.subarray(i * 3, i * 3 + 3);
      low = Math.min(low, y); high = Math.max(high, y); wide = Math.max(wide, Math.abs(x)); back = Math.min(back, z); top.push(y);
    }
    top.sort((a, b) => a - b);
    const eye = c.eyes?.[0], most = top[Math.floor(top.length * 0.93)] ?? c.size.height;
    // Hats, horns and crowns do not count for the size: under a roof they are pressed flat.
    const cap = eye ? Math.min(high, Math.max(eye.at[1] + 0.22, most)) : high;
    return { A, n, main, index: g.index.array, low: Math.max(low, c.rest.head.y - 0.06), cap, wide, back, eye };
  }

  /** The same surface with far fewer corners: all corners in a small cube become one. */
  function rough(m, most) {
    const n = m.pos.length / 3, to = new Uint16Array(n), tris = m.index.length;
    for (let size = 0.085; ; size *= 1.22) {
      const first = new Map(), index = [], step = k => Math.round(m.pos[k] / size) + 256;                  // one number for cube and bone: a string each took 30 ms
      for (let i = 0; i < n; i++) {
        const s = i * 4, key = ((step(i * 3) * 512 + step(i * 3 + 1)) * 512 + step(i * 3 + 2)) * 64 + (m.skin[s + 2] > 127 ? m.skin[s] : m.skin[s + 1]), was = first.get(key);
        if (was === undefined) { first.set(key, i); to[i] = i; } else to[i] = was;
      }
      for (let t = 0; t < tris; t += 3) { const a = to[m.index[t]], b = to[m.index[t + 1]], d = to[m.index[t + 2]]; if (a !== b && b !== d && a !== d) index.push(a, b, d); }
      if (index.length / 3 <= most || size > 0.5) return index;
    }
  }

  /** The driver for one car model: { geometry, near, far, seat, scale }. */
  function fit(THREE, d, model) {
    const S = SEATS[model], M = d.m, c = d.c, open = !!S.open, N = Object.keys(c.bones).length;
    const tall = M.cap - M.low, scale = open ? Math.min(0.62, 0.46 / tall, 0.4 / M.wide) : Math.min(0.72, (S.roof - S.belt - 0.02) * (S.roof - S.belt < 0.5 ? 1.12 : 0.8) / tall, 0.33 / M.wide);
    const seat = [S.at[0], open ? 1.02 - c.rest.armR.y * scale : S.roof - 0.03 - M.cap * scale, S.at[1]];
    const out = list(), to = new Int32Array(M.n).fill(-1), into = (x, y, z) => [(x - seat[0]) / scale, (y - seat[1]) / scale, (z - seat[2]) / scale];
    const belt = open ? 0.72 : S.belt - 0.1, ears = c.rest.head.y + 0.1;
    // Which bones never show in this car, and which only above the belt.
    const never = new Map();
    for (const name of new Set(M.main)) never.set(name, LEGS.test(name) || (!open && /^wing/.test(name)) ? 2 : /^(arm|elbow|hand|fingers)/.test(name) ? 0 : 1);
    const hide = new Uint8Array(M.n);
    for (let i = 0; i < M.n; i++) { const h = never.get(M.main[i]); hide[i] = h === 2 || (h === 1 && M.A.position[i * 3 + 1] * scale + seat[1] < belt) ? 1 : 0; }
    for (let t = 0; t < M.index.length; t += 3) {
      const tri = [M.index[t], M.index[t + 1], M.index[t + 2]];
      if (hide[tri[0]] && hide[tri[1]] && hide[tri[2]]) continue;
      for (const i of tri) {
        if (to[i] < 0) {
          const p = i * 3, s = i * 4;
          let y = M.A.position[p + 1];
          if (!open && !S.lean && y > M.cap && y > ears) y = M.cap + (y - M.cap) * 0.06;
          to[i] = out.pos.length / 3;
          out.pos.push(M.A.position[p], y, M.A.position[p + 2]);
          for (const [k, a] of COPIED) out[k].push(M.A[a][s], M.A[a][s + 1], M.A[a][s + 2], M.A[a][s + 3]);
        }
        out.index.push(to[i]);
      }
    }
    if (open && M.eye) helmet(out, c, M, to);
    const few = rough(out, 300);
    const from = out.index.length;
    steering(out, N + 1);
    const wheelEnd = out.index.length;
    if (S.floor) inside(out, S.floor, into, N);
    const g = new THREE.BufferGeometry(), index = out.index.concat(few, out.index.slice(wheelEnd));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(out.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(out.nor), 4, true));
    for (const k of ['tint', 'matA', 'matB']) g.setAttribute(k, new THREE.BufferAttribute(new Uint8Array(out[k]), 4, true));
    g.setAttribute('skin', new THREE.BufferAttribute(new Uint8Array(out.skin), 4));
    g.setIndex(index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.6);
    return { model, S, geometry: g, near: out.index.length, far: index.length - out.index.length, seat, scale, body: from };
  }

  /** A racing helmet round the head: open in front, and whatever stands out of it (ears, horns, eyes of a frog) stays out. */
  function helmet(m, c, M, to) {
    const pts = [];
    for (let i = 0; i < M.n; i++) if (M.main[i] === 'head' && M.A.matB[i * 4 + 3] < 128) pts.push([Math.abs(M.A.position[i * 3]), M.A.position[i * 3 + 1], M.A.position[i * 3 + 2]]);
    const eye = M.eye, stalks = eye.at[1] > M.cap - 0.08 || pts.length < 20;                  // eyes on top of the head
    const brow = stalks ? eye.at[1] - eye.size[1] * 1.1 : eye.at[1] + eye.size[1] * 0.85;
    const upper = pts.filter(p => p[1] > c.rest.head.y + 0.12 && p[1] <= M.cap + 0.02 && p[2] < eye.at[2]), share = (k, q) => { const v = upper.map(p => p[k]).sort((a, b) => a - b); return v[Math.floor((v.length - 1) * q)] ?? 0; };
    let rx = Math.min(0.36, share(0, 0.9)) + 0.035;
    const back = share(2, 0.06), front = eye.at[2] + 0.03, top = Math.max(M.cap, brow + 0.09) + 0.03, nape = Math.max(c.rest.head.y + 0.1, brow - 0.32);
    const mid = [0, (top + nape) / 2 - 0.02, (back + front) / 2];
    let ry = top - mid[1], rz = (front - back) / 2 + 0.035;
    // As big as it must be for the head to fit: only a few hairs may stick out.
    const out = upper.filter(p => p[1] > nape + 0.05).map(p => Math.hypot(p[0] / rx, (p[1] - mid[1]) / ry, (p[2] - mid[2]) / rz)).sort((a, b) => a - b), grow = clamp((out[Math.floor(out.length * 0.9)] ?? 1) * 1.02, 1, 1.35);
    rx *= grow; ry *= 1 + (grow - 1) * 0.6; rz *= grow;
    const head = Object.keys(c.bones).indexOf('head');
    /** How high the edge is on the side f looks to: 1 front, -1 back. */
    const edgeAt = f => { const k = clamp((f + 0.05) / 0.75, 0, 1); return nape + (brow - nape) * k * k * (3 - 2 * k); };
    // Fur and hair that would come through the shell are pressed under it; a crown or a horn goes far out and stays.
    for (let i = 0; i < M.n; i++) {
      if (to[i] < 0 || M.main[i] !== 'head' || M.A.matB[i * 4 + 3] > 128) continue;
      const o = to[i] * 3, x = m.pos[o], y = m.pos[o + 1] - mid[1], z = m.pos[o + 2] - mid[2], k = Math.hypot(x / rx, y / ry, z / rz);
      const above = m.pos[o + 1] - edgeAt(z / (Math.hypot(x, z) || 1)), fit = 0.9;
      if (k < fit || k > 1.24 || above < -0.1) continue;
      m.pos[o] = x * fit / k; m.pos[o + 1] = mid[1] + y * fit / k; m.pos[o + 2] = mid[2] + z * fit / k;
    }
    const shell = look('paint'), lip = look('rubber'), yellow = rgb(0xfacc15), white = rgb(0xf8fafc), dark = rgb(0x1c2740), skin = [head, head, 255], N = 14, rows = [];
    // Rows from the edge to the top. The edge runs over the brow in front and down to the nape behind.
    for (let j = 0; j <= 4; j++) {
      const row = [];
      for (let i = 0; i < N; i++) {
        const a = i / N * 2 * Math.PI, f = Math.cos(a), e = Math.asin(clamp((edgeAt(f) - mid[1]) / ry, -0.95, 0.95)), b = e + (Math.PI / 2 - e) * j / 4;
        const n = [Math.sin(a) * Math.cos(b), Math.sin(b), f * Math.cos(b)], p = [mid[0] + n[0] * rx, mid[1] + n[1] * ry, mid[2] + n[2] * rz], u = Math.hypot(n[0] / rx, n[1] / ry, n[2] / rz);
        row.push({ p, n: [n[0] / rx / u, n[1] / ry / u, n[2] / rz / u] });
      }
      rows.push(row);
    }
    const put = (q, color, kind) => corner(m, q.p, q.n, color, skin, kind);
    for (let j = 0; j < 4; j++) {
      const color = j === 3 ? white : yellow, a = rows[j].map(q => put(q, color, shell)), b = rows[j + 1].map(q => put(q, color, shell));
      for (let i = 0; i < N; i++) { const k = (i + 1) % N; m.index.push(a[i], a[k], b[k]); if (j < 3) m.index.push(a[i], b[k], b[i]); }
    }
    // The lip, turned in: it has thickness.
    const a = rows[0].map(q => put(q, dark, lip)), b = rows[0].map(q => put({ p: q.p.map((v, k) => mid[k] + (v - mid[k]) * 0.9), n: q.n }, dark, lip));
    for (let i = 0; i < N; i++) { const k = (i + 1) % N; m.index.push(b[i], b[k], a[k], b[i], a[k], a[i]); }
  }

  /** The steering wheel, round z, in the middle of its own bone. */
  function steering(m, bone) {
    const skin = [bone, bone, 255], rubber = look('rubber'), metal = look('metal'), dark = rgb(0x111a30), grey = rgb(0xcbd5e1), N = 12, ring = [];
    for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) {
      const a = i / N * 2 * Math.PI, b = k / 3 * 2 * Math.PI + Math.PI, r = WHEEL_R + Math.cos(b) * 0.024, n = [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)];
      ring.push(corner(m, [Math.cos(a) * r, Math.sin(a) * r, Math.sin(b) * 0.024], n, i === 3 ? rgb(0xfacc15) : dark, skin, rubber));       // a yellow mark on top shows how it is turned
    }
    for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) { const a = ring[i * 3 + k], b = ring[(i + 1) % N * 3 + k], c = ring[(i + 1) % N * 3 + (k + 1) % 3], d = ring[i * 3 + (k + 1) % 3]; m.index.push(a, b, c, a, c, d); }
    for (const a of [0, Math.PI, -Math.PI / 2]) {
      const u = [Math.cos(a), Math.sin(a)], q = [[0, 0.03], [WHEEL_R, 0.02], [WHEEL_R, -0.02], [0, -0.03]].map(([r, w]) => corner(m, [u[0] * r - u[1] * w, u[1] * r + u[0] * w, 0], [0, 0, -1], grey, skin, metal));
      m.index.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }

  /** The dark inside of a closed car, so that nobody sees the road through the windows. */
  function inside(m, strip, into, bone) {
    const kind = look('rubber'), dark = rgb(0x1c2740), rows = strip.map(([z, w, y]) => [w, -w].map(x => corner(m, into(x, y, z), [0, 1, 0], dark, [bone, bone, 255], kind)));
    for (let i = 0; i < rows.length - 1; i++) { const [a, b] = rows[i], [c, d] = rows[i + 1]; m.index.push(a, b, d, a, d, c); }
  }

  // --- One driver ---------------------------------------------------------------------------------------------
  function hire(THREE, car) {
    const d = { car, who: nameOf(car), c: null, old: null, m: null, fits: {}, now: null, seat: null, look: null, near: 0, out: 0, since: 0, posed: false, steer: 0, lean: 0, push: 0, hit: 0, u: 0, tick: car.index || 0, V: Array.from({ length: 5 }, () => new THREE.Vector3()), Q: new THREE.Quaternion(), M: new THREE.Matrix4(), pose: { dt: 0, free: LIMBS, lookX: 0, lookY: 0, bump: 0, bumpZ: 1 }, glad: { dt: 0, mood: 'win', air: 0 } };
    const mine = round;
    all.push(d);
    if (!car.bot) people += 1;
    window.SH.character.load(THREE, d.who, 0).then(kind => {
      if (mine !== round) return;                       // the race was left while the file came
      if (kind.fallback) { d.old = kind.create({ far: true }); d.old.group.visible = false; } else { d.c = kind.create({ far: true }); d.full = d.c.mesh.geometry; d.m = measure(d.c); }
      if (d.look) sit(THREE, d, d.look, d.model);
    }).catch(err => console.warn('[racing] no driver:', err));
    return d;
  }

  function sit(THREE, d, carLook, model) {
    d.look = carLook; d.model = model;
    if (d.old) { carLook.body.add(d.old.group); return; }
    if (!d.c) return;
    const f = d.now = d.fits[model] ||= fit(THREE, d, model);
    d.c.mesh.geometry = f.geometry;
    d.c.group.position.set(...f.seat); d.c.group.rotation.set(0, 0, 0); d.c.group.scale.setScalar(f.scale);
    carLook.body.add(d.c.group);
    carLook.driver = true;
  }

  /** Called by cars.js for every car it builds; Gives the car its driver, at once or when the file is here. */
  function seat(THREE, car, model, carLook) {
    if (!window.SH?.character || !window.SH.characterSkin || !car?.id) return;
    if (!warm) {
      // The shader is made with all the others, before the race, even when the files come late.
      warm = true;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
      const proxy = new THREE.Mesh(g, window.SH.characterSkin.material(THREE, {}));
      proxy.visible = false;
      carLook.body.add(proxy);
    }
    const d = all.find(x => x.car === car) || hire(THREE, car);
    sit(THREE, d, carLook, model);
    carLook.drive = (dt, now) => { if (d.look !== carLook) sit(THREE, d, carLook, model); update(THREE, d, dt, now); };
    carLook.view = far => view(d, far);
  }

  /** Does this one climb on the car? The winner of the race, and the best of several people. */
  function hasWon(d) {
    const { car } = d;
    if (!car.finished) return false;
    if (car.place === 1) return true;
    const rivals = car.bot ? [] : all.filter(x => !x.car.bot);
    return rivals.length > 1 && rivals.every(x => x === d || !x.car.finished || x.car.finished > car.finished);
  }

  function update(THREE, d, dt, car) {
    if (!d.out && hasWon(d)) climb(d);
    const side = clamp(car.r * car.u / 22, -1, 1), ease = 1 - Math.exp(-dt * 7);           // left is positive
    d.lean += (side - d.lean) * ease;
    d.push += (clamp(car.ax / 14, -1, 1) - d.push) * ease;
    d.steer += (clamp(car.steer, -1, 1) - d.steer) * (1 - Math.exp(-dt * 16));
    if (d.out) return dance(d, dt);
    if (!d.c || !d.now) return;
    d.since += dt;
    if (dt > 0 && (d.u - car.u) / dt > 45 && d.hit < -0.6) d.hit = 0.05;                    // that was a wall
    d.u = car.u; d.hit -= dt;
    // They take turns: a person is posed every second picture, a robot every third, both less often far away or in a crowd. The car itself moves in every one.
    const every = d.near > (crowded() ? SMALL : GONE) ? 30 : d.near > 25 ? 6 : crowded() ? (car.bot ? 8 : 3) : car.bot ? 3 : 2;
    d.near = 999;                                            // view() finds the nearest camera again
    if (++d.tick % every && d.posed) return;
    d.posed = true;
    const { c, pose, V, Q, now: { S, seat: at, scale } } = d, b = c.bones, lean = d.lean;
    pose.dt = Math.min(0.1, d.since); d.since = 0;
    pose.bump = d.hit > 0 ? 0.7 : 0; if (d.hit > 0) d.hit = 0;
    pose.lookY = lean * 0.55 + d.steer * -0.15; pose.lookX = d.push * -0.12;
    if (S.sill) pose.lookY -= (S.lean || 0) * 0.2;
    c.animate(pose);
    // The body goes with the car, the head into the turn.
    b.spine.rotation.z += -0.10 * lean - (S.lean || 0) * 0.5; b.spine.rotation.x += 0.05 - 0.10 * d.push;
    b.chest.rotation.z += -0.12 * lean - (S.lean || 0) * 0.5; b.chest.rotation.x -= 0.06 * d.push;
    b.neck.rotation.z += -0.12 * lean + (S.lean || 0) * 0.4; b.head.rotation.z += -0.17 * lean + (S.lean || 0) * 0.35;
    // Hands on the wheel, and they turn with it.
    const turn = d.steer * 1.25, tilt = 0.42, cy = c.rest.armR.y - 0.03, cz = 0.4, C = Math.cos(tilt), T = Math.sin(tilt);
    for (let k = 0; k < 2; k++) {
      const limb = k ? 'armR' : 'armL', a = (k ? 0.3 : Math.PI - 0.3) + turn, x = Math.cos(a), y = Math.sin(a);
      if (k && S.sill) V[0].set((S.sill[0] - at[0]) / scale, (S.sill[1] - at[1]) / scale, (S.sill[2] - at[2]) / scale);
      else V[0].set(x * WHEEL_R, cy + y * C * WHEEL_R, cz + y * T * WHEEL_R);
      if (k && S.sill) V[1].set(0, 0.25, 1); else V[1].set(-y, x * C, x * T).multiplyScalar(k ? 1 : -1);
      c.hold(limb, V[0], Q.setFromUnitVectors(V[2].set(0, 1, 0), V[1].normalize()));
    }
    c.update();
    // The wheel is a bone of its own behind the character's.
    const rows = c.material.uniforms.uBones.value, o = (Object.keys(b).length + 1) * 12, s = Math.sin(turn), q = Math.cos(turn);
    rows[o] = q; rows[o + 1] = -s; rows[o + 2] = 0; rows[o + 3] = 0;
    rows[o + 4] = s * C; rows[o + 5] = q * C; rows[o + 6] = -T; rows[o + 7] = cy;
    rows[o + 8] = s * T; rows[o + 9] = q * T; rows[o + 10] = C; rows[o + 11] = cz;
  }

  const JOY = [1, 2, 0];                 // fists, a dance, and only then jumps: the car is not the ground
  function climb(d) {
    const f = d.old || d.c;
    if (!f || !d.look) return;
    d.out = 0.001;
    d.from = d.old ? [0, 0, 0, STAND] : [...d.now.seat, d.now.scale];
    d.to = [...SEATS[d.model].stand, STAND * Math.min(1, 1.75 / f.size.height)];
    if (d.c) { d.c.mesh.geometry = d.full; LIMBS.forEach(l => d.c.loosen(l)); }
    f.group.visible = true;
  }
  /** Out of the seat with a jump, and then for joy on top of the car, with its face to whoever comes behind. */
  function dance(d, dt) {
    const f = d.old || d.c, g = f.group, t = Math.min(1, (d.out += dt) / HOP_S), k = t * t * (3 - 2 * t);
    g.position.set(...[0, 1, 2].map(i => d.from[i] + (d.to[i] - d.from[i]) * k)); g.position.y += Math.sin(t * Math.PI) * 0.7;
    g.scale.setScalar(d.from[3] + (d.to[3] - d.from[3]) * k);
    g.rotation.set(0, Math.PI * k, -0.12 * d.lean);
    d.glad.dt = dt; d.glad.variant = JOY[Math.floor(d.out / 3.4) % 3]; d.glad.air = t < 1 ? Math.sin(t * Math.PI) : 0;
    f.animate(d.glad);
  }

  /** Just before one player's picture is drawn: metres from that camera to the car. Answers how clear the windows are, 0..1. */
  function view(d, far) {
    d.near = Math.min(d.near, far);
    if (d.out) { (d.old || d.c).group.visible = far < 140; return 0; }
    if (!d.c || !d.now) return 0;
    const g = d.now.geometry, gone = crowded() && !d.now.S.open ? SMALL : GONE, on = far < gone;
    d.c.group.visible = on;
    if (!on) return 0;
    if (far < (crowded() ? 8 : NEAR)) g.setDrawRange(0, d.now.near); else g.setDrawRange(d.now.near, d.now.far);
    return clamp((gone - far) / (gone / 4), 0, 1);
  }

  /** After the race. What is on the stage goes with the stage; the shapes for other cars that were tried on go here. */
  function close() {
    for (const d of all) for (const f of Object.values(d.fits)) if (d.c.mesh.geometry !== f.geometry) f.geometry.dispose();
    all = []; warm = false; round += 1; people = 0;
  }

  window.SH_RACE_DRIVERS = { preload, seat, close, SEATS, ROBOTS, get all() { return all; } };
})();
