// After Hours Runner: the night road, filling the whole TV.
// The road curves and rolls ahead (the vertex shader bends everything beyond the runners), the
// city rushes past on both sides, and the standings hang over the horizon on a big sign.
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

  // Shared by everything that lies ahead on the road.
  const BEND = `
    uniform vec2 uBend; uniform vec3 uFog; uniform float uScroll;
    vec3 bend(vec3 w){ float d = max(0.0, -w.z); w.x += d * d * uBend.x; w.y -= d * d * uBend.y; return w; }
    float haze(float z){ return smoothstep(26.0, 118.0, -z); }
    float loopZ(float z, float len, float front){ return front - mod(front - z - uScroll, len); }`;

  function createRunnerWorld(THREE, { scene, renderer, laneW }) {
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
    const AW = 1024, AH = 384;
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
      // Wall: bricks and a no-entry sign
      at(760, 104, '#7a2f9e');
      ctx.fillStyle = '#53207a';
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
    const R = { side: rect(394, 278, 164, 100), back: rect(570, 278, 100, 100), roof: rect(682, 278, 68, 100), wall: rect(762, 278, 100, 100), barrel: rect(874, 278, 60, 100), hop: rect(946, 292, 72, 72), arch: rect(0, 0, 1024, 96), stripes: rect(2, 278, 252, 100), yellow: rect(280, 300, 20, 40), rose: rect(340, 300, 20, 40), card: i => rect(4 + i * 112, 104, 104, 160) };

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
          box(0.34, 8.6, 0.34, mPost, x, 4.3, z);
          box(0.12, 8.2, 0.12, s < 0 ? mSky : mRose, x - s * 0.22, 4.3, z + 0.16);
          continue;
        }
        const x = s * laneW * 3.35;
        box(0.16, 2.3, 0.16, mPost, x, 1.15, z);
        box(0.5, 0.22, 0.5, mBase, x, 0.11, z);
        const k = (i + (s > 0 ? 2 : 0)) % 4;
        signs.at(R.card(k), 1.7, 2.6, x, 3.5, z, -s * 0.35, z);
      }
      if (i % 5 === 0) signs.at(R.arch, laneW * 6.5, 1.35, 0, 8.1, z + 0.2, 0, z);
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
      gl_Position = projectionMatrix * viewMatrix * vec4(bend(vec3(position.xy, z + position.z - row)), 1.0); }`,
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

    // --- The sign over the horizon: who is racing (painted rarely) and their scores (glyphs, cheap)
    const SIGN_Z = -72, SIGN_Y = 25.2, SIGN_H = 9.6, COL_W = 17.5;
    const sign = { n: 0, tex: null, mesh: null, faces: {}, players: [], scores: [], key: '' };
    function paintSign() {
      const ctx = sign.tex.image.getContext('2d'), W = sign.tex.image.width, H = sign.tex.image.height, cw = W / sign.n;
      ctx.fillStyle = '#0a1233';
      ctx.fillRect(0, 0, W, H);
      sign.players.forEach((p, i) => {
        const x = i * cw;
        ctx.globalAlpha = p.out ? 0.38 : 1;
        ctx.fillStyle = p.lead ? '#22307a' : '#141f55';
        ctx.fillRect(x + 7, 8, cw - 14, H - 16);
        ctx.fillStyle = p.color;
        ctx.fillRect(x + 7, 8, cw - 14, 10);
        if (sign.faces[p.id]) ctx.drawImage(sign.faces[p.id], x + 20, 32, 84, 84);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 54px Fredoka, system-ui, sans-serif';
        let name = p.name;
        while (name.length > 1 && ctx.measureText(name).width > cw - 142) name = name.slice(0, -1);
        ctx.fillText(name === p.name ? name : name.slice(0, -1) + '…', x + 118, 76);
        ctx.globalAlpha = 1;
      });
      sign.tex.needsUpdate = true;
    }
    function setPlayers(players) {
      const key = JSON.stringify(players);
      if (key === sign.key) return;
      sign.key = key;
      sign.players = players;
      if (!sign.mesh) {
        sign.n = players.length || 1;
        const w = sign.n * COL_W, back = add(new THREE.PlaneGeometry(w + 1.1, SIGN_H + 1.1), new THREE.MeshBasicMaterial({ color: '#facc15', fog: false }), 5);
        back.position.set(0, SIGN_Y, SIGN_Z - 0.4);
        sign.tex = S.canvasTexture(THREE, sign.n * 400, 220, () => { if (sign.tex) paintSign(); });
        sign.mesh = add(new THREE.PlaneGeometry(w, SIGN_H), new THREE.MeshBasicMaterial({ map: sign.tex, fog: false }), 5.1);
        sign.mesh.position.set(0, SIGN_Y, SIGN_Z);
        for (const s of [-1, 1]) {
          const leg = add(new THREE.PlaneGeometry(0.9, 34), new THREE.MeshBasicMaterial({ color: '#2a2468', fog: false }), 4.95);
          leg.position.set(s * w * 0.36, SIGN_Y - SIGN_H / 2 - 17, SIGN_Z - 0.6);
        }
        players.forEach((p, i) => {
          const t = SH.toon.textSign(THREE, 7);
          t.mesh.renderOrder = 7;
          t.mesh.position.set((i - (sign.n - 1) / 2) * COL_W, SIGN_Y - 2.05, SIGN_Z + 0.2);
          t.mesh.scale.setScalar(4.9);
          scene.add(t.mesh);
          sign.scores.push(t);
          if (p.face) S.image(p.face).then(img => { sign.faces[p.id] = img; paintSign(); });
        });
      }
      paintSign();
    }
    const speedo = SH.toon.textSign(THREE, 22);
    speedo.mesh.position.set(0, SIGN_Y - SIGN_H / 2 - 2.5, SIGN_Z + 0.2);
    speedo.mesh.scale.setScalar(2.5);
    speedo.mesh.renderOrder = 7;
    scene.add(speedo.mesh);

    // --- Calls in lights above the road
    const lights = SH.toon.textSign(THREE, 30);
    lights.mesh.renderOrder = 8;
    lights.mesh.material.depthTest = false;
    lights.mesh.visible = false;
    scene.add(lights.mesh);
    let callLeft = 0, callAge = 0, callSize = 1;
    /** `hold`: seconds it stays, instead of a moment. `big`: the countdown, right over the runners. */
    function call(text, color, hold, big) {
      lights.set(text, color || '#facc15');
      lights.mesh.position.set(0, big ? 5 : hold ? 5.6 : 7.2, big ? -6 : -22);
      callSize = Math.min(big ? 4.6 : 2.1, 25 / Math.max(1, lights.width));
      callLeft = hold || 1.7;
      callAge = 0;
    }
    function champion(name, x) {
      call(`${name} wins!`, '#facc15');
      callLeft = 60;
      callSize = Math.min(0.62, 4.6 / Math.max(1, lights.width));
      lights.mesh.position.set(x, 3.5, 0);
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

    // --- What the runners meet: barriers, gems, letters. Pooled, one draw call each.
    const objMat = bendMat(`
      varying vec2 vUv; varying mediump float vH;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vH = haze(w.z) * 0.8; gl_Position = projectionMatrix * viewMatrix * vec4(bend(w.xyz), 1.0); }`,
      TEX_FRAG, { uniforms: { map: { value: atlas } }, opts: { side: THREE.DoubleSide } });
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
    const hop = quads();
    hop.at(R.hop, bw + 0.2, 2.0, 0, 0.34, 0, 0, 0, true);
    hop.at(R.yellow, bw + 0.2, 0.3, 0, 0.17, 1, 0);
    const shapes = { barrier: barrierG, truck: truck.geometry(), ramp: ramp.geometry(), wall: wall3d.geometry(), slider: slider.geometry(), barrel: barrel.geometry(), trampoline: hop.geometry(), gem: gemG, letter: letterG[0] };
    const pools = {};
    for (const kind in shapes) pools[kind] = [];
    function take(kind, idx) {
      const m = pools[kind].pop() || add(shapes[kind], kind === 'gem' ? gemMat : objMat, 0);
      if (kind === 'letter') m.geometry = letterG[idx];
      m.visible = true;
      return m;
    }
    function give(kind, m) { m.visible = false; pools[kind].push(m); }
    give('truck', take('truck')); give('gem', take('gem'));          // one of each material lies ready, so that its shader is made before the race and not in it

    // --- What floats above a runner: hearts, a gem with its count, and the letters collected.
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
    function createBadge() {
      const q = quads(), cell = i => [i / 3 + 0.004, 0, (i + 1) / 3 - 0.004, 1];
      for (let i = 0; i < 3; i++) q.at(cell(0), 0.34, 0.34, -0.72 + i * 0.32, 0.3, 0, 0);
      q.at(cell(1), 0.34, 0.34, 0.34, 0.3, 0, 0);
      for (let i = 0; i < 5; i++) q.at(cell(2), 0.3, 0.3, (i - 2) * 0.29, -0.02, 0, 0);
      const g = q.geometry(), tint = new THREE.BufferAttribute(new Float32Array(36 * 3), 3);
      g.setAttribute('tint', tint);
      const group = new THREE.Group(), mesh = new THREE.Mesh(g, badgeMat), count = SH.toon.textSign(THREE, 3);
      mesh.renderOrder = 6.5;
      count.mesh.renderOrder = 6.6;
      count.mesh.scale.setScalar(0.4);
      count.mesh.position.set(0.72, 0.3, 0.01);
      group.add(mesh, count.mesh);
      group.scale.setScalar(0.82);
      let key = '';
      return {
        group,
        set(lives, gems, letters) {
          const k = `${lives}|${gems}|${letters}`;
          if (k === key) return;
          key = k;
          for (let i = 0; i < 9; i++) {
            const c = i < 3 ? (i < lives ? HEART : OFF) : i === 3 ? GEM : (i - 4 < letters ? LETTER[i - 4] : OFF);
            // The letter row shows only once a letter is collected (a negative red hides a cell).
            const hide = i > 3 && !letters;
            for (let v = 0; v < 4; v++) tint.setXYZ(i * 4 + v, hide ? -1 : c.r, c.g, c.b);
          }
          tint.needsUpdate = true;
          count.set(String(gems), '#ffffff');
        },
      };
    }

    let distance = 0;
    return {
      setPlayers, call, champion, take, give, createBadge,
      setScore(i, value) { sign.scores[i]?.set(String(value), '#facc15'); },
      setNote(text) { speedo.set(text, '#9fdcff'); },
      setSpeed(kmh, metres) { speedo.set(`${metres} m   ${kmh} km/h`, '#9fdcff'); },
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
          const k = Math.min(1, callAge / 0.2), pop = k < 1 ? 1 + Math.sin(k * Math.PI) * 0.22 - (1 - k) * 0.6 : 1;
          lights.mesh.scale.setScalar(callSize * pop);
          lights.alpha(Math.min(1, callLeft / 0.25));
        }
      },
      dispose() { for (const t of owned) t.dispose(); },
    };
  }

  window.SH_RUNNER_WORLD = { createRunnerWorld };
})();
