// Small Hours Racing: Sunny Coast. An island road in the sun: a beach, a cliff road past the lighthouse,
// a humpback bridge that throws the cars a little, and a village. The sea is always on the right,
// the railway always on the left.
//
// Almost everything here never moves and is baked into one mesh per stretch of the lap (createPaint): position,
// colour with the light in it, and how much the wind takes it. One small shader draws all of it, and that shader
// sways the palms and rocks the boats, so they cost no extra draw calls. The sea, sky, train, gulls and UFOs are apart.
(function () {
  'use strict';

  const COAST = {
    name: trKey('Sunny Coast'), id: 'coast', label: 'Sunny Coast', width: 15.5, grass: 5.5,
    points: [
      [0, -40, 3], [0, 60, 3], [0, 160, 3], [-6, 250, 3], [-22, 330, 4], [-4, 410, 6.5], [58, 466, 9.5], [140, 476, 11.5], [215, 452, 12],
      [290, 456, 12], [350, 492, 11.5], [414, 500, 10], [452, 456, 8.5], [450, 390, 9.8], [462, 320, 6.5],
      [480, 250, 5.4], [486, 200, 5.9], [488, 166, 8.2], [487, 136, 9.4], [485, 106, 6.8], [480, 70, 4.6], [474, 34, 4.2], [471, -20, 3.6],
      [490, -90, 3.5], [474, -152, 3.5], [414, -172, 3.5], [352, -146, 4], [292, -112, 5.5], [232, -140, 5], [190, -196, 3.5], [120, -226, 3], [44, -206, 3], [6, -140, 3],
    ],
    // A UFO hovers here: every `every` seconds its light beam is on for `lasts` seconds.
    hazards: [
      { type: 'beam', at: 0.13, off: 1.5, radius: 5, every: 9, lasts: 5 },
      { type: 'beam', at: 0.645, off: -1.5, radius: 5, every: 10, lasts: 5 },
    ],
  };
  // Along the lap: where the road stands on the bridge, and what lies to its right:
  // [at, metres from the barrier to the water, 0 beach .. 1 cliff]
  const BRIDGE = [0.523, 0.606];
  const SHORE = [
    [0, 24, 0], [0.12, 21, 0], [0.16, 15, 0.5], [0.2, 11, 1], [0.27, 12, 1], [0.3, 22, 1], [0.33, 13, 1], [0.38, 12, 1], [0.43, 17, 0.75], [0.48, 15, 0.7],
    [0.515, 6, 1], [0.614, 6, 1], [0.635, 17, 0.1], [0.7, 25, 0], [0.75, 20, 0], [0.79, 14, 0.7], [0.83, 16, 0.4], [0.87, 22, 0], [1, 24, 0],
  ];

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /** What lies right of the road at a place on the lap: { width, cliff, bridge }. */
  function shoreAt(at) {
    let k = 0;
    while (k < SHORE.length - 2 && SHORE[k + 1][0] <= at) k++;
    const a = SHORE[k], b = SHORE[k + 1], t = smooth(a[0], b[0], at);
    return { width: mix(a[1], b[1], t), cliff: mix(a[2], b[2], t), bridge: at > BRIDGE[0] && at < BRIDGE[1] };
  }

  const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
  function noise(x, z) {
    const i = Math.floor(x), k = Math.floor(z), u = smooth(0, 1, x - i), v = smooth(0, 1, z - k);
    return mix(mix(hash(i, k), hash(i + 1, k), u), mix(hash(i, k + 1), hash(i + 1, k + 1), u), v);
  }

  const C = {
    grass: 0x86d23c, grass2: 0x6cc234, grass3: 0xa4e052, sand: 0xffdf94, sand2: 0xffeab4, wet: 0xe8bd78, shallow: 0x8ff0dc, deep: 0x2fb6d8,
    rock: 0xe6cfae, rock2: 0xc9a988, rock3: 0xb08e78, stone: 0xf0e8dc, stone2: 0xdcd3cc, trunk: 0xb77a45, trunk2: 0x9a6236, leaf: 0x3fb83a, leaf2: 0x63cf3c, leaf3: 0x2b9c4a,
    white: 0xffffff, cream: 0xfff4dc, red: 0xef3b3b, coral: 0xff5d4a, blue: 0x2f7df0, navy: 0x1d3f8f, sky: 0x38bdf8, violet: 0xa78bfa, rose: 0xfb7185, yellow: 0xfacc15, orange: 0xff9a2e, dark: 0x33405e, wood: 0xc98a4b,
  };
  const HAPPY = [C.red, C.sky, C.yellow, C.rose, C.violet, C.orange];
  const SUN = [-0.44, 0.74, 0.51];

  /** Collects lit triangles. Shapes are given in a frame set by at(): x left, y up, z ahead. */
  function createPaint(THREE) {
    const pos = [], col = [], move = [];
    let ox = 0, oy = 0, oz = 0, s = 0, c = 1, k = 1, sway = 0, root = 0, bob = 0, phase = 0;
    const rgb = v => (Array.isArray(v) ? v : [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]);
    function corner(p, n, color) {
      const x = p[0], y = p[1], z = p[2];
      let lit = ((c * n[0] + s * n[2]) * SUN[0] + n[1] * SUN[1] + (c * n[2] - s * n[0]) * SUN[2]) + 0.25;
      lit = lit < 0 ? 0 : lit > 1 ? 1 : lit * lit * (3 - 2 * lit);
      pos.push(ox + (c * x + s * z) * k, oy + y * k, oz + (c * z - s * x) * k);
      // Shade is violet-blue, never grey: that keeps the colours happy.
      col.push(Math.min(255, color[0] * (182 + 80 * lit)), Math.min(255, color[1] * (184 + 76 * lit)), Math.min(255, color[2] * (220 + 32 * lit)), 255);
      const h = Math.max(0, y - root) * k;
      move.push(Math.min(255, sway * h * h), bob, phase, 0);
    }
    const flat = (a, b, d, up) => {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = (Math.hypot(...n) || 1) * (up && n[1] < 0 ? -1 : 1);
      return [n[0] / l, n[1] / l, n[2] / l];
    };
    const m = {
      at(x, y, z, turn, size) { ox = x; oy = y; oz = z; s = Math.sin(turn || 0); c = Math.cos(turn || 0); k = size || 1; return m; },
      /** How the wind and the waves move what follows: sway grows with the height above `from`, bob lifts all of it. */
      moves(sw, bo, ph, from) { sway = sw || 0; bob = bo || 0; phase = (ph || 0) * 255; root = from || 0; return m; },
      /** One triangle; colours for its corners, or one. Without a normal it is flat and faces up. */
      tri(a, b, d, ca, cb, cd, n) { const f = n || flat(a, b, d, true), q = rgb(ca); corner(a, f, q); corner(b, f, cb == null ? q : rgb(cb)); corner(d, f, cd == null ? q : rgb(cd)); },
      quad(a, b, d, e, color, n) { m.tri(a, b, d, color, null, null, n); m.tri(a, d, e, color, null, null, n); },
      /** x, z: the middle; y: the underside. top narrows the upper end. */
      box(x, y, z, w, h, d, color, top) {
        const t = top ?? 1, p = (i, j, l) => [x + i * w / 2 * (j ? t : 1), y + j * h, z + l * d / 2 * (j ? t : 1)];
        m.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), color, [0, 1, 0]);
        m.quad(p(-1, 0, 1), p(1, 0, 1), p(1, 1, 1), p(-1, 1, 1), color, [0, 0, 1]);
        m.quad(p(1, 0, -1), p(-1, 0, -1), p(-1, 1, -1), p(1, 1, -1), color, [0, 0, -1]);
        m.quad(p(1, 0, 1), p(1, 0, -1), p(1, 1, -1), p(1, 1, 1), color, [1, 0, 0]);
        m.quad(p(-1, 0, -1), p(-1, 0, 1), p(-1, 1, 1), p(-1, 1, -1), color, [-1, 0, 0]);
      },
      /** A standing tube or cone; color may be a list, one for each side in turn. */
      tube(x, y, z, r0, r1, h, sides, color, cap) {
        const list = Array.isArray(color) ? color : [color], up = (r0 - r1) / Math.hypot(h, r0 - r1);
        for (let i = 0; i < sides; i++) {
          const a = i / sides * 6.2832, b = (i + 1) / sides * 6.2832, q = rgb(list[i % list.length]);
          const na = [Math.sin(a), up, Math.cos(a)], nb = [Math.sin(b), up, Math.cos(b)], p = (n, r, yy) => [x + n[0] * r, yy, z + n[2] * r];
          corner(p(na, r0, y), na, q); corner(p(nb, r0, y), nb, q); corner(p(nb, r1, y + h), nb, q);
          if (r1 > 0) { corner(p(na, r0, y), na, q); corner(p(nb, r1, y + h), nb, q); corner(p(na, r1, y + h), na, q); }
          if (cap && r1 > 0) m.tri([x, y + h, z], p(na, r1, y + h), p(nb, r1, y + h), q, null, null, [0, 1, 0]);
        }
      },
      /** A ball, stretched; rough > 0 makes it a stone with flat faces. color may be (turn 0..1, height -1..1) => colour. */
      ball(x, y, z, rx, ry, rz, color, sides, rings, rough) {
        const at = (i, j) => {
          const a = i % sides / sides * 6.2832, e = (j / rings - 0.5) * 3.1416, w = 1 - (rough ? rough * hash(i % sides + x * 3.1 + ox, j * 7 + z + oz) : 0);
          const n = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
          return { n, p: [x + n[0] * rx * w, y + n[1] * ry * w, z + n[2] * rz * w] };
        };
        for (let j = 0; j < rings; j++) for (let i = 0; i < sides; i++) {
          const a = at(i, j), b = at(i + 1, j), d = at(i + 1, j + 1), e = at(i, j + 1), q = rgb(typeof color === 'function' ? color(i, (j + 0.5) / rings * 2 - 1) : color);
          const face = (u, v, w) => {
            let f = null;
            if (rough) { f = flat(u.p, v.p, w.p); if (f[0] * u.n[0] + f[1] * u.n[1] + f[2] * u.n[2] < 0) f = f.map(g => -g); }
            corner(u.p, f || u.n, q); corner(v.p, f || v.n, q); corner(w.p, f || w.n, q);
          };
          if (j > 0) face(a, b, d);
          if (j < rings - 1) face(a, d, e);
        }
      },
      /** A model from models.js, with the same sun on it as on everything else here. */
      mesh(model, paints) {      // paints: { wall, roof, body }: other colours for these
        const KINDS = window.SH_RACE_MODELS.KINDS, own = {};
        for (const name in paints) own[KINDS.indexOf(name)] = rgb(paints[name]);
        for (const i of model.faces) {
          const v = model.corners[i], n = col.length;
          corner(v.p, v.n, own[v.kind] || v.color);
          for (let j = 0; j < 3; j++) col[n + j] = v.glow ? 255 * v.color[j] : col[n + j] * (0.45 + 0.55 * v.light);
        }
      },
      raw: { pos, col, move },
      size: () => pos.length / 3,
      /** One mesh of this and what `more` others collected, in that order. plain: for three's own materials, which want linear colours. */
      geometry(plain, more) {
        const g = new THREE.BufferGeometry(), all = [m, ...(more || [])], n = all.reduce((v, o) => v + o.size(), 0);
        const P = new Float32Array(n * 3), T = new Uint8Array(n * 4), W = new Uint8Array(n * 4);
        let a = 0;
        for (const { raw } of all) {
          P.set(raw.pos, a * 3); T.set(raw.col, a * 4); W.set(raw.move, a * 4);
          a += raw.pos.length / 3;
        }
        g.setAttribute('position', new THREE.BufferAttribute(P, 3));
        if (plain) {
          const q = new THREE.Color(), out = new Float32Array(n * 3);
          for (let i = 0; i < n; i++) q.setRGB(T[i * 4] / 255, T[i * 4 + 1] / 255, T[i * 4 + 2] / 255, THREE.SRGBColorSpace).toArray(out, i * 3);
          g.setAttribute('color', new THREE.BufferAttribute(out, 3));
        } else {
          g.setAttribute('tint', new THREE.BufferAttribute(T, 4, true));
          g.setAttribute('move', new THREE.BufferAttribute(W, 4, true));
        }
        g.computeBoundingSphere();
        return g;
      },
    };
    return m;
  }

  // ---------------------------------------------------------------- things along the road

  /** Far away a palm is a stick with six leaves (far = true). `shape` keeps both looks alike. */
  const palmShape = (rand, tall) => { const lean = 0.8 + rand() * 1.6, a = rand() * 6.28; return { h: tall || 6.5 + rand() * 3.5, lx: Math.sin(a) * lean, lz: Math.cos(a) * lean, ph: rand(), turn: rand() * 6 }; };
  function palm(m, rand, shape, far) {
    const { h, lx, lz, ph, turn } = shape;
    m.moves(1.5, 0, ph);
    if (far) {
      for (const [x, z] of [[0.3, 0], [0, 0.3]]) m.quad([-x, 0, -z], [x, 0, z], [lx + x * 0.6, h, lz + z * 0.6], [lx - x * 0.6, h, lz - z * 0.6], C.trunk, [0.5, 0.3, 0.2]);
      for (let k = 0; k < 6; k++) {
        const b = turn + k / 6 * 6.2832, s = Math.sin(b), c = Math.cos(b), q = (l, w, y) => [lx + s * l + c * w, h + y, lz + c * l - s * w], green = [C.leaf, C.leaf2, C.leaf3][k % 3];
        m.tri([lx, h + 0.1, lz], q(1.9, 0.75, 0.4), q(1.9, -0.75, 0.4), green, null, null, [0, 0.9, 0]); m.tri(q(1.9, 0.75, 0.4), q(1.9, -0.75, 0.4), q(3.7, 0, -0.9), green, null, null, [s * 0.3, 0.8, c * 0.3]);
      }
      m.moves();
      return;
    }
    const N = 3, S = 4, ring = (j, i) => { const t = j / N, r = mix(0.36, 0.19, t) * (j ? 1 : 1.35), b = i / S * 6.2832; return { n: [Math.sin(b), 0.1, Math.cos(b)], p: [lx * t * t + Math.sin(b) * r, h * t, lz * t * t + Math.cos(b) * r] }; };
    for (let j = 0; j < N; j++) for (let i = 0; i < S; i++) {
      const p = ring(j, i), q = ring(j, i + 1), u = ring(j + 1, i + 1), v = ring(j + 1, i);
      m.quad(p.p, q.p, u.p, v.p, j % 2 ? C.trunk : C.trunk2, p.n);
    }
    const leaves = 7;
    for (let k = 0; k < leaves; k++) {
      const b = turn + k / leaves * 6.2832 + rand() * 0.3, s = Math.sin(b), c = Math.cos(b), len = 3.1 + rand() * 0.9, up = 0.5 + rand() * 0.7, green = [C.leaf, C.leaf2, C.leaf3][k % 3];
      const at = (t, side) => { const r = t * len, w = side * Math.sin(Math.min(1, t * 1.05 + 0.12) * 3.1) * 0.62, y = h + 0.1 + up * Math.sin(t * 2.3) - 1.75 * t * t - Math.abs(side) * 0.3; return [lx + s * r + c * w, y, lz + c * r - s * w]; };
      for (let j = 0; j < 3; j++) {
        const t = j / 3, u = (j + 1) / 3;
        for (const side of [1, -1]) {
          const n = [c * side * 0.45, 0.85, -s * side * 0.45];
          if (j === 2) { m.tri(at(t, 0), at(t, side), at(1, 0), green, green, C.leaf2, n); continue; }
          m.tri(at(t, 0), at(t, side), at(u, side), green, null, null, n); m.tri(at(t, 0), at(u, side), at(u, 0), green, null, null, n);
        }
      }
    }
    m.ball(lx + 0.25, h - 0.2, lz, 0.26, 0.28, 0.26, C.trunk2, 4, 2);
    m.moves();
  }

  function parasol(m, rand, color) {
    m.tube(0, 0, 0, 0.07, 0.07, 2.6, 3, C.white);
    m.moves(0.8, 0, rand());
    m.tube(0, 2.1, 0, 1.9, 0, 0.85, 10, [color, C.white]);
    m.moves();
    if (m.far) return;
    for (const x of [-1.25, 1.25]) {      // two loungers
      const towel = HAPPY[Math.floor(rand() * 6)];
      m.box(x, 0.28, 0.2, 0.75, 0.1, 1.5, towel);
      m.quad([x - 0.37, 0.38, -0.5], [x + 0.37, 0.38, -0.5], [x + 0.37, 0.95, -1.05], [x - 0.37, 0.95, -1.05], towel, [0, 0.8, 0.6]);
      for (const e of [1, -1]) m.quad([x + e * 0.3, 0, -0.5], [x + e * 0.3, 0, 0.85], [x + e * 0.3, 0.28, 0.85], [x + e * 0.3, 0.28, -0.5], C.white, [e, 0, 0]);
    }
  }

  /** A house with a pitched roof along z. */
  function house(m, w, h, d, wall, roof, trim, turned) {
    const r = w * 0.42, e = 0.45, W = w / 2 + e, D = d / 2 + e;
    m.box(0, -2, 0, w, h + 2, d, wall);
    for (const q of [1, -1]) {
      m.tri([-w / 2, h, q * d / 2], [w / 2, h, q * d / 2], [0, h + r, q * d / 2], wall, null, null, [0, 0, q]);
      m.quad([0, h + r, -D], [0, h + r, D], [q * W, h - e * 0.84, D], [q * W, h - e * 0.84, -D], roof, [q * 0.64, 0.77, 0]);
      if (m.far) {      // windows only where a driver looks: towards the road and back along it
        const front = turned ? 1 : -1;
        if (q === front) for (const z of [-d / 4, d / 4]) pane(m, q * (w / 2 + 0.06), h * 0.42, z, 1.4, h * 0.36, null, 'x', q);
        if (q > 0) continue;
        for (const x of [-w / 4, w / 4]) pane(m, x, h * 0.42, q * (d / 2 + 0.06), 1.4, h * 0.36, null, 'z', q);
      }
      m.quad([0, h + r + 0.05, q * D], [W, h - e * 0.84, q * D], [W, h - e * 0.84 - 0.35, q * D], [0, h + r - 0.35, q * D], trim, [0, 0.2, q]);
      m.quad([0, h + r + 0.05, q * D], [-W, h - e * 0.84, q * D], [-W, h - e * 0.84 - 0.35, q * D], [0, h + r - 0.35, q * D], trim, [0, 0.2, q]);
      if (m.far) continue;
      for (const z of d > 6 ? [-d / 4, d / 4] : [0]) pane(m, q * (w / 2 + 0.04), h * 0.42, z, 1.2, h * 0.34, trim, 'x', q);
      for (const x of [-w / 4, w / 4]) pane(m, x, h * 0.42, q * (d / 2 + 0.04), 1.2, h * 0.34, trim, 'z', q);
    }
  }
  function pane(m, x, y, z, w, h, trim, axis, q) {
    const put = (e, ww, hh, color) => axis === 'x'
      ? m.quad([x + e * q, y - hh, z - ww], [x + e * q, y - hh, z + ww], [x + e * q, y + hh + h, z + ww], [x + e * q, y + hh + h, z - ww], color, [q, 0, 0])
      : m.quad([x - ww, y - hh, z + e * q], [x + ww, y - hh, z + e * q], [x + ww, y + hh + h, z + e * q], [x - ww, y + hh + h, z + e * q], color, [0, 0, q]);
    if (trim != null) put(0, w / 2 + 0.15, 0.15, trim); put(0.05, w / 2, 0, 0x5fc9f2);
  }

  /** The red beach hut on stilts, with a veranda towards the sea and a lifebelt. */
  function beachHut(m) {
    if (m.far) { m.box(-1, 0, 0, 7.4, 1.1, 6.2, C.wood); m.lift(1.1); house(m, 5, 3, 5.4, 0xe23b36, 0x9aa7bd, C.white); m.lift(0); return; }
    for (const [x, z] of [[-2.4, -2.6], [2.4, -2.6], [-2.4, 2.6], [2.4, 2.6], [-4.4, -2.6], [-4.4, 2.6]]) m.box(x, -2, z, 0.3, 3, 0.3, C.wood);
    m.box(-1, 0.9, 0, 7.4, 0.22, 6.2, C.wood);
    m.lift(1.1);
    house(m, 5, 3, 5.4, 0xe23b36, 0x9aa7bd, C.white);
    for (let k = -2; k <= 2; k++) m.box(-4.5, 0, k * 1.35, 0.12, 1, 0.12, C.white);
    m.box(-4.5, 0.95, 0, 0.16, 0.12, 5.8, C.white);
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.2832, b = (k + 1) / 8 * 6.2832, p = (r, t) => [2.62, 1.6 + Math.cos(t) * r, Math.sin(t) * r]; m.quad(p(0.35, a), p(0.7, a), p(0.7, b), p(0.35, b), k % 2 ? C.white : C.orange, [1, 0, 0]); }
    m.lift(0);
  }

  /** An open boat, 1 long 4 m. */
  function hull(m, w, h, l, color, inside) {
    const rim = [[0, l * 0.56], [w / 2, l * 0.2], [w / 2, -l * 0.4], [w * 0.38, -l / 2], [-w * 0.38, -l / 2], [-w / 2, -l * 0.4], [-w / 2, l * 0.2]];
    rim.forEach((p, i) => {
      const q = rim[(i + 1) % rim.length], low = 0.66, n = [(p[0] + q[0]), 0.1, (p[1] + q[1]) * 0.4], r = Math.hypot(...n), nn = n.map(v => v / r), up = i === 0 || i === 6 ? 1 : 0;
      const pa = [p[0], h + (i === 0 ? h * 0.35 : 0), p[1]], qa = [q[0], h + (up && i === 6 ? h * 0.35 : 0), q[1]], pm = [p[0] * 0.95, h * 0.68, p[1] * 0.97], qm = [q[0] * 0.95, h * 0.68, q[1] * 0.97];
      m.quad(pm, qm, qa, pa, C.white, nn);
      m.quad([p[0] * low, 0, p[1] * 0.86], [q[0] * low, 0, q[1] * 0.86], qm, pm, color, nn);
      m.tri([0, h * 0.8, 0], [p[0] * 0.93, h * 0.82, p[1] * 0.93], [q[0] * 0.93, h * 0.82, q[1] * 0.93], inside, null, null, [0, 1, 0]);
    });
  }
  function sailBoat(m, rand, color, size) {
    m.moves(0, 26, rand());
    m.lift(-0.45); hull(m, 2.6, 1.3, 7, color, C.wood); m.box(0, 1, -0.9, 1.3, 0.6, 2, C.white); m.tube(0, 0.9, 0.5, 0.09, 0.05, 8.6, 4, C.white);
    const bulge = [0.8, 0.2, -0.5];
    m.tri([0.05, 1.9, 0.3], [0.6, 1.9, -3.2], [0.05, 9, 0.35], C.white, C.white, color, bulge);
    m.tri([0.02, 1.7, 0.8], [0.4, 1.7, 3.6], [0.02, 7.6, 0.6], color, color, C.white, bulge);
    m.moves(); m.lift(0);
  }

  // Stones and trees come as shapes too: made once, drawn simply from afar and fully close by.
  function rock(rand, r, color) {
    const a = r * (0.9 + rand() * 0.4), b = r * (0.55 + rand() * 0.4), c = r * (0.9 + rand() * 0.4), paint = color || (rand() < 0.5 ? C.rock : C.rock2);
    return m => m.ball(0, r * 0.15, 0, a, b, c, paint, m.far ? 5 : 6, m.far ? 3 : 4, 0.34);
  }
  function roundTree(rand, r) {      // simple: a little plainer, for trees that never stand near the road
    const ph = rand(), g = [C.leaf, C.leaf2, C.leaf3][Math.floor(rand() * 3)];
    return (m, simple) => {
      const far = m.far || simple;
      m.tube(0, -0.4, 0, m.far ? 0.4 : 0.26, m.far ? 0 : 0.2, r + 0.9, far ? 3 : 5, C.trunk2);
      m.moves(0.25, 0, ph);
      if (far) m.ball(0.2, r * 1.4 + 0.3, 0.15, r * 1.1, r, r * 1.1, g, 5, m.far ? 3 : 4, 0.12);
      else { m.ball(0, r * 1.45 + 0.3, 0, r, r * 0.95, r, g, 7, 5, 0.12); m.ball(r * 0.5, r + 0.4, r * 0.4, r * 0.62, r * 0.55, r * 0.62, g, 6, 4, 0.12); }
      m.moves();
    };
  }
  function cypress(rand) {
    const h = 5 + rand() * 3, ph = rand();
    return (m, simple) => { const far = m.far || simple, k = far ? 4 : 5; if (!far) m.tube(0, -0.3, 0, 0.18, 0.18, 1, 4, C.trunk2); m.moves(0.35, 0, ph); if (far) { m.tube(0, 0.5, 0, 0.7, 1, h * 0.35, k, C.leaf3); m.tube(0, 0.5 + h * 0.35, 0, 1, 0, h * 0.65, k, C.leaf3); } else [[0, 0.5, 0.3, 1], [0.3, 1, 0.68, 0.7], [0.68, 0.7, 1, 0]].forEach(([a, r, b, q], j) => m.tube(0, 0.4 + h * a, 0, r, q, h * (b - a), 6, j % 2 ? [0x2b9c4a, 0x35a850] : [0x268f45, 0x2f9f4b])); m.moves(); };
  }

  function balloon(m, ph, colors) {
    m.moves(0, 150, ph);
    const sides = m.far ? 8 : 10;
    m.ball(0, 9, 0, 4.6, 5.2, 4.6, (i, y) => (Math.abs(y) < 0.18 ? colors[2] : colors[i % 2]), sides, m.far ? 5 : 7);
    m.tube(0, 2.4, 0, 0.9, 2.3, 2.5, sides, [colors[0], colors[1]]);
    if (m.far) { m.box(0, -0.3, 0, 1.6, 1.3, 1.6, C.wood, 1.1); m.moves(); return; }
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.quad([x * 0.62, 0.9, z * 0.62], [x * 0.7, 0.9, z * 0.7], [x * 0.75, 2.6, z * 0.75], [x * 0.67, 2.6, z * 0.67], C.dark, [0, 0, 1]);
    m.box(0, -0.3, 0, 1.5, 1.2, 1.5, C.wood, 1.12); m.box(0, 0.85, 0, 1.75, 0.16, 1.75, 0x8d5a30);
    m.moves();
  }

  const model = name => window.SH_RACE_MODELS?.get(name);

  /** A villa with its front to +x: kind a, b or c. A `plain` one stands behind others and stays simple close by too. */
  function villa(m, kind, wall, roof, plain) {
    if (!m.far && !plain) { m.mesh(model('villa-' + kind), { wall, roof }); return; }
    if (kind !== 'b') { m.mesh(model('villa-far'), { wall, roof }); return; }
    m.box(0, -2, 0, 5.8, 10.6, 6.4, wall); m.box(0, 8.3, 0, 6.2, 1.1, 6.9, C.white);
    for (const y of [3.6, 6.3]) { m.quad([3, y, -2.4], [3, y, 2.4], [3, y + 1.4, 2.4], [3, y + 1.4, -2.4], 0x5fb0dc, [1, 0, 0]); for (const q of [1, -1]) m.quad([-1.8, y, q * 3.3], [1.8, y, q * 3.3], [1.8, y + 1.4, q * 3.3], [-1.8, y + 1.4, q * 3.3], 0x5fb0dc, [0, 0, q]); }
    m.quad([2.9, 2.8, -2.8], [2.9, 2.8, 2.8], [4.9, 2.2, 2.8], [4.9, 2.2, -2.8], roof, [0.3, 0.95, 0]);
  }

  /** Somebody who watches the race, and jumps. */
  function fan(m, rand, x, y, z) {
    const h = 1.0 + rand() * 0.3, shirt = HAPPY[Math.floor(rand() * 6)], skin = [0xffd9b8, 0xe0a878, 0x9a6540, 0xf2c49b][Math.floor(rand() * 4)];
    m.moves(0, 12 + rand() * 26, rand());
    m.tube(x, y, z, 0.24, 0.2, h, 3, shirt);
    m.ball(x, y + h + 0.17, z, 0.2, 0.23, 0.2, skin, 4, 3);
    const wave = rand();
    if (wave < 0.3) { const c = HAPPY[Math.floor(rand() * 6)]; m.quad([x, y + h + 0.5, z + 0.2], [x, y + h + 1.0, z + 0.2], [x, y + h + 1.0, z + 0.95], [x, y + h + 0.5, z + 0.95], c, [0.7, 0.5, 0]); m.quad([x, y + h * 0.7, z + 0.17], [x, y + h + 1.0, z + 0.17], [x, y + h + 1.0, z + 0.23], [x, y + h * 0.7, z + 0.23], C.white, [1, 0, 0]); }
    else if (wave < 0.75) for (const q of [1, -1]) m.tri([x, y + h * 0.85, z + q * 0.16], [x, y + h * 0.62, z + q * 0.2], [x, y + h + 0.45, z + q * 0.42], skin, null, null, [0.8, 0.5, 0]);
    m.moves();
  }
  /** A grandstand full of people, its front to +x. */
  function stand(m, rand, share) {
    m.mesh(model(m.far ? 'stand-far' : 'stand'));
    if (m.far) { for (let r = 0; r < 3; r++) for (let k = 0; k < 9; k++) { const z = -6 + k * 1.5 + (r % 2) * 0.6, x = 1.8 - r * 1.8, y = 2 + r * 1.05; m.quad([x, y, z - 0.45], [x, y, z + 0.45], [x, y + 1.1, z + 0.45], [x, y + 1.1, z - 0.45], HAPPY[(k * 5 + r * 2) % 6], [0.9, 0.4, 0]); } return; }
    for (let r = 0; r < 5; r++) for (let k = 0; k < 13; k++) if (rand() < share) { if (r > 1) { const z = -6.6 + k * 1.1, x = 1.62 - r * 0.95, y = 1.72 + r * 0.62; m.quad([x, y, z - 0.22], [x, y, z + 0.22], [x, y + 1.1, z + 0.19], [x, y + 1.1, z - 0.19], HAPPY[(k * 5 + r) % 6], [0.9, 0.4, 0]); m.quad([x, y + 1.12, z - 0.17], [x, y + 1.12, z + 0.17], [x, y + 1.5, z + 0.14], [x, y + 1.5, z - 0.14], [0xffd9b8, 0xe0a878, 0x9a6540][(k + r) % 3], [0.9, 0.4, 0]); } else fan(m, rand, 1.62 - r * 0.95, 1.72 + r * 0.62, -6.6 + k * 1.1 + rand() * 0.3); }
  }
  function flamingo(m, ph) {
    m.moves(0, 26, ph);
    if (m.far) { m.tube(0, 0, 0, 2.3, 2.1, 0.8, 7, 0xff78a8, true); m.box(1.7, 0.6, 0, 0.7, 3.4, 0.7, 0xff78a8); m.box(2.4, 3.5, 0, 1.6, 0.9, 0.8, 0xff78a8); m.box(3.3, 3.2, 0, 0.6, 0.6, 0.5, C.white); } else m.mesh(model('flamingo'));
    m.moves();
  }
  function yacht(m, ph, color) {
    m.moves(0, 14, ph);
    if (m.far) { hull(m, 3.8, 1.7, 11, color, C.white); m.box(0, 1.4, -0.6, 2.7, 1.6, 4.2, C.white, 0.8); m.box(0, 1.9, -0.6, 2.75, 0.6, 4, 0x27456f); } else m.mesh(model('yacht'), { body: color });
    m.moves();
  }
  /** A pier of planks from `from` to `to` metres (towards -x); the frame stands on its deck. */
  function pier(m, from, to, w, down) {
    m.box(-(from + to) / 2, -0.35, 0, to - from, 0.35, w, 0xd9a468);
    if (m.far) return;
    for (let x = from + 0.8; x < to; x += 1.6) m.box(-x, 0, 0, 0.7, 0.05, w, 0xebbd83);
    for (let x = from + 1; x <= to; x += 6) for (const q of [1, -1]) { m.box(-x, -down, q * w * 0.42, 0.34, down, 0.34, 0x9a6a3c); m.box(-x, 0, q * w * 0.48, 0.12, 1.1, 0.12, C.white); }
    for (const q of [1, -1]) m.box(-(from + to) / 2, 1.05, q * w * 0.48, to - from, 0.1, 0.12, C.white);
  }

  function lighthouse(m) {
    const shape = model(m.far ? 'lighthouse-far' : 'lighthouse');
    if (shape) { m.mesh(shape); return; }
    m.tube(0, -4, 0, 5.4, 4.8, 5, 10, C.stone, true);
    for (let k = 0; k < 6; k++) m.tube(0, 1 + k * 3, 0, mix(3, 1.9, k / 6), mix(3, 1.9, (k + 1) / 6), 3, 12, k % 2 ? C.white : C.red);
    m.tube(0, 19, 0, 2.7, 2.7, 0.35, 12, C.white, true);
    m.tube(0, 19.3, 0, 1.35, 1.35, 2.3, 8, [0xfff3a0, 0xffe45c]); m.tube(0, 21.6, 0, 1.95, 0, 1.7, 10, C.red);
    for (let k = 0; k < 10; k++) { const a = k / 10 * 6.2832; m.box(Math.sin(a) * 2.55, 19.3, Math.cos(a) * 2.55, 0.1, 0.9, 0.1, C.white); }
    m.box(0, 1, -2.9, 1.3, 2.3, 0.5, C.navy);
  }

  function kiosk(m, color, sign) {
    if (m.far) {
      m.box(0, 1, 0, 4, 1.7, 3, C.cream); m.box(0, 0, 0, 4.1, 1, 3.1, color); m.box(0, 2.7, 0, 4.3, 0.2, 3.3, C.white);
      m.quad([2, 2.75, -1.65], [2, 2.75, 1.65], [3.2, 2.2, 1.65], [3.2, 2.2, -1.65], color, [0.4, 0.9, 0]);
      if (sign === 'ice') { m.tube(0, 2.9, 0, 0.12, 0.62, 1.5, 4, 0xe9a656); m.ball(0, 5, 0, 0.78, 1.05, 0.78, C.rose, 5, 4); } else m.ball(0, 3.9, 0, 0.95, 0.95, 0.95, C.orange, 6, 4);
      return;
    }
    m.box(0, 0, 0, 4, 2.7, 3, C.cream); m.box(0, 0, 0, 4.1, 1, 3.1, color);
    m.box(2.02, 1.15, 0, 0.1, 1.15, 2.2, C.dark); m.box(2.3, 1, 0, 0.6, 0.12, 2.5, C.white);
    for (let k = 0; k < 6; k++) m.quad([2, 2.75, -1.65 + k * 0.55], [2, 2.75, -1.1 + k * 0.55], [3.2, 2.2, -1.1 + k * 0.55], [3.2, 2.2, -1.65 + k * 0.55], k % 2 ? C.white : color, [0.4, 0.9, 0]);
    m.box(0, 2.7, 0, 4.3, 0.2, 3.3, C.white);
    if (sign === 'ice') { m.tube(0, 2.9, 0, 0.12, 0.62, 1.5, 7, 0xe9a656); m.ball(0, 4.7, 0, 0.78, 0.7, 0.78, C.rose, 8, 5); m.ball(0, 5.5, 0, 0.6, 0.58, 0.6, C.cream, 8, 5); m.ball(0, 6.15, 0, 0.17, 0.17, 0.17, C.red, 5, 4); }
    else { m.ball(0, 3.9, 0, 0.95, 0.95, 0.95, C.orange, 8, 6); m.box(0.1, 4.8, 0, 0.5, 0.14, 0.3, C.leaf); }
  }

  /** Low plants and flowers right beside the road tell the eye how fast it goes. */
  function tuft(m, rand, flower) {
    m.moves(40, 0, rand());
    for (let k = 0; k < 3; k++) {
      const a = rand() * 6.28, r = 0.16 + rand() * 0.3, x = Math.sin(a) * r, z = Math.cos(a) * r, h = 0.55 + rand() * 0.45, g = k ? C.leaf2 : C.leaf;
      m.tri([x - 0.2, 0, z - 0.12], [x + 0.2, 0, z + 0.12], [x * 2.2, h, z * 2.2], g, g, C.grass3, [0, 0.9, 0.3]);
      if (flower) { const X = x * 2.2, Z = z * 2.2; m.quad([X - 0.15, h - 0.02, Z - 0.1], [X, h - 0.13, Z + 0.06], [X + 0.15, h + 0.02, Z + 0.1], [X, h + 0.15, Z - 0.06], flower, [0, 0.8, 0.4]); }
    }
    m.moves();
  }

  // ---------------------------------------------------------------- shaders

  const FOG = 'uniform vec3 fogColor; uniform float fogNear, fogFar;';
  /** All that is baked: colour from the corner, fog worked out per corner too, nothing left to do per pixel. */
  const paintMaterial = (THREE, time) => new THREE.ShaderMaterial({
    fog: true, side: THREE.DoubleSide,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time },
    vertexShader: `attribute vec4 tint, move; uniform float uTime; ${FOG} varying mediump vec3 vC;
      void main(){ vec3 p = position; float a = uTime + move.z * 40.0;
        p.xz += vec2(0.8, 0.5) * move.x * (sin(a * 1.5) + 0.4 * sin(a * 3.7) + 0.5);
        p.y += move.y * 2.0 * sin(a);
        vec4 q = modelViewMatrix * vec4(p, 1.0);
        vC = mix(tint.rgb, fogColor, smoothstep(fogNear, fogFar, -q.z));
        gl_Position = projectionMatrix * q; }`,
    fragmentShader: 'precision mediump float; varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }',
  });

  /** The sea: colour by distance to the shore, light patterns from one small texture, foam that rolls in. */
  function seaMaterial(THREE, time) {
    const mat = new THREE.ShaderMaterial({
      fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time, uMap: { value: seaTexture(THREE) } },
      vertexShader: `attribute float shore; uniform float uTime; ${FOG}
        varying vec2 vUv; varying mediump vec3 vC; varying mediump vec4 vW;
        void main(){ vec3 p = position; float near = 1.0 - smoothstep(8.0, 21.0, shore);
          p.y += (sin(p.x * 0.21 + uTime * 1.3) + sin(p.z * 0.27 - uTime * 1.1)) * 0.13 * near;
          vec4 q = modelViewMatrix * vec4(p, 1.0); float far = smoothstep(fogNear, fogFar, -q.z);
          vec3 c = mix(vec3(0.44, 0.95, 0.86), vec3(0.09, 0.78, 0.86), smoothstep(0.0, 13.0, shore));
          c = mix(c, vec3(0.07, 0.56, 0.87), smoothstep(12.0, 95.0, shore));
          c += 0.035 * sin(p.x * 0.05 + p.z * 0.03 + uTime * 0.5);
          vC = mix(c, fogColor, far);
          vUv = p.xz * 0.055 + vec2(uTime * 0.021, uTime * 0.014);
          float roll = fract(uTime * 0.11 + 0.08 * sin(p.x * 0.03 + p.z * 0.05));
          float s = min(shore, 60.0);      // no foam further out, and small numbers stay exact in mediump
          vW = vec4(s - 1.2 - 0.9 * sin(uTime * 0.7 + p.x * 0.08 + p.z * 0.06), s - 13.0 * (1.0 - roll), roll * (1.0 - roll) * 3.2, 1.0 - far);
          gl_Position = projectionMatrix * q; }`,
      fragmentShader: `precision mediump float; uniform sampler2D uMap; varying highp vec2 vUv; varying vec3 vC; varying vec4 vW;
        void main(){ vec3 t = texture2D(uMap, vUv).rgb; float w = t.b * 2.2 - 1.1;
          float foam = clamp(1.7 - abs(vW.x + w), 0.0, 1.0) + clamp(1.3 - abs(vW.y + w) * 1.5, 0.0, 1.0) * vW.z;
          gl_FragColor = vec4(vC + (vec3(0.16, 0.2, 0.15) * t.r + t.g + foam * vec3(0.6, 0.3, 0.25)) * vW.w, 1.0); }`,
    });
    mat.map = mat.uniforms.uMap.value;      // so that SH.stage3d.dispose frees it
    return mat;
  }
  /** Red: a net of light, as on the bottom of a pool. Green: glints. Blue: slow noise that frays the foam. */
  function seaTexture(THREE) {
    const N = 128, CELLS = 6, data = new Uint8Array(N * N * 4), known = {}, dot = (i, k, z) => (known[(i + CELLS) % CELLS + (k + CELLS) % CELLS * 10 + z * 100] ??= hash((i + CELLS) % CELLS + z, (k + CELLS) % CELLS + 7));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N * CELLS, v = y / N * CELLS, i = Math.floor(u), k = Math.floor(v);
      let a = 9, b = 9;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const p = i + dx + dot(i + dx, k + dy, 0) - u, q = k + dy + dot(i + dx, k + dy, 50) - v, d = Math.sqrt(p * p + q * q);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      const at = (y * N + x) * 4;
      data[at] = 255 * (1 - smooth(0.02, 0.17, b - a));
      data[at + 1] = dot(i, k, 90) > 0.72 ? 255 * (1 - smooth(0.03, 0.1, a)) : 0;
      data[at + 2] = 255 * smooth(0.1, 0.95, a);
      data[at + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, N, N);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  }

  // ---------------------------------------------------------------- the island

  /** Heights and shores, worked out from the line of the road. Needs no THREE. */
  function createLand(track) {
    const S = track.samples, n = track.count, CELL = 12, ROW = 4;
    const wall = S.map(p => p.half + track.kerb + track.grass), zone = S.map(p => shoreAt(p.s / track.length));
    const edge = (i, side) => S[i].y + S[i].bank * side * (S[i].half + track.kerb);
    // Inside a right-hand bend the strips would meet in its middle: they end before it.
    const room = S.map((_, i) => { let b = 0; for (let k = -16; k <= 16; k += 2) b = Math.max(b, -S[track.wrap(i + k)].bend); return b > 1e-4 ? 0.84 / b - wall[i] : 999; });

    function nearest(x, z) {
      let best = 0, near = Infinity;
      const look = i => { const p = S[i], d = (x - p.x) ** 2 + (z - p.z) ** 2; if (d < near) { near = d; best = i; } };
      for (let i = 0; i < n; i += 14) look(i);
      const mid = best;
      for (let k = -13; k <= 13; k++) look(track.wrap(mid + k));
      const p = S[best];
      return { i: best, off: (x - p.x) * p.tz - (z - p.z) * p.tx, d: Math.sqrt(near) };
    }

    /** Ground inside the island. Near the road it dives under the strips that follow the road exactly. */
    function height(x, z, near) {
      const o = near || nearest(x, z), t = o.d - wall[o.i], cliff = zone[o.i].cliff;
      if (t < 0) { const p = S[o.i], e = p.half + track.kerb; return p.y + p.bank * clamp(o.off, -e, e) - 1.1; }
      if (t < 12) return edge(o.i, 1) - 0.7;
      let y = mix(edge(o.i, 1), 6, smooth(20, 110, t));
      y += smooth(18, 72, t) * (noise(x * 0.022, z * 0.022) * 9 - 2);
      // The mountain in the middle, and shoulders of it that come down to the cliff road
      const m = 1 - Math.hypot((x - 215) / 165, (z - 170) / 215), crag = 1 - Math.abs(noise(x * 0.021 + 5, z * 0.021) * 2 - 1);
      y += smooth(0, 0.75, m) * (30 + 46 * crag) * smooth(18, 80, t);
      y += smooth(0.15, 1, cliff) * smooth(18, 38, t) * (1 - smooth(60, 110, t)) * 13 * (0.5 + noise(x * 0.05, z * 0.05));
      const bay = 1 - Math.hypot((x - 486) / 108, (z - 156) / 93);
      return mix(y, -4.5, smooth(-0.16, 0.16, bay));
    }

    // A grid over the island, and the same grid for finding the ground under things.
    const x0 = Math.min(...S.map(p => p.x)), z0 = Math.min(...S.map(p => p.z)), nx = Math.ceil((Math.max(...S.map(p => p.x)) - x0) / CELL), nz = Math.ceil((Math.max(...S.map(p => p.z)) - z0) / CELL);
    const grid = [];
    for (let k = 0; k <= nz; k++) for (let i = 0; i <= nx; i++) { const x = x0 + i * CELL, z = z0 + k * CELL, o = nearest(x, z), far = o.d > 130 ? 1 : 0; grid.push({ x, z, o, t: o.off > 0 ? o.d - wall[o.i] : -99, far, y: height(x, z, o) }); }
    const knot = (i, k) => grid[clamp(k, 0, nz) * (nx + 1) + clamp(i, 0, nx)];
    function inland(x, z) {
      const u = (x - x0) / CELL, v = (z - z0) / CELL, i = Math.floor(u), k = Math.floor(v), a = u - i, b = v - k;
      const p = knot(i, k).y, q = knot(i + 1, k).y, r = knot(i + 1, k + 1).y, s = knot(i, k + 1).y;
      return a > b ? p + (q - p) * a + (r - q) * b : p + (r - s) * a + (s - p) * b;
    }

    /** The strip between barrier and sea, one row every few metres: [{ t, y, color }]. */
    const rows = new Map();
    function row(i) {
      i = Math.min(n - 1, i);
      if (rows.has(i)) return rows.get(i);
      const { width, cliff } = zone[i], Y = edge(i, -1), r = q => (noise(i * 0.31 + q * 9, q * 5) - 0.5) * cliff, pick = (a, b) => (cliff > 0.45 ? b : a);
      const soft = [[-0.5, 0, C.grass2], [0.1, -0.03, C.grass3], [0.108, -0.04, C.sand], [0.33, -0.01, C.sand2], [0.6, -0.3, C.sand], [0.92, -0.93, C.wet], [1.13, -1.12, C.shallow], [1.7, -1.7, C.shallow]];
      const hard = [[-0.5, 0, C.grass2], [0.2, 0.02, C.grass3], [0.3, -0.06, C.rock], [0.45, -0.34, C.rock2], [0.66, -0.52, C.rock], [0.86, -0.84, C.rock3], [1.1, -1.05, C.rock2], [1.7, -1.4, C.deep]];
      const out = soft.map((a, k) => {
        const b = hard[k], u = k ? mix(a[0], b[0], cliff) * width : -0.5;
        return { t: Math.max(k * 0.02 - 0.5, Math.min(room[i], u + (k > 1 && k < 7 ? r(k) * 4 : 0))), y: Y + mix(a[1], b[1], cliff) * Y + (k > 2 && k < 6 ? r(k + 20) * Math.min(3, Y * 0.35) : 0) - (k ? 0 : 0.05), color: pick(a[2], b[2]) };
      });
      rows.set(i, out);
      return out;
    }
    function beach(i, t) {
      const a = Math.floor(i / ROW) * ROW, f = (i - a) / ROW, y = r => { let k = 1; while (k < r.length - 1 && r[k].t < t) k++; const p = r[k - 1], q = r[k]; return mix(p.y, q.y, clamp((t - p.t) / Math.max(0.01, q.t - p.t), 0, 1)); };
      return mix(y(row(a)), y(row(Math.min(n - 1, a + ROW))), f);
    }

    /** Metres from the waterline into the sea; below zero on land. */
    function shore(x, z) {
      const o = nearest(x, z), t = o.d - wall[o.i], q = zone[o.i], at = S[o.i].s / track.length;
      if (q.bridge) {
        const ends = Math.min(at - BRIDGE[0], BRIDGE[1] - at) * track.length;
        if (o.off < 0 || t < 0) return Math.max(0, t) + Math.min(22, ends + 1);
      }
      if (o.off < 0) return t - Math.min(q.width, room[o.i]);
      return t < 0 ? -20 : clamp(-inland(x, z) * 6, -30, 22);
    }

    /** A place beside the road: at 0..1, side 1 left or -1 right, t metres behind the barrier. */
    function spot(at, side, t) {
      const i = track.wrap(Math.round(at * n)), p = S[i], off = side * (wall[i] + t), x = p.x + p.tz * off, z = p.z - p.tx * off;
      return { i, x, z, h: p.h, t, side, y: side < 0 ? beach(i, t) : t < 12 ? edge(i, 1) - 0.06 : inland(x, z) };
    }
    return { S, n, ROW, CELL, wall, zone, edge, room, nearest, height, inland, knot, nx, nz, x0, z0, row, beach, shore, spot };
  }

  // ---------------------------------------------------------------- the sky

  function buildSky(THREE, scene, fog) {
    const pos = [], tint = [], R = 470, top = [0.13, 0.55, 0.96], mid = [0.4, 0.78, 1], low = [(fog >> 16 & 255) / 255, (fog >> 8 & 255) / 255, (fog & 255) / 255];
    const dir = (az, el) => [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)], SUN_AZ = -0.62, SUN_EL = 0.27, sun = dir(SUN_AZ, SUN_EL);
    const color = d => {
      const e = Math.asin(clamp(d[1], -1, 1)), a = smooth(-0.01, 0.3, e), b = smooth(0.2, 0.95, e), g = Math.max(0, d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2]) ** 14 * 0.5;
      return [0, 1, 2].map(k => mix(mix(low[k], mid[k], a), top[k], b)).map((v, k) => mix(v, [1, 0.97, 0.84][k], g));
    };
    const put = (d, c, r) => { pos.push(d[0] * (r || R), d[1] * (r || R), d[2] * (r || R)); tint.push(...c); };
    const quad = (a, b, d, e, f) => { for (const p of [a, b, d, a, d, e]) put(p, f(p)); };
    const EL = [-0.35, -0.02, 0.05, 0.12, 0.21, 0.32, 0.5, 0.85, 1.57], AZ = 28;
    for (let j = 0; j < EL.length - 1; j++) for (let i = 0; i < AZ; i++) { const a = i / AZ * 6.2832, b = (i + 1) / AZ * 6.2832; quad(dir(a, EL[j]), dir(b, EL[j]), dir(b, EL[j + 1]), dir(a, EL[j + 1]), color); }
    // The sun: rings, each a little fainter
    const around = (r, a) => dir(SUN_AZ + Math.sin(a) * r / Math.cos(SUN_EL), SUN_EL + Math.cos(a) * r), rings = [[0, 1], [0.05, 1], [0.056, 0.55], [0.1, 0.26], [0.17, 0.09], [0.27, 0]];
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < 24; i++) {
      const a = i / 24 * 6.2832, b = (i + 1) / 24 * 6.2832, glow = g => p => color(p).map((v, k) => mix(v, [1, 0.99, 0.9][k], g));
      const p = [around(rings[j][0], a), around(rings[j][0], b), around(rings[j + 1][0], b), around(rings[j + 1][0], a)], f = [glow(rings[j][1]), glow(rings[j + 1][1])];
      for (const k of [0, 1, 2, 0, 2, 3]) put(p[k], f[k < 2 ? 0 : 1](p[k]));
    }
    const rand = SH.stage3d.seeded(5);
    for (let c = 0; c < 13; c++) {      // clouds: heaps of round puffs with a flat, bluish foot
      const az = c / 13 * 6.2832 + rand() * 0.25, el = 0.13 + rand() * 0.2, size = 0.05 + rand() * 0.055, puffs = [[-1.5, 0.45], [1.6, 0.4], [-0.75, 0.75], [0.85, 0.72], [0.05, 1.05]];
      for (const [x, r] of puffs) for (let i = 0; i < 8; i++) {      // seven for the round top, one for the flat foot
        const p = a => { const v = Math.max(-0.12, Math.cos(a) * r); return { d: dir(az + (x * 0.8 + Math.sin(a) * r) * size, el + v * size), v }; }, a = p(-1.76 + i / 7 * 3.52), b = p(i < 7 ? -1.76 + (i + 1) / 7 * 3.52 : -1.76);
        const shade = v => { const t = smooth(-0.2, 0.55, v); return [mix(0.84, 1, t), mix(0.93, 1, t), 1]; };
        put(dir(az + x * 0.8 * size, el), shade(0.25)); put(a.d, shade(a.v)); put(b.d, shade(b.v));
      }
    }
    // Pale mountains of another shore, two rows
    [[0.085, 7, 3, [0.7, 0.87, 0.97]], [0.055, 13, 40, [0.56, 0.8, 0.94]]].forEach(([high, many, seed, c]) => {
      const e = i => { const u = (i % 90) / 90 * many, k = Math.floor(u), v = u - k; return high * Math.max(0, mix(hash(k % many, seed), hash((k + 1) % many, seed), v) * 1.35 - 0.35 + 0.16 * hash(i % 90, seed)); };
      for (let i = 0; i < 90; i++) { const a = i / 90 * 6.2832, b = (i + 1) / 90 * 6.2832; if (e(i) + e(i + 1) > 0) quad(dir(a, -0.03), dir(b, -0.03), dir(b, e(i + 1)), dir(a, e(i)), p => (p[1] < 0 ? low : c)); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3));
    const sky = new THREE.Mesh(g, SH.toon.paintMaterial(THREE, { side: THREE.DoubleSide, depthWrite: false }));
    sky.userData.coast = 'sky';
    sky.renderOrder = 4;      // after everything solid: only what is still empty gets painted
    sky.frustumCulled = false;
    scene.add(sky);
    return sky;
  }

  // ---------------------------------------------------------------- all together

  const LOOK = {
    road: [0x5d6779, 0x566074], line: 0xffffff, kerb: [0xffffff, 0xf2453d], ground: [0x86d23c, 0x74c838], verge: 0xe9cf8e, groundEnd: 0x6cc234, groundWidth: 0, wall: [0xf8fafc, 0x38a3f0], barrier: 'rail', arch: 'arch-coast',
  };
  const FOG_COLOR = 0xd4f3ff;

  /** Which layers of a stretch to draw, [from, to), when its first and its second half are near. */
  const range = (first, second) => (first && second ? [2, 5] : second ? [4, 7] : first ? [1, 4] : [0, 3]);

  function build(ctx) {
    const { THREE, scene, track, race, people } = ctx, land = createLand(track), { S, n, ROW, wall, zone, edge, spot } = land;
    const light = people.length > 2, rand = SH.stage3d.seeded(11), time = { value: 0 };
    if (light && scene.fog) { scene.fog.near = 130; scene.fog.far = 350; }
    // Every stretch has five layers in one mesh: what is seen only from afar (first half, second half), what is always
    // seen, and what only shows close by (first half, second half). eachView draws one unbroken part of the mesh, so
    // far stretches are cheap without more draw calls, and so is the half that is still far ahead or already behind:
    // for that the mesh ends with a second copy of `always` and of the first half from afar.
    const PIECES = 20, FAR = 0, ALWAYS = 2, NEAR = 3, layers = () => [0, 1, 2, 3, 4].map(() => createPaint(THREE)), pieces = Array.from({ length: PIECES }, layers), inner = [layers(), layers()];
    for (const p of pieces) p[FAR].far = p[FAR + 1].far = true;
    const halfOf = i => Math.min(2 * PIECES - 1, Math.floor(i / n * 2 * PIECES));
    const pieceOf = (i, layer = ALWAYS) => pieces[halfOf(i) >> 1][layer === ALWAYS ? layer : layer + (halfOf(i) & 1)];
    const along = (i, off, y) => [S[i].x + S[i].tz * off, y, S[i].z - S[i].tx * off];

    // Signs and boards belong to road.js: nothing of ours in front of them.
    const taken = new Set();
    const plan = window.SH_RACE_ROAD?.plan?.(track, LOOK);
    for (const b of plan?.boards || []) for (let k = -14; k <= 14; k++) taken.add(track.wrap(b.i + k) * b.side);
    // What comes from the models gets its place first; the small things keep away from it.
    const nice = !!model('villa-a'), kept = [], keep = (at, side, t, r) => { if (nice) kept.push({ i: Math.round(at * n), side, t, r }); };
    const clear = q => !kept.some(k => k.side === q.side && Math.hypot(((q.i - k.i + n * 1.5) % n - n / 2) * track.gap, q.t - k.t) < k.r);
    const free = q => (q.t > 6 || !taken.has(q.i * q.side)) && clear(q);
    const STANDS = [0.9885, 0.9965, 0.0075, 0.67], BARS = [0.055, 0.877], PIER = 0.149, HARBOUR = 0.632;
    for (const at of STANDS) { keep(at, -1, 7, 10); keep(at + 0.0025, -1, 7, 9); keep(at - 0.0025, -1, 7, 9); }
    for (const at of BARS) keep(at, -1, 9, 9);
    keep(PIER, -1, 5, 5); keep(PIER, -1, 12, 6); keep(HARBOUR, -1, 5, 5); keep(HARBOUR, -1, 12, 6);

    /** Put something down: draw(m) gets a frame that stands on the ground there. */
    function put(q, draw, turn, size, shadow, layer) {
      let m = pieceOf(q.i, NEAR);
      if (shadow) {
        m.at(0, 0, 0);
        const ring = [], N = 7, base = q.side < 0 && q.t > 2.5 && zone[q.i].cliff < 0.45 ? 0xdcae6e : 0x4d9e2e;
        for (let k = 0; k < N; k++) {
          const a = k / N * 6.2832, dl = Math.sin(a) * shadow + 0.3 * shadow, df = Math.cos(a) * shadow, i = track.wrap(q.i + Math.round(df / track.gap)), t = q.t + dl * q.side, off = q.side * (wall[i] + t), p = along(i, off, 0);
          p[1] = (q.side < 0 ? land.beach(i, t) : t < 12 ? edge(i, 1) - 0.06 : land.inland(p[0], p[2])) + 0.06;
          ring.push(p);
        }
        for (let k = 1; k < N - 1; k++) m.tri(ring[0], ring[k], ring[k + 1], base, null, null, [0, 0.6, 0]);
      }
      m = pieceOf(q.i, layer);
      const h = q.h + (turn || 0), k = size || 1, sn = Math.sin(h), cs = Math.cos(h);
      m.lift = (y, x, z) => m.at(q.x + (cs * (x || 0) + sn * (z || 0)) * k, q.y + y * k, q.z + (cs * (z || 0) - sn * (x || 0)) * k, h, k);      // moves the frame within the thing
      m.lift(0);
      draw(m);
      m.at(0, 0, 0).moves();
    }
    /** The same thing twice: simple from afar, complete close by. draw must not use rand() for its shape. */
    const both = (q, draw, turn, size, shadow) => { put(q, draw, turn, size, 0, FAR); put(q, draw, turn, size, shadow, NEAR); };
    const each = (from, to, step, f) => { for (let s = from * track.length, k = 0; s < to * track.length; s += step, k++) f((s + (rand() - 0.5) * step * 0.3) / track.length, k); };

    // --- The strips on both sides of the road, and the railway
    const RAIL = 6, onBridge = (i, j) => zone[i].bridge || zone[j].bridge, after = i => (i + ROW >= n ? 0 : i + ROW);
    // `ks`: which corners of the beach's cross-section to use. Its last corner lies under water.
    const INSIDE = [[-0.5, 3.4, C.grass2, C.grass], [3.5, 8.5, 0xd8c3a0, 0xd8c3a0], [8.6, 12.5, C.grass, C.grass2]];
    function strip(m, i, j, ks) {
      const a = land.row(i), b = land.row(j), ya = edge(i, 1), yb = edge(j, 1);
      m.at(0, 0, 0);
      for (let e = 0; e + 1 < ks.length; e++) {
        const k = ks[e], l = ks[e + 1], c = k ? l : 1;      // the grass keeps its sharp edge to the sand
        const p = along(i, -wall[i] - a[k].t, a[k].y), q = along(i, -wall[i] - a[l].t, a[l].y), r = along(j, -wall[j] - b[l].t, b[l].y), s = along(j, -wall[j] - b[k].t, b[k].y);
        m.tri(p, q, r, a[k].color, a[c].color, b[c].color); m.tri(p, r, s, a[k].color, b[c].color, b[k].color);
      }
      for (const [t, u, c, d] of INSIDE) m.quad(along(i, wall[i] + t, ya - 0.06), along(i, wall[i] + u, ya - 0.06), along(j, wall[j] + u, yb - 0.06), along(j, wall[j] + t, yb - 0.06), (i / ROW) % 8 < 4 ? c : d);
      m.quad(along(i, wall[i] + 12.5, ya - 0.06), along(i, wall[i] + 14, ya - 1.6), along(j, wall[j] + 14, yb - 1.6), along(j, wall[j] + 12.5, yb - 0.06), C.grass2);
    }
    for (let i = 0; i < n; i += ROW) {
      const j = after(i), m = pieceOf(i), span = onBridge(i, j), ya = edge(i, 1), yb = edge(j, 1);
      if (!span) {
        strip(pieceOf(i, NEAR), i, j, [0, 1, 2, 3, 4, 5, 6]);
        // From afar two rows are one, unless a half of a stretch or the bridge begins between them.
        const joins = q => j && halfOf(q) === halfOf(q + ROW) && q + ROW < n && !onBridge(q + ROW, after(q + ROW)), odd = (i / ROW) % 2;
        if (!odd) strip(pieceOf(i, FAR), i, joins(i) ? after(j) : j, [0, 2, 4, 5, 6]);
        else if (halfOf(i - ROW) !== halfOf(i) || onBridge(i - ROW, i)) strip(pieceOf(i, FAR), i, j, [0, 2, 4, 5, 6]);
      } else {      // the bridge: its edges, and the railway's own beside it
        for (const [from, to, color] of [[-wall[i] - 0.9, wall[i] + 0.9, C.cream], [wall[i] + 3.2, wall[i] + 8.8, C.stone2]]) {
          m.at(0, 0, 0);
          const p = along(i, from, S[i].y), q = along(i, to, S[i].y), r = along(j, to, S[j].y), s = along(j, from, S[j].y), y = (v, d) => [v[0], v[1] + d, v[2]], up = from > 0 ? -0.05 : -0.7;
          m.quad(y(q, up), y(r, up), y(r, up - 1.3), y(q, up - 1.3), color, [S[i].tz, 0, -S[i].tx]); m.quad(y(p, up), y(s, up), y(s, up - 1.3), y(p, up - 1.3), color, [-S[i].tz, 0, S[i].tx]);
          m.quad(y(p, up - 1.3), y(q, up - 1.3), y(r, up - 1.3), y(s, up - 1.3), 0x7f93b8, [0, -1, 0]);
          if (from > 0) m.quad(y(p, up), y(q, up), y(r, up), y(s, up), color);
        }
      }
      const fine = pieceOf(i, NEAR).at(0, 0, 0);
      for (const t of [RAIL - 0.75, RAIL + 0.75]) fine.quad(along(i, wall[i] + t - 0.09, ya + 0.2), along(i, wall[i] + t + 0.09, ya + 0.2), along(j, wall[j] + t + 0.09, yb + 0.2), along(j, wall[j] + t - 0.09, yb + 0.2), 0x8492ab, [0, 1, 0]);
      for (let k = 0; k < ROW; k += 2) { const w = track.wrap(i + k), p = S[w], y = edge(w, 1) + 0.08, c = along(w, wall[w] + RAIL, y), f = (l, d) => [c[0] + p.tz * l + p.tx * d, y, c[2] - p.tx * l + p.tz * d]; fine.quad(f(-1.3, -0.3), f(1.3, -0.3), f(1.3, 0.3), f(-1.3, 0.3), 0x8a5f43); }
    }

    // --- The land inside, with the mountain
    for (let k = 0; k < land.nz; k++) for (let i = 0; i < land.nx; i++) {
      const p = land.knot(i, k), q = land.knot(i + 1, k), r = land.knot(i + 1, k + 1), s = land.knot(i, k + 1), all = [p, q, r, s];
      if (Math.max(...all.map(v => v.t)) < 8 || Math.max(...all.map(v => v.y)) < -0.6) continue;
      const m = p.far ? inner[p.z < 170 ? 0 : 1][ALWAYS] : pieceOf(p.o.i);
      m.at(0, 0, 0);
      const color = v => {
        const w = noise(v.x * 0.05, v.z * 0.05) * 10;
        return v.y < 0.4 ? C.wet : v.y < 2.2 ? C.sand : v.y > 27 + w ? C.stone : v.y > 17 + w ? C.rock : hash(v.x, v.z) < 0.5 ? C.grass : hash(v.z, v.x) < 0.5 ? C.grass2 : C.grass3;
      };
      const v = o => [o.x, o.y, o.z];
      m.tri(v(p), v(r), v(q), color(p), color(r), color(q)); m.tri(v(p), v(s), v(r), color(p), color(s), color(r));
    }

    // --- Beside the road: what gives the feeling of speed
    const inBridge = q => zone[q.i].bridge || zone[track.wrap(q.i + 8)].bridge || zone[track.wrap(q.i - 8)].bridge;
    each(0, 1, 3, at => { for (const side of [1, -1]) { const q = spot(at, side, 0.7 + rand() * 1.7), f = rand(); if (!inBridge(q)) put(q, m => tuft(m, rand, f < 0.62 ? HAPPY[Math.floor(at * 60) % 6] : 0), rand() * 6, 1 + rand() * 0.4, 0, NEAR); } });
    const palms = (from, to, step, side, near, far) => each(from, to, step, at => { const q = spot(at, side, near + rand() * (far - near)); if (!inBridge(q) && free(q)) { const shape = palmShape(rand); both(q, m => palm(m, rand, shape, m.far), 0, 1, 1.9); } });
    palms(0, 0.15, 21, 1, 1.7, 2.2); palms(0.004, 0.15, 24, -1, 1.7, 2.3); palms(0, 0.13, 30, -1, 9, 13);
    palms(0.612, 0.77, 21, -1, 1.7, 2.4); palms(0.61, 0.76, 24, 1, 1.7, 2.2); palms(0.655, 0.75, 34, -1, 9, 14);
    palms(0.83, 1, 20, -1, 1.7, 2.3); palms(0.84, 1, 21, 1, 1.7, 2.2); palms(0.87, 0.99, 28, -1, 9, 13);
    each(0.16, 0.515, 15, at => { const q = spot(at, 1, 1.9); if (free(q)) both(q, rand() < 0.65 ? cypress(rand) : roundTree(rand, 1.1), 0, 0.85, 1.1); });
    each(0.16, 0.515, 13, at => { const q = spot(at, -1, 1.5 + rand()); if (free(q) && !inBridge(q)) both(q, rand() < 0.5 ? rock(rand, 0.8 + rand() * 0.8) : roundTree(rand, 0.95), rand() * 6, 0.9, 1.1); });
    each(0.765, 0.84, 11, at => { for (const side of [1, -1]) { const q = spot(at, side, 1.8 + rand()); if (free(q)) both(q, cypress(rand), 0, 1, 1.1); } });

    // --- The beaches
    const beaches = [[0.006, 0.145], [0.655, 0.755], [0.865, 0.995]];
    for (const [from, to] of beaches) {
      each(from, to, 13, (at, k) => { const q = spot(at, -1, 6.4 + rand() * 2.2 + (k % 3 === 1 ? 5 : 0)); if (clear(q)) both(q, m => parasol(m, rand, HAPPY[k % 6]), 1.57 + (rand() - 0.5) * 0.5, 1.12, 2); });
      each(from, to, 44, (at, k) => { const q = spot(at, -1, 15); if (clear(q)) put(q, m => { hull(m, 1.7, 0.8, 4.4, [C.red, C.sky, C.orange][k % 3], C.wood); m.box(0, 0.5, -0.5, 1.3, 0.12, 0.4, C.cream); }, 1.2 + rand(), 1.15, 2, NEAR); });
      each(from, to, 37, (at, k) => { const q = spot(at, -1, 12.5); if (clear(q)) put(q, m => { m.ball(0, 0.5, 0, 0.5, 0.5, 0.5, i => [C.white, C.red, C.yellow, C.sky][i % 4], 6, 4); for (let b = 0; b < 3; b++) { const x = 1.6 + b * 0.55; m.quad([x - 0.24, 0, 0], [x + 0.24, 0, 0], [x + 0.2, 1.7, -0.15], [x - 0.2, 1.7, -0.15], HAPPY[(b + k) % 6], [0, 0.3, 0.95]); m.tri([x - 0.2, 1.7, -0.15], [x + 0.2, 1.7, -0.15], [x, 2.15, -0.18], C.white, null, null, [0, 0.3, 0.95]); } }, rand() * 3, 1, 0, NEAR); });
    }
    [[0.03, 'ice', C.rose], [0.1, 'orange', C.sky], [0.905, 'ice', C.violet], [0.685, 'orange', C.coral], [0.74, 'ice', C.yellow]].forEach(([at, sign, c]) => both(spot(at, -1, 5.2), m => kiosk(m, c, sign), 0, 1.15, 3));
    (nice ? [0.955] : [0.062, 0.955, 0.715]).forEach(at => both(spot(at, -1, 10.5), beachHut, 0, 1.1, 4));
    [0.082, 0.89].forEach(at => put(spot(at, -1, 13), m => {      // a lifeguard's tower
      for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.box(x, -0.5, z, 0.16, 3, 0.16, C.white);
      m.box(0, 2.4, 0, 2.8, 0.2, 2.8, C.wood); m.box(0.3, 2.6, 0, 1.8, 1.7, 2, C.sky); m.box(0, 4.3, 0, 3, 0.2, 2.8, C.red); m.box(1, 4.5, 1, 0.08, 1.9, 0.08, C.white);
      m.moves(4, 0, rand(), 4.4); m.quad([1, 5.5, 1], [1, 6.3, 1], [1, 6.3, 2.5], [1, 5.5, 2.5], C.red, [1, 0, 0]); m.moves();
    }, 0, 1, 1.8));

    // --- At sea: boats, buoys, small islands
    const sea = (at, out) => { const i = track.wrap(Math.round(at * n)), t = (zone[i].bridge ? 4 : zone[i].width) + out, p = along(i, -wall[i] - t, 0); return { i, x: p[0], y: 0, z: p[2], h: S[i].h, t, side: -1 }; };
    [[0.05, 26], [0.09, 60], [0.135, 34], [0.18, 70], [0.24, 40], [0.29, 66], [0.36, 44], [0.41, 60], [0.47, 38], [0.535, 26], [0.565, 42], [0.6, 24], [0.65, 48], [0.71, 34], [0.745, 70], [0.86, 34], [0.93, 56], [0.98, 34]].forEach(([at, out], k) => put(sea(at, out), m => sailBoat(m, rand, HAPPY[k % 6]), rand() * 6, 1.25));
    each(0, 1, 34, (at, k) => put(sea(at, 14), m => { m.moves(0, 24, rand()); m.tube(0, -0.5, 0, 0.7, 0.55, 0.9, 6, k % 2 ? C.red : C.yellow, true); m.tube(0, 0.4, 0, 0.4, 0, 1, 6, C.white); m.moves(); }, 0, 1, 0, NEAR));
    each(0.15, 0.53, 9, at => { const q = sea(at, -1 + rand() * 4); put(q, rock(rand, 1 + rand() * 1.8, C.rock3), rand() * 6, 1, 0, NEAR); });
    [[0.115, 105], [0.215, 120], [0.445, 90], [0.57, 130], [0.7, 110], [0.9, 105]].forEach(([at, out]) => put(sea(at, out), m => {
      m.ball(0, -1, 0, 17, 3, 12, C.sand, 10, 4, 0.16); m.ball(1, 0.4, 0, 11, 4.4, 8, C.grass, 8, 4, 0.2); m.ball(6, 1, 3, 4.5, 7, 4, C.rock, 6, 4, 0.3);
      for (const [x, z] of [[-4, 0], [-7, 2], [1, -3]]) { m.lift(3, x, z); palm(m, rand, palmShape(rand, 9 + x * 0.3), true); }
    }, rand() * 6));
    both({ ...sea(0.3, -9), y: land.beach(Math.round(0.3 * n), 11) - 0.4 }, lighthouse, -1.57, 1.25);

    // --- What the models bring: grandstands, beach bars, a pier with a Ferris wheel, a harbour, a chapel on the cliff
    let wheel = null;
    if (nice) {
      const share = light ? 0.28 : 0.4, twice = (q, draw, turn, size, shadow) => { put(q, draw, turn, size, 0, FAR); put(q, draw, turn, size, shadow, NEAR); };
      for (const at of STANDS) twice(spot(at, -1, 7), m => stand(m, rand, share), 0, 1, 0);
      for (const at of BARS) twice(spot(at, -1, 9), m => m.mesh(model(m.far ? 'beachbar-far' : 'beachbar')), rand() * 6, 1, 6);
      [[0.03, 9], [0.1, 9], [0.685, 9], [0.74, 11], [0.89, 9], [0.935, 12]].forEach(([at, out]) => { const ph = rand(); twice(sea(at, out), m => flamingo(m, ph), rand() * 6, 1.75, 0); });
      // The pier begins on the beach; its deck stays level.
      const deck = (at, y) => ({ ...spot(at, -1, 0), y });
      const p = deck(PIER, 2.5), out = 33;
      twice(p, m => pier(m, 5, out - 5, 5, 6), 0, 1, 0);
      twice(p, m => { m.lift(0, -out); m.mesh(model('ferris-base')); if (!m.far) for (const x of [-5.5, 0, 5.5]) for (const z of [-3, 3]) m.box(x, -6.5, z, 0.5, 6.3, 0.5, 0x9a6a3c); }, 0, 1, 0);
      const s = S[p.i], off = -(wall[p.i] + out);
      wheel = { x: s.x + s.tz * off, y: p.y + 14, z: s.z - s.tx * off, h: s.h };
      const h = deck(HARBOUR, 1.7), boats = [C.blue, C.red, 0x18b3a6, C.orange, C.violet, C.blue];
      twice(h, m => pier(m, 3, 40, 4, 5), 0, 1, 0);
      for (let k = 0; k < 6; k++) { const ph = rand(), q = k % 2 ? 1 : -1; twice(h, m => { m.lift(-1.7, -(19 + (k >> 1) * 7.5), q * 8.4); yacht(m, ph, boats[k]); }, q > 0 ? 0 : 3.1416, 1, 0); }
      // On its own rock, straight ahead where the cliff road turns away
      const c = { ...spot(0.402, -1, 17), y: S[Math.round(0.402 * n)].y - 0.6 };
      twice(c, m => { m.ball(-1, -7.5, 0, 14, 9.5, 13, (i, y) => (y > 0.62 ? C.grass : i % 2 ? C.rock : C.rock2), m.far ? 7 : 9, m.far ? 4 : 6, 0.2); m.lift(0.9); m.mesh(model(m.far ? 'chapel-far' : 'chapel')); }, 0, 1.15, 0);
      // People behind the barrier where the road turns, and at the beaches
      for (const [from, to, side] of [[0.026, 0.044, -1], [0.082, 0.092, -1], [0.152, 0.164, -1], [0.375, 0.392, -1], [0.41, 0.425, -1], [0.69, 0.712, -1], [0.9, 0.925, -1], [0.965, 0.98, -1]]) each(from, to, light ? 4.5 : 3.4, at => { const q = spot(at, side, 1.1 + rand() * 1.5); if (free(q)) put(q, m => fan(m, rand, 0, 0, 0), side > 0 ? 3.1416 : 0, 1.25, 0, NEAR); });
      // Flags over the road, through the village and along the first beach
      each(0.022, 0.118, 72, at => bunting(at)); each(0.66, 0.75, 62, at => bunting(at)); each(0.87, 0.975, 58, at => bunting(at));
    }
    function bunting(at) {
      const i = track.wrap(Math.round(at * n)), s = S[i], half = wall[i] + 1.5, high = 8.6;
      const draw = m => {
        const y = x => high - 1.9 * (1 - (x / half) ** 2);
        m.at(s.x, s.y, s.z, s.h);
        for (const q of [1, -1]) { m.box(q * half, -0.6, 0, 0.24, high + 0.8, 0.24, C.white); if (!m.far) m.ball(q * half, high + 0.4, 0, 0.32, 0.32, 0.32, C.yellow, 6, 4); }
        const N = m.far ? 8 : 14;
        for (let k = 0; k < N; k++) { const a = -half + k / N * 2 * half, b = -half + (k + 1) / N * 2 * half, c = (a + b) / 2, w = (b - a) * 0.42; if (!m.far) m.quad([a, y(a), 0], [b, y(b), 0], [b, y(b) + 0.07, 0], [a, y(a) + 0.07, 0], C.white, [0, 0.5, 0.8]); m.moves(2, 0, k / N, y(c) - 1.1); m.tri([c - w, y(c - w), 0], [c + w, y(c + w), 0], [c, y(c) - 1.25, 0.1], HAPPY[k % 6], null, null, [0, 1, 0]); m.moves(); }
        m.at(0, 0, 0);
      };
      draw(pieceOf(i, FAR)); draw(pieceOf(i, NEAR));
    }

    // Pillars of rock in the sea below the cliff road, green on top
    [[0.185, 20, 11], [0.215, 32, 17], [0.25, 22, 13], [0.272, 40, 21], [0.335, 24, 16], [0.365, 36, 20], [0.4, 26, 13], [0.455, 24, 11]].forEach(([at, out, h]) => put(sea(at, out), m => {
      const r = h * 0.36;
      m.ball(0, -1, 0, r * 1.5, 3, r * 1.5, C.rock3, 7, 4, 0.3); m.ball(0, h * 0.42, 0, r, h * 0.62, r, (i, y) => (y > 0.55 ? C.grass : i % 2 ? C.rock : C.rock2), 7, 6, 0.26);
    }, rand() * 6));

    // A gate of rock over the cliff road and the railway
    {
      const i = Math.round(0.243 * n), p = S[i], m = pieceOf(i), N = 13, left = wall[i] + 15.5, right = -wall[i] - 5.5, mid = (left + right) / 2, wide = (left - right) / 2;
      m.at(p.x, p.y - 3, p.z, p.h);
      const at = (k, c) => {
        const a = k / N * 3.1416, thick = 2.6 + 2.6 * Math.abs(Math.cos(a)), r = [[-1, -1], [1, -1], [1.15, 0.7], [0, 1.25], [-1.15, 0.7]][c % 5], j = (hash(k * 3 + c % 5, 4) - 0.5) * 1.7;
        const out = wide + r[1] * thick * 0.75 + j;
        return [mid + Math.cos(a) * out, Math.sin(a) * (17 + r[1] * thick * 0.7 + j), r[0] * (thick + j * 0.6)];
      };
      for (let k = 0; k < N; k++) for (let c = 0; c < 5; c++) {
        const a = k / N * 3.1416 + 0.12, nn = c === 0 ? [-Math.cos(a), -Math.sin(a), 0] : [[0, 0, 0], [0, 0.1, 1], [Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0.6], [Math.cos(a) * 0.7, Math.sin(a) * 0.7, -0.6], [0, 0.1, -1]][c];
        const color = (c === 2 || c === 3) && k > 3 && k < N - 4 ? C.grass3 : (k + c) % 3 ? 0xffe9c8 : 0xf3cfa0;
        m.quad(at(k, c), at(k, c + 1), at(k + 1, c + 1), at(k + 1, c), color, nn);
      }
    }

    // --- The bridge: coral towers, cables and piers
    {
      const a = Math.ceil(BRIDGE[0] * n), b = Math.floor(BRIDGE[1] * n), towers = [0.12, 0.5, 0.88].map(f => Math.round(mix(a, b, f))), TALL = 17, T = 1.7;
      const bar = (m, p, q, w, color) => { const l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, sx = (q[2] - p[2]) / l * w, sz = -(q[0] - p[0]) / l * w; m.quad([p[0], p[1] - w, p[2]], [q[0], q[1] - w, q[2]], [q[0], q[1] + w, q[2]], [p[0], p[1] + w, p[2]], color, [S[a].tz, 0.3, 0]); m.quad([p[0] - sx, p[1], p[2] - sz], [q[0] - sx, q[1], q[2] - sz], [q[0] + sx, q[1], q[2] + sz], [p[0] + sx, p[1], p[2] + sz], color, [0, 1, 0]); };
      for (const i of towers) {
        const m = pieceOf(i), p = S[i];
        m.at(p.x, p.y, p.z, p.h);
        for (const side of [1, -1]) { m.box(side * (wall[i] + T), -p.y - 4, 0, 2.4, p.y + 4, 3.4, C.stone); m.box(side * (wall[i] + T), 0, 0, 1.7, TALL, 2.2, C.coral, 0.75); m.box(side * (wall[i] + T), TALL, 0, 2, 0.6, 2.4, C.white); m.ball(side * (wall[i] + T), TALL + 1.1, 0, 0.7, 0.7, 0.7, C.yellow, 7, 5); }
        m.box(0, TALL - 3.4, 0, 2 * (wall[i] + T), 1.5, 1.1, C.coral); m.box(0, TALL - 1, 0, 2 * (wall[i] + T), 0.7, 0.9, C.white);
        for (let k = -3; k <= 3; k++) m.box(k * 3.7, TALL - 1.9, 0, 0.4, 0.9, 0.6, C.coral);
      }
      const cable = i => {      // height of the cable over the road
        const t = [a - 4, ...towers, b + 4]; let k = 0;
        while (k < 3 && i > t[k + 1]) k++;
        const f = (i - t[k]) / (t[k + 1] - t[k]);
        return k === 0 ? mix(1.2, TALL, f * f) : k === 3 ? mix(TALL, 1.2, 1 - (1 - clamp(f, 0, 1)) ** 2) : 3 + (TALL - 3) * (2 * f - 1) ** 2;
      };
      for (let i = a - 4; i < b + 4; i += 4) for (const side of [1, -1]) {
        const j = Math.min(i + 4, b + 4), m = pieceOf(i), off = q => side * (wall[q] + T), p = along(i, off(i), S[i].y + cable(i)), q = along(j, off(j), S[j].y + cable(j));
        m.at(0, 0, 0); bar(m, p, q, 0.22, C.coral);
        const d = 0.07; m.quad([p[0], S[i].y - 0.5, p[2] - d], [p[0], S[i].y - 0.5, p[2] + d], [p[0], p[1], p[2] + d], [p[0], p[1], p[2] - d], C.white, [S[i].tz * side, 0.4, 0]); m.quad([p[0] - d, S[i].y - 0.5, p[2]], [p[0] + d, S[i].y - 0.5, p[2]], [p[0] + d, p[1], p[2]], [p[0] - d, p[1], p[2]], C.white, [0, 0.4, 0.8]);
      }
      // Both ends of a cable are held by a block of stone on the verge.
      for (const i of [a - 4, b + 4]) for (const side of [1, -1]) { const p = along(i, side * (wall[i] + T), S[i].y), m = pieceOf(i); m.at(p[0], p[1], p[2], S[i].h); m.box(0, -3, 0, 1.9, 4.7, 3.4, C.stone, 0.86); m.box(0, 1.7, 0, 1.9, 0.3, 3.2, C.coral); }
      for (let i = a + 6; i < b; i += 16) { const m = pieceOf(i), p = S[i]; m.at(p.x, 0, p.z, p.h); m.box(0, -4, 0, 24, p.y + 2, 2.6, C.stone, 0.92); m.box(wall[i] + RAIL, -4, 0, 3.6, p.y + 2.5, 2, C.stone2, 0.8); }
      for (const [i, w] of [[a - 1, -1], [b + 1, 1]]) { const m = pieceOf(i), p = S[i]; m.at(p.x, 0, p.z, p.h); m.box(6, -4, w * 3, 2 * wall[i] + 16, p.y + 3.1, 7, C.stone); }
    }

    // --- Inland: village, flower fields, trees, a windmill
    const houses = (from, to, step, near, far) => each(from, to, step, (at, k) => {
      const q = spot(at, 1, near + (k % 2) * (far - near) + rand() * 3), w = 6 + rand() * 2;
      if (q.y < 1.5) return;
      const deep = 7 + rand() * 2;
      if (nice) {
        const kind = 'abc'[(k * 2 + (k >> 2)) % 3], wall = [0xfff4dc, 0xffc9b4, 0xffffff, 0xffe49a, 0xa9dcf5, 0xffc4d6, 0xd6c8ff][(k * 3) % 7], roof = [0xf0623f, 0xe8503a, 0x3f86d8, 0xf27a45][k % 4];
        both(q, m => villa(m, kind, wall, roof, k % 2), 3.1416 + (rand() - 0.5) * 0.5, 1.1);
        return;
      }
      both(q, m => house(m, w, 4 + (k % 3) * 1.4, deep, [C.cream, 0xffd1dc, 0xbfe9ff, 0xfff0a8, C.white, 0xd9ccff][k % 6], [0xf0623f, 0xe8503a, 0x3f86d8][k % 3], C.white, k % 2), 1.57 * (k % 2) + (rand() - 0.5) * 0.3, 1);
    });
    if (nice) { houses(0.612, 0.755, 15, 16, 29); houses(0.44, 0.508, 13, 16, 28); houses(0.85, 0.9, 14, 16, 29); houses(0.155, 0.215, 13, 16, 28); houses(0.315, 0.392, 13, 17, 30); }
    else { houses(0.615, 0.755, 11, 17, 30); houses(0.44, 0.505, 14, 17, 27); houses(0.85, 0.9, 13, 17, 29); houses(0.155, 0.2, 14, 17, 28); }
    for (const [from, to] of [[0.02, 0.135], [0.915, 0.995]]) for (let r = 0; r < 6; r++) {      // rows of flowers
      const c = [C.rose, C.yellow, C.violet, C.red, C.white, C.orange][r], t = 14.5 + r * 2.7;
      for (let i = Math.round(from * n); i < to * n; i += 8) {
        const j = Math.min(n - 1, i + 8), m = pieceOf(i), y = (k, tt) => { const p = along(k, wall[k] + tt, 0); p[1] = Math.max(land.inland(p[0], p[2]), edge(k, 1) - 1.4); return p; }, lift = (p, d) => [p[0], p[1] + d, p[2]];
        const a = y(i, t), b = y(i, t + 1.7), d = y(j, t + 1.7), e = y(j, t);
        m.at(0, 0, 0); m.quad(lift(a, 0.75), lift(b, 0.75), lift(d, 0.75), lift(e, 0.75), c); m.quad(lift(a, -0.4), lift(e, -0.4), lift(e, 0.75), lift(a, 0.75), C.leaf, [-S[i].tz, 0.5, S[i].tx]);
      }
    }
    const woods = (from, to, step, near, far) => each(from, to, step, at => { const q = spot(at, 1, near + rand() * (far - near)); if (q.y < 2) return; const tree = rand() < 0.4 ? cypress(rand) : roundTree(rand, 1.5 + rand() * 1.1), turn = rand() * 6; both(q, q.t < 24 ? tree : m => tree(m, true), turn, 1.1); });
    woods(0.02, 0.15, 16, 34, 60); woods(0.15, 0.51, 9, 15, 50); woods(0.61, 0.76, 13, 38, 60); woods(0.76, 0.86, 8, 14, 45); woods(0.86, 1, 15, 34, 60);
    each(0.17, 0.5, 21, at => both(spot(at, 1, 14 + rand() * 10), rock(rand, 1.8 + rand() * 2.4), rand() * 6));
    const sails = [];
    [[0.965, 40], [0.128, 46], [0.8, 26]].forEach(([at, t]) => { const q = spot(at, 1, t); put(q, m => { m.tube(0, -2, 0, 2.9, 1.9, 11, 8, C.white); m.tube(0, 9, 0, 2.3, 0, 2.6, 8, C.coral); m.box(-2.4, 0, 0, 0.6, 2.4, 1.4, C.navy); }, 0, 1.2); sails.push({ ...q, y: q.y + 11 }); });

    // --- Hot-air balloons, over land and sea
    [[0.075, 1, 70, 34], [0.12, -1, 60, 42], [0.17, 1, 60, 48], [0.26, -1, 70, 30], [0.4, -1, 60, 34], [0.5, 1, 60, 40], [0.55, -1, 80, 46], [0.63, 1, 55, 42], [0.72, -1, 70, 40], [0.83, -1, 60, 36], [0.92, 1, 60, 40], [0.985, -1, 75, 44]].forEach(([at, side, t, up], k) => {
      const i = Math.round(at * n), p = along(i, side * (wall[i] + t), up), ph = rand();
      both({ i, x: p[0], y: up, z: p[2], h: 0, t, side }, m => balloon(m, ph, [[C.red, C.yellow, C.white], [C.sky, C.white, C.yellow], [C.violet, C.rose, C.yellow], [C.orange, C.cream, C.red]][k % 4]), 0, 1.25);
    });

    const paint = paintMaterial(THREE, time);
    const still = [...pieces, ...inner].map((five, k) => {
      const p = [...five, five[ALWAYS], five[FAR]];
      const mesh = new THREE.Mesh(p[0].geometry(false, p.slice(1)), paint), parts = [0];
      for (const q of p) parts.push(parts[parts.length - 1] + q.size());
      mesh.userData.parts = parts;
      // How near it is, is asked of the road in it: balloons and islands reach far out.
      if (k < PIECES) mesh.userData.road = [0.1, 0.4, 0.6, 0.9].map(f => { const q = S[Math.floor((k + f) / PIECES * n)]; return new THREE.Vector3(q.x, q.y, q.z); });
      mesh.matrixAutoUpdate = false; mesh.userData.coast = 'land'; scene.add(mesh); return mesh; });

    // --- The sea, coarse far out and fine along the shore
    {
      const BIG = 48, M = light ? 380 : 470, X0 = land.x0 - M, Z0 = land.z0 - M, NX = Math.ceil((land.nx * land.CELL + 2 * M) / BIG), NZ = Math.ceil((land.nz * land.CELL + 2 * M) / BIG), known = new Map();
      const far = (x, z) => { const key = x * 8192 + z; let v = known.get(key); if (v === undefined) known.set(key, v = land.shore(x, z)); return v; };
      const mat = seaMaterial(THREE, time), parts = Array.from({ length: 9 }, () => ({ pos: [], shore: [] }));
      for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
        const out = parts[Math.floor(k / NZ * 3) * 3 + Math.floor(i / NX * 3)];
        const cell = (x, z, w, fine) => {
          const c = [[x, z], [x, z + w], [x + w, z + w], [x + w, z]], d = c.map(p => far(p[0], p[1]));
          if (fine && Math.min(...d.map(Math.abs)) < fine) { const h = w / 2; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) cell(x + a * h, z + b * h, h, fine > 22 ? 22 : 0); return; }
          if (Math.max(...d) < 0) return;
          for (const q of [0, 1, 2, 0, 2, 3]) { out.pos.push(c[q][0], 0, c[q][1]); out.shore.push(clamp(d[q], -20, 200)); }
        };
        cell(X0 + i * BIG, Z0 + k * BIG, BIG, 45);      // the waves are flat where big cells meet small ones
      }
      for (const p of parts) if (p.pos.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3)); g.setAttribute('shore', new THREE.Float32BufferAttribute(p.shore, 1));
        g.computeBoundingSphere();
        const mesh = new THREE.Mesh(g, mat);
        mesh.matrixAutoUpdate = false; mesh.renderOrder = 1; mesh.userData.coast = 'sea';
        scene.add(mesh); still.push(mesh);
      }
    }

    const sky = buildSky(THREE, scene, FOG_COLOR), ferris = wheel && buildFerris(ctx, wheel);
    const train = buildTrain(ctx, land, RAIL, light), gulls = buildGulls(ctx, land), ufos = buildUfos(ctx), mills = buildSails(ctx, sails);

    const close = light ? 24 : 46;      // metres from a stretch where its small things appear; with 3 or 4 players a picture is half as high, so half the distance looks the same
    return {
      update(dt, now) {
        time.value += dt;
        train(dt); gulls(time.value); mills(time.value); ufos.update(dt, now); ferris?.update(dt);
      },
      eachView(v) {
        const at = v.camera.position, far = scene.fog.far;
        ufos.eachView(at, far); ferris?.eachView(at, far);
        sky.position.copy(at);
        // Beyond the haze nothing can be seen: do not draw it.
        for (const m of still) {
          const b = m.geometry.boundingSphere, d = b.center.distanceTo(at) - b.radius, part = m.userData.parts, road = m.userData.road;
          m.visible = d < far;
          if (part) { 
            const [from, to] = range(!!road && Math.min(at.distanceTo(road[0]), at.distanceTo(road[1])) < close, !!road && Math.min(at.distanceTo(road[2]), at.distanceTo(road[3])) < close);
            m.geometry.setDrawRange(part[from], part[to] - part[from]);
          }
        }
      },
      event(e) { ufos.event(e); },
    };
  }

  /** Blue trains that keep the people company: each stays near one of their cars, a little ahead and then behind. */
  function buildTrain({ THREE, scene, track, race, people }, land, RAIL, light) {
    // The rail is shorter than the road in left bends, so it gets its own measure.
    const { S, n, wall, edge } = land, line = [], dist = [0];
    for (let i = 0; i < n; i += 2) { const p = S[i], off = wall[i] + RAIL; line.push([p.x + p.tz * off, edge(i, 1) + 0.2, p.z - p.tx * off]); }
    const N = line.length;
    for (let i = 0; i < N; i++) { const a = line[i], b = line[(i + 1) % N]; dist.push(dist[i] + Math.hypot(b[0] - a[0], b[2] - a[2])); }
    const LEN = dist[N], hint = { k: 0 }, A = new THREE.Vector3(), B = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), Q = new THREE.Quaternion(), Z = new THREE.Vector3();
    const point = (d, out) => {
      d = ((d % LEN) + LEN) % LEN;
      let k = hint.k;
      while (dist[k] > d) k--;
      while (dist[k + 1] <= d) k++;
      hint.k = k;
      const a = line[k], b = line[(k + 1) % N], t = (d - dist[k]) / (dist[k + 1] - dist[k]);
      return out.set(mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t));
    };
    const side = (m, l) => {
      for (const q of [1, -1]) {
        m.quad([q * 1.36, 1.75, -l], [q * 1.36, 1.75, l], [q * 1.36, 2.75, l], [q * 1.36, 2.75, -l], 0x9fe3ff, [q, 0, 0]);
        for (let z = -l; z <= l; z += 1.45) m.quad([q * 1.38, 1.7, z - 0.16], [q * 1.38, 1.7, z + 0.16], [q * 1.38, 2.8, z + 0.16], [q * 1.38, 2.8, z - 0.16], C.blue, [q, 0, 0]);
        m.quad([q * 1.37, 1.05, -l - 0.3], [q * 1.37, 1.05, l + 0.3], [q * 1.37, 1.32, l + 0.3], [q * 1.37, 1.32, -l - 0.3], C.white, [q, 0, 0]);
      }
      m.box(0, 0.05, 2.9, 2.1, 0.6, 2.2, C.dark); m.box(0, 0.05, -2.9, 2.1, 0.6, 2.2, C.dark);
    };
    const wagon = createPaint(THREE), nose = createPaint(THREE);
    wagon.box(0, 0.55, 0, 2.7, 2.6, 9.5, C.blue); wagon.box(0, 3.15, 0, 2.7, 0.4, 9.5, 0xe8eef8, 0.86); wagon.box(0, 3.5, 1.5, 1.2, 0.25, 2.4, 0xb9c6dc); wagon.box(0, 0.8, 0, 1.6, 2, 10.3, C.dark); side(wagon, 4.2);
    nose.box(0, 0.55, -1, 2.7, 2.6, 7.5, C.blue); nose.box(0, 3.15, -1, 2.7, 0.4, 7.5, 0xe8eef8, 0.88); nose.box(0, 0.8, -4.8, 1.6, 2, 0.8, C.dark); nose.at(0, 0, -1); side(nose, 3.2); nose.at(0, 0, 0);
    // A round, friendly front
    for (let k = 0; k < 3; k++) for (const q of [1, -1]) {
      const y0 = [0.55, 1.6, 2.45, 3.15][k], y1 = [0.55, 1.6, 2.45, 3.15][k + 1], z0 = [5, 4.9, 4.1, 2.75][k], z1 = [5, 4.9, 4.1, 2.75][k + 1], c = [C.yellow, 0x9fe3ff, C.blue][k];
      nose.quad([0, y0, z0], [q * 1.0, y0, z0 - 0.35], [q * 1.0, y1, z1 - 0.35], [0, y1, z1], c, [q * 0.2, 0.35, 0.9]);
      nose.quad([q * 1.0, y0, z0 - 0.35], [q * 1.35, y0, 2.75], [q * 1.35, y1, 2.75], [q * 1.0, y1, z1 - 0.35], k === 1 ? C.navy : c, [q * 0.8, 0.2, 0.5]);
    }
    for (const q of [1, -1]) nose.ball(q * 0.72, 1.15, 4.75, 0.22, 0.22, 0.14, C.white, 6, 4);
    nose.box(0, 0.1, 4.2, 2.3, 0.45, 1, C.dark);
    const WAGONS = light ? 5 : 6, STEP = 10.4, trains = Math.min(2, Math.max(1, people.length)), mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const cars = new THREE.InstancedMesh(wagon.geometry(true), mat, WAGONS * trains), ends = new THREE.InstancedMesh(nose.geometry(true), mat, 2 * trains);
    for (const m of [cars, ends]) { m.userData.coast = 'train'; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
    const railOf = car => dist[Math.min(N - 1, car.at >> 1)], gap = (a, b) => { const d = a - b; return d - Math.round(d / LEN) * LEN; };
    const list = Array.from({ length: trains }, (_, k) => ({ car: people[k] || race.cars[0], head: (people[k] ? railOf(people[k]) : 0) + 55 + k * 95, v: 0, clock: k * 9 }));
    if (trains === 2 && Math.abs(gap(list[0].head, list[1].head)) < 100) list[1].head = list[0].head + LEN / 2;
    return dt => {
      list.forEach((t, k) => {
        t.clock += dt;
        const want = railOf(t.car) + 42 + 34 * Math.sin(t.clock * 0.16), off = gap(want, t.head);
        let v = clamp(t.car.u * 0.96 + off * 0.35, 9, 58);
        const other = list[1 - k], room = other ? gap(other.head, t.head) : 999;
        if (room > 0 && room < (WAGONS + 2) * STEP + 14) v = Math.min(v, other.v * 0.8);      // never through each other
        t.v += clamp(v - t.v, -14 * dt, 14 * dt);
        t.head += t.v * dt;
        for (let w = 0; w < WAGONS + 2; w++) {
          const d = t.head - w * STEP;
          point(d + 3.4, A); point(d - 3.4, B);
          const last = w === WAGONS + 1;
          Z.copy(A).sub(B); if (last) Z.negate();
          M.lookAt(Z, ONE.set(0, 0, 0), UP); ONE.set(1, 1, 1);
          Q.setFromRotationMatrix(M);
          M.compose(A.add(B).multiplyScalar(0.5), Q, ONE);
          if (w === 0 || last) ends.setMatrixAt(k * 2 + (last ? 1 : 0), M); else cars.setMatrixAt(k * WAGONS + w - 1, M);
        }
      });
      cars.instanceMatrix.needsUpdate = ends.instanceMatrix.needsUpdate = true;
    };
  }

  /** Gulls that circle beside the road; a wing beat is a change of height, which needs no shader. */
  function buildGulls({ THREE, scene }, land) {
    const m = createPaint(THREE);
    m.ball(0, 0, 0, 0.17, 0.15, 0.52, C.white, 4, 2); m.tri([0, 0.02, 0.45], [0.07, 0, 0.42], [0, 0, 0.75], C.orange, null, null, [0, 1, 0]);
    for (const q of [1, -1]) { m.quad([q * 0.1, 0.05, 0.22], [q * 0.95, 0.5, 0.12], [q * 0.95, 0.5, -0.16], [q * 0.1, 0.05, -0.2], C.white, [0, 1, 0]); m.tri([q * 0.95, 0.5, 0.12], [q * 1.75, 0.28, -0.3], [q * 0.95, 0.5, -0.16], C.white, 0x5b6b88, C.white, [0, 1, 0]); }
    const homes = [0.03, 0.1, 0.19, 0.25, 0.31, 0.37, 0.43, 0.5, 0.545, 0.585, 0.66, 0.73, 0.8, 0.88, 0.95], birds = [];
    homes.forEach((at, k) => { const q = land.spot(at, -1, 9); for (let b = 0; b < 2; b++) birds.push({ x: q.x, y: Math.max(3, land.S[q.i].y) + 6 + b * 2.4, z: q.z, r: 8 + (k * 3 + b * 5) % 8, p: k * 2.1 + b * 2.6, v: 0.5 + (k % 3) * 0.12 }); });
    const flock = new THREE.InstancedMesh(m.geometry(true), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), birds.length);
    flock.userData.coast = 'gulls'; flock.frustumCulled = false;
    scene.add(flock);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), K = new THREE.Vector3();
    return t => {
      birds.forEach((b, i) => {
        const a = b.p + t * b.v, glide = Math.sin(t * 0.7 + b.p) > 0.2;
        Q.setFromEuler(E.set(0, a + 1.571, -0.35, 'YXZ'));
        flock.setMatrixAt(i, M.compose(P.set(b.x + Math.sin(a) * b.r, b.y + Math.sin(t * 0.9 + b.p) * 0.8, b.z + Math.cos(a) * b.r), Q, K.set(1.1, glide ? 0.7 : 0.4 + Math.sin(t * 11 + b.p) * 1.1, 1.1)));
      });
      flock.instanceMatrix.needsUpdate = true;
    };
  }

  /** The Ferris wheel at the end of the pier: the wheel turns, its gondolas hang straight. */
  function buildFerris({ THREE, scene }, place) {
    const N = 12, R = 10.4, mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), spin = createPaint(THREE), hang = createPaint(THREE), colour = new THREE.Color();
    spin.mesh(model('ferris-wheel')); hang.mesh(model('ferris-gondola'));
    const wheel = new THREE.Mesh(spin.geometry(true), mat), seats = new THREE.InstancedMesh(hang.geometry(true), mat, N), M = new THREE.Matrix4();
    for (let k = 0; k < N; k++) seats.setColorAt(k, colour.set([0xff6a5c, 0x4cc3f0, 0xffd23c, 0xff8fb0, 0xb79cff, 0xffab4a][k % 6]));
    for (const m of [wheel, seats]) { m.userData.coast = 'ferris'; scene.add(m); }
    wheel.rotation.order = 'YXZ'; wheel.position.set(place.x, place.y, place.z); wheel.rotation.y = place.h;
    seats.position.copy(wheel.position); seats.rotation.y = place.h; seats.frustumCulled = false;
    // From afar a gondola is a small box.
    const near = seats.geometry, plain = createPaint(THREE); plain.box(0, -2.5, 0, 1.9, 2.4, 1.9, C.white); const simple = plain.geometry(true);
    simple.boundingSphere = near.boundingSphere;
    let turn = 0;
    return {
      update(dt) {
        turn += dt * 0.22;
        wheel.rotation.z = turn;
        for (let k = 0; k < N; k++) { const a = turn + k / N * 6.2832; seats.setMatrixAt(k, M.makeTranslation(Math.cos(a) * R, Math.sin(a) * R, 0)); }
        seats.instanceMatrix.needsUpdate = true;
      },
      eachView(at, far) { const d = wheel.position.distanceTo(at); wheel.visible = d < far; seats.visible = d < Math.min(far, 260); seats.geometry = d < 110 ? near : simple; },
    };
  }

  /** The turning sails of the windmills. */
  function buildSails({ THREE, scene }, places) {
    const m = createPaint(THREE);
    for (let k = 0; k < 4; k++) {
      const a = k * 1.5708, s = Math.sin(a), c = Math.cos(a), p = (r, w, x) => [x || 0, c * r - s * w, s * r + c * w];
      m.quad(p(0.3, -0.12), p(0.3, 0.12), p(7, 0.12), p(7, -0.12), C.wood, [-1, 0.2, 0]); m.quad(p(1.4, 0.12), p(1.4, 1.5), p(6.9, 1.5), p(6.9, 0.12), k % 2 ? C.white : C.yellow, [-1, 0.2, 0]);
    }
    m.ball(0, 0, 0, 0.5, 0.5, 0.5, C.coral, 6, 4);
    const mesh = new THREE.InstancedMesh(m.geometry(true), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), places.length);
    mesh.userData.coast = 'sails'; mesh.frustumCulled = false;
    scene.add(mesh);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
    return t => {
      places.forEach((q, i) => mesh.setMatrixAt(i, M.compose(P.set(q.x - Math.cos(q.h) * 2.9, q.y, q.z + Math.sin(q.h) * 2.9), Q.setFromEuler(E.set(t * 0.8 + i, q.h, 0, 'YXZ')), ONE)));
      mesh.instanceMatrix.needsUpdate = true;
    };
  }

  /** UFOs over the road. They sink and light their beam while race.hazards says `on`. */
  function buildUfos({ THREE, scene, race, track }) {
    // Without race.hazards the map keeps time itself, so there is always something to see.
    const own = (COAST.hazards || []).map(d => ({ ...track.place(d.at * track.length, d.off), type: d.type, radius: d.radius, on: false, t: 0, warn: 0, every: d.every, lasts: d.lasts }));
    let from = null, found = own;
    const beams = () => { if (race.hazards?.length && race.hazards !== from) { from = race.hazards; found = from.filter(h => h.type === 'beam'); } return found; };
    const lathe = (pts, color, glow) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 16), new THREE[glow ? 'MeshBasicMaterial' : 'MeshLambertMaterial']({ color }));
    const source = new THREE.Group();
    source.add(lathe([[0.01, -1.1], [1.7, -1.1], [2.6, -0.7]], 0xfff2a8, true), lathe([[2.6, -0.72], [4.6, -0.25], [5.5, 0.2]], 0x6d4be8), lathe([[5.5, 0.2], [5.75, 0.42], [5.5, 0.66]], 0xfacc15), lathe([[5.5, 0.66], [4.2, 1.15], [2.7, 1.55]], 0x8f6bff), lathe([[2.7, 1.5], [2.75, 1.75], [2.5, 1.9]], 0x5a37cf), lathe([[2.5, 1.85], [2.3, 2.75], [1.5, 3.45], [0.01, 3.7]], 0xb5a2ff));
    const add = (geo, color, x, y, z, glow) => { const o = new THREE.Mesh(geo, new THREE[glow ? 'MeshBasicMaterial' : 'MeshLambertMaterial']({ color })); o.position.set(x, y, z); source.add(o); return o; };
    const lamp = new THREE.SphereGeometry(0.34, 5, 4), spot = new THREE.SphereGeometry(0.62, 6, 4), leg = new THREE.ConeGeometry(0.42, 1.5, 7).rotateX(Math.PI);
    for (let k = 0; k < 12; k++) { const a = k / 12 * 6.2832; add(lamp, k % 2 ? 0xfff07a : 0xff7ab8, Math.sin(a) * 4.9, 0.95, Math.cos(a) * 4.9, true); }
    for (let k = 0; k < 7; k++) { const a = k / 7 * 6.2832; add(spot, 0xffb52e, Math.sin(a) * 2.1, 2.75, Math.cos(a) * 2.1).scale.set(0.8, 0.8, 0.45); source.children[source.children.length - 1].rotation.y = a; }
    for (let k = 0; k < 4; k++) { const a = k / 4 * 6.2832 + 0.4; add(leg, 0x6d4be8, Math.sin(a) * 3.4, -1.1, Math.cos(a) * 3.4); }
    const ball = new THREE.SphereGeometry(0.32, 6, 5); add(new THREE.CylinderGeometry(0.06, 0.06, 1, 4), 0x5a37cf, 0, 4.1, 0); add(ball, 0xff5d8f, 0, 4.7, 0, true);
    const mat = SH.toon.material(THREE, { rim: '#d6c8ff' }), body = SH.toon.merge(THREE, source, mat).children[0].geometry;
    source.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });

    // The beam: brightest in the middle of its height, clear at the edges, only the near side is drawn.
    const HIGH = 10, bp = [], bc = [];
    for (let j = 0; j < 2; j++) for (let i = 0; i < 20; i++) {
      const p = (a, k) => { const r = [1, 0.66, 0.36][k], q = a / 20 * 6.2832; bp.push(Math.sin(q) * r, [0, 0.5, 1][k], Math.cos(q) * r); bc.push(0.93, 0.88, 1, [0.1, 0.38, 0.62][k]); };
      p(i, j); p(i + 1, j); p(i + 1, j + 1); p(i, j); p(i + 1, j + 1); p(i, j + 1);
    }
    const coneGeo = new THREE.BufferGeometry();
    coneGeo.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); coneGeo.setAttribute('color', new THREE.Float32BufferAttribute(bc, 4)); coneGeo.computeBoundingSphere();
    const RINGS = 3, ringGeo = new THREE.RingGeometry(0.86, 1, 32).rotateX(-Math.PI / 2), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), K = new THREE.Vector3(), E = new THREE.Euler();
    const list = own.map(() => {
      const u = { ship: new THREE.Mesh(body, mat), cone: new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false })), rings: new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }), RINGS), down: 0, low: 0, kick: 0 };
      for (const o of [u.ship, u.cone, u.rings]) o.userData.coast = 'ufo';
      u.cone.renderOrder = 6; u.rings.renderOrder = 5; u.rings.frustumCulled = false;
      scene.add(u.ship, u.cone, u.rings);
      return u;
    });
    let clock = 0;
    return {
      eachView(at, far) { for (const u of list) { const near = u.there && u.ship.position.distanceTo(at) < far; u.ship.visible = near; u.cone.visible = u.rings.visible = near && u.on; } },
      event(e) { if (e.type === 'beam') for (const u of list) u.kick = 1; },
      update(dt) {
        clock += dt;
        for (const h of own) { h.t += dt; if (h.t > (h.on ? h.lasts : h.every - h.lasts)) { h.on = !h.on; h.t = 0; } h.warn = h.on ? 0 : clamp(1 - (h.every - h.lasts - h.t) / 1.5, 0, 1); }
        const now = beams();
        list.forEach((u, i) => {
          const h = now[i];
          u.there = !!h;
          if (!h) return;
          u.down += ((h.on ? 1 : 0) - u.down) * (1 - Math.exp(-dt * 5));
          u.kick = Math.max(0, u.kick - dt * 1.6);
          // Before the beam it says so: it sinks and stops over its place, shakes, and yellow rings close in on the road.
          const warn = h.on ? 0 : h.warn || 0;
          u.low += (Math.max(h.on ? 1 : 0, 0.75 * warn) - u.low) * (1 - Math.exp(-dt * 6));
          const y = h.y + HIGH + (1 - u.low) * 3.2 + Math.sin(clock * 1.7 + i) * 0.35 * (1 - warn), away = (1 - u.low) * Math.sin(clock * 0.7 + i * 2) * 2.6;
          const sx = h.x + Math.cos(h.h) * away, sz = h.z - Math.sin(h.h) * away;
          u.ship.position.set(sx, y, sz);
          u.ship.rotation.set(Math.sin(clock * 1.3 + i) * 0.07, u.turn = (u.turn || 0) + dt * (0.8 + u.low * 3), Math.cos(clock * 1.1) * 0.07 + Math.sin(clock * 40) * (0.05 * u.kick + 0.035 * warn));
          u.on = u.down > 0.04 || warn > 0;
          if (!u.on) return;
          u.cone.position.set(h.x, h.y + 0.1, h.z);
          const wide = h.radius * Math.max(u.down, 0.12 * warn);      // at first only a thin ray that finds its place
          u.cone.scale.set(wide, y - h.y - 1, wide);
          const alarm = warn > u.down, ring = alarm ? 1.25 - 0.25 * warn : u.down;
          u.rings.material.color.set(alarm ? 0xffc21a : 0xffffff); u.rings.material.opacity = alarm ? 0.35 + 0.6 * warn : 0.7;
          const g = track.samples[h.i ?? track.find(h.x, h.z).i];
          Q.setFromEuler(E.set(-g.slope, g.h, g.bank, 'YXZ'));
          for (let k = 0; k < RINGS; k++) { const f = (clock * 0.55 + k / RINGS) % 1; const r = h.radius * ring * (1.15 - f * 0.85); u.rings.setMatrixAt(k, M.compose(P.set(h.x, h.y + 0.09 + k * 0.01, h.z), Q, K.set(r, 1, r))); }
          u.rings.instanceMatrix.needsUpdate = true;
        });
      },
    };
  }

  window.SH_RACE_TRACK.MAPS.coast = COAST;
  window.SH_RACE_SCENES = window.SH_RACE_SCENES || {};
  window.SH_RACE_SCENES.coast = { sky: FOG_COLOR, fog: FOG_COLOR, fogFrom: 160, fogTo: 410, light: [0xffffff, 0xb7c98a, 2.7], road: LOOK, fx: { spray: 'none', dust: 0xf3dda6, smoke: 0xfffaf0 }, build, shoreAt, createLand, range };
})();
