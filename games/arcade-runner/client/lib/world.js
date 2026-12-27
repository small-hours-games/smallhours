// Midnight Runner: the night road, filling the whole TV.
// The road curves and rolls ahead (the vertex shader bends everything beyond the runners), the
// city rushes past on both sides, and the standings hang over the horizon on a big sign.
//
// Everything that turns up during a race (obstacles, pickups, the finish gate, point pops, name
// plates, the results board) is made here before the race and only shown and hidden after that:
// warm(true) shows all of it for the one frame that takes it to the graphics chip.
//
// Scenery that repeats is one mesh per kind and is scrolled in the vertex shader with uScroll:
// nothing is moved from JavaScript. Large areas are coloured per vertex; on a TV chip it is the
// pixels that cost (see tv-lib/arena.js in Tennis).
(function () {
  'use strict';

  const ROW = 12;            // metres between trackside rows
  const LOOP = 120;          // the trackside repeats after this many metres
  const BLOCK_LOOP = 132;
  const FOG_HEX = '#3b1c63'; // the haze where road, city and sky meet
  const GATE_BANNER_Y = 9.65; // the middle of a trackside gate's banner: its lower edge is just under 9 m

  // Shared by everything that lies ahead on the road.
  const BEND = `
    uniform vec2 uBend; uniform vec3 uFog; uniform float uScroll;
    vec3 bend(vec3 w){ float d = max(0.0, -w.z); w.x += d * d * uBend.x; w.y -= d * d * uBend.y; return w; }
    float haze(float z){ return smoothstep(26.0, 118.0, -z); }
    float loopZ(float z, float len, float front){ return front - mod(front - z - uScroll, len); }`;

  function createRunnerWorld(THREE, { scene, renderer, laneW, camera }) {
    const S = SH.stage3d;
    const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const rand = S.seeded(7);
    const time = { value: 0 }, px = { value: 1 };
    const U = { uBend: { value: new THREE.Vector2(0, 0.0005) }, uScroll: { value: 0 }, uFog: { value: new THREE.Vector3() } };
    const srgb = hex => new THREE.Color(hex).convertLinearToSRGB();
    const fog = srgb(FOG_HEX);
    U.uFog.value.set(fog.r, fog.g, fog.b);
    const fogLinear = new THREE.Color(FOG_HEX);
    scene.background = fogLinear;
    const owned = [];

    const add = (geometry, material, order) => {
      const m = new THREE.Mesh(geometry, material);
      m.frustumCulled = false; // the shader moves it, so its own bounds mean nothing
      m.renderOrder = order;
      scene.add(m);
      return m;
    };

    // --- Materials that follow the road
    const bendMat = (vertex, fragment, extra) => new THREE.ShaderMaterial({
      uniforms: { ...U, ...(extra && extra.uniforms) },
      vertexShader: BEND + vertex, fragmentShader: fragment,
      ...(extra && extra.opts),
    });
    // Vertex colours; `row` is the z of the object the vertex belongs to, so objects never tear.
    const sceneryMat = (len, front) => bendMat(`
      attribute vec3 tint; attribute float row; varying mediump vec3 vC;
      void main(){ float z = loopZ(row, ${len.toFixed(1)}, ${front.toFixed(1)}); vec3 w = bend(vec3(position.xy, z + position.z - row));
      vC = mix(tint, uFog, haze(z)); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
      'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }');
    const TEX_FRAG = 'uniform sampler2D map; uniform vec3 uFog; varying vec2 vUv; varying mediump float vH; void main(){ vec4 t = texture2D(map, vUv); if (t.a < 0.5) discard; gl_FragColor = vec4(mix(t.rgb, uFog, vH), 1.0); }';

    // --- One picture for every sign: gate banner, logo cards, letter cards, barrier stripes
    const AW = 1024, AH = 512;
    const atlas = S.canvasTexture(THREE, AW, AH, (ctx, art) => {
      ctx.fillStyle = S.BRAND.navy;
      ctx.fillRect(0, 0, AW, 96);
      S.drawFanStrip(ctx, 0, 0, AW, 9, 2);
      S.drawFanStrip(ctx, 0, 87, AW, 9, 2);
      if (art.logo) for (const x of [130, 632]) ctx.drawImage(art.logo, x, 18, 262, 60);
      const card = (i, color, o) => { ctx.save(); ctx.translate(4 + i * 112, 104); S.drawCard(ctx, 104, 160, color, o); ctx.restore(); };
      S.FAN.forEach((c, i) => card(i, c, { moon: c === S.BRAND.yellow }));
      ['H', 'O', 'U', 'R', 'S'].forEach((ch, i) => card(4 + i, S.FAN[i % 4], { letter: ch }));
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 276, 256, 104);
      ctx.clip();
      ctx.fillStyle = '#20103f';
      ctx.fillRect(0, 276, 256, 104);
      ctx.fillStyle = '#ff5f78';
      for (let x = -104; x < 256; x += 64) { ctx.beginPath(); ctx.moveTo(x, 380); ctx.lineTo(x + 32, 380); ctx.lineTo(x + 136, 276); ctx.lineTo(x + 104, 276); ctx.fill(); }
      ctx.restore();
      ctx.fillStyle = '#ffd42a';
      ctx.fillRect(264, 276, 56, 104);
      ctx.fillStyle = '#8e2a5c';
      ctx.fillRect(328, 276, 56, 104);
      paintObstacles(ctx);
      paintFinish(ctx);
    });
    atlas.colorSpace = THREE.NoColorSpace; // shown as painted, no conversion per pixel
    atlas.anisotropy = aniso;
    owned.push(atlas);
    const rect = (x, y, w, h) => [x / AW, 1 - (y + h) / AH, (x + w) / AW, 1 - y / AH];
    /** The rest of the bottom row: truck, wall, barrel, trampoline. */
    function paintObstacles(ctx) {
      const at = (x, w, color) => { ctx.fillStyle = color; ctx.fillRect(x, 276, w, 104); };
      // Side of a truck: Smallhours blue with a yellow stripe
      at(392, 168, '#2f6fd6');
      ctx.fillStyle = '#facc15'; ctx.fillRect(392, 330, 168, 16);
      ctx.fillStyle = '#1d3f8f'; ctx.fillRect(392, 362, 168, 18);
      for (let x = 392; x < 560; x += 28) ctx.fillRect(x, 276, 3, 86);
      // Back of a truck: doors and lights
      at(568, 104, '#3f86ee');
      ctx.fillStyle = '#1d3f8f'; ctx.fillRect(568, 362, 104, 18); ctx.fillRect(618, 284, 4, 74);
      ctx.fillStyle = '#ff4d6a'; ctx.fillRect(574, 344, 18, 12); ctx.fillRect(648, 344, 18, 12);
      ctx.fillStyle = '#facc15'; ctx.fillRect(568, 276, 104, 8);
      // Roof: light, with arrows that say "run here"
      at(680, 72, '#9fd2ff');
      ctx.fillStyle = '#facc15'; ctx.fillRect(680, 276, 6, 104); ctx.fillRect(746, 276, 6, 104);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 9;
      for (const y of [318, 362]) { ctx.beginPath(); ctx.moveTo(698, y); ctx.lineTo(716, y - 20); ctx.lineTo(734, y); ctx.stroke(); }
      // Wall: bricks and a no-entry sign, in a colour the night road does not have
      at(760, 104, '#c2377f');
      ctx.fillStyle = '#8a1f5c';
      for (let i = 0; i < 6; i++) { ctx.fillRect(760, 276 + i * 18, 104, 3); for (let x = i % 2 ? 772 : 786; x < 864; x += 34) ctx.fillRect(x, 276 + i * 18, 3, 18); }
      ctx.fillStyle = '#ff4d6a'; ctx.beginPath(); ctx.arc(812, 326, 32, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.fillRect(790, 319, 44, 14);
      // Barrel
      at(872, 64, '#ff8a3c');
      ctx.fillStyle = '#ffd9a8'; ctx.fillRect(872, 292, 64, 12); ctx.fillRect(872, 352, 64, 12);
      ctx.fillStyle = '#b3471a'; for (let x = 872; x < 936; x += 16) ctx.fillRect(x, 276, 3, 104);
      // Trampoline
      at(944, 76, '#20103f');
      ctx.fillStyle = '#4ade80'; ctx.beginPath(); ctx.arc(982, 328, 36, 0, 7); ctx.fill();
      ctx.fillStyle = '#0f3d2a'; ctx.beginPath(); ctx.arc(982, 328, 27, 0, 7); ctx.fill();
      ctx.strokeStyle = '#eafff2'; ctx.lineWidth = 8;
      for (const y of [334, 350]) { ctx.beginPath(); ctx.moveTo(968, y); ctx.lineTo(982, y - 16); ctx.lineTo(996, y); ctx.stroke(); }
    }
    /** The fourth row: the finish banner, its poles and the line on the road, and the trampoline's posts. */
    function paintFinish(ctx) {
      const Y = 392, H = 112;
      ctx.fillStyle = S.BRAND.navy;
      ctx.fillRect(0, Y, 512, H);
      ctx.fillStyle = S.BRAND.yellow;
      for (let i = 0; i < 16; i++) for (const row of [0, 1]) if ((i + row) % 2 === 0) { ctx.fillRect(i * 32, Y + row * 14, 32, 14); ctx.fillRect(i * 32, Y + H - 28 + (1 - row) * 14, 32, 14); }
      ctx.font = '700 58px Fredoka, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // Between the two rows of checks. A letter with a ring or dots over it (Å) is taller: then all are smaller.
      const finish = tr('F I N I S H'), size = ctx.measureText(finish), tall = size.actualBoundingBoxAscent + size.actualBoundingBoxDescent;
      let y = Y + H / 2 + 2;
      if (tall > 50) {
        ctx.font = `700 ${Math.floor(58 * 50 / tall)}px Fredoka, system-ui, sans-serif`;
        const m = ctx.measureText(finish);
        y = Y + H / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
      }
      ctx.fillText(finish, 256, y);
      // Trampoline post: a green panel with arrows up
      ctx.fillStyle = '#0f3d2a'; ctx.fillRect(520, Y, 64, H);
      ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 10; ctx.lineJoin = 'miter';
      for (const y of [Y + 44, Y + 74, Y + 104]) { ctx.beginPath(); ctx.moveTo(530, y); ctx.lineTo(552, y - 26); ctx.lineTo(574, y); ctx.stroke(); }
      ctx.fillStyle = '#4ade80'; ctx.fillRect(592, Y, 56, H);
      // Pole of the finish gate: yellow and navy bands
      for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? S.BRAND.navy : S.BRAND.yellow; ctx.fillRect(656, Y + i * 14, 64, 14); }
      // The line on the road: checks
      for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) { ctx.fillStyle = (i + j) % 2 ? S.BRAND.navy : S.BRAND.white; ctx.fillRect(728 + i * 32, Y + j * 28, 32, 28); }
    }
    const R = { finish: rect(2, 394, 508, 108), chev: rect(522, 394, 60, 108), green: rect(604, 420, 20, 40), pole: rect(658, 394, 60, 108), checks: rect(730, 394, 284, 108), side: rect(394, 278, 164, 100), back: rect(570, 278, 100, 100), roof: rect(682, 278, 68, 100), wall: rect(762, 278, 100, 100), barrel: rect(874, 278, 60, 100), hop: rect(946, 292, 72, 72), arch: rect(0, 0, 1024, 96), stripes: rect(2, 278, 252, 100), yellow: rect(280, 300, 20, 40), rose: rect(340, 300, 20, 40), card: i => rect(4 + i * 112, 104, 104, 160) };

    // Textured quads, merged. at() places one: centre, size, turn around y (or flat on top).
    function quads() {
      const P = [], T = [], Z = [], I = [];
      const v = new THREE.Vector3();
      return {
        at(uv, w, h, x, y, z, turn, row, flatTop) {
          const n = P.length / 3;
          for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
            v.set((a - 0.5) * w, flatTop ? 0 : (b - 0.5) * h, flatTop ? (0.5 - b) * h : 0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, turn || 0);
            P.push(v.x + x, v.y + y, v.z + z);
            T.push(a ? uv[2] : uv[0], b ? uv[3] : uv[1]);
            Z.push(row || 0);
          }
          I.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
        },
        /** Any four corners: near left, near right, far left, far right. */
        face(uv, corners) {
          const n = P.length / 3;
          corners.forEach((p, i) => { P.push(...p); T.push(i % 2 ? uv[2] : uv[0], i > 1 ? uv[3] : uv[1]); Z.push(0); });
          I.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
        },
        geometry() {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
          g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2));
          g.setAttribute('row', new THREE.Float32BufferAttribute(Z, 1));
          g.setIndex(I);
          return g;
        },
      };
    }

    // --- Ground: dark plain, the road, both fogged into the haze per vertex
    function ground(x, z0, z1, nx, nz, y, color, order, shine) {
      const g = new THREE.PlaneGeometry(x * 2, z0 - z1, nx, nz).rotateX(-Math.PI / 2).translate(0, y, (z0 + z1) / 2);
      const at = g.attributes.position, tint = new Float32Array(at.count * 3), base = srgb(color), glow = srgb('#7a3fd0'), c = new THREE.Color();
      for (let i = 0; i < at.count; i++) {
        const d = Math.max(0, -at.getZ(i)), near = Math.abs(at.getX(i)) / x;
        // The road shines towards the horizon, as if it had just rained.
        c.copy(base).lerp(glow, shine * Math.min(1, d / 90) * (1 - near * near * 0.6));
        c.lerp(fog, THREE.MathUtils.smoothstep(d, 26, 118)).toArray(tint, i * 3);
      }
      g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
      add(g, groundMat, order);
    }
    const groundMat = bendMat(
      'attribute vec3 tint; varying mediump vec3 vC; void main(){ vC = tint; gl_Position = projectionMatrix * viewMatrix * vec4(bend(position), 1.0); }',
      'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }');
    const HALF = laneW * 2.5;
    ground(HALF + 0.35, 14, -170, 6, 46, 0, '#141a4a', 4, 0.55);
    ground(120, 14, -170, 12, 46, -0.06, '#0d1238', 4.05, 0.2);

    // --- Neon lines on the ground. Long ones stand still, cross lines scroll. They fade with distance.
    const lineP = [], lineC = [], lineF = [], lineI = [];
    const lineColor = new THREE.Color();
    function groundLine(x0, x1, z0, z1, hex, alpha, moves) {
      const n = lineP.length / 3, steps = moves ? 1 : 34;
      lineColor.copy(srgb(hex));
      for (let i = 0; i <= steps; i++) {
        const z = z0 + (z1 - z0) * (i / steps);
        for (const x of [x0, x1]) { lineP.push(x, 0.02, z); lineC.push(lineColor.r, lineColor.g, lineColor.b, alpha); lineF.push(moves ? (z0 + z1) / 2 : 999); }
        if (i) { const k = n + i * 2; lineI.push(k - 2, k - 1, k, k, k - 1, k + 1); }
      }
    }
    for (let i = -2.5; i <= 2.5; i += 1) {
      const edge = Math.abs(i) === 2.5, x = i * laneW, w = edge ? 0.11 : 0.035;
      groundLine(x - w, x + w, 12, -125, edge ? '#ff6f9f' : '#57c7ff', edge ? 1 : 0.6, false);
      if (edge) groundLine(x - 0.5, x + 0.5, 12, -125, '#ff4f9a', 0.16, false);
    }
    for (let x = HALF + 5; x < 70; x += 6) for (const s of [-1, 1]) groundLine(s * x - 0.05, s * x + 0.05, 12, -125, '#8d6bff', 0.55, false);
    for (let z = 0; z > -LOOP; z -= 6) for (const s of [-1, 1]) groundLine(s > 0 ? HALF + 0.6 : -90, s > 0 ? 90 : -HALF - 0.6, z - 0.06, z + 0.06, '#8d6bff', 0.6, true);
    for (let z = 0; z > -LOOP; z -= 6) groundLine(-HALF, HALF, z - 0.05, z + 0.05, '#57c7ff', 0.2, true);
    const lineG = new THREE.BufferGeometry();
    lineG.setAttribute('position', new THREE.Float32BufferAttribute(lineP, 3));
    lineG.setAttribute('tint', new THREE.Float32BufferAttribute(lineC, 4));
    lineG.setAttribute('row', new THREE.Float32BufferAttribute(lineF, 1));
    lineG.setIndex(lineI);
    add(lineG, bendMat(`
      attribute vec4 tint; attribute float row; varying mediump vec4 vC;
      void main(){ float z = position.z; if (row < 900.0) z += loopZ(row, ${LOOP.toFixed(1)}, 10.0) - row;
      float d = max(0.0, -z); vC = vec4(tint.rgb, tint.a * (1.0 - smoothstep(35.0, 112.0, d)));
      gl_Position = projectionMatrix * viewMatrix * vec4(bend(vec3(position.x, position.y + d * 0.0025, z)), 1.0); }`,
      'varying mediump vec4 vC; void main(){ gl_FragColor = vC; }',
      { opts: { transparent: true, depthWrite: false, side: THREE.DoubleSide } }), 4.2);

    // --- Trackside: lamp posts with logo cards, and a Smallhours gate every fifth row
    const solids = new THREE.Group(), signs = quads();
    const lam = c => new THREE.MeshLambertMaterial({ color: c }), lamp = c => new THREE.MeshBasicMaterial({ color: c });
    const mPost = lam('#5468b8'), mBase = lam('#26336f'), mSky = lamp('#38bdf8'), mRose = lamp('#fb7185');
    const box = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); solids.add(b); };
    for (let i = 0; i < LOOP / ROW; i++) {
      const z = -i * ROW;
      for (const s of [-1, 1]) {
        if (i % 5 === 0) {
          const x = s * laneW * 3.1;
          box(0.8, 0.5, 0.8, mBase, x, 0.25, z);
          box(0.34, 10.4, 0.34, mPost, x, 5.2, z);
          box(0.12, 10.0, 0.12, s < 0 ? mSky : mRose, x - s * 0.22, 5.2, z + 0.16);
          continue;
        }
        const x = s * laneW * 3.35;
        box(0.16, 2.3, 0.16, mPost, x, 1.15, z);
        box(0.5, 0.22, 0.5, mBase, x, 0.11, z);
        const k = (i + (s > 0 ? 2 : 0)) % 4;
        signs.at(R.card(k), 1.7, 2.6, x, 3.5, z, -s * 0.35, z);
      }
      // High enough to pass over the camera, also when it rides on a truck roof (about 8 m up).
      if (i % 5 === 0) signs.at(R.arch, laneW * 6.5, 1.35, 0, GATE_BANNER_Y, z + 0.2, 0, z);
    }
    // Everything that stands by the road, with the light worked out once
    const solidG = SH.toon.merge(THREE, solids, groundMat).children[0].geometry;
    SH.toon.lightOnce(THREE, solidG);
    const rowOf = new Float32Array(solidG.attributes.position.count);
    for (let i = 0; i < rowOf.length; i++) rowOf[i] = Math.round(solidG.attributes.position.getZ(i) / ROW) * ROW;
    solidG.setAttribute('row', new THREE.BufferAttribute(rowOf, 1));
    add(solidG, sceneryMat(LOOP, 11), 1);
    add(signs.geometry(), bendMat(`
      attribute float row; varying vec2 vUv; varying mediump float vH;
      void main(){ vUv = uv; float z = loopZ(row, ${LOOP.toFixed(1)}, 11.0); vH = haze(z);
      vec3 p = vec3(position.xy, z + position.z - row);
      // A gate's banner folds away before it gets between the camera and the standings.
      if (p.y > 8.5) p.y = mix(p.y, ${GATE_BANNER_Y.toFixed(2)}, smoothstep(-30.0, -16.0, z));
      gl_Position = projectionMatrix * viewMatrix * vec4(bend(p), 1.0); }`,
      TEX_FRAG, { uniforms: { map: { value: atlas } }, opts: { side: THREE.DoubleSide } }), 0.5);

    // --- The city on both sides
    const facade = S.canvasTexture(THREE, 256, 512, ctx => {
      const pick = S.seeded(31);
      ctx.fillStyle = '#141b4e';
      ctx.fillRect(0, 0, 256, 512);
      for (let y = 10; y < 500; y += 32) for (let x = 10; x < 250; x += 30) {
        const r = pick();
        ctx.fillStyle = r < 0.5 ? '#1d2763' : r < 0.68 ? '#ffc861' : r < 0.8 ? '#63c8ff' : r < 0.9 ? '#a884ff' : '#ff7fa0';
        ctx.fillRect(x, y, 18, 20);
      }
    });
    facade.wrapS = facade.wrapT = THREE.RepeatWrapping;
    facade.colorSpace = THREE.NoColorSpace;
    facade.anisotropy = aniso;
    owned.push(facade);
    const bP = [], bT = [], bS = [], bZ = [], bI = [];
    function wall(a, b, h, z, shade, u) {
      const n = bP.length / 3;
      for (const [p, y] of [[a, 0], [b, 0], [a, h], [b, h]]) {
        bP.push(p[0], y - 1.5, p[1]);
        bT.push(p === a ? 0 : u, (y + 0.01) / 16 + (z % 7) * 0.0625);
        bS.push(shade * (y ? 1 : 0.55));
        bZ.push(z);
      }
      bI.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
    }
    for (const s of [-1, 1]) {
      for (let z = 0; z > -BLOCK_LOOP + 2;) {
        const len = 9 + rand() * 5, h = 6 + rand() * 7.5, x = s * (17 + rand() * 5), out = x + s * 12, mid = z - len / 2;
        wall([x, z], [x, z - len + 1.6], h, mid, 1, len / 8);          // the side along the road
        wall([x, z], [out, z], h, mid, 0.62, 1.5);                      // the front that comes at you
        z -= len;
      }
    }
    const blocks = new THREE.BufferGeometry();
    blocks.setAttribute('position', new THREE.Float32BufferAttribute(bP, 3));
    blocks.setAttribute('uv', new THREE.Float32BufferAttribute(bT, 2));
    blocks.setAttribute('shade', new THREE.Float32BufferAttribute(bS, 1));
    blocks.setAttribute('row', new THREE.Float32BufferAttribute(bZ, 1));
    blocks.setIndex(bI);
    add(blocks, bendMat(`
      attribute float shade, row; varying vec2 vUv; varying mediump vec2 vS;
      void main(){ vUv = uv; float z = loopZ(row, ${BLOCK_LOOP.toFixed(1)}, 14.0); vS = vec2(shade, haze(z) * 0.92);
      gl_Position = projectionMatrix * viewMatrix * vec4(bend(vec3(position.xy, z + position.z - row)), 1.0); }`,
      'uniform sampler2D map; uniform vec3 uFog; varying vec2 vUv; varying mediump vec2 vS; void main(){ gl_FragColor = vec4(mix(texture2D(map, vUv).rgb * vS.x, uFog, vS.y), 1.0); }',
      { uniforms: { map: { value: facade } }, opts: { side: THREE.DoubleSide } }), 2);

    // --- Sky, crescent moon with scanlines, far skyline
    SH.toon.nightSky(THREE, scene, {
      time, px, turn: -Math.PI / 2,
      low: [fogLinear.r, fogLinear.g, fogLinear.b], high: [0.006, 0.014, 0.07], warm: [0.42, 0.09, 0.22],
    });
    const backdrop = (tex, w, h, x, y, z, order) => {
      const m = add(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }), order);
      m.position.set(x, y, z);
      return m;
    };
    backdrop(S.canvasTexture(THREE, 512, 512, ctx => {
      const grad = ctx.createLinearGradient(0, 30, 0, 482);
      grad.addColorStop(0, '#fff08a'); grad.addColorStop(0.5, '#facc15'); grad.addColorStop(1, '#fb7185');
      S.drawMoon(ctx, 256, 256, 228, '#fff');
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);
      ctx.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 6; i++) ctx.fillRect(0, 300 + i * 30, 512, 5 + i * 2.6);
      ctx.globalCompositeOperation = 'source-over';
    }), 27, 27, -62, 36, -88, 4.7);

    // --- Text in the world. One atlas for every sign, count and pop: a change moves a few vertices.
    const GLYPHS = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?/+-.,:\u00d7'\u00c5\u00c4\u00d6", COLS = 12, CELL_W = 80, CELL_H = 104;
    const GLYPH_ROWS = Math.ceil(GLYPHS.length / COLS), adv = [];
    const glyphTex = S.canvasTexture(THREE, COLS * CELL_W, GLYPH_ROWS * CELL_H, ctx => {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      for (let i = 0; i < GLYPHS.length; i++) {
        // Å, Ä and Ö (the last three) are taller: a little smaller on the same line, they fit in their cells.
        const tall = i >= GLYPHS.length - 3;
        ctx.font = `700 ${tall ? 72 : 78}px Fredoka, system-ui, sans-serif`;
        const x = (i % COLS + 0.5) * CELL_W, y = (Math.floor(i / COLS) + 0.54) * CELL_H + (tall ? 2.2 : 0);
        // Red is the letter, alpha is letter plus outline.
        ctx.strokeStyle = '#000'; ctx.lineWidth = 13; ctx.strokeText(GLYPHS[i], x, y);
        ctx.fillStyle = '#f00'; ctx.fillText(GLYPHS[i], x, y);
        adv[i] = GLYPHS[i] === ' ' ? 26 : Math.min(CELL_W, ctx.measureText(GLYPHS[i]).width + 5);
      }
    });
    glyphTex.colorSpace = THREE.NoColorSpace;
    owned.push(glyphTex);
    const GLYPH_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const GLYPH_FRAG = 'uniform sampler2D map; uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv; void main(){ vec4 t = texture2D(map, vUv);'
      + ' gl_FragColor = vec4(mix(vec3(0.004, 0.008, 0.03), uColor, t.r), t.a * uAlpha);\n#include <colorspace_fragment>\n}';
    /** Up to `max` letters, one unit high, centred on the mesh, facing +z. Letters the atlas lacks are left out. */
    function glyphText(max) {
      const pos = new THREE.BufferAttribute(new Float32Array(max * 12), 3).setUsage(THREE.DynamicDrawUsage);
      const uv = new THREE.BufferAttribute(new Float32Array(max * 8), 2).setUsage(THREE.DynamicDrawUsage);
      const idx = new Uint16Array(max * 6);
      for (let q = 0; q < max; q++) idx.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 2, q * 4 + 1, q * 4 + 3], q * 6);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', pos);
      geo.setAttribute('uv', uv);
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.setDrawRange(0, 0);
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { map: { value: glyphTex }, uColor: { value: new THREE.Color('#ffffff') }, uAlpha: { value: 1 } },
        vertexShader: GLYPH_VERT, fragmentShader: GLYPH_FRAG,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      let shown = null, tint = null;
      return {
        mesh, width: 0,
        /** The same text and colour again costs nothing. */
        set(text, color) {
          if (text === shown && color === tint) return;
          if (color !== tint) { tint = color; if (color) mat.uniforms.uColor.value.set(color); }
          if (text === shown) return;
          shown = text;
          const str = String(text).toUpperCase();
          let n = 0, total = 0;
          for (let i = 0; i < str.length; i++) { const g = GLYPHS.indexOf(str[i]); if (g >= 0 && n < max) { n += 1; total += adv[g]; } }
          let x = -total / 2, k = 0;
          for (let i = 0; i < str.length && k < n; i++) {
            const g = GLYPHS.indexOf(str[i]);
            if (g < 0) continue;
            const a = adv[g], c = g % COLS, r = Math.floor(g / COLS);
            const x0 = (x + a / 2 - CELL_W / 2) / CELL_H, x1 = x0 + CELL_W / CELL_H;
            const u0 = c / COLS, u1 = (c + 1) / COLS, v1 = 1 - r / GLYPH_ROWS, v0 = 1 - (r + 1) / GLYPH_ROWS;
            pos.setXYZ(k * 4, x0, -0.5, k * 0.001); pos.setXYZ(k * 4 + 1, x1, -0.5, k * 0.001);
            pos.setXYZ(k * 4 + 2, x0, 0.5, k * 0.001); pos.setXYZ(k * 4 + 3, x1, 0.5, k * 0.001);
            uv.setXY(k * 4, u0, v0); uv.setXY(k * 4 + 1, u1, v0); uv.setXY(k * 4 + 2, u0, v1); uv.setXY(k * 4 + 3, u1, v1);
            x += a;
            k += 1;
          }
          this.width = total / CELL_H;
          geo.setDrawRange(0, n * 6);
          pos.needsUpdate = true;
          uv.needsUpdate = true;
        },
        alpha(v) { mat.uniforms.uAlpha.value = v; mesh.visible = v > 0.01; },
      };
    }

    // --- The sign over the horizon: who is racing (painted at the start and when somebody leaves),
    // and their scores and places (glyphs, cheap), with the way to the line as a bar under it.
    const SIGN_Z = -72, SIGN_Y = 25.2, SIGN_H = 9.6, COL_W = 17.5;
    const sign = { n: 0, tex: null, mesh: null, faces: {}, players: [], scores: [], places: [], shown: [], placed: [], out: -1, fill: null, parts: [] };
    function fitText(ctx, text, width) {
      let t = String(text);
      if (ctx.measureText(t).width <= width) return t;
      while (t.length > 1 && ctx.measureText(t + '…').width > width) t = t.slice(0, -1);
      return t + '…';
    }
    function paintSign() {
      const ctx = sign.tex.image.getContext('2d'), W = sign.tex.image.width, H = sign.tex.image.height, cw = W / sign.n;
      ctx.fillStyle = '#0a1233';
      ctx.fillRect(0, 0, W, H);
      sign.players.forEach((p, i) => {
        const x = i * cw;
        ctx.globalAlpha = p.out ? 0.32 : 1;
        ctx.fillStyle = '#141f55';
        ctx.fillRect(x + 7, 8, cw - 14, H - 16);
        ctx.fillStyle = p.color;
        ctx.fillRect(x + 7, 8, cw - 14, 10);
        if (sign.faces[p.id]) ctx.drawImage(sign.faces[p.id], x + 20, 32, 84, 84);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 54px Fredoka, system-ui, sans-serif';
        ctx.fillText(fitText(ctx, p.name, cw - 172), x + 118, 76);
        ctx.globalAlpha = 1;
      });
      sign.tex.needsUpdate = true;
    }
    /** players: [{ id, name, face, color, out }]. Only who is out may change after the first call. */
    function setPlayers(players) {
      let out = 0;
      for (let i = 0; i < players.length; i++) if (players[i].out) out |= 1 << i;
      if (sign.mesh && out === sign.out) return;
      sign.out = out;
      if (sign.mesh) {
        for (let i = 0; i < sign.players.length; i++) sign.players[i].out = !!(players[i] && players[i].out);
        paintSign();
        return;
      }
      sign.players = players.map(p => ({ id: p.id, name: p.name, face: p.face, color: p.color, out: !!p.out }));
      sign.n = players.length || 1;
      const w = sign.n * COL_W, back = add(new THREE.PlaneGeometry(w + 1.1, SIGN_H + 1.1), new THREE.MeshBasicMaterial({ color: '#facc15', fog: false }), 5);
      back.position.set(0, SIGN_Y, SIGN_Z - 0.4);
      sign.tex = S.canvasTexture(THREE, sign.n * 400, 220, () => { if (sign.tex) paintSign(); });
      owned.push(sign.tex);
      sign.mesh = add(new THREE.PlaneGeometry(w, SIGN_H), new THREE.MeshBasicMaterial({ map: sign.tex, fog: false }), 5.1);
      sign.mesh.position.set(0, SIGN_Y, SIGN_Z);
      sign.parts.push(back, sign.mesh);
      for (const s of [-1, 1]) {
        const leg = add(new THREE.PlaneGeometry(0.9, 34), new THREE.MeshBasicMaterial({ color: '#2a2468', fog: false }), 4.95);
        leg.position.set(s * w * 0.36, SIGN_Y - SIGN_H / 2 - 17, SIGN_Z - 0.6);
        sign.parts.push(leg);
      }
      // How far it is to the line
      const barY = SIGN_Y - SIGN_H / 2 - 1.05;
      const track = add(new THREE.PlaneGeometry(w, 0.34), new THREE.MeshBasicMaterial({ color: '#2a2468', fog: false }), 5.1);
      track.position.set(0, barY, SIGN_Z);
      sign.fill = add(new THREE.PlaneGeometry(w, 0.34).translate(w / 2, 0, 0), new THREE.MeshBasicMaterial({ color: '#facc15', fog: false }), 5.2);
      sign.fill.position.set(-w / 2, barY, SIGN_Z + 0.1);
      sign.fill.scale.x = 0.0001;
      sign.parts.push(track, sign.fill);
      sign.players.forEach((p, i) => {
        const cx = (i - (sign.n - 1) / 2) * COL_W;
        const t = glyphText(7);
        t.mesh.renderOrder = 7;
        t.mesh.position.set(cx, SIGN_Y - 2.05, SIGN_Z + 0.2);
        t.mesh.scale.setScalar(4.9);
        scene.add(t.mesh);
        sign.scores.push(t);
        const place = glyphText(2);
        place.mesh.renderOrder = 7;
        place.mesh.position.set(cx + COL_W / 2 - 1.7, SIGN_Y + 2.75, SIGN_Z + 0.2);
        place.mesh.scale.setScalar(2.9);
        scene.add(place.mesh);
        sign.places.push(place);
        sign.parts.push(t.mesh, place.mesh);
        if (p.face) S.image(p.face).then(img => { sign.faces[p.id] = img; if (sign.tex) paintSign(); });
      });
      paintSign();
    }
    const speedo = glyphText(26);
    speedo.mesh.position.set(0, SIGN_Y - SIGN_H / 2 - 2.9, SIGN_Z + 0.2);
    speedo.mesh.scale.setScalar(2.5);
    speedo.mesh.renderOrder = 7;
    scene.add(speedo.mesh);
    let speedKmh = -1, speedLeft = -1;

    // --- Calls in lights above the road. A call about a runner starts with that runner's name
    // plate: painted once before the race, so any name can be shown, also one the glyphs lack.
    const calls = new THREE.Group();
    const lights = glyphText(30);
    lights.mesh.renderOrder = 8;
    lights.mesh.material.depthTest = false;
    lights.mesh.visible = false;
    calls.add(lights.mesh);
    scene.add(calls);
    const PLATE_W = 512, PLATE_H = 96, PLATE_GAP = 0.3;
    const plates = {};
    let plate = null, callLeft = 0, callAge = 0, callSize = 1;
    function addName(id, name) {
      const p = { mesh: null, w: 1 };
      const tex = S.canvasTexture(THREE, PLATE_W, PLATE_H, ctx => {
        ctx.font = '700 72px Fredoka, system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        const t = fitText(ctx, name, PLATE_W - 24);
        ctx.strokeStyle = '#010208'; ctx.lineWidth = 12; ctx.strokeText(t, 10, PLATE_H * 0.54);
        ctx.fillStyle = '#ffffff'; ctx.fillText(t, 10, PLATE_H * 0.54);
        p.w = Math.min(PLATE_W, ctx.measureText(t).width + 20) / PLATE_H;
      });
      owned.push(tex);
      const g = new THREE.PlaneGeometry(PLATE_W / PLATE_H, 1).translate(PLATE_W / PLATE_H / 2, 0, 0);
      p.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
      p.mesh.frustumCulled = false;
      p.mesh.renderOrder = 8;
      p.mesh.visible = false;
      calls.add(p.mesh);
      plates[id] = p;
    }
    /** `hold`: seconds it stays, instead of a moment. `big`: the countdown, right over the runners.
     *  `who`: the id of a runner whose name plate goes in front of the text. */
    function call(text, color, hold, big, who) {
      lights.set(text, color || '#facc15');
      if (plate) plate.mesh.visible = false;
      plate = (who != null && plates[who]) || null;
      let total = lights.width, shift = 0;
      if (plate) {
        total += plate.w + PLATE_GAP;
        shift = (plate.w + PLATE_GAP) / 2;
        plate.mesh.position.x = -total / 2;
        plate.mesh.visible = true;
      }
      lights.mesh.position.x = shift;
      calls.position.set(0, big ? 5 : hold ? 5.6 : 7.2, big ? -6 : -22);
      callSize = Math.min(big ? 4.6 : 2.1, 25 / Math.max(1, total));
      callLeft = hold || 1.7;
      callAge = 0;
    }
    /** The winner's name, low in front of the three who stand there. */
    function champion(who, x, y, z) {
      call(tr('wins!'), '#facc15', 60, false, who);
      callSize = Math.min(0.62, 6.2 / Math.max(1, lights.width + (plate ? plate.w + PLATE_GAP : 0)));
      calls.position.set(x, y, z);
    }

    // --- Points that rise from where they were won
    const POP_S = 0.6, pops = [];
    for (let i = 0; i < 6; i++) {
      const t = glyphText(5);
      t.mesh.renderOrder = 8.5;
      t.mesh.material.depthTest = false;
      t.mesh.scale.setScalar(0.9);
      t.alpha(0);
      t.life = 0;
      t.from = 0;
      scene.add(t.mesh);
      pops.push(t);
    }
    let popNext = 0;
    function pop(x, y, z, text, color) {
      const t = pops[popNext];
      popNext = (popNext + 1) % pops.length;
      t.set(text, color || '#facc15');
      t.mesh.position.set(x, y, z);
      t.from = y;
      t.life = POP_S;
      t.alpha(1);
    }

    // --- The results, on a board in front of the camera: painted once, when the race is over.
    const board = { canvas: document.createElement('canvas'), tex: null, mesh: null, age: -1, on: false };
    board.canvas.width = 1024;
    board.canvas.height = 512;
    board.tex = new THREE.CanvasTexture(board.canvas);
    board.tex.colorSpace = THREE.SRGBColorSpace;
    owned.push(board.tex);
    board.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 1.45), new THREE.MeshBasicMaterial({ map: board.tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
    board.mesh.frustumCulled = false;
    board.mesh.renderOrder = 9;
    board.mesh.visible = false;
    board.mesh.position.set(0, 0.96, -4);
    (camera || scene).add(board.mesh);
    /**
     * rows, best first: [{ id, name, color, score, gems, words, kos, best, bot, win, out }]. note: a line under them.
     * Text is painted with fillText, so any name works.
     */
    function showBoard(rows, note) {
      const ctx = board.canvas.getContext('2d'), W = 1024, H = 512, n = Math.min(rows.length, 5);
      const font = px => { ctx.font = `700 ${px}px Fredoka, system-ui, sans-serif`; };
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = 1;
      S.roundRect(ctx, 5, 5, W - 10, H - 10, 30);
      ctx.fillStyle = 'rgba(10, 18, 51, 0.97)';
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = S.BRAND.yellow;
      ctx.stroke();
      ctx.textBaseline = 'middle';
      font(22);
      ctx.fillStyle = '#9fdcff';
      ctx.textAlign = 'left'; ctx.fillText(tr('RESULTS'), 34, 40);
      ctx.textAlign = 'right'; ctx.fillText(tr('POINTS'), 600, 40); ctx.fillText(tr('GEMS'), 700, 40); ctx.fillText(tr('COMBO'), 990, 40);
      ctx.textAlign = 'center'; ctx.fillText('HOURS', 780, 40); ctx.fillText(tr('DOWN'), 872, 40);
      const top = 64, rowH = Math.min(84, (H - top - (note ? 58 : 20)) / Math.max(1, n));
      for (let i = 0; i < n; i++) {
        const r = rows[i], y = top + i * rowH, mid = y + rowH / 2;
        ctx.globalAlpha = 1;
        if (r.win) { S.roundRect(ctx, 18, y + 3, W - 36, rowH - 6, 16); ctx.fillStyle = '#27358c'; ctx.fill(); }
        // People stand out; AI runners and those who left are a little paler.
        ctx.globalAlpha = r.out ? 0.45 : r.bot ? 0.72 : 1;
        ctx.fillStyle = r.color || '#ffffff';
        ctx.fillRect(74, y + 12, 6, rowH - 24);
        font(42);
        ctx.textAlign = 'center';
        ctx.fillStyle = r.win ? S.BRAND.yellow : '#ffffff';
        ctx.fillText(String(i + 1), 44, mid + 2);
        if (sign.faces[r.id]) ctx.drawImage(sign.faces[r.id], 92, mid - 31, 62, 62);
        font(38);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(fitText(ctx, r.name, 290), 168, mid + 2);
        ctx.textAlign = 'right';
        font(42);
        ctx.fillStyle = S.BRAND.yellow;
        ctx.fillText(String(r.score), 600, mid + 2);
        font(34);
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText(String(r.gems), 700, mid + 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(`×${(1 + r.best * 0.1).toFixed(1)}`, 990, mid + 2);
        ctx.textAlign = 'center';
        ctx.fillStyle = r.words ? S.BRAND.yellow : '#7f8cc9';
        ctx.fillText(r.words ? `×${r.words}` : '–', 780, mid + 2);
        ctx.fillStyle = r.kos ? S.BRAND.rose : '#7f8cc9';
        ctx.fillText(String(r.kos), 872, mid + 2);
      }
      ctx.globalAlpha = 1;
      if (note) {
        font(30);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#9fdcff';
        ctx.fillText(note, W / 2, H - 38);
      }
      board.tex.needsUpdate = true;
      // The board takes the sign's place: two sets of numbers on top of each other cannot be read.
      for (let i = 0; i < sign.parts.length; i++) sign.parts[i].visible = false;
      speedo.mesh.visible = false;
      board.on = true;
      board.age = 0;
      board.mesh.material.opacity = 0;
      board.mesh.visible = true;
    }

    // --- Air rushing past at speed
    const airP = [], airI = [], airZ = [];
    for (let i = 0; i < 44; i++) {
      const s = i % 2 ? 1 : -1, x = s * (7.5 + rand() * 9), y = 0.6 + rand() * 7.5, z = -rand() * 100, n = airP.length / 3;
      for (const [dy, dz] of [[-0.025, 0], [0.025, 0], [-0.025, -6], [0.025, -6]]) { airP.push(x, y + dy, z + dz); airZ.push(z); }
      airI.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
    }
    const airG = new THREE.BufferGeometry();
    airG.setAttribute('position', new THREE.Float32BufferAttribute(airP, 3));
    airG.setAttribute('row', new THREE.Float32BufferAttribute(airZ, 1));
    airG.setIndex(airI);
    const airA = { value: 0 };
    add(airG, bendMat(`
      attribute float row; uniform float uAir; varying mediump float vA;
      void main(){ float z = 10.0 - mod(10.0 - row - uScroll * 1.5, 100.0) + position.z - row; vA = uAir * smoothstep(-95.0, -30.0, z);
      gl_Position = projectionMatrix * viewMatrix * vec4(bend(vec3(position.xy, z)), 1.0); }`,
      'varying mediump float vA; void main(){ gl_FragColor = vec4(0.75, 0.88, 1.0, vA); }',
      { uniforms: { uAir: airA }, opts: { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending } }), 6);

    // --- What the runners meet. Pooled; solid things are drawn without a test per pixel, cards
    // and the trampoline (which have holes in their picture) with one. They keep more of their own
    // colour in the haze than the scenery does, so that they are read early.
    const OBJ_VERT = `
      varying vec2 vUv; varying mediump float vH;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vH = haze(w.z) * 0.55; gl_Position = projectionMatrix * viewMatrix * vec4(bend(w.xyz), 1.0); }`;
    const cardMat = bendMat(OBJ_VERT, TEX_FRAG, { uniforms: { map: { value: atlas } }, opts: { side: THREE.DoubleSide } });
    const solidMat = bendMat(OBJ_VERT,
      'uniform sampler2D map; uniform vec3 uFog; varying vec2 vUv; varying mediump float vH; void main(){ gl_FragColor = vec4(mix(texture2D(map, vUv).rgb, uFog, vH), 1.0); }',
      { uniforms: { map: { value: atlas } }, opts: { side: THREE.DoubleSide } });
    const b = quads(), bw = laneW * 0.8;
    b.at(R.stripes, bw, 1.0, 0, 0.55, 0.28, 0);
    b.at(R.rose, 0.56, 1.0, -bw / 2, 0.55, 0, -Math.PI / 2);
    b.at(R.rose, 0.56, 1.0, bw / 2, 0.55, 0, Math.PI / 2);
    b.at(R.yellow, bw + 0.16, 0.2, 0, 1.12, 0.34, 0);
    b.at(R.yellow, bw + 0.16, 0.68, 0, 1.22, 0, 0, 0, true);
    const barrierG = b.geometry();
    const letterG = [0, 1, 2, 3, 4].map(i => { const q = quads(); q.at(R.card(4 + i), 1.12, 1.72, 0, 0, 0, 0); return q.geometry(); });
    const gemHolder = new THREE.Group();
    const gemA = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 0), lam('#35c5ff'));
    gemA.scale.y = 1.25;
    gemHolder.add(gemA);
    const gemG = SH.toon.merge(THREE, gemHolder, groundMat).children[0].geometry;
    SH.toon.lightOnce(THREE, gemG);
    const gemMat = bendMat(`
      attribute vec3 tint; varying mediump vec3 vC;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vec3 n = normalize(mat3(modelMatrix) * normal);
      vC = mix(tint * 1.15 + vec3(0.55, 0.6, 0.6) * pow(max(0.0, dot(n, normalize(vec3(0.3, 0.5, 0.8)))), 6.0), uFog, haze(w.z) * 0.8);
      gl_Position = projectionMatrix * viewMatrix * vec4(bend(w.xyz), 1.0); }`,
      'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }');
    // A truck or ramp starts at z 0 and reaches away from the camera, so its near end is its place.
    const { ROOF, TRUCK, RAMP, HEIGHT } = window.SH_RUNNER_RACE;
    const tw = laneW * 0.44;
    const truck = quads();
    truck.face(R.back, [[-tw, 0.2, 0], [tw, 0.2, 0], [-tw, ROOF, 0], [tw, ROOF, 0]]);
    for (let i = 0; i < 2; i++) {
      const z0 = -i * TRUCK / 2, z1 = z0 - TRUCK / 2;
      for (const s of [-tw, tw]) truck.face(R.side, [[s, 0.2, z0], [s, 0.2, z1], [s, ROOF, z0], [s, ROOF, z1]]);
      truck.face(R.roof, [[-tw, ROOF, z0], [tw, ROOF, z0], [-tw, ROOF, z1], [tw, ROOF, z1]]);
    }
    const ramp = quads();
    ramp.face(R.roof, [[-tw, 0.03, 0], [tw, 0.03, 0], [-tw, ROOF, -RAMP], [tw, ROOF, -RAMP]]);
    for (const s of [-tw, tw]) ramp.face(R.yellow, [[s, 0, 0], [s, 0, -RAMP], [s, 0.03, 0], [s, ROOF, -RAMP]]);
    const wall3d = quads(), wh = HEIGHT.wall;
    wall3d.at(R.wall, bw + 0.2, wh, 0, wh / 2, 0.3, 0);
    for (const s of [-1, 1]) wall3d.at(R.rose, 0.6, wh, s * (bw + 0.2) / 2, wh / 2, 0, s * Math.PI / 2);
    wall3d.at(R.yellow, bw + 0.4, 0.22, 0, wh + 0.05, 0.32, 0);
    const slider = quads();
    slider.at(R.yellow, bw, 0.8, 0, 0.66, 0.3, 0);
    slider.at(R.stripes, bw - 0.3, 0.5, 0, 0.66, 0.32, 0);
    slider.at(R.yellow, bw + 0.16, 0.68, 0, 1.1, 0, 0, 0, true);
    for (const s of [-0.6, 0.6]) slider.at(R.rose, 0.26, 0.28, s, 0.14, 0.3, 0);
    // The barrel lies across the lane and turns around its middle.
    const barrel = quads(), BR = 0.55, bl = bw / 2;
    for (let i = 0; i < 10; i++) {
      const p = a => [Math.cos(a) * BR, Math.sin(a) * BR], [y0, z0] = p(i * Math.PI / 5), [y1, z1] = p((i + 1) * Math.PI / 5);
      const uv = [R.barrel[0] + (i % 2) * 0.004, R.barrel[1], R.barrel[2], R.barrel[3]];
      barrel.face(uv, [[-bl, y0, z0], [-bl, y1, z1], [bl, y0, z0], [bl, y1, z1]]);
      for (const s of [-bl, bl]) barrel.face(R.rose, [[s, 0, 0], [s, 0, 0], [s, y0, z0], [s, y1, z1]]);
    }
    // The trampoline lies flat, so two green posts with arrows stand at its sides: seen from far away.
    const hop = quads(), HOP_POST = 1.6;
    hop.at(R.hop, bw + 0.2, 2.0, 0, 0.34, 0, 0, 0, true);
    hop.at(R.yellow, bw + 0.2, 0.3, 0, 0.17, 1, 0);
    for (const s of [-1, 1]) {
      hop.at(R.green, 0.12, HOP_POST, s * (bw / 2 + 0.2), HOP_POST / 2, -0.2, 0);
      hop.at(R.chev, 0.44, 0.74, s * (bw / 2 + 0.2), HOP_POST + 0.25, -0.18, 0);
    }
    // The finish: a gate over all five lanes, with the banner's lower edge 5 m up, and a line on the road.
    const GATE_Y = 5, GATE_H = 1.9, gx = HALF + 0.75;
    const gate = quads();
    gate.at(R.finish, gx * 2, GATE_H, 0, GATE_Y + GATE_H / 2, 0, 0);
    for (const s of [-1, 1]) for (const turn of [0, Math.PI / 2]) gate.at(R.pole, 0.5, GATE_Y + GATE_H, s * gx, (GATE_Y + GATE_H) / 2, 0.02, turn);
    const line = quads();
    line.at(R.checks, HALF * 2, 1.4, 0, 0.035, 0, 0, 0, true);
    const gateG = gate.geometry(), lineG2 = line.geometry();

    const shapes = { barrier: barrierG, truck: truck.geometry(), ramp: ramp.geometry(), wall: wall3d.geometry(), slider: slider.geometry(), barrel: barrel.geometry(), trampoline: hop.geometry(), gem: gemG, letter: letterG[0], finish: gateG };
    const SOLID = { barrier: 1, truck: 1, ramp: 1, wall: 1, slider: 1, barrel: 1, finish: 1 };
    // As many of each as a race was seen to have on the road at once (lib/race.js, 450 races), and a few more.
    const POOL = { barrier: 16, truck: 18, ramp: 10, wall: 16, slider: 8, barrel: 12, trampoline: 8, gem: 44, letter: 5, finish: 1 };
    const pools = {};
    function make(kind, i) {
      let m;
      if (kind === 'finish') {
        // Two parts: the gate is lifted away when it reaches the runners (tv.js), the line stays on the road.
        m = new THREE.Group();
        for (const g of [gateG, lineG2]) { const part = new THREE.Mesh(g, solidMat); part.frustumCulled = false; m.add(part); }
        scene.add(m);
      } else {
        m = add(kind === 'letter' ? letterG[(i || 0) % 5] : shapes[kind], kind === 'gem' ? gemMat : SOLID[kind] ? solidMat : cardMat, 0);
      }
      m.visible = false;
      return m;
    }
    for (const kind in shapes) {
      pools[kind] = [];
      for (let i = 0; i < POOL[kind]; i++) pools[kind].push(make(kind, i));
    }
    function take(kind, idx) {
      const m = pools[kind].pop() || make(kind, idx);
      if (kind === 'letter') m.geometry = letterG[idx || 0];
      m.visible = true;
      return m;
    }
    function give(kind, m) { m.visible = false; pools[kind].push(m); }

    // --- What floats above a runner: hearts, a gem with its count, the letters collected and the combo.
    const badgeTex = S.canvasTexture(THREE, 192, 64, ctx => {
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0a1233'; ctx.lineWidth = 7; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(32, 54); ctx.bezierCurveTo(-8, 28, 12, 2, 32, 18); ctx.bezierCurveTo(52, 2, 72, 28, 32, 54); ctx.stroke(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(96, 6); ctx.lineTo(116, 32); ctx.lineTo(96, 58); ctx.lineTo(76, 32); ctx.closePath(); ctx.stroke(); ctx.fill();
      S.roundRect(ctx, 144, 8, 32, 48, 8); ctx.stroke(); ctx.fill();
    });
    badgeTex.colorSpace = THREE.NoColorSpace;
    owned.push(badgeTex);
    const badgeMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { map: { value: badgeTex } },
      vertexShader: 'attribute vec3 tint; varying vec2 vUv; varying mediump vec3 vC; void main(){ vUv = uv; vC = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D map; varying vec2 vUv; varying mediump vec3 vC; void main(){ vec4 t = texture2D(map, vUv); gl_FragColor = vec4(mix(vec3(0.04, 0.07, 0.2), vC, t.r), t.a * step(0.0, vC.r)); }',
    });
    const HEART = srgb('#ff5f78'), OFF = srgb('#38427a'), GEM = srgb('#35c5ff');
    const LETTER = ['#38bdf8', '#a78bfa', '#fb7185', '#facc15', '#38bdf8'].map(srgb);
    const MULT = [];
    for (let i = 0; i <= 20; i++) MULT.push(`\u00d7${(1 + i * 0.1).toFixed(1)}`);
    function createBadge() {
      const q = quads(), cell = i => [i / 3 + 0.004, 0, (i + 1) / 3 - 0.004, 1];
      for (let i = 0; i < 3; i++) q.at(cell(0), 0.34, 0.34, -0.72 + i * 0.32, 0.3, 0, 0);
      q.at(cell(1), 0.34, 0.34, 0.34, 0.3, 0, 0);
      for (let i = 0; i < 5; i++) q.at(cell(2), 0.3, 0.3, (i - 2) * 0.29, -0.02, 0, 0);
      const g = q.geometry(), tint = new THREE.BufferAttribute(new Float32Array(36 * 3), 3);
      g.setAttribute('tint', tint);
      const group = new THREE.Group(), mesh = new THREE.Mesh(g, badgeMat), count = glyphText(3), mult = glyphText(4);
      mesh.renderOrder = 6.5;
      count.mesh.renderOrder = 6.6;
      count.mesh.scale.setScalar(0.4);
      count.mesh.position.set(0.72, 0.3, 0.01);
      mult.mesh.renderOrder = 6.6;
      mult.mesh.scale.setScalar(0.42);
      mult.mesh.position.set(0, 0.68, 0.01);
      mult.alpha(0);
      group.add(mesh, count.mesh, mult.mesh);
      group.scale.setScalar(0.82);
      let key = -1, counted = -1, combo = 0;
      return {
        group,
        /** letters: the mask of H-O-U-R-S, bit i for letter i. combo: pickups in a row, 0..20. */
        set(lives, gems, letters, comboNow) {
          const c = Math.max(0, Math.min(20, comboNow | 0));
          if (c !== combo) {
            combo = c;
            if (c > 0) mult.set(MULT[c], '#facc15');
            mult.alpha(c > 0 ? 1 : 0);
          }
          const k = lives | (letters << 2) | (gems << 7);
          if (k === key) return;
          key = k;
          for (let i = 0; i < 9; i++) {
            const c = i < 3 ? (i < lives ? HEART : OFF) : i === 3 ? GEM : ((letters >> (i - 4)) & 1 ? LETTER[i - 4] : OFF);
            // The letter row shows only once a letter is collected (a negative red hides a cell).
            const hide = i > 3 && !letters;
            for (let v = 0; v < 4; v++) tint.setXYZ(i * 4 + v, hide ? -1 : c.r, c.g, c.b);
          }
          tint.needsUpdate = true;
          if (gems !== counted) { counted = gems; count.set(String(gems), '#ffffff'); }
        },
      };
    }

    let distance = 0;
    return {
      setPlayers, addName, call, champion, pop, showBoard, take, give, createBadge, POOL,
      setScore(i, value) {
        if (sign.shown[i] === value || !sign.scores[i]) return;
        sign.shown[i] = value;
        sign.scores[i].set(String(value), '#facc15');
      },
      setPlace(i, place) {
        if (sign.placed[i] === place || !sign.places[i]) return;
        sign.placed[i] = place;
        sign.places[i].set(place ? String(place) : '', place === 1 ? '#facc15' : '#dbeafe');
      },
      setNote(text) { speedKmh = speedLeft = -1; speedo.set(text, '#9fdcff'); },
      /** left: metres to the line. */
      setSpeed(kmh, left) {
        if (kmh === speedKmh && left === speedLeft) return;
        speedKmh = kmh;
        speedLeft = left;
        speedo.set(tr('{left} m to go   {kmh} km/h', { left, kmh }), '#9fdcff');
      },
      /** share 0..1 of the way to the line. */
      setProgress(share) { if (sign.fill) sign.fill.scale.x = Math.max(0.0001, Math.min(1, share)); },
      /** Shows everything that waits hidden, for the frame that takes it to the graphics chip; false hides it again. */
      warm(on) {
        for (const kind in pools) for (const m of pools[kind]) m.visible = on;
        for (const id in plates) plates[id].mesh.visible = on || plates[id] === plate;
        board.mesh.visible = on || board.on;
        if (on) board.mesh.material.opacity = 0.01;
        for (const t of pops) t.mesh.visible = on || t.life > 0;
      },
      /** dz: metres run since the last frame; pace 0..1: how close to top speed. */
      update(dt, dz, pace) {
        time.value += dt;
        distance += dz;
        U.uScroll.value = distance % 6600; // a whole number of every loop above
        // Long, gentle bends: the road swings left and right and rolls over low hills.
        U.uBend.value.x = Math.sin(distance * 0.0065) * 0.00075;
        U.uBend.value.y = 0.00048 + Math.sin(distance * 0.0041) * 0.00028;
        airA.value += (pace * 0.42 - airA.value) * Math.min(1, dt * 3);
        px.value = renderer.domElement.height / 1080;
        if (callLeft > 0) {
          callLeft -= dt;
          callAge += dt;
          const k = Math.min(1, callAge / 0.2), swell = k < 1 ? 1 + Math.sin(k * Math.PI) * 0.22 - (1 - k) * 0.6 : 1;
          const a = Math.max(0, Math.min(1, callLeft / 0.25));
          calls.scale.setScalar(callSize * swell);
          lights.alpha(a);
          if (plate) { plate.mesh.material.opacity = a; plate.mesh.visible = a > 0.01; }
        }
        for (let i = 0; i < pops.length; i++) {
          const t = pops[i];
          if (t.life <= 0) continue;
          t.life -= dt;
          t.mesh.position.y = t.from + (1 - Math.max(0, t.life) / POP_S) * 1.2;
          t.alpha(t.life <= 0 ? 0 : Math.min(1, t.life / 0.25));
        }
        if (board.on && board.age < 0.4) {
          board.age += dt;
          board.mesh.material.opacity = Math.min(1, board.age / 0.4);
        }
      },
      dispose() { for (const t of owned) t.dispose(); },
    };
  }

  window.SH_RUNNER_WORLD = { createRunnerWorld };
})();
