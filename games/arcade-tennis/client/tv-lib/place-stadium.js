// Small Hours Tennis: the stadium at night. A violet hard court under floodlights, and a steep bowl all
// around it: a row of real figures by the boards, nine rows of painted ones above them, a ring of
// light in between, a big screen over the far end, lamp banks on the rim and their beams in the air.
// Everybody turns their heads after the ball and gets up for a good point. The same from both ends.
// A place for arena.js; the shared parts are in place-kit.js.
(function () {
  'use strict';

  const places = window.SH_TENNIS_PLACES = window.SH_TENNIS_PLACES || {};
  const X = 9.2, Z = 20, TAU = Math.PI * 2;
  // The bowl is an octagon: way out of each side, and how far away it stands. Offset d moves all of them out.
  const SIDES = [0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = i * TAU / 8; return { nx: Math.sin(a), nz: Math.cos(a), far: i % 2 ? 19.1 : i % 4 ? X : Z, end: i % 4 === 0, long: i % 4 === 2, turn: a + Math.PI }; });
  // Rows from the court up: how far out, how high. Three below, then a wall of light, then seven above.
  const LOW = [0, 1, 2].map(r => ({ d: 0.35 + r * 0.86, y: 1.12 + r * 0.46 }));
  const HIGH = Array.from({ length: 7 }, (_, r) => ({ d: 3.2 + r * 0.86, y: 4.15 + r * 0.64 }));
  const RIBBON = { d: 3.05, y: 2.95, h: 0.95 }, RIM = { d: 9.5, y: 9.1 };
  const SCREEN = { w: 8.6, h: 3.2, y: 7.1, z: -(Z + 5.6) };

  /** Where side i begins and ends when the bowl is d wider, seen from the court from left to right. */
  function edge(i, d) {
    const meet = (a, b) => { const k = a.nx * b.nz - a.nz * b.nx, p = a.far + d, q = b.far + d; return [(p * b.nz - q * a.nz) / k, (q * a.nx - p * b.nx) / k]; };
    const s = SIDES[i], from = meet(s, SIDES[(i + 1) % 8]), to = meet(SIDES[(i + 7) % 8], s);
    return { from, to, length: Math.hypot(to[0] - from[0], to[1] - from[1]), mid: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2] };
  }

  const BEAM_VERT = `attribute vec4 aEnd; attribute vec4 aTint; uniform float uTime, uCheer; varying mediump vec2 vP; varying mediump vec3 vC;
    void main(){
      vec3 dir = aEnd.xyz; float wave = step(0.5, aTint.a);
      // The coloured ones lie low until people cheer, then they sweep over the sky
      dir.x += wave * sin(uTime * 0.5 + position.x) * (0.25 + 0.4 * uCheer);
      vec3 eye = cameraPosition - position, side = normalize(cross(dir, eye));
      // Not in the face of a camera that is close: that is much picture for a little haze
      vec3 p = position + (dir * aEnd.w * uv.y + side * uv.x * mix(0.5, 2.6 + wave, uv.y)) * step(16.0, length(eye.xz));
      vP = uv; vC = aTint.rgb * mix(1.0, 0.25 + 1.5 * uCheer, wave) * smoothstep(16.0, 22.0, length(eye.xz));
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;
  const BEAM_FRAG = `varying mediump vec2 vP; varying mediump vec3 vC;
    void main(){ mediump float a = 1.0 - vP.x * vP.x, f = 1.0 - vP.y; gl_FragColor = vec4(vC * a * a * f * f, 1.0); }`;

  /** Light on the court: a pool over each half, softer towards the boards. */
  function pool(x, z) {
    const qx = x / 8.5, qz = (Math.abs(z) - 7) / 11, k = 0.4 + 0.78 * Math.exp(-qx * qx - qz * qz);
    return [k * 0.99, k, k * 1.03];
  }

  function build(THREE, { scene }) {
    const S = SH.stage3d, FAN = S.FAN, rand = S.seeded(17), kit = window.SH_TENNIS_PLACE_KIT.create(THREE, scene), { BACK } = window.SH_TENNIS_PLACE_KIT;
    scene.background = new THREE.Color('#2c2167');
    scene.fog = null;

    // --- The sky over the rim: night, a glow from the town, stars and the moon of the logo
    kit.sky((ctx, w, h, xOf, yOf) => {
      const g = ctx.createLinearGradient(0, yOf(50), 0, yOf(0)), star = S.seeded(4);
      g.addColorStop(0, '#060a22'); g.addColorStop(0.6, '#101746'); g.addColorStop(0.85, '#1f1e5c'); g.addColorStop(1, '#2c2167');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 420; i++) { ctx.fillStyle = `rgba(220, 230, 255, ${0.25 + star() * 0.7})`; const r = star() < 0.1 ? 1.5 : 0.9; ctx.beginPath(); ctx.arc(star() * w, yOf(8 + star() * 42), r, 0, TAU); ctx.fill(); }
      const moon = document.createElement('canvas'); moon.width = moon.height = 96;
      S.drawMoon(moon.getContext('2d'), 48, 48, 30, '#ffe9a0');
      for (const a of [0.44, 0.44 - Math.PI]) ctx.drawImage(moon, xOf(a) - 30, yOf(24) - 30, 60, 60);
    }, true);

    // --- Stands. Lit from the court: the lower and the nearer, the brighter.
    const lamp = new THREE.Vector3(), m = kit.solid((n, p) => {
      lamp.set(-p.x, 12 - p.y, -p.z * 0.5).normalize();
      const k = (0.3 + 0.75 * Math.max(0, n.dot(lamp))) * Math.max(0.42, 1.15 - p.y * 0.065);
      return [k * 0.96, k * 0.98, k * 1.12];
    });
    const loose = (P, color, o) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', kit.floats(P, 3));
      g.computeVertexNormals();
      m.add(g, color, 0, 0, 0, o);
    };
    /** A strip along side i, from (d0, y0) to (d1, y1), seen from the court. */
    const strip = (i, d0, y0, d1, y1, color, o) => {
      const a = edge(i, d0), b = edge(i, d1), p = [[a.from, y0], [a.to, y0], [b.to, y1], [b.from, y1]].map(([q, y]) => [q[0], y, q[1]]);
      loose([p[0], p[1], p[2], p[0], p[2], p[3]].flat(), color, o);
    };
    const figures = [], painted = [], lower = [];
    SIDES.forEach((s, i) => {
      strip(i, 0, 0, 0, 1.1, '#141b45');
      strip(i, 0, 1.1, 0.1, 1.1, '#5a6bb8');
      LOW.forEach((r, k) => {
        const next = LOW[k + 1] || { y: RIBBON.y };
        strip(i, k ? r.d : 0.1, r.y, r.d + 0.86, r.y, '#27336f');
        strip(i, r.d + 0.86, r.y, r.d + 0.86, next.y, k % 2 ? '#1a2355' : '#1f2a62');
        const e = edge(i, r.d + 0.42), n = Math.floor(e.length / 0.66);
        if (k) { lower.unshift({ at: [e.mid[0], r.y + 0.02, e.mid[1]], turn: s.turn, length: e.length - 0.4, light: 0.84 - k * 0.07 }); return; }
        for (let j = 0; j < n; j++) {
          if (rand() < 0.06) continue;
          const t = (j + 0.5 + (rand() - 0.5) * 0.25) / n;
          figures.push({ at: [e.from[0] + (e.to[0] - e.from[0]) * t, r.y + 0.36, e.from[1] + (e.to[1] - e.from[1]) * t], turn: s.turn, sit: true, size: 1.1 });
        }
      });
      strip(i, RIBBON.d - 0.12, RIBBON.y, RIBBON.d - 0.12, RIBBON.y + RIBBON.h, '#0e1438');
      strip(i, RIBBON.d - 0.12, RIBBON.y + RIBBON.h, HIGH[0].d, HIGH[0].y, '#6d7cc8');
      HIGH.forEach((r, k) => {
        const top = k < HIGH.length - 1 ? HIGH[k + 1].y : r.y + 1.5;
        strip(i, r.d, r.y, r.d + 0.86, r.y, '#222d66');
        strip(i, r.d + 0.86, r.y, r.d + 0.86, top, k % 2 ? '#161e4b' : '#1b2557');
      });
      // The rim: a dark roof edge with a line of light under it
      strip(i, RIM.d - 0.3, RIM.y + 0.35, RIM.d - 0.3, RIM.y + 1.1, '#202a5e');
      strip(i, RIM.d - 0.32, RIM.y + 0.28, RIM.d - 0.32, RIM.y + 0.4, FAN[i % 4], { glow: true });
      strip(i, RIM.d - 0.3, RIM.y + 1.1, RIM.d + 1.5, RIM.y + 1.3, '#141b45');
    });
    // Painted rows, the last one first. Stairs run up between them; nobody sits behind the screens.
    const stairs = s => s.end ? [-6.4, 6.4] : s.long ? [-15, -5, 5, 15] : [];
    for (let k = HIGH.length - 1; k >= 0; k--) SIDES.forEach((s, i) => {
      const e = edge(i, HIGH[k].d + 0.5), ux = (e.to[0] - e.from[0]) / e.length, uz = (e.to[1] - e.from[1]) / e.length, half = e.length / 2, cuts = [-half + 0.2];
      stairs(s).filter(c => Math.abs(c) < half - 1.2).forEach(c => cuts.push(c - 0.5, c + 0.5));
      cuts.push(half - 0.2);
      for (let c = 0; c < cuts.length; c += 2) {
        const a = cuts[c], b = cuts[c + 1], at = (a + b) / 2;
        if (b - a > 0.6 && !(s.end && k > 0 && Math.abs(at) < 1)) painted.push({ at: [e.mid[0] + ux * at, HIGH[k].y + 0.02, e.mid[1] + uz * at], turn: s.turn, length: b - a, light: 0.7 - k * 0.055 });
      }
      for (const c of stairs(s)) if (Math.abs(c) < half - 1.2) for (const up of [0, 1]) {
        const far = s.far + HIGH[k].d + 0.2 + up * 0.43, x = s.nx * far + (s.end ? c : 0), z = s.nz * far + (s.end ? 0 : c);
        m.box(x, HIGH[k].y, z, s.end ? 0.8 : 0.43, 0.2 + up * 0.22, s.end ? 0.43 : 0.8, up ? '#46539c' : '#5563b0');
      }
    });
    painted.push(...lower);

    // --- Lamp banks on the rim, a screen over each end, speakers beside them
    const lights = [], beams = [];
    const bank = (x, z, y, size, power) => {
      const turn = Math.atan2(-x, -z), sin = Math.sin(turn), cos = Math.cos(turn), put = (px, py, pz, w, h, d, color, o) => m.box(x + px * cos + pz * sin, y + py, z - px * sin + pz * cos, w, h, d, color, { r: [0, turn, 0], ...o });
      put(0, -1.6, -0.35, 0.3, 1.9, 0.3, '#39467e');
      put(0, 0, -0.1, 3.5 * size, 1.5 * size, 0.24, '#1c2554');
      const bulb = new THREE.PlaneGeometry(0.5 * size, 0.52 * size);
      for (let a = 0; a < 5; a++) for (let b = 0; b < 2; b++) { const px = (a - 2) * 0.64 * size; m.add(bulb, '#fffbe9', x + px * cos + 0.04 * sin, y + (0.4 + b * 0.68) * size, z - px * sin + 0.04 * cos, { r: [0, turn, 0], glow: true }); }
      lights.push({ at: [x + sin * 0.4, y + 0.75 * size, z + cos * 0.4], size: 7 * size, tall: 0.75, color: '#cfe0ff', power: 0.62 * power });
      const from = new THREE.Vector3(x, y + 0.7 * size, z), to = new THREE.Vector3(x * 0.12, 0, z * 0.25).sub(from), length = to.length();
      beams.push({ at: from, dir: to.normalize(), length: length * 0.8, color: '#9db8ff', power: 0.17 * power });
    };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      bank(sx * 22.5, sz * 28.5, RIM.y + 2.4, 1.25, 1);
      bank(sx * 9.6, sz * (Z + RIM.d), RIM.y + 1.5, 0.95, 0.9);
      bank(sx * (X + RIM.d), sz * 9.5, RIM.y + 1.5, 0.95, 0.9);
      beams.push({ at: new THREE.Vector3(sx * 15, RIM.y + 1.2, sz * (Z + RIM.d - 1)), dir: new THREE.Vector3(sx * 0.35, 1, 0).normalize(), length: 20, color: FAN[(sx + 1) + (sz + 1) / 2], power: 0.4, wave: 1 });
    }
    for (const s of [-1, 1]) {
      const z = s * -(SCREEN.z - 0.35);
      m.box(0, SCREEN.y - SCREEN.h / 2 - 0.22, z, SCREEN.w + 0.5, SCREEN.h + 0.44, 0.5, '#0d1335');
      for (const e of [-1, 1]) { m.box(e * 3.6, 4.6, z + s * 0.1, 0.3, 2, 0.3, '#39467e'); for (let k = 0; k < 4; k++) m.box(e * (SCREEN.w / 2 + 0.75), SCREEN.y - 1.3 + k * 0.62, z - s * (0.12 - k * 0.05), 0.75, 0.56, 0.6, '#1c2554'); }
    }
    // Some hold up their telephones
    for (let k = 0; k < 46; k++) { const s = SIDES[Math.floor(rand() * 8)], i = SIDES.indexOf(s), r = HIGH[Math.floor(rand() * HIGH.length)], e = edge(i, r.d + 0.3), t = 0.05 + rand() * 0.9; if (s.end && Math.abs(t - 0.5) < 0.25) continue; lights.push({ at: [e.from[0] + (e.to[0] - e.from[0]) * t, r.y + 0.9, e.from[1] + (e.to[1] - e.from[1]) * t], size: 0.42, color: '#dfe9ff', power: 0.75 }); }
    m.build().renderOrder = BACK.stand;
    kit.rows(painted, { shirts: ['#5f7fd8', '#8f7be0', '#d06a86', '#4c5aa6', '#3f4c92', '#b9c2ea', '#3b9ac4', '#584a9e'] });
    kit.people(figures, { far: true, split: 14, shirts: ['#4a86d8', '#8a76dc', '#cf6480', '#4b59a4', '#c3caec', '#3a94bd', '#5a4aa2', '#7d8ccc'], lit: [0.78, 0.78, 0.88], shade: [0.26, 0.26, 0.46] });

    // --- Boards, the ring of light and the screens: one picture. No yellow here: that is the ball.
    const list = [], PANEL = { board: [[0, 0, 900, 160], [1024, 0, 900, 160]], ring: [[0, 176, 1024, 128], [1024, 176, 1024, 128]] };
    SIDES.forEach((s, i) => {
      const row = (d, y, h, wide, from, light, hum) => {
        const e = edge(i, d), n = Math.max(1, Math.round(e.length / wide)), w = e.length / n;
        for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; list.push({ from: from[(k + (n % 2 ? 0 : k >= n / 2 ? 1 : 0)) % 2], at: [e.from[0] + (e.to[0] - e.from[0]) * t, y, e.from[1] + (e.to[1] - e.from[1]) * t], size: [w, h], turn: s.turn, light, hum }); }
      };
      row(-0.02, 0.55, 1.02, i % 2 ? 9 : 5.75, PANEL.board, 0.92, 0.3);
      row(RIBBON.d - 0.16, RIBBON.y + RIBBON.h / 2, RIBBON.h - 0.08, 7.4, PANEL.ring, 0.85, 1);
    });
    for (const s of [-1, 1]) list.push({ from: [0, 320, 1376, 512], at: [0, SCREEN.y, s * -(SCREEN.z - 0.03) - s * 0.0], size: [SCREEN.w, SCREEN.h], turn: s > 0 ? Math.PI : 0, light: 1, hum: 0.5 });
    const boards = kit.signs(2048, 832, (ctx, art) => {
      const logo = (x, y, w) => { if (art.logo) ctx.drawImage(art.logo, x, y, w, w * (art.logo.height / art.logo.width || 0.23)); };
      const slashes = (x, y, h, n) => FAN.slice(0, 3).forEach((f, k) => { ctx.save(); ctx.fillStyle = f; ctx.translate(x + k * n * 1.5, y + h); ctx.transform(1, 0, -0.42, 1, 0, 0); ctx.fillRect(0, -h, n, h); ctx.restore(); });
      const words = (text, x, y, size, color) => { ctx.font = `700 ${size}px Fredoka, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color; ctx.fillText(text, x, y); };
      const plate = (x, y, w, h, a, b) => { const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, a); g.addColorStop(1, b); ctx.fillStyle = g; ctx.fillRect(x, y, w, h); };
      plate(0, 0, 1024, 168, '#1a2768', '#0c1338'); logo(140, 32, 430); slashes(700, 0, 160, 34);
      plate(1024, 0, 1024, 168, '#45288a', '#1c1450'); words('Tennis', 1024 + 330, 84, 108, '#eef1ff'); slashes(1024 + 640, 0, 160, 34);
      for (const x of [0, 1024]) { plate(x, 176, 1024, 136, '#111a4c', '#111a4c'); FAN.slice(0, 3).forEach((f, k) => { ctx.fillStyle = f; ctx.fillRect(x + k * 342, 176, 342, 9); ctx.fillRect(x + k * 342, 295, 342, 9); }); }
      logo(330, 200, 340); words('Small Hours Tennis', 1024 + 512, 241, 64, '#c9d4ff');
      plate(0, 320, 1376, 512, '#1d2c78', '#0b1236');
      ctx.save(); ctx.beginPath(); ctx.rect(0, 320, 1376, 512); ctx.clip(); ctx.globalAlpha = 0.5; slashes(1130, 320, 512, 62); slashes(-70, 320, 512, 62); ctx.restore();
      if (art.mark) { const h = 190, w = h * (art.mark.width / art.mark.height || 1); ctx.drawImage(art.mark, 688 - w / 2, 345, w, h); }
      words('Tennis', 688, 632, 168, '#f8fafc');
      ctx.globalAlpha = 0.95; words(tr('Night session'), 688, 768, 56, '#9fb2ff'); ctx.globalAlpha = 1;
    }, list);
    // Nothing to see through here, so nothing to blend
    boards.material.blending = THREE.NoBlending;
    boards.material.transparent = false;
    kit.glows(lights);

    // --- Beams, one draw
    const pos = [], uv = [], end = [], tint = [], idx = [], c = new THREE.Color();
    beams.forEach((b, k) => {
      c.set(b.color).convertLinearToSRGB();
      for (const [i, j] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { pos.push(b.at.x, b.at.y, b.at.z); uv.push(i, j); end.push(b.dir.x, b.dir.y, b.dir.z, b.length); tint.push(c.r * b.power, c.g * b.power, c.b * b.power, b.wave || 0); }
      idx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', kit.floats(pos, 3)); g.setAttribute('uv', kit.floats(uv, 2)); g.setAttribute('aEnd', kit.floats(end, 4)); g.setAttribute('aTint', kit.floats(tint, 4)); g.setIndex(idx);
    kit.still(new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uTime: kit.time, uCheer: kit.cheer }, vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending }))).renderOrder = 1;

    return kit.place(null, { screen: SCREEN });
  }

  places.stadium = {
    label: 'Night stadium', surface: 'hard', ambience: 'stadium', build,
    court: { inner: '#6141cc', outer: '#234a9e', line: '#ffffff', mark: '#160c3c', logo: 0.8, halfX: X, halfZ: Z, light: pool, shadows: [[0.12, 0.55, 0.24], [-0.12, -0.55, 0.24]], sun: [0.4, 1, 0.5], lit: [1.05, 1.05, 1.04], shade: [0.42, 0.42, 0.68] },
  };
})();
