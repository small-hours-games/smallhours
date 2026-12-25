// Small Hours Racing: the road, its kerbs, edges and walls, for every map. A map gives its colours as `style`.
(function () {
  'use strict';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const PLAIN = { road: [0x5b6472, 0x566070], kerb: [0xf8fafc, 0xef4444], ground: [0x6fbf5a, 0x66b452], wall: [0xe2e8f0, 0x94a3b8] };

  /** The track in pieces, so that what lies behind a camera is not drawn. */
  function build({ THREE, scene, track, style }) {
    const { createMesh } = window.SH_RACE_KIT, look = Object.assign({}, PLAIN, style);
    const S = track.samples, PIECE = 48;
    const at = (p, off, up) => [p.x + p.tz * off, p.y + p.bank * clamp(off, -p.half - track.kerb, p.half + track.kerb) + (up || 0), p.z - p.tx * off];
    for (let from = 0; from < track.count; from += PIECE) {
      const m = createMesh(THREE);
      for (let i = from; i < Math.min(track.count, from + PIECE); i++) {
        const p = S[i], q = S[track.wrap(i + 1)], strip = (a, b, color, up) => m.quad(at(p, a, up), at(p, b, up), at(q, b * q.half / p.half || b, up), at(q, a * q.half / p.half || a, up), color);
        const edge = p.half + track.kerb, wall = edge + track.grass, band = Math.floor(i / 4) % 2;
        strip(p.half, -p.half, band ? look.road[0] : look.road[1]);
        strip(p.half - 0.25, p.half - 0.5, 0xf1f5f9, 0.015); strip(-p.half + 0.5, -p.half + 0.25, 0xf1f5f9, 0.015);
        if (i % 6 < 3) strip(0.14, -0.14, 0xf1f5f9, 0.015);
        const kerb = Math.floor(i / 2) % 2 ? look.kerb[0] : look.kerb[1];
        strip(edge, p.half, kerb, 0.03); strip(-p.half, -edge, kerb, 0.03);
        const green = Math.floor(i / 6) % 2 ? look.ground[0] : look.ground[1];
        strip(wall + 40, edge, green); strip(-edge, -wall - 40, green);
        // The wall, seen from the road
        const color = Math.floor(i / 4) % 2 ? look.wall[0] : look.wall[1];
        m.quad(at(p, wall), at(q, wall), at(q, wall, 0.9), at(p, wall, 0.9), color, 0.95);
        m.quad(at(q, -wall), at(p, -wall), at(p, -wall, 0.9), at(q, -wall, 0.9), color, 0.95);
        // Posts tell the eye how fast it goes
        if (i % 12 === 0) for (const side of [1, -1]) { const b = at(p, side * (wall + 1.2)); m.box(b[0], b[1], b[2], 0.5, 3.2, 0.5, i % 24 ? 0xfacc15 : 0x38bdf8, p.h); }
      }
      if (from === 0) for (let k = -8; k < 8; k++) for (let j = 0; j < 2; j++) {
        const p = S[0], w = p.half / 8, a = off => at(p, off, 0.03), f = [p.tx, p.tz], z = j * 1.1;
        const c1 = a(k * w), c2 = a((k + 1) * w), mv = (c, d) => [c[0] + f[0] * d, c[1], c[2] + f[1] * d];
        m.quad(mv(c2, z), mv(c1, z), mv(c1, z + 1.1), mv(c2, z + 1.1), (k + j) & 1 ? 0x0b1530 : 0xffffff);
      }
      const mesh = m.build();
      mesh.material.side = THREE.DoubleSide;
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
    }
    return { update() {} };
  }

  window.SH_RACE_ROAD = { build };
})();
