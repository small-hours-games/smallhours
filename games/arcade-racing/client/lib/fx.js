// Small Hours Racing: what flies about. Smoke, flames, skid marks, sparks and the feeling of speed.
// Everything comes from pools made at the start; nothing is allocated while driving.
(function () {
  'use strict';

  function create({ THREE, scene, race, bodies }) {
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), SCALE = new THREE.Vector3(), E = new THREE.Euler();
    const SKIDS = 420, skidGeo = new THREE.PlaneGeometry(0.26, 1).rotateX(-Math.PI / 2);
    const skids = new THREE.InstancedMesh(skidGeo, new THREE.MeshBasicMaterial({ color: 0x1b2133, transparent: true, opacity: 0.42, depthWrite: false }), SKIDS);
    skids.frustumCulled = false; skids.renderOrder = 1; skids.count = 0;
    scene.add(skids);
    let skidAt = 0;
    const puffs = SH.stage3d.createSparkPool(THREE, scene, 48, new THREE.IcosahedronGeometry(0.34, 0), {});
    const marks = race.cars.map(() => [null, null, null, null]);
    const flameGeo = new THREE.ConeGeometry(0.2, 1.5, 7).rotateX(-Math.PI / 2).translate(0, 0, -0.75);
    const flames = race.cars.map(() => [0, 1].map(() => { const f = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({ color: 0x67e8f9 })); scene.add(f); return f; }));

    return {
      /** Once a frame for each car. b: its body in the picture { g, x, y, z, h, slope, look }; feet: its wheels on the ground, 4 x [x, z]. */
      car(dt, i, car, b, feet) {
        for (let k = 0; k < 4; k++) {
          const wheel = car.wheels[k], [wx, wz] = feet[k], last = marks[i][k];
          if (wheel.slide > 0.35 && !car.air && wheel.surface !== 'grass') {
            if (last) {
              const len = Math.hypot(wx - last.x, wz - last.z);
              if (len > 0.7) {
                if (len < 4) {
                  E.set(-b.slope, Math.atan2(wx - last.x, wz - last.z), 0, 'YXZ'); Q.setFromEuler(E);
                  P.set((wx + last.x) / 2, b.y + 0.045, (wz + last.z) / 2);
                  skids.setMatrixAt(skidAt, M.compose(P, Q, SCALE.set(0.7 + wheel.slide * 0.5, 1, len * 1.04)));
                  skidAt = (skidAt + 1) % SKIDS; skids.count = Math.min(SKIDS, skids.count + 1); skids.instanceMatrix.needsUpdate = true;
                }
                last.x = wx; last.z = wz;
              }
            } else marks[i][k] = { x: wx, z: wz };
            if (k > 1 && Math.random() < wheel.slide * dt * 16) puffs.burst(P.set(wx, b.y + 0.3, wz), 0xf1f5f9, 1, 1.2, 1.4, 1.2);
          } else marks[i][k] = null;
          if (wheel.surface === 'grass' && car.u > 8 && Math.random() < dt * 9) puffs.burst(P.set(wx, b.y + 0.2, wz), 0xa3b86c, 1, 1.6, 1.8, 6);
        }
        const on = car.boost > 0, tier = car.drift.tier;
        flames[i].forEach((f, k) => {
          const e = b.look.exhausts[k];
          f.visible = !!e && (on || tier > 0);
          if (!f.visible) return;
          f.position.set(e[0], e[1], e[2]).applyMatrix4(b.g.matrix); f.quaternion.copy(b.g.quaternion);
          f.scale.setScalar(on ? 1 + Math.sin(car.clock * 70 + k) * 0.18 : 0.32 + tier * 0.08);
          f.material.color.setHex(on ? 0x67e8f9 : [0, 0x67e8f9, 0xfacc15, 0xfb7185][tier]);
        });
      },
      /** Something happened in the race: see race.advance(). */
      event() {},
      update(dt) { puffs.update(dt); },
      /** Just before the picture of one player is drawn: v { car, camera, fov, area }. */
      eachView() {},
    };
  }

  window.SH_RACE_FX = { create };
})();
