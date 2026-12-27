// Midnight Runner: what every part of the picture is built with. It loads before all the others
// ("0-" in the name): the bend of the road, the haze, the hour of the night, and a small workshop for models.
//
//   const kit = SH_RUNNER_KIT.create(THREE, { scene, renderer, camera, laneW, length })
//
// THE WORLD. The runners stand at z 0 and look along -z; the camera is at z about 10. Nothing drives past by itself:
// the vertex shader moves it by the metres run. `at` is a place on the road in metres from the start, x is to the right.
//
// THE HOUR. The race goes from midnight to sunrise: kit.setTime(0..1) sets what everything shares (sRGB, 0..1):
//   U.uFog  the haze at the horizon      U.uAmb  the light on everything that is not a lamp (1 = as painted)
//   U.uLamp how strong lamps, windows and neon shine (about 1.1 at night, 0.75 at dawn)
// The stops are in HOURS below. Never paint "night" into a colour: paint the thing itself in good light, and uAmb does the night.
//
// THE WORKSHOP. kit.shape() collects many simple bodies into ONE mesh (one draw call) with light and
// contact shade worked out once per corner:
//   const s = kit.shape();
//   s.row(-24)                          what follows belongs together at this z: it wraps round as one thing
//   s.box(w, h, d, x, y, z, '#c0563f', { top: '#e07a55', glow: 0, turn: 0, uv: [u0, v0, u1, v1] })     x, y, z: the middle of its FOOT
//   s.cyl(r0, r1, h, x, y, z, color, { sides: 10, ... })    foot radius, top radius
//   s.ball(r, x, y, z, color, { squash: 1, detail: 1 })
//   s.quad([x,y,z] x 4, color, { glow, uv })                near left, near right, far/top left, far/top right (seen counter-clockwise)
//   s.add(geometry, matrixOrNull, color, opts)              any BufferGeometry
//   opts: glow 0..1 (it is a lamp: uLamp instead of uAmb, and it cuts through the haze), top (colour of what looks up / of the upper end),
//         shade 0..1 (how much darker towards the foot, 0.35 is usual), flat (no light worked out: as painted), both (seen from both sides)
//   s.geometry()
// z in a shape is an absolute z in the loop: rows run from 0 down to -(loop - something).
//
//   kit.scenery(s.geometry(), { loop: kit.LOOP, span: [from, to], map })
//        repeats for ever along the road, but only between the metres from..to. Returns the mesh.
//        With `map` (a canvas texture, kit.paint) the picture is multiplied with the colours; bright spots in the picture shine as lamps.
//   kit.glows(s.geometry(), { loop, span, map })            the same, added to the picture: light cones, halos, puddles. COSTS PIXELS: keep small.
//   kit.thing(geometry, { map })                            ONE mesh that is moved with mesh.position (obstacles, gates): bends with the road
//   kit.thingMat({ map, add, more })                        its material, to share between many
//   kit.paint(w, h, (ctx, art) => {})                       a canvas texture; art.logo and art.mark come later, then it paints again
//   kit.mat(vertex, fragment, { uniforms, opts })           any other shader; BEND is in front of the vertex shader
//
// WHAT A TV CAN DO. Pixels cost, corners do not. One texture read per pixel at most, no light worked out per pixel, no big
// see-through surfaces, no shadow maps, nothing made while the race runs, one draw call per kind of thing. In all at most
// about 130 draw calls and 110,000 triangles in a frame.
(function () {
  'use strict';

  const LOOP = 132;           // the usual length after which the roadside repeats
  const FRONT = 14;           // it wraps round this far behind the runners: behind the camera
  const SEE = 128;            // nothing is seen further away: the haze has taken it
  // The hour of the race, 0 to 1. fog: horizon. amb: light on things. high, mid: the sky above. lamp: strength of lamps.
  const HOURS = [
    { t: 0.00, fog: '#3a2f86', amb: [0.70, 0.70, 1.02], high: '#070b2b', mid: '#1b1d5e', lamp: 1.12, clock: 0 },
    { t: 0.30, fog: '#274a92', amb: [0.62, 0.74, 1.02], high: '#060f2e', mid: '#132a66', lamp: 1.12, clock: 120 },
    { t: 0.58, fog: '#6a3f9a', amb: [0.76, 0.68, 1.00], high: '#12103f', mid: '#3a2a78', lamp: 1.06, clock: 220 },
    { t: 0.80, fog: '#ea7488', amb: [0.96, 0.78, 0.92], high: '#33329a', mid: '#a04c9c', lamp: 0.96, clock: 290 },
    { t: 1.00, fog: '#ffbd86', amb: [1.08, 0.94, 0.86], high: '#4790e6', mid: '#ff9298', lamp: 0.84, clock: 345 },
  ];

  const BEND = `
    uniform vec2 uBend; uniform vec3 uFog, uAmb; uniform float uLamp, uAt, uTime;
    vec3 bend(vec3 w){ float d = max(0.0, -w.z); w.x += d * d * uBend.x; w.y -= d * d * uBend.y; return w; }
    float haze(float z){ float h = smoothstep(22.0, 120.0, -z); return h * (0.55 + 0.45 * h); }
    float loopZ(float z, float len, float front){ return front - mod(front - z - uAt, len); }`;

  /** The four parts of the city, in metres of this race. Each part's scenery is in tv-lib/district-<id>.js. */
  const PARTS = [
    { id: 'market', name: 'Night Market', share: 0 },
    { id: 'harbour', name: 'Harbour', share: 0.27 },
    { id: 'skyway', name: 'Skyway', share: 0.54 },
    { id: 'sunrise', name: 'Sunrise Park', share: 0.80 },
  ];
  function districts(length) {
    return PARTS.map((p, i) => ({
      id: p.id, name: p.name, from: i ? Math.round(p.share * length / 12) * 12 : -400,
      to: i + 1 < PARTS.length ? Math.round(PARTS[i + 1].share * length / 12) * 12 : length + 4000,
    }));
  }

  function create(THREE, { scene, renderer, camera, laneW, length }) {
    const S = SH.stage3d, owned = [], strips = [];
    const srgb = hex => new THREE.Color(hex).convertLinearToSRGB();
    const U = {
      uBend: { value: new THREE.Vector2(0, 0.0005) }, uAt: { value: 0 }, uTime: { value: 0 }, uPx: { value: 1 },
      uFog: { value: new THREE.Vector3() }, uAmb: { value: new THREE.Vector3(1, 1, 1) }, uLamp: { value: 1 },
      uHigh: { value: new THREE.Vector3() }, uMid: { value: new THREE.Vector3() }, uHour: { value: 0 },
    };
    const stops = HOURS.map(h => ({ ...h, fog: srgb(h.fog), high: srgb(h.high), mid: srgb(h.mid) }));
    const kit = {
      THREE, scene, renderer, camera, laneW, length, U, BEND, LOOP, FRONT, SEE, srgb, HALF: laneW * 2.5,
      aniso: Math.min(4, renderer.capabilities.getMaxAnisotropy()), rand: seed => S.seeded(seed), BRAND: S.BRAND, FAN: S.FAN,
      districts: districts(length), hour: 0, clock: 0,
      own(x) { owned.push(x); return x; },
      dispose() { for (const x of owned) x.dispose(); },
    };

    const blend = (a, b, k, into) => into.set(a.r + (b.r - a.r) * k, a.g + (b.g - a.g) * k, a.b + (b.b - a.b) * k);
    kit.setTime = t => {
      const h = Math.max(0, Math.min(1, t));
      let i = 1;
      while (i < stops.length - 1 && stops[i].t < h) i++;
      const a = stops[i - 1], b = stops[i], k = (h - a.t) / (b.t - a.t);
      blend(a.fog, b.fog, k, U.uFog.value); blend(a.high, b.high, k, U.uHigh.value); blend(a.mid, b.mid, k, U.uMid.value);
      U.uAmb.value.set(a.amb[0] + (b.amb[0] - a.amb[0]) * k, a.amb[1] + (b.amb[1] - a.amb[1]) * k, a.amb[2] + (b.amb[2] - a.amb[2]) * k);
      U.uLamp.value = a.lamp + (b.lamp - a.lamp) * k;
      U.uHour.value = kit.hour = h;
      kit.clock = a.clock + (b.clock - a.clock) * k;    // minutes after midnight
    };

    // --- Materials
    kit.mat = (vertex, fragment, extra) => new THREE.ShaderMaterial({
      uniforms: { ...U, ...(extra && extra.uniforms) }, vertexShader: BEND + vertex, fragmentShader: fragment, ...(extra && extra.opts),
    });
    const HEAD = 'attribute vec3 tint; attribute float glow; varying mediump vec3 vC; varying mediump vec4 vF;';
    // vC: the light on it. vF: the haze's colour times its share, and what is left of the thing.
    const PAINT = `
      void paint(float z){ float h = haze(z) * (1.0 - 0.45 * glow); vC = tint * mix(uAmb, vec3(uLamp), glow) * (1.0 - h); vF = vec4(uFog * h, 1.0 - h); }`;
    const PLAIN = 'varying mediump vec3 vC; varying mediump vec4 vF; void main(){ gl_FragColor = vec4(vC + vF.rgb, 1.0); }';
    // In a picture whatever is bright shines by itself, whatever the hour.
    const mapped = cut => `uniform sampler2D map; varying vec2 vUv; varying mediump vec3 vC; varying mediump vec4 vF; void main(){ mediump vec4 t = texture2D(map, vUv); ${cut ? 'if (t.a < 0.5) discard; ' : ''}
      mediump float b = max(t.r, max(t.g, t.b)); b = clamp(b * 4.0 - 2.9, 0.0, 1.0); gl_FragColor = vec4(t.rgb * mix(vC, vF.aaa, b) + vF.rgb, 1.0); }`;
    const ADD = 'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }';
    const ADD_MAP = 'uniform sampler2D map; varying vec2 vUv; varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC * texture2D(map, vUv).rgb, 1.0); }';
    const ADD_OPTS = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending };

    const strip = (o, frag, opts) => {
      const len = (o.loop || LOOP).toFixed(1), front = (o.front || FRONT).toFixed(1), add = opts === ADD_OPTS;
      return kit.mat(`${HEAD} attribute float row; uniform vec2 uSpan; ${o.map ? 'varying vec2 vUv;' : ''} ${PAINT}
        void main(){ ${o.map ? 'vUv = uv;' : ''} float z = loopZ(row, ${len}, ${front}), at = uAt - z;
        if (at < uSpan.x || at >= uSpan.y || z < -${SEE + 24}.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vC = vec3(0.0); vF = vec4(0.0); return; }
        z += position.z - row; paint(z); ${add ? 'vC = tint * uLamp * (1.0 - haze(z));' : ''}
        gl_Position = projectionMatrix * viewMatrix * vec4(bend(vec3(position.xy, z)), 1.0); }`,
      frag, { uniforms: { uSpan: { value: new THREE.Vector2(...(o.span || [-1e5, 1e5])) }, ...(o.map && { map: { value: o.map } }) }, opts });
    };
    const addStrip = (geometry, material, o, order) => {
      const m = new THREE.Mesh(geometry, material);
      m.frustumCulled = false;             // the shader moves it, so its own bounds mean nothing
      m.renderOrder = order;
      scene.add(m);
      strips.push({ m, from: o.span ? o.span[0] : -1e5, to: o.span ? o.span[1] : 1e5 });
      return m;
    };
    kit.scenery = (geometry, o = {}) => addStrip(geometry, strip(o, o.map ? mapped(o.cut) : PLAIN, { side: o.both ? THREE.DoubleSide : THREE.FrontSide }), o, o.order ?? 2);
    kit.glows = (geometry, o = {}) => addStrip(geometry, strip(o, o.map ? ADD_MAP : ADD, ADD_OPTS), o, o.order ?? 5);

    kit.thingMat = (o = {}) => kit.mat(`${HEAD} ${o.map ? 'varying vec2 vUv;' : ''} ${PAINT}
      void main(){ ${o.map ? 'vUv = uv;' : ''} vec4 w = modelMatrix * vec4(position, 1.0); paint(w.z); ${o.add ? 'vC = tint * uLamp * (1.0 - haze(w.z));' : 'vC *= 1.0 + 0.12 * vF.a;'}
      gl_Position = projectionMatrix * viewMatrix * vec4(bend(w.xyz), 1.0); }`,
    o.add ? (o.map ? ADD_MAP : ADD) : o.map ? mapped(o.cut) : PLAIN,
    { uniforms: o.map ? { map: { value: o.map } } : undefined, opts: o.add ? ADD_OPTS : { side: o.both ? THREE.DoubleSide : THREE.FrontSide } });
    kit.thing = (geometry, o = {}) => {
      const m = new THREE.Mesh(geometry, o.material || kit.thingMat(o));
      m.frustumCulled = false;
      m.renderOrder = o.order ?? (o.add ? 5 : 0);
      scene.add(m);
      return m;
    };
    kit.paint = (w, h, draw) => {
      const t = kit.own(S.canvasTexture(THREE, w, h, draw));
      t.colorSpace = THREE.NoColorSpace;   // shown as painted, no conversion per pixel
      t.anisotropy = kit.aniso;
      return t;
    };

    // --- The workshop
    const KEY = new THREE.Vector3(-0.42, 0.72, 0.55).normalize();
    kit.shape = () => {
      const P = [], T = [], G = [], R = [], UV = [], I = [], n = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Color(), m3 = new THREE.Matrix3(), m4 = new THREE.Matrix4();
      const e = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3();
      let row = 0;
      const s = {
        row(z) { row = z; return s; },
        add(g, matrix, color, o = {}) {
          const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, first = P.length / 3, base = srgb(color || '#ffffff'), top = srgb(o.top || color || '#ffffff');
          const glow = o.glow || 0, shade = o.shade ?? 0.35;
          if (matrix) m3.getNormalMatrix(matrix);
          let lo = Infinity, hi = -Infinity;
          for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); if (matrix) v.applyMatrix4(matrix); P.push(v.x, v.y, v.z); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); }
          for (let i = 0; i < pos.count; i++) {
            const y = P[(first + i) * 3 + 1], k = hi > lo ? (y - lo) / (hi - lo) : 1;
            if (nor) { n.fromBufferAttribute(nor, i); if (matrix) n.applyMatrix3(m3).normalize(); } else n.set(0, 1, 0);
            up.copy(top); c.copy(base).lerp(up, o.top ? Math.max(n.y > 0.7 ? 1 : 0, k * 0.55) : 0);
            if (!glow && !o.flat) {
              // Soft light from the upper left, a little sky from above, darker towards the foot
              const d = Math.max(0, n.dot(KEY)), l = (0.56 + 0.5 * d + 0.12 * Math.max(0, n.y)) * (1 - shade * (1 - Math.min(1, k * 1.6)) * (n.y > 0.7 ? 0 : 1));
              c.multiplyScalar(l);
              c.b += 0.035 * (1 - d);
            }
            T.push(c.r, c.g, c.b); G.push(glow); R.push(row);
            const uu = uv ? uv.getX(i) : 0, vv = uv ? uv.getY(i) : 0;
            if (o.uv) UV.push(o.uv[0] + (o.uv[2] - o.uv[0]) * uu, o.uv[1] + (o.uv[3] - o.uv[1]) * vv); else UV.push(uu, vv);
          }
          const idx = g.index;
          for (let i = 0; i < (idx ? idx.count : pos.count); i++) I.push(first + (idx ? idx.getX(i) : i));
          if (o.both) for (let i = 0, k = I.length, len = idx ? idx.count : pos.count; i < len; i += 3) I.push(I[k - len + i], I[k - len + i + 2], I[k - len + i + 1]);
          return s;
        },
        place(g, x, y, z, color, o = {}) {
          e.set(o.tilt || 0, o.turn || 0, o.roll || 0, 'YXZ');
          const out = s.add(g, m4.compose(at.set(x, y, z), q.setFromEuler(e), one), color, o);
          g.dispose();
          return out;
        },
        box(w, h, d, x, y, z, color, o) { return s.place(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), x, y, z, color, o); },
        cyl(r0, r1, h, x, y, z, color, o = {}) { return s.place(new THREE.CylinderGeometry(r1, r0, h, o.sides || 10, 1, !!o.open).translate(0, h / 2, 0), x, y, z, color, o); },
        ball(r, x, y, z, color, o = {}) { return s.place(new THREE.IcosahedronGeometry(r, o.detail ?? 1).scale(1, o.squash || 1, 1), x, y, z, color, o); },
        quad(p, color, o = {}) {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3));
          g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
          g.setIndex([0, 1, 2, 2, 1, 3]);
          g.computeVertexNormals();
          s.add(g, null, color, o);
          g.dispose();
          return s;
        },
        count: () => I.length / 3,
        geometry() {
          const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute;
          g.setAttribute('position', new F(P, 3)); g.setAttribute('tint', new F(T, 3)); g.setAttribute('glow', new F(G, 1)); g.setAttribute('row', new F(R, 1)); g.setAttribute('uv', new F(UV, 2));
          g.setIndex(I);
          return kit.own(g);
        },
      };
      return s;
    };

    let bendX = 0;
    /** dz: metres since the last frame. Only the parts of the city that can be seen are drawn. */
    kit.update = (dt, distance) => {
      U.uTime.value += dt;
      U.uAt.value = distance;
      U.uPx.value = renderer.domElement.height / 1080;
      // Long, gentle bends: the road swings left and right and rolls over low hills.
      bendX = Math.sin(distance * 0.0065) * 0.00075;
      U.uBend.value.set(bendX, 0.00048 + Math.sin(distance * 0.0041) * 0.00028);
      for (let i = 0; i < strips.length; i++) { const s = strips[i]; s.m.visible = s.from < distance + SEE + 24 && s.to > distance - FRONT; }
    };
    /** Everything at once, for the frame that takes it to the graphics chip. */
    kit.warm = on => { if (on) for (const s of strips) s.m.visible = true; };
    kit.setTime(0);
    return kit;
  }

  window.SH_RUNNER_KIT = { create, districts, HOURS, PARTS };
  window.SH_RUNNER_DISTRICTS = window.SH_RUNNER_DISTRICTS || {};
})();
