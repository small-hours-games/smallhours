// Small Hours Tennis: a blue court laid out on an old square, one evening in the city. Houses with lit
// windows all around, cafés, plane trees, strings of lamps, bikes along the fence and people behind it.
// The first player sees the town hall, the second a street with a church and the tram that stops by.
// Lamps are orange and small, and behind the far player it is dark: the ball is the only yellow thing, so nobody wears yellow.
(function () {
  'use strict';

  const BACK = 20.2, SIDE = 10.5, STOREY = 3.1;
  const INK = '#1c1d45', STONE = '#8d86a6', CREAM = '#e6d2c4', PINK = '#e0507a', SKY = '#38bdf8', TEAL = '#2b8f9c', LAMP = '#ff9d4e';

  function paintSky(ctx, w, h, xOf, yOf) {
    const rand = SH.stage3d.seeded(17), top = yOf(50), low = yOf(-2);
    const wash = stops => { const g = ctx.createLinearGradient(0, top, 0, low); stops.forEach(s => g.addColorStop(...s)); return g; };
    ctx.fillStyle = wash([[0, '#121b52'], [0.45, '#24317c'], [0.72, '#45479a'], [0.88, '#7a5aa4'], [1, '#9c6496']]);
    ctx.fillRect(0, 0, w, h);
    // The last of the day, to the first player's left
    ctx.fillStyle = wash([[0, '#1d2a6c'], [0.45, '#48478f'], [0.72, '#94589a'], [0.88, '#d8757f'], [1, '#ee9a6c']]);
    for (let x = 0; x < w; x += 4) { ctx.globalAlpha = Math.pow(0.5 + 0.5 * Math.cos((x / w - 0.5) * Math.PI * 2 + 0.95), 5); ctx.fillRect(x, 0, 4, h); }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 150; i++) { ctx.fillStyle = `rgba(226, 230, 255, ${0.15 + rand() * 0.45})`; ctx.fillRect(rand() * w, rand() * yOf(19), 1.5, 1.5); }
    for (let i = 0; i < 34; i++) {
      const x = rand() * w, y = yOf(6 + rand() * 24), r = 60 + rand() * 150, flat = 0.04 + rand() * 0.04;
      for (const o of [-w, 0, w]) {
        ctx.save();
        ctx.translate(x + o, y);
        ctx.scale(1, flat);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, 'rgba(222, 128, 158, 0.34)'); g.addColorStop(1, 'rgba(200, 110, 170, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(-r, -r, r * 2, r * 2);
        ctx.restore();
      }
    }
    // Roofs further away, drawn twice: a pale row and a darker one in front
    for (const [c, high, step] of [['#5b4c8e', 8.5, 22], ['#3b3773', 6.2, 27]]) {
      ctx.fillStyle = c;
      for (let x = 0; x < w;) {
        const b = Math.min(step * (0.7 + rand() * 0.8), w - x), y = yOf(high * (0.55 + rand() * 0.45)), peak = rand() < 0.6 ? b * 0.45 : 0;
        ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x, y); ctx.lineTo(x + b / 2, y - peak); ctx.lineTo(x + b + 1, y); ctx.lineTo(x + b + 1, h); ctx.fill();
        x += b;
      }
    }
  }

  // --- One picture with every window: 8 x 6 pieces, each one bay wide and one floor high. Red is how
  // light the wall is (its colour comes from the house), green lamp light, blue the evening in the glass.
  // Rows: sash windows, shutters, arches, balconies, shops, and odd things. Lit ones stand to the right.
  const CELL = { plain: [0, 5], clock: [1, 5], gate: [2, 5], tall: [3, 5], door: [6, 4] };
  function paintWindows(ctx) {
    const S = SH.stage3d, rand = S.seeded(31), WALL = 'rgb(158, 0, 0)', FRAME = 'rgb(232, 0, 0)', DEEP = 'rgb(96, 0, 0)';
    ctx.fillStyle = WALL;
    ctx.fillRect(0, 0, 512, 480);
    const box = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
    const glass = (x, y, w, h, lit, k) => {
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      if (lit) { const v = 150 + k * 21 % 85; g.addColorStop(0, `rgb(30, ${v * 0.75 | 0}, 0)`); g.addColorStop(1, `rgb(30, ${v}, 0)`); } else { g.addColorStop(0, 'rgb(36, 0, 130)'); g.addColorStop(1, 'rgb(36, 0, 60)'); }
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
      if (!lit) return;
      if (k % 3 === 0) { box('rgb(40, 96, 0)', x, y, w * 0.24, h); box('rgb(40, 96, 0)', x + w * 0.76, y, w * 0.24, h); }        // curtains
      if (k % 4 === 1) { ctx.fillStyle = 'rgb(24, 46, 0)'; ctx.beginPath(); ctx.arc(x + w * 0.6, y + h * 0.52, w * 0.14, 0, 7); ctx.fill(); ctx.fillRect(x + w * 0.4, y + h * 0.62, w * 0.4, h * 0.38); }   // someone at home
    };
    for (let row = 0; row < 5; row++) for (let i = 0; i < 8; i++) {
      const x = i * 64, y = row * 80, lit = i > 3, k = i * 3 + row;
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, 64, 80); ctx.clip();
      if (row === 0) { box(FRAME, x + 15, y + 12, 34, 52); glass(x + 19, y + 16, 26, 44, lit, k); box(FRAME, x + 31, y + 16, 2, 44); box(FRAME, x + 19, y + 34, 26, 2); box(FRAME, x + 11, y + 64, 42, 4); }
      if (row === 1) { box(DEEP, x + 7, y + 13, 12, 50); box(DEEP, x + 45, y + 13, 12, 50); box(FRAME, x + 19, y + 12, 26, 52); glass(x + 22, y + 15, 20, 46, lit, k); box(FRAME, x + 31, y + 15, 2, 46); box(FRAME, x + 17, y + 64, 30, 4); }
      if (row === 2) { ctx.fillStyle = FRAME; ctx.beginPath(); ctx.arc(x + 32, y + 28, 18, Math.PI, 0); ctx.lineTo(x + 50, y + 68); ctx.lineTo(x + 14, y + 68); ctx.fill(); ctx.beginPath(); ctx.arc(x + 32, y + 28, 14, Math.PI, 0); ctx.lineTo(x + 46, y + 64); ctx.lineTo(x + 18, y + 64); ctx.clip(); glass(x + 18, y + 14, 28, 50, lit, k); box(FRAME, x + 31, y + 12, 2, 54); }
      if (row === 3) { box(FRAME, x + 13, y + 8, 38, 64); glass(x + 17, y + 12, 30, 60, lit, k); box(FRAME, x + 31, y + 12, 2, 60); for (let n = 0; n < 9; n++) box('rgb(30, 0, 0)', x + 6 + n * 6.3, y + 50, 2, 24); box('rgb(30, 0, 0)', x + 4, y + 48, 56, 3); box(DEEP, x + 2, y + 73, 60, 5); }
      if (row === 4 && i < 6) { box(DEEP, x, y, 64, 80); glass(x + 5, y + 22, 54, 44, i > 0, k); box(FRAME, x + 2, y + 64, 60, 4); box('rgb(70, 0, 0)', x, y + 4, 64, 14); }
      if (row === 4 && i > 5) { box(DEEP, x, y, 64, 80); box(FRAME, x + 15, y + 10, 34, 70); glass(x + 19, y + 14, 26, 18, true, 1); box('rgb(80, 0, 0)', x + 19, y + 35, 26, 45); }
      if (row < 4) box('rgb(182, 0, 0)', x, y + 77, 64, 3);
      ctx.restore();
    }
    // A clock, a gate, a tall church window
    ctx.fillStyle = FRAME; ctx.beginPath(); ctx.arc(96, 440, 29, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgb(130, 170, 60)'; ctx.beginPath(); ctx.arc(96, 440, 25, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgb(10, 0, 0)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(86, 430); ctx.lineTo(96, 440); ctx.lineTo(108, 423); ctx.stroke();
    for (const [x, r, lit] of [[160, 24, 1], [224, 12, 1]]) { ctx.save(); ctx.beginPath(); ctx.arc(x, 402 + r, r, Math.PI, 0); ctx.lineTo(x + r, 480); ctx.lineTo(x - r, 480); ctx.clip(); glass(x - r, 400, r * 2, 80, lit, 2); box(DEEP, x - 1, 400, 2, 80); ctx.restore(); }
  }

  /** Walls with windows, all in one mesh. house(...) puts one up, wall(...) a single piece. */
  function buildHouses(THREE, kit, m) {
    const pos = [], tint = [], uv = [], idx = [], c = new THREE.Color(), rand = SH.stage3d.seeded(8);
    // Blue evening from above, warm light from the square below
    const lit = (y, k) => { const warm = 0.62 * Math.exp(-Math.max(0, y) / 5.5); return [(0.36 + warm) * k, (0.35 + warm * 0.72) * k, (0.56 + warm * 0.46) * k]; };
    const wall = (p, cell, color, shade, glow) => {
      const n = pos.length / 3, u = cell[0] / 8, v = 1 - (cell[1] + 1) / 6;
      p.forEach((q, i) => {
        pos.push(...q);
        const l = lit(q[1], shade == null ? 1 : shade);
        c.set(color).convertLinearToSRGB();
        tint.push(c.r * l[0], c.g * l[1], c.b * l[2], glow == null ? 1 : glow);
        uv.push(u + (i === 1 || i === 2 ? 0.1235 : 0.0015), v + (i > 1 ? 0.1645 : 0.0015));
      });
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    const roofs = ['#6b4058', '#54406a', '#7a4a52', '#47406e'];
    /** x, z: middle of the front; it looks along turn. w wide, n floors, top: 'gable', 'steep' or 'flat', shop: below. */
    const house = (x, z, turn, w, n, color, style, top, shop, deep) => {
      const s = Math.sin(turn), k = Math.cos(turn), d = deep || 7, H = n * STOREY + 0.3, bays = Math.max(2, Math.round(w / 1.75)), dim = 1 - Math.min(0.4, Math.max(0, Math.abs(z) - 40) * 0.008);
      const at = (i, y, j) => [x + k * i + s * j, y, z - s * i + k * j];
      for (let f = 0; f < n; f++) for (let b = 0; b < bays; b++) {
        const x0 = -w / 2 + b * w / bays, x1 = x0 + w / bays, y0 = f ? f * STOREY + 0.3 : 0, y1 = (f + 1) * STOREY + 0.3;
        const cell = f || !shop ? [rand() < 0.42 ? 4 + Math.floor(rand() * 4) : Math.floor(rand() * 4), f === 0 && style === 3 ? 0 : style] : b === (w * 7 | 0) % bays ? CELL.door : [1 + (b + n) % 5, 4];
        wall([at(x0, y0, 0), at(x1, y0, 0), at(x1, y1, 0), at(x0, y1, 0)], cell, color, dim, f ? 0.8 : 0.72);
      }
      for (const e of [-1, 1]) wall(e < 0 ? [at(-w / 2, 0, -d), at(-w / 2, 0, 0), at(-w / 2, H, 0), at(-w / 2, H, -d)] : [at(w / 2, 0, 0), at(w / 2, 0, -d), at(w / 2, H, -d), at(w / 2, H, 0)], CELL.plain, color, dim * 0.72, 0);
      const r = roofs[Math.floor(rand() * 4)], half = w / 2, plane = (pts, tone) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute((pts.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]).flatMap(i => pts[i]), 3));
        g.computeVertexNormals();
        m.add(g, tone, 0, 0, 0);
      };
      m.at();
      if (top === 'gable') {
        const up = H + w * 0.5;
        wall([at(-half, H, 0), at(half, H, 0), at(half * 0.12, up, 0), at(-half * 0.12, up, 0)], CELL.plain, color, dim * 1.05, 0);
        wall([at(-0.7, H + 0.25, 0.03), at(0.7, H + 0.25, 0.03), at(0.7, H + 2, 0.03), at(-0.7, H + 2, 0.03)], [rand() < 0.5 ? 5 : 2, 2], color, dim * 1.05, 0.8);
        plane([at(-half - 0.2, H - 0.15, 0.2), at(0, up + 0.12, 0.2), at(0, up + 0.12, -d), at(-half - 0.2, H - 0.15, -d)], r);
        plane([at(0, up + 0.12, 0.2), at(half + 0.2, H - 0.15, 0.2), at(half + 0.2, H - 0.15, -d), at(0, up + 0.12, -d)], r);
      } else if (top === 'steep') {
        const up = H + 2.5;
        plane([at(-half, H, 0.15), at(half, H, 0.15), at(half - 0.5, up, -1.7), at(-half + 0.5, up, -1.7)], r);
        plane([at(-half, H, -d), at(-half, H, 0.15), at(-half + 0.5, up, -1.7), at(-half + 0.5, up, -d)], r);
        plane([at(half, H, 0.15), at(half, H, -d), at(half - 0.5, up, -d), at(half - 0.5, up, -1.7)], r);
        for (let b = 0; b < bays - 1; b += 2) { const o = -half + (b + 1) * w / bays; m.at(...at(o, 0, 0), turn).box(0, H + 0.3, -0.85, 1.35, 1.5, 1.3, color); wall([at(o - 0.68, H + 0.3, -0.18), at(o + 0.68, H + 0.3, -0.18), at(o + 0.68, H + 1.8, -0.18), at(o - 0.68, H + 1.8, -0.18)], [b % 4 ? 1 : 6, 0], color, dim, 0.85); }
      }
      m.at(x, 0, z, turn).box(0, H - 0.12, 0.06, w + 0.1, 0.24, 0.3, STONE);
      if (top !== 'flat') m.box(half * 0.55, H, -2.6, 0.7, Math.min(3.4, w * 0.5) + 1.1, 0.7, r);
      return H;
    };
    const build = () => {
      const g = new THREE.BufferGeometry(), mat = new THREE.ShaderMaterial({
        uniforms: {},
        vertexShader: 'attribute vec4 tint; varying vec2 vUv; varying mediump vec4 vC; void main(){ vUv = uv; vC = tint; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform sampler2D uMap; varying vec2 vUv; varying mediump vec4 vC;
          void main(){ mediump vec3 t = texture2D(uMap, vUv).rgb; gl_FragColor = vec4(vC.rgb * t.r * 1.6 + (vec3(1.0, 0.56, 0.24) * t.g + vec3(0.36, 0.4, 0.78) * t.b) * vC.a, 1.0); }`,
      });
      g.setAttribute('position', kit.floats(pos, 3));
      g.setAttribute('tint', kit.floats(tint, 4));
      g.setAttribute('uv', kit.floats(uv, 2));
      g.setIndex(idx);
      kit.rawPicture(512, 480, paintWindows, mat);
      return kit.still(new THREE.Mesh(g, mat));
    };
    return { house, wall, build };
  }

  // --- One sheet with every sign
  const SHEET = { band: [0, 0, 1024, 184], neon: [0, 190, 620, 200], bike: [630, 190, 230, 150], flag: [866, 190, 150, 100], moon: [866, 296, 100, 100], cafe: [0, 396, 340, 110], books: [350, 396, 250, 110], bakery: [610, 396, 300, 110] };
  function paintSigns(ctx, art) {
    const S = SH.stage3d, logo = (x, y, w) => { if (art.logo) ctx.drawImage(art.logo, x, y, w, w * art.logo.height / art.logo.width); };
    ctx.fillStyle = '#1a1f52';
    ctx.fillRect(...SHEET.band);
    ctx.fillStyle = 'rgba(6, 6, 30, 0.4)';
    for (let i = 0; i <= 8; i++) ctx.fillRect(i * 128 - 2, 0, 4, 184);
    for (let i = 0; i < 2; i++) logo(78 + i * 512, 38, 356);
    S.drawFanStrip(ctx, 0, 170, 1024, 14, 2);
    S.roundRect(ctx, 10, 200, 600, 180, 34);
    ctx.fillStyle = 'rgba(18, 14, 48, 0.92)';
    ctx.fill();
    ctx.save();
    ctx.shadowColor = '#ff6a9a'; ctx.strokeStyle = '#ff7aa6'; ctx.lineWidth = 6;
    for (const b of [22, 8]) { ctx.shadowBlur = b; ctx.stroke(); }
    ctx.shadowBlur = 20;
    logo(60, 234, 500);
    ctx.restore();
    // A bike
    ctx.lineCap = 'round';
    const line = (color, w, ...p) => { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.stroke(); };
    for (const x of [676, 814]) { ctx.strokeStyle = '#171838'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(x, 294, 38, 0, 7); ctx.stroke(); ctx.strokeStyle = 'rgba(190, 190, 220, 0.5)'; ctx.lineWidth = 1.5; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(x + Math.cos(i) * 36, 294 + Math.sin(i) * 36); ctx.lineTo(x - Math.cos(i) * 36, 294 - Math.sin(i) * 36); ctx.stroke(); } }
    line('#46c4d8', 9, 676, 294, 716, 238, 790, 238, 736, 298, 716, 238); line('#46c4d8', 9, 736, 298, 676, 294); line('#46c4d8', 9, 814, 294, 784, 218, 798, 206);
    line('#2a2440', 11, 700, 224, 730, 224); line('#2a2440', 7, 716, 238, 712, 224); line('#2a2440', 7, 776, 210, 800, 204);
    ctx.fillStyle = '#b98056'; ctx.fillRect(796, 214, 44, 30);
    ctx.fillStyle = '#3a3a92'; ctx.fillRect(...SHEET.flag);
    if (art.mark) ctx.drawImage(art.mark, 900, 200, 82, 82 * art.mark.height / art.mark.width);
    ctx.save(); ctx.beginPath(); ctx.rect(...SHEET.moon); ctx.clip(); S.drawMoon(ctx, 914, 348, 38, '#f4dfc0'); ctx.restore();
    for (const [[x, y, w, h], text, tint] of [[SHEET.cafe, tr('CAF\u00c9'), '#7c2f56'], [SHEET.books, tr('BOOKS'), '#205a68'], [SHEET.bakery, tr('BAKERY'), '#3b3a86']]) {
      S.roundRect(ctx, x + 4, y + 4, w - 8, h - 8, 18);
      ctx.fillStyle = tint;
      ctx.fill();
      ctx.lineWidth = 5; ctx.strokeStyle = CREAM; ctx.stroke();
      ctx.font = '700 66px Fredoka, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffe2c4';
      ctx.fillText(text, x + w / 2, y + h * 0.54);
    }
  }

  /** Leaves a mesh out of a view that cannot show it: hidden(place of the eye, way it looks, half its width as an angle). */
  function skip(THREE, mesh, hidden) {
    const way = new THREE.Vector3(), full = mesh.geometry.index.count;
    mesh.onBeforeRender = (renderer, scene, camera) => {
      const half = Math.atan(camera.aspect * Math.tan((camera.fov || 50) * Math.PI / 360));
      mesh.geometry.setDrawRange(0, hidden(camera.position, camera.getWorldDirection(way), half) ? 0 : full);
    };
  }

  /** The part of the square on side s (z beyond 6 m) lies behind or beside a player who stands there and looks away. */
  const behind = s => (eye, way, half) => {
    const turn = Math.abs(Math.atan2(way.x, -way.z * s)) + half;
    return eye.z * s > 8 && eye.z * s < 19 && turn < 1.4 && eye.z * s - (10.2 - Math.abs(eye.x)) / Math.tan(turn) < 6;
  };

  function build(THREE, { scene }) {
    const K = window.SH_TENNIS_PLACE_KIT, kit = K.create(THREE, scene), S = SH.stage3d, rand = S.seeded(14);
    scene.background = new THREE.Color('#24317c');
    scene.fog = null;
    kit.sky(paintSky);

    // Lamps over the court light everything that looks towards it, the evening is blue above
    const light = (n, p) => {
      const d = Math.hypot(p.x, p.z) || 1, inward = Math.max(0, -(n.x * p.x + n.z * p.z) / d), up = 0.42 + 0.1 * n.y;
      const warm = (inward * 0.62 + Math.max(0, -n.y) * 0.3 + 0.16) * Math.exp(-Math.max(0, p.y) / 8) * Math.min(1, 26 / d);
      return [up * 0.9 + warm * 1.05, up * 0.88 + warm * 0.8, up * 1.4 + warm * 0.55];
    };
    const parts = [kit.solid(light), kit.solid(light), kit.solid(light)], roofs = kit.solid(light), signs = [], lamps = [], folk = [], lampAt = [];
    let m = parts[0];
    const part = z => { m = parts[z < -6 ? 0 : z > 6 ? 2 : 1]; };
    const look = (x, z) => Math.atan2(-x, -z), person = (x, z, sit, y, turn) => folk.push({ at: [x, y || 0, z], turn: turn == null ? look(x, z * 0.4) : turn, sit });

    // --- Houses around the square
    const H = buildHouses(THREE, kit, roofs), paint = ['#c8786a', '#d2a27a', '#8fa0b8', '#c4b49a', '#a8708c', '#7f9c94', '#d88f72', '#9a8cc0'], tops = ['gable', 'steep', 'flat', 'steep', 'gable'];
    let nth = 0;
    /** Houses side by side; a width below zero is the one with the flat roof for the sign. */
    const row = (x, z, dx, dz, turn, widths) => {
      let along = 0;
      for (const v of widths) {
        const w = Math.abs(v), i = nth++, flat = v < 0, n = flat ? 4 : 3 + (i * 7 % 3 === 0 ? 1 : 0) - (i * 5 % 7 === 0 ? 1 : 0);
        H.house(x + dx * (along + w / 2), z + dz * (along + w / 2), turn, w, n, paint[i * 3 % 8], (i * 3 + 1) % 4, flat ? 'flat' : tops[i % 5], true);
        along += w + 0.02;
      }
    };
    row(-41, -37, 1, 0, 0, [6.6, 7, 5.4, -7.6, 6.2, 7]);                        // behind the first player's far end
    row(23, -37, 1, 0, 0, [6, 7, 6.4]);
    row(-7, 36, -1, 0, Math.PI, [6.2, 7, 5.4, 6.6, 6]); row(7, 36, 1, 0, Math.PI, [7, 5.4, 6.2, 6, 7]);      // and the second's
    row(-21.5, -30, 0, 1, Math.PI / 2, [6, 7, 5.4, 6.4, 7, 5.6, 6.4, 6.6]); row(21.5, -30, 0, 1, -Math.PI / 2, [7, 5.6, 6.6, 6, 7, 6.4, 5.2, 6.8]);
    row(-6.6, 43, 0, 1, Math.PI / 2, [6, 7, 6, 7, 6.4, 7, 8]); row(6.6, 43, 0, 1, -Math.PI / 2, [7, 6, 7, 6, 7, 6.4, 8]);      // the street
    H.house(-58, 30, Math.PI / 2, 16, 4, paint[2], 0, 'steep', false); H.house(58, 30, -Math.PI / 2, 16, 4, paint[4], 1, 'steep', false);
    // The town hall with its clock
    const hall = '#c49a86', tower = (x, z, w, y0, y1, turn, color) => {
      for (let i = 0; i < 4; i++) { const a = turn + i * Math.PI / 2, s = Math.sin(a), k = Math.cos(a), h = w / 2; H.wall([[x - k * h + s * h, y0, z + s * h + k * h], [x + k * h + s * h, y0, z - s * h + k * h], [x + k * h + s * h, y1, z - s * h + k * h], [x - k * h + s * h, y1, z + s * h + k * h]], CELL.plain, color, i ? 0.8 : 1.1, 0); }
    };
    H.house(11, -37, 0, 23.5, 3, hall, 2, 'steep', false, 9);
    tower(11, -37.2, 4.6, 0, 15.2, 0, '#d2aa92');
    H.wall([[8.9, 0, -34.86], [13.1, 0, -34.86], [13.1, 4.6, -34.86], [8.9, 4.6, -34.86]], CELL.gate, hall, 1.1, 1);
    for (const y of [5.6, 8.4]) H.wall([[10, y, -34.86], [12, y, -34.86], [12, y + 2.4, -34.86], [10, y + 2.4, -34.86]], [6, 2], '#d2aa92', 1.1, 0.8);
    H.wall([[9.4, 11.5, -34.84], [12.6, 11.5, -34.84], [12.6, 14.9, -34.84], [9.4, 14.9, -34.84]], CELL.clock, '#d2aa92', 1.5, 1);
    roofs.at(11, 0, -37.2).box(0, 15.2, 0, 5.1, 0.3, 5.1, STONE).add(new THREE.ConeGeometry(3.3, 4.2, 4, 1, true).rotateY(Math.PI / 4), '#3f8a84', 0, 17.6, 0).tube(0, 19.4, 0, 0.07, 0.03, 1.4, CREAM, 4);
    // The church at the end of the street
    tower(0, 104, 8, 0, 20, Math.PI, '#a88aa0');
    H.wall([[1.6, 8, 99.9], [-1.6, 8, 99.9], [-1.6, 15.5, 99.9], [1.6, 15.5, 99.9]], CELL.tall, '#b898a8', 1.3, 0.9);
    H.wall([[2.2, 0, 99.9], [-2.2, 0, 99.9], [-2.2, 5, 99.9], [2.2, 5, 99.9]], CELL.gate, '#b898a8', 1.2, 0.8);
    roofs.at(0, 0, 104).add(new THREE.ConeGeometry(5.8, 13, 4, 1, true).rotateY(Math.PI / 4), '#3f7f88', 0, 26.5, 0);
    H.build();
    // Awnings and names over the shops the players look at
    const awning = (x, z, turn, w, a) => { const s = Math.sin(turn), k = Math.cos(turn); roofs.at(x + s * 0.75, 0, z + k * 0.75, turn); for (let i = 0, n = Math.round(w / 0.6); i < n; i++) roofs.box((i + 0.5) * w / n - w / 2, 2.62, 0, w / n, 0.06, 1.6, i % 2 ? CREAM : a, { r: [0.36, 0, 0] }); lamps.push({ at: [x + s * 1.2, 1.7, z + k * 1.2], size: w * 1.3, tall: 0.55, color: LAMP, power: 0.2 }); };
    [[-37.5, -37, 0, 5.6, TEAL], [-25.4, -37, 0, 5.4, PINK], [-13.2, -37, 0, 5, '#3f6fc0'], [-7.4, -37, 0, 4.6, PINK], [-10.1, 36, Math.PI, 5, TEAL], [-16.7, 36, Math.PI, 5.6, PINK], [10.5, 36, Math.PI, 5.6, PINK], [16.7, 36, Math.PI, 4.4, '#3f6fc0'],
      [-21.5, -13, Math.PI / 2, 5, PINK], [-21.5, 6.5, Math.PI / 2, 5, TEAL], [21.5, -13, -Math.PI / 2, 5, TEAL], [21.5, 9, -Math.PI / 2, 5, PINK]].forEach(a => awning(...a));
    for (const [from, x, y, z, w, turn] of [[SHEET.cafe, -13.2, 3.75, -36.8, 3.2, 0], [SHEET.books, -25.4, 3.75, -36.8, 2.4, 0], [SHEET.bakery, 10.5, 3.75, 35.8, 3, Math.PI], [SHEET.cafe, -10.1, 3.75, 35.8, 3.2, Math.PI], [SHEET.books, -21.3, 3.75, -13, 2.4, Math.PI / 2], [SHEET.bakery, 21.3, 3.75, -13, 3, -Math.PI / 2]]) signs.push({ from, at: [x, y, z], size: [w, w * from[3] / from[2]], turn });

    // --- What stands on the square
    const tree = (x, z, h) => {
      part(z);
      m.at(x, 0, z, x * 1.7 + z, h / 6);
      m.tube(0, 0, 0, 0.17, 0.11, 2.9, '#6a5468', 5);
      [[0, 4.3, 0, 1.75], [0.95, 3.6, 0.35, 1.15], [-0.9, 3.7, -0.3, 1.2]].forEach(([a, y, b, r], i) => m.add(new THREE.IcosahedronGeometry(r, 1), ['#2b6a5c', '#23594f', '#317562'][i], a, y, b, { s: [1, 0.86, 1], sway: 0.04 }));
    };
    const post = (x, z) => { part(z); m.at(x, 0, z).tube(0, 0, 0, 0.12, 0.05, 3.5, INK, 6).add(new THREE.OctahedronGeometry(0.2, 1), '#ffd2a0', 0, 3.65, 0, { glow: true }); lamps.push({ at: [x, 3.65, z], size: 2, color: LAMP, power: 0.5 }); lampAt.push([x, z]); };
    const table = (x, z, c, seats) => {
      part(z);
      m.at(x, 0, z).tube(0, 0, 0, 0.04, 0.04, 2.5, CREAM, 4).tube(0, 0.72, 0, 0.5, 0.5, 0.05, CREAM, 8);
      m.add(new THREE.ConeGeometry(1.5, 0.6, 8, 1, true), c, 0, 2.55, 0).add(new THREE.ConeGeometry(1.48, 0.5, 8, 1, true).scale(1, 1, -1), '#d98a5c', 0, 2.5, 0, { glow: true });
      lamps.push({ at: [x, 1.5, z], size: 3, tall: 0.7, color: LAMP, power: 0.22 });
      for (const a of seats) person(x + Math.cos(a) * 0.95, z + Math.sin(a) * 0.8, 1, 0.46);
    };
    const bike = (x, z, turn) => signs.push({ from: SHEET.bike, at: [x, 0.52, z], size: [1.7, 1.1], turn });
    /** A string of lamps from a to b that hangs through by sag. */
    const string = (a, b, sag, n) => {
      const p = i => { const t = i / n; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; };
      for (let i = 0; i < n; i++) {
        const u = p(i), v = p(i + 1), dx = v[0] - u[0], dy = v[1] - u[1], dz = v[2] - u[2];
        part((u[2] + v[2]) / 2);
        m.at().add(new THREE.CylinderGeometry(0.018, 0.018, 1, 3, 1, true).rotateX(Math.PI / 2), INK, (u[0] + v[0]) / 2, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2, { s: [1, 1, Math.hypot(dx, dy, dz)], r: [-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0] });
        if (!i) continue;
        const c = i % 4 === 2 ? S.FAN[(i >> 2) % 3] : LAMP;
        m.add(new THREE.OctahedronGeometry(0.075), i % 4 === 2 ? c : '#ffc48a', u[0], u[1] - 0.09, u[2], { glow: true });
        lamps.push({ at: [u[0], u[1] - 0.09, u[2]], size: 0.8, color: c, power: 0.42 });
      }
    };

    for (const s of [-1, 1]) {
      // The fence behind the court with the name on it, and people on a step who look over it
      const z = s * BACK, face = s < 0 ? 0 : Math.PI;
      part(z);
      for (const x of [-6.6, 0, 6.6]) signs.push({ from: SHEET.band, at: [x, 0.66, z - s * 0.06], size: [6.6, 1.18], turn: face, light: 0.78 });
      m.at(0, 0, z).box(0, 0, s * 1.05, 20, 0.4, 1.1, '#6f6890').box(0, 0.05, 0, 20, 1.2, 0.08, '#15183f').box(0, 1.25, 0, 20.1, 0.07, 0.14, STONE);
      for (let i = -3; i <= 3; i++) m.box(i * 3.3, 0, s * 0.08, 0.1, 1.32, 0.1, STONE);
      for (const x of [-10.4, 10.4]) { m.at(x, 0, z).tube(0, 0, 0, 0.07, 0.05, 5.4, STONE, 5); signs.push({ from: SHEET.flag, at: [x + (s < 0 ? 0.72 : -0.72), 4.75, z], size: [1.4, 0.93], turn: face, sway: 0.1 }); }
      // Along the sides a low wall of boards, two rows of people, lamp posts and trees
      for (const e of [-1, 1]) {
        const x = e * SIDE;
        for (const q of [-1, 1]) { part(s * (q < 0 ? 3 : 13)); const a = q < 0 ? 0 : 6, b = q < 0 ? 6 : 20.2, mid = s * (a + b) / 2; m.at(x, 0, mid).box(0, 0, 0, 0.1, 0.95, b - a, '#23265f').box(0, 0.95, 0, 0.16, 0.06, b - a, STONE).box(e * 1.75, 0, 0, 0.9, 0.42, b - a - 0.4, '#6f6890'); }
        for (let i = 0; i < 22; i++) {
          const q = s * (0.9 + i * 0.82);
          if (rand() < 0.54) person(x + e * (0.62 + rand() * 0.2), q, 0, 0, -e * Math.PI / 2);
          if (rand() < 0.56) person(x + e * 1.75, q + 0.4, 0, 0.42, -e * Math.PI / 2);
        }
        for (const q of [4.6, 14.6]) post(e * 13.2, s * q);
        for (const [q, h] of [[9.6, 6.4], [19.4, 6.9]]) tree(e * 14.6, s * q, h);
        const top = 5.6, pole = q => { part(q); m.at(x, 0, q).tube(0, 0, 0, 0.07, 0.05, top + 0.1, INK, 5); string([x, top, q], [e * 21.2, 7.4, q - s * 4], 0.9, 9); };
        for (const q of [9.5, 18.5]) pole(s * q);
        if (s < 0) pole(0);
        string([x, top, 0], [x, top, s * 9.5], 0.7, 10); string([x, top, s * 9.5], [x, top, s * 18.5], 0.7, 10);
        signs.push({ from: SHEET.band, at: [x - e * 0.07, 0.52, s * 11.5], size: [5.2, 0.78], turn: -e * Math.PI / 2 });
        for (const q of [7.4, 11.7, 16.6]) bike(e * 12.95, s * q, -e * Math.PI / 2);
      }
      for (const x of [-8.6, -7.8, -5.9, -5.2, -4.3, -2.6, 2.4, 3.2, 4.9, 6.6, 7.4, 8.8]) person(x, z + s * (0.85 + rand() * 0.35), 0, 0.4);
      // Dark trees behind the far player: whatever flies there is easy to see
      for (const [x, d, h] of [[-9.4, 4.6, 6.2], [-4.6, 5.4, 5.6], [0.2, 5.8, 6], [4.8, 5.2, 5.5], [9.6, 4.8, 6.4]]) if (s < 0 || Math.abs(x) > 0.5) tree(x, z + s * d, h);
      post(-12.4, z + s * 3); post(12.4, z + s * 3); post(-2.2, z + s * 3.4); post(2.6, z + s * 3.4);
    }
    // Cafés: in front of the houses, and along both sides
    table(-13.4, -29.5, PINK, [0.3, 2.6]); table(-7, -30.4, TEAL, [0.5, 3]); table(-16.6, -26.4, '#3f6fc0', [0.2, 2.8]); table(-17.4, -9.8, PINK, [2, 5]); table(-17.8, -15, CREAM, [1, 4]); table(17.6, -14.6, TEAL, [2, 5.2]); table(18, -9.6, '#3f6fc0', [2.6, 5]);
    table(-17.6, 8.6, TEAL, [1, 4.2]); table(17.6, 11, PINK, [2, 5]); table(13.8, 25.4, PINK, [3.6, 5.6]); table(-14, 25.2, TEAL, [3.8, 5.6]);
    parts.forEach((q, i) => { const mesh = q.build(); if (i !== 1) skip(THREE, mesh, behind(i - 1)); });
    for (const x of [-20.8, -15.6]) roofs.at(x, 12.6, -37.7).box(0, 0, 0, 0.12, 1.4, 0.12, INK);
    roofs.build();
    // The name in lights on a roof
    signs.push({ from: SHEET.neon, at: [-18.2, 14.9, -37.6], size: [8.4, 2.71], turn: 0, hum: 0.8 });

    // --- Paving in the light of the lamps
    const slab = (x, z) => {
      let w = 0;
      for (const [a, b] of lampAt) { const d = (x - a) * (x - a) + (z - b) * (z - b); if (d < 60) w += 0.3 / (1 + d * 0.22); }
      const v = 0.86 + rand() * 0.2;
      return [0.36 * v + w, 0.33 * v + w * 0.66, 0.5 * v + w * 0.4];
    };
    kit.ground(-60, -40, 60, 110, 12, 15, slab, 0, -14.5, [-21.9, -36.9, 21.9, 35.9]);        // the finer one lies there
    kit.ground(-22, -37, 22, 36, 20, 34, slab, 0, -14, [-9.1, -19.9, 9.1, 19.9]);              // and there the court

    // --- The tram: it waits at its stop, rings off, and another one comes along later
    const tr = kit.solid(light);
    tr.at(0, 0, 28.6).box(0, 0.35, 0, 13, 0.5, 2.3, INK).box(0, 0.8, 0, 13.2, 0.95, 2.4, '#2f8f92').box(0, 1.75, 0, 13, 1.15, 2.34, INK).box(0, 2.9, 0, 13.1, 0.4, 2.4, CREAM).box(0, 3.3, 0, 9, 0.2, 1.6, '#6f6890');
    for (let i = 0; i < 10; i++) for (const e of [-1, 1]) if (i % 4 !== 2) tr.box(-5.6 + i * 1.25, 1.82, e * 1.18, 1.06, 0.95, 0.03, '#dd9660', { glow: true }); else tr.box(-5.6 + i * 1.25, 0.75, e * 1.18, 1.0, 2.05, 0.05, '#b97c58', { glow: true });
    tr.tube(0, 3.4, 0, 0.03, 0.03, 1.5, INK, 4, { r: [0, 0, 0.5] });
    const tram = tr.build();
    tram.material.vertexShader = tram.material.vertexShader.replace('viewMatrix *', 'modelViewMatrix *');         // this one moves

    signs.sort((a, b) => Math.abs(b.at[2]) - Math.abs(a.at[2]));
    kit.signs(1024, 512, paintSigns, signs);
    kit.signs(1024, 512, paintSigns, [{ from: SHEET.moon, at: [40, 58, 190], size: [16, 16], turn: Math.PI }], true);
    kit.glows(lamps);
    kit.people(folk, { lit: [1.0, 0.86, 0.76], shade: [0.42, 0.37, 0.62], shirts: [...S.FAN.slice(0, 3), '#4a7fd0', CREAM, '#d2466f', '#2f9b9b'], far: true, split: 13 });

    // Smooth in, a stop of 24 seconds, smooth out; then the street is empty for a while
    const ease = t => t * t * (3 - 2 * t), LAP = 60;
    let clock = 12;
    return kit.place(dt => {
      clock = (clock + dt) % LAP;
      tram.visible = clock < 44;
      if (!tram.visible) return;
      tram.position.x = clock < 10 ? 70 - 59 * (1 - Math.pow(1 - clock / 10, 2)) : clock < 34 ? 11 : 11 - 82 * ease((clock - 34) / 20);
      tram.updateMatrix();
    }, {});
  }

  (window.SH_TENNIS_PLACES = window.SH_TENNIS_PLACES || {}).city = {
    label: 'City square', surface: 'hard', build,
    court: {
      inner: '#2c68cc', outer: '#3d3c92', line: '#ffffff', mark: '#0a1238', logo: 0.75, halfX: 9.2, halfZ: 20,
      light: (x, z) => { const d = Math.hypot(x / 11, z / 24); return [1.06 - d * 0.2, 1.03 - d * 0.22, 1.03 - d * 0.14]; },
      shadows: [[0.5, 0.35, 0.17], [-0.4, -0.4, 0.17]],
      sun: [0.2, 1, 0.3], lit: [1.06, 0.98, 0.92], shade: [0.42, 0.4, 0.68],
    },
  };
})();
