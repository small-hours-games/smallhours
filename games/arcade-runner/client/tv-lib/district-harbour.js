// Midnight Runner: the district "harbour". Everything beside the road between the metres span[0] and span[1].
//
// Nothing here repeats: the harbour is laid out once, metre by metre, in three parts:
//   the fishing quay (boats and piers to the left, warehouses to the right), a suspension bridge over open water
//   (lighthouse, islands, a ship lying across), and the container port (a ship along the quay, cranes over the road, stacks).
// It is cut into pieces of about 160 m, so that at most two of them are drawn at once. Draw calls: 2 pieces, water, glow, signs.
//
// Lamps are baked: lamp() is remembered, and bake() warms every corner near it. So the light costs nothing in the race.
//
// Some things move, all in the vertex shader. A part that moves carries its kind in uv.x (10 x kind + strength) and
// the x it turns about in uv.y; see LIVE. The water sinks away under the bridge (level), which makes the road seem to rise.
(function () {
  'use strict';

  const DROP = 5.6, SEA = -2.3, SLOPE = 34;      // the water lies 2.3 m under the quay, and 5.6 m deeper under the bridge
  const FLOAT = 1, GULL = 2, SWING = 3, BLINK = 4, SAIL = 5, DASH = 6, BEAM = 7, HEAVE = 8;
  const LIVE = `
    uniform vec4 uDeep;
    float level(float at){ return ${SEA.toFixed(1)} - ${DROP.toFixed(1)} * (smoothstep(uDeep.x, uDeep.y, at) - smoothstep(uDeep.z, uDeep.w, at)); }
    vec3 live(vec3 p, vec2 u, float row, float at){
      if (u.x < 9.0) return p;
      float k = floor(u.x * 0.1 + 0.001), a = u.x - 10.0 * k, ph = u.y * 1.7 + row * 0.31;
      if (k < 1.5 || (k > 4.5 && k < 5.5)) {                      // it floats: up and down, and rolls about its middle
        float r = sin(uTime * 1.1 + ph) * 0.045 * a, dx = p.x - u.y;
        p.y += dx * r + sin(uTime * 0.9 + ph * 1.3) * 0.13 * a; p.x -= p.y * r;
        p.y += level(at);
        if (k > 4.5) p.x += (at - uAt - 60.0) * 0.16;             // and sails across while the runners come nearer
      } else if (k < 2.5) {                                       // a gull: a = how far out on the wing
        p.y += a * sin(uTime * 6.0 + ph) * 0.42 * (0.55 + 0.45 * sin(uTime * 0.7 + ph)) + sin(uTime * 0.8 + ph) * 0.7;
        p.x += sin(uTime * 0.33 + ph) * 4.0; p.z += cos(uTime * 0.29 + ph) * 3.0;
      } else if (k < 3.5) { p.x += sin(uTime * 0.8 + ph) * 0.02 * a * (24.0 - p.y); }
      else if (k > 5.5 && k < 6.5) {                                   // a reflection: its line runs from the lamp to the camera
        p.x = u.y * (1.0 - (p.z - row) / max(12.0, 10.6 + at - uAt)) + (p.x - u.y) * (0.66 + 0.4 * sin(uTime * 2.1 + floor(p.z * 0.5) * 1.9 + u.y)); p.y += level(at); }
      else if (k > 6.5 && k < 7.5) {                              // the beam of the lighthouse; shorter while it points at us
        float w = uTime * 0.75, c = cos(w), s = sin(w); vec2 q = vec2(p.x - u.y, p.z - row);
        vec2 d = vec2(c * q.x + s * q.y, c * q.y - s * q.x); d *= 1.0 - 0.5 * smoothstep(0.0, 25.0, d.y) - 0.35 * smoothstep(0.0, 25.0, d.x); p.x = u.y + d.x; p.z = row + d.y;
      } else if (k > 7.5) p.y += sin(uTime * 0.6) * 0.16 * a;
      return p;
    }`;

  function build(THREE, kit, span) {
    const [D0, D1] = span, S = SH.stage3d, rand = kit.rand(7), pick = a => a[Math.floor(rand() * a.length)], r12 = v => Math.round(v / 12) * 12;
    const A1 = D0 + r12((D1 - D0) * 0.35), B1 = D0 + r12((D1 - D0) * 0.68), EDGE = kit.HALF + 0.6;
    const deep = [A1 - SLOPE, A1 + SLOPE, B1 - SLOPE, B1 + SLOPE], uDeep = { value: new THREE.Vector4(...deep) };
    const step = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
    const level = at => SEA - DROP * (step(deep[0], deep[1], at) - step(deep[2], deep[3], at));

    // --- The pieces
    const LEN = 168, N = Math.max(1, Math.ceil((D1 - D0) / LEN)), pieces = [];     // one piece is as long as the road one can see
    for (let i = 0; i < N; i++) pieces.push({ s: kit.shape(), from: D0 + i * LEN, to: i === N - 1 ? D1 : D0 + (i + 1) * LEN });
    const signs = kit.shape();
    let s = pieces[0].s, row = 0;
    /** What follows stands at this metre. Returns its z. */
    const at = m => { const k = Math.max(D0 + 0.1, Math.min(D1 - 0.1, m)); s = pieces[Math.max(0, Math.min(N - 1, Math.floor((k - D0) / LEN)))].s; row = -k; s.row(row); signs.row(row); return -m; };

    // --- Lamps and what glows
    const lamps = [], gP = [], gT = [], gR = [], gU = [], gI = [], tone = {};
    const rgb = hex => tone[hex] || (tone[hex] = kit.srgb(hex));
    const WARM = '#ffb765', COOL = '#bfe6ff';
    const gv = (x, y, z, c, k, u, v) => { gP.push(x, y, z); gT.push(c.r * k, c.g * k, c.b * k); gR.push(row); gU.push(u || 0, v || 0); return gP.length / 3 - 1; };
    const halo = (x, y, z, r, hex, k = 0.55, u = 0, v = 0) => {
      const c = rgb(hex), m = gv(x, y, z, c, k, u, v), n = 8;
      for (let i = 0; i < n; i++) { const a = i / n * 6.2832; gv(x + Math.cos(a) * r * 0.36, y + Math.sin(a) * r * 0.36, z, c, k * 0.3, u, v); gv(x + Math.cos(a) * r, y + Math.sin(a) * r, z, c, 0, u, v); }
      for (let i = 0; i < n; i++) { const a = m + 1 + i * 2, b = m + 1 + ((i + 1) % n) * 2; gI.push(m, a, b, a, a + 1, b, b, a + 1, b + 1); }
    };
    /** The light of something on the water in front of it: dashes that widen and narrow. */
    const mirror = (x, z, n = 6, w = 0.8, k = 0.5) => {
      const c = rgb('#ff8f2e');                                    // deeper than the lamp: added to blue water it comes out golden
      for (let i = 0; i < n; i++) {
        const zz = z + 1.4 + i * 2.1, f = Math.min(1, k * 2) * (1 - 0.8 * i / n), ww = w * 1.7 * (0.7 + 0.5 * rand()) * (1 + i * 0.12), u = DASH * 10 + 1, m = gv(x, 0.14, zz, c, f, u, x);
        for (let j = 0; j < 6; j++) { gv(x + Math.cos(j * 1.0472) * ww, 0.14, zz + Math.sin(j * 1.0472) * 0.72, c, 0, u, x); gI.push(m, m + 1 + j, m + 1 + (j + 1) % 6); }
      }
    };
    const lamp = (x, y, z, hex = WARM, range = 9, power = 1) => lamps.push({ x, y, z, c: rgb(hex), r: range, p: power });
    /** Every corner near a lamp takes its colour, more where it faces the lamp. */
    const bake = g => {
      g.computeVertexNormals();
      const p = g.attributes.position.array, n = g.attributes.normal.array, t = g.attributes.tint.array, gl = g.attributes.glow.array, cells = new Map();
      for (const l of lamps) for (let c = Math.floor((l.z - l.r) / 12); c <= Math.floor((l.z + l.r) / 12); c++) { if (!cells.has(c)) cells.set(c, []); cells.get(c).push(l); }
      for (let i = 0, j = 0; j < gl.length; i += 3, j++) {
        if (gl[j] > 0) continue;
        const near = cells.get(Math.floor(p[i + 2] / 12));
        if (!near) continue;
        let r = 0, gg = 0, b = 0;
        for (const l of near) {
          const dx = l.x - p[i], dy = l.y - p[i + 1], dz = l.z - p[i + 2], d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > l.r * l.r) continue;
          const d = Math.sqrt(d2) + 0.01, f = 1 - d / l.r, w = l.p * f * f * Math.max(0.12, 0.3 + 0.7 * (dx * n[i] + dy * n[i + 1] + dz * n[i + 2]) / d) * (n[i + 1] > 0.9 ? 3.4 : 1.9);
          r += l.c.r * w; gg += l.c.g * w; b += l.c.b * w;
        }
        let w = Math.max(r, gg, b);
        if (w < 0.02) continue;
        if (w > 0.7) { const s = (0.7 + (w - 0.7) * 0.3) / w; r *= s; gg *= s; b *= s; w *= s; }        // under a lamp it is bright, never white
        const k = Math.min(0.8, w);
        gl[j] = k;
        t[i] *= 1 - k * 0.45 + r; t[i + 1] *= 1 - k * 0.45 + gg; t[i + 2] *= 1 - k * 0.45 + b;
      }
      g.deleteAttribute('normal');
      return g;
    };

    /** Corners cost too: what can never be seen from the road (backs, feet, far sides) is left out. */
    const LOOKS = [];
    for (const [d, sx, sy] of [[0, 3.5, 4], [40, 5, 5], [150, 20, 14]]) for (const kx of [-1, 1]) for (const ky of [-1, 1]) LOOKS.push([kx * sx, 7.5 + ky * sy, d]);
    const trim = g => {
      const p = g.attributes.position.array, u = g.attributes.uv.array, I = g.index.array, out = [];
      for (let i = 0; i < I.length; i += 3) {
        const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, k = u[I[i] * 2], floats = k > 9 && (k < 20 || k >= 50), base = floats ? -2.3 : 0, wide = floats ? 14 : 0;
        const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        let seen = k >= 20 && k < 30;
        for (let j = 0; j < LOOKS.length && !seen; j++) { const q = LOOKS[j], w = j & 2 ? wide : -wide; seen = nx * (q[0] + w - p[a]) + ny * (q[1] + (floats && j & 1 ? 6 : 0) - base - p[a + 1]) + nz * q[2] > 1e-6; }
        if (seen) out.push(I[i], I[i + 1], I[i + 2]);
      }
      g.setIndex(out);
      return g;
    };

    // --- Small tools
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
    const cache = {}, body = (key, make) => cache[key] || (cache[key] = make());
    const unit = () => body('box', () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
    // A box without its foot, back and one side (nobody sees them from the road): 6 triangles instead of 12
    const open = side => body('open' + side, () => {
      const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), i = [...g.index.array];
      g.setIndex([...i.slice(side > 0 ? 0 : 6, side > 0 ? 6 : 12), ...i.slice(12, 18), ...i.slice(24, 30)]);
      return g;
    });
    const drum = (n, k) => body(`cyl${n}_${k}`, () => new THREE.CylinderGeometry(k, 1, 1, n, 1).translate(0, 0.5, 0));
    const blob = d => body('ball' + d, () => new THREE.IcosahedronGeometry(1, d));
    /** A place to build in: its own middle, turn and (if it moves) its kind. */
    const frame = (X, Y, Z, turn = 0, kind = 0, a = 1) => {
      const c = Math.cos(turn), n = Math.sin(turn), uv = kind ? [kind * 10 + a, X, kind * 10 + a, X] : [0, 0, 0, 0], e = new THREE.Euler(0, 0, 0, 'YXZ');
      const put = (g, x, y, z, sx, sy, sz, color, o = {}) => {
        e.set(o.tilt || 0, turn + (o.turn || 0), o.roll || 0);
        s.add(g, m4.compose(v0.set(X + c * x + n * z, Y + y, Z - n * x + c * z), q4.setFromEuler(e), v1.set(sx, sy, sz)), color, { uv, ...o });
      };
      return {
        put, uv,
        box: (w, h, d, x, y, z, color, o) => put(unit(), x, y, z, w, h, d, color, o),
        side: (k, w, h, d, x, y, z, color, o) => put(open(k), x, y, z, w, h, d, color, o),
        cyl: (r, h, x, y, z, color, o = {}) => put(drum(o.sides || 7, o.k ?? 1), x, y, z, r, h, r, color, o),
        ball: (r, x, y, z, color, o = {}) => put(blob(o.detail || 0), x, y, z, r, r * (o.squash || 1), r, color, o),
        p: (x, z) => [X + c * x + n * z, Z - n * x + c * z],
      };
    };
    /** A thin bar from a to b. */
    const bar = (a, b, r, color, o = {}) => {
      v1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const h = v1.length();
      q4.setFromUnitVectors(UP, v1.normalize());
      s.add(body('bar' + (o.sides || 3), () => new THREE.CylinderGeometry(1, 1, 1, o.sides || 3, 1, true).translate(0, 0.5, 0)), m4.compose(v0.set(...a), q4, v2.set(r, h, r)), color, { uv: [0, 0, 0, 0], ...o });
    };
    const still = { uv: [0, 0, 0, 0] };
    const quad = (p, color, o) => s.quad(p, color, { ...still, ...o });
    /** Standing walls in tiles, so that lamplight can fall on them. -x: seen from the road on the right. */
    const wallX = (x, zf, zn, y0, y1, color, nu, nv, o) => { for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = zf + (zn - zf) * i / nu, b = zf + (zn - zf) * (i + 1) / nu, c = y0 + (y1 - y0) * j / nv, d = y0 + (y1 - y0) * (j + 1) / nv; quad([[x, c, a], [x, c, b], [x, d, a], [x, d, b]], color, { shade: j ? 0 : 0.3, ...o }); } };
    const wallZ = (z, xl, xr, y0, y1, color, nu, nv, o) => { for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = xl + (xr - xl) * i / nu, b = xl + (xr - xl) * (i + 1) / nu, c = y0 + (y1 - y0) * j / nv, d = y0 + (y1 - y0) * (j + 1) / nv; quad([[a, c, z], [b, c, z], [a, d, z], [b, d, z]], color, { shade: j ? 0 : 0.3, ...o }); } };
    const tri = (a, b, c, color, o) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); g.setIndex([0, 1, 2]); g.computeVertexNormals(); s.add(g, null, color, { ...still, shade: 0, ...o }); };
    /** Paving from x0 to x1 (left to right), slabs of about four metres in two or three tones. */
    const paving = (from, to, xs, tones, y = 0) => { for (let m = from; m < to; m += 4) { const z = at(m); for (let i = 0; i + 1 < xs.length; i++) quad([[xs[i], y, z], [xs[i + 1], y, z], [xs[i], y, z - 4], [xs[i + 1], y, z - 4]], tones[(i * 2 + m / 4 + (i > 2 ? 1 : 0)) % tones.length], { flat: true }); } };

    // --- Signs: one picture with all the names
    const CELLS = {}, cell = (id, x, y, w, h) => { CELLS[id] = [x / 1024, 1 - (y + h) / 512, (x + w) / 1024, 1 - y / 512]; return [x, y, w, h]; };
    const NAMES = [
      ['fish', 0, 0, 512, 96, 'FISH MARKET', '#12324a', '#ffe9b0'], ['net', 512, 0, 512, 96, 'NET LOFT', '#3a2233', '#ffd2a0'],
      ['ice', 0, 96, 512, 96, 'ICE HOUSE 3', '#163a5c', '#c9f1ff'], ['rope', 512, 96, 512, 96, 'ROPE & SAIL', '#4a2a2a', '#ffe0b0'],
      ['cafe', 0, 192, 512, 96, 'NIGHT OWL CAFE', '#3a1a3a', '#ffc6d6'], ['bridge', 512, 192, 512, 96, 'MOONLIGHT BRIDGE', '#12283f', '#fff0b8'],
      ['port', 0, 288, 1024, 96, 'SMALL HOURS PORT', '#0f2140', '#8fdcff'],
      ['c0', 0, 384, 256, 64, 'MIDNIGHT', '#1f6f9a', '#b4b4ac'], ['c1', 256, 384, 256, 64, 'OWL LINE', '#a8485a', '#b4b4ac'], ['c2', 512, 384, 256, 64, 'TIDE', '#2f8a78', '#b4b4ac'], ['c3', 768, 384, 256, 64, 'LUNA CARGO', '#6a5fb0', '#b4b4ac'],
      ['n0', 0, 448, 256, 64, 'PIER 4', '#16324a', '#ffe6a8'], ['n1', 256, 448, 256, 64, 'STARFISH', '#e4e8ee', '#1c3a5a'], ['n2', 512, 448, 256, 64, 'NIGHT TIDE', '#e4e8ee', '#1c3a5a'], ['moon', 768, 448, 64, 64, '', '#12283f', '#facc15'],
    ].map(n => { cell(...n.slice(0, 5)); return n; });
    const board = kit.paint(1024, 512, ctx => {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const [id, x, y, w, h, text, bg, fg] of NAMES) {
        ctx.fillStyle = bg; ctx.fillRect(x, y, w, h);
        if (id === 'moon') { S.drawMoon(ctx, x + 32, y + 32, 22, fg); continue; }
        if (id[0] !== 'c' || id === 'cafe') { ctx.strokeStyle = fg; ctx.globalAlpha = 0.6; ctx.lineWidth = 3; ctx.strokeRect(x + 7, y + 7, w - 14, h - 14); ctx.globalAlpha = 1; }
        let size = h * 0.62;
        ctx.font = `700 ${size}px Fredoka, sans-serif`;
        size *= Math.min(1, (w - 44) / ctx.measureText(text).width);
        ctx.font = `700 ${size}px Fredoka, sans-serif`;
        ctx.fillStyle = fg; ctx.fillText(text, x + w / 2, y + h / 2 + size * 0.05);
      }
    });
    const sign = (id, p) => signs.quad(p, '#ffffff', { flat: true, uv: CELLS[id] });
    const signX = (id, x, z, y, w, h) => sign(id, [[x, y, z - w / 2], [x, y, z + w / 2], [x, y + h, z - w / 2], [x, y + h, z + w / 2]]);
    const signZ = (id, x, z, y, w, h) => sign(id, [[x - w / 2, y, z], [x + w / 2, y, z], [x - w / 2, y + h, z], [x + w / 2, y + h, z]]);

    // --- Things that stand about
    const streetLamp = (x, m, arm, hex = WARM) => {
      const z = at(m), f = frame(x, 0, z), lx = x + arm;
      f.cyl(0.26, 0.5, 0, 0, 0, '#3b4a72', { sides: 6, k: 0.6 }); f.cyl(0.1, 5.4, 0, 0.4, 0, '#4d5d8a', { sides: 5 });
      bar([x, 5.6, z], [lx, 6.1, z], 0.07, '#4d5d8a'); f.cyl(0.42, 0.34, arm, 5.75, 0, '#33416a', { sides: 7, k: 0.3 }); f.ball(0.25, arm, 5.68, 0, '#fff0c4', { glow: 1 });
      halo(lx, 5.65, z + 0.3, 1.7, hex); lamp(lx, 5.4, z, hex, 11, 1);
    };
    const bollard = (x, z) => { const f = frame(x, 0.3, z); f.cyl(0.24, 0.5, 0, 0, 0, '#39425f', { sides: 7, k: 0.8 }); f.cyl(0.36, 0.2, 0, 0.5, 0, '#4c5679', { sides: 7, k: 0.8, top: '#8d97bd' }); };
    const rail = (x, from, to, y, color = '#6f7ba6') => {
      for (let m = from; m < to; m += 3) { const z = at(m), f = frame(x, y, z); f.box(0.09, 1.05, 0.09, 0, 0, 0, color); f.box(0.1, 0.09, 3, 0, 1.02, -1.5, color, { top: '#c3cdec', shade: 0 }); f.box(0.06, 0.05, 3, 0, 0.55, -1.5, color, { shade: 0 }); }
    };
    const crate = (f, x, y, z, w, color, turn = 0) => { f.box(w, w * 0.8, w, x, y, z, color, { turn, top: '#e0b98a' }); f.box(w * 1.04, w * 0.12, w * 1.04, x, y + w * 0.34, z, '#7d5638', { turn, shade: 0 }); };
    const barrel = (f, x, y, z, color) => { f.cyl(0.42, 1.05, x, y, z, color, { sides: 8, top: '#8fb0c8' }); f.cyl(0.45, 0.1, x, y + 0.5, z, '#2f3a5c', { sides: 8, shade: 0 }); };
    const ring = (x, y, z, turn = 0) => { const g = body('ring', () => new THREE.TorusGeometry(0.42, 0.13, 4, 10)); frame(x, y, z, turn).put(g, 0, 0, 0, 1, 1, 1, '#f3e6e4', { shade: 0, top: '#fb7185' }); };
    const cat = (x, y, z, color, turn) => { const f = frame(x, y, z, turn); f.ball(0.26, 0, 0.22, 0, color, { squash: 1.1 }); f.ball(0.17, 0, 0.58, 0.14, color); f.cyl(0.06, 0.14, -0.09, 0.68, 0.14, color, { sides: 3, k: 0 }); f.cyl(0.06, 0.14, 0.09, 0.68, 0.14, color, { sides: 3, k: 0 }); f.box(0.07, 0.5, 0.07, 0, 0.08, -0.26, color, { tilt: -0.5 }); };
    const gull = (x, y, m, wing = 0.95) => {
      const z = at(m), u = GULL * 10, W = '#eef3ff', f = frame(x, y, z, 0, GULL, 0);
      f.ball(0.16, 0, 0, 0, W, { shade: 0, squash: 0.8 }); f.box(0.1, 0.08, 0.5, 0, -0.04, 0, W, { shade: 0 });
      for (const k of [-1, 1]) { const r = [x, y + 0.05], t = x + k * wing, v = k > 0 ? [u, x, u + 1, x] : [u + 1, x, u, x], L = k > 0 ? r[0] : t, R = k > 0 ? t : r[0]; s.quad([[L, r[1], z + (k > 0 ? 0.16 : 0)], [R, r[1], z + (k > 0 ? 0 : 0.16)], [L, r[1], z - (k > 0 ? 0.16 : 0.12)], [R, r[1], z - (k > 0 ? 0.12 : 0.16)]], k > 0 ? '#ffffff' : '#d5def5', { flat: true, both: true, uv: v }); }
    };
    const sitting = (x, y, z) => { const f = frame(x, y, z, rand() * 6); f.ball(0.2, 0, 0.24, 0, '#f0f4ff', { squash: 0.8 }); f.ball(0.12, 0, 0.45, 0.15, '#ffffff'); f.box(0.05, 0.04, 0.14, 0, 0.42, 0.29, '#f2b04a', { shade: 0 }); f.box(0.2, 0.06, 0.34, 0, 0.26, -0.14, '#8b98bd', { shade: 0 }); };

    // --- Boats. A hull is seven ribs: narrow at the bow, wide at the stern, higher at both ends.
    const hull = (key, lo, hi, tuck, flare) => body('hull' + key, () => {
      const P = [], I = [], n = 7, W = [0.8, 0.95, 1, 0.98, 0.8, 0.48, 0.05], H = [1.08, 1, 1, 1.05, 1.18, 1.36, 1.6];
      for (const k of [-1, 1]) for (let i = 0; i < n; i++) for (const [h, w] of [[lo, tuck], [hi, flare]]) P.push(k * W[i] * w, H[i] * h, 0.5 - i / (n - 1) - (h === hi && i === n - 1 ? 0.03 : 0));
      for (const [b, f] of [[0, 1], [n * 2, 0]]) for (let i = 0; i < n - 1; i++) { const a = b + i * 2; f ? I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3) : I.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); }
      I.push(0, n * 2, 1, 1, n * 2, n * 2 + 1);                   // the stern
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
      return g;
    });
    const deckOf = () => body('deck', () => {
      const P = [], I = [], n = 7, W = [0.8, 0.95, 1, 0.98, 0.8, 0.48, 0.05], H = [1.08, 1, 1, 1.05, 1.18, 1.36, 1.6];
      for (let i = 0; i < n; i++) for (const k of [-1, 1]) P.push(k * W[i] * 0.93, H[i] * 0.8, 0.5 - i / (n - 1));
      for (let i = 0; i < n - 1; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
      return g;
    });
    const hullOf = (f, w, h, l, color, stripe) => {
      f.put(hull('a', -0.4, 0.66, 0.74, 0.95), 0, 0, 0, w, h, l, color, { shade: 0.25 });
      f.put(hull('b', 0.66, 0.86, 0.97, 1.01), 0, 0, 0, w, h, l, stripe, { shade: 0 });
      f.put(hull('c', 0.86, 1, 1.05, 1.05), 0, 0, 0, w, h, l, '#8a5a3c', { shade: 0 });
      f.put(deckOf(), 0, 0, 0, w, h, l, '#c79a68', { shade: 0.2 });
    };
    const fisher = (x, m, l, color, turn) => {
      const z = at(m), f = frame(x, 0, z, turn, FLOAT, 0.9), w = l * 0.21, h = l * 0.15, d = h * 0.82, G = { glow: 0.95 };
      hullOf(f, w, h, l, color, '#f0ead8');
      const cw = w * 1.15, cl = l * 0.24, cz = -l * 0.1, ch = 2.1;
      f.box(cw, ch, cl, 0, d, cz, '#f1ecdf', { shade: 0.2 }); f.box(cw * 1.2, 0.18, cl * 1.25, 0, d + ch, cz, color, { top: '#e8eefc' });
      for (const k of [-0.25, 0.25]) f.box(cw * 0.36, 0.7, 0.05, k * cw, d + 1.1, cz + cl / 2, '#ffd892', G);
      for (const k of [-1, 1]) for (const j of [-0.22, 0.24]) f.box(0.05, 0.7, cl * 0.34, k * cw * 0.5, d + 1.1, cz + j * cl, '#ffd892', G);
      f.cyl(0.09, l * 0.5, 0, d + ch, cz, '#d8c3a0', { sides: 5 }); f.box(0.1, 0.1, l * 0.34, 0, d + ch + 0.9, cz + l * 0.18, '#d8c3a0', { tilt: 0.35, shade: 0 });
      f.cyl(0.55, w * 1.1, -w * 0.55, d + 0.6, l * 0.33, '#4fa59a', { sides: 8, roll: -Math.PI / 2, shade: 0 });       // the drum with the net
      f.box(0.12, 1.2, 0.3, -w * 0.6, d, l * 0.33, '#53618c'); f.box(0.12, 1.2, 0.3, w * 0.6, d, l * 0.33, '#53618c');
      f.box(0.8, 0.5, 0.6, w * 0.3, d, l * 0.18, '#6fb7d6', { turn: 0.2 }); f.box(0.7, 0.45, 0.6, -w * 0.35, d, l * 0.16, '#e9c46a');
      for (const j of [-0.12, 0.08, 0.28]) for (const k of [-1, 1]) f.ball(0.3, k * w * 1.02, h * 0.55, l * j, '#e8eaf2', { shade: 0.1 });
      const top = d + ch + l * 0.5, [mx, mz] = f.p(0, cz);
      f.ball(0.17, 0, top, cz, '#fff3cf', { glow: 1 });
      for (let i = 1; i < 6; i++) { const t = i / 6, y = top + (h * 1.4 - top) * t - Math.sin(t * 3.14) * 0.5; f.ball(0.09, 0, y, cz - t * l * 0.38, i % 2 ? '#ffd27a' : '#9fe3ff', { glow: 1 }); f.ball(0.09, 0, y - 0.2, cz + t * l * 0.55, i % 2 ? '#9fe3ff' : '#ffd27a', { glow: 1 }); }
      const wy = level(m); lamp(mx, wy + d + ch + 1.6, mz + 1.4, WARM, 8, 0.8); halo(mx, top, mz + 0.3, 1.1, WARM, 0.5, FLOAT * 10 + 0.9, x);
      mirror(mx - (x < 0 ? 0.6 : -0.6) * w, z + l * 0.5, 6, 1, 0.45);
    };
    const dinghy = (x, m, l, color, turn, sail) => {
      const z = at(m), f = frame(x, 0, z, turn, FLOAT, 1.3), w = l * 0.2, h = l * 0.13;
      hullOf(f, w, h, l, color, '#f4efe2');
      f.box(w * 1.7, 0.1, 0.4, 0, h * 0.9, l * 0.12, '#a5744a', { shade: 0 }); f.box(w * 1.5, 0.1, 0.4, 0, h * 0.95, -l * 0.12, '#a5744a', { shade: 0 });
      if (sail) { f.cyl(0.07, l * 1.15, 0, h * 0.8, -l * 0.06, '#e6d2ad', { sides: 4 }); f.box(0.09, 0.09, l * 0.48, 0, h * 0.8 + 0.8, l * 0.18, '#e6d2ad', { shade: 0 }); f.cyl(0.18, l * 0.44, 0, h * 0.8 + 0.98, l * 0.4, '#f4f0e6', { sides: 6, tilt: -Math.PI / 2, shade: 0 }); f.ball(0.12, 0, h * 0.8 + l * 1.15, -l * 0.06, '#ffe2a0', { glow: 1 }); }
    };
    /** A yacht under sail, seen from the side: it crosses while we come. */
    const yacht = (x, m, l, color, k) => {
      const z = at(m), f = frame(x, 0, z, k > 0 ? -Math.PI / 2 : Math.PI / 2, SAIL, 0.8), h = l * 0.12, u = [SAIL * 10 + 0.8, x, SAIL * 10 + 0.8, x], top = l * 1.35;
      hullOf(f, l * 0.16, h, l, '#eef2fb', color);
      f.box(l * 0.16, 0.7, l * 0.3, 0, h * 0.8, 0, '#f6f2e8', { shade: 0 }); f.box(l * 0.17, 0.3, l * 0.22, 0, h * 0.8 + 0.25, 0, '#ffd892', { glow: 0.9 });
      f.cyl(0.08, top, 0, h, -l * 0.06, '#e6d2ad', { sides: 4 });
      for (const [a, b, t, c] of [[-0.02, -0.46, 0.97, '#fff6e6'], [0.08, 0.42, 0.8, color]]) { const g = new THREE.BufferGeometry(), y = h + 0.9; g.setAttribute('position', new THREE.Float32BufferAttribute([x + k * a * l, y, z + 0.1, x + k * b * l, y, z + 0.1, x + k * a * l, y + top * t * 0.86, z + 0.1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 2)); g.setIndex([0, 1, 2]); s.add(g, null, c, { uv: u, flat: true, both: true, glow: 0.22 }); }
    };
    const buoy = (x, m, color) => { const z = at(m), f = frame(x, 0, z, 0, FLOAT, 2.4); f.cyl(0.9, 0.7, 0, -0.2, 0, color, { sides: 8 }); f.cyl(0.6, 1.9, 0, 0.5, 0, color, { sides: 6, k: 0.3 }); f.cyl(0.62, 0.35, 0, 1, 0, '#f2f4fa', { sides: 6, k: 0.9, shade: 0 }); f.ball(0.24, 0, 2.55, 0, '#fff0b0', { glow: 1 }); mirror(x, z, 4, 0.6, 0.4); };

    // --- Houses at the quay
    const pane = (x, y, z, w, h, hex = '#ffcf7a', glow = 0.92) => {         // a lit window in a wall to the right of the road
      const l = z - w / 2, r = z + w / 2;
      quad([[x - 0.05, y - 0.12, l - 0.12], [x - 0.05, y - 0.12, r + 0.12], [x - 0.05, y + h + 0.12, l - 0.12], [x - 0.05, y + h + 0.12, r + 0.12]], '#e9dcc8', { shade: 0 });
      quad([[x - 0.1, y, l], [x - 0.1, y, r], [x - 0.1, y + h, l], [x - 0.1, y + h, r]], hex, { glow });
      quad([[x - 0.14, y, z - 0.05], [x - 0.14, y, z + 0.05], [x - 0.14, y + h, z - 0.05], [x - 0.14, y + h, z + 0.05]], '#5a4a55', { flat: true });
      quad([[x - 0.14, y + h * 0.55, l], [x - 0.14, y + h * 0.55, r], [x - 0.14, y + h * 0.55 + 0.1, l], [x - 0.14, y + h * 0.55 + 0.1, r]], '#5a4a55', { flat: true });
      s.box(0.3, 0.12, w + 0.4, x - 0.12, y - 0.24, z, '#d8c8b4', { ...still, shade: 0 });
    };
    const paneZ = (x, y, z, w, h, hex, glow = 0.9) => { quad([[x - w / 2 - 0.1, y - 0.1, z + 0.05], [x + w / 2 + 0.1, y - 0.1, z + 0.05], [x - w / 2 - 0.1, y + h + 0.1, z + 0.05], [x + w / 2 + 0.1, y + h + 0.1, z + 0.05]], '#e9dcc8', { shade: 0 }); quad([[x - w / 2, y, z + 0.1], [x + w / 2, y, z + 0.1], [x - w / 2, y + h, z + 0.1], [x + w / 2, y + h, z + 0.1]], hex, { glow }); quad([[x - 0.05, y, z + 0.14], [x + 0.05, y, z + 0.14], [x - 0.05, y + h, z + 0.14], [x + 0.05, y + h, z + 0.14]], '#5a4a55', { flat: true }); };
    const LIT = ['#ffcf7a', '#ffdf9e', '#ffb866', '#ffcf7a', '#5f7fb0'];
    /** A warehouse with its gable to the road. Metres m..m+len, front at x 11.6. */
    const warehouse = (m, len, o) => {
      const zn = at(m), z0 = zn - len, zc = (zn + z0) / 2, X = 11.6, D = 15, E = o.eaves, R = E + len * 0.36, f = frame(X, 0, zc);
      wallX(X, z0, zn, 0, E, o.wall, Math.round(len / 2.4), 3); wallZ(zn, X, X + D, 0, E, o.wall, 4, 2);
      tri([X, E, z0], [X, E, zn], [X, R, zc], o.wall);
      f.box(0.4, 0.9, len + 0.3, -0.05, 0, 0, o.trim, { shade: 0.2 });
      for (const k of [-1, 1]) f.box(0.45, E, 0.7, -0.02, 0, k * (len / 2 - 0.35), o.trim, { shade: 0.2 });
      f.box(0.4, 0.32, len + 0.2, -0.08, E - 0.2, 0, o.trim, { shade: 0 });
      // The roof: tiles in rows, a lit edge along the gable
      for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) { const a = i / 7, b = (i + 1) / 7, xa = X - 0.6 + (D + 0.6) * j / 4, xb = X - 0.6 + (D + 0.6) * (j + 1) / 4, y = t => E - 0.2 + (R - E + 0.35) * t, z = t => zn + 0.4 - (len / 2 + 0.4) * t; quad([[xa, y(a), z(a)], [xb, y(a), z(a)], [xa, y(b), z(b)], [xb, y(b), z(b)]], i % 2 ? o.roof : o.roof2, { shade: 0 }); }
      f.box(1.1, 2.6, 1.1, 4.6, R - 1.6, 1.2, o.wall, { shade: 0.2 }); f.box(1.4, 0.3, 1.4, 4.6, R + 1, 1.2, o.trim, { shade: 0 }); f.box(1.3, 0.12, 1.5, 2.2, (E + R) / 2 + 0.1, len / 4, '#ffd48a', { tilt: Math.atan2(R - E, len / 2), glow: 0.85 });
      const pitch = Math.atan2(R - E, len / 2), run = Math.hypot(R - E, len / 2) + 0.5;
      for (const k of [-1, 1]) f.box(0.35, 0.28, run, -0.5, (E + R) / 2 - 0.02, k * len / 4, o.trim, { tilt: k * pitch, shade: 0 });
      // The gate, open a little: warm light and goods inside
      const dw = 3.6, dh = 3.7;
      quad([[X - 0.06, 0, zc - dw / 2 - 0.35], [X - 0.06, 0, zc + dw / 2 + 0.35], [X - 0.06, dh + 0.35, zc - dw / 2 - 0.35], [X - 0.06, dh + 0.35, zc + dw / 2 + 0.35]], o.trim, { shade: 0 });
      quad([[X - 0.12, 0, zc - dw / 2], [X - 0.12, 0, zc + dw / 2], [X - 0.12, dh, zc - dw / 2], [X - 0.12, dh, zc + dw / 2]], '#f0a45a', { glow: 0.8, top: '#ffd894' });
      for (let i = 0; i < 4; i++) { const w = 0.7 + rand() * 0.4, h = 0.7 + rand() * 1.5, z = zc - dw / 2 + 0.5 + i * 0.85; quad([[X - 0.16, 0, z - w / 2], [X - 0.16, 0, z + w / 2], [X - 0.16, h, z - w / 2], [X - 0.16, h, z + w / 2]], '#8a4f3a', { glow: 0.45 }); }
      f.box(0.16, dh + 0.1, dw * 0.56, -0.3, 0.05, -dw * 0.62, o.door, { shade: 0.15 }); f.box(0.2, 0.18, dw * 0.56, -0.32, dh * 0.5, -dw * 0.62, o.trim, { shade: 0 }); f.box(0.14, 0.14, dw * 1.9, -0.3, dh + 0.2, -dw * 0.3, '#4a5577', { shade: 0 });
      for (const k of [-1, 1]) for (const y of E > 8 ? [1.5, 5.4] : [1.5]) pane(X, y, zc + k * len * 0.34, 1.7, 1.7, pick(LIT));
      if (E > 8) pane(X, 5.5, zc, 2, 1.9, pick(LIT));
      pane(X, E + 0.5, zc, 1.6, 1.8, '#ffcf7a');
      for (const x of [X + 3, X + 7]) { paneZ(x, 1.6, zn, 1.4, 1.6, pick(LIT)); if (E > 8) paneZ(x, 5.4, zn, 1.4, 1.6, pick(LIT)); }
      // The hoist under the ridge
      f.box(2.6, 0.24, 0.24, -1.2, R - 1.5, 0, '#6b4a38', { shade: 0 }); bar([X - 2.3, R - 1.5, zc], [X - 2.3, R - 2.6, zc], 0.04, '#d6c7a8');
      const g = frame(X - 2.3, 0, zc, 0, SWING, 0.8); if (E > 8) crate(g, 0, R - 3.5, 0, 1.1, '#c08a54', 0.3);
      if (o.sign) { signX(o.sign, X - 0.32, zc, E - 1.65 - (E > 8 ? 0.1 : 0), Math.min(7.6, len * 0.56), 1.35); }
      for (const k of [-1, 1]) { const z = zc + k * 2.7; f.box(0.7, 0.08, 0.08, -0.4, 4.35, z - zc, '#33416a', { shade: 0 }); f.cyl(0.32, 0.26, -0.75, 4.05, z - zc, '#33416a', { sides: 6, k: 0.3 }); f.ball(0.17, -0.75, 4.02, z - zc, '#fff0c4', { glow: 1 }); halo(X - 0.75, 4, z + 0.2, 1.2, WARM, 0.45); }
      lamp(X - 1.6, 3.7, zc, WARM, 11, 1.1); lamp(X + 5, 4.2, zn + 2, WARM, 8, 0.6);
    };
    /** The fish market: an open hall with stalls under a striped awning. */
    const market = (m, len) => {
      const zn = at(m), z0 = zn - len, zc = (zn + z0) / 2, X = 12.2, f = frame(X, 0, zc);
      wallX(X + 3, z0, zn, 0, 4.4, '#f0b878', 5, 2, { glow: 0.55 }); wallZ(z0 + 0.1, X, X + 3, 0, 4.4, '#d99a66', 2, 2, { glow: 0.4 });
      wallZ(zn, X + 3, X + 14, 0, 5.2, '#4c8ca6', 3, 2);
      f.box(14, 0.5, len + 0.6, 6.6, 4.6, 0, '#e8edf8', { top: '#7f9fc4', shade: 0 }); f.box(0.3, 1.2, len, 0, 4.9, 0, '#2f6f92', { shade: 0 });
      for (let i = 0; i <= 5; i++) f.box(0.35, 4.6, 0.35, 0, 0, -len / 2 + i * len / 5, '#dfe8f5', { shade: 0.2 });
      const n = Math.round(len / 1.1);
      for (let i = 0; i < n; i++) { const a = z0 + len * i / n, b = z0 + len * (i + 1) / n; quad([[X - 2.6, 3.25, a], [X - 2.6, 3.25, b], [X, 4.5, a], [X, 4.5, b]], i % 2 ? '#eef4ff' : '#3f93c0', { shade: 0 }); quad([[X - 2.62, 2.85, a], [X - 2.62, 2.85, b], [X - 2.62, 3.25, a], [X - 2.62, 3.25, b]], i % 2 ? '#dfe8f8' : '#2f7fae', { shade: 0 }); }
      for (let i = 0; i < 5; i++) {
        const z = -len / 2 + (i + 0.5) * len / 5;
        f.box(1.7, 0.85, len / 5 - 0.7, -0.9, 0, z, '#8a5f43', { top: '#e6f4ff' });
        for (let j = 0; j < 6; j++) f.ball(0.24, -1.4 + (j % 2) * 0.75, 0.95, z - 0.85 + Math.floor(j / 2) * 0.8, pick(['#9fd3e8', '#c9d6ea', '#f0a08c', '#8fb8d8']), { squash: 0.5, shade: 0 });
        f.ball(0.2, -1.2, 2.85, z, '#fff0c4', { glow: 1 }); halo(X - 1.2, 2.85, zc + z + 0.2, 1, WARM, 0.4); lamp(X - 1.4, 2.7, zc + z, WARM, 6.5, 0.75);
        const p = z + 0.6, c = pick(['#5b7fd0', '#e6e9f5', '#6cb7a4', '#c78ab8']); f.cyl(0.34, 1.1, 0.7, 0.4, p, c, { sides: 6, k: 0.6 }); f.ball(0.25, 0.7, 1.72, p, '#eab48c'); f.cyl(0.28, 0.2, 0.7, 1.84, p, '#e8eefc', { sides: 6, k: 0.8 });
      }
      signX('fish', X - 0.24, zc, 4.85, 9, 1.5);
    };
    const nets = (x, m, l) => {                    // a net hung up to dry, with floats
      const z = at(m), n = 5, top = i => 2.6 - Math.sin((i % 2.5) / 2.5 * 3.14) * 0.25;
      for (const k of [0, 1, 2]) bar([x, 0, z - k * l / 2], [x, 2.9, z - k * l / 2], 0.09, '#9a7048', { sides: 4 });
      for (let i = 0; i < n * 2; i++) { const a = z - l + l * i / n / 2, b = a + l / n / 2; quad([[x, 0.25, a], [x, 0.25, b], [x, top(i), a], [x, top(i + 1), b]], i % 2 ? '#3f9d95' : '#357f86', { both: true, shade: 0.3 }); }
      const f = frame(x, 0, z);
      for (let i = 0; i < 6; i++) f.ball(0.16, -0.05, top(i * 1.7) + 0.02, -0.4 - i * (l - 0.8) / 5, i % 2 ? '#f2d27a' : '#e8eefc');
    };
    const pile = (x, m) => { const z = at(m), f = frame(x, 0, z, rand() * 0.3), k = Math.floor(rand() * 3);
      crate(f, 0, 0, 0, 1.3, '#b98350'); crate(f, 0.2, 0, -1.5, 1.2, '#a8744a', 0.2); crate(f, 0.1, 1.04, -0.7, 1.1, '#c99560', 0.4);
      if (k === 0) { barrel(f, -0.2, 0, 1.4, '#4a86a8'); barrel(f, 0.8, 0, 1.6, '#5fa08e'); }
      if (k === 1) { f.cyl(0.6, 0.25, 0, 0, 1.6, '#d8c08c', { sides: 9 }); f.cyl(0.5, 0.25, 0.05, 0.25, 1.6, '#e6d09c', { sides: 9 }); cat(x + 0.1, 1.95, z - 0.7, '#e2a35c', -0.9); }
      if (k === 2) for (let i = 0; i < 3; i++) { f.box(0.9, 0.55, 1.1, 0.1, i * 0.56, 1.6, i % 2 ? '#6f86b8' : '#87a0cf', { turn: i * 0.12 }); } };

    // --- 1. The fishing quay
    paving(D0, A1, [EDGE, 8.1, 9.8, 11.7, 16, 28, 80], ['#a29da6', '#b0aab0', '#9791a0']);
    paving(D0, A1, [-10.6, -9.2, -7.7, -EDGE], ['#aca6ac', '#9b95a2', '#b8b1b4']);
    for (let m = D0; m < A1; m += 4) { const z = at(m); frame(-10.9, 0, z).box(0.8, 0.3, 3.92, 0, 0, -2, '#a7a9bf', { top: '#d3d5e4', shade: 0.1 }); }
    const quayEnd = A1 - 6;
    for (let m = D0 + 6, i = 0; m < quayEnd; m += 12, i++) { bollard(-10.9, at(m)); if (i % 2) streetLamp(-9.7, m + 5, -0.9); else if (m + 16 < quayEnd) { rail(-10.5, m + 6, m + 12, 0); ring(-10.4, 0.75, at(m + 6) + 0.2); } if (i % 3 === 1) sitting(-10.9, 0.95, at(m)); }
    const HULLS = ['#2f7fa8', '#b8505e', '#3f9a86', '#d8a24a', '#5a62b0'];
    for (let m = D0 + 14, i = 0; m < quayEnd - 8; m += 25, i++) {
      if (i % 3 === 1) {                           // a wooden pier with small boats on both sides
        for (let j = 0; j < 9; j++) { const z = at(m), f = frame(-12.4 - j * 2.2, level(m) + 1.35, z); f.box(2.1, 0.2, 2.6, 0, 0, 0, j % 2 ? '#a77b55' : '#b88a60', { top: j % 2 ? '#c79a70' : '#b98d64' }); if (j % 2) for (const k of [-1.2, 1.2]) f.cyl(0.2, 3.4, 0, -2, k, '#7d5a42', { sides: 6, top: '#e8ddc8' }); }
        for (const [x, dz, c, t, sl] of [[-15.5, 4.2, 0, 1.45, 0], [-22.5, 4.6, 2, 1.65, 1], [-17, -4.4, 3, -1.6, 1], [-25, -4.3, 1, -1.5, 0]]) dinghy(x, m - dz, 6 + rand() * 1.5, HULLS[(c + i) % 5], t, sl);
        const z = at(m), f = frame(-30.4, level(m) + 1.5, z); f.cyl(0.09, 3, 0, 0, 0, '#4d5d8a', { sides: 5 }); f.ball(0.26, 0, 3, 0, '#fff0c4', { glow: 1 }); halo(-30.4, level(m) + 4.5, z + 0.2, 1.7, WARM); lamp(-30, level(m) + 4.4, z, WARM, 13, 1); mirror(-30.4, z + 1.4, 8, 0.9, 0.7);
        signZ('n0', -12.4, z + 1.35, 0.45, 2.4, 0.7);
      } else {
        fisher(-14.6 - rand(), m, 12 + (i % 2) * 2.5, HULLS[i % 5], i % 2 ? 0.05 : -0.04);
        for (const k of [-4, 4]) { const z = at(m + k); bar([-10.9, 0.9, z], [-12.6, level(m) + 1.6, z + (k > 0 ? -1 : 1)], 0.05, '#d9c9a0'); }
        if (rand() < 0.7) { const z = at(m), f = frame(-9.4, 0, z); f.cyl(0.55, 0.2, 0, 0, 0, '#d8c08c', { sides: 9 }); f.box(0.9, 0.55, 1.2, 0.1, 0, -1.6, '#87a0cf'); f.box(0.85, 0.55, 1.1, 0.1, 0.56, -1.6, '#6fb7d6', { turn: 0.15 }); }
        dinghy(-25 - rand() * 4, m + 6, 7, HULLS[(i + 2) % 5], 0.4 - rand(), 1);
      }
    }
    // Red and yellow boathouses on the far side of the bay
    for (let m = D0 + 4, i = 0; m < A1 - 24; m += 7.5, i++) {
      const x = -47 - Math.sin(i * 0.7) * 4, z = at(m), w = 6, y = level(m) + 0.7, h = 3 + rand(), c = ['#b4473f', '#c9903f', '#a83f44', '#5a7f9f', '#dcd2bf'][i % 5], f = frame(x, y, z);
      f.side(1, 9, 0.5, 7.5, 0, -0.5, 0, '#8a6a52'); f.side(1, 7, h, w, 0, 0, 0, c, { shade: 0.2 });
      quad([[x + 3.9, y + h - 0.2, z + 3.2], [x + 3.9, y + h - 0.2, z - 3.2], [x, y + h + 2.2, z + 3.2], [x, y + h + 2.2, z - 3.2]], '#59638c', { shade: 0 });
      tri([x - 3.5, y + h, z + 3], [x + 3.5, y + h, z + 3], [x, y + h + 2.1, z + 3], c);
      f.box(1.4, 1.2, 0.1, 1.4, 1, 3.05, '#ffd48a', { glow: 0.95 }); f.box(0.1, 1.2, 1.4, 3.55, 1, 0.8, '#ffd48a', { glow: 0.95 }); f.box(1.3, 2, 0.1, -1.4, 0, 3.05, '#f0ead8', { shade: 0 });
      mirror(x + 5.6, z + 0.5, 4, 1.1, 0.7);
    }
    // The houses
    const HOUSES = [
      { eaves: 8.6, wall: '#b5654f', trim: '#e2cdb4', roof: '#59638f', roof2: '#454d76', door: '#3f7f8c', sign: 'net' }, 'market',
      { eaves: 6.2, wall: '#5a94a4', trim: '#eee6d4', roof: '#7f5a72', roof2: '#6a485e', door: '#c98a4a', sign: 'ice' },
      { eaves: 9.4, wall: '#c98d5e', trim: '#efe0c6', roof: '#4f6a8c', roof2: '#3f5876', door: '#7a4a5c', sign: 'rope' },
      { eaves: 6, wall: '#a8607f', trim: '#f0dfd2', roof: '#53608c', roof2: '#434e77', door: '#4a7f8c', sign: 'cafe' },
    ];
    let last = D0 + 5;
    for (let m = last, i = 0; m < A1 - 24; i++) {
      const h = HOUSES[i % HOUSES.length], len = h === 'market' ? 20 : [15, 0, 13, 16, 12][i % 5];
      if (m + len > A1 - 8) break;
      if (h === 'market') market(m, len); else warehouse(m, len, h);
      m += len;
      pile(9.6 + rand() * 0.6, m + 2.2); if (i % 2) nets(13, m + 6.6, 6); else { pile(13.5, m + 4); streetLamp(9.6, m + 4.6, 0); }
      m += 7.5;
      last = m;
    }
    for (let m = last - 1, i = 0; m < A1 - 8; m += 7, i++) for (const x of [21 + (i % 2), 29, 38]) { const f = frame(x, 0, at(m)); f.cyl(0.28, 2.2, 0, 0, 0, '#7d5a42', { sides: 5 }); f.ball(1.9, 0, 3.6, 0, '#4f9a80', { detail: 1, top: '#86cfa0', shade: 0.4 }); f.ball(1.3, 0.8, 5, 0.3, '#5aa588', { detail: 1, top: '#9adbaa', shade: 0.2 }); if (x < 25) lamp(x - 2, 1.6, -m + 2.5, WARM, 6, 0.8); }
    if (A1 - last > 14) {                          // what is left over before the bridge: a square with an anchor on a stone, trees and flags
      const mid = Math.min(last + 9, A1 - 14), z = at(mid), f = frame(15.5, 0, z), I = '#5a78a8';
      f.cyl(3.6, 0.35, 0, 0, 0, '#b0aab8', { sides: 12, k: 0.96, top: '#cfcad4' }); f.cyl(1.9, 1.3, 0, 0.35, 0, '#928ea4', { sides: 8, k: 0.85, top: '#bdb8c6' });
      f.box(0.5, 4.6, 0.5, 0, 1.9, 0, I, { roll: 0.16 }); f.box(2.4, 0.4, 0.4, -0.6, 5.4, 0, I, { roll: 0.16 }); for (const k of [-1, 1]) { f.box(1.9, 0.5, 0.5, k * 0.95 + 0.05, 2.1, 0, I, { roll: k * 0.55 }); f.cyl(0.55, 0.9, k * 1.75, 2.75, 0, I, { sides: 4, k: 0 }); }
      f.put(body('ring', () => new THREE.TorusGeometry(0.42, 0.13, 4, 10)), -0.85, 6.9, 0, 1.6, 1.6, 1.6, I, { shade: 0 });
      lamp(14, 2.4, z + 3.2, WARM, 10, 1.1); streetLamp(9.6, mid + 1, 0);
      for (let i = 0; i < 4; i++) { const m = last + 1 + i * 5; if (m > A1 - 9) break; const g = frame(11.6, 0, at(m)); g.cyl(0.09, 7.5, 0, 0, 0, '#dfe6f5', { sides: 4 }); quad([[11.7, 5.6, -m + 0.1], [13.8, 5.4, -m + 0.3], [11.7, 7.2, -m + 0.1], [13.8, 7, -m + 0.3]], kit.FAN[i % 4], { shade: 0, both: true }); g.box(0.5, 0.5, 2, 1.6, 0, 0, '#8a5f43', { top: '#c79a70' }); }
    }
    for (let m = D0 + 8; m < A1 - 6; m += 17) { const z = at(m), h = 9 + rand() * 9, c = pick(['#5a6496', '#6a5f92', '#4f6f95']), x = 38 + rand() * 6, f = frame(x, 0, z); f.side(-1, 14, h, 12, 0, 0, 0, c, { shade: 0.2 }); for (let i = 0; i < 6; i++) f.box(1.2, 1.3, 0.1, -5 + (i % 3) * 3, h - 3 - Math.floor(i / 3) * 3, 6.02, pick(LIT), { glow: 0.8 }); }

    // --- 2. The bridge
    const BL = B1 - A1, spans = Math.max(1, Math.round(BL / 108)), P = BL / spans, STEEL = '#79c6bf', STEEL2 = '#5aa7a8', TOP = 27, LOW = 3.4, CX = 8.1;
    for (const [m, d] of [[A1 - 6, 1], [B1, -1]]) for (const k of [-1, 1]) {       // stone houses that hold the ends of the cables
      const z = at(m), f = frame(k * 8.9, 0, z);
      f.box(3, 4.2, 6, 0, 0, -3, '#a4a4b8', { shade: 0.3 }); f.box(3.5, 0.5, 6.5, 0, 0, -3, '#8c8ea6'); f.box(3.5, 0.45, 6.5, 0, 4.1, -3, '#c9c9d6', { shade: 0 }); f.box(1.8, 0.7, 4, 0, 4.5, -3, '#a4a4b8', { shade: 0 });
      f.box(1.1, 2.2, 0.14, 0, 0.4, 0.02, '#46587f'); f.box(0.6, 0.7, 0.1, 0, 1.6, 0.1, '#ffcf7a', { glow: 0.95 }); f.ball(0.32, 0, 5.4, -1.4, '#fff0c4', { glow: 1 }); halo(k * 8.9, 5.4, z - 1.2, 1.5, WARM); lamp(k * 8.9, 3.6, z + 2.4, WARM, 9, 1);
    }
    const towers = []; for (let i = 0; i < spans; i++) towers.push(A1 + P * (i + 0.5));
    const cable = m => { const d = Math.min(...towers.map(t => Math.abs(t - m))) / (P / 2); return LOW + (TOP - LOW) * (1 - Math.min(1, d)) * (1 - Math.min(1, d)); };
    for (let m = A1; m < B1; m += 6) {
      const z = at(m);
      for (const k of [-1, 1]) {
        const a = k * EDGE, b = k * CX, L = Math.min(a, b), R = Math.max(a, b);
        for (const o of [0, 3]) quad([[L, 0, z - o], [R, 0, z - o], [L, 0, z - o - 3], [R, 0, z - o - 3]], o ? '#8f97b8' : '#848cae', { flat: true });
        const f = frame(k * CX, 0, z);
        f.box(0.5, 0.9, 6, 0.2 * k, -0.75, -3, STEEL2, { top: STEEL, shade: 0 });
        f.box(0.14, 1.25, 0.14, 0, 0.1, 0, STEEL); f.box(0.14, 1.1, 0.12, 0, 0.1, -3, STEEL); f.box(0.18, 0.12, 6, 0, 1.25, -3, STEEL, { top: '#d6f5ee', shade: 0 }); f.box(0.08, 0.08, 6, 0, 0.7, -3, STEEL2, { shade: 0 });
        const y0 = cable(m), y1 = cable(m + 6);
        bar([k * CX, y0, z], [k * CX, y1, z - 6], 0.24, STEEL, { sides: 5, shade: 0 });
        if (y0 > 2) bar([k * CX, 1.2, z], [k * CX, y0, z], 0.055, '#b9dedd', { shade: 0 });
        for (const o of [0, 0.5]) f.ball(0.15, 0, y0 + (y1 - y0) * o + 0.36, -6 * o, '#ffe3a0', { glow: 1 });
        if (Math.round((m - A1) / 6) % 4 === 1) { f.ball(0.2, 0, 1.5, 0, '#ffe3a0', { glow: 1 }); lamp(k * 7.8, 1.7, z, WARM, 7, 0.8); halo(k * CX, 1.5, z + 0.2, 0.9, WARM, 0.4); }
      }
    }
    for (const t of towers) {
      const z = at(t), f = frame(0, 0, z), wy = level(t);
      for (const k of [-1, 1]) {
        const x = k * 9.3;
        f.cyl(3, 2.6 - wy - 1.4 - 1.2, x, wy - 0.4, 0, '#8e93ad', { sides: 8, k: 0.86, top: '#c4c8da' });
        f.box(1.9, 13, 2.6, x, 0, 0, STEEL, { shade: 0.15 }); f.box(1.6, TOP - 12.4, 2.2, x, 13, 0, STEEL, { shade: 0 }); f.box(0.5, TOP - 2, 2.9, x, 0, 0, STEEL2, { shade: 0.1 });
        f.box(2.3, 0.6, 3, x, 12.6, 0, '#a7e0d8', { shade: 0 }); f.box(2.1, 0.7, 2.8, x, TOP + 0.4, 0, '#a7e0d8', { shade: 0 });
        f.cyl(0.5, 1.6, x, TOP + 1.1, 0, STEEL2, { sides: 6, k: 0.4 }); f.ball(0.34, x, TOP + 2.8, 0, '#ff6a78', { glow: 1, uv: [BLINK * 10 + 1, x, BLINK * 10 + 1, x] }); halo(x, TOP + 2.8, z + 0.3, 1.6, '#ff5068', 0.4);
        lamp(k * 7.6, 2.6, z + 4, WARM, 13, 0.75); lamp(k * 6.6, 14, z + 5, '#ffd9a0', 13, 1); f.ball(0.25, k * 7.9, 1.6, 1.5, '#fff0c4', { glow: 1 });
        mirror(x + k * 3, z + 3, 8, 1.3, 0.5);
      }
      f.box(17, 1.9, 1.7, 0, 12.4, 0, STEEL, { shade: 0, top: '#c9f0ea' }); f.box(17.4, 0.3, 2, 0, 12.2, 0, '#a7e0d8', { shade: 0 }); f.box(17, 1.6, 1.6, 0, TOP - 1.6, 0, STEEL, { shade: 0 });
      for (const k of [-1, 1]) { bar([-8.6 * k, 14.4, z + 0.4], [8.6 * k, TOP - 1.6, z + 0.4], 0.32, STEEL2, { sides: 4, shade: 0 }); }
      for (let i = 0; i < 9; i++) f.ball(0.14, -7.2 + i * 1.8, 12.1, 1, '#ffe3a0', { glow: 1 });
      signZ('bridge', 0, z + 0.95, 12.6, 9.6, 1.5);
    }
    // The lighthouse on its rock
    const lighthouse = (x, m) => {
      const z = at(m), y = level(m), f = frame(x, y, z), H = 19;
      for (const [dx, dz, r, q] of [[0, 0, 7, 0.42], [4.5, 2.5, 4, 0.4], [-5, 1, 4.6, 0.36], [1, 5, 3.6, 0.36], [-2, -4, 5, 0.4]]) f.ball(r, dx, -0.4, dz, '#7d86a8', { squash: q, detail: 1, top: '#a8b2c8', shade: 0.5 });
      f.cyl(3.1, 1.2, 0, 2, 0, '#c9cede', { sides: 12, k: 0.95 });
      for (let i = 0; i < 5; i++) f.cyl(2.5 - i * 0.24, H / 5, 0, 3 + i * H / 5, 0, i % 2 ? '#d9566a' : '#f6f1e6', { sides: 12, k: (2.26 - i * 0.24) / (2.5 - i * 0.24), shade: 0, glow: 0.12 });
      const t = 3 + H; f.cyl(2, 0.4, 0, t, 0, '#46527c', { sides: 12 }); f.cyl(1.1, 2, 0, t + 0.4, 0, '#fff2c0', { sides: 8, glow: 1 }); f.cyl(1.6, 1.5, 0, t + 2.4, 0, '#d9566a', { sides: 12, k: 0.08 }); f.ball(0.25, 0, t + 4, 0, '#e8d9a8');
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; f.box(0.08, 1, 0.08, Math.cos(a) * 1.9, t + 0.4, Math.sin(a) * 1.9, '#dfe6f5'); }
      for (const h of [7, 13]) f.box(0.8, 1.3, 0.2, 0, h, 2.5 - (h - 3) * 0.063, '#ffcf7a', { glow: 1 });
      f.box(4, 2.4, 3.4, 5.4, 1.2, 1.6, '#f0e6d2'); f.cyl(3.4, 1.7, 5.4, 3.6, 1.6, '#c4566a', { sides: 4, k: 0.05, turn: Math.PI / 4 }); f.box(1, 0.9, 0.1, 4.7, 2, 3.35, '#ffcf7a', { glow: 1 }); f.box(1, 0.9, 0.1, 6.2, 2, 3.35, '#ffcf7a', { glow: 1 });
      const L = y + t + 1.4, c = rgb('#fff0c0'); lamp(x + 5, y + 4, z + 6, WARM, 8, 0.8); lamp(x, y + 6, z + 9, '#ffe2b0', 15, 0.8); halo(x, L, z + 1.4, 5.5, '#ffe6a8', 0.8); mirror(x, z + 7, 12, 2, 0.7);
      for (const k of [-1, 1]) for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, b = (i + 1) / 6 * 6.283, u = BEAM * 10 + 1, p = (r, q, l, n) => gv(x + k * l, L + Math.sin(q) * r, z + Math.cos(q) * r, c, n, u, x), i0 = p(0.5, a, 1, 0.3); p(0.5, b, 1, 0.3); p(3.2, a, 40, 0); p(3.2, b, 40, 0); gI.push(i0, i0 + 1, i0 + 2, i0 + 2, i0 + 1, i0 + 3); }
    };
    lighthouse(-33, A1 + 62);
    for (let m = A1 + 150; m < B1 - 60; m += 200) { const z = at(m), f = frame(-44, level(m), z); f.ball(9, 0, -0.6, 0, '#74809f', { squash: 0.35, detail: 1, top: '#6fa58f' }); for (let i = 0; i < 6; i++) { const x = -5 + i * 2.1; f.cyl(1.3, 4.4, x, 1.6, -1 + (i % 2) * 2.5, '#4f8f82', { sides: 6, k: 0.05, top: '#7fc0a0' }); } }

    // --- Containers. The road sees one long side, the near end and the top; the ribs are folded into the side.
    const TIN = ['#3a8fc0', '#c9566a', '#46a48e', '#8a7fd0', '#e2a648', '#d9dfea', '#4f68b8', '#d07a54'], TAGS = { '#3a8fc0': 'c0', '#c9566a': 'c1', '#46a48e': 'c2', '#8a7fd0': 'c3' };
    const tin = (k, l, fine) => body(`tin${k}${l}${fine}`, () => {
      const P = [], Q = [], I = [], X = k * 1.22, H = 2.6, Z = l / 2, n = Math.round(l / (fine ? 0.67 : 1.5)), face = (a, b, c, d, q) => { const i = P.length / 3; P.push(...a, ...b, ...c, ...d); for (let j = 0; j < 4; j++) Q.push(...q); I.push(i, i + 1, i + 2, i + 2, i + 1, i + 3); };
      const side = (x0, z0, x1, z1, q) => (k > 0 ? face([x0, 0.12, z0], [x1, 0.12, z1], [x0, H - 0.1, z0], [x1, H - 0.1, z1], q) : face([x1, 0.12, z1], [x0, 0.12, z0], [x1, H - 0.1, z1], [x0, H - 0.1, z0], q));
      const OUT = [k, 0, 0], IN = [k * 0.2, -0.9, -0.3], NEAR = [k * 0.4, 0.2, 0.9], UPW = [0, 1, 0];       // the light on each face; the folds lie in shade
      for (let i = 0; i < n; i++) { const w = l / n, a = Z - i * w, i0 = X - k * 0.13; side(X, a, X, a - w * 0.5, OUT); side(i0, a - w * 0.58, i0, a - w * 0.9, IN); side(i0, a - w * 0.9, X, a - w, NEAR); }
      face([-1.22, 0, Z], [1.22, 0, Z], [-1.22, H, Z], [1.22, H, Z], [0, 0, 1]); face([-1.22, H, Z], [1.22, H, Z], [-1.22, H, -Z], [1.22, H, -Z], UPW);
      const E = X + k * 0.03; for (const [a, b] of [[0, 0.18], [H - 0.2, H]]) (k > 0 ? face([E, a, Z], [E, a, -Z], [E, b, Z], [E, b, -Z], OUT) : face([E, a, -Z], [E, a, Z], [E, b, -Z], [E, b, Z], OUT));
      if (fine) for (const x of [-0.85, -0.3, 0.3, 0.85]) face([x - 0.05, 0.15, Z + 0.06], [x + 0.05, 0.15, Z + 0.06], [x - 0.05, H - 0.15, Z + 0.06], [x + 0.05, H - 0.15, Z + 0.06], [0, 0.5, 0.8]);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3)); g.setIndex(I);
      return g;
    });
    const container = (f, k, l, x, y, z, color, fine, o) => { f.put(tin(k, l, fine), x, y, z, 1, 1, 1, color, { shade: 0.12, ...o }); if (fine) f.box(2.2, 0.1, 0.05, x, y + 1.25, z + l / 2 + 0.05, '#dfe5f2', { shade: 0, ...o }); };
    /** A container ship; local -z is the bow. k: the side we see. */
    const ship = (x, m, turn, k, len, color, high) => {
      const z0 = -m, along = Math.abs(Math.cos(turn)) > 0.5, n = Math.round(len / 13), W = 8.5, H = 5.6;
      const part = lz => { at(along ? m - lz * Math.cos(turn) : m); return frame(x, level(m), z0, turn, HEAVE, 1); };
      for (let i = 0; i < n; i++) {
        const lz = len / 2 - (i + 0.5) * len / n, f = part(lz), l = len / n, bow = i === n - 1;
        const w = bow ? W * 0.55 : W;
        f.side(k, w * 2, 1.4, l, 0, -0.4, lz, '#c4566a', { shade: 0 }); f.side(k, w * 2, H - 1, l, 0, 1, lz, color, { shade: 0.25, top: '#8794b8' }); f.side(k, w * 2 + 0.3, 0.4, l, 0, H - 0.2, lz, '#eef2fb', { shade: 0 });
        if (bow) { f.box(w * 1.41, H + 1.6, w * 1.41, 0, 0, lz - l / 2, color, { turn: Math.PI / 4, shade: 0.2 }); f.cyl(0.14, 6, 0, H, lz, '#dfe6f5', { sides: 4 }); f.ball(0.3, 0, H + 6, lz, '#fff0c4', { glow: 1 }); continue; }
        for (let j = 0; j < 3; j++) f.box(0.12, 0.6, 0.6, k * (w + 0.02), 3, lz - l / 3 + j * l / 3, '#ffd48a', { glow: 0.85 });
        if (i === 0) {
          for (let j = 0; j < 4; j++) { const ww = 13 - j * 1.5; f.box(ww, 2.5, 8 - j * 0.8, 0, H + j * 2.7, lz, '#f0f2f8', { shade: 0.1 }); f.box(ww + 0.7, 0.25, 8.7 - j * 0.8, 0, H + 2.5 + j * 2.7, lz, '#b9c4e0', { shade: 0 }); for (let w = 0; w < 4 - (j > 2 ? 1 : 0); w++) f.box(1.5, 1.1, 0.1, -4.4 + w * 2.6 + (j > 2 ? 1.2 : 0), H + 0.8 + j * 2.7, lz + 4.05 - j * 0.4, pick(['#ffcf7a', '#ffe2a8', '#ffcf7a', '#7f9fd0']), { glow: 0.95 }); for (let w = 0; w < 3; w++) f.box(0.1, 1.1, 1.4, k * (ww / 2 + 0.04), H + 0.8 + j * 2.7, lz - 2.3 + w * 2.2, '#ffcf7a', { glow: 0.95 }); }
          f.cyl(1.4, 3.6, -1.5, H + 10.6, lz - 1, '#4f68b8', { sides: 9, k: 0.85, shade: 0 }); f.cyl(1.36, 0.9, -1.5, H + 12, lz - 1, '#facc15', { sides: 9, k: 0.95, shade: 0 }); f.cyl(0.12, 6, 2, H + 10.6, lz, '#dfe6f5', { sides: 4 }); f.ball(0.28, 2, H + 16.6, lz, '#ff6a78', { glow: 1 });
          const [hx, hz] = f.p(0, lz + 7); lamp(hx, level(m) + H + 6, hz, WARM, 16, 0.8); halo(hx, level(m) + H + 6, hz - 2, 4, WARM, 0.12);
        } else for (let r = 0; r < 4; r++) { const h = Math.max(1, Math.min(high, Math.round(high * (0.55 + rand() * 0.6)))), front = r === 3; for (let y = 0; y < h; y++) if (front || y === h - 1 || i === 1) container(f, k, 12, k * (-6.3 + r * 4.2 * 0.62 * 1.6), H + 0.2 + y * 2.65, lz, pick(TIN), false); }
      }
      const f = part(0); return f;
    };
    ship(30 + 34, A1 + Math.min(130, BL * 0.62), -Math.PI / 2, 1, 78, '#3f5f9f', 4);
    for (let i = 0; i < 7; i++) { at(A1 + Math.min(130, BL * 0.62)); mirror(26 + i * 9.5, row + 9.5, 8, 1.5, 0.55); }
    for (let m = A1 + 28, i = 0; m < B1 - 20; m += 46, i++) { yacht(i % 2 ? -24 : 24, m, 9 + rand() * 3, pick(['#fb8a9a', '#5fb8ea', '#a78bfa']), i % 2 ? 1 : -1); buoy(i % 2 ? 15 : -16, m + 17, i % 2 ? '#d9566a' : '#46a48e'); fisher(i % 2 ? 30 : -27, m + 30, 11, HULLS[i % 5], i % 2 ? 0.7 : -0.6); }
    const isle = (m, k, i) => {                    // a low island with houses, far out
      const x = k * (88 + Math.sin(i * 1.3 + k) * 12), z = at(m), y = level(m), f = frame(x, y, z);
      f.ball(13, 0, -1, 0, '#5f7a94', { squash: 0.3, detail: 0, top: '#5f9088' });
      for (let j = 0; j < 4; j++) { const h = 3 + rand() * 5, dx = -7 + j * 4.6; f.side(-k, 3.4, h, 4, dx, 2, 3, pick(['#8a93b8', '#a8848c', '#7f9fae', '#c0a890']), { shade: 0 }); f.box(1.7, 1.2, 0.1, dx, 1 + h, 5.05, pick(LIT), { glow: 0.95 }); if (h > 5) f.box(1.7, 1.2, 0.1, dx, h - 1.4, 5.05, pick(LIT), { glow: 0.95 }); }
      mirror(x + (i % 2 ? 4 : -4), z + 13, 5, 2.2, 0.55);
    };
    {                                              // a white ferry with all its lights on, on its way in
      const m = B1 - 34, x = -50, z = at(m), f = frame(x, 0, z, Math.PI / 2, SAIL, 0.25), lit = { glow: 0.95 };
      hullOf(f, 4.6, 3.6, 40, '#2f7fa8', '#facc15');
      for (let j = 0; j < 3; j++) { const l = 28 - j * 6, y = 3 + j * 2.6; f.box(7.6 - j * 0.8, 2.6, l, 0, y, 2, '#f2f4fa', { shade: 0.1 }); f.box(8.2 - j * 0.8, 0.22, l + 1.4, 0, y + 2.5, 2, '#b9c4e0', { shade: 0 }); for (let i = 0; i < 9 - j * 2; i++) f.box(0.12, 1.1, 1.7, -3.82 + j * 0.4, y + 0.8, 2 - l / 2 + 2 + i * (l - 4) / (8 - j * 2), i % 4 === 3 ? '#8fb0dc' : '#ffd48a', lit); }
      f.cyl(1.3, 3, 0, 10.6, 5, '#fb7185', { sides: 8, k: 0.85, shade: 0 }); f.cyl(0.1, 5, 0, 10.6, -3, '#dfe6f5', { sides: 4 }); f.ball(0.26, 0, 15.8, -3, '#fff0c4', { glow: 1 });
      for (let i = 0; i < 6; i++) mirror(x - 12 + i * 5, z + 4.5, 7, 1.3, 0.55);
      lamp(x, level(m) + 6, z + 12, WARM, 16, 0.6);
    }
    // Islands along both horizons
    for (let m = A1 - 10, i = 0; m < B1 - 8; m += 15, i++) for (const k of [-1, 1]) if (k < 0 || m > A1 + 8) isle(m, k, i);

    // --- 3. The container port
    const PORT = ['#8f979c', '#979fa3', '#8a9298'];
    paving(B1, D1, [EDGE, 8, 10, 13, 19, 30, 90], PORT); paving(B1, D1, [-13.6, -11, -8.4, -EDGE], PORT);
    { const z = at(B1); wallZ(z, EDGE + 2.6, 90, -12, 0, '#9296b4', 12, 3, { shade: 0.3 }); wallZ(z, -14.4, -EDGE - 2.6, -12, 0, '#9296b4', 3, 3); frame(48, 0, z).box(80, 0.5, 0.8, 0, -0.2, 0, '#c4c8dc', { shade: 0 }); signZ('port', 25, z + 0.3, -4.4, 26, 2.6); for (let i = 0; i < 5; i++) lamp(14 + i * 6, -0.6, z + 3, COOL, 8, 0.9); }
    for (let m = B1; m < D1; m += 6) { const z = at(m), f = frame(-14, 0, z); f.box(0.8, 0.3, 5.9, 0, 0, -3, '#a7a9bf', { top: '#d3d5e4', shade: 0 }); for (const x of [2.2, 5.0]) f.box(0.14, 0.05, 6, x, 0, -3, '#c3cbe6', { shade: 0 }); if ((m - B1) % 12 === 0) bollard(-14, z); f.box(0.3, 1.2, 1.2, -0.55, -1.2, -3, '#3a4468'); }
    for (let m = B1 + 6; m < D1 - 6; m += 6) {     // paint on the ground: the edge of the yard, a hatched strip, the places for the stacks
      const z = at(m), Y = '#d8b04a', line = (x, w, a, b, c) => quad([[x, 0.03, z - a], [x + w, 0.03, z - a], [x, 0.03, z - b], [x + w, 0.03, z - b]], c, { flat: true });
      line(8.5, 0.16, 0, 6, Y); line(9.7, 0.16, 0, 6, Y); line(-8.2, 0.16, 0, 6, Y);
      for (const o of [0, 2, 4]) quad([[8.7, 0.03, z - o], [8.7, 0.03, z - o - 0.5], [9.7, 0.03, z - o - 1.2], [9.7, 0.03, z - o - 1.7]].map((p, i, a) => a[[0, 2, 1, 3][i]]), Y, { flat: true });
      line(18.2, 0.14, 0, 3, '#dfe6f2');
    }
    const TL = D1 - B1, shipLen = Math.min(TL - 60, 150);
    if (shipLen > 60) ship(-24.4, B1 + 22 + shipLen / 2, 0, 1, shipLen, '#2f6f9f', 3);
    // Past the bow of the ship the water opens again
    const bow = B1 + 34 + Math.max(0, shipLen);
    for (let m = bow, i = 0; m < D1 - 10; m += 16, i++) isle(m, -1, i);
    for (let m = bow + 2, i = 0; m < D1 - 10; m += 17, i++) { if (i % 2) dinghy(-19, m, 7, HULLS[(i + 1) % 5], 0.2, 1); else fisher(-18.4, m, 12.5, HULLS[(i + 2) % 5], 0.06); }
    yacht(-38, D1 - 30, 11, '#fb8a9a', 1); buoy(-27, D1 - 46, '#d9566a');
    /** A crane that straddles the road. Its lowest beam is 15 m up. */
    const crane = (m, color, dark) => {
      const z = at(m), f = frame(0, 0, z), LX = 10.4, WHITE = '#eef2fb';
      for (const k of [-1, 1]) for (const d of [-1, 1]) {
        const x = k * LX, dz = d * 4.6;
        f.box(1.1, 0.9, 2.6, x, 0, dz, '#46527c'); f.box(1.05, 15.4, 1.05, x, 0.8, dz, color, { shade: 0.15 }); f.box(1.1, 1.1, 1.1, x, 1, dz, '#f2c84b', { shade: 0 }); f.box(1.12, 0.35, 1.12, x, 1.35, dz, '#303a5e', { shade: 0 });
        if (d > 0) { f.box(0.6, 0.6, 9.2, x, 5.4, 0, dark, { shade: 0 }); bar([x, 6, z - 4.6], [x, 15, z + 4.6], 0.24, dark, { sides: 4, shade: 0 }); }
      }
      for (const d of [-1, 1]) f.box(23, 1.4, 1.2, 0, 15.4, d * 4.6, color, { shade: 0, top: '#cfc9ff' });
      for (const d of [-1, 1]) f.box(66, 1.3, 0.9, -13, 18.6, d * 1.7, color, { shade: 0, top: '#cfc9ff' });
      for (let i = 0; i < 12; i++) f.box(0.35, 0.5, 3.4, -44 + i * 5.4, 18.8, 0, dark, { shade: 0 });
      for (const k of [-1, 1]) { f.box(0.9, 3, 9.8, k * LX, 16.2, 0, color, { shade: 0 }); bar([k * 7, 19, z], [0, 30, z], 0.42, color, { sides: 4, shade: 0 }); }
      bar([0, 30, z], [-42, 19.8, z], 0.13, WHITE, { shade: 0 }); bar([0, 30, z], [-24, 19.8, z], 0.13, WHITE, { shade: 0 }); bar([0, 30, z], [18, 19.8, z], 0.13, WHITE, { shade: 0 });
      f.box(5, 3.4, 4.4, 14.5, 19.9, 0, WHITE, { shade: 0 }); f.box(5.05, 0.6, 4.45, 14.5, 21, 0, color, { shade: 0 }); f.box(1.6, 1, 0.1, 13.5, 21.9, 2.22, '#ffcf7a', { glow: 0.9 });
      f.box(2.6, 2.4, 2.4, -20, 16.1, 1.2, WHITE, { shade: 0 }); f.box(2.1, 1.1, 0.1, -20, 16.9, 2.42, '#ffe2a8', { glow: 1 });
      const h = frame(-24.4, 0, z, 0, SWING, 1); for (const a of [-1.8, 1.8]) for (const b of [-1.1, 1.1]) h.box(0.08, 4.6, 0.08, b, 14, a, '#dfe6f5', { shade: 0 }); h.box(2.7, 0.35, 6.2, 0, 13.9, 0, '#f2c84b', { shade: 0 }); container(h, 1, 6, 0, 11.2, 0, pick(TIN), true, { uv: h.uv });
      for (const x of [-9, -3, 3, 9]) { f.box(0.9, 0.35, 0.4, x, 15.05, 5.2, '#303a5e', { shade: 0 }); f.box(0.7, 0.3, 0.1, x, 15.07, 5.42, '#f2fbff', { glow: 1 }); }
      for (const x of [-9, 9]) { halo(x, 15.2, z + 5.6, 2.2, COOL, 0.5); lamp(x, 11, z + 5, '#d9ecff', 16, 1); }
      f.ball(0.36, 0, 30.4, 0, '#ff6a78', { glow: 1, uv: [BLINK * 10 + 1, 0, BLINK * 10 + 1, 0] }); f.ball(0.3, -45.6, 20.2, 0, '#ff6a78', { glow: 1, uv: [BLINK * 10 + 1, 3, BLINK * 10 + 1, 3] }); halo(0, 30.4, z + 0.4, 1.8, '#ff5068', 0.4);
    };
    const cranes = []; for (let m = B1 + 34, i = 0; m < D1 - 20; m += 58, i++) { cranes.push(m); crane(m, i % 2 ? '#5fa8dc' : '#8d86e0', i % 2 ? '#4585b8' : '#6d66bc'); }
    const free = (m, l) => !cranes.some(c => Math.abs(c - (m + l / 2)) < l / 2 + 7);
    for (let m = B1 + 6, i = 0; m < D1 - 13; m += 13.4, i++) {
      const lane = i % 6 === 4;
      for (let r = 0; r < 4; r++) {
        const x = 12.6 + r * 2.75 + (r > 1 ? 4.5 : 0);
        if (lane && r < 2 || r < 1 && !free(m, 12)) continue;
        const h = r < 2 ? 1 + Math.floor(rand() * 2.2 + r * 0.8) : 3 + Math.floor(rand() * 3), short = rand() < 0.35, l = short ? 6 : 12;
        for (let y = 0; y < h; y++) for (let j = 0; j < (short ? 2 : 1); j++) {
          const z = at(m + (short ? 3 + j * 6.2 : 6)), f = frame(x, 0, z), c = pick(TIN); if (r > 1 && y < h - 2) continue;
          container(f, -1, l, 0, y * 2.65, 0, c, r < 2); if (r === 0 && TAGS[c]) signX(TAGS[c], x - 1.27, z, y * 2.65 + 0.75, l * 0.36, l * 0.09 + 0.1);
        }
      }
      if (lane) {                                  // a reach stacker waits in the gap, and its driver has the lights on
        const z = at(m + 7), f = frame(15, 0, z, 0.5); f.box(2.4, 1.3, 5, 0, 0.8, 0, '#46a48e', { top: '#8fd8c4' }); for (const a of [-1.2, 1.2]) for (const b of [-1.6, 1.6]) f.cyl(0.8, 0.5, a - 0.25, 0.8, b, '#2c3554', { sides: 9, roll: -Math.PI / 2, shade: 0, top: '#5a668f' });
        f.box(1.5, 1.6, 1.6, 0, 2.1, -0.6, '#eef2fb', { shade: 0 }); f.box(1.3, 0.9, 0.1, 0, 2.5, 0.22, '#ffe2a8', { glow: 0.9 }); f.box(0.6, 0.6, 7, 0, 3.4, 1.4, '#f2c84b', { tilt: -0.5, shade: 0 }); for (const a of [-0.8, 0.8]) f.box(0.4, 0.3, 0.1, a, 1.3, 2.55, '#fff6d8', { glow: 1 }); halo(15.5, 1.5, z + 3, 1.6, WARM, 0.5); lamp(13, 2, z + 4, WARM, 9, 0.8);
      }
    }
    for (let m = B1 + 14; m < D1 - 6; m += 29) { const z = at(m), f = frame(17.3, 0, z); f.cyl(0.3, 17, 0, 0, 0, '#7f8cb8', { sides: 5, k: 0.5 }); f.box(3, 0.5, 0.5, 0, 17, 0, '#46527c', { shade: 0 }); for (const x of [-1, 0, 1]) f.box(0.7, 0.6, 0.1, x, 16.9, 0.3, '#f2fbff', { glow: 1 }); halo(17.3, 17.1, z + 0.6, 2.8, COOL, 0.5); lamp(15.2, 10, z + 3, '#d9ecff', 15, 0.9); streetLamp(-12.6, m + 12, 0, WARM); }
    { const z = at(D1 - 0.5), y = level(D1); quad([[-170, y - 6, z], [-13.6, y - 6, z], [-170, 0.2, z], [-13.6, 0.2, z]], '#8a8fae', { shade: 0.4 }); }   // the end of the basin

    for (let m = D0 + 20, i = 0; m < D1 - 10; m += 21, i++) for (let j = 0; j < 2; j++) gull((i + j) % 3 ? -12 - rand() * 14 : 12 + rand() * 10, 5 + rand() * 6, m + j * 4);

    // --- Into the picture. The things that move get their lines put into the kit's own shader.
    const alive = mesh => {
      const m = mesh.material;
      m.uniforms.uDeep = uDeep;
      m.vertexShader = m.vertexShader.replace('void main()', LIVE + '\nvoid main()').replace('z += position.z - row;', 'vec3 p = live(position, uv, row, at); z += p.z - row;')
        .replace('vec3(position.xy, z)', 'vec3(p.xy, z)').replace('gl_Position = projectionMatrix', `if (uv.x > ${BLINK * 10 - 1}.0 && uv.x < ${BLINK * 10 + 9}.0) vC *= 0.3 + 0.9 * step(0.0, sin(uTime * 3.2 + uv.y)); gl_Position = projectionMatrix`);
      return mesh;
    };
    const FAR = { loop: 8192, front: 30 };
    for (const p of pieces) alive(kit.scenery(trim(bake(p.s.geometry())), { ...FAR, span: [p.from, p.to + 2] }));
    kit.scenery(signs.geometry(), { ...FAR, span, map: board });
    const gg = kit.own(new THREE.BufferGeometry()), F = THREE.Float32BufferAttribute;
    gg.setAttribute('position', new F(gP, 3)); gg.setAttribute('tint', new F(gT, 3)); gg.setAttribute('row', new F(gR, 1)); gg.setAttribute('uv', new F(gU, 2)); gg.setAttribute('glow', new F(new Float32Array(gR.length), 1)); gg.setIndex(gI);
    alive(kit.glows(gg, { ...FAR, span }));

    // --- The water: dark teal, brighter and bluer towards the horizon; one picture of ripples that drifts.
    const ripples = kit.paint(256, 256, ctx => {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 256, 256);
      const r = kit.rand(11), wave = (x, y, w, h, c) => { ctx.fillStyle = c; for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) { ctx.beginPath(); ctx.moveTo(x + dx - w, y + dy); ctx.quadraticCurveTo(x + dx, y + dy - h * 2, x + dx + w, y + dy); ctx.quadraticCurveTo(x + dx, y + dy - h * 0.5, x + dx - w, y + dy); ctx.fill(); } };
      ctx.globalCompositeOperation = 'lighter';                    // red: broad swells, green: thin crests
      for (let i = 0; i < 46; i++) wave(r() * 256, r() * 256, 26 + r() * 40, 6 + r() * 9, 'rgb(90,0,0)');
      for (let i = 0; i < 60; i++) wave(r() * 256, r() * 256, 8 + r() * 20, 2 + r() * 3, 'rgb(0,200,0)');
    }, true);
    ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping;
    const xs = [4, 11, 18, 28, 44, 70, 110, 190], W = [], WR = [], WI = [], LOOP = 192;
    for (let r = 0; r < LOOP; r += 12) for (const k of [-1, 1]) for (let i = 0; i < 7; i++) {
      const a = Math.min(k * xs[i], k * xs[i + 1]), b = Math.max(k * xs[i], k * xs[i + 1]), n = W.length / 3;
      W.push(a, 0, -r, b, 0, -r, a, 0, -r - 12, b, 0, -r - 12); WR.push(-r, -r, -r, -r); WI.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
    }
    const wg = kit.own(new THREE.BufferGeometry());
    wg.setAttribute('position', new F(W, 3)); wg.setAttribute('row', new F(WR, 1)); wg.setIndex(WI);
    const water = kit.scenery(wg, { loop: LOOP, front: 30, span, order: 3.5 });        // after what stands in front of it
    water.material = kit.mat(`attribute float row; uniform vec2 uSpan; uniform vec3 uHigh, uMid; varying vec2 vUv; varying mediump vec3 vDeep, vSwell, vCrest; ${LIVE}
      void main(){ float z = loopZ(row, ${LOOP}.0, 30.0), at = uAt - z;
        if (at < uSpan.x || at >= uSpan.y || z < -152.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
        z += position.z - row; at = uAt - z;
        float h = haze(z), far = smoothstep(-6.0, 90.0, length(vec2(position.x * 0.8, z)));
        vUv = vec2(position.x / 32.0 + uTime * 0.012, position.z / 16.0 + uTime * 0.05);
        vec3 deep = mix(vec3(0.02, 0.20, 0.30), vec3(0.05, 0.36, 0.48), far) * uAmb;
        float glint = 0.75 + 0.35 * sin(at * 0.13 + uTime * 0.9 + position.x * 0.21);
        vDeep = mix(deep, uFog, max(h, far * 0.35)); vSwell = mix(vec3(0.05, 0.30, 0.36), uFog * 0.7, far * 0.6) * (1.0 - h) * 0.9; vCrest = (uMid * 0.4 + vec3(0.32, 0.52, 0.58)) * glint * (1.0 - h) * 0.85;
        gl_Position = projectionMatrix * viewMatrix * vec4(bend(vec3(position.x, level(at), z)), 1.0); }`,
    'uniform sampler2D map; varying vec2 vUv; varying mediump vec3 vDeep, vSwell, vCrest; void main(){ mediump vec4 t = texture2D(map, vUv); gl_FragColor = vec4(vDeep + vSwell * t.r + vCrest * t.g, 1.0); }',
    { uniforms: { map: { value: ripples }, uSpan: { value: new THREE.Vector2(...span) }, uDeep } });

    for (const k in cache) cache[k].dispose();
    return {};
  }
  window.SH_RUNNER_DISTRICTS.harbour = { build };
})();
