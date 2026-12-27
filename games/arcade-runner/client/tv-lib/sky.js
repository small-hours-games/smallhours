// Midnight Runner: the sky over the race and everything too far away to run to, from midnight to sunrise.
//
// Nothing here is a place in the world. Every corner is a direction seen from the camera: how far to the side (az) and how
// far above the end of the road (h), both in radians. So the skyline always stands on the road's horizon: when the road
// bends or rolls over a hill, its end moves in the picture, and the far city, the clouds and the stars drift with it, each a
// little less than the one in front of it.
//
// skyAt() in the shader below is the sky's colour in any direction. The dome paints it, and everything else fades into it
// (the halo's rim, a skyline that comes or goes), so no edge shows and hardly anything has to be see-through.
// Below the horizon and just above it the sky is exactly uFog: the colour in which the road ends.
//
// Draw calls: dome, clouds, skyline, and moon + stars by night or sun + birds at dawn. All colours are worked out per corner.
(function () {
  'use strict';

  const D = Math.PI / 180, SUN_FROM = 0.72, NIGHT_TO = 0.8, END = 125;      // END: metres to where the road is lost in the haze
  const DRIFT = { stars: 0.45, moon: 0.5, sky: 0.7, cloud: 0.62, far: 0.8, mid: 0.9, near: 1 };
  // How near things are to the camera in the depth picture (0.9977 is 160 m, 1 is the end of what is drawn).
  const DEPTH = { near: 0.9980, mid: 0.9984, far: 0.9988, bird: 0.99895, cloud: 0.9992, disc: 0.99972, halo: 0.9998, star: 0.9999, dome: 0.99998 };

  // What only the far things need, at the same hours as HOURS in 0-kit.js.
  //   far, near: the skyline's back and front rows    edge: light on roofs and ridges
  //   dark, under, rim: a cloud's body, its underside lit from the horizon, its edge towards the moon or the sun
  //   glow: the colour round the place where the sun comes up; sun: how strong that is
  //   band: how strong the first warm light over the roofs is, all along the horizon. It makes blue houses stand out before dawn
  const LOOK = [
    { t: 0.00, far: '#2f2a7c', near: '#15164a', edge: '#6d7ce4', dark: '#24286c', under: '#4d3f9e', rim: '#a9b8ff', glow: '#5a4ab8', sun: 0, band: 0 },
    { t: 0.30, far: '#1f3d82', near: '#0d1d50', edge: '#5b98e6', dark: '#1b3070', under: '#2e5fa8', rim: '#a4d0ff', glow: '#3d78c8', sun: 0, band: 0 },
    { t: 0.58, far: '#33408f', near: '#121a4c', edge: '#a99cf0', dark: '#28307c', under: '#9a62a8', rim: '#c0c0ff', glow: '#d0709a', sun: 0.35, band: 0.5 },
    { t: 0.74, far: '#5a5aa6', near: '#262a66', edge: '#ffb49a', dark: '#4a4590', under: '#f08a86', rim: '#ffd0c0', glow: '#ff9a70', sun: 0.7, band: 0.85 },
    { t: 0.80, far: '#a5568e', near: '#54306f', edge: '#ffab8c', dark: '#75489c', under: '#ff8a80', rim: '#ffc0b4', glow: '#ffa262', sun: 0.85, band: 0.3 },
    { t: 1.00, far: '#dc8a82', near: '#955a84', edge: '#ffe39c', dark: '#b983ba', under: '#ffc583', rim: '#fff2d2', glow: '#ffc766', sun: 1, band: 0 },
  ];
  const COLORS = ['far', 'near', 'edge', 'dark', 'under', 'rim', 'glow'];

  function create(THREE, kit) {
    const { scene } = kit, F32 = THREE.Float32BufferAttribute, V3 = THREE.Vector3, V4 = THREE.Vector4;
    const own = {
      uFar: { value: new V3() }, uNear: { value: new V3() }, uEdge: { value: new V3() }, uDark: { value: new V3() }, uUnder: { value: new V3() }, uRim: { value: new V3() }, uGlow: { value: new V3() },
      uSun: { value: new V4(0, -0.2, 0, 0) },                // where it is (az, h), how strong its glow, how strong its rays
      uMoon: { value: new V4(0.2, 0.2, 1, 1) },              // where it is, how strong, size
      uBand: { value: 0 }, uStars: { value: 1 }, uShoot: { value: new V4(0, 0, 0, 0) }, uShootT: { value: -1 },
      uPart: { value: new V4(1, 0, 0, 0) },                  // how much of each district's skyline is there
      uGone: { value: new V4(0, 0, 0, 0) },                  // how far we are through each: it comes nearer and slides apart
    };
    const looks = LOOK.map(l => { const o = { t: l.t, sun: l.sun, band: l.band }; for (const c of COLORS) o[c] = kit.srgb(l[c]); return o; });
    const into = COLORS.map(c => own['u' + c[0].toUpperCase() + c.slice(1)].value);

    const SKY = `
      uniform vec3 uHigh, uMid, uGlow; uniform vec4 uSun; uniform float uStars, uBand; varying mediump vec3 vC;
      vec2 roadEnd(){ return vec2(${(END * END).toFixed(1)} * uBend.x - cameraPosition.x, -cameraPosition.y - ${(END * END).toFixed(1)} * uBend.y) / (${END.toFixed(1)} + cameraPosition.z); }
      vec3 skyAt(vec2 p){
        vec3 c = mix(uFog, uMid, smoothstep(0.012, 0.23, p.y)); c = mix(c, uHigh, smoothstep(0.15, 0.6, p.y));
        float low = (p.y - 0.10) * 13.0; c = mix(c, vec3(1.0, 0.60, 0.46), uBand * exp(-low * low) * smoothstep(0.0, 0.07, p.y));
        float way = p.y - 0.34 + 0.42 * p.x; c += vec3(0.15, 0.13, 0.27) * uStars * exp(-way * way * 70.0) * smoothstep(0.12, 0.4, p.y) * (0.75 + 0.25 * sin(p.x * 13.0 + p.y * 9.0));   // the Milky Way
        vec2 q = p - uSun.xy; q.x *= 0.72; float d = dot(q, q);
        float g = 0.62 * exp(-d * 26.0) + 0.38 * exp(-d * 5.0);
        return mix(c, uGlow, g * uSun.z * smoothstep(-0.004, 0.06, p.y)); }
      // p: az and h of this corner; k: how much it drifts with the road. Returns the same place as skyAt wants it.
      vec2 put(vec2 p, float k, float depth){
        vec2 e = roadEnd(); float az = p.x + e.x * k, el = min(1.5707, e.y + p.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + 100.0 * vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el)), 1.0);
        gl_Position.z = gl_Position.w * depth;
        return vec2(az - e.x * ${DRIFT.sky.toFixed(2)}, p.y); }`;
    const SOLID = 'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }';
    const f = n => n.toFixed(6);
    const add = (name, attrs, index, vertex, order, opts) => {
      const g = kit.own(new THREE.BufferGeometry());
      for (const k in attrs) g.setAttribute(k, new F32(attrs[k][1], attrs[k][0]));
      g.setIndex(index);
      const m = new THREE.Mesh(g, kit.own(kit.mat(SKY + vertex, SOLID, { uniforms: own, opts: { side: THREE.DoubleSide, ...opts } })));
      m.frustumCulled = false;
      m.renderOrder = order;               // after the solid things of the city: only what is left of the picture is painted
      m.name = name;
      scene.add(m);
      return m;
    };

    // --- The dome: fine rows near the horizon, fine columns in front
    const dome = (() => {
      const rows = [-80, -14, 0, 1.5, 3, 4.5, 6, 8, 10, 12.5, 15, 18, 21, 25, 30, 37, 48, 66, 100], cols = [], P = [], I = [];
      for (let a = -60; a <= 60; a += 4) cols.push(a);
      for (const a of [80, 110, 145, 180, 215, 250, 280, 300]) cols.push(a);
      for (const h of rows) for (const a of cols) P.push(a * D, h * D, 0);
      for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < cols.length - 1; c++) { const i = r * cols.length + c, j = i + cols.length; I.push(i, i + 1, j, j, i + 1, j + 1); }
      return add('dome', { position: [3, P] }, I, `void main(){ vC = skyAt(put(position.xy, ${DRIFT.sky.toFixed(2)}, ${f(DEPTH.dome)})); }`, 4.5, { depthWrite: false });
    })();

    // --- The moon: the Smallhours crescent in a soft halo
    const moon = (() => {
      const P = [], K = [], I = [], R = 2.75 * D, N = 30, rings = [0, 1.05, 1.5, 2.2, 3.2, 4.6];
      for (const r of rings) for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2; P.push(Math.cos(a) * r * R, Math.sin(a) * r * R, DEPTH.halo); K.push(0, r / 4.6); }
      for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < N; i++) { const a = r * (N + 1) + i, b = a + N + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
      // The rest of the moon, just seen, and the crescent on it: two arcs between the same two points
      let o = P.length / 3;
      P.push(0, 0, DEPTH.disc + 0.00002); K.push(1, 0);
      for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2; P.push(Math.cos(a) * R, Math.sin(a) * R, DEPTH.disc + 0.00002); K.push(1, 1); if (i) I.push(o, o + i, o + i + 1); }
      o = P.length / 3;
      const cx = 0.47, cy = 0.4, cut = 0.84, dist = Math.hypot(cx, cy), axis = Math.atan2(cy, cx);
      const A = Math.acos((dist * dist + 1 - cut * cut) / (2 * dist)), B = Math.acos((dist * dist + cut * cut - 1) / (2 * dist * cut)), M = 28;
      for (let i = 0; i <= M; i++) {
        const k = i / M, a = axis + A + (Math.PI * 2 - 2 * A) * k, b = axis + Math.PI - (Math.PI - B) + (2 * Math.PI - 2 * B) * k;
        P.push(Math.cos(a) * R, Math.sin(a) * R, DEPTH.disc, (cx + Math.cos(b) * cut) * R, (cy + Math.sin(b) * cut) * R, DEPTH.disc);
        K.push(2, 0, 2, 1);
        if (i) { const j = o + i * 2; I.push(j - 2, j - 1, j, j, j - 1, j + 1); }
      }
      return add('moon', { position: [3, P], kind: [2, K] }, I, `attribute vec2 kind; uniform vec4 uMoon;
        void main(){ vec2 at = put(uMoon.xy + position.xy * uMoon.w, ${DRIFT.moon.toFixed(2)}, position.z); vec3 c = skyAt(at);
          float h = 1.0 - min(1.0, length(position.xy) / ${f(4.6 * R)}); h = h * h * (0.35 + 0.65 * h);
          c += vec3(0.40, 0.44, 0.78) * h * (kind.x > 0.5 ? 0.22 : 0.85) * uMoon.z * smoothstep(0.0, 0.05, at.y);
          if (kind.x > 1.5) c = mix(c, mix(vec3(1.0, 0.97, 0.86), vec3(1.0, 0.86, 0.56), kind.y), uMoon.z * smoothstep(-0.01, 0.04, at.y));
          else if (kind.x > 0.5) c += vec3(0.02, 0.03, 0.07) * uMoon.z;
          vC = c; }`, 4.2);
    })();

    // --- The sun with its rays. One solid disc of rings: each corner is the sky's colour and the light on top of it.
    const sun = (() => {
      const P = [], K = [], I = [], R = 5 * D, rings = [0, 0.97, 1.0, 1.12, 1.5, 2.2, 3.4, 5.4], ray = [], N = 72, rnd = kit.rand(5);
      for (let i = 0; i < N / 4; i++) { const s = 0.55 + 0.45 * rnd(); ray.push(0, s, s, 0); }        // dark, bright, bright, dark: soft-edged wedges
      ray.push(ray[0]);
      rings.forEach((r, n) => { for (let i = 0; i <= N; i++) { P.push(i / N * Math.PI * 2, r * R, n <= 1 ? 1 : 0); K.push(ray[i], Math.min(1, Math.max(0, r - 1) / 4.4)); } });
      for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < N; i++) { const a = r * (N + 1) + i, b = a + N + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
      return add('sun', { position: [3, P], ray: [2, K] }, I, `attribute vec2 ray;
        void main(){ float a = position.x + uTime * 0.035; vec2 l = vec2(cos(a), sin(a)) * position.y; vec2 p = put(uSun.xy + l, ${DRIFT.sky.toFixed(2)}, ${f(DEPTH.halo)}); vec3 c = skyAt(p);
          float up = smoothstep(0.0, 0.05, p.y), left = 1.0 - ray.y, halo = left * left * left;
          c = mix(c, vec3(1.0, 0.93, 0.66), (0.45 * halo * halo + ray.x * 0.5 * left * smoothstep(0.0, 0.04, ray.y)) * uSun.w * up);
          c = mix(c, mix(vec3(1.0, 0.86, 0.50), vec3(1.0, 0.99, 0.90), clamp(0.5 + l.y / ${f(2 * R)}, 0.0, 1.0)), position.z * smoothstep(-0.006, 0.03, p.y));
          vC = c; }`, 4.2);
    })();

    // --- Stars, and the shooting star (its four corners are the last ones)
    const stars = (() => {
      const P = [], K = [], C = [], I = [], rnd = kit.rand(11), tints = [[1, 1, 1], [0.78, 0.86, 1], [1, 0.9, 0.7], [0.9, 0.8, 1]];
      const star = (az, h, r, points, power, phase, t) => {
        const o = P.length / 3, n = points * 2;
        P.push(az, h, 0); K.push(power, phase); C.push(...t);
        for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, q = points === 4 && i % 2 ? r * 0.2 : r; P.push(az + Math.cos(a) * q, h + Math.sin(a) * q, 0); K.push(0, phase); C.push(...t); I.push(o, o + 1 + i, o + 1 + (i + 1) % n); }
      };
      for (let i = 0; i < 200; i++) {
        let az = (rnd() * 2 - 1) * 62 * D, h = (5 + 46 * Math.pow(rnd(), 1.25)) * D;
        if (i % 3 === 0) h = 0.34 - 0.42 * az + (rnd() + rnd() - 1) * 0.1;      // many of them along the Milky Way
        if (h < 0.09) h = 0.3;
        star(az, h, (0.14 + 0.13 * rnd()) * D, 2, 0.55 + 0.45 * rnd(), rnd() * 6.28, tints[i % 4]);
      }
      for (let i = 0; i < 22; i++) star((-54 + i * 5.1 + rnd() * 4) * D, (8 + 24 * rnd()) * D, (0.5 + 0.4 * rnd()) * D, 4, 1, rnd() * 6.28, tints[i % 3]);
      const o = P.length / 3;
      for (const [along, side, p] of [[0, 1, 1], [0, -1, 1], [1, 0, 0], [-0.03, 0, 1]]) { P.push(along, side, 1); K.push(p, 0); C.push(0.9, 0.95, 1); }
      I.push(o, o + 1, o + 2, o, o + 1, o + 3);
      return add('stars', { position: [3, P], look: [2, K], tint: [3, C] }, I, `attribute vec2 look; attribute vec3 tint; uniform vec4 uShoot; uniform float uShootT;
        void main(){ vec2 p = position.xy; float s = look.x * (0.72 + 0.28 * sin(uTime * (1.2 + look.y * 0.35) + look.y * 9.0)) * uStars;
          if (position.z > 0.5) { float t = max(uShootT, 0.0); vec2 d = normalize(uShoot.zw + vec2(0.0, 0.00001));
            p = uShoot.xy + uShoot.zw * t - d * position.x * 0.17 + vec2(-d.y, d.x) * position.y * 0.0022; s = look.x * uStars * sin(3.1416 * t) * step(0.0, uShootT); }
          vec2 at = put(p, ${DRIFT.stars.toFixed(2)}, ${f(DEPTH.star)}); vC = tint * s * smoothstep(0.05, 0.22, at.y); }`,
      4.6, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    })();

    // --- Clouds: heaps of round puffs on a flat foot, and long thin bands low over the horizon
    const clouds = (() => {
      const P = [], N = [], K = [], I = [], rnd = kit.rand(23);
      let z = DEPTH.cloud + 0.0004;
      const puff = (az, foot, tall, x, y, r, haze, speed) => {
        const o = P.length / 4, n = r > 0.045 ? 15 : 10;
        z -= 0.0000006;
        const put = (nx, ny, q) => { const yy = Math.max(0, y + ny * r * q); P.push(x + nx * r * q, foot + yy, az, z); N.push(nx * q, ny * q, yy / tall); K.push(haze, speed); };
        put(0, 0, 0);
        for (const q of [0.7, 1]) for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI * 2; put(Math.cos(a), Math.sin(a), q); }
        for (let i = 0; i < n; i++) { const j = (i + 1) % n; I.push(o, o + 1 + i, o + 1 + j, o + 1 + i, o + 1 + n + i, o + 1 + j, o + 1 + j, o + 1 + n + i, o + 1 + n + j); }
      };
      const heap = (az, h, w, haze, speed) => {
        // A crown a little off the middle, shoulders that fall away from it, and low puffs in front. [x, how high, size]
        const tall = w * 0.62, k = rnd() < 0.5 ? -1 : 1, j = () => 1 + 0.16 * (rnd() - 0.5);
        for (const [x, y, r] of [[-0.74, 0.03, 0.17], [0.8, 0.02, 0.15], [-0.42, 0.12, 0.26], [0.5, 0.1, 0.24], [0.06, 0.24, 0.36], [-0.2, 0.0, 0.2], [0.3, 0.0, 0.17]]) puff(az, h, tall, x * k * w * j(), y * w * j(), r * w * j(), haze, speed);
      };
      const band = (az, h, w, t, haze, speed) => {
        const o = P.length / 4, n = 12;
        z -= 0.0000006;
        for (let i = 0; i <= n; i++) {
          const k = i / n * 2 - 1, q = Math.pow(1 - k * k, 0.7), bump = 0.7 + 0.3 * Math.sin(i * 1.9 + az * 7);
          P.push(k * w, h + t * q * bump, az, z, k * w, h - t * 0.35 * q, az, z); N.push(0, 0.8, 1, 0, -0.8, 0); K.push(haze, speed, haze, speed);
          if (i) { const j = o + i * 2; I.push(j - 2, j - 1, j, j, j - 1, j + 1); }
        }
      };
      [[-38, 5.2, 17, 0.7], [16, 4.1, 13, 1.0], [52, 6, 18, 0.7], [-9, 7.4, 11, 0.8], [30, 9, 15, 0.7], [-62, 8.4, 16, 0.6], [-25, 11.5, 12, 0.7], [66, 11, 15, 0.7]].forEach(([a, h, w, t], i) => band(a * D, h * D, w * D, t * D, 0.6, 0.0012 + i % 3 * 0.0005));
      [[-47, 13, 8.5], [-29, 18.5, 6.2], [-17.5, 10.6, 3.6], [21, 13.4, 5], [36, 17.5, 8.8], [57, 12, 7.5], [3, 24, 6.5], [-68, 19, 8]].forEach(([a, h, w]) => heap(a * D, h * D, w * D, 0.55 - 0.045 * w, 0.0022 + 0.00025 * w));
      return add('clouds', { spot: [4, P], bulge: [3, N], look: [2, K] }, I, `attribute vec4 spot; attribute vec3 bulge; attribute vec2 look; uniform vec3 uDark, uUnder, uRim; uniform vec4 uMoon;
        void main(){ float az = mod(spot.z + uTime * look.y + 1.4, 2.8) - 1.4; vec2 p = put(vec2(az + spot.x, spot.y), ${DRIFT.cloud.toFixed(2)}, spot.w);
          vec2 toSun = normalize(uSun.xy - vec2(az, spot.y)), toMoon = normalize(uMoon.xy - vec2(az, spot.y) + vec2(0.0, 0.12));
          // The city or the sun lights the underside; the moon, later the sky, draws the upper edge.
          float s = clamp(0.8 * (1.0 - 1.3 * bulge.z) + 0.75 * dot(bulge.xy, mix(vec2(0.0, -0.6), toSun, smoothstep(0.3, 0.8, uSun.z))), 0.0, 1.0);
          float m = max(0.0, dot(bulge.xy, mix(toMoon, normalize(toSun + vec2(0.0, 0.9)), smoothstep(0.55, 0.85, uSun.z))));
          vec3 c = mix(uDark, uUnder, s); c = mix(c, uRim, 0.95 * m * m * smoothstep(0.1, 0.6, bulge.z + 0.1));
          vC = mix(c, skyAt(p), clamp(look.x + 0.35 * (1.0 - smoothstep(0.05, 0.3, spot.y)), 0.0, 1.0)); }`, 4.1);
    })();

    // --- The skylines: flat shapes in rows, like cut paper, one behind the other
    const P = [], L = [], C = [], I = [], cuts = [0];
    let part = 0, seq = 0, row = 'far';
    const ROW = { far: 0.45, mid: 0.72, near: 1 }, rnd = kit.rand(77), pick = a => a[Math.floor(rnd() * a.length)], some = (a, b) => a + (b - a) * rnd();
    const layer = r => { row = r; seq = 0; };
    /** pts: [az, h] in degrees, a fan round the first one. light 0..1: how much of the edge light it has, one number or one per corner. */
    const face = (pts, light = 0, lamp = null, blink = 0) => {
      const o = P.length / 4; seq += 1;
      pts.forEach((p, i) => { P.push(p[0] * D, p[1] * D, DEPTH[row] - seq * 0.0000005, part); L.push(Array.isArray(light) ? light[i] : light, blink, ROW[row], DRIFT[row]); C.push(...(lamp || [0, 0, 0])); });
      for (let i = 2; i < pts.length; i++) I.push(o, o + i - 1, o + i);
    };
    const rect = (x0, x1, y0, y1, light, lamp, blink) => face([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], light, lamp, blink);
    const WARM = [1, 0.80, 0.42], GOLD = [1, 0.67, 0.3], ROSE = [1, 0.5, 0.56], COOL = [0.6, 0.88, 1], RED = [1, 0.3, 0.32], WHITE = [1, 0.95, 0.85];
    const lampsAll = [WARM, WARM, WARM, GOLD, GOLD, COOL, ROSE];
    const windows = (x0, x1, y0, y1, dx, dy, share, set = lampsAll, w = 0.42, t = 0.5) => {
      const nx = Math.max(1, Math.floor((x1 - x0) / dx)), ny = Math.floor((y1 - y0) / dy);
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        if (rnd() > share) continue;
        const x = x0 + (x1 - x0) * (i + 0.5) / nx, y = y0 + dy * (j + 0.3);
        rect(x - dx * w / 2, x + dx * w / 2, y, y + dy * t, 0, pick(set));
      }
    };
    /** A body with a lit side towards the middle of the picture, where the moon and later the sun are. */
    const block = (x, w, h, light = 0.12) => { const s = Math.min(0.45, w * 0.2), k = x < 0 ? 1 : -1, e = x + k * w / 2; rect(x - w / 2, x + w / 2, -1, h, [0, 0, light, light]); rect(Math.min(e, e - k * s), Math.max(e, e - k * s), -1, h, [0.1, 0.1, 0.42, 0.42]); };
    const roof = (x, w, y, h, mid = 0) => { const k = x < 0 ? 1 : -1; face([[x - w / 2, y], [x + w / 2, y], [x + mid, y + h]], [0.22, 0.22, 0.5]); face([[x + k * w / 2, y], [x + mid, y + h], [x + mid - k * w * 0.13, y + h * 0.86], [x + k * w * 0.36, y]], [0.75, 1, 0.8, 0.6]); };
    /** A curve of [x, half width] pairs from the bottom up: onion domes, urns, balloons. */
    const turned = (x, y, pts, light = 0.2) => { const l = [], r = []; for (const [w, h] of pts) { l.push([x - w, y + h]); r.push([x + w, y + h]); } face([...l, ...r.reverse()], [...l, ...r].map(p => light + (Math.sign(p[0] - x) === (x < 0 ? 1 : -1) ? 0.4 : 0))); };
    /** Hills: height(x) in degrees, with a thin edge of light along the ridge. */
    const hills = (height, step, light, edge = 0.4) => {
      for (let x = -64; x < 64; x += step) {
        const a = height(x), b = height(x + step);
        face([[x, -1], [x + step, -1], [x + step, b], [x, a]], [0, 0, 0.12 * light, 0.12 * light]);
        face([[x, a - edge], [x + step, b - edge], [x + step, b], [x, a]], [0.1 * light, 0.1 * light, light, light]);
      }
    };
    const aside = x => Math.min(1, Math.abs(x) / 30);

    // Night Market: the old town, gables and church towers
    {
      layer('far');
      hills(x => 2.6 + 1.6 * Math.sin(x * 0.11 + 1) + 0.9 * Math.sin(x * 0.27), 4, 0.35);
      for (const [x, h] of [[-27, 9], [13, 7.4], [33, 10]]) { block(x, 1.5, h, 0.2); roof(x, 1.9, h, 4.4); }
      layer('mid');
      for (let x = -60; x < 60;) {
        const w = some(2.6, 4.2), h = 2.2 + 3.4 * aside(x) + some(0, 1.6), c = x + w / 2;
        block(c, w, h); roof(c, w * 1.1, h, some(1.3, 2.4));
        if (rnd() < 0.5) rect(c + w * 0.2, c + w * 0.2 + 0.45, h, h + 2, 0.3);
        windows(c - w * 0.4, c + w * 0.3, 1.2, h, 0.85, 1.05, 0.34, lampsAll, 0.45, 0.52);
        x += w * 0.96;
      }
      // The clock tower, and the church with its green onion on the other side
      const T = -7.6;
      block(T, 1.9, 8.6, 0.3); rect(T - 1.2, T + 1.2, 8.6, 9.1, 0.7); block(T, 2.1, 10.9, 0.4); rect(T - 1.3, T + 1.3, 10.9, 11.3, 0.8); roof(T, 2.3, 11.3, 3.6); rect(T - 0.05, T + 0.05, 14.7, 15.7, 0.7);
      face([...Array(12)].map((_, i) => [T + Math.cos(i / 6 * Math.PI) * 0.72, 9.98 + Math.sin(i / 6 * Math.PI) * 0.72]), 0, [1, 0.93, 0.7]);
      face([[T - 0.07, 9.95], [T + 0.07, 9.95], [T + 0.03, 10.55], [T - 0.03, 10.55]], 0, [0.2, 0.14, 0.3]); face([[T - 0.05, 9.93], [T + 0.02, 9.9], [T - 0.3, 10.32], [T - 0.36, 10.27]], 0, [0.2, 0.14, 0.3]);
      windows(T - 0.7, T + 0.5, 3, 8.2, 1.2, 1.7, 0.8, [WARM], 0.4);
      const K = 9.6;
      block(K, 4.4, 4.6, 0.2); roof(K, 4.8, 4.6, 1.9); block(K - 1.1, 1.8, 7.6, 0.3); turned(K - 1.1, 7.6, [[1.0, 0], [1.35, 0.7], [1.1, 1.5], [0.42, 2.1], [0.3, 2.6], [0.5, 2.9], [0.1, 3.7], [0.03, 5]], 0.35);
      windows(K - 1.8, K - 0.6, 5, 7.4, 1.2, 1.9, 1, [GOLD], 0.36, 0.6); windows(K + 0.2, K + 2, 1.6, 4.2, 0.8, 1.9, 1, [GOLD], 0.4, 0.62);
      layer('near');
      for (const side of [-1, 1]) for (let x = 15; x < 62;) {
        const w = some(4, 6.4), h = 4 + 6.5 * aside(x) + some(0, 2), c = side * (x + w / 2);
        block(c, w, h); roof(c, w * 1.08, h, some(2, 3.4)); rect(c - w * 0.3, c - w * 0.3 + 0.7, h, h + 2.5, 0.35);
        windows(c - w * 0.4, c + w * 0.34, 1.6, h, 1.3, 1.6, 0.36);
        x += w;
      }
      cuts.push(I.length);
    }
    // Harbour: hills full of small lights round the bay, a bridge, a big wheel, cranes
    {
      part = 1;
      layer('far');
      hills(x => 1.4 + 6.2 * Math.pow(aside(x), 1.4) + 1.6 * Math.sin(x * 0.13 + 2) * aside(x) + 0.5 * Math.sin(x * 0.4), 3.2, 0.5, 0.35);
      layer('mid');
      const shore = x => 0.9 + 3.6 * Math.pow(aside(x), 2) + 0.9 * Math.sin(x * 0.21) * aside(x);
      hills(shore, 3.2, 0.3, 0.3);
      for (let i = 0; i < 120; i++) { const x = some(-58, 58), y = some(0.5, shore(x) - 0.25); if (y > 0.45) rect(x - 0.11, x + 0.11, y, y + 0.24, 0, pick(lampsAll)); }
      // The bridge over the mouth of the bay
      const deck = x => 2.5 + 0.5 * Math.cos((x + 21) * 0.09);
      for (let x = -38; x < -4; x += 2) face([[x, deck(x)], [x + 2, deck(x + 2)], [x + 2, deck(x + 2) + 0.35], [x, deck(x) + 0.35]], [0.2, 0.2, 0.8, 0.8]);
      const top = 9.4, towers = [-30, -12.5];
      for (const t of towers) { for (const k of [-0.55, 0.3]) rect(t + k, t + k + 0.3, -1, top, [0.2, 0.2, 1.4, 1.4]); for (const y of [4.6, 6.8, 9]) rect(t - 0.55, t + 0.6, y, y + 0.35, 1.3); rect(t - 0.12, t + 0.16, top, top + 0.3, 0, RED, 1); }
      const cable = x => { const d = x < towers[0] ? (towers[0] - x) / 9 : x > towers[1] ? (x - towers[1]) / 9 : 0, m = (x + 21.25) / 8.75; return d ? top - (top - 2.9) * d : 3.3 + (top - 3.3) * m * m; };
      for (let x = -38; x < -4; x += 1.75) {
        const a = Math.max(2.8, cable(x)), b = Math.max(2.8, cable(x + 1.75));
        face([[x, a - 0.07], [x + 1.75, b - 0.07], [x + 1.75, b + 0.07], [x, a + 0.07]], 1.5); rect(x - 0.03, x + 0.03, 2.8, a, 0.4);
        rect(x - 0.13, x + 0.13, a - 0.02, a + 0.26, 0, WARM);
      }
      // The big wheel
      const wx = 14.5, wy = 6.3, wr = 4.3, n = 20, at = (i, r) => [wx + Math.cos(i / n * Math.PI * 2) * r, wy + Math.sin(i / n * Math.PI * 2) * r];
      for (const k of [-1, 1]) face([[wx + k * 2.6, -1], [wx + k * 2.2, -1], [wx - 0.1, wy], [wx + 0.1, wy]], 0.4);
      for (let i = 0; i < n; i++) {
        face([at(i, wr - 0.16), at(i + 1, wr - 0.16), at(i + 1, wr), at(i, wr)], 1.7);
        if (i % 2) continue;
        const [x, y] = at(i, wr + 0.1), a = i / n * Math.PI * 2, s = 0.05;
        face([[wx - Math.sin(a) * s, wy + Math.cos(a) * s], [wx + Math.sin(a) * s, wy - Math.cos(a) * s], [x + Math.sin(a) * s, y - Math.cos(a) * s], [x - Math.sin(a) * s, y + Math.cos(a) * s]], 1.1);
        turned(x, y - 0.35, [[0.2, 0], [0.36, 0.2], [0.36, 0.45], [0.2, 0.65]], 0);
        rect(x - 0.24, x + 0.24, y - 0.24, y + 0.24, 0, pick([ROSE, COOL, WARM, WARM]), 2 + i / n);
      }
      layer('near');
      // Cranes at the quays far away, and the town's low roofs
      for (const x of [27, 35.5, 47, -44, -53]) {
        const k = x < 0 ? 1 : -1, h = 6.4 + 2 * rnd();
        for (const o of [-1.1, 1.1]) rect(x + o - 0.18, x + o + 0.18, -1, h, [0, 0, 0.12, 0.12]);
        rect(x - 1.3, x + 1.3, h * 0.5, h * 0.5 + 0.32, 0.08);
        const e = x + k * 6.6, y = h + 1.1;
        face([[x - k * 3, h], [e, h], [e, h + 0.42], [x - k * 3, h + 0.5]], 0.16); face([[x - 0.2, h], [x + 0.2, h], [x + 0.1, h + 3], [x - 0.1, h + 3]], 0.16);
        face([[x, h + 3], [x, h + 2.85], [e, h + 0.4], [e, h + 0.52]], 0.12); face([[x, h + 3], [x, h + 2.85], [x - k * 3, h + 0.4], [x - k * 3, h + 0.52]], 0.1);
        rect(x - 0.17, x + 0.17, y + 1.9, y + 2.24, 0, RED, 1); rect(x + k * 3, x + k * 3 + 0.8, h - 0.7, h, 0.3);
      }
      for (const side of [-1, 1]) for (let x = 19; x < 62;) { const w = some(3, 6), h = 1.2 + 1.6 * rnd() + 1.4 * aside(x), c = side * (x + w / 2); block(c, w, h, 0.2); if (rnd() < 0.5) roof(c, w, h, 0.9); windows(c - w * 0.4, c + w * 0.4, 0.4, h, 0.9, 0.9, 0.5); x += w * 1.05; }
      cuts.push(I.length);
    }
    // Skyway: the high city, three rows deep
    {
      part = 2;
      const tower = (x, w, h, kind, lit) => {
        block(x, w, h, 0.16);
        if (kind === 0) { block(x, w * 0.66, h + 1.6, 0.25); block(x, w * 0.34, h + 2.7, 0.4); rect(x - 0.05, x + 0.05, h + 2.7, h + 4.6, 0.6); rect(x - 0.13, x + 0.13, h + 4.5, h + 4.8, 0, RED, 1); }
        else if (kind === 1) { const k = x < 0 ? 1 : -1; face([[x - k * w / 2, h], [x + k * w / 2, h], [x + k * w / 2, h + 0.3], [x - k * w / 2, h + 2.4]], [0.3, 0.3, 0.9, 0.9]); }
        else if (kind === 2) turned(x, h, [[w * 0.5, 0], [w * 0.46, 0.7], [w * 0.3, 1.5], [w * 0.1, 2], [0.04, 3.6]], 0.3);
        else if (kind === 3) { rect(x - w * 0.56, x + w * 0.56, h, h + 0.35, 0.8); rect(x - w * 0.2, x + w * 0.1, h + 0.35, h + 1.2, 0.3); }
        if (lit) windows(x - w * 0.42, x + w * 0.34, 1.8, h - 0.4, 0.72, 0.95, lit, lampsAll, 0.56, 0.48);
      };
      layer('far');
      for (let x = -62; x < 62;) { const w = some(1.8, 3.4); tower(x + w / 2, w, 3.4 + 6.5 * aside(x) * some(0.5, 1) + some(0, 1.8), Math.floor(rnd() * 6), 0); x += w * 1.12; }
      layer('mid');
      for (const side of [-1, 1]) for (let x = 6.5; x < 60;) { const w = some(2.4, 3.8); tower(side * (x + w / 2), w, 3.6 + 8.5 * aside(x) * some(0.55, 1) + some(0, 1.6), Math.floor(rnd() * 5), 0.24); x += w * some(1.05, 1.5); }
      // The television tower, a little beside the end of the road
      const t = 5.2;
      face([[t - 0.75, -1], [t + 0.75, -1], [t + 0.24, 9.4], [t - 0.24, 9.4]], [0.1, 0.35, 0.7, 0.3]); turned(t, 9.2, [[0.3, 0], [1.25, 0.55], [1.35, 0.95], [0.9, 1.4], [0.3, 1.7]], 0.3);
      for (let i = -2; i <= 2; i++) rect(t + i * 0.45 - 0.13, t + i * 0.45 + 0.13, 9.85, 10.1, 0, WARM);
      face([[t - 0.2, 10.8], [t + 0.2, 10.8], [t + 0.04, 15], [t - 0.04, 15]], 0.7); rect(t - 0.15, t + 0.15, 14.9, 15.2, 0, RED, 1);
      layer('near');
      for (const side of [-1, 1]) for (let x = 17; x < 62;) { const w = some(3.6, 5.6); tower(side * (x + w / 2), w, 4.5 + 9 * aside(x) * some(0.6, 1), Math.floor(rnd() * 5), 0.2); x += w * some(1.05, 1.6); }
      cuts.push(I.length);
    }
    // Sunrise Park: hills one behind the other with trees on them, open in the middle where the sun comes up
    {
      part = 3;
      const mountains = x => 0.9 + 7 * Math.pow(aside(x), 1.2) * (0.72 + 0.28 * Math.sin(x * 0.33 + 1)) + Math.abs(((x * 0.13 + 40) % 1) - 0.5) * 2.4 * aside(x);
      const middle = x => 0.8 + 3.7 * Math.pow(aside(x), 1.3) + 1.1 * Math.sin(x * 0.17 + 0.6) * aside(x), front = x => 0.35 + 2.6 * Math.pow(aside(x), 1.6) + 0.7 * Math.sin(x * 0.12 + 3) * aside(x);
      const round = (x, y, r) => { rect(x - r * 0.12, x + r * 0.12, y - 0.4, y + r, 0.05); const n = 9; face([...Array(n)].map((_, i) => { const a = (i + 0.5) / n * Math.PI * 2; return [x + Math.cos(a) * r, y + r * 1.5 + Math.sin(a) * r * 1.05]; }), [...Array(n)].map((_, i) => { const a = (i + 0.5) / n * Math.PI * 2; return Math.max(0, 0.25 + 0.6 * Math.cos(a) * (x < 0 ? 1 : -1) + 0.3 * Math.sin(a)); })); };
      const poplar = (x, y, h) => turned(x, y - 0.3, [[h * 0.06, 0], [h * 0.16, h * 0.25], [h * 0.15, h * 0.55], [h * 0.02, h]], 0.12);
      layer('far');
      hills(mountains, 2.6, 0.75, 0.5);
      layer('mid');
      hills(middle, 3.2, 0.8, 0.35);
      for (let i = 0; i < 26; i++) { const x = some(7, 60) * (i % 2 ? 1 : -1); if (i % 5) round(x, middle(x), some(0.5, 0.95)); else for (let k = 0; k < 3; k++) poplar(x + k * 0.9, middle(x + k * 0.9), some(2.2, 3.1)); }
      // A windmill on the left ridge, a little round temple on the right one
      const mx = -14.5, my = middle(mx) - 0.2;
      face([[mx - 0.75, my], [mx + 0.75, my], [mx + 0.48, my + 2.7], [mx - 0.48, my + 2.7]], [0.05, 0.6, 0.8, 0.2]); turned(mx, my + 2.7, [[0.58, 0], [0.45, 0.45], [0.1, 0.8]], 0.4);
      for (let i = 0; i < 4; i++) { const a = 0.5 + i * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); face([[mx, my + 2.9], [mx + c * 2.5, my + 2.9 + s * 2.5], [mx + c * 2.5 - s * 0.5, my + 2.9 + s * 2.5 + c * 0.5], [mx + c * 0.5 - s * 0.5, my + 2.9 + s * 0.5 + c * 0.5]], 0.7); }
      const gx = 16.5, gy = middle(gx) - 0.1;
      rect(gx - 1.7, gx + 1.7, gy, gy + 0.35, 0.8); for (let i = -2; i <= 2; i++) rect(gx + i * 0.68 - 0.12, gx + i * 0.68 + 0.12, gy + 0.35, gy + 1.8, 0.6); rect(gx - 1.6, gx + 1.6, gy + 1.8, gy + 2.1, 0.9); turned(gx, gy + 2.1, [[1.35, 0], [1.15, 0.6], [0.6, 1.05], [0.06, 1.2], [0.03, 1.8]], 0.35);
      layer('near');
      hills(front, 3.2, 0.6, 0.3);
      for (let i = 0; i < 22; i++) { const x = some(17, 60) * (i % 2 ? 1 : -1); round(x, front(x), some(0.9, 1.6)); }
      cuts.push(I.length);
    }
    const skyline = add('skyline', { spot: [4, P], look: [4, L], lamp: [3, C] }, I, `attribute vec4 spot, look; attribute vec3 lamp; uniform vec3 uFar, uNear, uEdge; uniform vec4 uPart, uGone;
      float mine(vec4 v){ return spot.w < 0.5 ? v.x : spot.w < 1.5 ? v.y : spot.w < 2.5 ? v.z : v.w; }
      void main(){ float here = mine(uPart), gone = mine(uGone), h = spot.y;
        // It comes up out of the haze, grows while we run towards it, the front row most, and slides apart as we leave it.
        vec2 p = vec2(spot.x * (0.92 + 0.22 * look.z * gone), h * (0.9 + 0.16 * look.z * gone) - (1.0 - here) * 0.055 * (0.5 + look.z));
        vec2 at = put(p, look.w, spot.z + 0.0011 * (1.0 - here));          // the paler of two skylines stands behind the other
        vec3 c = mix(uFar, uNear, look.z); c = mix(c, uEdge, look.x * (0.35 + 0.5 * exp(-abs(spot.x) * 2.2)) * (1.15 - 0.4 * look.z));
        float clear = smoothstep(-0.004, 0.075, p.y) * (0.52 + 0.48 * look.z);      // its foot stands in the haze
        c = mix(uFog, c, clear);
        float on = look.y < 0.5 ? 1.0 : look.y < 1.5 ? 0.25 + 0.75 * smoothstep(-0.2, 0.5, sin(uTime * 2.6 + spot.x * 9.0)) : 0.55 + 0.45 * sin(uTime * 2.2 - look.y * 12.566);
        c = mix(c, lamp * uLamp, step(0.05, lamp.r) * on * (0.55 + 0.35 * look.z) * smoothstep(0.004, 0.06, p.y) * here * here * here);
        vC = mix(skyAt(at), c, here); }`, 4);

    // --- Birds at dawn: two loose flocks
    const birds = (() => {
      const B = [], W = [], X = [], rnd2 = kit.rand(31);
      [[0, 0, 7], [-0.62, 0.05, 5]].forEach(([ax, ay, n], flock) => {
        for (let i = 0; i < n; i++) {
          const side = i % 2 ? 1 : -1, k = Math.ceil(i / 2), x = ax - k * 0.030 + 0.006 * rnd2(), y = ay + side * k * 0.013 + 0.006 * rnd2(), s = (0.75 + 0.3 * rnd2()) * D, ph = rnd2() * 6.28, o = B.length / 3;
          // body, then for each wing: root, elbow, tip
          for (const [px, py, bend] of [[0.55, 0, 0], [-0.5, 0.02, 0], [0.1, 0.12, 0], [0.18, 0.1, 0.55], [-0.12, 0.06, 0.55], [-0.3, 0.02, 1], [0.12, -0.06, 0]]) { B.push(x, y, flock); W.push(px * s, py * s, bend * s, ph); }
          X.push(o, o + 6, o + 2, o + 1, o + 2, o + 6, o, o + 3, o + 4, o + 1, o, o + 4, o + 3, o + 5, o + 4);
        }
      });
      return add('birds', { position: [3, B], wing: [4, W] }, X, `attribute vec4 wing; uniform vec3 uNear;
        void main(){ float t = mod(uTime * 0.022 + 0.35 * position.z, 2.6) - 1.3, beat = sin(uTime * 7.0 + wing.w) * smoothstep(-0.3, 0.6, sin(uTime * 0.9 + wing.w));
          vec2 p = put(vec2(position.x + t + wing.x, 0.155 + 0.03 * position.z + position.y + 0.012 * sin(uTime * 0.5 + wing.w) + wing.y + wing.z * (0.25 + 0.95 * beat)), 0.7, ${f(DEPTH.bird)});
          vC = mix(uNear * 0.8, skyAt(p), 0.15); }`, 4);
    })();

    // --- Every frame
    const parts = kit.districts, runs = parts.map(() => ({ here: 0, gone: 0 })), OVER = 75;      // OVER: metres in which one skyline takes over from the next
    const ease = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
    const rndShoot = kit.rand(3);
    let nextShoot = 4, warming = false, beside = 0;
    function paint() {
      const h = kit.hour, at = kit.U.uAt.value;
      let i = 1;
      while (i < looks.length - 1 && looks[i].t < h) i++;
      const a = looks[i - 1], b = looks[i], k = (h - a.t) / (b.t - a.t);
      for (let c = 0; c < COLORS.length; c++) { const x = a[COLORS[c]], y = b[COLORS[c]]; into[c].set(x.r + (y.r - x.r) * k, x.g + (y.g - x.g) * k, x.b + (y.b - x.b) * k); }
      // The sun climbs out of the end of the road and stands free of it at the finish.
      own.uSun.value.set(beside * 26 * D, (-6.5 + 15 * ease(0.70, 1.02, h) + 3 * beside) * D, a.sun + (b.sun - a.sun) * k, ease(0.76, 0.96, h));
      // The moon starts low beside the end of the street and goes up to the right, round the score board.
      const m = Math.min(1, h / 0.72);
      own.uMoon.value.set((10.5 + 21 * ease(0.08, 0.5, m) + 3 * m) * D, (10.5 + 9 * m) * D, 1 - ease(0.66, 0.79, h), 1);
      own.uBand.value = a.band + (b.band - a.band) * k;
      own.uStars.value = 1 - ease(0.52, 0.78, h);
      let from = -1, to = 0;
      for (let p = 0; p < parts.length; p++) {
        const d = parts[p], lead = 60, r = runs[p];
        r.here = Math.min(p ? ease(d.from - lead - OVER * 0.25, d.from - lead + OVER * 1.35, at) : 1, p < parts.length - 1 ? 1 - ease(d.to - lead - OVER * 1.1, d.to - lead + OVER * 0.45, at) : 1);
        r.gone = Math.max(0, Math.min(1.3, (at - Math.max(0, d.from - 135)) / (Math.min(d.to, kit.length) + 135 - Math.max(0, d.from - 135))));
        own.uPart.value.setComponent(p, r.here); own.uGone.value.setComponent(p, r.gone);
        if (r.here > 0.001) { if (from < 0) from = p; to = p; }
      }
      if (from < 0) from = 0;
      skyline.geometry.setDrawRange(cuts[from], warming ? Infinity : cuts[to + 1] - cuts[from]);
      moon.visible = stars.visible = warming || h < NIGHT_TO;
      sun.visible = birds.visible = warming || h > SUN_FROM;
    }
    paint();
    return {
      update(dt, sim) {
        nextShoot -= dt;
        if (own.uShootT.value >= 0) { own.uShootT.value += dt / 0.95; if (own.uShootT.value >= 1) own.uShootT.value = -1; }
        else if (nextShoot <= 0) {
          nextShoot = 6 + 8 * rndShoot();
          const side = rndShoot() < 0.5 ? -1 : 1;
          own.uShoot.value.set(side * (12 + 26 * rndShoot()) * D, (24 + 5 * rndShoot()) * D, side * (0.16 + 0.1 * rndShoot()), -0.13 - 0.05 * rndShoot());
          own.uShootT.value = 0;
        }
        // The results board hangs before the sun: while the camera swings to the winners, the sun moves out beside it.
        if (sim.podium && beside < 1) beside += (1 - beside) * Math.min(1, dt * 2.8);
        paint();
      },
      warm(on) { warming = on; paint(); },
    };
  }
  window.SH_RUNNER_SKY = { create };
})();
