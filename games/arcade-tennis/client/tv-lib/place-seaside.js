// Small Hours Tennis: a clay court on a terrace over the sea, in the last sun of the day.
// The first player looks out over the harbour, a lighthouse and the cliffs. The second looks up at a
// small white town on its hill. The sea lies along one side of the court, a little stand along the other.
// Nobody wears yellow. Behind the ball it is always terracotta, deep green or deep blue: that is where yellow shows best.
(function () {
  'use strict';

  const SUN = 0.6, SEA = -4.5;                    // the sun stands over the sea, to the first player's right
  const BACK = 20.2, SIDE = 12.4, END = 26;         // screens behind the court, the edge of the terrace
  const PINK = '#e0507a', TEAL = '#2b8f9c', NAVY = '#1c2f63', STONE = '#c9a48e', CREAM = '#eccfb6';
  const FALL = 1.7;                                // metres of shadow for a metre of height
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  function paintSky(ctx, w, h, xOf, yOf) {
    const rand = SH.stage3d.seeded(12), top = yOf(50), low = yOf(-3);
    const wash = stops => { const g = ctx.createLinearGradient(0, top, 0, low); stops.forEach(s => g.addColorStop(...s)); return g; };
    const lit = x => { const n = 0.5 + 0.5 * Math.cos((x / w - 0.5) * Math.PI * 2 - SUN); return Math.pow(n, 11); };
    ctx.fillStyle = wash([[0, '#1f4590'], [0.4, '#3563ac'], [0.68, '#5577bd'], [0.86, '#8480b8'], [1, '#b083a8']]);
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = wash([[0, '#4060a8'], [0.4, '#7f7fbc'], [0.68, '#cf8fa4'], [0.86, '#f0a078'], [1, '#f6ac68']]);
    for (let x = 0; x < w; x += 4) { ctx.globalAlpha = lit(x); ctx.fillRect(x, 0, 4, h); }
    ctx.globalAlpha = 1;
    // Long thin clouds, warm underneath
    for (let i = 0; i < 44; i++) {
      const x = rand() * w, y = yOf(4 + Math.pow(rand(), 1.3) * 26), r = 50 + rand() * 150, flat = 0.04 + rand() * 0.05, warm = lit(x);
      for (const o of [-w, 0, w]) for (const [dy, c, a] of [[0, '196, 176, 220', 0.34], [r * flat * 0.4, warm > 0.12 ? '255, 186, 130' : '232, 160, 184', 0.4]]) {
        ctx.save();
        ctx.translate(x + o, y + dy);
        ctx.scale(1, flat);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, `rgba(${c}, ${a})`); g.addColorStop(0.5, `rgba(${c}, ${a * 0.55})`); g.addColorStop(1, `rgba(${c}, 0)`);
        ctx.fillStyle = g;
        ctx.fillRect(-r, -r, r * 2, r * 2);
        ctx.restore();
      }
    }
    // The sun itself, low over the water
    ctx.save();
    ctx.translate(xOf(SUN), yOf(6.5));
    ctx.scale(0.72, 1);                            // the picture has fewer columns than rows for a degree
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 230);
    [[0, 'rgba(255, 240, 206, 1)'], [0.085, 'rgba(255, 232, 184, 1)'], [0.1, 'rgba(255, 206, 140, 0.7)'], [0.35, 'rgba(255, 180, 116, 0.28)'], [1, 'rgba(255, 170, 120, 0)']].forEach(s => g.addColorStop(...s));
    ctx.fillStyle = g;
    ctx.fillRect(-230, -230, 460, 460);
    ctx.restore();
  }

  /** Red: soft light on the waves. Green: glints. It repeats, so everything is drawn over the edges too. */
  function paintWater(ctx) {
    const rand = SH.stage3d.seeded(4), N = 256;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, N, N);
    ctx.globalCompositeOperation = 'lighter';
    const dash = (n, long, thin, color) => {
      for (let i = 0; i < n; i++) {
        const x = rand() * N, y = rand() * N, l = long * (0.5 + rand()), t = thin * (0.6 + rand() * 0.8);
        ctx.fillStyle = color;
        for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { ctx.beginPath(); ctx.ellipse(x + ox, y + oy, l, t, (i % 5 - 2) * 0.06, 0, 7); ctx.fill(); }
      }
    };
    dash(90, 26, 4, 'rgb(52, 0, 0)');
    dash(110, 13, 1.8, 'rgb(74, 0, 0)');
    dash(80, 8, 1.7, 'rgb(0, 235, 0)');
    ctx.globalCompositeOperation = 'source-over';
  }

  function buildSea(THREE, kit, NEAR) {
    const rings = [10, 18, 28, 42, 64, 100, 180, 400, 1500], N = 60, pos = [], idx = [];
    rings.forEach((r, k) => {
      for (let i = 0; i <= N; i++) {
        const a = i / N * Math.PI * 2;
        pos.push(Math.sin(a) * r, SEA, -Math.cos(a) * r);
        if (k && i) { const o = k * (N + 1) + i; idx.push(o - N - 2, o - N - 1, o, o - N - 2, o, o - 1); }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', kit.floats(pos, 3));
    g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: kit.time }, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `uniform float uTime; varying highp vec2 vUv; varying mediump vec3 vC, vSun;
        void main(){
          float r = length(position.xz); vec2 d = position.xz / r; float sun = max(0.0, dot(d, vec2(${Math.sin(SUN).toFixed(4)}, ${(-Math.cos(SUN)).toFixed(4)})));
          vec3 c = mix(vec3(0.13, 0.52, 0.58), vec3(0.07, 0.31, 0.52), smoothstep(16.0, 75.0, r));
          vC = mix(c, mix(vec3(0.24, 0.34, 0.60), vec3(0.72, 0.46, 0.46), pow(sun, 8.0)), 0.75 * smoothstep(80.0, 700.0, r));
          vSun = mix(vec3(0.07, 0.08, 0.12), vec3(1.0, 0.62, 0.32), pow(sun, 60.0));
          vUv = position.xz * vec2(0.075, 0.13) + vec2(uTime * 0.012, uTime * 0.02);
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); ${NEAR} }`,
      fragmentShader: `precision mediump float; uniform sampler2D uMap; uniform highp float uTime; varying highp vec2 vUv; varying vec3 vC, vSun;
        void main(){
          vec3 t = texture2D(uMap, vUv + 0.03 * sin(vUv.yx * 9.0 + uTime * 0.8)).rgb;
          gl_FragColor = vec4(vC + vec3(0.14, 0.2, 0.22) * t.r + vSun * (t.g + t.r * 0.4 + 0.14), 1.0); }`,
    });
    const tex = kit.rawPicture(256, 256, paintWater, mat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    kit.still(new THREE.Mesh(g, mat)).renderOrder = -28;
  }

  /** The hill behind the second player's far end: it falls away to the sea on one side. */
  const hill = (x, z) => {
    const up = smooth(24, 128, z) * 34 + Math.sin(x * 0.11 + z * 0.05) * 1.1 * smooth(34, 60, z);
    const side = smooth(46 - z * 0.12, 16, x);
    return SEA - 1.5 + (1.5 - SEA + up) * side;
  };

  /** A sheet of land in n x k pieces: at(i, j) -> [x, y, z, colour]. What lies under water is left out. */
  function sheet(THREE, m, n, k, at) {
    for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1), g = new THREE.BufferGeometry();
      if (Math.max(a[1], b[1], c[1], d[1]) < SEA - 1) continue;
      g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, c, a, c, d].flatMap(p => [p[0], Math.max(p[1], SEA - 0.5), p[2]]), 3));
      g.computeVertexNormals();
      m.add(g, a[3], 0, 0, 0);
    }
  }

  // --- One sheet with every sign
  const SHEET = { band: [0, 0, 1024, 184], flag: [0, 188, 200, 130], cafe: [210, 188, 330, 130], gull: [560, 192, 96, 48] };
  function paintSigns(ctx, art) {
    const S = SH.stage3d, logo = (x, y, w) => { if (art.logo) ctx.drawImage(art.logo, x, y, w, w * art.logo.height / art.logo.width); };
    ctx.fillStyle = '#123f49';
    ctx.fillRect(...SHEET.band);
    ctx.fillStyle = 'rgba(4, 24, 34, 0.35)';
    for (let i = 0; i <= 8; i++) ctx.fillRect(i * 128 - 2, 0, 4, 184);
    for (let i = 0; i < 2; i++) logo(78 + i * 512, 38, 356);
    S.drawFanStrip(ctx, 0, 170, 1024, 14, 2);
    const f = ctx.createLinearGradient(0, 0, 200, 0);
    f.addColorStop(0, '#233a7c'); f.addColorStop(1, '#5a4aa8');
    ctx.fillStyle = f;
    ctx.fillRect(...SHEET.flag);
    if (art.mark) ctx.drawImage(art.mark, 52, 206, 96, 96 * art.mark.height / art.mark.width);
    const [x, y, w, h] = SHEET.cafe;
    for (const [e, c] of [[3, CREAM], [11, '#7c2f56']]) { S.roundRect(ctx, x + e, y + e, w - e * 2, h - e * 2, 24 - e); ctx.fillStyle = c; ctx.fill(); }
    logo(x + 34, y + 36, w - 68);
    ctx.strokeStyle = '#f4e6ea';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(566, 210); ctx.quadraticCurveTo(590, 196, 608, 224); ctx.quadraticCurveTo(626, 196, 650, 210); ctx.stroke();
  }

  /** Leaves a mesh out of a view that cannot show it: hidden(place of the eye, way it looks, half its width as an angle). */
  function skip(THREE, mesh, hidden) {
    const way = new THREE.Vector3(), full = mesh.geometry.index.count;
    mesh.onBeforeRender = (renderer, scene, camera) => {
      const half = Math.atan(camera.aspect * Math.tan((camera.fov || 50) * Math.PI / 360));
      mesh.geometry.setDrawRange(0, hidden(camera.position, camera.getWorldDirection(way), half) ? 0 : full);
    };
  }

  /** The part of the terrace on side s (z beyond 6 m) lies behind or beside a player who stands there and looks away. */
  const behind = s => (eye, way, half) => {
    const turn = Math.abs(Math.atan2(way.x, -way.z * s)) + half;
    return eye.z * s > 8 && eye.z * s < 19 && turn < 1.4 && eye.z * s - (10.4 - Math.abs(eye.x)) / Math.tan(turn) < 6;
  };

  const cypress = (THREE, m, x, y, z, h, tone) => {
    m.at(x, y, z, x + z);
    m.tube(0, 0, 0, 0.09 * h / 5, 0.07 * h / 5, h * 0.12, '#5b3f3a', 5);
    m.add(new THREE.SphereGeometry(1, tone ? 6 : 8, tone ? 5 : 7), tone || '#1f5a4c', 0, h * 0.53, 0, { s: [h * 0.105, h * 0.47, h * 0.105], sway: p => 0.035 * Math.pow(p.y / h, 2) });
    if (!tone) m.add(new THREE.SphereGeometry(1, 6, 5), '#2b6d53', h * 0.028, h * 0.38, h * 0.03, { s: [h * 0.092, h * 0.29, h * 0.092], sway: p => 0.03 * Math.pow(p.y / h, 2) });
  };

  /** An umbrella pine: a leaning trunk and flat green clouds on top. */
  const pine = (THREE, m, x, z, h, lean) => {
    m.at(x, 0, z, x * 1.3);
    m.tube(lean * 0.45, 0, 0, 0.2, 0.12, h * 0.98, '#7a4c40', 6, { r: [0, 0, -Math.atan2(lean, h)] });
    [[0, 0, 0, 1], [1.5, -0.25, 0.4, 0.72], [-1.45, -0.3, 0.3, 0.78], [0.3, -0.2, 1.4, 0.7], [-0.2, -0.3, -1.4, 0.72], [0.5, 0.42, 0, 0.66]].forEach(([i, j, k, s], n) =>
      m.add(new THREE.IcosahedronGeometry(1, 1), ['#246150', '#1d5246', '#2c7058'][n % 3], lean + i * h * 0.17, h + j * h * 0.17, k * h * 0.17, { s: [s * h * 0.24, s * h * 0.1, s * h * 0.24], sway: 0.03 }));
  };

  function build(THREE, { scene }) {
    const K = window.SH_TENNIS_PLACE_KIT, kit = K.create(THREE, scene), S = SH.stage3d;
    scene.background = new THREE.Color('#6c80c0');
    scene.fog = null;
    kit.sky(paintSky);
    buildSea(THREE, kit, K.NEAR);

    // The low sun over the sea, blue sky from above, warm light back from the clay
    const sx = Math.sin(SUN) * 0.92, sz = -Math.cos(SUN) * 0.92, sy = 0.4;
    const light = n => {
      const sun = Math.max(0, n.x * sx + n.y * sy + n.z * sz), up = 0.56 + 0.16 * n.y, clay = Math.max(0, -n.y) * 0.2;
      return [up * 0.86 + sun * 1.0 + clay, up * 0.84 + sun * 0.66 + clay * 0.5, up * 1.08 + sun * 0.42 + clay * 0.4];
    };

    // --- Far away, from the horizon inwards: mountains, cliffs, the harbour, then the hill with the town
    const far = kit.solid(light), dir = (a, d) => [Math.sin(a) * d, -Math.cos(a) * d], rand = S.seeded(21);
    for (const [a, d, w, h, c] of [[-0.5, 900, 230, 78, '#8b86b8'], [-0.16, 950, 120, 52, '#9a8ab6'], [-0.05, 960, 90, 30, '#a08cb4'], [0.06, 960, 60, 16, '#a88eb2'], [-0.27, 940, 100, 40, '#948ab8'], [-1.1, 900, 300, 110, '#7f82b4'], [2.45, 900, 300, 96, '#8f88b6'], [3.1, 900, 330, 150, '#7d80b2'], [-2.4, 900, 380, 170, '#7a7fb2']]) {
      const p = dir(a, d);
      far.at(p[0], SEA - 2, p[1], a * 3).add(new THREE.ConeGeometry(1, 1, 9, 2), c, 0, h * 0.5, 0, { s: [w, h, w], glow: true });
    }
    // The cliffs: ribs of rock with a green top, lower towards the harbour
    const C = 26, rock = i => {
      const t = i / C, a = -0.2 - t * 1.5, d = 150 - 40 * t + 9 * Math.sin(i * 2.3), h = 5 + 27 * smooth(0, 0.55, t) + 2.5 * Math.sin(i * 1.7);
      return { a, d, h };
    };
    const tones = ['#c08468', '#b2745f', '#cc9474', '#a66a5c'];
    far.at();
    sheet(THREE, far, C, 4, (i, j) => {
      const r = rock(C - i), out = [0, 5, 7, 15, 60][j], up = [-1, 0.45, 0.78, 1, 1.25][j], p = dir(r.a, r.d + out + (j === 1 ? 3 * Math.sin(i * 3.1) : 0));
      return [p[0], SEA + r.h * Math.max(up, 0) - (up < 0 ? 1 : 0), p[1], j < 2 ? tones[(i * 3 + j) % 4] : j === 2 ? '#7f8a58' : '#5f7c56'];
    });
    for (let i = 0; i < 9; i++) { const r = rock(6 + i * 2.1), p = dir(r.a, r.d + 18); cypress(THREE, far, p[0], SEA + r.h, p[1], 6 + rand() * 4, '#2f6456'); }
    // The mole with its lighthouse, and boats on their way home
    for (let i = 0; i < 9; i++) far.at(6 - i * 3.2, SEA, -84 - i * 1.7, i).box(0, -0.5, 0, 5, 1.7 + i % 2 * 0.3, 4, i % 2 ? '#a98a86' : '#b7978c');
    far.at(-19, SEA + 1.2, -97.6);
    far.tube(0, 0, 0, 2.6, 2.5, 1.2, STONE, 10).tube(0, 1.2, 0, 1.5, 1.25, 3.4, '#f0d8cc', 10).tube(0, 4.6, 0, 1.25, 1.1, 2.6, '#cc4a5c', 10).tube(0, 7.2, 0, 1.1, 0.95, 2.6, '#f0d8cc', 10);
    far.tube(0, 9.8, 0, 1.4, 1.4, 0.25, NAVY, 10).tube(0, 10.05, 0, 0.75, 0.75, 1.1, '#ffd89a', 8, { glow: true }).tube(0, 11.15, 0, 1.05, 0.05, 1, '#cc4a5c', 10);
    const boat = (m, x, z, c, turn, size) => {
      m.at(x, SEA, z, turn, size);
      m.add(new THREE.ConeGeometry(1.1, 4.4, 3).scale(1, 1, 0.12), '#f0d6c8', 0.62, 3.1, 0, { sway: 0.12 }).add(new THREE.ConeGeometry(0.8, 3.3, 3).scale(1, 1, 0.12), c, -0.8, 2.6, 0, { sway: 0.12 });
      m.box(0, 0, 0, 4, 0.6, 1, '#46365f', { sway: 0.07 }).box(0, 0.5, 0, 3.4, 0.3, 0.7, '#d8a078', { sway: 0.07 });
    };
    boat(far, 88, -40, '#3f7fc4', 1.3, 1.6); boat(far, 74, 34, PINK, 1.8, 1.5); boat(far, 52, 78, '#e88a4a', 2.6, 1.5);
    far.build(true).renderOrder = -24;
    const home = kit.solid(light);
    boat(home, 16, -128, PINK, 0.3, 1.7); boat(home, 62, -104, '#e88a4a', -0.4, 1.7);
    const sails = home.build(true);
    sails.renderOrder = -23;
    sails.material.vertexShader = sails.material.vertexShader.replace('viewMatrix *', 'modelViewMatrix *');   // this one moves

    // The town stands in the haze of the evening: never as bright as the ball in front of it.
    const up = kit.solid((n, p) => { const l = light(n), k = smooth(150, 25, p.z) * 0.12; return [l[0] * (0.52 + k), l[1] * (0.52 + k), l[2] * (0.68 + k)]; });
    // The hill: fields and terraces, then a town of white houses from the top down to the street
    sheet(THREE, up, 20, 13, (i, j) => {
      const x = -130 + i * 9.2, z = 29 + (12 - j) * 9;
      return [x, hill(x, z), z, ['#77854f', '#6a7d50', '#8d8a58', '#5e7550'][(i * 7 + j * 5) % 4]];
    });
    const town = [], walls = ['#e6c4b8', '#dcb4ae', '#e8ccb4', '#d6aab0', '#e4bca4'];
    for (let k = 7; k >= 0; k--) for (let i = -6; i <= 5; i++) {
      const z = 34 + k * 9.5 + rand() * 3, x = i * (6.4 + k * 0.55) + (k % 2) * 3 + rand() * 2 - 1, y = hill(x, z);
      if (y < -1 || rand() < 0.1 + Math.abs(i) * 0.035 || (k === 6 && Math.abs(x + 9) < 9)) { if (y > 0) town.push({ x, y, z, tree: 4 + rand() * 4 }); continue; }
      town.push({ x, y, z, w: 4.6 + rand() * 2.4, h: 3.4 + rand() * 2.8, d: 4.5, roof: rand() < 0.55, c: walls[Math.floor(rand() * 5)], door: rand() });
      if (rand() < 0.3) town.push({ x: x + 4.2, y, z: z - 2.6, tree: 3.5 + rand() * 4 });
    }
    town.push({ x: -9, y: hill(-9, 91), z: 91, church: true });
    town.sort((a, b) => b.z - a.z).forEach(t => {
      if (t.tree) return cypress(THREE, up, t.x, t.y - 0.3, t.z, t.tree, '#26604f');
      up.at(t.x, t.y, t.z, Math.atan2(-t.x, -t.z) * 0.25 + Math.PI);
      const pane = (x, y, w, h, c, z) => up.add(new THREE.PlaneGeometry(w, h), c, x, y, z, { glow: c === '#f0a05c' });
      if (t.church) {
        up.box(0, -2, 0, 9, 9, 7, '#ecccbc').box(-6.2, -2, 0, 3.4, 15, 3.4, '#ecccbc').box(-6.2, 13, 0, 3.9, 0.4, 3.9, STONE);
        up.add(new THREE.SphereGeometry(3.2, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), '#3a68b0', 0, 7, 0).tube(0, 10.1, 0, 0.5, 0.4, 0.9, CREAM, 6).add(new THREE.SphereGeometry(1.9, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), '#3a68b0', -6.2, 13.4, 0);
        pane(-6.2, 10.6, 1.2, 2.4, '#4b3a5e', 1.72); pane(0, 1.5, 1.6, 3, '#5a3a52', 3.52); pane(0, 4.9, 1.2, 1.2, '#f0a05c', 3.52);
        return;
      }
      up.box(0, -2.5, 0, t.w, t.h + 2.5, t.d, t.c);
      if (t.roof) up.add(new THREE.ConeGeometry(0.72, 1, 4, 1, true).rotateY(Math.PI / 4), '#b8604c', 0, t.h + 0.62, 0, { s: [t.w * 1.08, 1.25, t.d * 1.08] });
      else up.box(0, t.h, 0, t.w * 1.04, 0.22, t.d * 1.04, '#c99c94');
      const lit = t.door < 0.3, blue = t.door < 0.7 ? '#3a5f9c' : '#2f7a78', n = t.w > 5.6 ? 3 : 2;
      for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * t.w / n; pane(x, t.h - 1.15, 0.95, 1.15, lit && i === 1 ? '#f0a05c' : blue, t.d / 2 + 0.03); if (i || t.h < 4) pane(x, 1.2, 0.95, 1.2, i === 1 ? '#5a3f66' : blue, t.d / 2 + 0.03); }
    });
    const above = up.build(true);
    above.renderOrder = -22;
    skip(THREE, above, (eye, way) => way.z < -0.45 && eye.z < 24);

    // --- The terrace: warm stone around the clay
    const stone = S.seeded(3);
    kit.ground(-34, -END, SIDE, END + 6, 24, 30, () => { const v = 0.93 + stone() * 0.12; return [0.74 * v, 0.545 * v, 0.485 * v]; }, 0, -14, [-9.1, -19.9, 9.1, 19.9]);

    // Three meshes along the court, so that the one behind the eye costs nothing
    const parts = [kit.solid(light), kit.solid(light), kit.solid(light)], signs = [], lamps = [], folk = [], shadows = [];
    let m = parts[0];
    const half = z => { m = parts[z < -6 ? 0 : z > 6 ? 2 : 1]; };
    // The low sun throws long shadows over the terrace and the clay: height h at x, z, w wide, with a round top or not
    const cast = (x, z, h, w, round) => {
      const long = h * FALL, dx = -Math.sin(SUN), dz = Math.cos(SUN), at = (u, v) => [x + dx * u - dz * v, 0.004, z + dz * u + dx * v];
      const trunk = w * (round ? 0.12 : 0.5), end = round ? long - w * 1.4 : long;
      const a = at(0, -trunk), b = at(0, trunk), c = at(end, trunk), d = at(end, -trunk);
      shadows.push(...a, ...b, ...c, ...a, ...c, ...d);
      if (round) for (let i = 0; i < 20; i++) for (const k of [null, i, i + 1]) shadows.push(...(k == null ? at(long, 0) : at(long + Math.cos(k * Math.PI / 10) * w * 1.45, Math.sin(k * Math.PI / 10) * w)));
    };
    const look = (x, z) => Math.atan2(-x, -z), person = (x, z, sit, y, turn) => folk.push({ at: [x, y || 0, z], turn: turn == null ? look(x, z * 0.4) : turn, sit });
    const pot = (x, z, c) => { half(z); m.at(x, 0, z, x + z).tube(0, 0, 0, 0.26, 0.36, 0.55, '#b5654a', 8); for (const [i, j, k, r] of [[0, 0.78, 0, 0.42], [0.25, 0.68, 0.16, 0.28], [-0.22, 0.7, -0.14, 0.3]]) m.add(new THREE.IcosahedronGeometry(r, 1), i ? c : '#2f7a56', i, j, k, { sway: 0.012 }); };
    const lamp = (x, z) => { half(z); cast(x, z, 3.2, 0.12); m.at(x, 0, z).tube(0, 0, 0, 0.11, 0.05, 3.1, NAVY, 6).add(new THREE.IcosahedronGeometry(0.17, 1), '#ffd9a0', 0, 3.22, 0, { glow: true }); lamps.push({ at: [x, 3.22, z], size: 1.5, color: '#ffa860', power: 0.4 }); };
    const parasol = (x, z, a, b) => {
      half(z);
      cast(x, z, 2.5, 1.45, true);
      m.at(x, 0, z, x * 2);
      m.tube(0, 0, 0, 0.04, 0.04, 2.5, CREAM, 5);
      for (let i = 0; i < 8; i++) m.add(new THREE.ConeGeometry(1.5, 0.55, 1, 1, true, i * Math.PI / 4, Math.PI / 4), i % 2 ? CREAM : a, 0, 2.5, 0);
      m.add(new THREE.ConeGeometry(1.46, 0.46, 8, 1, true).scale(1, 1, -1), b, 0, 2.44, 0);
      m.tube(0, 0.72, 0, 0.48, 0.48, 0.05, CREAM, 10);
    };

    // --- The balustrade over the sea, with masts of the harbour behind it
    const rail = (x, z, long, turn) => {
      m.at(x, 0, z, turn).box(0, 0, 0, long, 0.16, 0.34, STONE).box(0, 0.86, 0, long, 0.13, 0.36, CREAM);
      for (let i = 0, n = Math.round(long / 0.62); i < n; i++) m.add(new THREE.CylinderGeometry(0.07, 0.1, 0.72, 4, 1, true), CREAM, (i + 0.5) * long / n - long / 2, 0.52, 0);
    };
    half(0);
    rail(SIDE, 0, 12, Math.PI / 2);
    for (const s of [-1, 1]) { half(s * 9); rail(SIDE, s * (END + 6) / 2, END - 6, Math.PI / 2); }
    half(-9);
    rail((SIDE - 16) / 2, -END, SIDE + 16, 0);
    for (const z of [-25.9, -15.5, -5, 5, 15.5, 25.9]) { half(z); m.at(SIDE, 0, z).box(0, 0, 0, 0.5, 1.15, 0.5, CREAM).ball(0, 1.32, 0, 0.21, STONE); }
    const berth = kit.solid(light);
    [[17.5, -9, '#3f7fc4'], [19, -2.5, PINK], [17.8, 4, '#e8d8d0'], [18.6, 10.5, TEAL], [22, -17, '#e8d8d0'], [18, 17, PINK], [27, -24, TEAL], [26, 24, '#3f7fc4']].forEach(([x, z, c], i) => {
      berth.at(x, SEA, z, 0.1 * (i % 3 - 1));
      berth.add(new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), c, 0, 0.9, 0, { s: [3, 1.1, 1.05], sway: 0.05 }).add(new THREE.CylinderGeometry(1, 1, 0.08, 8), '#d8a078', 0, 0.92, 0, { s: [2.9, 1, 1], sway: 0.05 }).box(-0.4, 0.95, 0, 1.7, 0.55, 1, CREAM, { sway: 0.05 });
      berth.tube(0.4, 0.9, 0, 0.06, 0.035, 7 + i % 3, '#f2dccb', 4, { sway: p => 0.05 + p.y * 0.012 }).box(-0.75, 1.9, 0, 2.3, 0.2, 0.2, i % 2 ? '#3a5f9c' : '#c8566c', { sway: 0.07 });
    });
    berth.build(true).renderOrder = -16;

    // --- The stand: four rows of stone, sails of cloth over them
    const X = -11.2, LONG = 24, dress = [...S.FAN.slice(0, 3), '#3f7fc4', '#f0d8cc', '#d2466f', '#2f9b9b'], r2 = S.seeded(40);
    for (const s of [-1, 0, 1]) {
      const long = s ? 6 : 12, mid = s * 9;
      half(mid);
      m.at(X, 0, mid);
      for (let k = 0; k < 4; k++) {
        const y = 0.42 + k * 0.5, x = -0.42 - k * 0.95;
        m.box(x - 0.08, 0, 0, 0.98, y, long, k % 2 ? '#b98f80' : '#c39a88').box(x, y, 0, 0.6, 0.05, long, k % 2 ? '#2f6f92' : '#2a6488');
        for (let z = mid - long / 2 + 0.43; z < mid + long / 2; z += 0.86) if (Math.abs(z) > 1.1 && r2() < 0.6) folk.push({ at: [X + x, y + 0.05, z + (r2() - 0.5) * 0.2], turn: Math.PI / 2, sit: 1 });
      }
      m.box(-4.5, 0, 0, 0.3, 2.9, long, '#e2bfae').box(-4.5, 2.9, 0, 0.5, 0.14, long, STONE).box(-0.02, 0, 0, 0.06, 0.4, long, TEAL);
      if (!s) for (let k = 0; k < 7; k++) m.box(-0.1 - k * 0.55, 0, 0, 0.56, 0.24 + k * 0.29, 1.3, CREAM);
      for (const z of s ? [s * 3] : [-4, 4]) m.tube(0.02, 0, z, 0.06, 0.05, 3.9, CREAM, 5).tube(-4.4, 0, z, 0.06, 0.05, 5.1, CREAM, 5);
    }
    // Triangles of cloth, seen from both sides, that hang a little in the middle
    const cloth = (a, b, c, tone) => {
      const mid = [0, 1, 2].map(i => (a[i] + b[i] + c[i]) / 3 - (i === 1 ? 0.35 : 0)), pos = [];
      for (const [p, q] of [[a, b], [b, c], [c, a]]) pos.push(...p, ...q, ...mid, ...q, ...p, ...mid);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      m.add(g, tone, 0, 0, 0, { sway: 0.03 });
    };
    for (const [a, b, p, q] of [[-12, -4, PINK, CREAM], [-4, 4, CREAM, TEAL], [4, 12, TEAL, PINK]]) {
      half((a + b) / 2);
      m.at(X, 0, 0);
      cloth([0.02, 3.9, a], [0.02, 3.9, b], [-4.4, 5.1, a], p);
      cloth([0.02, 3.8, b], [-4.4, 5.1, b], [-4.4, 5.0, a], q);
    }

    // --- Behind both ends: a dark green screen with the name, people who lean over it, flags
    for (const s of [-1, 1]) {
      const z = s * BACK, face = s < 0 ? 0 : Math.PI;
      for (const x of [-6.1, 0, 6.1]) signs.push({ from: SHEET.band, at: [x, 0.64, z - s * 0.06], size: [6.1, 1.1], turn: face, light: 0.78 });
      half(z);
      m.at(0, 0, z).box(0, 0, s * 1.05, 18.4, 0.4, 1.1, STONE).box(0, 0.05, 0, 18.4, 1.14, 0.08, '#0f3640').box(0, 1.19, 0, 18.5, 0.07, 0.14, CREAM);
      for (let i = -3; i <= 3; i++) m.box(i * 3.05, 0, s * 0.08, 0.1, 1.26, 0.1, CREAM);
      for (const x of [-9.6, 9.6]) { cast(x, z, 5.2, 0.07); m.at(x, 0, z).tube(0, 0, 0, 0.06, 0.04, 5.2, CREAM, 5).ball(0, 5.24, 0, 0.09, '#ffd27a'); signs.push({ from: SHEET.flag, at: [x + (s < 0 ? 0.72 : -0.72), 4.62, z], size: [1.4, 0.92], turn: face, sway: 0.1 }); }
      pot(-9.9, s * 18.6, PINK); pot(10.4, s * 18.8, '#e8804a');
      lamp(11.6, s * 21.6); lamp(11.7, s * 9.6);
    }
    // First player's view: people by the water, two umbrella pines as a frame
    half(-20);
    for (const x of [-7.6, -6.9, -5.2, -3.4, -2.8, 2.6, 3.3, 5.6, 6.3, 8.1]) person(x, -BACK - 0.8 - rand() * 0.4, 0, 0.4);
    pine(THREE, m, -13.2, -24.4, 6.4, 1.3); pine(THREE, m, 11.4, -24.4, 5.6, -0.9);
    cast(11.4, -24.4, 5.6, 1.6, true);
    for (const [x, z, h] of [[-17.4, -19, 7.5], [-18.6, -15.6, 8.6], [-17.6, -9.5, 7.2], [-18.4, -4, 8.2], [-17.8, 3, 7.4], [-18.5, 9, 8.4], [-17.4, 15, 7.8]]) { half(z); cypress(THREE, m, x, 0, z, h); }
    // Second player's view: a café with its terrace, a dark hedge in the middle, the street behind
    const cx = 7.6, cz = 25.6;
    half(20);
    m.at(cx, 0, cz, Math.PI);
    m.box(0, 0, 0, 7, 3.1, 3.4, '#e2bcae').box(0, 3.1, 0, 7.3, 0.2, 3.7, STONE).box(1.9, 3.3, 0.2, 2.6, 1.3, 2.4, '#dcb0a6').box(1.9, 4.6, 0.2, 2.8, 0.14, 2.6, STONE);
    for (let i = 0; i < 10; i++) m.box(-3.15 + i * 0.7, 2.35, 2.25, 0.7, 0.06, 1.3, i % 2 ? CREAM : PINK, { r: [0.3, 0, 0] });
    m.box(0, 0.05, 1.68, 1.2, 2.1, 0.08, '#5a3f66');
    for (const x of [-2.2, 2.2]) m.box(x, 0.8, 1.69, 1.7, 1.2, 0.08, '#eb9a5c', { glow: true });
    lamps.push({ at: [cx, 1.4, cz - 2.4], size: 7, tall: 0.45, color: '#ff9a50', power: 0.26 });
    signs.push({ from: SHEET.cafe, at: [cx + 1.6, 3.55, cz - 1.98], size: [3.2, 1.25], turn: Math.PI });
    parasol(3.1, 22.9, TEAL, '#1f6670'); parasol(6.7, 22.5, PINK, '#94405e');
    for (const [x, z] of [[2.3, 22.6], [3.9, 23.0], [5.9, 22.2], [7.5, 22.7]]) person(x, z, 1, 0.46);
    for (const x of [-8.2, -7.5, -5.7, -5, -3.1, 0.7, 9.4]) person(x, BACK + 0.8 + rand() * 0.4, 0, 0.4);
    for (let i = 0; i < 11; i++) { m.at(-10.4 + i * 1.22, 0, 24.2 + (i % 2) * 0.4, i).add(new THREE.IcosahedronGeometry(1, 1), i % 2 ? '#1f5a48' : '#276850', 0, 0.95, 0, { s: [0.95, 1.05 + i % 3 * 0.16, 0.8], sway: 0.01 }); if (i % 3 === 0) m.add(new THREE.IcosahedronGeometry(0.4, 1), PINK, 0.2, 1.75, -0.5, { sway: 0.01 }); }
    cypress(THREE, m, -11.4, 0, 25.6, 8.2); cypress(THREE, m, -8.8, 0, 27, 6.6); cypress(THREE, m, 0.4, 0, 27.2, 6); cypress(THREE, m, 2, 0, 28, 7.6); cypress(THREE, m, 12.6, 0, 27.6, 7.4);
    pine(THREE, m, -14.6, 22, 5.8, 1);
    // Along the sea: tables, and people who came for the view and stayed for the match
    parasol(11, -13.2, PINK, '#94405e'); parasol(11, 12.6, TEAL, '#1f6670');
    for (const s of [-1, 1]) { person(10.6, s * 14, 1, 0.46); person(10.7, s * 12, 1, 0.46); person(11.7, s * 6.4); person(11.8, s * 7.1); cast(11.7, s * 6.4, 1.8, 0.22); cast(11.8, s * 7.1, 1.8, 0.22); pot(11.7, s * 3.4, s < 0 ? '#e8804a' : PINK); }
    parts.forEach((q, i) => { const mesh = q.build(); if (i !== 1) skip(THREE, mesh, behind(i - 1)); });
    const bx = SIDE - Math.sin(SUN) * FALL * 0.98, bz = Math.cos(SUN) * FALL * 0.98;       // the balustrade: one long band
    for (const p of [[SIDE, -END], [SIDE, END], [bx, END], [SIDE, -END], [bx, END], [bx, -END + bz]]) shadows.push(p[0], 0.004, p[1]);
    const dark = new THREE.BufferGeometry();
    dark.setAttribute('position', kit.floats(shadows, 3));
    kit.still(new THREE.Mesh(dark, new THREE.ShaderMaterial({
      blending: THREE.CustomBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
      vertexShader: 'void main(){ gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'void main(){ gl_FragColor = vec4(0.16, 0.04, 0.2, 0.2); }',
    }))).renderOrder = K.BACK.court + 0.8;
    signs.sort((a, b) => Math.abs(b.at[2]) - Math.abs(a.at[2]));
    kit.signs(1024, 320, paintSigns, signs);
    kit.glows(lamps);
    kit.people(folk, { lit: [1.08, 0.86, 0.74], shade: [0.56, 0.48, 0.66], shirts: dress, far: true, split: 13 });

    const gulls = kit.signs(1024, 320, paintSigns, [[0.2, 11], [0.26, 12], [-0.45, 12.5], [2.8, 12], [2.87, 11], [3.6, 13.4]].map(([a, y], i) => ({ from: SHEET.gull, at: [Math.sin(a) * 60, y, -Math.cos(a) * 60], size: [1.9 - i % 2 * 0.4, 0.95 - i % 2 * 0.2], turn: -a })), true);
    let turn = 0, sailed = 0;
    return kit.place(dt => {
      turn += dt * 0.3;
      gulls.position.set(Math.sin(turn) * 7, Math.sin(turn * 1.7) * 0.6, 0);
      gulls.updateMatrix();
      sailed += dt * 0.02;
      sails.position.set(Math.sin(sailed) * 14, 0, Math.sin(sailed) * 5);
      sails.updateMatrix();
    }, {});
  }

  (window.SH_TENNIS_PLACES = window.SH_TENNIS_PLACES || {}).seaside = {
    label: 'Seaside', surface: 'clay', build,
    court: {
      inner: '#c4643f', outer: '#a8523a', line: '#fff2e6', mark: '#5e2418', logo: 0.7, halfX: 9.2, halfZ: 20,
      light: (x, z) => { const v = 1 + 0.012 * x + 0.035 * Math.sin(x * 0.7 + z * 0.3); return [v, v * 0.985, v * 0.97]; },
      shadows: [[-Math.sin(SUN) * FALL, Math.cos(SUN) * FALL, 0.26]],
      sun: [Math.sin(SUN), 0.6, -Math.cos(SUN)], lit: [1.14, 0.94, 0.84], shade: [0.56, 0.48, 0.66],
    },
  };
})();
