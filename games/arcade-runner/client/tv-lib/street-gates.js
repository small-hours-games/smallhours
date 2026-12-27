// Midnight Runner: the gates over the road. One where the race starts and one where each district begins, made for the
// district it opens, with its name and the hour the race clock shows when it is passed; and a light banner at a quarter, half and three quarters of the way.
//
// A gate is two meshes: the building (coloured per corner, bulbs that run) and its sign (one picture for all signs).
// Nothing over the road is lower than 9.5 m. The shoulders are wide and tall: behind them one district turns into the next.
(function () {
  'use strict';

  const W = 1024, H = 1024, SIGN = 232, FLAG = 96;         // the picture with all signs: four of 1024 x 232, three banners below
  const SIGN_W = 11.4, SIGN_H = SIGN_W * SIGN / W;         // metres
  const NAMES = [
    { id: 'market', text: trKey('Night Market'), a: '#38206a', b: '#1a1140', face: '#fff0cf', deep: '#b4472f', rim: '#ffc46a', clock: '#facc15' },
    { id: 'harbour', text: trKey('Harbour'), a: '#0d4a72', b: '#082a4c', face: '#f2fbff', deep: '#14709c', rim: '#6fd8ff', clock: '#facc15' },
    { id: 'skyway', text: trKey('Skyway'), a: '#4a2f8f', b: '#22164f', face: '#ffffff', deep: '#7c4fd6', rim: '#c3a6ff', clock: '#ffb0c8' },
    { id: 'sunrise', text: trKey('Sunrise Park'), a: '#a43f6c', b: '#6a2a5c', face: '#fffaf0', deep: '#d9583f', rim: '#ffe08a', clock: '#ffe08a' },
  ];
  const FLAGS = [{ share: 0.25, text: '25%', c: '#38bdf8' }, { share: 0.5, text: trKey('Halfway'), c: '#a78bfa' }, { share: 0.75, text: '75%', c: '#fb7185' }];

  // A row above 0 is a bulb: its light runs along with the others.
  const VERT = `
    attribute vec3 tint; attribute float glow, row; varying mediump vec3 vC;
    void main(){
      vec4 w = modelMatrix * vec4(position, 1.0);
      float h = haze(w.z) * (1.0 - 0.5 * glow), on = row > 0.5 ? 0.5 + 0.6 * smoothstep(0.35, 0.65, abs(fract(row * 0.25 - uTime * 0.7) - 0.5) * 2.0) : 1.0;
      vC = tint * mix(uAmb * 1.1, vec3(uLamp * on), glow) * (1.0 - h) + uFog * h;
      gl_Position = projectionMatrix * viewMatrix * vec4(bend(w.xyz), 1.0);
    }`;
  const FRAG = 'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }';

  /** The race clock at a place on the road, in whole minutes after midnight: the kit's own sum, so that gate and clock agree in a race of any length. */
  function minutesAt(kit, at) {
    const now = kit.hour;
    kit.setTime(at / kit.length);
    const m = Math.floor(kit.clock);
    kit.setTime(now);
    return m;
  }
  const digits = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

  /** A few more bodies for the workshop in 0-kit.js. */
  function tools(THREE, kit, s) {
    const V = THREE.Vector3, up = new V(0, 1, 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new V(1, 1, 1);
    const put = (g, color, o) => { s.add(g, null, color, o); g.dispose(); };
    const t = {
      /** A plate facing the runners */
      pane(x, y, z, w, h, color, o) { s.quad([[x - w / 2, y, z], [x + w / 2, y, z], [x - w / 2, y + h, z], [x + w / 2, y + h, z]], color, o); },
      /** A window with a round top */
      arch(x, y, z, w, h, color, o) { const p = new THREE.Shape(); p.moveTo(-w / 2, 0); p.lineTo(w / 2, 0); p.lineTo(w / 2, h - w / 2); p.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); put(new THREE.ShapeGeometry(p, 4).translate(x, y, z), color, o); },
      disc(x, y, z, r, color, o = {}) { put(new THREE.CircleGeometry(r, o.sides || 24, o.from || 0, o.arc || Math.PI * 2).translate(x, y, z), color, o); },
      /** A plate that looks towards the road. k: the side it stands on (-1 left, 1 right) */
      side(k, x, y, z, w, h, color, o) { const a = z - k * w / 2, b = z + k * w / 2; s.quad([[x, y, a], [x, y, b], [x, y + h, a], [x, y + h, b]], color, o); },
      /** A star with five points and a raised middle */
      star(x, y, z, r, color, o) {
        const P = [], p = i => { const a = i * Math.PI / 5, l = i & 1 ? r * 0.45 : r; return [x + Math.sin(a) * l, y + Math.cos(a) * l, z]; };
        for (let i = 0; i < 10; i++) P.push(x, y, z + r * 0.3, ...p(i + 1), ...p(i));
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
        put(g, color, o);
      },
      /** A tower of the old skyscraper days: three steps, light ribs, rows of windows to the front and to the road, a lamp on its needle */
      tower(k, x, z, w, h, color, light, seed) {
        const pale = '#d9d2ff', front = d => z + d / 2;
        let y = 0;
        [[1, 0.6], [0.72, 0.25], [0.44, 0.15]].forEach(([wide, tall], step) => {
          const a = w * wide, b = h * tall, n = step === 2 ? 1 : 3 - step, rows = Math.max(1, Math.floor(b / Math.max(1.15, w * 0.42))), high = b / rows;
          s.box(a, b, a, x, y, z, color, { top: pale, shade: step ? 0.05 : 0.25 });
          for (let i = 0; i <= n; i++) t.pane(x + (i / n - 0.5) * (a - 0.13), y, front(a) + 0.05, 0.13, b, light, { shade: 0.15 });
          s.box(a + 0.16, 0.13, a + 0.16, x, y + b - 0.06, z, light, { glow: 0.5 });
          for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
            const lamp = (r * 7 + i * 5 + r * i * 3 + seed + step) % 5, on = lamp < (w > 3 ? 2 : 3), o = { glow: on ? 0.85 : 0.2 }, c = on ? (lamp ? '#ffd79a' : '#ffc08a') : '#6f86d8', at = ((i + 0.5) / n - 0.5) * (a - 0.1);
            t.pane(x + at, y + r * high + high * 0.24, front(a) + 0.03, a / n * 0.54, high * 0.5, c, o);
            t.side(k, x - k * (a / 2 + 0.02), y + r * high + high * 0.24, z + at, a / n * 0.54, high * 0.5, c, o);
          }
          y += b;
        });
        s.cyl(w * 0.2, 0.03, w * 0.95, x, y, z, light, { sides: 6, shade: 0 }); s.ball(0.17, x, y + w * 0.95, z, '#ff8fae', { glow: 1, detail: 0 });
      },
      hoop(x, y, z, r0, r1, color, o = {}) { put(new THREE.RingGeometry(r0, r1, o.sides || 24, 1, o.from || 0, o.arc || Math.PI * 2).translate(x, y, z), color, o); },
      /** A bar from a to b */
      bar(a, b, w, color, o = {}) {
        const from = new V(...a), dir = new V(...b).sub(from), len = dir.length(), g = new THREE.BoxGeometry(w, len, o.deep || w).translate(0, len / 2, 0);
        s.add(g, m.compose(from, q.setFromUnitVectors(up, dir.normalize()), one), color, { shade: 0.1, ...o });
        g.dispose();
      },
      /** A ridge roof, its end towards the runners */
      gable(w, h, d, x, y, z, color, end) {
        const a = w / 2, c = d / 2, tri = [[-a, 0, c], [a, 0, c], [0, h, c]], P = [], add = (...p) => p.forEach(v => P.push(v[0] + x, v[1] + y, v[2] + z));
        const g = new THREE.BufferGeometry();
        add([-a, 0, c], [0, h, c], [0, h, -c], [-a, 0, c], [0, h, -c], [-a, 0, -c], [a, 0, c], [0, h, -c], [0, h, c], [a, 0, c], [a, 0, -c], [0, h, -c]);
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
        put(g, color, { shade: 0.15 });
        const e = new THREE.BufferGeometry();
        e.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap(v => [v[0] * 0.9 + x, v[1] * 0.9 + y, v[2] + z + 0.02]), 3)); e.computeVertexNormals();
        put(e, end, { shade: 0.1 });
      },
      /** A thick band between two curves, deep metres from front to back. f(k): [x inner, y inner, x outer, y outer], k 0..1 */
      band(f, n, z, deep, color, o = {}) {
        const P = [], quad = (a, b, c, d) => P.push(...a, ...b, ...c, ...c, ...b, ...d);
        for (let i = 0; i < n; i++) {
          const a = f(i / n), b = f((i + 1) / n), z1 = z - deep;
          quad([a[2], a[3], z], [a[0], a[1], z], [b[2], b[3], z], [b[0], b[1], z]);                             // the front
          quad([a[0], a[1], z], [a[0], a[1], z1], [b[0], b[1], z], [b[0], b[1], z1]);                           // the inner side
          if (!o.open) quad([a[2], a[3], z1], [a[2], a[3], z], [b[2], b[3], z1], [b[2], b[3], z]);              // the outer side
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
        put(g, color, { shade: 0, both: o.both, ...o });
      },
      /** Bulbs along a curve: their light runs. f(k): [x, y] */
      bulbs(f, n, z, r, color) {
        for (let i = 0; i < n; i++) { const [x, y] = f(n > 1 ? i / (n - 1) : 0); s.row(1 + i % 4); put(new THREE.OctahedronGeometry(r, 0).translate(x, y, z), color, { glow: 1 }); }
        s.row(0);
      },
      /** at: minutes after midnight */
      clock(x, y, z, r, at, face, ink, rim) {
        t.disc(x, y, z, r * 1.16, rim, { shade: 0.1, sides: 28 });
        t.disc(x, y, z + 0.06, r, face, { glow: 0.92, sides: 28 });
        const ray = (turn, r0, r1, w, dz) => {
          const c = Math.cos(turn), k = Math.sin(turn), at = (a, b) => [x + k * b + c * a, y + c * b - k * a, z + dz];
          s.quad([at(-w, r0), at(w, r0), at(-w, r1), at(w, r1)], ink, { flat: true, glow: 0.3 });
        };
        for (let i = 0; i < 12; i++) ray(i / 12 * Math.PI * 2, r * 0.78, r * 0.92, i % 3 ? r * 0.025 : r * 0.055, 0.1);
        const mt = at / 60 * Math.PI * 2, ht = at / 720 * Math.PI * 2;
        ray(ht, -r * 0.1, r * 0.5, r * 0.075, 0.14); ray(mt, -r * 0.1, r * 0.74, r * 0.045, 0.18);
        t.disc(x, y, z + 0.2, r * 0.1, ink, { glow: 0.3, sides: 8 });
      },
      lantern(x, y, z, r, color) {
        s.cyl(r * 0.55, r, r * 0.8, x, y - r * 0.8, z, color, { sides: 8, glow: 0.9, top: '#ffd9a0' }); s.cyl(r, r * 0.55, r * 0.8, x, y, z, color, { sides: 8, glow: 0.9 });
        s.box(r * 0.5, 0.12, r * 0.5, x, y + r * 0.8, z, '#3a2a3a');
      },
      /** The step in the road where the new district begins */
      threshold(color, light) {
        const e = kit.HALF;
        s.quad([[-e, 0.05, 0.9], [e, 0.05, 0.9], [-e, 0.05, -0.9], [e, 0.05, -0.9]], color, { flat: true });
        for (const k of [-1, 1]) s.quad([[-e, 0.06, k * 0.62 + 0.09], [e, 0.06, k * 0.62 + 0.09], [-e, 0.06, k * 0.62 - 0.09], [e, 0.06, k * 0.62 - 0.09]], light, { flat: true, glow: 0.8 });
      },
      /** The frame behind the sign, a little larger than it */
      frame(y, color, light) {
        s.box(SIGN_W + 0.5, SIGN_H + 0.5, 0.5, 0, y - 0.25, -0.02, color, { shade: 0.1 });
        const w = SIGN_W + 0.36, h = SIGN_H + 0.36, z = 0.3;
        if (light) t.bulbs(k => { const p = k * 2 * (w + h); return p < w ? [p - w / 2, y + SIGN_H + 0.18] : p < w + h ? [w / 2, y + SIGN_H + 0.18 - (p - w)] : p < 2 * w + h ? [w / 2 - (p - w - h), y - 0.18] : [-w / 2, y - 0.18 + (p - 2 * w - h)]; }, 41, z, 0.13, light);
      },
    };
    return t;
  }

  // --- The four gates. at: the race clock there, in minutes. Each returns the height of the sign's lower edge.
  const GATES = {
    // Two brick towers of the old town, an iron arch full of bulbs, the market's clock and the moon
    market(s, t, kit, at) {
      const brick = '#b9604a', stone = '#e6d3bd', tile = '#2f8a8c', iron = '#33466e';
      for (const k of [-1, 1]) {
        const x = k * 8.6;
        s.box(4.2, 1.5, 4, x, 0, -2, '#9a8a94', { top: stone });
        s.box(3.5, 9.6, 3.4, x, 1.5, -2, brick, { shade: 0.2 });
        for (let i = 0; i < 5; i++) for (const e of [-1, 1]) s.box(0.7 - (i & 1) * 0.22, 0.8, 0.5, x + e * (1.62 - (0.7 - (i & 1) * 0.22) / 2 + 0.2), 1.7 + i * 1.85, -0.42, stone, { shade: 0.1 });
        for (let i = 0; i < 18; i++) { const row = (i * 7) % 20, col = (i * 5) % 4 - 1.5 + (row & 1) * 0.25; if (Math.abs(col) > 0.9 || row < 9) t.pane(x + col * 0.68, 1.75 + row * 0.45, -0.28, 0.6, 0.3, i % 3 ? '#9c4c3c' : '#d47a5e', { shade: 0 }); }
        s.box(4.1, 0.5, 4, x, 11, -2, stone, { shade: 0.1 }); s.box(3.2, 2.5, 3.1, x, 11.5, -2, brick, { shade: 0.1 }); s.box(3.9, 0.4, 3.8, x, 14, -2, stone, { shade: 0.1 });
        t.arch(x, 11.85, -0.4, 1.5, 1.8, '#ffcf80', { glow: 0.95 }); s.box(0.12, 1.8, 0.06, x, 11.85, -0.4, iron);
        t.arch(x, 6.7, -0.27, 1.5, 2.9, stone, { shade: 0 }); t.arch(x, 6.9, -0.24, 1.1, 2.4, '#ffbf6b', { glow: 0.9 }); s.box(0.1, 2.4, 0.05, x, 6.9, -0.22, iron); s.box(1.1, 0.1, 0.05, x, 8, -0.22, iron);
        // the roof: two steps, wide eaves, a golden ball
        s.cyl(3.5, 1.7, 1.5, x, 14.4, -2, tile, { sides: 4, turn: Math.PI / 4, top: '#58b8ae' }); s.cyl(1.9, 0.08, 3.4, x, 15.9, -2, tile, { sides: 4, turn: Math.PI / 4, top: '#58b8ae' }); s.ball(0.3, x, 19.4, -2, '#facc15', { glow: 0.6 });
        // lanterns on an iron arm, on the outer side
        for (let i = 0; i < 3; i++) t.lantern(x + k * 2.6, 8.6 - i * 1.7, 0.3, 0.55, i & 1 ? '#ffb35c' : '#ff7a5c');
        t.bar([x + k * 1.7, 9.6, 0.1], [x + k * 3, 9.6, 0.3], 0.16, iron); t.bar([x + k * 2.6, 9.6, 0.3], [x + k * 2.6, 4.8, 0.3], 0.05, iron);
        // two houses, shoulder to shoulder
        for (const [w, h, dx, wall, roof, z] of [[5.4, 8.2, 5.2, '#8f7fb0', '#7a4a6a', -3], [5.2, 6.4, 10, '#c08f6a', '#4a6a8c', -2.4]]) {
          const a = x + k * dx;
          s.box(w, h, 5, a, 0, z, wall, { shade: 0.3 }); t.gable(w + 0.7, 3.4, 5.6, a, h, z, roof, wall);
          s.box(w * 0.86, 2.5, 0.12, a, 0.7, z + 2.5, '#4a3a4a'); t.pane(a, 0.95, z + 2.6, w * 0.76, 2, '#ffc070', { glow: 0.82 });
          for (let i = 0; i < 8; i++) { const q = a + (i - 3.5) * w * 0.088, l = 0.35 + (i * 5 % 4) * 0.13; t.pane(q, i & 1 ? 0.95 : 1.95, z + 2.62, 0.34, l, ['#c4603f', '#5a8f78', '#7a5fb0', '#d98a3a'][(i * 3 + (h | 0)) % 4], { glow: 0.45 }); }
          t.pane(a, 1.86, z + 2.63, w * 0.74, 0.09, '#7a4a3a', { glow: 0.4 });
          for (let i = -1; i <= 1; i++) { s.box(0.12, 2.1, 0.08, a + i * w * 0.19, 0.9, z + 2.58, '#4a3a4a'); if (i) for (let j = 0; j < Math.floor((h - 4.4) / 1.9); j++) { t.pane(a + i * w * 0.23, 4.55 + j * 2, z + 2.56, 1.15, 1.4, '#efe0d0'); t.pane(a + i * w * 0.23, 4.67 + j * 2, z + 2.6, 0.9, 1.16, (i + j) % 2 ? '#ffd08a' : '#6f86c4', { glow: (i + j) % 2 ? 0.85 : 0.2 }); } }
          for (let i = 0; i < 6; i++) { const q = a - w / 2 + (i + 0.5) * w / 6; s.quad([[q - w / 12, 3.15, z + 3.9], [q + w / 12, 3.15, z + 3.9], [q - w / 12, 3.95, z + 2.52], [q + w / 12, 3.95, z + 2.52]], i & 1 ? '#f0e4da' : '#d9785f'); }
        }
      }
      const y = 9.85, arch = k => { const a = Math.PI * (1 - k); return [Math.cos(a) * 7, 12.2 + Math.sin(a) * 3.1]; };
      t.frame(y, iron, '#ffe0a0');
      t.band(k => { const [x, h] = arch(k), a = Math.PI * (1 - k); return [x, h, Math.cos(a) * 7.55, 12.2 + Math.sin(a) * 3.65]; }, 18, 0.1, 0.6, iron);
      t.bulbs(k => { const a = Math.PI * (0.96 - k * 0.92); return [Math.cos(a) * 7.28, 12.2 + Math.sin(a) * 3.38]; }, 23, 0.24, 0.17, '#ffd98a');
      for (const k of [-1, 1]) for (let i = 1; i < 4; i++) { const x = k * (1.6 + i * 1.25); t.bar([x, 12.6, -0.2], [x, 12.1 + 3.1 * Math.sqrt(1 - x * x / 49), -0.2], 0.12, iron); }
      t.clock(0, 14.7, 0.3, 1.55, at, '#fff2cf', '#2a1f45', '#e2a94c');
      moon(t, 0, 17.9, 0.2, 1.25);
      t.threshold('#9a8a94', '#ffc977');
      return y;
    },
    // The bridge to the harbour: two steel pylons with cables, a ship's wheel around the clock; a lighthouse, and containers
    harbour(s, t, kit, at) {
      const steel = '#5fa9c0', light = '#d2eef2', dark = '#2f6482';
      for (const k of [-1, 1]) {
        const x = k * 8.3;
        s.box(4.6, 2, 5, x, 0, -2, '#8296a6', { top: '#c2d2dc' });
        for (const e of [-1, 1]) for (const z of [-0.3, -3.5]) t.bar([x + e * 1.5, 2, z], [x + e * 0.95, 17, z + (z > -1 ? -0.5 : 0.5)], 0.52, steel, { glow: 0.28 });
        for (let i = 0; i < 5; i++) {
          const y0 = 2.2 + i * 2.9, y1 = y0 + 2.9, a = 1.5 - 0.55 * (y0 - 2) / 15, b = 1.5 - 0.55 * (y1 - 2) / 15, z = -0.3 - i * 0.09;
          t.bar([x - a, y0, z], [x + b, y1, z], 0.22, light, { glow: 0.35 }); t.bar([x + a, y0, z], [x - b, y1, z], 0.22, light, { glow: 0.35 }); t.bar([x - b - 0.2, y1, z], [x + b + 0.2, y1, z], 0.34, steel, { glow: 0.3 });
          t.pane(x, y0 + 0.02, -0.12, 0.34, 0.34, '#ffd79a', { glow: 1 });
        }
        s.box(3, 0.7, 4, x, 17, -1.9, dark, { top: light }); s.cyl(0.5, 0.35, 1, x, 17.7, -1.9, light, { sides: 8 }); s.ball(0.42, x, 19, -1.9, '#ff8a9c', { glow: 1 });
        // the cables down to the quay on the outside
        for (const z of [-0.8, -3]) { let p = null; for (let i = 0; i <= 8; i++) { const u = i / 8, q = [x + k * u * 13, 17.6 - 15.4 * (1 - (1 - u) ** 2) * 0.98, z]; if (p) t.bar(p, q, 0.2, light); if (i && i < 7 && z > -1) t.bar(q, [q[0], 0.4, z], 0.07, light); p = q; } }
        t.bulbs(u => { const v = 0.06 + u * 0.8; return [x + k * v * 13, 17.75 - 15.1 * (1 - (1 - v) ** 2)]; }, 8, -0.7, 0.17, '#d8f4ff');
      }
      // left: the lighthouse on its rock
      s.box(9, 3.2, 5, -15.4, 0, -4.5, '#7488a0', { top: '#a9bccb' });
      for (let i = 0; i < 5; i++) s.cyl(2.15 - i * 0.2, 1.95 - i * 0.2, 2.6, -16.4, 3.2 + i * 2.6, -4.6, i & 1 ? '#3b83c0' : '#f0f6fa', { sides: 14, shade: 0.05 });
      s.cyl(1.75, 1.75, 0.35, -16.4, 16.2, -4.6, '#2c4a66', { sides: 14 }); s.cyl(0.95, 0.95, 1.6, -16.4, 16.5, -4.6, '#fff0b8', { sides: 10, glow: 1 }); s.cyl(1.4, 0.1, 1.3, -16.4, 18.1, -4.6, '#3b83c0', { sides: 12 });
      for (let i = 0; i < 2; i++) t.arch(-16.4, 6.4 + i * 5.2, -2.55 - i * 0.4, 0.6, 1.1, '#ffd58a', { glow: 0.9 });
      s.box(3.4, 2.6, 3, -12.4, 3.2, -4, '#d6e2e8', { shade: 0.2 }); t.gable(4, 1.5, 3.4, -12.4, 5.8, -4, '#3f6f96', '#d6e2e8'); t.pane(-12.4, 3.9, -2.46, 1.5, 1.2, '#ffcf80', { glow: 0.85 });
      // right: containers, stacked in steps
      const boxes = [[13.6, 0, '#4a8fc0'], [13.6, 2.6, '#dfe6ea'], [13.6, 5.2, '#c98a72'], [13.6, 7.8, '#58b8a8'], [18.6, 0, '#c98a72'], [18.6, 2.6, '#58b8a8'], [18.6, 5.2, '#d9bd78']];
      boxes.forEach(([x, y, c], i) => {
        s.box(4.7, 2.5, 6, x + (i % 2) * 0.25, y, -4.4, c, { shade: 0.2 });
        for (let j = 0; j < 7; j++) s.box(0.24, 2.1, 0.08, x + (i % 2) * 0.25 - 2 + j * 0.667, y + 0.2, -1.36, c, { top: '#e8f0f6', shade: 0.4 });
      });
      const y = 9.9;
      t.frame(y, dark, null);
      for (const z of [-0.7, -3.1]) {
        t.bar([-7.4, 13.4, z], [7.4, 13.4, z], 0.5, steel, { glow: 0.3 }); if (z > -1) t.bar([-7.4, 15.6, z], [7.4, 15.6, z], 0.5, steel, { glow: 0.3 });
        if (z > -1) for (let i = 0; i < 8; i++) { const a = -7.2 + i * 1.8; t.bar([a, i & 1 ? 15.5 : 13.5, z], [a + 1.8, i & 1 ? 13.5 : 15.5, z], 0.24, light, { glow: 0.35 }); }
      }
      t.bulbs(k => [-6.8 + k * 13.6, 16.05], 14, -0.6, 0.17, '#d8f4ff');
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; t.bar([Math.cos(a) * 1.5, 15.4 + Math.sin(a) * 1.5, 0], [Math.cos(a) * 2.65, 15.4 + Math.sin(a) * 2.65, 0], 0.26, '#d8a36a'); }
      t.hoop(0, 15.4, 0.16, 1.7, 2.12, '#c08450', { shade: 0.2, sides: 24 });
      t.clock(0, 15.4, 0.12, 1.5, at, '#e8faff', '#123a5a', '#e8c48a');
      t.threshold('#8fa6b6', '#6fd8ff');
      return y;
    },
    // Out through a crescent moon as high as a house, set with bulbs and stars, between the stations of the sky road and their towers
    skyway(s, t, kit, now) {
      const y = 9.75, R = 12.4, CY = 2.2, from = -0.2, to = Math.PI + 0.2, at = k => to - (to - from) * k;
      // The moon: thin on the right, full on the left and above
      const deep = (a, k) => 0.55 + 3.5 * Math.max(0, Math.sin((a - from) / (to - from) * Math.PI * 0.96 + 0.05)) ** 1.4 * (0.62 + 0.38 * (1 - k));
      const ring = (r0, r1) => k => { const a = at(k), full = deep(a, k), x = Math.cos(a), h = Math.sin(a), p = R + r0(full), q = R + r1(full); return [x * p, CY + h * p, x * q, CY + h * q]; };
      t.band(ring(() => 0, f => f - 0.2), 40, 0, 1.8, '#ffe3a0', { glow: 0.72 });
      t.band(ring(f => f - 0.3, f => f), 40, 0.14, 2, '#fff6dc', { glow: 0.95 });
      t.band(ring(() => -0.03, () => 0), 40, 0, 1.8, '#8a68e0', { glow: 0.45, open: true });      // its inner side, calmer than its edge
      t.band(ring(() => -0.05, () => 0.52), 40, 0.22, 0.22, '#9a6cf2', { glow: 0.9 });
      t.bulbs(k => { const a = to - 0.42 - (to - from - 0.84) * k; return [Math.cos(a) * (R + 0.24), CY + Math.sin(a) * (R + 0.24)]; }, 35, 0.32, 0.17, '#f0dcff');
      for (const [a, d, r] of [[1.12, 1.75, 0.55], [2.12, 2.1, 0.7], [2.5, 1.7, 0.45], [1.92, 1.25, 0.32], [1.3, 1.4, 0.3], [0.85, 1.5, 0.34], [2.32, 1.15, 0.26]]) {
        const x = Math.cos(a) * (R + d), h = CY + Math.sin(a) * (R + d);
        t.disc(x, h, 0.03, r, '#dfa95f', { glow: 0.72, sides: 14 }); t.disc(x + r * 0.1, h - r * 0.12, 0.05, r * 0.84, '#f6cd86', { glow: 0.72, sides: 14 });
      }
      t.clock(0, CY + R + 2.05, 0.2, 1.35, now, '#fff8e4', '#38206a', '#8d62e8');
      for (const k of [-1, 1]) {
        // The station from the kerb to the moon's foot: lit arches, a striped awning, light along its edge
        s.box(5.9, 0.35, 3.4, k * 9.2, 0, -1.2, '#8f86c8', { top: '#d9d2ff' });
        s.box(5.6, 2.5, 3, k * 9.2, 0.35, -1.2, '#6a5fb0', { shade: 0.2 });
        s.box(5.9, 0.26, 3.4, k * 9.2, 2.85, -1.2, '#d9d2ff', { shade: 0.1 }); t.pane(k * 9.2, 2.91, 0.52, 5.8, 0.13, '#ff9cc0', { glow: 1 });
        for (let i = 0; i < 4; i++) {
          const x = k * 9.2 + (i - 1.5) * 1.36;
          t.arch(x, 0.45, 0.32, 1.12, 1.6, '#d9d2ff', { shade: 0 }); t.arch(x, 0.45, 0.35, 0.9, 1.46, i & 1 ? '#ffcf8a' : '#ffbf7a', { glow: 0.88 });
          t.pane(x, 0.45, 0.38, 0.07, 1.44, '#4a3f86'); t.pane(x, 1.2, 0.38, 0.9, 0.07, '#4a3f86');
        }
        for (let i = 0; i < 10; i++) { const x = k * 9.2 + (i - 4.5) * 0.56; s.quad([[x - 0.28, 2.12, 1.05], [x + 0.28, 2.12, 1.05], [x - 0.28, 2.66, 0.32], [x + 0.28, 2.66, 0.32]], i & 1 ? '#f4ecff' : '#9a6ff0'); }
        for (const z of [-0.45, -1.95]) { t.side(k, k * 6.38, 0.6, z, 1.1, 1.75, '#d9d2ff', { shade: 0 }); t.side(k, k * 6.35, 0.7, z, 0.86, 1.55, '#ffbf7a', { glow: 0.8 }); t.side(k, k * 6.32, 0.7, z, 0.07, 1.55, '#4a3f86'); }
        // On its roof three towers in steps, lower towards the road
        t.tower(k, k * 7.45, -1.3, 1.45, 3, '#7a68c8', '#bfe0ff', 1); t.tower(k, k * 9.2, -1.4, 1.6, 5, '#5870c4', '#cfc4ff', k + 3); t.tower(k, k * 11, -1.6, 1.7, 7, '#8a5cae', '#ffc4dc', 2);
        // The two high towers at the sides
        for (const [w, h, x, z, c, l] of [[4.4, 19, 16.8, -3.6, '#5b60ac', '#c9bcff'], [3.6, 12.5, 21, -2.4, '#7a5aa6', '#ffc4dc']]) t.tower(k, k * x, z, w, h, c, l, k + 4);
        // Stars on threads from the moon, outside the road
        for (const [x, l, r, c] of [[6.75, 1.5, 0.52, '#fff0b0'], [8.15, 0.9, 0.36, '#ffc4dc'], [9.5, 1.5, 0.46, '#bfe8ff']]) {
          const h = CY + Math.sqrt(R * R - x * x);
          t.bar([k * x, h - l, -0.3], [k * x, h + 0.1, -0.3], 0.06, '#d8ccff', { glow: 0.5 }); t.star(k * x, h - l - r * 0.8, -0.3, r, c, { glow: 0.95, both: false });
        }
        for (const x of [3.2, 5]) t.bar([k * x, y + SIGN_H, -0.2], [k * x, CY + Math.sqrt(R * R - x * x) + 0.1, -0.5], 0.09, '#d8ccff');
      }
      t.frame(y, '#3a2f7a', '#f0dcff');
      t.threshold('#7a74a8', '#c3a6ff');
      return y;
    },
    // The park: pale columns, an arch of blossom, and the sun coming up behind the name with a clock's hands on it
    sunrise(s, t, kit, at) {
      const stone = '#f3e3d3', rand = kit.rand(23), y = 9.8, pinks = ['#ffb3cc', '#ffcbdb', '#ff9fc0', '#ffe0e8'];
      const puff = (x, h, z, r, i) => s.ball(r, x, h, z, pinks[i % 4], { detail: 1, squash: 0.86, shade: 0.3 });
      // the sun
      t.disc(0, 12.1, -1.1, 4.1, '#ffd56a', { glow: 0.9, arc: Math.PI, sides: 24 }); t.disc(0, 12.1, -1, 3.4, '#fff0b4', { glow: 1, arc: Math.PI, sides: 24 });
      for (let i = 0; i < 11; i++) {
        const a = Math.PI * (i + 0.5) / 11, l = i & 1 ? 6 : 7.2, b = 0.075, p = (u, r) => [Math.cos(u) * r, 12.1 + Math.sin(u) * r, -1.3];
        s.quad([p(a + b * 0.8, 4.4), p(a - b * 0.8, 4.4), p(a + b * 0.5, l), p(a - b * 0.5, l)], i & 1 ? '#ffb27a' : '#ffd56a', { glow: 0.9, both: true });
      }
      const hand = (turn, l, w) => { const c = Math.cos(turn), k = Math.sin(turn), q = (a, b) => [k * b + c * a, 13.5 + c * b - k * a, -0.9]; s.quad([q(-w, -0.1), q(w, -0.1), q(-w * 0.7, l), q(w * 0.7, l)], '#c0503f', { flat: true, glow: 0.4 }); };
      hand(at / 60 * Math.PI * 2, 1.75, 0.09); hand(at / 720 * Math.PI * 2, 1.1, 0.13); t.disc(0, 13.5, -0.86, 0.2, '#c0503f', { glow: 0.4, sides: 10 });
      for (const k of [-1, 1]) {
        for (const x of [7.1, 9.7]) {
          s.box(2, 1.1, 2.4, k * x, 0, -1.2, '#d6c2b6', { top: stone }); s.cyl(0.82, 0.68, 9.6, k * x, 1.1, -1.2, stone, { sides: 12, shade: 0.2 }); s.box(1.9, 0.55, 2.2, k * x, 10.7, -1.2, stone, { top: '#fff6ea', shade: 0.1 });
          for (let i = 0; i < 6; i++) { const a = i * 1.35, r = 0.86; s.ball(0.3 + rand() * 0.16, k * x + Math.sin(a) * r, 1.8 + i * 1.6, -1.2 + Math.cos(a) * r, i % 3 ? '#94cf80' : pinks[i % 4], { detail: 0 }); }
        }
        s.box(5.4, 0.7, 2.6, k * 8.4, 11.25, -1.2, stone, { top: '#fff6ea', shade: 0.1 });
        for (let i = 0; i < 7; i++) puff(k * (5.6 + i * 0.88), 12.5 + Math.sin(i * 1.3) * 0.35, -1 + (i % 3) * 0.4 - 0.4, 0.85 + rand() * 0.4, i);
        // trees and hedges of the park on both sides
        s.box(11.4, 0.8, 3, k * 16.8, 0, -2.4, '#d6c2b6', { top: stone });
        for (let i = 0; i < 6; i++) s.cyl(1.35, 0.8, 1.5 + (i & 1) * 0.35, k * (12.2 + i * 1.85), 0.7, -2.4, '#7fb27a', { sides: 7, top: '#bfe0a0', shade: 0.25 });
        for (let i = 0; i < 12; i++) { const x = k * (11.6 + i * 0.93), h = 1 + rand() * 0.9; t.disc(x, h, -1.05 - h * 0.12, 0.2, pinks[i % 4], { glow: 0.2, sides: 6 }); }
        for (const [x, h, r, z] of [[13.4, 5, 2.6, -3.4], [18.6, 6.2, 3.1, -4.2]]) {
          s.cyl(0.5, 0.3, h, k * x, 0, z, '#8a5f5a', { sides: 7 });
          for (let i = 0, n = x > 15 ? 6 : 4; i < n; i++) { const a = i * 6.3 / n; puff(k * x + Math.cos(a) * r * 0.62, h + 0.6 + (i % 3) * r * 0.42, z + Math.sin(a) * r * 0.45, r * (0.62 + rand() * 0.16), i + (x > 15 ? 1 : 0)); }
        }
      }
      t.frame(y, '#d99a4c', '#fff0c0');
      t.threshold('#e6d2c4', '#ffe2a6');
      return y;
    },
  };

  /** The crescent from the logo */
  function moon(t, x, y, z, r) {
    t.band(k => { const a = 0.95 + (Math.PI * 2 - 2.5) * k + 0.15, b = Math.sin(k * Math.PI) * 0.62 * r; const c = Math.cos(a), d = Math.sin(a); return [x + c * (r - b), y + d * (r - b), x + c * r, y + d * r]; }, 16, z, 0.3, '#facc15', { glow: 0.95, both: true });
  }

  function paintSigns(kit, times) {
    const round = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
    // Letters with a side to them, as if cut out of thick wood
    const word = (c, text, x, y, size, wide, face, deep) => {
      c.font = `700 ${size}px Fredoka, system-ui, sans-serif`;
      const w = c.measureText(text).width, k = Math.min(1, wide / w);
      c.save(); c.translate(x, y); c.scale(k, 1); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
      c.fillStyle = c.strokeStyle = deep; c.lineWidth = size * 0.07;
      for (let i = Math.round(size * 0.09); i > 0; i -= 2) { c.strokeText(text, 0, i); c.fillText(text, 0, i); }
      c.strokeText(text, 0, 0); c.fillStyle = face; c.fillText(text, 0, 0);
      c.restore();
    };
    return kit.paint(W, H, c => {
      NAMES.forEach((n, i) => {
        const y = i * SIGN, g = c.createLinearGradient(0, y, 0, y + SIGN);
        g.addColorStop(0, n.a); g.addColorStop(1, n.b);
        c.fillStyle = g; c.fillRect(0, y, W, SIGN);
        c.strokeStyle = n.rim; c.lineWidth = 7; round(c, 13, y + 13, W - 26, SIGN - 26, 26); c.stroke();
        word(c, tr(n.text), 366, y + SIGN / 2, 138, 610, n.face, n.deep);
        c.fillStyle = '#0b1230'; round(c, 706, y + 44, 278, SIGN - 88, 34); c.fill();
        c.strokeStyle = n.clock; c.lineWidth = 5; c.stroke();
        word(c, digits(times[i]), 845, y + SIGN / 2 + 5, 104, 236, n.clock, '#0b1230');
      });
      FLAGS.forEach((f, i) => {
        const w = W / 3, x = i * w, y = SIGN * 4;
        c.fillStyle = '#101a42'; c.fillRect(x, y, w, FLAG);
        c.fillStyle = f.c; c.fillRect(x, y, w, 7); c.fillRect(x, y + FLAG - 7, w, 7);
        word(c, tr(f.text), x + w / 2, y + FLAG / 2 - 1, 62, w * 0.8, '#ffffff', f.c);
      });
    });
  }

  function create(THREE, kit) {
    // Metre 8 is where the first gate stands: it says 00:00, when the race begins
    const times = NAMES.map((n, i) => { const d = kit.districts.find(q => q.id === n.id); return i && d ? minutesAt(kit, d.from) : 0; });
    const material = kit.mat(VERT, FRAG), signs = kit.thingMat({ map: paintSigns(kit, times) }), list = [];
    const plate = (w, h, y, u0, v0, u1, v1) => { const s = kit.shape(); s.quad([[-w / 2, y, 0.32], [w / 2, y, 0.32], [-w / 2, y + h, 0.32], [w / 2, y + h, 0.32]], '#ffffff', { glow: 1, uv: [u0, v0, u1, v1] }); return s.geometry(); };
    const add = (at, body, sign) => { const g = { at, body: kit.thing(body, { material, order: 1 }), sign: kit.thing(sign, { material: signs, order: 1 }) }; g.body.visible = g.sign.visible = false; list.push(g); };
    NAMES.forEach((n, i) => {
      const d = kit.districts.find(q => q.id === n.id), s = kit.shape();
      if (!d || d.from >= kit.length) return;
      const y = GATES[n.id](s, tools(THREE, kit, s), kit, times[i]);
      add(i ? d.from : 8, s.geometry(), plate(SIGN_W, SIGN_H, y, 0, 1 - (i + 1) * SIGN / H, 1, 1 - i * SIGN / H));
    });
    // The banners: two slim masts, a beam, the four colours of the brand
    const s = kit.shape(), t = tools(THREE, kit, s), y = 10, w = 7.4, h = w * FLAG / (W / 3);
    for (const k of [-1, 1]) {
      s.box(0.9, 0.7, 0.9, k * 6.9, 0, 0, '#6f7aa8', { top: '#c8d0f0' }); s.cyl(0.2, 0.15, 12.2, k * 6.9, 0.7, 0, '#c8d0f0', { sides: 8, shade: 0.1 }); s.ball(0.32, k * 6.9, 13.1, 0, '#facc15', { glow: 0.9 });
      kit.FAN.forEach((c, i) => { const x = k * (6.9 + 0.16), z = 0.05, p = 11.8 - i * 1.5; s.quad([[x, p - 1.1, z], [x + k * 0.05, p - 1.1, z], [x, p, z], [x + k * 0.05, p, z]], c, { both: true }); const a = [x, p, z], b = [x, p - 1.15, z], e = [x + k * 1.7, p - 0.58, z]; s.quad(k > 0 ? [b, e, a, e] : [e, b, e, a], c, { glow: 0.25 }); });
    }
    t.bar([-6.9, y + h + 0.45, 0], [6.9, y + h + 0.45, 0], 0.26, '#c8d0f0'); s.box(w + 0.3, h + 0.3, 0.3, 0, y - 0.15, 0.1, '#2a3566');
    for (const k of [-1, 1]) t.bar([k * 2.6, y + h, 0], [k * 2.6, y + h + 0.45, 0], 0.12, '#c8d0f0');
    const mast = s.geometry();
    FLAGS.forEach((f, i) => add(Math.round(f.share * kit.length), mast, plate(w, h, y, i / 3, 0, (i + 1) / 3, FLAG / H)));
    return {
      list,
      update(dt, at) {
        for (let i = 0; i < list.length; i++) {
          const g = list[i], z = at - g.at, on = z < 13 && z > -kit.SEE - 8;
          if (on !== g.body.visible) g.body.visible = g.sign.visible = on;
          if (on) g.body.position.z = g.sign.position.z = z;
        }
      },
      warm(on) { for (const g of list) g.body.visible = g.sign.visible = on; },
    };
  }
  window.SH_RUNNER_GATES = { create };
})();
