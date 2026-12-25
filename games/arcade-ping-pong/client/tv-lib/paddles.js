// Small Hours Ping Pong: the paddles, and the ribbon a fast one draws in the air.
//
//   const look = lookFor(playerId, [looks others have]);         // never one that is easily mixed up with those
//   const paddle = createPaddle(THREE, { toon, look });          // Group: origin in the hand, tip along +y, glass side +z
//   paddle.userData.shade                                        // the ball's shadow on the rubber, moved by the page
//   const swing = createSwing(THREE, parent);
//   swing(dt, paddle, 'fh' | 'bh');                              // every frame; swing.reset() when the picture cuts
//
// The glass side is red and the back is black on every paddle, for that tells which side was used.
// What tells the paddles apart is the tape around the edge, the handle and the wood.
// A paddle is one mesh with one painted texture, plus the shadow: two draw calls.
(function () {
  'use strict';

  const { BLADE_UP, BLADE_R } = window.SH_PONG_HAND;
  const TALL = 1.06;                                // a blade is a little taller than it is wide
  const RED = '#e3182f', BLACK = '#15171d';

  // kin: looks with the same kin are too much alike from a sofa and never meet.
  // style: how the handle is painted. No edge is red or dark: it has to stand out from both rubbers.
  const LOOKS = [
    { id: 'moon', label: 'Moonlight', kin: 'warm', edge: '#facc15', ink: '#0b1530', wood: '#d9a35f', handle: '#16245a', inlay: '#facc15', style: 'moon' },
    { id: 'sky', label: 'Blue Sky', kin: 'cool', edge: '#38bdf8', ink: '#0b1530', wood: '#ecc78d', handle: '#f1d5a4', inlay: '#0284c7', style: 'lines' },
    { id: 'violet', label: 'Violet Hour', kin: 'violet', edge: '#a78bfa', ink: '#1e1b4b', wood: '#b87b45', handle: '#4c1d95', inlay: '#ddd6fe', style: 'wrap' },
    { id: 'mint', label: 'Fresh Mint', kin: 'green', edge: '#34e39a', ink: '#053b2c', wood: '#e6bd80', handle: '#0f5f4a', inlay: '#a7f3d0', style: 'bands' },
    { id: 'pearl', label: 'Pearl', kin: 'white', edge: '#f8fafc', ink: '#1e293b', wood: '#8a5230', handle: '#5b3420', inlay: '#f8fafc', style: 'lines' },
    { id: 'ember', label: 'Ember', kin: 'warm', edge: '#ff9f1c', ink: '#3b1604', wood: '#9c6238', handle: '#1f2937', inlay: '#ff9f1c', style: 'wrap' },
    { id: 'candy', label: 'Candy', kin: 'violet', edge: '#ff8ad8', ink: '#500b3a', wood: '#f0cf9c', handle: '#fbe3f3', inlay: '#db2777', style: 'bands' },
    // The four cards of the logo, one after the other around the edge
    { id: 'fan', label: 'Full House', kin: 'fan', edge: '#38bdf8', ink: '#0b1530', wood: '#e0ae70', handle: '#e8bd82', inlay: '#13234a', style: 'fan' },
  ];

  /** The same player gets the same look each time, unless somebody has it or one much like it. */
  function lookFor(playerId, taken) {
    const used = [...(taken || [])].map(t => (typeof t === 'string' ? LOOKS.find(l => l.id === t) : t)).filter(Boolean);
    let h = 2166136261;
    for (const c of String(playerId)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    h = (h ^ (h >>> 15)) >>> 0;
    const from = i => LOOKS[(h + i) % LOOKS.length], order = LOOKS.map((_, i) => from(i));
    return order.find(l => !used.some(u => u.kin === l.kin)) || order.find(l => !used.includes(l)) || order[0];
  }

  // --- The painted sheet: both rubbers, the tape, the handle and the wood. Places in pixels.
  const W = 1024, H = 512, PX = 1330;               // PX: pixels per metre on the rubbers
  const FACE = { fh: [192, 199], bh: [576, 199] };
  const TAPE = { x: 4, y: 412, w: 760, h: 88 }, GRIP = { x: 780, y: 6, w: 236, h: 364 };
  const WOOD = { x: 780, y: 388, w: 236, h: 72 }, PLY = { x: 780, y: 476, w: 236, h: 28 };

  function paintRubber(ctx, art, [cx, cy], base, light, dark) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - 192, 0, 384, 400);
    ctx.clip();
    ctx.fillStyle = base;
    ctx.fillRect(cx - 192, 0, 384, 400);
    // The pimples under the sheet, in the staggered rows they have; far away they melt into one colour.
    for (let r = 0, y = 4; y < 400; r++, y += 7.8) for (let x = cx - 192 + (r % 2) * 4.5; x < cx + 192; x += 9) {
      ctx.fillStyle = dark;
      ctx.beginPath(); ctx.arc(x + 0.7, y + 0.9, 3, 0, 7); ctx.fill();
      ctx.fillStyle = light;
      ctx.beginPath(); ctx.arc(x, y, 2.3, 0, 7); ctx.fill();
    }
    // The maker's print above the handle
    const y = cy + 0.092 * PX;
    if (art.logo) { const w = 158, h = w * art.logo.height / Math.max(1, art.logo.width); ctx.drawImage(art.logo, cx - w / 2, y - h / 2, w, h); }
    ctx.restore();
  }

  function paintTape(ctx, look, FAN) {
    const { x, y, w, h } = TAPE;
    ctx.fillStyle = look.edge;
    ctx.fillRect(0, y - 8, 770, h + 16);
    if (look.style === 'fan') FAN.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(x + i * w / 4 - (i ? 0 : 4), y - 8, w / 4 + 8, h + 16); });
    // Letters are drawn wide, for the strip is squeezed to a third of its height on the paddle.
    ctx.fillStyle = look.ink;
    ctx.font = '700 25px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const at of [0.25, 0.75]) {
      ctx.save();
      ctx.translate(x + w * at, y + h / 2);
      ctx.scale(1, 1.9);
      ctx.fillText('Small Hours', 0, 1);
      ctx.restore();
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) ctx.fillRect(x + w * at + s * (104 + k * 17) - 4, y + h * 0.3, 8, h * 0.4);
    }
  }

  /** Fine lines along a piece of wood. */
  function grain(ctx, rand, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    for (let i = 0; i < w / 5; i++) {
      ctx.fillStyle = rand() < 0.6 ? 'rgba(70,30,0,0.13)' : 'rgba(255,240,205,0.16)';
      ctx.fillRect(x + rand() * w, y, 1 + rand() * 2.4, h);
    }
  }

  function paintGrip(ctx, look, S) {
    const { x, y, w, h } = GRIP, rand = S.seeded(7), dyed = look.style !== 'lines' && look.style !== 'fan';
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 6, y - 6, w + 14, h + 12);
    ctx.clip();
    grain(ctx, rand, x - 6, y - 6, w + 14, h + 12, look.handle);
    ctx.fillStyle = look.inlay;
    if (look.style === 'bands') for (const v of [0.3, 0.38, 0.46, 0.78]) ctx.fillRect(x - 6, y + v * h, w + 14, v > 0.7 ? 34 : 15);
    if (look.style === 'fan') S.FAN.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(x - 6, y + h * (0.42 + i * 0.1), w + 14, h * 0.1 + 1); });
    if (look.style === 'moon') { ctx.fillRect(x - 6, y + h * 0.88, w + 14, 14); ctx.fillRect(x - 6, y + h * 0.3, w + 14, 9); }
    if (look.style === 'wrap') {
      ctx.lineWidth = 9;
      ctx.strokeStyle = look.inlay;
      // One turn around the handle climbs 59 pixels, so that the ends meet.
      for (let v = -80; v < h + 80; v += 59) { ctx.beginPath(); ctx.moveTo(x - 6, y + v + 1.5); ctx.lineTo(x + w + 6, y + v - 60.5); ctx.stroke(); }
    }
    for (const c of [0.25, 0.75]) {                 // the back, then the front
      const cx = x + w * c;
      ctx.fillStyle = look.inlay;
      if (look.style === 'lines') for (const s of [-15, 0, 15]) ctx.fillRect(cx + s - (s ? 2 : 4), y, s ? 4 : 8, h);
      // The lens just under the blade
      const cy = y + h * 0.17;
      S.roundRect(ctx, cx - 21, cy - 27, 42, 54, 12);
      ctx.fillStyle = dyed ? look.inlay : look.ink;
      ctx.fill();
      ctx.fillStyle = dyed ? look.handle : S.BRAND.yellow;
      ctx.beginPath(); ctx.arc(cx, cy, 14, 0, 7); ctx.fill();
      ctx.fillStyle = dyed ? look.inlay : look.ink;
      ctx.beginPath(); ctx.arc(cx + 6.6, cy - 5.6, 11.6, 0, 7); ctx.fill();
    }
    // The blade's own wood runs through the handle between its two halves.
    for (const u of [0, 0.5, 1]) { ctx.fillStyle = look.wood; ctx.fillRect(x + w * u - 7, y - 6, 14, h + 12); }
    ctx.restore();
  }

  function paintSheet(THREE, look) {
    const S = SH.stage3d;
    const tex = S.canvasTexture(THREE, W, H, (ctx, art) => {
      ctx.fillStyle = look.wood;
      ctx.fillRect(0, 0, W, H);
      paintRubber(ctx, art, FACE.fh, RED, 'rgba(255,92,96,0.42)', 'rgba(120,0,22,0.34)');
      paintRubber(ctx, art, FACE.bh, BLACK, 'rgba(86,94,112,0.42)', 'rgba(0,0,0,0.5)');
      paintTape(ctx, look, S.FAN);
      paintGrip(ctx, look, S);
      grain(ctx, S.seeded(3), WOOD.x - 6, WOOD.y - 8, WOOD.w + 14, WOOD.h + 16, look.wood);
      ['#c98f52', '#f2d3a0', '#6b3d1e', '#f2d3a0', '#c98f52'].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(PLY.x - 6, PLY.y - 2 + i * 6.4, PLY.w + 14, 7); });
    });
    tex.anisotropy = 4;                             // a paddle is mostly seen at a slant
    return tex;
  }

  // --- The shape
  function buildShape(THREE) {
    const pos = [], nor = [], uv = [], gloss = [], idx = [];
    const A = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3();
    const vert = (p, n, x, y, g) => { N.set(n[0], n[1], n[2]).normalize(); pos.push(...p); nor.push(N.x, N.y, N.z); uv.push(x / W, 1 - y / H); gloss.push(g); return gloss.length - 1; };
    /** A triangle that looks the way its corners' normals do. */
    const tri = (a, b, c) => {
      const at = (o, v) => v.set(pos[o * 3] - pos[a * 3], pos[o * 3 + 1] - pos[a * 3 + 1], pos[o * 3 + 2] - pos[a * 3 + 2]);
      at(b, A).cross(at(c, B));
      N.set(nor[a * 3] + nor[b * 3] + nor[c * 3], nor[a * 3 + 1] + nor[b * 3 + 1] + nor[c * 3 + 1], nor[a * 3 + 2] + nor[b * 3 + 2] + nor[c * 3 + 2]);
      if (A.dot(N) < 0) idx.push(a, c, b); else idx.push(a, b, c);
    };
    const quad = (a, b, c, d) => { tri(a, b, c); tri(b, d, c); };

    // Outlines are measured from the middle of the blade. t runs from the bottom around the right side.
    const rim = (t, k) => [BLADE_R * k * Math.sin(t), -BLADE_R * TALL * k * Math.cos(t)];
    const CUT = 0.112, IN = 0.936, TOP = 0.013, PLATE = 0.006, SEG = 52;
    const from = Math.acos(CUT / (BLADE_R * TALL)), round = Array.from({ length: SEG + 1 }, (_, i) => from + (2 * Math.PI - 2 * from) * i / SEG);

    // The rubbers: cut off above the handle, as real ones are. Their normals lean out a little
    // towards the edge, which lets the lamps' shine wander over them as the paddle turns.
    for (const side of [1, -1]) {
      const [cx, cy] = side > 0 ? FACE.fh : FACE.bh;
      const put = (x, y) => vert([x, y + BLADE_UP, side * TOP], [x * 1.9, y * 1.9, side], cx + side * x * PX, cy - y * PX, 1);
      const mid = put(0, 0), edge = round.map(t => put(...rim(t, IN))), end = rim(from, IN), cut = [];
      for (let i = 0; i <= 8; i++) { const x = end[0] * (i / 4 - 1); cut.push([x, end[1] - 0.005 * (1 - (x / end[0]) ** 2)]); }
      const low = cut.map(c => put(...c));
      for (let i = 0; i < SEG; i++) tri(mid, edge[i], edge[i + 1]);
      for (let i = 0; i < 8; i++) tri(mid, low[i], low[i + 1]);
      const wall = cut.map(([x, y]) => [TOP, PLATE].map(z => vert([x, y + BLADE_UP, side * z], [0, -1, 0], cx, cy, 0.6)));
      for (let i = 0; i < 8; i++) quad(wall[i][0], wall[i][1], wall[i + 1][0], wall[i + 1][1]);
    }

    // The tape: over the edge and a little way onto both rubbers, so that it is seen from the front too.
    const PROFILE = [[IN, TOP + 0.0004, 0.15, 1, 0], [0.985, TOP, 0.6, 0.8, 0.16], [1, 0.009, 1, 0.25, 0.24], [1, -0.009, 1, -0.25, 0.76], [0.985, -TOP, 0.6, -0.8, 0.84], [IN, -TOP - 0.0004, 0.15, -1, 1]];
    let before = null;
    round.forEach((t, i) => {
      const ring = u => PROFILE.map(([k, z, out, nz, v]) => {
        const [x, y] = rim(t, k);
        return vert([x, y + BLADE_UP, z], [Math.sin(t) * out, -Math.cos(t) * out, nz], TAPE.x + u * TAPE.w, TAPE.y + v * TAPE.h, 0.45);
      });
      const u = i / SEG * 2, now = ring(i && u % 1 === 0 ? 1 : u % 1);   // the strip goes round twice
      if (before) for (let k = 0; k < 5; k++) quad(before[k], before[k + 1], now[k], now[k + 1]);
      before = u === 1 ? ring(0) : now;
      if (i === 0 || i === SEG) {                   // its two ends
        const n = [i ? 1 : -1, -0.8, 0], cap = PROFILE.map(([k, z]) => { const [x, y] = rim(t, k); return vert([x, y + BLADE_UP, z], n, TAPE.x + 12, TAPE.y + 6, 0.45); });
        for (let k = 1; k < 5; k++) tri(cap[0], cap[k], cap[k + 1]);
      }
    });

    // The bare wood under the rubbers, with shoulders that run into the handle
    const throat = [];
    for (let i = 0; i <= 4; i++) throat.push(rim(from + (0.49 - from) * i / 4, 1));
    const p = [throat[4], [0.045, -0.1425], [0.027, -0.147], [0.023, -0.17]];
    for (let i = 1; i <= 6; i++) { const s = i / 6, r = 1 - s; throat.push([0, 1].map(j => r * r * r * p[0][j] + 3 * r * r * s * p[1][j] + 3 * r * s * s * p[2][j] + s * s * s * p[3][j])); }
    for (const side of [1, -1]) {
      const put = (x, y) => vert([x, y + BLADE_UP, side * PLATE], [0, 0, side], WOOD.x + WOOD.w * (0.5 + x * 4.6), WOOD.y + WOOD.h * (-0.09 - y) / 0.085, 0.15);
      const row = throat.map(([x, y]) => [put(-x, y), put(x, y)]), top = [put(-0.09, -0.1), put(0.09, -0.1)];
      quad(top[0], top[1], row[0][0], row[0][1]);
      for (let i = 1; i < row.length; i++) quad(row[i - 1][0], row[i - 1][1], row[i][0], row[i][1]);
      const wall = throat.map(([x, y], i) => {
        const a = throat[Math.max(0, i - 1)], b = throat[Math.min(throat.length - 1, i + 1)];
        return [1, -1].map(z => vert([side * x, y + BLADE_UP, z * PLATE], [side * (a[1] - b[1]), b[0] - a[0], 0], PLY.x + PLY.w * i / 10, PLY.y + PLY.h * (0.5 - z * 0.48), 0));
      });
      for (let i = 1; i < wall.length; i++) quad(wall[i - 1][0], wall[i - 1][1], wall[i][0], wall[i][1]);
    }

    // The handle: flared at the end, thin where the fingers go, sloping onto the blade. [y, half width, half depth]
    const RINGS = [[-0.012, 0.0235, 0.018], [-0.009, 0.0265, 0.021], [0.004, 0.0268, 0.0212], [0.03, 0.0238, 0.0192], [0.065, 0.0215, 0.0178], [0.1, 0.0218, 0.018], [0.135, 0.0232, 0.0186], [0.15, 0.0232, 0.0172], [0.161, 0.0218, 0.0118], [0.168, 0.02, 0.0055]];
    const M = 20, soft = v => Math.sign(v) * Math.abs(v) ** 0.78;
    let under = null;
    RINGS.forEach(([y, w, d], r) => {
      const a = RINGS[Math.max(0, r - 1)], b = RINGS[Math.min(RINGS.length - 1, r + 1)], slope = (a[2] - b[2]) / (b[0] - a[0]);
      const ring = [];
      for (let i = 0; i <= M; i++) {
        const f = i / M * Math.PI * 2, c = Math.cos(f), s = Math.sin(f);
        ring.push(vert([soft(c) * w, y, soft(s) * d], [c * 0.8, slope, s], GRIP.x + (1 - i / M) * GRIP.w, GRIP.y + (0.168 - y) / 0.18 * GRIP.h, 0.25));
      }
      if (under) for (let i = 0; i < M; i++) quad(under[i], under[i + 1], ring[i], ring[i + 1]);
      else {
        const end = ring.map((_, i) => vert([pos[ring[i] * 3], y, pos[ring[i] * 3 + 2]], [0, -1, 0], GRIP.x + 20 + i, GRIP.y + GRIP.h - 4, 0.25)), mid = vert([0, y - 0.002, 0], [0, -1, 0], GRIP.x + 30, GRIP.y + GRIP.h - 4, 0.25);
        for (let i = 0; i < M; i++) tri(mid, end[i], end[i + 1]);
      }
      under = ring;
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('gloss', new THREE.Float32BufferAttribute(gloss, 1));
    geo.setIndex(idx);
    return geo;
  }

  // The light of SH.toon.material with one texture read. gloss 1 is rubber: it shines, it has no
  // coloured rim and never gets really dark, for a red side has to look red from everywhere.
  const VERT = `attribute float gloss; varying vec2 vUv; varying vec3 vN, vV; varying float vGloss;
    #include <fog_pars_vertex>
    void main(){
      vUv = uv; vGloss = gloss;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vN = mat3(modelMatrix) * normal; vV = cameraPosition - wp.xyz;
      vec4 mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`;
  const FRAG = `uniform sampler2D map; uniform vec3 uSun, uRim; uniform float uFlash;
    varying vec2 vUv; varying vec3 vN, vV; varying float vGloss;
    #include <fog_pars_fragment>
    void main(){
      vec3 n = normalize(vN), v = normalize(vV), c = texture2D(map, vUv).rgb;
      float d = dot(n, uSun);
      float lit = smoothstep(-0.2, 0.3, d) * 0.62 + smoothstep(0.35, 0.8, d) * 0.22;
      vec3 light = mix(vec3(0.34, 0.33, 0.62), vec3(1.0, 0.97, 0.9), lit) + vec3(0.1, 0.12, 0.2) * (n.y * 0.5 + 0.5);
      light = mix(light, vec3(0.98), vGloss * 0.6);
      float rim = smoothstep(0.62, 0.9, 1.0 - max(dot(n, v), 0.0)) * (1.0 - vGloss) * 0.4;
      float s = dot(n, normalize(uSun + v));
      float shine = (smoothstep(0.7, 1.0, s) * 0.3 + smoothstep(0.94, 0.995, s) * 0.5) * (0.25 + 0.75 * vGloss);
      // Mostly the rubber's own colour grown brighter: a white shine would turn black grey and red pink.
      gl_FragColor = vec4(c * light * (1.0 + shine) + uRim * rim + vec3(0.9, 0.95, 1.0) * shine * shine * 0.13 + vec3(uFlash), 1.0);
      #include <fog_fragment>
      #include <colorspace_fragment>
    }`;

  /** The ball's shadow: a unit disc, dark in the middle and soft at the edge. */
  function buildShade(THREE) {
    const M = 24, pos = [0, 0, 0], col = [0, 0, 0, 1], idx = [];
    for (const [r, a] of [[0.55, 0.95], [1.08, 0]]) for (let i = 0; i < M; i++) { const f = i / M * Math.PI * 2; pos.push(Math.cos(f) * r, Math.sin(f) * r, 0); col.push(0, 0, 0, a); }
    for (let i = 0; i < M; i++) { const a = 1 + i, b = 1 + (i + 1) % M; idx.push(0, a, b, a, a + M, b, b, a + M, b + M); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    geo.setIndex(idx);
    const shade = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2 }));
    shade.renderOrder = 4;
    shade.visible = false;
    return shade;
  }

  /** toon: the game's shared SH.toon.material; its lamp, rim and flash light the paddle too. */
  function createPaddle(THREE, { toon, look } = {}) {
    const g = new THREE.Group(), map = paintSheet(THREE, look || LOOKS[0]), from = (toon || SH.toon.material(THREE)).uniforms;
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, fog: true, uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog) });
    Object.assign(mat.uniforms, { map: { value: map }, uSun: from.uSun, uRim: from.uRim, uFlash: from.uFlash });
    mat.map = map;                                  // SH.stage3d.dispose frees material.map
    g.add(new THREE.Mesh(buildShape(THREE), mat));
    g.userData.shade = buildShade(THREE);
    g.userData.look = look || LOOKS[0];
    g.add(g.userData.shade);
    return g;
  }

  /**
   * The ribbon behind the outer half of a blade that turns fast: red for a forehand, white with a dark
   * edge for a backhand. Its points are used round and round; between two frames it follows the arc,
   * for a TV draws few frames in a stroke. It narrows towards its end like the tail of a comet.
   */
  function createSwing(THREE, parent) {
    const N = 37, STEPS = 4, LIFE_S = 0.17, INNER = BLADE_UP - 0.02, OUTER = BLADE_UP + BLADE_R * 1.05;
    const pos = new Float32Array(N * 6), life = new Float32Array(N * 4), age = new Float32Array(N).fill(9), strength = new Float32Array(N), idx = [];
    for (let i = 1; i < N; i++) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), lifeAttr = new THREE.BufferAttribute(life, 2).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('life', lifeAttr);             // how old (0..1), how strong
    geo.setAttribute('rim', new THREE.BufferAttribute(Float32Array.from({ length: N * 2 }, (_, i) => 1 - i % 2), 1));
    geo.setIndex(idx);
    const color = new THREE.Color(), edge = new THREE.Color();
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uColor: { value: color }, uEdge: { value: edge } },
      // Its depth counts as 22 cm further away and it starts a little behind the blade: the rubber stays clean.
      vertexShader: `attribute vec2 life; attribute float rim; varying vec3 vL;
        void main(){
          vL = vec3(life, rim);
          vec4 p = modelViewMatrix * vec4(position, 1.0), far = projectionMatrix * (p - vec4(0.0, 0.0, 0.22, 0.0));
          gl_Position = projectionMatrix * p;
          gl_Position.z = far.z / far.w * gl_Position.w;
        }`,
      fragmentShader: `uniform vec3 uColor, uEdge; varying vec3 vL;
        void main(){
          float old = vL.x, from = mix(0.55 - 0.5 * vL.y, 0.86, old * old), in01 = clamp((vL.z - from) / (1.0 - from), 0.0, 1.0);
          float line = smoothstep(0.88, 0.93, vL.z);
          float a = in01 * (0.5 + 0.5 * in01) * (0.82 + 0.18 * sin(vL.z * 46.0)) * 0.9;
          a = max(a, line * min(0.95, vL.y * 1.5)) * (1.0 - old * old) * smoothstep(0.0, 0.14, old) * min(1.0, vL.y * 2.6);
          gl_FragColor = vec4(mix(uColor, uEdge, line), a);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 3;
    parent.add(mesh);
    const wasQ = new THREE.Quaternion(), wasAt = new THREE.Vector3(), q = new THREE.Quaternion(), at = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    let begun = false;
    function follow(dt, racket, side) {
      if (!(dt > 0)) return;
      if (!begun || dt > 0.25) { begun = true; age.fill(9); wasQ.copy(racket.quaternion); wasAt.copy(racket.position); }
      // Only the turning counts: a racket that glides to the ball leaves no trail.
      const fast = a.set(0, OUTER, 0).applyQuaternion(racket.quaternion).distanceTo(b.set(0, OUTER, 0).applyQuaternion(wasQ)) / dt;
      const now = Math.max(0, Math.min(1, (fast - 2.5) / 6));
      pos.copyWithin(STEPS * 6, 0);
      age.copyWithin(STEPS, 0);
      strength.copyWithin(STEPS, 0);
      let seen = false;
      for (let i = 0; i < N; i++) {
        if (i < STEPS) {
          const k = 1 - i / STEPS;
          q.slerpQuaternions(wasQ, racket.quaternion, k);
          at.lerpVectors(wasAt, racket.position, k);
          a.set(0, OUTER, 0).applyQuaternion(q).add(at).toArray(pos, i * 6);
          b.set(0, INNER, 0).applyQuaternion(q).add(at).toArray(pos, i * 6 + 3);
          age[i] = dt * (1 - k);
          strength[i] = now;
        } else age[i] += dt;
        const old = Math.min(1, age[i] / LIFE_S);
        life[i * 4] = life[i * 4 + 2] = old;
        life[i * 4 + 1] = life[i * 4 + 3] = strength[i];
        if (old < 1 && strength[i] > 0) seen = true;
      }
      wasQ.copy(racket.quaternion);
      wasAt.copy(racket.position);
      mesh.visible = seen;
      if (!seen) return;
      const fh = side !== 'bh';
      color.set(fh ? 0xff3b50 : 0xf4f7ff);
      edge.set(fh ? 0xffffff : 0x14161c);           // it has to show on a red floor, a dark hall and a bright beach
      posAttr.needsUpdate = lifeAttr.needsUpdate = true;
    }
    follow.reset = () => { begun = false; mesh.visible = false; };
    return follow;
  }

  window.SH_PONG_PADDLES = { LOOKS, lookFor, createPaddle, createSwing };
})();
