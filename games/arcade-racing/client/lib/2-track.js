// Small Hours Racing: the road. A map is a closed line through a few points; everything a car asks
// about the ground (height, slope, tarmac or grass, how far to the wall) is answered from it.
//
// map: { name, points: [[x, z, y?, width?], ...], width, kerb, grass, surface, patches, hazards }
// patches: [{ from, to, left, right, surface }]: from/to along the lap 0..1, left/right across the road 1..-1 (left is 1)
// Lookups follow the car along the line (car.at), so a bridge may cross over the road below it.
(function () {
  'use strict';

  const STEP = 1.5;

  function spline(a, b, c, d, t) {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
  }

  function createTrack(map) {
    const P = map.points, n = P.length, kerb = map.kerb ?? 1.1, grass = map.grass ?? 9;
    // Walk the curve finely, then place samples at even distances.
    const fine = [];
    for (let i = 0; i < n; i++) {
      const q = [P[(i + n - 1) % n], P[i], P[(i + 1) % n], P[(i + 2) % n]];
      for (let k = 0; k < 60; k++) {
        const t = k / 60, at = (j, or) => spline(...q.map(p => p[j] ?? or), t);
        fine.push([at(0, 0), at(1, 0), at(2, 0), at(3, map.width)]);
      }
    }
    const dist = [0];
    for (let i = 1; i <= fine.length; i++) { const a = fine[i - 1], b = fine[i % fine.length]; dist.push(dist[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const length = dist[fine.length], count = Math.round(length / STEP), gap = length / count;
    const S = [];
    for (let i = 0, j = 0; i < count; i++) {
      const s = i * gap;
      while (dist[j + 1] < s) j++;
      const a = fine[j], b = fine[(j + 1) % fine.length], t = (s - dist[j]) / Math.max(1e-6, dist[j + 1] - dist[j]);
      S.push({ s, x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, y: a[2] + (b[2] - a[2]) * t, half: (a[3] + (b[3] - a[3]) * t) / 2 });
    }
    // Heights are smoothed: a kink in the road would throw the cars.
    for (let pass = 0; pass < 6; pass++) { const y = S.map(p => p.y); S.forEach((p, i) => { p.y = (y[(i + count - 2) % count] + y[(i + count - 1) % count] + y[i] + y[(i + 1) % count] + y[(i + 2) % count]) / 5; }); }
    S.forEach((p, i) => {
      const a = S[(i + count - 1) % count], b = S[(i + 1) % count], l = Math.hypot(b.x - a.x, b.z - a.z);
      p.tx = (b.x - a.x) / l; p.tz = (b.z - a.z) / l;
      p.h = Math.atan2(p.tx, p.tz);
      p.slope = (b.y - a.y) / l;
    });
    S.forEach((p, i) => {
      const a = S[(i + count - 2) % count], b = S[(i + 2) % count];
      let d = b.h - a.h;
      d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
      p.bend = d / (4 * gap);             // 1 / radius, left is positive
    });
    for (let pass = 0; pass < 3; pass++) { const k = S.map(p => p.bend); S.forEach((p, i) => { p.bend = (k[(i + count - 1) % count] + 2 * k[i] + k[(i + 1) % count]) / 4; }); }
    // Corners lean inwards a little. Positive: the left side is higher.
    S.forEach(p => { p.bank = Math.max(-0.07, Math.min(0.07, -p.bend * 2.4)); });

    const wrap = i => ((i % count) + count) % count;

    /** Nearest place on the line, searched near `from` (an index), or everywhere without it. */
    function find(x, z, from, out) {
      let best = -1, near = Infinity;
      const try1 = i => { const p = S[i], d = (x - p.x) ** 2 + (z - p.z) ** 2; if (d < near) { near = d; best = i; } };
      if (from == null) for (let i = 0; i < count; i++) try1(i);
      else {
        // Walk downhill from the last place: a car moves less than one sample per step.
        best = wrap(from); near = (x - S[best].x) ** 2 + (z - S[best].z) ** 2;
        for (const dir of [1, -1]) {
          for (let i = wrap(best + dir), k = 0; k < 40; i = wrap(i + dir), k++) { const was = near; try1(i); if (near === was) break; }
        }
      }
      const p = S[best], dx = x - p.x, dz = z - p.z, o = out || {};
      o.i = best;
      o.ahead = dx * p.tx + dz * p.tz;
      o.off = dx * p.tz - dz * p.tx;       // metres to the left of the middle
      o.s = p.s + o.ahead;
      return o;
    }

    const patches = map.patches || [];
    function patch(p, off) {
      const at = p.s / length, across = off / p.half;
      for (const q of patches) if (at >= q.from && at <= q.to && across <= (q.left ?? 1) && across >= (q.right ?? -1)) return q.surface;
      return null;
    }

    const spot = {};
    const reply = { y: 0, slope: 0, bank: 0, surface: 'road' };
    /** What is under a point, for a car whose place on the line is car.at. */
    function ground(x, z, car, wheel) {
      const o = find(x, z, car.at, spot), p = S[o.i], side = Math.abs(o.off);
      reply.surface = side <= p.half ? patch(p, o.off) || map.surface || 'road' : side <= p.half + kerb ? 'kerb' : 'grass';
      if (wheel) return reply;
      car.at = o.i;
      // Along the car's own direction
      const f = Math.sin(car.h) * p.tx + Math.cos(car.h) * p.tz, l = Math.sin(car.h) * p.tz - Math.cos(car.h) * p.tx;
      const next = S[wrap(o.i + (o.ahead > 0 ? 1 : -1))], t = Math.min(1, Math.abs(o.ahead) / gap);
      const lean = p.bank + (next.bank - p.bank) * t;
      reply.y = p.y + (next.y - p.y) * t + lean * Math.max(-p.half - kerb, Math.min(p.half + kerb, o.off));
      const slope = p.slope + (next.slope - p.slope) * t;
      reply.slope = slope * f + lean * l;
      reply.bank = lean * f - slope * l;
      return reply;
    }

    /** How far past the wall a point is (0 inside), and the way back: { deep, nx, nz }. */
    function wall(x, z, from, out) {
      const o = find(x, z, from, spot), p = S[o.i], room = p.half + kerb + grass, deep = Math.abs(o.off) - room;
      out.deep = deep > 0 ? deep : 0;
      const side = o.off > 0 ? -1 : 1;     // left of the road: push right
      out.nx = side * p.tz; out.nz = -side * p.tx;
      return out;
    }

    /** A place on the line: metres from the start, metres to the left. */
    function place(s, off) {
      const p = S[wrap(Math.round(s / gap))];
      return { x: p.x + p.tz * off, y: p.y + p.bank * off, z: p.z - p.tx * off, h: p.h, i: wrap(Math.round(s / gap)) };
    }

    return { map, samples: S, count, gap, length, kerb, grass, wrap, find, ground, wall, place };
  }

  // The grey test track: a long straight, a fast bend, a hairpin, a chicane, a crest and a wide sweep.
  const TEST = {
    name: 'Test track',
    id: 'test', label: 'Test track', width: 15,
    points: [
      [0, 0], [0, 90], [0, 185], [18, 262], [82, 300], [152, 282], [186, 222, 3], [232, 176, 6], [298, 180, 6], [336, 226, 4], [318, 276, 1],
      [330, 330], [392, 344], [438, 300], [430, 236], [398, 172], [404, 108, 0], [440, 52, 5], [428, -14, 7], [372, -46, 3], [306, -30],
      [250, 12], [196, 10], [160, -36], [118, -84], [50, -96], [8, -62],
    ],
  };

  window.SH_RACE_TRACK = { createTrack, MAPS: { test: TEST } };
})();
