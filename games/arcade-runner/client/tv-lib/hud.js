// Midnight Runner: everything that is read. The strip at the top (who runs, points, place, the way from midnight to
// sunrise), the calls ("Go!"), how to play while everybody gets ready, the name of a new district, what floats over a
// runner's head, and the results. One person sees points at the runner; with more people they are added up in the strip.
//
// It is drawn flat on the screen, in front of everything, and it takes four draw calls:
//   one picture (the atlas) holds every letter, name, face and icon; it is painted before the race, never in it;
//   a batch is a list of rectangles cut out of that picture. To change something is to write the rectangles again.
// Measures are pixels of a screen 1080 high: x to the right and y up from the middle. Rectangles that belong to a runner
// (`who` 0 or more) are measured from a point over its head instead, which the shader looks up at the moment it draws.
(function () {
  'use strict';

  const AW = 2048, AH = 1024;          // the atlas
  const Q = 0.84;                      // it is painted this much smaller than its measures say: a TV box has little memory for pictures
  const MAX = 8;                       // points over a head the shader knows
  const NAVY = '#0a1233', INK = '#070c26', GOLD = '#facc15', WHITE = '#ffffff', PALE = '#b9c8f5', SKY = '#38bdf8', ROSE = '#fb7185', GREEN = '#4ade80', VIOLET = '#c4b5fd', ORANGE = '#fdba74';
  const CARDS = ['#38bdf8', '#a78bfa', '#fb7185', '#facc15', '#38bdf8'];           // H O U R S, in the colours of the logo
  const LETTERS = " ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!?+-.,:/'%&()\u00d7\u2026\u00c5\u00c4\u00d6\u00e5\u00e4\u00f6\u00c9\u00e9";
  const FONT = px => `700 ${px}px Fredoka, system-ui, sans-serif`;
  const POINTS = { gem: 50, high: 100, letter: 150, word: 650, smash: 25, near: 25, shove: 50 };
  // Said by the gate and its confetti already
  const QUIET = { 'Quarter way': 1, 'Last quarter': 1 };
  // The first time each of these comes at somebody: what to do about it
  const TEACH = { barrier: [trKey('Jump!'), 'hop', 1], beam: [trKey('Slide!'), 'down', 2], wall: [trKey('Dodge!'), 'side', 4], ramp: [trKey('Run up!'), 'hop', 8] };
  const HOW = [[trKey('Change lane'), trKey('swipe sideways')], [trKey('Jump'), trKey('swipe up or tap')], [trKey('Slide'), trKey('swipe down')]];
  const POWER = { shield: [trKey('Shield!'), SKY], jet: [trKey('Jet pack!'), ORANGE], magnet: [trKey('Magnet!'), VIOLET] };

  const clamp = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  const smooth = k => k * k * (3 - 2 * k);
  const easeOut = k => 1 - (1 - k) * (1 - k) * (1 - k);
  /** 0 to 1, a little past it, and back. */
  const pop = k => (k <= 0 ? 0 : k >= 1 ? 1 : 1 + 2.4 * (k - 1) * (k - 1) * (k - 1) + 1.4 * (k - 1) * (k - 1));

  function create(THREE, kit) {
    const { scene, camera } = kit, S = SH.stage3d;
    const colours = {}, C = hex => colours[hex] || (colours[hex] = kit.srgb(hex));
    const players = [], byId = Object.create(null), badges = [];

    // ================================================================ The atlas
    const canvas = document.createElement('canvas');
    canvas.width = AW;
    canvas.height = AH;
    const ctx = canvas.getContext('2d');
    const tex = kit.own(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.NoColorSpace;      // shown as painted, no conversion per pixel
    tex.premultiplyAlpha = true;              // or small letters get a dark edge
    tex.anisotropy = 1;
    const cells = Object.create(null);
    const big = { px: 84, g: [], digit: 0 }, text = { px: 48, g: [], digit: 0 };   // calls with an outline; plain text
    let penX = 0, penY = 0, shelf = 0, stale = true, mark = null;

    /** A place in the atlas; `draw` paints with 0,0 in its upper left corner. A cell keeps its object when it is painted again. */
    function cell(name, w, h, draw) {
      const wide = Math.ceil(w * Q), high = Math.ceil(h * Q);
      if (penX + wide > AW) { penX = 0; penY += shelf + 4; shelf = 0; }
      const c = cells[name] || (cells[name] = { u0: 0, v0: 0, u1: 0, v1: 0, w: 0, h: 0, used: 0 });
      c.u0 = penX / AW; c.u1 = (penX + w * Q) / AW; c.v0 = 1 - (penY + h * Q) / AH; c.v1 = 1 - penY / AH;
      c.w = w; c.h = h; c.used = w;
      ctx.save();
      ctx.translate(penX, penY); ctx.scale(Q, Q);
      ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
      ctx.lineJoin = ctx.lineCap = 'round';
      draw(ctx, w, h, c);
      ctx.restore();
      penX += wide + 4;
      shelf = Math.max(shelf, high);
      return c;
    }
    function font(f, name, cellH, pad, paint) {
      f.digit = 0;
      ctx.font = FONT(f.px);
      for (const ch of LETTERS) {
        ctx.font = FONT(f.px);
        const adv = ctx.measureText(ch).width, w = Math.ceil(adv + pad * 2);
        const c = cell(name + ch, w, cellH, g => {
          g.font = FONT(f.px); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
          paint(g, ch, pad, cellH * 0.5 + f.px * 0.35);       // capitals stand in the middle
        });
        f.g[ch.charCodeAt(0)] = { c, adv: adv + (name === 'b' ? 2 : 0) };
        if (ch >= '0' && ch <= '9') f.digit = Math.max(f.digit, adv);
      }
    }
    function fitText(str, width) {
      let t = String(str);
      if (ctx.measureText(t).width <= width) return t;
      const parts = Array.from(t);
      while (parts.length > 1 && ctx.measureText(parts.join('') + '\u2026').width > width) parts.pop();
      return parts.join('').trimEnd() + '\u2026';
    }
    /** Letters like stickers: a dark edge with a little depth under it. */
    function sticker(g, str, x, y, px, edge, from, to) {
      g.strokeStyle = g.fillStyle = INK; g.lineWidth = edge;
      g.strokeText(str, x, y + edge * 0.28);
      g.strokeText(str, x, y);
      const f = g.createLinearGradient(0, y - px * 0.72, 0, y);
      f.addColorStop(0, from); f.addColorStop(1, to);
      g.fillStyle = f;
      g.fillText(str, x, y);
    }
    const heart = (g, s) => { g.beginPath(); g.moveTo(32 * s, 55 * s); g.bezierCurveTo(-10 * s, 28 * s, 12 * s, 0, 32 * s, 19 * s); g.bezierCurveTo(52 * s, 0, 74 * s, 28 * s, 32 * s, 55 * s); g.closePath(); };
    const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); };
    /** An icon on 64 x 64, with the dark edge that keeps it readable on any street. */
    function icon(name, path, fill, light) {
      cell(name, 72, 72, g => {
        g.translate(4, 4);
        path(g); g.strokeStyle = INK; g.lineWidth = 9; g.stroke();
        path(g); g.fillStyle = fill; g.fill();
        if (light) { g.fillStyle = 'rgba(255,255,255,0.55)'; light(g); g.fill(); }
      });
    }

    function paintPeople() {
      // Everybody's face and name, in any alphabet
      players.forEach((p, i) => {
        p.face3 = cell('face' + i, 150, 150, g => {
          g.scale(150 / 136, 150 / 136); g.translate(4, 4);
          disc(g, 64, 69, 62); g.fillStyle = p.color; g.fill();
          disc(g, 64, 69, 55); g.fillStyle = p.portrait ? p.disc : NAVY; g.fill();
          const img = p.portrait || p.drawn;
          if (img) {
            // The character stands in its disc: cut off by it below, free above.
            g.beginPath(); g.rect(0, -4, 128, 73); g.arc(64, 69, 55, 0, Math.PI); g.closePath(); g.clip();
            g.drawImage(img, 4, 4, 120, 120);
          }
        });
        p.nameBig = cell('nameb' + i, 506, 126, (g, w, h, c) => {
          ctx.font = FONT(84);
          const t = fitText(p.name, w - 22);
          c.used = Math.min(w, ctx.measureText(t).width + 22);
          g.textAlign = 'left'; g.direction = 'ltr'; sticker(g, t, 11, 92, 84, 16, '#ffffff', '#dfe6ff');
        });
      });
    }
    function paintAtlas() {
      stale = false;
      ctx.clearRect(0, 0, AW, AH);
      penX = penY = shelf = 0;
      // From high to low, so that little of the picture stays empty.
      // The countdown and the two biggest words of the night
      const word = (name, str, w, from, to) => cell(name, w * 0.8, 232, g => {
        g.scale(0.8, 0.8); g.font = FONT(250); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        sticker(g, str, w / 2, 224, 250, 40, from, to);
      });
      word('3', '3', 215, '#fff3b0', '#facc15'); word('2', '2', 215, '#fff3b0', '#facc15'); word('1', '1', 170, '#fff3b0', '#facc15');
      word('Go!', tr('Go!'), 520, '#d9ffe6', '#4ade80'); word('Finish!', tr('Finish!'), 890, '#fff3b0', '#facc15');
      cell('wave', 200, 200, g => { g.strokeStyle = '#fff'; g.lineWidth = 9; disc(g, 100, 100, 92); g.stroke(); });
      paintPeople();
      // Shapes that are stretched: only their corners keep their form
      cell('fill', 100, 100, g => { g.fillStyle = '#fff'; disc(g, 50, 50, 49); g.fill(); });
      cell('line', 100, 100, g => { g.strokeStyle = '#fff'; g.lineWidth = 6; disc(g, 50, 50, 46); g.stroke(); });
      [['#fff0a0', '#f5b800', '#8a5a00'], ['#ffffff', '#a9b8d8', '#44527a'], ['#ffd3ab', '#d2803f', '#6b3410']].forEach((m, i) => cell('medal' + i, 104, 104, g => {
        const f = g.createLinearGradient(0, 8, 0, 96);
        f.addColorStop(0, m[0]); f.addColorStop(1, m[1]);
        disc(g, 52, 52, 47); g.fillStyle = f; g.fill();
        disc(g, 52, 52, 37); g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,0.65)'; g.stroke();
        g.font = FONT(60); g.textAlign = 'center'; g.fillStyle = m[2]; g.fillText(String(i + 1), 52, 73);
      }));
      cell('mark', 120, 120, g => { if (mark) { const k = Math.min(120 / mark.width, 120 / mark.height); g.drawImage(mark, 60 - mark.width * k / 2, 60 - mark.height * k / 2, mark.width * k, mark.height * k); } });

      // How to play: a phone, a finger on it, and where the finger goes
      HOW.forEach((h, i) => cell('how' + i, 170, 112, g => {
        S.roundRect(g, 59, 12, 52, 88, 11); g.fillStyle = '#e8eeff'; g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
        S.roundRect(g, 66, 20, 38, 72, 5); g.fillStyle = '#2b3f9a'; g.fill();
        const arrow = (x0, y0, dx, dy, len) => {
          const x1 = x0 + dx * len, y1 = y0 + dy * len, way = () => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.moveTo(x1 - dx * 14 - dy * 15, y1 - dy * 14 - dx * 15); g.lineTo(x1, y1); g.lineTo(x1 - dx * 14 + dy * 15, y1 - dy * 14 + dx * 15); };
          way(); g.strokeStyle = INK; g.lineWidth = 20; g.stroke();
          return () => { way(); g.strokeStyle = GREEN; g.lineWidth = 10; g.stroke(); };
        };
        if (i === 0) { const a = arrow(73, 56, -1, 0, 53), b = arrow(97, 56, 1, 0, 53); a(); b(); } else if (i === 1) arrow(85, 74, 0, -1, 56)(); else arrow(85, 38, 0, 1, 56)();
        disc(g, 85, i === 0 ? 56 : i === 1 ? 76 : 36, 11); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
      }));
      font(big, 'b', 126, 11, (g, ch, x, y) => sticker(g, ch, x, y, 84, 16, '#ffffff', '#dfe6ff'));

      icon('heart', g => heart(g, 1), '#ff5f78', g => { g.beginPath(); g.ellipse(18, 20, 6, 4, -0.7, 0, 7); });
      icon('lost', g => heart(g, 1), '#4a5488');
      icon('gem', g => { g.beginPath(); g.moveTo(16, 10); g.lineTo(48, 10); g.lineTo(62, 28); g.lineTo(32, 60); g.lineTo(2, 28); g.closePath(); }, '#22c3f5',
        g => { g.beginPath(); g.moveTo(16, 10); g.lineTo(48, 10); g.lineTo(42, 28); g.lineTo(22, 28); g.closePath(); });
      icon('crown', g => { g.beginPath(); g.moveTo(8, 54); g.lineTo(3, 18); g.lineTo(20, 32); g.lineTo(32, 8); g.lineTo(44, 32); g.lineTo(61, 18); g.lineTo(56, 54); g.closePath(); }, '#facc15',
        g => { g.beginPath(); g.rect(10, 45, 44, 5); });
      icon('shield', g => { g.beginPath(); g.moveTo(32, 3); g.quadraticCurveTo(46, 13, 58, 13); g.quadraticCurveTo(60, 46, 32, 61); g.quadraticCurveTo(4, 46, 6, 13); g.quadraticCurveTo(18, 13, 32, 3); g.closePath(); }, '#38bdf8',
        g => { g.beginPath(); g.moveTo(32, 12); g.lineTo(32, 50); g.quadraticCurveTo(14, 41, 14, 20); g.quadraticCurveTo(24, 19, 32, 12); });
      icon('jet', g => { g.beginPath(); g.moveTo(32, 2); g.quadraticCurveTo(50, 16, 46, 38); g.lineTo(58, 50); g.lineTo(43, 50); g.lineTo(32, 63); g.lineTo(21, 50); g.lineTo(6, 50); g.lineTo(18, 38); g.quadraticCurveTo(14, 16, 32, 2); g.closePath(); }, '#fb923c', g => disc(g, 32, 24, 7));
      // Hanging askew, with its poles down: the other way up it was read as the letter U.
      cell('magnet', 72, 72, g => {
        g.translate(39, 31); g.rotate(0.6); g.lineCap = 'butt';
        const bow = (w, hex, end) => { g.beginPath(); g.moveTo(-15, end); g.lineTo(-15, -6); g.arc(0, -6, 15, Math.PI, 0); g.lineTo(15, end); g.lineWidth = w; g.strokeStyle = hex; g.stroke(); };
        const legs = (w, hex, from, to) => { g.beginPath(); g.moveTo(-15, from); g.lineTo(-15, to); g.moveTo(15, from); g.lineTo(15, to); g.lineWidth = w; g.strokeStyle = hex; g.stroke(); };
        bow(23, INK, 20); bow(14, '#ff4d5e', 7); legs(14, '#ffffff', 5, 16);
        g.lineCap = 'round'; legs(9, INK, 26, 31); legs(4, '#ffffff', 26, 31);
      });
      icon('star', g => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 14 : 31; g.lineTo(32 + Math.cos(a) * r, 34 + Math.sin(a) * r); } g.closePath(); }, '#facc15');
      icon('bolt', g => { g.beginPath(); g.moveTo(38, 2); g.lineTo(10, 36); g.lineTo(28, 38); g.lineTo(22, 62); g.lineTo(54, 26); g.lineTo(35, 25); g.closePath(); }, '#fdba74');
      icon('fist', g => { g.beginPath(); g.moveTo(4, 32); g.lineTo(30, 8); g.lineTo(30, 22); g.lineTo(60, 22); g.lineTo(60, 42); g.lineTo(30, 42); g.lineTo(30, 56); g.closePath(); }, '#4ade80');
      icon('hop', g => { g.beginPath(); g.moveTo(32, 4); g.lineTo(58, 32); g.lineTo(43, 32); g.lineTo(43, 60); g.lineTo(21, 60); g.lineTo(21, 32); g.lineTo(6, 32); g.closePath(); }, '#4ade80');
      icon('down', g => { g.beginPath(); g.moveTo(32, 60); g.lineTo(58, 32); g.lineTo(43, 32); g.lineTo(43, 4); g.lineTo(21, 4); g.lineTo(21, 32); g.lineTo(6, 32); g.closePath(); }, '#4ade80');
      icon('side', g => { g.beginPath(); g.moveTo(1, 32); g.lineTo(22, 10); g.lineTo(22, 23); g.lineTo(42, 23); g.lineTo(42, 10); g.lineTo(63, 32); g.lineTo(42, 54); g.lineTo(42, 41); g.lineTo(22, 41); g.lineTo(22, 54); g.closePath(); }, '#4ade80');
      icon('tick', g => { g.beginPath(); g.moveTo(3, 34); g.lineTo(14, 23); g.lineTo(26, 35); g.lineTo(50, 9); g.lineTo(61, 20); g.lineTo(26, 57); g.closePath(); }, '#4ade80');
      cell('moon', 72, 72, g => {
        g.beginPath(); g.arc(34, 36, 27, 0.9, 5.4); g.quadraticCurveTo(24, 34, 34 + 27 * Math.cos(0.9), 36 + 27 * Math.sin(0.9)); g.closePath();
        g.fillStyle = '#ffe9a3'; g.fill();
      });
      cell('sun', 72, 72, g => {
        g.strokeStyle = '#ffb648'; g.lineWidth = 6;
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(36 + Math.cos(a) * 25, 36 + Math.sin(a) * 25); g.lineTo(36 + Math.cos(a) * 32, 36 + Math.sin(a) * 32); g.stroke(); }
        disc(g, 36, 36, 17); g.fillStyle = '#ffd34d'; g.fill();
      });
      for (let i = 0; i < 5; i++) {
        cell('card' + i, 54, 70, g => {
          S.roundRect(g, 3, 3, 48, 64, 12); g.fillStyle = CARDS[i]; g.fill(); g.lineWidth = 5; g.strokeStyle = '#fff'; g.stroke();
          g.font = FONT(44); g.textAlign = 'center'; g.fillStyle = NAVY; g.fillText('HOURS'[i], 27, 51);
        });
        // The same card before it is found: which one is missing can be read too.
        cell('slot' + i, 54, 70, g => {
          S.roundRect(g, 4, 4, 46, 62, 12); g.fillStyle = 'rgba(190,205,255,0.16)'; g.fill(); g.lineWidth = 3; g.strokeStyle = 'rgba(190,205,255,0.4)'; g.stroke();
          g.font = FONT(42); g.textAlign = 'center'; g.fillStyle = 'rgba(205,218,255,0.62)'; g.fillText('HOURS'[i], 27, 50);
        });
      }
      // Time that is left, as a ring that empties
      for (let i = 0; i <= 24; i++) {
        cell('ring' + i, 72, 72, g => {
          disc(g, 36, 36, 34); g.fillStyle = 'rgba(7,12,38,0.86)'; g.fill();
          g.lineWidth = 7; g.strokeStyle = 'rgba(255,255,255,0.2)'; disc(g, 36, 36, 29); g.stroke();
          g.strokeStyle = '#fff';
          if (i) { g.beginPath(); g.arc(36, 36, 29, -Math.PI / 2, -Math.PI / 2 + i / 24 * Math.PI * 2); g.stroke(); }
        });
      }
      players.forEach((p, i) => {
        p.nameSmall = cell('names' + i, 380, 62, (g, w, h, c) => {
          ctx.font = FONT(48);
          const t = fitText(p.name, w - 8);
          c.used = Math.min(w, ctx.measureText(t).width + 8);
          g.textAlign = 'left'; g.direction = 'ltr'; g.fillStyle = '#fff'; g.fillText(t, 4, 47);
        });
      });
      font(text, 't', 60, 4, (g, ch, x, y) => { g.fillStyle = '#fff'; g.fillText(ch, x, y); });
      if (penY + shelf > AH) console.warn('[runner] the picture with the letters is full', penY + shelf);
      tex.needsUpdate = true;
      stripDirty = true;
      boardDirty = board.on;
    }

    // ================================================================ Batches
    const uPx = { value: new THREE.Vector2(1 / 960, 1 / 540) }, heads = [];
    for (let i = 0; i < MAX; i++) heads.push(new THREE.Vector3(0, -99, 0));
    const material = kit.own(new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, uPx, uHead: { value: heads } },
      vertexShader: `uniform vec2 uPx; uniform vec3 uHead[${MAX}]; attribute vec4 ink; varying vec2 vUv; varying mediump vec4 vC;
        void main(){ vUv = uv; vC = ink; vec2 p = position.xy * uPx;
          if (position.z < -0.5) { gl_Position = vec4(p, 0.0, 1.0); return; }
          vec4 h = projectionMatrix * viewMatrix * vec4(uHead[int(position.z + 0.5)], 1.0);
          gl_Position = vec4(h.xy + p * h.w, h.z, h.w); }`,
      fragmentShader: 'uniform sampler2D map; varying vec2 vUv; varying mediump vec4 vC; void main(){ mediump vec4 t = texture2D(map, vUv); gl_FragColor = vec4(t.rgb * vC.rgb, t.a) * vC.a; }',
      transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true,
    }));

    /** Up to `max` rectangles in one draw call. begin(), draw, end(). */
    function batch(max, order) {
      const P = new Float32Array(max * 12), T = new Float32Array(max * 8), K = new Float32Array(max * 16), I = new Uint16Array(max * 6);
      for (let q = 0; q < max; q++) { const v = q * 4, k = q * 6; I[k] = v; I[k + 1] = v + 1; I[k + 2] = v + 2; I[k + 3] = v + 2; I[k + 4] = v + 1; I[k + 5] = v + 3; }
      const g = kit.own(new THREE.BufferGeometry()), dyn = (a, n) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
      const pos = dyn(P, 3), uv = dyn(T, 2), ink = dyn(K, 4);
      g.setAttribute('position', pos); g.setAttribute('uv', uv); g.setAttribute('ink', ink);
      g.setIndex(new THREE.BufferAttribute(I, 1));
      g.setDrawRange(0, 0);
      const mesh = new THREE.Mesh(g, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      scene.add(mesh);
      let n = 0, r = 1, gr = 1, bl = 1, al = 1, ox = 0, oy = 0, sc = 1, fade = 1, who = -1, edge = 1e9;
      // Only what is written goes to the chip, not the whole list.
      const parts = [pos, uv, ink], ranges = [12, 8, 16].map(size => ({ start: 0, count: 0, size }));
      const b = {
        mesh,
        begin() { n = 0; who = -1; ox = oy = 0; sc = fade = 1; r = gr = bl = al = 1; },
        end() {
          g.setDrawRange(0, n * 6);
          if (n) for (let i = 0; i < 3; i++) { const a = parts[i], part = ranges[i]; part.count = n * part.size; a.updateRanges.length = 0; a.updateRanges.push(part); a.needsUpdate = true; }
        },
        /** What follows is drawn around x, y, this large and this strong; at a runner's head when `head` is given. */
        at(x, y, scale, strength, head) { ox = x; oy = y; sc = scale ?? 1; fade = strength ?? 1; who = head ?? -1; edge = 1e9; },
        /** What follows ends at this x, until the next at(). */
        until(x) { edge = x; },
        ink(hex, a) { const c = C(hex); r = c.r; gr = c.g; bl = c.b; al = a ?? 1; },
        quad(u0, v0, u1, v1, x0, y0, x1, y1) {
          if (n >= max || al * fade < 0.004 || x0 >= edge) return;
          if (x1 > edge) { u1 = u0 + (u1 - u0) * (edge - x0) / (x1 - x0); x1 = edge; }
          const p = n * 12, t = n * 8;
          x0 = ox + x0 * sc; x1 = ox + x1 * sc; y0 = oy + y0 * sc; y1 = oy + y1 * sc;
          P[p] = x0; P[p + 1] = y0; P[p + 2] = who; P[p + 3] = x1; P[p + 4] = y0; P[p + 5] = who;
          P[p + 6] = x0; P[p + 7] = y1; P[p + 8] = who; P[p + 9] = x1; P[p + 10] = y1; P[p + 11] = who;
          T[t] = u0; T[t + 1] = v0; T[t + 2] = u1; T[t + 3] = v0; T[t + 4] = u0; T[t + 5] = v1; T[t + 6] = u1; T[t + 7] = v1;
          for (let k = n * 16, e = k + 16; k < e; k += 4) { K[k] = r; K[k + 1] = gr; K[k + 2] = bl; K[k + 3] = al * fade; }
          n += 1;
        },
        /** x, y: the middle. */
        sprite(c, x, y, w, h) { b.quad(c.u0, c.v0, c.u1, c.v1, x - w / 2, y - h / 2, x + w / 2, y + h / 2); },
        /** A round shape stretched to w x h with corners of `rad`. x, y: the middle. */
        slice(c, x, y, w, h, rad) {
          const q = Math.min(rad, w / 2, h / 2), um = (c.u0 + c.u1) / 2, vm = (c.v0 + c.v1) / 2;
          const x0 = x - w / 2, x3 = x + w / 2, x1 = x0 + q, x2 = x3 - q, y0 = y - h / 2, y3 = y + h / 2, y1 = y0 + q, y2 = y3 - q;
          for (let j = 0; j < 3; j++) {
            const a0 = j === 0 ? y0 : j === 1 ? y1 : y2, a1 = j === 0 ? y1 : j === 1 ? y2 : y3, va = j === 0 ? c.v0 : vm, vb = j === 2 ? c.v1 : vm;
            if (a1 - a0 < 0.01) continue;
            b.quad(c.u0, va, um, vb, x0, a0, x1, a1);
            if (x2 - x1 > 0.01) b.quad(um, va, um, vb, x1, a0, x2, a1);
            b.quad(um, va, c.u1, vb, x2, a0, x3, a1);
          }
        },
        /** The outline of slice(), without the empty middle: see-through pixels cost as much as others. */
        outline(c, x, y, w, h, rad) {
          const q = Math.min(rad, w / 2, h / 2), e = q * 0.18, um = (c.u0 + c.u1) / 2, vm = (c.v0 + c.v1) / 2, eu = (um - c.u0) * 0.18, ev = (vm - c.v0) * 0.18;
          const x0 = x - w / 2, x3 = x + w / 2, x1 = x0 + q, x2 = x3 - q, y0 = y - h / 2, y3 = y + h / 2, y1 = y0 + q, y2 = y3 - q;
          b.quad(c.u0, c.v0, um, vm, x0, y0, x1, y1); b.quad(um, c.v0, c.u1, vm, x2, y0, x3, y1);
          b.quad(c.u0, vm, um, c.v1, x0, y2, x1, y3); b.quad(um, vm, c.u1, c.v1, x2, y2, x3, y3);
          if (x2 - x1 > 0.01) { b.quad(um, c.v0, um, c.v0 + ev, x1, y0, x2, y0 + e); b.quad(um, c.v1 - ev, um, c.v1, x1, y3 - e, x2, y3); }
          if (y2 - y1 > 0.01) { b.quad(c.u0, vm, c.u0 + eu, vm, x0, y1, x0 + e, y2); b.quad(c.u1 - eu, vm, c.u1, vm, x3 - e, y1, x3, y2); }
        },
        /** One letter with its left edge at x; returns where the next one starts. grow: its own size, for a letter that pops in. */
        glyph(f, code, x, y, px, wide, grow) {
          const l = f.g[code];
          if (!l) return x;
          const k = px / f.px, adv = (wide || l.adv) * k, m = x + adv / 2, s = k * (grow ?? 1);
          if (code !== 32) b.sprite(l.c, m, y, l.c.w * s, l.c.h * s);
          return x + adv;
        },
        /** align: 0 starts at x, 0.5 is centred on it, 1 ends there. */
        text(f, str, x, y, px, align) {
          let at = x - (align ? width(f, str, px) * align : 0);
          for (let i = 0; i < str.length; i++) at = b.glyph(f, str.charCodeAt(i), at, y, px);
          return at;
        },
        /** A whole number, without making a string of it. All digits are equally wide, so that it stands still while it counts. */
        num(f, value, x, y, px, align) {
          let v = Math.max(0, Math.floor(value)), d = 1;
          for (let q = v; q >= 10; q = Math.floor(q / 10)) d *= 10;
          let at = x - (align ? numWidth(f, value, px) * align : 0);
          for (; d >= 1; d /= 10) { at = b.glyph(f, 48 + Math.floor(v / d) % 10, at, y, px, f.digit); }
          return at;
        },
        /** Somebody's painted name, letters `px` high at most `room` wide. */
        name(c, x, y, px, of, room, align) {
          const k = Math.min(px / of, room / c.used), w = c.used * k;
          const x0 = x - w * (align || 0);
          b.quad(c.u0, c.v0, c.u0 + (c.u1 - c.u0) * c.used / c.w, c.v1, x0, y - c.h * k / 2, x0 + w, y + c.h * k / 2);
          return x0 + w;
        },
      };
      return b;
    }
    function width(f, str, px) {
      let w = 0;
      for (let i = 0; i < str.length; i++) { const l = f.g[str.charCodeAt(i)]; if (l) w += l.adv; }
      return w * px / f.px;
    }
    function numWidth(f, value, px) {
      let d = 1;
      for (let q = Math.floor(value); q >= 10; q = Math.floor(q / 10)) d += 1;
      return d * f.digit * px / f.px;
    }
    /** "×1.7" for so many pickups in a row. */
    function mult(b, f, combo, x, y, px) {
      const v = 10 + combo;
      let at = b.glyph(f, 215, x, y, px);
      at = b.glyph(f, 48 + Math.floor(v / 10), at, y, px);
      at = b.glyph(f, 46, at, y, px);
      return b.glyph(f, 48 + v % 10, at, y, px);
    }

    const live = batch(420, 900), strip = batch(420, 910), front = batch(220, 930), sheet = batch(620, 920);
    let half = 960;                           // from the middle to the side of the screen
    // The heads are read at the last moment, so that what floats over a runner never lags behind it.
    live.mesh.onBeforeRender = () => {
      for (let i = 0; i < badges.length && i < MAX; i++) { const b = badges[i], p = b.group.position; heads[i].set(p.x, p.y - 0.25 - b.stack, p.z); }
      material.uniformsNeedUpdate = true;
    };

    // ================================================================ The strip at the top
    const CHIP_W = 400, BOT_W = 280, CHIP_H = 84, CHIP_GAP = 16, CHIP_Y = 540 - 78, ROUTE_Y = 540 - 154, ROUTE_W = 1130, WAY_X = -372, WAY_W = 690;
    const parts = kit.districts.map((d, i) => ({
      name: tr(d.name), tint: S.FAN[i % 4], from: i ? clamp(d.from / kit.length) : 0, to: i + 1 < kit.districts.length ? clamp(kit.districts[i + 1].from / kit.length) : 1,
    }));
    let stripDirty = true, note = '', started = false, share = 0, left = 0, minute = -1, clock = '00:00', enter = 0, away = 0, place = -1;
    let many = false;                         // two people or more: over a runner stands its name, the points are collected in the strip
    let gate = 1e9, waiting = false, tuck = 0, settle = 0, late = 0, nextLetter = -1, beat = 0, now = 0;

    function face(p) {
      // Who this is, by the badge it was given: the sculpted portrait belongs to it.
      const key = p.avatar || (SH.avatarKeys || []).find(k => SH.avatarDataUrl && SH.avatarDataUrl(k) === p.face);
      const meta = key && SH.avatarMeta ? SH.avatarMeta(key) : null;
      if (p.face) S.image(p.face).then(img => { p.drawn = img; if (!p.portrait) stale = true; });
      if (!meta || !meta.disc) return;
      p.disc = meta.disc;
      S.image(`/characters/portraits/${meta.id}.webp`).then(img => { if (img) { p.portrait = img; stale = true; } });
    }
    function person(id, name) {
      let p = byId[id];
      if (!p) {
        p = byId[id] = { id, name, face: null, color: WHITE, disc: NAVY, portrait: null, drawn: null, out: false, bot: String(id).startsWith('bot_'),
          score: 0, say: '', place: 0, want: 0, x: 0, from: 0, move: 1, way: 0, glint: 0, slot: 0, gain: 0, gainT: 0, gainAge: 0, card: -1, cardT: 0, taught: 0, lane: 0, r: null, near: 0, shoves: 0, smashes: 0, jumps: 0, face3: null, nameBig: null, nameSmall: null };
        players.push(p);
        let n = 0;
        for (const q of players) if (!q.bot) n += 1;
        many = n > 1;
        stale = true;
      } else if (name != null && p.name !== name) { p.name = name; stale = true; }
      return p;
    }
    const chipW = p => (p.bot ? BOT_W : CHIP_W);
    /** The middle of a runner's chip, for the slot it has: they are not all equally wide. */
    function slotX(p) {
      let all = -CHIP_GAP, before = 0;
      for (let i = 0; i < players.length; i++) { const o = players[i], w = chipW(o) + CHIP_GAP; all += w; if (o.slot < p.slot) before += w; }
      return before + chipW(p) / 2 - all / 2;
    }
    /** Who stands where in the strip: by place, whoever is out last, in the order of the start as long as nobody has a place. */
    function sortChips() {
      const n = players.length;
      for (let i = 0; i < n; i++) {
        const a = players[i], ka = a.out ? 90 : a.place || 50;
        let s = 0;
        for (let k = 0; k < n; k++) { const o = players[k], ko = o.out ? 90 : o.place || 50; if (ko < ka || (ko === ka && k < i)) s += 1; }
        a.way = s < a.slot ? 1 : s > a.slot ? -1 : 0;
        if (a.way > 0 && started) a.glint = 1;             // went past somebody
        a.slot = s;
      }
      for (let i = 0; i < n; i++) { const a = players[i]; if (Math.abs(slotX(a) - a.x) > 0.3) { a.from = a.x; a.move = 0; } }
      stripDirty = true;
    }
    /** list: [{ id, name, face, color, out }]. Only who is out may change after the first call. */
    function setPlayers(list) {
      for (let i = 0; i < list.length; i++) {
        const q = list[i], p = person(q.id, q.name);
        p.out = !!q.out;
        if (!p.face && q.face) { p.face = q.face; p.avatar = q.avatar; p.color = q.color || WHITE; stale = true; face(p); }
      }
      sortChips();
      if (!started) for (const p of players) { p.x = slotX(p); p.move = 1; }
    }

    /** Points for the strip, added up while they keep coming. */
    function gained(p, value) {
      if (p.gainT <= 0 || p.gainAge > 2) p.gain = p.gainAge = 0;      // a row of gems is one sum, a whole race is not
      p.gain += value; p.gainT = 1;
      stripDirty = true;
    }
    function chip(p, first) {
      const b = strip, r = p.r, rush = r && r.power > 0 && !p.out, W = chipW(p), L = -W / 2;
      // Two that change places: the one going up passes in front, the other one is nearly gone while they cross.
      const cross = p.move < 1 ? Math.min(1, Math.sin(p.move * Math.PI) * 1.7) : 0;
      b.at(p.x, CHIP_Y + (1 - enter) * 190 + away + tuckY(), 1 + (p.way > 0 ? cross * 0.07 : 0), (p.out ? 0.42 : 1) * (p.way < 0 ? 1 - cross * 0.85 : 1));
      b.ink(rush ? '#33230f' : p.bot ? '#101a45' : '#1c2c72'); b.slice(cells.fill, 0, 0, W, CHIP_H, 42);
      if (rush) { b.until(L + W * clamp(r.power / FULL.power)); b.ink('#c47a00'); b.slice(cells.fill, 0, 0, W, CHIP_H, 42); b.until(1e9); }
      b.ink(first || rush ? GOLD : p.color, first || rush || p.glint > 0 ? 1 : 0.55); b.outline(cells.line, 0, 0, W, CHIP_H, 42);
      b.ink(WHITE, r && r.down > 0 ? 0.45 : 1); b.sprite(p.face3, L + 42, 3, 100, 100);
      if (r && r.down > 0) { b.ink(ROSE); b.sprite(cells['ring' + Math.round(clamp(1 - r.down / 2.5) * 24)], L + 42, 0, 78, 78); b.ink(WHITE); b.sprite(cells.lost, L + 42, 0, 34, 34); }
      if (first && players.length > 1) { b.ink(WHITE); b.sprite(cells.crown, L + 42, 56, 44, 44); }
      if (p.place && !p.out && players.length > 1) {
        b.ink(INK); b.sprite(cells.fill, L + 78, -27, 36, 36);
        b.ink(first ? GOLD : '#dbe6ff'); b.sprite(cells.fill, L + 78, -27, 30, 30);
        b.ink(INK); b.num(text, p.place, L + 78, -27, 25, 0.5);
      }
      b.ink(WHITE); b.name(p.nameSmall, L + 98, 18, 29, 48, p.bot ? W - 118 : W - 202);
      if (p.say || p.out) { b.ink(p.say === tr('Ready!') && !p.out ? GREEN : PALE); b.text(text, p.out ? tr('Out##runner') : p.say === '...' ? tr('Jump to start') : p.say, L + 101, -19, 33); return; }
      b.ink(first || rush ? '#ffe04a' : '#eaf0ff'); b.num(text, p.score, L + 101, -19, 39);
      if (p.bot) return;
      if (p.gainT > 0) { b.ink('#ffe04a', clamp(p.gainT / 0.3)); b.text(text, '+', W / 2 - 26 - numWidth(text, p.gain, 30), 19, 30, 1); b.num(text, p.gain, W / 2 - 26, 19, 30, 1); }
      else if (many && r && r.combo >= 3) { b.ink('#c9d6ff'); mult(b, text, r.combo, W / 2 - 78, 19, 27); }
      if (rush) { b.ink(WHITE); b.text(text, tr('RUSH!'), W / 2 - 24, -18, 42, 1); return; }
      const mask = r ? r.letters : 0;
      for (let i = 0; i < 5; i++) {
        const x = W / 2 - 38 - (4 - i) * 28, on = mask >> i & 1;
        b.ink(WHITE);
        if (on) { const s = i === p.card ? 1 + p.cardT * 0.5 : 1; b.sprite(cells['card' + i], x, -17, 27 * s, 35 * s); continue; }
        b.sprite(cells['slot' + i], x, -17, 27, 35);
        // The one that lies ahead on the road calls for whoever still needs it.
        if (i === nextLetter) { b.ink(WHITE, 0.3 + beat * 0.6); b.sprite(cells['card' + i], x, -17, 27 + beat * 5, 35 + beat * 6); }
      }
    }

    function route() {
      const b = strip;
      b.at(0, ROUTE_Y + (1 - enter) * 260 + away + tuckY(), 1, 1);
      b.ink('#0d1640', 0.88); b.slice(cells.fill, 0, 0, ROUTE_W, 44, 22);
      if (!started) { b.ink('#cfe6ff'); b.text(text, note, 0, 0, 29, 0.5); return; }
      b.ink(GOLD); b.text(text, clock, -ROUTE_W / 2 + 26, 0, 34);
      b.ink(WHITE); b.sprite(cells.moon, WAY_X - 28, 0, 34, 34); b.sprite(cells.sun, WAY_X + WAY_W + 32, 0, 42, 42);
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i], x0 = WAY_X + p.from * WAY_W + (i ? 4 : 0), x1 = WAY_X + p.to * WAY_W - (i + 1 < parts.length ? 4 : 0), w = x1 - x0;
        b.ink(p.tint, 0.3); b.slice(cells.fill, x0 + w / 2, 0, w, 10, 5);
        const f = clamp((share - p.from) / Math.max(0.001, p.to - p.from)) * w;
        if (f > 1) { b.ink(p.tint); b.slice(cells.fill, x0 + f / 2, 0, f, 10, 5); }
      }
      let lead = null;
      for (let i = 0; i < players.length; i++) if (players[i].slot === 0) lead = players[i];
      const mx = WAY_X + share * WAY_W;
      if (lead) { b.ink(WHITE); b.sprite(lead.face3, mx, 2, 52, 52); }
      b.ink(WHITE);
      if (note) b.text(text, note, ROUTE_W / 2 - 24, 0, 27, 1);
      else b.text(text, ' m', b.num(text, left, ROUTE_W / 2 - 58, 0, 29, 1), 0, 25);
    }
    function drawStrip() {
      strip.begin();
      if (away + tuckY() < 250) {
        route();
        for (let way = -1; way < 2; way++) for (let i = 0; i < players.length; i++) if ((players[i].move < 1 ? players[i].way : 0) === way) chip(players[i], players[i].slot === 0 && started && !players[i].out && players[i].score > 0);
      }
      strip.end();
      stripDirty = false;
    }
    const tuckY = () => smooth(tuck) * 250;
    function moveStrip(dt, race) {
      if (enter < 1) { enter = Math.min(1, enter + dt * (2.4 * (1 - enter) + 0.25)); stripDirty = true; }
      if (board.on && away < 250) { away = Math.min(250, away + dt * 620); stripDirty = true; }
      // The gate into a new district has the picture to itself: its sign goes by just where the strip is.
      const aside = race.phase === 'run' && gate > 1 && gate < Math.max(30, race.speed * 1.25) ? 1 : 0;
      if (tuck !== aside) { tuck = aside ? Math.min(1, tuck + dt * 4.5) : Math.max(0, tuck - dt * 3.5); stripDirty = true; }
      const n = players.length;
      // A lead counts when it has lasted half a second: two who are level would change places all the time.
      let differs = false, news = race.phase !== 'run';
      for (let i = 0; i < n; i++) { const p = players[i]; if (p.want !== p.place) { differs = true; if (!p.want || !p.place) news = true; } }
      if (!differs) settle = late = 0;
      else if ((settle += dt) >= 0.5 || (late += dt) > 1.5 || news) {
        for (let i = 0; i < n; i++) players[i].place = players[i].want;
        settle = late = 0;
        sortChips();
      }
      for (let i = 0; i < n; i++) {
        const p = players[i];
        if (p.move < 1) {
          p.move = Math.min(1, p.move + dt / 0.28);
          p.x = p.from + (slotX(p) - p.from) * smooth(p.move);
          stripDirty = true;
        }
        if (p.glint > 0) { p.glint -= dt * 1.4; if (p.glint <= 0) stripDirty = true; }
        if (p.gainT > 0) { p.gainT -= dt; p.gainAge += dt; if (p.gainT < 0.3) stripDirty = true; }
        if (p.cardT > 0) { p.cardT = Math.max(0, p.cardT - dt * 2.5); stripDirty = true; }
        if (p.r && (p.r.down > 0 || p.r.power > 0)) stripDirty = true;
      }
      // Which letter comes next, and does anybody need it?
      let next = -1, at = race.distance + 75, wanted = false;
      if (race.phase === 'run') for (let i = 0; i < race.items.length; i++) { const it = race.items[i]; if (it.type === 'letter' && it.active && it.at > race.distance && it.at < at) { at = it.at; next = it.idx % 5; } }
      for (let i = 0; i < n; i++) { const p = players[i]; if (next >= 0 && !p.bot && p.r && !(p.r.letters >> next & 1)) wanted = true; }
      if (next !== nextLetter) { nextLetter = next; stripDirty = true; }
      const b = wanted ? Math.round((0.5 + 0.5 * Math.sin(now * 9)) * 8) / 8 : 0;
      if (b !== beat) { beat = b; stripDirty = true; }
    }

    // ================================================================ Calls, and the name of a new part of the city
    const call0 = { str: '', plate: null, cellOf: null, hex: GOLD, left: 0, age: 0, px: 92, x: 0, y: 0, total: 0, champ: false, hold: false, then: false, rush: false };
    const later = { str: '', hex: GOLD, age: 0 };                // what had to wait for a gate or a Rush
    const title = { i: -1, age: 9, next: -1 };
    const GAP = 24;                           // between a name and what it did
    const wave = { age: 9, hex: GOLD };
    function measure() {
      const c = call0, w = width(big, c.str, big.px) + (c.plate && c.plate.nameBig ? c.plate.nameBig.used + GAP : 0);
      c.px = Math.min(c.champ ? 118 : c.hold ? 84 : 104, (c.champ ? 800 : 1500) / Math.max(1, w) * big.px);
      c.total = w * c.px / big.px;
    }
    /** str: the English words; say() translates them.
     *  `hold`: seconds it stays, instead of a moment. `big`: the countdown, right over the runners.
     *  `who`: the id of a runner whose name goes in front of the text. */
    function call(str, hex, hold, huge, who) {
      const c = call0, word = str === 'spells HOURS!', p = who != null ? byId[who] : null;
      if (!hold && !huge) {
        if (QUIET[str]) return;
        const busy = c.left > 0 && c.rush;                 // somebody is told about a Rush
        if (word ? busy && p && p.bot : p ? busy || nearGate() : false) return;            // the strip shows it as well
        if (!word && !p && (nearGate() || rushing())) { later.str = str; later.hex = hex; later.age = 0; return; }
      }
      say(str, hex, hold, huge, who);
      if (word && p && !p.bot) { c.then = c.rush = true; c.left = 1.25; }
    }
    const nearGate = () => gate > 0 && gate < 60;
    function rushing() {
      for (let i = 0; i < players.length; i++) { const p = players[i]; if (!p.bot && p.r && p.r.power > 0) return true; }
      return false;
    }
    function say(str, hex, hold, huge, who) {
      const c = call0;
      c.str = tr(String(str));
      c.hex = hex || GOLD;
      c.plate = who != null ? byId[who] || null : null;
      c.cellOf = huge ? String(str) : null;
      c.hold = !!hold; c.champ = c.then = c.rush = false;
      c.left = hold || 1.7;
      c.age = 0;
      c.x = 0;
      c.y = huge ? 120 : hold ? -420 : 238;                // what stays is out of the way of the faces
      if (huge) { wave.age = 0; wave.hex = c.hex; }
      if (title.age < 2.2) title.age = 2.2;                // a call is news, the name of the place is not
      if (!stale) measure();
    }
    /** The winner's name over the three who stand there. */
    function champion(who) {
      call(players.length > 1 ? trKey('wins!') : share > 0.99 ? trKey('made it!') : trKey('is done!'), GOLD, 60, false, who);
      call0.champ = true;
      call0.y = 318;
      measure();
    }
    /** While everybody gets ready: what a finger on the phone does. */
    function drawHow(k) {
      const b = front;
      for (let i = 0; i < 3; i++) {
        b.at((i - 1) * 296, 40 - (1 - k) * 20, 1, k);
        b.ink('#101b4a', 0.92); b.slice(cells.fill, 0, 0, 276, 196, 30);
        b.ink(WHITE); b.sprite(cells['how' + i], 0, 34, 170, 112);
        b.text(text, tr(HOW[i][0]), 0, -42, 38, 0.5);
        b.ink(PALE); b.text(text, tr(HOW[i][1]), 0, -75, 26, 0.5);
      }
    }
    /** clock: seconds since the first picture. */
    function drawCalls(dt, clock) {
      const b = front, c = call0;
      b.begin();
      // First the camera goes past the faces, so the words are low; from behind the runners they stand in the sky.
      const behind = waiting ? clamp((clock - 2.6) / 0.6) : 0;
      if (waiting && behind > 0.5) drawHow(behind * 2 - 1);
      if (later.str && (later.age += dt) > 6) later.str = '';
      if (wave.age < 0.5) {
        wave.age += dt;
        const k = clamp(wave.age / 0.5);
        b.at(0, 120, 1, 1); b.ink(wave.hex, (1 - k) * 0.8); b.sprite(cells.wave, 0, 0, 220 + 620 * easeOut(k), 220 + 620 * easeOut(k));
      }
      if (c.left > 0) {
        c.left -= dt; c.age += dt;
        if (c.champ) c.y = 236 + 82 * away / 250;            // up to where the strip was
        if (c.hold && waiting) c.y = behind < 0.5 ? -420 : 212;
        const go = clamp(c.left / 0.2) * (c.hold && waiting ? Math.abs(behind * 2 - 1) : 1), huge = c.cellOf && cells[c.cellOf];
        if (huge && 'Go!Finish!321'.indexOf(c.cellOf) >= 0) {
          const k = clamp(c.age / 0.24), s = (1.9 - 0.9 * pop(k)) * (1 + (1 - go) * 0.3);
          b.at(0, c.y, s, Math.min(1, k * 3) * go); b.ink(WHITE); b.sprite(huge, 0, 0, huge.w * 1.25, huge.h * 1.25);
        } else {
          const lift = (1 - go) * 26, y = c.y + lift;
          let x = c.x - c.total / 2, n = 0;
          if (c.plate && c.plate.nameBig) {
            const p = c.plate.nameBig, w = p.used * c.px / big.px;
            b.at(x + w / 2, y, pop(c.age / 0.26), go); b.ink(WHITE); b.name(p, 0, 0, c.px, big.px, 9999, 0.5);
            if (c.champ) { b.ink(WHITE); b.sprite(cells.crown, 0, c.px * 0.72 + Math.sin(c.age * 3) * 4, 76, 76); }
            x += w + GAP * c.px / big.px; n = 4;
          }
          b.at(0, 0, 1, go); b.ink(c.hex);
          for (let i = 0; i < c.str.length; i++) {
            const a = clamp((c.age - (n + i) * 0.02) / 0.26);
            // "Jump when you are ready!" keeps calling: a small wave runs through it.
            const bob = c.hold ? Math.max(0, Math.sin(c.age * 4.2 - i * 0.32)) * 7 : 0;
            x = b.glyph(big, c.str.charCodeAt(i), x, y - (1 - easeOut(a)) * 40 + bob, c.px, 0, pop(a));
          }
        }
        if (c.left <= 0 && c.then) { say(trKey('HOURS RUSH! Smash everything!'), GOLD, 0, false); c.rush = true; c.left = 2; }
      } else if (title.next >= 0) { title.i = title.next; title.next = -1; title.age = 0; }
      else if (later.str && title.age >= 2.6 && !nearGate() && !rushing()) { say(later.str, later.hex); later.str = ''; }
      if (title.age < 2.6 && title.i >= 0) {
        title.age += dt;
        const p = parts[title.i], t = title.age, out = clamp((2.6 - t) / 0.35), inn = easeOut(clamp(t / 0.45)), y = 226 + (1 - out) * 30;
        b.at(0, y, 1, out);
        // The hour stands on the gate and in the strip; here is only the name, under a line that opens.
        const w = width(big, p.name, 96);
        b.ink(p.tint, inn); b.slice(cells.fill, 0, 52, Math.max(1, (w + 60) * inn), 7, 3.5);
        let x = -w / 2;
        for (let i = 0; i < p.name.length; i++) {
          const a = clamp((t - 0.12 - i * 0.022) / 0.3);
          b.at(0, y, 1, out * a); b.ink(WHITE);
          x = b.glyph(big, p.name.charCodeAt(i), x, -10 - (1 - easeOut(a)) * 34, 96, 0, 1);
        }
        b.at(0, y - 84, 1, out * inn);
        for (let i = 0; i < parts.length; i++) { b.ink(parts[i].tint, i === title.i ? 1 : 0.35); b.sprite(cells.fill, (i - 1.5) * 26, 0, i === title.i ? 16 : 10, i === title.i ? 16 : 10); }
      }
      b.end();
    }

    // ================================================================ At the runners: points that rise, and the badge
    // One text at a time over each head (the more important one wins), and beside it the gems, added up.
    const POP_S = 0.95, RANK = { teach: 6, word: 5, power: 4, letter: 3, shove: 2, smash: 1, near: 1, gem: 1 }, pops = [], sums = [], loose = [];
    const popup = () => ({ kind: '', say: '', value: 0, hex: GOLD, life: 0, age: 0, since: 0, px: 44, w: 0, icon: '', x: 0, y: 0 });
    for (let i = 0; i < MAX; i++) { pops.push(popup()); sums.push(popup()); }
    for (let i = 0; i < 3; i++) loose.push(popup());
    let looseNext = 0, shoveIn = 0;
    function show(p, kind, say, value, hex, px, icon) {
      const more = p.life > 0.15 && p.kind === kind && p.since < 2 && (kind === 'gem' || kind === 'smash');
      if (!more) p.since = 0;
      p.value = more ? p.value + value : value;
      p.kind = kind; p.say = say; p.hex = hex; p.px = px; p.icon = icon || ''; p.life = POP_S; p.age = more ? 0.05 : 0;
      p.w = (say ? width(big, say, px) : 0) + (p.value ? width(big, say ? ' +' : '+', px) + numWidth(big, p.value, px) : 0);
    }
    function overHead(n, kind, say, value, hex, px, icon) {
      const p = pops[n];
      if (p.life > 0.3 && RANK[p.kind] > RANK[kind]) return;
      show(p, kind, say, value, hex, px, icon);
    }
    const spot = new THREE.Vector3();
    /** The text itself, its left edge at x. */
    function popText(p, x, y) {
      const b = live;
      b.ink(p.hex);
      if (p.say) x = b.text(big, p.say, x, y, p.px);
      if (p.value) b.num(big, p.value, b.text(big, p.say ? ' +' : '+', x, y, p.px), y, p.px);
    }
    function drawLoose(dt) {
      for (let i = 0; i < loose.length; i++) {
        const p = loose[i];
        if (p.life <= 0) continue;
        p.life -= dt; p.age += dt;
        live.at(p.x, p.y + easeOut(clamp(1 - p.life / POP_S)) * 46, pop(clamp(p.age / 0.18)), clamp(p.life / 0.25));
        popText(p, -p.w / 2, 0);
      }
    }
    /** The first barrier, beam, wall and ramp that come at somebody: what to do, a good second ahead. */
    function teach(p, r, n, race) {
      const sign = pops[n];
      if (sign.kind === 'teach' && r.lane !== p.lane) sign.life = Math.min(sign.life, 0.2);   // it is out of the way already
      p.lane = r.lane;
      if (p.taught === 15 || r.jet > 0 || r.power > 0 || r.y > 0.4 || r.down > 0 || (sign.kind === 'teach' && sign.life > 0)) return;
      for (let i = 0; i < race.items.length; i++) {
        const it = race.items[i], t = TEACH[it.type], ahead = it.at - race.distance;
        if (!t || p.taught & t[2] || !it.active || it.lane !== r.lane || ahead > race.speed * 1.25 || ahead < race.speed * 0.6) continue;
        p.taught |= t[2];
        // Side by side they are told once: whoever runs beside somebody who is being told can read it there.
        for (let k = 0; k < badges.length; k++) if (k !== n && pops[k].kind === 'teach' && pops[k].say === tr(t[0]) && pops[k].life > 0.3 && Math.abs(badges[k].sx - badges[n].sx) < 160) return;
        overHead(n, 'teach', tr(t[0]), 0, WHITE, 54, t[1]);
        sign.life = 1.15;
        return;
      }
    }

    const NAME_W = 230, FULL = { power: 6, jet: 4.5, pull: 6 };
    /** What floats over a runner. tv.js moves `group` and tells the numbers; the rest is read from the runner itself. */
    function createBadge() {
      const group = new THREE.Object3D(), b = { group, n: badges.length, stack: 0, crowd: false, sx: 0, sy: 0, lift: 0, want: 0, wide: 0, name: 0, high: 0, done: false, lives: 3, letters: 0, combo: 0, hurt: 0, spelt: 0, bump: 0 };
      badges.push(b);
      return {
        group, n: b.n,
        /** letters: the mask of H-O-U-R-S, bit i for letter i. combo: pickups in a row, 0..20. */
        set(lives, gems, letters, combo) {
          if (lives !== b.lives) { b.lives = lives; b.hurt = 2.2; }
          if (letters !== b.letters) { b.spelt = letters ? 2.4 : 0; b.letters = letters; }
          if (combo !== b.combo) { stripDirty = true; if (combo > b.combo) b.bump = 1; b.combo = combo; }
        },
      };
    }
    function drawBadge(b, p, r, dt) {
      b.hurt = Math.max(0, b.hurt - dt); b.spelt = Math.max(0, b.spelt - dt); b.bump = Math.max(0, b.bump - dt * 6);
      b.stack = r.stack || 0;
      b.high = 0;
      const sign = pops[b.n], sum = sums[b.n];
      sign.life -= dt; sign.age += dt; sign.since += dt; sum.life -= dt; sum.age += dt; sum.since += dt;
      if (!b.group.visible || !r.alive) return;
      const L = live, n = b.n, y0 = b.lift;
      let y = y0, wide = 0;
      const hearts = b.hurt > 0 || (!p.bot && b.lives < 3);  // when one goes or comes, and as long as some are missing; of AI runners only the first
      b.name = p.bot ? 0 : Math.min(many ? 160 : NAME_W, p.nameBig.used * 30 / big.px);
      // How long a power still lasts. AI runners only show a Rush: what else they carry is seen on them.
      let rings = r.power > 0 ? 1 : 0;
      if (!p.bot) { if (r.jet > 0) rings += 1; if (r.pull > 0) rings += 1; if (r.shield && !b.crowd && !many) rings += 1; }
      if (many && !p.bot) {
        // All in one line, for four people may run side by side
        wide = b.name + rings * 40 + (hearts ? 72 : 0);
        let x = -wide / 2;
        x = powers(b, p, r, x, y, 38, 40);
        L.at(0, 0, 1, 1, n); L.ink(p.color); L.name(p.nameBig, x, y, 30, big.px, 160, 0);
        if (hearts) lives(b, x + b.name + 14, y, 23);
        y += 38;
      } else {
        if (!p.bot) {                                      // people look for themselves; AI runners are known by their shape
          L.at(0, 0, 1, 1, n); L.ink(p.color); L.name(p.nameBig, 0, y, 30, big.px, NAME_W, 0.5);
          y += 37;
        }
        const mul = !p.bot && b.combo >= 3 && !b.crowd;
        wide = (hearts ? 78 : 0) + (mul ? 66 : 0) + rings * 50 + ((hearts ? 1 : 0) + (mul ? 1 : 0) + (rings ? 1 : 0) - 1) * 8;
        let x = -wide / 2;
        if (rings) x = powers(b, p, r, x, y + 6, 48, 50) + 8;
        if (hearts) { lives(b, x + 13, y, 26); x += 86; }
        if (mul) { L.at(x, y, 1, 1, n); L.ink(b.combo >= 20 ? '#ffb020' : GOLD); mult(L, big, b.combo, 0, 0, 31 + b.bump * 7); }
        if (hearts || mul || rings) y += rings ? 50 : 36;
        if (b.spelt > 0 && !p.bot && !b.crowd) {
          L.at(0, y + 4, 1, clamp(b.spelt / 0.3), n); L.ink(WHITE);
          for (let i = 0; i < 5; i++) L.sprite(cells[(b.letters >> i & 1 ? 'card' : 'slot') + i], (i - 2) * 30, 0, 27, 35);
          y += 42;
        }
      }
      // Has this one jumped to say so? (AI runners are always ready.)
      if (waiting && !p.bot) {
        if (r.ready) {
          const w = width(big, tr('Ready!'), 38) + 40;
          L.at(-w / 2, y + 8, 1, 1, n); L.ink(WHITE); L.sprite(cells.tick, 17, 0, 40, 40); L.ink(GREEN); L.text(big, tr('Ready!'), 42, 0, 38);
          wide = Math.max(wide, w);
        } else {
          const k = Math.abs(Math.sin(now * 4));
          L.at(0, y + 18 + k * 14, 1 + k * 0.12, 1, n); L.ink(WHITE); L.sprite(cells.hop, 0, 0, 54, 54);
        }
        y += 50;
      }
      if (sign.life > 0) {
        const s = pop(clamp(sign.age / 0.18)), k = clamp(sign.life / 0.2);
        y += 8;
        L.at(0, y, s, k, n); popText(sign, -sign.w / 2, 0);
        y += sign.px * 0.8;
        if (sign.icon) { L.at(0, y + 14 + Math.abs(Math.sin(sign.age * 7)) * 8, s, k, n); L.ink(WHITE); L.sprite(cells[sign.icon], 0, 0, 58, 58); y += 58; }
        wide = Math.max(wide, sign.w);
      }
      if (sum.life > 0 && !b.crowd) { L.at(64, -34 + easeOut(clamp(1 - sum.life / POP_S)) * 46, pop(clamp(sum.age / 0.18)), clamp(sum.life / 0.25), n); popText(sum, 0, 0); }
      b.high = y - y0; b.wide = Math.max(wide, b.name);
    }
    function lives(b, x, y, step) {
      const beat = b.lives === 1 ? 1 + Math.max(0, Math.sin(now * 9)) * 0.16 : 1;
      for (let i = 0; i < 3; i++) {
        const full = i < b.lives, jump = b.hurt > 1.8 && i === b.lives ? 1 + (b.hurt - 1.8) * 2.4 : full ? beat : 1;
        live.at(x + i * step, y, jump, 1, b.n); live.ink(WHITE); live.sprite(full ? cells.heart : cells.lost, 0, 0, step + 3, step + 3);
      }
    }
    /** The rings, from x to the right; returns where they end. */
    function powers(b, p, r, x, y, size, step) {
      if (r.power > 0) { ring(b.n, x + step / 2, y, r.power / FULL.power, GOLD, cells.star, size); x += step; }
      if (p.bot) return x;
      if (r.jet > 0) { ring(b.n, x + step / 2, y, r.jet / FULL.jet, ORANGE, cells.jet, size); x += step; }
      if (r.pull > 0) { if (r.pull > FULL.pull) FULL.pull = r.pull; ring(b.n, x + step / 2, y, r.pull / FULL.pull, VIOLET, cells.magnet, size); x += step; }
      if (r.shield && !b.crowd && !many) { ring(b.n, x + step / 2, y, 1, SKY, cells.shield, size); x += step; }   // the bubble round the runner says it too
      return x;
    }
    /** Runners bunch up: whoever is nearest the camera keeps its badge at its head, the others' move up until all can be read. */
    function spread(dt) {
      for (let i = 0; i < badges.length; i++) {
        const b = badges[i], g = b.group.position;
        b.done = !b.group.visible || !b.high;
        spot.set(g.x, g.y - 0.25 - b.stack, g.z).project(camera);
        // Before the first picture nothing has a place yet, and what is not a number would stay so.
        b.sx = Number.isFinite(spot.x) ? spot.x * half : 0; b.sy = Number.isFinite(spot.y) ? spot.y / uPx.value.y : 0;
      }
      for (let k = 0; k < badges.length; k++) {
        let b = null;
        for (let i = 0; i < badges.length; i++) if (!badges[i].done && (!b || badges[i].sy < b.sy)) b = badges[i];
        if (!b) break;
        let y = b.sy, near = false;
        for (let round = 0; round < 3; round++) for (let i = 0; i < badges.length; i++) {
          const o = badges[i], dx = Math.abs(o.sx - b.sx), reach = (o.wide + b.wide) / 2;
          if (o === b || !o.group.visible || !o.high || dx > reach + 60) continue;
          if (Math.abs(o.sy - b.sy) < 150) near = true;
          const foot = o.sy + o.want;
          if (o.done && dx < reach + 6 && y < foot + o.high && y + b.high > foot) y = foot + o.high;
        }
        b.crowd = near;
        b.want = y - b.sy;
        b.lift += (b.want - b.lift) * Math.min(1, dt * 18);
        b.done = true;
      }
    }
    function ring(n, x, y, k, hex, icon, size) {
      const L = live;
      L.at(x, y, 1, 1, n); L.ink(hex); L.sprite(cells['ring' + Math.max(1, Math.ceil(clamp(k) * 24))], 0, 0, size, size);
      L.ink(WHITE); L.sprite(icon, 0, 0, size * 0.62, size * 0.62);
    }

    // ================================================================ The results: places on the right, awards on the left, the best three free between them
    const board = { on: false, age: 0, rows: [], awards: [], note: '' };
    let boardDirty = false;
    /** What each runner did best. Everybody gets something before anybody gets a second one. */
    function awardsOf(rows) {
      const won = (title, icon, key, unit, one, least) => {
        let best = null, tie = false;
        for (const r of rows) { const v = key(r); if (!best || v > best.v) { best = { r, v }; tie = false; } else if (v === best.v) tie = true; }
        return best && best.v >= least && !(tie && rows.length > 1) ? { title, icon, row: best.r, value: best.v, unit: best.v === 1 ? one : unit } : null;
      };
      const p = r => byId[r.id] || {}, falls = rows.reduce((n, r) => n + (r.kos || 0), 0);
      const all = [
        won(trKey('Word wizard'), 'card0', r => r.words || 0, '\u00d7 HOURS', '\u00d7 HOURS', 1),
        won(trKey('Close-call king'), 'bolt', r => p(r).near || 0, trKey('near misses'), trKey('near miss'), 2),
        won(trKey('Gem collector'), 'gem', r => r.gems || 0, trKey('gems'), trKey('gem'), 5),
        won(trKey('Combo master'), 'star', r => r.best || 0, trKey('in a row'), trKey('in a row'), 5),
        won(trKey('Wrecking ball'), 'jet', r => p(r).smashes || 0, trKey('things smashed'), trKey('thing smashed'), 2),
        won(trKey('Elbows out'), 'fist', r => p(r).shoves || 0, trKey('shoves'), trKey('shove'), 2),
        won(trKey('Untouchable'), 'shield', r => (falls || rows.length === 1) && !r.out && !r.kos ? 1 : 0, trKey('never knocked out'), trKey('never knocked out'), 1),
        won(trKey('Kangaroo'), 'hop', r => p(r).jumps || 0, trKey('jumps'), trKey('jump'), 5),
        won(trKey('Tough cookie'), 'heart', r => (r.out ? 0 : r.kos || 0), trKey('times back up'), trKey('time back up'), 1),
      ].filter(Boolean);
      const out = [], had = {};
      for (let round = 0; round < 4 && out.length < 4; round++) for (const a of all) {
        if (out.length < 4 && !out.includes(a) && (had[a.row.id] || 0) <= round) { out.push(a); had[a.row.id] = (had[a.row.id] || 0) + 1; }
      }
      return out;
    }
    /** rows, best first: [{ id, name, color, score, gems, words, kos, best, bot, win, out }]. text: a line under them. */
    function showBoard(rows, line) {
      board.rows = rows.slice(0, 5);
      for (const r of board.rows) { const p = person(r.id, r.name); if (r.color) p.color = r.color; }
      board.awards = awardsOf(board.rows);
      board.note = line || '';
      board.on = boardDirty = true;
      board.age = 0;
    }
    const PANEL = 444;
    function panel(b, x, y, w, h, title, k) {
      b.at(x, y, 1, k);
      b.ink('#0b1440', 0.93); b.slice(cells.fill, 0, 0, w, h, 34);
      b.ink('#5b74d8', 0.75); b.outline(cells.line, 0, 0, w, h, 34);
      b.ink(WHITE); b.text(text, title, -w / 2 + 30, h / 2 - 41, 38);
    }
    function stat(b, icon, x, y, w, h) { b.ink(WHITE); b.sprite(icon, x, y, w || 26, h || 26); return x + 19; }
    function drawBoard() {
      const b = sheet, t = board.age, n = board.rows.length;
      b.begin();
      const rowH = n > 4 ? 134 : 156, h = 82 + n * rowH + (board.note ? 50 : 12), kin = easeOut(clamp(t / 0.4)), px = half - 26 - PANEL / 2 + (1 - kin) * 520, py = -44;
      panel(b, px, py, PANEL, h, tr('Results'), kin);
      b.ink(WHITE); b.sprite(cells.mark, PANEL / 2 - 52, h / 2 - 41, 52, 52);
      for (let i = 0; i < n; i++) {
        const r = board.rows[i], p = byId[r.id], k = clamp((t - 0.35 - (n - 1 - i) * 0.16) / 0.3), y = py + h / 2 - 78 - rowH * (i + 0.5);
        if (k <= 0) continue;
        const L = -PANEL / 2 + 14, W = PANEL - 28, first = i === 0 && r.win;
        b.at(px + (1 - easeOut(k)) * 90, y, 1, k * (r.out ? 0.5 : 1));
        b.ink(first ? '#33479f' : '#17235c', 1); b.slice(cells.fill, 0, 0, W, rowH - 12, 26);
        if (first) { b.ink(GOLD); b.outline(cells.line, 0, 0, W, rowH - 12, 26); }
        b.ink(WHITE); b.sprite(p.face3, L + 66, 4, 122, 122);
        if (i < 3) b.sprite(cells['medal' + i], L + 26, -36, 50, 50);
        else { b.ink('#dbe6ff'); b.sprite(cells.fill, L + 26, -36, 42, 42); b.ink(INK); b.num(text, i + 1, L + 26, -36, 32, 0.5); }
        b.ink(WHITE); b.name(p.nameSmall, L + 130, 42, 34, 48, W - 146);
        const run = easeOut(clamp((t - 0.5) / 1.6));      // all at once, so that the order is right all the time
        b.ink(GOLD); b.num(text, Math.round(r.score * run), L + 132, 1, 52);
        // What the points are made of: gems, words, best row, times down
        let x = stat(b, cells.gem, L + 146, -45);
        b.ink('#dfe9ff'); x = b.num(text, r.gems, x, -45, 25) + 17;
        if (r.words) { x = stat(b, cells.card0, x, -45, 22, 28); b.ink('#dfe9ff'); x = b.num(text, r.words, x, -45, 25) + 17; }
        x = stat(b, cells.star, x, -45); b.ink('#dfe9ff'); x = mult(b, text, Math.max(0, Math.min(20, r.best | 0)), x, -45, 25) + 17;
        if (r.kos) { x = stat(b, cells.lost, x, -45); b.ink('#dfe9ff'); b.num(text, r.kos, x, -45, 25); }
      }
      if (board.note) { b.at(px, py, 1, kin); b.ink('#a9d8ff'); b.text(text, board.note, 0, -h / 2 + 32, 28, 0.5); }

      const m = board.awards.length;
      if (m) {
        const aH = 128, ah = 82 + m * aH + 12, k0 = easeOut(clamp((t - 1.1) / 0.4)), ax = -half + 26 + PANEL / 2 - (1 - k0) * 520;
        if (k0 > 0) panel(b, ax, py, PANEL, ah, tr('Awards'), k0);
        for (let i = 0; i < m; i++) {
          const a = board.awards[i], p = byId[a.row.id], k = clamp((t - 1.4 - i * 0.22) / 0.32);
          if (k <= 0) continue;
          b.at(ax, py + ah / 2 - 78 - aH * (i + 0.5), 0.7 + 0.3 * pop(k), k);
          const L = -PANEL / 2 + 14, W = PANEL - 28;
          b.ink('#17235c'); b.slice(cells.fill, 0, 0, W, aH - 12, 26);
          b.ink(WHITE); b.sprite(p.face3, L + 58, 3, 100, 100);
          b.ink(GOLD); b.text(text, tr(a.title), L + 118, 28, 35);
          b.ink(WHITE); b.name(p.nameSmall, L + 115, -5, 26, 48, W - 200);
          b.ink('#a9d8ff');
          if (a.title === 'Untouchable') b.text(text, tr(a.unit), L + 118, -35, 24);
          else b.text(text, tr(a.unit), b.num(text, a.value, L + 118, -35, 24) + 8, -35, 24);
          b.ink(WHITE);
          if (a.icon === 'card0') b.sprite(cells.card0, W / 2 - 40, 0, 44, 57); else b.sprite(cells[a.icon], W / 2 - 42, 0, 58, 58);
        }
      }
      b.end();
      boardDirty = false;
    }

    // ================================================================ What tv.js and world.js call
    function fit() {
      // A screen narrower than 16:9 gets everything smaller rather than cut off.
      const k = Math.min(1, camera.aspect / (16 / 9));
      if (half === 540 * camera.aspect / k) return;
      half = 540 * camera.aspect / k;
      uPx.value.set(k / (540 * camera.aspect), k / 540);
      stripDirty = true;
      boardDirty = board.on;
    }
    S.image(S.MARK || '/images/smallhours-mark.svg').then(img => { if (img) { mark = img; stale = true; } });
    if (document.fonts && document.fonts.load) document.fonts.load('700 40px Fredoka').then(() => { stale = true; }).catch(() => {});
    paintAtlas();

    return {
      setPlayers, call, champion, showBoard, createBadge,
      addName(id, name) { person(id, name); },
      /** A text at a place in the world, for whoever needs one; the points of the race come by themselves (see on). */
      pop(x, y, z, str, hex) {
        spot.set(x, y, z).project(camera);
        const p = loose[looseNext];
        looseNext = (looseNext + 1) % loose.length;
        p.life = 0;
        show(p, 'world', String(str), 0, hex || GOLD, 44);
        p.x = spot.x * half; p.y = spot.y / uPx.value.y;
      },
      /** value: points, or a word before the start ("Ready!"). */
      setScore(i, value) {
        const p = players[i], word = typeof value === 'number' ? '' : String(value);
        if (!p || (p.score === value && !p.say) || (word && p.say === word)) return;
        p.say = word;
        if (!word) p.score = value;
        stripDirty = true;
      },
      setPlace(i, at) { const p = players[i]; if (p && p.want !== at) { p.want = at; settle = 0; } },
      setNote(str) { if (note !== str) { note = str; stripDirty = true; } },
      /** to: metres to the line. The speed is not written out: the clock and the way tell enough. */
      setSpeed(speed, to) {
        if (!started) { started = true; sortChips(); }
        if (note) { note = ''; stripDirty = true; }
        if (left !== to) { left = to; stripDirty = true; }
      },
      /** 0..1 of the way to the line. */
      setProgress(v) { started = true; if (share !== v) { share = clamp(v); stripDirty = true; } },
      /** What happens in the race, before anybody else hears of it (tv.js). */
      on(what, r, it) {
        const p = r && byId[r.id], n = r && r.rig && r.rig.badge ? r.rig.badge.n : -1;
        if (!p || n < 0) return;
        const me = !p.bot;                                 // AI runners only show a Rush
        // With several people, or in a crowd, points go to the strip: over the heads they would cover each other and the road.
        const quiet = many || badges[n].crowd;
        switch (what) {
          case 'gem': {
            const high = it && it.high, v = high ? POINTS.high : POINTS.gem;
            if (me) { if (quiet) gained(p, v); else show(sums[n], 'gem', '', v, high ? '#a5f3fc' : '#67e8f9', high ? 50 : 42); }
            break;
          }
          case 'letter':
            if (!me) break;
            p.card = it.idx % 5; p.cardT = 1;
            if (many) gained(p, POINTS.letter); else overHead(n, 'letter', 'HOURS'[it.idx % 5], POINTS.letter, CARDS[it.idx % 5], 50);
            break;
          case 'word': if (me) { if (many) gained(p, POINTS.word); else overHead(n, 'word', '', POINTS.word, GOLD, 72); } break;
          case 'smash': p.smashes += 1; if (me) { if (quiet) gained(p, POINTS.smash); else overHead(n, 'smash', '', POINTS.smash, ORANGE, 42); } break;
          case 'near': p.near += 1; if (me) { if (quiet) gained(p, POINTS.near); else overHead(n, 'near', tr('Close!'), POINTS.near, WHITE, 40); } break;
          case 'power': if (me && it && POWER[it.power]) overHead(n, 'power', tr(POWER[it.power][0]), 0, POWER[it.power][1], many ? 42 : 52); break;
          case 'jump': p.jumps += 1; break;
          case 'bump': {                                   // `it` shoved r
            const o = it && byId[it.id];
            if (!o) break;
            o.shoves += 1;
            if (o.bot || !it.rig || !it.rig.badge) break;
            if (many) gained(o, POINTS.shove);
            // Two who shove each other: the first one is told, not both.
            if (shoveIn <= 0) { shoveIn = 0.9; overHead(it.rig.badge.n, 'shove', tr('Shove!'), many ? 0 : POINTS.shove, GREEN, 38); }
            break;
          }
        }
      },
      /** Every batch hangs in the picture all the time with the same shader, so the first frame takes all of it to the chip. */
      warm(on) { if (on) { fit(); if (stale) { paintAtlas(); measure(); } drawStrip(); } },
      update(dt, sim) {
        const race = sim.race, list = sim.list;
        now = kit.U.uTime.value; shoveIn -= dt;
        waiting = race.phase === 'ready' && !sim.won;
        // Late faces and fonts wait for a quiet moment: sending the atlas to the chip costs a frame.
        if (stale && race.phase !== 'run') { paintAtlas(); measure(); }
        fit();
        const m = Math.floor(kit.clock);
        if (m !== minute) { minute = m; clock = `${m < 600 ? '0' : ''}${Math.floor(m / 60)}:${m % 60 < 10 ? '0' : ''}${m % 60}`; stripDirty = true; }
        if (race.phase === 'run') {
          let d = 0;
          while (d + 1 < parts.length && race.distance >= kit.districts[d + 1].from) d += 1;
          if (d !== place) { place = d; title.next = d; }
          gate = d + 1 < parts.length ? kit.districts[d + 1].from - race.distance : 1e9;
        } else { title.next = -1; gate = 1e9; }
        live.begin();
        if (!sim.podium) {
          for (let i = 0; i < list.length; i++) {
            const r = list[i], p = byId[r.id], b = badges[r.rig && r.rig.badge ? r.rig.badge.n : i];
            if (!p || !b || !p.nameBig) continue;
            p.r = r;
            if (race.phase === 'run' && !p.bot && r.alive) teach(p, r, b.n, race);
            drawBadge(b, p, r, dt);
          }
          drawLoose(dt);
          spread(dt);
        }
        live.end();
        moveStrip(dt, race);
        if (stripDirty) drawStrip();
        drawCalls(dt, sim.clock);
        if (board.on && (board.age < 3.2 || boardDirty)) { board.age += dt; drawBoard(); }
      },
      dispose() {},                                        // all of it is the kit's (kit.own)
    };
  }

  window.SH_RUNNER_HUD = { create };
})();
