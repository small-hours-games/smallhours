// Small Hours Racing: puts the picture together. The split screen, the camera and where the cars stand;
// the map (5-map-*.js), road.js, cars.js and fx.js fill it.
(function () {
  'use strict';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /** Where each player's picture goes, as parts of the screen: [left, bottom, width, height]. */
  function windows(n) {
    if (n <= 1) return [[0, 0, 1, 1]];
    if (n === 2) return [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]];
    return [[0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5], [0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5]].slice(0, n);
  }

  function createView(THREE, box, race, people, mapId, looks) {
    const S = SH.stage3d, scene = new THREE.Scene(), cars = window.SH_RACE_CARS;
    const place = window.SH_RACE_SCENES[mapId] || window.SH_RACE_SCENES.test;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    box.appendChild(renderer.domElement);
    scene.background = new THREE.Color(place.sky);
    scene.fog = new THREE.Fog(place.fog ?? place.sky, place.fogFrom ?? 140, place.fogTo ?? 420);
    const light = new THREE.HemisphereLight(place.light?.[0] ?? 0xffffff, place.light?.[1] ?? 0x6b7a99, place.light?.[2] ?? 2.6);
    scene.add(light);
    const ctx = { THREE, scene, renderer, track: race.track, race, people };
    const parts = [window.SH_RACE_ROAD.build({ ...ctx, style: place.road }), place.build?.(ctx)].filter(Boolean);

    const n = race.cars.length, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), SIZE = new THREE.Vector3(), E = new THREE.Euler();
    const wheels = cars.wheels(THREE, n * 4);
    wheels.frustumCulled = false;
    const shadeGeo = new THREE.PlaneGeometry(2.3, 4.7).rotateX(-Math.PI / 2);
    const shades = new THREE.InstancedMesh(shadeGeo, new THREE.MeshBasicMaterial({ color: 0x0b1530, transparent: true, opacity: 0.34, depthWrite: false }), n);
    shades.frustumCulled = false; shades.renderOrder = 1;
    scene.add(wheels, shades);

    const bodies = race.cars.map(() => {
      const g = new THREE.Group();
      g.rotation.order = 'YXZ';
      scene.add(g);
      return { g, id: null, look: null, size: null, feet: [[0, 0], [0, 0], [0, 0], [0, 0]], spin: 0, x: 0, y: 0, z: 0, h: 0, slope: 0, lean: 0 };
    });
    const garage = new Map();      // looks already built, so that trying cars on costs nothing the second time
    function setCar(index, id) {
      const b = bodies[index], spec = cars.find(id), key = `${index}|${spec.id}`;
      if (b.id === spec.id) return;
      if (b.look) b.look.body.visible = false;
      if (!garage.has(key)) { const look = cars.build(THREE, spec.id, spec.color, race.cars[index]); garage.set(key, look); b.g.add(look.body); }
      b.look = garage.get(key);
      b.look.body.visible = true;
      b.id = spec.id;
      b.size = cars.size(spec.id);
    }
    race.cars.forEach((c, i) => setCar(i, looks[i]));
    const fx = window.SH_RACE_FX.create({ ...ctx, bodies });
    parts.push(fx);

    const areas = windows(people.length);
    const views = people.map((car, i) => ({ car, area: areas[i], camera: new THREE.PerspectiveCamera(60, 1, 0.3, 520), h: car.h, dist: 6, shake: 0, fov: 60, look: 0, at: null }));

    const view = { setCar, fx, THREE, scene, renderer, camera: views[0].camera, views, bodies, areas };
    view.governor = S.createFrameGovernor(resize);
    function resize() {
      // Measured on a TV: three or four pictures at 1080p run at 57 frames a second, at 1.25 megapixels at 60.
      const most = view.governor.pixels(), start = people.length > 2 && most < 2.5e6 ? Math.min(most, 1.25e6) : most;
      S.fit(renderer, views[0].camera, box, view.fixedPixels || start);
      for (const v of views) { v.camera.aspect = box.clientWidth * v.area[2] / Math.max(1, box.clientHeight * v.area[3]); }
    }
    view.resize = resize;
    resize();

    const ground = {};
    function placeCars(dt) {
      const mix = race.mix;
      race.cars.forEach((car, i) => {
        const b = bodies[i], w = car.was;
        let turn = car.h - w.h;
        b.x = w.x + (car.x - w.x) * mix; b.y = w.y + (car.y - w.y) * mix; b.z = w.z + (car.z - w.z) * mix;
        if (Math.abs(turn) > 1) turn = 0;
        b.h = w.h + turn * mix;
        const g = race.track.ground(b.x, b.z, { at: car.at, h: b.h });
        ground.y = g.y;
        const ease = 1 - Math.exp(-dt * 14);
        b.slope += ((car.air ? clamp(car.vy / Math.max(10, car.u), -0.4, 0.3) : g.slope) - b.slope) * ease;
        b.lean += ((car.air ? 0 : g.bank) - b.lean) * ease;
        // The body leans on its springs; the wheels stay on the road.
        b.g.position.set(b.x, b.y, b.z);
        b.g.rotation.set(-b.slope - car.pitch * 1.25, b.h, b.lean + car.roll * 1.35);
        b.g.updateMatrix();
        const { radius, width } = b.size;
        b.spin += car.u * dt / radius;
        E.set(-b.slope, b.h, b.lean, 'YXZ'); Q.setFromEuler(E);
        const s = Math.sin(b.h), c = Math.cos(b.h);
        for (let k = 0; k < 4; k++) {
          const f = k < 2 ? car.spec.front : -car.spec.rear, l = k % 2 ? -0.84 : 0.84;
          P.set(l, radius, f).applyQuaternion(Q).add(b.g.position);
          E.set(b.spin, k < 2 ? car.turn : 0, 0, 'YXZ'); Q2.setFromEuler(E).premultiply(Q);
          wheels.setMatrixAt(i * 4 + k, M.compose(P, Q2, SIZE.set(width, radius, radius)));
          b.feet[k][0] = b.x + s * f + c * l; b.feet[k][1] = b.z + c * f - s * l;
        }
        b.look.update?.(dt, car);
        fx.car(dt, i, car, b, b.feet);
        E.set(-g.slope, b.h, g.bank, 'YXZ'); Q.setFromEuler(E);
        shades.setMatrixAt(i, M.compose(P.set(b.x, ground.y + 0.05, b.z), Q, ONE));
      });
      wheels.instanceMatrix.needsUpdate = shades.instanceMatrix.needsUpdate = true;
    }

    /** Behind the car, looking where it is going: in a drift that shows the car from the side a little. */
    function follow(v, dt) {
      const car = v.car, b = bodies[car.index], split = people.length === 2;
      const travel = car.u > 5 ? b.h + car.drift.angle * 0.62 + car.r * 0.05 : b.h;     // it looks into the turn
      let turn = travel - v.h;
      turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
      v.h += turn * (1 - Math.exp(-dt * (car.u > 5 ? 15 : 6)));
      const fast = clamp(car.u / 58, 0, 1.15);
      // It falls back under power, comes closer under braking, and jumps back on a boost.
      const far = (split ? 6.6 : 5.9) + fast * 1.1 + clamp(car.ax * 0.05, -0.7, 0.8) + (car.boost > 0 ? 0.7 : 0);
      v.dist += (far - v.dist) * (1 - Math.exp(-dt * 5));
      const wantFov = (split ? 66 : 58) + fast * 14 + (car.boost > 0 ? 9 : 0);
      v.fov += (wantFov - v.fov) * (1 - Math.exp(-dt * 4));
      v.shake = Math.max(0, v.shake - dt * 2.6);
      const rough = car.wheels.some(w => w.surface !== 'road') && car.u > 6 && !car.air ? 0.035 : 0, k = v.shake * 0.16 + rough + (car.boost > 0 ? 0.012 : 0);
      const jx = Math.sin(car.clock * 71) * k, jy = Math.sin(car.clock * 93 + 1) * k;
      const s = Math.sin(v.h), c = Math.cos(v.h), up = 2.15 + (split ? 0.35 : 0);
      if (v.at === null) v.at = b.y;
      v.at += (b.y - v.at) * (1 - Math.exp(-dt * 12));       // over bumps the camera floats a little
      const cam = v.camera;
      cam.position.set(b.x - s * v.dist + c * jx, v.at + up - b.slope * v.dist * 0.7 + jy, b.z - c * v.dist - s * jx);
      const g = race.track.ground(cam.position.x, cam.position.z, { at: car.at, h: 0 });
      if (cam.position.y < g.y + 0.7) cam.position.y = g.y + 0.7;
      cam.up.set(c * -car.roll * 0.35, 1, -s * -car.roll * 0.35).normalize();
      cam.lookAt(b.x + s * 5, v.at + 0.95 + b.slope * 5, b.z + c * 5);
      cam.fov = v.fov;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
    }

    view.event = (e, car) => { for (const p of parts) p.event?.(e, car); };
    view.shake = (car, power) => { const v = views.find(x => x.car === car); if (v) v.shake = Math.max(v.shake, power); };
    view.draw = dt => {
      placeCars(dt);
      const now = { race, views, clock: race.clock };
      for (const p of parts) p.update?.(dt, now);
      const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight, many = views.length > 1;
      renderer.setScissorTest(many);
      for (const v of views) {
        follow(v, dt);
        const [l, b, aw, ah] = v.area;
        renderer.setViewport(l * w, b * h, aw * w, ah * h);
        if (many) renderer.setScissor(l * w, b * h, aw * w, ah * h);
        for (const p of parts) p.eachView?.(v);
        renderer.render(scene, v.camera);
      }
    };
    return view;
  }

  window.SH_RACE_VIEW = { createView, windows };
})();
