// Small Hours Tennis: the court and what is the same everywhere: lines, net, umpire's chair, benches,
// ball kids, ball marks and soft spots. What stands around it is a place (place-stadium.js, ...).
//
//   const arena = window.SH_TENNIS_ARENA.createArena(THREE, { scene, renderer, place: 'stadium' });
//   arena.spot(size, alpha) -> mesh          soft dark spot on the ground: set position.x and z only
//   arena.bounce(x, z, in, dir)              leaves a ball mark; dir: way of the ball, atan2(vx, vz)
//   arena.cheer(0..1)  arena.watch(ball or null)  arena.update(dt)
//   arena.place, arena.ambience, arena.surface    ids for the sound and the effects
//   arena.shade { x, z }                     how far a shadow falls per metre of height
//
// A place: window.SH_TENNIS_PLACES[id] = { label, surface: 'hard' | 'clay', ambience?, court: {
//     inner, outer, line                     css colours, as painted
//     halfX, halfZ                           how far the ground goes; walls stand outside it (9.2, 20)
//     light(x, z) -> [r, g, b]               light on the ground there, 1 is the colour as painted
//     mark, tile?                            colour of a ball mark; tile(ctx, size, rand): own grain
//     logo                                   0..1, how strongly the logos are painted
//     shadows: [[x, z, alpha], ...]          per lamp or sun: way of a shadow per metre of height, strength
//     sun: [x, y, z], lit, shade             light on chair and net posts: from where, colours [r, g, b]
//   }, build(THREE, { scene, renderer }) -> { update(dt, cheer 0..1), cheer(power), watch(ball or null) } }
//   Every entry of court has a default. SH_TENNIS_PLACE_KIT.place() gives the three functions.
//
// Drawn in this order without touching the depth buffer: ground, shadows, lines, marks, spots.
// Then everything solid stands on top of them, and nothing on the ground can flicker.
(function () {
  'use strict';

  const W = 4.115, L = 11.885, BOX = 6.4, POST = W + 0.914, NET = 0.914, NET_END = 1.07;
  const COURT = {
    inner: '#2f6fd0', outer: '#2b4f9c', line: '#ffffff', mark: '#0a1238', logo: 0.8, halfX: 9.2, halfZ: 20,
    light: () => [1, 1, 1], shadows: [[0, 0.5, 0.3]], sun: [0.3, 1, 0.4], lit: [1.06, 1.04, 1], shade: [0.46, 0.45, 0.68],
  };
  const FLAT = 'gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);';

  /** How high the net hangs, as in lib/2-ball.js: lowest in the middle, where a strap holds it. */
  const netAt = x => NET + (NET_END - NET) * Math.min(1, Math.abs(x) / POST);

  function createArena(THREE, { scene, renderer, place }) {
    const S = SH.stage3d, FAN = S.FAN, places = window.SH_TENNIS_PLACES || {}, has = id => Object.prototype.hasOwnProperty.call(places, id);
    const id = has(place) ? place : has('stadium') ? 'stadium' : Object.keys(places)[0], spec = places[id] || {}, court = { ...COURT, ...spec.court };
    const kit = window.SH_TENNIS_PLACE_KIT.create(THREE, scene), { BACK } = window.SH_TENNIS_PLACE_KIT, { floats, still } = kit;
    const around = spec.build ? spec.build(THREE, { scene, renderer }) : null, surface = spec.surface || 'hard';
    const raw = c => { const k = new THREE.Color(c).convertLinearToSRGB(); return [k.r, k.g, k.b]; };
    const main = court.shadows[0] || [0, 0, 0];
    let excite = 0, cheer = 0;

    /** A mesh from loose corners. Everything on the ground is blended, yet drawn among the solid things. */
    function lie(attributes, index, material, order) {
      const g = new THREE.BufferGeometry();
      for (const [name, [list, n]] of Object.entries(attributes)) g.setAttribute(name, floats(list, n));
      g.setIndex(index);
      if (order > 0) material.blending = THREE.CustomBlending;
      material.depthWrite = false;
      const m = still(new THREE.Mesh(g, material));
      m.renderOrder = BACK.court + order * 0.5;
      return m;
    }
    const quad = (idx, n) => idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);

    // --- The ground: colour and light per corner, times one small picture of the surface over and over.
    const TILE = surface === 'clay' ? 4 : 3;
    {
      const pos = [], tint = [], idx = [];
      const piece = (x0, x1, z0, z1, color) => {
        const c = raw(color), nx = Math.ceil((x1 - x0) / 1.4), nz = Math.ceil((z1 - z0) / 1.3), from = pos.length / 3;
        for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
          const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz, l = court.light(x, z);
          // Feet have worn the paint a little where the players stand
          const worn = 0.09 * Math.exp(-x * x / 5 - (Math.abs(z) - 12) * (Math.abs(z) - 12) / 2.2);
          pos.push(x, 0, z);
          for (let k = 0; k < 3; k++) tint.push((c[k] + worn) * l[k]);
          if (i && j) { const o = from + j * (nx + 1) + i; idx.push(o - nx - 2, o - 1, o, o - nx - 2, o, o - nx - 1); }
        }
      };
      const X = court.halfX, Z = court.halfZ;
      piece(-W, W, -L, L, court.inner);
      piece(-X, -W, -Z, Z, court.outer); piece(W, X, -Z, Z, court.outer);
      piece(-W, W, -Z, -L, court.outer); piece(-W, W, L, Z, court.outer);
      const mat = new THREE.ShaderMaterial({
        uniforms: {},
        vertexShader: `attribute vec3 tint; varying mediump vec3 vC; varying vec2 vUv; void main(){ vec3 p = position; vC = tint * 1.12; vUv = p.xz * ${1 / TILE}; ${FLAT} }`,
        fragmentShader: 'uniform sampler2D uMap; varying mediump vec3 vC; varying vec2 vUv; void main(){ mediump vec3 t = texture2D(uMap, vUv).rgb; gl_FragColor = vec4(vC * t, 1.0); }',
      });
      const t = kit.rawPicture(512, 512, ctx => { const rand = S.seeded(9); (court.tile || (surface === 'clay' ? clay : hard))(ctx, 512, rand); }, mat);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 2;                                       // fine grain: more costs time and shows nothing
      lie({ position: [pos, 3], tint: [tint, 3] }, idx, mat, 0);
    }

    // --- Logos on the ground behind each baseline and along the sides, for the one who looks from there
    if (court.logo) {
      const at = [], uv = [], idx = [], put = (x, z, w, h, turn, u0, u1) => {
        const c = Math.cos(turn), s = Math.sin(turn), n = at.length / 3;
        for (const [i, j] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) { const a = i * w / 2, b = j * h / 2; at.push(x + a * c + b * s, 0, z - a * s + b * c); uv.push(i < 0 ? u0 : u1, j > 0 ? 0 : 1); }
        quad(idx, n);
      };
      // Tall letters: they are read at a slant
      for (const [s, turn] of [[1, 0], [-1, Math.PI]]) { put(0, -s * 15.6, 6.4, 2.9, turn, 0, 1); put(s * 6.7, s * 7.2, 6.4, 1.7, turn + Math.PI / 2, 0, 1); put(-s * 6.7, s * 9.6, 6.4, 1.7, turn - Math.PI / 2, 0, 1); }
      const mat = new THREE.ShaderMaterial({
        uniforms: { uA: { value: court.logo } },
        vertexShader: `varying vec2 vUv; void main(){ vec3 p = position; vUv = uv; ${FLAT} }`,
        fragmentShader: 'uniform sampler2D uMap; uniform mediump float uA; varying vec2 vUv; void main(){ mediump vec4 c = texture2D(uMap, vUv); gl_FragColor = vec4(c.rgb, c.a * uA); }',
      });
      const t = kit.rawPicture(1024, 256, (ctx, art) => {
        if (!art.logo) return;
        const k = Math.min(980 / (art.logo.width || 980), 236 / (art.logo.height || 236)), w = art.logo.width * k, h = art.logo.height * k;
        ctx.drawImage(art.logo, 512 - w / 2, 128 - h / 2, w, h);
      }, mat);
      t.anisotropy = 8;
      lie({ position: [at, 3], uv: [uv, 2] }, idx, mat, 1);
    }

    // --- Shadows that never move: net, posts, chair and benches, thrown by each lamp
    {
      const pos = [], alpha = [], idx = [];
      // From a to b on the ground, away along the shadow: dark at the foot, lighter where it ends
      const cast = (ax, az, bx, bz, ha, hb) => {
        for (const [dx, dz, power] of court.shadows) {
          const n = pos.length / 3;
          pos.push(ax, 0, az, bx, 0, bz, ax + dx * ha, 0, az + dz * ha, bx + dx * hb, 0, bz + dz * hb);
          alpha.push(power, power, power * 0.75, power * 0.75);
          quad(idx, n);
        }
      };
      for (let i = 0; i < 8; i++) { const a = -POST + i * POST / 4, b = a + POST / 4; cast(a, 0, b, 0, netAt(a), netAt(b)); }
      // Wide things: a pool right under them, then the shadow of their outline across its way
      const stand = (x, z, w, d, high) => {
        const n = pos.length / 3;
        pos.push(x - w, 0, z - d, x + w, 0, z - d, x - w, 0, z + d, x + w, 0, z + d); alpha.push(0.24, 0.24, 0.24, 0.24); quad(idx, n);
        for (const [dx, dz, power] of court.shadows) {
          const long = Math.hypot(dx, dz) || 1, px = -dz / long, pz = dx / long, r = Math.abs(px) * w + Math.abs(pz) * d, o = pos.length / 3;
          pos.push(x - px * r, 0, z - pz * r, x + px * r, 0, z + pz * r, x - px * r + dx * high, 0, z - pz * r + dz * high, x + px * r + dx * high, 0, z + pz * r + dz * high);
          alpha.push(power, power, power * 0.35, power * 0.35);
          quad(idx, o);
        }
      };
      stand(-6.55, 0, 0.5, 0.5, 2.8);
      for (const s of [-1, 1]) { stand(-7.7, s * 3.1, 0.3, 0.95, 0.85); stand(-7.6, s * 4.45, 0.17, 0.4, 0.34); }
      lie({ position: [pos, 3], aA: [alpha, 1] }, idx, new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        vertexShader: `attribute float aA; varying mediump float vA; void main(){ vec3 p = position; vA = aA; ${FLAT} }`,
        fragmentShader: 'varying mediump float vA; void main(){ gl_FragColor = vec4(0.02, 0.02, 0.12, vA); }',
      }), 1.5);
    }

    // --- Lines. Their quads grow with the distance and the shader fades them by what they cover of a
    // pixel: from the other end they stay whole and still, where a painted line would crumble.
    {
      const pos = [], side = [], tint = [], idx = [], c = raw(court.line);
      const line = (x0, z0, x1, z1, half) => {
        const along = Math.abs(x1 - x0) > Math.abs(z1 - z0), len = along ? x1 - x0 : z1 - z0, n = Math.max(1, Math.ceil(Math.abs(len) / 2));
        for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
          const x = along ? x0 + len * i / n : x0, z = along ? z0 : z0 + len * i / n, l = court.light(x, z), from = pos.length / 3;
          pos.push(x, along ? 1 : 0, z);
          side.push(s, half);
          tint.push(c[0] * l[0], c[1] * l[1], c[2] * l[2]);
          if (i < n && s < 0) quad(idx, from);
        }
      };
      const T = 0.03, H = 0.035;
      for (const s of [-1, 1]) {
        line(-W, s * (L - 0.06), W, s * (L - 0.06), 0.06);
        line(s * (W - H), -L, s * (W - H), L, H);
        line(-W, s * BOX, W, s * BOX, H);
        line(0, s * (L - 0.1), 0, s * (L - 0.32), T);
      }
      line(0, -BOX, 0, BOX, H);
      lie({ position: [pos, 3], aSide: [side, 2], tint: [tint, 3] }, idx, new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        vertexShader: `attribute vec2 aSide; attribute vec3 tint; varying float vD, vHalf; varying mediump vec3 vC;
          void main(){
            vec3 p = position; float across = p.y; p.y = 0.0; vC = tint; vHalf = aSide.y;
            // About 1.5 pixels of a 720 line picture, more where the ground is seen at a slant
            float far = distance(cameraPosition, p), grow = far * 0.0016 * mix(1.0, far / max(1.0, cameraPosition.y), across), w = aSide.y + grow * 1.6;
            vD = aSide.x * w; if (across > 0.5) p.z += vD; else p.x += vD;
            ${FLAT} }`,
        fragmentShader: `varying float vD, vHalf; varying mediump vec3 vC;
          void main(){ float px = fwidth(vD), k = max(vHalf, px * 0.55), a = 1.0 - smoothstep(k - px * 0.5, k + px * 0.5, abs(vD));
            gl_FragColor = vec4(vC, a * max(0.55, vHalf / k)); }`,
      }), 2);
    }

    // --- Ball marks: a fixed number, the oldest is used again
    const MARKS = 20, marks = new Float32Array(MARKS * 4).fill(-999), slide = new Float32Array(MARKS * 2), clock = { value: 0 };
    const markG = new THREE.InstancedBufferGeometry();
    markG.setAttribute('position', floats([-1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, 1], 3));
    markG.setIndex([0, 2, 1, 1, 2, 3]);
    markG.instanceCount = MARKS;
    const aMark = new THREE.InstancedBufferAttribute(marks, 4), aSlide = new THREE.InstancedBufferAttribute(slide, 2);
    markG.setAttribute('aMark', aMark);
    markG.setAttribute('aSlide', aSlide);
    let nextMark = 0;
    const lasts = surface === 'clay' ? 40 : 9;
    still(new THREE.Mesh(markG, new THREE.ShaderMaterial({
      depthWrite: false, blending: THREE.CustomBlending,
      uniforms: { uNow: clock, uInk: { value: new THREE.Vector3(...raw(court.mark)) } },
      vertexShader: `attribute vec4 aMark; attribute vec2 aSlide; uniform float uNow; uniform vec3 uInk; varying mediump vec2 vP; varying mediump vec4 vC;
        void main(){ float age = uNow - aMark.z, a = clamp((${lasts.toFixed(1)} - age) * 0.4, 0.0, 1.0) * step(0.0, age);
          vP = position.xz; vC = vec4(mix(vec3(${surface === 'clay' ? '1.0, 0.95, 0.86' : '1.0, 0.32, 0.3'}), uInk, aMark.w), a * mix(0.85, ${surface === 'clay' ? 0.62 : 0.42}, aMark.w));
          vec2 q = position.xz * vec2(0.085, 0.19) * step(0.001, a); vec3 p = vec3(aMark.x + q.x * aSlide.y + q.y * aSlide.x, 0.0, aMark.y - q.x * aSlide.x + q.y * aSlide.y); ${FLAT} }`,
      fragmentShader: 'varying mediump vec2 vP; varying mediump vec4 vC; void main(){ mediump float d = dot(vP, vP); gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(1.0, 0.35, d)); }',
    }))).renderOrder = BACK.court + 1.5;

    // --- Net: a mesh of cord that turns into a thin veil far away, so the ball is seen through it
    {
      const pos = [], uv = [], idx = [], N = 16;
      for (let i = 0; i <= N; i++) { const x = -POST + i * POST * 2 / N; for (const y of [0.02, netAt(x) - 0.03]) { pos.push(x, y, 0); uv.push((x + POST) / 1.0, y / 0.25); } if (i < N) quad(idx, i * 2); }
      const g = new THREE.BufferGeometry(), mat = new THREE.ShaderMaterial({
        uniforms: {}, side: THREE.DoubleSide, transparent: true, depthWrite: false,
        vertexShader: `varying vec2 vUv; void main(){ vec3 p = position; vUv = uv; ${FLAT} }`,
        fragmentShader: 'uniform sampler2D uMap; varying vec2 vUv; void main(){ gl_FragColor = texture2D(uMap, vUv); }',
      });
      mat.forceSinglePass = true;
      g.setAttribute('position', floats(pos, 3)); g.setAttribute('uv', floats(uv, 2)); g.setIndex(idx);
      const t = kit.rawPicture(256, 64, ctx => {
        ctx.fillStyle = 'rgba(12, 16, 44, 0.16)'; ctx.fillRect(0, 0, 256, 64);
        ctx.strokeStyle = 'rgba(14, 18, 46, 0.95)'; ctx.lineWidth = 3;
        for (let k = 0; k <= 16; k++) { ctx.beginPath(); ctx.moveTo(k * 16, 0); ctx.lineTo(k * 16, 64); ctx.stroke(); if (k < 5) { ctx.beginPath(); ctx.moveTo(0, k * 16); ctx.lineTo(256, k * 16); ctx.stroke(); } }
      }, mat);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      still(new THREE.Mesh(g, mat)).renderOrder = 2;
    }

    // --- Solid things of the court, one mesh
    const sun = new THREE.Vector3(...court.sun).normalize(), step = THREE.MathUtils.smoothstep;
    const m = kit.solid(n => { const k = step(n.dot(sun), -0.2, 0.85); return court.lit.map((l, i) => court.shade[i] + (l - court.shade[i]) * k); });
    const STEEL = '#39467e', DEEP = '#18224e', WHITE = '#f8fafc';
    for (let i = 0; i < 12; i++) {                            // the band on top, following the curve
      const a = -POST + i * POST / 6, b = a + POST / 6, ya = netAt(a), yb = netAt(b);
      m.box((a + b) / 2, (ya + yb) / 2 - 0.045, 0, POST / 6 + 0.01, 0.075, 0.035, WHITE, { r: [0, 0, Math.atan2(yb - ya, b - a)] });
    }
    m.box(0, 0, 0, 0.06, NET - 0.03, 0.04, WHITE);
    for (const s of [-1, 1]) { m.tube(s * POST, 0, 0, 0.055, 0.055, NET_END + 0.06, STEEL, 8); m.ball(s * POST, NET_END + 0.08, 0, 0.07, FAN[s < 0 ? 0 : 2]); m.box(s * POST, 0.5, 0.08, 0.12, 0.2, 0.1, DEEP); }
    // The umpire's chair looks along the net
    m.at(-6.55, 0, 0, 0);
    for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(a * 0.36, 0, b * 0.38, 0.06, 1.7, 0.06, STEEL, { r: [b * 0.06, 0, -a * 0.06] });
    for (let k = 0; k < 4; k++) m.box(0.42 - k * 0.02, 0.3 + k * 0.36, 0, 0.09, 0.04, 0.72, WHITE);
    m.box(0, 1.66, 0, 0.9, 0.09, 0.86, FAN[3]); m.box(-0.4, 1.7, 0, 0.07, 0.85, 0.86, FAN[3]);
    for (const b of [-1, 1]) m.box(0.02, 1.95, b * 0.43, 0.75, 0.05, 0.07, STEEL);
    m.box(0, 0.62, 0.45, 0.6, 0.5, 0.03, DEEP); m.box(0, 0.62, -0.45, 0.6, 0.5, 0.03, DEEP);
    // Benches with towels, bags and bottles
    for (const s of [-1, 1]) {
      const own = FAN[s < 0 ? 1 : 0];
      m.at(-7.7, 0, s * 3.1);
      m.box(0, 0.4, 0, 0.5, 0.07, 1.9, WHITE); m.box(-0.24, 0.55, 0, 0.06, 0.4, 1.9, WHITE);
      for (const b of [-1, 1]) m.box(0, 0, b * 0.8, 0.44, 0.4, 0.07, STEEL);
      m.box(0.02, 0.475, s * -0.5, 0.56, 0.03, 0.42, own); m.box(0.27, 0.2, s * -0.5, 0.03, 0.3, 0.42, own);
      m.box(0.1, 0, s * 1.35, 0.34, 0.34, 0.8, DEEP); m.box(0.1, 0.34, s * 1.35, 0.1, 0.03, 0.6, own);
      m.tube(0.45, 0, s * 0.2, 0.045, 0.045, 0.24, FAN[2], 6);
    }
    m.at(0, 0, 0).build();
    const look = { shirts: FAN, lit: court.lit, shade: court.shade }, KID = { shirt: FAN[0], legs: '#1c2450', calm: true };
    kit.people([
      { at: [-6.6, 1.75, 0], turn: Math.PI / 2, sit: true, size: 1.08, shirt: WHITE, legs: '#1c2450', calm: true },
      { ...KID, at: [-5.5, 0, 0.55], turn: Math.PI / 2, size: 0.82 }, { ...KID, at: [5.6, 0, -0.55], turn: -Math.PI / 2, size: 0.82 },
    ], look);
    const back = court.halfZ - 0.7, kids = [];
    for (const x of [-1, 1]) for (const z of [-1, 1]) kids.push({ ...KID, at: [x * 5.6, 0, z * back], turn: z > 0 ? Math.PI : 0, size: 0.95 });
    kit.people(kids, { ...look, far: true, split: 8 });

    const blob = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    /** A soft dark spot lying on the ground: under a ball or a player. It never covers anything that stands. */
    function spot(size, alpha) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uA: { value: alpha } }, depthWrite: false, blending: THREE.CustomBlending,
        vertexShader: 'varying mediump vec2 vP; void main(){ vP = position.xz * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform mediump float uA; varying mediump vec2 vP; void main(){ mediump float a = max(0.0, 1.0 - dot(vP, vP)); gl_FragColor = vec4(0.02, 0.02, 0.1, uA * a * (2.0 - a)); }',
      });
      // Works like a plain material: spot.material.opacity = 0..1
      Object.defineProperty(mat, 'opacity', { get: () => mat.uniforms.uA.value, set: v => { mat.uniforms.uA.value = v; } });
      const mesh = new THREE.Mesh(blob, mat);
      mesh.scale.setScalar(size);
      mesh.renderOrder = BACK.court + 2;
      scene.add(mesh);
      return mesh;
    }

    // The first picture is made behind the loading text, so everything is drawn in it once, also what is
    // hidden: a shader is finished by its first draw, and that must not come in the middle of a rally.
    const hidden = [], culled = [];
    scene.onBeforeRender = () => scene.traverse(o => {
      if (!o.visible) { hidden.push(o); o.visible = true; }
      if (!o.isMesh) return;
      if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
      // Seen from both sides in one go: in two, three.js looks up the shader again each time.
      const mat = o.material;
      if (mat.transparent && mat.side === THREE.DoubleSide && !mat.forceSinglePass) { mat.forceSinglePass = true; mat.needsUpdate = true; }
    });
    scene.onAfterRender = () => {
      for (const o of hidden) o.visible = false;
      for (const o of culled) o.frustumCulled = true;
      hidden.length = culled.length = 0;
      scene.onBeforeRender = scene.onAfterRender = () => {};
    };

    const common = kit.place();
    return {
      spot, surface, place: id, ambience: spec.ambience || id, shade: { x: main[0], z: main[1] },
      bounce(x, z, good, dir) {
        const n = nextMark, d = dir || 0;
        nextMark = (n + 1) % MARKS;
        aMark.setXYZW(n, x, z, clock.value, good === false ? 0 : 1);
        aSlide.setXY(n, Math.sin(d), Math.cos(d));
        aMark.needsUpdate = aSlide.needsUpdate = true;
      },
      watch(ball) { common.watch(ball); if (around && around.watch) around.watch(ball); },
      /** 0..1: how much the crowd gets up. It settles by itself. */
      cheer(v) { excite = Math.max(excite, v); if (around && around.cheer) around.cheer(v); },
      update(dt) {
        clock.value += dt;
        excite = Math.max(0, excite - dt * 0.4);
        cheer += (Math.min(1, excite) - cheer) * Math.min(1, dt * 7);
        common.update(dt, cheer);
        if (around) around.update(dt, cheer);
      },
    };
  }

  /** Fine sand in the paint of a hard court. Light grey: it is multiplied with the colour. */
  function hard(ctx, size, rand) {
    ctx.fillStyle = '#e4e4e8'; ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 60; i++) { const x = rand() * size, y = rand() * size, r = 20 + rand() * 60, g = ctx.createRadialGradient(x, y, 0, x, y, r), a = rand() < 0.5 ? '40, 34, 90' : '255, 255, 255'; g.addColorStop(0, `rgba(${a}, 0.03)`); g.addColorStop(1, `rgba(${a}, 0)`); ctx.fillStyle = g; for (const u of [-size, 0, size]) for (const w of [-size, 0, size]) { ctx.save(); ctx.translate(u, w); ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore(); } }
    for (let i = 0; i < 6200; i++) { const v = rand(); ctx.fillStyle = v < 0.55 ? `rgba(24, 24, 64, ${0.08 + rand() * 0.16})` : `rgba(255, 255, 255, ${0.1 + rand() * 0.2})`; ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 2, 1 + rand() * 2); }
  }

  /** Clay as the drag net leaves it: long soft strokes and loose grains. */
  function clay(ctx, size, rand) {
    ctx.fillStyle = '#e4e0dc'; ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 90; i++) { const x = rand() * size, w = 2 + rand() * 9; ctx.fillStyle = rand() < 0.5 ? 'rgba(90, 30, 10, 0.05)' : 'rgba(255, 244, 226, 0.09)'; ctx.fillRect(x, 0, w, size); ctx.fillRect(x - size, 0, w, size); }
    for (let i = 0; i < 6500; i++) { ctx.fillStyle = rand() < 0.6 ? `rgba(80, 26, 10, ${0.06 + rand() * 0.14})` : `rgba(255, 236, 210, ${0.12 + rand() * 0.25})`; ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 2.4, 1 + rand() * 2.4); }
  }

  window.SH_TENNIS_ARENA = { createArena };
})();
