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
//   s.quads([[a, b, c, d], ...], color, opts)               many such faces as one body; quick
//   s.add(geometry, matrixOrNull, color, opts)              any BufferGeometry
//   opts: glow 0..1 (it is a lamp: uLamp instead of uAmb, and it cuts through the haze), top (colour of what looks up / of the upper end),
//         shade 0..1 (how much darker towards the foot, 0.35 is usual), flat (no light worked out: as painted), both (seen from both sides)
//   s.geometry()
// z in a shape is an absolute z in the loop: rows run from 0 down to -(loop - something).
//
//   kit.scenery(s.geometry(), { loop: kit.LOOP, span: [from, to], map })
//        repeats for ever along the road, but only between the metres from..to. Returns the mesh.
//        A loop much longer than what can be seen costs no more than a short one: only the rows in sight are sent, nearest first
//        (all: true sends everything, for a shader that puts rows elsewhere).
//        With `map` (a canvas texture, kit.paint) the picture is multiplied with the colours; bright spots in the picture shine as lamps.
//   kit.glows(s.geometry(), { loop, span, map })            the same, added to the picture: light cones, halos, puddles. COSTS PIXELS: keep small.
//   kit.thing(geometry, { map })                            ONE mesh that is moved with mesh.position (obstacles, gates): bends with the road
//   kit.thingMat({ map, add, more })                        its material, to share between many
//   kit.paint(w, h, (ctx, art) => {}, plain)                a canvas texture; art.logo and art.mark come later, then it paints again.
//                                                           plain: no words in it, so a TV may read it in the cheapest way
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
    { t: 0.58, fog: '#3f4a9e', amb: [0.68, 0.72, 1.02], high: '#0a1040', mid: '#2a3080', lamp: 1.10, clock: 220 },
    { t: 0.74, fog: '#6660b0', amb: [0.82, 0.77, 0.98], high: '#182470', mid: '#5a4a9e', lamp: 1.06, clock: 260 },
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
    { id: 'market', name: trKey('Night Market'), share: 0 },
    { id: 'harbour', name: trKey('Harbour'), share: 0.27 },
    { id: 'skyway', name: trKey('Skyway'), share: 0.54 },
    { id: 'sunrise', name: trKey('Sunrise Park'), share: 0.80 },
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
      // A flat texture read counts double or more on a TV chip: there only pictures with words get a second one.
      tv: S.lowPower, aniso: Math.min(S.lowPower ? 2 : 4, renderer.capabilities.getMaxAnisotropy()), rand: seed => S.seeded(seed), BRAND: S.BRAND, FAN: S.FAN,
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
    /** Sorts the triangles by the metre of their row, twice in a row, so that any stretch of the loop is one piece of the list. */
    const inRows = (geometry, loop, front) => {
      const see = SEE + 24 + front, cells = Math.ceil(loop);
      if (loop < see + 20) return null;
      const rows = geometry.attributes.row.array, index = geometry.index ? geometry.index.array : rows.map((_, i) => i), n = index.length, first = new Uint32Array(cells + 1), cell = new Uint16Array(n / 3);
      for (let i = 0, t = 0; i < n; i += 3, t++) { const m = -rows[index[i]] % loop, c = Math.min(cells - 1, Math.floor(m < 0 ? m + loop : m)); cell[t] = c; first[c + 1] += 3; }
      for (let c = 0; c < cells; c++) first[c + 1] += first[c];
      const next = first.slice(), out = new Uint32Array(n * 2);
      for (let t = 0; t < cell.length; t++) { const k = next[cell[t]]; next[cell[t]] = k + 3; for (let j = 0; j < 3; j++) out[k + j] = out[n + k + j] = index[t * 3 + j]; }
      geometry.setIndex(new THREE.BufferAttribute(out, 1));
      return { geometry, first, n, cells, loop, front, see: Math.ceil(see) + 2 };
    };
    const showRows = (r, at) => {
      const m = (at - r.front) % r.loop, a = Math.max(0, Math.floor(m < 0 ? m + r.loop : m) - 1), b = a + r.see, from = r.first[a];
      r.geometry.setDrawRange(from, b >= a + r.cells ? r.n : (b < r.cells ? r.first[b] : r.n + r.first[b - r.cells]) - from);
    };
    const addStrip = (geometry, material, o, order) => {
      const m = new THREE.Mesh(geometry, material);
      m.frustumCulled = false;             // the shader moves it, so its own bounds mean nothing
      m.renderOrder = order;
      scene.add(m);
      strips.push({ m, from: o.span ? o.span[0] : -1e5, to: o.span ? o.span[1] : 1e5, rows: o.all ? null : inRows(geometry, o.loop || LOOP, o.front || FRONT) });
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
    kit.paint = (w, h, draw, plain) => {
      const t = kit.own(S.canvasTexture(THREE, w, h, draw));
      t.colorSpace = THREE.NoColorSpace;   // shown as painted, no conversion per pixel
      t.anisotropy = plain && kit.tv ? 1 : kit.aniso;
      return t;
    };

    // --- The workshop
    const KEY = new THREE.Vector3(-0.42, 0.72, 0.55).normalize();
    const seen = new Map(), shared = hex => { let c = seen.get(hex); if (!c) seen.set(hex, c = srgb(hex)); return c; };
    kit.shape = () => {
      const P = [], T = [], G = [], R = [], UV = [], I = [], n = new THREE.Vector3(), v = new THREE.Vector3(), m3 = new THREE.Matrix3(), m4 = new THREE.Matrix4();
      const e = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3();
      let row = 0;
      // One body's colours, and a corner of it: soft light from the upper left, a little sky from above, darker towards the foot
      let br, bg, bb, tr, tg, tb, two, low, high, shade, glow, plain, rect;
      const begin = (color, o, lo, hi) => {
        const b = shared(color || '#ffffff'), t = shared(o.top || color || '#ffffff');
        br = b.r; bg = b.g; bb = b.b; tr = t.r; tg = t.g; tb = t.b; two = !!o.top; low = lo; high = hi; shade = o.shade ?? 0.35; glow = o.glow || 0; plain = !!(glow || o.flat); rect = o.uv;
      };
      const corner = (y, nx, ny, nz, uu, vv) => {
        const k = high > low ? (y - low) / (high - low) : 1, m = two ? Math.max(ny > 0.7 ? 1 : 0, k * 0.55) : 0;
        let r = br + (tr - br) * m, g = bg + (tg - bg) * m, b = bb + (tb - bb) * m;
        if (!plain) {
          const d = Math.max(0, nx * KEY.x + ny * KEY.y + nz * KEY.z), l = (0.56 + 0.5 * d + 0.12 * Math.max(0, ny)) * (1 - shade * (1 - Math.min(1, k * 1.6)) * (ny > 0.7 ? 0 : 1));
          r *= l; g *= l; b = b * l + 0.035 * (1 - d);
        }
        T.push(r, g, b); G.push(glow); R.push(row);
        if (rect) UV.push(rect[0] + (rect[2] - rect[0]) * uu, rect[1] + (rect[3] - rect[1]) * vv); else UV.push(uu, vv);
      };
      const s = {
        row(z) { row = z; return s; },
        add(g, matrix, color, o = {}) {
          const pos = g.attributes.position.array, nor = g.attributes.normal && g.attributes.normal.array, uv = g.attributes.uv && g.attributes.uv.array, first = P.length / 3, count = pos.length / 3;
          let lo = Infinity, hi = -Infinity;
          if (matrix) m3.getNormalMatrix(matrix);
          for (let i = 0; i < pos.length; i += 3) { v.set(pos[i], pos[i + 1], pos[i + 2]); if (matrix) v.applyMatrix4(matrix); P.push(v.x, v.y, v.z); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); }
          begin(color, o, lo, hi);
          for (let i = 0; i < count; i++) {
            if (nor) { n.set(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); if (matrix) n.applyMatrix3(m3).normalize(); } else n.set(0, 1, 0);
            corner(P[(first + i) * 3 + 1], n.x, n.y, n.z, uv ? uv[i * 2] : 0, uv ? uv[i * 2 + 1] : 0);
          }
          const idx = g.index;
          for (let i = 0; i < (idx ? idx.count : count); i++) I.push(first + (idx ? idx.getX(i) : i));
          if (o.both) for (let i = 0, k = I.length, len = idx ? idx.count : count; i < len; i += 3) I.push(I[k - len + i], I[k - len + i + 2], I[k - len + i + 1]);
          return s;
        },
        /** Flat faces as one body, dark at its foot: [near left, near right, far/top left, far/top right] each; a triangle has its last corner
         *  twice. They go straight into the lists: a geometry for each of thousands took most of the time a street needs. */
        quads(list, color, o = {}) {
          let lo = Infinity, hi = -Infinity;
          for (const f of list) for (const p of f) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
          begin(color, o, lo, hi);
          for (const [a, b, c, d] of list) {
            const first = P.length / 3, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2], ex = d[0] - b[0], ey = d[1] - b[1], ez = d[2] - b[2], fx = c[0] - b[0], fy = c[1] - b[1], fz = c[2] - b[2];
            let nx = uy * wz - uz * wy + ey * fz - ez * fy, ny = uz * wx - ux * wz + ez * fx - ex * fz, nz = ux * wy - uy * wx + ex * fy - ey * fx;
            const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= len; ny /= len; nz /= len;
            P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
            corner(a[1], nx, ny, nz, 0, 0); corner(b[1], nx, ny, nz, 1, 0); corner(c[1], nx, ny, nz, 0, 1); corner(d[1], nx, ny, nz, 1, 1);
            I.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
            if (o.both) I.push(first, first + 2, first + 1, first + 2, first + 3, first + 1);
          }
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
          return s.quads([p], color, o);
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
      for (let i = 0; i < strips.length; i++) { const s = strips[i]; s.m.visible = s.from < distance + SEE + 24 && s.to > distance - FRONT; if (s.rows && s.m.visible) showRows(s.rows, distance); }
    };
    /** Everything at once, for the frame that takes it to the graphics chip. */
    kit.warm = on => { if (on) for (const s of strips) s.m.visible = true; };
    kit.setTime(0);
    return kit;
  }

  window.SH_RUNNER_KIT = { create, districts, HOURS, PARTS };
  window.SH_RUNNER_DISTRICTS = window.SH_RUNNER_DISTRICTS || {};
})();
