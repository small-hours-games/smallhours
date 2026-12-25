// Small Hours Tennis: the ball and the effects. What a trail, a hit, a bounce, the net and a point look like.
//
//   const fx = SH_TENNIS_FX.createEffects(THREE, scene);
//   const ball = fx.ball(SH_TENNIS_BALL.R)           the ball itself: an object to put where it is; .visible as usual
//   fx.trail(on, ball.position, spin, power)         every frame; spin and power of the last stroke
//   fx.hit(position, { kind, power, wing, clean, serve })   a 'hit' of the match, before trail() in that frame.
//                                                    kind also decides what the trail looks like. Swings only: with a wing
//                                                    clean above 0.9 is a perfect hit
//   fx.bounce(x, z, surface, spin, power)            surface: 'clay' gives dust, everything else a small puff
//   fx.net(x, y)                                     where the ball met the net
//   fx.target(x, z, on)                              the next bounce. on: seconds until it comes (a ring closes in on
//                                                    the spot), true (no closing ring) or false. Call it every frame
//   fx.point(end)                                    0 or 1: the end that won it
//   fx.update(dt)                                    after the calls above, slowed down when the match is
//
// Seen from 5 to 30 metres: all of it grows a little with the distance, or a ball at the far baseline would be
// three pixels wide. The spin has a shape AND a colour, so it reads without telling colours apart:
//   topspin       amber arrowheads that point where the ball goes
//   slice, drop   pale blue open rings, a chain of bubbles
//   flat          a plain white streak, nothing on it
//
// At most six small draw calls: ball (2), ribbon, landing spot, net and one pool of quads that move by
// themselves in the vertex shader (written once, when they start). Colours are mixed on top, not added: light
// that is only added disappears on a sunny court, so every shape brings its own dark edge.
(function () {
  'use strict';

  const HALF_W = 4.115, HALF_L = 11.885, NET_W = 5.03, NET_MID = 0.914, NET_POST = 1.07;    // a singles court is always this big
  const N = 30, LIVE_S = 0.42, EVERY_S = 1 / 66;   // points of the ribbon, how long each is seen, and how often one is kept (some TVs draw 120 a second)
  const LAG_S = 0.05;                        // a mark comes this long after the ball
  const POOL = 176, STEP = 16;               // quads, and numbers for each
  const SPIN = 0.3, HARD = 0.6, JUMP = 5;    // more spin than this gets a shape; more metres in one frame is a new ball
  const SPARK = 0, RING = 1, ARROW = 2, BEAD = 3, STAR = 4, BURST = 5, PAPER = 6, PUFF = 7, BROKEN = 8, FLAT = 9, BAR = 12;
  const GROUND = 0.03;
  const rgb = hex => [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
  const WHITE = rgb(0xf7f9ff), WARM = rgb(0xffb324), COOL = rgb(0x8fe6ff), GOLD = rgb(0xffdc48), HOT = rgb(0xfff0c2), RED = rgb(0xff5266), GREY = rgb(0x9aa7bd), DUST = rgb(0xd5def5);
  const CLAY = [rgb(0xf0b083), rgb(0xe39a68), rgb(0xf7c9a4)], CRUMB = rgb(0x7c3218), CHALK = rgb(0xe9f0ff);
  const PARTY = [rgb(0x38bdf8), rgb(0xa78bfa), rgb(0xfb7185), rgb(0xfacc15), WHITE];
  const TONE = { '-1': COOL, 0: WHITE, 1: WARM };
  const TURN = { flat: 0, topspin: 1, slice: -1, drop: -1, smash: 0 };        // a lob may be both: its spin tells
  const num = (v, or) => (Number.isFinite(v) ? v : or);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const any = r => (Math.random() * 2 - 1) * r;

  // Colours stay as they are written, for the page: no light falls on any of this.
  const INK = 'const vec3 INK = vec3(0.02, 0.03, 0.09);';
  // How much bigger than life something is drawn so far away, the same with any opening of the lens.
  const GROW = 'float grow(float far) { return 0.5 + 0.17 * far / projectionMatrix[1][1]; }';

  const QUAD_VERTEX = `
    attribute vec4 aFrom, aGo, aLook, aTone; uniform float uTime;
    varying mediump vec2 vQ; varying mediump vec4 vTone; varying mediump vec3 vU; ${GROW}
    void main() {
      float t = uTime - aFrom.w, u = t / aGo.w, size = aLook.x, shape = aLook.z;
      if (u < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
      vQ = position.xy; vTone = aTone; vU = vec3(u, shape, aLook.y);
      if (shape > 8.5) {                                       // flat on the ground, its x along the way of the ball
        float big = grow(distance(cameraPosition, aFrom.xyz));
        vec2 dir = normalize(aGo.xz), wide = shape > 11.5 ? vec2(aLook.y, size * big) : vec2(size * big);
        vec2 at = aFrom.xz + dir * vQ.x * wide.x + vec2(-dir.y, dir.x) * vQ.y * wide.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(at.x, aFrom.y, at.y, 1.0);
        return;
      }
      float s = (1.0 - exp(-3.0 * t)) / 3.0;                   // the air slows it down
      vec3 p = aFrom.xyz + aGo.xyz * s; p.y = max(0.03, p.y - 0.5 * aLook.w * t * t);
      vec3 go = aGo.xyz * exp(-3.0 * t); go.y -= aLook.w * t;
      vec4 at = viewMatrix * vec4(p, 1.0), next = viewMatrix * vec4(p + go * 0.02, 1.0);
      vec2 way = next.xy / next.z - at.xy / at.z;              // where it goes on the screen (z is negative ahead)
      way *= at.z; float fast = length(way) * 50.0;
      vec2 dir = fast > 0.0005 ? normalize(way) : vec2(1.0, 0.0), wide = vec2(size * grow(-at.z));
      if (shape < 0.5) wide.x += fast * 0.03;
      else if (shape > 1.5 && shape < 3.5) wide *= min(1.0, 0.55 + u * 3.0);
      else if (shape > 3.5 && shape < 5.5) { dir = vec2(cos(aLook.y), sin(aLook.y)); wide *= min(1.0, 0.45 + u * 5.0) * (1.0 - u * u * 0.6); }
      else if (shape > 5.5 && shape < 6.5) { float a = aLook.y * (1.0 + t * 5.0); dir = vec2(cos(a), sin(a)); wide *= vec2(1.0, 0.18 + 0.5 * abs(sin(a * 1.7))); }
      else if (shape > 6.5 && shape < 7.5) wide *= 0.4 + sqrt(u);
      at.xy += dir * vQ.x * wide.x + vec2(-dir.y, dir.x) * vQ.y * wide.y;
      gl_Position = projectionMatrix * at;
    }`;

  // `body` is the shape and `edge` the shape with its dark rim; both 0..1.
  const QUAD_FRAGMENT = `
    precision mediump float; varying vec2 vQ; varying vec4 vTone; varying vec3 vU; ${INK}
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
        float wave = 1.0 - left * left, d = r - mix(0.1, 0.52, wave), w = 0.02 + 0.06 * left;
        body = line(d, w, px);
        if (shape > 10.5) body = max(body, line(r - mix(0.1, 0.84, wave), w * 0.8, px));                // twice: it stops there
        else if (shape > 9.5) body = max(body, inside(max(abs(q.x + a.y * 0.8 - mix(0.4, 0.88, wave)) - 0.09, a.y - 0.4), px));   // jumps on
        edge = max(body, 0.4 * left * max(0.0, 1.0 - r * 1.2)); body = edge > body ? body / edge : 1.0; fade = left;
      } else {                                                 // a line of the court lights up, and light runs along it
        float run = fract(q.x * 0.5 - u * 2.0); body = 1.0;
        edge = (1.0 - a.y) * (0.55 + 0.45 * smoothstep(0.55, 1.0, run)); edge *= smoothstep(0.0, 0.1, u); fade = min(1.0, left * 1.6);
      }
      float see = min(1.0, edge) * fade;
      gl_FragColor = vec4(mix(INK, vTone.rgb, body) * see, see * (1.0 - vTone.a));
    }`;

  const RIBBON_VERTEX = `
    attribute vec3 aDir; attribute vec2 aSide; attribute vec4 aTone; varying mediump vec4 vTone; varying mediump float vS; ${GROW}
    void main() {
      float wide = aSide.y * grow(distance(cameraPosition, position)); vec3 p = position; p.y = max(p.y, wide);
      vec3 w = cross(aDir, cameraPosition - p); w *= aSide.x * wide / max(length(w), 0.0001);
      vTone = aTone; vS = aSide.x;
      gl_Position = projectionMatrix * viewMatrix * vec4(p + w, 1.0);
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
      vec3 p = position; p.y = uv.y * mix(${NET_MID.toFixed(3)}, ${NET_POST.toFixed(3)}, min(1.0, abs(p.x) / ${NET_W.toFixed(3)}));
      vec2 off = p.xy - uHit.xy; float d = dot(off, off), hang = 1.0 - uv.y * 0.6;
      vNear = exp(-d * 1.6); vN = vec3(p.xy, uHit.z);
      p.z += uHit.w * hang * exp(-d * 3.0) * cos(uHit.z * 20.0) * exp(-uHit.z * 3.6) * 0.38;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`;
  const NET_FRAGMENT = `
    precision mediump float; varying vec3 vN; varying float vNear;
    void main() {
      vec2 g = abs(fract(vN.xy * 9.0) - 0.5), w = min(vec2(0.4), fwidth(vN.xy) * 9.0);
      float thread = max(smoothstep(0.4 - w.x, 0.47, g.x), smoothstep(0.4 - w.y, 0.47, g.y));
      float see = thread * min(1.0, vNear * 1.4) * max(0.0, 1.0 - vN.z / 0.8);
      gl_FragColor = vec4(vec3(0.96, 0.98, 1.0) * see, see);
    }`;

  // The landing spot: a soft disc in a thin ring, and a wider ring that closes in on it as the ball comes down.
  const SPOT_VERTEX = `
    uniform vec4 uSpot; varying mediump vec4 vQ; ${GROW}
    void main() {
      vec3 p = vec3(uSpot.x, ${(GROUND - 0.005).toFixed(3)}, uSpot.y); float wide = 1.5 * grow(distance(cameraPosition, p)); vQ = vec4(position.xy, uSpot.zw);
      p.xz += position.xy * wide; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`;
  const SPOT_FRAGMENT = `
    precision mediump float; varying vec4 vQ; ${INK}
    float line(float d, float w, float px) { return clamp(0.5 - (abs(d) - w) / px, 0.0, 1.0); }
    void main() {
      float r = length(vQ.xy), px = fwidth(r) * 1.4, w = max(0.018, px * 0.45), ring = line(r - 0.27, w, px), rim = line(r - 0.27, w + 0.035, px);
      float at = mix(0.3, 0.94, vQ.z), come = line(r - at, w * 1.5, px) * step(0.0, vQ.z) * (1.0 - vQ.z * 0.6);
      float body = max(ring, come), see = max(max(body, rim * 0.55), 0.3 * step(r, 0.27)) * vQ.w;
      gl_FragColor = vec4(mix(mix(INK, vec3(1.0, 0.94, 0.45), step(r, 0.24) * 0.9), vec3(1.0, 0.97, 0.7), body) * see, see);
    }`;

  // The ball is one flat square with a round yellow ball painted on it, seam and all. It is drawn bigger than life
  // with a dark edge, on the screen never much under two pixels: it has to be seen in front of a floodlight, a
  // white line and the evening sun. The same picture as an open ring, drawn through things, shows it behind the
  // player's own back.
  const BALL_VERTEX = `
    uniform float uSize; varying mediump vec3 vQ;
    void main() {
      vec4 at = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float far = distance(cameraPosition, at.xyz) / projectionMatrix[1][1], size = uSize + 0.0085 * far, wide = size * 1.1 + 0.006 * far;
      at.y = max(at.y, wide); at = viewMatrix * at;            // a big ball would sink into the court
      vQ = vec3(position.xy, size / wide); at.xy += position.xy * wide;
      gl_Position = projectionMatrix * at;
    }`;
  const BALL_FRAGMENT = `
    precision mediump float; uniform float uSeen, uRoll; varying vec3 vQ; ${INK}
    void main() {
      float r = length(vQ.xy), px = fwidth(r), see = clamp((1.0 - r) / px, 0.0, 1.0), on = clamp((vQ.z - r) / px + 0.5, 0.0, 1.0);
      vec3 n = vec3(vQ.xy / vQ.z, 0.0); n.z = sqrt(max(0.0, 1.0 - dot(n.xy, n.xy)));
      float c = cos(uRoll), s = sin(uRoll); vec3 m = vec3(n.x, n.y * c - n.z * s, n.y * s + n.z * c);
      float seam = (1.0 - smoothstep(0.05, 0.13, abs(m.x * m.x - m.y * m.y + 0.42 * m.z))) * (1.0 - smoothstep(0.08, 0.16, px));
      vec3 felt = mix(vec3(0.62, 0.78, 0.05), vec3(0.92, 1.0, 0.24), smoothstep(-0.75, 0.25, n.y)); felt = mix(felt, vec3(1.0, 1.0, 0.72), 0.7 * smoothstep(0.75, 1.0, dot(n, vec3(-0.3, 0.55, 0.78))));
      see *= uSeen < 1.0 ? uSeen * (0.35 + 0.65 * smoothstep(0.5, 0.75, r / vQ.z)) : 1.0;
      gl_FragColor = vec4(mix(INK, mix(felt, vec3(1.0), seam), on) * see, see);
    }`;

  function createEffects(THREE, scene) {
    const uTime = { value: 0 }, uHit = { value: new THREE.Vector4(0, 0, 9, 1) }, uSpot = { value: new THREE.Vector4(0, 0, -1, 0) }, uRoll = { value: 0 };
    const material = (vertexShader, fragmentShader, uniforms, depthTest = true) => new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, depthTest, side: THREE.DoubleSide,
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

    const square = new THREE.PlaneGeometry(2, 2);
    const net = mesh(new THREE.PlaneGeometry(NET_W * 2, 1, 64, 5), material(NET_VERTEX, NET_FRAGMENT, { uHit }), 5);
    const spot = mesh(square, material(SPOT_VERTEX, SPOT_FRAGMENT, { uSpot }), 4);
    let spotOn = false;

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
    let running = false, kind = 0, told = null, golden = false, gone = 0, marks = 0, wayX = 0, wayZ = -1, rolling = 0;

    function drawRibbon() {
      let seen = false, far = 0;
      for (let i = 0; i < N; i++) {
        const p = i * 3, a = Math.max(0, i - 1) * 3, b = Math.min(N - 1, i + 1) * 3, left = clamp(1 - (now - born[i]) / LIVE_S, 0, 1);
        if (i) far += Math.hypot(past[p] - past[p - 3], past[p + 1] - past[p - 2], past[p + 2] - past[p - 1]);
        if (left > 0) seen = true;
        const see = left * (running ? clamp((far - 0.08) / 0.5, 0, 1) : 1) * 0.92;       // never over the ball itself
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
      if (way < 1e-4) return;
      const every = kind ? 1.5 : 0.7;
      if (Math.hypot(dx, dz) > 0.001) { wayX = dx; wayZ = dz; }
      for (gone += way; gone >= every; gone -= every) {
        const k = 1 - (gone - every) / way, mx = past[0] + dx * k, my = past[1] + dy * k, mz = past[2] + dz * k, v = 1 / way;
        marks += 1;
        if (kind) put(kind > 0 ? ARROW : BEAD, mx, my, mz, dx * v, dy * v, dz * v, 0.42 + power * 0.1, 0.08 + Math.min(1, Math.abs(spin)) * 0.025 + power * 0.015, TONE[kind], 0, 0, 0, LAG_S);
        if (power > HARD && marks % (kind ? 2 : 3) === 0) put(SPARK, mx, my, mz, dx * v * 3 + any(1.2), dy * v * 3 + any(1.2), dz * v * 3 + any(0.8), 0.34, 0.03, HOT, 0, 3);
        if (golden && marks % 2) put(STAR, mx + any(0.12), my + any(0.12), mz, 0, 0, 0, 0.5, 0.085, GOLD, any(0.4), 0.5);
      }
    }

    /** n sparks in a fan around a direction. */
    function sparks(n, p, dx, dy, dz, wide, tone, life, size, fall) {
      for (let i = 0; i < n; i++) {
        const v = 0.55 + Math.random() * 0.65;
        put(SPARK, p.x, p.y, p.z, dx * v + any(wide), dy * v + any(wide), dz * v + any(wide * 0.6), life * (0.7 + Math.random() * 0.5), size, tone, 0, fall);
      }
    }

    return {
      ball(radius) {
        const ball = new THREE.Group(), uSize = { value: radius };
        const through = new THREE.Mesh(square, material(BALL_VERTEX, BALL_FRAGMENT, { uSize, uRoll, uSeen: { value: 0.7 } }, false)), body = new THREE.Mesh(square, material(BALL_VERTEX, BALL_FRAGMENT, { uSize, uRoll, uSeen: { value: 1 } }));
        through.renderOrder = 7;
        body.renderOrder = 8;                                  // after the effects, so that none ever covers it
        through.frustumCulled = body.frustumCulled = false;
        return ball.add(through, body);
      },

      trail(on, position, spin, power) {
        if (!on || !position) { running = false; return; }
        const { x, y, z } = position, hard = clamp(num(power, 0), 0, 1);
        spin = num(spin, 0);
        rolling = spin;
        // A bounce takes spin away, but it is still the same stroke: only a new one changes the shape.
        if (told !== null || !running) kind = Number.isFinite(told) ? told : spin > SPIN ? 1 : spin < -SPIN ? -1 : 0;
        told = null;
        const t = TONE[kind];
        if (!running || Math.hypot(x - past[0], y - past[1], z - past[2]) > JUMP) {      // a new ball, not a flight
          for (let i = 0; i < N; i++) { past[i * 3] = x; past[i * 3 + 1] = y; past[i * 3 + 2] = z; }
          born.fill(-9);
          running = true;
          gone = 0;
        } else {
          dropMarks(x, y, z, hard, spin);
          // The first point is the ball itself; it is kept as a point of the ribbon only every so often.
          if (now - born[1] >= EVERY_S * 1.9) { past.copyWithin(3, 0); born.copyWithin(1, 0); tones.copyWithin(3, 0); widths.copyWithin(1, 0); }
        }
        past[0] = x; past[1] = y; past[2] = z;
        born[0] = now;
        tones[0] = t[0]; tones[1] = t[1]; tones[2] = t[2];
        widths[0] = (kind ? 0.032 : 0.05) + hard * hard * 0.05;
      },

      hit(position, shot) {
        const p = position, { kind: how, wing, serve } = shot || {}, power = clamp(num(shot && shot.power, 0), 0, 1), dz = p.z > 0 ? -1 : 1;
        const perfect = !!wing && num(shot.clean, 0) > 0.9;
        told = how in TURN ? TURN[how] : NaN;                  // NaN: a new stroke, but only its spin can tell
        golden = perfect;
        const side = wing === 'fh' ? RED : WHITE, big = how === 'smash' ? 1 : power;
        put(RING, p.x, p.y, p.z, 0, 0, 0, 0.26 + big * 0.1, 0.28 + big * 0.2, side);
        if (how === 'smash' || (serve && power > 0.75)) {
          put(PUFF, p.x, p.y, p.z, 0, 0, 0, 0.2, 0.6, side, 0, 0, 0.8);
          put(BURST, p.x, p.y, p.z, 0, 0, 0, 0.24, 0.4, HOT, any(0.5));
          put(RING, p.x, p.y, p.z, 0, 0, 0, 0.4, 0.62, HOT, 0, 0, 0, 0.09);
          sparks(16, p, 0, -0.6, dz * 8, 6, HOT, 0.42, 0.036, 8);
        } else if (how === 'topspin') sparks(6 + Math.round(power * 8), p, 0, 6.5 + power * 2, dz * 3.5, 2, WARM, 0.4, 0.034, 14);         // up over the ball
        else if (how === 'slice') sparks(6 + Math.round(power * 6), p, 0, -4, dz * 3.8, 2, COOL, 0.36, 0.034, 0);                          // down under it
        else if (how === 'lob') { put(RING, p.x, p.y + 0.1, p.z, 0, 2.4, 0, 0.42, 0.24, side); sparks(5, p, 0, 5.5, 0, 0.8, WHITE, 0.45, 0.03, 8); } else if (how === 'drop') sparks(3, p, 0, 1, dz, 0.8, COOL, 0.35, 0.028, 5); else sparks(5 + Math.round(power * 9), p, 0, 0.7, dz * (4 + power * 5), 2.2 + power * 2.5, power > HARD ? HOT : WHITE, 0.32, 0.034, 6);
        if (!perfect) return;
        put(PUFF, p.x, p.y, p.z, 0, 0, 0, 0.32, 0.65, GOLD, 0, 0, 0.7);
        put(STAR, p.x, p.y, p.z, 0, 0, 0, 0.42, 0.55, GOLD, 0);
        for (let i = 0; i < 10; i++) {
          const a = i / 10 * Math.PI * 2 + any(0.2), v = 1.9 + Math.random() * 1.5;
          put(STAR, p.x, p.y, p.z, Math.cos(a) * v, Math.sin(a) * v + 0.7, dz * 0.8, 0.55 + Math.random() * 0.25, 0.085 + Math.random() * 0.05, i % 3 ? GOLD : WHITE, any(0.5), 3, 0, Math.random() * 0.06);
        }
      },

      bounce(x, z, surface, spin, power) {
        const s = num(spin, 0), hard = clamp(num(power, 0.4), 0, 1), turned = running ? kind : s > SPIN ? 1 : s < -SPIN ? -1 : 0, clay = surface === 'clay';
        const way = Math.hypot(wayX, wayZ) || 1, dx = wayX / way, dz = wayZ / way;
        put(FLAT + (turned > 0 ? 1 : turned < 0 ? 2 : 0), x, GROUND, z, dx, 0, dz, 0.55, 0.85, clay ? CLAY[2] : WHITE);
        // Clay is kicked up behind the ball and drifts on with it, low and wide; a hard court gives a breath of dust.
        const n = clay ? 9 + Math.round(hard * 7) : 4;
        for (let i = 0; i < n; i++) {
          const v = clay ? 0.6 + Math.random() * (1.8 + hard * 2.4) : 0.8 + Math.random();
          put(PUFF, x + any(0.1), 0.07, z + any(0.1), dx * v + any(1.1), (clay ? 0.6 + Math.random() * (1.7 + hard * 1.6) : 0.4), dz * v + any(1.1), clay ? 0.6 + Math.random() * 0.5 : 0.3, clay ? 0.19 + Math.random() * 0.15 : 0.12, clay ? CLAY[i % 3] : CHALK, 0, 1.2, clay ? 0 : 0.15);
        }
        if (clay) for (let i = 0; i < 7; i++) put(PAPER, x, 0.05, z, dx * 3 * Math.random() + any(1.6), 2.2 + Math.random() * 2.4, dz * 3 * Math.random() + any(1.6), 0.5, 0.02, i % 2 ? CLAY[2] : CRUMB, 1 + Math.random() * 3, 14);
      },

      net(x, y) {
        const at = clamp(num(x, 0), -NET_W, NET_W), tape = NET_MID + (NET_POST - NET_MID) * Math.abs(at) / NET_W, up = clamp(num(y, tape), 0.05, tape + 0.03), s = wayZ > 0 ? 1 : -1;
        uHit.value.set(at, up, 0, s);
        net.visible = true;
        for (let i = 0; i < 5; i++) put(PUFF, at + any(0.12), up + any(0.05), -s * 0.08, any(1.2), 0.2 + Math.random(), -s * 0.9, 0.45 + Math.random() * 0.2, 0.14, DUST, 0, 0, 0.25);
        put(BROKEN, at, up, -s * 0.06, 0, 0, 0, 0.36, 0.3, WHITE);
      },

      target(x, z, on) {
        spotOn = on !== false && on != null && Number.isFinite(x) && Number.isFinite(z);
        if (!spotOn) return;
        const { value: v } = uSpot;
        if (Math.hypot(v.x - x, v.y - z) > 1) v.w = 0;         // another ball: it fades in anew instead of jumping
        v.x = x; v.y = z;
        v.z = Number.isFinite(on) ? clamp(on / 0.8, 0, 1) : -1;
        spot.visible = true;
      },

      /** The lines around the winner's half light up and paper flies from both net posts. */
      point(end) {
        const s = end === 1 ? -1 : 1;
        golden = false;
        put(BAR, 0, GROUND, s * HALF_L, 1, 0, 0, 1.4, 0.13, GOLD, HALF_W);
        for (const c of [-1, 1]) put(BAR, c * HALF_W, GROUND, s * HALF_L / 2, 0, 0, s, 1.4, 0.1, GOLD, HALF_L / 2);
        for (let i = 0; i < 64; i++) {
          const c = i % 2 ? 1 : -1;
          put(PAPER, c * (NET_W + 0.1), NET_POST, s * 0.4, c * (0.5 + any(3.6)), 8 + Math.random() * 7, s * Math.random() * 7, 1.4 + Math.random() * 0.7, 0.055 + Math.random() * 0.03, PARTY[i % 5], 1 + Math.random() * 3, 5.5, 0, Math.random() * 0.16);
        }
      },

      faceTo() {},                                             // every shape turns to each camera by itself

      update(dt) {
        now += dt;
        uTime.value = now;
        uRoll.value = (uRoll.value - (6 + Math.abs(rolling) * 14) * (rolling < 0 ? -1 : 1) * dt) % (Math.PI * 2);
        drawRibbon();
        if (quads.visible && now > busyUntil) quads.visible = false;
        if (net.visible) { uHit.value.z += dt; if (uHit.value.z > 0.8) net.visible = false; }
        if (spot.visible) { const v = uSpot.value; v.w = clamp(v.w + (spotOn ? dt / 0.15 : -dt / 0.12), 0, 0.9); if (!spotOn && v.w === 0) spot.visible = false; }
      },
    };
  }

  window.SH_TENNIS_FX = { createEffects };
})();
