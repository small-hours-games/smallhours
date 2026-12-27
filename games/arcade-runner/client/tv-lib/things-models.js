// Midnight Runner: what the things on the road look like. Each entry is a list of looks; which one an item gets follows
// from its id. Colours speak one language: orange, red and yellow-black hurts; blue is to run on; green bounces; cyan is a
// gem; the four colours of the logo are letters; violet and white is a power.
//
// A look: { m: the model, turns: it spins, so its light is worked out as it stands, jewel, add: a model of light only,
//   decal: a model that lies on the road, halos: [x, y, z, size, colour, code?], shadow: [half width, half length, z, dark] }
(function () {
  'use strict';
  const C = {
    orange: '#ff6d1c', red: '#ee3338', deepred: '#b81f33', yellow: '#ffc81a', black: '#23233a', cream: '#fff3dc', white: '#ffffff', steel: '#b9c2de', iron: '#4b5276',
    rubber: '#2a2d48', wood: '#d68a42', woodDark: '#a55f2b', blue: '#2f86f6', blueDark: '#1c55c4', sky: '#6cc4ff', deck: '#a9dcff', navy: '#152252', glass: '#24386f',
    lamp: '#ffc93c', tail: '#ff2a3c', warm: '#ffd98a', green: '#27d86c', greenDark: '#0f7d45', cyan: '#35d3ff', violet: '#9b6cff', amber: '#ffa726',
  };
  const HALF_PI = Math.PI / 2;

  function build(THREE, kit) {
    const { model, CODE, arc, round } = window.SH_RUNNER_THINGKIT, FAN = kit.FAN;
    const make = f => { const m = model(THREE, { skip: true }); f(m); return m; }, spun = f => { const m = model(THREE, { turns: true }); f(m); return m; };

    // --- Parts that several things share
    /** Slanting stripes on a board that looks at the camera. */
    const stripes = (m, w, h, x, y, z, color, n, o = {}) => {
      const step = w / n, half = step / 2, lean = Math.min(h * 0.7, step) * (o.dir || 1);
      for (let i = 0; i <= n; i++) {
        const a = x - w / 2 + i * step - half / 2, cut = v => Math.max(x - w / 2, Math.min(x + w / 2, v));
        const p = [[cut(a - lean / 2), y, z], [cut(a + half - lean / 2), y, z], [cut(a + half + lean / 2), y + h, z], [cut(a + lean / 2), y + h, z]];
        if (p[1][0] - p[0][0] > 0.01 || p[2][0] - p[3][0] > 0.01) m.poly(p, color, { n: [0, 0, 1], ...o });
      }
    };
    const noEntry = (m, x, y, z, r) => {
      m.disc(r, 0.09, x, y, z, C.white, { sides: 16, glow: 0.55, b: 0.06 });
      m.disc(r * 0.88, 0.03, x, y, z + 0.085, C.red, { sides: 16, glow: 0.6, b: 0.02 });
      m.box(r * 1.26, r * 0.36, 0.05, x, y - r * 0.18, z + 0.12, C.white, { b: 0, glow: 0.7 });
    };
    const lampOn = (m, x, y, z, r, code, color = C.lamp) => {
      m.code(0).box(r * 1.3, 0.07, r * 1.3, x, y, z, C.black, { b: 0 });
      m.code(code).ball(r, x, y + r + 0.04, z, color, { glow: 1, sides: 8, rings: 4 }).code(0);
    };
    const wheel = (m, x, z, r = 0.4) => { const k = Math.sign(x); m.lathe([[r, 0], [r, 0.2], [r * 0.62, 0.22], [r * 0.55, 0.16], [0, 0.18]], x - k * 0.2, r, z, C.rubber, { rz: -k * HALF_PI, sides: 10, colors: [C.rubber, '#3c4166', C.steel, C.steel] }); };
    const arrowDown = (w, h) => [[0, -h / 2], [w / 2, 0], [w * 0.2, 0], [w * 0.2, h / 2], [-w * 0.2, h / 2], [-w * 0.2, 0], [-w / 2, 0]];
    /** What a roof has in common: light, with chevrons that run ahead and a bright line along both edges. */
    const roof = m => {
      m.box(1.8, 0.16, 14, 0, 1.84, -7, C.blue, { b: 0.05, top: C.deck, edge: 0.7 });
      for (const k of [-1, 1]) m.poly([[k * 0.84, 2.025, -0.1], [k * 0.72, 2.025, -0.1], [k * 0.72, 2.025, -13.9], [k * 0.84, 2.025, -13.9]], '#ffffff', { n: [0, 1, 0], glow: 0.6 });
      for (let i = 0; i < 6; i++) chevron(m, -1.3 - i * 2.25, 2.025, i / 6, '#2f8dff', 0.5);
    };
    const chevron = (m, z, y, at, color, w, rise = 0, glow = 0.55) => {
      m.code(CODE.CHASE, at);
      for (const k of [-1, 1]) m.poly([[0, y + rise * 0.55, z - 0.55], [0, y + rise * 0.12, z - 0.12], [k * w, y - rise * 0.38, z + 0.38], [k * w, y + rise * 0.05, z - 0.05]], color, { n: [0, 1, 0.01], glow });
      m.code(0);
    };
    const fan = (m, x, y, z, h) => FAN.forEach((col, i) => { const a = (1.5 - i) * 0.24; m.slab(round(h * 0.52, h, h * 0.1, 2), 0.04, x - Math.sin(a) * h * 0.72, y + Math.cos(a) * h * 0.72 - h * 0.7, z + i * 0.03, col, { rz: a, glow: 0.45 }); });
    const tails = (m, y, z, tall = 0.42) => { for (const k of [-1, 1]) { m.box(0.2, tall + 0.08, 0.06, k * 0.74, y - 0.04, z, C.black, { b: 0 }); m.box(0.14, tall, 0.06, k * 0.74, y, z + 0.03, C.tail, { b: 0.02, glow: 1, edge: 0.5 }); } };
    const bumper = (m, y, z) => { m.box(1.8, 0.24, 0.16, 0, y, z, C.cream, { b: 0.03 }); stripes(m, 1.72, 0.2, 0, y + 0.02, z + 0.085, C.red, 6, { glow: 0.3 }); };
    const tailHalos = (y, z) => [[-0.74, y, z, 0.75, '#ff2440'], [0.74, y, z, 0.75, '#ff2440']];
    const post = (m, x, h, z = 0) => { for (let i = 0; i < 6; i++) m.box(0.17, h / 6, 0.17, x, i * h / 6, z, i % 2 ? C.yellow : C.black, { b: 0 }); };

    // --- To jump over
    const barrier = [
      make(m => {                                   // road works: two striped planks and two lamps
        for (const k of [-1, 1]) {
          m.box(0.13, 1.08, 0.1, k * 0.62, 0, -0.16, C.steel, { b: 0.02, rx: 0.16 }).box(0.13, 1.08, 0.1, k * 0.62, 0, 0.2, C.steel, { b: 0.02, rx: -0.16 });
          m.box(0.42, 0.16, 1, k * 0.62, 0, 0, C.rubber, { b: 0.05 });
        }
        m.box(1.8, 0.42, 0.14, 0, 0.62, 0.14, C.cream, { b: 0.04, edge: 0.8 }); stripes(m, 1.74, 0.36, 0, 0.65, 0.215, C.orange, 4, { glow: 0.35 });
        m.box(1.8, 0.28, 0.12, 0, 0.22, 0.2, C.cream, { b: 0.03 }); stripes(m, 1.74, 0.23, 0, 0.245, 0.265, C.orange, 4, { glow: 0.25, dir: -1 });
        lampOn(m, -0.6, 1.03, 0.1, 0.16, CODE.BLINK_A); lampOn(m, 0.6, 1.03, 0.1, 0.16, CODE.BLINK_B);
      }),
      make(m => {                                   // a wall of red and white plastic, filled with water
        const cut = [[0.42, 0], [0.42, 0.24], [0.2, 0.5], [0.15, 1.04], [0.09, 1.1], [-0.09, 1.1], [-0.15, 1.04], [-0.2, 0.5], [-0.42, 0.24], [-0.42, 0]];
        [-0.6, 0, 0.6].forEach((x, i) => {
          const col = i % 2 ? C.cream : C.red;
          m.slab(cut.map(p => [p[0], p[1]]), 0.585, x, 0, 0, col, { ry: HALF_PI, b: 0.03, edge: 0.4 });
          m.poly([[x - 0.2, 0.62, 0.196], [x + 0.2, 0.62, 0.196], [x + 0.2, 0.92, 0.172], [x - 0.2, 0.92, 0.172]], i % 2 ? C.orange : C.white, { n: [0, 0.1, 1], glow: 0.35 });
        });
        lampOn(m, 0, 1.07, 0, 0.17, CODE.BLINK_A);
      }),
      make(m => {                                   // two crates of oranges, fallen off a stall
        for (const k of [-1, 1]) {
          m.box(0.86, 0.6, 0.8, k * 0.46, 0, 0, C.woodDark, { b: 0.02, top: '#6b3a1c', ry: k * 0.05 });
          for (let i = 0; i < 3; i++) m.box(0.88, 0.16, 0.84, k * 0.46, 0.03 + i * 0.21, 0, i === 1 ? C.wood : '#e39a52', { b: 0.025, edge: 0.5, ry: k * 0.05 });
          m.box(0.1, 0.66, 0.05, k * 0.82, 0, 0.42, C.woodDark, { b: 0 });
          for (const [x, z, y] of [[-0.24, 0.2, 0], [0.04, 0.24, 0.02], [0.27, 0.16, 0], [-0.1, -0.1, 0.04], [0.2, -0.14, 0], [0.02, 0.08, 0.2]]) m.ball(0.2, k * 0.46 + x, 0.74 + y, z, y > 0.1 ? '#ffa62b' : C.orange, { sides: 6, rings: 4 });
        }
        m.box(0.4, 0.3, 0.04, 0, 0.18, 0.46, C.cream, { b: 0.02 }); m.disc(0.1, 0.02, 0, 0.33, 0.48, C.orange, { sides: 8 });
      }),
      make(m => {                                   // three cones with a bar
        for (const x of [-0.62, 0, 0.62]) {
          m.box(0.56, 0.1, 0.56, x, 0, 0, C.deepred, { b: 0.03 });
          m.lathe([[0.23, 0.1], [0.185, 0.34], [0.142, 0.58], [0.1, 0.8], [0.055, 1.02], [0, 1.05]], x, 0, 0, C.orange, { sides: 9, colors: [C.orange, C.white, C.orange, C.white, C.orange] });
        }
        m.box(1.8, 0.2, 0.08, 0, 0.52, 0.24, C.yellow, { b: 0.02, edge: 0.8 }); stripes(m, 1.76, 0.17, 0, 0.535, 0.285, C.black, 6);
        for (const x of [-0.62, 0.62]) lampOn(m, x, 1, 0, 0.13, x < 0 ? CODE.BLINK_A : CODE.BLINK_B, '#ff5a2a');
      }),
    ];

    // --- The little road sweeper: goes from lane to lane and looks where it is going
    const slider = make(m => {
      m.box(1.5, 0.2, 1.2, 0, 0.14, -0.05, C.rubber, { b: 0.05 });
      m.box(1.66, 0.6, 1.24, 0, 0.3, -0.05, C.yellow, { b: 0.17, edge: 0.55 });
      m.box(1.3, 0.24, 0.9, 0, 0.84, -0.1, C.orange, { b: 0.1, edge: 0.5 });
      m.box(1.2, 0.4, 0.1, 0, 0.42, 0.56, C.black, { b: 0.05 });
      m.code(CODE.LOOK);
      for (const k of [-1, 1]) { m.disc(0.17, 0.05, k * 0.3, 0.63, 0.6, '#ffffff', { glow: 1, sides: 12 }); m.disc(0.075, 0.03, k * 0.3, 0.63, 0.645, '#1a1a33', { sides: 8 }); }
      m.code(0);
      for (const k of [-1, 1]) m.box(0.34, 0.07, 0.06, k * 0.3, 0.83, 0.62, C.black, { rz: -k * 0.32, b: 0 });      // cross brows
      stripes(m, 1.3, 0.13, 0, 0.17, 0.56, C.yellow, 5);
      for (const k of [-1, 1]) {
        m.code(CODE.BRUSH, k * 0.52, 0.66);
        for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, b = a + 0.62, x = k * 0.52, z = 0.66; m.poly([[x + Math.sin(a) * 0.12, 0.26, z + Math.cos(a) * 0.12], [x + Math.sin(a) * 0.42, 0.03, z + Math.cos(a) * 0.42], [x + Math.sin(b) * 0.42, 0.03, z + Math.cos(b) * 0.42], [x + Math.sin(b) * 0.12, 0.26, z + Math.cos(b) * 0.12]], i % 2 ? C.red : C.cream, { n: [0, 1, 0.2] }); }
        m.code(0).lathe([[0.14, 0.24], [0.14, 0.32], [0, 0.34]], k * 0.52, 0, 0.66, C.iron, { sides: 8 });
      }
      lampOn(m, 0, 1.06, -0.1, 0.17, CODE.BLINK_A, '#ff6a1f');
    });
    // The two lanes it goes between are marked on the road
    const track = make(m => {
      for (const z of [-0.95, 1.2]) for (let i = 0; i < 9; i++) m.poly([[-1.98 + i * 0.44, 0.02, z], [-1.98 + i * 0.44 + 0.27, 0.02, z], [-1.98 + i * 0.44 + 0.37, 0.02, z - 0.2], [-1.98 + i * 0.44 + 0.1, 0.02, z - 0.2]], C.yellow, { n: [0, 1, 0], glow: 0.7 });
      for (const k of [-1, 1]) for (const i of [0, 1]) for (const s of [-1, 1]) m.poly([[k * (1.75 - i * 0.4), 0.02, 0.1], [k * (1.57 - i * 0.4), 0.02, 0.1], [k * (1.27 - i * 0.4), 0.02, 0.1 + s * 0.62], [k * (1.45 - i * 0.4), 0.02, 0.1 + s * 0.62]], C.yellow, { n: [0, 1, 0], glow: 0.7 });
    });

    // --- Barrels: they lie across the road, their middle at 0
    const barrel = [
      spun(m => {
        const o = { rz: HALF_PI, sides: 12 };
        m.lathe([[0.43, -0.86], [0.52, -0.45], [0.55, 0], [0.52, 0.45], [0.43, 0.86]], 0, 0, 0, '#f08a35', { ...o, staves: '#a84d18', flat: true });
        for (const [a, r] of [[-0.8, 0.465], [-0.36, 0.55], [0.24, 0.55], [0.68, 0.49]]) m.lathe([[r, a], [r + 0.02, a + 0.06], [r, a + 0.13]], 0, 0, 0, '#ffd23c', { ...o, colors: ['#ffd23c', '#c98a14'] });
        for (const k of [-1, 1]) m.lathe([[0.42, 0], [0.38, -0.04], [0, -0.04]], k * 0.86, 0, 0, '#7a3a14', { rz: -k * HALF_PI, sides: 12, staves: '#8d4a1d' });
      }),
      spun(m => {                                   // an oil drum with a warning painted round it
        const o = { rz: HALF_PI, sides: 12, flat: true };
        m.lathe([[0.51, -0.86], [0.51, -0.34]], 0, 0, 0, C.red, { ...o, paint: (j, i) => (i % 6 === 0 ? '#ffffff' : 0) });
        m.lathe([[0.515, -0.3], [0.515, 0.3]], 0, 0, 0, C.yellow, { ...o, staves: C.black });
        m.lathe([[0.51, 0.34], [0.51, 0.86]], 0, 0, 0, C.red, { ...o, paint: (j, i) => (i % 6 === 3 ? '#ffffff' : 0) });
        for (const a of [-0.88, -0.36, 0.28, 0.8]) m.lathe([[0.5, a], [0.555, a + 0.02], [0.555, a + 0.07], [0.5, a + 0.09]], 0, 0, 0, '#ff6b5e', { rz: HALF_PI, sides: 12 });
        for (const k of [-1, 1]) m.lathe([[0.5, 0], [0.46, -0.05], [0, -0.05]], k * 0.88, 0, 0, C.deepred, { rz: -k * HALF_PI, sides: 12 });
      }),
    ];

    // --- Too high to jump: always with the no-entry sign
    const wall = [
      make(m => {                                   // a delivery that nobody took in
        m.box(1.8, 0.1, 1.1, 0, 0.08, 0, C.wood, { b: 0.02 }); for (const x of [-0.75, 0, 0.75]) m.box(0.2, 0.1, 1.05, x, 0, 0, C.woodDark, { b: 0 });
        const parcel = (w, h, d, x, y, col, tape, ry) => { m.box(w, h, d, x, y, 0, col, { b: 0.05, ry, edge: 0.45 }); m.box(w * 0.16, h + 0.01, d + 0.03, x, y + 0.005, 0, tape, { b: 0, ry }); };
        parcel(1.74, 1.02, 1, 0, 0.18, '#e2502f', '#ffd28a', 0); parcel(0.86, 0.96, 0.92, -0.45, 1.2, '#f48a2c', '#fff0cf', 0.05); parcel(0.84, 0.96, 0.9, 0.46, 1.2, '#d23a55', '#ffd28a', -0.04);
        parcel(1.5, 0.82, 0.86, 0.04, 2.16, '#ff7a35', '#fff0cf', -0.06); parcel(0.9, 0.6, 0.7, -0.14, 2.98, '#e2404a', '#ffe08a', 0.16);
        noEntry(m, 0, 1.72, 0.52, 0.66);
      }),
      make(m => {                                   // bricks, with a striped cap
        m.box(1.8, 3.26, 0.7, 0, 0, 0, '#8d2b2a', { b: 0.03 });
        for (let r = 0; r < 9; r++) for (let i = 0; i < 4; i++) {
          const x0 = Math.max(-0.88, -0.88 + (i - (r % 2 ? 0.5 : 0)) * 0.6), x1 = Math.min(0.88, -0.88 + (i + 1 - (r % 2 ? 0.5 : 0)) * 0.6 - 0.05), y = 0.04 + r * 0.36;
          if (x1 - x0 > 0.08) m.poly([[x0, y, 0.37], [x1, y, 0.37], [x1, y + 0.31, 0.37], [x0, y + 0.31, 0.37]], ['#dd4a35', '#c93b31', '#ee6240', '#d24434'][(r * 3 + i * 5) % 4], { n: [0, 0, 1] });
        }
        m.box(1.88, 0.34, 0.86, 0, 3.26, 0, C.yellow, { b: 0.05, edge: 0.7 }); stripes(m, 1.8, 0.28, 0, 3.29, 0.44, C.black, 5);
        noEntry(m, 0, 1.95, 0.37, 0.7);
      }),
      make(m => {                                   // a board of lamps that says no
        m.box(1.72, 1.06, 0.9, 0, 0.08, -0.1, C.orange, { b: 0.1, edge: 0.6 }); for (let i = 0; i < 3; i++) m.box(1.1, 0.09, 0.04, 0, 0.36 + i * 0.2, 0.36, C.deepred, { b: 0 }); for (const k of [-1, 1]) wheel(m, k * 0.88, 0.05, 0.27);
        m.box(1.8, 2.5, 0.24, 0, 1.1, 0, C.yellow, { b: 0.07, edge: 0.7 }); m.box(1.52, 2.02, 0.04, 0, 1.46, 0.12, '#191a30', { b: 0 }); stripes(m, 1.7, 0.24, 0, 1.17, 0.125, C.black, 5);
        m.code(CODE.PULSE); for (const k of [-1, 1]) for (let i = -2; i <= 2; i++) if (i || k > 0) m.disc(0.2, 0.05, i * 0.27, 2.47 + i * k * 0.37, 0.14, '#ff3b30', { sides: 8, glow: 1, dome: 0.03 });
        m.code(0); lampOn(m, -0.6, 3.58, 0, 0.14, CODE.BLINK_A); lampOn(m, 0.6, 3.58, 0, 0.14, CODE.BLINK_B);
      }),
    ];

    // --- To slide under: posts like a door, the lower edge a bright line, arrows that run down
    const lip = m => m.box(1.62, 0.11, 0.42, 0, 1.3, 0, '#fff08a', { b: 0.02, glow: 0.95 });
    const downs = (m, y, z, color, n = 2, w = 0.62) => { for (let i = 0; i < n; i++) m.code(CODE.CHASE, 1 - i / n).slab(arrowDown(w, 0.8), 0.05, (i - (n - 1) / 2) * 0.82, y, z, color, { glow: 0.95 }); m.code(0); };
    const beam = [
      make(m => {                                   // a girder with a board on it
        for (const k of [-1, 1]) { post(m, k * 0.86, 3.3); m.box(0.4, 0.12, 0.6, k * 0.86, 0, 0, C.iron, { b: 0.03 }); }
        lip(m); m.box(1.66, 0.62, 0.4, 0, 1.42, 0, C.yellow, { b: 0.05, edge: 0.7 }); stripes(m, 1.6, 0.54, 0, 1.46, 0.205, C.black, 4);
        m.box(1.8, 1.24, 0.24, 0, 2.12, 0, C.red, { b: 0.07, edge: 0.6 }); m.box(1.6, 1.02, 0.05, 0, 2.23, 0.11, '#1d1a38', { b: 0 }); downs(m, 2.74, 0.16, '#ffc21f');
      }),
      make(m => {                                   // a shop's cloth, hanging low
        for (const k of [-1, 1]) { m.box(0.14, 3.3, 0.14, k * 0.86, 0, 0, C.cream, { b: 0.03 }); m.ball(0.14, k * 0.86, 3.38, 0, C.lamp, { glow: 1, sides: 6 }); m.box(0.36, 0.14, 0.5, k * 0.86, 0, 0, C.deepred, { b: 0.03 }); }
        m.lathe([[0.11, -0.95], [0.11, 0.95], [0, 0.95]], 0, 3.2, 0, C.wood, { rz: HALF_PI, sides: 8 });
        for (let i = 0; i < 6; i++) {
          const x0 = -0.8 + i * 1.6 / 6, x1 = x0 + 1.6 / 6, col = i % 2 ? C.cream : C.orange, xm = (x0 + x1) / 2;
          m.poly([[x0, 1.52, 0.2], [x1, 1.52, 0.2], [x1, 3.2, 0.1], [x0, 3.2, 0.1]], col, { n: [0, 0.1, 1] });
          m.poly([[x0, 1.52, 0.2], [xm, 1.32, 0.21], [x1, 1.52, 0.2]], col, { n: [0, 0, 1], glow: 0.3 });
        }
        m.box(1.62, 0.09, 0.05, 0, 1.52, 0.2, '#fff08a', { b: 0, glow: 0.95 });
        m.disc(0.66, 0.05, 0, 2.38, 0.17, C.red, { sides: 16, b: 0.08 }); m.code(CODE.PULSE).slab(arrowDown(0.8, 0.86), 0.06, 0, 2.38, 0.25, '#ffe14d', { glow: 0.95 }).code(0);
      }),
      make(m => {                                   // a shutter, half down
        for (const k of [-1, 1]) m.box(0.18, 3, 0.34, k * 0.84, 0, 0, C.orange, { b: 0.04, edge: 0.6 });
        m.box(1.86, 0.6, 0.62, 0, 2.86, 0, C.red, { b: 0.13, edge: 0.6 });
        for (let i = 0; i < 4; i++) m.box(1.5, 0.27, 0.12, 0, 1.76 + i * 0.28, 0.02, i % 2 ? '#ff8a4a' : '#f4743a', { b: 0.05, edge: 0.6 });
        m.box(1.54, 0.36, 0.2, 0, 1.41, 0.02, C.yellow, { b: 0.03 }); stripes(m, 1.5, 0.3, 0, 1.44, 0.125, C.black, 4); lip(m);
        downs(m, 2.32, 0.14, '#ffe14d');
        lampOn(m, -0.55, 3.42, 0, 0.13, CODE.BLINK_A); lampOn(m, 0.55, 3.42, 0, 0.13, CODE.BLINK_B);
      }),
    ];

    // --- To run on
    const truck = [
      make(m => {                                   // the parcel van
        m.box(1.5, 0.4, 13.4, 0, 0.2, -7, C.rubber, { b: 0 });
        m.box(1.8, 1.42, 10, 0, 0.44, -5.02, C.blue, { b: 0.1 }); m.box(1.76, 1.4, 3.7, 0, 0.44, -12.1, C.cream, { b: 0.14 });
        for (const k of [-1, 1]) { m.box(0.03, 0.2, 9.7, k * 0.905, 0.78, -5, C.white, { b: 0 }); m.box(0.02, 0.1, 9.7, k * 0.905, 0.62, -5, C.lamp, { b: 0 }); m.box(0.03, 0.6, 1.5, k * 0.885, 1.12, -12.4, C.glass, { b: 0 }); for (const z of [-1.8, -3, -11.6]) wheel(m, k * 0.86, z); }
        for (const k of [-1, 1]) { m.box(0.82, 1.2, 0.05, k * 0.425, 0.56, 0, '#4a9bff', { b: 0.03, edge: 0.6 }); m.box(0.05, 0.34, 0.06, k * 0.09, 0.62, 0.03, C.white, { b: 0 }); }
        fan(m, 0, 1.4, 0.06, 0.6); tails(m, 0.62, 0.03, 0.46); bumper(m, 0.24, 0.06); roof(m);
      }),
      make(m => {                                   // the night bus to 5:45
        m.box(1.5, 0.4, 13.4, 0, 0.16, -7, C.rubber, { b: 0 });
        m.box(1.8, 1.56, 13.96, 0, 0.32, -7, '#1f6fe5', { b: 0.14 });
        for (const k of [-1, 1]) {
          m.box(0.02, 0.14, 13.6, k * 0.905, 0.86, -7, '#8fe0ff', { b: 0 });
          for (let i = 0; i < 8; i++) m.box(0.03, 0.56, 1.36, k * 0.895, 1.14, -1.1 - i * 1.68, C.warm, { b: 0, glow: 0.8 });
          for (const z of [-2.6, -11]) wheel(m, k * 0.86, z, 0.42);
        }
        m.box(1.5, 0.36, 0.04, 0, 1.46, 0, '#14142c', { b: 0 }); m.text('5:45', 0.24, 0, 1.52, 0.03, C.amber, { glow: 1, d: 0, t: 0.032 });
        m.box(1.34, 0.4, 0.05, 0, 1.0, 0, C.warm, { b: 0.05, glow: 0.75 }); for (const x of [-0.36, 0.34]) { m.disc(0.12, 0.01, x, 1.2, 0.03, '#7a4a4a', { sides: 8 }); m.box(0.32, 0.12, 0.01, x, 1.0, 0.03, '#7a4a4a', { b: 0 }); }
        for (let i = 0; i < 3; i++) m.box(0.8, 0.05, 0.03, 0, 0.62 + i * 0.1, 0.01, '#174ea8', { b: 0 });
        tails(m, 0.6, 0.02, 0.3); bumper(m, 0.28, 0.06); roof(m);
      }),
      make(m => {                                   // a container on a trailer
        m.box(1.8, 0.16, 13.9, 0, 0.6, -7, C.iron, { b: 0.03, top: '#8f9ac4' }); m.box(0.9, 0.3, 13, 0, 0.32, -7, C.rubber, { b: 0 });
        for (const k of [-1, 1]) { for (const z of [-1.4, -2.5, -10.6, -12.6]) wheel(m, k * 0.86, z, 0.36); for (let i = 0; i < 14; i++) m.box(0.09, 0.98, 0.42, k * 0.86, 0.8, -0.55 - i * 0.98, '#7fa0ff', { b: 0 }); }
        m.box(1.68, 1.08, 13.8, 0, 0.77, -7, '#3d5ce8', { b: 0 });
        for (const k of [-1, 1]) { m.box(0.8, 0.98, 0.06, k * 0.42, 0.8, 0, '#5a7bff', { b: 0.04, edge: 0.6 }); for (const x of [0.24, 0.58]) m.box(0.05, 1.02, 0.07, k * x, 0.79, 0.05, C.white, { b: 0 }); }
        m.box(0.5, 0.22, 0.03, 0, 1.34, 0.09, C.yellow, { b: 0 });
        tails(m, 0.86, 0.03, 0.34); bumper(m, 0.42, 0.08); roof(m);
      }),
    ];
    const ramp = [make(m => {
      const Y = z => 0.05 + (-z / 5) * 1.95, U = [0, 1, 0.42];
      m.poly([[-0.9, 0.05, 0], [0.9, 0.05, 0], [0.9, 2, -5], [-0.9, 2, -5]], '#3f94ff', { n: U });
      m.poly([[-0.9, 0, 0.06], [0.9, 0, 0.06], [0.9, 0.06, 0], [-0.9, 0.06, 0]], '#ffffff', { n: [0, 0.6, 0.8], glow: 0.6 });
      for (const k of [-1, 1]) {
        m.poly([[k * 0.9, 0, 0], [k * 0.9, 0.05, 0], [k * 0.9, 2, -5], [k * 0.9, 0, -5]], C.blueDark, { n: [k, 0, 0.1] });
        m.poly([[k * 0.906, 0.12, -1.4], [k * 0.906, Y(-1.4) - 0.16, -1.4], [k * 0.906, Y(-4.7) - 0.16, -4.7], [k * 0.906, 0.12, -4.7]], '#3e7ff0', { n: [k, 0, 0.1] });
        m.poly([[k * 0.9, 0.07, 0], [k * 0.76, 0.07, 0], [k * 0.76, 2.02, -5], [k * 0.9, 2.02, -5]], '#ffffff', { n: U, glow: 0.65 });
      }
      for (let i = 0; i < 4; i++) { const z = -0.65 - i * 1.18; chevron(m, z, Y(z) + 0.035, i / 4, '#8fe8ff', 0.62, 0.39, 1); }
    })];

    // --- To bounce on
    const trampoline = [make(m => {
      const o = { sides: 14, sz: 1.08 };
      for (const [x, z] of [[-0.6, 0.66], [0.6, 0.66], [-0.6, -0.66], [0.6, -0.66]]) m.box(0.12, 0.26, 0.12, x, 0, z, C.steel, { b: 0 });
      m.lathe([[0.9, 0.16], [0.94, 0.26], [0.88, 0.36], [0.7, 0.35]], 0, 0, 0, C.green, { ...o, colors: [C.greenDark, C.green, '#7dffb0'] });
      m.lathe([[0.7, 0.33], [0, 0.31]], 0, 0, 0, '#14324a', o);
      m.code(CODE.PULSE).lathe([[0.54, 0.34], [0.42, 0.34]], 0, 0, 0, '#4dffa0', { ...o, glow: 0.95 }).lathe([[0.22, 0.34], [0, 0.34]], 0, 0, 0, '#4dffa0', { ...o, glow: 0.95 });
      m.code(CODE.FLOAT);
      const up = [[0, 0.42], [0.56, -0.12], [0.56, -0.42], [0, 0.1], [-0.56, -0.42], [-0.56, -0.12]];
      m.slab(up, 0.14, 0, 1.12, 0, '#3dff90', { glow: 0.95, face: '#1fe874' }).slab(up, 0.14, 0, 1.72, 0, '#3dff90', { glow: 0.95, face: '#4cff9a' });
    })];

    // --- The night tram: a friendly face, but do not stand in its way
    const tram = [make(m => {
      m.box(1.6, 0.4, 15.4, 0, 0.12, -8, C.rubber, { b: 0.05 });
      m.box(1.8, 1.32, 15.96, 0, 0.36, -8, C.red, { b: 0.2, edge: 0.45 }); m.box(1.84, 0.13, 15.6, 0, 1.56, -8, C.lamp, { b: 0.03 });
      m.box(1.72, 1.24, 15.8, 0, 1.66, -8, C.cream, { b: 0.16 }); m.box(1.84, 0.3, 15.9, 0, 2.82, -8, C.deepred, { b: 0.11, edge: 0.5 }); m.box(1.2, 0.26, 13, 0, 3.1, -8, C.cream, { b: 0.08, top: '#ffd9a8' });
      for (const k of [-1, 1]) for (let i = 0; i < 9; i++) { const z = -0.7 - i * 1.67; m.poly([[k * 0.866, 1.86, z], [k * 0.866, 1.86, z - 1.3], [k * 0.866, 2.62, z - 1.3], [k * 0.866, 2.62, z]], C.warm, { n: [k, 0, 0], glow: 0.85 }); }
      // The face: two big windows are the eyes, with lids; the lamp is the nose; the bumper smiles
      for (const k of [-1, 1]) {
        m.slab(round(0.72, 0.8, 0.2), 0.06, k * 0.41, 2.24, 0, '#ffffff', { glow: 0.85, b: 0.02 });
        m.disc(0.2, 0.03, k * 0.35, 2.16, 0.04, '#23264d', { sides: 12 }); m.disc(0.07, 0.02, k * 0.35 - 0.07, 2.25, 0.07, '#ffffff', { sides: 6, glow: 1 });
        m.box(0.76, 0.24, 0.12, k * 0.41, 2.46, 0.02, C.deepred, { b: 0.04, rz: -k * 0.14 });
        m.code(CODE.HEAD).disc(0.24, 0.08, k * 0.6, 1.1, 0.02, '#fff4c4', { glow: 1, sides: 10, dome: 0.03 }).code(0).lathe([[0.3, 0], [0.3, 0.1], [0.23, 0.1]], k * 0.6, 1.1, 0, C.lamp, { rx: HALF_PI, sides: 12 });
      }
      m.disc(0.2, 0.09, 0, 1.24, 0.02, C.lamp, { sides: 10 }); m.disc(0.12, 0.03, 0, 1.24, 0.1, C.navy, { sides: 8 });
      m.line(arc(0, 1.42, 0.86, 0.82, 214, 326, 10), 0.07, 0.12, 0, 0, 0.02, C.cream);
      m.box(1.76, 0.22, 0.24, 0, 0.16, 0.02, C.yellow, { b: 0.05 }); stripes(m, 1.68, 0.17, 0, 0.185, 0.145, C.black, 6);
      m.box(1.1, 0.34, 0.2, 0, 2.86, 0, '#14142c', { b: 0.04 }); m.text('5:45', 0.2, 0, 2.93, 0.11, C.amber, { glow: 1, d: 0, t: 0.028 });
      lampOn(m, -0.66, 3.1, -0.3, 0.13, CODE.BLINK_A, '#ff3b30'); lampOn(m, 0.66, 3.1, -0.3, 0.13, CODE.BLINK_B, '#ff3b30');
    })];
    // Its light on the road ahead, and the rails that say which lane it comes along
    const cone = (() => {
      const m = model(THREE), L = 17, row = [[-1.5, 0], [-0.62, 1], [0.62, 1], [1.5, 0]], at = i => i / 5, mix = (k, i) => { const v = Math.pow(1 - at(i), 1.3) * k * 0.72; return '#' + [255, 200, 96].map(c => Math.round(c * v).toString(16).padStart(2, '0')).join(''); };
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
        const p = (c, n) => [c[0] * (0.62 + at(n) * 0.5), 0.05, 0.2 + at(n) * L];
        m.poly([p(row[j], i), p(row[j + 1], i), p(row[j + 1], i + 1), p(row[j], i + 1)], [mix(row[j][1], i), mix(row[j + 1][1], i), mix(row[j + 1][1], i + 1), mix(row[j][1], i + 1)], { n: [0, 1, 0], light: false });
      }
      return m;
    })();
    const rails = make(m => { for (const k of [-1, 1]) for (let i = 0; i < 6; i++) { const z = 26 - i * 5, a = i === 0 ? 0.01 : 0.06, x = k * 0.62; m.poly([[x - a, 0.02, z], [x + a, 0.02, z], [x + 0.06, 0.02, z - 5], [x - 0.06, 0.02, z - 5]], '#ffd9a0', { n: [0, 1, 0], glow: 0.5 }); } });

    // --- To pick up
    const gem = [spun(m => {
      const o = { flat: true, sides: 8, glow: 0.6 };
      m.lathe([[0, -0.62], [0.52, 0.12]], 0, 0, 0, '#0a78ee', { ...o, staves: '#16a2ff' });
      m.lathe([[0.52, 0.12], [0.52, 0.18], [0.32, 0.42]], 0, 0, 0, '#1fb0ff', { ...o, colors: ['#c9f6ff', '#1fb0ff'], staves: '#5fd2ff' });
      m.lathe([[0.32, 0.42], [0, 0.42]], 0, 0, 0, '#8fe4ff', { ...o, glow: 0.6 });
    })];
    const letter = [...'HOURS'].map((k, i) => {
      const col = FAN[i % 4];
      return spun(m => {
        m.slab(round(1.36, 1.86, 0.24), 0.2, 0, 0, 0, '#ffffff', { b: 0.05, glow: 0.6 });
        m.slab(round(1.14, 1.64, 0.17), 0.04, 0, 0, 0.1, col, { b: 0, glow: 0.7 });
        m.text(k, 0.98, 0, -0.49, 0.11, '#0b1530', { t: 0.125, d: 0.06, face: '#101d46' });
      });
    });
    const shield = [[0, -0.66], [0.3, -0.44], [0.5, -0.12], [0.55, 0.42], [0.28, 0.46], [0, 0.6], [-0.28, 0.46], [-0.55, 0.42], [-0.5, -0.12], [-0.3, -0.44]], grow = (p, k) => p.map(q => [q[0] * k, q[1] * k]);
    const power = {
      shield: spun(m => { m.slab(shield, 0.2, 0, 0, 0, '#ffffff', { b: 0.05, glow: 0.6 }); m.slab(grow(shield, 0.8), 0.05, 0, 0, 0.11, '#8b5cf6', { glow: 0.6 }); m.line([[-0.24, 0.02], [-0.06, -0.18], [0.27, 0.22]], 0.075, 0.05, 0, 0, 0.13, '#ffffff', { glow: 0.9 }); }),
      jet: spun(m => {
        for (const k of [-1, 1]) {
          m.lathe([[0.17, -0.34], [0.27, -0.26], [0.27, 0.2], [0.17, 0.42], [0, 0.54]], k * 0.31, 0.12, 0, '#ffffff', { sides: 10, colors: ['#5b32c4', '#ffffff', '#9b6cff', '#9b6cff'], glow: 0.35 });
          m.code(CODE.FLAME, 0.25).lathe([[0, -0.74], [0.19, -0.3], [0, -0.26]], k * 0.31, 0.12, 0, '#ffb021', { sides: 8, glow: 1, colors: ['#ff7a1a', '#ffe27a'] }).code(0);
        }
        m.box(0.3, 0.42, 0.24, 0, -0.14, 0, '#8b5cf6', { b: 0.05, glow: 0.35 }); m.box(0.9, 0.09, 0.3, 0, 0.06, 0, '#5b32c4', { b: 0, glow: 0.3 });
      }),
      magnet: spun(m => {
        const bow = arc(0, 0.12, 0.36, 0.36, 0, 180, 10);
        m.line([[0.36, -0.2], ...bow, [-0.36, -0.2]], 0.19, 0.24, 0, 0, -0.12, '#8b5cf6', { glow: 0.4, face: '#a47bff' });
        for (const k of [-1, 1]) m.box(0.38, 0.26, 0.26, k * 0.36, -0.58, 0, '#ffffff', { b: 0.03, glow: 0.75 });
        for (const k of [-1, 1]) m.line([[0, 0.1], [0.05, 0], [-0.05, -0.04], [0, -0.14]], 0.03, 0.05, k * 0.36, -0.74, 0, '#ffe14d', { glow: 1 });
      }),
    };
    // The bubble round a power: bright at its rim only
    const bubble = (() => {
      const m = model(THREE), R = 1, grey = v => '#' + [168, 130, 255].map(c => Math.round(Math.min(255, c * v)).toString(16).padStart(2, '0')).join('');
      const ring = (r0, r1, v0, v1, n = 20) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, p = (r, t) => [Math.sin(t) * r, Math.cos(t) * r, 0]; m.poly([p(r0, a), p(r0, b), p(r1, b), p(r1, a)], [grey(v0), grey(v0), grey(v1), grey(v1)], { n: [0, 0, 1], light: false }); } };
      ring(0.62 * R, 0.93 * R, 0.02, 0.6); ring(0.93 * R, R, 1.1, 0.9); ring(R, 1.12 * R, 0.45, 0);
      for (let i = 0; i < 5; i++) { const a = -0.95 + i * 0.13, b = a + 0.13, p = (r, t) => [Math.sin(t) * r, Math.cos(t) * r, 0]; m.poly([p(0.72, a), p(0.72, b), p(0.84, b), p(0.84, a)], '#ffffff', { n: [0, 0, 1], light: false }); }
      return m;
    })();

    // --- The finish: two towers and a banner high above the road
    const W = kit.HALF + 1.7, finish = [make(m => {
      for (const k of [-1, 1]) {
        const x = k * W;
        m.box(2, 0.5, 2, x, 0, 0, C.navy, { b: 0.1, top: '#4257a8' });
        for (let i = 0; i < 4; i++) { m.box(1.44, 2.6, 1.44, x, 0.5 + i * 2.72, 0, FAN[k < 0 ? i : 3 - i], { b: 0.16, edge: 0.6 }); m.box(1.6, 0.16, 1.6, x, 3.08 + i * 2.72, 0, C.white, { b: 0.04, glow: 0.35 }); }
        m.box(0.5, 10.5, 0.1, x, 0.7, 0.8, C.navy, { b: 0.02 });
        for (let i = 0; i < 12; i++) m.code(CODE.CHASE, 1 - i / 6 % 1).ball(0.15, x, 1.1 + i * 0.86, 0.88, '#ffffff', { glow: 1, sides: 6, rings: 3 }).code(0);
        m.box(2, 0.44, 2, x, 11.36, 0, C.navy, { b: 0.1, top: '#4257a8' }); fan(m, x, 13.0, 0.3, 1.7);
        for (let i = 0; i < 4; i++) { const f = n => { const t = n / 4; return [x + k * (0.5 + t * 2.3), t]; }; const [x0, t0] = f(i), [x1, t1] = f(i + 1); for (let r = 0; r < 3; r++) m.code(CODE.FLAG, t0 + 0.12).poly([[x0, 9 + r * 0.5, 0.1], [x1, 9 + r * 0.5, 0.1], [x1, 9.5 + r * 0.5, 0.1], [x0, 9.5 + r * 0.5, 0.1]], (i + r) % 2 ? '#ffffff' : '#1a1a33', { n: [0, 0, 1], glow: 0.3 }); }
        m.code(0);
      }
      const H = W - 0.72, Y = 9.7, n = 22, s = H * 2 / n;
      m.box(H * 2, 3.1, 0.5, 0, Y, 0, '#16235c', { b: 0.08, edge: 0.6 });
      for (const [y, off] of [[Y + 0.06, 0], [Y + 2.42, 1]]) for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) { const x = -H + i * s, a = y + r * 0.31; m.poly([[x, a, 0.27], [x + s, a, 0.27], [x + s, a + 0.31, 0.27], [x, a + 0.31, 0.27]], (i + r + off) % 2 ? '#ffffff' : '#101024', { n: [0, 0, 1], glow: 0.4 }); }
      m.text('FINISH', 1.22, 0, Y + 0.95, 0.27, '#ff9d1f', { glow: 0.95, t: 0.15, d: 0.2, face: '#ffe45c' });
      // The sun comes up behind the banner
      m.slab([[-2.1, 0], ...arc(0, 0, 1.75, 1.75, 0, 180, 14).reverse().reverse(), [-1.75, 0]].slice(1), 0.2, 0, Y + 3.1, -0.05, '#ffb327', { glow: 0.95, face: '#ffd84a' });
      for (let i = 0; i < 9; i++) { const a = (i + 0.5) / 9 * Math.PI, w = 0.09, p = (r, d) => [Math.cos(a + d) * r, Y + 3.1 + Math.sin(a + d) * r, 0]; m.code(CODE.CHASE, i / 9).poly([p(1.95, -w), p(1.95, w), p(2.75, w * 0.3), p(2.75, -w * 0.3)], '#ffe27a', { n: [0, 0, 1], glow: 1 }); }
      m.code(0);
    })];
    const line = make(m => { const n = 14, s = kit.HALF * 2 / n; for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) m.poly([[-kit.HALF + i * s, 0.02, 0.9 - r * 0.75], [-kit.HALF + (i + 1) * s, 0.02, 0.9 - r * 0.75], [-kit.HALF + (i + 1) * s, 0.02, 0.15 - r * 0.75], [-kit.HALF + i * s, 0.02, 0.15 - r * 0.75]], (i + r) % 2 ? '#ffffff' : '#15152b', { n: [0, 1, 0], glow: 0.4 }); });

    const list = (a, f) => a.map((m, i) => ({ m, ...f(i) }));
    const A = CODE.BLINK_A, B = CODE.BLINK_B, Y = '#ffb52e', side = (y, z, s, c = Y) => [[-0.6, y, z, s, c, A], [0.6, y, z, s, c, B]];
    return {
      barrier: list(barrier, i => ({ shadow: [0.86, 0.42, 0, 0.62], halos: [side(1.24, 0.1, 0.62), [[0, 1.28, 0, 0.7, Y, A]], [], side(1.16, 0, 0.5, '#ff5a2a')][i] })),
      slider: [{ m: slider, decal: track, shadow: [0.78, 0.6, 0, 0.62], halos: [[0, 1.27, -0.1, 0.8, '#ff5a1f', A], [0, 0.63, 0.7, 0.75, '#6f7f9a']] }],
      barrel: list(barrel, () => ({ turns: true, shadow: [0.8, 0.28, 0, 0.62] })),
      wall: list(wall, i => ({ shadow: [0.86, 0.5, 0, 0.66], halos: i === 2 ? [[0, 2.45, 0.25, 1.7, '#8a1512'], ...side(3.76, 0, 0.55)] : [] })),
      beam: list(beam, i => ({ shadow: [0.9, 0.2, 0, 0.5], halos: i === 2 ? side(3.58, 0, 0.5) : i === 1 ? [[-0.86, 3.4, 0, 0.6, Y], [0.86, 3.4, 0, 0.6, Y]] : [] })),
      truck: list(truck, () => ({ shadow: [0.88, 6.9, -7, 0.66], halos: tailHalos(0.82, 0.12) })),
      ramp: list(ramp, () => ({ shadow: [0.88, 2.4, -2.5, 0.6], halos: [] })),
      trampoline: list(trampoline, () => ({ shadow: [0.72, 0.8, 0, 0.6], halos: [[0, 0.6, 0.2, 1.15, '#0c7a40']] })),
      tram: list(tram, () => ({ decal: rails, add: cone, shadow: [0.88, 7.9, -8, 0.68], halos: [[-0.6, 1.1, 0.16, 1.25, '#ffdf9a', CODE.HEAD], [0.6, 1.1, 0.16, 1.25, '#ffdf9a', CODE.HEAD], [-0.66, 3.28, -0.2, 0.55, '#ff3030', A], [0.66, 3.28, -0.2, 0.55, '#ff3030', B]] })),
      gem: list(gem, () => ({ jewel: true, halos: [] })),
      letter: list(letter, i => ({ turns: true, halos: [[0, 0, -0.75, 1.9, FAN[i % 4]]] })),
      power: ['shield', 'jet', 'magnet'].map(k => ({ m: power[k], turns: true, add: bubble, halos: [[0, 0, -0.2, 1.7, '#5a35c8']] })),
      finish: list(finish, () => ({ decal: line, halos: [[0, 13.2, -0.4, 5, '#a8601c']] })),
    };
  }
  window.SH_RUNNER_MODELS = { build, POWERS: ['shield', 'jet', 'magnet'] };
})();
