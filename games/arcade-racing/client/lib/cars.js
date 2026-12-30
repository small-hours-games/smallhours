// Small Hours Racing: what the cars look like. They all drive the same: a choice of looks, not of luck.
// Each car is drawn from a few lines of numbers (DRAW), as one mesh with one shader and one texture shared
// by all. The same numbers give the side view for the phone: thumb().
(function () {
  'use strict';

  /** engine: which recording in sounds/engines.json (0-4). color: used when nobody chose another. */
  const LIST = [
    { id: 'comet', name: 'Comet', color: 0xfacc15, engine: 0 },
    { id: 'pickup', name: 'Hauler', color: 0x38bdf8, engine: 1 },
    { id: 'rally', name: 'Pebble', color: 0xfb7185, engine: 2 },
    { id: 'muscle', name: 'Thunder', color: 0x4ade80, engine: 3 },
    { id: 'racer', name: 'Arrow', color: 0xa78bfa, engine: 4 },
    { id: 'van', name: 'Bumble', color: 0xfb923c, engine: 1 },
  ];
  const find = id => LIST.find(c => c.id === id) || LIST[0];
  const at = id => LIST.indexOf(find(id));

  // Wheels: size in metres; rim colour and number of spokes. The wheels stand where 1-car.js has them.
  const FRONT = 1.22, REAR = -1.32;
  const WHEELS = {
    comet: { radius: 0.36, width: 0.32, rim: 0xe8eef8, spokes: 5 },
    pickup: { radius: 0.42, width: 0.32, rim: 0xf8fafc, spokes: 6 },
    rally: { radius: 0.35, width: 0.26, rim: 0xffffff, spokes: 8 },
    muscle: { radius: 0.38, width: 0.34, rim: 0xcbd5e1, spokes: 5 },
    racer: { radius: 0.38, width: 0.42, rim: 0xfacc15, spokes: 3 },
    van: { radius: 0.35, width: 0.26, rim: 0xfff3dc, spokes: 0 },
  };
  /** Of one car's wheels: { radius, width } in metres. */
  const size = id => WHEELS[find(id).id];

  // --- Paint: c colour, k how much it mirrors (0 rubber, 0.5 paint, 1 glass one can see through, 0.97 glass with a wall behind it), lamp 1 tail light, 2 headlight.
  const paint = (c, k = 0.5, lamp = 0) => ({ c, k, lamp });
  const DARK = paint(0x1c2740, 0.12), BLACK = paint(0x0e1526, 0), GLASS = paint(0x28508a, 1), PANE = paint(0x28508a, 0.97), CHROME = paint(0xc4cfde, 0.85);
  const TAIL = paint(0xe11d2e, 0.3, 1), HEAD = paint(0xfff6d8, 0.3, 2), WHITE = paint(0xf8fafc);

  // --- The texture: where each picture is, in pixels of 512 x 512. The corner at 0,0 stays empty.
  const LOGO = [8, 8, 368, 92], MARK = [384, 8, 120, 120], GRILLE = [8, 108, 176, 56], BOARD = [8, 172, 368, 64];
  // The logo with nothing behind it, so that the paint shows through: white for dark paint, navy for light.
  const WORD = [8, 378, 280, 64], WORD_NAVY = [8, 446, 280, 64], WORD_H = 64 / 280, LIGHT_LOGO = '/images/smallhours-logo-light.svg';
  const wordOn = p => (0.2126 * (p.c >> 16 & 255) + 0.7152 * (p.c >> 8 & 255) + 0.0722 * (p.c & 255) > 105 ? WORD_NAVY : WORD);
  const plateOf = i => [8 + (i % 3) * 166, 256 + Math.floor(i / 3) * 60, 156, 50];

  // --- Shapes -------------------------------------------------------------------------------------------
  /** A smooth line through [x, ...values], without overshooting: gives all values at x. */
  function smooth(keys) {
    const n = keys.length, m = keys[0].length, dir = [];
    for (let v = 1; v < m; v++) {
      const d = keys.slice(1).map((k, i) => (k[v] - keys[i][v]) / (k[0] - keys[i][0]));
      dir[v] = keys.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])));
    }
    return x => {
      let i = 0;
      while (i < n - 2 && x > keys[i + 1][0]) i++;
      const a = keys[i], b = keys[i + 1], w = b[0] - a[0], t = Math.min(1, Math.max(0, (x - a[0]) / w)), u = 1 - t, out = [];
      for (let v = 1; v < m; v++) out[v - 1] = a[v] * u * u * (1 + 2 * t) + b[v] * t * t * (3 - 2 * t) + w * (dir[v][i] * t * u * u - dir[v][i + 1] * t * t * u);
      return out;
    };
  }

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const middle = pts => [0, 1, 2].map(k => pts.reduce((s, p) => s + p[k], 0) / pts.length);

  /** The middle of a lamp: there it is brightest. */
  const core = p => { p.core = true; return p; };

  /** Collects a car's triangles. Nose towards +z, left is +x. few: the same car with far fewer corners, to be seen from afar. */
  function createShape(few = false) {
    const tris = [], parts = [];
    let part = null;
    const begin = (name, more) => { part = { name, id: parts.length, faces: [], ...more }; parts.push(part); };
    function tri(a, b, c, p, uv) {
      const n = cross(sub(b, a), sub(c, a)), area = Math.hypot(...n);
      if (p.none || (n[1] < -0.7 * area && Math.max(a[1], b[1], c[1]) < 0.6)) return;       // nobody sees a car from below
      if (area > 1e-7) tris.push({ v: [a, b, c], n, paint: p, uv, part: part.id, last: s.helmet ? 2 : p === GLASS ? 1 : 0 });
    }
    function quad(a, b, c, d, p, uv) {
      tri(a, b, c, p, uv && [uv[0], uv[1], uv[2]]); tri(a, c, d, p, uv && [uv[0], uv[2], uv[3]]);
      part.faces.push({ v: [a, b, c, d], paint: p });
    }
    /** The same, turned so that it faces away from `from`. */
    function away(from, pts, p) {
      const n = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])), v = dot(n, sub(middle(pts), from)) < 0 ? [...pts].reverse() : pts;
      if (v.length === 3) { tri(v[0], v[1], v[2], p); part.faces.push({ v, paint: p }); } else quad(v[0], v[1], v[2], v[3], p);
    }
    /** Rings of points (from the right sill... over the roof to the other side) at rising z, joined. */
    function skin(rings, paintOf, ends) {
      const n = rings[0].length, last = rings.length - 1;
      for (let j = 0; j < last; j++) for (let i = 0; i < n - 1; i++) quad(rings[j][i], rings[j][i + 1], rings[j + 1][i + 1], rings[j + 1][i], paintOf(Math.min(i, n - 2 - i), j));
      if (!ends) return;
      for (let i = 0; i < Math.floor(n / 2) - 1 + n % 2; i++) {
        const a = rings[last], b = rings[0], k = n - 1 - i;
        quad(a[i], a[i + 1], a[k - 1], a[k], ends[1]); quad(b[k], b[k - 1], b[i + 1], b[i], ends[0]);
      }
    }

    const s = {
      tris, parts,
      /**
       * The body. keys: [z, half width, height of the sides, height of the middle, height of the sill] from
       * the tail to the nose; r: how round the shoulders are; deck: how wide the middle is; wheel: radius (0: no wheel arches).
       */
      hull({ keys, r = 0.14, deck = 0.42, wheel, body, sill = DARK, ends, extra = [], rows = () => null }) {
        const line = smooth(keys), R = wheel + 0.065, stations = [...keys.map(k => [k[0], k[4]]), ...extra.map(z => [z, null])], arch = [];
        if (few) stations.length = keys.length;
        else if (wheel) for (const w of [REAR, FRONT]) {
          for (const a of [10, 50, 90, 130, 170]) arch.push([w + R * Math.cos(a * Math.PI / 180), wheel + R * Math.sin(a * Math.PI / 180)]);
          arch.push([w - R - 0.02, null], [w + R + 0.02, null]);
        }
        const inArch = z => wheel && !few && [REAR, FRONT].some(w => Math.abs(z - w) < R + 0.05);
        const all = [...stations.filter(([z], i) => !inArch(z) || i === 0 || i === keys.length - 1), ...arch].sort((a, b) => a[0] - b[0]);
        const rings = all.map(([z, low]) => {
          const [w, side, mid, bot] = line(z), y0 = low ?? bot, h = side - y0, e = Math.min(r, h * 0.42);
          const half = [[w - 0.05, y0], [w - 0.005, y0 + Math.min(0.09, h * 0.25)], [w, y0 + h * 0.5], [w - 0.02, side - e], [w - 0.02 - e * 0.3, side - e * 0.28], [w - 0.02 - e, side], [w * deck, mid]];
          if (few) half.splice(0, 7, half[0], half[2], half[5], half[6]);
          return [...half, ...half.map(([x, y]) => [-x, y]).reverse()].map(([x, y]) => [x, y, z]);
        });
        begin('hull', { rings, wheel });
        skin(rings, (i, j) => rows(few ? i * 2 : i, (all[j][0] + all[j + 1][0]) / 2) || (i === 0 ? sill : body), ends || [body, body]);
      },
      /** The part with the windows. keys: [z, half width below, half width of the roof, y below, y roof]; looks: per gap g glass or p paint for side, corner, corner, roof. */
      cabin(keys, looks, body, r = 0.12, crown = 0.03) {
        const rings = keys.map(([z, wb, wr, yb, yr]) => {
          const e = Math.min(r, (yr - yb) * 0.6), half = [[wb, yb], [wr, yr - e], [wr - e * 0.3, yr - e * 0.28], [wr - e, yr], [wr * 0.35, yr + Math.min(crown, (yr - yb) * 0.3)]];
          if (few) half.splice(0, 5, half[0], half[1], half[3]);
          return [...half, ...half.map(([x, y]) => [-x, y]).reverse()].map(([x, y]) => [x, y, z]);
        });
        begin('cabin', { rings });
        skin(rings, (i, j) => { const l = looks[j][few && i > 1 ? 3 : Math.min(i, 3)]; return l === 'g' ? GLASS : l === 'd' ? DARK : l === 'w' ? WHITE : body; });
      },
      /** A bar along z with bevelled edges, or a plain box with b = 0. Middle at x, y, z. tilt: nose down. */
      bar(x, y, z, w, h, d, p, { b = 0.04, end = b, tilt = 0, top = p } = {}) {
        if (few) { if (!b && p === BLACK) return; b = end = 0; }        // the dark box under the car is only seen up close
        const X = w / 2, Y = h / 2, Z = d / 2, si = Math.sin(tilt), co = Math.cos(tilt), put = (px, py, pz) => [x + px, y + py * co - pz * si, z + py * si + pz * co];
        const ring = (k, pz) => (b ? [[X - k, b - Y], [X - k, Y - b], [X - k - b, Y - k], [b + k - X, Y - k], [k - X, Y - b], [k - X, b - Y], [b + k - X, k - Y], [X - k - b, k - Y]] : [[X, -Y], [X, Y], [-X, Y], [-X, -Y]]).map(([a, c]) => put(a, c, pz));
        const rings = b && end ? [ring(end, -Z), ring(0, end - Z), ring(0, Z - end), ring(end, Z)] : [ring(0, -Z), ring(0, Z)], n = rings[0].length, mid = [x, y, z];
        begin('bar');
        for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { const k = (i + 1) % n; away(mid, [rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i]], b && i === 2 || !b && i === 1 ? top : p); }
        for (const g of [rings[0], rings[rings.length - 1]]) { if (b && p.lamp === 1 && g === rings[0]) { const tip = core(middle(g)); for (let i = 0; i < n; i++) away(mid, [g[i], g[(i + 1) % n], tip], p); } else if (b) { away(mid, [g[0], g[1], g[4], g[5]], p); away(mid, [g[1], g[2], g[3], g[4]], p); away(mid, [g[5], g[6], g[7], g[0]], p); } else away(mid, g, p); }
      },
      /** Closed rings of points, joined: a surfboard. */
      loft(rings, paintOf) {
        begin('loft');
        for (let j = 0; j < rings.length - 1; j++) { const n = rings[j].length, mid = middle([...rings[j], ...rings[j + 1]]); for (let i = 0; i < n; i++) { const k = (i + 1) % n; away(mid, [rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i]], paintOf(i, j)); } }
      },
      /** A round pipe through points in one plane; flat: the direction across that plane. */
      pipe(pts, r, p, flat, sides = 5) {
        if (few) sides = 3;
        begin('pipe');
        const rings = pts.map((q, i) => {
          const t = unit(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)])), u = cross(t, flat);
          return Array.from({ length: sides }, (_, k) => { const a = k / sides * 2 * Math.PI, c = Math.cos(a) * r, d = Math.sin(a) * r; return [0, 1, 2].map(m => q[m] + flat[m] * c + u[m] * d); });
        });
        for (let j = 0; j < rings.length - 1; j++) { const mid = middle([pts[j], pts[j + 1]]); for (let i = 0; i < sides; i++) { const k = (i + 1) % sides; away(mid, [rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i]], p); } }
      },
      /** A round thing standing out along an axis (0 x, 1 y, 2 z) by `deep` (a sign): a lamp, an exhaust. */
      round(x, y, z, r, axis, deep, p, face = p, sides = 10, ry = r, back = null) {
        begin('round');
        if (few) sides = face === TAIL ? 6 : 5;
        const a1 = (axis + 1) % 3, a2 = (axis + 2) % 3, centre = [x, y, z], y1 = a1 === 1 ? ry : r, y2 = a2 === 1 ? ry : r;
        const ring = (k, d) => Array.from({ length: sides }, (_, i) => { const a = (i + 0.5) / sides * 2 * Math.PI, q = [...centre]; q[a1] += Math.cos(a) * y1 * k; q[a2] += Math.sin(a) * y2 * k; q[axis] += d; return q; });
        const A = ring(1, 0), B = ring(1, deep * 0.75), C = ring(0.84, deep), mid = [...centre], tip = [...centre];
        mid[axis] -= deep; tip[axis] += deep; core(tip);
        for (let i = 0; i < sides; i++) { const k = (i + 1) % sides; if (few) { away(mid, [A[i], A[k], C[k], C[i]], p); away(mid, [C[i], C[k], tip], face); if (back) away(tip, [A[i], A[k], centre], back); continue; } away(mid, [A[i], A[k], B[k], B[i]], p); away(mid, [B[i], B[k], C[k], C[i]], p); away(mid, [C[i], C[k], tip], face); if (back) away(tip, [A[i], A[k], centre], back); }
      },
      /** A flat plate seen from the side: corners [z, y] of a convex shape, at x, `t` thick. */
      plate(x, corners, t, p) {
        begin('plate');
        const L = corners.map(([z, y]) => [x + t / 2, y, z]), Rr = corners.map(([z, y]) => [x - t / 2, y, z]), mid = middle([...L, ...Rr]), n = L.length;
        for (let i = 0; i < n; i++) { const k = (i + 1) % n; away(mid, [L[i], L[k], Rr[k], Rr[i]], p); }
        for (const g of [L, Rr]) for (let i = 1; i < n - 1; i += 2) away(mid, i + 2 < n ? [g[0], g[i], g[i + 1], g[i + 2]] : [g[0], g[i], g[i + 1]], p);
      },
      ball(x, y, z, rx, ry, rz, paintOf, nu = 8, nv = 4) {
        begin('ball');
        if (few) { nu = 5; nv = 3; }
        const q = (i, j) => { const a = i / nu * 2 * Math.PI, b = j / nv * Math.PI; return [x + Math.sin(a) * Math.sin(b) * rx, y + Math.cos(b) * ry, z + Math.cos(a) * Math.sin(b) * rz]; };
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const g = [q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1)], p = paintOf(i, j); if (j === 0) away([x, y, z], [g[0], g[2], g[3]], p); else if (j === nv - 1) away([x, y, z], [g[0], g[1], g[2]], p); else away([x, y, z], g, p); }
      },
      /**
       * Something painted on: a patch laid over what is there, seen from `side` ('back', 'front', 'left', 'right', 'top').
       * u, v: its middle (sideways x or z, and y; for the top x and z). what: a picture of the texture or a paint.
       */
      stick(side, u, v, w, h, what, { nx = 2, ny = 1, off = 0.008, reach = 9, turn = 0 } = {}) {
        // From afar: only the logo at the back, stripes, and windows.
        if (few) { if (what === BLACK || (Array.isArray(what) && !(what === LOGO && side === 'back'))) return; nx = 1; ny = Math.min(ny, 2); off *= 3; }
        // Which way it is seen from, which way is right in the picture, which way is up.
        const [axis, sign, ua, us, va] = { back: [2, -1, 0, -1, 1], front: [2, 1, 0, 1, 1], left: [0, 1, 2, -1, 1], right: [0, -1, 2, 1, 1], top: [1, 1, 0, -1, 2] }[side];
        const wide = Math.hypot(w, h) / 2 + 0.01, below = tris.filter(({ v: q, n }) => n[axis] * sign > 0
          && Math.max(q[0][ua], q[1][ua], q[2][ua]) > u - wide && Math.min(q[0][ua], q[1][ua], q[2][ua]) < u + wide
          && Math.max(q[0][va], q[1][va], q[2][va]) > v - wide && Math.min(q[0][va], q[1][va], q[2][va]) < v + wide);
        const hit = (a, b) => {
          let best = null, face = null;
          for (const t of below) {
            const [A, B, C] = t.v, d = (B[va] - C[va]) * (A[ua] - C[ua]) + (C[ua] - B[ua]) * (A[va] - C[va]);
            if (Math.abs(d) < 1e-9) continue;
            const l = ((B[va] - C[va]) * (a - C[ua]) + (C[ua] - B[ua]) * (b - C[va])) / d, m = ((C[va] - A[va]) * (a - C[ua]) + (A[ua] - C[ua]) * (b - C[va])) / d;
            if (l < -1e-6 || m < -1e-6 || l + m > 1 + 1e-6) continue;
            const depth = (l * A[axis] + m * B[axis] + (1 - l - m) * C[axis]) * sign;
            if (depth < reach && (best === null || depth > best)) { best = depth; face = t; }
          }
          if (!face) return null;
          const p = [0, 0, 0], n = unit(face.n);
          under = face.paint;
          p[ua] = a; p[va] = b; p[axis] = best * sign;
          for (let k = 0; k < 3; k++) p[k] += n[k] * off;
          p[axis] += sign * off * 0.5;
          return p;
        };
        const tile = Array.isArray(what) ? what : null, si = Math.sin(turn), co = Math.cos(turn), grid = [], uv = [];
        let under = null;
        for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
          const a = (i / nx - 0.5) * w, b = (j / ny - 0.5) * h;
          grid.push(hit(u + us * (a * co - b * si), v + a * si + b * co));
          uv.push(tile ? [(tile[0] + tile[2] * i / nx) / 512, 1 - (tile[1] + tile[3] * (1 - j / ny)) / 512] : [0, 1]);
        }
        // Where the car bulges between the corners, the whole patch moves out until nothing pokes through.
        let out = 0;
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (let m = 0; m < 25; m++) {
          const fx = (m % 5) / 4, fy = Math.floor(m / 5) / 4, k = j * (nx + 1) + i, [A, B, C, D] = [grid[k], grid[k + 1], grid[k + nx + 2], grid[k + nx + 1]];
          if (!A || !B || !C || !D) continue;
          const mix = c => (fx > fy ? A[c] * (1 - fx) + B[c] * (fx - fy) + C[c] * fy : A[c] * (1 - fy) + D[c] * (fy - fx) + C[c] * fx), q = hit(mix(ua), mix(va));
          if (q) out = Math.max(out, (q[axis] - mix(axis)) * sign);
        }
        for (const q of grid) if (q) q[axis] += out * sign;
        const p = tile ? under : what;          // where the picture is empty, the colour below shows
        begin('stick', { tile, side });
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
          const k = [j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i];
          if (k.every(c => grid[c])) quad(...k.map(c => grid[c]), p, k.map(c => uv[c]));
        }
      },
      both(fn) { fn(1); fn(-1); },
      /** A body made with Sculta (scripts/models/car-*.sculta), with its own normals and soft shadows. */
      mesh(m, body) {
        const K = window.SH_RACE_MODELS.KINDS, is = { body, dark: DARK, black: BLACK, chrome: CHROME, tail: TAIL, head: HEAD, glass: GLASS, white: WHITE }, own = new Map();
        const paintOf = c => is[K[c.kind]] || own.get(c.color.join()) || (own.set(c.color.join(), paint(c.color.reduce((n, v) => n * 256 + Math.round(v * 255), 0))), own.get(c.color.join()));
        begin('mesh');
        for (let i = 0; i < m.faces.length; i += 3) {
          const c = [0, 1, 2].map(k => m.corners[m.faces[i + k]]), p = paintOf(c[0]), from = tris.length;
          tri(c[0].p, c[1].p, c[2].p, p);
          if (tris.length > from) { tris[from].own = c.map(q => q.n); tris[from].light = c.map(q => q.light); }
        }
      },
      sides(...a) { s.stick('left', ...a); s.stick('right', ...a); },
      /** The logo along both sides, `w` long, painted straight on the body. */
      word(z, y, w, body, more) { s.sides(z, y, w, w * WORD_H, wordOn(body), { nx: 3, ny: 1, ...more }); },
      /** The logo on top, read from behind the car. */
      wordTop(z, w, body, more) { s.stick('top', 0, z, w, w * WORD_H, wordOn(body), { nx: 2, ny: 1, ...more }); },
    };
    return s;
  }

  // Two things that both shapes of a car have.
  function surfboard(s) {
    // The surfboard, nose up: that is what shows over the roof from behind.
    const board = smooth([[-1.75, 0.03, 2.02], [-1.6, 0.13, 1.99], [-1.0, 0.27, 1.97], [0, 0.32, 2.03], [0.7, 0.24, 2.14], [1.05, 0.02, 2.24]]);
    const slices = [-1.75, -1.6, -1.2, -0.6, 0.1, 0.65, 0.92, 1.05].map(z => { const [w, y] = board(z); return [[w * 0.7, y - 0.03], [w, y], [w * 0.7, y + 0.03], [-w * 0.7, y + 0.03], [-w, y], [-w * 0.7, y - 0.03]].map(([x, q]) => [x + 0.12, q, z]); });
    s.loft(slices, i => (i === 0 ? paint(0x38bdf8) : paint(0x7dd3fc)));
    s.plate(0.12, [[-1.66, 1.98], [-1.36, 1.97], [-1.6, 2.24], [-1.72, 2.26]], 0.03, paint(0xfb7185));
    s.stick('top', 0.12, -0.3, 0.09, 2.2, WHITE, { nx: 1, ny: 5 });
  }
  function helmet(s) {
    s.helmet = true;                       // somebody without a face: only there when the driver is not (tv-lib/drivers.js)
    s.ball(0, 0.95, -0.08, 0.2, 0.21, 0.23, (i, j) => (j === 1 && (i === 0 || i === 7) ? GLASS : j === 0 ? WHITE : paint(0xfacc15)), 8, 5);
    s.helmet = false;
  }

  // --- The six cars ---------------------------------------------------------------------------------------
  const DRAW = {
    /** Low and wide, a big wing, two round lights in a black panel, slats over the engine. Seen from behind it must look like car-comet.sculta: a rival changes from one to the other in the middle of the race. */
    comet(s, body, plate) {
      const wheel = WHEELS.comet.radius;
      s.hull({ wheel, body, r: 0.17, extra: [-0.45, 0.4], keys: [[-2.04, 0.84, 0.8, 0.8, 0.34], [-1.92, 0.91, 0.87, 0.86, 0.26], [-1.3, 0.95, 0.93, 0.84, 0.17], [-0.6, 0.9, 0.8, 0.78, 0.17], [0.55, 0.89, 0.72, 0.74, 0.17], [1.22, 0.93, 0.86, 0.64, 0.17], [1.75, 0.89, 0.66, 0.54, 0.18], [1.98, 0.76, 0.48, 0.46, 0.2], [2.05, 0.64, 0.4, 0.4, 0.24]] });
      s.bar(0, 0.37, -0.02, 1.2, 0.42, 3.1, BLACK, { b: 0 });
      s.cabin([[-1.62, 0.62, 0.52, 0.78, 0.86], [-0.78, 0.71, 0.55, 0.74, 1.13], [-0.62, 0.72, 0.56, 0.74, 1.16], [-0.12, 0.73, 0.55, 0.72, 1.15], [0.86, 0.66, 0.56, 0.62, 0.7]], ['pppp', 'pppp', 'gppp', 'gpgg'], body, 0.13);
      for (let i = 0; i < 4; i++) s.stick('top', 0, -0.95 - i * 0.15, 0.78, 0.055, BLACK, { nx: 1 });
      s.both(k => { s.bar(k * 0.93, 0.34, -0.3, 0.1, 0.2, 1.0, DARK, { b: 0.03 }); s.stick(k > 0 ? 'left' : 'right', -0.62, 0.6, 0.34, 0.2, BLACK, { nx: 2, ny: 2 }); });
      // The wing
      s.both(k => { s.plate(k * 0.5, [[-1.98, 0.8], [-1.6, 0.8], [-1.72, 1.2], [-2.02, 1.2]], 0.05, DARK); s.plate(k * 0.93, [[-2.16, 1.1], [-1.62, 1.12], [-1.62, 1.3], [-2.16, 1.4]], 0.05, body); });
      s.bar(0, 1.24, -1.88, 1.84, 0.1, 0.46, body, { b: 0.035, end: 0, tilt: 0.2 });
      s.bar(0, 0.625, -2.02, 1.68, 0.33, 0.08, BLACK, { b: 0.02 });
      s.bar(0, 0.768, -2.06, 0.86, 0.035, 0.05, TAIL, { b: 0 });
      s.bar(0, 0.31, -1.98, 1.48, 0.28, 0.24, DARK, { b: 0.03 });
      s.both(k => { s.round(k * 0.62, 0.63, -2.05, 0.134, 2, -0.08, CHROME, TAIL, 9); s.round(k * 0.47, 0.3, -2.05, 0.125, 2, -0.18, CHROME, BLACK, 7); });
      s.stick('back', 0, 0.64, 0.8, 0.2, LOGO, { nx: 1 });
      s.stick('back', 0, 0.36, 0.42, 0.135, plate, { nx: 1 });
      s.both(k => { s.bar(k * 0.62, 0.56, 1.8, 0.3, 0.13, 0.3, HEAD, { b: 0.03, tilt: -0.3 }); s.stick('top', k * 0.13, -0.38, 0.1, 0.5, WHITE, { nx: 1 }); s.stick('top', k * 0.13, 1.3, 0.1, 1.1, WHITE, { nx: 1, ny: 4 }); });
      s.stick('front', 0, 0.36, 0.9, 0.12, BLACK, { nx: 3 });
      s.word(0.24, 0.59, 1.05, body, { ny: 2 }); s.wordTop(-1.88, 1.5, body);
      return [[0.47, 0.3, -2.2], [-0.47, 0.3, -2.2]];
    },
    /** Tall and square with soft corners, an open bed, a roll bar with four lamps, a tailgate with the logo. */
    pickup(s, body, plate) {
      const wheel = WHEELS.pickup.radius;
      s.hull({ wheel, body, r: 0.07, deck: 0.82, extra: [-0.3], keys: [[-1.98, 0.88, 0.98, 0.7, 0.42], [-1.3, 0.93, 1.02, 0.7, 0.34], [-0.42, 0.9, 1.0, 0.7, 0.32], [-0.34, 0.9, 1.0, 0.98, 0.32], [0.7, 0.9, 1.02, 1.06, 0.32], [1.22, 0.93, 1.04, 1.06, 0.34], [1.8, 0.89, 0.98, 1.02, 0.36], [1.97, 0.84, 0.86, 0.9, 0.42]], rows: (i, z) => (i === 6 && z < -0.4 ? DARK : null) });
      s.bar(0, 0.45, 0, 1.2, 0.5, 3.6, BLACK, { b: 0 });
      s.bar(0, 0.82, -1.95, 1.62, 0.44, 0.12, body, { b: 0.04 });
      s.cabin([[-0.42, 0.8, 0.68, 0.96, 1.6], [-0.36, 0.82, 0.7, 0.96, 1.66], [0.16, 0.82, 0.71, 0.96, 1.68], [0.26, 0.82, 0.71, 0.96, 1.68], [0.5, 0.82, 0.7, 0.98, 1.62], [1.0, 0.78, 0.7, 1.0, 1.08]], ['pppp', 'gppp', 'pppp', 'gppp', 'gpgg'], body, 0.13, 0.02);
      s.bar(0, 1.32, -0.42, 1.2, 0.34, 0.06, GLASS, { b: 0 });
      // The roll bar
      s.pipe([[0.8, 0.95, -0.72], [0.78, 1.62, -0.66], [0.62, 1.8, -0.64], [-0.62, 1.8, -0.64], [-0.78, 1.62, -0.66], [-0.8, 0.95, -0.72]], 0.055, CHROME, [0, 0, 1], 5);
      s.both(k => { s.pipe([[k * 0.77, 1.58, -0.66], [k * 0.8, 1.0, -1.45]], 0.045, CHROME, [1, 0, 0]); for (const x of [0.2, 0.52]) s.round(k * x, 1.92, -0.66, 0.115, 2, 0.12, DARK, HEAD, 7, 0.115, DARK); });
      s.both(k => { s.bar(k * 0.93, 0.36, -0.05, 0.14, 0.09, 1.36, DARK, { b: 0.03 }); s.bar(k * 0.83, 0.84, -1.98, 0.17, 0.4, 0.13, TAIL, { b: 0.04 }); s.round(k * 0.66, 0.8, 1.9, 0.16, 2, 0.1, CHROME, HEAD, 8); });
      s.bar(0, 0.48, -2.02, 1.78, 0.24, 0.2, CHROME, { b: 0.035 }); s.bar(0, 0.46, 1.98, 1.8, 0.24, 0.2, CHROME, { b: 0.06 });
      s.stick('back', 0, 0.815, 1.3, 0.325, LOGO, { nx: 1 });
      s.stick('back', 0, 0.48, 0.52, 0.166, plate, { nx: 1 });
      s.stick('front', 0, 0.78, 0.94, 0.26, GRILLE, { nx: 2 });
      s.word(0.2, 0.68, 1.1, body); s.wordTop(0.05, 1.1, body);
      return [[0.6, 0.3, -2.02], [-0.6, 0.3, -2.02]].map(e => { s.round(e[0], e[1], -1.92, 0.07, 2, -0.12, CHROME, BLACK, 7); return e; });
    },
    /** Small and round, two round tail lights, four lamps on the roof, mud flaps. */
    rally(s, body, plate) {
      const wheel = WHEELS.rally.radius;
      s.hull({ wheel, body, r: 0.24, extra: [0.1], keys: [[-2.0, 0.66, 0.84, 0.9, 0.36], [-1.88, 0.83, 0.96, 1.0, 0.28], [-1.32, 0.94, 1.02, 1.02, 0.22], [-0.4, 0.87, 0.94, 0.98, 0.22], [0.6, 0.87, 0.92, 0.98, 0.22], [1.22, 0.94, 0.94, 0.95, 0.22], [1.72, 0.84, 0.8, 0.84, 0.24], [1.94, 0.68, 0.64, 0.68, 0.3], [2.02, 0.5, 0.52, 0.54, 0.36]] });
      s.bar(0, 0.42, 0, 1.24, 0.5, 3.4, BLACK, { b: 0 });
      s.cabin([[-1.86, 0.7, 0.6, 0.9, 1.0], [-1.6, 0.78, 0.64, 0.92, 1.4], [-1.25, 0.8, 0.67, 0.92, 1.58], [-1.05, 0.8, 0.68, 0.92, 1.62], [-0.36, 0.8, 0.69, 0.92, 1.66], [-0.26, 0.8, 0.69, 0.92, 1.66], [0.22, 0.78, 0.66, 0.92, 1.58], [0.95, 0.7, 0.6, 0.86, 0.98]], ['ppgg', 'ppgg', 'pppw', 'gppw', 'pppw', 'gppw', 'gpgg'], body, 0.2, 0.05);
      s.bar(0, 1.68, -1.42, 1.24, 0.06, 0.36, body, { b: 0.02, end: 0, tilt: 0.1 });
      s.bar(0, 1.73, 0.1, 1.1, 0.06, 0.08, DARK, { b: 0 });
      for (const x of [-0.42, -0.14, 0.14, 0.42]) s.round(x, 1.82, 0.03, 0.13, 2, 0.13, WHITE, HEAD, 7, 0.13, WHITE);
      s.both(k => {
        s.round(k * 0.59, 0.72, -1.93, 0.16, 2, -0.1, WHITE, TAIL, 10); s.round(k * 0.6, 0.66, 1.82, 0.17, 2, 0.14, WHITE, HEAD, 9);
        s.bar(k * 0.84, 0.28, -1.76, 0.26, 0.34, 0.03, WHITE, { b: 0 });
        s.round(k * 0.86, 1.02, 0.55, 0.09, 2, 0.1, body, body, 6, 0.09, CHROME);
      });
      s.pipe([[0.76, 0.42, -1.86], [0.5, 0.36, -2.03], [-0.5, 0.36, -2.03], [-0.76, 0.42, -1.86]], 0.07, WHITE, [0, 1, 0], 6);
      s.pipe([[0.74, 0.38, 1.82], [0.45, 0.34, 2.03], [-0.45, 0.34, 2.03], [-0.74, 0.38, 1.82]], 0.07, WHITE, [0, 1, 0], 6);
      s.stick('back', 0, 0.56, 0.5, 0.16, plate, { nx: 1 });
      s.stick('back', 0, 0.83, 0.8, 0.2, LOGO, { nx: 4, ny: 2, off: 0.014 });
      s.stick('top', 0, 1.35, 0.42, 0.42, MARK, { ny: 2 });
      s.word(-0.05, 0.6, 1.3, body); s.wordTop(-0.7, 1.1, body);
      return [[0.3, 0.24, -2.02], [-0.3, 0.24, -2.02]].map(e => { s.round(e[0], e[1], -1.9, 0.07, 2, -0.14, CHROME, BLACK, 7); return e; });
    },
    /** Long bonnet with a scoop, wide hips, two white stripes over everything, three lights on each side. */
    muscle(s, body, plate) {
      const wheel = WHEELS.muscle.radius;
      s.hull({ wheel, body, r: 0.13, extra: [-0.4], keys: [[-2.05, 0.87, 0.94, 0.95, 0.36], [-1.95, 0.92, 0.98, 0.99, 0.28], [-1.32, 0.98, 1.0, 0.96, 0.2], [-0.5, 0.9, 0.88, 0.9, 0.2], [0.45, 0.89, 0.86, 0.9, 0.2], [1.22, 0.95, 0.94, 0.9, 0.2], [1.8, 0.91, 0.86, 0.85, 0.24], [2.0, 0.87, 0.78, 0.78, 0.3], [2.05, 0.82, 0.72, 0.72, 0.36]] });
      s.bar(0, 0.44, 0, 1.2, 0.54, 3.5, BLACK, { b: 0 });
      s.cabin([[-1.72, 0.72, 0.6, 0.92, 0.99], [-0.92, 0.78, 0.6, 0.88, 1.32], [-0.72, 0.79, 0.62, 0.88, 1.37], [-0.1, 0.79, 0.62, 0.86, 1.37], [0.62, 0.74, 0.62, 0.82, 0.92]], ['ppgg', 'pppp', 'gppp', 'gpgg'], body, 0.12);
      s.bar(0, 1.03, -1.93, 1.72, 0.09, 0.32, body, { b: 0.03, tilt: -0.25 });
      s.bar(0, 0.97, 1.05, 0.52, 0.18, 0.7, body, { b: 0.05, tilt: 0.03 }); s.stick('front', 0, 0.99, 0.4, 0.08, BLACK, { nx: 1 });
      s.bar(0, 0.73, -2.03, 1.72, 0.27, 0.07, BLACK, { b: 0.02, end: 0 });
      s.stick('front', 0, 0.62, 1.4, 0.24, GRILLE, { nx: 2, off: 0.002 });
      s.both(k => { for (const x of [0.575, 0.685, 0.795]) s.bar(k * x, 0.73, -2.06, 0.095, 0.2, 0.09, TAIL, { b: 0.02, end: 0 }); s.round(k * 0.62, 0.62, 2.045, 0.12, 2, 0.08, CHROME, HEAD, 8); s.round(k * 0.36, 0.62, 2.045, 0.09, 2, 0.08, CHROME, HEAD, 7); });
      s.bar(0, 0.42, -2.03, 1.76, 0.17, 0.16, CHROME, { b: 0.05 }); s.bar(0, 0.4, 2.0, 1.72, 0.15, 0.16, CHROME, { b: 0.05 });
      s.both(k => { s.stick('top', k * 0.2, 1.36, 0.2, 1.24, WHITE, { nx: 1, ny: 5 }); s.stick('top', k * 0.2, -0.41, 0.2, 0.62, WHITE, { nx: 1, ny: 2 }); s.stick('top', k * 0.2, -1.92, 0.2, 0.26, WHITE, { nx: 1 }); s.pipe([[k * 0.93, 0.2, 0.6], [k * 0.95, 0.2, -0.72]], 0.06, CHROME, [0, 1, 0]); });
      s.stick('back', 0, 0.73, 1, 0.25, LOGO, { nx: 1 }); s.stick('back', 0, 0.55, 0.44, 0.14, plate, { nx: 1 });
      s.word(0.1, 0.56, 1.3, body);
      return [[0.62, 0.27, -2.12], [-0.62, 0.27, -2.12]].map(e => { s.round(e[0], e[1], -1.95, 0.085, 2, -0.17, CHROME, BLACK, 8); return e; });
    },
    /** One seat, wheels out in the open, a fin behind the helmet and a tall wing. */
    racer(s, body, plate) {
      s.hull({ wheel: 0, body, r: 0.16, keys: [[-1.95, 0.24, 0.6, 0.64, 0.3], [-1.5, 0.36, 0.72, 0.82, 0.2], [-0.8, 0.56, 0.74, 0.98, 0.16], [-0.35, 0.6, 0.72, 0.84, 0.15], [0.1, 0.56, 0.68, 0.72, 0.15], [0.7, 0.36, 0.62, 0.7, 0.17], [1.4, 0.22, 0.48, 0.54, 0.22], [1.95, 0.13, 0.34, 0.36, 0.24]] });
      s.bar(0, 0.16, -0.1, 1.42, 0.08, 2.0, DARK, { b: 0.03 });
      // Cockpit, driver and the fin
      s.ball(0, 0.76, 0.05, 0.3, 0.12, 0.55, () => BLACK, 8, 4);
      helmet(s);
      s.pipe([[0.32, 0.8, -0.3], [0.3, 1.0, 0.1], [0, 1.04, 0.42], [-0.3, 1.0, 0.1], [-0.32, 0.8, -0.3]], 0.035, DARK, [0, 1, 0], 4);
      s.plate(0, [[-1.86, 0.62], [-0.35, 0.8], [-0.45, 1.16], [-0.8, 1.26], [-1.7, 1.06]], 0.06, body);
      s.bar(0, 1.05, -0.48, 0.28, 0.26, 0.34, body, { b: 0.07 }); s.stick('front', 0, 1.06, 0.18, 0.14, BLACK, { nx: 1, reach: -0.2 });
      // Wings with end plates
      s.bar(0, 1.12, -1.84, 1.56, 0.06, 0.4, body, { b: 0.02, end: 0, tilt: 0.2 }); s.bar(0, 0.93, -1.96, 1.56, 0.25, 0.05, DARK, { b: 0 });
      s.both(k => { s.plate(k * 0.8, [[-2.08, 0.62], [-1.62, 0.62], [-1.58, 1.16], [-1.7, 1.24], [-2.08, 1.26]], 0.05, paint(0xfacc15)); s.plate(k * 0.84, [[1.7, 0.12], [2.08, 0.12], [2.05, 0.28], [1.68, 0.38]], 0.05, paint(0xfacc15)); });
      s.bar(0, 0.2, 1.92, 1.66, 0.05, 0.32, body, { b: 0.02, end: 0, tilt: -0.1 });
      for (const z of [FRONT, REAR]) s.both(k => { s.pipe([[k * 0.16, 0.46, z + 0.1], [k * 0.7, 0.4, z]], 0.03, DARK, [0, 0, 1], 4); s.pipe([[k * 0.16, 0.28, z - 0.14], [k * 0.7, 0.33, z]], 0.03, DARK, [0, 0, 1], 4); });
      s.bar(0, 0.3, -1.95, 0.92, 0.2, 0.22, DARK, { b: 0.02 });
      s.bar(0, 0.71, -1.98, 0.34, 0.12, 0.12, TAIL, { b: 0.03 }); s.both(k => { s.bar(k * 0.8, 0.92, -2.1, 0.07, 0.5, 0.05, TAIL, { b: 0 }); s.round(k * 0.24, 0.46, 1.3, 0.07, 2, 0.12, DARK, HEAD, 7); s.stick('top', k * 0.12, 1.05, 0.09, 0.8, WHITE, { nx: 1, ny: 2 }); });
      s.stick('back', 0, 0.3, 0.46, 0.15, plate, { nx: 1 }); s.stick('back', 0, 0.93, 0.94, 0.235, LOGO, { nx: 1 });
      s.word(-1.02, 0.92, 1.0, body, { nx: 1 }); s.wordTop(-1.84, 1.4, body);
      return [[0.17, 0.5, -2.1], [-0.17, 0.5, -2.1]].map(e => { s.round(e[0], e[1], -1.88, 0.09, 2, -0.2, CHROME, BLACK, 8); return e; });
    },
    /** Tall and round in two colours, a surfboard on the roof, a big rear window, small round lights. */
    van(s, body, plate) {
      const wheel = WHEELS.van.radius, CREAM = paint(0xfff1d6), INSIDE = { ...body, none: true };       // the top of the lower half: the cabin stands on it
      s.hull({ wheel, body, r: 0.1, extra: [0], keys: [[-2.02, 0.76, 0.94, 0.94, 0.32], [-1.94, 0.87, 0.96, 0.96, 0.26], [-1.32, 0.91, 0.97, 0.97, 0.22], [1.22, 0.91, 0.97, 0.97, 0.22], [1.7, 0.86, 0.97, 0.97, 0.22], [1.94, 0.72, 0.95, 0.95, 0.26], [2.04, 0.54, 0.92, 0.92, 0.32]], rows: (i, z) => (i > 4 && z > -1.9 && z < 1.7 ? INSIDE : null) });
      s.bar(0, 0.42, 0, 1.24, 0.54, 3.5, BLACK, { b: 0 });
      const p = 'pppp', g = 'gppp';
      s.cabin([[-2.0, 0.78, 0.66, 0.92, 1.5], [-1.9, 0.86, 0.72, 0.92, 1.68], [-1.66, 0.87, 0.75, 0.92, 1.76], [-0.92, 0.88, 0.76, 0.92, 1.79], [-0.78, 0.88, 0.76, 0.92, 1.79], [-0.02, 0.88, 0.76, 0.92, 1.79], [0.12, 0.88, 0.76, 0.92, 1.79], [0.84, 0.88, 0.75, 0.92, 1.76], [0.94, 0.87, 0.74, 0.92, 1.74], [1.3, 0.84, 0.71, 0.92, 1.62], [1.84, 0.74, 0.66, 0.92, 1.0]], [p, p, g, p, g, p, g, p, g, 'gpgg'], CREAM, 0.2, 0.05);
      s.plate(0, [[-1.99, 0.94], [-1.9, 0.94], [-1.9, 1.6], [-1.99, 1.48]], 1.34, CREAM);
      s.stick('back', 0, 1.25, 1.02, 0.4, PANE, { nx: 1 });
      s.pipe([[0.8, 0.95, -1.9], [0.62, 0.95, -2.04], [-0.62, 0.95, -2.04], [-0.8, 0.95, -1.9]], 0.035, CHROME, [0, 1, 0], 4);
      s.both(k => { s.round(k * 0.62, 0.72, -1.96, 0.13, 2, -0.1, DARK, TAIL, 10, 0.17); s.round(k * 0.5, 0.66, 1.94, 0.18, 2, 0.13, CHROME, HEAD, 9); s.pipe([[k * 0.52, 1.8, -1.2], [k * 0.52, 1.92, -1.18], [k * 0.52, 1.92, 0.42], [k * 0.52, 1.8, 0.44]], 0.03, CHROME, [1, 0, 0], 4); });
      s.bar(0, 0.36, -2.0, 1.72, 0.17, 0.18, CREAM, { b: 0.05 }); s.bar(0, 0.36, 2.0, 1.6, 0.17, 0.2, CREAM, { b: 0.05 });
      surfboard(s);
      s.stick('back', 0, 0.76, 0.88, 0.22, LOGO, { nx: 1 });
      s.stick('back', 0, 0.54, 0.46, 0.145, plate, { nx: 1 });
      s.stick('front', 0, 0.74, 0.34, 0.34, MARK); s.word(-0.05, 0.62, 1.3, body);
      return [[0.45, 0.24, -2.12], [-0.45, 0.24, -2.12]].map(e => { s.round(e[0], e[1], -1.96, 0.065, 2, -0.15, CHROME, BLACK, 7); return e; });
    },
  };

  // What the code lays on a body made with Sculta: the stripes, the logo and the number plate. Gives the exhausts.
  // A plate needs something flat behind all four corners: the slanted underside of a bumper is left out (tri), and then there is no plate.
  const DRESS = {
    comet(s, body, plate) {
      s.both(k => {
        s.stick('top', k * 0.13, -0.38, 0.11, 0.62, WHITE, { nx: 1, ny: 3 }); s.stick('top', k * 0.13, 1.35, 0.11, 1.1, WHITE, { nx: 1, ny: 6 });
      });
      s.stick('back', 0, 0.64, 0.8, 0.2, LOGO, { nx: 1 });
      s.stick('back', 0, 0.36, 0.42, 0.135, plate, { nx: 1 });
      s.word(0.2, 0.5, 1.0, body, { ny: 2 }); s.wordTop(-1.87, 1.5, body);
      return [[0.47, 0.3, -2.2], [-0.47, 0.3, -2.2]];
    },
    pickup(s, body, plate) {
      s.stick('back', 0, 0.8, 1.24, 0.31, LOGO, { nx: 1 }); s.stick('back', 0, 0.48, 0.47, 0.15, plate, { nx: 1 });
      s.stick('front', 0, 0.76, 0.94, 0.26, GRILLE, { nx: 2 });
      s.word(0.2, 0.68, 1.1, body, { ny: 2 }); s.wordTop(0.05, 1.1, body);
      return [[0.6, 0.3, -2.07], [-0.6, 0.3, -2.07]];
    },
    rally(s, body, plate) {
      s.stick('back', 0, 0.57, 0.5, 0.16, plate, { nx: 1 }); s.stick('back', 0, 0.82, 0.76, 0.19, LOGO, { nx: 4, ny: 2, off: 0.014 });
      s.stick('top', 0, 1.35, 0.42, 0.42, MARK, { ny: 2 });
      s.word(-0.05, 0.6, 1.3, body, { ny: 2 }); s.stick('top', 0, -0.62, 1.1, 1.1 * WORD_H, WORD_NAVY, { nx: 2 });
      return [[0.3, 0.24, -2.06], [-0.3, 0.24, -2.06]];
    },
    muscle(s, body, plate) {
      s.both(k => { for (const [z, l, ny] of [[1.72, 0.6, 3], [-0.5, 0.62, 3], [-1.92, 0.34, 1]]) s.stick('top', k * 0.2, z, 0.2, l, WHITE, { nx: 1, ny }); s.stick('top', k * 0.42, 1.04, 0.1, 0.76, WHITE, { nx: 1, ny: 3 }); });
      s.stick('front', 0, 0.62, 1.2, 0.24, GRILLE, { nx: 2, off: 0.002 });
      s.stick('back', 0, 0.73, 0.96, 0.24, LOGO, { nx: 1 }); s.stick('back', 0, 0.55, 0.44, 0.14, plate, { nx: 1 });
      s.word(0.1, 0.56, 1.3, body, { ny: 2 });
      return [[0.62, 0.27, -2.14], [-0.62, 0.27, -2.14]];
    },
    racer(s, body, plate) {
      helmet(s);
      s.both(k => s.stick('top', k * 0.1, 1.0, 0.07, 0.7, WHITE, { nx: 1, ny: 4 }));
      s.stick('back', 0, 0.3, 0.46, 0.15, plate, { nx: 1 }); s.stick('back', 0, 0.9, 0.9, 0.225, LOGO, { nx: 1 });
      s.word(-1.1, 0.96, 0.95, body, { nx: 1 }); s.wordTop(-1.84, 1.3, body);
      return [[0.17, 0.5, -2.1], [-0.17, 0.5, -2.1]];
    },
    van(s, body, plate) {
      surfboard(s);
      s.stick('back', 0, 0.74, 0.88, 0.22, LOGO, { nx: 1 }); s.stick('back', 0, 0.54, 0.46, 0.145, plate, { nx: 1 });
      s.stick('front', 0, 0.72, 0.34, 0.34, MARK, { ny: 2 }); s.word(-0.05, 0.62, 1.3, body, { ny: 2 });
      return [[0.45, 0.235, -2.12], [-0.45, 0.235, -2.12]];
    },
  };
  /** The car close by: made with Sculta. null: there is none, or it did not load. */
  function fine(id, color) {
    const spec = find(id), m = DRESS[spec.id] && window.SH_RACE_MODELS?.get('car-' + spec.id);
    if (!m) return null;
    const s = createShape(), body = paint(color ?? spec.color);
    s.mesh(m, body);
    return { tris: s.tris, exhausts: DRESS[spec.id](s, body, plateOf(at(spec.id))) };
  }

  /** One car as plain numbers, without THREE: { tris, parts, exhausts }. few: the simple one for afar. */
  function draw(id, color, few) {
    const spec = find(id), s = createShape(few);
    const exhausts = DRAW[spec.id](s, paint(color ?? spec.color), plateOf(at(spec.id)));
    return { tris: s.tris, parts: s.parts, exhausts };
  }

  /** Triangles to corners with a soft normal (sharp edges stay sharp), equal corners shared. */
  function corners(tris) {
    // Numbers as keys, not texts: a TV has to do this six times before the race.
    const near = new Map(), key = (v, part) => (((part * 16384 + Math.round(v[0] * 2e3) + 8192) * 16384) + Math.round(v[1] * 2e3) + 8192) * 16384 + Math.round(v[2] * 2e3) + 8192;
    const lamps = new Map();
    for (const t of tris) {
      t.u = unit(t.n);
      t.at = t.v.map(v => { const k = key(v, t.part); let g = near.get(k); if (!g) near.set(k, g = { tris: [], made: [] }); g.tris.push(t); return g; });
      if (t.paint.lamp === 1) { if (!lamps.has(t.part)) lamps.set(t.part, []); lamps.get(t.part).push(...t.v); }
    }
    // The light of a tail lamp starts at the nearest point of the box around it.
    const boxes = [...lamps.values()].map(pts => [0, 1, 2].map(k => pts.reduce((m, p) => [Math.min(m[0], p[k]), Math.max(m[1], p[k])], [9, -9])));
    const halo = v => {
      let most = 0;
      for (const b of boxes) most = Math.max(most, 1 - Math.hypot(...b.map(([lo, hi], k) => Math.max(lo - v[k], 0, v[k] - hi))) / 0.36);
      return most;
    };
    const out = { position: [], normal: [], paint: [], light: [], uv: [], kind: [], index: [] };
    let count = 0;
    for (const t of tris) for (let i = 0; i < 3; i++) {
      const v = t.v[i], p = t.paint, uv = t.uv ? t.uv[i] : [0, 1], n = [0, 0, 0];
      for (const o of t.at[i].tris) if (!t.own && dot(o.u, t.u) > 0.62) { n[0] += o.n[0]; n[1] += o.n[1]; n[2] += o.n[2]; }
      const u = t.own ? t.own[i] : unit(n), light = t.light ? t.light[i] : 1;
      let same = t.at[i].made.find(m => m.p === p && m.light === light && m.uv[0] === uv[0] && m.uv[1] === uv[1] && dot(m.u, u) > 0.999);
      if (!same) {
        t.at[i].made.push(same = { p, uv, u, light, index: count++ });
        out.position.push(...v); out.normal.push(...u); out.uv.push(...uv); out.paint.push(p.c); out.light.push(light); out.kind.push(p.k, p.lamp === 1 && v.core ? 1.4 : p.lamp, p.lamp || v[2] > -1.3 ? 0 : halo(v));
      }
      out.index.push(same.index);
    }
    return out;
  }

  // --- Shaders ----------------------------------------------------------------------------------------------
  // The light comes from the map: its hemisphere light, and the colour of its fog for what the paint mirrors.
  const LIGHT = `
    struct HemisphereLight { vec3 direction; vec3 skyColor; vec3 groundColor; };
    #if NUM_HEMI_LIGHTS > 0
    uniform HemisphereLight hemisphereLights[NUM_HEMI_LIGHTS];
    #define SKY (hemisphereLights[0].skyColor * 0.318)
    #define GROUND (hemisphereLights[0].groundColor * 0.318)
    #else
    #define SKY vec3(0.85)
    #define GROUND vec3(0.4)
    #endif
    const vec3 SUN = vec3(0.621, 0.702, 0.351);
    vec3 lightOn(vec3 n) {
      float d = dot(n, SUN);
      return mix(GROUND * 0.85 + SKY * 0.12, SKY, clamp(n.y * 0.5 + 0.62, 0.0, 1.0)) * (0.8 + 0.72 * smoothstep(-0.2, 0.75, d) * vec3(1.06, 1.0, 0.9));
    }`;
  const CAR_VERT = `
    attribute vec3 tint; attribute vec3 kind;
    varying vec3 vTint; varying vec3 vKind; varying vec3 vN; varying vec3 vV; varying vec2 vPic;
    #include <fog_pars_vertex>
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vTint = tint * (0.55 + 0.45 * smoothstep(0.12, 0.62, position.y));   // darker near the road
      vKind = kind; vPic = uv;
      vN = mat3(modelMatrix) * normal;
      vV = normalize(cameraPosition - wp.xyz);
      vec4 mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`;
  const CAR_FRAG = `
    precision mediump float;
    uniform sampler2D uPic; uniform float uBrake; uniform float uOpen;
    varying vec3 vTint; varying vec3 vKind; varying vec3 vN; varying vec3 vV; varying vec2 vPic;
    #include <fog_pars_fragment>
    ${LIGHT}
    void main() {
      vec3 n = normalize(vN), v = normalize(vV), sky = SKY;
      vec4 pic = texture2D(uPic, vPic);
      vec3 base = vTint * (1.0 - pic.a) + pic.rgb;
      float day = clamp(dot(sky, vec3(0.4)), 0.0, 1.0), facing = max(dot(n, v), 0.0), edge = 1.0 - facing;
      // What it mirrors: dark road, a bright line at the horizon, sky above with a few soft clouds. It slides
      // over the car as the car turns.
      vec3 r = reflect(-v, n);
      float wave = r.x * r.z;
      float up = smoothstep(-0.05, 0.05, r.y + 0.09 * wave);
      vec3 far = mix(fogColor, sky, 0.35) + 0.12 * day;
      vec3 seen = mix(GROUND * 0.35, mix(far * 1.25, sky * vec3(0.62, 0.82, 1.08), smoothstep(0.0, 0.7, r.y)), up);
      seen += day * 0.3 * smoothstep(0.35, 0.6, abs(fract(r.x * 1.3 + r.z * 0.9 + r.y * 0.6) - 0.5) * 2.0 - 0.25) * up;
      seen *= mix(vec3(1.0), vec3(0.5, 0.78, 1.1), step(0.95, vKind.x));                 // blue glass
      float s = max(dot(r, SUN), 0.0); s *= s; s *= s; s *= s; s *= s;
      float k = vKind.x, bend = edge * edge * edge;
      float much = k * (0.08 + 0.3 * k * k + (0.5 - 0.1 * k) * bend) * (1.0 - 0.6 * pic.a);
      vec3 c = base * lightOn(n) * (1.0 - much) + seen * much + sky * (s * s * k * 0.8);
      c += mix(far, base, 0.5) * bend * edge * 0.4 * smoothstep(-0.3, 0.5, n.y);                       // rim light
      c += vec3(1.0, 0.05, 0.04) * vKind.z * vKind.z * (uBrake * 0.12 + 0.1 * (1.0 - day)) * (1.0 - 0.8 * pic.a);
      float tail = step(0.5, vKind.y) * step(vKind.y, 1.5), head = step(1.5, vKind.y);
      // Braking: pure bright red, so that it also shows on an orange car, and nearly white in the middle of the lamp.
      vec3 hot = vec3(1.0, 0.03, 0.03) * (0.3 + 0.2 * (1.0 - day)) + uBrake * vec3(0.8, -0.01, -0.015);
      hot += uBrake * vec3(0.3, 0.75, 0.55) * smoothstep(1.24, 1.4, vKind.y);
      c = mix(c, hot + seen * 0.04 * (1.0 - uBrake), tail);
      c = mix(c, base * (0.95 + 0.3 * facing), head);
      gl_FragColor = vec4(c, 1.0 - uOpen * step(0.985, vKind.x) * (0.66 - 0.5 * much));      // somebody sits behind the glass
      #include <fog_fragment>
      #include <colorspace_fragment>
    }`;
  const WHEEL_VERT = `
    attribute vec4 rim; attribute float spokes;
    varying vec3 vP; varying vec3 vN; varying vec4 vRim; varying float vSpokes; varying float vFlat;
    #include <fog_pars_vertex>
    void main() {
      mat4 m = modelMatrix * instanceMatrix;
      vP = position; vRim = rim; vSpokes = spokes; vFlat = abs(normal.x);
      vN = mat3(m) * normal;
      vec4 mvPosition = viewMatrix * m * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`;
  const WHEEL_FRAG = `
    precision mediump float;
    varying vec3 vP; varying vec3 vN; varying vec4 vRim; varying float vSpokes; varying float vFlat;
    #include <fog_pars_fragment>
    ${LIGHT}
    void main() {
      vec3 light = lightOn(normalize(vN));
      float r = length(vP.yz), a = atan(vP.y, vP.z), side = step(0.9, vFlat), blur = vRim.a;
      // The tread: blocks that run past, until they are only a blur.
      float block = smoothstep(-0.2, 0.2, sin(a * 11.0 + step(0.0, vP.x) * 3.14)) * smoothstep(0.03, 0.06, abs(vP.x)) ;
      vec3 rubber = vec3(0.012, 0.016, 0.03) + vec3(0.03, 0.035, 0.05) * mix(block, 0.5, blur * 0.75);
      rubber = mix(rubber, vec3(0.05, 0.055, 0.075), side * smoothstep(0.8, 0.84, r) * smoothstep(0.93, 0.89, r));
      // The rim: an edge, spokes over a dark brake disc, a hub. No spokes: one shining cap.
      float spoke = mix(smoothstep(0.1, 0.32, cos(a * vSpokes) + 0.35 - r * 0.45), 0.45, blur);
      spoke = mix(1.0, spoke, step(0.5, vSpokes));
      float metal = max(max(smoothstep(0.62, 0.65, r), smoothstep(0.24, 0.21, r)), spoke);
      vec3 inside = mix(vec3(0.05, 0.06, 0.09), vRim.rgb * (0.72 + 0.4 * r), metal);
      inside *= 1.0 - 0.45 * smoothstep(0.03, 0.0, abs(r - 0.6)) * 1.0;
      inside = mix(inside, vec3(0.98, 0.63, 0.02), smoothstep(0.11, 0.09, r));
      vec3 c = mix(rubber, inside, side * smoothstep(0.76, 0.74, r)) * light;
      gl_FragColor = vec4(c, 1.0);
      #include <fog_fragment>
      #include <colorspace_fragment>
    }`;

  const shader = (THREE, vertexShader, fragmentShader) => new THREE.ShaderMaterial({
    vertexShader, fragmentShader, fog: true, lights: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, THREE.UniformsLib.lights]),
  });

  /** The logo, the mark, the number plates and the grille, for all cars. */
  function paintPictures(ctx, art) {
    const box = ([x, y, w, h], r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); };
    box(LOGO, 14, '#13234a');
    if (art.logo) { const h = LOGO[3] - 14, w = h * 280 / 64; ctx.drawImage(art.logo, LOGO[0] + (LOGO[2] - w) / 2, LOGO[1] + 7, w, h); }
    const [mx, my, mw] = MARK;
    ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.arc(mx + mw / 2, my + mw / 2, mw / 2, 0, 7); ctx.fill();
    ctx.fillStyle = '#13234a'; ctx.beginPath(); ctx.arc(mx + mw / 2, my + mw / 2, mw / 2 - 7, 0, 7); ctx.fill();
    if (art.mark) ctx.drawImage(art.mark, mx + 18, my + 18, mw - 36, mw - 36);
    if (art.logo) ctx.drawImage(art.logo, ...WORD);
    if (navyLogo) ctx.drawImage(navyLogo, ...WORD_NAVY);
    box(GRILLE, 12, '#0e1526');
    ctx.fillStyle = '#94a3b8';
    for (let i = 0; i < 4; i++) ctx.fillRect(GRILLE[0] + 8, GRILLE[1] + 8 + i * 12, GRILLE[2] - 16, 4);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    LIST.forEach((car, i) => {
      const [x, y, w, h] = plateOf(i);
      box([x, y, w, h], 10, '#13234a'); box([x + 4, y + 4, w - 8, h - 8], 7, '#f8fafc');
      box([x + 4, y + 4, 16, h - 8], 6, '#38bdf8');
      ctx.fillStyle = '#0b1530'; ctx.font = '700 32px Fredoka, system-ui, sans-serif';
      ctx.fillText(car.name.toUpperCase(), x + w / 2 + 8, y + h / 2 + 2, w - 36);
    });
  }

  // --- Into the scene -----------------------------------------------------------------------------------------
  let pictures = null, rack = null, navyLogo = null;      // the texture of all cars; the wheels made last

  const made = new Map();
  /** A car's numbers for the mesh, kept: trying cars on in the lobby must not make the picture stop. */
  function model(id, color) {
    const key = `${id}|${color}`;
    if (!made.has(key)) {
      const { tris, exhausts } = draw(id, color), best = fine(id, color), lists = [...(best ? [best.tris] : []), tris, draw(id, color, true).tris], count = (list, k) => list.filter(t => t.last === k).length * 3;
      let from = 0;
      const levels = lists.map(list => { const l = { from, size: list.length * 3, panes: count(list, 1), head: count(list, 2) }; from += l.size; return l; });
      made.set(key, { ...lists.map(list => corners(inOrder(list))).reduce(both), exhausts: best?.exhausts || exhausts, levels, near: levels[levels.length - 1].from });
    }
    return made.get(key);
  }
  /** Windows after the rest, so that one sees through them what is in the car; the empty helmet last, so that it can be left out. */
  const inOrder = tris => [0, 1, 2].flatMap(k => tris.filter(t => t.last === k));
  /** Two shapes in one list. A car has up to three `levels`: made with Sculta, drawn in code, and simple for afar. */
  function both(a, b) {
    const n = a.position.length / 3, out = {};
    for (const k of ['position', 'normal', 'paint', 'light', 'uv', 'kind']) out[k] = a[k].concat(b[k]);
    out.index = a.index.concat(b.index.map(i => i + n));
    return out;
  }

  /** A car: { body, exhausts, update(dt, car) }. The body stands on y = 0, without wheels. */
  function build(THREE, id, color, car) {
    const a = model(find(id).id, color), exhausts = a.exhausts, g = new THREE.BufferGeometry(), c = new THREE.Color(), tint = [];
    a.paint.forEach((hex, i) => { c.set(hex); const l = a.light[i]; tint.push(c.r * l, c.g * l, c.b * l); });
    g.setIndex(a.index);
    for (const [name, list, n] of [['position', a.position, 3], ['normal', a.normal, 3], ['tint', tint, 3], ['kind', a.kind, 3], ['uv', a.uv, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    g.computeBoundingSphere();
    g.setDrawRange(a.levels[0].from, a.levels[0].size);
    if (!pictures) {
      const made = pictures = SH.stage3d.canvasTexture(THREE, 512, 512, paintPictures);
      pictures.premultiplyAlpha = true; pictures.anisotropy = 2;
      // The navy logo comes by itself: painted in when it is there, if these are still the pictures in use.
      SH.stage3d.image?.(LIGHT_LOGO).then(img => { navyLogo = img; if (img && pictures === made) { made.image.getContext('2d').drawImage(img, ...WORD_NAVY); made.needsUpdate = true; } });
    }
    const m = shader(THREE, CAR_VERT, CAR_FRAG), brake = { value: 0 }, open = { value: 0 };
    m.uniforms.uPic = { value: pictures }; m.uniforms.uBrake = brake; m.uniforms.uOpen = open;
    m.map = pictures;                    // so that SH.stage3d.dispose frees it
    const mine = WHEELS[find(id).id], wheel = rack;
    let dressed = false;
    c.set(mine.rim);
    const rim = [c.r, c.g, c.b];
    // Open windows are drawn by themselves, after everything solid. The car stays solid and early: blended as a whole, a TV
    // painted the road and the sky behind it first, and one-player races fell from 59 to 45 frames a second.
    const glass = new THREE.BufferGeometry(), clear = shader(THREE, CAR_VERT, CAR_FRAG);
    for (const k in g.attributes) glass.setAttribute(k, g.attributes[k]);
    glass.setIndex(g.index); glass.boundingSphere = g.boundingSphere;
    clear.uniforms = m.uniforms;
    // Mixed with what is behind, but among the solid things: it must hide the smoke behind the car.
    clear.blending = THREE.CustomBlending; clear.blendSrcAlpha = THREE.ZeroFactor; clear.blendDstAlpha = THREE.OneFactor;
    const windows = new THREE.Mesh(glass, clear), body = new THREE.Mesh(g, m);
    windows.visible = false;
    body.add(windows);
    const look = {
      body, windows, exhausts, levels: a.levels, open, driver: false, drive: null, view: null,
      update(dt, now) {
        look.drive?.(dt, now);
        brake.value += (Math.min(1, now.reverse ? 0 : now.brake * 1.3) - brake.value) * Math.min(1, dt * 18);
        const at = (now.index ?? car?.index ?? 0) * 4;
        if (!wheel || at + 4 > wheel.count) return;
        const { rim: rims, spokes } = wheel.geometry.attributes, blur = Math.min(0.85, Math.max(0, (Math.abs(now.u) - 6) / 24));
        // Another look may have worn these wheels since: the spokes tell.
        if (!dressed || rims.owner[at] !== mine) {
          for (let k = at; k < at + 4; k++) { rims.setXYZ(k, rim[0], rim[1], rim[2]); spokes.setX(k, mine.spokes); }
          rims.owner[at] = mine; dressed = true; spokes.needsUpdate = true;
        }
        for (let k = at; k < at + 4; k++) rims.setW(k, blur);
        rims.needsUpdate = true;
      },
    };
    window.SH_RACE_DRIVERS?.seat(THREE, car, find(id).id, look);
    return look;
  }

  const FAR = [31, 17]; // metres from the camera to where the simple car will do; the second for the small pictures of 3 or 4 players, half as high
  const FINE = [12, 8]; // a picture without a player: up to here the nearest car is the one made with Sculta; the second for the small pictures of 3 or 4 players

  /**
   * Just before one player's picture is drawn: cars far from that camera get the simple shape. One car is the one made
   * with Sculta, since at the start all six stand together: always the player's own, or it would change every time
   * somebody drives past the camera.
   */
  function eachView(v, bodies) {
    const eye = v.camera.position, small = v.area && v.area[2] * v.area[3] < 0.3 ? 1 : 0, best = FINE[small], plain = FAR[small], away = b => Math.hypot(b.x - eye.x, b.y - eye.y, b.z - eye.z);
    const own = v.car && bodies[v.car.index];
    let first = own?.look && away(own) <= plain ? own : null, least = best;
    if (!first) for (const b of bodies) { const d = away(b); if (b.look && d <= least) { least = d; first = b; } }
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i], look = b.look;
      if (!look) continue;
      const far = away(b), levels = look.levels, last = levels.length - 1;
      const l = levels[far > plain ? last : b === first ? 0 : Math.max(0, last - 1)], head = look.driver ? l.head : 0;
      const open = look.view ? look.view(far) : 0, apart = open > 0 && far <= plain && l.panes > 0;
      look.body.geometry.setDrawRange(l.from, l.size - head - (apart ? l.panes : 0));
      if (apart) look.windows.geometry.setDrawRange(l.from + l.size - l.head - l.panes, l.panes);
      look.open.value = apart ? open : 0;
      look.windows.visible = apart;
      look.windows.renderOrder = 6 - far * 1e-3;         // after the sky (5 and a bit), the farthest first: all of it can be behind a window
    }
  }

  /** After the race: lets go of the last wheels, which hold on to the whole scene. */
  function close() { rack = null; window.SH_RACE_DRIVERS?.close(); }

  /** The wheels of all cars: one draw call. Radius 1, width 1 along x; view.js scales them to `size`. */
  function wheels(THREE, count) {
    const N = 10, pos = [], nor = [], index = [];
    const ring = (x, r, nx, nr) => { const from = pos.length / 3; for (let i = 0; i < N; i++) { const a = i / N * 2 * Math.PI; pos.push(x, Math.sin(a) * r, Math.cos(a) * r); nor.push(nx, Math.sin(a) * nr, Math.cos(a) * nr); } return from; };
    const join = (a, b) => { for (let i = 0; i < N; i++) { const k = (i + 1) % N; index.push(a + i, b + i, b + k, a + i, b + k, a + k); } };
    // The tread, a slanted shoulder on both sides and two flat faces.
    const L = ring(0.34, 1, 0.25, 0.97), R = ring(-0.34, 1, -0.25, 0.97);
    join(R, L);
    for (const s of [1, -1]) {
      const edge = ring(s * 0.5, 0.9, s * 0.8, 0.6), face = ring(s * 0.5, 0.9, s, 0);
      if (s > 0) join(L, edge); else join(edge, R);
      for (let i = 1; i < N - 1; i++) index.push(face, face + (s > 0 ? i + 1 : i), face + (s > 0 ? i : i + 1));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(index);
    const rim = new THREE.InstancedBufferAttribute(new Float32Array(count * 4).fill(0.7), 4), spokes = new THREE.InstancedBufferAttribute(new Float32Array(count).fill(5), 1);
    rim.setUsage(THREE.DynamicDrawUsage); rim.owner = [];
    g.setAttribute('rim', rim); g.setAttribute('spokes', spokes);
    const m = shader(THREE, WHEEL_VERT, WHEEL_FRAG);
    rack = new THREE.InstancedMesh(g, m, count);
    return rack;
  }

  // --- The side view for the phone -----------------------------------------------------------------------------
  const X = z => (60 + z * 26.5).toFixed(1), Y = y => (57 - y * 24.5).toFixed(1);
  const hex = (c, light = 1) => '#' + [16, 8, 0].map(s => Math.min(255, Math.round((c >> s & 255) * Math.min(1, light) + 255 * Math.max(0, light - 1))).toString(16).padStart(2, '0')).join('');
  const path = (pts, fill) => `<path d="M${pts.map(p => X(p[0]) + ' ' + Y(p[1])).join('L')}Z" fill="${fill}"/>`;
  /** The outline around points [z, y]. */
  function outline(pts) {
    const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = list => { const h = []; for (const q of list) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], q) <= 1e-6) h.pop(); h.push(q); } h.pop(); return h; };
    return [...half(p), ...half(p.reverse())];
  }
  const thumbs = {};
  /** The car from the side, nose to the right, as an inline SVG of 120 x 60. Drawn from the same numbers as the 3D car. */
  function thumb(id) {
    const spec = find(id);
    if (thumbs[spec.id]) return thumbs[spec.id];
    const { parts } = draw(spec.id), list = [], flat = v => [v[2], v[1]];
    for (const p of parts) {
      if (!p.faces.length || (p.name === 'stick' && p.side !== 'left')) continue;
      const pts = p.faces.flatMap(f => f.v), depth = Math.max(...pts.map(v => v[0]));
      let svg = '';
      if (p.rings) {
        // Band by band from sill to roof; neighbours with the same paint become one shape.
        const rows = p.name === 'hull' ? 6 : 4, gaps = p.rings.length - 1, wide = p.rings[0].length - 1;
        for (let i = rows - 1; i >= 0; i--) for (let j = 0, from = 0; j < gaps; j++) {
          const of = k => p.faces[k * wide + i]?.paint;
          if (j < gaps - 1 && of(j) === of(j + 1)) continue;
          const part = p.rings.slice(from, j + 2), q = of(from);
          svg += path([...part.map(r => flat(r[i])), ...part.map(r => flat(r[i + 1])).reverse()], hex(q.c, q.k === 1 ? 1.12 : [0.78, 0.9, 1.04, 1.2, 1.32, 1.12][p.name === 'hull' ? i : i + 2]));
          from = j + 1;
        }
      } else if (p.tile) {
        const z = pts.map(v => v[2]), y = pts.map(v => v[1]), cx = (Math.min(...z) + Math.max(...z)) / 2, cy = (Math.min(...y) + Math.max(...y)) / 2;
        svg = `<circle cx="${X(cx)}" cy="${Y(cy)}" r="5" fill="#f8fafc"/><circle cx="${X(cx)}" cy="${Y(cy)}" r="4.3" fill="#13234a"/>` + ['#38bdf8', '#a78bfa', '#fb7185', '#facc15'].map((c, i) => `<rect x="-1" y="-3" width="2" height="3.4" rx=".5" fill="${c}" transform="translate(${X(cx)} ${+Y(cy) + 1.6}) rotate(${i * 24 - 36})"/>`).join('');
      } else svg = path(outline(pts.map(flat)), hex(p.faces[p.faces.length >> 1].paint.c, p.name === 'stick' ? 1 : 0.96));
      list.push({ depth, svg });
    }
    list.sort((a, b) => a.depth - b.depth);
    const w = WHEELS[spec.id], r = w.radius * 24.5;
    const wheel = z => `<g transform="translate(${X(z)} ${Y(w.radius)})"><circle r="${r.toFixed(1)}" fill="#1b2133"/><circle r="${(r * 0.72).toFixed(1)}" fill="${hex(w.rim)}"/>`
      + Array.from({ length: w.spokes }, (_, i) => `<path d="M${(-r * 0.13).toFixed(1)} ${(-r * 0.6).toFixed(1)}h${(r * 0.26).toFixed(1)}L0 ${(-r * 0.24).toFixed(1)}Z" fill="#334155" transform="rotate(${Math.round(i * 360 / w.spokes)})"/>`).join('') + `<circle r="${(r * 0.15).toFixed(1)}" fill="#f59e0b"/></g>`;
    // Behind the wheel arches it is dark.
    const arches = parts[0].wheel ? [REAR, FRONT].map(z => `<circle cx="${X(z)}" cy="${Y(w.radius)}" r="${(r + 2.2).toFixed(1)}" fill="#0e1526"/>`).join('') : '';
    return (thumbs[spec.id] = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60" role="img" aria-label="${spec.name}"><ellipse cx="60" cy="57" rx="54" ry="2.4" fill="#0b1530" opacity=".28"/>${arches}${list.map(p => p.svg).join('')}${wheel(REAR)}${wheel(FRONT)}</svg>`);
  }

  window.SH_RACE_CARS = { LIST, find, build, wheels, size, thumb, draw, model, eachView, close };
})();
