// Midnight Runner: sparks, dust, trails and everything else that answers what happens.
(function () {
  'use strict';
  const CONFETTI = [0x38bdf8, 0xa78bfa, 0xfb7185, 0xfacc15];
  function create(THREE, kit) {
    const pool = SH.stage3d.createSparkPool(THREE, kit.scene, 96, new THREE.OctahedronGeometry(0.11, 0), { glow: true }), spot = { x: 0, y: 0, z: 0 };
    let confetti = 0, confettiAt = 0, glitterAt = 0;
    const sparks = (x, y, z, hex, n) => { spot.x = x; spot.y = y; spot.z = z; pool.burst(spot, hex, n || 12, 8, 5, 12); };
    return {
      /** What happens in the race: names and arguments as race.js reports them. r.x + r.sideX, r.y, r.backZ: where it is seen. */
      on(what, r, it) {
        const x = r ? r.x + r.sideX : 0;
        if (what === 'gem') sparks(x, r.y + 1, 0, 0x38bdf8, r.isBot ? 6 : 12);
        else if (what === 'letter' || what === 'word' || what === 'power') sparks(x, r.y + 1.1, 0, 0xfacc15);
        else if (what === 'hit' || what === 'smash' || what === 'shieldBreak') sparks(x, r.y + 0.9, 0, 0xfb7185);
        else if (what === 'bounce' || what === 'ready') sparks(x, 0.6, 0, 0x4ade80);
        else if (what === 'bump') sparks((r.x + it.x) / 2, r.y + 1.4, 0, 0xffffff);
      },
      /** The race is won: called once. */
      celebrate() { confetti = 8; confettiAt = 0; },
      update(dt, sim) {
        if (confetti > 0 && (confettiAt -= dt) <= 0) {
          confettiAt = 0.3; confetti -= 1;
          sparks((Math.random() - 0.5) * 9, 4 + Math.random() * 2, -1 - Math.random() * 2, CONFETTI[confetti % 4]);
        }
        if (!sim.podium && (glitterAt -= dt) <= 0) {
          glitterAt = 0.12;
          for (const r of sim.list) if (r.alive && r.down <= 0 && r.power > 0) sparks(r.x + r.sideX, r.y + 1.2, r.backZ + 0.4, 0xfacc15, 2);
        }
        pool.update(dt);
      },
      warm(on) {},
    };
  }
  window.SH_RUNNER_FX = { create };
})();
