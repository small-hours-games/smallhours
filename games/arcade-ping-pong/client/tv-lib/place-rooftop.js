// Small Hours Ping Pong: a rooftop at night. A warm timber deck under string lights, neon signs, a bar
// and a few friends at the wall, and around it all the city with its lit windows and a moon.
// The same party from both ends: each player looks at a sign, some people and a skyline of their own.
(function () {
  'use strict';

  const X = 5.2, Z = 6.5, WALL = 0.72;             // the deck reaches this far, and the wall around it
  const INK = '#0b0a24', PINK = '#ff5c8a', SKY = '#38bdf8', GOLD = '#ffc24d', VIOLET = '#a78bfa';

  function paintSky(ctx, w, h, xOf, yOf) {
    const g = ctx.createLinearGradient(0, yOf(50), 0, yOf(-6));
    [[0, '#070a22'], [0.45, '#0d1036'], [0.7, '#1d1850'], [0.86, '#3c2468'], [1, '#6a3475']].forEach(s => g.addColorStop(...s));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const rand = SH.stage3d.seeded(5);
    for (let i = 0; i < 420; i++) {
      const y = rand() * yOf(3);
      ctx.fillStyle = `rgba(214, 224, 255, ${0.15 + rand() * 0.55})`;
      ctx.fillRect(rand() * w, y, 1.4, 1.4);
    }
    // Thin clouds, lit from below by the town
    for (let i = 0; i < 26; i++) {
      const x = rand() * w, y = yOf(2 + rand() * 16), r = 60 + rand() * 150;
      for (const o of [-w, 0, w]) {
        ctx.save();
        ctx.translate(x + o, y);
        ctx.scale(1, 0.05 + rand() * 0.02);
        const c = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        c.addColorStop(0, 'rgba(150, 92, 170, 0.34)');
        c.addColorStop(1, 'rgba(150, 92, 170, 0)');
        ctx.fillStyle = c;
        ctx.fillRect(-r, -r, r * 2, r * 2);
        ctx.restore();
      }
    }
  }

  function paintDeck(ctx, art) {
    const S = SH.stage3d, rand = S.seeded(9), tones = ['#7d4a30', '#87512f', '#744329', '#8f5a37', '#6d3f2a'];
    for (let x = -X; x < X; x += 0.2) {
      for (let z = -Z - rand() * 2; z < Z;) {
        const l = 1.8 + rand() * 1.6;
        ctx.fillStyle = tones[Math.floor(rand() * 5)];
        ctx.fillRect(x, z, 0.2, l);
        ctx.fillStyle = 'rgba(40, 14, 18, 0.16)';
        for (let i = 0; i < 3; i++) ctx.fillRect(x + rand() * 0.18, z + rand() * l * 0.5, 0.008, l * 0.5);
        ctx.fillStyle = 'rgba(22, 8, 20, 0.75)';
        ctx.fillRect(x, z, 0.2, 0.014);
        z += l;
      }
      ctx.fillStyle = 'rgba(22, 8, 20, 0.75)';
      ctx.fillRect(x, -Z, 0.014, Z * 2);
    }
    for (const half of [0, Math.PI]) {
      ctx.save();
      ctx.rotate(half);
      // The name, painted on the boards and a little worn: beside the table and behind the rival
      if (art.logo) for (const [x, z, w, a] of [[-3.05, 0.55, 1.9, 0.62], [-2.3, -4.9, 4.6, 0.7]]) { ctx.globalAlpha = a; ctx.drawImage(art.logo, x, z, w, w * art.logo.height / art.logo.width); }
      S.FAN.forEach((c, n) => { ctx.globalAlpha = 0.6; ctx.fillStyle = c; ctx.fillRect(-3.3 + n * 0.09, -Z, 0.06, Z * 2); });
      ctx.restore();
    }
    // Lamp light in the middle, night towards the wall
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 8);
    [[0, 'rgba(12, 8, 40, 0)'], [0.45, 'rgba(12, 8, 40, 0.16)'], [1, 'rgba(12, 8, 40, 0.8)']].forEach(s => g.addColorStop(...s));
    ctx.fillStyle = g;
    ctx.fillRect(-X, -Z, X * 2, Z * 2);
  }

  // --- One sheet with every sign
  const SHEET = { logo: [0, 0, 640, 208], pong: [640, 0, 384, 208], late: [0, 208, 512, 160], front: [512, 208, 512, 160], band: [0, 368, 1024, 88], moon: [0, 470, 280, 280], games: [280, 456, 144, 440], ship: [424, 464, 560, 202] };
  function paintSigns(ctx, art) {
    const S = SH.stage3d;
    const board = ([x, y, w, h], line, fill) => {
      S.roundRect(ctx, x + 12, y + 12, w - 24, h - 24, 26);
      ctx.fillStyle = fill || 'rgba(12, 9, 34, 0.93)';
      ctx.fill();
      if (!line) return;
      ctx.save();
      ctx.shadowColor = line;
      ctx.lineWidth = 5;
      ctx.strokeStyle = line;
      for (const b of [20, 8]) { ctx.shadowBlur = b; ctx.stroke(); }
      ctx.restore();
    };
    const neon = (text, x, y, size, color) => {
      ctx.save();
      ctx.font = `700 ${size}px Fredoka, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.shadowColor = color;
      ctx.strokeStyle = color;
      ctx.lineWidth = size * 0.13;
      for (const b of [34, 16]) { ctx.shadowBlur = b; ctx.strokeText(text, x, y); }
      ctx.shadowBlur = 0;
      ctx.lineWidth = size * 0.045;
      ctx.strokeStyle = '#fff3f0';
      ctx.strokeText(text, x, y);
      ctx.restore();
    };
    const logo = (x, y, w, glow) => {
      if (!art.logo) return;
      ctx.save();
      if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = 26; ctx.drawImage(art.logo, x, y, w, w * art.logo.height / art.logo.width); }
      ctx.drawImage(art.logo, x, y, w, w * art.logo.height / art.logo.width);
      ctx.restore();
    };
    board(SHEET.logo, PINK);
    logo(70, 47, 500, '#ff8fb0');
    board(SHEET.pong, SKY);
    neon('PING', 832, 66, 72, GOLD);
    neon('PONG', 832, 140, 72, SKY);
    board(SHEET.late, VIOLET);
    neon('OPEN LATE', 256, 292, 74, PINK);
    ctx.fillStyle = '#1a1442';
    ctx.fillRect(...SHEET.front);
    S.FAN.forEach((f, n) => { ctx.save(); ctx.beginPath(); ctx.rect(...SHEET.front); ctx.clip(); ctx.fillStyle = f; ctx.translate(906 + n * 34, 385); ctx.rotate(0.4); ctx.fillRect(0, -230, 22, 260); ctx.restore(); });
    logo(540, 246, 340);
    ctx.fillStyle = '#120f30';
    ctx.fillRect(...SHEET.band);
    for (let i = 0; i < 4; i++) logo(30 + i * 256, 386, 196);
    S.drawFanStrip(ctx, 0, 446, 1024, 10, 4);
    // The moon of the logo, with its shine. It is cut out first and the shine goes behind it.
    ctx.save();
    ctx.beginPath(); ctx.rect(...SHEET.moon); ctx.clip();
    S.drawMoon(ctx, 134, 616, 66, '#ffe08a');
    ctx.globalCompositeOperation = 'destination-over';
    const m = ctx.createRadialGradient(140, 610, 20, 140, 610, 132);
    m.addColorStop(0, 'rgba(255, 214, 130, 0.42)'); m.addColorStop(0.45, 'rgba(214, 150, 190, 0.16)'); m.addColorStop(1, 'rgba(180, 120, 200, 0)');
    ctx.fillStyle = m;
    ctx.fillRect(...SHEET.moon);
    ctx.restore();
    board(SHEET.games, GOLD);
    'GAMES'.split('').forEach((l, i) => neon(l, 352, 516 + i * 80, 66, [SKY, VIOLET, PINK, GOLD, SKY][i]));
// An airship with the logo, lit from below
    ctx.fillStyle = '#4a3a7a';
    for (const [y0, y1] of [[500, 545], [622, 577]]) { ctx.beginPath(); ctx.moveTo(440, y0); ctx.lineTo(500, y0); ctx.lineTo(560, y1); ctx.lineTo(470, y1); ctx.fill(); }
    S.roundRect(ctx, 660, 628, 110, 26, 10); ctx.fill();
    const hull = ctx.createLinearGradient(0, 480, 0, 644);
    hull.addColorStop(0, '#2c2566'); hull.addColorStop(0.55, '#4a3a92'); hull.addColorStop(1, '#c0669c');
    ctx.fillStyle = hull;
    ctx.beginPath(); ctx.ellipse(715, 561, 255, 76, 0, 0, Math.PI * 2); ctx.fill();
    logo(560, 512, 310);
  }

  /** Windows, 16 x 16 of them: where there is no lamp the picture is black and the wall shows. */
  function paintWindows(ctx) {
    const rand = SH.stage3d.seeded(31), lamps = ['#c98a3c', '#b8742f', '#d79a4c', '#8a5a34', '#4a7fa8', '#a8527c'];
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 16; y++) {
      const floorOn = rand() < 0.16;
      for (let x = 0; x < 16; x++) {
        if (rand() > (floorOn ? 0.8 : 0.26)) continue;
        ctx.globalAlpha = 0.45 + rand() * 0.55;
        ctx.fillStyle = floorOn ? lamps[0] : lamps[Math.floor(rand() * lamps.length)];
        ctx.fillRect(x * 16 + 4, y * 16 + 3, 8, 10);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** The town: boxes from far to near, two or three walls each, in the haze of its own lights. */
  function buildCity(THREE, kit) {
    const rand = SH.stage3d.seeded(77), list = [], pos = [], uv = [], tint = [], idx = [], c = new THREE.Color(), haze = new THREE.Color();
    const ring = (n, r, spread, low, high, w, cell, mist) => {
      for (let i = 0; i < n; i++) {
        const a = (i + rand() * 0.7) / n * Math.PI * 2, d = r + rand() * spread;
        list.push({ x: Math.sin(a) * d, z: -Math.cos(a) * d, d, turn: -a + (rand() - 0.5) * 0.9, w: w * (0.6 + rand() * 0.7), t: w * (0.6 + rand() * 0.6), top: low + Math.pow(rand(), 1.6) * (high - low), cell, mist });
      }
    };
    ring(76, 210, 60, 6, 44, 17, 2.1, 0.72);
    ring(46, 112, 40, 0, 25, 14, 1.25, 0.42);
    ring(24, 58, 20, -6, 8.5, 12, 0.78, 0.16);
    ring(13, 30, 8, -5.5, -0.6, 9, 0.55, 0);
    list.sort((a, b) => b.d - a.d);
    const walls = ['#1b1a45', '#241c4e', '#17204a', '#2b1f4a', '#1d2752'], LOW = -46;
    for (const b of list) {
      const s = Math.sin(b.turn), k = Math.cos(b.turn), wall = walls[Math.floor(rand() * 5)];
      const at = (i, y, j) => [b.x + k * i * b.w / 2 + s * j * b.t / 2, y, b.z - s * i * b.w / 2 + k * j * b.t / 2];
      const face = (p, u, v, shade) => {
        const o = pos.length / 3, u0 = Math.floor(rand() * 16) / 16, v0 = Math.floor(rand() * 16) / 16;
        p.forEach((q, i) => {
          pos.push(...q);
          uv.push(u0 + (i === 1 || i === 2 ? u : 0), v0 + (i > 1 ? v : 0));
          // Towards the streets and into the distance everything melts into violet
          const deep = Math.min(1, Math.max(0, (b.top - q[1]) / 50));
          c.set(wall).multiplyScalar(shade).lerp(haze.set('#6a3475'), Math.min(0.9, b.mist * 0.62 + deep * 0.4)).convertLinearToSRGB();
          tint.push(c.r, c.g, c.b, u ? 0.82 - b.mist * 0.45 : 0);
        });
        idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
      };
      const cells = m => Math.max(2, Math.round(m / b.cell)) / 16, high = cells(b.top - LOW);
      for (const [i, j, len, shade] of [[0, 1, b.w, 1], [1, 0, b.t, 0.72], [0, -1, b.w, 0.9], [-1, 0, b.t, 0.6]]) {
        // Only walls that can be seen from the deck
        const nx = k * i + s * j, nz = -s * i + k * j, mid = at(i, 0, j);
        if (nx * mid[0] + nz * mid[2] > 0) continue;
        const e = (a, y) => at(i ? i : a * j, y, j ? j : -a * i);
        face([e(-1, LOW), e(1, LOW), e(1, b.top), e(-1, b.top)], cells(len), high, shade);
      }
      if (b.top < 1.5) face([at(-1, b.top, 1), at(1, b.top, 1), at(1, b.top, -1), at(-1, b.top, -1)], 0, 0, 1.5);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', kit.floats(pos, 3));
    g.setAttribute('uv', kit.floats(uv, 2));
    g.setAttribute('aTint', kit.floats(tint, 4));
    g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: {}, depthTest: false, depthWrite: false,
      vertexShader: `attribute vec4 aTint; varying vec2 vUv; varying mediump vec4 vC; void main(){ vUv = uv; vC = aTint; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); ${window.SH_PONG_PLACE_KIT.NEAR} }`,
      fragmentShader: 'uniform sampler2D uMap; varying vec2 vUv; varying mediump vec4 vC; void main(){ gl_FragColor = vec4(vC.rgb + texture2D(uMap, vUv).rgb * vC.a, 1.0); }',
    });
    const t = kit.rawPicture(256, 256, paintWindows, mat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    kit.still(new THREE.Mesh(g, mat)).renderOrder = window.SH_PONG_PLACE_KIT.BACK.far;
  }

  function build(THREE, { scene }) {
    const kit = window.SH_PONG_PLACE_KIT.create(THREE, scene), S = SH.stage3d;
    scene.background = new THREE.Color('#1d1850');
    scene.fog = null;
    kit.sky(paintSky);
    buildCity(THREE, kit);
    kit.floor(X * 2, Z * 2, 118, paintDeck);

    // Warm light from the strings above, violet night in the shade
    const light = (n, p) => {
      const dx = -p.x * 0.75, dy = 3.1 - p.y, dz = -p.z * 0.75, d = Math.hypot(dx, dy, dz) || 1;
      const warm = Math.max(0, (n.x * dx + n.y * dy + n.z * dz) / d) * 1.5 / (1 + d * d * 0.03), up = n.y * 0.1 + 0.3;
      return [up * 0.95 + warm, up * 0.9 + warm * 0.76, up * 1.7 + warm * 0.5];
    };
    const m = kit.solid(light), signs = [], lamps = [], folk = [];
    const brick = '#5b3a52', cope = '#8a6f92', steel = '#39406a', wood = '#8a5433', dark = '#201c3e';

    // --- The wall around the deck, a line of neon along its top
    m.at();
    for (const s of [-1, 1]) {
      m.box(0, 0, s * (Z + 0.1), X * 2 + 0.4, WALL, 0.2, brick).box(0, WALL, s * (Z + 0.1), X * 2 + 0.5, 0.07, 0.32, cope);
      m.box(s * (X + 0.1), 0, 0, 0.2, WALL, Z * 2, brick).box(s * (X + 0.1), WALL, 0, 0.32, 0.07, Z * 2, cope);
      S.FAN.forEach((c, i) => {
        m.box(-X + (i + 0.5) * X / 2, WALL - 0.05, s * (Z - 0.015), X / 2 - 0.05, 0.03, 0.03, c, { glow: true });
        m.box(s * (X - 0.015), WALL - 0.05, -Z + (i + 0.5) * Z / 2, 0.03, 0.03, Z / 2 - 0.05, c, { glow: true });
      });
    }

    // --- String lights from pole to pole
    const cable = (a, b, sag, n) => {
      const p = i => { const t = i / n; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; };
      for (let i = 0; i < n; i++) {
        const u = p(i), v = p(i + 1), dx = v[0] - u[0], dy = v[1] - u[1], dz = v[2] - u[2], len = Math.hypot(dx, dy, dz), flat = Math.hypot(dx, dz);
        m.add(new THREE.BoxGeometry(0.014, 0.014, len), '#17142e', (u[0] + v[0]) / 2, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2, { r: [-Math.atan2(dy, flat), Math.atan2(dx, dz), 0] });
        if (!i) continue;
        const c = i % 5 === 2 ? S.FAN[(i / 5 | 0) % 4] : '#ffb95e';
        m.ball(u[0], u[1] - 0.06, u[2], 0.034, c, { glow: true });
        lamps.push({ at: [u[0], u[1] - 0.06, u[2]], size: 0.46, color: c, power: 0.5 });
        if (i % 2) lamps.push({ at: [u[0], -u[1], u[2]], size: 0.5, tall: 2.6, color: c, power: 0.13 });   // its shine in the varnish
      }
    };
    const H = 3.45, posts = [-Z + 0.15, 0, Z - 0.15];
    for (const x of [-X + 0.12, X - 0.12]) for (const z of posts) { m.tube(x, 0, z, 0.035, 0.03, H + 0.05, dark, 6); m.box(x, 0, z, 0.24, 0.16, 0.24, '#4a4468'); }
    for (const z of [posts[0], posts[2]]) cable([-X + 0.12, H, z], [X - 0.12, H, z], 0.72, 18);
    for (const s of [-1, 1]) for (const e of [-1, 1]) cable([s * (X - 0.12), H, 0], [s * (X - 0.12), H, e * (Z - 0.15)], 0.5, 11);
    for (const e of [-1, 1]) { cable([-X + 0.12, H, 0], [0, H + 0.25, e * 3.2], 0.45, 9); cable([X - 0.12, H, 0], [0, H + 0.25, e * 3.2], 0.45, 9); }

    /** A sign on two posts, with its shine on the deck. */
    const sign = (from, x, y, z, w, turn, hum, legs) => {
      const h = w * from[3] / from[2];
      signs.push({ from, at: [x, -y, z], size: [w, h * 1.5], turn, light: -0.3, hum, flip: true }, { from, at: [x, y, z], size: [w, h], turn, hum });
      if (legs) { m.at(x, 0, z, turn); for (const s of [-1, 1]) m.box(s * w * 0.36, 0, -0.06, 0.06, y + h * 0.3, 0.05, dark); }
    };
    const plant = (x, z, size) => {
      m.at(x, 0, z, x + z, size);
      m.box(0, 0, 0, 0.5, 0.42, 0.5, '#6d4a7c');
      [[0, 0.62, 0, 0.3], [0.17, 0.52, 0.12, 0.2], [-0.16, 0.55, -0.1, 0.22], [0.02, 0.86, 0.02, 0.2]].forEach((b, i) => m.ball(b[0], b[1], b[2], b[3], i % 2 ? '#2f8f6a' : '#267a62', { sway: 0.012 }));
    };
    const table = (x, z) => { m.at(x, 0, z, 0.4); m.tube(0, 0, 0, 0.16, 0.16, 0.03, dark, 10).tube(0, 0, 0, 0.03, 0.03, 0.95, steel, 6).tube(0, 0.95, 0, 0.32, 0.32, 0.04, wood, 12).tube(0.1, 0.99, 0.05, 0.03, 0.04, 0.12, PINK, 6, { glow: true }).tube(-0.12, 0.99, -0.04, 0.03, 0.04, 0.12, GOLD, 6, { glow: true }); };
    const person = (x, z, turn, sit, y) => folk.push({ at: [x, y || 0, z], turn, sit });

    // --- Each end: s = -1 is what the first player sees, 1 the second
    for (const s of [-1, 1]) {
      const far = s * Z, face = s < 0 ? 0 : Math.PI, at = x => -s * x;           // at(x): x as that player sees it, right is +
      const look = (x, z) => Math.atan2(-x, -z);
      // The bar: a counter, a roof with lamps, bottles
      const bx = at(3.75), bz = far - s * 0.75;
      m.at(bx, 0, bz, face);
      m.box(0, 0, 0.35, 2.3, 0.98, 0.36, '#3a2a63').box(0, 0.98, 0.37, 2.46, 0.06, 0.52, wood);
      for (const e of [-1, 1]) m.box(e * 1.12, 0, -0.3, 0.08, 2.05, 0.08, dark).box(e * 1.12, 0, 0.5, 0.08, 1.9, 0.08, dark);
      m.box(0, 1.0, -0.42, 2.2, 0.05, 0.22, wood).box(0, 1.36, -0.42, 2.2, 0.05, 0.22, wood).box(0, 0, -0.52, 2.3, 2.0, 0.04, '#2a1f4e');
      for (let i = 0; i < 22; i++) m.tube(-1 + (i % 11) * 0.2, i < 11 ? 1.05 : 1.41, -0.42, 0.035, 0.022, 0.2 + (i * 7 % 3) * 0.03, ['#c8892f', '#2f9b7c', '#b8436a', '#3c7fc0', '#8c6bd0'][i * 3 % 5], 5, { glow: i % 3 === 0 });
      for (let i = 0; i < 8; i++) m.box(-1.12 + i * 0.32, 1.95, 0.16, 0.32, 0.05, 1.1, i % 2 ? '#e8d9e6' : s < 0 ? '#d0406c' : '#2f86c4', { r: [0.13, 0, 0] });
      lamps.push({ at: [bx, 1.7, bz], size: 2.6, tall: 0.5, color: '#ff9d4a', power: 0.3 });
      signs.push({ from: SHEET.front, at: [bx, 0.52, bz - s * 0.545], size: [2.2, 0.69], turn: face, light: 0.85 });
      sign(s < 0 ? SHEET.pong : SHEET.late, bx, 2.42, bz - s * 0.62, s < 0 ? 1.45 : 2.1, face, 1);
      person(bx, bz + s * 0.05, face);
      for (const e of [-0.62, 0.5]) {
        const x = at(3.75 + e), z = bz - s * 0.98;
        m.at(x, 0, z).tube(0, 0, 0, 0.15, 0.15, 0.03, dark, 8).tube(0, 0, 0, 0.025, 0.025, 0.6, steel, 5).tube(0, 0.6, 0, 0.17, 0.17, 0.06, '#c23a62', 9);
        person(x, z, look(x, z), 1, 0.68);
      }
      // The big sign with friends on both sides of it
      sign(SHEET.logo, at(-3.3), 1.62, far - s * 0.3, 3.1, face, 1, true);
      // Between them the wall carries the name, behind the rival
      signs.push({ from: SHEET.band, at: [0, 0.34, far - s * 0.012], size: [5.6, 0.48], turn: face, light: 0.75 });
      [[-1.45, 0.42], [-0.98, 0.36], [1.35, 0.4], [1.9, 0.5]].forEach(([x, d]) => person(at(x), far - s * d, look(at(x), far)));
      table(at(1.62), far - s * 0.95);
      plant(at(-4.85), far - s * 0.75, 1.15);
      plant(at(2.35), far - s * 0.35, 0.95);
      // A sofa along the left wall
      const sx = at(-4.62), sz = far - s * 2.6;
      m.at(sx, 0, sz, sx < 0 ? Math.PI / 2 : -Math.PI / 2);
      m.box(0, 0, 0, 2.1, 0.4, 0.72, '#4b3f8f').box(0, 0.4, -0.3, 2.1, 0.42, 0.16, '#5a4ca6').box(-1.0, 0.4, 0, 0.16, 0.2, 0.72, '#5a4ca6').box(1.0, 0.4, 0, 0.16, 0.2, 0.72, '#5a4ca6');
      m.box(0.55, 0.42, -0.14, 0.36, 0.34, 0.12, GOLD, { r: [-0.25, 0, 0.1] }).box(-0.6, 0.42, -0.14, 0.36, 0.34, 0.12, PINK, { r: [-0.25, 0, -0.15] });
      person(sx, sz + 0.42, look(sx, sz), 1, 0.44);
      person(sx, sz - 0.4, look(sx, sz), 1, 0.44);
      plant(at(4.85), s * 2.2, 1.1);
    }

    // --- Neighbours: a water tower and a chimney with a sign, just outside the wall
    m.build();
    const out = kit.solid(light);
    out.at(-8.6, -3, -10.5, 0.3);
    for (const a of [-1, 1]) for (const b of [-1, 1]) out.box(a * 0.75, 0, b * 0.75, 0.12, 4.4, 0.12, dark);
    out.tube(0, 4.3, 0, 1.25, 1.2, 1.7, '#7a4a48', 14).tube(0, 6.0, 0, 1.4, 0.05, 0.75, '#4c3558', 14).tube(0, 4.75, 0, 1.27, 1.26, 0.06, dark, 14).tube(0, 5.45, 0, 1.25, 1.24, 0.06, dark, 14);
    out.at(9.6, -3, 11.5).box(0, 0, 0, 2.2, 6.6, 2.2, '#4a3358').box(0, 6.6, 0, 2.4, 0.16, 2.4, '#6b4d78');
    signs.push({ from: SHEET.games, at: [8.2, 2.1, 10.3], size: [1.05, 3.2], turn: Math.PI + 0.65, hum: 1 });
    signs.push({ from: SHEET.games, at: [8.6, 1.7, -11], size: [1.05, 3.2], turn: -0.6, hum: 1 });
    out.at(8.65, -3, -11.2, -0.6).box(0, 0, 0, 1.3, 6.4, 0.3, dark);
    out.build(false, true);

    signs.forEach(q => { if (q.flip) q.from = [q.from[0], q.from[1] + q.from[3], q.from[2], -q.from[3]]; });
    signs.sort((a, b) => Math.abs(b.at[2]) - Math.abs(a.at[2]));
    kit.signs(1024, 900, paintSigns, signs);
    // The moon for one end and an airship that drifts past for the other
    kit.signs(1024, 900, paintSigns, [{ from: SHEET.moon, at: [-15.5, 7, -38], size: [7.4, 7.4] }], true);
    const ship = kit.signs(1024, 900, paintSigns, [{ from: SHEET.ship, at: [0, 7.6, 60], size: [15, 5.6], turn: Math.PI }], true);
    kit.glows(lamps);
    kit.people(folk, { lit: [1.0, 0.86, 0.72], shade: [0.34, 0.28, 0.5], shirts: [...S.FAN, '#4a63c8', '#2f9b7c', '#d0406c'] });
    let drift = 0;
    return kit.place(dt => {
      drift += dt * 0.03;
      ship.position.x = 24 * Math.cos(drift);
      ship.updateMatrix();
    }, { tableShadow: false, shine: { low: '#7a3f86', high: '#141038', lamps: 0.55, color: '#ffb866' } });
  }

  (window.SH_PONG_PLACES = window.SH_PONG_PLACES || {}).rooftop = { label: 'Rooftop', ambience: 'rooftop', build };
})();
