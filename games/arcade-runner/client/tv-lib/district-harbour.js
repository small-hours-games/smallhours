// Midnight Runner: the district "harbour". Everything beside the road between the metres span[0] and span[1].
(function () {
  'use strict';
  function build(THREE, kit, span) {
    const { HALF, LOOP } = kit, s = kit.shape(), rand = kit.rand(7), edge = HALF + 0.6;
    for (let z = 0; z > -LOOP; z -= 12) {
      s.row(z);
      for (const k of [-1, 1]) {
        const a = k < 0 ? -90 : edge, b = k < 0 ? -edge : 90;
        s.quad([[a, 0, z], [b, 0, z], [a, 0, z - 12], [b, 0, z - 12]], '#59608a', { flat: true });
        s.box(8, 8 + rand() * 8, 10, k * (HALF + 9), 0, z - 6, '#2f7f9f');
      }
    }
    kit.scenery(s.geometry(), { span });
    return { update(dt, sim) {} };         // optional: something that moves by itself
  }
  window.SH_RUNNER_DISTRICTS.harbour = { build };
})();
