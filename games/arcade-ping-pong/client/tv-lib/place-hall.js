// Small Hours Ping Pong: the arena. A glossy red floor with the name in huge letters, lit boards, a
// crowd on four stands that sits, claps and gets on its feet, a bowl of people in the dark behind it,
// and a light rig that wakes up with them. The same from both ends. A place for lib/arena.js.
// Made for an Android TV chip that draws it twice: what never moves is merged, what moves does so in
// a vertex shader, and nothing blinks: lights only swell and sweep.
(function () {
  'use strict';

  const RED = '#a00d25', NIGHT = 0x070a1a, WALL_X = 4.1, WALL_Z = 5.6, WALL_H = 0.82, PANEL = 2.05;
  const places = window.SH_PONG_PLACES = window.SH_PONG_PLACES || {};
  const TAU = Math.PI * 2;

  // Every person is one instance. `kind`: x says what it is (0 skin, 1 shirt, 2 hair, 3 dark), y how it
  // moves (0 body, 1 head, 2 and 3 arms).
  const CROWD_VERT = `attribute vec3 tint, aShirt, aSkin, aHair; attribute float aBeat; uniform float uTime, uCheer; uniform vec3 uWatch, uWash; varying mediump vec3 vC;
    vec2 spin(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }
    void main(){
      vec3 p = position, n = normal; float other = fract(aBeat * 7.31), t = uTime * (6.0 + other * 3.0) + aBeat * 40.0;
      float up = smoothstep(0.05 + aBeat * 0.5, 0.35 + aBeat * 0.5, uCheer);
      vec3 seat = instanceMatrix[3].xyz, ahead = normalize(instanceMatrix[2].xyz), side = normalize(instanceMatrix[0].xyz);
      if (tint.y > 0.5 && tint.y < 1.5) {
        vec3 to = uWatch - seat; to.y = 0.0; to = normalize(to);
        vec2 look = vec2(dot(to, side), dot(to, ahead)); if (look.y < 0.3) look = vec2(sign(look.x) * 0.954, 0.3);
        p.xz = vec2(p.x * look.y + p.z * look.x, p.z * look.y - p.x * look.x); n.xz = vec2(n.x * look.y + n.z * look.x, n.z * look.y - n.x * look.x);
      } else if (tint.y > 1.5) {
        float s = tint.y > 2.5 ? 1.0 : -1.0; vec3 joint = vec3(0.17 * s, 0.4, 0.0); p -= joint;
        float wild = up * step(0.35, other), clap = up * (1.0 - step(0.35, other));
        float out_ = mix(mix(-0.25, 2.65 + 0.3 * sin(t), wild), -0.42 + 0.2 * sin(t * 1.6), clap), fore = mix(mix(1.0, 0.1, wild), 1.75, clap);
        p.xy = spin(p.xy, out_ * s); n.xy = spin(n.xy, out_ * s); p.yz = spin(p.yz, -fore); n.yz = spin(n.yz, -fore); p += joint;
      }
      p.y += up * (0.27 + 0.1 * abs(sin(t * 0.8)) * uCheer) + sin(uTime * 1.3 + aBeat * 60.0) * 0.006;
      p.x += sin(t * 0.4) * 0.05 * up * p.y;
      vec4 w = instanceMatrix * vec4(p, 1.0); vec3 nn = normalize(mat3(instanceMatrix) * n);
      vec3 lamp = normalize(vec3(-w.x * 0.8, 3.4, -w.z * 0.8));
      float lit = (0.1 + 0.5 * max(0.0, dot(nn, lamp)) + 0.08 * max(0.0, nn.y)) * (1.18 - 0.24 * seat.y) * (0.72 + 0.68 * uCheer);
      vec3 c = tint.x < 0.5 ? aSkin : tint.x < 1.5 ? aShirt : tint.x < 2.5 ? aHair : vec3(0.012, 0.014, 0.035);
      c = c * lit + uWash * (0.25 + 0.75 * max(0.0, nn.y)) * (0.02 + 0.09 * uCheer);
      vC = pow(c, vec3(0.4545)); gl_Position = projectionMatrix * viewMatrix * w; }`;

  // Beams and lamp glows are flat pieces that turn to the eye. `aux`: seed, length (0 = a glow), lean, size.
  const LIGHT_VERT = `attribute vec4 aux; attribute vec3 tint; uniform float uTime, uCheer; varying mediump vec2 vP; varying mediump vec4 vC;
    void main(){
      vec3 eye = normalize(cameraPosition - position), at = position; vP = uv;
      float clear = smoothstep(2.5, 7.0, distance(cameraPosition, position));      // never in the eye of a flying camera
      if (aux.y > 0.0) {
        float a = aux.z + sin(uTime * 0.31 + aux.x * 6.3) * 0.16 + uCheer * sin(uTime * 1.15 + aux.x * 9.0) * 0.5;
        vec3 dir = normalize(vec3(sin(a), cos(a), 0.0));
        at += dir * aux.y * uv.y + normalize(cross(dir, eye)) * uv.x * mix(0.05, aux.w, uv.y);
        vC = vec4(tint, (0.2 + 0.7 * uCheer) * clear);
      } else {
        vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), eye));
        at += (x * uv.x + cross(eye, x) * uv.y) * aux.w * (1.0 + 0.3 * uCheer);
        vC = vec4(tint, (0.6 + 0.3 * uCheer) * clear);
      }
      vP.x += aux.y > 0.0 ? 0.0 : 4.0;
      gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0); }`;
  const LIGHT_FRAG = `precision mediump float; varying vec2 vP; varying vec4 vC;
    void main(){ float a;
      if (vP.x > 2.0) { a = max(0.0, 1.0 - length(vec2(vP.x - 4.0, vP.y))); a = a * a * (1.0 + 2.0 * a * a); }
      else { a = 1.0 - vP.x * vP.x; float fade = 1.0 - vP.y; a *= a * fade * fade; }
      gl_FragColor = vec4(vC.rgb, a * vC.a); }`;

  function build(THREE, { scene, renderer }) {
    const S = SH.stage3d, FAN = S.FAN, rand = S.seeded(7), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const time = { value: 0 }, cheer = { value: 0 }, watching = new THREE.Vector3(0, 1, 0), wash = new THREE.Color(), fans = FAN.map(c => new THREE.Color(c));
    scene.background = new THREE.Color(NIGHT);
    scene.fog = null;
    /** Pictures in screen colours: the shaders below pass them on as they are. */
    const picture = (w, h, draw) => { const t = S.canvasTexture(THREE, w, h, draw); t.anisotropy = aniso; t.colorSpace = THREE.NoColorSpace; return t; };
    const shaded = (map, uniforms, more) => { const m = new THREE.ShaderMaterial({ uniforms: { uMap: { value: map }, uTime: time, uCheer: cheer, ...uniforms }, ...more }); m.map = map; return m; };   // map: so that SH.stage3d.dispose frees it
    const add = (geo, mat, order) => { const m = new THREE.Mesh(geo, mat); m.renderOrder = order || 0; m.matrixAutoUpdate = false; scene.add(m); return m; };
    const words = (ctx, text, x, y, size, color) => { ctx.font = `700 ${size}px Fredoka, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color; ctx.fillText(text, x, y); };
    const logo = (ctx, art, x, y, w) => { if (art.logo) ctx.drawImage(art.logo, x, y, w, w * (art.logo.height / art.logo.width || 0.23)); };

    // --- The floor: painted once, turned half around for the other end so both can read it. Four spots
    // of light wander over it, on the outside: the ball and the table stay in the white light.
    const FW = WALL_X * 2, FL = WALL_Z * 2;
    const floorTex = picture(1125, 1536, ctx => {
      const brush = S.seeded(3);
      ctx.save();
      ctx.scale(1125 / FW, 1536 / FL);
      ctx.translate(FW / 2, FL / 2);
      ctx.fillStyle = RED;
      ctx.fillRect(-FW / 2, -FL / 2, FW, FL);
      for (const half of [0, Math.PI]) {
        ctx.save();
        ctx.rotate(half);
        for (let i = 0; i < 26; i++) {
          ctx.save();
          ctx.translate((brush() - 0.5) * FW, -brush() * FL / 2);
          ctx.rotate(-0.35 + (brush() - 0.5) * 0.3);
          ctx.fillStyle = brush() < 0.6 ? 'rgba(70, 0, 22, 0.16)' : 'rgba(255, 92, 92, 0.12)';
          ctx.fillRect(-1.4, -0.12, 1.4 + brush() * 2.4, 0.08 + brush() * 0.3);
          ctx.restore();
        }
        // The name along the side of the table, drawn in lines
        ctx.translate(2.72, 0);
        ctx.rotate(Math.PI / 2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.font = '700 1.75px Fredoka, system-ui, sans-serif';
        ctx.scale(10 / (ctx.measureText('smallhours').width || 8), 1.25);
        for (const [color, wide] of [['#f3dfe4', 0.13], [RED, 0.08], ['#f3dfe4', 0.022]]) { ctx.strokeStyle = color; ctx.lineWidth = wide; ctx.strokeText('smallhours', 0, 0); }
        ctx.restore();
      }
      // Lamps above the table: bright in the middle, dark towards the boards
      const g = ctx.createRadialGradient(0, 0, 0.9, 0, 0, 6.6);
      g.addColorStop(0, 'rgba(255, 190, 150, 0.2)');
      g.addColorStop(0.3, 'rgba(120, 20, 40, 0.06)');
      g.addColorStop(0.55, 'rgba(14, 6, 34, 0.46)');
      g.addColorStop(1, 'rgba(6, 6, 26, 0.84)');
      ctx.fillStyle = g;
      ctx.fillRect(-FW / 2, -FL / 2, FW, FL);
      ctx.restore();
    });
    const spots = fans.map(() => new THREE.Vector3());
    add(new THREE.PlaneGeometry(FW, FL).rotateX(-Math.PI / 2), shaded(floorTex, { uSpots: { value: spots }, uInk: { value: FAN.map(c => new THREE.Color(c).convertLinearToSRGB()) } }, {
      vertexShader: 'varying highp vec2 vUv; varying mediump vec2 vP; void main(){ vUv = uv; vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision mediump float; uniform sampler2D uMap; uniform vec3 uSpots[4], uInk[4]; varying highp vec2 vUv; varying vec2 vP;
        void main(){ vec3 c = texture2D(uMap, vUv).rgb, s = vec3(0.0);
        for (int i = 0; i < 4; i++) { vec2 d = vP - uSpots[i].xy; s += uInk[i] * (1.0 - smoothstep(0.55, 1.1, dot(d, d))) * uSpots[i].z; }
        gl_FragColor = vec4(c * (1.0 + s) + s * 0.16, 1.0); }`,
    }), -3);

    // --- Boards around the floor and screens over the stands: one picture, one mesh.
    const boardTex = picture(2048, 512, (ctx, art) => {
      [['#0e1430', 1], ['#4b2a8c', 0], ['#17286b', 1], ['#0e1430', 0]].forEach(([color, name], i) => {
        const x = i * 512, g = ctx.createLinearGradient(0, 308, 0, 512);
        g.addColorStop(0, color);
        g.addColorStop(1, '#090c1f');
        ctx.fillStyle = g;
        ctx.fillRect(x, 308, 512, 204);
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, 308, 512, 204);
        ctx.clip();
        ctx.globalAlpha = name ? 0.22 : 0.45;
        FAN.forEach((f, n) => { ctx.save(); ctx.fillStyle = f; ctx.translate(x + (name ? 386 : 366) + n * 34, 540); ctx.rotate(0.45); ctx.fillRect(0, -300, 17, 320); ctx.restore(); });
        // No red board: the rival's red and black rubber has to show. Not quite white, so the ball stays the brightest thing in front of them
        ctx.globalAlpha = 0.8;
        if (name) logo(ctx, art, x + 62, 360, 388); else words(ctx, 'Ping Pong', x + 200, 406, 70, '#e6eaf8');
        ctx.restore();
      });
      S.drawFanStrip(ctx, 0, 498, 2048, 14, 4);
      ctx.fillStyle = '#0c1433';
      ctx.fillRect(0, 0, 2048, 304);
      FAN.forEach((f, n) => { ctx.fillStyle = f; ctx.globalAlpha = 0.85; for (const x of [560, 1230]) { ctx.save(); ctx.translate(x + n * 38, 320); ctx.rotate(0.42); ctx.fillRect(0, -360, 24, 400); ctx.restore(); } });
      ctx.globalAlpha = 1;
      logo(ctx, art, 50, 66, 480);
      words(ctx, tr('First to 11'), 290, 236, 58, '#facc15');
      if (art.mark) { const h = 250, w = h * (art.mark.width / art.mark.height || 1); ctx.drawImage(art.mark, 1010 - w / 2, 24, w, h); }
      words(ctx, 'Ping Pong', 1690, 152, 128, '#f8fafc');
    });
    boardTex.wrapS = THREE.RepeatWrapping;
    const pos = [], uvs = [], low = [], lowUv = [], sheen = [];
    /** A flat upright piece from a to b, seen from the side where a is on the left. */
    function upright(a, b, y0, y1, u0, u1, v0, v1, mirrored) {
      const p = [[...a, y0, u0, v0], [...b, y0, u1, v0], [...b, y1, u1, v1], [...a, y0, u0, v0], [...b, y1, u1, v1], [...a, y1, u0, v1]];
      for (const [x, z, y, u, v] of p) { pos.push(x, y, z); uvs.push(u, v); }
      if (mirrored) for (const k of [0, 2, 1, 3, 5, 4]) { const [x, z, y, u, v] = p[k]; low.push(x, -y, z); lowUv.push(u, v); sheen.push(1 - y / WALL_H); }
    }
    const wall = (a, b, from) => upright(a, b, 0, WALL_H, from, from + Math.hypot(a[0] - b[0], a[1] - b[1]) / PANEL / 4, 0, 0.398, true);
    wall([-WALL_X, -WALL_Z], [WALL_X, -WALL_Z], 0);
    wall([WALL_X, WALL_Z], [-WALL_X, WALL_Z], 0);
    wall([-WALL_X, WALL_Z], [-WALL_X, -WALL_Z], 0);
    wall([WALL_X, -WALL_Z], [WALL_X, WALL_Z], 0);
    for (const s of [1, -1]) {
      const screen = (x0, x1, z0, z1, y0, y1, u0, u1) => upright([s * x0, s * z0], [s * x1, s * z1], y0, y1, u0, u1, 0.41, 0.995);
      screen(-7.5, -4.7, -7.5, -8.9, 2.75, 3.85, 0.012, 0.392);
      screen(4.7, 7.5, -8.9, -7.5, 2.75, 3.85, 0.62, 1);
      screen(-1.0, 1.0, -9, -9, 3.6, 4.75, 0.385, 0.602);
    }
    const flat = (p, u) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); return g; };
    // With the crowd a band of light runs along the boards
    add(flat(pos, uvs), shaded(boardTex, {}, {
      vertexShader: 'varying highp vec2 vUv; varying highp float vRun; void main(){ vUv = uv; vRun = position.x - position.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision mediump float; uniform sampler2D uMap; uniform highp float uTime; uniform float uCheer; varying highp vec2 vUv; varying highp float vRun;
        void main(){ float run = 0.5 + 0.5 * sin(vRun * 1.1 - uTime * 4.0); gl_FragColor = vec4(texture2D(uMap, vUv).rgb * (1.0 + uCheer * run * run * 0.55), 1.0); }`,
    }));
    // Their shine in the floor: only where it is seen, added on top of the floor and under all else
    const shineGeo = flat(low, lowUv);
    shineGeo.setAttribute('sheen', new THREE.Float32BufferAttribute(sheen, 1));
    add(shineGeo, shaded(boardTex, {}, {
      blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
      vertexShader: 'attribute float sheen; varying highp vec2 vUv; varying mediump float vS; void main(){ vUv = uv; vS = sheen; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'precision mediump float; uniform sampler2D uMap; varying highp vec2 vUv; varying float vS; void main(){ gl_FragColor = vec4(texture2D(uMap, vUv).rgb * (0.1 + 0.42 * vS), 1.0); }',
    }), -2);

    // --- Solid pieces, merged: stands, towers, the rig, cameras
    const set = new THREE.Group(), lam = c => new THREE.MeshLambertMaterial({ color: c }), lamp = c => new THREE.MeshBasicMaterial({ color: c });
    const box = (w, h, d, mat, x, y, z, turn) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.y = turn || 0; set.add(m); return m; };
    const tierA = lam('#141b3d'), tierB = lam('#0e1430'), steel = lam('#2a3358'), dark = lam('#0b0f22'), bright = lamp('#fff3da'), inks = FAN.map(lamp), stands = [];
    function stand(length, x, z, nx, nz) {
      const seats = [[], []];                             // the half to the left and to the right
      for (let r = 0; r < 4; r++) {
        const off = 0.55 + r * 0.72, h = 0.32 + r * 0.42, cx = x + nx * off, cz = z + nz * off;
        box(nx ? 0.72 : length, h, nx ? length : 0.72, r % 2 ? tierA : tierB, cx, h / 2, cz);
        for (let k = -length / 2 + 0.4 + (r % 2) * 0.2; k < length / 2 - 0.3; k += 0.58) {
          if (rand() < 0.06) continue;
          const j = k + (rand() - 0.5) * 0.12;
          seats[nx && k > 0 ? 1 : 0].push({ x: cx + (nz ? j : 0), y: h, z: cz + (nx ? j : 0), s: 1.2 + rand() * 0.22, turn: Math.atan2(-nx, -nz) });
        }
      }
      stands.push(...seats.filter(list => list.length));
    }
    stand(9.4, 0, -WALL_Z, 0, -1); stand(9.4, 0, WALL_Z, 0, 1);
    stand(10.4, -WALL_X, 0, -1, 0); stand(10.4, WALL_X, 0, 1, 0);
    const lights = [];                                    // [x, y, z, colour, length, lean, size]
    for (const s of [-1, 1]) {
      // The lamps over the table
      box(0.1, 0.1, 9, steel, s * 2.5, 4.6, 0);
      box(5.1, 0.1, 0.1, steel, 0, 4.6, s * 4.3);
      for (const z of [-3.6, -1.2, 1.2, 3.6]) { box(0.3, 0.16, 0.6, steel, s * 2.5, 4.46, z); box(0.22, 0.03, 0.5, bright, s * 2.5, 4.37, z); lights.push([s * 2.5, 4.32, z, '#ffdca0', 0, 0, 0.7]); }
      // A bar of lamps behind each end, and beams that rise behind the last row
      box(9.6, 0.07, 0.07, steel, 0, 3.42, s * 8.75); box(9.6, 0.07, 0.07, steel, 0, 3.16, s * 8.75);
      for (let k = -8; k <= 8; k++) box(0.04, 0.3, 0.04, steel, k * 0.59, 3.29, s * 8.75).rotation.z = k % 2 ? 0.75 : -0.75;
      for (const x of [-4.1, -2.9, -1.7, 1.7, 2.9, 4.1]) { box(0.2, 0.2, 0.16, dark, x, 3.06, s * 8.68); box(0.13, 0.13, 0.02, bright, x, 3.04, s * 8.59); lights.push([x, 3.04, s * 8.5, '#ffe3b4', 0, 0, 0.42]); }
      [-4.4, -3.1, -1.9, 1.9, 3.1, 4.4].forEach((x, i) => lights.push([x, 1.9, s * 9.1, FAN[i % 4], 6, x * 0.1, 0.75]));
      for (const e of [-1, 1]) {
        // A tower of light in each corner
        const x = e * 5.15, z = s * 6.6, turn = Math.atan2(-e, -s);
        box(0.62, 2.3, 0.5, dark, x, 1.15, z, turn);
        FAN.forEach((_, n) => box(0.09, 1.9, 0.03, inks[n], x - Math.sin(turn) * -0.26 + Math.cos(turn) * (n - 1.5) * 0.13, 1.25, z + Math.cos(turn) * 0.26 - Math.sin(turn) * (n - 1.5) * 0.13, turn));
        box(0.5, 0.22, 0.3, steel, x, 2.4, z, turn);
        lights.push([x - e * 0.2, 2.45, z - s * 0.2, FAN[(e + 1) + (s + 1) / 2], 0, 0, 0.5], [x, 2.45, z, FAN[(e + 1) + (s + 1) / 2], 5, -e * 0.45, 0.6]);
        // A camera on its stand
        const cx = e * 3.55, cz = s * 5.0;
        for (const a of [0, 1, 2]) { const leg = box(0.035, 1.0, 0.035, steel, cx + Math.sin(a * TAU / 3) * 0.16, 0.48, cz + Math.cos(a * TAU / 3) * 0.16); leg.rotation.set(-Math.cos(a * TAU / 3) * 0.32, 0, Math.sin(a * TAU / 3) * 0.32); }
        box(0.2, 0.22, 0.42, dark, cx, 1.08, cz, turn);
        box(0.13, 0.13, 0.14, steel, cx - e * 0.17, 1.08, cz - s * 0.17, turn);
        box(0.05, 0.03, 0.05, inks[2], cx, 1.21, cz, turn);
      }
    }
    const solid = SH.toon.merge(THREE, set, SH.toon.paintMaterial(THREE)).children[0];
    SH.toon.lightOnce(THREE, solid.geometry);
    add(solid.geometry, solid.material);

    // --- The bowl: a ring of light and rows of people in the dark all around
    const bowlTex = picture(1024, 512, (ctx, art) => {
      const g = ctx.createLinearGradient(0, 0, 0, 512), pick = S.seeded(11);
      g.addColorStop(0, '#070a1a');
      g.addColorStop(0.75, '#141b45');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 1024, 512);
      for (let row = 0; row < 8; row++) {
        const y = 60 + row * 46, near = row / 7;
        ctx.fillStyle = `rgba(4, 6, 18, ${0.35 + near * 0.2})`;
        ctx.fillRect(0, y + 26, 1024, 20);
        for (let x = (row % 2) * 17; x < 1024; x += 34) {
          if (pick() < 0.12 || (x > 480 && x < 545)) continue;
          const px = x + 12 + pick() * 9, l = 17 + near * 15 + pick() * 9, hue = [205, 255, 350, 45, 228, 228][Math.floor(pick() * 6)];
          ctx.fillStyle = `hsl(${hue}, 38%, ${l}%)`;
          ctx.beginPath(); ctx.ellipse(px, y + 32, 13, 18, 0, Math.PI, TAU); ctx.fill();
          ctx.fillStyle = `hsl(${18 + pick() * 14}, 34%, ${l + 6 - pick() * 12}%)`;
          ctx.beginPath(); ctx.arc(px, y + 8, 8, 0, TAU); ctx.fill();
        }
      }
      ctx.fillStyle = '#0b1230';
      ctx.fillRect(0, 440, 1024, 72);
      S.drawFanStrip(ctx, 0, 436, 1024, 5, 2);
      ctx.globalAlpha = 0.62;
      logo(ctx, art, 150, 454, 210);
      words(ctx, 'Ping Pong', 768, 480, 44, '#c9d2f5');
      ctx.globalAlpha = 1;
    });
    bowlTex.wrapS = THREE.RepeatWrapping;
    const bowl = new THREE.CylinderGeometry(13.4, 11, 5.6, 36, 1, true), ring = bowl.attributes.uv;
    for (let i = 0; i < ring.count; i++) ring.setX(i, (1 - ring.getX(i)) * 7 + 0.27);
    bowl.scale(1, 1, 1.06).translate(0, 5.1, 0);
    add(bowl, shaded(bowlTex, {}, {
      side: THREE.BackSide,
      vertexShader: 'varying highp vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision mediump float; uniform sampler2D uMap; uniform highp float uTime; uniform float uCheer; varying highp vec2 vUv;
        void main(){ vec3 c = texture2D(uMap, vUv).rgb * (0.85 + 0.5 * uCheer);
        // Telephones held up: small lights that come and go slowly
        highp vec2 g = vUv * vec2(20.0, 11.0), cell = floor(g); vec2 d = g - cell - 0.5; highp float h = fract(sin(dot(cell, vec2(12.99, 78.23))) * 437.58);
        float on = step(0.62, h) * step(0.2, vUv.y) * (0.5 + 0.5 * sin(uTime * (0.8 + h) + h * 90.0));
        gl_FragColor = vec4(c + vec3(0.75, 0.85, 1.0) * on * (0.35 + 0.65 * uCheer) * max(0.0, 1.0 - dot(d, d) * 90.0), 1.0); }`,
    }));

    // --- The crowd: one draw for each end and each half of a side, so that the ones behind the eye cost nothing.
    const person = new THREE.Group();
    const part = (geo, what, moves, x, y, z) => { const c = new THREE.Color(); c.setRGB(what, moves, 0); const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: c })); m.position.set(x || 0, y || 0, z || 0); person.add(m); return m; };
    part(new THREE.LatheGeometry([[0.14, -0.4], [0.185, 0.33], [0.13, 0.45], [0.045, 0.5]].map(p => new THREE.Vector2(...p)), 6).scale(1, 1, 0.72), 1, 0);
    part(new THREE.SphereGeometry(0.125, 7, 4), 0, 1, 0, 0.61);
    part(new THREE.SphereGeometry(0.139, 7, 2, 0, TAU, 0, 1.75).rotateX(-0.42), 2, 1, 0, 0.625);
    for (const s of [-1, 1]) {
      part(new THREE.CircleGeometry(0.018, 5, 0.31).scale(1, 1.4, 1), 3, 1, s * 0.045, 0.62, 0.121);
      part(new THREE.CylinderGeometry(0.05, 0.036, 0.3, 4, 1, true), 1, s < 0 ? 2 : 3, s * 0.17, 0.25);
      part(new THREE.OctahedronGeometry(0.05), 0, s < 0 ? 2 : 3, s * 0.17, 0.08);
    }
    const one = SH.toon.merge(THREE, person, null).children[0].geometry, shirts = [...FAN, '#5b68a6', '#3d4a86', '#8a3350', '#a9b2d6', '#1f8a78'], skins = ['#f6cfa8', '#e0a47a', '#b97a50', '#7d4f35'], hairs = ['#1b1420', '#3a2216', '#6b3f1d', '#b98a3e', '#8f2f22', '#4a5078'];
    const crowdMat = new THREE.ShaderMaterial({ uniforms: { uTime: time, uCheer: cheer, uWatch: { value: watching }, uWash: { value: wash } }, vertexShader: CROWD_VERT, fragmentShader: 'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }' });
    const dummy = new THREE.Object3D(), col = new THREE.Color();
    for (const seats of stands) {
      const n = seats.length, geo = one.clone(), crowd = new THREE.InstancedMesh(geo, crowdMat, n), beat = new Float32Array(n);
      const colours = [['aShirt', shirts], ['aSkin', skins], ['aHair', hairs]].map(([name, list]) => ({ name, list, data: new Float32Array(n * 3) }));
      seats.forEach((f, i) => {
        dummy.position.set(f.x, f.y, f.z);
        dummy.rotation.y = f.turn;
        dummy.scale.setScalar(f.s);
        dummy.updateMatrix();
        crowd.setMatrixAt(i, dummy.matrix);
        for (const c of colours) col.set(c.list[Math.floor(rand() * c.list.length)]).toArray(c.data, i * 3);
        beat[i] = rand();
      });
      for (const c of colours) geo.setAttribute(c.name, new THREE.InstancedBufferAttribute(c.data, 3));
      geo.setAttribute('aBeat', new THREE.InstancedBufferAttribute(beat, 1));
      crowd.computeBoundingSphere();
      crowd.boundingSphere.radius += 0.6;                  // arms up
      scene.add(crowd);
    }

    // --- Beams and glows, one draw
    const lp = [], lu = [], la = [], lt = [];
    lights.forEach(([x, y, z, color, length, lean, size], i) => {
      col.set(color).convertLinearToSRGB();
      for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { lp.push(x, y, z); lu.push(u, length ? v : v * 2 - 1); la.push(i * 0.37 % 1, length, lean, size); lt.push(col.r, col.g, col.b); }
    });
    const lightGeo = flat(lp, lu);
    lightGeo.setAttribute('aux', new THREE.Float32BufferAttribute(la, 4));
    lightGeo.setAttribute('tint', new THREE.Float32BufferAttribute(lt, 3));
    add(lightGeo, new THREE.ShaderMaterial({ uniforms: { uTime: time, uCheer: cheer }, vertexShader: LIGHT_VERT, fragmentShader: LIGHT_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), 2).frustumCulled = false;

    let hue = 0;
    const ahead = new THREE.Vector3(0, 1, 0);
    return {
      shine: { low: '#2a3a7a', high: '#101a4c', lamps: 0.75, color: '#ffe9c4' },
      watch(ball) { if (ball) ahead.copy(ball); else ahead.set(0, 1, 0); },
      /** A new colour for every cheer. */
      cheer(power) { if (power > 0.3 && cheer.value < 0.2) hue = (hue + 1) % 4; },
      update(dt, loud) {
        time.value += dt;
        cheer.value = loud;
        watching.lerp(ahead, Math.min(1, dt * 6));
        wash.lerp(fans[hue], Math.min(1, dt * 4));
        const t = time.value;
        for (let i = 0; i < 4; i++) {
          const a = t * 0.23 + i * TAU / 4 + loud * Math.sin(t * 1.4 + i) * 0.5;
          spots[i].set(Math.cos(a) * 3.1, Math.sin(a) * 4.4, 0.2 + loud * 0.65);
        }
      },
    };
  }

  places.hall = { label: 'Arena', ambience: 'hall', build };
})();
