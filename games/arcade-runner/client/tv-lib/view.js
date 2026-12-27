// Midnight Runner: where the camera is. Behind the runners, drifting with the people in the race; wider at speed; round to
// the winners at the end.
(function () {
  'use strict';
  const CAMERA = { y: 7.1, z: 10.6, fov: 58, lookY: 1.5, lookZ: -24 };
  const PODIUM = { x: 0.9, y: 3.3, z: 8.8, lookY: 3.1, fov: 46 };
  function create(THREE, camera) {
    const base = new THREE.Vector3(0, CAMERA.y, CAMERA.z), look = new THREE.Vector3(0, CAMERA.lookY, CAMERA.lookZ);
    let kick = 0, shake = 0;
    return {
      CAMERA,
      on(what, r) { if (what === 'go') kick = 0.4; else if (what === 'hit' && !r.isBot) shake = 1; },
      /** fast 0..1: how close to top speed. sim.podium: the race is put away and the best three stand still. */
      update(dt, sim, fast) {
        // People first; AI runners only when no person is on the road. Whoever is down is not followed.
        let n = 0, mid = 0, up = 0;
        for (let pass = 0; pass < 2 && !n; pass++) {
          const list = pass ? sim.list : sim.people;
          for (let i = 0; i < list.length; i++) {
            const r = list[i];
            if (!r.alive || r.down > 0) continue;
            n += 1; mid += r.x; up += r.floor;
          }
        }
        if (n) { mid /= n; up /= n; }
        kick = Math.max(0, kick - dt);
        let x = mid * 0.3, y = CAMERA.y + up * 0.45, z = CAMERA.z, lx = mid * 0.18, ly = CAMERA.lookY, lz = CAMERA.lookZ;
        let fov = CAMERA.fov + fast * 9 - kick * 10, ease = Math.min(1, dt * 3.2);
        if (sim.podium) {
          x = PODIUM.x; y = PODIUM.y; z = PODIUM.z; lx = 0; ly = PODIUM.lookY; lz = 0; fov = PODIUM.fov;
          ease = Math.min(1, dt * 2.8);
        }
        base.x += (x - base.x) * ease; base.y += (y - base.y) * ease; base.z += (z - base.z) * ease;
        look.x += (lx - look.x) * ease; look.y += (ly - look.y) * ease; look.z += (lz - look.z) * ease;
        shake = Math.max(0, shake - dt * 3);
        const k = shake * shake * 0.16, t = sim.clock;
        camera.position.set(base.x + Math.sin(t * 61) * k, base.y + Math.sin(t * 53) * k, base.z);
        camera.lookAt(look);
        if (Math.abs(camera.fov - fov) > 0.01) {
          camera.fov += (fov - camera.fov) * (kick > 0 ? Math.min(1, dt * 12) : ease);
          camera.updateProjectionMatrix();
        }
      },
    };
  }
  window.SH_RUNNER_VIEW = { create };
})();
