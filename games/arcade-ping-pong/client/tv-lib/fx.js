// Small Hours Ping Pong: the effects. The ball's trail, what a hit, a bounce, the net and a point look like.
//
//   const fx = SH_PONG_FX.createEffects(THREE, scene);
//   fx.trail(on, ball.position, spin, power)         every frame; spin and power of the last stroke
//   fx.hit(position, { kind, power, wing, clean })   the fields of a 'hit' or 'tap' of the match, and before
//                                                    trail() in that frame. clean counts only with a wing.
//   fx.bounce(x, z, color, spin)   fx.net(x, y)      x, y, z of the ball in the world
//   fx.point(end)                                    0 or 1: the end that won it
//   fx.update(dt)                                    after the calls above, slowed down when the match is
//   const ball = SH_PONG_FX.createBall(THREE, radius)   the ball itself: a mesh to put where it is. Drawn after
//                                                    the effects, so that none ever covers it
//
// The spin has a shape AND a colour, so it reads without telling colours apart:
//   topspin   orange arrowheads that point where the ball goes
//   backspin  blue open rings, a chain of bubbles
//   flat      a plain white streak, nothing on it
//
// At most three draw calls: the ribbon, one pool of small quads that move by themselves in the vertex
// shader (written once, when they start) and the net. Colours are mixed on top, not added: light that is
// only added disappears on sand, so every shape brings its own dark edge.
(function () {
  'use strict';

  const { TABLE } = window.SH_PONG_BALL;
  const N = 26, LIVE_S = 0.34, LAG_S = 0.035;   // points of the ribbon, how long each is seen, and a mark comes this long after the ball
  const POOL = 176, STEP = 16;               // quads, and numbers for each
  const SPIN = 0.3;                          // from here the match calls it topspin or backspin
  const HARD = 0.6;
  const SPARK = 0, RING = 1, ARROW = 2, BEAD = 3, STAR = 4, BURST = 5, PAPER = 6, PUFF = 7, BROKEN = 8, FLAT = 9, HALF = 12;
  const rgb = hex => [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
  const WHITE = rgb(0xf4f7ff), WARM = rgb(0xff9a1f), COOL = rgb(0x3dbdff), GOLD = rgb(0xffd53d), HOT = rgb(0xfff0c2), RED = rgb(0xff4256), GREY = rgb(0x9aa7bd), DUST = rgb(0xd5def5);
  const PARTY = [rgb(0x38bdf8), rgb(0xa78bfa), rgb(0xfb7185), rgb(0xfacc15), WHITE];
  const TONE = { '-1': COOL, 0: WHITE, 1: WARM };
  const num = (v, or) => (Number.isFinite(v) ? v : or);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const any = r => (Math.random() * 2 - 1) * r;

  // Colours stay as they are written, for the page: no light falls on any of this.
  const INK = 'const vec3 INK = vec3(0.02, 0.03, 0.09);';

  const QUAD_VERTEX = `
    attribute vec4 aFrom, aGo, aLook, aTone; uniform float uTime;
    varying mediump vec2 vQ; varying mediump vec2 vOn; varying mediump vec4 vTone; varying mediump vec3 vU;
    void main() {
      float t = uTime - aFrom.w, u = t / aGo.w, size = aLook.x, shape = aLook.z;
      if (u < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
      vQ = position.xy; vTone = aTone; vU = vec3(u, shape, aLook.y); vOn = vec2(0.0);
      if (shape > 8.5) {                                       // flat on the table, its x along the way of the ball
        vec2 dir = normalize(aGo.xz), wide = shape > 11.5 ? vec2(size, aLook.y) : vec2(size);
        vec2 at = aFrom.xz + dir * vQ.x * wide.x + vec2(-dir.y, dir.x) * vQ.y * wide.y;
        vOn = at;
        gl_Position = projectionMatrix * viewMatrix * vec4(at.x, aFrom.y, at.y, 1.0);
        return;
      }
      float s = (1.0 - exp(-3.0 * t)) / 3.0;                   // the air slows it down
      vec3 p = aFrom.xyz + aGo.xyz * s; p.y -= 0.5 * aLook.w * t * t;
      vec3 go = aGo.xyz * exp(-3.0 * t); go.y -= aLook.w * t;
      vec4 at = viewMatrix * vec4(p, 1.0), next = viewMatrix * vec4(p + go * 0.02, 1.0);
      vec2 way = next.xy / next.z - at.xy / at.z;              // where it goes on the screen (z is negative ahead)
      way *= at.z; float fast = length(way) * 50.0;
      vec2 dir = fast > 0.0005 ? normalize(way) : vec2(1.0, 0.0), wide = vec2(size);
      if (shape < 0.5) wide.x += fast * 0.03;
      else if (shape > 1.5 && shape < 3.5) wide *= (0.66 + 0.11 * -at.z) * min(1.0, 0.55 + u * 3.0);   // as clear at the far end
      else if (shape > 3.5 && shape < 5.5) { dir = vec2(cos(aLook.y), sin(aLook.y)); wide *= min(1.0, 0.45 + u * 5.0) * (1.0 - u * u * 0.6); }
      else if (shape > 5.5 && shape < 6.5) { float a = aLook.y * (1.0 + t * 5.0); dir = vec2(cos(a), sin(a)); wide *= vec2(1.0, 0.18 + 0.5 * abs(sin(a * 1.7))); }
      else if (shape > 6.5 && shape < 7.5) wide *= 0.5 + 0.9 * sqrt(u);
      at.xy += dir * vQ.x * wide.x + vec2(-dir.y, dir.x) * vQ.y * wide.y;
      gl_Position = projectionMatrix * at;
    }`;

  // `body` is the shape and `edge` the shape with its dark rim; both 0..1.
  const QUAD_FRAGMENT = `
    precision mediump float; varying vec2 vQ; varying vec2 vOn; varying vec4 vTone; varying vec3 vU; ${INK}
    float inside(float d, float px) { return clamp(0.5 - d / px, 0.0, 1.0); }
    float line(float d, float w, float px) { return inside(abs(d) - w, px); }
    void main() {
      vec2 q = vQ, a = abs(q); float u = vU.x, shape = vU.y, left = 1.0 - u, r = length(q), px = max(fwidth(q.x), fwidth(q.y)) * 1.4;
      float body = 0.0, edge = 0.0, fade = min(1.0, left * 2.2);
      if (shape < 0.5) { float d = a.y - 0.75 * (1.0 - a.x); edge = inside(d, 0.35); body = inside(d + 0.16, 0.3); }
      else if (shape < 1.5) { float d = r - mix(0.3, 0.86, 1.0 - left * left), w = 0.012 + 0.05 * left; body = line(d, w, px); edge = line(d, w + 0.04, px) * 0.8; fade = left; }
      else if (shape < 2.5) { float d = max(abs(q.x + a.y * 0.9 - 0.3) - 0.36, a.y - 0.82); edge = inside(d - 0.1, px); body = inside(d + 0.06, px); }
      else if (shape < 3.5) { float d = abs(r - 0.62) - 0.17; edge = inside(d - 0.16, px); body = inside(d, px); }
      else if (shape < 5.5) {
        float d = sqrt(a.x) + sqrt(a.y) - 0.98; vec2 k = abs(vec2(q.x + q.y, q.x - q.y)) * (shape < 4.5 ? 1.7 : 0.95);
        d = min(d, sqrt(k.x) + sqrt(k.y) - 0.98); edge = inside(d, px * 2.0); body = inside(d + 0.1, px * 2.0);
      }
      else if (shape < 6.5) body = edge = 1.0;
      else if (shape < 7.5) { body = 1.0; edge = max(0.0, 1.0 - r * r); edge *= edge * left; fade = 1.0; }
      else if (shape < 8.5) { float d = r - mix(0.35, 0.8, u); body = line(d, 0.07, px) * step(0.45, fract(atan(q.y, q.x) * 1.1141 + 0.2)); edge = body; }
      else if (shape < 11.5) {                                 // a bounce: a ring, and the mark of its spin
        if (abs(vOn.x) > ${TABLE.halfW.toFixed(4)} || abs(vOn.y) > ${TABLE.halfL.toFixed(4)}) discard;
        float grow = 1.0 - left * left, d = r - mix(0.1, 0.52, grow), w = 0.012 + 0.05 * left;
        body = line(d, w, px); edge = body + 0.4 * left * max(0.0, 1.0 - r * 2.2);
        if (shape > 10.5) body = max(body, line(r - mix(0.1, 0.8, grow), w * 0.8, px));                 // twice: it stops there
        else if (shape > 9.5) body = max(body, inside(max(abs(q.x + a.y * 0.8 - mix(0.4, 0.9, grow)) - 0.075, a.y - 0.4), px));   // jumps on
        edge = max(edge, body); body = edge > 0.0 ? 1.0 : 0.0; fade = left;
      } else {                                                 // half a table lit along its edges
        vec2 far = (1.0 - a) * vec2(0.685, 0.7625); float d = min(far.x, far.y);
        body = 1.0; edge = inside(d - 0.022, 0.012) + 0.3 * max(0.0, 1.0 - d * 5.0) + 0.1; edge *= smoothstep(0.0, 0.12, u); fade = left;
      }
      float see = min(1.0, edge) * fade;
      gl_FragColor = vec4(mix(INK, vTone.rgb, body) * see, see * (1.0 - vTone.a));
    }`;

  const RIBBON_VERTEX = `
    attribute vec3 aDir; attribute vec2 aSide; attribute vec4 aTone; varying mediump vec4 vTone; varying mediump float vS;
    void main() {
      vec3 w = cross(aDir, cameraPosition - position); w *= aSide.x * aSide.y / max(length(w), 0.0001);
      vTone = aTone; vS = aSide.x;
      gl_Position = projectionMatrix * viewMatrix * vec4(position + w, 1.0);
    }`;
  const RIBBON_FRAGMENT = `
    precision mediump float; varying vec4 vTone; varying float vS; ${INK}
    void main() {
      float a = abs(vS), core = 1.0 - smoothstep(0.5, 0.72, a), see = vTone.a * (core + (1.0 - core) * 0.55 * (1.0 - smoothstep(0.7, 1.0, a)));
      gl_FragColor = vec4(mix(INK, mix(vTone.rgb, vec3(1.0), 0.75 * (1.0 - smoothstep(0.0, 0.4, a))), core) * see, see);
    }`;

  // The net bulges where the ball went in and swings out. Only the threads near it are drawn, brighter.
  const NET_VERTEX = `
    uniform vec4 uHit; varying mediump vec3 vN; varying mediump float vNear;
    void main() {
      vec2 off = (position.xy - uHit.xy) * vec2(1.0, 1.5); float d = dot(off, off), hang = 1.0 - uv.y * 0.75;
      vNear = exp(-d * 9.0); vN = vec3(uv, uHit.z);
      vec3 p = position; p.z += uHit.w * hang * exp(-d * 14.0) * cos(uHit.z * 26.0) * exp(-uHit.z * 4.0) * 0.13;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`;
  const NET_FRAGMENT = `
    precision mediump float; varying vec3 vN; varying float vNear;
    void main() {
      vec2 g = abs(fract(vN.xy * vec2(56.0, 5.0)) - 0.5), w = min(vec2(0.5), fwidth(vN.xy) * vec2(56.0, 5.0));
      float thread = max(smoothstep(0.42 - w.x, 0.46, g.x), smoothstep(0.42 - w.y, 0.46, g.y));
      float see = thread * min(1.0, vNear * 1.5) * max(0.0, 1.0 - vN.z / 0.7);
      gl_FragColor = vec4(vec3(0.95, 0.97, 1.0) * see, see);
    }`;

  // Round the ball a thin dark edge, on the screen never much under two pixels: it has to be seen in front of a
  // panda too. The same picture, half clear and drawn through things, shows it behind the player's own paddle.
  const BALL_VERTEX = `
    uniform float uSize; varying mediump vec3 vQ;
    void main() {
      vec4 at = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); float wide = uSize * 1.12 + 0.0026 * -at.z;
      vQ = vec3(position.xy, uSize / wide); at.xy += position.xy * wide;
      gl_Position = projectionMatrix * at;
    }`;
  const BALL_FRAGMENT = `
    precision mediump float; uniform float uSeen; varying vec3 vQ; ${INK}
    void main() {
      float r = length(vQ.xy), px = fwidth(r), see = clamp((1.0 - r) / px, 0.0, 1.0) * uSeen;
      gl_FragColor = vec4(mix(INK, vec3(0.97, 0.98, 1.0), clamp((vQ.z - r) / px + 0.5, 0.0, 1.0)) * see, see);
    }`;
  const FIGURES = 1 << 1 | 1 << 2;           // the layers of the two players: a view that has both is a replay's

  function createBall(THREE, radius) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 14), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.55, transparent: true }));
    const square = new THREE.PlaneGeometry(2, 2);
    ball.renderOrder = 8;
    const disc = (seen, depthTest) => {
      const m = new THREE.Mesh(square, new THREE.ShaderMaterial({
        vertexShader: BALL_VERTEX, fragmentShader: BALL_FRAGMENT, uniforms: { uSize: { value: radius }, uSeen: { value: seen } }, transparent: true, depthWrite: false, depthTest,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      }));
      m.renderOrder = 7;
      ball.add(m);
      return m;
    };
    disc(1, true);
    const through = disc(0, false);
    // Only on the viewer's side and over the table, where nothing but their own paddle can be in the way.
    through.onBeforeRender = (renderer, scene, camera) => {
      const at = ball.position, near = at.z * Math.sign(camera.matrixWorld.elements[14]) > -0.4;
      through.material.uniforms.uSeen.value = near && at.y > TABLE.top && (camera.layers.mask & FIGURES) !== FIGURES ? 0.78 : 0;
      through.material.uniformsNeedUpdate = true;
    };
    return ball;
  }

  function createEffects(THREE, scene) {
    const uTime = { value: 0 }, uHit = { value: new THREE.Vector4(0, 0, 9, 1) }, tint = new THREE.Color(), tinted = [1, 1, 1];
    const material = (vertexShader, fragmentShader, uniforms) => new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    function mesh(geometry, mat, order) {
      const m = new THREE.Mesh(geometry, mat);
      m.frustumCulled = m.visible = false;
      m.renderOrder = order;
      scene.add(m);
      return m;
    }
    let now = 0;

    const netGeo = new THREE.PlaneGeometry(TABLE.halfW * 2 + 0.28, TABLE.net, 48, 5);
    const net = mesh(netGeo, material(NET_VERTEX, NET_FRAGMENT, { uHit }), 5);
    net.position.y = TABLE.top + TABLE.net / 2;

    // --- The pool: from (x y z, start), go (velocity, life), look (size, turn, shape, fall), tone (r g b, glow)
    const quad = new THREE.InstancedBufferGeometry(), data = new Float32Array(POOL * STEP).fill(-99);
    quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    const pool = new THREE.InstancedInterleavedBuffer(data, STEP).setUsage(THREE.DynamicDrawUsage);
    ['aFrom', 'aGo', 'aLook', 'aTone'].forEach((name, i) => quad.setAttribute(name, new THREE.InterleavedBufferAttribute(pool, 4, i * 4)));
    quad.instanceCount = POOL;
    const quads = mesh(quad, material(QUAD_VERTEX, QUAD_FRAGMENT, { uTime }), 6);
    let next = 0, busyUntil = 0;
    function put(shape, x, y, z, vx, vy, vz, life, size, tone, turn, fall, glow, delay) {
      const o = next * STEP, start = now + (delay || 0);
      next = (next + 1) % POOL;
      data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = start;
      data[o + 4] = vx; data[o + 5] = vy; data[o + 6] = vz; data[o + 7] = life;
      data[o + 8] = size; data[o + 9] = turn || 0; data[o + 10] = shape; data[o + 11] = fall || 0;
      data[o + 12] = tone[0]; data[o + 13] = tone[1]; data[o + 14] = tone[2]; data[o + 15] = glow || 0;
      busyUntil = Math.max(busyUntil, start + life);
      pool.needsUpdate = quads.visible = true;
    }

    // --- The ribbon: where the ball was, newest first
    const RS = 12, strip = new Float32Array(N * 2 * RS), idx = [], past = new Float32Array(N * 3), born = new Float32Array(N).fill(-9), tones = new Float32Array(N * 3), widths = new Float32Array(N);
    for (let i = 1; i < N; i++) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    const ribbonGeo = new THREE.BufferGeometry(), ribbonData = new THREE.InterleavedBuffer(strip, RS).setUsage(THREE.DynamicDrawUsage);
    [['position', 3, 0], ['aDir', 3, 3], ['aSide', 2, 6], ['aTone', 4, 8]].forEach(([name, n, at]) => ribbonGeo.setAttribute(name, new THREE.InterleavedBufferAttribute(ribbonData, n, at)));
    ribbonGeo.setIndex(idx);
    const ribbon = mesh(ribbonGeo, material(RIBBON_VERTEX, RIBBON_FRAGMENT, {}), 5);
    let running = false, kind = 0, spun = 0, fresh = true, golden = false, gone = 0, marks = 0, wayX = 0, wayZ = -1;

    function drawRibbon() {
      let seen = false, far = 0;
      for (let i = 0; i < N; i++) {
        const p = i * 3, a = Math.max(0, i - 1) * 3, b = Math.min(N - 1, i + 1) * 3, left = clamp(1 - (now - born[i]) / LIVE_S, 0, 1);
        if (i) far += Math.hypot(past[p] - past[p - 3], past[p + 1] - past[p - 2], past[p + 2] - past[p - 1]);
        if (left > 0) seen = true;
        const see = left * (running ? clamp((far - 0.02) / 0.09, 0, 1) : 1) * 0.92;      // never over the ball itself
        for (let s = 0; s < 2; s++) {
          const o = (i * 2 + s) * RS;
          strip[o] = past[p]; strip[o + 1] = past[p + 1]; strip[o + 2] = past[p + 2];
          strip[o + 3] = past[a] - past[b]; strip[o + 4] = past[a + 1] - past[b + 1]; strip[o + 5] = past[a + 2] - past[b + 2];
          strip[o + 6] = s ? -1 : 1; strip[o + 7] = widths[i] * (0.25 + 0.75 * left);
          strip[o + 8] = tones[p]; strip[o + 9] = tones[p + 1]; strip[o + 10] = tones[p + 2]; strip[o + 11] = see;
        }
      }
      ribbon.visible = seen;
      if (seen) ribbonData.needsUpdate = true;
    }

    /** Marks lie the same distance apart, however few pictures a second the TV draws. */
    function dropMarks(x, y, z, power, spin) {
      const dx = x - past[0], dy = y - past[1], dz = z - past[2], way = Math.hypot(dx, dy, dz);
      if (way < 1e-5) return;
      const every = kind ? 0.2 : 0.13;
      if (Math.hypot(dx, dz) > 0.001) { wayX = dx; wayZ = dz; }
      for (gone += way; gone >= every; gone -= every) {
        const k = 1 - (gone - every) / way, mx = past[0] + dx * k, my = past[1] + dy * k, mz = past[2] + dz * k, v = 0.25 / way;
        marks += 1;
        if (kind) put(kind > 0 ? ARROW : BEAD, mx, my, mz, dx * v, dy * v, dz * v, 0.34 + power * 0.12, 0.042 + Math.min(1, Math.abs(spin)) * 0.016 + power * 0.01, TONE[kind], 0, 0, 0, LAG_S);
        if (power > HARD && marks % (kind ? 2 : 3) === 0) put(SPARK, mx, my, mz, dx * v * 3 + any(0.5), dy * v * 3 + any(0.5), dz * v * 3 + any(0.3), 0.3, 0.011, HOT, 0, 1.5);
        if (golden && marks % 2) put(STAR, mx + any(0.05), my + any(0.05), mz, 0, 0, 0, 0.42, 0.038, GOLD, any(0.4), 0.3);
      }
    }

    // --- Hits
    /** n sparks in a fan around a direction. */
    function sparks(n, p, dx, dy, dz, wide, tone, life, size, fall) {
      for (let i = 0; i < n; i++) {
        const v = 0.55 + Math.random() * 0.65;
        put(SPARK, p.x, p.y, p.z, dx * v + any(wide), dy * v + any(wide), dz * v + any(wide * 0.6), life * (0.7 + Math.random() * 0.5), size, tone, 0, fall);
      }
    }

    return {
      trail(on, position, spin, power) {
        if (!on || !position) { running = false; return; }
        const { x, y, z } = position, hard = clamp(num(power, 0), 0, 1);
        spin = num(spin, 0);
        // A bounce takes spin away, but it is still the same stroke: only a new one changes the shape.
        if (!running || fresh || Math.abs(spin) > Math.abs(spun) + 0.02 || spin * spun < -0.01) kind = spin > SPIN ? 1 : spin < -SPIN ? -1 : 0;
        spun = spin;
        fresh = false;
        if (!running || Math.hypot(x - past[0], y - past[1], z - past[2]) > 0.9) {      // a new ball, not a flight
          for (let i = 0; i < N; i++) past.set([x, y, z], i * 3);
          born.fill(-9);
          running = true;
          gone = 0;
        } else dropMarks(x, y, z, hard, spin);
        past.copyWithin(3, 0); born.copyWithin(1, 0); tones.copyWithin(3, 0); widths.copyWithin(1, 0);
        past[0] = x; past[1] = y; past[2] = z;
        born[0] = now;
        const t = TONE[kind];
        tones[0] = t[0]; tones[1] = t[1]; tones[2] = t[2];
        widths[0] = (kind ? 0.014 : 0.024) + hard * hard * 0.026;
      },

      hit(position, shot) {
        const p = position, { kind: how, wing } = shot || {}, power = clamp(num(shot && shot.power, 0), 0, 1), dz = p.z > 0 ? -1 : 1;
        const quiet = how === 'tap' || how === 'block', edge = how === 'edge', perfect = !!wing && !quiet && !edge && num(shot.clean, 0) > 0.9;
        fresh = true;
        golden = perfect;
        const side = wing === 'fh' ? RED : WHITE, big = how === 'smash' ? 1 : power;
        if (quiet) { put(RING, p.x, p.y, p.z, 0, 0, 0, 0.22, 0.07, WHITE); return; }
        if (edge) {                                            // grey splinters and a ring that is not whole
          put(BROKEN, p.x, p.y, p.z, 0, 0, 0, 0.3, 0.11, GREY);
          sparks(6, p, 0, 0.5, dz * 0.4, 1.1, GREY, 0.35, 0.01, 7);
          return;
        }
        put(RING, p.x, p.y, p.z, 0, 0, 0, 0.26 + big * 0.1, 0.11 + big * 0.12, side);
        if (how === 'smash') {
          put(PUFF, p.x, p.y, p.z, 0, 0, 0, 0.2, 0.3, side, 0, 0, 0.8);
          put(BURST, p.x, p.y, p.z, 0, 0, 0, 0.26, 0.23, HOT, any(0.5));
          put(RING, p.x, p.y, p.z, 0, 0, 0, 0.4, 0.32, HOT, 0, 0, 0, 0.05);
          sparks(16, p, 0, -0.2, dz * 3.2, 2.6, HOT, 0.4, 0.014, 4);
        } else if (how === 'topspin') sparks(5 + Math.round(power * 8), p, 0, 2.6 + power, dz * 1.4, 0.8, WARM, 0.36, 0.012, 7);     // up over the ball
        else if (how === 'chop') sparks(5 + Math.round(power * 6), p, 0, -1.7, dz * 1.5, 0.8, COOL, 0.34, 0.012, 0);                  // down under it
        else if (how === 'lob') { put(RING, p.x, p.y + 0.04, p.z, 0, 0.9, 0, 0.4, 0.09, side); sparks(4, p, 0, 2.2, 0, 0.3, WHITE, 0.4, 0.01, 4); } else sparks(4 + Math.round(power * 9), p, 0, 0.3, dz * (1.6 + power * 2), 0.9 + power, power > HARD ? HOT : WHITE, 0.3, 0.012, 3);
        if (!perfect) return;
        put(PUFF, p.x, p.y, p.z, 0, 0, 0, 0.3, 0.26, GOLD, 0, 0, 0.7);
        put(STAR, p.x, p.y, p.z, 0, 0, 0, 0.38, 0.21, GOLD, 0);
        for (let i = 0; i < 9; i++) {
          const a = i / 9 * Math.PI * 2 + any(0.2), v = 0.75 + Math.random() * 0.6;
          put(STAR, p.x, p.y, p.z, Math.cos(a) * v, Math.sin(a) * v + 0.3, dz * 0.3, 0.5 + Math.random() * 0.25, 0.034 + Math.random() * 0.02, i % 3 ? GOLD : WHITE, any(0.5), 1.6, 0, Math.random() * 0.06);
        }
      },

      bounce(x, z, color, spin) {
        tint.set(color == null ? 0xffffff : color).convertLinearToSRGB().toArray(tinted);
        const turned = num(spin, 0) !== 0 && running ? kind : num(spin, 0) > SPIN ? 1 : num(spin, 0) < -SPIN ? -1 : 0;
        put(FLAT + (turned > 0 ? 1 : turned < 0 ? 2 : 0), x, TABLE.top + 0.004, z, wayX, 0, wayZ, 0.48, 0.3, tinted);
      },

      net(x, y) {
        const at = clamp(num(x, 0), -TABLE.halfW, TABLE.halfW), up = clamp(num(y, TABLE.top + TABLE.net), TABLE.top + 0.02, TABLE.top + TABLE.net + 0.01), s = wayZ > 0 ? 1 : -1;
        uHit.value.set(at, up - TABLE.top - TABLE.net / 2, 0, s);
        net.visible = true;
        for (let i = 0; i < 5; i++) put(PUFF, at + any(0.05), up + any(0.02), -s * 0.03, any(0.5), 0.1 + Math.random() * 0.4, -s * 0.35, 0.45 + Math.random() * 0.2, 0.06, DUST, 0, 0, 0.25);
        put(BROKEN, at, up, -s * 0.02, 0, 0, 0, 0.32, 0.12, WHITE);
      },

      /** The winner's half lights up and paper flies from its two corners at the net. */
      point(end) {
        const s = end === 1 ? -1 : 1;
        golden = false;
        put(HALF, 0, TABLE.top + 0.005, s * TABLE.halfL / 2, 0, 0, s, 1.1, TABLE.halfL / 2, GOLD, TABLE.halfW);
        for (let i = 0; i < 56; i++) {
          const c = i % 2 ? 1 : -1;
          put(PAPER, c * (TABLE.halfW + 0.08), TABLE.top + 0.08, s * 0.12, c * (0.1 + any(0.8)), 2.3 + Math.random() * 2.2, s * Math.random() * 1.7, 1.1 + Math.random() * 0.6, 0.02 + Math.random() * 0.012, PARTY[i % 5], 1 + Math.random() * 3, 2.1, 0, Math.random() * 0.12);
        }
      },

      update(dt) {
        now += dt;
        uTime.value = now;
        drawRibbon();
        if (quads.visible && now > busyUntil) quads.visible = false;
        if (net.visible) { uHit.value.z += dt; if (uHit.value.z > 0.7) net.visible = false; }
      },
    };
  }

  window.SH_PONG_FX = { createEffects, createBall };
})();
