// Small Hours Racing: the picture. For now the grey test track and one plain car: what is here to stay
// is the split screen, the camera, and how the world is built (few big meshes, colours per vertex).
(function () {
  'use strict';

  const COLORS = [0xfacc15, 0x38bdf8, 0xfb7185, 0x4ade80, 0xa78bfa, 0xfb923c];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /** Where each player's picture goes, as parts of the screen: [left, bottom, width, height]. */
  function windows(n) {
    if (n <= 1) return [[0, 0, 1, 1]];
    if (n === 2) return [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]];
    return [[0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5], [0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5]].slice(0, n);
  }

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

  /** The track in pieces, so that what lies behind a camera is not drawn. */
  function buildTrack(THREE, scene, track) {
    const S = track.samples, PIECE = 48;
    const at = (p, off, up) => [p.x + p.tz * off, p.y + p.bank * clamp(off, -p.half - track.kerb, p.half + track.kerb) + (up || 0), p.z - p.tx * off];
    for (let from = 0; from < track.count; from += PIECE) {
      const m = createMesh(THREE);
      for (let i = from; i < Math.min(track.count, from + PIECE); i++) {
        const p = S[i], q = S[track.wrap(i + 1)], strip = (a, b, color, up) => m.quad(at(p, a, up), at(p, b, up), at(q, b * q.half / p.half || b, up), at(q, a * q.half / p.half || a, up), color);
        const edge = p.half + track.kerb, wall = edge + track.grass, band = Math.floor(i / 4) % 2;
        strip(p.half, -p.half, band ? 0x5b6472 : 0x566070);
        strip(p.half - 0.25, p.half - 0.5, 0xf1f5f9, 0.015); strip(-p.half + 0.5, -p.half + 0.25, 0xf1f5f9, 0.015);
        if (i % 6 < 3) strip(0.14, -0.14, 0xf1f5f9, 0.015);
        const kerb = Math.floor(i / 2) % 2 ? 0xf8fafc : 0xef4444;
        strip(edge, p.half, kerb, 0.03); strip(-p.half, -edge, kerb, 0.03);
        const green = Math.floor(i / 6) % 2 ? 0x6fbf5a : 0x66b452;
        strip(wall + 40, edge, green); strip(-edge, -wall - 40, green);
        // The wall, seen from the road
        const color = Math.floor(i / 4) % 2 ? 0xe2e8f0 : 0x94a3b8;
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
  }

  function buildCar(THREE, color) {
    const m = createMesh(THREE), dark = 0x16213d;
    m.box(0, 0.32, 0, 1.78, 0.42, 4.1, color);
    m.box(0, 0.2, 1.9, 1.84, 0.26, 0.5, dark); m.box(0, 0.2, -1.95, 1.84, 0.3, 0.4, dark);
    m.box(0, 0.74, -0.35, 1.42, 0.46, 1.9, dark); m.box(0, 1.18, -0.42, 1.3, 0.09, 1.5, color);
    m.box(0, 1.02, -1.86, 1.7, 0.08, 0.42, color); m.box(0.6, 0.74, -1.86, 0.08, 0.3, 0.3, dark); m.box(-0.6, 0.74, -1.86, 0.08, 0.3, 0.3, dark);
    m.box(0.62, 0.52, 2.02, 0.36, 0.16, 0.08, 0xfffbe6); m.box(-0.62, 0.52, 2.02, 0.36, 0.16, 0.08, 0xfffbe6);
    m.box(0.62, 0.52, -2.04, 0.4, 0.15, 0.06, 0xef4444); m.box(-0.62, 0.52, -2.04, 0.4, 0.15, 0.06, 0xef4444);
    return m.build();
  }

  function createView(THREE, box, race, people) {
    const S = SH.stage3d, scene = new THREE.Scene();
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    box.appendChild(renderer.domElement);
    scene.background = new THREE.Color(0x8fd3ff);
    scene.fog = new THREE.Fog(0x8fd3ff, 140, 420);
    buildTrack(THREE, scene, race.track);

    // Wheels, shadows and skid marks of all cars are one draw call each.
    const n = race.cars.length, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), E = new THREE.Euler();
    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 14).rotateZ(Math.PI / 2);
    const wheels = new THREE.InstancedMesh(wheelGeo, new THREE.MeshLambertMaterial({ color: 0x1b2133 }), n * 4);
    wheels.frustumCulled = false;
    const shadeGeo = new THREE.PlaneGeometry(2.3, 4.7).rotateX(-Math.PI / 2);
    const shades = new THREE.InstancedMesh(shadeGeo, new THREE.MeshBasicMaterial({ color: 0x0b1530, transparent: true, opacity: 0.34, depthWrite: false }), n);
    shades.frustumCulled = false; shades.renderOrder = 1;
    const SKIDS = 420, skidGeo = new THREE.PlaneGeometry(0.26, 1).rotateX(-Math.PI / 2);
    const skids = new THREE.InstancedMesh(skidGeo, new THREE.MeshBasicMaterial({ color: 0x1b2133, transparent: true, opacity: 0.42, depthWrite: false }), SKIDS);
    skids.frustumCulled = false; skids.renderOrder = 1; skids.count = 0;
    let skidAt = 0;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7a99, 2.6), wheels, shades, skids);
    const puffs = S.createSparkPool(THREE, scene, 48, new THREE.IcosahedronGeometry(0.34, 0), {});

    const bodies = race.cars.map((car, i) => {
      const g = buildCar(THREE, COLORS[i % COLORS.length]);
      g.rotation.order = 'YXZ';
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.5, 7).rotateX(-Math.PI / 2).translate(0, 0, -0.75), new THREE.MeshBasicMaterial({ color: 0x67e8f9 }));
      const flame2 = flame.clone();
      flame.position.set(0.45, 0.4, -2.05); flame2.position.set(-0.45, 0.4, -2.05);
      g.add(flame, flame2);
      scene.add(g);
      return { g, flames: [flame, flame2], marks: [null, null, null, null], spin: 0, x: 0, y: 0, z: 0, h: 0, slope: 0, lean: 0 };
    });

    const areas = windows(people.length);
    const views = people.map((car, i) => ({ car, area: areas[i], camera: new THREE.PerspectiveCamera(60, 1, 0.3, 520), h: car.h, dist: 6, shake: 0, fov: 60, look: 0, dip: 0, at: null }));

    const view = { THREE, scene, renderer, camera: views[0].camera, views, bodies, areas };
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
        b.spin += car.u * dt / 0.36;
        E.set(-b.slope, b.h, b.lean, 'YXZ'); Q.setFromEuler(E);
        const s = Math.sin(b.h), c = Math.cos(b.h);
        for (let k = 0; k < 4; k++) {
          const f = k < 2 ? car.spec.front : -car.spec.rear, l = k % 2 ? -0.84 : 0.84, wheel = car.wheels[k];
          P.set(l, 0.36, f).applyQuaternion(Q).add(b.g.position);
          E.set(b.spin, k < 2 ? car.turn : 0, 0, 'YXZ'); Q2.setFromEuler(E).premultiply(Q);
          wheels.setMatrixAt(i * 4 + k, M.compose(P, Q2, ONE));
          // Skid marks: a strip from the last place of this wheel to the new one
          const wx = b.x + s * f + c * l, wz = b.z + c * f - s * l, last = b.marks[k];
          if (wheel.slide > 0.35 && !car.air && wheel.surface !== 'grass') {
            if (last) {
              const len = Math.hypot(wx - last.x, wz - last.z);
              if (len > 0.7) {
                if (len < 4) {
                  E.set(-b.slope, Math.atan2(wx - last.x, wz - last.z), 0, 'YXZ'); Q2.setFromEuler(E);
                  P.set((wx + last.x) / 2, b.y + 0.045, (wz + last.z) / 2);
                  M.compose(P, Q2, new THREE.Vector3(0.7 + wheel.slide * 0.5, 1, len * 1.04));
                  skids.setMatrixAt(skidAt, M); skidAt = (skidAt + 1) % SKIDS; skids.count = Math.min(SKIDS, skids.count + 1); skids.instanceMatrix.needsUpdate = true;
                }
                last.x = wx; last.z = wz;
              }
            } else b.marks[k] = { x: wx, z: wz };
            if (k > 1 && Math.random() < wheel.slide * dt * 16) puffs.burst(P.set(wx, b.y + 0.3, wz), 0xf1f5f9, 1, 1.2, 1.4, 1.2);
          } else b.marks[k] = null;
          if (wheel.surface === 'grass' && car.u > 8 && Math.random() < dt * 9) puffs.burst(P.set(wx, b.y + 0.2, wz), 0xa3b86c, 1, 1.6, 1.8, 6);
        }
        E.set(-g.slope, b.h, g.bank, 'YXZ'); Q.setFromEuler(E);
        shades.setMatrixAt(i, M.compose(P.set(b.x, ground.y + 0.05, b.z), Q, ONE));
        const on = car.boost > 0, tier = car.drift.tier;
        b.flames.forEach((f, k) => {
          f.visible = on || tier > 0;
          f.scale.setScalar(on ? 1 + Math.sin(car.clock * 70 + k) * 0.18 : 0.32 + tier * 0.08);
          f.material.color.setHex(on ? 0x67e8f9 : [0, 0x67e8f9, 0xfacc15, 0xfb7185][tier]);
        });
      });
      wheels.instanceMatrix.needsUpdate = shades.instanceMatrix.needsUpdate = true;
    }

    /** Behind the car, looking where it is going: in a drift that shows the car from the side a little. */
    function follow(v, dt) {
      const car = v.car, b = bodies[car.index], split = people.length === 2;
      const travel = car.u > 5 ? b.h + car.drift.angle * 0.62 : b.h;
      let turn = travel - v.h;
      turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
      v.h += turn * (1 - Math.exp(-dt * (car.u > 5 ? 7.5 : 4)));
      const fast = clamp(car.u / 58, 0, 1.15);
      // It falls back under power, comes closer under braking, and jumps back on a boost.
      const far = (split ? 6.6 : 5.9) + fast * 1.1 + clamp(car.ax * 0.05, -0.7, 0.8) + (car.boost > 0 ? 0.7 : 0);
      v.dist += (far - v.dist) * (1 - Math.exp(-dt * 5));
      v.dip += ((car.y - b.y) * 0 - v.dip) * dt;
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

    view.shake = (car, power) => { const v = views.find(x => x.car === car); if (v) v.shake = Math.max(v.shake, power); };
    view.draw = dt => {
      placeCars(dt);
      puffs.update(dt);
      const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight, many = views.length > 1;
      renderer.setScissorTest(many);
      for (const v of views) {
        follow(v, dt);
        const [l, b, aw, ah] = v.area;
        renderer.setViewport(l * w, b * h, aw * w, ah * h);
        if (many) renderer.setScissor(l * w, b * h, aw * w, ah * h);
        renderer.render(scene, v.camera);
      }
    };
    return view;
  }

  window.SH_RACE_VIEW = { createView, windows, COLORS };
})();
