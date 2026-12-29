// Small Hours Racing: wheels with a real tyre, rim and hub, for the cars near a camera. Further away cars.js draws its
// simple ones. All four wheels of a car are one mesh, so a car costs one draw call more, and only while it is near.
(function () {
  'use strict';
  const NEAR = 15;         // metres from the camera
  const TYRE = 2, METAL = 3, DARK = 4;

  const VERT = LIGHT => `
    attribute vec2 part; attribute float ao;
    uniform mat4 uWheels[4]; uniform vec3 uRim; uniform float uBlur;
    varying vec3 vColor; varying vec4 vTyre; varying vec3 vLight;
    #include <fog_pars_vertex>
    ${LIGHT}
    void main() {
      mat4 m = uWheels[int(part.x + 0.5)];
      vec4 wp = m * vec4(position, 1.0);
      vec3 n = normalize(mat3(m) * normal), dark = vec3(0.05, 0.06, 0.09);
      float r = length(position.yz), tyre = 1.0 - step(2.5, part.y), metal = step(2.5, part.y) * (1.0 - step(3.5, part.y)), hub = step(4.5, part.y);
      vec3 c = metal > 0.5 ? uRim : hub > 0.5 ? vec3(0.98, 0.63, 0.02) : dark;
      // Turning fast, spokes and gaps run into one another; the lip and the hub do not.
      c = mix(c, mix(dark, uRim, 0.45), uBlur * (1.0 - hub) * (1.0 - tyre) * step(r, 0.735));
      n = normalize(mix(n, normalize(m[0].xyz) * sign(position.x), uBlur * metal * 0.8));
      vec3 v = normalize(cameraPosition - wp.xyz);
      float s = max(dot(reflect(-v, n), SUN), 0.0); s *= s; s *= s; s *= s;
      vLight = lightOn(n) * ao;
      vColor = c * vLight + SKY * (s * 0.7 * (metal + hub) * (1.0 - 0.5 * uBlur));
      vTyre = vec4(position.x, atan(position.y, position.z), tyre, uBlur);
      vec4 mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`;
  const FRAG = `
    precision mediump float;
    varying vec3 vColor; varying vec4 vTyre; varying vec3 vLight;
    #include <fog_pars_fragment>
    void main() {
      // The tread: blocks that run past, until they are only a blur.
      float block = smoothstep(-0.2, 0.2, sin(vTyre.y * 20.0 + step(0.0, vTyre.x) * 3.14)) * smoothstep(0.03, 0.06, abs(vTyre.x)) * step(abs(vTyre.x), 0.38);
      vec3 rubber = vec3(0.016, 0.02, 0.034) + vec3(0.03, 0.035, 0.05) * mix(block, 0.4, vTyre.w * 0.75);
      gl_FragColor = vec4(mix(vColor, rubber * vLight, step(0.5, vTyre.z)), 1.0);
      #include <fog_fragment>
      #include <colorspace_fragment>
    }`;

  /** One car's four wheels: 0 and 2 on the left, 1 and 3 on the right, turned so that the rims look out. */
  function four(THREE, model, size) {
    const n = model.corners.length, pos = [], nor = [], part = [], ao = [], index = [];
    for (let k = 0; k < 4; k++) {
      const s = k % 2 ? -1 : 1;
      for (const c of model.corners) {
        pos.push(s * c.p[0] / size.width, c.p[1] / size.radius, s * c.p[2] / size.radius);
        nor.push(s * c.n[0] / size.width, c.n[1] / size.radius, s * c.n[2] / size.radius);      // the wheel's matrix stretches; this undoes it
        part.push(k, c.kind); ao.push(c.light);
      }
      for (const i of model.faces) index.push(k * n + i);
    }
    const g = new THREE.BufferGeometry();
    for (const [name, list, w] of [['position', pos, 3], ['normal', nor, 3], ['part', part, 2], ['ao', ao, 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, w));
    return g.setIndex(index);
  }

  /** rack: the simple wheels. fine[i] = 1 takes car i's simple wheels out of the picture. */
  function create(THREE, rack, { WHEELS, LIGHT, shader, fine }) {
    const M = window.SH_RACE_MODELS, shapes = {};
    for (const id of Object.keys(WHEELS)) { const model = M?.get('wheel-' + id); if (!model) return null; shapes[id] = model; }
    const made = {}, geometry = id => (made[id] ||= four(THREE, shapes[id], WHEELS[id])), vert = VERT(LIGHT);
    const cars = fine.map(() => {
      const m = shader(THREE, vert, FRAG), at = Array.from({ length: 4 }, () => new THREE.Matrix4()), mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
      m.uniforms.uWheels = { value: at }; m.uniforms.uRim = { value: new THREE.Vector3(1, 1, 1) }; m.uniforms.uBlur = { value: 0 };
      mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false;
      rack.add(mesh);
      return { mesh, at, u: m.uniforms, id: null };
    });
    const set = rack.setMatrixAt;
    rack.setMatrixAt = function (i, matrix) { set.call(rack, i, matrix); cars[i >> 2].at[i & 3].copy(matrix); };
    return {
      on: true,
      wear(i, id, rim, blur) {
        const c = cars[i];
        c.u.uBlur.value = blur;
        if (c.id === id) return;
        c.id = id; c.mesh.geometry = geometry(id); c.u.uRim.value.set(...rim);
      },
      /** Which cars are near this camera, and in front of it. */
      eachView(v, bodies) {
        const eye = v.camera.position, sin = Math.sin(v.h), cos = Math.cos(v.h);
        for (let i = 0; i < cars.length; i++) {
          const b = bodies[i], c = cars[i], dx = b.x - eye.x, dz = b.z - eye.z;
          const near = !!c.id && this.on && dx * dx + dz * dz < NEAR * NEAR && dx * sin + dz * cos > -3;
          c.mesh.visible = near; fine[i] = near ? 1 : 0;
        }
      },
    };
  }

  window.SH_RACE_WHEELS = { create, four, NEAR, KINDS: { TYRE, METAL, DARK } };
})();
