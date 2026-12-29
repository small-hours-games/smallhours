// Small Hours Racing: Midnight City. A street race through a warm neon night: a long boulevard under the
// metro, an elevated road past the rooftops, an underpass, a canal and a lane full of fairy lights.
//
// Everything that stands still is painted into a few meshes along the lap, with the light in the colours.
// Two small shaders draw all of it: `paint` (colour x picture) and `front` (house walls with lit windows).
(function () {
  'use strict';

  // --- The line -----------------------------------------------------------------------------------
  const smooth = t => t * t * (3 - 2 * t);

  /** Streets with round corners: [[x, z, radius], ...] and heights [[metres from the start, y], ...]. */
  function streets(corners, heights) {
    const n = corners.length, line = [];
    corners.forEach((c, i) => {
      const a = corners[(i + n - 1) % n], b = corners[(i + 1) % n];
      const la = Math.hypot(a[0] - c[0], a[1] - c[1]), lb = Math.hypot(b[0] - c[0], b[1] - c[1]);
      const ax = (a[0] - c[0]) / la, az = (a[1] - c[1]) / la, bx = (b[0] - c[0]) / lb, bz = (b[1] - c[1]) / lb;
      const half = Math.acos(Math.max(-1, Math.min(1, ax * bx + az * bz))) / 2, r = c[2];
      if (!r) { line.push([c[0], c[1]]); return; }
      const back = r / Math.tan(half), far = r / Math.sin(half), m = Math.hypot(ax + bx, az + bz);
      const ox = c[0] + (ax + bx) / m * far, oz = c[1] + (az + bz) / m * far;
      const from = Math.atan2(c[1] + az * back - oz, c[0] + ax * back - ox);
      let turn = Math.atan2(c[1] + bz * back - oz, c[0] + bx * back - ox) - from;
      turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
      const parts = Math.max(3, Math.round(Math.abs(turn) * r / 11));
      for (let k = 0; k <= parts; k++) line.push([ox + Math.cos(from + turn * k / parts) * r, oz + Math.sin(from + turn * k / parts) * r]);
    });
    const out = [];
    let s = 0;
    line.forEach((p, i) => {
      const q = line[(i + 1) % line.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), parts = Math.max(1, Math.round(l / 13));
      for (let k = 0; k < parts; k++) {
        const d = s + l * k / parts;
        let y = 0;
        for (let j = 0; j + 1 < heights.length; j++) { const [d0, y0] = heights[j], [d1, y1] = heights[j + 1]; if (d >= d0 && d <= d1) y = y0 + (y1 - y0) * smooth((d - d0) / (d1 - d0)); }
        out.push([p[0] + (q[0] - p[0]) * k / parts, p[1] + (q[1] - p[1]) * k / parts, y]);
      }
      s += l;
    });
    return out;
  }

  const CITY = {
    name: trKey('Midnight City'), id: 'city', label: 'Midnight City', width: 15, kerb: 1.1, grass: 5,
    points: streets([
      [0, -95, 0], [0, 30, 300], [26, 170, 300], [26, 345, 30], [-104, 345, 24], [-104, 455, 27], [-316, 455, 46],
      [-316, 262, 24], [-440, 262, 26], [-440, -20, 52], [-206, -20, 25], [-206, -200, 28], [0, -200, 30],
    ], [[0, 0], [548, 0], [670, 7], [905, 7], [1025, 0], [1112, 0], [1208, -5.6], [1370, -5.6], [1466, 0], [1664, 0], [1706, 2.1], [1748, 0], [3000, 0]]),
  };
  window.SH_RACE_TRACK.MAPS.city = CITY;
  const ROOFED = -5.35;      // the underpass has a roof where the road lies deeper than this

  // --- Colours ------------------------------------------------------------------------------------
  const FOG = 0x3d3079, WALLS = [0x4a4391, 0x5b4596, 0x3d5596, 0x6a4a94, 0x3f4a8c, 0x7a4c86, 0x355f94];
  const LIT = [0xffd48a, 0xffbd74, 0xffe2a8, 0xa9e2ff, 0xffc58a, 0xd9c0ff];
  const FAN = [0x38bdf8, 0xa78bfa, 0xfb7185, 0xfacc15];
  const FAR = 370;

  // The picture with all signs, 1024 x 512: [left, top, width, height].
  const ART = {
    logo: [0, 0, 512, 192], name: [0, 13, 512, 118], moon: [512, 0, 128, 128], glow: [640, 0, 128, 128], white: [770, 2, 12, 12], shops: [0, 192, 512, 64],
    train: [512, 192, 256, 64], beam: [784, 0, 64, 128], tall: [960, 0, 64, 256], tall2: [896, 0, 64, 256], awake: [512, 128, 256, 64],
    noodles: [0, 256, 256, 64], open: [256, 256, 256, 64], arcade: [512, 256, 256, 64], round: [768, 256, 256, 64],
    diner: [0, 320, 256, 64], cocoa: [256, 320, 256, 64], owl: [512, 320, 256, 64], sleep: [768, 320, 256, 64],
    city: [0, 384, 512, 128], under: [512, 384, 256, 64], quiz: [512, 448, 256, 64], cards: [768, 384, 256, 128],
  };
  const uv = r => [(r[0] + 1.5) / 1024, 1 - (r[1] + r[3] - 1.5) / 512, (r[0] + r[2] - 1.5) / 1024, 1 - (r[1] + 1.5) / 512];
  const UV = Object.fromEntries(Object.entries(ART).map(([k, r]) => [k, uv(r)]));
  const DOT = [(UV.white[0] + UV.white[2]) / 2, (UV.white[1] + UV.white[3]) / 2];

  function paintSigns(ctx, art) {
    const S = SH.stage3d, B = S.BRAND, box = (r, c) => { ctx.fillStyle = c; ctx.fillRect(...r); };
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 1024, 512);
    // Neon: a wide soft glow, the coloured tube, and a pale heart in it.
    const neon = (text, r, color, size, font) => {
      ctx.save();
      ctx.beginPath(); ctx.rect(...r); ctx.clip();
      ctx.font = `${font || 700} ${size}px Fredoka, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      const x = r[0] + r[2] / 2, y = r[1] + r[3] * 0.54, w = r[2] - 34;
      ctx.shadowColor = color; ctx.shadowBlur = 14; ctx.fillStyle = color;
      ctx.fillText(text, x, y, w); ctx.fillText(text, x, y, w);
      ctx.shadowBlur = 0; ctx.globalAlpha = 0.62; ctx.fillStyle = '#fff'; ctx.fillText(text, x, y, w);
      ctx.restore();
    };
    const sign = (key, text, color, back, size) => {
      const [x, y, w, h] = ART[key];
      box(ART[key], back || '#171440');
      ctx.strokeStyle = color; ctx.lineWidth = 3; S.roundRect(ctx, x + 6, y + 6, w - 12, h - 12, 12); ctx.stroke();
      neon(text, ART[key], color, size || 36);
    };
    sign('noodles', 'NIGHT NOODLES', B.rose); sign('open', 'OPEN 25 HOURS', B.yellow); sign('arcade', 'ARCADE', B.sky, '', 46);
    sign('round', 'ONE MORE ROUND', B.violet); sign('diner', 'MIDNIGHT DINER', B.yellow, '#3b1238'); sign('cocoa', 'HOT COCOA', '#ff9a5c', '#2a1236', 40);
    sign('owl', 'NIGHT OWL CLUB', B.sky, '#1a1f58'); sign('sleep', 'SLEEP LATER', B.rose, '#241246', 40); sign('awake', 'STILL AWAKE?', '#6ee7b7', '#10284a', 38);
    sign('under', 'UNDERPASS', B.yellow, '#1b1850', 42); sign('quiz', 'QUIZ NIGHT', B.violet, '#1a1446', 42);
    sign('city', 'MIDNIGHT CITY', B.rose, '#171440', 70);
    for (const [key, text, color] of [['tall', 'PLAY', B.yellow], ['tall2', 'GAME', B.rose]]) {
      const r = ART[key];
      box(r, '#171440'); ctx.strokeStyle = color; ctx.lineWidth = 3; S.roundRect(ctx, r[0] + 5, r[1] + 5, r[2] - 10, r[3] - 10, 12); ctx.stroke();
      [...text].forEach((c, i) => neon(c, [r[0], r[1] + 12 + i * 58, r[2], 58], color, 50));
    }
    // The logo, on a wall of its own
    const [, , lw, lh] = ART.logo, g = ctx.createLinearGradient(0, 0, 0, lh);
    g.addColorStop(0, '#13234a'); g.addColorStop(1, '#2c2166');
    box(ART.logo, g);
    if (art.logo) ctx.drawImage(art.logo, 32, 22, 448, 448 * 64 / 280);
    else { ctx.fillStyle = '#fff'; ctx.font = '700 60px Fredoka, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Small Hours', lw / 2, 72); }
    neon('THE CITY THAT PLAYS LATE', [0, 132, 512, 40], B.sky, 26);
    S.drawFanStrip(ctx, 0, lh - 9, lw, 8, 2);
    // The crescent of the logo
    ctx.save();
    const [mx, my, mw] = ART.moon, cx = mx + mw / 2, cy = my + mw / 2, r = 46;
    ctx.beginPath(); ctx.rect(mx, my, mw, mw); ctx.clip();
    ctx.fillStyle = '#1b1850'; ctx.fillRect(mx, my, mw, mw);
    ctx.shadowColor = B.yellow; ctx.shadowBlur = 16; ctx.fillStyle = B.yellow; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = '#1b1850'; ctx.beginPath(); ctx.arc(cx + r * 0.47, cy - r * 0.4, r * 0.84, 0, 7); ctx.fill();
    ctx.restore();
    // Four cards of the fan
    box(ART.cards, '#1b1850');
    S.FAN.forEach((c, i) => { ctx.save(); ctx.translate(790 + i * 54, 400 + Math.abs(i - 1.5) * 6); ctx.rotate((i - 1.5) * 0.12); S.drawCard(ctx, 58, 84, c, i === 3 ? { moon: true } : { letter: 'SHG'[i] }); ctx.restore(); });
    // Light, for adding on top: a round pool and a beam that fades out
    const [gx, gy, gw] = ART.glow, pool = ctx.createRadialGradient(gx + 64, gy + 64, 0, gx + 64, gy + 64, 63);
    pool.addColorStop(0, '#fff'); pool.addColorStop(0.25, '#9a9a9a'); pool.addColorStop(0.6, '#2c2c2c'); pool.addColorStop(1, '#000');
    ctx.fillStyle = pool; ctx.fillRect(gx, gy, gw, gw);
    const [bx, by, bw, bh] = ART.beam;
    for (let x = 0; x < bw; x++) { const e = Math.sin((x + 0.5) / bw * Math.PI), b = ctx.createLinearGradient(0, by + bh, 0, by); b.addColorStop(0, `rgba(255,255,255,${e * e})`); b.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = b; ctx.fillRect(bx + x, by, 1, bh); }
    ctx.fillStyle = '#fff'; ctx.fillRect(768, 0, 16, 16);
    // Shop windows: warm rooms, seen from the street
    const [sx, sy, sw, sh] = ART.shops, glass = ['#ffd58a', '#ffb573', '#ffe6b0', '#a5ddff', '#ffc27d', '#f9a8d4', '#ffe0a0', '#c4b5fd'];
    box(ART.shops, '#2a2360');
    for (let i = 0; i < 8; i++) {
      const x = sx + i * sw / 8, w = sw / 8;
      ctx.fillStyle = S.FAN[i % 4]; ctx.fillRect(x + 3, sy + 4, w - 6, 13);
      ctx.fillStyle = 'rgba(255,255,255,0.75)'; for (let k = 0; k < 4; k++) ctx.fillRect(x + 3 + k * 15, sy + 4, 7, 13);
      const warm = ctx.createLinearGradient(0, sy + 18, 0, sy + sh); warm.addColorStop(0, '#fff3d0'); warm.addColorStop(1, glass[i]);
      ctx.fillStyle = warm; ctx.fillRect(x + 6, sy + 20, w - 26, sh - 28);
      ctx.fillStyle = glass[(i + 3) % 8]; ctx.fillRect(x + w - 17, sy + 20, 12, sh - 20);
      ctx.fillStyle = 'rgba(60,30,80,0.55)'; ctx.beginPath(); ctx.arc(x + 17, sy + 42, 5, 0, 7); ctx.arc(x + 31, sy + 40, 5, 0, 7); ctx.fill(); ctx.fillRect(x + 12, sy + 46, 25, 10);
    }
    // One side of a metro car
    const [tx, ty, tw, th] = ART.train;
    box(ART.train, '#e7e9ff'); ctx.fillStyle = B.violet; ctx.fillRect(tx, ty + 44, tw, 9); ctx.fillStyle = B.rose; ctx.fillRect(tx, ty + 54, tw, 5);
    for (let i = 0; i < 6; i++) {
      const x = tx + 9 + i * 41, door = i === 1 || i === 4;
      ctx.fillStyle = door ? '#ffc877' : '#ffe9b8'; S.roundRect(ctx, x, ty + (door ? 8 : 11), 33, door ? th - 14 : 27, 5); ctx.fill();
      ctx.fillStyle = '#5b3f7d'; if (!door) { ctx.beginPath(); ctx.arc(x + 11, ty + 28, 5, 0, 7); ctx.arc(x + 24, ty + 27, 5, 0, 7); ctx.fill(); ctx.fillRect(x + 6, ty + 32, 23, 6); } else ctx.fillRect(x + 16, ty + 8, 2, th - 14);
    }
  }

  // House walls: red = this window is lit, green = the glass of a dark one, blue = lit now and then.
  function paintFront(ctx) {
    const rand = SH.stage3d.seeded(7);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 512, 512);
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
      const x = i * 32, y = j * 32, k = rand(), l = Math.round(150 + rand() * 105);
      ctx.fillStyle = k < 0.5 ? `rgb(${l},0,0)` : k < 0.57 ? `rgb(0,0,${l})` : 'rgb(0,150,0)';
      ctx.fillRect(x + 7, y + 6, 18, 20);
      if (k < 0.5 && rand() < 0.4) { ctx.fillStyle = `rgb(${Math.round(l * 0.55)},0,0)`; ctx.fillRect(x + 7, y + 6, 18, 5 + rand() * 8); }
      ctx.fillStyle = '#000'; if (i % 4 < 2) ctx.fillRect(x + 15, y + 6, 2, 20); else ctx.fillRect(x + 7, y + 15, 18, 2);
    }
  }

  // --- Shaders: colours are as on the screen, fog is worked out per corner --------------------------
  const FADE = 'uniform float uFar; varying mediump float vFog; void fade(vec4 mv) { gl_Position = projectionMatrix * mv; vFog = smoothstep(90.0, uFar, -mv.z); }';
  const LIGHT = { fade: 90, far: 260, gone: 0.45 };
  function materials(THREE) {
    const S = SH.stage3d, flat = t => { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t; };
    const signs = flat(S.canvasTexture(THREE, 1024, 512, paintSigns)), walls = flat(S.canvasTexture(THREE, 512, 512, paintFront));
    walls.wrapS = walls.wrapT = THREE.RepeatWrapping;
    const rgb = c => new THREE.Vector3((c >> 16) / 255, (c >> 8 & 255) / 255, (c & 255) / 255);
    const time = { value: 0 };
    const make = (map, vertexShader, fragmentShader, fog, far, more) => {
      const m = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { map: { value: map }, uFog: { value: rgb(fog) }, uFar: { value: far }, uTime: time }, ...more });
      m.map = map;              // stage3d.dispose frees it
      return m;
    };
    const PV = `attribute vec4 tint; varying mediump vec3 vC; varying vec2 vUv; ${FADE} void main() { vC = tint.rgb; vUv = uv; fade(modelViewMatrix * vec4(position, 1.0)); }`;
    const PF = 'precision mediump float; uniform sampler2D map; uniform vec3 uFog; varying vec3 vC; varying highp vec2 vUv; varying float vFog; void main() { gl_FragColor = vec4(mix(vC * texture2D(map, vUv).rgb, uFog, vFog), 1.0); }';
    const FV = `attribute vec4 tint; attribute vec4 lamp; uniform highp float uTime; varying mediump vec3 vC; varying mediump vec3 vL; varying mediump float vOn; varying vec2 vUv; ${FADE}
      void main() { vC = tint.rgb; vL = lamp.rgb; vUv = uv; vOn = step(0.45, fract(sin(floor(uTime * 0.22 + lamp.a * 9.0) * 12.99 + lamp.a * 78.2) * 437.5)); fade(modelViewMatrix * vec4(position, 1.0)); }`;
    const FF = `precision mediump float; uniform sampler2D map; uniform vec3 uFog; varying vec3 vC; varying vec3 vL; varying float vOn; varying highp vec2 vUv; varying float vFog;
      void main() { vec3 t = texture2D(map, vUv).rgb; gl_FragColor = vec4(mix(vC * (1.0 - 0.45 * t.g) + vL * (t.r + t.b * vOn), uFog, vFog), 1.0); }`;
    // Light lies over the picture and costs a pixel each time, so a spot goes out when the camera comes close
    // (spot.w metres; 0: never) or is far away, and is then moved off the screen: all its corners agree on that.
    const LV = `attribute vec4 tint; attribute vec4 spot; uniform float uFar; varying mediump vec3 vC; varying vec2 vUv;
      void main() { float d = distance(spot.xyz, cameraPosition), k = 1.0 - smoothstep(${LIGHT.fade}.0, uFar, d); if (spot.w > 0.0) k *= smoothstep(spot.w * ${LIGHT.gone}, spot.w, d);
        vC = tint.rgb * k; vUv = uv; gl_Position = k < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
    const LF = 'precision mediump float; uniform sampler2D map; varying vec3 vC; varying highp vec2 vUv; void main() { gl_FragColor = vec4(vC * texture2D(map, vUv).rgb, 1.0); }';
    const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
    return {
      time,
      paint: make(signs, PV, PF, FOG, FAR), front: make(walls, FV, FF, FOG, FAR), light: make(signs, LV, LF, 0, LIGHT.far, add),
      sky: make(signs, PV, PF, FOG, 1e9, { depthWrite: false, side: THREE.DoubleSide }), skyLight: make(signs, PV, PF, 0, 1e9, add), skyFront: make(walls, FV, FF, FOG, 1e9, { depthWrite: false, side: THREE.DoubleSide }),
    };
  }

  // --- Collecting triangles -------------------------------------------------------------------------
  /** One mesh in the making. Colours are 0xrrggbb; `shade` darkens, and may be [bottom, top]. */
  function sheet() {
    const pos = [], tint = [], tex = [], lamp = [], spot = [], put = (list, c, k) => list.push(Math.min(255, (c >> 16) * k), Math.min(255, (c >> 8 & 255) * k), Math.min(255, (c & 255) * k));
    const m = {
      /** Corners: bottom left, bottom right, top right, top left, as seen from the front. */
      quad(a, b, c, d, color, shade, r, glow, phase) {
        const lo = shade?.[0] ?? shade ?? 1, hi = shade?.[1] ?? shade ?? 1;
        const one = [[a, 0, 1, lo], [b, 2, 1, lo], [c, 2, 3, hi]], two = [[a, 0, 1, lo], [c, 2, 3, hi], [d, 0, 3, hi]];
        for (const [p, u, v, k] of [...(a === b ? [] : one), ...(c === d ? [] : two)]) {      // two equal corners: a triangle
          pos.push(p[0], p[1], p[2]); put(tint, color, k); tint.push(255);
          if (r) tex.push(r[u], r[v]); else tex.push(DOT[0], DOT[1]);
          if (glow !== undefined) { put(lamp, glow, 1); lamp.push((phase || 0) * 255); }
        }
      },
      /** One colour below, another above. */
      fade(a, b, c, d, low, high) {
        for (const [p, k] of [[a, low], [b, low], [c, high], [a, low], [c, high], [d, high]]) { pos.push(p[0], p[1], p[2]); put(tint, k, 1); tint.push(255); tex.push(DOT[0], DOT[1]); }
      },
      /** A round light, for adding on top: eight corners in the four given ones. It goes out nearer than `near` metres. */
      glow(a, b, c, d, color, shade, near) {
        const U = UV.glow, K = 0.2929, mid = [0, 1, 2].map(j => (a[j] + b[j] + c[j] + d[j]) / 4);
        const ring = [[K, 0], [1 - K, 0], [1, K], [1, 1 - K], [1 - K, 1], [K, 1], [0, 1 - K], [0, K]].map(([u, v]) => [[0, 1, 2].map(j => (a[j] * (1 - u) + b[j] * u) * (1 - v) + (d[j] * (1 - u) + c[j] * u) * v), u, v]);
        for (let i = 1; i < 7; i++) for (const [p, u, v] of [ring[0], ring[i], ring[i + 1]]) {
          pos.push(p[0], p[1], p[2]); put(tint, color, shade); tint.push(255);
          tex.push(U[0] + (U[2] - U[0]) * u, U[1] + (U[3] - U[1]) * v); spot.push(mid[0], mid[1], mid[2], near || 0);
        }
      },
      /** The same, standing up like a board. */
      halo(x, y, z, w, h, yaw, color, shade, near) {
        const rx = Math.cos(yaw) * w / 2, rz = -Math.sin(yaw) * w / 2;
        m.glow([x - rx, y - h / 2, z - rz], [x + rx, y - h / 2, z + rz], [x + rx, y + h / 2, z + rz], [x - rx, y + h / 2, z - rz], color, shade, near);
      },
      /** A picture standing up, facing (sin yaw, cos yaw), its middle at x, y, z. */
      board(x, y, z, w, h, yaw, r, color, shade) {
        const rx = Math.cos(yaw) * w / 2, rz = -Math.sin(yaw) * w / 2;
        m.quad([x - rx, y - h / 2, z - rz], [x + rx, y - h / 2, z + rz], [x + rx, y + h / 2, z + rz], [x - rx, y + h / 2, z - rz], color ?? 0xffffff, shade, r);
      },
      /** A box standing at x, y, z. */
      box(x, y, z, w, h, d, color, yaw, shade) {
        const s = Math.sin(yaw || 0), k = Math.cos(yaw || 0), q = shade ?? 1;
        const p = (i, j, l) => [x + k * i * w / 2 + s * l * d / 2, y + j * h, z - s * i * w / 2 + k * l * d / 2];
        m.quad(p(-1, 0, 1), p(1, 0, 1), p(1, 1, 1), p(-1, 1, 1), color, 0.95 * q);
        m.quad(p(1, 0, -1), p(-1, 0, -1), p(-1, 1, -1), p(1, 1, -1), color, 0.7 * q);
        m.quad(p(1, 0, 1), p(1, 0, -1), p(1, 1, -1), p(1, 1, 1), color, 0.82 * q);
        m.quad(p(-1, 0, -1), p(-1, 0, 1), p(-1, 1, 1), p(-1, 1, -1), color, 0.78 * q);
        m.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), color, 1.12 * q);
      },
      /** A round thing from few triangles: a squashed double pyramid with six sides. */
      blob(x, y, z, r, h, color) {
        for (let i = 0; i < 6; i++) {
          const a = i * Math.PI / 3, b = a + Math.PI / 3, p = [x + Math.cos(a) * r, y, z + Math.sin(a) * r], q = [x + Math.cos(b) * r, y, z + Math.sin(b) * r], t = [x, y + h, z], u = [x, y - h * 0.6, z];
          m.quad(q, p, t, t, color, [0.85 + 0.12 * Math.cos(a), 1.2]); m.quad(u, u, p, q, color, [0.55, 0.85]);
        }
      },
      /** A crescent like the logo's, facing yaw. */
      moon(x, y, z, r, yaw, color, shade) {
        const R = 0.84, cx = 0.47, cy = 0.4, d = Math.hypot(cx, cy), a = (1 - R * R + d * d) / (2 * d), to = Math.atan2(cy, cx), open = Math.acos(a), in1 = Math.acos((a - d) / R);
        const at = (u, v) => [x + Math.cos(yaw) * u * r, y + v * r, z - Math.sin(yaw) * u * r], N = 18, outer = [], inner = [];
        for (let i = 0; i <= N; i++) {
          const t = i / N, o = to + open + (2 * Math.PI - 2 * open) * t, q = to + in1 + (2 * Math.PI - 2 * in1) * t;
          outer.push(at(Math.cos(o), Math.sin(o))); inner.push(at(cx + Math.cos(q) * R, cy + Math.sin(q) * R));
        }
        for (let i = 0; i < N; i++) m.quad(outer[i], outer[i + 1], inner[i + 1], inner[i], color, shade);
      },
      /** A model from models.js standing at x, y, z with its front (+x) to yaw. paint: another colour for `body`. Its back is left out: the road is in front. */
      mesh(model, x, y, z, yaw, size, paint) {
        const s = Math.sin(yaw), k = Math.cos(yaw), q = size || 1, body = window.SH_RACE_MODELS.KINDS.indexOf('body');
        for (let j = 0; j < model.faces.length; j++) {
          if (j % 3 === 0 && [0, 1, 2].every(e => model.corners[model.faces[j + e]].n[0] < -0.4)) { j += 2; continue; }
          const v = model.corners[model.faces[j]], [a, b, c] = v.p, n = v.n;
          pos.push(x + (s * a - k * c) * q, y + b * q, z + (k * a + s * c) * q); tex.push(DOT[0], DOT[1]);
          // Night: lit from the street in front and a little from above; the shade turns violet
          const l = v.glow ? 1.12 : (0.6 + 0.22 * Math.max(0, n[0]) + 0.16 * n[1] + 0.05 * n[2]) * (0.4 + 0.6 * v.light), g = v.kind === body && paint ? [paint >> 16, paint >> 8 & 255, paint & 255] : v.color.map(e => e * 255);
          tint.push(Math.min(255, g[0] * l + (v.glow ? 0 : 10)), Math.min(255, g[1] * l), Math.min(255, g[2] * l + (v.glow ? 0 : 26)), 255);
        }
      },
      raw: { pos, tint, tex },
      /** Puts what another sheet holds behind this one's. */
      join(o) { for (const k of ['pos', 'tint', 'tex']) for (const v of o.raw[k]) m.raw[k].push(v); return m; },
      count: () => pos.length / 9,
      build(THREE, material, scene) {
        if (!pos.length) return null;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
        g.setAttribute('tint', new THREE.Uint8BufferAttribute(tint, 4, true));
        if (lamp.length) g.setAttribute('lamp', new THREE.Uint8BufferAttribute(lamp, 4, true));
        if (spot.length) g.setAttribute('spot', new THREE.Float32BufferAttribute(spot, 4));
        g.computeBoundingSphere();
        const mesh = new THREE.Mesh(g, material);
        mesh.matrixAutoUpdate = false;
        scene.add(mesh);
        return mesh;
      },
    };
    return m;
  }

  // --- Where things may stand -----------------------------------------------------------------------
  const METRO_Y = 9.2, LOW = -0.8;      // LOW: the blocks lie under the lowest edge of a leaning road
  /** The metro: a loop along the boulevard, over it, and through the blocks. Straight above its own line. */
  const METRO = streets([[24, -70, 0], [24, 40, 240], [62, 215, 60], [-262, 215, 50], [-262, -262, 60], [24, -262, 60]], [[0, 0], [1, 0]]);

  /** Big boards on the way: [metres, side, height of the middle, width, picture]. */
  const BOARDS = [[745, 1, 15, 26, 'city'], [860, 1, 15.5, 20, 'cards'], [1095, 1, 11, 24, 'logo'], [1530, -1, 12, 22, 'city'], [1690, -1, 13, 13, 'moon'], [1900, 1, 13, 26, 'logo'], [2000, 1, 11, 18, 'cards']];

  /** What the models bring, each with a place of its own among the houses: [metres, side, name, width, depth, metres behind the wall]. */
  const SHOWS = [
    [2053, -1, 'stand', 16, 7, 0.4], [2070, -1, 'stand', 16, 7, 0.4], [180, -1, 'cinema', 19, 13, 5.4], [345, 1, 'diner', 15.5, 8, 4.6],
    [500, -1, 'stand', 16, 7, 0.4], [1090, -1, 'diner', 15.5, 8, 4.6], [1480, 1, 'cinema', 19, 13, 5.4], [1850, -1, 'diner', 15.5, 8, 4.6], [1930, -1, 'cinema', 19, 13, 5.4],
  ];
  /** The middle of such a place, and which way it looks. */
  const showAt = (track, [m, side, , , d, gap]) => { const p = track.samples[track.wrap(Math.round(m / track.gap))], off = side * (p.half + track.kerb + track.grass + gap + d / 2); return { x: p.x + p.tz * off, z: p.z - p.tx * off, yaw: p.h - side * Math.PI / 2, p }; };
  const model = name => window.SH_RACE_MODELS?.get(name);

  /** How far behind the wall a board's middle is: both its posts stand behind the wall. */
  const behind = w => Math.max(5, w * 0.35 * Math.cos(0.42) + 1.2);

  /** Houses in two rows along the lap, never on a road, on the metro, in the canal or in each other. */
  function plan(track, metro, shows = []) {
    const S = track.samples, wall = S[0].half + track.kerb + track.grass, near = [];
    let seed = 11;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const free = (list, x, z, d, step, skip) => { for (let i = 0; i < list.length; i += step) { const p = list[i]; if ((p.x - x) ** 2 + (p.z - z) ** 2 < d * d && !skip?.(p)) return false; } return true; };
    function fits(x, z, w, d, yaw) {
      const s = Math.sin(yaw), k = Math.cos(yaw), R = Math.hypot(w, d) / 2;
      if (z + R > -119 && z - R < -95 && x < -60) return false;                 // the canal
      if (x > -85 && x < 150 && z + R > 366) return false;                         // the big billboard stands there
      if (x > 30 && x < 75 && z > 292) return false;                            // and is seen from here
      for (const o of near) if (Math.hypot(o.x - x, o.z - z) < (R + o.R) * 0.86) return false;
      for (let i = -1; i <= 1; i += 0.5) for (let j = -1; j <= 1; j += 0.5) {
        const px = x + k * i * w / 2 + s * j * d / 2, pz = z - s * i * w / 2 + k * j * d / 2;
        if (!free(S, px, pz, wall + 3.2, 3, p => p.y < ROOFED) || !free(metro, px, pz, 5, 3)) return false;
      }
      return true;
    }
    // Room for each board, and for seeing it from the road
    for (const [m, side, , w] of BOARDS) for (const back of [0, 13, 26]) { const p = S[track.wrap(Math.round((m - back) / track.gap))], off = side * (wall + behind(w) + 1); near.push({ x: p.x + p.tz * off, z: p.z - p.tx * off, R: back ? 3 : w * 0.4 }); }
    for (const o of shows) { const q = showAt(track, o), s = Math.sin(q.yaw), k = Math.cos(q.yaw); for (const j of [-0.4, 0, 0.4]) near.push({ x: q.x + k * j * o[3], z: q.z - s * j * o[3], R: o[4] / 2 + 2.5 }); }
    const houses = [];
    for (const row of [0, 1]) for (const side of [1, -1]) for (let s = 6; s < track.length - 8;) {
      const p = S[track.wrap(Math.round(s / track.gap))], w = row ? 20 + rand() * 12 : 15 + rand() * 11, d = 13 + rand() * 6 + row * 5;
      const up = p.y > 3, off = side * (wall + 5.2 + d / 2 + row * (28 + rand() * 14)), x = p.x + p.tz * off, z = p.z - p.tx * off, yaw = p.h - side * Math.PI / 2;
      if (!fits(x, z, w, d, yaw)) { s += 5; continue; }
      const h = row ? 34 + rand() * 40 : up ? 11 + rand() * 7 : 13 + rand() * 17;
      const o = { x, z, w, d, h, yaw, R: Math.hypot(w, d) / 2, i: p === S[0] ? 0 : Math.round(p.s / track.gap), row, k: rand(), n: houses.length };
      houses.push(o); near.push(o);
      s += w + 1.5 + rand() * 3;
    }
    return houses;
  }
  window.SH_RACE_SCENES = window.SH_RACE_SCENES || {};

  // --- The city -------------------------------------------------------------------------------------
  function build({ THREE, scene, track, people }) {
    const S = track.samples, N = track.count, wall = S[0].half + track.kerb + track.grass, M = materials(THREE);
    const many = people.length > 2, PIECES = 10, reach = many ? 250 : FAR + 30;
    const at = (p, off, y) => [p.x + p.tz * off, y ?? p.y, p.z - p.tx * off], mark = m => S[track.wrap(Math.round(m / track.gap))];
    const rand = SH.stage3d.seeded(5), pick = list => list[Math.floor(rand() * list.length)];
    const metro = window.SH_RACE_TRACK.createTrack({ points: METRO, width: 5 });
    const glows = Array.from({ length: PIECES / 2 }, sheet), pieces = Array.from({ length: PIECES }, (_, i) => ({ paint: sheet(), front: sheet(), far: sheet(), near: sheet(), light: glows[i >> 1] }));     // near and far: one of the two is drawn
    const piece = i => pieces[Math.floor(track.wrap(i) / N * PIECES)];
    const roofed = p => p.y < ROOFED, shown = [], nice = !!model('cinema'), levels = [];
    /** Light on the road: a picture lying down. */
    const pool = (m, p, off, wide, long, color, shade) => { const f = long / 2, l = wide / 2, q = (o, d) => { const b = at(p, off + o); return [b[0] + p.tx * d, b[1] + 0.07 + p.slope * d + p.bank * Math.max(-8, Math.min(8, off + o)), b[2] + p.tz * d]; }; m.glow(q(l, -f), q(-l, -f), q(-l, f), q(l, f), color, shade); };

    houses();
    street();
    underpass();
    ground();
    landmarks();
    if (nice) shows();
    for (const q of pieces) {
      const front = q.front.build(THREE, M.front, scene), a = q.far.count() * 3, b = q.paint.count() * 3, c = q.near.count() * 3;
      // In this order one unbroken part is either far + always, or always + near
      const mesh = q.far.join(q.paint).join(q.near).build(THREE, M.paint, scene), k = pieces.indexOf(q);
      if (front) shown.push(front);
      if (mesh) { shown.push(mesh); levels.push({ mesh, near: [a, b + c], far: [0, a + b], on: Array.from({ length: 9 }, (_, j) => S[track.wrap(Math.round((k + j / 8) * N / PIECES))]), reach: many ? 28 : 40 }); }
    }
    for (const g of glows) { const mesh = g.build(THREE, M.light, scene); if (mesh) { mesh.renderOrder = 2; shown.push(mesh); } }
    const sky = heaven(), train = metroTrain();

    function houses() {
      const names = ['noodles', 'open', 'arcade', 'round', 'diner', 'cocoa', 'owl', 'sleep', 'awake', 'quiz'];
      const ROOFS = { noodles: 'roof-noodles', cocoa: 'roof-cocoa', owl: 'roof-owl', arcade: 'roof-arcade', diner: 'roof-diner' };
      let sign = 0;
      for (const o of plan(track, metro.samples, nice ? SHOWS : [])) {
        // A shop whose name can be built has it on its roof, low enough to be seen from the car
        const name = !o.row && o.n % 3 !== 2 ? names[sign++ % names.length] : null, roof = nice && ROOFS[name] && !(o.n % 5 === 2) ? model(ROOFS[name]) : null;
        if (roof) o.h = Math.min(o.h, 9.5 + o.k * 2);
        const { front, paint, light, near, far } = piece(o.i), wallColor = WALLS[Math.floor(o.k * 97) % WALLS.length], lit = LIT[Math.floor(o.k * 41) % LIT.length], trim = FAN[o.n % 4];
        const s = Math.sin(o.yaw), k = Math.cos(o.yaw), p = (i, j, l) => [o.x + k * i + s * l, j, o.z - s * i + k * l];
        const block = (w, d, y, h) => {
          const u = Math.round(w / 3), v = Math.max(1, Math.round(h / 3.3)), t = Math.round(d / 3), ou = Math.floor(rand() * 16) / 16, ov = Math.floor(rand() * 16) / 16;
          const side = (a, b, n, shade) => front.quad([...a.slice(0, 1), y, a[2]], [b[0], y, b[2]], [b[0], y + h, b[2]], [a[0], y + h, a[2]], wallColor, [shade * (y < 6 ? 1.2 : 0.95), shade * 0.72], [ou, ov, ou + n / 16, ov + v / 16], lit, o.k);
          side(p(-w / 2, y, d / 2), p(w / 2, y, d / 2), u, 1);
          side(p(w / 2, y, d / 2), p(w / 2, y, -d / 2), t, 0.84); side(p(-w / 2, y, -d / 2), p(-w / 2, y, d / 2), t, 0.78);
          if (o.row || rand() < 0.5) side(p(w / 2, y, -d / 2), p(-w / 2, y, -d / 2), u, 0.7);
          paint.quad(p(-w / 2, y + h, d / 2), p(w / 2, y + h, d / 2), p(w / 2, y + h, -d / 2), p(-w / 2, y + h, -d / 2), wallColor, 0.62);
        };
        const step = o.h > 22 && o.k > 0.35 ? 0.68 : 1;
        block(o.w, o.d, LOW, o.h * step - LOW);
        if (step < 1) block(o.w * 0.7, o.d * 0.7, o.h * step, o.h * (1 - step));
        // A lit edge along the roof, and what stands on it
        const y = o.h * step, e = o.d / 2 + 0.12;
        if (o.k > 0.3) paint.quad(p(-o.w / 2, y - 0.5, e), p(o.w / 2, y - 0.5, e), p(o.w / 2, y, e), p(-o.w / 2, y, e), trim, 1);
        const top = p(0, 0, 0);
        if (o.row && o.h > 52) { paint.box(top[0], o.h, top[2], 0.7, 9, 0.7, 0x8d86d6, o.yaw); paint.box(top[0], o.h + 9, top[2], 1.3, 1.3, 1.3, 0xff5a72, o.yaw); }
        else if (roof) { const q = p(0, 0, o.d / 2 - 3.6); near.mesh(roof, q[0], y, q[2], o.yaw, 1.35); simple(far, name, q[0], y, q[2], o.yaw); }
        else if (o.k > 0.72 && step === 1) { const q = p(o.w * 0.25, 0, -o.d * 0.2); paint.box(q[0], y, q[2], 3, 3.6, 3, 0x7a5c9e, o.yaw); paint.blob(q[0], y + 3.6, q[2], 2.3, 1.4, 0x9a78bd); }
        if (o.row) continue;
        // The ground floor: shops
        const w = o.w / 2, tiles = Math.max(1, Math.round(o.w / 7)), from = Math.floor(rand() * 4), z = o.d / 2 + 0.14, U = UV.shops, du = (U[2] - U[0]) / 8, r = [U[0] + from * du, U[1], U[0] + (from + Math.min(4, tiles * 1)) * du, U[3]];
        paint.quad(p(-w, 0, z), p(w, 0, z), p(w, 4.7, z), p(-w, 4.7, z), 0xffffff, 1, r);
        light.glow(p(-w, 0.05, z + 3.6), p(w, 0.05, z + 3.6), p(w, 0.05, z - 1), p(-w, 0.05, z - 1), lit, 0.42, 24);
        // Striped awnings over the windows, one per shop
        if (nice) for (let k = 0, n = tiles * 4, c = FAN[(o.n * 3) % 4]; k < n; k++) {
          const a = -w + 0.3 + k / n * (2 * w - 0.6), b = -w + 0.3 + (k + 1) / n * (2 * w - 0.6);
          near.quad(p(a, 3.35, z + 1.7), p(b, 3.35, z + 1.7), p(b, 4.75, z), p(a, 4.75, z), k % 2 ? 0xf4ecff : c, [0.95, 0.75]);
          near.quad(p(a, 3.0, z + 1.7), p(b, 3.0, z + 1.7), p(b, 3.35, z + 1.7), p(a, 3.35, z + 1.7), k % 2 ? 0xf4ecff : c, 1.05);
        }
        if (nice) far.quad(p(-w + 0.3, 3.1, z + 1.7), p(w - 0.3, 3.1, z + 1.7), p(w - 0.3, 4.75, z), p(-w + 0.3, 4.75, z), FAN[(o.n * 3) % 4], [0.9, 0.75]);
        // Signs: over the shops, or standing out from the wall
        if (name) { const q = p(0, 0, z + 0.25), long = Math.min(o.w * 0.8, 13); paint.board(q[0], 7.1, q[2], long, long / 4, o.yaw, UV[name]); }
        if (o.n % 3 === 1 && o.h > 15) for (const turn of [Math.PI / 2, -Math.PI / 2]) { const q = p(-w + 0.4, 0, z + 1.7); paint.board(q[0] + Math.sin(o.yaw + turn) * 0.12, 13, q[2] + Math.cos(o.yaw + turn) * 0.12, 2.6, 10.4, o.yaw + turn, o.n % 2 ? UV.tall : UV.tall2); }
        if (o.n % 5 === 2 && o.h < 26 && !(o.z > 260 && o.x > -100)) { const q = p(0, 0, z - 1); paint.moon(q[0], y + 4.2, q[2], 3.4, o.yaw, 0xfacc15); light.halo(q[0], y + 4.2, q[2], 11, 11, o.yaw, 0xfacc15, 0.4, 40); paint.box(q[0], y, q[2], 0.4, 1.6, 0.4, 0x8d86d6, o.yaw); }
      }
    }

    /** What a roof carries, from afar: its colours and its outline. */
    function simple(m, name, x, y, z, yaw) {
      const b = (up, w, h, c, k = 1) => m.box(x, y + up * 1.35, z, w * 1.35, h * 1.35, w * 1.35, c, yaw, k);
      if (name === 'noodles') { b(0, 2.6, 1, 0xe0485a); b(1, 4.6, 1.7, 0xff5a5a); }
      if (name === 'cocoa') b(0, 3.6, 3.8, 0xff8a7a);
      if (name === 'owl') { b(0, 3.2, 4.6, 0x8c78f2); for (const l of [-0.8, 0.8]) m.board(x + (Math.sin(yaw) * 1.7 + Math.cos(yaw) * l) * 1.35, y + 4.5, z + (Math.cos(yaw) * 1.7 - Math.sin(yaw) * l) * 1.35, 1.9, 1.9, yaw, null, 0xffd63d, 1.1); }
      if (name === 'arcade') { b(0, 4.4, 1.1, 0x8a70f8); b(1, 0.5, 2.6, 0xd8deff); b(3.6, 1.7, 1.8, 0xff4d5c, 1.2); }
      if (name === 'diner') { b(0, 2.6, 4, 0xff9cc0); b(4, 2.2, 1.2, 0xfff8f0, 1.1); b(5.4, 0.8, 0.8, 0xff3a4d, 1.2); }
    }

    function street() {
      const LAMP = Math.round(27 / track.gap), clear = (x, z, d) => metro.samples.every((q, i) => i % 3 || Math.hypot(q.x - x, q.z - z) > d);
      for (let n = 0, i = 6; i < N - 8; n++, i += LAMP) {
        const p = S[i], first = n % 2 ? 1 : -1, hides = BOARDS.some(([m, s]) => s === first && p.s > m - 45 && p.s < m + 2), side = hides ? -first : first, { paint, light } = piece(i);      // no pole in front of a board
        if (p.y < -1.4) continue;
        // A lamp leans over the road; its light lies on it
        const a = at(p, side * (wall + 0.7)), b = at(p, side * (wall - 5.2)), warm = n % 4 < 2 ? 0xffd9a0 : 0xffb9d8, low = Math.min(0, p.y);
        paint.box(a[0], low, a[2], 0.28, 8.4 + p.y - low, 0.28, 0x9a90dd, p.h);
        paint.box((a[0] + b[0]) / 2, p.y + 8.2, (a[2] + b[2]) / 2, 6.2, 0.24, 0.24, 0x9a90dd, p.h);
        paint.box(b[0], p.y + 7.9, b[2], 1.5, 0.3, 0.7, warm, p.h, 1.4);
        light.halo(b[0], p.y + 8, b[2], 5, 5, p.h + Math.PI, warm, 0.7, 20);
        pool(light, p, side * 5, 8, 10, warm, 0.42);
      }
      // Trees with fairy lights and parked cars, between the barrier and the houses
      const paints = [0xf97393, 0x6ec7ff, 0xffd45c, 0xb79cff, 0x7ee2b8, 0xf1f5ff];
      for (let i = 12, n = 0; i < N - 8; i += 7, n++) for (const side of [1, -1]) {
        const p = S[i], { paint, near, far } = piece(i), k = rand(), tight = p.bend * side > 1 / 45 || Math.abs(p.bend) > 1 / 90;
        if (Math.abs(p.y) > 0.25 || tight || (p.z < -88 && p.z > -128 && p.x < -100) || k > 0.62 || (p.s > 330 && p.s < 480) || BOARDS.some(([m, s]) => s === side && p.s > m - 42 && p.s < m + 12)) continue;
        if (nice && SHOWS.some(([m, s, , w]) => s === side && Math.abs((p.s - m + track.length * 1.5) % track.length - track.length / 2) < w / 2 + 4)) continue;
        const [x, , z] = at(p, side * (wall + 2.6));
        if (!clear(x, z, 3.2)) continue;
        if (nice && n % 9 === 4) { const t = model('foodtruck'), yaw = p.h - side * Math.PI / 2; const c = pick(paints); near.mesh(t, x, 0, z, yaw, 1, c); far.box(x, 0.4, z, 5, 2.6, 2.2, c, yaw, 0.75); piece(i).light.glow(...[[-3, -1.5], [3, -1.5], [3, 3], [-3, 3]].map(([l, f]) => [x + Math.cos(yaw) * l + Math.sin(yaw) * f, 0.06, z - Math.sin(yaw) * l + Math.cos(yaw) * f]), 0xffd48a, 0.5, 24); continue; }
        if (k < 0.3) {
          paint.box(x, 0, z, 0.45, 2.6, 0.45, 0x8a5a78, p.h);
          near.blob(x, 3.6, z, 2.2, 2, 0x3f9c86); near.blob(x + 0.2, 5.1, z, 1.6, 1.9, 0x52b893); far.blob(x, 3.7, z, 2.15, 3.2, 0x48aa8c);
          for (let q = 0; q < 9; q++) { const t = q * 2.4 + i, r = 2.25 - q * 0.16; near.board(x + Math.cos(t) * r, 3 + q * 0.4, z + Math.sin(t) * r, 0.3, 0.3, p.h + Math.PI, null, [0xffe9a8, 0xffb3c1, 0x9be4ff][q % 3], 1.2); }
        } else {
          const c = pick(paints), yaw = p.h + (k > 0.46 ? Math.PI : 0), s = Math.sin(yaw), q = Math.cos(yaw), put = (f, l) => [x + s * f + q * l, z + q * f - s * l];
          paint.box(x, 0.3, z, 1.85, 0.72, 4.3, c, yaw, 0.85);
          const [cx, cz] = put(-0.2, 0); far.box(cx, 1.02, cz, 1.55, 0.64, 2.1, 0x4a4888, yaw); near.box(cx, 1.02, cz, 1.6, 0.58, 2.2, 0x35346e, yaw); near.box(cx, 1.58, cz, 1.5, 0.08, 2, c, yaw, 0.95);
          near.box(x, 0.02, z, 1.95, 0.42, 3.4, 0x191636, yaw);
          for (const l of [-0.62, 0.62]) { const a = put(2.17, l), b = put(-2.17, l); near.board(a[0], 0.72, a[1], 0.42, 0.24, yaw, null, 0xfff3c4); near.board(b[0], 0.72, b[1], 0.42, 0.22, yaw + Math.PI, null, 0xff4766); }
        }
      }
      // Strings of light across the lane behind the canal, and across the first streets
      for (const [from, to] of [[1500, 1655], [1752, 1775], [1830, 1945], [470, 520]]) for (let m = from; m <= to; m += 15) {
        const p = mark(m), { paint } = piece(Math.round(m / track.gap)), W = wall + 1, dip = o => p.y + 6.7 + (o / W) ** 2 * 1.7;
        for (let k = -8; k < 8; k++) { const a = k / 8 * W, b = (k + 1) / 8 * W; paint.quad(at(p, b, dip(b)), at(p, a, dip(a)), at(p, a, dip(a) + 0.07), at(p, b, dip(b) + 0.07), 0x8078c0); }
        for (let k = -7; k <= 7; k++) { const o = k / 7.5 * W, q = at(p, o, dip(o) - 0.22); paint.board(q[0], q[1], q[2], 0.4, 0.46, p.h + Math.PI, null, FAN[(k + 8) % 4], 1.25); }
        for (const side of [1, -1]) { const q = at(p, side * W, 0); paint.box(q[0], 0, q[2], 0.2, p.y + 8.5, 0.2, 0x9a90dd, p.h); }
      }
    }

    // Down under the crossing streets. Inside: a ring of light every nine metres that colours the walls around
    // it, a stripe along each side and arrows the way the race goes. All of it is colour per corner.
    function underpass() {
      const W = wall + 0.35, HIGH = 5.2, RINGS = [0x38bdf8, 0xa78bfa, 0xfb7185], BASE = 0x54479f, ROOF = 0x382e74, EVERY = 3;
      const first = S.findIndex(roofed), last = N - 1 - [...S].reverse().findIndex(roofed);
      const mix = (c, d, k) => [16, 8, 0].reduce((sum, b) => sum + (Math.round((c >> b & 255) * (1 - k) + (d >> b & 255) * k) << b), 0);
      const inside = i => i >= first && i + 2 <= last;
      for (let i = first % 2; i < N; i += 2) {
        const p = S[i], q = S[track.wrap(i + 2)], { paint, light } = piece(i);
        if (p.y > -0.03 && q.y > -0.03) { if (p.y > 0.5) skirt(p, q, paint); continue; }
        if (inside(i)) { hall(p, q, (i - first) / 2, paint, light); continue; }
        for (const side of [1, -1]) {
          const a = side > 0 ? p : q, b = side > 0 ? q : p, top = 0.95;
          paint.quad(at(a, side * W), at(b, side * W), at(b, side * W, top), at(a, side * W, top), 0x665ab4, [1, 0.72]);
          paint.quad(at(a, side * W, top), at(b, side * W, top), at(b, side * (W + 0.5), top), at(a, side * (W + 0.5), top), 0x9d8fe6);
          const deep = r => Math.min(top - 0.3, r.y + 3.2), s2 = side * (W - 0.06);     // the stripe goes on from inside
          paint.quad(at(a, s2, deep(a) - 0.22), at(b, s2, deep(b) - 0.22), at(b, s2, deep(b)), at(a, s2, deep(a)), RINGS[0]);
        }
      }
      function hall(p, q, n, paint, light) {
        const step = n % EVERY, k = Math.floor(n / EVERY), ring = c => RINGS[c % 3], here = ring(k), next = ring(k + 1);
        // How much of the ring's colour lies on the wall at this end and at the far end of the piece
        const tone = (c, r) => (r === p ? (step === 0 ? mix(c, here, 0.6) : step === 1 ? mix(c, here, 0.14) : mix(c, next, 0.14)) : step === 0 ? mix(c, here, 0.14) : step === 1 ? mix(c, next, 0.14) : mix(c, next, 0.6));
        for (const side of [1, -1]) {
          const a = side > 0 ? p : q, b = side > 0 ? q : p, w = (r, y, o) => at(r, side * (W - (o || 0)), r.y + y);
          paint.fade(w(b, 0), w(b, HIGH), w(a, HIGH), w(a, 0), tone(BASE, b), tone(BASE, a));
          for (const [y, h] of [[1.45, 0.24], [3.95, 0.1]]) paint.quad(w(a, y, 0.06), w(b, y, 0.06), w(b, y + h, 0.06), w(a, y + h, 0.06), mix(here, 0xffffff, 0.15));
          if (step !== 1) continue;
          const on = (f, y) => { const x = p.x + (q.x - p.x) * f, z = p.z + (q.z - p.z) * f, o = side * (W - 0.07); return [x + (p.tz + (q.tz - p.tz) * f) * o, p.y + (q.y - p.y) * f + y, z - (p.tx + (q.tx - p.tx) * f) * o]; };
          for (const f of [0, 0.5]) for (const [y0, y1, x0, x1] of [[2.05, 2.8, 0, 0.35], [2.8, 3.55, 0.35, 0]]) {
            const c = [on(f + x0, y0), on(f + x0 + 0.24, y0), on(f + x1 + 0.24, y1), on(f + x1, y1)];
            if (side > 0) paint.quad(c[0], c[1], c[2], c[3], 0xfff0c9); else paint.quad(c[1], c[0], c[3], c[2], 0xfff0c9);
          }
        }
        paint.fade(at(p, -W, p.y + HIGH), at(p, W, p.y + HIGH), at(q, W, q.y + HIGH), at(q, -W, q.y + HIGH), tone(ROOF, p), tone(ROOF, q));
        if (step === 1) for (const o of [3.6, -3.6]) paint.quad(at(p, o - 0.35, p.y + HIGH - 0.08), at(p, o + 0.35, p.y + HIGH - 0.08), at(q, o + 0.35, q.y + HIGH - 0.08), at(q, o - 0.35, q.y + HIGH - 0.08), 0xfff3d6);
        if (step) return;
        // The ring: a bright edge towards the driver and a paler inner side
        const D = 0.42, L = 0.5, far = (o, y) => { const b = at(p, o, p.y + y); return [b[0] + p.tx * L, b[1] + p.slope * L, b[2] + p.tz * L]; }, near = (o, y) => at(p, o, p.y + y), pale = mix(here, 0xffffff, 0.55), Y = HIGH - D;
        for (const s of [1, -1]) {
          const o = s * W, i = s * (W - D);
          if (s > 0) paint.quad(near(o, 0), near(i, 0), near(i, Y), near(o, Y), here, 1.1); else paint.quad(near(i, 0), near(o, 0), near(o, Y), near(i, Y), here, 1.1);
          if (s > 0) paint.quad(near(i, 0), far(i, 0), far(i, Y), near(i, Y), pale); else paint.quad(far(i, 0), near(i, 0), near(i, Y), far(i, Y), pale);
        }
        paint.quad(near(W, Y), near(-W, Y), near(-W, HIGH), near(W, HIGH), here, 1.1);
        paint.quad(near(-W, Y), near(W, Y), far(W, Y), far(-W, Y), pale);
        if (k % 2 === 0) pool(light, p, 0, 11, 6, here, 0.4);
      }
      // The two gates; the logo hangs over the one people drive in through
      for (const [p, turn] of [[S[first], Math.PI], [S[last], 0]]) {
        const { paint, light } = piece(turn ? first : last), y = p.y + HIGH, yaw = p.h + turn, d = turn ? -0.6 : 0.6;
        const hang = (o, w, h, art, out) => { const b = at(p, o, 1.62); paint.board(b[0] + p.tx * d * out, b[1], b[2] + p.tz * d * out, w, h, yaw, art); };
        paint.box(p.x, y - 0.1, p.z, W * 2 + 3, 3.5 - y, 0.9, 0x5a4eac, yaw);
        if (turn) { hang(0, 13.4, 3.09, UV.name, 1); for (const o of [10.4, -10.4]) hang(o, 6.6, 1.65, UV.under, 1); } else hang(0, 13, 3.25, UV.under, 1);
        for (const [h, o] of [[y + 0.02, 0.15], [3.3, 0.15]]) for (let k = 0; k < 8; k++) { const b = at(p, (k - 3.5) * W / 4, h + o); paint.board(b[0] + p.tx * d, b[1], b[2] + p.tz * d, W / 4, 0.28, yaw, null, FAN[k % 4], 1.1); }
        light.halo(p.x + p.tx * d * 2, 1.6, p.z + p.tz * d * 2, 18, 5.5, yaw, 0xa78bfa, 0.3, 40);
      }
      // What carries the raised road: a wall with lit arches, seen from the streets around it
      function skirt(p, q, paint) {
        const W2 = wall + 0.5, n = Math.floor(p.s / track.gap / 2);
        for (const side of [1, -1]) {
          const a = side > 0 ? q : p, b = side > 0 ? p : q;
          paint.quad(at(a, side * W2, LOW), at(b, side * W2, LOW), at(b, side * W2, b.y + 0.35), at(a, side * W2, a.y + 0.35), n % 4 ? 0x5a4f9f : 0x7466c4, [0.75, 1]);
          paint.quad(at(a, side * (W2 + 0.05), a.y + 0.1), at(b, side * (W2 + 0.05), b.y + 0.1), at(b, side * (W2 + 0.05), b.y + 0.32), at(a, side * (W2 + 0.05), a.y + 0.32), FAN[Math.floor(n / 6) % 4]);
          paint.quad(at(a, side * (wall - 0.1), a.y + 0.02), at(b, side * (wall - 0.1), b.y + 0.02), at(b, side * W2, b.y + 0.35), at(a, side * W2, a.y + 0.35), 0x7466c4);
        }
      }
    }

    // Pavement along the barrier, dark blocks behind it, and the canal
    function ground() {
      for (let i = 0; i < N; i += 4) {
        const p = S[i], q = S[track.wrap(i + 4)], { paint } = piece(i);
        if (roofed(p) || p.y > 0.6) continue;
        for (const side of [1, -1]) {
          const inner = p.bend * side > 1 / 60, w = inner ? 4 : 5.6, a = side > 0 ? p : q, b = side > 0 ? q : p, o = r => side * (r.y < -0.03 ? wall + 0.35 : wall - 0.15), y = -0.05, near = r => (r.y < -0.03 ? y : r.y + r.bank * side * 8.6 - 0.05);
          if (inBasin(p) || inBasin(q)) continue;
          paint.quad(at(a, o(a), near(a)), at(b, o(b), near(b)), at(b, side * (wall + w), y), at(a, side * (wall + w), y), i % 8 ? 0x6156a6 : 0x695eb0, [1, 0.72]);
        }
      }
      const base = sheet(), open = S.filter((p, i) => i % 3 === 0 && p.y < -0.03 && !roofed(p));
      // Big tiles, and smaller ones around the open part of the underpass
      const tile = (x, z, w) => {
        const h = w / 2, near = open.some(p => Math.hypot(p.x - x - h, p.z - z - h) < wall + (w > 6 ? w * 0.8 : 1.4)), n = w > 30 ? 2 : 5;
        if (!near) base.quad([x, LOW, z + w], [x + w, LOW, z + w], [x + w, LOW, z], [x, LOW, z], (x / w + z / w) & 1 ? 0x3a3277 : 0x3e367d);
        else if (w > 6) for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) tile(x + a * w / n, z + b * w / n, w / n);
      };
      for (let x = -600; x < 180; x += 60) for (let z = -360; z < 600; z += 60) tile(x, z, 60);
      // The canal, with the lights of the city in it
      const c = piece(Math.round(1706 / track.gap)).paint;
      c.quad([-560, -0.7, -98], [-70, -0.7, -98], [-70, -0.7, -116], [-560, -0.7, -116], 0x2a4f9e, [1.15, 0.8]);
      for (let k = 0; k < 60; k++) { const x = -90 - rand() * 280, z = -115 + rand() * 15, l = 1.5 + rand() * 5; c.quad([x, -0.67, z + 0.12], [x + l, -0.67, z + 0.12], [x + l, -0.67, z - 0.12], [x, -0.67, z - 0.12], pick([0xffd48a, 0xfb9fb0, 0x8fd8ff, 0xc4b5fd]), 0.85); }
      for (const z of [-97.7, -116.3]) c.box(-315, LOW, z, 490, 1.5, 0.6, 0x8577cf);
      shown.push(base.build(THREE, M.paint, scene));
    }
    function inBasin(p) { return p.x < -70 && p.z < -94 && p.z > -120; }

    function landmarks() {
      // Where the boulevard ends, the logo as tall as a house
      const end = piece(Math.round(400 / track.gap)), x = 26, z = 392;
      end.paint.box(x, LOW, z + 5, 62, 9 - LOW, 9, 0x4a4391);
      for (const o of [-22, 0, 22]) end.paint.box(x + o, 9, z + 2, 1, 5, 1, 0x8d86d6);
      end.paint.box(x, 12.6, z + 1.2, 61.5, 23.8, 1.6, 0x8577cf);
      end.paint.board(x, 24.5, z, 59.5, 22.3, Math.PI, UV.logo);
      for (let k = 0; k < 24; k++) for (const y of [12.9, 36.1]) end.paint.board(x - 29.9 + k * 2.6, y, z - 0.05, 0.9, 0.5, Math.PI, null, FAN[k % 4], 1.3);
      end.light.halo(x, 24, z - 1, 74, 36, Math.PI, 0x7c6cf0, 0.5, 90);
      const U = UV.shops; end.paint.quad([x + 31, 0, z + 0.4], [x - 31, 0, z + 0.4], [x - 31, 5, z + 0.4], [x + 31, 5, z + 0.4], 0xffffff, 1, U);
      for (const [m, side, y, w, name] of BOARDS) {
        const p = mark(m), { paint, light } = piece(Math.round(m / track.gap)), q = at(p, side * (wall + behind(w)), 0), h = w * ART[name][3] / ART[name][2], yaw = p.h + Math.PI + side * 0.42;
        for (const o of [-0.35, 0.35]) paint.box(q[0] + Math.cos(yaw) * w * o, 0, q[2] - Math.sin(yaw) * w * o, 0.7, y - h / 2, 0.7, 0x8d86d6, yaw);
        paint.box(q[0] - Math.sin(yaw) * 0.6, y - h / 2 - 0.4, q[2] - Math.cos(yaw) * 0.6, w + 0.8, h + 0.8, 0.9, 0x8577cf, yaw);
        paint.board(q[0], y, q[2], w, h, yaw, UV[name]);
        light.halo(q[0] + Math.sin(yaw), y, q[2] + Math.cos(yaw), w * 1.2, h * 1.5, yaw, 0xa78bfa, 0.35, 55);
      }
      // The metro's bridge
      const R = metro.samples, up = [0, METRO_Y, 0];
      for (let i = 0; i < metro.count; i += 6) {
        const p = R[i], q = R[metro.wrap(i + 6)], near = nearest(p.x, p.z), { paint } = piece(near.i), a = (r, o, y) => at(r, o, up[1] + y);
        paint.quad(a(p, -2.4, 0), a(q, -2.4, 0), a(q, 2.4, 0), a(p, 2.4, 0), 0x6e61b8);
        paint.quad(a(p, 2.4, -1.1), a(p, -2.4, -1.1), a(q, -2.4, -1.1), a(q, 2.4, -1.1), 0x4a3f8e);
        for (const side of [1, -1]) {
          const b = side > 0 ? q : p, c = side > 0 ? p : q;
          paint.quad(a(b, side * 2.4, -1.1), a(c, side * 2.4, -1.1), a(c, side * 2.4, 0.5), a(b, side * 2.4, 0.5), 0x8273d0, [0.75, 1]);
          paint.quad(a(b, side * 2.46, 0.05), a(c, side * 2.46, 0.05), a(c, side * 2.46, 0.3), a(b, side * 2.46, 0.3), side > 0 ? 0x38bdf8 : 0xfb7185);
        }
        if (i % 12 === 0 && near.d > wall + 1.6 && !(p.z < -96 && p.z > -118 && p.x < -70)) { paint.box(p.x, LOW, p.z, 1.5, METRO_Y - 1.1 - LOW, 1.5, 0x6e61b8, p.h); paint.box(p.x, METRO_Y - 1.9, p.z, 4, 0.8, 1.7, 0x7a6dc6, p.h); }
      }
    }
    /** Grandstands, cinemas, diners and the tower: near and far shape in one mesh, of which eachView draws one. */
    function shows() {
      for (const o of SHOWS) {
        const [, , name] = o, { x, z, yaw } = showAt(track, o), m = sheet(), s = Math.sin(yaw), k = Math.cos(yaw), on = (f, y, l) => [x + s * f + k * l, y, z + k * f - s * l], { light } = piece(showAt(track, o).p === S[0] ? 0 : Math.round(o[0] / track.gap));
        const sign = (f, y, w, h, art, turn = 0) => { const q = on(f, y, 0); m.board(q[0], y, q[2], w, h, yaw + turn, UV[art]); };
        const extra = far => {
          if (name === 'cinema') for (const l of [1, -1]) { const q = on(-1, 9.4, l * 9.12); m.board(q[0], 9.4, q[2], 7.4, 3.7, yaw + l * Math.PI / 2, UV.cards); }
          if (name === 'cinema') sign(7.28, 5.35, 7, 1.55, o[0] === 180 ? 'awake' : o[0] === 1480 ? 'quiz' : 'round');
          if (name === 'diner') sign(2.45, 6.5, 11, 2.75, 'diner');
          if (name === 'stand') crowd(m, on, far);
        };
        m.mesh(model(name), x, 0, z, yaw); extra(false);
        const near = m.count() * 3;
        m.mesh(model(name + '-far'), x, 0, z, yaw); extra(true);
        const all = m.count() * 3, mesh = m.build(THREE, M.paint, scene);
        shown.push(mesh); levels.push({ mesh, near: [0, near], far: [near, all - near], on: [{ x, z }], reach: many ? 55 : 85 });
        const w = o[3] / 2 + 1, f = o[4] / 2, c = name === 'stand' ? 0xa78bfa : name === 'diner' ? 0xff8fa8 : 0xffd48a;
        light.glow(on(f + 5, 0.06, -w), on(f + 5, 0.06, w), on(f - 1, 0.06, w), on(f - 1, 0.06, -w), c, 0.55, 24);
        if (name === 'cinema') { const q = on(6, 24, 0); light.halo(q[0], 24, q[2], 14, 14, yaw, 0xfacc15, 0.4, 40); }
      }
      // The tower stands behind the big logo and is seen from the whole boulevard
      const end = piece(Math.round(400 / track.gap));
      end.paint.mesh(model('tower'), 26, LOW, 418, Math.PI, 1);
      end.light.halo(26, 78, 406, 46, 46, Math.PI, 0xa78bfa, 0.45, 60);
    }
    function crowd(m, on, far) {
      const glad = [0xfb7185, 0x38bdf8, 0xfacc15, 0xa78bfa, 0x6ee7b7, 0xf4ecff], skin = [0xffd9b8, 0xd9a07a, 0x8f5f45];
      for (let r = 0; r < 5; r++) for (let k = 0; k < 13; k++) {
        if ((k * 7 + r * 5) % (far ? 3 : 4) === 0) continue;
        const l = -6.6 + k * 1.1, f = 1.62 - r * 0.95, y = 1.72 + r * 0.62, h = 1.05 + ((k * 3 + r) % 4) * 0.09, c = glad[(k * 5 + r * 2) % 6];
        m.quad(on(f, y, l - 0.24), on(f, y, l + 0.24), on(f, y + h, l + 0.19), on(f, y + h, l - 0.19), c, [0.6, 0.9]);
        if (far) continue;
        m.quad(on(f, y + h, l - 0.17), on(f, y + h, l + 0.17), on(f, y + h + 0.38, l + 0.14), on(f, y + h + 0.38, l - 0.14), skin[(k + r) % 3], 0.9);
        if ((k + r) % 3 === 0) m.quad(on(f + 0.05, y + h + 0.45, l + 0.2), on(f + 0.05, y + h + 0.45, l + 0.75), on(f + 0.05, y + h + 0.85, l + 0.75), on(f + 0.05, y + h + 0.85, l + 0.2), glad[(k + r * 3) % 4], 1.15);
      }
    }
    function nearest(x, z) { let i = 0, d = Infinity; for (let k = 0; k < N; k += 3) { const l = Math.hypot(S[k].x - x, S[k].z - z); if (l < d) { d = l; i = k; } } return { i, d }; }

    // Everything far away moves with the camera: sky, stars, the moon, the far skyline and the searchlights
    function heaven() {
      const back = sheet(), town = sheet(), glow = sheet(), D = 470, ring = (a, y, r) => [Math.sin(a) * r, y, Math.cos(a) * r];
      const bands = [[-60, FOG], [6, FOG], [40, 0x4a3589], [95, 0x352c78], [190, 0x20256a], [330, 0x141b52], [400, 0x10174a]];
      for (let i = 0; i < 20; i++) for (let j = 0; j + 1 < bands.length; j++) {
        const a = i * Math.PI / 10, b = a + Math.PI / 10, [y0, c0] = bands[j], [y1, c1] = bands[j + 1], r = y => Math.sqrt(Math.max(1, D * D - Math.max(0, y) ** 2));
        back.fade(ring(a, y0, r(y0)), ring(b, y0, r(y0)), ring(b, y1, r(y1)), ring(a, y1, r(y1)), c0, c1);
      }
      back.quad([-250, 398, 250], [250, 398, 250], [250, 398, -250], [-250, 398, -250], 0x10174a);
      for (let i = 0; i < (many ? 70 : 150); i++) { const a = rand() * 6.28, y = 95 + rand() * 270, r = Math.sqrt(450 * 450 - y * y), p = ring(a, y, r), w = 1 + rand() * 1.5; back.board(p[0], p[1], p[2], w, w, a + Math.PI, null, pick([0xffffff, 0xcfe4ff, 0xffe9c9]), 0.55 + rand() * 0.45); }
      const to = -0.62, m = ring(to, 128, 420);
      back.moon(m[0], m[1], m[2], 38, to + Math.PI, 0xffe27a);
      glow.board(m[0] * 0.98, m[1], m[2] * 0.98, 210, 210, to + Math.PI, UV.glow, 0xffb35c, 0.3);
      for (const [layer, r, color, lamp, low, high] of [[0, 430, 0x4a3a8b, 0x7d63a8, 34, 92], [1, 405, 0x3f3480, 0xc09a9c, 16, 58]]) for (let a = layer * 0.05; a < 6.28;) {
        const w = 0.05 + rand() * 0.06, h = low + rand() * rand() * (high - low), b = Math.min(6.29, a + w), p = ring(a, -6, r), q = ring(b, -6, r), n = Math.round(w * r / 5), v = Math.round(h / 5), u = Math.floor(rand() * 16) / 16;
        town.quad(q, p, [p[0], h, p[2]], [q[0], h, q[2]], color, [1, 0.9], [u, u, u + n / 16, u + v / 16], lamp, rand());
        a = b - 0.004;
      }
      const sky = back.build(THREE, M.sky, scene), far = town.build(THREE, M.skyFront, scene), beams = glow;
      const from = glow.count() * 3;
      for (let k = 0; k < 4; k++) beams.quad([0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0x9fb4ff, 0xffb3d0, 0xb7a5ff, 0x9fe0ff][k], 0.3, UV.beam);
      const lights = beams.build(THREE, M.skyLight, scene), P = lights.geometry.attributes.position;
      P.setUsage(THREE.DynamicDrawUsage);
      const far3 = [sky, far, lights];
      far3.forEach((mesh, i) => { mesh.frustumCulled = false; mesh.renderOrder = [5, 5.1, 5.2][i]; });
      const ORDER = [0, 1, 2, 0, 2, 3];
      return {
        move(now) {
          for (let k = 0; k < 4; k++) {
            const a = [0.42, 1.9, 3.3, 4.9][k], x = Math.sin(a) * 420, z = Math.cos(a) * 420, lean = Math.sin(now * (0.23 + k * 0.05) + k * 2) * 0.55, rx = -Math.cos(a), rz = Math.sin(a), L = 330;
            for (let j = 0; j < 6; j++) {
              const c = ORDER[j], side = c === 0 || c === 3 ? -1 : 1, up = c > 1, l = up ? Math.sin(lean) * L + side * 26 : side * 3;
              P.setXYZ(from + k * 6 + j, x + rx * l, up ? Math.cos(lean) * L : 4, z + rz * l);
            }
          }
          P.needsUpdate = true;
        },
        follow(c) { for (const mesh of far3) mesh.matrix.makeTranslation(c.x, 0, c.z); },
      };
    }

    // Five cars in one mesh; its corners are moved along the bridge, so it bends in the curves
    function metroTrain() {
      const m = sheet(), CARS = 5, L = 13.5, H = 3.1, W = 1.35, corner = [];
      for (let k = 0; k < CARS; k++) {
        const f = -k * (L + 0.7), p = (l, y, d) => [l, y, f + d];
        m.quad(p(W, 0.3, -L), p(W, 0.3, 0), p(W, H, 0), p(W, H, -L), 0xffffff, 1.0, [UV.train[2], UV.train[1], UV.train[0], UV.train[3]]);
        m.quad(p(-W, 0.3, 0), p(-W, 0.3, -L), p(-W, H, -L), p(-W, H, 0), 0xffffff, 1, UV.train);
        m.quad(p(W, H, 0), p(-W, H, 0), p(-W, H, -L), p(W, H, -L), 0xb9b4ee);
        m.quad(p(-W, 0.3, 0), p(W, 0.3, 0), p(W, H, 0), p(-W, H, 0), k ? 0x8f88d0 : 0xfff2c0);
        m.quad(p(W, 0.3, -L), p(-W, 0.3, -L), p(-W, H, -L), p(W, H, -L), k === CARS - 1 ? 0xff5a72 : 0x8f88d0);
      }
      const mesh = m.build(THREE, M.paint, scene), P = mesh.geometry.attributes.position;
      P.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < P.count; i++) corner.push([P.getX(i), P.getY(i), P.getZ(i)]);
      mesh.geometry.boundingSphere.radius = 40;
      return {
        move(now) {
          const head = (now * 21 + 40) % metro.length, R = metro.samples;
          for (let i = 0; i < corner.length; i++) {
            const c = corner[i], s = head + c[2], k = Math.floor(s / metro.gap), t = s / metro.gap - k, a = R[metro.wrap(k)], b = R[metro.wrap(k + 1)];
            P.setXYZ(i, a.x + (b.x - a.x) * t + a.tz * c[0], METRO_Y + c[1], a.z + (b.z - a.z) * t - a.tx * c[0]);
          }
          const mid = R[metro.wrap(Math.round((head - 35) / metro.gap))];
          mesh.geometry.boundingSphere.center.set(mid.x, METRO_Y, mid.z);
          P.needsUpdate = true;
        },
      };
    }

    let clock = 0;
    return {
      update(dt) { clock += dt; M.time.value = clock % 600; sky.move(clock); train.move(clock); },
      eachView(v) {
        const c = v.camera.position;
        sky.follow(c);
        for (const mesh of shown) { const b = mesh.geometry.boundingSphere, d = Math.hypot(b.center.x - c.x, b.center.z - c.z) - b.radius; mesh.visible = d < reach; }
        for (const o of levels) o.mesh.geometry.setDrawRange(...(o.on.some(p => Math.hypot(p.x - c.x, p.z - c.z) < o.reach) ? o.near : o.far));
      },
    };
  }

  window.SH_RACE_SCENES.city = {
    sky: FOG, fog: FOG, fogFrom: 90, fogTo: FAR, light: [0xe4e2ff, 0xa98fdc, 2.9], build,
    fx: { spray: 'water', smoke: 0xc9c2f2, dust: 0x8f86c9 },
    road: {
      road: [0x3f4275, 0x383b6b], line: 0xe9e6ff, centre: 'dash', centreLine: 0xfacc15, kerb: [0xf8fafc, 0xfb5f7c], ground: [0x6156a6, 0x695eb0], verge: 0x564c98, groundWidth: 0,
      wall: [0xb9b0f5, 0xfb7185], barrier: 'concrete', wet: 0.8, arch: 'arch', sheen: 0xa78bfa, shine: 0.5, signs: 1.3,
    },
  };
  window.SH_RACE_CITY = { plan, METRO, METRO_Y, ROOFED, LIGHT, BOARDS, SHOWS, showAt, behind, sheet };
})();
