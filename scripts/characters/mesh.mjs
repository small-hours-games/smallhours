// From a sculpture (lib.mjs) to triangles: volumes -> fine mesh -> colour borders cut in -> fewer triangles near
// and far -> normals, crease shadow and bones from the volumes -> one small file. The same input gives the same file.
import { crc32, deflateRawSync } from 'node:zlib';
import { V, clamp, field, paintAt, weightsAt } from './lib.mjs';

export const NEAR = 6900, FAR = 2400;

/** A layer as a fine mesh: surface nets, only evaluated in blocks the surface passes through. */
function fineMesh(layer, floor) {
  const h = layer.cell, B = 8, ops = layer.ops;
  const f = (list, x, y, z) => { const d = field(list, x, y, z); return floor ? Math.max(d, -y) : d; };
  // Room: found by looking at a coarse grid
  const lo = [9, 9, 9], hi = [-9, -9, -9], C = 0.06;
  for (let x = -1.5; x <= 1.5; x += C) for (let y = -0.12; y <= 2.5; y += C) for (let z = -1.5; z <= 1.5; z += C) {
    if (f(ops, x, y, z) < C * 1.8) { lo[0] = Math.min(lo[0], x); lo[1] = Math.min(lo[1], y); lo[2] = Math.min(lo[2], z); hi[0] = Math.max(hi[0], x); hi[1] = Math.max(hi[1], y); hi[2] = Math.max(hi[2], z); }
  }
  if (lo[0] > hi[0]) return null;
  const n = lo.map((v, i) => Math.ceil((hi[i] - v + C * 4) / h / B) * B), o = lo.map(v => v - C * 2), [nx, ny, nz] = n;
  const grid = new Float32Array(nx * ny * nz), R = h * B * 0.5 * Math.sqrt(3), melt = Math.max(0.01, ...ops.map(p => p.melt));
  for (let bz = 0; bz < nz; bz += B) for (let by = 0; by < ny; by += B) for (let bx = 0; bx < nx; bx += B) {
    const cx = o[0] + (bx + B / 2) * h, cy = o[1] + (by + B / 2) * h, cz = o[2] + (bz + B / 2) * h, D = f(ops, cx, cy, cz);
    const far = Math.abs(D) > R * 1.5 + melt * 0.3, list = far ? null : ops.filter(p => (p.cut ? p.d(cx, cy, cz) < 3 * R + p.melt + Math.abs(D) : p.d(cx, cy, cz) < D + 2.6 * R + p.melt + 0.03));
    for (let z = bz; z < bz + B; z++) for (let y = by; y < by + B; y++) for (let x = bx, i = bx + nx * (y + ny * z); x < bx + B; x++, i++) grid[i] = far ? D : f(list, o[0] + x * h, o[1] + y * h, o[2] + z * h);
  }
  const at = new Int32Array(nx * ny * nz).fill(-1), pos = [], tris = [], step = [1, nx, nx * ny];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const i = x + nx * (y + ny * z);
    let mask = 0;
    for (let c = 0; c < 8; c++) if (grid[i + (c & 1) + (c & 2 ? nx : 0) + (c & 4 ? nx * ny : 0)] < 0) mask |= 1 << c;
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, k = 0;
    for (let c = 0; c < 8; c++) for (let a = 0; a < 3; a++) {
      const e = c | (1 << a);
      if (e === c || !((mask >> c ^ mask >> e) & 1)) continue;
      const g0 = grid[i + (c & 1) + (c & 2 ? nx : 0) + (c & 4 ? nx * ny : 0)], g1 = grid[i + (e & 1) + (e & 2 ? nx : 0) + (e & 4 ? nx * ny : 0)], t = g0 / (g0 - g1);
      sx += (c & 1) + (a === 0 ? t : 0); sy += (c >> 1 & 1) + (a === 1 ? t : 0); sz += (c >> 2 & 1) + (a === 2 ? t : 0); k++;
    }
    at[i] = pos.length / 3;
    pos.push(o[0] + (x + sx / k) * h, o[1] + (y + sy / k) * h, o[2] + (z + sz / k) * h);
  }
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const i = x + nx * (y + ny * z), a = grid[i] < 0;
    for (let k = 0; k < 3; k++) {
      if (a === grid[i + step[k]] < 0) continue;
      const u = step[(k + 1) % 3], v = step[(k + 2) % 3], q = [at[i - u - v], at[i - v], at[i], at[i - u]];
      if (q.includes(-1)) continue;
      if (!a) q.reverse();
      const len = (s, t) => (pos[s * 3] - pos[t * 3]) ** 2 + (pos[s * 3 + 1] - pos[t * 3 + 1]) ** 2 + (pos[s * 3 + 2] - pos[t * 3 + 2]) ** 2;
      if (len(q[0], q[2]) <= len(q[1], q[3])) tris.push(q[0], q[1], q[2], q[0], q[2], q[3]); else tris.push(q[1], q[2], q[3], q[1], q[3], q[0]);
    }
  }
  return { pos, tris };
}

/** The parts of a layer that can matter near a point: remembered per little box of space. */
function nearby(ops) {
  const H = 0.09, R = H * 0.87, boxes = new Map();
  return (x, y, z) => {
    const i = Math.floor(x / H), j = Math.floor(y / H), k = Math.floor(z / H), id = (i + 64) * 16384 + (j + 64) * 128 + k + 64;
    let list = boxes.get(id);
    if (!list) {
      const cx = (i + 0.5) * H, cy = (j + 0.5) * H, cz = (k + 0.5) * H, D = Math.abs(field(ops, cx, cy, cz));
      boxes.set(id, list = ops.filter(p => p.like || p.d(cx, cy, cz) < D + 2 * R + Math.max(p.melt, 0.06) + 0.02));
    }
    return list;
  };
}

const gradient = (d, x, y, z, e, out) => {
  const a = d(x + e, y - e, z - e), b = d(x - e, y - e, z + e), c = d(x - e, y + e, z - e), k = d(x + e, y + e, z + e);
  out[0] = a - b - c + k; out[1] = -a - b + c + k; out[2] = -a + b - c + k;
  const l = Math.hypot(...out) || 1;
  out[0] /= l; out[1] /= l; out[2] /= l;
  return (a + b + c + k) / 4;
};

/** Every triangle gets one paint; where two paints meet, the triangles are cut along the border. */
function cutPaint(m, label) {
  const { pos } = m, n0 = pos.length / 3, L = new Int32Array(n0), P = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (let i = 0; i < n0; i++) L[i] = label(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const cross = (a, b) => {                                  // where the paint changes between two corners, 0..1
    const p = P(a), q = P(b);
    let s = 0, e = 1;
    for (let k = 0; k < 11; k++) { const t = (s + e) / 2; if (label(...V.mix(p, q, t)) === L[a]) s = t; else e = t; }
    return (s + e) / 2;
  };
  const key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a), cuts = new Map(), snap = new Map();
  for (let t = 0; t < m.tris.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = m.tris[t + k], b = m.tris[t + (k + 1) % 3], id = key(a, b);
    if (L[a] === L[b] || cuts.has(id)) continue;
    const u = Math.min(a, b), v = Math.max(a, b), w = cross(u, v);
    cuts.set(id, w);
    if (w < 0.3 && !(snap.get(u)?.w <= w)) snap.set(u, { w, to: V.mix(P(u), P(v), w) });
    if (w > 0.7 && !(snap.get(v)?.w <= 1 - w)) snap.set(v, { w: 1 - w, to: V.mix(P(u), P(v), w) });
  }
  // A corner almost on a border goes onto it: no slivers
  for (const [i, { to }] of snap) { pos[i * 3] = to[0]; pos[i * 3 + 1] = to[1]; pos[i * 3 + 2] = to[2]; L[i] = -1; }
  const made = new Map(), tris = [], paint = [];
  const mid = (a, b) => {
    const id = key(a, b);
    if (!made.has(id)) { made.set(id, pos.length / 3); pos.push(...V.mix(P(Math.min(a, b)), P(Math.max(a, b)), cuts.get(id))); }
    return made.get(id);
  };
  const put = (a, b, c, l) => { tris.push(a, b, c); paint.push(l); };
  for (let t = 0; t < m.tris.length; t += 3) {
    let [a, b, c] = m.tris.slice(t, t + 3);
    const free = [a, b, c].filter(i => L[i] >= 0), kinds = new Set(free.map(i => L[i]));
    if (!free.length) { const q = V.mul(V.add(V.add(P(a), P(b)), P(c)), 1 / 3); put(a, b, c, label(...q)); continue; }
    if (kinds.size === 1) { put(a, b, c, L[free[0]]); continue; }
    if (free.length === 2) {
      while (L[a] >= 0) [a, b, c] = [b, c, a];
      const s = mid(b, c);
      put(a, b, s, L[b]); put(a, s, c, L[c]);
      continue;
    }
    if (kinds.size === 2) {
      while (L[b] !== L[c]) [a, b, c] = [b, c, a];
      const s = mid(a, b), u = mid(a, c);
      put(a, s, u, L[a]); put(s, b, c, L[b]); put(s, c, u, L[b]);
      continue;
    }
    const s = mid(a, b), u = mid(b, c), v = mid(c, a), g = pos.length / 3;
    pos.push(...V.mul(V.add(V.add(P(a), P(b)), P(c)), 1 / 3));
    put(a, s, g, L[a]); put(a, g, v, L[a]); put(b, u, g, L[b]); put(b, g, s, L[b]); put(c, v, g, L[c]); put(c, g, u, L[c]);
  }
  return { pos, tris, paint };
}

/** Fewer triangles: edge collapse by quadric error. Colour borders and open edges stay lines. */
class Reducer {
  constructor(pos, tris, paint, care) {
    const n = this.n = pos.length / 3, nt = this.nt = tris.length / 3;
    this.pos = Float64Array.from(pos); this.tris = Int32Array.from(tris); this.paint = Int32Array.from(paint); this.care = care;
    this.live = nt; this.dead = new Uint8Array(nt); this.stamp = new Int32Array(n); this.Q = new Float64Array(n * 10);
    this.of = Array.from({ length: n }, () => []);
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) this.of[tris[t * 3 + k]].push(t);
    this.edge = new Uint8Array(n);                           // 0 inside, 1 on a border, 2 stays where it is
    const edges = new Map(), key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
    for (let t = 0; t < nt; t++) {
      const [a, b, c] = [0, 1, 2].map(k => tris[t * 3 + k]), nrm = this.normal(a, b, c), area = V.len(nrm);
      if (area < 1e-14) continue;
      const u = V.mul(nrm, 1 / area);
      for (const v of [a, b, c]) this.plane(v, u, a, area);
      for (const [p, q] of [[a, b], [b, c], [c, a]]) { const id = key(p, q), e = edges.get(id); if (e) e.push(t); else edges.set(id, [t]); }
    }
    this.border = new Set();
    const ends = new Map();
    for (const [id, list] of edges) {
      const a = Math.floor(id / 4194304), b = id % 4194304;
      if (list.length > 2) { this.edge[a] = this.edge[b] = 2; continue; }
      if (list.length === 2 && this.paint[list[0]] === this.paint[list[1]]) continue;
      this.border.add(id);
      for (const v of [a, b]) { ends.set(v, (ends.get(v) || 0) + 1); this.edge[v] = Math.max(this.edge[v], 1); }
      const dir = V.sub(this.p(b), this.p(a)), l = V.len(dir);
      for (const t of list) {
        const m = V.norm(this.normal(...this.tris.slice(t * 3, t * 3 + 3))), side = V.norm(V.cross(dir, m));
        for (const v of [a, b]) this.plane(v, side, a, l * l * 9);
      }
    }
    for (const [v, k] of ends) if (k !== 2) this.edge[v] = 2;
    this.key = key; this.heap = [];
    for (const id of edges.keys()) this.offer(Math.floor(id / 4194304), id % 4194304);
  }
  p(i) { return [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]]; }
  normal(a, b, c) { const p = this.p(a); return V.cross(V.sub(this.p(b), p), V.sub(this.p(c), p)); }
  plane(v, [a, b, c], on, w) {
    const p = this.p(on), d = -(a * p[0] + b * p[1] + c * p[2]), q = this.Q, o = v * 10;
    q[o] += w * a * a; q[o + 1] += w * a * b; q[o + 2] += w * a * c; q[o + 3] += w * a * d; q[o + 4] += w * b * b; q[o + 5] += w * b * c; q[o + 6] += w * b * d; q[o + 7] += w * c * c; q[o + 8] += w * c * d; q[o + 9] += w * d * d;
  }
  cost(q, x, y, z) { return q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9]; }
  offer(a, b) {
    const ea = this.edge[a], eb = this.edge[b];
    if (ea === 2 && eb === 2) return;
    if (ea && eb && !this.border.has(this.key(a, b))) return;
    const q = new Float64Array(10);
    for (let k = 0; k < 10; k++) q[k] = this.Q[a * 10 + k] + this.Q[b * 10 + k];
    const A = this.p(a), B = this.p(b), l = V.len(V.sub(A, B));
    let best = null, least = Infinity;
    const attempt = p => { const c = this.cost(q, ...p); if (c < least) { least = c; best = p; } };
    if (ea > eb) attempt(A); else if (eb > ea) attempt(B);
    else {
      const [m0, m1, m2, , m4, m5, , m7] = q, det = m0 * (m4 * m7 - m5 * m5) - m1 * (m1 * m7 - m5 * m2) + m2 * (m1 * m5 - m4 * m2);
      if (Math.abs(det) > 1e-3 * ((m0 + m4 + m7) / 3) ** 3) {
        const r0 = -q[3], r1 = -q[6], r2 = -q[8];
        const p = [(r0 * (m4 * m7 - m5 * m5) - m1 * (r1 * m7 - m5 * r2) + m2 * (r1 * m5 - m4 * r2)) / det, (m0 * (r1 * m7 - r2 * m5) - r0 * (m1 * m7 - m5 * m2) + m2 * (m1 * r2 - r1 * m2)) / det, (m0 * (m4 * r2 - m5 * r1) - m1 * (m1 * r2 - r1 * m2) + r0 * (m1 * m5 - m4 * m2)) / det];
        if (V.len(V.sub(p, V.mix(A, B, 0.5))) < l * 1.2) attempt(p);
      }
      attempt(V.mix(A, B, 0.5)); attempt(A); attempt(B);
    }
    const care = Math.max(this.care[a], this.care[b]) * (ea && eb ? 4 : 1);
    this.push({ c: (Math.max(0, least) + l * l * l * l * 0.0012) * care, a, b, p: best, sa: this.stamp[a], sb: this.stamp[b] });
  }
  push(e) { const h = this.heap; let i = h.push(e) - 1; while (i) { const j = (i - 1) >> 1; if (h[j].c <= e.c) break; h[i] = h[j]; i = j; } h[i] = e; }
  pop() {
    const h = this.heap, top = h[0], e = h.pop();
    if (h.length) { let i = 0; for (;;) { let j = i * 2 + 1; if (j >= h.length) break; if (j + 1 < h.length && h[j + 1].c < h[j].c) j++; if (h[j].c >= e.c) break; h[i] = h[j]; i = j; } h[i] = e; }
    return top;
  }
  run(target) {
    while (this.live > target && this.heap.length) {
      const { a, b, p, sa, sb } = this.pop();
      if (sa !== this.stamp[a] || sb !== this.stamp[b]) continue;
      const T = this.tris, ta = this.of[a].filter(t => !this.dead[t]), tb = this.of[b].filter(t => !this.dead[t]);
      const around = list => { const s = new Set(); for (const t of list) for (let k = 0; k < 3; k++) s.add(T[t * 3 + k]); return s; };
      const na = around(ta), nb = around(tb), shared = ta.filter(t => tb.includes(t));
      let both = 0;
      for (const v of na) if (v !== a && v !== b && nb.has(v)) both++;
      if (both !== shared.length) continue;                  // it would pinch the surface
      let bad = false;
      for (const [v, list] of [[a, ta], [b, tb]]) for (const t of list) {
        if (shared.includes(t)) continue;
        const c = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]], was = this.normal(...c), q = c.map(i => (i === v ? p : this.p(i))), now = V.cross(V.sub(q[1], q[0]), V.sub(q[2], q[0]));
        const lw = V.len(was), ln = V.len(now), longest = Math.max(V.len(V.sub(q[1], q[0])), V.len(V.sub(q[2], q[0])), V.len(V.sub(q[2], q[1])));
        if (lw > 1e-12 && V.dot(was, now) < 0.35 * lw * ln) { bad = true; break; }
        if (ln < longest * longest * 0.035 && ln < lw) { bad = true; break; }          // a needle
      }
      if (bad) continue;
      this.pos.set(p, a * 3);
      for (let k = 0; k < 10; k++) this.Q[a * 10 + k] += this.Q[b * 10 + k];
      this.care[a] = Math.max(this.care[a], this.care[b]);
      for (const v of nb) if (v !== a && v !== b && this.border.has(this.key(b, v))) this.border.add(this.key(a, v));
      this.edge[a] = Math.max(this.edge[a], this.edge[b]);
      for (const t of shared) { this.dead[t] = 1; this.live--; }
      for (const t of tb) if (!this.dead[t]) for (let k = 0; k < 3; k++) if (T[t * 3 + k] === b) T[t * 3 + k] = a;
      this.of[a] = ta.concat(tb).filter(t => !this.dead[t]);
      this.of[b] = []; this.stamp[b] = -1; this.stamp[a]++;
      const next = around(this.of[a]);
      next.delete(a);
      for (const v of next) this.offer(Math.min(a, v), Math.max(a, v));
    }
    return this;
  }
  take() {
    const map = new Map(), pos = [], tris = [], paint = [], from = [];
    for (let t = 0; t < this.nt; t++) {
      if (this.dead[t]) continue;
      for (let k = 0; k < 3; k++) { const v = this.tris[t * 3 + k]; if (!map.has(v)) { map.set(v, from.length); from.push(v); pos.push(...this.p(v)); } tris.push(map.get(v)); }
      paint.push(this.paint[t]);
    }
    return { pos, tris, paint, from, edge: from.map(v => this.edge[v]) };
  }
}

/** How far a point is from an eye (below 0: in it). */
function eyeField(e, x, y, z) {
  const rad = Math.PI / 180, [a, b, c] = e.size;
  let px = x - e.at[0], py = y - e.at[1], pz = z - e.at[2];
  if (px * px + py * py + pz * pz > 0.05) return 0.1;
  const cy = Math.cos(e.look[0] * rad), sy = Math.sin(e.look[0] * rad), cp = Math.cos(e.look[1] * rad), sp = Math.sin(e.look[1] * rad), cr = Math.cos(e.roll * rad), sr = Math.sin(e.roll * rad);
  [px, pz] = [px * cy - pz * sy, px * sy + pz * cy]; [py, pz] = [py * cp - pz * sp, py * sp + pz * cp]; [px, py] = [px * cr + py * sr, -px * sr + py * cr];
  const k0 = Math.hypot(px / a, py / b, pz / c), k1 = Math.hypot(px / (a * a), py / (b * b), pz / (c * c));
  return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1;
}

/** An eye: the front of an egg, with where on the eye each corner is (the shader draws iris and lids there). */
function eyeMesh(e, [around, rings]) {
  const pos = [], nor = [], uv = [], tris = [], rad = Math.PI / 180, [rx, ry, rz] = e.size, most = 1.18;
  const cy = Math.cos(e.look[0] * rad), sy = Math.sin(e.look[0] * rad), cp = Math.cos(e.look[1] * rad), sp = Math.sin(e.look[1] * rad), cr = Math.cos(e.roll * rad), sr = Math.sin(e.roll * rad);
  const go = ([x, y, z]) => { [x, y] = [x * cr - y * sr, x * sr + y * cr]; [y, z] = [y * cp + z * sp, -y * sp + z * cp]; return [x * cy + z * sy, y, -x * sy + z * cy]; };
  const put = (r, a) => {
    const t = r * Math.PI / 2, d = [Math.sin(t) * Math.cos(a), Math.sin(t) * Math.sin(a), Math.cos(t)];
    pos.push(...V.add(e.at, go([d[0] * rx, d[1] * ry, d[2] * rz]))); nor.push(...V.norm(go([d[0] / rx, d[1] / ry, d[2] / rz]))); uv.push(r * Math.cos(a), r * Math.sin(a));
  };
  put(0, 0);
  for (let r = 1; r <= rings; r++) for (let i = 0; i < around; i++) put(r / rings * most, (i + (r % 2) / 2) / around * Math.PI * 2);
  const at = (r, i) => (r === 0 ? 0 : 1 + (r - 1) * around + (i + around) % around);
  for (let i = 0; i < around; i++) tris.push(0, at(1, i), at(1, i + 1));
  for (let r = 1; r < rings; r++) for (let i = 0; i < around; i++) { const o = r % 2; tris.push(at(r, i), at(r + 1, i + o), at(r, i + 1), at(r, i + 1), at(r + 1, i + o), at(r + 1, i + 1 + o)); }
  return { pos, nor, uv, tris };
}

/** Triangles in an order that is good for the chip's memory and for a small file. */
function order(tris, n) {
  const nt = tris.length / 3, of = Array.from({ length: n }, () => []), done = new Uint8Array(nt), cache = [], out = [];
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) of[tris[t * 3 + k]].push(t);
  const left = of.map(l => l.length), score = v => { if (!left[v]) return -1; const c = cache.indexOf(v); return (c < 0 ? 0 : c < 3 ? 0.75 : (1 - (c - 3) / 21) ** 1.5) + 2 / Math.sqrt(left[v]); };
  let scan = 0;
  for (let made = 0; made < nt; made++) {
    let best = -1, most = -1;
    for (const v of cache) for (const t of of[v]) if (!done[t]) { const s = score(tris[t * 3]) + score(tris[t * 3 + 1]) + score(tris[t * 3 + 2]); if (s > most) { most = s; best = t; } }
    if (best < 0) { while (done[scan]) scan++; best = scan; }
    done[best] = 1; out.push(best);
    for (let k = 0; k < 3; k++) { const v = tris[best * 3 + k], c = cache.indexOf(v); left[v]--; if (c >= 0) cache.splice(c, 1); cache.unshift(v); }
    if (cache.length > 24) cache.length = 24;
  }
  return out;
}

/** The finished corners of one mesh: place, normal, crease shadow, paint, bones. */
function finish(s, layers, all, m, level, dark) {
  const index = Object.fromEntries(s.bones.map((b, i) => [b.n, i])), nb = s.bones.length, nv = m.pos.length / 3, g = [0, 0, 0];
  const W = new Float32Array(nv * nb), nor = new Float32Array(nv * 3), ao = new Float32Array(nv), hard = new Uint8Array(nv);
  const paintOf = new Map(), key = (v, p) => v * 64 + p, corners = [], idx = [];
  for (let v = 0; v < nv; v++) {
    const layer = layers[m.layer[v]], d = (x, y, z) => field(layer.near(x, y, z), x, y, z);
    let [x, y, z] = [m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]];
    for (let k = 0; k < 2; k++) {                            // back onto the volume the reducing took it from
      gradient(d, x, y, z, 0.003, g);
      const e = clamp(d(x, y, z), -0.012, 0.012);
      if (y < 0.004) break;
      x -= g[0] * e * 0.8; y -= g[1] * e * 0.8; z -= g[2] * e * 0.8;
    }
    if (y < 0.004) { y = 0; }
    gradient(d, x, y, z, 0.0045, g);
    if (y === 0) { g[1] = -1; g[0] *= 0.3; g[2] *= 0.3; const l = Math.hypot(...g); g[0] /= l; g[1] /= l; g[2] /= l; }
    m.pos[v * 3] = x; m.pos[v * 3 + 1] = Math.max(0, y); m.pos[v * 3 + 2] = z;
    nor.set(g, v * 3);
    ao[v] = dark(x, y, z, g);
    const r = weightsAt(layer.near(x, y, z), index, x, y, z, W.subarray(v * nb, v * nb + nb));
    hard[v] = r.rigid ? 1 : 0;
    let sum = 0;
    for (let k = 0; k < nb; k++) sum += W[v * nb + k];
    for (let k = 0; k < nb; k++) W[v * nb + k] /= sum || 1;
  }
  // Soft over the neighbours, then the two strongest
  const next = Array.from({ length: nv }, () => new Set());
  for (let t = 0; t < m.tris.length; t += 3) for (let k = 0; k < 3; k++) { next[m.tris[t + k]].add(m.tris[t + (k + 1) % 3]); next[m.tris[t + (k + 1) % 3]].add(m.tris[t + k]); }
  for (let pass = 0; pass < (level ? 1 : 2); pass++) {
    const was = W.slice();
    for (let v = 0; v < nv; v++) { if (hard[v] || !next[v].size) continue; for (let k = 0; k < nb; k++) { let q = 0; for (const u of next[v]) q += was[u * nb + k]; W[v * nb + k] = was[v * nb + k] * 0.5 + q / next[v].size * 0.5; } }
  }
  const palette = s.paints.map(p => ({ ...p, rgb: [1, 3, 5].map(i => parseInt(p.color.slice(i, i + 2), 16)), to: p.fade && [1, 3, 5].map(i => parseInt(p.fade.to.slice(i, i + 2), 16)) }));
  const corner = (v, p) => {
    const id = key(v, p);
    if (paintOf.has(id)) return paintOf.get(id);
    const q = palette[p], at = [m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]];
    let rgb = q.rgb;
    if (q.fade) { const dir = V.sub(q.fade.until, q.fade.from), k = clamp(V.dot(V.sub(at, q.fade.from), dir) / V.dot(dir, dir), 0, 1); rgb = V.mix(q.rgb, q.to, k * k * (3 - 2 * k)).map(Math.round); }
    let b0 = 0, b1 = 0, w0 = -1, w1 = -1;
    for (let k = 0; k < nb; k++) { const w = W[v * nb + k]; if (w > w0) { b1 = b0; w1 = w0; b0 = k; w0 = w; } else if (w > w1) { b1 = k; w1 = w; } }
    if (w1 < 0.02 || b1 === b0) { b1 = b0; w1 = 0; }
    corners.push({ at, n: [nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]], ao: ao[v], rgb, kind: q.kind, bones: [b0, b1], w: w0 / (w0 + w1) });
    paintOf.set(id, corners.length - 1);
    return corners.length - 1;
  };
  for (let t = 0; t < m.paint.length; t++) for (let k = 0; k < 3; k++) idx.push(corner(m.tris[t * 3 + k], m.paint[t]));
  // The eyes
  for (const e of s.eyes) {
    const q = eyeMesh(e, level ? [12, 4] : [20, 7]), base = corners.length, inside = [];
    for (let i = 0; i < q.pos.length / 3; i++) {
      const at = q.pos.slice(i * 3, i * 3 + 3), n = q.nor.slice(i * 3, i * 3 + 3);
      inside.push(all(...at) < -0.012);
      corners.push({ at, n, ao: Math.max(0.55, dark(...at, n)), rgb: [Math.round(128 + q.uv[i * 2] * 100), Math.round(128 + q.uv[i * 2 + 1] * 100), e.side > 0 ? 255 : 0], kind: 14, bones: [index[e.bone], index[e.bone]], w: 1 });
    }
    for (let t = 0; t < q.tris.length; t += 3) { const c = q.tris.slice(t, t + 3); if (!c.every(i => inside[i])) idx.push(...c.map(i => i + base)); }
  }
  // In the order they are used
  const list = order(idx, corners.length), map = new Map(), out = [], tri = [];
  for (const t of list) for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k]; if (!map.has(v)) { map.set(v, out.length); out.push(corners[v]); } tri.push(map.get(v)); }
  return { corners: out, tris: tri };
}

/** Crease shadow: how much of the sky over a point the body itself hides. From a coarse grid of the whole field. */
function creases(all) {
  const h = 0.035, o = [-1.4, -0.1, -1.4], n = [81, 78, 81], grid = new Float32Array(n[0] * n[1] * n[2]).fill(NaN);
  const node = (x, y, z) => { const i = x + n[0] * (y + n[1] * z); if (grid[i] !== grid[i]) grid[i] = all(o[0] + x * h, o[1] + y * h, o[2] + z * h); return grid[i]; };
  const at = (x, y, z) => {
    x = clamp((x - o[0]) / h, 0, n[0] - 1.001); y = clamp((y - o[1]) / h, 0, n[1] - 1.001); z = clamp((z - o[2]) / h, 0, n[2] - 1.001);
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k;
    const L = (a, b, t) => a + (b - a) * t, row = (b, c) => L(node(i, b, c), node(i + 1, b, c), u);
    return L(L(row(j, k), row(j + 1, k), v), L(row(j, k + 1), row(j + 1, k + 1), v), w);
  };
  const dirs = [[0, 1]];
  for (let i = 0; i < 6; i++) dirs.push([i / 6 * Math.PI * 2, 0.62]);
  for (let i = 0; i < 6; i++) dirs.push([(i + 0.5) / 6 * Math.PI * 2, 0.3]);
  return (x, y, z, N) => {
    const a = V.norm(V.cross(N, Math.abs(N[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), b = V.cross(N, a);
    let open = 0, sum = 0;
    dirs.forEach(([t, c], i) => {
      const s = i ? Math.sqrt(1 - c * c) : 0, cs = i ? c : 1, d = V.add(V.mul(N, cs), V.add(V.mul(a, s * Math.cos(t)), V.mul(b, s * Math.sin(t))));
      let hid = 0;
      for (const [r, f] of [[0.025, 0.8], [0.06, 1], [0.11, 0.85], [0.19, 0.55]]) hid = Math.max(hid, f * clamp(1 - (at(x + d[0] * r, y + d[1] * r, z + d[2] * r) + 0.004) / (r * cs), 0, 1));
      open += (1 - hid) * cs; sum += cs;
    });
    return clamp(open / sum, 0, 1);
  };
}

export function build(s, { near = NEAR, far = FAR, log = () => {} } = {}) {
  const T0 = performance.now(), layers = s.layers.filter(l => l.ops.length), pos = [], tris = [], paint = [], layerOf = [], care = [];
  if (!s.bones.length) s.skeleton();
  if (s.bones.length > 32) throw new Error(`${s.id}: ${s.bones.length} bones, at most 32`);
  s.bones.forEach((b, i) => { if (b.parent && !s.bones.slice(0, i).some(p => p.n === b.parent)) throw new Error(`${s.id}: the bone ${b.n} comes before its parent ${b.parent}`); });
  if (!s.grips) {
    s.side = 1;
    const e = s.joint('elbow*'), h = s.joint('hand*'), dir = V.norm(V.sub(h, e));
    s.grip({ at: V.add(h, V.mul(dir, 0.06)), thumb: V.sub([0, 0, 1], V.mul(dir, dir[2])), fingers: dir });
    s.side = 0;
  }
  const index = Object.fromEntries(s.bones.map((b, i) => [b.n, i])), w = new Float32Array(s.bones.length);
  layers.forEach((layer, li) => {
    const fine = fineMesh(layer, li === 0);
    if (!fine) throw new Error(`${s.id}: the layer ${layer.name} is empty`);
    const near1 = layer.near = nearby(layer.ops), d = (x, y, z) => field(near1(x, y, z), x, y, z), g = [0, 0, 0];
    for (let i = 0; i < fine.pos.length; i += 3) for (let k = 0; k < 2; k++) {
      const [x, y, z] = [fine.pos[i], fine.pos[i + 1], fine.pos[i + 2]], e = clamp(d(x, y, z), -0.006, 0.006);
      if (li === 0 && y < 0.004) break;
      gradient(d, x, y, z, 0.002, g);
      fine.pos[i] = x - g[0] * e; fine.pos[i + 1] = y - g[1] * e; fine.pos[i + 2] = z - g[2] * e;
    }
    const m = cutPaint(fine, (x, y, z) => paintAt({ ops: near1(x, y, z), marks: layer.marks }, x, y, z)), base = pos.length / 3, nv = m.pos.length / 3, hidden = new Uint8Array(nv);
    for (let v = 0; v < nv; v++) {
      const x = m.pos[v * 3], y = m.pos[v * 3 + 1], z = m.pos[v * 3 + 2];
      w.fill(0);
      const r = weightsAt(near1(x, y, z), index, x, y, z, w);
      let top = 0, sum = 0;
      for (const k of w) { top = Math.max(top, k); sum += k; }
      care.push(r.detail * r.detail * (1 + 2.5 * (1 - top / (sum || 1))));     // more corners where the skin bends and where the sculptor asked
      layerOf.push(li);
      let rim = 9;                                           // how near the edge of an eye: that line must be clean
      for (const e of s.eyes) rim = Math.min(rim, eyeField(e, x, y, z));
      if (Math.abs(rim) < 0.012) care[care.length - 1] *= 5;
      hidden[v] = rim < -0.012 || layers.some((l, i) => i !== li && field(l.ops, x, y, z) < -0.009) ? 1 : 0;
    }
    for (const p of m.pos) pos.push(p);
    for (let t = 0; t < m.paint.length; t++) { const c = [0, 1, 2].map(k => m.tris[t * 3 + k]); if (c.every(i => hidden[i])) continue; tris.push(...c.map(i => i + base)); paint.push(m.paint[t]); }
  });
  const fineTris = paint.length, T1 = performance.now(), solids = (x, y, z) => { let d = 1e3; for (const l of layers) d = Math.min(d, field(l.ops, x, y, z)); return d; };
  const all = (x, y, z) => { let d = solids(x, y, z); for (const e of s.eyes) d = Math.min(d, V.len(V.sub([x, y, z], e.at)) - Math.min(...e.size)); return d; };
  const dark = creases(all), eyes = level => s.eyes.length * (level ? 70 : 215), R = new Reducer(pos, tris, paint, Float64Array.from(care)), meshes = [];
  for (const [level, target] of [near, far].entries()) {
    const m = R.run(target - eyes(level)).take();
    m.layer = m.from.map(v => layerOf[v]);
    meshes.push(finish(s, layers, solids, m, level, dark));
  }
  const T2 = performance.now(), file = pack(s, meshes);
  log(`${s.id}: ${meshes.map(m => `${m.tris.length / 3} triangles, ${m.corners.length} corners`).join(' | ')} | ${(file.length / 1024).toFixed(0)} kB | ${s.bones.length} bones | from ${fineTris} | ${((T1 - T0) / 1000).toFixed(1)} + ${((T2 - T1) / 1000).toFixed(1)} s`);
  return { file, meshes, sculpt: s };
}

/**
 * The file: 'SHC2', the CRC-32 of all that follows it (uint32), then deflated: length of the head (uint32), the head (JSON), and per mesh the corners as planes of
 * bytes, each the difference to the corner before: x y z (int16, 1/2048 m), normal, crease, colour, kind, two bones, weight,
 * and the triangles as distance back from the newest corner. public/js/character-3d.js reads it.
 */
function pack(s, meshes) {
  const chunks = [], head = { v: 1, id: s.id, ...s.info, bones: s.bones.map(b => [b.n, s.bones.findIndex(p => p.n === b.parent), ...b.at.map(v => +v.toFixed(4))]), grip: Object.fromEntries(Object.entries(s.grips).map(([k, v]) => [k, v.map(n => +n.toFixed(4))])), eyes: s.eyes.map(e => ({ at: e.at.map(v => +v.toFixed(4)), size: e.size })), meshes: [] };
  for (const m of meshes) {
    const n = m.corners.length, plane = fn => { const a = new Uint8Array(n); let was = 0; m.corners.forEach((c, i) => { const v = fn(c) & 255; a[i] = v - was; was = v; }); chunks.push(a); };
    for (let k = 0; k < 3; k++) {
      const lo = new Uint8Array(n), hi = new Uint8Array(n);
      let was = 0;
      m.corners.forEach((c, i) => { const v = Math.round(c.at[k] * 2048), d = v - was, z = d < 0 ? -d * 2 - 1 : d * 2; lo[i] = z & 255; hi[i] = z >> 8; was = v; });
      chunks.push(lo, hi);
    }
    for (let k = 0; k < 3; k++) plane(c => Math.round(clamp(c.n[k], -1, 1) * 127));
    plane(c => Math.round(c.ao * 255));
    for (let k = 0; k < 3; k++) plane(c => c.rgb[k]);
    plane(c => c.kind); plane(c => c.bones[0]); plane(c => c.bones[1]); plane(c => Math.round(c.w * 255));
    const lo = new Uint8Array(m.tris.length), hi = new Uint8Array(m.tris.length);
    let newest = 0;
    m.tris.forEach((v, i) => { const d = newest - v; lo[i] = d & 255; hi[i] = d >> 8; if (v === newest) newest++; });
    chunks.push(lo, hi);
    const box = [[9, 9, 9], [-9, -9, -9]];
    for (const c of m.corners) for (let k = 0; k < 3; k++) { box[0][k] = Math.min(box[0][k], c.at[k]); box[1][k] = Math.max(box[1][k], c.at[k]); }
    head.meshes.push({ corners: n, tris: m.tris.length / 3, box: box.map(b => b.map(v => +v.toFixed(3))) });
  }
  const json = Buffer.from(JSON.stringify(head)), len = Buffer.alloc(4);
  len.writeUInt32LE(json.length);
  const packed = deflateRawSync(Buffer.concat([len, json, ...chunks]), { level: 9 }), sum = Buffer.alloc(4);
  sum.writeUInt32LE(crc32(packed));
  return Buffer.concat([Buffer.from('SHC2'), sum, packed]);
}
