// Small Hours Ping Pong: a small island at sunset. A painted court in the sand, the sea all around, a
// bar with the logo, parasols, palms, a fire for the evening and a few people who came to watch.
// The first player looks into the sunset, the second at the bar, the fire and the first blue of night.
(function () {
  'use strict';

  const SUN = -0.2, SEA = -0.3;                   // the sun is a little left of the first player's middle
  const PINK = '#ff5c7a', SKY = '#38bdf8', GOLD = '#ffc24d', VIOLET = '#a78bfa', CREAM = '#ecd3b4';

  /** Metres from the middle to the water, by direction (0 is straight ahead of the first player). */
  const shoreAt = a => 9.6 + 1.5 * (1 - Math.abs(Math.cos(a))) + 0.5 * Math.sin(a * 3 + 0.6) + 0.28 * Math.sin(a * 7);

  function paintSky(ctx, w, h, xOf, yOf) {
    const rand = SH.stage3d.seeded(12), top = yOf(50), low = yOf(-5);
    const wash = stops => { const g = ctx.createLinearGradient(0, top, 0, low); stops.forEach(s => g.addColorStop(...s)); return g; };
    const dusk = wash([[0, '#232258'], [0.45, '#3b3478'], [0.7, '#6b4490'], [0.86, '#a9558a'], [1, '#c9687e']]);
    const sunset = wash([[0, '#38306f'], [0.4, '#7a4288'], [0.66, '#c2557a'], [0.82, '#e4705c'], [1, '#ee8a48']]);
    ctx.fillStyle = dusk;
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) {
      const near = 0.5 + 0.5 * Math.cos((x / w - 0.5) * Math.PI * 2 - SUN);
      ctx.globalAlpha = near * near * (3 - 2 * near);
      ctx.fillStyle = sunset;
      ctx.fillRect(x, 0, 8, h);
    }
    ctx.globalAlpha = 1;
    // Long clouds with a lit underside
    for (let i = 0; i < 46; i++) {
      const x = rand() * w, y = yOf(2.5 + Math.pow(rand(), 1.4) * 30), r = 50 + rand() * 170, flat = 0.035 + rand() * 0.045;
      const lit = 0.5 + 0.5 * Math.cos((x / w - 0.5) * Math.PI * 2 - SUN);
      for (const o of [-w, 0, w]) for (const [dy, c, a] of [[0, '122, 62, 128', 0.42], [r * flat * 0.45, lit > 0.45 ? '255, 158, 96' : '222, 116, 150', 0.4]]) {
        ctx.save();
        ctx.translate(x + o, y + dy);
        ctx.scale(1, flat);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, `rgba(${c}, ${a})`); g.addColorStop(0.5, `rgba(${c}, ${a * 0.6})`); g.addColorStop(1, `rgba(${c}, 0)`);
        ctx.fillStyle = g;
        ctx.fillRect(-r, -r, r * 2, r * 2);
        ctx.restore();
      }
    }
    // First stars on the evening side
    for (let i = 0; i < 90; i++) { ctx.fillStyle = `rgba(232, 226, 255, ${0.2 + rand() * 0.4})`; ctx.fillRect(xOf(Math.PI + (rand() - 0.5) * 2.6 - (rand() < 0.5 ? Math.PI * 2 : 0)), rand() * yOf(12), 1.4, 1.4); }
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
    dash(70, 8, 1.7, 'rgb(0, 235, 0)');
    ctx.globalCompositeOperation = 'source-over';
  }

  function buildSea(THREE, kit) {
    const steps = [-1.6, 0.3, 1.4, 3, 6, 12, 26, 70, 260, 1400], N = 72, pos = [], shore = [], idx = [];
    steps.forEach((s, k) => {
      for (let i = 0; i <= N; i++) {
        const a = i / N * Math.PI * 2, r = shoreAt(a) + s;
        pos.push(Math.sin(a) * r, SEA, -Math.cos(a) * r);
        shore.push(s);
        if (k && i) { const o = k * (N + 1) + i; idx.push(o - N - 2, o - N - 1, o, o - N - 2, o, o - 1); }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', kit.floats(pos, 3));
    g.setAttribute('shore', kit.floats(shore, 1));
    g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: kit.time }, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending,
      vertexShader: `attribute float shore; uniform float uTime; varying highp vec2 vUv; varying mediump vec3 vC, vSun; varying mediump vec2 vS;
        void main(){
          vec2 d = normalize(position.xz); float sun = max(0.0, dot(d, vec2(${Math.sin(SUN).toFixed(4)}, ${(-Math.cos(SUN)).toFixed(4)})));
          vec3 c = mix(vec3(0.24, 0.60, 0.60), vec3(0.10, 0.37, 0.50), smoothstep(0.3, 7.0, shore));
          vC = mix(c, mix(vec3(0.42, 0.30, 0.52), vec3(0.66, 0.35, 0.42), sun * sun), 0.85 * smoothstep(5.0, 260.0, shore));
          vSun = mix(vec3(0.05, 0.05, 0.09), vec3(1.0, 0.52, 0.2), pow(sun, 26.0)) * smoothstep(0.5, 6.0, shore);
          vS = vec2(min(shore, 9.0), 0.55 + 0.4 * sin(uTime * 0.6 + position.x * 0.25) + 0.18 * sin(uTime * 0.37 + position.z * 0.5));
          vUv = position.xz * vec2(0.14, 0.24) + vec2(uTime * 0.012, uTime * 0.02);
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); ${window.SH_PONG_PLACE_KIT.NEAR} }`,
      fragmentShader: `precision mediump float; uniform sampler2D uMap; uniform highp float uTime; varying highp vec2 vUv; varying vec3 vC, vSun; varying vec2 vS;
        void main(){
          vec3 t = texture2D(uMap, vUv + 0.03 * sin(vUv.yx * 9.0 + uTime * 0.8)).rgb;
          // The water's edge creeps up the sand and back, with foam along it
          float edge = vS.x + vS.y + t.r * 0.35, foam = 1.0 - smoothstep(0.05, 0.42, abs(edge - 0.2));
          foam += 0.5 * (1.0 - smoothstep(0.0, 0.3, abs(edge - 1.7 + vS.y)));
          vec3 c = vC + vec3(0.13, 0.17, 0.18) * t.r + vSun * (t.g + t.r * 0.35 + 0.12);
          gl_FragColor = vec4(mix(c, vec3(0.88, 0.74, 0.72), min(0.8, foam)), smoothstep(0.0, 0.14, edge)); }`,
    });
    const tex = kit.rawPicture(256, 256, paintWater, mat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    kit.still(new THREE.Mesh(g, mat)).renderOrder = -19;
  }

  function buildSand(THREE, kit) {
    const rand = SH.stage3d.seeded(8), N = 72, at = [-20, -5.2, -3.6, -2.4, -1.5, -0.8, 0.6], pos = [], col = [], idx = [], c = new THREE.Color(), d = new THREE.Color();
    const tones = ['#b67c55', '#b67c55', '#bd8359', '#b57a54', '#a56c4d', '#7f5145', '#6b4744'], deep = [0, 0, 0, -0.03, -0.1, -0.2, -0.4];
    at.forEach((s, k) => {
      for (let i = 0; i <= N; i++) {
        const a = i / N * Math.PI * 2, r = Math.max(k * 0.4, shoreAt(a) + s);
        pos.push(Math.sin(a) * r, deep[k] - 0.01, -Math.cos(a) * r);
        c.set(tones[k]).lerp(d.set(i % N && rand() < 0.5 ? '#d09a68' : '#8f5e4c'), k < 5 ? rand() * 0.3 : 0.05).convertLinearToSRGB();
        if (i === N) c.setRGB(...col.slice(k * (N + 1) * 3, k * (N + 1) * 3 + 3));
        col.push(c.r, c.g, c.b);
        if (k && i) { const o = k * (N + 1) + i; idx.push(o - N - 2, o - N - 1, o, o - N - 2, o, o - 1); }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', kit.floats(pos, 3));
    g.setAttribute('tint', kit.floats(col, 3));
    g.setIndex(idx);
    kit.still(new THREE.Mesh(g, SH.toon.paintMaterial(THREE, { depthTest: false, depthWrite: false, side: THREE.DoubleSide }))).renderOrder = -20;
  }

  const CX = 3.2, CZ = 4.7;                        // the painted court
  function paintCourt(ctx, art) {
    const S = SH.stage3d, rand = S.seeded(6), tones = ['#14686f', '#176f75', '#125f68', '#1a777a', '#146570'];
    ctx.clearRect(-6, -8, 12, 16);
    // Shade in the sand around the edge, so the boards lie on it
    ctx.save();
    ctx.shadowColor = 'rgba(52, 22, 40, 0.9)';
    ctx.shadowBlur = 40;
    ctx.fillStyle = tones[0];
    ctx.fillRect(-CX, -CZ, CX * 2, CZ * 2);
    ctx.restore();
    for (let z = -CZ; z < CZ - 0.01; z += 0.235) {
      for (let x = -CX - rand() * 2; x < CX;) {
        const l = Math.min(1.6 + rand() * 1.8, CX - x), from = Math.max(x, -CX);
        ctx.fillStyle = tones[Math.floor(rand() * 5)];
        ctx.fillRect(from, z, x + l - from, 0.235);
        // Paint worn down to the wood
        if (rand() < 0.35) { ctx.fillStyle = 'rgba(190, 132, 92, 0.22)'; ctx.fillRect(from, z + rand() * 0.15, (x + l - from) * rand(), 0.02 + rand() * 0.05); }
        ctx.fillStyle = 'rgba(4, 30, 42, 0.7)';
        if (x > -CX) ctx.fillRect(x, z, 0.014, 0.235);
        x += l + 0.001;
      }
      ctx.fillStyle = 'rgba(4, 30, 42, 0.6)';
      ctx.fillRect(-CX, z, CX * 2, 0.014);
    }
    ctx.strokeStyle = 'rgba(240, 214, 184, 0.72)';
    ctx.lineWidth = 0.07;
    ctx.strokeRect(-CX + 0.22, -CZ + 0.22, CX * 2 - 0.44, CZ * 2 - 0.44);
    for (const half of [0, Math.PI]) {
      ctx.save();
      ctx.rotate(half);
      if (art.logo) for (const [x, z, w, a] of [[-2.85, 0.6, 1.7, 0.75], [-1.9, -4.2, 3.8, 0.75]]) { ctx.globalAlpha = a; ctx.drawImage(art.logo, x, z, w, w * art.logo.height / art.logo.width); }
      ctx.globalAlpha = 0.75;
      S.FAN.forEach((c, n) => { ctx.fillStyle = c; ctx.save(); ctx.translate(2.05 + n * 0.17, 4.48); ctx.rotate(0.4); ctx.fillRect(0, -1.7, 0.11, 1.55); ctx.restore(); });
      ctx.restore();
    }
    // Sand blown over the boards
    for (let i = 0; i < 260; i++) {
      const side = rand() < 0.6, x = side ? (rand() < 0.5 ? -1 : 1) * (CX - rand() * rand() * 0.7) : (rand() - 0.5) * 2 * CX, z = side ? (rand() - 0.5) * 2 * CZ : (rand() < 0.5 ? -1 : 1) * (CZ - rand() * rand() * 0.5), r = 0.05 + rand() * rand() * 0.34;
      const g = ctx.createRadialGradient(x, z, 0, x, z, r);
      g.addColorStop(0, 'rgba(188, 130, 90, 0.62)'); g.addColorStop(1, 'rgba(188, 130, 90, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, z - r, r * 2, r * 2);
    }
  }

  // --- One sheet with every sign
  const SHEET = { bar: [0, 0, 640, 200], shack: [0, 200, 640, 200], band: [0, 400, 1024, 96], flag: [642, 2, 124, 390], sun: [768, 0, 256, 256], gull: [776, 272, 96, 48], sail: [896, 264, 128, 128] };
  function paintSigns(ctx, art) {
    const S = SH.stage3d;
    const logo = (x, y, w) => { if (art.logo) ctx.drawImage(art.logo, x, y, w, w * art.logo.height / art.logo.width); };
    for (const [from, tint] of [[SHEET.bar, '#24325f'], [SHEET.shack, '#7a2f5c']]) {
      const [x, y, w, h] = from;
      S.roundRect(ctx, x + 8, y + 8, w - 16, h - 16, 30);
      ctx.fillStyle = '#c98a55';
      ctx.fill();
      S.roundRect(ctx, x + 20, y + 20, w - 40, h - 40, 20);
      ctx.fillStyle = tint;
      ctx.fill();
      logo(x + 72, y + 44, 496);
    }
    ctx.fillStyle = '#1c2a57';
    ctx.fillRect(...SHEET.band);
    for (let i = 0; i < 4; i++) logo(30 + i * 256, 420, 196);
    S.drawFanStrip(ctx, 0, 484, 1024, 12, 4);
    // A tall flag: the cards of the logo and the name running up it
    const f = ctx.createLinearGradient(0, 0, 0, 400);
    f.addColorStop(0, '#8a4fae'); f.addColorStop(1, '#d2466f');
    ctx.fillStyle = f;
    ctx.beginPath(); ctx.moveTo(644, 4); ctx.quadraticCurveTo(764, 20, 764, 130); ctx.lineTo(764, 396); ctx.lineTo(644, 396); ctx.fill();
    if (art.mark) ctx.drawImage(art.mark, 656, 40, 92, 92 * art.mark.height / art.mark.width);
    if (art.logo) { ctx.save(); ctx.translate(676, 386); ctx.rotate(-Math.PI / 2); ctx.drawImage(art.logo, 0, 0, 230, 230 * art.logo.height / art.logo.width); ctx.restore(); }
    const g = ctx.createRadialGradient(896, 128, 0, 896, 128, 126);
    [[0, 'rgba(255, 190, 92, 1)'], [0.3, 'rgba(252, 172, 78, 1)'], [0.33, 'rgba(255, 150, 80, 0.5)'], [0.6, 'rgba(255, 120, 80, 0.18)'], [1, 'rgba(255, 110, 90, 0)']].forEach(s => g.addColorStop(...s));
    ctx.fillStyle = g;
    ctx.fillRect(...SHEET.sun);
    ctx.strokeStyle = '#4a2f5e';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(782, 290); ctx.quadraticCurveTo(806, 276, 824, 304); ctx.quadraticCurveTo(842, 276, 866, 290); ctx.stroke();
    if (art.mark) ctx.drawImage(art.mark, 904, 280, 112, 112 * art.mark.height / art.mark.width);
  }

  /** One frond along +x: leaflets on both sides of a rib that bends down, seen from above and below. */
  function frond(THREE, long) {
    const pos = [], N = 8, rib = t => [long * (t - 0.12 * t * t), 0.34 * Math.sin(t * 2.2) - 0.95 * t * t * t * long * 0.62 - 0.1 * t, 0];
    for (let i = 0; i < N; i++) for (const s of [-1, 1]) {
      const t = i / N, a = rib(t), b = rib((i + 0.92) / N), w = 0.5 * Math.sin(Math.min(1, t * 1.25 + 0.2) * Math.PI * 0.86) + 0.06, tip = [b[0] + 0.2, b[1] - w * 0.55, s * w];
      const quad = [a, b, tip];
      for (const p of s > 0 ? [quad[0], quad[2], quad[1]] : quad) pos.push(...p);
      for (const p of s > 0 ? quad : [quad[0], quad[2], quad[1]]) pos.push(...p);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }

  function palm(THREE, m, x, z, height, lean, turn) {
    const rand = SH.stage3d.seeded(Math.round(Math.abs(x * 91 + z * 37))), N = 7, bend = t => lean * t * t;
    m.at(x, 0, z, turn);
    for (let i = 0; i < N; i++) {
      const a = i / N, b = (i + 1) / N, dx = bend(b) - bend(a), dy = height / N, r = 0.13 - 0.06 * a;
      m.add(new THREE.CylinderGeometry(r * 0.86, r * 1.06, Math.hypot(dx, dy) * 1.02, 7, 1, true), i % 2 ? '#8a5f48' : '#7a523f', (bend(a) + bend(b)) / 2, (a + b) / 2 * height, 0, { r: [0, 0, -Math.atan2(dx, dy)], sway: p => 0.05 * Math.pow(p.y / height, 2) });
    }
    const top = [lean, height, 0], sway = p => 0.05 + 0.05 * Math.hypot(p.x - top[0], p.z);
    for (let i = 0; i < 10; i++) m.add(frond(THREE, 1.45 + rand() * 0.5), ['#2c7a55', '#358a5a', '#256b50'][i % 3], top[0], top[1], top[2], { r: [0, i / 10 * Math.PI * 2 + rand() * 0.3, i % 2 ? 0.16 : -0.12], sway });
    for (let i = 0; i < 3; i++) m.ball(top[0] + Math.cos(i * 2.1) * 0.13, top[1] - 0.12, Math.sin(i * 2.1) * 0.13, 0.095, '#6b4430', { sway: 0.05 });
  }

  function build(THREE, { scene }) {
    const kit = window.SH_PONG_PLACE_KIT.create(THREE, scene), S = SH.stage3d;
    scene.background = new THREE.Color('#7a4288');
    scene.fog = null;
    kit.sky(paintSky);
    buildSand(THREE, kit);
    buildSea(THREE, kit);
    kit.floor(CX * 2 + 1.4, CZ * 2 + 1.4, 128, paintCourt, true);

    // The low sun from one side, violet sky everywhere, and warm light back from the sand and the court
    const sx = Math.sin(SUN) * 0.92, sz = -Math.cos(SUN) * 0.92, sy = 0.38;
    const light = (n, p) => {
      const sun = Math.max(0, n.x * sx + n.y * sy + n.z * sz), d = Math.hypot(p.x, p.z) || 1;
      const inward = Math.max(0, -(n.x * p.x + n.z * p.z) / d) * 0.42, up = 0.5 + 0.2 * n.y;
      return [up * 0.9 + sun * 1.05 + inward, up * 0.82 + sun * 0.58 + inward * 0.76, up * 1.12 + sun * 0.3 + inward * 0.6];
    };

    // --- Out at sea: hills in the haze, sailing boats
    const far = kit.solid(light), hill = (a, d, w, h, c) => far.at(Math.sin(a) * d, SEA - 1, -Math.cos(a) * d).add(new THREE.SphereGeometry(1, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2), c, 0, 0, 0, { s: [w, h, w], glow: true });
    [[0.62, 420, 74, 34, '#8f4f74'], [0.8, 400, 90, 22, '#844a72'], [-1.1, 430, 100, 40, '#8f4f74'], [2.5, 420, 86, 40, '#6a4584'], [2.78, 400, 60, 22, '#614080'], [-2.35, 430, 110, 30, '#6a4584'], [1.7, 420, 100, 26, '#774878']].forEach(h => hill(...h));
    const boat = (a, d, c, turn) => {
      far.at(Math.sin(a) * d, SEA, -Math.cos(a) * d, turn, 1.5);
      far.add(new THREE.ConeGeometry(1.1, 3.8, 3).scale(1, 1, 0.12), '#d8ad95', 0.6, 2.9, 0, { sway: 0.1 }).add(new THREE.ConeGeometry(0.8, 3, 3).scale(1, 1, 0.12), c, -0.8, 2.5, 0, { sway: 0.1 });
      far.box(0, 0, 0, 4, 0.6, 1, '#5b3350', { sway: 0.06 }).box(0, 0.5, 0, 3.4, 0.3, 0.7, '#c98a55', { sway: 0.06 });
    };
    boat(-0.05, 90, PINK, 0.3); boat(0.27, 96, GOLD, -0.4); boat(-0.62, 60, SKY, 0.2); boat(3.32, 80, GOLD, 0.3); boat(2.85, 64, PINK, -0.2); boat(1.2, 70, VIOLET, 1.2);
    far.build(true).renderOrder = -18;
    const sunAt = 300;
    kit.signs(1024, 496, paintSigns, [{ from: SHEET.sun, at: [Math.sin(SUN) * sunAt, 13, -Math.cos(SUN) * sunAt], size: [74, 74], turn: -SUN }], true).renderOrder = -25;
    const gulls = kit.signs(1024, 496, paintSigns, [[0.5, 6.5], [0.56, 7.4], [-0.75, 7], [2.7, 7.2], [2.76, 6.4], [3.6, 7.8]].map(([a, y], i) => ({ from: SHEET.gull, at: [Math.sin(a) * 44, y, -Math.cos(a) * 44], size: [1.7 - i % 2 * 0.4, 0.85 - i % 2 * 0.2], turn: -a })), true);

    const m = kit.solid(light), signs = [], lamps = [], folk = [];
    const wood = '#9a6444', dark = '#5a3a3c', straw = ['#a97a45', '#b98a4e', '#c79a5a'];
    const look = (x, z) => Math.atan2(-x, -z), person = (x, z, sit, y, turn) => folk.push({ at: [x, y || 0, z], turn: turn == null ? look(x, z) : turn, sit });
    const parasol = (x, z, a, b, tilt) => {
      m.at(x, 0, z, x * 2);
      m.tube(0, 0, 0, 0.03, 0.03, 2.25, CREAM, 6);
      for (let i = 0; i < 8; i++) m.add(new THREE.ConeGeometry(1.25, 0.5, 1, 1, true, i * Math.PI / 4, Math.PI / 4), i % 2 ? CREAM : a, 0, 2.2, 0, { r: [tilt, 0, 0] });
      m.add(new THREE.ConeGeometry(1.22, 0.42, 8, 1, true).scale(1, 1, -1), b, 0, 2.14, 0, { r: [tilt, 0, 0] });
    };
    const lounger = (x, z, turn, c) => { m.at(x, 0, z, turn).box(0, 0.24, 0.35, 0.62, 0.07, 1.3, c).box(0, 0.5, -0.5, 0.62, 0.07, 0.75, c, { r: [0.85, 0, 0] }); for (const i of [-1, 1]) for (const j of [-0.2, 0.9]) m.box(i * 0.26, 0, j, 0.05, 0.25, 0.05, wood); };
    const board = (x, z, turn, c, stripe) => { m.at(x, 0, z, turn); m.add(new THREE.SphereGeometry(1, 10, 8), c, 0, 0.95, 0, { s: [0.25, 1.05, 0.045], r: [-0.1, 0, 0.06] }).add(new THREE.SphereGeometry(1, 8, 8), stripe, 0, 0.95, 0.012, { s: [0.07, 1.0, 0.046], r: [-0.1, 0, 0.06] }); };
    const torch = (x, z) => {
      m.at(x, 0, z).tube(0, 0, 0, 0.035, 0.03, 1.35, wood, 6).tube(0, 1.32, 0, 0.05, 0.09, 0.16, dark, 7);
      m.add(new THREE.ConeGeometry(0.07, 0.26, 6), '#ffb24a', 0, 1.6, 0, { glow: true, sway: p => Math.max(0, p.y - 1.5) * 0.16 });
      lamps.push({ at: [x, 1.6, z], size: 1.1, color: '#ff8a3a', power: 0.55 });
    };
    const flag = (x, z, turn) => { m.at(x, 0, z).tube(0, 0, 0, 0.03, 0.02, 2.75, CREAM, 5); signs.push({ from: SHEET.flag, at: [x + Math.cos(turn) * 0.33, 1.72, z - Math.sin(turn) * 0.33], size: [0.64, 2.0], turn, sway: 0.07 }); };

    /** A hut with a counter towards the table. kind 0: the bar under straw. kind 1: the surf shack. */
    const hut = (x, z, kind) => {
      const turn = look(x, z) * 0.55 + (z > 0 ? Math.PI * 0.45 : 0) * Math.sign(look(x, z) || 1), s = Math.sin(turn), k = Math.cos(turn), out = (i, j) => [x + k * i + s * j, z - s * i + k * j];
      m.at(x, 0, z, turn);
      for (const i of [-1, 1]) for (const j of [-0.55, 0.62]) m.tube(i * 1.18, 0, j, 0.055, 0.05, 2.1, dark, 6);
      m.box(0, 0, -0.6, 2.4, 1.95, 0.06, kind ? '#8a4a68' : '#7a4f42').box(0, 0, 0.5, 2.4, 0.95, 0.3, kind ? '#3c5a86' : wood).box(0, 0.95, 0.54, 2.6, 0.07, 0.5, '#c98a55');
      for (let i = 0; i < 9; i++) m.box(-1.08 + i * 0.27, 0.04, 0.655, 0.04, 0.88, 0.02, kind ? '#4a6d9c' : '#86543c');
      m.box(0, 1.3, -0.45, 2.2, 0.05, 0.24, '#c98a55');
      for (let i = 0; i < 11; i++) m.tube(-1 + i * 0.2, 1.35, -0.45, 0.04, 0.025, 0.2 + i * 7 % 3 * 0.04, ['#ffb24a', '#3fb8a0', PINK, SKY, VIOLET][i % 5], 5, { glow: i % 2 === 0 });
      if (kind) for (let i = 0; i < 9; i++) m.box(-1.28 + i * 0.32, 2.04, 0.05, 0.32, 0.06, 1.9, i % 2 ? CREAM : '#d2466f', { r: [0.14, 0, 0] });
      else straw.forEach((c, i) => m.add(new THREE.ConeGeometry(2.05 - i * 0.5, 0.62, 12), c, 0, 2.2 + i * 0.3, 0, { s: [1, 1, 0.72], sway: 0.006 }));
      const front = out(0, kind ? 1.02 : 1.36), low = out(0, 0.675);
      signs.push({ from: kind ? SHEET.shack : SHEET.bar, at: [front[0], kind ? 2.42 : 2.18, front[1]], size: [2.3, 0.72], turn });
      const bulbs = 9;
      for (let i = 0; i < bulbs; i++) { const q = out(-1.2 + i * 0.3, kind ? 0.98 : 1.2), y = 1.86 - 0.12 * Math.sin(i / (bulbs - 1) * Math.PI); m.at().ball(q[0], y, q[1], 0.032, i % 2 ? '#ffb95e' : S.FAN[(i >> 1) % 4], { glow: true }); lamps.push({ at: [q[0], y, q[1]], size: 0.42, color: i % 2 ? '#ffb95e' : S.FAN[(i >> 1) % 4], power: 0.45 }); }
      lamps.push({ at: [x, 1.55, z], size: 2.6, tall: 0.55, color: '#ff9040', power: 0.28 });
      const keep = out(0.1, -0.05);
      person(keep[0], keep[1], 0, 0, turn);
      for (const i of [-0.75, 0.7]) { const q = out(i, 1.12); m.at(q[0], 0, q[1]).tube(0, 0, 0, 0.14, 0.11, 0.62, dark, 7).tube(0, 0.6, 0, 0.18, 0.18, 0.06, i < 0 ? '#d2466f' : '#2f86c4', 9); person(q[0], q[1], 1, 0.67); }
      return low;
    };

    // --- What the first player sees: the bar on the right, parasols on the left, the sun between
    hut(4.75, -5.9, 0);
    parasol(-4.5, -6.0, '#d2466f', '#8a3358', 0.12);
    lounger(-5.0, -5.5, 0.6, SKY); lounger(-3.95, -5.7, 0.45, GOLD);
    person(-4.88, -5.42, 1, 0.34); person(-3.86, -5.6, 1, 0.34);
    person(-2.1, -5.85); person(1.75, -5.75); person(2.3, -6.0);
    board(-2.95, -6.6, 0.25, '#e9c9a0', PINK); board(-2.45, -6.8, 0.1, '#2f9b9b', CREAM);
    palm(THREE, m, -6.6, -6.6, 3.0, 1.0, 0.5); palm(THREE, m, 7.1, -6.4, 3.7, -0.9, 0.3); palm(THREE, m, -7.6, -3.4, 3.4, 0.8, 0.2);
    flag(-3.2, -5.3, 0);
    // --- What the second player sees: the surf shack, and people around the fire
    hut(-4.75, 5.9, 1);
    board(-6.4, 4.4, 2.2, PINK, CREAM); board(-6.7, 3.8, 2.0, '#5a7fd0', GOLD);
    const fire = [4.35, 6.3];
    m.at(fire[0], 0, fire[1]);
    for (let i = 0; i < 9; i++) m.ball(Math.cos(i * 0.7) * 0.42, 0.05, Math.sin(i * 0.7) * 0.42, 0.11, '#6b5560');
    for (let i = 0; i < 4; i++) m.add(new THREE.CylinderGeometry(0.05, 0.06, 0.7, 6), dark, 0, 0.18, 0, { r: [1.1, i * 0.8, 0] });
    for (const [x, z, r, h, c] of [[0, 0, 0.2, 0.75, '#ff7a2e'], [0.1, 0.06, 0.12, 0.5, '#ffb24a'], [-0.11, 0.03, 0.12, 0.45, '#ff9a3a']]) m.add(new THREE.ConeGeometry(r, h, 7), c, x, 0.15 + h / 2, z, { glow: true, sway: p => Math.max(0, p.y - 0.3) * 0.12 });
    lamps.push({ at: [fire[0], 0.6, fire[1]], size: 3.4, color: '#ff7a2e', power: 0.5 });
    for (const [x, z] of [[5.45, 5.8], [3.35, 6.95], [5.0, 7.2], [4.2, 7.45]]) { m.at(x, 0, z, look(x, z)).add(new THREE.CylinderGeometry(0.19, 0.19, 0.6, 8), wood, 0, 0.19, 0, { r: [0, 0, Math.PI / 2] }); person(x, z, 1, 0.38); }
    parasol(2.35, 6.7, '#2f86c4', '#24507f', -0.1);
    person(-1.75, 5.8); person(-2.3, 5.95); person(1.9, 5.9);
    palm(THREE, m, 6.8, 6.4, 3.1, -1.1, -0.4); palm(THREE, m, -7.0, 6.9, 3.6, 0.9, -0.3); palm(THREE, m, 7.7, 2.6, 3.5, -0.8, 0);
    flag(3.2, 5.3, Math.PI);

    // --- Around the court: torches at the sides, the name at both ends, a ball and a cool box
    for (const i of [-1, 1]) for (const j of [-1, 1]) torch(i * 4.95, j * 3.2);
    for (const s of [-1, 1]) {
      signs.push({ from: SHEET.band, at: [0, 0.3, s * 5.02], size: [4.6, 0.43], turn: s < 0 ? 0 : Math.PI });
      m.at(0, 0, s * 5.06).box(0, 0.04, s * 0.02, 4.7, 0.5, 0.05, dark);
      for (const i of [-1, 1]) m.tube(i * 2.38, 0, 0, 0.05, 0.05, 0.62, wood, 6);
    }
    m.at(-3.75, 0, -4.1).ball(0, 0.2, 0, 0.2, PINK).at(3.9, 0, 3.6, 0.4).box(0, 0, 0, 0.6, 0.36, 0.38, '#2f86c4').box(0, 0.36, 0, 0.62, 0.07, 0.4, CREAM);
    m.build();
    signs.sort((a, b) => Math.abs(b.at[2]) - Math.abs(a.at[2]));
    kit.signs(1024, 496, paintSigns, signs);
    kit.glows(lamps);
    kit.people(folk, { lit: [1.0, 0.82, 0.7], shade: [0.46, 0.34, 0.5], shirts: [...S.FAN, '#3f7fc4', '#2f9b9b', '#d2466f'] });

    let turn = 0;
    return kit.place(dt => {
      turn += dt * 0.35;
      gulls.position.set(Math.sin(turn) * 5, Math.sin(turn * 1.7) * 0.5, 0);
      gulls.updateMatrix();
    }, { tableShadow: false, shine: { low: '#c9646a', high: '#4a3a80', lamps: 0 } });
  }

  (window.SH_PONG_PLACES = window.SH_PONG_PLACES || {}).beach = { label: 'Beach', ambience: 'beach', build };
})();
