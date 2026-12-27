// Midnight Runner: the workshop for the things on the road (things-models.js draws with it, things.js moves them).
//
// kit.shape() is made for scenery. Things are seen close by and must be read at a glance, so they get rounded edges that
// catch the light, a light top edge, and small movements that the shader does by itself. model() collects bodies into one mesh:
//   const m = SH_RUNNER_THINGKIT.model(THREE, { skip: true })      skip: what looks away from the camera is left out
//   m.box(w, h, d, x, y, z, color, o)       x, y, z: the middle of its foot. o.b: how far the edges are cut (0.05), o.top, o.edge
//   m.lathe([[r, y], ...], x, y, z, color, o)   turned body. o.sides, o.flat (facets), o.colors (one per band), o.staves (two colours in turn)
//   m.slab([[x, y], ...], d, x, y, z, color, o) a flat outline with thickness; its face looks at the camera. Counter-clockwise. o.b: cut edge
//   m.poly([[x, y, z] x 3 or 4], color, o)     one flat face. o.n: where it looks (else worked out)
//   m.text('FINISH', h, x, y, z, color, o)   thick letters, x is the middle. o.t: half the thickness of a stroke, o.d: depth
//   o for all: rx, ry, rz (turned about its own place), glow 0..1 (a lamp), light: false (as painted)
//   m.code(n, u, v)     what follows moves or blinks by itself, see CODE. Back to m.code(0) after it.
(function () {
  'use strict';
  const CODE = {
    BLINK_A: 1, BLINK_B: 2,   // lamps that shine in turn
    CHASE: 3,                 // a light that runs along: u is the place in the row, 0..1
    PULSE: 4,                 // breathes
    BRUSH: 5,                 // spins about the upright through x = u, z = v
    LOOK: 6,                  // eyes: slide to the side it is going
    FLOAT: 7,                 // bobs up and down, and is gone after a bounce
    HEAD: 8,                  // headlights: as strong as the thing says
    FLAG: 9,                  // cloth: u is how far from what holds it
    FLAME: 10,
  };

  // Letters as strokes, one unit high.
  const arc = (cx, cy, rx, ry, from, to, n) => Array.from({ length: n + 1 }, (_, i) => { const a = (from + (to - from) * i / n) * Math.PI / 180; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
  const FONT = {
    H: { w: 0.62, s: [[[0, 0], [0, 1]], [[0.62, 0], [0.62, 1]], [[0, 0.5], [0.62, 0.5]]] },
    O: { w: 0.76, s: [arc(0.38, 0.5, 0.38, 0.5, 90, 450, 16)], ring: true },
    U: { w: 0.62, s: [[[0, 1], ...arc(0.31, 0.32, 0.31, 0.32, 180, 360, 8), [0.62, 1]]] },
    R: { w: 0.6, s: [[[0, 0], [0, 1]], [[0, 1], ...arc(0.3, 0.74, 0.28, 0.26, 90, -90, 7), [0, 0.48]], [[0.26, 0.48], [0.6, 0]]] },
    S: { w: 0.6, s: [[...arc(0.3, 0.745, 0.29, 0.255, 25, 270, 8), ...arc(0.3, 0.245, 0.3, 0.245, 90, -155, 8).slice(1)]] },
    F: { w: 0.52, s: [[[0, 0], [0, 1], [0.52, 1]], [[0, 0.52], [0.42, 0.52]]] },
    I: { w: 0.0, s: [[[0, 0], [0, 1]]] },
    N: { w: 0.64, s: [[[0, 0], [0, 1], [0.64, 0], [0.64, 1]]] },
    5: { w: 0.54, s: [[[0.5, 1], [0.06, 1], [0.03, 0.56], ...arc(0.26, 0.3, 0.28, 0.3, 110, -140, 8)]] },
    4: { w: 0.6, s: [[[0.44, 0], [0.44, 1], [0, 0.32], [0.6, 0.32]]] },
    ':': { w: 0.0, s: [[[0, 0.2], [0, 0.3]], [[0, 0.68], [0, 0.78]]] },
  };

  function model(THREE, opts = {}) {
    const P = [], N = [], T = [], G = [], R = [], UV = [], I = [];
    const K = [-0.4, 0.74, 0.54], c = new THREE.Color(), c2 = new THREE.Color(), WHITE = new THREE.Color('#ffffff').convertLinearToSRGB();
    const e = new THREE.Euler(), M = new THREE.Matrix4(), q = new THREE.Vector3(), nn = new THREE.Vector3();
    const srgb = (hex, into) => into.set(hex).convertLinearToSRGB();
    let code = 0, u = 0, v = 0;
    // One corner: painted, with its light worked out. Every corner belongs to one face only.
    function corner(p, n, color, o) {
      q.set(p[0], p[1], p[2]).applyMatrix4(M); nn.set(n[0], n[1], n[2]).transformDirection(M);
      srgb(color, c);
      if (o.edge && nn.y > 0.25 && nn.y < 0.95) c.lerp(WHITE, o.edge);
      if (!opts.turns && !o.glow && o.light !== false) {
        const d = Math.max(0, nn.x * K[0] + nn.y * K[1] + nn.z * K[2]);
        const foot = nn.y > 0.7 ? 1 : 0.68 + 0.32 * Math.min(1, Math.max(0, q.y) / 0.8);
        c.multiplyScalar((0.72 + 0.4 * d + 0.06 * Math.max(0, nn.y)) * foot);
        c.b += 0.03 * (1 - d);
      }
      P.push(q.x, q.y, q.z); N.push(nn.x, nn.y, nn.z); T.push(c.r, c.g, c.b); G.push(o.glow || 0); R.push(code); UV.push(u, v);
    }
    const away = n => { nn.set(n[0], n[1], n[2]).transformDirection(M); return opts.skip && (nn.z < -0.35 || nn.y < -0.6); };
    // ps: 3 or 4 corners round the face; ns: one direction, or one per corner
    function face(ps, ns, color, o) {
      const many = Array.isArray(ns[0]), n0 = many ? ns.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0]) : ns;
      if (away(n0)) return;
      const f = P.length / 3, [A, B, C] = ps, ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], D = ps[3] || C, vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2];
      let flip = (uy * vz - uz * vy) * n0[0] + (uz * vx - ux * vz) * n0[1] + (ux * vy - uy * vx) * n0[2] < 0;
      if (ux * ux + uy * uy + uz * uz < 1e-9 && ps[3]) { const wx = C[0] - A[0], wy = C[1] - A[1], wz = C[2] - A[2]; flip = (wy * vz - wz * vy) * n0[0] + (wz * vx - wx * vz) * n0[1] + (wx * vy - wy * vx) * n0[2] < 0; }
      ps.forEach((p, i) => corner(p, many ? ns[i] : ns, Array.isArray(color) ? color[i] : color, o));
      const tri = (a, b, d) => { const X = ps[a], Y = ps[b], Z = ps[d]; if (X === Y || Y === Z || X === Z) return; if (flip) I.push(f + a, f + d, f + b); else I.push(f + a, f + b, f + d); };
      tri(0, 1, 2);
      if (ps[3]) tri(0, 2, 3);
    }
    const put = (x, y, z, o) => { e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ'); M.makeRotationFromEuler(e).setPosition(x, y, z); };
    const NONE = {};
    const m = {
      code(n, a = 0, b = 0) { code = n; u = a; v = b; return m; },
      box(w, h, d, x, y, z, color, o = NONE) {
        put(x, y, z, o);
        const b = Math.min(o.b ?? 0.05, w / 2.01, h / 2.01, d / 2.01), X = w / 2, Z = d / 2, top = o.top || color, oe = { ...o, edge: o.edge ?? 0.38 };
        const S = [-1, 1], i = [X - b, h / 2 - b, Z - b], s = [X, h / 2, Z];
        const at = (a, k, full) => { const p = [0, 0, 0]; for (let j = 0; j < 3; j++) p[j] = k[j] * (full[j] ? s[j] : i[j]); p[1] += h / 2; return p; };
        for (let a = 0; a < 3; a++) for (const k of S) {                                 // six sides
          const f = [0, 0, 0], n = [0, 0, 0], p = (a + 1) % 3, r = (a + 2) % 3; f[a] = 1; n[a] = k;
          const cor = (g, l) => { const t = [0, 0, 0]; t[a] = k; t[p] = g; t[r] = l; return at(a, t, f); };
          face([cor(-1, -1), cor(1, -1), cor(1, 1), cor(-1, 1)], n, a === 1 && k > 0 ? top : color, o);
        }
        if (b > 0) for (let a = 0; a < 3; a++) for (const k of S) for (const l of S) {    // twelve cut edges
          const p = (a + 1) % 3, r = (a + 2) % 3, n = [0, 0, 0]; n[p] = k; n[r] = l;
          const cor = (g, which) => { const t = [0, 0, 0], f = [0, 0, 0]; t[a] = g; t[p] = k; t[r] = l; f[which] = 1; return at(a, t, f); };
          face([cor(-1, p), cor(1, p), cor(1, r), cor(-1, r)], n, n[1] > 0 ? top : color, oe);
        }
        if (b > 0.03) for (const k of S) for (const g of S) for (const l of S) {          // eight corners
          const t = [k, g, l]; face([at(0, t, [1, 0, 0]), at(0, t, [0, 1, 0]), at(0, t, [0, 0, 1])], t, g > 0 ? top : color, oe);
        }
        return m;
      },
      lathe(pts, x, y, z, color, o = NONE) {
        put(x, y, z, o);
        const n = o.sides || 10, sx = o.sx || 1, sz = o.sz || 1, off = o.off || 0, dir = i => { const a = (i + off) / n * Math.PI * 2; return [Math.sin(a), Math.cos(a)]; };
        for (let j = 0; j < pts.length - 1; j++) {
          const [r0, y0] = pts[j], [r1, y1] = pts[j + 1], len = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / len, ny = -(r1 - r0) / len, col = o.colors ? o.colors[j] : color;
          for (let i = 0; i < n; i++) {
            const A = dir(i), B = dir(i + 1), H = dir(i + 0.5), w = o.staves && i % 2 ? o.staves : col, nrm = d => [d[0] * nr / sx, ny, d[1] * nr / sz];
            const p0 = [A[0] * r0 * sx, y0, A[1] * r0 * sz], p1 = r0 ? [B[0] * r0 * sx, y0, B[1] * r0 * sz] : p0, p2 = [B[0] * r1 * sx, y1, B[1] * r1 * sz], p3 = r1 ? [A[0] * r1 * sx, y1, A[1] * r1 * sz] : p2;
            const ps = r0 && r1 ? [p0, p1, p2, p3] : r0 ? [p0, p1, p2] : [p0, p2, p3], sm = r0 && r1 ? [nrm(A), nrm(B), nrm(B), nrm(A)] : r0 ? [nrm(A), nrm(B), nrm(H)] : [nrm(H), nrm(B), nrm(A)];
            face(ps, o.flat ? nrm(H) : sm, o.paint ? o.paint(j, i) || w : w, o);
          }
        }
        return m;
      },
      ball(r, x, y, z, color, o = NONE) {
        const k = o.rings || 4, pts = [];
        for (let i = 0; i <= k; i++) { const a = -Math.PI / 2 + Math.PI * i / k; pts.push([i === 0 || i === k ? 0 : Math.cos(a) * r, Math.sin(a) * r * (o.squash || 1)]); }
        return m.lathe(pts, x, y, z, color, { sides: 8, ...o });
      },
      /** A round lamp or plate that looks at the camera. */
      disc(r, d, x, y, z, color, o = NONE) { return m.lathe([[r, 0], [r * (1 - (o.b ?? 0.18)), d], [0, d + (o.dome || 0)]], x, y, z, color, { sides: 12, ...o, rx: Math.PI / 2 }); },
      slab(out, d, x, y, z, color, o = NONE) {
        put(x, y, z, o);
        const b = o.b || 0, n = out.length, inn = b ? inset(out, b) : out, f = d / 2;
        const tris = THREE.ShapeUtils.triangulateShape(out.map(p => new THREE.Vector2(p[0], p[1])), []);
        for (const t of tris) face(t.map(i => [inn[i][0], inn[i][1], f]), [0, 0, 1], o.face || color, o);
        if (opts.turns) for (const t of tris) face(t.map(i => [out[i][0], out[i][1], -f]), [0, 0, -1], color, o);
        for (let i = 0; i < n; i++) {
          const A = out[i], B = out[(i + 1) % n], nx = B[1] - A[1], ny = A[0] - B[0], l = Math.hypot(nx, ny) || 1, N0 = [nx / l, ny / l, 0];
          face([[A[0], A[1], -f], [B[0], B[1], -f], [B[0], B[1], f - b], [A[0], A[1], f - b]], N0, color, o);
          if (b) { const a = inn[i], c3 = inn[(i + 1) % n]; face([[A[0], A[1], f - b], [B[0], B[1], f - b], [c3[0], c3[1], f], [a[0], a[1], f]], [N0[0], N0[1], 1], color, { ...o, edge: 0.3 }); }
        }
        return m;
      },
      poly(ps, color, o = NONE) {
        put(0, 0, 0, NONE);
        let n = o.n;
        if (!n) { const [A, B, C] = ps, a = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], b = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]; n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const l = Math.hypot(...n) || 1; n = n.map(k => k / l); }
        face(ps, n, color, o);
        return m;
      },
      /** A thick line through points in the plane that looks at the camera. */
      line(pts, t, d, x, y, z, color, o = NONE) {
        put(x, y, z, o);
        const n = pts.length, L = [], Q = [], unit = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
        for (let i = 0; i < n; i++) {
          const a = i ? unit(pts[i - 1], pts[i]) : o.ring ? unit(pts[n - 2], pts[0]) : unit(pts[0], pts[1]), b = i < n - 1 ? unit(pts[i], pts[i + 1]) : o.ring ? unit(pts[0], pts[1]) : a;
          let mx = -(a[1] + b[1]), my = a[0] + b[0]; const l = Math.hypot(mx, my) || 1; mx /= l; my /= l;
          const k = Math.min(1.9, 1 / Math.max(0.3, -a[1] * mx + a[0] * my)) * t, cap = o.ring ? 0 : i === 0 ? -t * 0.75 : i === n - 1 ? t * 0.75 : 0, px = pts[i][0] + a[0] * cap, py = pts[i][1] + a[1] * cap;
          L.push([px + mx * k, py + my * k]); Q.push([px - mx * k, py - my * k]);
        }
        const f = d;
        for (let i = 0; i < n - 1; i++) {
          face([[...L[i], f], [...Q[i], f], [...Q[i + 1], f], [...L[i + 1], f]], [0, 0, 1], o.face || color, o);
          for (const [E, s] of [[L, 1], [Q, -1]]) { const w = unit(E[i], E[i + 1]); if (d > 0) face([[...E[i], 0], [...E[i + 1], 0], [...E[i + 1], f], [...E[i], f]], [-w[1] * s, w[0] * s, 0], color, o); }
        }
        return m;
      },
      text(str, h, x, y, z, color, o = NONE) {
        const t = o.t || h * 0.1, gap = t * 2 + h * 0.13, w = [...str].reduce((a, k) => a + FONT[k].w * h + gap, -gap);
        let at = x - w / 2;
        for (const k of str) { const g = FONT[k]; for (const s of g.s) m.line(s.map(p => [p[0] * h, p[1] * h]), t, o.d ?? h * 0.12, at, y, z, color, { ...o, ring: g.ring }); at += g.w * h + gap; }
        return m;
      },
      count: () => I.length / 3,
      build(cap, stride) {
        const g = new THREE.InstancedBufferGeometry(), F = THREE.Float32BufferAttribute;
        g.setAttribute('position', new F(P, 3)); g.setAttribute('normal', new F(N, 3)); g.setAttribute('tint', new F(T, 3));
        // glow, what it does by itself, and two numbers for that
        const X = new Float32Array(G.length * 4); for (let i = 0; i < G.length; i++) { X[i * 4] = G[i]; X[i * 4 + 1] = R[i]; X[i * 4 + 2] = UV[i * 2]; X[i * 4 + 3] = UV[i * 2 + 1]; }
        g.setAttribute('info', new THREE.BufferAttribute(X, 4)); g.setIndex(I);
        const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * stride), stride); buf.setUsage(THREE.DynamicDrawUsage);
        ['iPos', 'iRot', 'iFx'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
        g.instanceCount = 0;
        return { g, buf };
      },
    };
    return m;
  }
  // The same outline, b smaller all round (corners must not be sharper than about 40 degrees).
  function inset(o, b) {
    const n = o.length;
    return o.map((p, i) => {
      const a = o[(i + n - 1) % n], c = o[(i + 1) % n], u = [p[0] - a[0], p[1] - a[1]], v = [c[0] - p[0], c[1] - p[1]], lu = Math.hypot(...u) || 1, lv = Math.hypot(...v) || 1;
      const nx = -u[1] / lu - v[1] / lv, ny = u[0] / lu + v[0] / lv, l = Math.hypot(nx, ny) || 1, k = b / Math.max(0.45, (-u[1] / lu) * nx / l + (u[0] / lu) * ny / l);
      return [p[0] + nx / l * k, p[1] + ny / l * k];
    });
  }
  /** A rectangle with round corners, its middle at 0, 0. */
  function round(w, h, r, n = 3) {
    const out = [];
    [[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]].forEach(([sx, sy, a]) => { out.push(...arc(sx * (w / 2 - r), sy * (h / 2 - r), r, r, a, a + 90, n)); });
    return out;
  }

  // --- The shaders. One draw call for all things of one shape; where each stands comes in iPos, iRot and iFx:
  //   iPos: x, y, z, its own phase     iRot: rx, ry, rz, size     iFx: height (1 = as built), lean, lamp 0..1, hit 0..1
  const MOVE = `
    attribute vec3 tint; attribute vec4 info, iPos, iRot, iFx; varying mediump vec3 vC;
    vec2 spin(vec2 p, float a){ float s = sin(a), c = cos(a); return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }
    float shine = 1.0;
    vec3 own(vec3 p){
      float k = info.y, t = uTime + iPos.w;
      if (k > 0.5) {
        if (k < 1.5) shine = 0.42 + 0.78 * step(0.5, fract(t * 1.6));
        else if (k < 2.5) shine = 0.42 + 0.78 * step(fract(t * 1.6), 0.5);
        else if (k < 3.5) { float f = fract(info.z - t * 1.3); shine = 0.70 + 0.48 * f * f; }
        else if (k < 4.5) shine = 0.84 + 0.22 * sin(t * 5.0);
        else if (k < 5.5) p.xz = spin(p.xz - info.zw, t * 13.0) + info.zw;
        else if (k < 6.5) { p.x += iFx.y * 0.16; }
        else if (k < 7.5) { p.y += sin(t * 5.0) * 0.14; p *= 1.0 - iFx.w; shine = 0.95 + 0.15 * sin(t * 5.0); }
        else if (k < 8.5) shine = 0.45 + 0.75 * iFx.z;
        else if (k < 9.5) { float w = sin(t * 7.0 - info.z * 3.2 + p.y) * info.z; p.z += w * 0.22; p.y += w * 0.05; shine = 1.0 + 0.12 * cos(t * 7.0 - info.z * 3.2); }
        else p.y -= info.z * 0.35 * (0.5 + 0.5 * sin(t * 40.0));
      }
      return p;
    }
    vec3 turn(vec3 p){ if (iRot.x != 0.0) p.yz = spin(p.yz, iRot.x); if (iRot.z != 0.0) p.xy = spin(p.xy, iRot.z); if (iRot.y != 0.0) p.zx = spin(p.zx, iRot.y); return p; }
    vec3 stand(){ vec3 p = own(position) * iRot.w; p.y *= iFx.x; return turn(p) + iPos.xyz; }`;
  // Things are a little brighter than the city by night, and the haze takes them later: they have to be seen first.
  const PAINT = `
    varying mediump vec4 vF;
    void paint(vec3 col, float z){ float g = info.x, h = haze(z) * (0.72 - 0.34 * g);
      vC = col * mix(mix(uAmb, vec3(1.10), 0.58), vec3(max(uLamp, 0.96) * shine), g) * (1.0 - h); vF = vec4(uFog * h, 1.0); }`;
  // Decals lie on the road: they are measured a little nearer than they are, so that no hill of the road covers them.
  const DECAL = 'vec4 near(vec4 v){ vec4 c = projectionMatrix * v, b = projectionMatrix * vec4(v.xyz * 0.985, 1.0); c.z = b.z / b.w * c.w; return c; }';
  const FRAG = 'varying mediump vec3 vC; varying mediump vec4 vF; void main(){ gl_FragColor = vec4(vC + vF.rgb, 1.0); }';
  const FRAG_ADD = 'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }';
  const LIT = `
      vec3 n = turn(normal); float d = max(0.0, dot(n, vec3(-0.4, 0.74, 0.54)));`;
  function materials(THREE, kit) {
    const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
    const end = 'gl_Position = projectionMatrix * viewMatrix * vec4(bend(w), 1.0); }';
    return {
      solid: kit.own(kit.mat(`${MOVE} ${PAINT} void main(){ vec3 w = stand(); paint(tint, w.z); ${end}`, FRAG)),
      decal: kit.own(kit.mat(`${MOVE} ${PAINT} ${DECAL} void main(){ vec3 w = stand(); paint(tint, w.z); gl_Position = near(viewMatrix * vec4(bend(w), 1.0)); }`, FRAG)),
      // What turns gets its light as it stands now
      turning: kit.own(kit.mat(`${MOVE} ${PAINT} void main(){ vec3 w = stand(); ${LIT} vec3 col = tint * mix(0.66 + 0.46 * d, 1.0, info.x); paint(col, w.z); ${end}`, FRAG)),
      jewel: kit.own(kit.mat(`${MOVE} ${PAINT} void main(){ vec3 w = stand(); ${LIT} float s = max(0.0, dot(n, vec3(0.30, 0.42, 0.86))); s = s * s; s = s * s; s = s * s;
        vec3 col = tint * (0.66 + 0.46 * d) + vec3(0.8, 0.95, 1.0) * s * 0.7; paint(col, w.z); ${end}`, FRAG)),
      light: kit.own(kit.mat(`${MOVE} ${DECAL} void main(){ vec3 w = stand(); vC = tint * uLamp * shine * iFx.z * (1.0 - haze(w.z)); gl_Position = near(viewMatrix * vec4(bend(w), 1.0)); }`, FRAG_ADD, { opts: add })),
      // Soft round halos: iRot = colour and size
      halo: kit.own(kit.mat(`attribute vec4 iPos, iRot; varying mediump vec3 vC; ${DECAL}
        void main(){ vec3 w = iPos.xyz; w.xy += position.xy * iPos.w; vC = iRot.rgb * position.z * uLamp * (1.0 - haze(w.z)); gl_Position = near(viewMatrix * vec4(bend(w), 1.0)); }`, FRAG_ADD, { opts: add })),
      // Contact shadows: iRot = half width, half length, how dark, how soft
      shadow: kit.own(kit.mat(`attribute vec4 iPos, iRot; varying mediump float vA; ${DECAL}
        void main(){ vec3 w = iPos.xyz; w.xz += sign(position.xz) * iRot.xy + position.xz * iRot.w; vA = iRot.z * position.y * (1.0 - haze(w.z)); gl_Position = near(viewMatrix * vec4(bend(w), 1.0)); }`,
      'varying mediump float vA; void main(){ gl_FragColor = vec4(0.02, 0.02, 0.09, vA); }', { opts: { transparent: true, depthWrite: false, side: THREE.DoubleSide } })),
    };
  }
  window.SH_RUNNER_THINGKIT = { model, materials, CODE, FONT, arc, round, STRIDE: 12 };
})();
