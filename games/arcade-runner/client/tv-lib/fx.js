// Midnight Runner: the juice. Dust, sparks, stars, cards, flying bits, trails, flames, the shield, fireworks and confetti:
// everything that answers what happens in the race.
//
//   const fx = SH_RUNNER_FX.create(THREE, kit)
//   fx.on(what, r, it)      what happens, with names and arguments as race.js reports them
//   fx.celebrate(sim)       the race is won: confetti cannons and fireworks, and it goes on snowing over the winners
//   fx.update(dt, sim)      every frame     fx.warm(on)     everything visible once, for the graphics chip
//
// FIVE DRAW CALLS, whatever happens. All pictures (puff, star, ring, streak, flame, card ...) sit in one atlas and are drawn
// by one mesh of flat pieces; one mesh of small boxes is all debris and confetti; one is the trails, one the shields, and one
// the speed lines. All room is made here: a full pool drops the newest piece, nothing grows during a race.
//
// WHERE THINGS GO. The camera looks down from behind, so the picture ABOVE a runner is the road that comes: there an effect is
// small or gone in 0.2 s. Below the runner (z > 0) is road that nobody needs any more: there the trails and the dust may play.
// Pieces are stored where they are seen (the runners stand at z 0); ROAD says how much of the road's speed takes them along.
//
// THE FIGURE COMES FIRST. Everybody must see who they are and what they do, also when four stand in one lane and gems come in lines.
// Light is added to the picture, so four small lights are one white blob: whatever shines stands BEHIND the whole group (`flare`,
// `behind`), only one big flash is allowed at a time, and what several in a group have (Rush, magnet) is shared out (`gather`).
(function () {
  'use strict';

  const MAX = 720, BITS = 320, STAMPS = 80;          // flat pieces, boxes, and pieces that are set anew every frame
  const SEATS = 4, NODES = 14, NODE_S = 0.016;       // a trail: so many joints, this many seconds apart
  const TAU = Math.PI * 2;
  // One flat piece in the pool. SIZE goes to SIZE2 over its life; HOME: seat + 1 of the runner it flies to in the end.
  // ADD: see `shine` below. WAIT: seconds before it is seen. NEAR: metres it counts as closer to the camera than it is, so that trees do not hide it.
  const X = 0, Y = 1, Z = 2, VX = 3, VY = 4, VZ = 5, LIFE = 6, AGE = 7, SIZE = 8, SIZE2 = 9, LEN = 10, ROT = 11, SPIN = 12,
    R = 13, G = 14, B = 15, A = 16, ADD = 17, CELL = 18, MODE = 19, HOME = 20, GRAV = 21, DRAG = 22, ROAD = 23, WAIT = 24, NEAR = 25, STRIDE = 26;
  const FACING = 0, FLAT = 1, STREAK = 2, TUMBLE = 3, LAID = 4, UPRIGHT = 5;
  //    ... to the camera; on the road; along its flight; a card in the air; a streak on the road, along ROT; a pillar
  // One box. It turns round two axes at its own speeds, bounces on the road, and shrinks at the end.
  const SX = 8, SY = 9, SZ = 10, TA = 11, TB = 12, WA = 13, WB = 14, BR = 15, BG = 16, BB = 17, BGRAV = 18, BDRAG = 19, SWAY = 20, REST = 21, BSTRIDE = 22;

  // The pictures of the atlas, 8 x 4
  const PUFF = 0, PUFF2 = 1, GLOW = 2, SPARKLE = 3, STAR = 4, RING = 5, TAIL = 6, FLAME = 7, POW = 8, SHARD = 9, CARD = 10, LETTER = 14, BEAM = 19, SWOOSH = 20, PETAL = 21, WAVE = 22, THIN = 23;
  const COLS = 8, ROWS = 4, CELL_PX = 128;

  // What flies off a thing that is hit: how many, how big, which colour. The same colours as the things have.
  const BREAKS = {
    barrier: [[5, 0.62, 0.1, 0.24, '#ff8a3c'], [4, 0.4, 0.1, 0.24, '#fff3e0'], [2, 0.12, 0.55, 0.12, '#8d93b8']],
    slider: [[5, 0.55, 0.1, 0.26, '#facc15'], [4, 0.4, 0.1, 0.26, '#2a2f4a'], [2, 0.14, 0.4, 0.14, '#ff6b3c']],
    barrel: [[6, 0.2, 0.62, 0.08, '#ff7a2c'], [3, 0.2, 0.5, 0.08, '#d9481f'], [3, 0.5, 0.06, 0.12, '#cfd6ee']],
    wall: [[6, 0.42, 0.34, 0.3, '#e2502f'], [4, 0.3, 0.24, 0.3, '#ffd9a0'], [3, 0.5, 0.08, 0.2, '#ffc81a']],
    beam: [[5, 0.6, 0.14, 0.14, '#ee3f42'], [4, 0.4, 0.14, 0.14, '#ffd23c'], [2, 0.12, 0.6, 0.12, '#8d93b8']],
    truck: [[5, 0.4, 0.06, 0.34, '#3f86ee'], [4, 0.24, 0.06, 0.2, '#dff0ff'], [3, 0.14, 0.14, 0.14, '#facc15']],
    tram: [[6, 0.45, 0.07, 0.36, '#e04a4a'], [4, 0.3, 0.06, 0.24, '#ffe9c9'], [3, 0.16, 0.16, 0.16, '#facc15']],
  };

  // ---- The atlas
  function drawAtlas(ctx, S, moon) {
    const at = (i, f) => {
      ctx.save();
      ctx.translate((i % COLS) * CELL_PX, Math.floor(i / COLS) * CELL_PX);
      ctx.beginPath(); ctx.rect(2, 2, CELL_PX - 4, CELL_PX - 4); ctx.clip();
      ctx.translate(CELL_PX / 2, CELL_PX / 2);
      f();
      ctx.restore();
    };
    const radial = (r, stops) => { const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r); for (const [k, c] of stops) g.addColorStop(k, c); return g; };
    const disc = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); };
    const spikes = (n, out, inn, turn = 0) => {
      ctx.beginPath();
      for (let i = 0; i < n * 2; i++) { const a = turn - Math.PI / 2 + i * Math.PI / n, r = i & 1 ? inn : (typeof out === 'function' ? out(i >> 1) : out); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath();
    };
    // Little clouds as in a cartoon: round lobes, light on top, cool underneath, a firm edge
    const lobes = [[[0, 6, 34], [-25, 10, 25], [25, 12, 24], [-12, -16, 27], [15, -14, 25]], [[0, 0, 37], [-27, -4, 21], [23, -14, 23], [20, 19, 22], [-16, 22, 23]]];
    lobes.forEach((list, i) => at(PUFF + i, () => {
      ctx.fillStyle = '#d3cbe6'; for (const [x, y, r] of list) disc(x, y + 3, r);
      ctx.fillStyle = '#ece7f5'; for (const [x, y, r] of list) disc(x - 2, y - 2, r - 3);
      ctx.fillStyle = '#ffffff'; for (const [x, y, r] of list) disc(x - 4, y - 7, r - 9);
    }));
    at(GLOW, () => { ctx.fillStyle = radial(60, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.55)'], [0.6, 'rgba(255,255,255,.14)'], [1, 'rgba(255,255,255,0)']]); disc(0, 0, 60); });
    at(SPARKLE, () => {
      ctx.fillStyle = radial(40, [[0, 'rgba(255,255,255,.75)'], [1, 'rgba(255,255,255,0)']]); disc(0, 0, 40);
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.moveTo(0, -60); ctx.quadraticCurveTo(6, -6, 46, 0); ctx.quadraticCurveTo(6, 6, 0, 60); ctx.quadraticCurveTo(-6, 6, -46, 0); ctx.quadraticCurveTo(-6, -6, 0, -60); ctx.fill();
    });
    at(STAR, () => {
      ctx.lineJoin = 'round';
      spikes(5, 46, 23); ctx.lineWidth = 18; ctx.strokeStyle = '#c98a3c'; ctx.stroke();
      ctx.lineWidth = 9; ctx.strokeStyle = '#ffffff'; ctx.stroke(); ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.translate(-3, -4); spikes(5, 26, 13); ctx.fillStyle = '#ffffff'; ctx.fill();
    });
    at(RING, () => {
      ctx.fillStyle = radial(60, [[0, 'rgba(255,255,255,0)'], [0.62, 'rgba(255,255,255,0)'], [0.86, 'rgba(255,255,255,.45)'], [0.88, 'rgba(255,255,255,1)'], [0.97, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]);
      disc(0, 0, 60);
    });
    at(TAIL, () => {
      const g = ctx.createLinearGradient(0, -60, 0, 60);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-30, -30); ctx.quadraticCurveTo(-28, -60, 0, -60); ctx.quadraticCurveTo(28, -60, 30, -30); ctx.quadraticCurveTo(22, 20, 0, 60); ctx.quadraticCurveTo(-22, 20, -30, -30); ctx.fill();
    });
    at(FLAME, () => {
      const drop = (w, h, y) => { ctx.beginPath(); ctx.moveTo(-w, y); ctx.quadraticCurveTo(-w, y - w, 0, y - w); ctx.quadraticCurveTo(w, y - w, w, y); ctx.quadraticCurveTo(w * 0.8, y + h * 0.5, 0, y + h); ctx.quadraticCurveTo(-w * 0.8, y + h * 0.5, -w, y); ctx.fill(); };
      ctx.fillStyle = '#ff5a2a'; drop(34, 88, -26); ctx.fillStyle = '#ffa928'; drop(25, 66, -28); ctx.fillStyle = '#ffe98a'; drop(16, 44, -30); ctx.fillStyle = '#ffffff'; drop(9, 24, -32);
    });
    at(POW, () => {
      ctx.lineJoin = 'round';
      const far = i => [60, 46, 56, 44, 60, 48, 55, 45, 59, 47][i % 10];
      spikes(10, far, 28); ctx.fillStyle = '#ff7a4a'; ctx.fill();
      ctx.scale(0.8, 0.8); spikes(10, far, 28); ctx.fillStyle = '#ffd24a'; ctx.fill();
      ctx.scale(0.7, 0.7); spikes(10, far, 30); ctx.fillStyle = '#ffffff'; ctx.fill();
    });
    at(SHARD, () => {
      ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(-34, 34); ctx.lineTo(4, -46); ctx.lineTo(40, 22); ctx.closePath();
      const g = ctx.createLinearGradient(-30, -40, 30, 40); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,.35)');
      ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = '#fff'; ctx.stroke();
    });
    // The cards of the logo, and the five letters of the word on golden ones
    const card = (fill, face) => {
      ctx.fillStyle = '#ffffff'; S.roundRect(ctx, -43, -59, 86, 118, 17); ctx.fill();
      ctx.fillStyle = fill; S.roundRect(ctx, -35, -51, 70, 102, 11); ctx.fill();
      face();
    };
    S.FAN.forEach((hex, i) => at(CARD + i, () => card(hex, () => ctx.drawImage(moon, -26, -26, 52, 52))));
    'HOURS'.split('').forEach((c, i) => at(LETTER + i, () => card('#facc15', () => {
      ctx.fillStyle = '#0b1530'; ctx.font = '700 76px Fredoka, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(c, 0, 5);
    })));
    at(BEAM, () => {
      const across = ctx.createLinearGradient(-60, 0, 60, 0), up = ctx.createLinearGradient(0, 62, 0, -62);
      for (const [k, a] of [[0, 0], [0.18, 0.16], [0.36, 0.42], [0.46, 0.95], [0.54, 0.95], [0.64, 0.42], [0.82, 0.16], [1, 0]]) across.addColorStop(k, `rgba(255,255,255,${a})`);
      ctx.fillStyle = across; ctx.fillRect(-60, -62, 120, 124);
      up.addColorStop(0, 'rgba(0,0,0,1)'); up.addColorStop(0.3, 'rgba(0,0,0,.6)'); up.addColorStop(0.75, 'rgba(0,0,0,.12)'); up.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = up; ctx.fillRect(-64, -64, 128, 128);
    });
    at(THIN, () => {
      ctx.fillStyle = radial(60, [[0, 'rgba(255,255,255,0)'], [0.75, 'rgba(255,255,255,0)'], [0.93, 'rgba(255,255,255,.3)'], [0.94, 'rgba(255,255,255,1)'], [0.98, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]);
      disc(0, 0, 60);
    });
    at(SWOOSH, () => {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-34, 0, 86, -0.72, 0.72); ctx.arc(-62, 0, 96, 0.56, -0.56, true); ctx.fill();
    });
    at(PETAL, () => { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(0, 50); ctx.bezierCurveTo(-52, 16, -40, -46, -10, -46); ctx.lineTo(0, -34); ctx.lineTo(10, -46); ctx.bezierCurveTo(40, -46, 52, 16, 0, 50); ctx.fill(); });
    at(WAVE, () => {
      ctx.lineCap = 'round'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 9;
      for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(0, 0, 53, i * TAU / 6, i * TAU / 6 + 0.72); ctx.stroke(); }
    });
  }

  function create(THREE, kit) {
    const S = SH.stage3d, { scene, camera } = kit;
    const rnd = Math.random, span = (a, b) => a + (b - a) * rnd(), either = () => (rnd() < 0.5 ? -1 : 1);
    const rgb = hex => { const c = kit.srgb(hex); return [c.r, c.g, c.b]; };
    const FAN = S.FAN.map(rgb), WHITE = [1, 1, 1], GOLD = rgb('#ffd23c'), AMBER = rgb('#ffa63c'), SKY = rgb('#6fdcff'), VIOLET = rgb('#b79dff'), ROSE = rgb('#ff8fa3'),
      GREEN = rgb('#5ff09a'), SMOKE = rgb('#efe9fb'), SPRAY = rgb('#bfe6ff'), PINK = rgb('#ffb7cf');
    // Dust has the colour of the ground it comes from: street, quay, skyway, park (see `place`); its shine lets the hour do the rest
    const DUSTS = ['#c9b3c4', '#a4cdec', '#b5a4dc', '#f2d2ae'].map(rgb), SOFT = 0.46, DIM = -0.2;
    let DUST = DUSTS[0];
    const BREAK = {};
    for (const k in BREAKS) BREAK[k] = BREAKS[k].map(([n, x, y, z, hex]) => ({ n, x, y, z, c: rgb(hex) }));

    // ---- Flat pieces
    const moon = document.createElement('canvas');
    moon.width = moon.height = 52;
    S.drawMoon(moon.getContext('2d'), 26, 26, 21, '#ffffff');
    const atlas = kit.paint(COLS * CELL_PX, ROWS * CELL_PX, ctx => drawAtlas(ctx, S, moon));
    atlas.premultiplyAlpha = true;       // no dark edges, and shining and covering pieces can share one draw call
    atlas.anisotropy = 1;
    const BLEND = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
    const add = (geometry, material, order) => {
      const m = new THREE.Mesh(geometry, material);
      m.frustumCulled = false; m.renderOrder = order; m.visible = false;
      scene.add(m);
      return m;
    };
    /** A mesh of many copies; every copy's numbers are in one array that is filled anew each frame. */
    const copies = (base, max, parts) => {
      const g = kit.own(new THREE.InstancedBufferGeometry()), size = parts.length * 4, data = new Float32Array(max * size);
      const buffer = new THREE.InstancedInterleavedBuffer(data, size, 1), part = { start: 0, count: 0 };
      buffer.setUsage(THREE.DynamicDrawUsage);
      g.setIndex(base.index);
      for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
      parts.forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
      g.instanceCount = 0;
      return { g, data, size, max, show(mesh, n) {
        mesh.visible = n > 0;
        g.instanceCount = n;
        if (!n) return;
        part.count = n * size;                       // only what is in use goes to the chip
        buffer.updateRanges.length = 0; buffer.updateRanges.push(part);
        buffer.needsUpdate = true;
      } };
    };
    const quad = new THREE.BufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    quad.setIndex([0, 1, 2, 2, 1, 3]);
    const flat = copies(quad, MAX + STAMPS, ['a', 'b', 'c', 'd']);
    // a: middle, how far towards the camera it is in the depth (so that the road does not cut it); b, c: half its width and height, picture and shine; d: colour.
    // shine 0..1: light that is added to the picture. Below 0: it covers what is behind it, and is that much its own lamp
    const flatMesh = add(flat.g, kit.mat(`attribute vec4 a, b, c, d; varying mediump vec2 vUv; varying mediump vec4 vC;
      void main(){ vec4 v = viewMatrix * vec4(bend(a.xyz + b.xyz * position.x + c.xyz * position.y), 1.0);
      gl_Position = projectionMatrix * v; vec4 n = projectionMatrix * (v + vec4(0.0, 0.0, a.w, 0.0)); gl_Position.z = n.z / n.w * gl_Position.w;
      float row = floor(b.w / ${COLS}.0); vUv = (vec2(b.w - row * ${COLS}.0, ${ROWS - 1}.0 - row) + 0.5 + position.xy * 0.485) / vec2(${COLS}.0, ${ROWS}.0);
      vC = vec4(d.rgb * mix(uAmb, vec3(1.0), abs(c.w)) * d.a, d.a * (1.0 - max(0.0, c.w))); }`,
    'uniform sampler2D map; varying mediump vec2 vUv; varying mediump vec4 vC; void main(){ mediump vec4 t = texture2D(map, vUv); gl_FragColor = vec4(t.rgb * vC.rgb, t.a * vC.a); }',
    { uniforms: { map: { value: atlas } }, opts: BLEND }), 6);

    const P = new Float32Array((MAX + 1) * STRIDE);  // the last one is for whoever finds the pool full
    let live = 0;
    /** One new piece. Returns where it is in P, for what is seldom set: P[i + GRAV] = 9. */
    function emit(cell, mode, x, y, z, vx, vy, vz, life, size, size2, c, a, shine) {
      const i = (live < MAX ? live++ : MAX) * STRIDE;
      P[i + X] = x; P[i + Y] = y; P[i + Z] = z; P[i + VX] = vx; P[i + VY] = vy; P[i + VZ] = vz;
      P[i + LIFE] = life; P[i + AGE] = 0; P[i + SIZE] = size; P[i + SIZE2] = size2; P[i + LEN] = 0;
      P[i + ROT] = 0; P[i + SPIN] = 0; P[i + R] = c[0]; P[i + G] = c[1]; P[i + B] = c[2]; P[i + A] = a; P[i + ADD] = shine;
      P[i + CELL] = cell; P[i + MODE] = mode; P[i + HOME] = 0; P[i + GRAV] = 0; P[i + DRAG] = 0; P[i + ROAD] = 0; P[i + WAIT] = 0; P[i + NEAR] = 0;
      return i;
    }

    const F = flat.data, cam = { rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0 };
    let used = 0;
    function write(x, y, z, near, ux, uy, uz, cell, vx, vy, vz, shine, r, g, b, a) {
      const o = used++ * 16;
      F[o] = x; F[o + 1] = y; F[o + 2] = z; F[o + 3] = near; F[o + 4] = ux; F[o + 5] = uy; F[o + 6] = uz; F[o + 7] = cell;
      F[o + 8] = vx; F[o + 9] = vy; F[o + 10] = vz; F[o + 11] = shine; F[o + 12] = r; F[o + 13] = g; F[o + 14] = b; F[o + 15] = a;
    }
    /** Set anew every frame: turned to the camera, w and h are half its size. */
    function stamp(cell, x, y, z, w, h, rot, c, a, shine, near) {
      if (used >= MAX + STAMPS) return;
      const k = Math.cos(rot), s = Math.sin(rot);
      write(x, y, z, near, (cam.rx * k + cam.ux * s) * w, (cam.ry * k + cam.uy * s) * w, (cam.rz * k + cam.uz * s) * w, cell,
        (cam.ux * k - cam.rx * s) * h, (cam.uy * k - cam.ry * s) * h, (cam.uz * k - cam.rz * s) * h, shine, c[0], c[1], c[2], a);
    }
    function stampFlat(cell, x, y, z, size, rot, c, a, shine) {
      if (used >= MAX + STAMPS) return;
      const k = Math.cos(rot) * size, s = Math.sin(rot) * size;
      write(x, y, z, 0.1, k, 0, -s, cell, -s, 0, -k, shine, c[0], c[1], c[2], a);
    }
    function look() {
      const e = camera.matrixWorld.elements;
      cam.rx = e[0]; cam.ry = e[1]; cam.rz = e[2]; cam.ux = e[4]; cam.uy = e[5]; cam.uz = e[6];
      used = 0;
    }

    function moveFlat(dt, dz, list) {
      const speed = dt > 0 ? dz / dt : 0, nx = cam.ry * cam.uz - cam.rz * cam.uy, ny = cam.rz * cam.ux - cam.rx * cam.uz, nz = cam.rx * cam.uy - cam.ry * cam.ux;
      for (let n = 0; n < live; n++) {
        const i = n * STRIDE;
        if (P[i + WAIT] > 0) { P[i + WAIT] -= dt; continue; }
        const age = P[i + AGE] += dt, k = age / P[i + LIFE];
        if (k >= 1) { live -= 1; if (n < live) P.copyWithin(i, live * STRIDE, live * STRIDE + STRIDE); n -= 1; continue; }
        const slow = Math.max(0, 1 - P[i + DRAG] * dt);
        P[i + VX] *= slow; P[i + VZ] *= slow; P[i + VY] = P[i + VY] * slow - P[i + GRAV] * dt;
        P[i + X] += P[i + VX] * dt; P[i + Y] += P[i + VY] * dt; P[i + Z] += P[i + VZ] * dt + dz * P[i + ROAD];
        P[i + ROT] += P[i + SPIN] * dt;
        const mode = P[i + MODE], home = P[i + HOME];
        if (home > 0 && k > 0.3) {
          const r = list[home - 1];
          if (r) {
            const pull = Math.min(1, dt * 26 * (k - 0.3) / 0.7 + dt * 3);
            P[i + X] += (r.x + r.sideX - P[i + X]) * pull; P[i + Y] += (r.y + 2.7 - P[i + Y]) * pull; P[i + Z] += (r.backZ - 0.6 - P[i + Z]) * pull;   // to its name, not over its body
          }
        }
        const x = P[i + X], y = P[i + Y], z = P[i + Z];
        if (z > 9) { P[i + AGE] = P[i + LIFE]; continue; }     // nearly in the camera's eye
        // Big at once, then slower: that is what makes a puff look like a push of air
        const grow = 1 - (1 - k) * (1 - k), size = P[i + SIZE] + (P[i + SIZE2] - P[i + SIZE]) * grow;
        const a = P[i + A] * (k < 0.55 ? 1 : (1 - k) / 0.45), rot = P[i + ROT], c = Math.cos(rot), s = Math.sin(rot), cell = P[i + CELL], shine = P[i + ADD];
        // Written straight into the array: handing sixteen numbers to write() made 8 KB of garbage a frame
        const o = used++ * 16;
        F[o] = x; F[o + 1] = y; F[o + 2] = z; F[o + 7] = cell; F[o + 11] = shine;
        F[o + 12] = P[i + R]; F[o + 13] = P[i + G]; F[o + 14] = P[i + B]; F[o + 15] = a;
        if (mode === FACING) {
          const ks = c * size, ss = s * size;
          F[o + 3] = size * 0.7 + P[i + NEAR];
          F[o + 4] = cam.rx * ks + cam.ux * ss; F[o + 5] = cam.ry * ks + cam.uy * ss; F[o + 6] = cam.rz * ks + cam.uz * ss;
          F[o + 8] = cam.ux * ks - cam.rx * ss; F[o + 9] = cam.uy * ks - cam.ry * ss; F[o + 10] = cam.uz * ks - cam.rz * ss;
        } else if (mode === FLAT || mode === LAID) {
          const l = mode === LAID ? P[i + LEN] : size;
          F[o + 3] = 0.1; F[o + 4] = c * size; F[o + 5] = 0; F[o + 6] = -s * size; F[o + 8] = -s * l; F[o + 9] = 0; F[o + 10] = -c * l;
        } else if (mode === STREAK) {
          const vx = P[i + VX], vy = P[i + VY], vz = P[i + VZ] + speed * P[i + ROAD], v = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
          const dx = vx / v, dy = vy / v, d3 = vz / v, wx = dy * nz - d3 * ny, wy = d3 * nx - dx * nz, wz = dx * ny - dy * nx;
          const w = size / (Math.sqrt(wx * wx + wy * wy + wz * wz) || 1), l = P[i + LEN] * Math.min(1, v / 6);
          F[o] = x - dx * l; F[o + 1] = y - dy * l; F[o + 2] = z - d3 * l; F[o + 3] = 0.3 + P[i + NEAR];
          F[o + 4] = wx * w; F[o + 5] = wy * w; F[o + 6] = wz * w; F[o + 8] = dx * l; F[o + 9] = dy * l; F[o + 10] = d3 * l;
        } else if (mode === UPRIGHT) {
          F[o + 3] = 0.2; F[o + 4] = size; F[o + 5] = F[o + 6] = F[o + 8] = F[o + 10] = 0; F[o + 9] = P[i + LEN];
        } else {
          const q = rot * 1.7 + n, up = Math.cos(q) * size, lean = Math.sin(q) * size;
          F[o + 3] = 0.4; F[o + 4] = c * size; F[o + 5] = 0; F[o + 6] = -s * size; F[o + 8] = s * lean; F[o + 9] = up; F[o + 10] = c * lean;
        }
      }
    }

    // ---- Boxes: bits of what was hit, and confetti
    const box = new THREE.BoxGeometry(1, 1, 1), bits = copies(box, BITS, ['a', 'b', 'c']);
    const bitMesh = add(bits.g, kit.mat(`attribute vec4 a, b, c; varying mediump vec3 vC;
      vec3 turn(vec3 p){ float s = sin(a.w), k = cos(a.w); p.yz = vec2(p.y * k - p.z * s, p.y * s + p.z * k); s = sin(b.w); k = cos(b.w); p.xz = vec2(p.x * k + p.z * s, p.z * k - p.x * s); return p; }
      void main(){ vec3 n = turn(normal); float l = 0.62 + 0.55 * abs(dot(n, vec3(-0.42, 0.72, 0.55))); vC = c.rgb * l * mix(uAmb, vec3(1.0), c.w);
      gl_Position = projectionMatrix * viewMatrix * vec4(bend(a.xyz + turn(position * b.xyz)), 1.0); }`,
    'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }'), 1);
    const Q = new Float32Array((BITS + 1) * BSTRIDE), D = bits.data;
    let liveBits = 0;
    function bit(x, y, z, vx, vy, vz, life, sx, sy, sz, c, paper) {
      const i = (liveBits < BITS ? liveBits++ : BITS) * BSTRIDE;
      Q[i + X] = x; Q[i + Y] = y; Q[i + Z] = z; Q[i + VX] = vx; Q[i + VY] = vy; Q[i + VZ] = vz; Q[i + LIFE] = life; Q[i + AGE] = 0;
      Q[i + SX] = sx; Q[i + SY] = sy; Q[i + SZ] = sz; Q[i + TA] = rnd() * TAU; Q[i + TB] = rnd() * TAU; Q[i + WA] = span(5, 13) * either(); Q[i + WB] = span(3, 9) * either();
      Q[i + BR] = c[0]; Q[i + BG] = c[1]; Q[i + BB] = c[2]; Q[i + REST] = 0;
      Q[i + BGRAV] = paper ? 7.5 : 24; Q[i + BDRAG] = paper ? 1.9 : 0.5; Q[i + SWAY] = paper ? 2.2 : 0;
      return i;
    }
    function moveBits(dt, dz) {
      let o = 0;
      for (let n = 0; n < liveBits; n++) {
        const i = n * BSTRIDE, age = Q[i + AGE] += dt, k = age / Q[i + LIFE];
        if (k >= 1 || Q[i + Z] > 9) { liveBits -= 1; if (n < liveBits) Q.copyWithin(i, liveBits * BSTRIDE, liveBits * BSTRIDE + BSTRIDE); n -= 1; continue; }
        const paper = Q[i + SWAY] > 0, slow = Math.max(0, 1 - Q[i + BDRAG] * dt), low = Q[i + SY] * 0.5 + 0.02;
        if (!Q[i + REST]) {
          Q[i + VX] *= slow; Q[i + VZ] *= slow; Q[i + VY] = Q[i + VY] * slow - Q[i + BGRAV] * dt;
          Q[i + TA] += Q[i + WA] * dt; Q[i + TB] += Q[i + WB] * dt;
        }
        Q[i + X] += (Q[i + VX] + (paper && !Q[i + REST] ? Math.sin(age * 5 + n) * Q[i + SWAY] : 0)) * dt;
        Q[i + Y] += Q[i + VY] * dt;
        Q[i + Z] += Q[i + VZ] * dt + dz * (Q[i + REST] ? 1 : 0.3);
        if (Q[i + Y] < low && Q[i + VY] < 0) {
          Q[i + Y] = low;
          if (paper || Q[i + VY] > -3) { Q[i + REST] = 1; Q[i + VX] = Q[i + VY] = Q[i + VZ] = 0; Q[i + TA] = 0; }
          else { Q[i + VY] *= -0.42; Q[i + VX] *= 0.7; Q[i + VZ] = Q[i + VZ] * 0.5 + (dt > 0 ? dz / dt * 0.35 : 0); }
        }
        const s = k > 0.75 ? (1 - k) * 4 : 1;
        D[o] = Q[i + X]; D[o + 1] = Q[i + Y]; D[o + 2] = Q[i + Z]; D[o + 3] = Q[i + TA];
        D[o + 4] = Q[i + SX] * s; D[o + 5] = Q[i + SY] * s; D[o + 6] = Q[i + SZ] * s; D[o + 7] = Q[i + TB];
        D[o + 8] = Q[i + BR]; D[o + 9] = Q[i + BG]; D[o + 10] = Q[i + BB]; D[o + 11] = paper ? 0.6 : 0.25;
        o += 12;
      }
      bits.show(bitMesh, liveBits);
    }

    // ---- Shields: the outline of a bubble, turned to the camera. The middle is not drawn at all, so the runner stays clear and it
    // costs next to nothing. When it is new it fills with light from the edge inwards for a moment (b.z). b: half width, half height, fill, strength
    const AROUND = 56, hoopAt = [], hoopIdx = [];
    for (let i = 0; i <= AROUND; i++) for (let k = 0; k < 4; k++) hoopAt.push(i / AROUND * TAU, k, 0);
    for (let i = 0; i < AROUND * 4; i++) if (i % 4 < 3) hoopIdx.push(i, i + 1, i + 4, i + 4, i + 1, i + 5);
    const hoop = new THREE.BufferGeometry();
    hoop.setAttribute('position', new THREE.Float32BufferAttribute(hoopAt, 3));
    hoop.setIndex(hoopIdx);
    const shield = copies(hoop, SEATS, ['a', 'b']);
    const shieldMesh = add(shield.g, kit.mat(`attribute vec4 a, b; varying mediump vec4 vC;
      void main(){ float t = position.x, k = position.y, r = k < 0.5 ? 1.0 : k < 1.5 ? 0.955 : k < 2.5 ? 0.89 : 0.89 - 0.6 * b.z;
      r *= 1.0 + 0.012 * sin(uTime * 6.0 + t * 3.0 + a.w * 9.0);
      vec2 q = vec2(cos(t) * b.x, sin(t) * b.y) * r;
      vec3 at = bend(a.xyz) + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * q.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * q.y;
      float glint = pow(max(0.0, cos(t - 2.3)), 10.0) * 0.7 + pow(max(0.0, cos(t + uTime * 2.4 + a.w * 20.0)), 14.0) * 0.6;
      float on = k < 0.5 ? 0.0 : k < 1.5 ? 1.0 : k < 2.5 ? 0.07 + 0.38 * b.z : 0.0;
      vec3 c = mix(vec3(0.62, 0.5, 1.0), vec3(0.42, 0.9, 1.0), 0.5 + 0.5 * sin(t)) + glint * 0.6;
      vC = vec4(c, 0.6) * on * b.w; vec4 v = viewMatrix * vec4(at, 1.0); gl_Position = projectionMatrix * v; }`,
    'varying mediump vec4 vC; void main(){ gl_FragColor = vC; }', { opts: BLEND }), 6.1);

    // ---- Trails: two bands per runner, through the places where it was a moment ago
    const RV = SEATS * 2 * NODES * 2, tPos = new Float32Array(RV * 3), tCol = new Float32Array(RV * 4), tIdx = [];
    for (let s = 0; s < SEATS * 2; s++) for (let i = 0; i < NODES - 1; i++) { const v = (s * NODES + i) * 2; tIdx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); }
    const tGeo = kit.own(new THREE.BufferGeometry()), edge = new Float32Array(RV);
    for (let i = 0; i < RV; i++) edge[i] = i & 1 ? 1 : -1;
    tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3).setUsage(THREE.DynamicDrawUsage));
    tGeo.setAttribute('col', new THREE.BufferAttribute(tCol, 4).setUsage(THREE.DynamicDrawUsage));
    tGeo.setAttribute('side', new THREE.BufferAttribute(edge, 1));
    tGeo.setIndex(tIdx);
    const trailMesh = add(tGeo, kit.mat(`attribute vec4 col; attribute float side; varying mediump vec4 vC; varying mediump float vS;
      void main(){ vC = col; vS = side; gl_Position = projectionMatrix * viewMatrix * vec4(bend(position), 1.0); }`,
    'varying mediump vec4 vC; varying mediump float vS; void main(){ mediump float e = 1.0 - vS * vS, a = vC.a * e; gl_FragColor = vec4((vC.rgb + e * e * e * 0.3) * a, a * 0.75); }', { opts: BLEND }), 5.8);

    // ---- Speed lines: thin rays that come in from the left and right edge of the picture
    const LINES = 44, lineAt = [], lineIdx = [];
    for (let i = 0; i < LINES; i++) {
      const side = i & 1 ? 1 : -1, a = side * ((i >> 1) / (LINES / 2) * 1.75 - 1.15 + rnd() * 0.06), v = i * 3;
      for (let k = 0; k < 3; k++) lineAt.push(side > 0 ? a : Math.PI + a, k, rnd());
      lineAt[v * 3 + 5] = lineAt[v * 3 + 8] = lineAt[v * 3 + 2];
      lineIdx.push(v, v + 1, v + 2);
    }
    const lineGeo = kit.own(new THREE.BufferGeometry()), uFast = { value: 0 };
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineAt, 3));
    lineGeo.setIndex(lineIdx);
    const lineMesh = add(lineGeo, kit.mat(`uniform float uFast; varying mediump float vA;
      void main(){ float s = position.z, t = fract(s * 7.0 + uTime * (1.5 + s)), a = position.x + s * 0.05, on = sin(t * 3.1416) * uFast;
      float r = position.y < 0.5 ? 1.12 - 0.3 * on * (0.5 + s) : 1.5; if (position.y > 0.5) a += (position.y - 1.5) * (0.010 + 0.012 * s);
      vA = position.y < 0.5 ? 0.0 : 0.62 * on; gl_Position = vec4(cos(a) * r, 0.12 + sin(a) * r * 1.15, 0.0, 1.0); }`,
    'varying mediump float vA; void main(){ gl_FragColor = vec4(vec3(0.86, 0.95, 1.0) * vA, 0.0); }', { uniforms: { uFast }, opts: { ...BLEND, depthTest: false } }), 6.2);

    // ---- What is remembered about each runner
    const seats = Array.from({ length: SEATS }, (_, i) => ({
      i, c: null, step: 0, foot: 1, top: 0, skid: 0, slideAt: 0, sparkAt: 0, smokeAt: 0, pullAt: 0, trailAt: 0, head: 0, trail: 0, tr: 1, tg: 1, tb: 1,
      dizzy: 0, bubble: 0, fresh: 0, low: 0, jet: 0, gemAt: -9, group: 1, front: 0, rushers: 1, pullers: 1, jets: 1, firstRush: true, firstPull: true, hx: new Float32Array(NODES), hy: new Float32Array(NODES), was: false,
    }));
    const colorOf = r => { const s = seats[r.seat % SEATS]; if (!s.c) s.c = rgb(r.rig ? r.rig.color : '#ffffff'); return s.c; };
    let place = 0;                                   // 0 street, 1 beside the water, 2 skyway, 3 blossom: what the feet throw up
    let lastSim = null, lastGem = null, lastGemAt = -9;

    // ---- Small things that are used again and again
    function puffs(n, x, y, z, out, up, size, c, a, road) {
      const turn = rnd() * TAU;
      for (let k = 0; k < n; k++) {
        const w = turn + k * TAU / n, v = out * span(0.7, 1.15);
        const i = emit(k & 1 ? PUFF : PUFF2, FACING, x + Math.cos(w) * 0.2, y, z + Math.sin(w) * 0.2, Math.cos(w) * v, up * span(0.5, 1.2), Math.sin(w) * v * 0.7, span(0.22, 0.36), size * 0.42, size * span(0.8, 1.1), c, a, DIM);
        P[i + DRAG] = 4.5; P[i + ROAD] = road; P[i + ROT] = rnd() * TAU; P[i + SPIN] = span(-2, 2);
      }
    }
    function ring(x, y, z, from, to, life, c, a, road) { const i = emit(THIN, FLAT, x, y, z, 0, 0, 0, life, from, to, c, a, 0.7); P[i + ROAD] = road || 0; return i; }
    function flash(x, y, z, size, life, c, a) { return emit(GLOW, FACING, x, y, z, 0, 0, 0, life, size, size * 0.6, c, a, 1); }
    /** A piece is moved behind the runner and everybody who stands with it: the figures cover it, only its edge is seen. */
    function behind(i, s) { P[i + Z] = Math.min(P[i + Z], s.front) - 1; P[i + NEAR] = -0.7 * Math.max(P[i + SIZE], P[i + SIZE2]); return i; }
    let glare = 0;                                   // 1 just after a big flash, 0 after 0.3 s: the next one is dimmer until then
    function flare(s, x, y, size, life, c, a) { behind(flash(x, y, s.front, size, life, c, a * (1 - 0.8 * glare)), s); glare = 1; }
    /** Streaks that fly off to all sides and fall. */
    function sparks(n, x, y, z, v, up, c, c2, size, life) {
      for (let k = 0; k < n; k++) {
        const w = rnd() * TAU, s = v * span(0.45, 1), i = emit(TAIL, STREAK, x, y, z, Math.cos(w) * s, up * span(0.2, 1), Math.sin(w) * s, life * span(0.6, 1), size, size * 0.4, k & 1 ? c : c2, 1, 0.85);
        P[i + LEN] = size * 5; P[i + GRAV] = 20; P[i + DRAG] = 1.2; P[i + ROAD] = 0.2;
      }
    }
    /** Sparkles that burst out and then fly to the runner who earned them. */
    function reward(n, x, y, z, r, c, c2, size) {
      for (let k = 0; k < n; k++) {
        const w = k * TAU / n + rnd() * 0.6, v = span(4, 7), i = emit(SPARKLE, FACING, x + Math.cos(w) * 0.5, y + Math.sin(w) * 0.5, z - 0.5, Math.cos(w) * v, Math.sin(w) * v * 0.8 + 3, 0, span(0.34, 0.54), size, size * 0.55, k & 1 ? c : c2, 1, 0.8);
        P[i + DRAG] = 5; P[i + HOME] = r.seat % SEATS + 1; P[i + ROT] = rnd(); P[i + SPIN] = span(-5, 5);
      }
    }
    function stars(n, x, y, z, v, size) {
      for (let k = 0; k < n; k++) {
        const w = (k + rnd() * 0.5) * Math.PI / n, i = emit(STAR, FACING, x, y, z, Math.cos(w) * v * span(0.7, 1.1), Math.sin(w) * v * span(0.7, 1) + 2, span(0, 3), span(0.5, 0.75), size, size * 0.6, GOLD, 1, -0.7);
        P[i + GRAV] = 17; P[i + DRAG] = 0.8; P[i + ROAD] = 0.1; P[i + ROT] = rnd() * TAU; P[i + SPIN] = span(-9, 9);
      }
    }
    function cards(n, x, y, z, v, size) {
      for (let k = 0; k < n; k++) {
        const w = k * TAU / n + rnd() * 0.4, i = emit(CARD + (k & 3), TUMBLE, x, y, z, Math.cos(w) * v * span(0.6, 1.1), span(3, 7.5), Math.sin(w) * v * 0.6 + 1, span(0.7, 1.05), size, size, WHITE, 1, -0.6);
        P[i + GRAV] = 12; P[i + DRAG] = 1.4; P[i + ROAD] = 0.08; P[i + ROT] = rnd() * TAU; P[i + SPIN] = span(4, 9) * either();
      }
    }
    /** Bits of the thing that was hit, in its colours: to the sides and up, so that the way ahead stays clear. */
    function wreck(type, x, y, z, much) {
      const list = BREAK[type] || BREAK.barrier;
      for (let k = 0; k < list.length; k++) {
        const b = list[k], n = Math.round(b.n * much);
        for (let j = 0; j < n; j++) {
          const side = either() * span(1.5, 7.5);
          bit(x + side * 0.1, y + span(-0.3, 0.7), z, side, span(5, 11), span(-9, 2), span(0.8, 1.25), b.x * span(0.7, 1.15), b.y, b.z * span(0.8, 1.2), b.c, false);
        }
      }
    }
    function confetti(x, y, z, vx, vy, vz, life, big) { bit(x, y, z, vx, vy, vz, life, 0.17 * big, 0.025, 0.27 * big, FAN[(rnd() * 4) | 0], true); }

    // ---- The party
    let party = -1, shots = 0, rocketAt = 0, snow = 0;
    const rockets = Array.from({ length: 5 }, () => ({ on: false, t: 0, x: 0, y: 0, z: 0, vx: 0, up: 0, c: WHITE, c2: WHITE, kind: 0 })), SHOTS = [0, 0.45, 1.0];
    function cannons(still) {
      const z = still ? -4.5 : -13, x = kit.HALF + (still ? 0.2 : 0.6);
      for (const s of [-1, 1]) {
        flash(s * x, 1.2, z, 2.6, 0.22, GOLD, 0.9);
        puffs(4, s * x, 1.1, z, 2, 2, 0.9, WHITE, 0.8, 0.2);
        for (let k = 0; k < 34; k++) confetti(s * x, 1, z, -s * span(1, 13), span(9, 19), span(-4, 6), span(1.8, 3), still ? 1.1 : 1.5);
        for (let k = 0; k < 6; k++) { const i = emit(CARD + (k & 3), TUMBLE, s * x, 1.2, z, -s * span(2, 9), span(10, 16), span(-2, 4), span(1.2, 1.9), 0.5, 0.5, WHITE, 1, -0.6); P[i + GRAV] = 13; P[i + DRAG] = 0.9; P[i + ROT] = rnd() * TAU; P[i + SPIN] = span(4, 8) * either(); P[i + ROAD] = 0.25; }
      }
    }
    function launch(still) {
      for (const q of rockets) {
        if (q.on) continue;
        q.on = true; q.t = 0; q.z = span(-46, -36); q.x = (still ? span(18, 30) : span(9, 25)) * either(); q.vx = span(-1.5, 1.5); q.y = 0; q.up = still ? span(12, 20) : span(10, 18);
        q.c = FAN[(rnd() * 4) | 0]; q.c2 = rnd() < 0.5 ? WHITE : FAN[(rnd() * 4) | 0]; q.kind = rnd() < 0.3 ? 1 : 0;
        return;
      }
    }
    function explode(q) {
      P[flash(q.x, q.y, q.z, 8, 0.3, q.c, 0.7) + NEAR] = 36;
      const n = 40, ringOnly = q.kind === 1;
      for (let k = 0; k < n; k++) {
        const w = k * 2.39996, h = ringOnly ? 0 : 1 - 2 * (k + 0.5) / n, f = Math.sqrt(1 - h * h), v = ringOnly ? 15 : span(12, 15);
        const i = emit(TAIL, STREAK, q.x, q.y, q.z, Math.cos(w) * f * v, ringOnly ? Math.sin(w) * v : h * v, ringOnly ? 0 : Math.sin(w) * f * v, span(1.1, 1.7), 0.3, 0.18, k & 1 ? q.c : q.c2, 1, 0.45);
        P[i + LEN] = 1.5; P[i + DRAG] = 1.6; P[i + GRAV] = 3.6; P[i + NEAR] = 36;
        if (k % 4 === 0) { const j = emit(SPARKLE, FACING, q.x + Math.cos(w) * f * 5, q.y + (ringOnly ? Math.sin(w) * 5 : h * 5), q.z, 0, -2, 0, 0.5, 0.7, 0.2, WHITE, 1, 0.8); P[j + WAIT] = span(0.6, 1.3); P[j + NEAR] = 36; }
      }
    }
    function moveParty(dt, sim) {
      if (party < 0) return;
      party += dt;
      if (shots < SHOTS.length && party >= SHOTS[shots]) { shots += 1; cannons(sim.podium); }
      if ((rocketAt -= dt) <= 0) { rocketAt = party < 7 ? span(0.3, 0.6) : span(1, 1.8); launch(sim.podium); }
      for (let n = 0; n < rockets.length; n++) {
        const q = rockets[n];
        if (!q.on) continue;
        q.t += dt * 1.25;
        const k = Math.min(1, q.t);
        q.y = q.up * (1 - (1 - k) * (1 - k)); q.x += q.vx * dt;
        stamp(GLOW, q.x, q.y, q.z, 0.8, 0.8, 0, GOLD, 1, 0.8, 36);
        if (rnd() < dt * 40) { const i = emit(GLOW, FACING, q.x, q.y, q.z, span(-0.6, 0.6), -2, 0, 0.45, 0.4, 0.1, AMBER, 0.9, 0.8); P[i + GRAV] = 3; P[i + NEAR] = 36; }
        if (k >= 1) { q.on = false; explode(q); }
      }
      if (!sim.podium) return;
      for (snow += dt * (party < 9 ? 44 : 20); snow > 1; snow -= 1) {
        confetti(span(-8.5, 8.5), span(7, 8.5), span(-6, 2.5), span(-1, 1), -1, 0, span(3, 4.2), 1);
      }
    }

    /** Trails: gold in a Rush, its own colour in the air on a jet pack and for a moment at every change of lane. A function of its
     *  own, because it runs through many numbers and so becomes fast code (without garbage) sooner. */
    function drawTrail(r, s, dt, t, here, moving, rush, jet) {
      const x = r.x + r.sideX, y = r.y, z = r.backZ, c = colorOf(r);
      const want = rush ? 1 : jet ? 0.7 : here && moving ? Math.min(0.6, Math.abs(r.vx) * 0.9) : 0, tc = rush ? GOLD : c;
      s.trail += (want - s.trail) * Math.min(1, dt * (want > s.trail ? 22 : 6));
      const mix = Math.min(1, dt * 12);
      s.tr += (tc[0] - s.tr) * mix; s.tg += (tc[1] - s.tg) * mix; s.tb += (tc[2] - s.tb) * mix;
      s.trailAt += dt;
      while (s.trailAt >= NODE_S) { s.trailAt -= NODE_S; s.head = (s.head + NODES - 1) % NODES; s.hx[s.head] = x; s.hy[s.head] = y; }
      s.hx[s.head] = x; s.hy[s.head] = y;
      const on = s.trail > 0.02 && here;
      if (on || s.was) {
        const reach = rush ? 0.32 : jet ? 0.34 : 0.24;
        for (let b = 0; b < 2; b++) {
          const side = b ? 1 : -1;
          for (let n = 0; n < NODES; n++) {
            const v = ((s.i * 2 + b) * NODES + n) * 2, at = (s.head + n) % NODES, k = n / (NODES - 1), wide = on ? (rush ? 0.46 : 0.18) * (1 - k * 0.6) : 0;
            const wave = rush ? Math.sin(t * 15 - n * 0.65 + b * 1.6) * 0.16 * k : 0, px = s.hx[at] + side * (rush ? 0.42 : 0.34) * (1 + k * 0.3), py = s.hy[at] + (rush ? 1.05 : jet ? 1.2 : 0.55) + wave, pz = z + 0.35 + n * reach, a = s.trail * (1 - k) * Math.min(1, n * 0.45) * (rush ? 1.1 / s.rushers : 0.8);
            for (let e = 0; e < 2; e++) {
              const p = (v + e) * 3, q = (v + e) * 4;
              tPos[p] = px + (e ? wide : -wide); tPos[p + 1] = py + (e ? side : -side) * wide * 0.35; tPos[p + 2] = pz;
              tCol[q] = s.tr; tCol[q + 1] = s.tg; tCol[q + 2] = s.tb; tCol[q + 3] = a;
            }
          }
        }
      }
      s.was = on;
      return on;
    }

    // ---- What a runner does all the time
    function follow(r, dt, dz, sim) {
      const s = seats[r.seat % SEATS], c = colorOf(r), x = r.x + r.sideX, y = r.y, z = r.backZ, phase = sim.race.phase, moving = phase === 'run' || phase === 'finale';
      const here = r.alive && r.down <= 0 && !sim.podium, rush = here && r.power > 0, jet = here && r.jet > 0, slide = here && r.slide > 0, t = sim.clock;
      const onFeet = here && !r.jumping && !jet;
      if (here) s.top = r.jumping ? Math.max(s.top, y - r.floor) : s.top;

      // Every step throws up a little of what lies there
      if (onFeet && moving && !slide && (s.step -= dt) <= 0) {
        s.step = (r.isBot ? 0.16 : 0.115); s.foot = -s.foot;
        const wet = place === 1;
        const i = emit(s.foot > 0 ? PUFF : PUFF2, FACING, x + s.foot * 0.24, y + 0.14, z + 0.35, s.foot * span(0.4, 1.1), span(0.8, 1.6), 1, span(0.2, 0.3), 0.1, span(0.2, 0.29), DUST, SOFT, DIM);
        P[i + ROAD] = 0.24; P[i + ROT] = rnd() * TAU; P[i + DRAG] = 2;
        if (place === 3 && rnd() < 0.8) { const j = emit(PETAL, TUMBLE, x + span(-0.5, 0.5), y + 0.2, z + 0.4, span(-2.4, 2.4), span(2, 4.4), 1, span(0.5, 0.8), 0.15, 0.15, PINK, 1, -0.3); P[j + GRAV] = 6; P[j + DRAG] = 2; P[j + ROAD] = 0.15; P[j + SPIN] = span(5, 10); }
        if (wet && !r.isBot) sparks(2, x + s.foot * 0.24, y + 0.1, z + 0.2, 2.2, 3.4, SPRAY, WHITE, 0.05, 0.35);
        if (r.combo >= 10 && !rush) { const j = emit(SPARKLE, FACING, x + span(-0.6, 0.6), y + span(0.2, 1.6), z + 0.5, 0, 1.5, 0, 0.45, 0.24, 0.06, GOLD, 0.95, 0.9); P[j + ROAD] = 0.12; P[j + SPIN] = 5; }
      }

      // Feet that skid into the next lane
      if (s.skid > 0) {
        s.skid -= dt;
        if (onFeet && (s.sparkAt -= dt) <= 0) {
          s.sparkAt = 0.022;
          const i = emit(PUFF, FACING, x, y + 0.12, z + 0.25, -r.vx * 2, span(0.6, 1.4), 0.5, 0.24, 0.1, 0.25, DUST, SOFT, DIM);
          P[i + ROAD] = 0.2; P[i + DRAG] = 3; P[i + ROT] = rnd() * TAU;
        }
      }

      // Sliding: sparks fly from under it, dust stands behind it
      if (slide && y - r.floor < 0.3) {
        if ((s.slideAt -= dt) <= 0) {
          s.slideAt = 0.026;
          for (let k = -1; k <= 1; k += 2) {
            const i = emit(TAIL, STREAK, x + k * 0.42, y + 0.1, z - 0.2, k * span(1.4, 4.6), span(1.4, 4.6), span(3, 7), span(0.22, 0.38), 0.07, 0.03, rnd() < 0.5 ? GOLD : AMBER, 1, 0.95);
            P[i + LEN] = 0.42; P[i + GRAV] = 15; P[i + ROAD] = 0.08;
          }
          const j = emit(rnd() < 0.5 ? PUFF : PUFF2, FACING, x + span(-0.45, 0.45), y + 0.16, z + 0.6, span(-1.4, 1.4), span(0.7, 1.6), 1, 0.28, 0.13, 0.36, DUST, SOFT, DIM);
          P[j + ROAD] = 0.2; P[j + ROT] = rnd() * TAU;
        }
        stamp(GLOW, x, y + 0.15, z - 0.3, 0.8 + 0.12 * Math.sin(t * 50), 0.36, 0, AMBER, 0.6 / s.group, 1, 0.3);
      }

      // The jet pack: two flames that flicker, light behind them, and smoke that stays behind
      s.jet += ((jet ? 1 : 0) - s.jet) * Math.min(1, dt * 12);
      if (jet || s.jet > 0.05) {
        const low = r.jet < 1 && jet ? 0.7 + 0.3 * Math.sin(t * 34) : 1;     // it coughs before it stops
        for (let k = -1; k <= 1; k += 2) {
          const f = s.jet * low * (1 + 0.16 * Math.sin(t * 57 + k * 2) + 0.1 * Math.sin(t * 83));
          stamp(GLOW, x + k * 0.27, y + 0.55, z + 0.62, 0.5 * f, 0.7 * f, 0, AMBER, 0.5 / s.jets, 1, 0.3);
          stamp(FLAME, x + k * 0.27, y + 0.62 - 0.5 * f, z + 0.62, 0.3 * s.jet, 0.78 * f, k * 0.05, WHITE, 1, 0.55, 0.35);
        }
        if (jet && (s.smokeAt -= dt) <= 0) {
          s.smokeAt = 0.045; s.foot = -s.foot;
          const i = emit(s.foot > 0 ? PUFF : PUFF2, FACING, x + s.foot * 0.27, y - 0.55, z + 0.7, span(-0.7, 0.7), span(-5.5, -3.5), 1.5, span(0.28, 0.4), 0.15, 0.4, SMOKE, 0.4, -0.6);
          P[i + ROAD] = 0.1; P[i + ROT] = rnd() * TAU; P[i + SPIN] = span(-3, 3);
          sparks(1, x + s.foot * 0.27, y - 0.4, z + 0.6, 1.4, -4, AMBER, GOLD, 0.055, 0.45);
        }
        stampFlat(GLOW, x, r.floor + 0.07, z, 1.3, 0, AMBER, 0.3 * s.jet / s.jets, 1);         // its light on the road far below
      }

      // The magnet: a ring that closes in on the road (one for a whole group), and bright lines that are drawn to it
      if (here && r.pull > 0) {
        const a = Math.min(1, r.pull * 2);
        if (s.firstPull) { const q = (t * 1.5) % 1; stampFlat(WAVE, x, r.floor + 0.08, z, 1.3 - 0.6 * q, t * 1.6, VIOLET, a * Math.sin(q * Math.PI) * 0.75, 0.6); }
        if ((s.pullAt -= dt) <= 0) {
          s.pullAt = 0.05 * s.pullers;
          const w = span(-0.35, Math.PI + 0.35), d = span(2.6, 3.4), px = Math.cos(w) * d, pz = -Math.sin(w) * d * 0.75, py = span(0.3, 2.4), life = 0.32;
          const i = emit(TAIL, STREAK, x + px, y + py, z + pz, -px / life * 0.85, (1.2 - py) / life * 0.85, -pz / life * 0.85, life, 0.075, 0.11, rnd() < 0.5 ? SKY : VIOLET, 0.95, 0.9);
          P[i + LEN] = 0.55;
        }
      }

      // HOURS Rush: gold behind it, sparkles and the logo's cards
      if (rush && moving && (s.sparkAt -= dt) <= 0) {
        s.sparkAt = 0.04 * s.rushers;
        const i = emit(SPARKLE, FACING, x + span(-0.8, 0.8), y + span(0.1, 2.1), z + span(0.3, 0.8), span(-1, 1), span(0, 2), 2, span(0.35, 0.6), span(0.16, 0.34), 0.05, rnd() < 0.7 ? GOLD : WHITE, 1, 0.9);
        P[i + ROAD] = 0.14; P[i + SPIN] = span(-7, 7);
        if (rnd() < 0.4) { const j = emit(CARD + ((rnd() * 4) | 0), TUMBLE, x + span(-0.5, 0.5), y + span(0.6, 1.8), z + 0.6, span(-2.6, 2.6), span(1.5, 4), 2, span(0.5, 0.8), 0.26, 0.2, WHITE, 1, -0.6); P[j + GRAV] = 7; P[j + ROAD] = 0.13; P[j + ROT] = rnd() * TAU; P[j + SPIN] = span(5, 11) * either(); }
        if (rnd() < 0.5) { const side = either(), j = emit(TAIL, STREAK, x + side * span(0.9, 1.4), y + span(0.2, 2), z - 1.2, 0, 0, 10, 0.3, 0.06, 0.03, GOLD, 0.9, 0.95); P[j + LEN] = 1.1; P[j + ROAD] = 0.2; }
      }
      if (rush) {
        const a = Math.min(1, r.power * 2) / s.rushers;
        stamp(GLOW, x, y + 1.35, s.front - 1, 1.6, 1.9, 0, AMBER, (0.85 + 0.1 * Math.sin(t * 11)) * a, 1, 0);
        if (s.firstRush) stampFlat(GLOW, x, r.floor + 0.07, z + 0.3, 1.4 + 0.12 * Math.sin(t * 14), 0, AMBER, 0.5 * Math.min(1, r.power * 2), 1);
      }

      // Stars go round the head of whoever has just been hit
      if (s.dizzy > 0 && here) {
        s.dizzy -= dt;
        const a = Math.min(1, s.dizzy * 4);
        for (let k = 0; k < 4; k++) { const w = t * 7 + k * TAU / 4; stamp(STAR, x + Math.cos(w) * 0.85, y + 2.35 + Math.sin(w * 2) * 0.06, z + Math.sin(w) * 0.55, 0.21, 0.21, Math.sin(w) * 0.4, GOLD, a, -0.7, 0); }
      }

      const on = drawTrail(r, s, dt, t, here, moving, rush, jet);

      // The shield grows with a wobble, and goes on for a moment after it broke
      const hold = here && r.shield ? 1 : 0;
      if (hold) { if (!s.bubble) s.fresh = 1; s.bubble = Math.min(1, s.bubble + dt * 2.6); } else s.bubble = 0;
      s.fresh = Math.max(0, s.fresh - dt * 1.1);
      s.low += ((slide ? 1 : 0) - s.low) * Math.min(1, dt * 14);
      return on;
    }

    let bubbles = 0;
    function drawShield(r) {
      const s = seats[r.seat % SEATS];
      if (!s.bubble) return;
      const k = s.bubble, wide = 1 + Math.pow(2, -9 * k) * Math.sin(k * 14 - 1.57) + s.fresh * 0.18, o = bubbles++ * 8, d = shield.data;
      d[o] = r.x + r.sideX; d[o + 1] = r.y + 1.2 - 0.5 * s.low; d[o + 2] = r.backZ + 0.1; d[o + 3] = s.i * 0.27;
      d[o + 4] = (0.84 + 0.12 * s.low) * wide; d[o + 5] = (1.24 - 0.5 * s.low) * wide;
      d[o + 6] = s.fresh * (s.group > 1 ? 0.5 : 1); d[o + 7] = (s.group > 1 ? 0.36 : 0.85) + s.fresh * 0.3;
    }

    /** Who stands together: how many, how far in front the first one is, and how many of them glow for the same reason. */
    function gather(list) {
      for (let a = 0; a < list.length; a++) {
        const r = list[a], s = seats[r.seat % SEATS], x = r.x + r.sideX;
        s.group = 1; s.front = r.backZ; s.rushers = s.pullers = s.jets = 1; s.firstRush = s.firstPull = true;
        for (let b = 0; b < list.length; b++) {
          const o = list[b];
          if (b === a || !o.alive || o.down > 0 || Math.abs(o.x + o.sideX - x) > 1.5) continue;
          s.front = Math.min(s.front, o.backZ);        // also one who is in the air: the light must not cover it either
          if (Math.abs(o.y - r.y) < 2) s.group += 1;
          if (o.power > 0) { s.rushers += 1; if (b < a) s.firstRush = false; }
          if (o.pull > 0) { s.pullers += 1; if (b < a) s.firstPull = false; }
          if (o.jet > 0) s.jets += 1;
        }
      }
    }

    return {
      /** What happens in the race: names and arguments as race.js reports them. r.x + r.sideX, r.y, r.backZ: where it is seen. */
      on(what, r, it) {
        if (what === 'go') { if (lastSim) for (const q of lastSim.list) if (q.alive) puffs(7, q.x + q.sideX, 0.2, 0.5, 4, 1.6, 0.75, DUST, SOFT, 0.12); return; }
        if (what === 'milestone') { for (const s of [-1, 1]) for (let k = 0; k < 16; k++) confetti(s * (kit.HALF + 0.6), 0.6, -14, -s * span(-1, 5), span(8, 14), span(-3, 3), span(1.4, 2.2), 1.4); return; }
        if (!r) return;
        const x = r.x + r.sideX, y = r.y, z = r.backZ, s = seats[r.seat % SEATS], c = colorOf(r), much = r.isBot ? 0.6 : 1;
        switch (what) {
          case 'ready':
            flare(s, x, y + 1.2, 1.9, 0.3, c, 0.7);
            ring(x, 0.08, z, 0.4, 2.1, 0.45, c, 1);
            for (let k = 0; k < 9; k++) { const w = k * TAU / 9, i = emit(SPARKLE, FACING, x + Math.cos(w) * 0.8, 0.3, z + Math.sin(w) * 0.8, Math.cos(w) * 1.5, span(4, 8), 0, span(0.5, 0.85), 0.34, 0.08, k & 1 ? c : WHITE, 1, 0.8); P[i + GRAV] = 5; P[i + SPIN] = span(-5, 5); }
            break;
          case 'jump':
            s.top = 0;
            puffs(r.isBot ? 4 : 5, x, r.floor + 0.14, z + 0.2, 3.2, 0.9, 0.32, DUST, SOFT, 0.14);
            for (let k = -1; k <= 1; k++) { const i = emit(TAIL, STREAK, x + k * 0.5, y + 0.4, z + 0.3, 0, 9, 0, 0.26, 0.055, 0.02, c, 0.9, 0.8); P[i + LEN] = 0.75; P[i + DRAG] = 3; }
            break;
          case 'land': {
            const hard = Math.min(1.5, 0.55 + s.top * 0.25);
            s.top = 0;
            ring(x, r.floor + 0.08, z, 0.5, 1.15 * hard, 0.24, DUST, 0.5, 0.12);
            puffs(r.isBot ? 4 : 6, x, r.floor + 0.12, z + 0.2, 4.2 * hard, 0.7, 0.33 * hard, DUST, SOFT, 0.13);
            break;
          }
          case 'lane': {
            const dir = Math.sign(r.lane * kit.laneW - r.x) || 1;
            s.skid = 0.16; s.sparkAt = 0;
            if (!r.jumping && !(r.jet > 0)) {
              for (let k = 0; k < 2; k++) {             // two rubber marks where the feet pushed off
                const i = emit(TAIL, LAID, x + dir * 0.75, r.floor + 0.07, z + 0.05 + k * 0.42, 0, 0, 0, 0.36, 0.1, 0.07, c, 0.95, 0.55);
                P[i + LEN] = 1.05; P[i + ROT] = -dir * Math.PI / 2; P[i + ROAD] = 0.16;
              }
              for (let k = 0; k < 4; k++) { const i = emit(PUFF, FACING, x - dir * 0.2, r.floor + 0.15, z + 0.2, -dir * span(1.5, 4), span(0.5, 1.8), span(0, 1), 0.28, 0.12, span(0.24, 0.36), DUST, SOFT, DIM); P[i + ROAD] = 0.16; P[i + DRAG] = 4; P[i + ROT] = rnd() * TAU; }
            }
            break;
          }
          case 'slide':
            puffs(5, x, r.floor + 0.14, z + 0.2, 3, 0.8, 0.34, DUST, SOFT, 0.14);
            sparks(8 * much, x, r.floor + 0.1, z - 0.4, 5, 5, GOLD, AMBER, 0.075, 0.4);
            break;
          case 'blocked': { const d = Math.sign(r.lane * kit.laneW - r.x) || 1; sparks(8 * much, x + d * -0.6, y + 1, z, 4, 4, GOLD, WHITE, 0.07, 0.35); break; }
          case 'bump': {
            const from = it.x + it.sideX, dir = Math.sign(x - from) || 1, mx = (x + from) / 2, my = y + 1.3;
            const i = emit(POW, FACING, mx, my, z + 0.3, 0, 0, 0, 0.2, 0.55, 1.0, WHITE, 1, -1); P[i + ROT] = rnd();
            emit(RING, FACING, mx, my, z + 0.2, 0, 0, 0, 0.22, 0.3, 1.1, WHITE, 0.7, 0.8);
            for (let k = 0; k < 3; k++) { const j = emit(SWOOSH, FACING, x + dir * (0.7 + k * 0.32), my - 0.1, z + 0.2, dir * 5, 0, 0, 0.26, 0.75 - k * 0.12, 0.85 - k * 0.12, colorOf(it), 0.9, 0.6); P[j + ROT] = dir > 0 ? 0 : Math.PI; P[j + WAIT] = k * 0.035; }
            stars(3, mx, my, z, 4, 0.26);
            puffs(4, x, r.floor + 0.12, z, 3, 0.8, 0.32, DUST, SOFT, 0.14);
            break;
          }
          case 'bounce':
            for (let k = 0; k < 3; k++) { const i = ring(x, 0.3 + k * 0.5, z, 0.5, 1.9 - k * 0.35, 0.36, k & 1 ? WHITE : GREEN, 1); P[i + WAIT] = k * 0.05; P[i + VY] = 2 + k * 3; }
            for (let k = 0; k < 9; k++) { const w = k * TAU / 9, i = emit(TAIL, STREAK, x + Math.cos(w) * 0.75, 0.4, z + Math.sin(w) * 0.5, Math.cos(w), span(9, 15), 0, span(0.3, 0.5), 0.075, 0.03, k & 1 ? GREEN : WHITE, 1, 0.9); P[i + LEN] = 0.75; P[i + DRAG] = 2.5; }
            break;
          case 'stumble':
            stars(3, x, y + 1.4, z, 4, 0.26); wreck(it ? it.type : 'barrier', x, y + 0.6, z - 0.5, 0.5); puffs(4, x, r.floor + 0.14, z, 3.4, 0.9, 0.36, DUST, SOFT, 0.14);
            break;
          case 'hit': {
            const type = it ? it.type : 'barrier', hy = y + 1.15;
            const i = behind(emit(POW, FACING, x, hy, z, 0, 0, 0, 0.22, 1.0, 1.75, WHITE, 1, -1), s); P[i + ROT] = rnd();
            behind(emit(THIN, FACING, x, hy, z, 0, 0, 0, 0.26, 0.8, 2.2, WHITE, 0.8, 0.7), s);
            wreck(type, x, y + 0.7, z - 0.7, r.isBot ? 0.8 : 1.15);
            stars(r.isBot ? 4 : 7, x, hy + 0.4, z, 6, 0.32);
            puffs(5, x, r.floor + 0.2, z, 4.4, 1.2, 0.5, DUST, SOFT, 0.12);
            s.dizzy = 1.15;
            break;
          }
          case 'down': case 'retire':
            puffs(8, x, y + 0.5, z, 4.6, 2.2, 0.75, SMOKE, 0.7, 0.08); stars(5, x, y + 1.6, z, 5, 0.32);
            s.dizzy = 0;
            break;
          case 'up': {                                 // it comes running from behind into this light
            const i = emit(BEAM, UPRIGHT, x, 7, 0, 0, 0, 0, 0.95, 1.5, 0.55, c, 0.85, 0.95); P[i + LEN] = 7;
            for (let k = 0; k < 3; k++) { const j = ring(x, 0.09, 0, 0.3, 1.9, 0.5, k & 1 ? WHITE : c, 1); P[j + WAIT] = k * 0.16; }
            for (let k = 0; k < 14; k++) { const w = rnd() * TAU, j = emit(SPARKLE, FACING, x + Math.cos(w) * 0.9, span(0.1, 1), Math.sin(w) * 0.8, 0, span(3, 8), 0, span(0.5, 0.95), 0.3, 0.06, k & 1 ? c : WHITE, 1, 0.9); P[j + SPIN] = span(-5, 5); P[j + WAIT] = rnd() * 0.3; }
            break;
          }
          case 'gem': {                                // they come in lines, two or three a second: a wink at its place, no more
            const gx = it.x ?? it.lane * kit.laneW, again = it.type === 'letter', gy = again ? it.y + 0.4 : it.y, rich = it.high || again, c1 = rich ? GOLD : SKY, t = lastSim ? lastSim.clock : 0, calm = r.slide > 0 || t - s.gemAt < 0.5 || s.group > 1;
            s.gemAt = t;
            if (it !== lastGem || t !== lastGemAt) {   // a whole group takes one gem: one light for it
              lastGem = it; lastGemAt = t;
              behind(flash(gx, gy, z, rich ? 0.95 : 0.7, 0.16, c1, calm ? 0.25 : 0.45), s);
              behind(emit(THIN, FACING, gx, gy, z, 0, 0, 0, 0.2, 0.3, rich ? 1.1 : 0.85, c1, calm ? 0.4 : 0.8, 0.8), s);
            }
            reward((calm ? 2 : 4) + (rich ? 2 : 0), gx, gy, z, r, c1, WHITE, 0.2 + Math.min(r.combo, 20) * 0.004);
            break;
          }
          case 'letter': case 'word': {
            const word = what === 'word', gx = it.x ?? it.lane * kit.laneW, gy = it.y + 0.4;
            flare(s, gx, gy, word ? 2.2 : 1.6, 0.22, AMBER, 0.7);
            behind(emit(THIN, FACING, gx, gy, z, 0, 0, 0, 0.28, 0.5, word ? 2.3 : 1.6, GOLD, 0.9, 0.8), s);
            cards(word ? 20 : 8, gx, gy + 0.3, s.front - 0.8, word ? 7.5 : 5, word ? 0.42 : 0.36);
            reward(word ? 12 : 5, gx, gy, z, r, GOLD, WHITE, 0.28);
            if (!word) { const i = emit(LETTER + it.idx % 5, FACING, gx, gy + 1.1, z - 0.5, 0, 5.5, 0, 0.6, 0.4, 0.62, WHITE, 1, -0.6); P[i + DRAG] = 3.5; P[i + ROT] = -0.12; P[i + SPIN] = 0.3; P[i + HOME] = 0; break; }
            for (let k = 0; k < 5; k++) {              // the whole word stands up in a fan over the runner and its name
              const w = (k - 2) * 0.3, i = emit(LETTER + k, FACING, x + Math.sin(w) * 1.2, y + 2.9 + Math.cos(w) * 0.8, z - 0.5, Math.sin(w) * 8.5, 4.6 * Math.cos(w * 1.5), 0, 0.8, 0.3, 0.56, WHITE, 1, -0.6);
              P[i + DRAG] = 4; P[i + ROT] = -w * 0.8; P[i + WAIT] = k * 0.035;
            }
            for (let k = 0; k < 3; k++) { const i = ring(x, 0.09, z, 0.5, 2.6 - k * 0.5, 0.45, k === 1 ? WHITE : GOLD, 0.8); P[i + WAIT] = k * 0.09; }
            break;
          }
          case 'power': {
            const c1 = it.power === 'jet' ? AMBER : it.power === 'magnet' ? SKY : VIOLET;
            if (r.shield && it.power === 'shield') s.fresh = 1;
            flare(s, x, y + 1.2, 1.8, 0.28, c1, 0.75);
            ring(x, r.floor + 0.09, z, 0.4, s.group > 1 ? 1.3 : 1.9, 0.38, c1, s.group > 1 ? 0.5 : 0.9);
            reward(s.group > 1 ? 5 : 9, x, y + 1.2, z, r, c1, WHITE, 0.28);
            if (it.power === 'jet') puffs(8, x, r.floor + 0.2, z, 5.5, 0.9, 0.6, SMOKE, 0.6, 0.1);
            break;
          }
          case 'shieldBreak': {
            const sy = y + 1.3;
            s.bubble = 0;
            flare(s, x, sy, 1.9, 0.22, SKY, 0.7);
            emit(THIN, FACING, x, sy, z, 0, 0, 0, 0.24, 1.1, 2.0, SKY, 0.9, 0.7);
            for (let k = 0; k < 18; k++) {
              const w = k * TAU / 18, h = span(-0.8, 1), v = span(3.5, 7), i = emit(SHARD, FACING, x + Math.cos(w) * 1.2, sy + h, z + Math.sin(w) * 0.8, Math.cos(w) * v, h * 4 + 2.5, Math.sin(w) * v * 0.6, span(0.5, 0.85), span(0.2, 0.42), 0.12, k % 3 ? (k & 1 ? SKY : VIOLET) : WHITE, 0.95, 0.65);
              P[i + GRAV] = 14; P[i + ROT] = rnd() * TAU; P[i + SPIN] = span(-11, 11); P[i + ROAD] = 0.08;
            }
            if (it && it.type) wreck(it.type, x, y + 0.7, z - 0.8, 0.8);
            break;
          }
          case 'jetEnd': puffs(6, x, y + 0.4, z + 0.6, 2.6, 0.4, 0.5, SMOKE, 0.6, 0.08); break;
          case 'powerEnd': puffs(5, x, y + 1, z + 0.3, 2.4, 1.6, 0.5, GOLD, 0.6, 0.08); break;
          case 'smash': {
            const i = behind(emit(POW, FACING, x, y + 1, z, 0, 0, 0, 0.18, 0.9, 1.6, WHITE, 1, -1), s); P[i + ROT] = rnd();
            wreck(it ? it.type : 'barrier', x, y + 0.8, z - 0.8, r.isBot ? 1 : 1.6);
            sparks(10, x, y + 0.9, z - 0.3, 8, 7, GOLD, WHITE, 0.09, 0.5);
            ring(x, 0.09, z, 0.5, 1.8, 0.26, GOLD, 0.8);
            break;
          }
          case 'near': {                               // the air that rushes past on the side where it was close
            const nx = it ? (it.x ?? it.lane * kit.laneW) : x, side = Math.abs(nx - r.x) < 0.7 ? 0 : Math.sign(nx - r.x);
            for (let k = 0; k < 7; k++) {
              const px = side ? x + side * span(0.75, 1.15) : x + span(-0.8, 0.8), py = side ? y + 0.4 + k * 0.3 : y + span(-0.1, 0.35);
              const i = emit(TAIL, STREAK, px, py, z - 1.6, 0, 0, 17, 0.3, 0.055, 0.03, k % 3 ? WHITE : SKY, 0.95, 0.9);
              P[i + LEN] = span(0.9, 1.6); P[i + WAIT] = k * 0.014;
            }
            if (side) for (let k = 0; k < 2; k++) { const i = emit(SWOOSH, FACING, x + side * (0.95 + k * 0.2), y + 1.25, z + 0.1, side * 1.2, 0, 3, 0.28, 0.85, 1.05, k ? SKY : WHITE, 0.9, 0.8); P[i + ROT] = side > 0 ? 0 : Math.PI; P[i + WAIT] = k * 0.05; }
            const i = emit(SPARKLE, FACING, x + side * 1.05, y + 1.9, z, 0, 1, 0, 0.35, 0.5, 0.15, WHITE, 1, 0.9); P[i + SPIN] = 6;
            break;
          }
        }
      },
      /** The race is won: called once. */
      celebrate() { party = 0; shots = 0; rocketAt = 0.5; },
      update(dt, sim) {
        lastSim = sim;
        look();
        const dz = sim.dz || 0, list = sim.list, share = sim.race.distance / sim.race.length;
        place = share >= 0.8 ? 3 : share >= 0.54 ? 2 : share >= 0.27 ? 1 : 0;
        DUST = DUSTS[place];
        glare = Math.max(0, glare - dt / 0.3);
        gather(list);
        moveFlat(dt, dz, list);
        bubbles = 0;
        let trails = false, rush = 0;
        for (let i = 0; i < list.length; i++) {
          const r = list[i];
          if (follow(r, dt, dz, sim)) trails = true;
          drawShield(r);
          if (!r.isBot && r.alive && (r.power > 0 || r.jet > 0)) rush = 0.35;
        }
        moveParty(dt, sim);
        moveBits(dt, dz);
        flat.show(flatMesh, used);
        shield.show(shieldMesh, bubbles);
        trailMesh.visible = trails;
        if (trails) { tGeo.attributes.position.needsUpdate = true; tGeo.attributes.col.needsUpdate = true; }
        // From about two thirds of the top speed on
        const T = window.SH_RUNNER_RACE.T, fast = (sim.race.speed - T.SPEED_MIN) / (T.SPEED_MAX - T.SPEED_MIN);
        const want = sim.race.phase === 'run' && sim.ticking ? Math.min(1, Math.max(0, fast - 0.5) * 1.5 + rush) : 0;
        uFast.value += (want - uFast.value) * Math.min(1, dt * 4);
        lineMesh.visible = uFast.value > 0.03;
      },
      /** Everything once, for the frame that takes the shaders and the atlas to the chip. */
      warm(on) {
        for (const [set, mesh] of [[flat, flatMesh], [bits, bitMesh], [shield, shieldMesh]]) { set.data.fill(0, 0, set.size); set.show(mesh, on ? 1 : 0); }
        trailMesh.visible = lineMesh.visible = on;
      },
      /** For the tests and for tuning: how much is in the air now. */
      count: () => ({ flat: used, bits: liveBits }),
    };
  }
  window.SH_RUNNER_FX = { create };
})();
