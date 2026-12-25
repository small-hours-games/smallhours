// Small Hours Racing: building blocks for the pictures. Big things that never move are one mesh with a
// colour per corner: that costs the TV almost nothing.
(function () {
  'use strict';

  /** Collects triangles with a colour per corner: one draw call for everything that never moves. */
  function createMesh(THREE) {
    const pos = [], col = [], c = new THREE.Color();
    const m = {
      quad(a, b, d, e, color, shade) {
        c.set(color);
        if (shade) c.multiplyScalar(shade);
        for (const p of [a, b, d, a, d, e]) { pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b); }
      },
      box(x, y, z, w, h, d, color, turn) {
        const s = Math.sin(turn || 0), k = Math.cos(turn || 0);
        const p = (i, j, l) => [x + k * i * w / 2 + s * l * d / 2, y + j * h, z - s * i * w / 2 + k * l * d / 2];
        m.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), color, 1);
        m.quad(p(-1, 0, 1), p(1, 0, 1), p(1, 1, 1), p(-1, 1, 1), color, 0.86);
        m.quad(p(1, 0, -1), p(-1, 0, -1), p(-1, 1, -1), p(1, 1, -1), color, 0.6);
        m.quad(p(1, 0, 1), p(1, 0, -1), p(1, 1, -1), p(1, 1, 1), color, 0.74);
        m.quad(p(-1, 0, -1), p(-1, 0, 1), p(-1, 1, 1), p(-1, 1, -1), color, 0.7);
      },
      build() {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.computeBoundingSphere();
        return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true }));
      },
    };
    return m;
  }

  window.SH_RACE_KIT = { createMesh };
})();
