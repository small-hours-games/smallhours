// Midnight Runner: the Night Market, the first district. An old-town shopping street at midnight: two unbroken rows
// of narrow houses with real shops in them, stalls, lanterns, people who cheer, cats.
//
// Four draw calls: `walls` (houses, no picture), `pics` (everything that comes out of the one atlas: shop windows,
// signs, windows, paving), `props` (small things; some of them move, by the shader) and `glows` (halos and steam).
// All warm light on walls and paving is worked out once, per corner, in bake(): it costs the TV nothing.
//
// A place on a house is written as (a, y, o): a = metres along the front from its near end, y = up,
// o = metres out from the front towards the road. side() turns that into x, y, z for the left or the right row.
(function () {
  'use strict';

  const LONG = 156, BACK = 18;            // the street repeats after this; it wraps this far behind the runners
  const LAMP_EVERY = 19.5;
  const AW = 2048, AH = 1024;             // the atlas
  const FONT = 'Fredoka, "Baloo 2", system-ui, sans-serif';

  // ---- The atlas -------------------------------------------------------------------------------------------------
  // Each shop: name, board (colour of the name board and the frame), ink, awning (two colours), light (what falls out on the pavement)
  const SHOPS = [
    { id: 'bakery', name: 'Moon Bakery', board: '#7a3b2a', ink: '#ffe3a8', awning: ['#e8604c', '#fff1dc'], light: [1.5, 0.95, 0.42] },
    { id: 'records', name: 'B-Side Records', board: '#3b2a68', ink: '#ffb3c4', awning: ['#7c5cd6', '#efe6ff'], light: [1.3, 0.62, 1.0] },
    { id: 'ramen', name: 'Noodle Owl', board: '#8a2430', ink: '#ffe9b8', awning: ['#c93a3f', '#c93a3f'], light: [1.6, 0.85, 0.36] },
    { id: 'flowers', name: 'Night Bloom', board: '#1f5a4c', ink: '#ffd9e6', awning: ['#3fa77f', '#f4fff0'], light: [1.2, 1.05, 0.62] },
    { id: 'arcade', name: 'Small Hours Arcade', board: '#141c46', ink: '#7fdcff', awning: ['#2d7fc4', '#1d3f8a'], light: [0.5, 0.85, 1.5] },
    { id: 'books', name: 'Dog-Ear Books', board: '#1f4a5e', ink: '#ffe9c2', awning: ['#2f7f8c', '#f3ead2'], light: [1.5, 1.0, 0.5] },
    { id: 'tea', name: 'Tea & Tales', board: '#4d5a2b', ink: '#f7f3cf', awning: ['#93a84a', '#fbf7df'], light: [1.4, 1.05, 0.5] },
    { id: 'robots', name: 'Fix-a-Bot', board: '#b0602a', ink: '#fff0d0', awning: ['#f0923c', '#fff0d6'], light: [0.9, 1.15, 1.05] },
    { id: 'hats', name: 'Mad for Hats', board: '#5d2a55', ink: '#ffd7f2', awning: ['#c05a9e', '#fff0f8'], light: [1.5, 0.85, 0.75] },
    { id: 'sweets', name: 'Sugar Rush', board: '#a83a66', ink: '#fff4d9', awning: ['#f07fa6', '#fff6ee'], light: [1.6, 0.8, 0.8] },
  ];
  const at = (x, y, w, h, pad = 2) => { const r = [(x + pad) / AW, 1 - (y + h - pad) / AH, (x + w - pad) / AW, 1 - (y + pad) / AH]; r.px = [x, y, w, h]; return r; };
  const R = {
    shop: SHOPS.map((_, i) => at((i % 5) * 408, Math.floor(i / 5) * 200, 408, 200)),
    board: SHOPS.map((_, i) => at((i % 5) * 408, 400 + Math.floor(i / 5) * 64, 408, 64)),
    paving: at(0, 528, 256, 256, 0),
    window: [...Array(12)].map((_, i) => at(256 + i * 112, 528, 112, 160)),
    goods: [...Array(6)].map((_, i) => at(256 + i * 200, 688, 200, 96)),
    arch: at(1600, 528, 224, 256),
    door: at(1824, 528, 128, 256),
    sign: SHOPS.map((_, i) => at(i * 160, 784, 160, 160)),
    tall: [...Array(5)].map((_, i) => at(1600 + i * 88, 784, 88, 240)),
    poster: [...Array(8)].map((_, i) => at(i * 64, 944, 64, 80)),
    mural: at(512, 944, 320, 80),
  };

  const rr = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
  const box = (c, col, x, y, w, h, r) => { c.fillStyle = col; if (r) { rr(c, x, y, w, h, r); c.fill(); } else c.fillRect(x, y, w, h); };
  const dot = (c, col, x, y, r, ry) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, r, ry || r, 0, 0, 7); c.fill(); };
  const line = (c, col, w, ...p) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
  const words = (c, text, x, y, size, width, col, weight = 700) => { c.font = `${weight} ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(text, x, y, width); };
  const person = (c, col, x, y, s) => { dot(c, col, x, y - 62 * s, 12 * s, 13 * s); rr(c, x - 19 * s, y - 47 * s, 38 * s, 60 * s, 14 * s); c.fillStyle = col; c.fill(); };

  /** What is for sale, drawn into a lit room of 408 x 200 with the shelves at y 62, 100 and 138. */
  const GOODS = {
    bakery(c, r) {
      for (const y of [62, 100]) for (let x = 24; x < 290; x += 27) { if (r() < 0.5) { dot(c, '#a4541c', x + 12, y - 8, 13, 9); dot(c, '#e39a45', x + 11, y - 10, 10, 5); } else { box(c, '#b8641f', x, y - 16, 24, 15, 7); line(c, '#f0b05c', 3, x + 7, y - 13, x + 9, y - 4); line(c, '#f0b05c', 3, x + 15, y - 13, x + 17, y - 4); } }
      box(c, '#6d3216', 10, 138, 290, 62); box(c, '#ffe7b0', 16, 144, 278, 26, 4);
      for (let i = 0; i < 8; i++) { const x = 34 + i * 34; dot(c, i % 2 ? '#e8637a' : '#8a4a20', x, 163, 13, 8); dot(c, '#fff6e2', x, 156, 10, 6); dot(c, '#d8293f', x, 150, 4); }
    },
    records(c, r) {
      const col = ['#e8536d', '#3aa6d8', '#f0b13a', '#7d5bd0', '#46b48a', '#eef0ff'];
      for (const y of [64, 108]) for (let x = 18; x < 280; x += 43) { box(c, col[Math.floor(r() * 6)], x, y - 40, 36, 36, 2); dot(c, '#1a1330', x + 18, y - 22, 13); dot(c, col[Math.floor(r() * 6)], x + 18, y - 22, 5); }
      box(c, '#2a1a44', 10, 142, 290, 58); for (let x = 14; x < 294; x += 7) box(c, col[Math.floor(r() * 6)], x, 132 + r() * 8, 5, 26);
    },
    ramen(c, r) {
      for (let i = 0; i < 6; i++) { box(c, i % 2 ? '#fff0c8' : '#f0d49a', 22 + i * 45, 34, 30, 52, 2); for (let k = 0; k < 4; k++) line(c, '#9c2b2b', 3, 30 + i * 45, 44 + k * 10, 44 + i * 45 - r() * 6, 44 + k * 10); }
      box(c, '#5c1d18', 8, 140, 294, 60); box(c, '#c9803c', 4, 132, 302, 10, 3);
      for (let i = 0; i < 4; i++) { const x = 48 + i * 66; box(c, '#f8f1e4', x - 17, 118, 34, 15, 7); box(c, '#c93a3f', x - 17, 122, 34, 4); line(c, '#6b3b1a', 3, x + 4, 118, x + 18, 104); }
      dot(c, '#39404f', 270, 122, 24, 13); box(c, '#565f72', 246, 104, 48, 18, 4);
      for (const x of [80, 146, 212]) person(c, '#3a1420', x, 180, 1.05);
    },
    flowers(c, r) {
      const col = ['#ff7fa5', '#ffd05a', '#ffffff', '#c58bff', '#ff8a5c', '#ff5d7d'];
      for (const [y, s] of [[70, 1], [118, 1.2], [176, 1.5]]) for (let x = 24; x < 296; x += 38 * s) { box(c, '#8a93a8', x - 9 * s, y - 14 * s, 18 * s, 18 * s, 3); dot(c, '#2c7a4a', x, y - 22 * s, 17 * s, 13 * s); const k = col[Math.floor(r() * 6)]; for (let i = 0; i < 9; i++) dot(c, k, x + (r() - 0.5) * 30 * s, y - 24 * s + (r() - 0.5) * 20 * s, 4.4 * s); }
    },
    arcade(c, r) {
      const col = ['#38bdf8', '#a78bfa', '#fb7185', '#facc15'];
      for (let i = 0; i < 5; i++) {
        const x = 12 + i * 58; box(c, '#0c1030', x, 52, 48, 148, 6); box(c, col[i % 4], x + 4, 57, 40, 15, 3); box(c, '#0a2a4a', x + 5, 78, 38, 34, 3);
        for (let k = 0; k < 9; k++) box(c, col[Math.floor(r() * 4)], x + 9 + Math.floor(r() * 7) * 4, 82 + Math.floor(r() * 6) * 4, 4, 4);
        box(c, '#39407c', x + 2, 118, 44, 11, 2); dot(c, '#fb7185', x + 14, 122, 4); dot(c, '#facc15', x + 28, 122, 3); dot(c, '#38bdf8', x + 37, 122, 3); box(c, col[(i + 2) % 4], x + 12, 142, 24, 34, 3);
      }
      person(c, '#070a22', 100, 182, 1.15); person(c, '#070a22', 222, 180, 1.05);
    },
    books(c, r) {
      const col = ['#c8473c', '#2f7f8c', '#e0a43c', '#6b4a9a', '#4f8a4d', '#efe2c0', '#a8552c'];
      for (const y of [58, 94, 130, 166]) { for (let x = 14; x < 288;) { const w = 5 + r() * 8, h = 20 + r() * 9; box(c, col[Math.floor(r() * 7)], x, y - h, w, h); x += w + 1; } }
      for (let i = 0; i < 4; i++) { box(c, col[(i * 2) % 7], 26 + i * 68, 172, 42, 26, 2); box(c, '#fff1d0', 32 + i * 68, 178, 30, 4); }
      person(c, '#2d1712', 206, 172, 1.1);
    },
    tea(c, r) {
      for (const y of [60, 98]) for (let x = 20; x < 290; x += 30) { if (r() < 0.6) { box(c, ['#b7512f', '#3f7d63', '#d9a33c', '#5a6fae'][Math.floor(r() * 4)], x, y - 24, 21, 22, 3); box(c, '#fff3cf', x + 4, y - 17, 13, 8, 1); } else { dot(c, '#f3efe2', x + 11, y - 10, 11, 9); line(c, '#f3efe2', 4, x + 20, y - 10, x + 27, y - 17); } }
      for (const x of [70, 220]) { box(c, '#5b3418', x - 34, 160, 68, 7, 3); box(c, '#5b3418', x - 4, 164, 8, 36); dot(c, '#ffffff', x - 14, 155, 8, 5); dot(c, '#ffffff', x + 14, 155, 8, 5); }
      person(c, '#33240f', 32, 188, 1.05); person(c, '#33240f', 112, 186, 1); person(c, '#33240f', 262, 188, 1.05);
    },
    robots(c, r) {
      const col = ['#e9eef8', '#f0a03c', '#58c3d8', '#e8637a'];
      for (const y of [66, 112]) for (let x = 28; x < 290; x += 46) { const k = col[Math.floor(r() * 4)]; box(c, k, x - 12, y - 32, 26, 18, 5); box(c, k, x - 10, y - 12, 22, 11, 3); dot(c, '#13234a', x - 5, y - 23, 3.6); dot(c, '#13234a', x + 7, y - 23, 3.6); line(c, k, 2, x + 1, y - 32, x + 1, y - 39); dot(c, '#fb7185', x + 1, y - 40, 3); }
      box(c, '#4b3b30', 8, 148, 294, 10, 2); box(c, '#e9eef8', 118, 96, 62, 44, 10); box(c, '#12304a', 126, 106, 46, 20, 8); dot(c, '#7dfcff', 139, 116, 5); dot(c, '#7dfcff', 160, 116, 5); box(c, '#b9c4da', 126, 140, 46, 10, 3);
      for (let i = 0; i < 8; i++) dot(c, '#a9743a', 26 + i * 36, 178, 9);
    },
    hats(c, r) {
      const col = ['#d8455e', '#3b6fb8', '#e8b23c', '#f3e7d0', '#5b3a78', '#3d8f74'];
      for (const [y, s] of [[66, 1], [112, 1.05], [172, 1.35]]) for (let x = 36; x < 290; x += 52 * s) { const k = col[Math.floor(r() * 6)]; line(c, '#6b4326', 4, x, y, x, y - 14 * s); dot(c, k, x, y - 14 * s, 21 * s, 5 * s); if (r() < 0.5) box(c, k, x - 11 * s, y - 38 * s, 22 * s, 24 * s, 3); else dot(c, k, x, y - 19 * s, 13 * s, 12 * s); box(c, '#fff4dc', x - 11 * s, y - 20 * s, 22 * s, 4 * s); }
    },
    sweets(c, r) {
      const col = ['#ff6f91', '#ffd34d', '#6fd3ff', '#9be27a', '#c79bff', '#ffffff'];
      for (const y of [64, 108]) for (let x = 20; x < 290; x += 36) { const k = col[Math.floor(r() * 6)]; box(c, '#fff3f6', x, y - 32, 28, 30, 6); box(c, k, x + 2, y - 24, 24, 21, 5); for (let i = 0; i < 5; i++) dot(c, '#fff8ee', x + 6 + r() * 16, y - 20 + r() * 14, 2.4); box(c, '#a83a66', x + 3, y - 37, 22, 6, 2); }
      for (let i = 0; i < 6; i++) { const x = 36 + i * 48; line(c, '#fff8ee', 4, x, 198, x, 158); dot(c, col[i % 5], x, 150, 19); c.strokeStyle = '#fff8ee'; c.lineWidth = 3.5; c.beginPath(); for (let a = 0; a < 11; a += 0.4) c.lineTo(x + Math.cos(a) * a * 1.45, 150 + Math.sin(a) * a * 1.45); c.stroke(); }
    },
  };

  function paintShop(c, shop, i, rand) {
    const [x, y] = R.shop[i].px, cool = shop.id === 'arcade';
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, 408, 200); c.clip();
    // The lit room: bright under the ceiling lamps, darker to the floor
    const g = c.createLinearGradient(0, 0, 0, 200), tone = cool ? ['#3f5fd0', '#2a2f8a', '#171a4c'] : shop.id === 'records' ? ['#ffb46e', '#c65a86', '#4a2560'] : ['#ffd27a', '#e89a4a', '#8a4a26'];
    g.addColorStop(0, tone[0]); g.addColorStop(0.55, tone[1]); g.addColorStop(1, tone[2]);
    c.fillStyle = g; c.fillRect(0, 0, 408, 200);
    if (!cool) for (const s of [62, 100]) box(c, 'rgba(70,30,14,.75)', 12, s, 288, 5);
    GOODS[shop.id](c, rand);
    for (const lx of [66, 156, 246]) { line(c, '#3a2018', 2, lx, 0, lx, 14); dot(c, cool ? '#9fe6ff' : '#fff3c4', lx, 19, 11, 7); }
    // The door, with its own glass and a small OPEN sign
    box(c, shop.board, 312, 0, 96, 200); box(c, cool ? '#3a55c0' : '#f2b25c', 326, 14, 68, 126, 5); box(c, cool ? '#23307e' : '#c97c38', 326, 92, 68, 48, 5);
    box(c, 'rgba(0,0,0,.25)', 326, 150, 68, 40, 4); dot(c, '#ffe08a', 392, 128, 5);
    box(c, '#13234a', 338, 46, 44, 22, 4); words(c, 'OPEN', 360, 58, 16, 38, '#ffe27a');
    // Window frame and bars, a hint of glass
    c.strokeStyle = shop.board; c.lineWidth = 11; c.strokeRect(5, 5, 303, 190);
    for (const bx of [105, 206]) box(c, shop.board, bx - 3, 6, 7, 190);
    box(c, shop.board, 6, 26, 300, 4);
    c.fillStyle = 'rgba(255,255,255,.09)'; c.beginPath(); c.moveTo(60, 10); c.lineTo(94, 10); c.lineTo(40, 190); c.lineTo(6, 190); c.fill(); c.beginPath(); c.moveTo(262, 10); c.lineTo(282, 10); c.lineTo(228, 190); c.lineTo(208, 190); c.fill();
    c.restore();
  }

  /** The picture on a shop's sign that sticks out: simple, seen from far, in neon on a dark plate. */
  function paintSign(c, shop, i, art) {
    const [x, y] = R.sign[i].px, ink = ['#ffd86b', '#ff8fb0', '#ffb04d', '#ff9ec4', '#6fd8ff', '#ffe2a0', '#c8f07a', '#7ff0e4', '#ffa8e6', '#ff9fb8'][i];
    c.save(); c.translate(x, y);
    box(c, '#141a3a', 0, 0, 160, 160); box(c, shop.board, 5, 5, 150, 150, 26); c.strokeStyle = ink; c.lineWidth = 6; rr(c, 13, 13, 134, 134, 20); c.stroke();
    const w = 8, L = (...p) => line(c, ink, w, ...p), O = (cx, cy, r, ry) => { c.strokeStyle = ink; c.lineWidth = w; c.beginPath(); c.ellipse(cx, cy, r, ry || r, 0, 0, 7); c.stroke(); };
    switch (shop.id) {
      case 'bakery': c.fillStyle = ink; c.beginPath(); c.arc(80, 82, 42, 0.5, 4.9); c.arc(96, 66, 34, 4.3, 1.1, true); c.fill(); for (const [a, b] of [[52, 62], [46, 86], [60, 108]]) line(c, shop.board, 5, a, b, a + 14, b - 6); break;
      case 'records': O(80, 80, 44); O(80, 80, 28); dot(c, '#fff0b8', 80, 80, 12); break;
      case 'ramen': L(34, 78, 126, 78); c.strokeStyle = ink; c.lineWidth = w; c.beginPath(); c.arc(80, 78, 42, 0.1, 3.04); c.stroke(); L(72, 70, 112, 34); L(88, 72, 124, 44); L(46, 66, 46, 50); L(60, 64, 60, 44); break;
      case 'flowers': for (let k = 0; k < 6; k++) dot(c, ink, 80 + Math.cos(k * 1.047) * 25, 66 + Math.sin(k * 1.047) * 25, 15); dot(c, '#ffd95a', 80, 66, 14); line(c, '#7fe0a0', w, 80, 98, 80, 134); break;
      case 'arcade': if (art.mark) { const m = Math.min(116 / art.mark.width, 116 / art.mark.height); c.drawImage(art.mark, 80 - art.mark.width * m / 2, 80 - art.mark.height * m / 2, art.mark.width * m, art.mark.height * m); } else { box(c, ink, 40, 60, 80, 40, 18); } break;
      case 'books': L(80, 56, 80, 118); L(80, 56, 60, 46, 34, 48, 34, 108, 60, 106, 80, 118, 100, 106, 126, 108, 126, 48, 100, 46, 80, 56); break;
      case 'tea': L(44, 64, 108, 64, 100, 108, 52, 108, 44, 64); O(116, 80, 13); L(36, 124, 116, 124); L(66, 50, 72, 36); L(86, 50, 92, 36); break;
      case 'robots': c.strokeStyle = ink; c.lineWidth = w; rr(c, 40, 56, 80, 62, 14); c.stroke(); dot(c, '#fff0b8', 64, 84, 9); dot(c, '#fff0b8', 96, 84, 9); L(80, 54, 80, 38); dot(c, '#ff8f7a', 80, 36, 8); L(66, 104, 94, 104); break;
      case 'hats': L(30, 108, 130, 108); L(54, 106, 58, 46, 102, 46, 106, 106); line(c, '#ffe08a', w, 58, 88, 102, 88); break;
      default: O(80, 80, 25); c.fillStyle = ink; for (const k of [-1, 1]) { c.beginPath(); c.moveTo(80 + k * 24, 80); c.lineTo(80 + k * 54, 58); c.lineTo(80 + k * 54, 102); c.fill(); } dot(c, '#fff0c8', 80, 80, 12);
    }
    c.restore();
  }

  const TALL = [['NOODLES', '#ffb04d', '#7a1f2c'], ['ARCADE', '#7fe0ff', '#141c46'], ['HOTEL', '#ffd86b', '#1f3a5e'], ['VINYL', '#ff9ec0', '#35205e'], ['TEA', '#c8f07a', '#24462f']];

  function paintAtlas(c, art, rand) {
    box(c, '#30365c', 0, 0, AW, AH);
    SHOPS.forEach((shop, i) => {
      paintShop(c, shop, i, rand);
      const [x, y] = R.board[i].px;
      box(c, shop.board, x, y, 408, 64); c.strokeStyle = shop.ink; c.globalAlpha = 0.5; c.lineWidth = 3; c.strokeRect(x + 7, y + 7, 394, 50); c.globalAlpha = 1;
      words(c, shop.name, x + 204, y + 34, 44, 360, shop.ink);
      dot(c, shop.ink, x + 26, y + 32, 5); dot(c, shop.ink, x + 382, y + 32, 5);
      paintSign(c, shop, i, art);
    });
    // Paving, 6 x 6 m: a granite kerb on the left, then slabs in a running bond, a gutter of cobbles by the houses
    {
      const [px, py] = R.paving.px;
      box(c, '#4c5070', px, py, 256, 256);
      box(c, '#969bb4', px, py, 18, 256); for (const y of [0, 128]) box(c, '#6a6f8c', px, py + y, 18, 3);
      for (let r = 0; r < 8; r++) for (let q = -1; q < 5; q++) {
        const x0 = Math.max(20, 20 + q * 48 + (r % 2) * 24), x1 = Math.min(214, 20 + q * 48 + (r % 2) * 24 + 46), v = Math.floor(114 + rand() * 24);
        if (x1 > x0) { box(c, `rgb(${v},${v - 1},${v + 20})`, px + x0, py + r * 32 + 1, x1 - x0, 30, 3); box(c, 'rgba(255,255,255,.10)', px + x0 + 2, py + r * 32 + 2, x1 - x0 - 4, 2); }
      }
      for (let r = 0; r < 16; r++) for (let q = 0; q < 3; q++) { const v = Math.floor(86 + rand() * 34); box(c, `rgb(${v},${v},${v + 20})`, px + 216 + q * 13 + (r % 2) * 3, py + r * 16 + 1, 12, 14, 4); }
    }
    // Windows of the flats: lit in different ways, and four where people sleep
    R.window.forEach((r, i) => {
      const [x, y, w, h] = r.px, lit = i < 8;
      c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip();
      box(c, i % 3 === 1 ? '#c9c3d2' : '#e2dccf', 0, 0, w, h);                       // the frame
      const g = c.createLinearGradient(0, 10, 0, h);
      if (lit) { const t = [['#ffe08c', '#f0a048'], ['#ffd070', '#e08a3c'], ['#ffe9a8', '#f2b45a'], ['#ffc27a', '#dc7a48']][i % 4]; g.addColorStop(0, t[0]); g.addColorStop(1, t[1]); } else { g.addColorStop(0, '#4a5c9c'); g.addColorStop(0.5, '#2c3768'); g.addColorStop(1, '#222a54'); }
      c.fillStyle = g; c.fillRect(10, 10, w - 20, h - 20);
      if (i === 0) { for (const k of [0, 1]) { c.fillStyle = '#d8553f'; c.beginPath(); c.moveTo(k ? w - 10 : 10, 10); c.lineTo(k ? w / 2 + 8 : w / 2 - 8, 10); c.quadraticCurveTo(k ? w - 30 : 30, 70, k ? w - 26 : 26, 150); c.lineTo(k ? w - 10 : 10, 150); c.fill(); } }
      if (i === 1) { person(c, '#54241c', 62, 150, 1.25); }
      if (i === 2) { for (let k = 0; k < 3; k++) { box(c, '#a5542c', 22 + k * 26, 128, 18, 22, 3); dot(c, '#2f7a4a', 31 + k * 26, 116, 14, 17); } }
      if (i === 3) { box(c, 'rgba(255,246,214,.75)', 10, 10, w - 20, 62); for (let k = 0; k < 5; k++) box(c, 'rgba(160,90,40,.35)', 10, 18 + k * 12, w - 20, 2); dot(c, '#6b3420', 76, 120, 16, 20); }
      if (i === 4) { dot(c, '#3a1d1a', 56, 134, 20, 18); dot(c, '#3a1d1a', 56, 110, 13); c.fillStyle = '#3a1d1a'; for (const k of [-1, 1]) { c.beginPath(); c.moveTo(56 + k * 12, 108); c.lineTo(56 + k * 11, 88); c.lineTo(56 + k * 2, 100); c.fill(); } line(c, '#3a1d1a', 7, 74, 146, 90, 134, 86, 116); }
      if (i === 5) { for (const yy of [56, 96, 136]) { box(c, '#8a4a28', 14, yy, w - 28, 5); for (let q = 18; q < w - 26; q += 9) box(c, ['#c8473c', '#2f7f8c', '#6b4a9a', '#efe2c0'][Math.floor(rand() * 4)], q, yy - 18 - rand() * 8, 7, 24); } }
      if (i === 6) { line(c, '#7a3a24', 3, 56, 10, 56, 42); c.fillStyle = '#fff4c8'; c.beginPath(); c.moveTo(40, 62); c.lineTo(72, 62); c.lineTo(64, 40); c.lineTo(48, 40); c.fill(); person(c, '#5b2a24', 34, 156, 1); person(c, '#5b2a24', 78, 158, 0.95); }
      if (i === 7) { for (const k of [0, 1]) box(c, '#4d8f8a', k ? w - 34 : 10, 10, 24, h - 20); }
      if (i > 7) { c.fillStyle = 'rgba(170,200,255,.16)'; c.beginPath(); c.moveTo(20, 10); c.lineTo(58, 10); c.lineTo(26, 150); c.lineTo(10, 150); c.lineTo(10, 60); c.fill(); if (i % 2) { box(c, '#5a6296', 10, 10, 26, h - 20); box(c, '#5a6296', w - 36, 10, 26, h - 20); } }
      const f = i % 3 === 1 ? '#c9c3d2' : '#e2dccf'; box(c, f, w / 2 - 3, 8, 6, h - 16); box(c, f, 8, i % 2 ? 52 : 76, w - 16, 5);
      c.restore();
    });
    // What lies on the stalls, seen from the front and above
    R.goods.forEach((r, i) => {
      const [x, y, w, h] = r.px, col = [['#ff8a3c', '#f2c23c', '#d8433c'], ['#7fc04a', '#c94a68', '#f0c040'], ['#e0a05a', '#c87a3a', '#f0c080'], ['#7fd0e8', '#f08aa8', '#fff0c0'], ['#e05a50', '#5a8ae0', '#f0c850'], ['#f7e6c4', '#d86a4a', '#9ac060']][i];
      box(c, '#6b4128', x, y, w, h);
      for (let q = 0; q < 4; q++) { box(c, '#8f5a34', x + 3 + q * 49, y + 4, 46, h - 8, 3); box(c, '#3a2218', x + 7 + q * 49, y + 8, 38, h - 16, 2); for (let k = 0; k < 15; k++) { const cx = x + 13 + q * 49 + (k % 3) * 13, cy = y + 18 + Math.floor(k / 3) * 15; dot(c, col[q % 3], cx, cy, 7.5); dot(c, 'rgba(255,255,255,.4)', cx - 2, cy - 3, 2.4); } }
    });
    { // A passage between two houses, with a lantern far in
      const [x, y, w, h] = R.arch.px, g = c.createRadialGradient(x + 112, y + 96, 8, x + 112, y + 110, 150); g.addColorStop(0, '#ffcf78'); g.addColorStop(0.25, '#a8622e'); g.addColorStop(0.7, '#3a2440'); g.addColorStop(1, '#1c1838');
      c.fillStyle = g; c.fillRect(x, y, w, h);
      for (const k of [0, 1]) for (let q = 0; q < 6; q++) line(c, 'rgba(20,14,40,.5)', 3, x + (k ? w : 0), y + 20 + q * 44, x + (k ? 146 : 78), y + 66 + q * 22);
      c.fillStyle = '#8d8098'; c.beginPath(); c.moveTo(x + 6, y + h); c.lineTo(x + w - 6, y + h); c.lineTo(x + 140, y + 190); c.lineTo(x + 84, y + 190); c.fill(); for (let q = 0; q < 5; q++) line(c, '#5b4f6e', 2, x + 10 + q * 12, y + h - q * 14, x + w - 10 - q * 12, y + h - q * 14);
      line(c, '#2a1c30', 3, x + 112, y + 36, x + 112, y + 78); dot(c, '#fff0b8', x + 112, y + 92, 13, 16); person(c, '#24162c', x + 132, y + 200, 0.6);
    }
    { // A front door with a fan light
      const [x, y, w, h] = R.door.px; box(c, '#d8cfc0', x, y, w, h); dot(c, '#ffd98a', x + 64, y + 58, 46, 46); box(c, '#d8cfc0', x, y + 58, w, 50); for (const a of [-0.7, 0, 0.7]) line(c, '#d8cfc0', 4, x + 64, y + 58, x + 64 + Math.sin(a) * 50, y + 58 - Math.cos(a) * 50);
      box(c, '#2f6f78', x + 18, y + 64, 92, 192, 3); for (const [a, b] of [[26, 74], [68, 74], [26, 156], [68, 156]]) box(c, '#24565f', x + a, y + b, 34, b < 100 ? 72 : 88, 4); dot(c, '#ffd36a', x + 98, y + 160, 5); dot(c, '#ffd36a', x + 64, y + 128, 7);
    }
    TALL.forEach(([text, ink, back], i) => {
      const [x, y, w, h] = R.tall[i].px; box(c, '#141a3a', x, y, w, h); box(c, back, x + 4, y + 4, w - 8, h - 8, 16); c.strokeStyle = ink; c.lineWidth = 5; rr(c, x + 10, y + 10, w - 20, h - 20, 11); c.stroke();
      const step = Math.min(44, (h - 40) / text.length); [...text].forEach((ch, k) => words(c, ch, x + w / 2, y + h / 2 + (k - (text.length - 1) / 2) * step + 2, step * 1.02, 60, ink));
    });
    R.poster.forEach((r, i) => {
      const [x, y, w, h] = r.px, F = ['#38bdf8', '#a78bfa', '#fb7185', '#facc15']; box(c, i % 2 ? '#d9d2c0' : F[i / 2], x, y, w, h);
      if (i % 2) { words(c, ['MENU', 'JAZZ', 'SALE', 'FAIR'][(i - 1) / 2], x + 32, y + 15, 19, 56, '#5a2a30'); for (let k = 0; k < 4; k++) box(c, '#8a6a5a', x + 10, y + 30 + k * 11, 30 + (k * 17) % 16, 4); } else { dot(c, '#13234a', x + 32, y + 34, 20); dot(c, F[(i / 2 + 2) % 4], x + 40, y + 28, 15); box(c, '#13234a', x + 8, y + 62, 48, 8); }
    });
    { const [x, y, w, h] = R.mural.px; box(c, '#2b3a78', x, y, w, h); if (art.logo) { const m = Math.min(290 / art.logo.width, 62 / art.logo.height); c.drawImage(art.logo, x + w / 2 - art.logo.width * m / 2, y + h / 2 - art.logo.height * m / 2, art.logo.width * m, art.logo.height * m); } }
  }

  // ---- The street ------------------------------------------------------------------------------------------------
  const WALL = ['#e4603f', '#f2a83e', '#5096bc', '#ea868f', '#5cb088', '#f4d692', '#8f7ccc', '#e07c4a', '#3f9dac', '#f4b894', '#cc555c', '#a3b4d8'];
  const ROOF = ['#b04a3c', '#5b5f92', '#8f3f4a', '#45678a', '#a65a3a', '#6b4a7c'];
  const LEAF = ['#3f9a5c', '#57ad5a', '#2f8464'], PETAL = ['#ff7f9f', '#ffd65c', '#ffffff', '#c79bff', '#ff9560'];
  const TRIM = '#dccfbd', WOOD = '#6e452f', IRON = '#2f3a5c';
  const STILL = [0, 0, 0, 0];

  function build(THREE, kit, span) {
    const rand = kit.rand(20), walls = kit.shape(), pics = kit.shape(), props = kit.shape(), glows = kit.shape(), lights = [], tally = [];
    const EDGE = kit.HALF + 0.6, X0 = EDGE + 6.0;
    const pick = list => list[Math.floor(rand() * list.length) % list.length], between = (a, b) => a + rand() * (b - a);
    const atlas = kit.paint(AW, AH, (ctx, art) => paintAtlas(ctx, art, kit.rand(5)));
    const V = THREE.Vector3, m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), eu = new THREE.Euler(), p3 = new V(), s3 = new V();
    // Simple bodies of size 1, used again and again
    const cache = {};
    const geo = (key, make) => cache[key] || (cache[key] = make());
    const CYL = (n, top = 1) => geo(`c${n}|${top}`, () => { const g = new THREE.CylinderGeometry(top, 1, 1, n, 1, true).translate(0, 0.5, 0); return g; });
    const SPH = (a = 8, b = 6) => geo(`s${a}|${b}`, () => new THREE.SphereGeometry(1, a, b));
    const OCT = () => geo('o', () => new THREE.OctahedronGeometry(1, 0));
    const ICO = () => geo('i', () => new THREE.IcosahedronGeometry(1, 0));
    const DISC = n => geo('d' + n, () => new THREE.CircleGeometry(1, n));
    const RING = n => geo('r' + n, () => new THREE.RingGeometry(0.84, 1, n, 1));
    /** One body: its place, its size, its turn. */
    const put = (s, g, x, y, z, sx, sy, sz, color, o = {}) => {
      eu.set(o.tilt || 0, o.turn || 0, o.roll || 0, 'YXZ');
      m4.compose(p3.set(x, y, z), q4.setFromEuler(eu), s3.set(sx, sy, sz));
      s.add(g, m4, color, { uv: STILL, ...o });
    };
    /** Several flat four-corner faces as one body, so that its foot is dark and its head light. */
    const UV4 = [0, 0, 1, 0, 0, 1, 1, 1];
    const faces = (s, list, color, o) => {
      const P = new Float32Array(list.length * 12), U = new Float32Array(list.length * 8), I = [];
      list.forEach((f, i) => { for (let k = 0; k < 4; k++) { P.set(f[k], i * 12 + k * 3); U[i * 8 + k * 2] = UV4[k * 2]; U[i * 8 + k * 2 + 1] = UV4[k * 2 + 1]; } const b = i * 4; I.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
      s.add(g, null, color, { uv: STILL, ...o });
    };
    const light = (x, y, z, r, color, power = 1) => lights.push({ x, y, z, r, c: color.map(v => v * power) });
    /** A halo that always looks at the camera's end of the street. */
    const halo = (x, y, z, w, h, color) => faces(glows, [[[x - w, y - h, z], [x + w, y - h, z], [x - w, y + h, z], [x + w, y + h, z]]], color, { flat: true, uv: [0, 0, 0.5, 1] });
    const steam = (x, y, z, size, phase) => faces(glows, [[[x - size, y - size, z], [x + size, y - size, z], [x - size, y + size, z], [x + size, y + size, z]]], '#77738e', { glow: phase, uv: [0.5, 0, 1, 1] });

    /** Four puffs, one after the other. They stand clear of cloth and awning, which would hide them. */
    const puffs = (x, y, z) => { for (let i = 0; i < 4; i++) steam(x + (i % 2) * 0.16, y, z + 0.05 * i, 0.85, 0.13 + i * 0.25); };

    /** The tools for one house front: k -1 is the left row, z0 its near end, X how far its front is from the middle of the road. */
    function side(k, z0, X) {
      const P = (a, y, o) => [k * (X - o), y, z0 - a];
      const T = {
        k, z0, X, P,
        /** Only what can be seen from the road: the front, the near end, the top (or what looks down, high up). */
        bx(s, a0, a1, y0, y1, o0, o1, color, o = {}) {
          const f = [k < 0 ? [P(a0, y0, o1), P(a1, y0, o1), P(a0, y1, o1), P(a1, y1, o1)] : [P(a1, y0, o1), P(a0, y0, o1), P(a1, y1, o1), P(a0, y1, o1)]];
          if (!o.noEnd) f.push(k < 0 ? [P(a0, y0, o0), P(a0, y0, o1), P(a0, y1, o0), P(a0, y1, o1)] : [P(a0, y0, o1), P(a0, y0, o0), P(a0, y1, o1), P(a0, y1, o0)]);
          if (y1 < 8.5 && !o.noTop) f.push(k < 0 ? [P(a0, y1, o0), P(a0, y1, o1), P(a1, y1, o0), P(a1, y1, o1)] : [P(a0, y1, o1), P(a0, y1, o0), P(a1, y1, o1), P(a1, y1, o0)]);
          if (y0 > 6.5 && o1 - o0 < 3) f.push(k < 0 ? [P(a1, y0, o0), P(a1, y0, o1), P(a0, y0, o0), P(a0, y0, o1)] : [P(a1, y0, o1), P(a1, y0, o0), P(a0, y0, o1), P(a0, y0, o0)]);
          faces(s, f, color, o);
        },
        /** A picture on the front. */
        pic(a0, a1, y0, y1, o, uv, opts = {}) {
          faces(pics, [k < 0 ? [P(a0, y0, o), P(a1, y0, o), P(a0, y1, o), P(a1, y1, o)] : [P(a1, y0, o), P(a0, y0, o), P(a1, y1, o), P(a0, y1, o)]], '#ffffff', { flat: true, uv, ...opts });
        },
        /** A picture that looks along the street at the runners. */
        toUs(a, o0, o1, y0, y1, uv, opts = {}) {
          faces(pics, [k < 0 ? [P(a, y0, o0), P(a, y0, o1), P(a, y1, o0), P(a, y1, o1)] : [P(a, y0, o1), P(a, y0, o0), P(a, y1, o1), P(a, y1, o0)]], '#ffffff', { flat: true, uv, ...opts });
        },
        /** A sloping face: from the line y0, o0 up to y1, o1. */
        slope(s, a0, a1, y0, o0, y1, o1, color, o = {}) {
          faces(s, [k < 0 ? [P(a0, y0, o0), P(a1, y0, o0), P(a0, y1, o1), P(a1, y1, o1)] : [P(a1, y0, o0), P(a0, y0, o0), P(a1, y1, o1), P(a0, y1, o1)]], color, o);
        },
        /** A triangle that looks at the runners (tri) or at the road (gable); b, c the foot, t the tip, each [a, y, o]. */
        tri(s, b, c, t, color, o) {
          const p = [P(...b), P(...c), P(...t)], n = new V().subVectors(p3.set(...p[1]), s3.set(...p[0])).cross(new V(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]));
          if (n.z - k * n.x < 0) p.splice(0, 2, p[1], p[0]);
          faces(s, [[p[0], p[1], p[2], p[2]]], color, o);
        },
      };
      return T;
    }

    const litWindow = () => rand() < 0.62 ? Math.floor(rand() * 8) : 8 + Math.floor(rand() * 4);
    const winLight = i => ({ glow: i < 8 ? 0.8 : 0 });

    function plantBox(T, a0, a1, y, o) {
      T.bx(props, a0, a1, y, y + 0.22, o, o + 0.28, '#8a5236');
      const n = Math.max(2, Math.round((a1 - a0) / 0.56)), flower = pick(PETAL);
      for (let i = 0; i < n; i++) {
        const [x, yy, z] = T.P(a0 + (i + 0.5) * (a1 - a0) / n, y + 0.3, o + 0.16);
        put(props, ICO(), x, yy, z, 0.31, 0.22, 0.27, pick(LEAF), { top: '#8fd07a', turn: i });
        put(props, OCT(), x + 0.06 * T.k * -1, yy + 0.17, z + 0.08, 0.11, 0.11, 0.11, flower);
      }
    }

    function windowAt(T, a, y, o, w, h, trim, look) {
      const i = litWindow();
      T.bx(walls, a - w / 2 - 0.1, a + w / 2 + 0.1, y - 0.16, y - 0.02, o, o + 0.2, trim);
      if (look.lintel) T.bx(walls, a - w / 2 - 0.12, a + w / 2 + 0.12, y + h + 0.02, y + h + 0.2, o, o + 0.14, trim, { noTop: true });
      T.pic(a - w / 2, a + w / 2, y, y + h, o + 0.05, R.window[i], winLight(i));
      if (look.shutter) for (const s of [-1, 1]) { const c = a + s * (w / 2 + 0.27); T.bx(walls, c - 0.24, c + 0.24, y, y + h, o, o + 0.08, look.shutter, { noTop: true, shade: 0.1 }); }
      if (look.plants && rand() < 0.42) plantBox(T, a - w / 2, a + w / 2, y - 0.14, o + 0.1);
    }

    function balcony(T, a0, a1, y, o) {
      T.bx(walls, a0, a1, y - 0.16, y, o, o + 0.95, TRIM);
      T.bx(props, a0, a1, y + 0.86, y + 0.94, o + 0.88, o + 0.95, IRON);
      for (let a = a0; a <= a1 + 0.01; a += (a1 - a0) / 8) T.bx(props, a - 0.025, a + 0.025, y, y + 0.88, o + 0.9, o + 0.94, IRON, { noTop: true });
      for (let q = 0; q < 4; q++) T.bx(props, a0, a0 + 0.04, y, y + 0.88, o + 0.1 + q * 0.24, o + 0.14 + q * 0.24, IRON, { noTop: true });
      T.bx(props, a0, a0 + 0.05, y + 0.86, y + 0.94, o, o + 0.95, IRON);
      plantBox(T, a0 + 0.1, a0 + (a1 - a0) * 0.6, y + 0.62, o + 0.92);
      const [x, yy, z] = T.P(a1 - 0.4, y, o + 0.45);
      put(props, CYL(7, 1.25), x, yy, z, 0.2, 0.4, 0.2, '#c96b46'); put(props, ICO(), x, yy + 0.75, z, 0.42, 0.5, 0.42, pick(LEAF), { top: '#8fd07a' });
    }

    function dormer(T, a, y, o, wall, roof) {
      const w = 1.25, h = 1.35, i = litWindow();
      T.bx(walls, a - w / 2, a + w / 2, y, y + h, o - 1.6, o, wall, { noTop: true });
      T.pic(a - 0.4, a + 0.4, y + 0.2, y + h - 0.02, o + 0.03, R.window[i], winLight(i));
      const m = y + h + 0.6;                      // its own small roof; the near slope looks at us
      faces(walls, [T.k < 0 ? [T.P(a - w / 2 - 0.14, y + h - 0.08, o - 1.8), T.P(a - w / 2 - 0.14, y + h - 0.08, o + 0.18), T.P(a, m, o - 1.8), T.P(a, m, o + 0.18)] : [T.P(a - w / 2 - 0.14, y + h - 0.08, o + 0.18), T.P(a - w / 2 - 0.14, y + h - 0.08, o - 1.8), T.P(a, m, o + 0.18), T.P(a, m, o - 1.8)]], roof, { shade: 0 });
      T.tri(walls, [a - w / 2, y + h, o], [a + w / 2, y + h, o], [a, m - 0.06, o], wall, {});
    }

    function chimney(T, a, y, o, h) {
      T.bx(walls, a - 0.36, a + 0.36, y - 1, y + h, o - 0.55, o, '#a4584a', { noTop: true });
      T.bx(walls, a - 0.44, a + 0.44, y + h, y + h + 0.16, o - 0.63, o + 0.08, '#d8b8a4');
      for (const q of [-0.17, 0.17]) { const [x, yy, z] = T.P(a + q, y + h + 0.16, o - 0.28); put(walls, CYL(6, 0.8), x, yy, z, 0.12, 0.36, 0.12, '#c96b46'); }
    }

    /** Tiles: rows that change a little in colour, so a roof is never one flat sheet. */
    function tiles(T, a0, a1, y0, o0, y1, o1, color, rows) {
      const c = new THREE.Color(), n = Math.max(2, Math.round((a1 - a0) / 1.6));
      for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
        c.set(color).offsetHSL((rand() - 0.5) * 0.015, 0, (rand() - 0.5) * 0.07 + (r % 2 ? 0.022 : -0.012));
        const f = r / rows, g = (r + 1) / rows;
        T.slope(walls, a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n, y0 + (y1 - y0) * f, o0 + (o1 - o0) * f, y0 + (y1 - y0) * g, o0 + (o1 - o0) * g, '#' + c.getHexString(), { shade: 0.28 });
      }
    }

    function awning(T, a0, a1, y, out, colors) {
      const n = Math.round((a1 - a0) / 0.62), w = (a1 - a0) / n, drop = 0.42;
      for (let i = 0; i < n; i++) {
        const c = colors[i % 2], b0 = a0 + i * w, b1 = b0 + w;
        T.slope(walls, b0, b1, y - drop, out, y, 0.16, c, { shade: 0.12 });
        T.slope(walls, b0 + 0.03, b1 - 0.03, y - drop - 0.2, out, y - drop, out, c, { shade: 0.3 });
      }
      T.tri(walls, [a0, y - drop, 0.16], [a0, y - drop, out], [a0, y, 0.16], colors[0], { shade: 0.2 });
    }

    /** The sign that sticks out: a plate on an iron arm, looking at whoever comes down the street. */
    function sign(T, a, y, size, tall, uv, color) {
      const w = tall ? size * 0.38 : size, o0 = 0.32, o1 = o0 + w;
      T.bx(props, a - 0.03, a + 0.03, y + size - 0.02, y + size + 0.05, 0, o1, IRON);
      T.bx(props, a - 0.02, a + 0.12, y - 0.05, y + size + 0.05, o0 - 0.05, o1 + 0.05, '#2a3160');
      T.toUs(a - 0.05, o0, o1, y, y + size, uv, { glow: 0.9 });
      const [x, yy, z] = T.P(a - 0.1, y + size / 2, (o0 + o1) / 2);
      halo(x, yy, z, w * 0.95, size * (tall ? 0.7 : 0.95), color);
      return [x, yy, z];
    }

    const NEON = [['#4a3210', [1.4, 0.95, 0.4]], ['#4a1a30', [1.4, 0.5, 0.9]], ['#4a2a10', [1.5, 0.75, 0.3]], ['#451c34', [1.3, 0.6, 0.9]], ['#103a54', [0.4, 0.9, 1.5]], ['#44351a', [1.3, 1, 0.5]], ['#2c4012', [0.9, 1.3, 0.5]], ['#10423e', [0.5, 1.3, 1.2]], ['#451a40', [1.3, 0.6, 1.2]], ['#481c2c', [1.4, 0.6, 0.8]]];

    function shopfront(T, w, shop, i) {
      const s = SHOPS[i], h = 2.86;
      T.bx(walls, 0, w, 0, 0.36, 0, 0.16, '#6f7396');                                    // plinth
      T.pic(0.42, w - 0.42, 0.3, h, 0.06, R.shop[i], { glow: 0.86 });
      for (const a of [0.02, w - 0.4]) { T.bx(walls, a, a + 0.38, 0, 3.72, 0, 0.26, s.board, { noTop: true }); T.bx(walls, a - 0.03, a + 0.41, 0, 0.42, 0, 0.32, s.board, { shade: 0.5 }); }
      T.bx(walls, 0, w, h, 3.72, 0, 0.18, s.board, { noTop: true, shade: 0 });
      const nameW = Math.min(w - 0.9, 5.4);
      T.pic((w - nameW) / 2, (w + nameW) / 2, h + 0.1, h + 0.1 + nameW / 408 * 64 * 0.9, 0.2, R.board[i], { glow: 0.55 });
      T.bx(walls, 0, w, 3.72, 3.9, 0, 0.42, '#cdbfae');                                       // the lip over it
      // Door steps: the door is at the picture's right end
      const right = T.k < 0 ? w - 0.42 - (w - 0.84) * 0.235 : 0.42;
      T.bx(walls, right, right + (w - 0.84) * 0.235, 0, 0.16, 0.1, 0.95, '#5f6385'); T.bx(walls, right + 0.1, right + (w - 0.84) * 0.235 - 0.1, 0.16, 0.3, 0.1, 0.55, '#6d7192');
      const [x, , z] = T.P(w / 2, 0, 1.5);
      light(x, 1.7, z + w * 0.22, 6.2, s.light, 0.95); light(x, 1.7, z - w * 0.22, 6.2, s.light, 0.95);
    }

    // The two rows. n: floors over the shop. roof: pitch (ridge along the road), step (stepped gable), gable, mansard, flat
    const PLAN = {
      '-1': [
        { w: 8, n: 2, roof: 'pitch', shop: 0, extra: 'bay' }, { w: 6.4, n: 2, roof: 'step', shop: 1 }, { w: 9, n: 1, roof: 'pitch', shop: 3, extra: 'balcony' }, { w: 7, n: 3, roof: 'flat', shop: 4, extra: 'tall1' },
        { w: 6, n: 1, roof: 'gable', arch: true }, { w: 8.4, n: 2, roof: 'mansard', shop: 5, extra: 'balcony' }, { w: 7, n: 2, roof: 'step', shop: 2, extra: 'tall0' }, { w: 9.2, n: 1, roof: 'pitch', shop: 9, extra: 'timber' },
        { w: 6.6, n: 2, roof: 'gable', shop: 8 }, { w: 8, n: 3, roof: 'flat', shop: 6, extra: 'balcony' }, { w: 7.4, n: 1, roof: 'pitch', shop: 7, extra: 'bay' }, { w: 6, n: 2, roof: 'step', door: true },
        { w: 8.6, n: 2, roof: 'pitch', shop: 1, extra: 'tall3' }, { w: 7, n: 1, roof: 'gable', shop: 0, extra: 'timber' }, { w: 8.4, n: 2, roof: 'mansard', shop: 3, extra: 'balcony' }, { w: 6.4, n: 2, roof: 'step', shop: 2, extra: 'bay' },
        { w: 9, n: 1, roof: 'pitch', shop: 5 }, { w: 7, n: 2, roof: 'gable', shop: 9, extra: 'tall2' }, { w: 8, n: 2, roof: 'pitch', shop: 4, extra: 'balcony' }, { w: 6, n: 3, roof: 'flat', shop: 6 },
        { w: 6, n: 1, roof: 'gable', shop: 8, extra: 'timber' },
      ],
      1: [
        { w: 7, n: 2, roof: 'step', shop: 2, extra: 'tall0' }, { w: 8.4, n: 1, roof: 'pitch', shop: 5, extra: 'timber' }, { w: 6.4, n: 3, roof: 'flat', shop: 8, extra: 'balcony' }, { w: 8, n: 2, roof: 'mansard', shop: 9, extra: 'bay' },
        { w: 6, n: 2, roof: 'gable', door: true }, { w: 9, n: 1, roof: 'pitch', shop: 7 }, { w: 7, n: 2, roof: 'step', shop: 0, extra: 'balcony' }, { w: 8, n: 2, roof: 'pitch', shop: 4, extra: 'tall1' },
        { w: 6, n: 1, roof: 'gable', arch: true }, { w: 7.4, n: 3, roof: 'flat', shop: 1, extra: 'balcony' }, { w: 8.6, n: 1, roof: 'pitch', shop: 3, extra: 'bay' }, { w: 6.4, n: 2, roof: 'step', shop: 6, extra: 'tall4' },
        { w: 8, n: 2, roof: 'mansard', shop: 2, extra: 'balcony' }, { w: 9, n: 1, roof: 'pitch', shop: 8, extra: 'timber' }, { w: 7, n: 2, roof: 'gable', shop: 7, extra: 'bay' }, { w: 6.6, n: 2, roof: 'step', shop: 5 },
        { w: 8.2, n: 1, roof: 'pitch', shop: 9, extra: 'balcony' }, { w: 7, n: 3, roof: 'flat', shop: 0, extra: 'tall2' }, { w: 8.4, n: 2, roof: 'pitch', shop: 3 }, { w: 6, n: 1, roof: 'gable', shop: 1, extra: 'timber' },
        { w: 7.6, n: 2, roof: 'mansard', shop: 4, extra: 'bay' },
      ],
    };

    const G = 3.9, FLOOR = 2.75, tops = { '-1': [], 1: [] };
    for (const k of [-1, 1]) {
      const plan = PLAN[k], sum = plan.reduce((a, h) => a + h.w, 0), fit = LONG / sum;
      let z = 0, before = 0, last = -1;
      plan.forEach((h, no) => {
        const w = h.w * fit, X = X0 + [0, 0.35, 0.12, 0.5, 0.2][no % 5], T = side(k, z, X), H = G + h.n * FLOOR;
        let c; do c = Math.floor(rand() * WALL.length); while (c === last); last = c;
        const wall = WALL[c], roof = ROOF[(no * 5 + (k > 0 ? 2 : 0)) % ROOF.length], jetty = h.extra === 'timber' ? 0.34 : 0;
        walls.row(z); pics.row(z); props.row(z); glows.row(z);
        const lap = { uv: [1, 1, 1, 1] };           // these walls change their colour a little every time the street repeats
        T.bx(walls, 0, w, 0, G, -6, 0, '#8b7f9a', { noTop: true, ...lap });
        for (let f = 0; f < h.n; f++) T.bx(walls, 0, w, G + f * FLOOR, G + (f + 1) * FLOOR, -6, jetty, wall, { noTop: true, shade: 0.16, ...lap });
        for (let f = 1; f < h.n; f++) T.bx(walls, 0, w, G + f * FLOOR - 0.09, G + f * FLOOR + 0.06, 0, jetty + 0.12, TRIM);
        // The ground floor
        if (h.arch) { T.bx(walls, 0, w, 3.72, 3.9, 0, 0.3, TRIM); T.pic(1.2, w - 1.2, 0, 3.3, 0.06, R.arch, { glow: 0.7 }); for (const a of [0.85, w - 1.2]) T.bx(walls, a, a + 0.35, 0, 3.3, 0, 0.2, TRIM); T.bx(walls, 0.85, w - 0.85, 3.3, 3.6, 0, 0.2, TRIM); const [x, , zz] = T.P(w / 2, 0, 1); light(x, 1.6, zz, 5, [1.4, 0.85, 0.4], 0.8); T.pic(0.12, 0.72, 1.2, 2, 0.04, R.poster[2]); } else if (h.door) {
          T.bx(walls, 0, w, 3.72, 3.9, 0, 0.3, TRIM); T.bx(walls, 0, w, 0, 0.5, 0, 0.12, '#a9aec8');
          T.pic(w / 2 - 0.75, w / 2 + 0.75, 0.3, 3.3, 0.06, R.door, { glow: 0.55 }); T.bx(walls, w / 2 - 1, w / 2 + 1, 0, 0.16, 0.1, 1.1, '#5f6385'); T.bx(walls, w / 2 - 0.85, w / 2 + 0.85, 0.16, 0.32, 0.1, 0.7, '#6d7192');
          for (const s of [-1, 1]) windowAt(T, w / 2 + s * (w / 2 - 1.05), 1.15, 0, 1.05, 1.6, TRIM, { lintel: true, plants: true });
          for (const s of [-1, 1]) { const [x, , zz] = T.P(w / 2 + s * 1.15, 0, 0.55); put(props, CYL(8, 1.2), x, 0.2, zz, 0.26, 0.5, 0.26, '#c96b46'); put(props, SPH(), x, 1.15, zz, 0.5, 0.55, 0.5, LEAF[0], { top: '#8fd07a' }); }
          const [x, , zz] = T.P(w / 2, 0, 1); light(x, 2.6, zz, 4.5, [1.5, 1, 0.5], 0.8);
        } else {
          shopfront(T, w, h, h.shop);
          if (no % 5 !== 3 && no % 5 !== 1) awning(T, 0.3, w - 0.3, 3.0, 1.25, SHOPS[h.shop].awning);
          else for (let a = 0.8; a < w - 0.3; a += 1.6) { const [x, y, zz] = T.P(a, 2.55, 0.75); put(props, SPH(6, 4), x, y, zz, 0.24, 0.3, 0.24, '#ff7a3a', { glow: 1, top: '#ffd27a', uv: [-1 - rand(), 1, -1, 0] }); }
          const s = sign(T, 0.5, 4.15, 1.35, false, R.sign[h.shop], NEON[h.shop][0]);
          if (h.shop === 2) { const e = T.P(w * 0.6, 3.1, 1.7); puffs(...e); }   // the soup is on
          light(s[0], s[1], s[2] + 0.8, 4.2, NEON[h.shop][1], 0.7);
        }
        // Upstairs
        const look = { lintel: rand() < 0.6, shutter: rand() < 0.45 ? pick(['#3f7d77', '#7b3f4d', '#46619c', '#4f7a4a', '#f1e6d2']) : null, plants: rand() < 0.75 };
        const cols = Math.max(2, Math.floor(w / (look.shutter ? 2.45 : 2.05)));
        const tall = h.extra && h.extra.startsWith('tall') ? Number(h.extra[4]) : -1;
        for (let f = 0; f < h.n; f++) for (let i = 0; i < cols; i++) {
          const a = (i + 0.5) * w / cols + (tall >= 0 ? 0.25 : 0), y = G + f * FLOOR + 0.72;
          if (h.extra === 'bay' && f === 0 && i === Math.floor(cols / 2)) continue;
          if (h.extra === 'balcony' && f === Math.min(1, h.n - 1)) { if (i === 0) { balcony(T, w * 0.12, w * 0.88, G + f * FLOOR + 0.1, 0); } const q = litWindow(); T.pic(a - 0.58, a + 0.58, G + f * FLOOR + 0.12, G + f * FLOOR + 2.3, 0.05, R.window[q], winLight(q)); continue; }
          windowAt(T, a, y, jetty, 1.12, 1.55, TRIM, look);
        }
        if (h.extra === 'bay') {                  // a bay window: its near side is a lit window that looks at us
          const a = (Math.floor(cols / 2) + 0.5) * w / cols, y = G + 0.35;
          T.bx(walls, a - 1.05, a + 1.05, y, y + 2.15, 0, 0.95, TRIM, { shade: 0.1 }); T.bx(walls, a - 0.8, a + 0.8, y - 0.3, y, 0, 0.7, wall);
          T.pic(a - 0.95, a - 0.02, y + 0.3, y + 1.9, 0.99, R.window[2], winLight(2)); T.pic(a + 0.02, a + 0.95, y + 0.3, y + 1.9, 0.99, R.window[4], winLight(4));
          T.toUs(a - 1.09, 0.08, 0.9, y + 0.3, y + 1.9, R.window[6], winLight(6));
          T.slope(walls, a - 1.15, a + 1.15, y + 2.15, 1.08, y + 2.85, 0, roof); T.tri(walls, [a - 1.15, y + 2.15, 0], [a - 1.15, y + 2.15, 1.08], [a - 1.15, y + 2.85, 0], roof, {});
        }
        if (h.extra === 'timber') {
          const beam = '#5a3a34';
          for (let a = 0; a <= w + 0.01; a += w / (cols * 2)) T.bx(walls, Math.max(0, a - 0.08), Math.min(w, a + 0.08), G, H, jetty, jetty + 0.06, beam, { noTop: true, noEnd: true, shade: 0 });
          T.bx(walls, 0, w, G - 0.02, G + 0.22, 0, jetty + 0.1, beam); T.bx(walls, 0, w, H - 0.2, H, jetty, jetty + 0.08, beam); T.bx(walls, 0, w, G + 0.45, G + 0.58, jetty, jetty + 0.05, beam, { noTop: true });
        }
        if (tall >= 0) { const s = sign(T, 0.36, G + 1.75, 3.1, true, R.tall[tall], ['#4a2a10', '#103a54', '#4a3a10', '#4a1a34', '#2c4012'][tall]); light(s[0], s[1], s[2] + 0.8, 5, NEON[[2, 4, 0, 1, 6][tall]][1], 0.8); }
        // The end wall that stands over a lower neighbour: a window, or a painted wall
        let top = H;
        // The roof
        if (h.roof === 'pitch') {
          top = H + 2.5;
          tiles(T, -0.12, w + 0.12, H - 0.12, jetty + 0.5, top, -3, roof, 5);
          T.bx(walls, -0.12, w + 0.12, H - 0.24, H - 0.05, jetty, jetty + 0.52, TRIM);
          T.tri(walls, [0, H, -6], [0, H, jetty], [0, top - 0.12, -3], wall, lap);
          { const p = [[H - 0.36, jetty + 0.54], [top - 0.26, -3], [H + 0.02, jetty + 0.54], [top + 0.14, -3]].map(v => T.P(-0.16, ...v)); faces(walls, [k < 0 ? [p[1], p[0], p[3], p[2]] : p], TRIM, { shade: 0 }); }
          const d = w > 7.6 ? [w * 0.28, w * 0.72] : [w * 0.5];
          for (const a of d) dormer(T, a, H + 0.42, jetty - 0.25, wall, roof);
          chimney(T, w * (no % 2 ? 0.12 : 0.9), top - 0.3, -2.2, 1.2);
        } else if (h.roof === 'step') {
          const st = 4, hh = 0.68;
          for (let i = 0; i < st; i++) { const m = i * w * 0.115; T.bx(walls, m, w - m, H + i * hh, H + (i + 1) * hh, -0.6, 0.02, wall, { shade: 0, noTop: true, ...lap }); T.bx(walls, m - 0.07, w - m + 0.07, H + (i + 1) * hh - 0.05, H + (i + 1) * hh + 0.1, -0.66, 0.1, TRIM); }
          top = H + st * hh; const q = litWindow(); T.pic(w / 2 - 0.5, w / 2 + 0.5, H + 0.3, H + 1.7, 0.06, R.window[q], winLight(q));
          faces(walls, [k < 0 ? [T.P(0, H, -6), T.P(0, H, -0.6), T.P(w / 2, top - 0.3, -6), T.P(w / 2, top - 0.3, -0.6)] : [T.P(0, H, -0.6), T.P(0, H, -6), T.P(w / 2, top - 0.3, -0.6), T.P(w / 2, top - 0.3, -6)]], roof, { shade: 0.2 });
        } else if (h.roof === 'gable') {
          top = H + 2.7;
          T.tri(walls, [0, H, jetty], [w, H, jetty], [w / 2, top - 0.1, jetty], wall, { shade: 0, ...lap });
          for (let r = 0; r < 4; r++) { const f = r / 4, g = (r + 1) / 4, a = -0.2 + (w / 2 + 0.2) * f, b = -0.2 + (w / 2 + 0.2) * g, y0 = H - 0.15 + 2.85 * f, y1 = H - 0.15 + 2.85 * g, o1 = jetty + 0.42; for (let q = 0; q < 3; q++) { const u = o1 - q * 1.3, v = q < 2 ? u - 1.3 : -6, c = '#' + new THREE.Color(roof).offsetHSL(0, 0, (rand() - 0.5) * 0.07 + (r % 2 ? 0.022 : -0.012)).getHexString(); faces(walls, [k < 0 ? [T.P(a, y0, v), T.P(a, y0, u), T.P(b, y1, v), T.P(b, y1, u)] : [T.P(a, y0, u), T.P(a, y0, v), T.P(b, y1, u), T.P(b, y1, v)]], c, { shade: 0.25 }); } }
          for (const s of [0, 1]) { const a = s ? w + 0.2 : -0.2, p = [[a, H - 0.38, jetty + 0.42], [a, H - 0.12, jetty + 0.42], [w / 2, top - 0.23, jetty + 0.42], [w / 2, top + 0.03, jetty + 0.42]].map(v => T.P(...v)); if (s) faces(walls, [[T.P(a, H - 0.3, jetty), T.P(a, H - 0.3, jetty + 0.42), T.P(w / 2, top - 0.15, jetty), T.P(w / 2, top - 0.15, jetty + 0.42)]], '#7d6a86', { shade: 0, both: true }); faces(walls, [(s === 0) === (k < 0) ? [p[0], p[2], p[1], p[3]] : [p[2], p[0], p[3], p[1]]], TRIM, { shade: 0 }); }
          const q = litWindow(); T.pic(w / 2 - 0.5, w / 2 + 0.5, H + 0.25, H + 1.65, jetty + 0.06, R.window[q], winLight(q));
          chimney(T, w * 0.24, H + 1.6, -2.6, 1.5);
        } else if (h.roof === 'mansard') {
          top = H + 2.2;
          T.bx(walls, 0, w, H - 0.14, H + 0.1, 0, 0.42, TRIM);
          tiles(T, 0, w, H + 0.1, 0.22, top, -0.9, roof, 5);
          T.tri(walls, [0, H, -0.9], [0, H, 0.22], [0, top, -0.9], roof, {}); T.bx(walls, 0, w, H, top, -6, -0.9, roof, { noTop: true });
          T.bx(walls, -0.05, w + 0.05, top, top + 0.16, -1.1, -0.72, TRIM);
          for (let i = 0; i < Math.min(3, cols); i++) dormer(T, (i + 0.5) * w / Math.min(3, cols), H + 0.3, 0.12, TRIM, roof);
          chimney(T, w * 0.12, top, -2, 1.1);
        } else {
          T.bx(walls, -0.06, w + 0.06, H, H + 0.3, -0.4, 0.45, TRIM); T.bx(walls, 0, w, H + 0.3, H + 0.85, -0.3, 0.06, wall, lap); T.bx(walls, 0, 0.3, H, H + 0.85, -6, 0, wall, lap);
          for (let i = 0; i < 9; i++) T.bx(walls, 0.2 + i * (w - 0.6) / 8, 0.4 + i * (w - 0.6) / 8, H - 0.3, H, 0, 0.3, TRIM, { noTop: true });
          top = H + 0.85;
          for (let i = 0; i < 4; i++) { const [x, , zz] = T.P(0.8 + i * (w - 1.6) / 3, 0, -0.9); put(props, ICO(), x, top + 0.25, zz, 0.62, 0.6 + rand() * 0.4, 0.62, pick(LEAF), { top: '#8fd07a', turn: i }); }
          const [x, , zz] = T.P(w * 0.5, 0, -3); put(walls, CYL(9), x, top, zz, 1, 1.5, 1, '#8a5a44'); put(walls, CYL(9, 0.02), x, top + 1.5, zz, 1.15, 0.7, 1.15, '#5b5f92');
        }
        if (H - before > 2.2 && no) {
          const y = Math.max(before + 0.3, H - 2.2), i = litWindow();
          T.toUs(-0.04, -2.6, -1.5, y, y + 1.5, R.window[i], winLight(i)); if (before < H - 2.6) T.toUs(-0.04, -4.6, -3.5, y, y + 1.5, R.window[(i + 5) % 12], winLight((i + 5) % 12));
        }
        // Posters and small things by the wall
        if (h.arch) T.pic(w - 0.72, w - 0.12, 1.2, 2, 0.04, R.poster[5]);
        tops[k].push({ z, w, H, top, X });
        before = h.roof === 'pitch' ? H + 0.4 : H;
        z -= w;
      });
    }

    // ---- The pavement: one picture of 6 x 6 m; split across so that the lamplight can lie on it
    for (const k of [-1, 1]) for (let z = 0; z > -LONG + 0.1; z -= 3) {
      pics.row(z);
      const u = [0, 0.2, 0.45, 0.72, 1], v0 = ((-z / 3) % 2) / 2, [a, b, c, d] = R.paving;
      for (let i = 0; i < 4; i++) {
        const x0 = EDGE + u[i] * 6.7, x1 = EDGE + u[i + 1] * 6.7, U0 = a + (c - a) * u[i] + (i ? 0 : 0.001), U1 = a + (c - a) * u[i + 1] - (i < 3 ? 0 : 0.001), V0 = b + (d - b) * v0 + 0.001, V1 = b + (d - b) * (v0 + 0.5) - 0.001;
        faces(pics, [k > 0 ? [[x0, 0.2, z], [x1, 0.2, z], [x0, 0.2, z - 3], [x1, 0.2, z - 3]] : [[-x1, 0.2, z], [-x0, 0.2, z], [-x1, 0.2, z - 3], [-x0, 0.2, z - 3]]], '#c4c6de', { flat: true, uv: k > 0 ? [U0, V0, U1, V1] : [U1, V0, U0, V1] });
      }
      walls.row(z);
      faces(walls, [k > 0 ? [[EDGE, 0, z - 3], [EDGE, 0, z], [EDGE, 0.2, z - 3], [EDGE, 0.2, z]] : [[-EDGE, 0, z], [-EDGE, 0, z - 3], [-EDGE, 0.2, z], [-EDGE, 0.2, z - 3]]], '#8d93b8', { flat: true });
    }

    // ---- Lamps, bollards and the lights strung between them
    const bulb = (x, y, z, r, color, top) => put(props, OCT(), x, y, z, r, r * 1.25, r, color, { glow: 1, top });
    const wire = (p, q) => { const d = 0.022; faces(props, [[[p[0] - d, p[1] - d, p[2]], [q[0] - d, q[1] - d, q[2]], [p[0] + d, p[1] + d, p[2]], [q[0] + d, q[1] + d, q[2]]]], '#39406a', { flat: true, both: true }); };
    /** Lights on a sagging wire from p to q. each(x, y, z, i) hangs one up. */
    function string(p, q, sag, n, each, pieces = 6) {
      const on = t => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - sag * 4 * t * (1 - t), p[2] + (q[2] - p[2]) * t];
      for (let i = 0; i < pieces; i++) { const a = on(i / pieces), b = on((i + 1) / pieces); props.row(a[2]); wire(a, b); }
      for (let i = 0; i < n; i++) { const a = on((i + 0.5) / n); props.row(a[2]); each(a[0], a[1], a[2], i); }
    }
    const lantern = (x, y, z, r, c, i) => {
      const hang = [-1 - (i % 7) * 0.13, 1, -1 - (i % 7) * 0.13, 0.55];
      put(props, r > 0.4 ? SPH(8, 5) : SPH(6, 4), x, y - r * 1.15, z, r, r * 1.05, r, c[0], { glow: 1, top: c[1], uv: hang });
      put(props, CYL(5), x, y - r * 0.26, z, r * 0.42, r * 0.24, r * 0.42, '#4a2430', { uv: hang }); if (r > 0.4) put(props, CYL(5), x, y - r * 2.36, z, r * 0.36, r * 0.22, r * 0.36, '#4a2430', { uv: hang });
    };
    const PAPER = [['#ff5a3c', '#ffb45e'], ['#ffa02e', '#ffe08a'], ['#ff6f8e', '#ffc2b0'], ['#8f7bff', '#d9c8ff'], ['#35a8e8', '#aee6ff']];
    const LX = EDGE + 1.55;
    for (const k of [-1, 1]) for (let i = 0; i < LONG / LAMP_EVERY; i++) {
      const z = -4 - i * LAMP_EVERY + (k > 0 ? 0 : -LAMP_EVERY / 2), x = k * LX;
      if (z < -LONG) continue;
      props.row(z); glows.row(z);
      put(props, CYL(8, 0.7), x, 0.2, z, 0.24, 0.5, 0.24, '#3d4a74'); put(props, CYL(6, 0.75), x, 0.6, z, 0.085, 4.4, 0.085, '#3d4a74', { shade: 0.1 });
      props.box(1.1, 0.07, 0.07, x + k * 0.35, 4.75, z, '#3d4a74', { uv: STILL });
      put(props, CYL(6, 1.45), x + k * 0.8, 4.05, z, 0.17, 0.5, 0.17, '#ffc060', { glow: 1, top: '#fff2c0' }); put(props, CYL(6, 0.1), x + k * 0.8, 4.55, z, 0.32, 0.24, 0.32, '#3d4a74');
      put(props, CYL(6, 1.45), x, 5.0, z, 0.17, 0.5, 0.17, '#ffc060', { glow: 1, top: '#fff2c0' }); put(props, CYL(6, 0.1), x, 5.5, z, 0.32, 0.26, 0.32, '#3d4a74');
      halo(x + k * 0.4, 4.7, z + 0.3, 1.7, 1.6, '#6b4618');
      light(x + k * 0.5, 4.2, z, 7.4, [1.5, 0.95, 0.42], 1.05); light(x + k * 1.2, 1.2, z, 4.6, [1.5, 0.95, 0.42], 0.55);
      const zz = z - LAMP_EVERY;                    // along the pavement, and from every lamp over to the houses
      string([x, 5.35, z], [x, 5.35, zz], 0.85, 11, (a, b, c, j) => bulb(a, b - 0.1, c, 0.08, ['#ffcf6a', '#ffcf6a', '#ff9a5a'][j % 3], '#fff4cc'), 6);
      string([x, 5.35, z], [k * (X0 - 0.1), 6.3, z - 6], 0.35, 4, (a, b, c, j) => lantern(a, b, c, 0.27, PAPER[(i + j) % 3], i + j), 4);
      for (const b of [-4.9, -9.8, -14.7]) { props.row(z + b); put(props, CYL(6, 0.85), k * (EDGE + 0.55), 0.2, z + b, 0.12, 0.72, 0.12, '#47527e'); put(props, CYL(7, 0.3), k * (EDGE + 0.55), 0.92, z + b, 0.15, 0.1, 0.15, '#a3abd0'); }
    }
    // Lanterns from roof to roof, all of them more than 9.5 m over the road
    [-14, -53, -92, -131].forEach((z, i) => string([-X0, 12.6, z], [X0, 12.6, z - 2], 1.5, 9, (a, b, c, j) => lantern(a, b, c, 0.44, PAPER[(i + j) % 5], i * 3 + j), 8));

    // ---- Stalls
    const CLOTH = [['#e8604c', '#fff1dc'], ['#3f9fb0', '#f4f7ea'], ['#f0a83c', '#fff3d8'], ['#8f6fd0', '#f1eaff'], ['#4fa870', '#f6ffe8'], ['#d85a86', '#fff0f4']];
    function stall(k, z, no, kind) {
      const T = side(k, z, X0), w = 3.4, o0 = 1.9, o1 = 3.7, c = CLOTH[no % 6], y = 0.2;
      props.row(z); pics.row(z); glows.row(z);
      for (const [a, o] of [[0.06, o1], [w - 0.06, o1], [0.06, o0], [w - 0.06, o0]]) { const p = T.P(a, y, o); put(props, CYL(5), ...p, 0.05, 2.75, 0.05, WOOD); }
      T.bx(props, 0.1, w - 0.1, y, y + 0.85, o0 + 0.35, o1 - 0.12, '#8a5636', { shade: 0.5 });
      for (let i = 0; i < 6; i++) T.slope(props, 0.12 + i * (w - 0.24) / 6, 0.12 + (i + 1) * (w - 0.24) / 6, y + 0.36, o1 - 0.09, y + 0.86, o1 - 0.07, c[i % 2], { shade: 0.2 });
      faces(pics, [k < 0 ? [T.P(0.14, y + 0.88, o1 - 0.05), T.P(w - 0.14, y + 0.88, o1 - 0.05), T.P(0.14, y + 1.2, o0 + 0.5), T.P(w - 0.14, y + 1.2, o0 + 0.5)] : [T.P(w - 0.14, y + 0.88, o1 - 0.05), T.P(0.14, y + 0.88, o1 - 0.05), T.P(w - 0.14, y + 1.2, o0 + 0.5), T.P(0.14, y + 1.2, o0 + 0.5)]], '#ffffff', { flat: true, uv: R.goods[kind % 6], glow: 0.72 });
      // The cloth: two slopes with stripes and a hem, open to the near end
      const n = 7, m = (o0 + o1) / 2, yt = y + 3.25, yl = y + 2.62;
      for (let i = 0; i < n; i++) {
        const a0 = -0.15 + i * (w + 0.3) / n, a1 = -0.15 + (i + 1) * (w + 0.3) / n, q = c[i % 2];
        T.slope(props, a0, a1, yl, o1 + 0.3, yt, m, q, { shade: 0.1 }); T.slope(props, a0 + 0.02, a1 - 0.02, yl - 0.26, o1 + 0.3, yl, o1 + 0.3, q, { shade: 0.3 });
      }
      T.tri(props, [-0.15, yl, o0 - 0.3], [-0.15, yl, o1 + 0.3], [-0.15, yt, m], c[0], { shade: 0 });
      T.bx(props, -0.17, -0.13, yl - 0.26, yl, o0 - 0.3, o1 + 0.3, c[1], { shade: 0.3 });
      for (const [i, a] of [[0, 0.15], [1, w * 0.55]]) { const p = T.P(a, yl - 0.2, o1 + 0.12); lantern(p[0], p[1], p[2], 0.2, PAPER[(no + i) % 2], no + i); }
      const p = T.P(w / 2, 2, o1 + 0.2); light(p[0], 2.2, p[2] + 0.6, 5.2, [1.6, 0.95, 0.4], 1.1); halo(p[0], 2.5, p[2] + 1.2, 1.7, 1.2, '#432a10');
      const v = T.P(w * 0.45, 0.2, o0 + 0.1); person(v[0], v[2], -k * Math.PI / 2, no + 40, false);
      if (kind === 2 || kind === 5) { const b = T.P(0.5, y + 1.0, o0 + 0.95); put(props, CYL(9), ...b, 0.34, 0.42, 0.34, '#8f98b4', { top: '#d8def0' }); puffs(b[0], 1.9, z + 0.35); }
    }

    // ---- The people of the market: a coat, a head, a hat; whoever is `up` hops with both arms in the air
    const COAT = ['#e8604c', '#3f9fb0', '#f0a83c', '#8f6fd0', '#4fa870', '#d85a86', '#4a78c8', '#ece2cc'], SKIN = ['#f2c39a', '#c98a5e', '#8a5638', '#f7d5b5', '#a8694a'], HAIR = ['#3a2430', '#8a4a28', '#e0b050', '#5a3a6a', '#d8d4e4'];
    function person(x, z, turn, no, up) {
      const ph = up ? 0.05 + (no * 0.37) % 0.9 : 0, move = { uv: [ph, 0, ph, 0] }, coat = COAT[(no * 3) % 8], skin = SKIN[(no * 7) % 5], hair = HAIR[(no * 2) % 5], s = 0.94 + (no * 0.17) % 0.18, y = 0.2;
      const b = (g, dx, dy, dz, sx, sy, sz, c, o = {}) => { const cs = Math.cos(turn), sn = Math.sin(turn); put(props, g, x + (dx * cs + dz * sn) * s, y + dy * s, z + (-dx * sn + dz * cs) * s, sx * s, sy * s, sz * s, c, { turn, ...move, ...o }); };
      for (const q of [-1, 1]) if (up) b(CYL(4), q * 0.13, 0, 0, 0.09, 0.5, 0.09, '#39406a');
      b(CYL(7, 0.62), 0, 0.38, 0, 0.36, 0.82, 0.3, coat); b(SPH(6, 3), 0, 1.18, 0, 0.235, 0.12, 0.19, coat, { shade: 0 });
      b(SPH(7, 5), 0, 1.47, 0, 0.25, 0.27, 0.25, skin, { shade: 0.1, glow: 0.55 });
      if (no % 3 === 0) { b(SPH(7, 4), 0, 1.6, -0.05, 0.28, 0.24, 0.27, COAT[(no * 3 + 2) % 8]); b(OCT(), 0, 1.84, -0.03, 0.09, 0.09, 0.09, '#ffffff'); } else if (no % 3 === 1) { b(SPH(7, 4), 0, 1.56, -0.09, 0.28, 0.25, 0.24, hair); b(ICO(), 0, 1.84, -0.1, 0.13, 0.13, 0.13, hair); } else { b(CYL(9), 0, 1.6, 0, 0.42, 0.04, 0.42, hair, { top: hair }); b(CYL(8, 0.8), 0, 1.62, 0, 0.25, 0.24, 0.25, hair); }
      if (up) for (const q of [-1, 1]) b(OCT(), q * 0.09, 1.47, 0.235, 0.03, 0.045, 0.03, '#2a2036', { flat: true });
      if (up) b(OCT(), 0, 1.36, 0.225, 0.07, 0.035, 0.03, '#8a2f3c', { flat: true });
      b(CYL(6), 0, 1.14, 0, 0.21, 0.13, 0.2, COAT[(no * 5 + 1) % 8]);                  // scarf
      for (const q of [-1, 1]) {
        const arm = up ? { roll: q * -0.42, uv: [ph, 0, ph, 1] } : { roll: q * -2.7 };
        b(CYL(5, 0.8), q * 0.24, 1.08, 0, 0.085, 0.56, 0.085, coat, arm);
        if (up) b(OCT(), q * 0.49, 1.66, 0, 0.1, 0.1, 0.1, skin, { uv: [ph, 1, ph, 1], shade: 0, glow: 0.55 });
      }
    }

    function cat(x, y, z, turn, color) {
      const b = (g, dx, dy, dz, sx, sy, sz, o = {}) => put(props, g, x + dx * Math.cos(turn) + dz * Math.sin(turn), y + dy, z - dx * Math.sin(turn) + dz * Math.cos(turn), sx, sy, sz, color, { turn, ...o });
      b(SPH(7, 5), 0, 0.24, 0, 0.19, 0.27, 0.23); b(SPH(7, 5), 0, 0.58, 0.1, 0.18, 0.16, 0.16, { shade: 0 });
      for (const q of [-1, 1]) { b(CYL(4, 0.05), q * 0.1, 0.68, 0.1, 0.07, 0.15, 0.05); put(props, OCT(), x + (q * 0.07) * Math.cos(turn) + 0.25 * Math.sin(turn), y + 0.6, z - (q * 0.07) * Math.sin(turn) + 0.25 * Math.cos(turn), 0.032, 0.04, 0.032, '#d8ff8a', { glow: 1 }); }
      b(CYL(5, 0.6), 0.16, 0.05, -0.16, 0.055, 0.55, 0.055, { roll: -0.7, uv: [-2, 0, -2, 1.6] });
    }

    function bike(x, z, k, color) {
      props.row(z);
      const y = 0.2 + 0.36, flat = { turn: -k * Math.PI / 2, tilt: 0 }, bar = (z0, y0, z1, y1, c = color, t = 0.035) => { const dz = z1 - z0, dy = y1 - y0, l = Math.hypot(dz, dy); put(props, CYL(4), x, 0.2 + y0, z + z0, t, l, t, c, { tilt: Math.atan2(dz, dy) }); };
      for (const q of [-0.55, 0.55]) { put(props, RING(14), x, y, z + q, 0.38, 0.38, 0.38, '#2b3050', { ...flat, both: true, flat: true }); put(props, OCT(), x, y, z + q, 0.05, 0.05, 0.05, '#c8cfe8'); }
      bar(-0.55, 0.36, -0.36, 0.95); bar(-0.4, 0.8, 0.12, 0.36); bar(-0.4, 0.8, 0.22, 0.78); bar(0.12, 0.36, 0.24, 0.9); bar(0.55, 0.36, 0.12, 0.36); bar(0.55, 0.36, 0.22, 0.78);
      props.box(0.5, 0.05, 0.05, x, 1.15, z - 0.36, '#c8cfe8', { uv: STILL }); props.box(0.16, 0.08, 0.3, x, 1.1, z + 0.26, '#5a3a34', { uv: STILL }); props.box(0.34, 0.26, 0.3, x, 0.95, z - 0.68, '#c08a50', { uv: STILL });
      for (let i = 0; i < 3; i++) put(props, ICO(), x - 0.1 + i * 0.1, 1.27, z - 0.68 + (i % 2) * 0.1, 0.12, 0.12, 0.12, PETAL[i]);
    }
    function crates(x, z, no) {
      props.row(z);
      for (const [dx, y, dz, t] of [[0, 0.2, 0, 0.1], [0.05, 0.2, -0.85, -0.1], [0.02, 0.72, -0.35, 0.25]]) { props.box(0.72, 0.5, 0.72, x + dx, y, z + dz, '#b07a48', { top: '#4a2e22', turn: t, uv: STILL }); props.box(0.76, 0.09, 0.76, x + dx, y + 0.42, z + dz, '#d09a60', { top: '#5a3826', turn: t, uv: STILL }); }
      const c = [['#ff8a3c'], ['#d8433c'], ['#9ad05a']][no % 3][0];
      for (let i = 0; i < 6; i++) put(props, ICO(), x - 0.18 + (i % 3) * 0.2, 1.27 + (i === 4 ? 0.08 : 0), z - 0.5 + Math.floor(i / 3) * 0.24, 0.15, 0.14, 0.15, c, { shade: 0.1 });
    }
    function tree(x, z) {
      props.row(z);
      props.box(0.8, 0.6, 0.8, x, 0.2, z, '#5a6a9a', { top: '#4a3a34', uv: STILL }); put(props, CYL(6, 0.7), x, 0.8, z, 0.1, 1.2, 0.1, WOOD);
      put(props, SPH(9, 6), x, 2.5, z, 0.8, 0.82, 0.8, '#3f9a5c', { top: '#86cf78', shade: 0.45 });
      for (let i = 0; i < 7; i++) bulb(x + Math.cos(i * 2.4) * 0.76, 2.1 + (i % 4) * 0.25, z + Math.abs(Math.sin(i * 2.4)) * 0.7, 0.05, '#ffd98a', '#fff4cc');
    }

    /** A plain dark patch on the paving, so that nothing floats. */
    const shadow = (x, z, w, d) => put(props, DISC(9), x, 0.225, z, w, d, 1, '#4b4d70', { flat: true, tilt: -Math.PI / 2 });
    const SPOT = X0 - 2.6;
    [[-1, -9, 0], [-1, -36, 2], [-1, -62, 1], [-1, -95, 5], [-1, -127, 3], [1, -21, 5], [1, -49, 0], [1, -78, 4], [1, -108, 2], [1, -141, 1]].forEach(([k, z, kind], i) => { props.row(z); shadow(k * (X0 - 2.75), z - 1.7, 1.35, 2.2); stall(k, z, i, kind); });
    [[-1, -17], [-1, -19], [-1, -47], [-1, -48.6], [-1, -73], [-1, -106], [-1, -107.7], [-1, -139], [-1, -150], [1, -4], [1, -5.8], [1, -31], [1, -32.5], [1, -60], [1, -61.8], [1, -90], [1, -120], [1, -121.7], [1, -133]].forEach(([k, z], i) => { props.row(z); shadow(k * (EDGE + 2.0 + (i % 3) * 0.45), z, 0.5, 0.42); person(k * (EDGE + 2.0 + (i % 3) * 0.45), z, -k * 0.75, i, true); });
    [[-1, -26, '#e8604c'], [-1, -84, '#4a9fd0'], [1, -41, '#f0b83c'], [1, -99, '#58b088'], [1, -128, '#d85a86']].forEach(([k, z, c]) => { props.row(z); shadow(k * (EDGE + 2.6), z, 0.35, 1); bike(k * (EDGE + 2.6), z, k, c); });
    [[-1, -29], [-1, -56], [-1, -116], [1, -14], [1, -71], [1, -114]].forEach(([k, z], i) => { props.row(z); shadow(k * (SPOT + 0.4), z - 0.4, 0.75, 1.1); crates(k * (SPOT + 0.4), z, i); });
    [[-1, -52], [-1, -79], [-1, -121], [-1, -145], [1, -10], [1, -37], [1, -66], [1, -86], [1, -137]].forEach(([k, z]) => { props.row(z); shadow(k * (EDGE + 2.9), z, 0.75, 0.75); tree(k * (EDGE + 2.9), z); });
    [[-1, -29.4, 1.24, '#f2e8dc'], [1, -71.4, 1.24, '#e89a4a'], [-1, -88, 0.2, '#3a3450'], [1, -26, 0.2, '#8f94b0']].forEach(([k, z, y, c]) => { props.row(z); if (y < 1) shadow(k * (SPOT + 0.4), z, 0.32, 0.3); cat(k * (SPOT + 0.4), y, z, -k * 0.6, c); });
    // Two more sit on the roofs against the sky
    for (const [k, i] of [[-1, 2], [1, 5], [-1, 10]]) { const h = tops[k][i]; props.row(h.z); cat(k * (h.X + 3), h.top + 0.02, h.z - h.w * 0.35, 0.3, '#4a4468'); }

    // Laundry between the houses' upper windows
    for (const [k, i] of [[-1, 4], [1, 1], [1, 13], [-1, 13]]) {
      const h = tops[k][i], x = k * (h.X - 0.9), y = 6.55;
      string([x, y, h.z - 0.4], [x, y, h.z - h.w + 0.4], 0.12, 5, (a, b, c, j) => {
        const l = [1.0, 0.7, 1.15, 0.8, 0.95][j], d = 0.46, col = ['#fff4e4', '#ff9f8a', '#8fd0e8', '#ffd98a', '#d0b8ff'][(j + i) % 5];
        faces(props, [k < 0 ? [[a, b - l, c + d], [a, b - l, c - d], [a, b, c + d], [a, b, c - d]] : [[a, b - l, c - d], [a, b - l, c + d], [a, b, c - d], [a, b, c + d]]], col, { both: true, shade: 0.1, uv: [-1 - j * 0.2, 2, -1 - j * 0.2, 0] });
      }, 3);
    }

    // Behind the rows: a clock tower and a few high gables, so the town goes on
    for (const [k, z, w, h, c, r] of [[-1, -44, 6, 17, '#7f74a8', '#5b5f92'], [1, -88, 7, 15.5, '#a87a8c', '#8f3f4a'], [-1, -112, 8, 14.5, '#8a86b8', '#6b4a7c'], [1, -30, 7, 14.5, '#7a8ab8', '#45678a'], [1, -146, 6, 18, '#9a7fa8', '#45678a']]) {
      const T = side(k, z, X0 + 8.5); walls.row(z); pics.row(z);
      T.bx(walls, 0, w, 4, h, -w, 0, c, { noTop: true, shade: 0.2 });
      T.bx(walls, -0.2, w + 0.2, h, h + 0.4, -w, 0.3, TRIM);
      const p = T.P(w / 2, h + 0.4, -w / 2); put(walls, CYL(4, 0.02), ...p, w * 0.74, h > 16 ? 6 : 3.4, w * 0.74, r, { turn: Math.PI / 4 });
      if (h > 16) { const f = T.P(0, h - 2.4, -w / 2); put(walls, DISC(20), f[0], f[1], f[2] + 0.06, 1.55, 1.55, 1, '#ffe7a8', { glow: 0.85 }); put(walls, DISC(20), f[0], f[1], f[2] + 0.04, 1.85, 1.85, 1, '#54487c', { flat: true });
        faces(walls, [[[f[0] - 0.09, f[1], f[2] + 0.1], [f[0] + 0.09, f[1], f[2] + 0.1], [f[0] - 0.06, f[1] + 1.3, f[2] + 0.1], [f[0] + 0.06, f[1] + 1.3, f[2] + 0.1]], [[f[0] - 0.12, f[1], f[2] + 0.11], [f[0] + 0.12, f[1], f[2] + 0.11], [f[0] - 0.03, f[1] + 0.95, f[2] + 0.11], [f[0] + 0.12, f[1] + 0.92, f[2] + 0.11]]], '#3a2a50', { flat: true });
      } else for (const o of [-2.2, -4.4]) T.toUs(-0.05, o - 0.6, o + 0.6, h - 2.6, h - 0.9, R.window[(o < -3 ? 1 : 5)], winLight(1));
    }

    /** Leaves out every triangle that shows its back wherever the street has moved it to: nearly half of all round bodies. */
    function unseen(g) {
      const P = g.attributes.position.array, I = g.index.array, keep = [];
      for (let i = 0; i < I.length; i += 3) {
        const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        if (nx * nx + ny * ny + nz * nz < 1e-12) continue;
        // The best chance to see it: the camera anywhere from 4 m left to 4 m right, 3.5 to 11 m up, 5 to 160 m before it (nearer than that it is out of the picture)
        const x = -P[a], y = -P[a + 1];
        if (Math.max(nx * (x - 4), nx * (x + 4)) + Math.max(ny * (y + 3.5), ny * (y + 11)) + Math.max(nz * 5, nz * 160) > 0) keep.push(I[i], I[i + 1], I[i + 2]);
      }
      g.setIndex(keep);
    }

    // ---- Light. Once, for every corner that is not a lamp itself: what the shops, lamps, stalls and signs throw on it.
    function bake(g, strength) {
      unseen(g);
      g.computeVertexNormals();
      const P = g.attributes.position.array, N = g.attributes.normal.array, C = g.attributes.tint.array, L = g.attributes.glow.array, cell = 6, n = Math.ceil(LONG / cell) + 3, grid = [...Array(n)].map(() => []);
      for (const l of lights) for (const shift of [-LONG, 0, LONG]) {     // the street joins up with itself
        const z = l.z + shift, a = Math.max(0, Math.floor((-z - l.r) / cell) + 1), b = Math.min(n - 1, Math.floor((-z + l.r) / cell) + 1);
        for (let i = a; i <= b; i++) grid[i].push(l.x, l.y, z, l.r, l.c[0], l.c[1], l.c[2]);
      }
      for (let i = 0, v = 0; i < P.length; i += 3, v++) {
        if (L[v] > 0.5) continue;
        const list = grid[Math.max(0, Math.min(n - 1, Math.floor(-P[i + 2] / cell) + 1))];
        let r = 0, gr = 0, b = 0;
        const floor = N[i + 1] > 0.9 && P[i + 1] < 0.4;          // the ground shows the light best
        for (let j = 0; j < list.length; j += 7) {
          const dx = list[j] - P[i], dy = list[j + 1] - P[i + 1], dz = list[j + 2] - P[i + 2], d2 = dx * dx + dy * dy + dz * dz, R2 = list[j + 3] * list[j + 3];
          if (d2 >= R2) continue;
          const d = Math.sqrt(d2) + 0.01, f = 1 - d2 / R2, k = f * f * (floor ? f * 1.5 : 1) * (0.35 + 0.65 * Math.max(0, (dx * N[i] + dy * N[i + 1] + dz * N[i + 2]) / d)) * strength;
          r += list[j + 4] * k; gr += list[j + 5] * k; b += list[j + 6] * k;
        }
        // Never more than about twice as bright: the colours must stay colours
        if (floor) { C[i] *= 0.6 + 2.7 * r / (1 + r * 0.45); C[i + 1] *= 0.62 + 2.5 * gr / (1 + gr * 0.5); C[i + 2] *= 0.76 + 0.9 * b / (1 + b * 0.6); continue; }
        C[i] *= 1 + 1.5 * r / (1 + r * 0.55); C[i + 1] *= 1 + 1.5 * gr / (1 + gr * 0.55); C[i + 2] *= 1 + 1.2 * b / (1 + b * 0.55);
      }
      g.deleteAttribute('normal');
      tally.push(g.index.count / 3);
      return g;
    }

    tally.push(glows.count());
    // Halo on the left half, a puff of steam on the right
    const soft = kit.paint(128, 64, ctx => {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 128, 64);
      for (const x of [32, 96]) { const g = ctx.createRadialGradient(x, 32, 0, x, 32, 31); g.addColorStop(0, '#fff'); g.addColorStop(0.3, x < 64 ? '#777' : '#aaa'); g.addColorStop(0.65, x < 64 ? '#222' : '#383838'); g.addColorStop(1, '#000'); ctx.fillStyle = g; ctx.fillRect(x - 32, 0, 64, 64); }
    });
    const strip = { loop: LONG, front: BACK, span };
    const change = (mesh, pairs) => { let v = mesh.material.vertexShader; for (const [a, b] of pairs) { if (!v.includes(a)) console.warn('market: the kit changed, no', a); v = v.replace(a, b); } mesh.material.vertexShader = v; return mesh; };
    const at0 = 'bend(vec3(position.xy, z))';

    // uv on the walls is not a picture: 1 means "painted wall", which is a little redder, bluer or paler on each lap.
    change(kit.scenery(bake(walls.geometry(), 1), strip), [['paint(z);', `paint(z); float lap = mod(floor((${BACK}.0 - row - uAt) / ${LONG}.0), 3.0);
      vC *= mix(vec3(1.0), lap < 0.5 ? vec3(1.0) : lap < 1.5 ? vec3(1.12, 0.9, 0.84) : vec3(0.84, 1.0, 1.1), uv.x);`]]);
    kit.scenery(bake(pics.geometry(), 1), { ...strip, map: atlas });
    // uv on the small things says how they move. x > 0: hops, x its rhythm; x < 0: hangs and swings. y: how much this corner swings.
    change(kit.scenery(bake(props.geometry(), 0.85), strip), [[at0, 'bend(vec3(position.xy + sway(), z))'], ['void main(){', `vec2 sway(){ if (uv.x == 0.0) return vec2(0.0);
      if (uv.x < 0.0) return vec2(sin(uTime * 1.5 + uv.x * 9.0) * 0.07 * uv.y, 0.0);
      float t = uTime * (5.0 + uv.x * 1.6) + uv.x * 40.0; return vec2(sin(t * 1.3) * 0.16 * uv.y, abs(sin(t)) * 0.2); }
      void main(){`]]);
    // glow on the halos is the phase of a puff of steam: it rises, grows thin and starts again.
    change(kit.glows(glows.geometry(), { ...strip, map: soft }), [[at0, 'bend(vec3(position.x + puff * 0.25, position.y + puff * 1.9, z))'], ['void main(){', 'void main(){ float puff = glow > 0.0 ? fract(uTime * 0.45 + glow) : 0.0;'], ['vC = tint * uLamp * (1.0 - haze(z));', 'vC = tint * uLamp * (1.0 - haze(z)) * (glow > 0.0 ? 4.0 * puff * (1.0 - puff) * (1.0 - puff) * 1.4 : 1.0);']]);
    for (const key in cache) cache[key].dispose();
    if (window.SH_RUNNER_MARKET_INFO) window.SH_RUNNER_MARKET_INFO(tally);     // triangles: halos, walls, pictures, props
    return {};
  }

  window.SH_RUNNER_DISTRICTS.market = { build, paintAtlas };
})();
