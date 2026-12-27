// Midnight Runner: the road itself (|x| up to kit.HALF + 0.6), its kerbs and lines, the gates between the districts.
(function () {
  'use strict';
  function create(THREE, kit) {
    const { HALF, LOOP } = kit, s = kit.shape(), w = kit.laneW;
    for (let z = 0; z > -LOOP; z -= 6) {
      s.row(z);
      for (let l = -2; l <= 2; l++) s.quad([[l * w - w / 2, 0, z], [l * w + w / 2, 0, z], [l * w - w / 2, 0, z - 6], [l * w + w / 2, 0, z - 6]], l % 2 ? '#3d4468' : '#434b72', { flat: true });
      for (const x of [-1.5, -0.5, 0.5, 1.5]) s.quad([[x * w - 0.06, 0.015, z], [x * w + 0.06, 0.015, z], [x * w - 0.06, 0.015, z - 3], [x * w + 0.06, 0.015, z - 3]], '#dfe6ff', { flat: true, glow: 0.5 });
      for (const k of [-1, 1]) s.box(0.5, 0.25, 6, k * (HALF + 0.35), 0, z - 3, '#8d93b8', { top: '#c8cee8' });
    }
    kit.scenery(s.geometry(), { order: 3 });
    return { on(what, r, it) {}, update(dt, sim) {}, warm(on) {} };
  }
  window.SH_RUNNER_STREET = { create };
})();
