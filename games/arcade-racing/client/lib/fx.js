// Small Hours Racing: what flies about. Flames, smoke, sparks, spray, skid marks, confetti and the
// feeling of speed. Four draw calls at most, whatever happens: every kind is one mesh with a fixed number of
// places, and the shaders move what was born, so the CPU only writes new ones. Nothing is allocated while driving.
//
// A map may say in SH_RACE_SCENES.<id>.fx: { spray: 'water' | 'snow' | 'none', and as 0xcolours
// dust (beside the road, and off snow), smoke (tyres), clod (bits of ground), water (drops), skid }. What it leaves
// out is made from its fog and its ground.
(function () {
  'use strict';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ramp = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
  const PARTS = 320, SKIDS = 400, FLAMES = 24, FAR = 90;
  const PUFF = 0, SPARK = 1, CHIP = 2;
  const SKID_LONG = 2, SKID_HIGH = 0.03;
  /** Boost and drift by tier: blue, gold, rose. */
  const TIER = [0xcbe7ff, 0x2b8cff, 0xffa51f, 0xff3f78], HOT = [0xffffff, 0x9fdcff, 0xffe07a, 0xffa3bd];
  const PARTY = [0x38bdf8, 0xa78bfa, 0xfb7185, 0xfacc15, 0xf8fafc];

  const mixColor = (a, b, t) => {
    const f = s => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t) << s;
    return f(16) | f(8) | f(0);
  };
  const bright = c => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;

  /** What the wheels throw up on this map, and its colours. Smoke is darker where it is dark. */
  function weather(id, place) {
    const fx = place?.fx || {}, name = String(id || '');
    const spray = fx.spray || (/snow|ice|frost|winter|alp/.test(name) ? 'snow' : /city|rain|neon/.test(name) ? 'water' : 'none');
    const air = place?.fog ?? place?.sky ?? 0x8fd3ff, day = typeof air === 'number' ? ramp(bright(air), 0.08, 0.5) : 1;
    const shade = c => (typeof air === 'number' ? mixColor(mixColor(air, c, 0.45), c, day) : c);
    const ground = place?.road?.ground?.[0];
    return {
      spray,
      smoke: fx.smoke ?? shade(0xf4f6fb),
      dust: fx.dust ?? (spray === 'snow' ? mixColor(shade(0xffffff), 0xf4f8ff, 0.7) : shade(mixColor(typeof ground === 'number' ? ground : 0x6fbf5a, 0xd9c08a, 0.6))),
      clod: fx.clod ?? (spray === 'snow' ? 0xffffff : typeof ground === 'number' ? mixColor(ground, 0x3b2f1c, 0.25) : 0x5a8f3f),
      water: fx.water ?? (typeof air === 'number' ? mixColor(air, 0xd6ecff, 0.75 + day * 0.25) : 0xd6ecff),
      skid: spray === 'snow' ? [fx.skid ?? 0x9db2cf, 0.36] : [fx.skid ?? 0x121726, spray === 'water' ? 0.34 : 0.5],
    };
  }

  // --- Shaders. Colours are screen colours, already multiplied by alpha: one blend mode gives both smoke and glow.
  const PART_V = `
    attribute vec4 aPos, aVel, aLook, aSize;
    uniform float uTime;
    varying vec2 vUv; varying vec4 vCol; varying vec4 vShape;
    void main() {
      vUv = position.xy; vCol = vec4(0.); vShape = vec4(0.);
      float age = uTime - aPos.w, t = age / aVel.w;
      if (t < 0. || t >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
      float kind = floor(aLook.w * .5), a = aLook.w - kind * 2.;
      float slow = exp(-aSize.z * age), seed = fract(aPos.w * 91.7 + aVel.x * 3.1 + aVel.z * 1.7) * 6.28;
      vec3 p = aPos.xyz + aVel.xyz * (1. - slow) / aSize.z;
      p.y -= .5 * aSize.w * age * age;
      vec4 mv = viewMatrix * vec4(p, 1.);
      float deep = -mv.z, s = mix(aSize.x, aSize.y, 1. - (1. - t) * (1. - t));
      vec2 c = position.xy;
      vec3 col = aLook.rgb;
      if (kind < .5) {
        // Smoke never covers a player's picture: thin near the camera, and never big on the screen.
        s = min(s, deep * .19);
        a *= (1. - t * t) * min(1., t * 9.) * smoothstep(2.2, 5.4, deep);
        mv.xyz += viewMatrix[1].xyz * max(0., s - aSize.x) * .75;      // it rests on the road while it grows
        mv.xy += c * s;
        vShape = vec4(1.7, 1., .1, seed + 1.);
      } else if (kind < 1.5) {
        vec3 v = aVel.xyz * slow; v.y -= aSize.w * age;
        vec2 d = (viewMatrix * vec4(v, 0.)).xy;
        float l = length(d) + 1e-4; d /= l;
        s = max(s * (1. - t * .75), deep * .0022);
        mv.xy += d * c.y * s * (1.8 + min(l * .5, 6.)) + vec2(-d.y, d.x) * c.x * s * .75;
        a *= 1. - t * t * t;
        vShape = vec4(2.5, .55, 0., 0.);
      } else {
        float flip = cos(age * 9. + seed), k = age * 3. + seed;
        c.y *= flip; c = vec2(c.x * cos(k) - c.y * sin(k), c.x * sin(k) + c.y * cos(k));
        mv.xy += c * s;
        col *= .78 + .22 * abs(flip);
        a *= min(1., (1. - t) * 5.);
        vShape = vec4(9., 1., 0., 0.);
        vUv *= .6;
      }
      vCol = vec4(col, a);
      // A little closer to the camera, so that puffs do not cut into the road in a straight line.
      mv.xyz *= 1. - min(.5, .4 / max(deep, .5));
      gl_Position = projectionMatrix * mv;
    }`;
  const PART_F = `
    precision mediump float;
    varying vec2 vUv; varying vec4 vCol; varying vec4 vShape;
    void main() {
      vec2 q = vUv;
      float d = dot(q, q);
      if (vShape.w > .5) d = d * 1.35 + .26 * sin(q.x * 4.7 + vShape.w) * sin(q.y * 4.7 - vShape.w);      // a cloud, not a ball
      float a = clamp((1. - d) * vShape.x, 0., 1.) * vCol.a;
      vec3 c = vCol.rgb * (1. - vShape.z + vShape.z * 1.6 * q.y);
      if (vShape.y < .9) c = mix(c, vec3(1.), clamp(1. - d * 2.6, 0., 1.));
      gl_FragColor = vec4(min(c, vec3(1.)) * a, a * vShape.y);
    }`;

  // A flame is a strip that always turns its flat side to the camera, a glow at the pipe and light on the road.
  const FLAME_V = `
    attribute vec4 aPos, aDir, aCol;
    uniform float uTime;
    varying vec3 vUv; varying vec4 vCol; varying float vBeat;
    void main() {
      float v = position.y, w = aPos.w, seed = aDir.w;
      vec3 p = aPos.xyz;
      vCol = aCol; vUv = position;
      vBeat = mod(uTime * 55. + seed, 6.2832);      // kept small: the pixels count in half precision
      vec4 mv;
      if (position.z < .5) {
        p += aDir.xyz * v * (1. + .13 * sin(uTime * 47. + seed) + .08 * sin(uTime * 83. + seed * 2.));
        vec3 side = normalize(cross(aDir.xyz, cameraPosition - p));
        p += side * w * (position.x + .2 * v * sin(v * 6. - uTime * 42. + seed));
        mv = viewMatrix * vec4(p, 1.);
      } else if (position.z < 1.5) {
        mv = viewMatrix * vec4(p, 1.);
        mv.xy += position.xy * w * (2. + .25 * sin(uTime * 61. + seed));
        mv.z += .12;
      } else {
        vec3 side = normalize(vec3(aDir.z, 0., -aDir.x));
        p += aDir.xyz * .45 + vec3(-side.z, 0., side.x) * v * max(length(aDir.xyz) * .75, w * 4.) + side * position.x * w * 4.5;
        p.y -= fract(seed);
        mv = viewMatrix * vec4(p, 1.);
        mv.xyz *= .955;
      }
      gl_Position = projectionMatrix * mv;
    }`;
  const FLAME_F = `
    precision mediump float;
    varying vec3 vUv; varying vec4 vCol; varying float vBeat;
    void main() {
      if (vUv.z < .5) {
        float v = vUv.y, x = abs(vUv.x) / max(.02, (1. - v) * (.52 + 2. * v));
        float a = clamp((1. - x) * 2.4, 0., 1.) * (1. - v * v * .55);
        float core = clamp((.72 - x) * 2.6, 0., 1.) * clamp(1.7 - v * (1.9 + .25 * sin(vBeat)), 0., 1.);
        vec3 c = mix(vCol.rgb * (.9 + .1 * sin(v * 26. - vBeat)), vec3(1.), core);
        gl_FragColor = vec4(c * a, a * .82);
      } else {
        float d = clamp(1. - dot(vUv.xy, vUv.xy), 0., 1.), a = d * d * vCol.a;
        if (vUv.z < 1.5) gl_FragColor = vec4(mix(vCol.rgb, vec3(1.), d * d * .6) * a, a * .4);
        else gl_FragColor = vec4(vCol.rgb * a * .42, a * .22);
      }
    }`;

  // Skid marks lie in the world (uMode 0). Lines of speed and air belong to one player's picture (uMode 1).
  const TRAIL_V = `
    attribute vec4 aLine;
    uniform float uTime, uMode, uSpeed, uTow, uAspect, uAlpha;
    uniform vec3 uCar, uDir, uColor, uTint;
    varying float vAcross; varying vec4 vCol;
    void main() {
      vCol = vec4(0.);
      if (uMode < .5) {
        vec4 mv = viewMatrix * vec4(position, 1.);
        float age = uTime - aLine.y;
        vAcross = aLine.x;
        vCol = vec4(uColor, uAlpha * aLine.z * clamp((13. - age) * .2, 0., 1.) * clamp((100. + mv.z) * .025, 0., 1.));
        mv.xyz *= .994;
        gl_Position = projectionMatrix * mv;
        return;
      }
      float along = position.y;
      vAcross = position.x;
      gl_Position = vec4(2., 2., 2., 1.);
      if (position.z < .5) {
        if (uSpeed < .02) return;
        // Along the edges only, from the middle outwards.
        float k = fract(aLine.y + uTime * aLine.z), r = mix(.78, 1.25, k) + along * aLine.w * (.5 + k);
        vec2 d = vec2(cos(aLine.x), sin(aLine.x)), o = normalize(d * vec2(uAspect, 1.));
        vec2 at = d * r + vec2(-o.y / uAspect, o.x) * position.x * .0055 * (.4 + along);
        vCol = vec4(uTint, uSpeed * sin(k * 3.14) * along * .6);
        gl_Position = vec4(at, -.98, 1.);
      } else {
        if (uTow < .02) return;
        float k = fract(aLine.z + uTime * aLine.w), z = 3.5 - 9. * k + along * 3.6;
        vec3 ahead = vec3(uDir.x, uDir.z, uDir.y), p = uCar + ahead * z + vec3(uDir.y, 0., -uDir.x) * aLine.x * (1. - .035 * z);
        p.y += aLine.y;
        p += normalize(cross(ahead, cameraPosition - p)) * position.x * .036;
        vCol = vec4(1., 1., 1., uTow * sin(k * 3.14) * sin(along * 3.14) * .9);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }
    }`;
  const TRAIL_F = `
    precision mediump float;
    varying float vAcross; varying vec4 vCol;
    void main() {
      float a = vCol.a * min(1., (1. - abs(vAcross)) * 3.);
      gl_FragColor = vec4(vCol.rgb * a, a);
    }`;

  function create({ THREE, scene, race, people, bodies }) {
    const track = race.track, look = weather(track.map.id, window.SH_RACE_SCENES?.[track.map.id]);
    const some = people.length > 2 ? 0.6 : 1;            // four pictures: fewer of everything
    const V = new THREE.Vector3(), time = { value: 0 }, spot = { at: 0, h: 0 };
    let clock = 0;

    const material = (vertexShader, fragmentShader, uniforms) => new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms: { uTime: time, ...uniforms }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const add = (geo, mat, order) => {
      const m = new THREE.Mesh(geo, mat);
      m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = order; m.visible = false;
      scene.add(m);
      return m;
    };
    /** A pool of copies of a small shape, with `names.length` vec4 numbers each, in one buffer. */
    function pool(base, index, count, names) {
      const geo = new THREE.InstancedBufferGeometry(), data = new Float32Array(count * names.length * 4);
      const buffer = new THREE.InstancedInterleavedBuffer(data, names.length * 4).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', new THREE.Float32BufferAttribute(base, 3));
      geo.setIndex(index);
      names.forEach((n, i) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
      geo.instanceCount = 0;
      return { geo, data, buffer };
    }

    // --- Smoke, dust, spray, sparks and confetti
    const parts = pool([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3], PARTS, ['aPos', 'aVel', 'aLook', 'aSize']);
    const partMesh = add(parts.geo, material(PART_V, PART_F), 5);
    let partAt = 0, partNew = false, partUntil = 0;
    function spawn(kind, x, y, z, vx, vy, vz, life, color, alpha, from, to, drag, fall) {
      const d = parts.data, o = partAt * 16;
      d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = clock;
      d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life;
      d[o + 8] = (color >> 16 & 255) / 255; d[o + 9] = (color >> 8 & 255) / 255; d[o + 10] = (color & 255) / 255; d[o + 11] = kind * 2 + alpha;
      d[o + 12] = from; d[o + 13] = to; d[o + 14] = drag; d[o + 15] = fall;
      partAt = (partAt + 1) % PARTS;
      parts.geo.instanceCount = Math.max(parts.geo.instanceCount, partAt || PARTS);
      partUntil = Math.max(partUntil, clock + life); partNew = true;
    }
    const any = w => (Math.random() - 0.5) * 2 * w;
    /** How many to make in dt at this many a second. */
    const due = (rate, dt) => Math.floor(rate * some * dt + Math.random());

    // --- Flames
    const strip = [], stripAt = [], ROWS = 6;
    for (let i = 0; i <= ROWS; i++) strip.push(-1, i / ROWS, 0, 1, i / ROWS, 0);
    for (let i = 0; i < ROWS; i++) stripAt.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
    for (const part of [1, 2]) { const o = strip.length / 3; strip.push(-1, -1, part, 1, -1, part, 1, 1, part, -1, 1, part); stripAt.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    const flames = pool(strip, stripAt, FLAMES, ['aPos', 'aDir', 'aCol']);
    const flameMesh = add(flames.geo, material(FLAME_V, FLAME_F), 6);
    let lit = 0;
    /** seed: a whole number, so that no two flicker alike. high: metres above the road (below 1), for the light on it. */
    function flame(x, y, z, width, dx, dy, dz, color, glow, seed, high) {
      if (lit >= FLAMES) return;
      const d = flames.data, o = lit++ * 12;
      d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = width;
      d[o + 4] = dx; d[o + 5] = dy; d[o + 6] = dz; d[o + 7] = seed + clamp(high, 0, 0.95);
      d[o + 8] = (color >> 16 & 255) / 255; d[o + 9] = (color >> 8 & 255) / 255; d[o + 10] = (color & 255) / 255; d[o + 11] = glow;
    }

    // --- Skid marks: pieces that share their ends, so there are no seams. The last piece grows with the wheel.
    const skidPos = new Float32Array(SKIDS * 12), skidLine = new Float32Array(SKIDS * 16), skidIndex = [];
    for (let i = 0; i < SKIDS; i++) skidIndex.push(i * 4, i * 4 + 1, i * 4 + 3, i * 4, i * 4 + 3, i * 4 + 2);
    const skidGeo = new THREE.BufferGeometry();
    const skidAttr = [new THREE.BufferAttribute(skidPos, 3), new THREE.BufferAttribute(skidLine, 4)];
    for (const a of skidAttr) a.setUsage(THREE.DynamicDrawUsage);
    skidGeo.setAttribute('position', skidAttr[0]); skidGeo.setAttribute('aLine', skidAttr[1]); skidGeo.setIndex(skidIndex); skidGeo.setDrawRange(0, 0);
    const lineUniforms = () => ({
      uMode: { value: 0 }, uSpeed: { value: 0 }, uTow: { value: 0 }, uAspect: { value: 1 }, uAlpha: { value: look.skid[1] },
      uCar: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3() },
      uColor: { value: new THREE.Vector3((look.skid[0] >> 16 & 255) / 255, (look.skid[0] >> 8 & 255) / 255, (look.skid[0] & 255) / 255) }, uTint: { value: new THREE.Vector3(1, 1, 1) },
    });
    const skidMesh = add(skidGeo, material(TRAIL_V, TRAIL_F, lineUniforms()), 1);
    let skidAt = 0, skidFull = false, skidFrom = SKIDS, skidTo = -1, skidUntil = 0;
    /** One end of a piece: its two corners. */
    function skidEnd(q, end, x, y, z, sx, sz, strength) {
      for (let k = 0; k < 2; k++) {
        const i = q * 4 + end * 2 + k, side = k ? 1 : -1;
        skidPos[i * 3] = x + sx * side; skidPos[i * 3 + 1] = y; skidPos[i * 3 + 2] = z + sz * side;
        skidLine[i * 4] = side; skidLine[i * 4 + 1] = clock; skidLine[i * 4 + 2] = strength;
      }
      skidFrom = Math.min(skidFrom, q); skidTo = Math.max(skidTo, q); skidUntil = clock + 13;
    }
    function skid(m, x, z, slide, car) {
      spot.at = car.at; spot.h = 0;
      const y = track.ground(x, z, spot).y + SKID_HIGH;
      if (!m.on) { m.on = true; m.piece = -1; m.x = x; m.y = y; m.z = z; m.strength = 0; return; }
      const dx = x - m.x, dz = z - m.z, len = Math.hypot(dx, dz);
      if (len > 7) { m.on = false; return; }
      if (len < 0.25) return;
      const wide = 0.12 + slide * 0.05, sx = dz / len * wide, sz = -dx / len * wide, strength = clamp(slide * 1.25, 0.2, 1);
      if (m.piece < 0) {
        m.piece = skidAt; skidAt = (skidAt + 1) % SKIDS; if (!skidAt) skidFull = true;
        if (!m.strength) { m.sx = sx; m.sz = sz; }
        skidEnd(m.piece, 0, m.x, m.y, m.z, m.sx, m.sz, m.strength);
      }
      skidEnd(m.piece, 1, x, y, z, sx, sz, strength);
      if (len > SKID_LONG) { m.piece = -1; m.x = x; m.y = y; m.z = z; m.sx = sx; m.sz = sz; m.strength = strength; }
    }
    function skidStop(m) {
      if (!m.on) return;
      m.on = false;
      if (m.piece < 0) return;
      for (const i of [m.piece * 4 + 2, m.piece * 4 + 3]) skidLine[i * 4 + 2] = 0;       // it fades out along its last piece
      skidFrom = Math.min(skidFrom, m.piece); skidTo = Math.max(skidTo, m.piece);
    }
    function upload(attr, from, to) {
      attr.clearUpdateRanges(); attr.addUpdateRange(from, to - from); attr.needsUpdate = true;
    }

    // --- Lines of speed at the edges, and the air behind another car
    const linePos = [], lineAt = [], lineIndex = [], EDGE = people.length > 2 ? 18 : 28, AIR = 14;
    for (let i = 0; i < EDGE + AIR; i++) {
      const edge = i < EDGE, o = linePos.length / 3, r = (i * 0.618) % 1, side = i % 2 ? 1 : -1;
      const four = edge ? [(i + r * 0.7) / EDGE * Math.PI * 2, r, 1.7 + r * 1.3, 0.22 + r * 0.25] : [side * (0.95 + r * 0.8), 0.35 + ((i * 0.29) % 1) * 1.5, (i * 0.37) % 1, 1.5 + r];
      for (const along of [0, 0.5, 1]) for (const across of [-1, 1]) { linePos.push(across, along, edge ? 0 : 1); lineAt.push(...four); }
      lineIndex.push(o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 5, o + 2, o + 5, o + 4);
    }
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
    lineGeo.setAttribute('aLine', new THREE.Float32BufferAttribute(lineAt, 4));
    lineGeo.setIndex(lineIndex);
    const lineMesh = add(lineGeo, material(TRAIL_V, TRAIL_F, lineUniforms()), 7), U = lineMesh.material.uniforms;
    U.uMode.value = 1;

    const mine = race.cars.map(() => ({ marks: [0, 1, 2, 3].map(() => ({ on: false, piece: -1, x: 0, y: 0, z: 0, sx: 0, sz: 0, strength: 0 })), tier: 1, kick: 0, boosted: false, speed: 0, party: 0, near: true }));

    const sparks = (x, y, z, vx, vz, n, power, color) => {
      for (let i = 0; i < n; i++) spawn(SPARK, x, y, z, vx + any(5 + power * 4), 1.5 + Math.random() * (3 + power * 4), vz + any(5 + power * 4), 0.3 + Math.random() * 0.35, i % 3 ? color : 0xffffff, 1, 0.045 + power * 0.02, 0.03, 1.6, 14);
    };
    const poof = (x, y, z, vx, vz, n, color, alpha, size) => {
      for (let i = 0; i < n; i++) { const a = i / n * 6.283 + Math.random(); spawn(PUFF, x + Math.sin(a) * 0.7, y + 0.2, z + Math.cos(a) * 0.7, vx + Math.sin(a) * 3.2, 0.6 + Math.random(), vz + Math.cos(a) * 3.2, 0.55 + Math.random() * 0.4, color, alpha, size * 0.4, size, 3, 0); }
    };
    const confetti = (x, y, z, vx, vy, vz) => spawn(CHIP, x, y, z, vx, vy, vz, 1.6 + Math.random() * 1.2, PARTY[Math.floor(Math.random() * 5)], 1, 0.11, 0.11, 1.3, 1.7);

    /** Sparks where the car rubs along a wall. */
    function scrape(dt, car, b, vx, vz) {
      const p = track.samples[car.at], room = p.half + track.kerb + track.grass, off = (b.x - p.x) * p.tz - (b.z - p.z) * p.tx;
      if (Math.abs(off) < room - 2.4) return;
      const s = Math.sin(b.h), c = Math.cos(b.h);
      for (let k = 0; k < 4; k++) {
        const f = k < 2 ? car.spec.halfL : -car.spec.halfL, l = k % 2 ? car.spec.halfW : -car.spec.halfW, x = b.x + s * f + c * l, z = b.z + c * f - s * l;
        if (room - Math.abs((x - p.x) * p.tz - (z - p.z) * p.tx) > 0.07) continue;
        const inward = off > 0 ? -1 : 1;
        for (let n = due(60, dt); n > 0; n--) spawn(SPARK, x, b.y + 0.3 + Math.random() * 0.4, z, vx * 0.74 + inward * p.tz * Math.random() * 4 + any(1), 1 + Math.random() * 3, vz * 0.74 - inward * p.tx * Math.random() * 4 + any(1), 0.25 + Math.random() * 0.3, Math.random() < 0.4 ? 0xffe9a8 : 0xffa51f, 1, 0.05, 0.03, 1.5, 13);
      }
    }

    const fx = {
      /** Once a frame for each car. b: its body in the picture { g, x, y, z, h, slope, look }; feet: its wheels on the ground, 4 x [x, z]. */
      car(dt, i, car, b, feet) {
        const me = mine[i], s = Math.sin(b.h), c = Math.cos(b.h), vx = s * car.u + c * car.v, vz = c * car.u - s * car.v;
        me.near = false;
        for (const p of people) if (p === car || (p.x - car.x) ** 2 + (p.z - car.z) ** 2 < FAR * FAR) me.near = true;
        const boosting = car.boost > 0, tier = car.drift.tier;
        if (boosting && !me.boosted) me.kick = 1;
        me.boosted = boosting;
        me.kick = Math.max(0, me.kick - dt * 2.6);
        me.speed += ((boosting ? 1 : ramp(car.u, 50, 66) * 0.6) - me.speed) * (1 - Math.exp(-dt * 5));
        if (!me.near) { for (const m of me.marks) skidStop(m); return; }

        for (let k = 0; k < 4; k++) {
          const wheel = car.wheels[k], x = feet[k][0], z = feet[k][1], rear = k > 1, out = k % 2 ? -1 : 1;
          const y = b.y + (rear ? -car.spec.rear : car.spec.front) * b.slope, soft = wheel.surface === 'grass';
          if (car.air) { skidStop(me.marks[k]); continue; }
          if (!soft && wheel.slide > (rear ? 0.3 : 0.6)) skid(me.marks[k], x, z, wheel.slide, car); else skidStop(me.marks[k]);
          if (!rear) continue;
          // Smoke goes out to the sides of the car, so that the road ahead stays in sight.
          const sx = c * out, sz = -s * out;
          if (!soft && wheel.surface !== 'ice' && look.spray !== 'snow' && wheel.slide > 0.3) for (let n = due(wheel.slide * 14, dt); n > 0; n--) {
            spawn(PUFF, x + any(0.15), y + 0.22, z + any(0.15), vx * 0.3 + sx * (0.8 + Math.random() * 1.4), 0.7 + Math.random() * 0.8, vz * 0.3 + sz * (0.8 + Math.random() * 1.4), 0.5 + Math.random() * 0.45, look.smoke, 0.76, 0.26, 0.85 + Math.random() * 0.45, 2.2, 0);
          }
          if (soft && car.u > 6) {
            const fast = ramp(car.u, 6, 30);
            for (let n = due(9 + fast * 9, dt); n > 0; n--) spawn(PUFF, x, y + 0.2, z, vx * 0.35 + sx * Math.random() * 2, 0.8 + Math.random(), vz * 0.35 + sz * Math.random() * 2, 0.5 + Math.random() * 0.45, look.dust, 0.7, 0.2, 0.8 + fast * 0.4, 2.4, 0);
            for (let n = due(8 + fast * 12, dt); n > 0; n--) spawn(CHIP, x, y + 0.1, z, vx * 0.45 + any(2), 2 + Math.random() * 3, vz * 0.45 + any(2), 0.5 + Math.random() * 0.3, look.clod, 1, 0.085, 0.06, 0.8, 11);
          } else if (car.u > 9 && (look.spray === 'water' || look.spray === 'snow' || wheel.surface === 'ice')) {
            const wet = look.spray === 'water', fast = ramp(car.u, 9, 45), hard = fast + wheel.slide;
            for (let n = due(4 + hard * 8, dt); n > 0; n--) spawn(PUFF, x, y + 0.12, z, vx * 0.5 + sx * (0.6 + Math.random()), 0.9 + Math.random() * (0.8 + fast), vz * 0.5 + sz * (0.6 + Math.random()), 0.35 + Math.random() * 0.3, wet ? look.water : look.dust, wet ? 0.5 : 0.9, 0.13, 0.5 + hard * 0.25, 2.4, 1);
            for (let n = due(3 + hard * 8, dt); n > 0; n--) spawn(wet ? SPARK : CHIP, x, y + 0.1, z, vx * 0.55 + sx * (1 + Math.random() * 3), 1.6 + Math.random() * 2.6, vz * 0.55 + sz * (1 + Math.random() * 3), 0.35 + Math.random() * 0.25, wet ? look.water : 0xffffff, wet ? 0.6 : 0.95, wet ? 0.028 : 0.05, 0.02, 1, 12);
          }
          // The charge of a drift: sparks and a small flame at the rear wheels, in the colour of the boost it will give.
          if (car.drift.charge > 0.25 && !boosting && (car.drift.on || tier)) {
            for (let n = due(tier ? 16 + tier * 9 : 10, dt); n > 0; n--) spawn(SPARK, x, y + 0.08, z, vx * 0.62 + sx * Math.random() * 4 + any(1.2), 1.4 + Math.random() * (2 + tier), vz * 0.62 + sz * Math.random() * 4 + any(1.2), 0.22 + Math.random() * 0.25, Math.random() < 0.35 ? HOT[tier] : TIER[tier], 1, 0.035 + tier * 0.012, 0.02, 1.4, 12);
            if (tier) flame(x - s * 0.2, y + 0.16, z - c * 0.2, 0.15 + tier * 0.035, -s * (0.5 + tier * 0.16) + sx * 0.25, 0.22, -c * (0.5 + tier * 0.16) + sz * 0.25, TIER[tier], 0.75, i * 5 + k, 0.1);
          }
        }
        if (car.u > 7 && !car.air) scrape(dt, car, b, vx, vz);

        const pipes = b.look.exhausts || [];
        spot.at = car.at; spot.h = b.h;
        const high = boosting ? track.ground(b.x - s * 3, b.z - c * 3, spot).y : 0;      // the road behind the car
        for (let k = 0; k < Math.min(2, pipes.length); k++) {
          V.set(pipes[k][0], pipes[k][1], pipes[k][2]).applyMatrix4(b.g.matrix);
          if (boosting) {
            const t = me.tier, end = Math.min(1, car.boost * 5), long = (2.3 + t * 0.3) * (1 + me.kick * 0.3) * (0.35 + 0.65 * end);
            flame(V.x, V.y, V.z, (0.25 + t * 0.03) * (1 + me.kick * 0.5) * (0.5 + 0.5 * end), -s * long, -b.slope * long, -c * long, TIER[t], (0.8 + me.kick * 0.2) * end, i * 3 + k * 2, V.y - high - 0.06);
            for (let n = due(9 + me.kick * 60, dt); n > 0; n--) spawn(SPARK, V.x, V.y, V.z, vx * 0.7 - s * 4 + any(1.6), any(1.2) + 0.5, vz * 0.7 - c * 4 + any(1.6), 0.25 + Math.random() * 0.2, Math.random() < 0.5 ? HOT[t] : TIER[t], 1, 0.04, 0.015, 1.5, 4);
          } else if (car.u < 6 && car.throttle > 0.15) {
            // Revving at the start
            for (let n = due(car.throttle * 5, dt); n > 0; n--) spawn(PUFF, V.x, V.y, V.z, -s * (1 + car.throttle * 2) + any(0.3), 0.4, -c * (1 + car.throttle * 2) + any(0.3), 0.6 + Math.random() * 0.4, look.smoke, 0.38, 0.09, 0.42, 1.8, -0.8);
          }
        }

        if (me.party > 0) {
          me.party -= dt;
          const p = track.samples[car.at];
          for (let n = due(80, dt); n > 0; n--) {
            const ahead = 7 + Math.random() * 20, side = any(p.half);
            confetti(b.x + p.tx * ahead + p.tz * side, b.y + 3.5 + Math.random() * 3.5, b.z + p.tz * ahead - p.tx * side, vx * 0.8 + any(1.5), -0.5 + any(1), vz * 0.8 + any(1.5));
          }
        }
      },

      /** Something happened in the race: see race.advance(). */
      event(e, car) {
        if (e.type === 'go') { for (const x of race.cars) if (x.throttle > 0.4) for (const k of [2, 3]) poof(bodies[x.index].feet[k][0], x.y, bodies[x.index].feet[k][1], 0, 0, 2, look.smoke, 0.6, 1); return; }
        if (!car) return;
        const me = mine[car.index], s = Math.sin(car.h), c = Math.cos(car.h), vx = (s * car.u + c * car.v) * 0.6, vz = (c * car.u - s * car.v) * 0.6;
        if (e.type === 'boost') { me.tier = clamp(e.tier || 1, 1, 3); me.kick = 1; }
        if (e.type === 'finish') {
          me.party = 3;
          if (people.includes(car)) for (const side of [1, -1]) for (let i = 0; i < 16; i++) { const a = track.place(10 + i, side * (track.samples[0].half + 0.5)); confetti(a.x, a.y + 0.8, a.z, -side * track.samples[0].tz * (1 + Math.random() * 7) + any(1), 5 + Math.random() * 4, side * track.samples[0].tx * (1 + Math.random() * 7) + any(1)); }
        }
        if (e.type === 'lap' && people.includes(car)) me.party = 0.45;
        if (!me.near) return;
        const power = clamp(e.power ?? 0.3, 0, 1);
        if (e.type === 'land' && power > 0.12) for (const f of bodies[car.index].feet) poof(f[0], car.y, f[1], vx * 0.6, vz * 0.6, 2, car.wheels[2].surface === 'grass' || look.spray === 'snow' ? look.dust : look.smoke, 0.55, 0.6 + power * 0.5);
        if (e.type === 'putBack') poof(car.x, car.y + 0.3, car.z, 0, 0, 10, 0xffffff, 0.7, 1.1);
        if (e.type === 'wall') {
          const p = track.samples[car.at], side = (car.x - p.x) * p.tz - (car.z - p.z) * p.tx > 0 ? 1 : -1;
          const f = (s * p.tz - c * p.tx) * side > 0 ? 1.6 : -1.6;      // the end that points at the wall
          sparks(car.x + s * f + p.tz * side * 0.85, car.y + 0.5, car.z + c * f - p.tx * side * 0.85, vx, vz, Math.round((5 + power * 12) * some), power, 0xffb638);
        }
        if (e.type === 'bump') {
          const o = race.cars.find(x => x.id === e.other);
          if (o) sparks((car.x + o.x) / 2, car.y + 0.55, (car.z + o.z) / 2, vx, vz, Math.round((5 + power * 9) * some), power, 0xffd36a);
        }
      },

      update(dt) {
        clock += dt; time.value = clock;
        if (partNew) { parts.buffer.needsUpdate = true; partNew = false; }
        partMesh.visible = partUntil > clock;
        flameMesh.visible = lit > 0;
        if (lit) { flames.geo.instanceCount = lit; flames.buffer.needsUpdate = true; lit = 0; }
        skidMesh.visible = skidUntil > clock;
        if (skidTo >= 0) {
          skidGeo.setDrawRange(0, (skidFull ? SKIDS : skidAt) * 6);
          upload(skidAttr[0], skidFrom * 12, (skidTo + 1) * 12); upload(skidAttr[1], skidFrom * 16, (skidTo + 1) * 16);
          skidFrom = SKIDS; skidTo = -1;
        }
      },

      /** Just before the picture of one player is drawn: v { car, camera, fov, area }. */
      eachView(v) {
        const me = mine[v.car.index], b = bodies[v.car.index], tow = ramp(v.car.tow, 0.3, 0.6);
        U.uSpeed.value = Math.min(1, me.speed + me.kick * 0.3); U.uTow.value = tow;
        lineMesh.visible = U.uSpeed.value > 0.02 || tow > 0.02;
        if (!lineMesh.visible) return;
        U.uAspect.value = v.camera.aspect;
        U.uCar.value.set(b.x, b.y, b.z); U.uDir.value.set(Math.sin(b.h), Math.cos(b.h), b.slope);
        const hot = me.boosted ? HOT[me.tier] : 0xffffff;
        U.uTint.value.set((hot >> 16 & 255) / 255, (hot >> 8 & 255) / 255, (hot & 255) / 255);
      },
    };
    return fx;
  }

  window.SH_RACE_FX = { create, weather };
})();
