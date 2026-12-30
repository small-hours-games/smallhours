// Small Hours Racing: Snowy Peak. From a wooden village by a frozen lake up to the summit, through an ice
// tunnel, down two hairpins and over a jump. A pink winter evening with northern lights.
//
// Everything that stands still is one mesh per square of 160 m, with the light baked into its colours and one
// small snow texture; what lies behind a camera or in the fog is skipped, and squares far away draw plain houses,
// lamps and fences instead of the detailed ones. Snowflakes and northern lights
// move in their vertex shaders.
(function () {
  'use strict';

  window.SH_RACE_TRACK.MAPS.snow = {
    name: trKey('Snowy Peak'), id: 'snow', label: 'Snowy Peak', width: 16, kerb: 1.1, grass: 7,
    points: [
      [0, 0, 0], [0, 90, 0], [4, 170, 0.5], [44, 238, 3], [118, 256, 8], [186, 228, 13], [252, 232, 18], [300, 284, 22.5], [308, 360, 27.5], [352, 424, 32], [430, 436, 36],
      [500, 398, 37.5], [526, 322, 36], [506, 256, 31.5], [446, 220, 27.5], [388, 196, 26], [362, 164, 25.5], [386, 130, 25], [446, 110, 21.5], [506, 86, 18.5], [530, 50, 18], [502, 16, 17.5],
      [440, -4, 14], [392, -44, 10], [330, -60, 6.3], [296, -60, 5], [274, -60, 5.1], [252, -60, 6.9], [232, -61, 5.4], [212, -63, 3.4], [176, -70, 1.2], [112, -104, 0], [42, -104, 0], [4, -60, 0],
    ],
    // Ice only where the road is nearly straight, and always more than six metres of dry road beside it.
    patches: [
      { from: 0.052, to: 0.068, left: 1, right: 0.1, surface: 'ice' },
      { from: 0.196, to: 0.21, left: -0.1, right: -1, surface: 'ice' },
      { from: 0.3, to: 0.316, left: 1, right: 0.05, surface: 'ice' },
      { from: 0.444, to: 0.458, left: -0.05, right: -1, surface: 'ice' },
      { from: 0.628, to: 0.645, left: 1, right: 0.1, surface: 'ice' },
      { from: 0.787, to: 0.797, left: -0.1, right: -1, surface: 'ice' },
      { from: 0.883, to: 0.895, left: 0.9, right: 0, surface: 'ice' },
    ],
  };

  const TILE = 160, CELL = 12, FAR = 315, HAZE = [90, 320];
  // Metres to where trees and then houses, lamps and fences turn plain, and to where skaters and chimney smoke are left out.
  // With 3 or 4 players a picture is half as high: half the distance looks the same.
  const DETAIL = { near: 24, full: 30, small: 150 }, DETAIL_SMALL = { near: 12, full: 12, small: 80 };
  const TUNNEL = [0.513, 0.537], LAKE = { x: 232, z: 48, r: 56, y: -0.6 };
  const SNOW = 0xf7f8ff, WOOD = [0x9a5a34, 0xb5533c, 0x7a4a32, 0xc98443, 0x4f6f8f], WARM = 0xffc86b, FOG = 0xdcc4e4;
  const FAN = [0x38bdf8, 0xa78bfa, 0xfb7185, 0xfacc15];
  const SUN = [0.52, 0.52, -0.678];
  const get = name => window.SH_RACE_MODELS?.get(name);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ramp = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;

  /** Warm evening sun on one side, blue shade on the other: this is what keeps the snow from being flat white. */
  function light(n, c, glow) {
    if (glow) return [c.r, c.g, c.b];
    const d = n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2], t = ramp(d, -0.12, 0.62), up = n[1] * 0.5 + 0.5;
    return [Math.min(1, c.r * (mix(0.3, 0.98, t) + 0.05 * up)), Math.min(1, c.g * (mix(0.41, 0.86, t) + 0.06 * up)), Math.min(1, c.b * (mix(0.8, 0.84, t) + 0.1 * up))];
  }

  /** Collects lit triangles. frame() sets where the next things stand; their corners run anticlockwise seen from outside. */
  function createBuilder(THREE) {
    const pos = [], col = [], uvs = [], always = [], things = [], c = new THREE.Color();      // things: { far, near } corners of what is there twice
    let idx = always;
    let ox = 0, oy = 0, oz = 0, s = 0, k = 1, size = 1;
    const move = p => { const x = p[0] * size, z = p[2] * size; return [ox + k * x + s * z, oy + p[1] * size, oz - s * x + k * z]; };
    const turned = n => [k * n[0] + s * n[2], n[1], -s * n[0] + k * n[2]];
    function put(p, l, u, v) { pos.push(p[0], p[1], p[2]); col.push(l[0], l[1], l[2]); uvs.push(u, v); return pos.length / 3 - 1; }
    const b = {
      far: false,
      /** Draw the same thing twice: b.far is true for the plain look from afar, false for the full one close by. */
      both(draw) { const t = { far: [], near: [] }; things.push(t); idx = t.near; b.far = false; const out = draw(b); idx = t.far; b.far = true; draw(b); idx = always; b.far = false; return out; },
      near(draw) { const t = { far: [], near: [] }; things.push(t); idx = t.near; draw(b); idx = always; },
      lift(d) { oy += d * size; },
      frame(x, y, z, h, scale) { ox = x; oy = y; oz = z; s = Math.sin(h || 0); k = Math.cos(h || 0); size = scale || 1; return b; },
      /** A corner in world metres with its own normal, for smooth ground. */
      vert(p, n, color, shade) { c.set(color); if (shade) c.multiplyScalar(shade); return put(p, light(n, c), p[0] / 17, p[2] / 17); },
      face(i, j, l) { idx.push(i, j, l); },
      tri(p, q, r, color, glow) {
        p = move(p); q = move(q); r = move(r);
        const ax = q[0] - p[0], ay = q[1] - p[1], az = q[2] - p[2], bx = r[0] - p[0], by = r[1] - p[1], bz = r[2] - p[2];
        const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx], m = Math.hypot(...n) || 1;
        c.set(color);
        const l = light([n[0] / m, n[1] / m, n[2] / m], c, glow), i = put(p, l, 0.008, 0.008);
        put(q, l, 0.008, 0.008); put(r, l, 0.008, 0.008);
        idx.push(i, i + 1, i + 2);
      },
      quad(p, q, r, t, color, glow) { b.tri(p, q, r, color, glow); b.tri(p, r, t, color, glow); },
      /** y is the underside. top: another colour for the upper side (snow lies on everything here). */
      box(x, y, z, w, h, d, color, top, glow) {
        const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y + h;
        b.quad([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], color, glow);
        b.quad([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], color, glow);
        b.quad([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], color, glow);
        b.quad([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], color, glow);
        b.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top ?? color, glow);
      },
      /** A round post or cone from (x, y, z), wide r0 below and r1 above. */
      cone(x, y, z, r0, r1, h, n, color, cap, glow) {
        for (let i = 0; i < n; i++) {
          const a = i / n * 2 * Math.PI, e = (i + 1) / n * 2 * Math.PI, sa = Math.sin(a), ca = Math.cos(a), se = Math.sin(e), ce = Math.cos(e);
          const p = [x + sa * r0, y, z + ca * r0], q = [x + se * r0, y, z + ce * r0], u = [x + se * r1, y + h, z + ce * r1], v = [x + sa * r1, y + h, z + ca * r1];
          if (r1 > 0.001) b.quad(p, q, u, v, color, glow); else b.tri(p, q, u, color, glow);
          if (r1 > 0.001 && cap != null) b.tri(v, u, [x, y + h, z], cap, glow);
        }
      },
      ball(x, y, z, r, color, n, squash, glow) {
        const rows = Math.max(3, Math.round(n * 0.62)), w = squash || 1;
        const at = (i, j) => { const a = i / n * 2 * Math.PI, e = (j / rows - 0.5) * Math.PI; return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]; };
        const ids = [];
        c.set(color);
        for (let j = 0; j <= rows; j++) for (let i = 0; i < n; i++) { const q = at(i, j), t = turned(q); ids.push(put(move([x + q[0] * r, y + q[1] * r * w, z + q[2] * r]), light(t, c, glow), 0.008, 0.008)); }
        for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
          const o = (i + 1) % n, p = ids[j * n + i], q = ids[j * n + o], u = ids[(j + 1) * n + o], v = ids[(j + 1) * n + i];
          if (j) idx.push(p, q, u); if (j < rows - 1) idx.push(p, u, v);
        }
      },
      /** A model from models.js, in this map's light. */
      mesh(model) {
        const from = pos.length / 3;
        for (const v of model.corners) {
          c.setRGB(...v.color, THREE.SRGBColorSpace);
          put(move(v.p), light(turned(v.n), c, v.glow).map(k => k * (v.glow ? 1 : v.light)), 0.008, 0.008);
        }
        for (const i of model.faces) idx.push(from + i);
      },
      /** A model whose front is +x: it looks to +z here, like everything in this file. paint: another colour for `wall` or `body`. front: leave out what looks away from the road. */
      model(name, paint, front) {
        const { corners, faces } = get(name), K = window.SH_RACE_MODELS.KINDS, own = [K.indexOf('wall'), K.indexOf('body')], from = pos.length / 3;
        for (const v of corners) {
          if (paint != null && own.includes(v.kind)) c.set(paint); else c.setRGB(...v.color, THREE.SRGBColorSpace);
          const [x, y, z] = v.p, [e, f, g] = v.n;
          put(move([-z, y, x]), light(turned([-g, f, e]), c, v.glow).map(k => k * (v.glow ? 1 : v.light)), 0.008, 0.008);
        }
        for (let i = 0; i < faces.length; i += 3) { const t = [faces[i], faces[i + 1], faces[i + 2]]; if (!front || t.some(v => corners[v].n[0] > -0.4)) for (const v of t) idx.push(from + v); }
      },
      get empty() { return !pos.length; },
    };
    /** The things in two groups, cut along x or z where it saves most: a group costs its corners times how far it reaches (a camera sees it in full from 15 m around it). */
    function halves() {
      const at = things.filter(t => t.near.length || t.far.length).map(t => { const of = t.near.length ? t.near : t.far, m = [0, 0]; for (const i of of) { m[0] += pos[i * 3] / of.length; m[1] += pos[i * 3 + 2] / of.length; } return { t, m }; });
      let best = { A: at, B: [], cost: Infinity };
      for (const k of [0, 1]) {
        const list = [...at].sort((p, q) => p.m[k] - q.m[k]), n = list.length;
        // The cost of the first i things, and of the rest, in one pass from each end.
        const costs = l => { const lo = [1e9, 1e9], hi = [-1e9, -1e9], out = [0]; let sum = 0; for (const p of l) { sum += p.t.near.length; for (const j of [0, 1]) { lo[j] = Math.min(lo[j], p.m[j]); hi[j] = Math.max(hi[j], p.m[j]); } out.push(sum * (hi[0] - lo[0] + 30) * (hi[1] - lo[1] + 30)); } return out; };
        const first = costs(list), rest = costs([...list].reverse());
        for (let i = 1; i < n; i++) if (first[i] + rest[n - i] < best.cost) best = { A: list.slice(0, i), B: list.slice(i), cost: first[i] + rest[n - i] };
      }
      return { A: best.A.map(p => p.t), B: best.B.map(p => p.t) };
    }
    Object.assign(b, {
      /** screen: colours as the screen shows them, for the land's own shader; else linear ones, for three's materials. */
      geometry(screen) {
        const g = new THREE.BufferGeometry(), n = pos.length / 3;
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        // What is there twice goes in two halves, A and B, so that a camera at one end of a tile gets only that end in full.
        // One unbroken part of the list draws each case: far A, far B, always, near A, near B, always, far A.
        const { A, B } = halves(), far = [A, B].map(h => h.flatMap(t => t.far)), near = [A, B].map(h => h.flatMap(t => t.near)), split = near[0].length && near[1].length;
        const all = [far[0], far[1], always, near[0], near[1], ...(split ? [always, far[0]] : [])].flat(), curve = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
        if (screen) g.setAttribute('tint', new THREE.Uint8BufferAttribute(col.map(v => Math.round(curve(v) * 255)), 3, true));
        else g.setAttribute('color', new THREE.Uint16BufferAttribute(col.map(v => Math.round(v * 65535)), 3, true));
        const a = far[0].length, f = a + far[1].length, l = always.length, m = near[0].length, k = near[1].length;
        /** [first corner, how many]: which half is close by. */
        g.userData.parts = { none: [0, f + l], both: [f, l + m + k], A: [a, f - a + l + m], B: [f + l + m, k + l + a] };
        g.userData.boxes = [A, B].map(h => { const x = new THREE.Box3(), p = new THREE.Vector3(); for (const t of h) for (const i of t.near) x.expandByPoint(p.fromArray(pos, i * 3)); return x; });
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(all, 1) : new THREE.Uint16BufferAttribute(all, 1));
        g.computeBoundingSphere();
        return g;
      },
    });
    return b;
  }

  /** The shape of the land: beside the road as high as the road, further away hills, and a hollow for the lake. */
  function createLand(track) {
    const S = track.samples, near = [];
    for (let i = 0; i < track.count; i += 5) near.push(S[i]);
    const wall = S[0].half + track.kerb + track.grass, spot = { d: 0, y: 0, inside: false };
    /** How far a place is from the middle of the road, the height of the road round it, and whether it is inside the lap. */
    function look(x, z) {
      let sum = 0, y = 0, best = 1e9, inside = false;
      for (let i = 0, j = near.length - 1; i < near.length; j = i++) {
        const p = near[i], q = near[j], d = (x - p.x) ** 2 + (z - p.z) ** 2, w = 1 / ((d + 60) * (d + 60));
        sum += w; y += w * p.y;
        if (d < best) best = d;
        if (p.z > z !== q.z > z && x < (q.x - p.x) * (z - p.z) / (q.z - p.z) + p.x) inside = !inside;
      }
      spot.d = Math.sqrt(best); spot.y = y / sum; spot.inside = inside;
      return spot;
    }
    const waves = (x, z) => 0.5 + 0.25 * Math.sin(x * 0.021 + 1.3 * Math.sin(z * 0.013)) + 0.25 * Math.sin(z * 0.026 + 1.1 * Math.sin(x * 0.017 + 2));
    function height(x, z) {
      const { d, y, inside } = look(x, z), out = ramp(d, wall + 8, 170), n = waves(x, z);
      let h = y + (inside ? out * (12 * n - 2) : out * (18 + 46 * n)) + ramp(d, wall + 6, wall + 26) * ramp(Math.hypot(x - LAKE.x, z - LAKE.z), LAKE.r + 90, LAKE.r + 150) * (1.2 + 1.8 * waves(x * 3.1, z * 3.1));
      h -= 1.3 * (1 - ramp(d, wall + 3, wall + 12));                   // hidden below the road and its ploughed banks
      const e = Math.hypot(x - LAKE.x, z - LAKE.z);
      if (e < LAKE.r + 80) h = mix(LAKE.y - 0.7, h, ramp(e, LAKE.r - 4, LAKE.r + 80));
      return h;
    }
    return { look, height, wall, spot };
  }

  function ground(tiles, track, land) {
    const S = track.samples, xs = S.map(p => p.x), zs = S.map(p => p.z), room = 230;
    const x0 = Math.floor((Math.min(...xs) - room) / CELL), x1 = Math.ceil((Math.max(...xs) + room) / CELL), z0 = Math.floor((Math.min(...zs) - room) / CELL), z1 = Math.ceil((Math.max(...zs) + room) / CELL);
    const W = x1 - x0 + 1, H = [], D = [];
    for (let k = z0; k <= z1; k++) for (let i = x0; i <= x1; i++) { H.push(land.height(i * CELL, k * CELL)); D.push(land.spot.d); }
    const at = (i, k) => H[clamp(k - z0, 0, z1 - z0) * W + clamp(i - x0, 0, W - 1)], ids = new Map();
    const normal = (i, k) => { const nx = at(i - 1, k) - at(i + 1, k), nz = at(i, k - 1) - at(i, k + 1), l = Math.hypot(nx, 2 * CELL, nz); return [nx / l, 2 * CELL / l, nz / l]; };
    function vert(b, i, k) {
      const key = b.key + '|' + i + '|' + k;
      // Hollows are bluer, tops a little brighter.
      if (!ids.has(key)) { const y = at(i, k), dent = (at(i - 1, k) + at(i + 1, k) + at(i, k - 1) + at(i, k + 1)) / 4 - y; ids.set(key, b.vert([i * CELL, y, k * CELL], normal(i, k), dent > 0.5 ? 0xdfe6fb : SNOW)); }
      return ids.get(key);
    }
    for (let k = z0; k < z1; k++) for (let i = x0; i < x1; i++) {
      const o = (k - z0) * W + i - x0;
      if (Math.max(D[o], D[o + 1], D[o + W], D[o + W + 1]) < land.wall - 5) continue;
      const b = tiles.at((i + 0.5) * CELL, (k + 0.5) * CELL), p = vert(b, i, k), q = vert(b, i + 1, k), r = vert(b, i + 1, k + 1), t = vert(b, i, k + 1);
      // Split the square along the ridge, or hills look like stairs.
      if (Math.abs(H[o] - H[o + W + 1]) < Math.abs(H[o + 1] - H[o + W])) { b.face(p, r, q); b.face(p, t, r); } else { b.face(p, t, q); b.face(q, t, r); }
    }
    // What the snow plough threw up: a soft bank behind each wall that runs into the land.
    const ROW = [[0.15, -0.1], [0.8, 0.75], [2.6, 1.25], [6, 0.95], [13, 0]];
    for (const side of [1, -1]) {
      let before = null, tile = null;
      for (let i = 0, step; i <= track.count; i = i < track.count ? Math.min(track.count, i + step) : i + 1) {
        const p = S[track.wrap(i)], f = p.s / track.length, tight = p.bend * side > 0 ? 0.92 / p.bend * side : 1e9, sx = p.tz * side, sz = -p.tx * side;
        step = Math.abs(p.bend) > 0.016 ? 2 : 5;
        const b = tiles.at(p.x + sx * land.wall, p.z + sz * land.wall), view = Math.hypot(p.x - LAKE.x, p.z - LAKE.z) < LAKE.r + 150 && (LAKE.x - p.x) * sx + (LAKE.z - p.z) * sz > 0, low = view ? 0.15 : f > TUNNEL[0] - 0.004 && f < TUNNEL[1] + 0.004 ? 0 : 0.75 + 0.35 * Math.sin(i * 0.11) + 0.2 * Math.sin(i * 0.37);
        const edge = p.y + p.bank * side * (p.half + track.kerb);
        const pts = ROW.map(([o, up], j) => { const off = Math.min(land.wall + o, tight), x = p.x + sx * off, z = p.z + sz * off; return [x, j === 4 ? Math.min(edge + 0.6, land.height(x, z) - 0.25) : edge + up * low, z]; });
        const lean = [-0.75, -0.6, -0.05, 0.12, 0.1], ns = lean.map(l => { const m = Math.hypot(l, 1); return [sx * l / m, 1 / m, sz * l / m]; });
        const row = m => pts.map((q, j) => m.vert(q, ns[j], j < 1 ? 0xcfdcf8 : SNOW));
        if (before) {
          const a = tile === b ? before.ids : before.pts.map((q, j) => b.vert(q, before.ns[j], j < 1 ? 0xcfdcf8 : SNOW)), c = row(b);
          for (let j = 0; j < 4; j++) { if (side > 0) { b.face(a[j], c[j], c[j + 1]); b.face(a[j], c[j + 1], a[j + 1]); } else { b.face(a[j], c[j + 1], c[j]); b.face(a[j], a[j + 1], c[j + 1]); } }
          before = { ids: c, pts, ns };
        } else before = { ids: row(b), pts, ns };
        tile = b;
      }
    }
  }

  // --- Things to put in the land. Each is built round its own feet, looking towards +z.
  function house(b, rand, o = {}) {
    const w = o.w || 8 + rand() * 3, d = o.d || 8 + rand() * 2, h = o.h || 5.2 + rand() * 1.8, wood = o.color ?? WOOD[Math.floor(rand() * WOOD.length)], peak = h + w * 0.52;
    if (b.far) b.box(0, -2.5, 0, w, h + 2.5, d, wood);
    else { b.box(0, -2.5, 0, w + 0.3, 3.4, d + 0.3, 0x8f93a8, SNOW); b.box(0, 0.9, 0, w, h - 0.9, d, wood); }
    for (const z of [1, -1]) { const e = z * d / 2, l = [-w / 2, h, e], r = [w / 2, h, e], t = [0, peak, e]; if (z > 0) b.tri(l, r, t, wood); else b.tri(r, l, t, wood); }
    // A thick quilt of snow on the roof
    const over = 1.1, ex = w / 2 + over, ey = h - over * 1.04, z = d / 2 + 1.3, T = 0.75;
    for (const s of [1, -1]) {
      const up = [0, peak + 0.05, 0], q = (p, a, c, e, col) => (s > 0 ? b.quad(p, a, c, e, col) : b.quad(e, c, a, p, col));
      const at = (x, y, zz) => [x * s, y, zz];
      q(at(ex, ey + T, z), at(ex, ey + T, -z), at(0, up[1] + T, -z), at(0, up[1] + T, z), SNOW);
      q(at(ex, ey, z), at(ex, ey, -z), at(ex, ey + T, -z), at(ex, ey + T, z), 0xdfe8ff);
      q(at(0, up[1], z), at(ex, ey, z), at(ex, ey + T, z), at(0, up[1] + T, z), 0xe8eeff);
      if (b.far) continue;
      q(at(ex, ey, -z), at(0, up[1], -z), at(0, up[1] + T, -z), at(ex, ey + T, -z), 0xe8eeff);
      q(at(0, up[1], z), at(0, up[1], -z), at(ex, ey, -z), at(ex, ey, z), 0x5b3a2c);
      for (let i = 0; i < 3; i++) { const c = -z + (i + 0.4 + rand() * 0.4) * 2 * z / 3, l = 0.5 + rand() * 0.7; q(at(ex, ey, c + 0.16), at(ex, ey, c - 0.16), at(ex, ey - l, c), at(ex, ey - l, c), 0xbfe6ff); }
    }
    const pane = (x, y, zz, side) => {
      const f = 0.62, g = 0.75, n = side ? [Math.sign(x) * 0.05, 0] : [0, 0.05], put = (a, c, m, col, glow) => {
        const P = (u, v) => (side ? [x + n[0] * m, y + v * c, zz - Math.sign(x) * u * a] : [x + u * a, y + v * c, zz + n[1] * m]);
        b.quad(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), col, glow);
      };
      put(f + 0.18, g + 0.18, 1, 0xfff4e0); put(f, g, 2, rand() < 0.86 ? WARM : 0x49598c, true); if (!side) put(0.05, g, 3, 0xfff4e0);
    };
    const chimney = [w * 0.24, peak + 2.3, -d * 0.18];
    if (b.far) {      // windows without frames, and no doors
      for (const x of [-w * 0.28, w * 0.28]) for (const y of [2.2, h - 0.5]) b.quad([x - 0.7, y - 0.8, d / 2 + 0.06], [x + 0.7, y - 0.8, d / 2 + 0.06], [x + 0.7, y + 0.8, d / 2 + 0.06], [x - 0.7, y + 0.8, d / 2 + 0.06], WARM, true);
      for (const e of [1, -1]) { const x = e * (w / 2 + 0.06), k = e * 0.7; b.quad([x, h * 0.5 - 0.8, k], [x, h * 0.5 - 0.8, -k], [x, h * 0.5 + 0.8, -k], [x, h * 0.5 + 0.8, k], WARM, true); }
      b.box(chimney[0], peak - w * 0.22, chimney[2], 1.2, w * 0.22 + 2, 1.2, 0x9c5a4a, SNOW);
      return { chimney };
    }
    for (const x of [-w * 0.28, w * 0.28]) { pane(x, 2.2, d / 2); pane(x, h - 0.5, d / 2); }
    pane(0, h + w * 0.17, d / 2);
    for (const s of [1, -1]) for (const e of [-d * 0.24, d * 0.24]) pane(s * w / 2, h * 0.5, e, true);
    b.box(0, 0.9, d / 2 + 0.05, 1.5, 2.3, 0.16, 0x4a2c22); b.box(0, 3.2, d / 2 + 0.5, 2.4, 0.25, 1.1, 0x6b4330, SNOW);
    b.box(0, h - 1.75, d / 2 + 0.55, w * 0.86, 0.75, 0.14, 0x5b3a2c, SNOW);
    b.box(w * 0.24, peak - w * 0.22, -d * 0.18, 1.2, w * 0.22 + 2, 1.2, 0x9c5a4a, SNOW);
    return { chimney };
  }

  /** A chalet from models.js (kind a, b or c), and its outline from afar. */
  const CHALETS = { a: [8.2, 8, 5.9, 10.2, [2, 11.6, -1.6]], b: [7.6, 10.4, 5.6, 9.4, [-4, 11.4, -1]], c: [6.4, 6.4, 4.2, 7.3, [-1.6, 8.7, -2]] };
  function chalet(b, kind, wood, plain) {
    const [w, d, h, peak, chimney] = CHALETS[kind];
    if (!b.far && !plain) { b.model('chalet-' + kind, wood, true); return { chimney }; }
    // Kind b has its long side to the road: the same shape, a quarter turned
    const P = kind === 'b' ? ([x, y, z]) => [z, y, -x] : v => v, quad = (p, q, u, v, c, glow) => b.quad(P(p), P(q), P(u), P(v), c, glow), side = kind === 'b';
    b.box(0, -2.5, 0, side ? d : w, h + 2.5, side ? w : d, wood);
    for (const e of [1, -1]) { const z = e * d / 2; b.tri(P([-e * w / 2, h, z]), P([e * w / 2, h, z]), P([0, peak, z]), wood); }
    const ex = w / 2 + 1.4, ey = h - 1.3, z = d / 2 + 1, T = 0.8;
    for (const s of [1, -1]) {
      const q = (p, a, c, e, col) => (s > 0 ? quad(p, a, c, e, col) : quad(e, c, a, p, col));
      q([ex * s, ey + T, z], [ex * s, ey + T, -z], [0, peak + T, -z], [0, peak + T, z], SNOW);
      q([ex * s, ey, z], [ex * s, ey, -z], [ex * s, ey + T, -z], [ex * s, ey + T, z], 0xdfe8ff);
      q([0, peak, z], [ex * s, ey, z], [ex * s, ey + T, z], [0, peak + T, z], 0xe8eeff);
    }
    const f = (side ? w : d) / 2 + 0.08;
    for (const x of [-2.4, 2.4]) b.quad([x - 0.7, 1.8, f], [x + 0.7, 1.8, f], [x + 0.7, 3.2, f], [x - 0.7, 3.2, f], WARM, true);
    if (side) for (const x of [-2.7, 2.7]) b.box(x, 6, 2.6, 2.4, 2.2, 2.2, WARM, SNOW, true);
    else if (kind === 'a') b.quad([-3, 4.8, f], [3, 4.8, f], [3, 6, f], [-3, 6, f], WARM, true);
    b.box(chimney[0], chimney[1] - 3, chimney[2], 1.2, 2.8, 1.2, 0x9c5a4a, SNOW);
    return { chimney };
  }

  /** Who sits in a grandstand: six rows, wrapped up warm. */
  function crowd(b) {
    const WOOL = [0xfb7185, 0x38bdf8, 0xfacc15, 0xa78bfa, 0x4ade80, 0xff8a3c], SKIN = [0xffe0c8, 0xd9a07a, 0x8f5f45];
    for (let r = 0; r < 5; r++) for (let k = 0; k < 13; k++) {
      if ((k * 7 + r * 5) % (b.far ? 3 : 4) === 0) continue;
      const x = -6.6 + k * 1.1, z = 1.62 - r * 0.95, y = 1.72 + r * 0.62, h = 1.05 + ((k * 3 + r) % 4) * 0.09, one = (w0, w1, y0, y1, c) => b.quad([x - w0, y0, z], [x + w0, y0, z], [x + w1, y1, z], [x - w1, y1, z], c);
      one(0.25, 0.2, y, y + h, WOOL[(k * 5 + r * 2) % 6]);
      if (b.far) continue;
      one(0.17, 0.17, y + h, y + h + 0.26, SKIN[(k + r) % 3]); one(0.21, 0.1, y + h + 0.26, y + h + 0.52, WOOL[(k * 3 + r + 1) % 6]);
    }
  }
  /** Where the grandstands are: metres from the start, on the right. */
  const STANDS = [-14, -31];

  function church(b) {
    const model = window.SH_RACE_MODELS?.get(b.far ? 'church-far' : 'church');
    if (model) { b.mesh(model); return; }
    house(b, () => 0.3, { w: 10, d: 17, h: 7.5, color: 0xf2e3d0 });
    b.box(0, 0, 10, 5.4, 17, 5.4, 0xf2e3d0);
    b.box(0, 12, 10, 5.7, 0.5, 5.7, 0x7a4a32, SNOW);
    b.box(0, 13, 10, 2, 2.6, 5.5, WARM, null, true); b.box(0, 13, 10, 5.5, 2.6, 2, WARM, null, true);
    b.cone(0, 17, 10, 4.4, 0, 11, 4, 0x4fa39a); b.cone(0, 24.4, 10, 1.5, 0, 3.8, 4, SNOW);
    b.ball(0, 28.6, 10, 0.55, 0xfacc15, 6, 1, true);
  }

  function pine(b, rows, n) {
    b.cone(0, -0.6, 0, 0.35, 0.28, 2, 4, 0x6b4330);
    for (let i = 0; i < rows; i++) {
      const t = i / rows, r = 2.5 * (1 - t * 0.72), y = 1 + t * 6.8, h = 3.6 - t * 0.9;
      b.cone(0, y, 0, r, r * 0.5, h * 0.42, n, i % 2 ? 0x2f7f78 : 0x276e70);
      b.cone(0, y + h * 0.4, 0, r * 0.62, 0, h * 0.62, n, SNOW);
    }
  }
  /** The same tree from far away. */
  function farPine(b, dark, trunk) {
    if (trunk) b.cone(0, -1.6, 0, 0.5, 0, 6, 3, 0x6b4330);
    b.cone(0, 0.9, 0, 2.5, 1, 3.9, 4, dark ? 0x2a7074 : 0x347f7b); b.cone(0, 4.3, 0, 1.55, 0, 5, 4, 0xe6ecff);
  }

  function snowman(b, scarf, cap) {
    if (b.far) {
      b.ball(0, 1, 0, 1.25, SNOW, 6); b.ball(0, 2.7, 0, 0.92, SNOW, 6); b.ball(0, 4.05, 0, 0.66, SNOW, 6);
      b.cone(0, 3.3, 0, 0.72, 0.66, 0.34, 6, scarf); b.box(0, 4.45, 0, cap ? 1.3 : 1.05, cap ? 0.55 : 0.85, cap ? 1.3 : 1.05, cap ? 0x13234a : 0x1c2a52);
      return;
    }
    b.ball(0, 1, 0, 1.25, SNOW, 8); b.ball(0, 2.7, 0, 0.92, SNOW, 7); b.ball(0, 4.05, 0, 0.66, SNOW, 7);
    b.cone(0, 3.3, 0, 0.72, 0.66, 0.34, 9, scarf, scarf); b.box(0.42, 2.35, 0.86, 0.32, 1.1, 0.12, scarf);
    for (const x of [-0.24, 0.24]) b.box(x, 4.1, 0.6, 0.17, 0.2, 0.17, 0x0b1530);
    for (const y of [2.3, 2.75, 3.1]) b.box(0, y - 0.08, 0.9 - (y - 2.3) * 0.12, 0.16, 0.16, 0.16, 0x0b1530);
    b.tri([-0.13, 3.95, 0.6], [0.13, 3.95, 0.6], [0, 3.98, 1.45], 0xff8a3c); b.tri([0.13, 3.95, 0.6], [0, 4.14, 0.6], [0, 3.98, 1.45], 0xff8a3c); b.tri([0, 4.14, 0.6], [-0.13, 3.95, 0.6], [0, 3.98, 1.45], 0xff8a3c);
    for (const s of [1, -1]) { b.box(s * 1.25, 3 + (s > 0 ? 0.25 : 0), 0, 1.2, 0.12, 0.12, 0x6b4330); b.box(s * 1.75, 3 + (s > 0 ? 0.25 : 0), 0, 0.12, 0.55, 0.12, 0x6b4330); }
    if (cap) { b.cone(0, 4.42, 0, 0.7, 0.6, 0.5, 9, 0x13234a); b.cone(0, 4.92, 0, 0.6, 0.2, 0.22, 9, 0x13234a, 0xfacc15); b.box(0, 4.4, 0.9, 1.05, 0.1, 0.8, 0x38bdf8); }
    else { b.cone(0, 4.5, 0, 0.85, 0.85, 0.1, 9, 0x1c2a52, SNOW); b.cone(0, 4.6, 0, 0.52, 0.56, 0.75, 9, 0x1c2a52, SNOW); }
  }

  /** A glowing bulb. From afar it is a flat spot, seen from both sides along z. */
  function bulb(b, x, y, z, r, color, tall) {
    const h = r * (tall || 1);
    b.both(() => {
      if (!b.far) return b.ball(x, y, z, r, color, 5, tall, true);
      b.quad([x - r, y, z], [x, y - h, z], [x + r, y, z], [x, y + h, z], color, true); b.quad([x + r, y, z], [x, y - h, z], [x - r, y, z], [x, y + h, z], color, true);
    });
  }

  /** Sides of an arch over the road: [metres left, metres up] for a = 0 (left foot) .. 1 (right foot). */
  const arch = (a, wide, high) => [Math.cos(a * Math.PI) * wide, Math.pow(Math.sin(a * Math.PI), 0.8) * high];

  function tunnel(tiles, track, land, rand) {
    const from = Math.round(TUNNEL[0] * track.count), to = Math.round(TUNNEL[1] * track.count), N = 14, rings = [];
    for (let i = from; i <= to; i += 4) {
      const p = track.samples[i], wob = 1 + 0.05 * Math.sin(i * 0.9), ring = { i, in: [], out: [] };
      const at = ([l, u]) => [p.x + p.tz * l, p.y - 0.6 + u, p.z - p.tx * l];
      for (let a = 0; a <= N; a++) {
        ring.in.push(at(arch(a / N, (land.wall + 0.9) * (0.98 + wob * 0.03), 13 * wob)));
        ring.out.push(at(arch(a / N, land.wall + 6 + 1.6 * Math.sin(a * 1.7 + i * 0.23), 17.5 + 1.5 * Math.sin(a * 2.3 + i * 0.31))));
      }
      rings.push(ring);
    }
    const mid = track.samples[Math.round((from + to) / 2)], b = tiles.at(mid.x, mid.z).frame(0, 0, 0);
    const ICE = [0x5fb8f0, 0x86d3fb, 0x4aa0e2, 0x9be2ff];
    rings.forEach((r, j) => {
      const q = rings[j + 1], deep = Math.min(j, rings.length - 1 - j);
      for (let a = 0; a < N; a++) {
        if (q) {
          const c = new b.Color(ICE[(j * 3 + a * 5 + (a * j) % 3) % 4]).multiplyScalar(1 - Math.min(0.3, deep * 0.07) - (a === 0 || a === N - 1 ? 0.12 : 0));
          b.quad(r.in[a], q.in[a], q.in[a + 1], r.in[a + 1], c, true);
          b.quad(r.out[a], q.out[a], q.out[a + 1], r.out[a + 1], SNOW);
        }
        if (j === 0) b.quad(r.in[a + 1], r.out[a + 1], r.out[a], r.in[a], a % 2 ? 0xbdeaff : 0xa5defc, true);
        if (!q) b.quad(r.in[a], r.out[a], r.out[a + 1], r.in[a + 1], a % 2 ? 0xbdeaff : 0xa5defc, true);
        // Icicles round both mouths
        if ((j === 0 || !q) && a > 0) for (let e = 0; e < 2; e++) {
          const t = e / 2, x = r.in[a], y = r.in[a + 1], top = [0, 1, 2].map(m => mix(x[m], y[m], t)), end = [0, 1, 2].map(m => mix(x[m], y[m], t + 0.34)), tip = [(top[0] + end[0]) / 2, Math.min(top[1], end[1]) - 1.1 - rand() * 2.2, (top[2] + end[2]) / 2];
          b.tri(top, end, tip, 0xe3f8ff, true); b.tri(end, top, tip, 0xc4ecff, true);
        }
      }
      // A string of lamps in the brand's colours leads through
      if (q) for (const a of [3, 5, 9, 11]) { const x = r.in[a]; bulb(b, x[0], x[1] - 0.35, x[2], 0.42, FAN[(j + a) % 4]); }
    });
  }

  function lake(tiles, rand) {
    const b = tiles.at(LAKE.x, LAKE.z).frame(LAKE.x, LAKE.y, LAKE.z), N = 40, R = LAKE.r + 4, edge = i => { const a = i / N * 2 * Math.PI; return [Math.sin(a) * R, Math.cos(a) * R]; };
    const rings = [[0, 0x9fd6f5], [0.45, 0x8ccbf2], [0.8, 0x9ed8f4], [1, 0xd9f1ff]];
    for (let i = 0; i < N; i++) for (let r = 1; r < 4; r++) {
      const [ax, az] = edge(i), [bx, bz] = edge((i + 1) % N), k0 = rings[r - 1][0], k1 = rings[r][0], col = (i * 7 + r * 3) % 5 === 0 ? 0xb9e6fa : rings[r][1];
      if (k0) b.quad([ax * k0, 0, az * k0], [ax * k1, 0, az * k1], [bx * k1, 0, bz * k1], [bx * k0, 0, bz * k0], col, true); else b.tri([0, 0, 0], [ax * k1, 0, az * k1], [bx * k1, 0, bz * k1], col, true);
    }
    // Lines cut by the skates
    for (let c = 0; c < 9; c++) {
      const cx = (rand() - 0.5) * 60, cz = (rand() - 0.5) * 60, r = 6 + rand() * 13, a0 = rand() * 6, n = 9;
      for (let i = 0; i < n; i++) { const p = (k, o) => { const a = a0 + k * 0.4; return [cx + Math.sin(a) * (r + o), 0.05, cz + Math.cos(a) * (r + o)]; }; b.quad(p(i, 0), p(i, 0.3), p(i + 1, 0.3), p(i + 1, 0), 0xeefaff, true); }
    }
    // Two goals: somebody plays hockey here
    for (const s of [1, -1]) { const x = s * 34; for (const z of [-2.2, 2.2]) b.box(x, 0, z, 0.2, 2, 0.2, 0xfb7185); b.box(x, 2, 0, 0.2, 0.2, 4.6, 0xfb7185); }
  }

  /** The cable car: up on one side of the masts, down on the other. */
  function cableLine(land) {
    const A = [34, 13, 128], B = [446, land.height(446, 506) + 13, 506], dx = B[0] - A[0], dz = B[2] - A[2], l = Math.hypot(dx, dz), stops = [0, 0.2, 0.44, 0.62, 0.9, 1];
    const at = (t, side) => {
      let i = 1; while (i < stops.length - 1 && t > stops[i]) i++;
      const w = (t - stops[i - 1]) / (stops[i] - stops[i - 1]), sag = 4 * w * (1 - w) * (stops[i] - stops[i - 1]) * 17;
      return [A[0] + dx * t + dz / l * side, mix(A[1], B[1], t) + Math.sin(t * Math.PI) * 7 - sag, A[2] + dz * t - dx / l * side];
    };
    return { A, B, l, stops, at, h: Math.atan2(dx, dz) };
  }
  function cableParts(tiles, land, line) {
    for (const side of [2.6, -2.6]) for (let i = 0; i < 44; i++) {
      const p = line.at(i / 44, side), q = line.at((i + 1) / 44, side), b = tiles.at(p[0], p[2]).frame(0, 0, 0), up = (v, d) => [v[0], v[1] + d, v[2]], wide = (v, d) => [v[0] + d * Math.cos(line.h), v[1], v[2] - d * Math.sin(line.h)];
      b.quad(up(p, -0.09), up(q, -0.09), up(q, 0.09), up(p, 0.09), 0x2b355f, true); b.quad(up(q, -0.09), up(p, -0.09), up(p, 0.09), up(q, 0.09), 0x2b355f, true);
      b.quad(wide(p, -0.09), wide(q, -0.09), wide(q, 0.09), wide(p, 0.09), 0x2b355f, true);
    }
    line.stops.forEach((t, i) => {
      const p = line.at(t, 0), y = land.height(p[0], p[2]) - 1, b = tiles.at(p[0], p[2]).frame(p[0], y, p[2], line.h), h = p[1] - y;
      if (i && i < line.stops.length - 1) {
        b.cone(0, 0, 0, 1.1, 0.5, h, 6, 0xe2e8f6); b.cone(0, h * 0.5, 0, 0.84, 0.7, h * 0.12, 6, 0xfb7185);
        b.box(0, h, 0, 6.4, 0.5, 0.8, 0x33406f, SNOW);
      } else {
        b.frame(p[0], y, p[2], line.h + (i ? Math.PI : 0));
        b.cone(0, -3, -4, 11, 9.4, h - 7, 4, 0x8f93a8); b.box(0, h - 10.4, -4, 13, 6.8, 12, 0x9a5a34, SNOW); b.box(0, h - 10.6, -4, 15.4, 0.5, 14.4, 0x5b3a2c, SNOW); b.box(0, h - 3.6, 0, 14, 0.6, 20, 0x5b3a2c); b.box(0, h + 1.6, -1, 15, 1.1, 21, 0x33406f, SNOW);
        for (const x of [-6.4, 6.4]) for (const z of [-9, 8]) b.box(x, h - 3, z, 0.6, 4.6, 0.6, 0x5b3a2c);
        b.box(0, h - 3, -9.6, 12.4, 4.6, 0.4, 0xb5733f);
        for (const x of [-4, 0, 4]) for (const f of [1, -1]) { b.box(x, h - 8.4, -4 + f * 6.05, 2.4, 2.8, 0.1, 0xfff4e0); b.box(x, h - 8.2, -4 + f * 6.12, 2, 2.4, 0.1, WARM, null, true); }
      }
    });
  }
  function cabin(b) {
    b.box(0, -3.1, 0, 2.3, 0.7, 3.4, 0xffffff); b.box(0, -2.4, 0, 2.2, 1.1, 3.3, 0x1c2a52); b.box(0, -1.3, 0, 2.4, 0.35, 3.5, 0xffffff);
    for (const x of [-1.1, 1.1]) for (const z of [-1.65, 0, 1.65]) b.box(x, -2.4, z, 0.16, 1.1, 0.16, 0xffffff);
    b.box(0, -0.95, 0, 2, 0.16, 3, 0xffffff); b.box(0, -0.9, 0, 0.16, 1, 0.16, 0x39467a);
  }
  function skater(b) {
    b.box(-0.2, 0, 0.12, 0.2, 0.9, 0.24, 0x2b355f); b.box(0.2, 0, -0.12, 0.2, 0.9, 0.24, 0x2b355f);
    b.cone(0, 0.8, 0, 0.42, 0.24, 0.95, 6, 0xffffff); b.box(0.42, 1.2, 0.1, 0.55, 0.17, 0.17, 0xffffff); b.box(-0.42, 1.2, -0.1, 0.55, 0.17, 0.17, 0xffffff);
    b.ball(0, 2, 0, 0.27, 0xffe0c8, 6); b.cone(0, 2.08, 0, 0.3, 0, 0.5, 6, 0xffffff);
  }

  /** What the models bring besides the chalets: the grandstands, the market, and life up on the mountain. */
  const SIGHTS = {
    stalls: [[70, -1], [108, 1], [115, 1]],
    igloos: [[0.16, 1], [0.34, 1], [0.432, -1], [0.725, -1], [0.82, -1]],
    huts: [[0.29, 1, 12], [0.301, 1, 16], [0.372, 1, 13], [0.462, -1, 12], [0.471, -1, 15], [0.565, -1, 13], [0.675, 1, 14], [0.774, -1, 15]],
    groomers: [[0.137, 1], [0.275, 1], [0.612, -1], [0.7, -1], [0.86, 1]],
    jumps: [[0.2, -1, 62]],
    palace: [308, 38],
  };
  function sights(tiles, track, land, build, W) {
    const L = track.length, up = (k, draw) => b => { b.lift(k); const out = draw(b); b.lift(-k); return out; };
    for (const s of STANDS) build(s, -(W + 3.9), 0, up(0.5, b => { b.model(b.far ? 'stand-far' : 'stand', null, true); crowd(b); if (!b.far) b.box(0, 8.75, 0, 15, 0.35, 4.6, SNOW); }), 9);
    SIGHTS.stalls.forEach(([s, side], i) => build(s, side * (W + 6), 0, up(0.7, b => { const c = FAN[(i + 2) % 4]; if (!b.far) return void b.model('stall', c, true); b.box(0, 0, 1.2, 4.4, 1.2, 0.9, 0x8a5535); b.box(0, 0, -1.2, 4.4, 3.2, 0.2, WARM, null, true); b.box(0, 3, 0.2, 5, 0.9, 3.6, c, SNOW); }), 4));
    SIGHTS.igloos.forEach(([f, side], i) => {
      build(f * L, side * (W + 13), 0.35, up(0.5, b => { if (!b.far) return void b.model('igloo', null, true); b.cone(0, -1, 0, 3.4, 2.6, 3.2, 7, 0xe9f1ff); b.cone(0, 2.2, 0, 2.6, 0, 1.1, 7, 0xe9f1ff); b.box(0, -0.5, 3.4, 3, 2.6, 2.6, 0xe9f1ff); b.box(0, 0, 4.75, 2, 1.6, 0.1, WARM, null, true); }), 6);
      // Penguins on the bank wave the cars past
      for (let k = 0; k < 4; k++) build(f * L - 7 + k * 3.4 + (k % 2) * 0.8, side * (W + 4 + (k * 7 + i) % 3 * 0.8), (k - 1.5) * 0.25, up(1.05, b => { const c = FAN[(k + i) % 4]; if (!b.far) return void b.model('penguin', c, true); b.cone(0, 0, 0, 0.55, 0.3, 1.8, 5, 0x1f2a52, 0x1f2a52); b.box(0, 0.2, 0.42, 0.7, 0.9, 0.2, 0xffffff); b.box(0, 1.1, 0, 0.9, 0.22, 0.9, c); }), 1.5, 1.25);
    });
    SIGHTS.groomers.forEach(([f, side], i) => build(f * L, side * (W + 7.5), side * 1.35, up(0.75, b => { const c = [0xfb5f5c, 0xffb52e, 0x38a8f0][i % 3]; if (!b.far) return void b.model('groomer', c); b.box(0, 0, 0, 4, 1.1, 5, 0x29304f); b.box(0, 1.1, 0, 3.5, 0.9, 5, c); b.box(0, 2, 0.1, 2.8, 1.6, 2.2, 0xffdb8c, SNOW, true); b.box(0, 0, 3.7, 5.4, 1.4, 0.4, 0xffcc33); }), 5, 1.1));
    SIGHTS.huts.forEach(([f, side, off], i) => build(f * L, side * (W + off), (i % 3 - 1) * 0.2, up(0.3, b => chalet(b, 'cab'[i % 3], WOOD[(i * 2 + 1) % 5])), 9));
    for (const [f, side, off] of SIGHTS.jumps) build(f * L, side * (W + off), 0, b => b.model('skijump'), 30);
    const [x, z] = SIGHTS.palace, near = tiles.at(x, z).frame(x, land.height(x, z) + 1, z, Math.PI * 0.86);
    near.both(() => near.model(near.far ? 'palace-far' : 'palace'));
  }

  /** The village along the start, cabins further up, fences, lamps and lights across the road. */
  function village(tiles, track, land, rand, smoke) {
    // What build() draws takes its chances from roll(): the plain look gets the same ones as the full look.
    const taken = [], tape = [];
    let next = -1;
    const roll = () => { if (next >= 0) return tape[next++]; const v = rand(); tape.push(v); return v; };
    const stand = (s, off, turn) => { const p = track.place((s + track.length) % track.length, off), y = Math.max(land.height(p.x, p.z), p.y - 0.2); return { x: p.x, y, z: p.z, h: p.h + (off > 0 ? -Math.PI / 2 : Math.PI / 2) + (turn || 0) }; };
    const build = (s, off, turn, make, room, scale) => { const q = stand(s, off, turn), b = tiles.at(q.x, q.z).frame(q.x, q.y, q.z, q.h, scale), r = b.both(() => { next = b.far ? 0 : -1; if (!b.far) tape.length = 0; return make(b); }); taken.push([q.x, q.z, room]); if (r?.chimney && smoke.length < 8) { const [x, y, z] = r.chimney, c = Math.cos(q.h), n = Math.sin(q.h); smoke.push([q.x + c * x + n * z, q.y + y, q.z - n * x + c * z]); } };
    const W = land.wall, nice = !!get('chalet-a'), KIND = 'abcab';
    const home = (b, plain) => (nice ? chalet(b, KIND[Math.floor(roll() * 5)], WOOD[Math.floor(roll() * WOOD.length)], plain) : house(b, roll));
    for (const [from, to, side, back] of [[-120, 205, 1, 11], [-40, 215, -1, 11], [-30, 190, -1, 27]]) {
      for (let s = from; s < to; s += 15.5 + rand() * 4) {
        if (side > 0 && s > 100 && s < 156 || side < 0 && back < 20 && s > 62 && s < 100 || nice && side < 0 && back < 20 && s < -1) continue;      // the cable car station; the square
        build(s, side * (W + back + rand() * 2.5), (rand() - 0.5) * 0.3, b => home(b, back > 20), 9);
      }
    }
    build(82, -(W + 38), 0, church, 16);
    // The tree on the square
    build(80, -(W + 12), 0, b => {
      for (let i = 0; i < 6; i++) { const r = 5 - i * 0.78, y = 1.2 + i * 2.3; b.cone(0, y, 0, r, r * 0.42, 2.6, 10, i % 2 ? 0x1f7a68 : 0x1a6b60); for (let k = 0; k < 8 - i; k++) { const a = k / (8 - i) * 6.283 + i; b.ball(Math.sin(a) * r * 0.97, y + 0.15, Math.cos(a) * r * 0.97, 0.3, FAN[(k + i) % 4], b.far ? 3 : 5, 1, true); } }
      b.cone(0, -1, 0, 0.7, 0.7, 2.4, 6, 0x6b4330); b.cone(0, 14.6, 0, 0.9, 0, 1.5, 4, 0xfacc15, null, true); b.cone(0, 14.6, 0, 0.01, 0.9, 0.01, 4, 0xfacc15, 0xfacc15, true);
    }, 9);
    for (const [s, off, h] of [[0.243, -13, 0], [0.262, 15, 0.2], [0.418, 14, 0], [0.43, 20, 0.2], [0.655, 13, 0], [0.76, -14, 0], [0.9, 12, 0], [0.913, 14, 0.1], [0.945, -13, 0], [0.96, -14, 0]]) build(s * track.length, Math.sign(off) * (W + Math.abs(off)), h, b => home(b), 10);
    // Snowmen watch the race. The big one is ours.
    build(0.108 * track.length, -(W + 5), 0.5, b => snowman(b, 0xfb7185, true), 5, 1.75);
    for (const [s, off, k] of [[0.018, 5, 1], [0.185, 4, 1.1], [0.352, -5, 1.2], [0.578, 6, 1.4], [0.586, 7, 1], [0.69, 5, 1.3], [0.872, -5, 1.1]]) build(s * track.length, Math.sign(off) * (W + Math.abs(off)), 0.3, b => snowman(b, FAN[Math.floor(roll() * 4)], false), 3, k);
    if (nice) sights(tiles, track, land, build, W);
    // Log fences
    for (const [from, to, side] of [[0.115, 0.15, -1], [0.17, 0.2, 1], [0.285, 0.315, -1], [0.37, 0.4, 1], [0.6, 0.64, -1], [0.7, 0.73, 1], [0.865, 0.9, -1]]) {
      for (let s = from * track.length; s < to * track.length; s += 4) {
        const p = track.place(s, side * (W + 2.6)), q = track.place(s + 4, side * (W + 2.6)), b = tiles.at(p.x, p.z), l = Math.hypot(q.x - p.x, q.z - p.z), h = Math.atan2(q.x - p.x, q.z - p.z);
        b.frame(p.x, p.y + 0.4, p.z, h).near(() => b.box(0, 0, 0, 0.34, 2, 0.34, 0x7a4a32, SNOW));
        const d = (q.y - p.y) / l;
        b.both(() => {
          if (!b.far) return;
          for (const e of [1, -1]) { const z = e > 0 ? [l, 0] : [0, l], B = (u, zz) => [e * 0.12, u + d * zz, zz]; b.quad(B(0.95, z[0]), B(0.95, z[1]), B(1.17, z[1]), B(1.17, z[0]), 0x9a6a44); b.quad(B(1.55, z[0]), B(1.55, z[1]), B(1.77, z[1]), B(1.77, z[0]), 0x9a6a44); }
        });
        b.near(() => {
        for (const y of [0.95, 1.55]) { const a = 0.12, B = (x, u, z) => [x, y + u + d * z, z]; b.quad(B(a, 0, l), B(a, 0, 0), B(a, 0.22, 0), B(a, 0.22, l), 0x9a6a44); b.quad(B(-a, 0, 0), B(-a, 0, l), B(-a, 0.22, l), B(-a, 0.22, 0), 0x9a6a44); b.quad(B(-a, 0.22, l), B(a, 0.22, l), B(a, 0.22, 0), B(-a, 0.22, 0), SNOW); }
        });
      }
    }
    // Street lamps, and strings of coloured bulbs over the road
    for (const [s, side] of poles(track.length).lamps) {
      if (nice && side < 0 && s < -4 && s > -42) continue;      // a grandstand is there
      const q = stand(s, side * (W + 2.2)), b = tiles.at(q.x, q.z).frame(q.x, q.y, q.z, q.h);
      b.near(() => b.box(0, 0, 0, 0.22, 5.6, 0.22, 0x2b355f)); b.box(0, 5.5, 0, 0.75, 0.9, 0.75, 0xffdf9a, 0xffdf9a, true); b.cone(0, 6.4, 0, 0.75, 0, 0.6, 4, SNOW);
      b.both(() => { if (b.far) for (const e of [1, -1]) b.quad([0, 0, -e * 0.13], [0, 0, e * 0.13], [0, 5.5, e * 0.13], [0, 5.5, -e * 0.13], 0x2b355f); });
    }
    for (const s of poles(track.length).strings) {
      const p = track.place((s + track.length) % track.length, 0), b = tiles.at(p.x, p.z).frame(p.x, p.y, p.z, p.h), R = W + 1.6, y = x => 9.5 - 2.6 * (1 - (x / R) ** 2);
      for (const e of [1, -1]) b.box(e * R, 0, 0, 0.3, 9.8, 0.3, 0x2b355f, SNOW);
      for (let i = 0; i < 16; i++) {
        const x = -R + i * R / 8, n = x + R / 8;
        for (const f of [1, -1]) { const u = f > 0 ? x : n, v = f > 0 ? n : x; b.quad([u, y(u) - 0.05, 0], [v, y(v) - 0.05, 0], [v, y(v) + 0.05, 0], [u, y(u) + 0.05, 0], 0x2b355f, true); }
        if (i) bulb(b, x, y(x) - 0.36, 0, 0.32, FAN[i % 4], 1.25);
      }
    }
    return taken;
  }

  /** Boards beside the road: [place on the lap, side, picture, metres wide, metres high]. */
  const BOARDS = [[0.012, 1, 'waffle', 9, 2.3], [0.045, -1, 'inn', 9, 2.3], [0.078, 1, 'logo', 11, 5.5], [0.225, 1, 'logo', 11, 5.5], [0.335, -1, 'peak', 11, 5.5], [0.49, 1, 'logo', 11, 5.5], [0.612, 1, 'waffle', 9, 2.3], [0.735, 1, 'logo', 11, 5.5], [0.925, 1, 'logo', 11, 5.5]];
  /** The village's street lamps [metres along the lap, side] and strings of lights. None stands in front of a board: it goes behind it. */
  function poles(length) {
    const behind = (s, sides, room) => { for (const [f, side] of BOARDS) { const d = f * length - s; if (sides.includes(side) && d > -2 && d < room) return f * length + 3; } return s; }, lamps = [];
    for (let s = -90; s < 215; s += 24) for (const side of [1, -1]) lamps.push([behind(s + (side > 0 ? 0 : 12), [side], 22), side]);
    return { lamps, strings: [34, 66, 98, 154, -50].map(s => behind(s, [1, -1], 22)) };
  }

  /** Signs share one picture: [part of the picture, metres wide, metres high]. */
  const SIGN = { logo: [0, 0, 0.5, 0.5], peak: [0.5, 0, 0.5, 0.5], waffle: [0, 0.5, 0.5, 0.25], inn: [0, 0.75, 0.5, 0.25], ski: [0.5, 0.5, 0.5, 0.25], mark: [0.5, 0.75, 0.125, 0.25] };
  function signs(THREE, tiles, track, land, cap, line) {
    const S = SH.stage3d, map = S.canvasTexture(THREE, 1024, 512, (g, art) => {
      const board = (x, y, w, h, color, edge) => { g.fillStyle = edge; g.fillRect(x, y, w, h); S.roundRect(g, x + 8, y + 8, w - 16, h - 16, 18); g.fillStyle = color; g.fill(); };
      const text = (t, x, y, px, color) => { g.fillStyle = color; g.font = `700 ${px}px Fredoka, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y); };
      board(0, 0, 512, 256, '#0b1530', '#f8fafc');
      if (art.logo) { const k = Math.min(440 / art.logo.width, 170 / art.logo.height), w = art.logo.width * k, h = art.logo.height * k; g.drawImage(art.logo, 256 - w / 2, 118 - h / 2, w, h); }
      S.drawFanStrip(g, 24, 222, 464, 14, 2);
      board(512, 0, 512, 256, '#13234a', '#facc15');
      g.fillStyle = '#a5c8ff'; g.beginPath(); g.moveTo(620, 140); g.lineTo(720, 34); g.lineTo(768, 86); g.lineTo(822, 28); g.lineTo(920, 140); g.fill();
      g.fillStyle = '#ffffff'; for (const [x, y] of [[720, 34], [822, 28]]) { g.beginPath(); g.moveTo(x - 34, y + 38); g.lineTo(x, y); g.lineTo(x + 34, y + 38); g.lineTo(x + 12, y + 28); g.lineTo(x, y + 44); g.lineTo(x - 14, y + 28); g.fill(); }
      text('SNOWY PEAK', 768, 190, 74, '#f8fafc');
      board(0, 256, 512, 128, '#fb7185', '#fff4e0'); text('WARM WAFFLES', 256, 324, 62, '#0b1530');
      board(0, 384, 512, 128, '#facc15', '#7a4a32'); text('MIDNIGHT INN', 256, 452, 64, '#0b1530');
      board(512, 256, 512, 128, '#38bdf8', '#f8fafc'); text('CABLE CAR', 768, 324, 68, '#0b1530');
      g.fillStyle = '#13234a'; g.fillRect(512, 384, 128, 128);
      if (art.mark) { const k = 112 / Math.max(art.mark.width, art.mark.height); g.drawImage(art.mark, 576 - art.mark.width * k / 2, 448 - art.mark.height * k / 2, art.mark.width * k, art.mark.height * k); }
    });
    map.anisotropy = 4;
    const pos = [], uv = [], idx = [], col = [];
    /** A board facing back along the direction h, its middle at (x, y, z). */
    function board(kind, x, y, z, h, w, tall) {
      const [u, v, du, dv] = SIGN[kind], c = Math.cos(h), s = Math.sin(h), n = pos.length / 3;
      for (const [a, e] of [[1, -1], [-1, -1], [-1, 1], [1, 1]]) { pos.push(x + c * a * w / 2, y + e * tall / 2, z - s * a * w / 2); uv.push(u + du * (0.5 - a / 2), 1 - v - dv * (0.5 - e / 2)); col.push(65535, 65535, 65535); }
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    const W = land.wall;
    for (const [f, side, kind, w, tall] of BOARDS) {
      const p = track.place(f * track.length, side * (W + 4.5)), h = p.h + side * 0.35, y = p.y + 2.2, b = tiles.at(p.x, p.z).frame(p.x, p.y, p.z, h);
      board(kind, p.x - Math.sin(h) * 0.25, y + tall / 2, p.z - Math.cos(h) * 0.25, h, w, tall);
      b.box(0, 2.1, 0, w + 0.2, tall + 0.2, 0.3, 0x5b3a2c, SNOW); b.box(0, 2.3 + tall, 0, w + 0.5, 0.45, 0.9, SNOW);
      for (const x of [-w * 0.36, w * 0.36]) b.box(x, -1.5, 0.3, 0.45, 4.5, 0.45, 0x7a4a32);
    }
    // Over the road: the summit's timber arch and our name above the ice tunnel
    const top = track.place(0.392 * track.length, 0), b = tiles.at(top.x, top.z).frame(top.x, top.y, top.z, top.h);
    for (const x of [-W - 1, W + 1]) { b.box(x, -1, 0, 1.3, 13.5, 1.3, 0x7a4a32, SNOW); b.box(x, -1, 0, 2.4, 2.4, 2.4, 0x8f93a8, SNOW); }
    b.box(0, 10.6, 0, 2 * W + 6, 0.9, 1, 0x9a5a34, SNOW); b.box(0, 8.9, 0, 2 * W + 2, 0.5, 0.7, 0x7a4a32, SNOW); b.box(0, 8.3, 0.2, 13.4, 6.8, 0.3, 0x5b3a2c, SNOW);
    board('peak', top.x - Math.sin(top.h) * 0.7, top.y + 11.7, top.z - Math.cos(top.h) * 0.7, top.h, 13, 6.5);
    const mouth = track.place(TUNNEL[0] * track.length - 1.4, 0);
    board('logo', mouth.x, mouth.y + 16.2, mouth.z, mouth.h, 11, 5.5);
    tiles.at(mouth.x, mouth.z).frame(mouth.x, mouth.y, mouth.z, mouth.h).box(0, 13.3, 0.35, 11.4, 5.8, 0.4, 0x5b3a2c, SNOW);
    // Both cable car stations carry their name on the wall that the road sees
    for (const t of [0, 1]) { const q = line.at(t, 0), h = line.h + t * Math.PI; board('ski', q[0] - Math.sin(h) * 9.95, q[1] - 0.7, q[2] - Math.cos(h) * 9.95, h, 11.6, 2.9); }
    // The badge on the big snowman's cap
    board('mark', cap[0], cap[1], cap[2], cap[3], 1.1, 0.95);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Uint16BufferAttribute(col, 3, true)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, vertexColors: true }));
    m.frustumCulled = false; m.matrixAutoUpdate = false; m.name = 'snow signs';
    return m;
  }

  /** Sky, moon, stars and pale peaks: one mesh that goes along with the camera. */
  function sky(THREE, rand) {
    const pos = [], col = [], idx = [], c = new THREE.Color(), e = new THREE.Color(), R = 500;
    const STOPS = [[-0.4, FOG], [0.015, FOG], [0.07, 0xffc4b0], [0.14, 0xee8fb4], [0.23, 0x9068c0], [0.36, 0x4a4aa2], [0.55, 0x2c3a86], [1, 0x223070]], glowAt = Math.atan2(SUN[0], SUN[2]);
    const v = (az, el, r, color) => { pos.push(Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r, Math.cos(az) * Math.cos(el) * r); c.set(color); col.push(c.r, c.g, c.b); return pos.length / 3 - 1; };
    // Mountains first: the sky behind them is then never painted.
    const peaks = (n, r, low, high, lit, dark) => {
      for (let i = 0; i < n; i++) {
        const az = (i + (rand() - 0.5) * 0.6) / n * 2 * Math.PI, h = low + (high - low) * rand() ** 1.4, w = h * (1.25 + rand() * 0.5), sunny = Math.sin(az - glowAt) > 0 ? 1 : -1;
        const top = [az, h], ridge = [az + (rand() - 0.5) * w * 0.35, -0.03], mid = [az + w * 0.06 * sunny, h * 0.52];
        for (const side of [-1, 1]) {
          const bright = side === sunny, tone = bright ? lit : dark;
          e.set(tone); const base = e.lerp(new THREE.Color(FOG), 0.85).getHex();
          const a = v(top[0], top[1], r, tone), m = v(mid[0], mid[1], r, tone), g = v(ridge[0], ridge[1], r, base), f = v(az + side * w, -0.03, r, base), s = v(az + side * w * 0.45, h * (0.5 + rand() * 0.12), r, tone);
          for (const t of [[a, m, s], [m, g, s], [g, f, s]]) idx.push(...(side > 0 ? t : [t[0], t[2], t[1]]));
        }
      }
    };
    peaks(15, 440, 0.07, 0.15, 0xffe3dc, 0x94a4e2); peaks(13, 465, 0.12, 0.235, 0xf9d3e0, 0xa3a8e4);
    const N = 32, rows = STOPS.length;
    const first = pos.length / 3;
    for (const [el, color] of STOPS) for (let i = 0; i <= N; i++) {
      const az = i / N * 2 * Math.PI, near = Math.max(0, Math.cos(az - glowAt)) ** 3;
      e.set(color).lerp(c.set(0xffd9a0), near * (el > 0.02 ? 0.7 : 0) * Math.max(0, 1 - el * 3.4));
      v(az, el * 1.45, R, e.getHex());
    }
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < N; i++) { const a = first + j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const spark = (az, el, r, color) => { const o = [v(az - r, el, 480, color), v(az, el - r, 480, color), v(az + r, el, 480, color), v(az, el + r, 480, color)]; idx.push(o[0], o[2], o[1], o[0], o[3], o[2]); };
    for (let i = 0; i < 70; i++) spark(rand() * 6.283, 0.36 + rand() * 0.55, 0.0011 + rand() * 0.0016, 0xfff6ff);
    // The moon of the logo
    const moon = (az, el, r) => { const out = [], inn = []; for (let i = 0; i <= 14; i++) { const a = -2.35 + i / 14 * 4.7 + Math.PI + 0.7; out.push(v(az + Math.cos(a) * r, el + Math.sin(a) * r, 478, 0xffe9a8)); const k = i / 14 * 2 - 1, b = 0.7 + Math.PI + k * 2.35, d = r * (0.28 + 0.72 * Math.abs(k) ** 1.6); inn.push(v(az + Math.cos(b) * d, el + Math.sin(b) * d, 478, 0xffe9a8)); } for (let i = 0; i < 14; i++) idx.push(out[i], inn[i], out[i + 1], inn[i], inn[i + 1], out[i + 1]); };
    moon(0.3, 0.4, 0.045);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
    m.frustumCulled = false; m.renderOrder = 5;             // last of the solid things: only what is still empty is painted
    return m;
  }

  /** Northern lights: ribbons that wave in the vertex shader. */
  function aurora(THREE) {
    const pos = [], up = [], idx = [], N = 50;
    [[-0.9, 2.3, 0.27, 0.22], [1.2, 2.2, 0.3, 0.24], [3.3, 2.2, 0.27, 0.22]].forEach(([from, wide, el, tall], k) => {
      const first = pos.length / 3;
      for (let i = 0; i <= N; i++) for (const j of [0, 0.18, 0.55, 1]) { pos.push(from + wide * i / N, el, tall); up.push(j, i / N, k); }
      for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) { const a = first + i * 4 + j; idx.push(a, a + 4, a + 1, a + 1, a + 4, a + 5); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('up', new THREE.Float32BufferAttribute(up, 3)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 } },
      vertexShader: `attribute vec3 up; uniform float uTime; varying mediump vec4 vC;
        void main() {
          float t = uTime * 0.25 + up.z * 2.1, x = up.y * 9.0;
          float az = position.x + 0.05 * sin(x * 1.7 + t * 1.9);
          float el = position.y + 0.045 * sin(x + t) + 0.02 * sin(x * 2.7 - t * 1.6) + position.z * up.x * (0.75 + 0.25 * sin(x * 3.1 + t * 2.3));
          float ends = smoothstep(0.0, 0.22, up.y) * smoothstep(1.0, 0.78, up.y), folds = 0.62 + 0.38 * sin(x * 4.3 + t * 2.7 + 1.5 * sin(x * 1.3 - t));
          vC = vec4(mix(vec3(0.3, 1.0, 0.72), vec3(0.55, 0.42, 1.0), smoothstep(0.2, 1.0, up.x)), (up.x < 0.1 ? 0.0 : up.x < 0.3 ? 0.78 : up.x < 0.7 ? 0.4 : 0.0) * ends * folds);
          vec3 p = cameraPosition + vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el)) * 430.0;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: 'varying mediump vec4 vC; void main() { gl_FragColor = vC; }',
    }));
    m.frustumCulled = false;
    return m;
  }

  /** Snow round the camera: a box of flakes that wraps, each a small triangle drawn out along the way it moves in the picture. */
  function snowfall(THREE, n, rand) {
    const g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(n * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = rand();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1.74, -1, 0, 1.74, -1, 0, 0, 2.01, 0], 3));      // one triangle round the flake
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = n;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uMove: { value: new THREE.Vector3() }, uWide: { value: 1.7 } },
      vertexShader: `attribute vec4 seed; uniform float uTime, uWide; uniform vec3 uMove; varying mediump vec3 vP;
        const vec3 BOX = vec3(44.0, 22.0, 44.0);
        void main() {
          vec3 fall = vec3(1.6 + sin(uTime * 0.7 + seed.w * 40.0) * 0.5, -2.6 - seed.w * 1.6, 0.8);
          vec3 p = mod(seed.xyz * BOX + fall * uTime + vec3(sin(uTime * 1.3 + seed.w * 30.0), 0.0, 0.0) * 0.4 - cameraPosition, BOX) - BOX * 0.5;
          vec4 a = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.0), b = projectionMatrix * vec4(mat3(viewMatrix) * (p + uMove), 1.0);
          float far = length(p), size = 0.045 + 0.055 * seed.w;
          vP = vec3(position.xy, 0.9 * smoothstep(2.2, 5.0, far) * smoothstep(22.0, 15.0, far));
          if (a.w < 1.0 || b.w < 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          vec2 way = (b.xy / b.w - a.xy / a.w) * vec2(uWide, 1.0);
          float l = length(way);
          vec2 d = l > 0.0001 ? way / l : vec2(0.0, 1.0);
          float r = size * projectionMatrix[1][1] / a.w;
          vP.z *= r / (r + 0.35 * l);
          vec2 at = d * position.y * (r + l * 0.5) + vec2(-d.y, d.x) * position.x * r;
          gl_Position = vec4(a.xy + at / vec2(uWide, 1.0) * a.w, a.zw);
        }`,
      fragmentShader: 'varying mediump vec3 vP; void main() { gl_FragColor = vec4(1.0, 1.0, 1.0, vP.z * max(0.0, 1.0 - dot(vP.xy, vP.xy))); }',
    }));
    m.frustumCulled = false; m.renderOrder = 9;
    return m;
  }

  function snowTexture(THREE) {
    const map = SH.stage3d.canvasTexture(THREE, 256, 256, g => {
      const rand = SH.stage3d.seeded(5);
      g.fillStyle = '#f3f5fc'; g.fillRect(0, 0, 256, 256);
      // Wind ripples that meet at the edges, and grains that glitter
      for (let y = 0; y < 256; y += 2) for (let x = 0; x < 256; x += 2) {
        const a = Math.PI * 2 / 256, r = Math.sin(a * (y * 3 + 40 * Math.sin(a * x) + 14 * Math.sin(a * (x * 3 + y * 2)))) * (0.6 + 0.4 * Math.sin(a * (x * 2 - y)));
        const k = 238 + r * 5 + (rand() - 0.5) * 9;
        g.fillStyle = `rgb(${k - 3},${k},${Math.min(255, k + 9)})`; g.fillRect(x, y, 2, 2);
      }
      for (let i = 0; i < 90; i++) { g.fillStyle = i % 3 ? '#ffffff' : '#c9d6f6'; g.fillRect(rand() * 256, rand() * 256, 1.6, 1.6); }
      g.fillStyle = '#fff'; g.fillRect(0, 250, 6, 6);
    });
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.NoColorSpace;
    return map;
  }

  /** The land: colour and haze from the corners, one look into the snow texture, all in screen colours. */
  function landMaterial(THREE, map) {
    const c = new THREE.Color(FOG).getHex(), m = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: map }, uFog: { value: new THREE.Vector3((c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255) }, uFar: { value: new THREE.Vector2(HAZE[0], HAZE[1]) } },
      vertexShader: `attribute vec3 tint; uniform vec2 uFar; varying mediump vec4 vC; varying vec2 vUv;
        void main() { vec4 q = modelViewMatrix * vec4(position, 1.0); vC = vec4(tint, smoothstep(uFar.x, uFar.y, -q.z)); vUv = uv; gl_Position = projectionMatrix * q; }`,
      fragmentShader: 'precision mediump float; uniform sampler2D uMap; uniform vec3 uFog; varying vec4 vC; varying highp vec2 vUv; void main() { gl_FragColor = vec4(mix(vC.rgb * texture2D(uMap, vUv).rgb, uFog, vC.a), 1.0); }',
    });
    m.map = map;      // so that SH.stage3d.dispose frees it
    return m;
  }

  function build({ THREE, scene, track, people }) {
    const rand = SH.stage3d.seeded(77), few = people.length > 2, { near: NEAR, full: FULL, small: SMALL } = few ? DETAIL_SMALL : DETAIL, all = new Map();
    const tiles = { at(x, z) { const key = Math.floor(x / TILE) + '|' + Math.floor(z / TILE); if (!all.has(key)) all.set(key, Object.assign(createBuilder(THREE), { key, Color: THREE.Color })); return all.get(key); } };
    const land = createLand(track), W = land.wall, line = cableLine(land), smoke = [];
    ground(tiles, track, land);
    lake(tiles, rand);
    tunnel(tiles, track, land, rand);
    cableParts(tiles, land, line);
    const taken = village(tiles, track, land, rand, smoke);
    taken.push([line.A[0], line.A[2], 17], [line.B[0], line.B[2], 17]);
    line.stops.forEach(t => { const p = line.at(t, 0); taken.push([p[0], p[2], 5]); });
    if (get('chalet-a')) taken.push([...SIGHTS.palace, 20]);

    for (const [f, side] of BOARDS) for (const back of [0, 9, 18]) { const p = track.place(f * track.length - back, side * (W + 4.5)); taken.push([p.x, p.z, back ? 1.5 : 4]); }

    const add = (geometry, material) => { const m = new THREE.Mesh(geometry, material); m.matrixAutoUpdate = false; scene.add(m); return m; };
    // --- Trees. Near the road good ones, in groups along the lap; far away plain ones inside the land's meshes.
    const GROUPS = 14, groups = Array.from({ length: GROUPS }, () => []), plain = new THREE.MeshBasicMaterial({ vertexColors: true });
    const free = (x, z, room) => Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r + 9 && taken.every(t => Math.hypot(x - t[0], z - t[1]) > t[2] + room);
    for (let i = 0, tries = 0; i < (few ? 270 : 310) && tries < 4000; tries++) {
      const s = rand() * track.length, side = rand() < 0.5 ? 1 : -1, off = side * (W + 3.5 + rand() ** 1.5 * 40), p = track.place(s, off), f = s / track.length;
      if (f > TUNNEL[0] - 0.01 && f < TUNNEL[1] + 0.01 && Math.abs(off) < W + 10) continue;
      if (land.look(p.x, p.z).d < W + 3 || !free(p.x, p.z, 2.5) || (!land.look(p.x, p.z).inside ? 0 : Math.hypot(p.x - LAKE.x, p.z - LAKE.z) < LAKE.r + 130 && rand() < 0.92) || Math.sin(s * 0.045 + side) + rand() * 1.6 < 0) continue;
      groups[Math.floor(f * GROUPS)].push([p.x, Math.max(land.height(p.x, p.z), p.y + 0.2), p.z, 0.65 + rand() * rand() * 1.1 + (Math.abs(off) > W + 14 ? 0.25 : 0)]);
      i++;
    }
    for (let i = 0, tries = 0; i < (few ? 400 : 560) && tries < 9000; tries++) {
      const x = -210 + rand() * 950, z = -310 + rand() * 950, q = land.look(x, z), d = q.d;
      if (d < W + 36 || d > 215 || !free(x, z, 3) || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 60 && (z < LAKE.z || x > LAKE.x) && rand() < 0.93 || Math.sin(x * 0.03 + 2 * Math.sin(z * 0.02)) + Math.sin(z * 0.037) + rand() * 1.8 < 0.2) continue;
      farPine(tiles.at(x, z).frame(x, land.height(x, z) - 1.1, z, rand() * 1.5, 0.9 + rand() * 0.8), rand() < 0.5); i++;
    }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), K = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();
    const shape = make => { const b = createBuilder(THREE); make(b); const g = b.geometry(); g.deleteAttribute('uv'); return g; };
    const many = (geometry, n, colorAt) => { const m = new THREE.InstancedMesh(geometry, plain, n); for (let i = 0; i < n; i++) m.setColorAt(i, colorAt(i)); m.matrixAutoUpdate = false; scene.add(m); return m; };
    const tree = shape(b => pine(b, 3, 5)), small = shape(b => farPine(b, false, true)), hidden = [], woods = [];
    for (const list of groups) if (list.length) {
      const m = many(tree, list.length, () => { const k = 0.86 + rand() * 0.14; return tint.setRGB(k, k, 1); });
      list.forEach(([x, y, z, k], i) => m.setMatrixAt(i, M.compose(P.set(x, y - 0.2, z), Q.setFromAxisAngle(UP, (rand() - 0.5) * 1.1), K.set(k, k * (0.9 + rand() * 0.35), k))));
      m.computeBoundingSphere();
      // The same trees with fewer corners, for when the whole group is far off.
      const far = new THREE.InstancedMesh(small, plain, list.length);
      far.instanceMatrix = m.instanceMatrix; far.instanceColor = m.instanceColor; far.boundingSphere = m.boundingSphere;
      far.matrixAutoUpdate = false; m.name = far.name = 'snow pines';
      scene.add(far);
      woods.push([m, far, m.boundingSphere]);
    }

    // --- The cap badge sits on the front of the big snowman's cap.
    const me = track.place(0.108 * track.length, -(W + 5)), mh = me.h + Math.PI / 2 + 0.5, my = Math.max(land.height(me.x, me.z), me.y - 0.2), front = 0.72 * 1.75;
    const badge = [me.x + Math.sin(mh) * front, my + 4.72 * 1.75, me.z + Math.cos(mh) * front, mh + Math.PI];
    scene.add(signs(THREE, tiles, track, land, badge, line));

    const map = snowTexture(THREE), snow = landMaterial(THREE, map);
    for (const b of all.values()) if (!b.empty) { const m = add(b.geometry(true), snow); m.name = 'snow land'; hidden.push([m, m.geometry.boundingSphere, m.geometry.userData]); }

    // --- What moves
    const dome = sky(THREE, rand), lights = aurora(THREE), flakes = snowfall(THREE, few ? 340 : 560, rand);
    dome.name = 'snow sky'; lights.name = 'snow lights'; flakes.name = 'snow flakes';
    scene.add(dome, lights, flakes);
    const CABINS = 8, cabins = many(shape(get('gondola') ? b => { b.frame(0, 0, 0, Math.PI / 2); b.model('gondola'); } : cabin), CABINS, i => tint.set(FAN[i % 4]));
    cabins.frustumCulled = false;
    const SKATERS = 11, skaters = many(shape(skater), SKATERS, i => tint.set([0xfb7185, 0x38bdf8, 0xfacc15, 0xa78bfa, 0xffffff, 0x4ade80][i % 6]));
    skaters.boundingSphere = new THREE.Sphere(new THREE.Vector3(LAKE.x, LAKE.y, LAKE.z), LAKE.r);
    const glide = Array.from({ length: SKATERS }, (_, i) => [(rand() - 0.5) * 50, (rand() - 0.5) * 50, 6 + rand() * 15, (i % 2 ? 1 : -1) * (4 + rand() * 3), rand() * 6]);
    const PUFFS = 5, puffs = many(shape(b => b.ball(0, 0, 0, 1, 0xefe8fb, 6)), smoke.length * PUFFS, () => tint.setRGB(1, 1, 1));
    const cloud = new THREE.Box3().setFromPoints(smoke.map(c => new THREE.Vector3(c[0] + 2, c[1] + 3, c[2]))).getBoundingSphere(new THREE.Sphere());
    cloud.radius += 6; puffs.boundingSphere = cloud;
    for (const m of [cabins, skaters, puffs]) { m.name = 'snow moving'; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    // Three hot-air balloons over the valley, one mesh that rises and sinks
    const BALLOONS = [[118, 52, 176, 0xfb7185], [352, 66, 128, 0x38bdf8], [440, 78, 330, 0xfacc15]];
    let balloons = null;
    if (get('balloon')) {
      const b = createBuilder(THREE);
      for (const [x, y, z, c] of BALLOONS) { b.frame(x, y, z, x, 1.15); b.model('balloon', c); }
      const g = b.geometry(); g.deleteAttribute('uv');
      balloons = new THREE.Mesh(g, plain); balloons.name = 'snow balloons'; scene.add(balloons);
    }
    let time = 0;
    const last = new Map(), move = flakes.material.uniforms.uMove.value;

    function update(dt) {
      time += dt;
      lights.material.uniforms.uTime.value = time;
      if (balloons) balloons.position.set(Math.sin(time * 0.05) * 9, Math.sin(time * 0.21) * 2.6, 0);
      flakes.material.uniforms.uTime.value = time % 2000;
      for (let i = 0; i < CABINS; i++) {
        const u = (time * 5 / line.l + i * 2 / CABINS) % 2, back = u > 1, p = line.at(back ? 2 - u : u, back ? -2.6 : 2.6);
        cabins.setMatrixAt(i, M.compose(P.set(p[0], p[1], p[2]), Q.setFromAxisAngle(UP, line.h), K.set(1.25, 1.25, 1.25)));
      }
      cabins.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < SKATERS; i++) {
        const [x, z, r, v, at] = glide[i], a = at + time * v / r, sway = Math.sin(time * 3 + at) * 0.35;
        skaters.setMatrixAt(i, M.compose(P.set(LAKE.x + x + Math.sin(a) * (r + sway), LAKE.y, LAKE.z + z + Math.cos(a) * (r + sway)), Q.setFromAxisAngle(UP, a + (v > 0 ? 1.57 : -1.57) + sway), K.set(1.25, 1.25, 1.25)));
      }
      skaters.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < smoke.length; i++) for (let k = 0; k < PUFFS; k++) {
        const t = (time * 0.16 + k / PUFFS + i * 0.37) % 1, c = smoke[i], size = (0.6 + 1.2 * t) * ramp(t, 0, 0.12) * (1 - ramp(t, 0.6, 1));
        puffs.setMatrixAt(i * PUFFS + k, M.compose(P.set(c[0] + t * t * 4, c[1] - 0.4 + t * 6.5, c[2] + Math.sin(t * 5 + i) * 0.7), Q.identity(), K.set(size, size, size)));
      }
      puffs.instanceMatrix.needsUpdate = true;
    }

    /** Snowflakes are drawn out by how this camera moved, and land that has faded into the fog is left out. */
    function eachView(v) {
      const at = v.camera.position, old = last.get(v);
      dome.position.copy(at);
      flakes.material.uniforms.uWide.value = v.camera.aspect;
      const f = v.car.at / track.count;
      flakes.visible = f < TUNNEL[0] + 0.004 || f > TUNNEL[1];          // it does not snow in the tunnel
      lights.visible = cabins.visible = flakes.visible;
      if (balloons) balloons.visible = flakes.visible;
      if (old) { move.subVectors(old, at).multiplyScalar(0.9); if (move.lengthSq() > 9) move.set(0, 0, 0); old.copy(at); } else { move.set(0, 0, 0); last.set(v, at.clone()); }
      for (let i = 0; i < woods.length; i++) { const [near, far, s] = woods[i], d = at.distanceTo(s.center) - s.radius; near.visible = d < NEAR; far.visible = d >= NEAR && d < FAR; }
      for (let i = 0; i < hidden.length; i++) {
        const [m, s, { parts, boxes }] = hidden[i];
        m.visible = at.distanceTo(s.center) - s.radius < FAR;
        if (!m.visible) continue;
        const a = boxes[0].distanceToPoint(at) < FULL, b = boxes[1].distanceToPoint(at) < FULL;
        m.geometry.setDrawRange(...parts[a && b ? 'both' : a ? 'A' : b ? 'B' : 'none']);
      }
      skaters.visible = at.distanceTo(skaters.boundingSphere.center) - LAKE.r < SMALL;
      puffs.visible = at.distanceTo(cloud.center) - cloud.radius < SMALL;
    }
    update(0);
    return { update, eachView };
  }

  window.SH_RACE_SCENES = window.SH_RACE_SCENES || {};
  window.SH_RACE_SCENES.snow = {
    sky: 0xf0a6bf, fog: FOG, fogFrom: HAZE[0], fogTo: HAZE[1], light: [0xfff1ea, 0x8a9fe0, 2.7],
    road: { road: [0x5d6884, 0x58627e], kerb: [0xf8fafc, 0xfb7185], ground: [0xf1f3fd, 0xe6ecfb], wall: [0x2f4fa8, 0x38bdf8], verge: 0xd5def5, boards: false, groundWidth: 2, groundEnd: 0xf4f6ff, snow: 0.6, arch: 'arch-snow' },
    fx: { spray: 'snow', dust: 0xf3f6ff, smoke: 0xeef0ff },
    build, BOARDS, poles, STANDS, SIGHTS, createLand, createBuilder,
  };
})();
