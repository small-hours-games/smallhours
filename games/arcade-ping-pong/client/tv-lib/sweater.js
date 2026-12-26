// Small Hours Ping Pong: what the white robots wear, because the ball is white too. Nova-7 has a dark knitted sweater,
// Turbo flies in blue.
//
//   SH_PONG_SWEATER.dressed('Nova-7')   the sculpted character to load for a robot: 'nova-7-knit', 'turbo-blue', or the
//                                       name itself. SH.character.load(THREE, SH_PONG_SWEATER.dressed(p.robot))
//   wearSweater(THREE, rig), flyBlue(THREE, rig)   the same for the old figures of SH.aiRobotRig (kind.fallback). Put on
//                                       before the figure is baked, so it costs no extra draw call.
(function () {
  'use strict';

  const YARN = '#5b21b6', STRIPE = '#e0483b', HEM = '#1e1b4b';
  // Chunky ribs from the hem to the shoulders: [width, colour]
  const RIBS = [[1.2, HEM], [1.32, HEM], [1.4, YARN], [1.43, STRIPE], [1.44, YARN], [1.44, YARN], [1.43, STRIPE], [1.41, YARN], [1.36, YARN], [1.24, YARN]];
  const FROM_Y = 0.02, RIB_H = 0.108, FRONT = 0.42;

  /** rig: what SH.aiRobotRig gives for Nova-7. */
  function wearSweater(THREE, rig) {
    const chest = rig.armL && rig.armL.parent;
    if (!chest) return;
    const mats = {}, mat = c => mats[c] || (mats[c] = new THREE.MeshLambertMaterial({ color: c }));
    const put = (to, geo, color, x, y, z) => { const m = new THREE.Mesh(geo, mat(color)); m.position.set(x, y, z); to.add(m); return m; };

    // The number stays, on the front of the knit.
    for (const o of chest.children) if (Math.abs(o.position.y - 0.58) < 0.01 && o.position.z > 0.3) o.position.z += FRONT - 0.31;

    RIBS.forEach(([w, color], i) => {
      const r = 0.2, x = w / 2 - 0.03, z = FRONT - 0.03, s = new THREE.Shape();
      s.moveTo(-x + r, -z);
      s.lineTo(x - r, -z); s.quadraticCurveTo(x, -z, x, -z + r);
      s.lineTo(x, z - r); s.quadraticCurveTo(x, z, x - r, z);
      s.lineTo(-x + r, z); s.quadraticCurveTo(-x, z, -x, z - r);
      s.lineTo(-x, -z + r); s.quadraticCurveTo(-x, -z, -x + r, -z);
      const g = new THREE.ExtrudeGeometry(s, { depth: RIB_H - 0.06, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.03, bevelThickness: 0.035, curveSegments: 4 });
      g.rotateX(-Math.PI / 2);
      put(chest, g, color, 0, FROM_Y + i * RIB_H + 0.03, 0);
    });
    // Roll neck
    for (const [r, y] of [[0.37, 1.13], [0.35, 1.21]]) put(chest, new THREE.TorusGeometry(r - 0.06, 0.075, 8, 20).rotateX(Math.PI / 2), YARN, 0, y, 0);

    for (const [arm, side] of [[rig.armL, -1], [rig.armR, 1]]) {
      if (!arm) continue;
      put(arm, new THREE.SphereGeometry(0.25, 14, 10), YARN, 0, 0, 0);
      put(arm, new THREE.CapsuleGeometry(0.15, 0.3, 4, 12), YARN, side * 0.12, -0.24, 0.02).rotation.z = side * 0.28;
      put(arm, new THREE.CylinderGeometry(0.17, 0.17, 0.09, 12), STRIPE, side * 0.12, -0.24, 0.02).rotation.z = side * 0.28;
      const elbow = arm.children.find(o => o.isGroup);
      if (!elbow) continue;
      put(elbow, new THREE.SphereGeometry(0.155, 12, 10), YARN, 0, 0, 0);
      put(elbow, new THREE.CapsuleGeometry(0.13, 0.14, 4, 12), YARN, -side * 0.03, -0.12, 0.1).rotation.x = -0.68;
      put(elbow, new THREE.CylinderGeometry(0.135, 0.13, 0.1, 12), HEM, -side * 0.065, -0.265, 0.235).rotation.x = -0.68;
    }
  }

  /** Turbo is a white rocket: against this ball it flies in blue. Its red and its face stay. */
  function flyBlue(THREE, rig) {
    const blue = {}, c = new THREE.Color(), hsl = {};
    rig.group.traverse(o => {
      if (!o.isMesh || !o.material || !o.material.color || o.material.map) return;
      c.copy(o.material.color).getHSL(hsl, THREE.SRGBColorSpace);
      if (hsl.l < 0.8) return;
      const id = o.material.uuid;
      blue[id] = blue[id] || Object.assign(o.material.clone(), { color: new THREE.Color('#2f45a8') });
      o.material = blue[id];
    });
  }

  // Sculpted with their clothes on (scripts/characters/robots/nova.mjs and turbo.mjs)
  const DRESSED = { 'Nova-7': 'nova-7-knit', Turbo: 'turbo-blue' };
  const dressed = robot => DRESSED[robot] || robot;

  window.SH_PONG_SWEATER = { dressed, wearSweater, flyBlue };
})();
