// Midnight Runner: the road itself (|x| up to kit.HALF + 0.6), its kerbs and lines. The gates over it are in street-gates.js.
//
// It fills half of the picture, so a pixel of it costs nothing: every colour is worked out per corner. Four roads, one per
// district, each ONE mesh (stones, boards, lines, kerbs) and one small mesh of lamp reflections.
//
// Small things on a road flicker far away and at speed. Each corner therefore knows two colours: its own, and the colour of the
// road around it. Up to `gone` metres ahead the first turns into the second, so a stone or a line melts into the road.
// What repeats does it over more metres than one frame of the race is long (0.63 m at top speed), or it would seem to stand still.
(function () {
  'use strict';

  // The road repeats after LOOP metres, its small things after NEAR (further ahead they have melted away). The lamplight comes
  // back every 24 m: both must be a multiple of that, or stones and road do not agree on where it falls.
  const FRONT = 14, LOOP = 144, NEAR = 72;
  // How each district's road is painted. In good light: the hour of the night does the rest (kit.setTime).
  //   road: the road · lane: what is mixed into every second lane · edge: the thin light along the kerb · wet: how much sky it mirrors
  //   lamps: colours of the reflections · kerb, top: the kerb stones · line: lane lines, on/of: metres painted of so many
  const LOOK = {
    market: { road: '#746875', lane: '#8a7a80', line: '#f3e6d2', on: 3, of: 6, kerb: '#7d7480', top: '#c9bcae', edge: '#ffc977', wet: 0.42, pool: '#ffb469', lamps: ['#ffb45e', '#ff9d52', '#ffc46e', '#fb7185', '#ffb45e', '#a78bfa'] },
    harbour: { road: '#64788a', lane: '#71889a', line: '#eaf6ff', on: 5, of: 12, kerb: '#5c7286', top: '#b4cbd8', edge: '#5fd4ff', wet: 0.6, pool: '#ffd9a0', lamps: ['#ffd9a0', '#7fd8ff', '#ffd9a0', '#58f0d0'] },
    skyway: { road: '#4b4f78', lane: '#575b87', line: '#ffffff', on: 6, of: 12, kerb: '#5f6196', top: '#c9c8ea', edge: '#c08cff', wet: 0.4, pool: '#c9b2ff', lamps: ['#a78bfa', '#fb8fb0', '#a78bfa', '#6fc9ff'] },
    sunrise: { road: '#b9b4ae', lane: '#c8c3ba', line: '#7b4f72', on: 5, of: 12, kerb: '#b3a096', top: '#f3ebe0', edge: '#ffdf8e', wet: 0.16, pool: '#ffd2a0', lamps: ['#ffcf8a'] },
  };

  const VERT = `
    attribute vec3 tint, away; attribute vec2 wrap; attribute vec3 kind; uniform vec2 uSpan; uniform vec3 uMid;
    varying mediump vec3 vC;
    void main(){
      float z = loopZ(wrap.x, wrap.y, 14.0), at = uAt - z;
      if (at < uSpan.x || at >= uSpan.y || z < -152.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vC = vec3(0.0); return; }
      z += position.z - wrap.x;
      vec3 c = mix(tint, away, smoothstep(kind.y * 0.4, kind.y, -z));
      // Seen flat, far ahead, a road mirrors the sky; right below the camera it does not.
      float d = 10.6 - z, f = 1.0 - 7.1 / sqrt(d * d + 50.4), h = haze(z) * (1.0 - 0.45 * kind.x);
      vC = (c * mix(uAmb, vec3(uLamp), kind.x) + mix(uFog, uMid, 0.35) * (kind.z * f * f)) * (1.0 - h) + uFog * h;
      gl_Position = projectionMatrix * viewMatrix * vec4(bend(vec3(position.xy, z)), 1.0);
    }`;
  const FRAG = 'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }';

  // A reflection does not lie on the road like paint: it is where the eye's line, mirrored in the road, meets the lamp. So it glides
  // along slower than the road, and stands upright in the picture. lamp: x, height, z. position: across (m), along (share of the way), wobble.
  const SHINE = `
    attribute vec3 tint, lamp; uniform vec2 uSpan; varying mediump vec3 vC;
    void main(){
      float z = loopZ(lamp.z, 132.0, 14.0), at = uAt - z, k = cameraPosition.y / (cameraPosition.y + lamp.y);
      vec2 eye = cameraPosition.xz, p = eye + (vec2(lamp.x, z) - eye) * k * (1.0 + position.y);
      if (at < uSpan.x || at >= uSpan.y || p.y > 9.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vC = vec3(0.0); return; }
      p.x += position.x * (0.85 + 0.15 * sin(position.z * 9.0 + uTime * 3.0)) + 0.018 * sin(position.z * 17.0 + uTime * 2.3);
      vC = tint * uLamp * (1.0 - haze(p.y)) * (1.0 - smoothstep(5.0, 5.5, abs(p.x))) * (1.0 - smoothstep(-12.0, 3.0, p.y));
      gl_Position = projectionMatrix * viewMatrix * vec4(bend(vec3(p.x, 0.04, p.y)), 1.0);
    }`;

  /** Collects flat pieces of one road. Colours are [r, g, b]; four corners go near left, near right, far left, far right. */
  function road(THREE, kit) {
    const P = [], C = [], A = [], W = [], K = [], I = [];
    let row = 0, loop = LOOP;
    const r = {
      row(z, l) { row = z; loop = l || LOOP; },
      /** c, away: one colour or a function of x, z. o: glow, gone, wet (numbers, glow also a function) */
      corner(x, y, z, c, away, o) {
        const v = typeof c === 'function' ? c(x, z) : c, w = typeof away === 'function' ? away(x, z) : away || v;
        P.push(x, y, z); C.push(v[0], v[1], v[2]); A.push(w[0], w[1], w[2]); W.push(row, loop);
        K.push(typeof o.glow === 'function' ? o.glow(x, z) : o.glow || 0, o.gone || 1e4, o.wet || 0);
      },
      four(p, y, c, away, o) {
        const n = P.length / 3;
        for (let i = 0; i < 4; i++) r.corner(p[i][0], p[i].length > 2 ? p[i][1] : y, p[i][p[i].length - 1], Array.isArray(c[0]) ? c[i] : c, away, o);
        I.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
      },
      flat(x0, x1, z0, z1, y, c, away, o) { r.four([[x0, z0], [x1, z0], [x0, z1], [x1, z1]], y, c, away, o); },
      /** A round (or uneven) spot. size(i): the radius at corner i */
      spot(x, z, n, rx, rz, y, c, away, o, size) {
        const first = P.length / 3;
        r.corner(x, y, z, c, away, o);
        for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, k = size ? size(i) : 1; r.corner(x + Math.cos(a) * rx * k, y, z - Math.sin(a) * rz * k, o.rim || c, away, o); }
        for (let i = 0; i < n; i++) I.push(first, first + 1 + i, first + 1 + (i + 1) % n);
      },
      ring(x, z, n, r0, r1, y, c, away, o, from = 0, to = 1) {
        for (let i = 0; i < n; i++) {
          const a = (from + (to - from) * i / n) * Math.PI * 2, b = (from + (to - from) * (i + 1) / n) * Math.PI * 2, p = (t, q) => [x + Math.cos(t) * q, z - Math.sin(t) * q];
          r.four([p(a, r0), p(a, r1), p(b, r0), p(b, r1)], y, c, away, o);
        }
      },
      mesh(material) {
        const g = kit.own(new THREE.BufferGeometry()), F = THREE.Float32BufferAttribute;
        g.setAttribute('position', new F(P, 3)); g.setAttribute('tint', new F(C, 3)); g.setAttribute('away', new F(A, 3)); g.setAttribute('wrap', new F(W, 2)); g.setAttribute('kind', new F(K, 3));
        g.setIndex(I);
        return new THREE.Mesh(g, material);
      },
    };
    return r;
  }

  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

  function build(THREE, kit, id) {
    const look = LOOK[id], { HALF, laneW } = kit, r = road(THREE, kit), rand = kit.rand(id.length * 31 + 5), c = {};
    const rgb = hex => { const q = kit.srgb(hex); return [q.r, q.g, q.b]; };
    for (const k of ['road', 'lane', 'line', 'kerb', 'top', 'edge', 'pool']) c[k] = rgb(look[k]);
    const lit = id === 'sunrise' ? 0.35 : id === 'market' ? 1 : 0.6;
    // Lamplight from the pavements: every 12 m, left and right in turn. 0 to 1.
    const pool = (x, z) => {
      const side = (a, off) => { const dz = ((z - off) % 24 + 36) % 24 - 12, dx = x - a; return Math.exp(-(dx * dx) / 11 - dz * dz / 15); };
      return Math.min(1, side(HALF, 0) + side(-HALF, 12)) * lit;
    };
    // The road's own colour at a place: soft lane tones, darker where wheels have gone, warm near the lamps.
    const tone = (x, z) => {
      const l = Math.round(x / laneW), t = mix(c.road, c.lane, l & 1 ? 0 : 1);
      return mix(mul(t, 0.97 + 0.05 * Math.sin(z * Math.PI / 36 + x)), c.pool, 0.42 * pool(x, z));
    };
    const glow = (x, z) => 0.62 * pool(x, z), ground = { wet: look.wet, glow };
    const like = (k, o) => (x, z) => mix(mul(tone(x, z), k), o || c.road, o ? 0.5 : 0);

    // --- What lies on it, from the top down: whatever is on top is drawn first, so that nothing is painted twice
    // Lines between the lanes, and one along each kerb
    const LINE_Y = 0.03, line = { gone: 105, glow: id === 'sunrise' ? 0 : 0.42 };
    for (let z = 0; z > -LOOP; z -= look.of) {
      r.row(z);
      for (const x of [-1.5, -0.5, 0.5, 1.5]) r.flat(x * laneW - 0.065, x * laneW + 0.065, z - 0.5, z - 0.5 - look.on, LINE_Y, c.line, tone, line);
    }
    for (let z = 0; z > -LOOP; z -= 6) {
      r.row(z);
      for (const k of [-1, 1]) {
        const e = k * HALF, at = (a, b) => (k > 0 ? [a, b] : [b, a]);
        // the thin light at the foot of the kerb: where the outer lanes end
        r.four([[...[e - k * 0.13], 0.035, z], [e, 0.035, z], [e - k * 0.13, 0.035, z - 6], [e, 0.035, z - 6]].map((p, i, all) => (k > 0 ? p : all[i ^ 1])), 0, c.edge, null, { glow: 0.85 });
        const soft = mix(c.edge, c.road, 0.55), [a, b] = at(e - k * 0.75, e - k * 0.13);
        const inner = k > 0 ? [tone, soft, tone, soft] : [soft, tone, soft, tone];
        r.four([[a, z], [b, z], [a, z - 6], [b, z - 6]], 0.02, inner.map((q, i) => (typeof q === 'function' ? q(k > 0 ? a : b, i < 2 ? z : z - 6) : q)), null, { glow: 0.45, wet: look.wet });
      }
    }
    // Kerb stones: each a tone of its own, light on top, the joints dark
    const STONE = id === 'skyway' ? 6 : 3, H = 0.26, joint = mul(c.kerb, 0.5);
    for (let z = 0; z > -LOOP; z -= STONE) {
      r.row(z);
      for (const k of [-1, 1]) {
        const x0 = k * HALF, x1 = k * (HALF + 0.12), x2 = k * (HALF + 0.62), n = 0.9 + rand() * 0.14, z1 = z - STONE + 0.09, end = z - STONE, w = 0.35 * pool(x0, z - STONE / 2);
        const top = mix(mul(c.top, n), c.pool, w * 0.5), face = mix(mul(c.kerb, n), c.edge, 0.4), q = (a, b, h0, h1, col, za, zb, o) => r.four(k > 0 ? [[a, h0, za], [b, h1, za], [a, h0, zb], [b, h1, zb]] : [[b, h1, za], [a, h0, za], [b, h1, zb], [a, h0, zb]], 0, col, col === joint ? mul(c.top, 0.85) : null, o);
        const g = { glow: w, wet: look.wet * 0.5 };
        q(x0, x1, 0, H, face, z, end, g);
        q(x1, x2, H, H, top, z, z1, g);
        q(x1, x2, H, H, joint, z1, end, { gone: 45 });
      }
    }
    SURFACE[id]({ r, c, rand, tone, mix, mul, rgb, like, pool, glow, ground, look, HALF, laneW });
    // The road under it all
    const cols = [];
    for (let l = -2; l <= 2; l++) cols.push([l * laneW - laneW / 2, l * laneW + laneW / 2, l]);
    const under = UNDER[id];
    for (let z = 0; z > -LOOP; z -= 6) {
      r.row(z);
      for (const [a, b, l] of cols) {
        const m = l * laneW, t = (x, y) => { const v = tone(m + (x - m) * 0.98, y); return v; };
        r.flat(a, b, z, z - 6, 0, under ? (x, y) => mul(t(x, y), under) : t, t, { ...ground, gone: 42 });
      }
    }
    const span = kit.districts.find(d => d.id === id), uniforms = { uSpan: { value: new THREE.Vector2(span.from, span.to) } };
    const body = r.mesh(kit.mat(VERT, FRAG, { uniforms }));
    body.renderOrder = 3;

    // Lamps mirrored in the road
    const P = [], T = [], L = [], I = [], dim = id === 'sunrise' ? 0.2 : 0.62, lamps = look.lamps.map(rgb);
    let i = 0;
    for (let z = 0; z > -kit.LOOP; z -= id === 'market' ? 5.5 : 11) for (const k of [-1, 1]) {
      const strong = (i % 3 ? 0.55 : 1) * dim, col = lamps[i % lamps.length], x = k * (7.4 + rand() * 2.6), h = 3.6 + rand() * 4, wide = 0.26 + rand() * 0.26, STEPS = 6, seed = rand() * 9;
      for (let j = 0; j <= STEPS; j++) {
        const t = j / STEPS, up = Math.sin(t * Math.PI) ** 1.3, w = wide * (0.8 + 0.3 * ((j * 7) % 3) / 2);
        for (const e of [-1, 0, 1]) { P.push(e * w, -0.17 + t * 0.34, seed + j * 0.37); const v = e ? 0 : up * strong; T.push(col[0] * v, col[1] * v, col[2] * v); L.push(x, h, z); }
        if (j < STEPS) for (const e of [0, 1]) { const n = P.length / 3 - 3 + e; I.push(n, n + 1, n + 3, n + 3, n + 1, n + 4); }
      }
      i++;
    }
    const g = kit.own(new THREE.BufferGeometry()), F = THREE.Float32BufferAttribute;
    g.setAttribute('position', new F(P, 3)); g.setAttribute('tint', new F(T, 3)); g.setAttribute('lamp', new F(L, 3)); g.setIndex(I);
    const shine = new THREE.Mesh(g, kit.mat(SHINE, FRAG, { uniforms, opts: { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending } }));
    shine.renderOrder = 5;
    for (const m of [body, shine]) { m.frustumCulled = false; m.visible = false; kit.scene.add(m); }
    return { from: span.from, to: span.to, body, shine };
  }

  // How dark the gaps between stones and boards are, close by. Without a number the road is one smooth sheet.
  const UNDER = { market: 0.62, harbour: 0.55, sunrise: 0.74 };

  // --- What each road is made of. Heights: stones 0.01, patches 0.015, paint 0.02 to 0.03.
  function zebra(k, z, long) {
    k.r.row(z);
    for (let i = 0; i < 10; i++) { const x = -k.HALF + 0.32 + i * 1.1; k.r.flat(x, x + 0.56, z - 1, z - 1 - long, 0.024, k.c.line, (a, b) => k.mix(k.tone(a, b), k.c.line, 0.25), { gone: 90, glow: 0.25 }); }
  }
  function arrow(k, z, lane, col, o) {
    const x = lane * k.laneW, y = 0.026;
    k.r.row(z);
    k.r.flat(x - 0.11, x + 0.11, z - 1, z - 3.6, y, col, k.tone, o);
    k.r.four([[x - 0.52, z - 3.3], [x, z - 3.6], [x, z - 5.4], [x, z - 5.4]], y, col, k.tone, o);
    k.r.four([[x, z - 3.6], [x + 0.52, z - 3.3], [x, z - 5.4], [x, z - 5.4]], y, col, k.tone, o);
  }
  function manhole(k, z, x) {
    const dark = k.mul(k.c.road, 0.5), o = { gone: 60, wet: 0.5 };
    k.r.row(z, NEAR);
    for (let i = -1; i <= 1; i++) k.r.flat(x - 0.33, x + 0.33, z - 2 + i * 0.26 + 0.05, z - 2 + i * 0.26 - 0.05, 0.022, k.mul(k.c.top, 0.72), k.tone, o);
    k.r.ring(x, z - 2, 14, 0.5, 0.6, 0.021, k.mul(k.c.top, 0.66), k.tone, o);
    k.r.spot(x, z - 2, 14, 0.52, 0.52, 0.018, dark, k.tone, o);
  }
  /** Water left on the road: dark by itself, and full of sky. */
  function puddle(k, z, x, w, l, loop) {
    const sizes = Array.from({ length: 14 }, () => 0.78 + k.rand() * 0.3);
    k.r.row(z, loop);
    k.r.spot(x, z - 3, 14, w, l, 0.017, k.mul(k.c.road, 0.5), k.tone, { gone: 90, wet: 1.0, rim: k.mul(k.c.road, 0.86) }, i => sizes[i]);
  }

  const SURFACE = {
    // Old setts, two tram tracks, water in the hollows
    market(k) {
      const { r, rand, c, tone, mul, mix, glow } = k, steel = k.rgb('#cdd3e6'), groove = mul(c.road, 0.4);
      zebra(k, -60, 3.4);
      for (let z = 0; z > -LOOP; z -= 6) {
        r.row(z);
        for (const l of [-1, 1]) for (const g of [-0.62, 0.62]) {
          const x = l * k.laneW + g;
          r.flat(x - 0.045, x + 0.045, z, z - 6, 0.022, steel, mix(steel, c.road, 0.45), { gone: 110, wet: 0.9, glow: (a, b) => 0.15 + glow(a, b) * 0.6 });
          r.flat(x - 0.12, x + 0.12, z, z - 6, 0.016, groove, tone, { gone: 55, wet: 0.2 });
        }
      }
      for (const [z, x] of [[-12, 0.1], [-42, -4.3], [-30, 4.2]]) manhole(k, z, x);
      for (const [z, x, w, l] of [[-6, 3.9, 1.1, 2.0], [-30, -0.3, 0.8, 1.7], [-48, -3.9, 1.15, 2.3], [-84, 1.6, 0.9, 1.9], [-102, 4.1, 1.1, 2.4], [-114, -2.4, 0.9, 1.8]]) puddle(k, z, x, w, l);
      const COLS = 20, w = k.HALF * 2 / COLS, LONG = 1.2;
      for (let g = 0; g > -NEAR; g -= 6) {
        r.row(g, NEAR);
        for (let i = 0; i < 5; i++) for (let j = 0; j < COLS; j++) {
          const x = -k.HALF + j * w, z = g - i * LONG - (j & 1) * LONG / 2, n = 0.86 + rand() * 0.26, warm = rand() < 0.16 ? 0.35 : 0;
          const t = mix(mul(tone(x + w / 2, z - LONG / 2), n), c.top, warm * 0.4), lo = mul(t, 0.9), hi = mul(t, 1.1);
          r.flat(x + 0.03, x + w - 0.03, z - 0.05, z - LONG + 0.05, 0.01, [lo, mul(t, 0.94), hi, mul(t, 1.04)], tone, { gone: 46, wet: k.look.wet * (0.6 + rand() * 1.1), glow });
        }
      }
    },
    // A quay deck: long boards, and a steel joint where one part of the bridge meets the next
    harbour(k) {
      const { r, rand, c, tone, mul, mix, glow } = k, steel = k.rgb('#9fb4c4'), bolt = k.rgb('#dcecf6'), brown = k.rgb('#93806f');
      for (let z = 0; z > -LOOP; z -= 12) {
        r.row(z);
        for (let i = 0; i < 10; i++) r.spot(-k.HALF + 0.55 + i * 1.1, z - 0.6, 6, 0.09, 0.09, 0.022, bolt, tone, { gone: 40, wet: 0.4 });
        r.flat(-k.HALF, k.HALF, z - 0.98, z - 1.1, 0.02, mul(steel, 0.42), tone, { gone: 58 });
        r.flat(-k.HALF, k.HALF, z - 0.2, z - 0.98, 0.018, steel, (x, y) => mix(tone(x, y), steel, 0.25), { gone: 85, wet: 0.9, glow });
      }
      for (const [z, l] of [[-24, 0], [-84, 0]]) arrow(k, z, l, c.line, { gone: 100, glow: 0.2 });
      for (const [z, x, w, l] of [[-12, -3.8, 1.2, 2.3], [-36, 2.4, 1.0, 2.2], [-60, -0.9, 0.9, 1.8], [-96, 4.0, 1.1, 2.5], [-108, -2.6, 1.0, 2.1]]) puddle(k, z, x, w, l);
      const COLS = 20, w = k.HALF * 2 / COLS;
      for (let g = 0; g > -NEAR; g -= 12) {
        r.row(g, NEAR);
        for (let j = 0; j < COLS; j++) for (let i = 0, z = g - 1.1; i < 3; i++) {
          // Each board has its own length; the last one ends at the joint
          const z1 = i === 2 ? g - 12.2 : g - 1.1 - (i + 1) * 3.7 + (rand() - 0.5) * 2.6, x = -k.HALF + j * w, n = 0.84 + rand() * 0.28, t = mix(mul(tone(x + w / 2, z - 2), n), brown, rand() < 0.3 ? 0.35 : 0.1);
          r.flat(x + 0.025, x + w - 0.025, z, z1 + 0.07, 0.01, [mul(t, 0.92), mul(t, 1.05), mul(t, 0.96), mul(t, 1.08)], tone, { gone: 50, wet: k.look.wet * (0.5 + rand()), glow });
          z = z1;
        }
      }
    },
    // A smooth motorway in the air: studs of light along the lanes, big arrows, a joint now and then
    skyway(k) {
      const { r, rand, c, tone, mul, mix, glow } = k, stud = k.rgb('#cfe6ff'), rose = k.rgb('#ff9cc0');
      for (let z = 0; z > -LOOP; z -= 6) {
        r.row(z);
        for (const s of [-1, 1]) {
          const x = s * (k.HALF - 0.42);
          r.flat(x - 0.09, x + 0.09, z - 2.6, z - 3.4, 0.045, z % 12 ? rose : stud, null, { glow: 1 });
          r.flat(x - 0.24, x + 0.24, z - 2.2, z - 3.8, 0.028, mix(tone(x, z), z % 12 ? rose : stud, 0.42), tone, { gone: 70, glow: 0.5 });
        }
        if (z % 12 === 0) for (const x of [-1.5, -0.5, 0.5, 1.5]) r.flat(x * k.laneW - 0.07, x * k.laneW + 0.07, z - 9, z - 9.6, 0.045, stud, null, { glow: 1 });
      }
      for (const [z, l] of [[0, 0], [-66, -1], [-66, 1]]) arrow(k, z, l, c.line, { gone: 105, glow: 0.3 });
      for (let z = 0; z > -LOOP; z -= 24) {
        r.row(z);
        r.flat(-k.HALF, k.HALF, z - 0.1, z - 0.22, 0.02, mul(c.road, 0.62), tone, { gone: 55 });
        r.flat(-k.HALF, k.HALF, z - 0.22, z - 0.5, 0.018, mul(c.top, 0.7), tone, { gone: 60, wet: 0.6 });
      }
      // Where many wheels have gone it is a shade darker; here and there new tar
      for (let z = 0; z > -NEAR; z -= 6) {
        r.row(z, NEAR);
        for (let l = -2; l <= 2; l++) for (const s of [-0.55, 0.55]) {
          const x = l * k.laneW + s, dark = (a, b) => mul(tone(a, b), 0.89), o = { gone: 58, wet: k.look.wet, glow };
          r.four([[x - 0.3, z], [x, z], [x - 0.3, z - 6], [x, z - 6]], 0.01, [tone(x, z), dark(x, z), tone(x, z - 6), dark(x, z - 6)], tone, o);
          r.four([[x, z], [x + 0.3, z], [x, z - 6], [x + 0.3, z - 6]], 0.01, [dark(x, z), tone(x, z), dark(x, z - 6), tone(x, z - 6)], tone, o);
        }
        if (z % 12) continue;
        const x = (Math.floor(rand() * 5) - 2) * k.laneW, a = 0.55 + rand() * 0.35, long = 2.5 + rand() * 4;
        r.flat(x - a, x + a, z - 2, z - 2 - long, 0.014, mul(tone(x, z), 0.88), tone, { gone: 55, wet: k.look.wet * 0.8, glow });
      }
    },
    // Pale flagstones, an inlaid moon and sun, petals the wind has left
    sunrise(k) {
      const { r, rand, c, tone, mul, mix, glow } = k, pink = ['#ffb3c8', '#ff9ab8', '#ffd3de', '#fff0f2'].map(k.rgb), gold = k.rgb('#f3bd62'), rose = k.rgb('#cf9a98'), dark = k.rgb('#8d7480');
      const petal = (x, z, s, y) => { const a = rand() * 6.3, u = Math.cos(a) * s, v = Math.sin(a) * s, q = pink[Math.floor(rand() * 4)]; r.four([[x - u, z + v], [x + v * 0.55, z + u * 0.55], [x - v * 0.55, z - u * 0.55], [x + u, z - v]], y, q, tone, { gone: 48, glow: 0.15 }); };
      for (let g = 0; g > -NEAR; g -= 6) {
        r.row(g, NEAR);
        for (let i = 0; i < 16; i++) { const e = rand() < 0.6; petal(e ? (rand() < 0.5 ? -1 : 1) * (k.HALF - 0.2 - rand() * rand() * 2) : (rand() - 0.5) * 10, g - rand() * 6, 0.1 + rand() * 0.08, 0.036); }
      }
      // The medallion: the sun with the crescent moon in it
      for (const z of [-30, -96]) {
        const m = z - 3, o = { gone: 85, wet: 0.35 };
        r.row(z);
        r.ring(0.08, m, 14, 0.62, 0.98, 0.026, k.rgb('#fff3d6'), tone, o, 0.18, 0.86);
        r.spot(0, m, 24, 1.3, 1.3, 0.022, dark, tone, o);
        for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, b = 0.17; const p = (t, q) => [Math.cos(t) * q, m - Math.sin(t) * q]; r.four([p(a - b, 1.45), p(a, 2.35), p(a, 1.4), p(a + b, 1.45)], 0.022, gold, tone, o); }
        r.ring(0, m, 24, 1.28, 1.42, 0.024, gold, tone, o);
        r.ring(0, m, 28, 2.45, 2.62, 0.022, rose, tone, o);
      }
      // A band of rose stone along both sides, and one across every 12 m
      for (let z = 0; z > -LOOP; z -= 12) {
        r.row(z);
        for (const s of [-1, 1]) { const x = s * (k.HALF - 0.98); r.flat(x - 0.11, x + 0.11, z, z - 12, 0.017, rose, (a, b) => mix(tone(a, b), rose, 0.5), { gone: 110, wet: 0.3 }); }
        r.flat(-k.HALF, k.HALF, z - 0.1, z - 0.5, 0.016, rose, (a, b) => mix(tone(a, b), rose, 0.15), { gone: 70, wet: 0.3 });
      }
      const w = k.laneW / 2;
      for (let g = 0; g > -NEAR; g -= 6) {
        r.row(g, NEAR);
        for (let j = 0; j < 10; j++) for (let i = 0; i < 3; i++) {
          const x = -k.HALF + j * w, z = g - i * 2 - (j & 1), n = 0.93 + rand() * 0.13, t = mix(mul(tone(x + w / 2, z - 1), n), rose, rand() < 0.12 ? 0.22 : 0);
          r.flat(x + 0.03, x + w - 0.03, z - 0.04, z - 1.96, 0.01, [mul(t, 0.95), t, mul(t, 1.04), mul(t, 1.03)], tone, { gone: 48, wet: k.look.wet * (0.6 + rand() * 0.8), glow });
        }
      }
    },
  };

  function create(THREE, kit) {
    const roads = kit.districts.filter(d => d.from < kit.length + 200).map(d => build(THREE, kit, d.id));
    const gates = window.SH_RUNNER_GATES ? window.SH_RUNNER_GATES.create(THREE, kit) : null;
    return {
      on(what, r, it) {},
      update(dt, sim) {
        const at = kit.U.uAt.value;
        for (let i = 0; i < roads.length; i++) { const q = roads[i]; q.body.visible = q.shine.visible = q.from < at + kit.SEE + 24 && q.to > at - FRONT; }
        if (gates) gates.update(dt, at);
      },
      warm(on) { for (const q of roads) q.body.visible = q.shine.visible = on; if (gates) gates.warm(on); },
    };
  }
  window.SH_RUNNER_STREET = { create, LOOK };
})();
