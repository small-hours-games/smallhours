// Small Hours Racing: what the cars look like. They all drive the same: a choice of looks, not of luck.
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

  /** A car's body, nose towards +z, standing on y = 0, without wheels. */
  function build(THREE, id, color) {
    const m = window.SH_RACE_KIT.createMesh(THREE), dark = 0x16213d;
    m.box(0, 0.32, 0, 1.78, 0.42, 4.1, color);
    m.box(0, 0.2, 1.9, 1.84, 0.26, 0.5, dark); m.box(0, 0.2, -1.95, 1.84, 0.3, 0.4, dark);
    m.box(0, 0.74, -0.35, 1.42, 0.46, 1.9, dark); m.box(0, 1.18, -0.42, 1.3, 0.09, 1.5, color);
    m.box(0, 1.02, -1.86, 1.7, 0.08, 0.42, color); m.box(0.6, 0.74, -1.86, 0.08, 0.3, 0.3, dark); m.box(-0.6, 0.74, -1.86, 0.08, 0.3, 0.3, dark);
    m.box(0.62, 0.52, 2.02, 0.36, 0.16, 0.08, 0xfffbe6); m.box(-0.62, 0.52, 2.02, 0.36, 0.16, 0.08, 0xfffbe6);
    m.box(0.62, 0.52, -2.04, 0.4, 0.15, 0.06, 0xef4444); m.box(-0.62, 0.52, -2.04, 0.4, 0.15, 0.06, 0xef4444);
    return { body: m.build(), exhausts: [[0.45, 0.4, -2.05], [-0.45, 0.4, -2.05]], update() {} };
  }


  /** The wheels of all cars: one draw call. Radius 1, width 1 along x; view.js scales them to `size`. */
  function wheels(THREE, count) {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 14).rotateZ(Math.PI / 2);
    return new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0x1b2133 }), count);
  }
  /** Of one car's wheels: { radius, width } in metres. */
  const size = () => ({ radius: 0.36, width: 0.3 });

  window.SH_RACE_CARS = { LIST, find, build, wheels, size };
})();
