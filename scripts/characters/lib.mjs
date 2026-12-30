// The language the characters are written in. A species file is a function that gets one of these:
//
//   export default c => { const fur = c.paint('#e8601c', 'fur'); c.skeleton({...}); c.blob({...}); ... }
//
// Everything is a signed distance (metres, below 0 is inside) that melts together with what was there before.
// mesh.mjs turns the result into triangles. The words are explained where they are defined, below.

export const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]),
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (v, a, b) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
/** Smooth minimum: two volumes melt together where they are nearer than k. */
export const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = k - Math.abs(a - b); return h <= 0 ? Math.min(a, b) : Math.min(a, b) - h * h * 0.25 / k; };
export const smax = (a, b, k) => -smin(-a, -b, k);

/** Rows of the turn: about x first, then y, then z, in degrees. */
function turn([x = 0, y = 0, z = 0] = []) {
  const r = Math.PI / 180, a = Math.cos(x * r), b = Math.sin(x * r), c = Math.cos(y * r), d = Math.sin(y * r), e = Math.cos(z * r), f = Math.sin(z * r);
  return [[e * c, e * d * b - f * a, e * d * a + f * b], [f * c, f * d * b + e * a, f * d * a - e * b], [-d, c * b, c * a]];
}
/** World point -> the shape's own space. */
function local(at, rot) {
  const [ax, ay, az] = at, R = turn(rot), [r0, r1, r2] = R;
  const out = [0, 0, 0];
  if (!rot) return (x, y, z) => { out[0] = x - ax; out[1] = y - ay; out[2] = z - az; return out; };
  return (x, y, z) => {
    x -= ax; y -= ay; z -= az;
    out[0] = r0[0] * x + r1[0] * y + r2[0] * z; out[1] = r0[1] * x + r1[1] * y + r2[1] * z; out[2] = r0[2] * x + r1[2] * y + r2[2] * z;
    return out;
  };
}

// --- Shapes. Each maker gives { d(x, y, z), along(x, y, z)? }; `along` is 0..n, which point of a limb is nearest.
export const SHAPES = {
  /** An egg: at, size [rx, ry, rz] or one number, rot; egg: above 0 the lower half is wider, below 0 the upper. */
  blob({ at, size, rot, egg = 0 }) {
    const [a, b, c] = Array.isArray(size) ? size : [size, size, size], to = local(at, rot);
    if (a === b && b === c && !egg) { const [ax, ay, az] = at; return { d: (x, y, z) => Math.hypot(x - ax, y - ay, z - az) - a }; }
    return {
      d(x, y, z) {
        const p = to(x, y, z);
        let px = p[0], py = p[1], pz = p[2], k = 1;
        if (egg) { k = 1 / (1 - egg * clamp(py / b, -1.2, 1.2) * 0.5); px *= k; pz *= k; }
        const k0 = Math.hypot(px / a, py / b, pz / c), k1 = Math.hypot(px / (a * a), py / (b * b), pz / (c * c));
        return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1 / Math.max(1, k);
      },
    };
  },

  /**
   * A tube through points [x, y, z, r]: arms, legs, tails, ears, horns, tufts. It runs in a soft curve;
   * straight: true goes corner to corner. flat: [[x, y, z] direction, 0..1]: pressed together that way.
   */
  limb({ points, straight, flat }) {
    let pts = points.map((p, i) => ({ p, i }));
    if (!straight && points.length > 2) {
      pts = [];
      const N = 4, at = i => points[clamp(i, 0, points.length - 1)];
      for (let i = 0; i < points.length - 1; i++) {
        for (let s = 0; s < N; s++) {
          const t = s / N, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
          pts.push({ i: i + t, p: b.map((_, k) => {
            const m = (c[k] - a[k]) / 2, n = (d[k] - b[k]) / 2, u = t * t, v = u * t;
            const y = (2 * v - 3 * u + 1) * b[k] + (v - 2 * u + t) * m + (3 * u - 2 * v) * c[k] + (v - u) * n;
            return k === 3 ? Math.max(0.001, y) : y;
          }) });
        }
      }
      pts.push({ i: points.length - 1, p: points.at(-1) });
    }
    const n = pts.length - 1, S = new Float64Array(Math.max(1, n) * 12);
    for (let i = 0; i < n; i++) {
      const a = pts[i].p, b = pts[i + 1].p, ba = V.sub(b, a), l2 = V.dot(ba, ba), rr = a[3] - b[3];
      S.set([a[0], a[1], a[2], a[3], ba[0], ba[1], ba[2], b[3], l2, rr, l2 - rr * rr, 1 / l2], i * 12);
    }
    let near = 0, nt = 0;
    function dist(x, y, z) {
      let best = 1e9;
      for (let i = 0, o = 0; i < n; i++, o += 12) {
        const px = x - S[o], py = y - S[o + 1], pz = z - S[o + 2], r1 = S[o + 3], bx = S[o + 4], by = S[o + 5], bz = S[o + 6], r2 = S[o + 7], l2 = S[o + 8], rr = S[o + 9], a2 = S[o + 10], il = S[o + 11];
        const u = px * bx + py * by + pz * bz;
        let d;
        if (a2 <= 0) d = r1 > r2 ? Math.hypot(px, py, pz) - r1 : Math.hypot(px - bx, py - by, pz - bz) - r2;
        else {
          const w = u - l2, qx = px * l2 - bx * u, qy = py * l2 - by * u, qz = pz * l2 - bz * u;
          const x2 = qx * qx + qy * qy + qz * qz, y2 = u * u * l2, z2 = w * w * l2, k = Math.sign(rr) * rr * rr * x2;
          if (Math.sign(w) * a2 * z2 > k) d = Math.sqrt(x2 + z2) * il - r2;
          else if (Math.sign(u) * a2 * y2 < k) d = Math.sqrt(x2 + y2) * il - r1;
          else d = (Math.sqrt(x2 * a2 * il) + u * rr) * il - r1;
        }
        if (d < best) { best = d; near = i; nt = clamp(u * il, 0, 1); }
      }
      return best;
    }
    const pos = (q, k) => { const o = q * 12; return [S[o] + S[o + 4] * k, S[o + 1] + S[o + 5] * k, S[o + 2] + S[o + 6] * k]; };
    let d = dist, bend = null;
    if (flat) {
      const [nx, ny, nz] = V.norm(flat[0]), by = 1 / flat[1] - 1, [cx, cy, cz] = pos(Math.floor(n / 2), 0);
      // Pressed towards the plane through the middle of the limb; a curve out of that plane is kept by `skew`.
      bend = (x, y, z) => { const h = ((x - cx) * nx + (y - cy) * ny + (z - cz) * nz) * by; return [x + nx * h, y + ny * h, z + nz * h]; };
      for (let i = 0; i < n; i++) {
        const o = i * 12, a = bend(S[o], S[o + 1], S[o + 2]), b = bend(S[o] + S[o + 4], S[o + 1] + S[o + 5], S[o + 2] + S[o + 6]), ba = V.sub(b, a), l2 = V.dot(ba, ba);
        S.set([a[0], a[1], a[2], S[o + 3], ba[0], ba[1], ba[2], S[o + 7], l2, S[o + 9], l2 - S[o + 9] ** 2, 1 / l2], o);
      }
      d = (x, y, z) => {
        const h = ((x - cx) * nx + (y - cy) * ny + (z - cz) * nz) * by, qx = x + nx * h, qy = y + ny * h, qz = z + nz * h, v = dist(qx, qy, qz), c = pos(near, nt);
        let gx = qx - c[0], gy = qy - c[1], gz = qz - c[2];
        const l = Math.hypot(gx, gy, gz) || 1, gn = (gx * nx + gy * ny + gz * nz) / l * by;
        gx = gx / l + nx * gn; gy = gy / l + ny * gn; gz = gz / l + nz * gn;
        return v / Math.max(1, Math.hypot(gx, gy, gz));
      };
    }
    return { d, along(x, y, z) { if (bend) dist(...bend(x, y, z)); else dist(x, y, z); return pts[near].i + (pts[near + 1].i - pts[near].i) * nt; }, points };
  },

  /** A box with round edges: at, size (half sizes), round, rot. */
  box({ at, size, round = 0.02, rot }) {
    const to = local(at, rot), [a, b, c] = size.map(s => Math.max(0.0005, s - round));
    return { d(x, y, z) { const p = to(x, y, z), qx = Math.abs(p[0]) - a, qy = Math.abs(p[1]) - b, qz = Math.abs(p[2]) - c; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round; } };
  },

  /** A ring lying flat: at, R (or [Rx, Rz]), r (or [out, up]), rot. Collars, belts, brims. */
  ring({ at, R, r, rot }) {
    const to = local(at, rot), [rx, rz] = Array.isArray(R) ? R : [R, R], [ro, ru] = Array.isArray(r) ? r : [r, r], k = ro / ru, m = Math.min(1, ru / ro);
    return { d(x, y, z) { const p = to(x, y, z), l = Math.hypot(p[0] / rx, p[2] / rz), h = Math.hypot(p[0], p[2]), q = l < 1e-6 ? -Math.min(rx, rz) : h * (1 - 1 / l); return (Math.hypot(q, p[1] * k) - ro) * m; } };
  },

  /** A round can: at, r, h (half height), round, rot; r2: another radius at the top. */
  can({ at, r, r2 = r, h, round = 0.015, rot }) {
    const to = local(at, rot);
    return { d(x, y, z) { const p = to(x, y, z), t = clamp(p[1] / h * 0.5 + 0.5, 0, 1), qx = (Math.hypot(p[0], p[2]) - (r + (r2 - r) * t) + round) * (h * 2 / Math.hypot(h * 2, r2 - r)), qy = Math.abs(p[1]) - h + round; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - round; } };
  },

  /** Everything on one side of a plane: at, out (the direction that is outside). For clips and marks. */
  half({ at, out }) { const [x0, y0, z0] = at, [a, b, c] = V.norm(out); return { d: (x, y, z) => (x - x0) * a + (y - y0) * b + (z - z0) * c }; },
};

/** Kinds of skin; the numbers live in public/js/character-skin.js. */
export const KINDS = ['plain', 'fur', 'wet', 'feather', 'shell', 'cloth', 'knit', 'paint', 'metal', 'glass', 'glow', 'horn', 'mouth', 'rubber', 'eye'];

/** The usual body: standing on y = 0, looking along +z. Lists are for the +x side (R); the other is mirrored. */
const BODY = {
  hips: [0, 0.52, 0], spine: [0, 0.66, 0], chest: [0, 0.82, 0], neck: [0, 1.0, 0], head: [0, 1.08, 0], jaw: null,
  arm: [[0.21, 0.93, 0], [0.37, 0.77, 0.0], [0.47, 0.6, 0.05]], leg: [[0.12, 0.46, 0], [0.135, 0.27, 0.025], [0.14, 0.08, -0.01]], ear: null, tail: null,
};

export class Sculpt {
  constructor(id) {
    this.id = id; this.info = { name: id, iris: '#3b2412', lid: '#888888', pupil: 0.3, irisSize: 0.56, slit: 1, moves: {} };
    this.paints = []; this.bones = []; this.eyes = []; this.side = 0;
    this.layers = [{ name: 'body', cell: 0.0095, ops: [], marks: [] }];
    this.layerNow = this.layers[0];
  }

  /** name, iris, lid (colour of the eyelids), pupil, irisSize, slit, moves: { ... } (character-moves.js) */
  about(o) { Object.assign(this.info, o); return this; }

  /** A colour with a kind of skin. fade: { to, from: [x, y, z], until: [x, y, z] } runs softly into another colour. */
  paint(color, kind = 'plain', o = {}) {
    if (!KINDS.includes(kind)) throw new Error(`No kind of skin called ${kind}: ${KINDS.join(', ')}`);
    return this.paints.push({ color, kind: KINDS.indexOf(kind), ...o }) - 1;
  }

  // --- Bones
  skeleton(o = {}) {
    const b = { ...BODY, ...o }, put = (n, parent, at) => this.bones.push({ n, parent, at });
    put('hips', null, b.hips); put('spine', 'hips', b.spine); put('chest', 'spine', b.chest); put('neck', 'chest', b.neck); put('head', 'neck', b.head);
    if (b.jaw) put('jaw', 'head', b.jaw);
    for (const [s, k] of [['L', -1], ['R', 1]]) {
      const m = p => [p[0] * k, p[1], p[2]];
      ['arm', 'elbow', 'hand'].forEach((n, i) => put(n + s, i ? ['arm', 'elbow'][i - 1] + s : 'chest', m(b.arm[i])));
      ['leg', 'knee', 'foot'].forEach((n, i) => put(n + s, i ? ['leg', 'knee'][i - 1] + s : 'hips', m(b.leg[i])));
      if (b.ear) put('ear' + s, 'head', m(b.ear));
    }
    (b.tail || []).forEach((p, i) => put('tail' + (i + 1), i ? 'tail' + i : 'hips', p));
    return this;
  }
  /** One more bone, of the species' own: c.bone('wing*', 'chest', [x, y, z]) inside both(). */
  bone(n, parent, at) {
    this.bones.push({ n: this.name(n), parent: this.name(parent), at: this.at(at) });
    // Too many: the fingers give theirs back and stay as they were sculpted
    if (this.bones.length > 32 && this.bones.some(b => b.n.startsWith('fingers'))) {
      this.bones = this.bones.filter(b => !b.n.startsWith('fingers'));
      for (const l of this.layers) for (const o of l.ops) for (const j of o.joints || []) j[1] = j[1].replace('fingers', 'hand');
    }
    return this;
  }
  /** Where a bone is: c.joint('hand*') */
  joint(n) { const b = this.bones.find(x => x.n === this.name(n)); if (!b) throw new Error(`${this.id}: no bone ${this.name(n)}`); return this.side < 0 ? [-b.at[0], b.at[1], b.at[2]] : b.at; }

  // --- Mirroring: inside both() x is counted outwards and * in a bone's name becomes R or L
  both(fn) { for (const s of [1, -1]) { this.side = s; fn(s); } this.side = 0; return this; }
  name(n) { return n.replace('*', this.side < 0 ? 'L' : 'R'); }
  at(p) { return this.side < 0 ? [-p[0], ...p.slice(1)] : p; }
  mirror(o) {
    if (this.side >= 0 || typeof o === 'function') return o;
    const m = { ...o };
    for (const k of ['at', 'out']) if (o[k]) m[k] = this.at(o[k]);
    if (o.points) m.points = o.points.map(p => this.at(p));
    if (o.rot) m.rot = [o.rot[0], -(o.rot[1] || 0), -(o.rot[2] || 0)];
    if (o.flat) m.flat = [this.at(o.flat[0]), o.flat[1]];
    return m;
  }
  shape(kind, o) {
    if (typeof kind === 'function') { const f = kind; return { d: this.side < 0 ? (x, y, z) => f(-x, y, z) : f }; }
    if (!SHAPES[kind]) throw new Error(`No shape called ${kind}`);
    return SHAPES[kind](this.mirror(o));
  }

  // --- Adding, cutting and colouring
  /**
   * Any shape. Common fields: paint, bone (or bones, one per point of a limb; null: goes on with the last one),
   * melt (how far it melts into what is there, metres), meltEnd (the same at a limb's last point), detail (1 usual, 3 for faces), tag, rigid.
   */
  part(kind, o) {
    if (o.paint === undefined) throw new Error(`${this.id}: a ${kind} without paint`);
    const s = this.shape(kind, o), names = (o.bones || [o.bone || 'hips']).map(n => n && this.name(n)), melt = o.melt ?? 0.04;
    const joints = [];
    names.forEach((n, i) => { if (n) joints.push([i, n]); });
    for (const [, n] of joints) if (!this.bones.some(b => b.n === n)) throw new Error(`${this.id}: no bone ${n}`);
    // Half the zone in which the skin bends between two bones, counted in points of the limb
    const zone = joints.map(([i]) => {
      if (!s.points || !i) return 0;
      const p = s.points[i], a = s.points[i - 1], b = s.points[i + 1] || a;
      return clamp((p[3] || 0.05) * (o.bend ?? 1.15) / Math.max(0.01, Math.min(V.len(V.sub(p, a)), V.len(V.sub(p, b)))), 0.05, 0.5);
    });
    this.layerNow.ops.push({
      d: s.d, along: s.along, paint: o.paint, joints, zone, melt, meltEnd: s.along ? o.meltEnd ?? Math.min(melt, 0.02) : melt, last: s.points ? s.points.length - 1 : 1,
      detail: o.detail ?? 1, tag: this.name(o.tag || ''), rigid: !!o.rigid,
    });
    return this;
  }
  blob(o) { return this.part('blob', o); }
  box(o) { return this.part('box', o); }
  ring(o) { return this.part('ring', o); }
  can(o) { return this.part('can', o); }
  /** A limb along the skeleton: { of: 'arm*' | 'leg*' | 'tail', r: [...] } or its own points: [[x, y, z, r], ...] with bones: [...] */
  limb(o) {
    if (!o.of) return this.part('limb', o);
    const s = o.of.replace('*', ''), names = { arm: ['arm*', 'elbow*', 'hand*'], leg: ['leg*', 'knee*', 'foot*'], tail: this.bones.filter(b => b.n.startsWith('tail')).map(b => b.n) }[s];
    const points = names.map((n, i) => [...this.joint(n), o.r[i]]);
    if (o.end) { points.push(o.end); names.push(null); }
    return this.part('limb', { ...o, points, bones: names });
  }

  /** Cuts a shape out; paint: colour of the cut. */
  carve(kind, o) { const s = this.shape(kind, o); this.layerNow.ops.push({ d: s.d, cut: true, paint: o.paint ?? -1, melt: o.melt ?? 0.02, detail: o.detail ?? 1 }); return this; }
  /**
   * Colour, with a sharp border: what lies inside the shape gets this paint. on: only on these paints; tag: only on
   * parts with this tag ('arm*' works inside both()). Later marks lie over earlier ones.
   */
  mark(paint, kind, o = {}) { const s = this.shape(kind, o); this.layerNow.marks.push({ d: s.d, paint, on: o.on === undefined ? null : [].concat(o.on), tag: o.tag ? this.name(o.tag) : '' }); return this; }

  /** Volumes that do not melt with the rest: clothes, glasses, a shell. What is hidden inside is taken away. */
  layer(name, fn, cell = 0.0115) {
    const was = this.layerNow;
    this.layers.push(this.layerNow = { name, cell, ops: [], marks: [] });
    fn();
    this.layerNow = was;
    return this;
  }
  /** Clothes that follow the body: thick metres outside it, where `inside` (a shape: [kind, o]) is. only: tags of the body's parts. */
  wear(name, { paint, thick = 0.02, inside, only, round = 0.012, cell = 0.0115, detail = 1 }, marks) {
    const base = this.layers[0], clips = (Array.isArray(inside[0]) ? inside : [inside]).map(([k, o]) => this.shape(k, o));
    return this.layer(name, () => {
      const list = () => base.ops.filter(op => !only || only.includes(op.tag));
      this.layerNow.ops.push({
        d: (x, y, z) => { let c = -1e9; for (const s of clips) c = Math.max(c, s.d(x, y, z)); return smax(field(list(), x, y, z) - thick, c, round); },
        like: list, paint, melt: 0, meltEnd: 0, detail, joints: [], zone: [], last: 1, tag: name,
      });
      if (marks) marks();
    }, cell);
  }

  /**
   * Clothes sewn onto one part of the body (on: its tag), for what lies over a joint: like wear(), but part of the same
   * skin, so nothing shows through or tears when it bends. It follows the bones of that part's first limb.
   * clips: [[shape, {...}], ...], all of them must hold. Colour it with mark(..., { on: paint }).
   */
  sew({ paint, thick, clips, on, round = 0.01, melt = 0, detail = 1 }) {
    const body = this.layers[0], under = body.ops.filter(o => o.tag === this.name(on)), inside = clips.map(([k, o]) => this.shape(k, o)), { joints, zone, along, last } = under[0];
    body.ops.push({
      d(x, y, z) { let e = -1e9; for (const s of inside) e = Math.max(e, s.d(x, y, z)); return e > 0.12 ? e : smax(field(under, x, y, z) - thick, e, round); },
      along, joints, zone, last, paint, melt, meltEnd: melt, detail, tag: 'sewn',
    });
    return this;
  }

  /** An eye: at, size [rx, ry, rz], look: [yaw outwards, pitch] in degrees. Iris, lids and light are drawn by the shader. */
  eye(o) { this.eyes.push({ at: this.at(o.at), size: o.size, look: [(o.look?.[0] || 0) * (this.side || 1), o.look?.[1] || 0], roll: (o.roll || 0) * (this.side || 1), side: this.side || 1, bone: o.bone || 'head' }); return this; }

  // --- Ready-made parts
  /**
   * A mouth that smiles: a chin that melts into the cheeks and hangs on the jaw, the smile cut in after it, then the
   * tongue. chin: { at, size, melt }; line: [x, y, z, r] from the corner to the middle (mirrored); tongue: { at, size }.
   */
  mouth({ skin, paint, tonguePaint, chin, line, tongue }) {
    this.blob({ bone: 'jaw', paint: skin, melt: 0.035, detail: 1.8, ...chin });
    this.carve('limb', { points: [...line.map(([x, ...p]) => [-x, ...p]), ...line.slice(0, -1).reverse()], paint, melt: 0.006, detail: 2.2 });
    return this.blob({ size: [0.040, 0.012, 0.022], bone: 'jaw', paint: tonguePaint, melt: 0.003, detail: 1.5, ...tongue });
  }
  /**
   * A hand at the end of an arm: palm, fingers and a thumb. size: 1 is a palm of 0.075; fingers: 3; long: 1; spread: 1
   * claw: a paint for small claws. pads: a paint for the palm's pads.
   * The fingers get a bone, `fingers*`: they open and close (c.fist() in character-3d.js), if there is room for it.
   */
  hand({ paint, size = 1, fingers = 3, long = 1, spread = 1, claw, thumb = true, melt = 0.02 }) {
    const e = this.joint('elbow*'), h = this.joint('hand*'), dir = V.norm(V.sub(h, e));
    const fwd = V.norm(V.sub([0, 0, 1], V.mul(dir, dir[2]))), out = V.cross(fwd, dir), k = 0.062 * size;   // fwd: where the thumb is; out: the back of the hand
    const P = (d, f, o) => V.add(h, V.add(V.mul(dir, d * k), V.add(V.mul(fwd, f * k), V.mul(out, o * k))));
    this.limb({ points: [[...P(0.0, 0, 0), k * 0.92], [...P(1.0, 0.05, 0), k * 1.12]], bones: ['hand*', null], paint, melt: 0.04, meltEnd: 0.03, detail: 1.6, flat: [out, 0.8] });
    let grasp = 'hand*';
    if (this.bones.length < 32 && fingers && !this.bones.some(b => b.n === this.name('fingers*'))) this.bone(grasp = 'fingers*', 'hand*', P(1.35, 0, 0.1));
    for (let i = 0; i < fingers; i++) {
      const s = (i - (fingers - 1) / 2) * (2.0 / fingers) * spread, l = (1 - Math.abs(s) * 0.12) * long;
      this.limb({ points: [[...P(1.45, s * 0.95, 0), k * 0.46], [...P(1.45 + 0.8 * l, s * 1.2, -0.12), k * 0.47], [...P(1.45 + 1.35 * l, s * 1.25, -0.72), k * 0.4]], bones: [grasp, null, null], paint, melt, meltEnd: 0.004, detail: 1.5 });
      if (claw !== undefined) this.limb({ points: [[...P(1.45 + 1.5 * l, s * 1.25, -0.85), k * 0.2], [...P(1.45 + 1.9 * l, s * 1.28, -1.35), k * 0.05]], bone: grasp, paint: claw, melt: 0.004 });
    }
    this.grip({ at: P(1.25, 0.1, -0.75), thumb: fwd, fingers: dir });
    if (thumb) this.limb({ points: [[...P(0.55, 0.8, 0), k * 0.46], [...P(1.0, 1.55, -0.2), k * 0.46], [...P(1.65, 1.8, -0.6), k * 0.38]], bones: ['hand*', null, null], paint, melt: melt * 1.2, meltEnd: 0.004, detail: 1.5 });
    return this;
  }

  /**
   * Where the hand holds things: at (the middle of the fist), thumb (the way a racket held in it points), fingers.
   * hand() sets it; a flipper or a tentacle says it itself. Give it for the +x side, inside both().
   */
  grip({ at, thumb, fingers }) {
    const h = this.joint('hand*');
    this.grips = { at: V.sub(at, h), thumb: V.norm(thumb), fingers: V.norm(fingers) };
    return this;
  }

  /** A foot on the ground at the end of a leg. size [half width, height, length], toes: how many round toes, turn: degrees outwards */
  foot({ paint, size = [0.08, 0.085, 0.24], toes = 3, turn: out = 8, claw, melt = 0.03 }) {
    const [x, , z] = this.joint('foot*'), [w, h, l] = size, a = out * Math.PI / 180, at = (f, s, y) => [x + Math.sin(a) * f + Math.cos(a) * s, y, z + Math.cos(a) * f - Math.sin(a) * s];
    this.limb({ points: [[...at(-l * 0.14, 0, h * 0.5), h * 0.62], [...at(l * 0.3, 0, h * 0.5), w * 0.84]], bones: ['foot*', null], paint, melt: 0.05, meltEnd: 0.05, detail: 1.3 });
    for (let i = 0; i < toes; i++) {
      const s = toes > 1 ? (i / (toes - 1) - 0.5) * 2 : 0, r = w * (toes > 2 ? 0.44 : 0.55);
      this.blob({ at: at(l * (0.62 - Math.abs(s) * 0.1), s * w * 0.72, r * 0.92), size: [r, r * 0.95, r * 1.35], rot: [0, out + s * 8, 0], bone: 'foot*', paint, melt, detail: 1.3 });
      if (claw !== undefined) this.limb({ points: [[...at(l * (0.62 - Math.abs(s) * 0.1) + r * 1.05, s * w * 0.76, r * 0.75), r * 0.34], [...at(l * (0.62 - Math.abs(s) * 0.1) + r * 1.85, s * w * 0.8, r * 0.3), r * 0.08]], bone: 'foot*', paint: claw, melt: 0.004 });
    }
    return this;
  }
  /** Tufts of fur: points of a line [[x, y, z], ...], each a spike along dir. */
  tufts({ at, dir, r = 0.03, long = 0.1, paint, bone, tag, melt = 0.03, tip = 0.004 }) {
    at.forEach((p, i) => { const d = V.norm(Array.isArray(dir[0]) ? dir[i] : dir); this.limb({ points: [[...p, r], [...V.add(p, V.mul(d, long * 0.55)), r * 0.62], [...V.add(p, V.mul(d, long)), tip]], bones: [bone, null, null], paint, tag, melt, meltEnd: 0.003 }); });
    return this;
  }
}

/** The whole field of a list of volumes at a point. */
export function field(ops, x, y, z) {
  let d = 1e3;
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i], v = o.d(x, y, z);
    if (o.cut) { d = smax(d, -v, o.melt); continue; }
    let k = o.melt;
    if (o.meltEnd !== k) { if (v - d > k) continue; k += (o.meltEnd - k) * smooth(o.along(x, y, z) / o.last, 0, 0.6); }
    d = smin(d, v, k);
  }
  return d;
}

/** Which paint the surface has at a point of a layer. */
export function paintAt(layer, x, y, z) {
  let best = 1e9, paint = 0, tag = '', next = 1e9, other = null;
  for (const o of layer.ops) {
    const v = o.d(x, y, z);
    if (o.cut) { if (o.paint >= 0 && v < 0.0015 + o.melt * 0.2) { best = -1e8; paint = o.paint; tag = ''; } continue; }
    // Where two big shapes melt the surface lies outside both: a small thing near it must not colour it
    if (v > o.melt * 0.6 + 0.003) { if (v < next) { next = v; other = o; } continue; }
    if (v < best || (best < -1e7 && v < 0.002)) { best = v; paint = o.paint; tag = o.tag; }
  }
  if (best > 1e8 && other) { paint = other.paint; tag = other.tag; }
  for (const m of layer.marks) if ((!m.on || m.on.includes(paint)) && (!m.tag || m.tag === tag) && m.d(x, y, z) < 0) paint = m.paint;
  return paint;
}

/** Which bones a point follows: adds to w (one number per bone), softly over the volumes that are near. */
export function weightsAt(ops, index, x, y, z, w) {
  let least = 1e9;
  const near = [];
  for (const o of ops) if (!o.cut && !o.like) { const v = o.d(x, y, z); near.push(v); least = Math.min(least, v); } else near.push(1e9);
  let total = 0, rigid = false, detail = 0;
  ops.forEach((o, i) => {
    if (o.like) { const r = weightsAt(o.like(), index, x, y, z, w); total += 1; detail = Math.max(detail, o.detail); rigid = rigid || r.rigid; return; }
    const over = near[i] - least;
    if (over > 0.14) return;
    const k = Math.exp(-over / clamp(o.melt * 0.55, 0.006, 0.035));
    if (over < 0.004) { rigid = rigid || o.rigid; detail = Math.max(detail, o.detail); }
    if (k < 0.004) return;
    total += k;
    if (o.joints.length === 1) { w[index[o.joints[0][1]]] += k; return; }
    const s = o.along(x, y, z);
    let left = 1;
    for (let j = o.joints.length - 1; j > 0; j--) {
      const [at, n] = o.joints[j], z0 = o.zone[j], here = left * smooth(s, at - z0, at + z0);
      w[index[n]] += here * k; left -= here;
    }
    w[index[o.joints[0][1]]] += left * k;
  });
  return { total, rigid, detail };
}
