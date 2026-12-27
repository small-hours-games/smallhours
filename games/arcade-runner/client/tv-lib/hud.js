// Midnight Runner: everything that is read. The standings and the way to the line, the calls ("Go!"), the points that
// pop up, the badge over each runner and the results board. All of it is drawn inside the 3D picture: page elements
// that move over the canvas cost a TV many frames. It is all made before the race; a change moves a few corners.
(function () {
  'use strict';

  function create(THREE, kit) {
    const { scene, camera } = kit, S = SH.stage3d, owned = [], srgb = kit.srgb;
    const add = (geometry, material, order) => {
      const m = new THREE.Mesh(geometry, material);
      m.frustumCulled = false;
      m.renderOrder = order;
      scene.add(m);
      return m;
    };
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
    // --- Text in the world. One atlas for every sign, count and pop: a change moves a few vertices.
    const GLYPHS = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?/+-.,:\u00d7'", COLS = 12, CELL_W = 80, CELL_H = 104;
    const GLYPH_ROWS = Math.ceil(GLYPHS.length / COLS), adv = [];
    const glyphTex = S.canvasTexture(THREE, COLS * CELL_W, GLYPH_ROWS * CELL_H, ctx => {
      ctx.font = '700 78px Fredoka, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      for (let i = 0; i < GLYPHS.length; i++) {
        const x = (i % COLS + 0.5) * CELL_W, y = (Math.floor(i / COLS) + 0.54) * CELL_H;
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
      call('wins!', '#facc15', 60, false, who);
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
    camera.add(board.mesh);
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
      ctx.textAlign = 'left'; ctx.fillText('RESULTS', 34, 40);
      ctx.textAlign = 'right'; ctx.fillText('POINTS', 600, 40); ctx.fillText('GEMS', 700, 40); ctx.fillText('COMBO', 990, 40);
      ctx.textAlign = 'center'; ctx.fillText('HOURS', 780, 40); ctx.fillText('DOWN', 872, 40);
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

    return {
      setPlayers, addName, call, champion, pop, showBoard, createBadge,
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
        speedo.set(`${left} m to go   ${kmh} km/h`, '#9fdcff');
      },
      /** share 0..1 of the way to the line. */
      setProgress(share) { if (sign.fill) sign.fill.scale.x = Math.max(0.0001, Math.min(1, share)); },
      /** What happens in the race, before anybody else hears of it (tv.js). */
      on(what, r, it) {},
      warm(on) {
        for (const id in plates) plates[id].mesh.visible = on || plates[id] === plate;
        board.mesh.visible = on || board.on;
        if (on) board.mesh.material.opacity = 0.01;
        for (const t of pops) t.mesh.visible = on || t.life > 0;
      },
      update(dt, sim) {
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

  window.SH_RUNNER_HUD = { create };
})();
