// Midnight Runner: the district "skyway". The road is a bridge high over the city while the sky turns violet.
//
// What makes it feel HIGH: the parapet is low and open, the first roofs lie well under the road so that you look down on
// them, there are holes between them where you see down to the lit streets, and everything gets darker, bluer and at last
// amber (street light) on its way down (`deep`).
//
// Four meshes: the bridge with its rails and the railway (repeats every 132 m), the city as painted corners and the
// city with a picture (windows, billboards; both every 264 m), the lights that move (cars, searchlights, beacons).
// Now and then also the train, the airship, and the wall or the haze where the city ends. Only the sides of a body that
// the camera can see are made: the camera never leaves the road, so a house on the right needs no right side and no back.
// That halves the triangles.
(function () {
  'use strict';

  const DOWN = -22;                       // where the streets are
  const LONG = 264, LOT = 24;             // the city repeats after LONG metres: eleven lots on each side
  const RAIL_X = -14.6, RAIL_Y = -4;      // the railway beside the road, on the left
  const AW = 2048, AH = 1536;             // the one picture

  // --- The picture: x, y, w, h in pixels ---------------------------------------------------------------------------
  const AD = i => [(i % 4) * 480, Math.floor(i / 4) * 360, 480, 360];
  const ART = {
    milk: AD(0), cards: AD(1), robot: AD(2), cat: AD(3), logo: AD(4), sun: AD(5), shoe: AD(6), hull: AD(7),
    hotel: [1920, 0, 128, 480], tea: [1920, 480, 128, 480],
    car: [0, 720, 840, 150], cab: [840, 720, 180, 150], clock: [1024, 720, 176, 176], glass: [1200, 720, 512, 176],
  };
  const WIN = i => [i * 512, 1024, 512, 512];           // four kinds of windows, 16 x 16 of them each
  const uvOf = (r, inset = 2) => [(r[0] + inset) / AW, 1 - (r[1] + r[3] - inset) / AH, (r[0] + r[2] - inset) / AW, 1 - (r[1] + inset) / AH];

  const NIGHT = '#0b1530', SKY = '#38bdf8', VIOLET = '#a78bfa', ROSE = '#fb7185', YELLOW = '#facc15', WHITE = '#f8fafc';
  const FONT = 'Fredoka, system-ui, sans-serif';

  function paintAtlas(ctx, art, rand) {
    const S = SH.stage3d;
    const grad = (x, y, h, ...c) => { const g = ctx.createLinearGradient(x, y, x, y + h); c.forEach((k, i) => g.addColorStop(i / (c.length - 1), k)); return g; };
    const rect = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
    const disc = (c, x, y, r) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
    const oval = (c, x, y, a, b, turn = 0) => { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y, a, b, turn, 0, 7); ctx.fill(); };
    const round = (c, x, y, w, h, r) => { ctx.fillStyle = c; S.roundRect(ctx, x, y, w, h, r); ctx.fill(); };
    const text = (t, x, y, size, c, align = 'center', w) => { ctx.font = `700 ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = c; ctx.fillText(t, x, y, w); };
    const poly = (c, ...p) => { ctx.fillStyle = c; ctx.beginPath(); p.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.fill(); };
    const moon = (c, x, y, r) => {                      // a crescent as one shape, so that it needs no empty canvas under it
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, -0.12, Math.PI * 1.5 - 0.35, false);
      ctx.quadraticCurveTo(x - r * 0.62, y + r * 0.62, x + r * 0.99, y - r * 0.12); ctx.fill();
    };
    const star = (x, y, r, c = WHITE) => poly(c, [x, y - r], [x + r * 0.25, y - r * 0.25], [x + r, y], [x + r * 0.25, y + r * 0.25], [x, y + r], [x - r * 0.25, y + r * 0.25], [x - r, y], [x - r * 0.25, y - r * 0.25]);
    const ad = (r, draw) => { ctx.save(); ctx.beginPath(); ctx.rect(...r); ctx.clip(); ctx.translate(r[0], r[1]); draw(); ctx.restore(); };
    const frame = c => { ctx.strokeStyle = c; ctx.lineWidth = 12; ctx.strokeRect(9, 9, 462, 342); };

    rect('#b4b2b8', 0, 0, AW, AH);

    ad(ART.milk, () => {                                // a moon that takes a bath in a glass of milk
      rect(grad(0, 0, 360, '#2b2a86', '#6d4bd0'), 0, 0, 480, 360);
      for (const [x, y, k] of [[40, 60, 9], [210, 40, 6], [452, 50, 8], [250, 130, 5], [30, 200, 6]]) star(x, y, k);
      moon('#ffe27a', 352, 128, 74);
      disc(NIGHT, 316, 132, 6); ctx.strokeStyle = NIGHT; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(330, 150, 13, 0.5, 2.4); ctx.stroke();
      poly('#cfe6ff', [264, 158], [440, 158], [420, 336], [284, 336]);
      poly('#ffffff', [270, 196], [434, 196], [417, 328], [287, 328]);
      oval('#ffffff', 352, 196, 82, 15); oval('#e4ecff', 352, 198, 60, 8);
      text('MOON', 132, 118, 84, WHITE); text('MILK', 132, 200, 84, '#ffe27a');
      text('Goodnight, in a glass', 132, 282, 25, '#d9d2ff');
      frame('#ffe27a');
    });
    ad(ART.cards, () => {
      rect(grad(0, 0, 360, '#0c1a48', '#16306e'), 0, 0, 480, 360);
      disc('#1d3f8c', 240, 330, 220);
      [SKY, VIOLET, ROSE, YELLOW].forEach((c, i) => {
        ctx.save(); ctx.translate(240, 410); ctx.rotate((i - 1.5) * 0.3); ctx.translate(-58, -300);
        S.drawCard(ctx, 116, 164, c, i === 3 ? { moon: true } : { letter: 'AKQ'[i] }); ctx.restore();
      });
      text('ONE MORE ROUND?', 240, 62, 50, WHITE);
      text('You said that an hour ago', 240, 318, 26, '#ffe27a');
      frame(SKY);
    });
    ad(ART.robot, () => {
      rect(grad(0, 0, 360, '#ff9e8c', '#f0587a'), 0, 0, 480, 360);
      round('#d8e4ff', 44, 116, 176, 142, 34); round('#22305e', 62, 138, 140, 84, 24);
      ctx.strokeStyle = '#7ff0ff'; ctx.lineWidth = 9; ctx.lineCap = 'round';
      for (const x of [100, 164]) { ctx.beginPath(); ctx.arc(x, 170, 16, 0.3, 2.84); ctx.stroke(); }
      rect('#d8e4ff', 128, 84, 8, 34); disc(YELLOW, 132, 80, 13);
      round('#aebfe8', 26, 164, 18, 46, 8); round('#aebfe8', 220, 164, 18, 46, 8);
      round('#7a5be0', 14, 252, 236, 94, 30); round('#ffffff', 14, 244, 236, 30, 14);
      text('z', 226, 116, 40, WHITE); text('z', 252, 84, 54, WHITE); text('Z', 288, 46, 70, WHITE);
      text('EVEN', 366, 138, 54, WHITE); text('ROBOTS', 366, 192, 54, WHITE); text('NAP', 366, 252, 66, '#ffe27a');
      frame(WHITE);
    });
    ad(ART.cat, () => {
      rect(grad(0, 0, 360, '#10316e', '#1f7fb8'), 0, 0, 480, 360);
      disc('#ffe9a6', 330, 150, 116); disc('#f7d684', 370, 120, 20); disc('#f7d684', 296, 196, 14);
      const c = '#131a40';
      oval(c, 330, 262, 62, 78); disc(c, 330, 172, 48);
      poly(c, [288, 158], [292, 100], [326, 130]); poly(c, [372, 158], [368, 100], [334, 130]);
      ctx.strokeStyle = c; ctx.lineWidth = 17; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(382, 306); ctx.bezierCurveTo(470, 300, 400, 220, 452, 202); ctx.stroke();
      oval('#fff27a', 312, 172, 11, 13); oval('#fff27a', 348, 172, 11, 13); rect(c, 310, 161, 4, 22); rect(c, 346, 161, 4, 22);
      rect('#0d1330', 0, 322, 480, 38);
      text('CAT', 124, 86, 84, WHITE); text('NAP', 124, 160, 84, WHITE); text('CAFÉ', 124, 234, 74, '#ffe27a');
      text('open all night', 124, 290, 27, '#cfeaff');
      frame('#ffe9a6');
    });
    ad(ART.logo, () => {
      rect(grad(0, 0, 360, '#1b1650', '#54329c'), 0, 0, 480, 360);
      for (let i = 0; i < 18; i++) star(24 + (i * 97) % 440, 24 + (i * 53) % 130, 3 + i % 4, '#cfc4ff');
      if (art.logo) { const w = 400, h = w * art.logo.height / art.logo.width; ctx.drawImage(art.logo, 40, 150 - h / 2, w, h); } else text('Small Hours', 240, 150, 70, WHITE);
      S.drawFanStrip(ctx, 40, 246, 400, 10, 1);
      text('Play till sunrise', 240, 300, 42, '#ffe27a');
      frame(VIOLET);
    });
    ad(ART.sun, () => {
      rect(grad(0, 0, 360, '#5a3aa8', '#f0587a', '#ffb45e'), 0, 0, 480, 360);
      for (let i = 0; i < 11; i++) { const a = Math.PI * (1 + i / 10); poly('#ffd27a', [240, 286], [240 + Math.cos(a - 0.06) * 300, 286 + Math.sin(a - 0.06) * 300], [240 + Math.cos(a + 0.06) * 300, 286 + Math.sin(a + 0.06) * 300]); }
      disc('#fff0a0', 240, 286, 104); disc('#ffffff', 240, 286, 84);
      rect('#3b2478', 0, 282, 480, 78);
      for (let i = 0; i < 4; i++) round('#ff9f7a', 170 + i * 14, 292 + i * 14, 140 - i * 28, 6, 3);
      text('SUNRISE', 240, 74, 86, WHITE); text('05:45. Be there.', 240, 146, 38, '#fff0a0');
      frame('#ffd27a');
    });
    ad(ART.shoe, () => {
      rect(grad(0, 0, 360, '#0f9c94', '#0b4f86'), 0, 0, 480, 360);
      for (let i = 0; i < 6; i++) round('#3fd6c6', 14 + (i % 3) * 26, 176 + i * 24, 110 - (i % 2) * 40, 8, 4);
      ctx.save(); ctx.translate(140, 150); ctx.rotate(-0.14);
      ctx.fillStyle = '#fff4e4'; ctx.beginPath(); ctx.moveTo(20, 20); ctx.quadraticCurveTo(46, 46, 90, 26); ctx.lineTo(120, 26); ctx.quadraticCurveTo(170, 84, 262, 98); ctx.quadraticCurveTo(300, 108, 296, 146); ctx.lineTo(14, 146); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fb7185'; ctx.beginPath(); ctx.moveTo(18, 70); ctx.quadraticCurveTo(110, 130, 296, 132); ctx.lineTo(296, 146); ctx.lineTo(14, 146); ctx.closePath(); ctx.fill();
      round('#ffe27a', 4, 142, 302, 26, 13); moon('#6d4bd0', 78, 92, 26);
      ctx.strokeStyle = '#6d4bd0'; ctx.lineWidth = 8; ctx.lineCap = 'round'; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(122 + i * 18, 44 + i * 15); ctx.lineTo(146 + i * 18, 30 + i * 16); ctx.stroke(); }
      ctx.restore();
      text('RUN NOW', 240, 66, 78, WHITE); text('Sleep some other time', 240, 124, 29, '#ffe27a');
      frame('#ffe27a');
    });
    ad(ART.hull, () => {                                // the airship seen from its side; lit from below by the city
      rect(grad(0, 0, 360, '#fff6e6', '#f3e4f6', '#b9a4ea', '#7a5cc4'), 0, 0, 480, 360);
      for (let i = 0; i < 9; i++) rect('rgba(90,60,150,.16)', i * 60 - 2, 0, 4, 360);
      rect('#fb7185', 0, 236, 480, 16); rect('#facc15', 0, 256, 480, 8); rect('#38bdf8', 0, 268, 480, 8);
      round('#1b1650', 104, 96, 272, 122, 26);
      if (art.logo) { const w = 240, h = Math.min(108, w * art.logo.height / art.logo.width); ctx.drawImage(art.logo, 240 - h * art.logo.width / art.logo.height / 2, 157 - h / 2, h * art.logo.width / art.logo.height, h); } else text('Small Hours', 240, 157, 44, WHITE);
    });
    for (const [r, word, c, back] of [[ART.hotel, 'HOTEL', '#ffd9e2', '#a02c5c'], [ART.tea, 'TEA', '#fff2b8', '#1c5f86']]) ad(r, () => {
      rect(back, 0, 0, 128, 480); ctx.strokeStyle = c; ctx.lineWidth = 7; ctx.strokeRect(9, 9, 110, 462);
      moon(c, 62, 62, 34);
      const n = word.length, step = n > 3 ? 72 : 100;
      for (let i = 0; i < n; i++) text(word[i], 64, 148 + i * step, n > 3 ? 78 : 96, c);
      if (n === 3) star(64, 440, 20, c);
    });

    // The train's side: cream over violet, long lit windows with people in them
    ad(ART.car, () => {
      rect('#aaa7b4', 0, 0, 840, 150); rect('#5b4a9c', 0, 96, 840, 54); rect(YELLOW, 0, 92, 840, 7); rect('#3a3166', 0, 140, 840, 10);
      for (let i = 0; i < 7; i++) {
        const x = 22 + i * 116, door = i === 2 || i === 5;
        round(grad(x, 18, 70, '#ffe9b0', '#ffd27c'), x, 18, 98, door ? 108 : 62, 9);
        if (door) { rect('#6a5f86', x + 46, 18, 6, 108); rect('#5b4a9c', x, 92, 98, 5); }
        else for (let j = 0; j < 2; j++) if ((i * 3 + j) % 4) { const px = x + 24 + j * 44; disc('#54407a', px, 48, 11); round('#54407a', px - 16, 58, 32, 26, 9); rect('#aaa7b4', x, 80, 98, 4); }
      }
    });
    ad(ART.cab, () => { rect('#aaa7b4', 0, 0, 180, 150); rect('#5b4a9c', 0, 96, 180, 54); rect(YELLOW, 0, 92, 180, 7); round('#ffe2a0', 34, 20, 112, 60, 12); for (const x of [22, 158]) disc('#ff5a6a', x, 114, 12); text('05:45', 90, 116, 30, '#ffe27a'); });
    ad(ART.clock, () => {                               // a clock with the moon in it
      rect('#8a86a0', 0, 0, 176, 176); disc('#ffffff', 88, 88, 80); disc('#fff0c0', 88, 88, 72); moon('#ffd45e', 88, 88, 40);
      for (let i = 0; i < 12; i++) { ctx.save(); ctx.translate(88, 88); ctx.rotate(i * Math.PI / 6); rect('#46306e', -3, -68, 6, i % 3 ? 9 : 17); ctx.restore(); }
      ctx.strokeStyle = '#46306e'; ctx.lineCap = 'round'; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(88, 88); ctx.lineTo(114, 118); ctx.stroke(); ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(88, 88); ctx.lineTo(60, 34); ctx.stroke();
    });
    ad(ART.glass, () => {                               // a greenhouse or a skylight from outside: warm panes with leaves behind
      rect(grad(0, 0, 176, '#fff2b4', '#ffd98a'), 0, 0, 512, 176);
      for (let i = 0; i < 30; i++) oval(['#5f9c5a', '#7cb35c', '#477f5c'][i % 3], 10 + (i * 71) % 500, 176 - (i * 37) % 66, 10 + i % 5 * 3, 22, (i % 7 - 3) * 0.25);
      for (let i = 0; i <= 8; i++) rect('#6d6688', i * 64 - 3, 0, 6, 176);
      rect('#6d6688', 0, 0, 512, 6); rect('#6d6688', 0, 84, 512, 5); rect('#6d6688', 0, 168, 512, 8);
    });

    // Windows. The wall is a light grey that takes the colour of the corners; a lit window is bright enough to shine by itself.
    const LIT = ['#ffe4a4', '#ffd382', '#ffc46c', '#ffedc4', '#ffd382', '#ffe4a4', '#ffb9a0', '#c4e6ff'];
    for (let kind = 0; kind < 4; kind++) {
      const [X, Y] = WIN(kind), wall = '#b2b0b8';
      rect(wall, X, Y, 512, 512);
      for (let r = 0; r < 16; r++) {
        const busy = rand();                            // whole floors are awake or asleep: more like a house than noise
        for (let c = 0; c < 16; c++) {
          const x = X + c * 32, y = Y + r * 32, lit = rand() < (busy > 0.72 ? 0.72 : busy > 0.3 ? 0.36 : 0.12), tone = LIT[Math.floor(rand() * LIT.length)], pick = rand();
          const dark = pick < 0.5 ? '#4a4f7c' : '#3f436e', sheen = '#7d7fb0';
          if (kind === 0) {                             // brick, windows with a sill and a lintel
            if (r % 2) rect('#a5a2ac', x, y + 1, 32, 2);
            rect('#8b8894', x, y + 14, 5, 2); rect('#8b8894', x + 27, y + 7, 5, 2);
            rect('#cfccd2', x + 6, y + 3, 20, 3); rect('#cfccd2', x + 4, y + 27, 24, 3); rect('#77748a', x + 4, y + 30, 24, 2);
            rect(lit ? tone : dark, x + 7, y + 6, 18, 21);
            if (lit) { if (pick < 0.4) rect('#e08f6a', x + 7, y + 6, 18, 7); else if (pick < 0.62) { rect('#c98a72', x + 7, y + 6, 5, 21); rect('#c98a72', x + 20, y + 6, 5, 21); } else if (pick < 0.7) { disc('#5a3f66', x + 15, y + 17, 4); rect('#5a3f66', x + 11, y + 21, 9, 6); } } else rect(sheen, x + 7, y + 6, 18, 5);
            rect('#8d8a9c', x + 15, y + 6, 2, 21); rect('#8d8a9c', x + 7, y + 15, 18, 2);
          } else if (kind === 1) {                      // glass from floor to floor
            rect(lit ? tone : grad(x, y, 28, sheen, dark), x + 2, y + 5, 29, 26);
            if (lit && pick < 0.5) rect('#c08a78', x + 2, y + 22, 29, 9); else if (lit && pick < 0.6) rect('#6a4a72', x + 9, y + 15, 6, 16);
            rect('#8e8ca4', x, y + 1, 32, 4);
          } else if (kind === 2) {                      // tall narrow windows between piers
            rect('#c0bec4', x, y, 5, 32); rect('#98959f', x + 5, y + 25, 27, 7);
            for (const k of [7, 20]) { rect(lit ? tone : dark, x + k, y + 2, 10, 23); if (!lit) rect(sheen, x + k, y + 2, 10, 6); else if (pick < 0.3) rect('#d08a6c', x + k, y + 2, 10, 8); }
          } else {                                      // lofts: a big window for every second bay
            if (c % 2) continue;
            rect('#8b8894', x, y + 29, 64, 3);
            rect(lit ? tone : dark, x + 5, y + 5, 54, 21);
            if (lit) { if (pick < 0.5) { oval('#6d9a5c', x + 14, y + 22, 6, 7); rect('#7a4a58', x + 34, y + 18, 16, 8); } if (pick > 0.35) disc('#ffffff', x + 42, y + 10, 3); } else { rect(sheen, x + 5, y + 5, 54, 5); }
            for (const k of [18, 32, 45]) rect('#77748a', x + k, y + 5, 2, 21);
            rect('#77748a', x + 5, y + 14, 54, 2);
          }
        }
      }
    }
  }

  // --- The workshop of this file: like kit.shape(), but it leaves out what the camera cannot see, colours by height and
  // cuts windows out of the picture by the metre ----------------------------------------------------------------------
  function maker(THREE, kit) {
    const colours = new Map(), KX = -0.421, KY = 0.722, KZ = 0.551;
    const rgb = hex => { let c = colours.get(hex); if (!c) { const k = kit.srgb(hex); c = [k.r, k.g, k.b]; colours.set(hex, c); } return c; };
    const ico = [0, 1].map(d => { const g = new THREE.IcosahedronGeometry(1, d), a = Array.from(g.attributes.position.array); g.dispose(); return a; });

    return function make({ all, plain } = {}) {
      const P = [], T = [], G = [], R = [], UV = [], M = [];
      let row = 0, n = 0;
      // c: [r,g,b]; k: how light. The deeper, the darker and bluer, until the street lamps colour the walls from below.
      const corner = (x, y, z, c, l, glow, u, v, mv) => {
        let r = c[0] * l, g = c[1] * l, b = c[2] * l + (glow ? 0 : 0.02);
        if (!plain && !glow && y < -5) {
          const d = Math.min(1, (-5 - y) / 17), k = 1 - 0.62 * d, a = d * d * d;
          r = r * k + 0.05 * d + 0.52 * a; g = g * k + 0.03 * d + 0.25 * a; b = b * k + 0.15 * d - 0.04 * a;
        }
        P.push(x, y, z); T.push(r, g, b); G.push(glow); R.push(row); UV.push(u, v); if (mv) M.push(mv[0], mv[1], mv[2], mv[3]);
        n += 1;
      };
      const light = (nx, ny, nz) => 0.58 + 0.5 * Math.max(0, nx * KX + ny * KY + nz * KZ) + 0.12 * Math.max(0, ny);
      // Can a camera on the road see a face that looks this way, from something on side k?
      const seen = (k, nx, ny, nz) => all || ny > 0.05 || nz > 0.02 || -k * nx > 0.02;
      const m = {
        row(z) { row = z; return m; },
        /** near left, near right, far/top left, far/top right, counter-clockwise from where it is seen. foot, top: colours. */
        face(a, b, c, d, foot, o = {}) {
          const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], fx = c[0] - a[0], fy = c[1] - a[1], fz = c[2] - a[2];
          let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx; const len = Math.hypot(nx, ny, nz) || 1; nx /= len; ny /= len; nz /= len;
          const glow = o.glow || 0, l = glow || o.flat ? 1 : light(nx, ny, nz), f = rgb(foot), t = rgb(o.top || foot), low = l * (o.low ?? 1), uv = o.uv || [0, 0, 0, 0];
          const A = () => corner(a[0], a[1], a[2], f, low, glow, uv[0], uv[1], o.move), B = () => corner(b[0], b[1], b[2], f, low, glow, uv[2], uv[1], o.move);
          const C = () => corner(c[0], c[1], c[2], t, l, glow, uv[0], uv[3], o.moveTop || o.move), D = () => corner(d[0], d[1], d[2], t, l, glow, uv[2], uv[3], o.moveTop || o.move);
          A(); B(); C(); C(); B(); D();
          return m;
        },
        /** A body with a many-sided foot. pts: [x, z]...; to: how wide the top is (1 = straight). win: { kind, bay, floor }: windows. cap false: no lid. */
        poly(pts, y0, y1, color, o = {}) {
          let cx = 0, cz = 0; for (const p of pts) { cx += p[0] / pts.length; cz += p[1] / pts.length; }
          const k = o.side || Math.sign(cx) || 1, to = o.to ?? 1, tx = o.tx || 0;
          const up = pts.map(p => [cx + tx + (p[0] - cx) * to, y1, cz + (p[1] - cz) * to]);
          let run = o.seed || 0;
          pts.forEach((p, i) => {
            const j = (i + 1) % pts.length, q = pts[j]; let nx = -(q[1] - p[1]), nz = q[0] - p[0]; const len = Math.hypot(nx, nz);
            if (len < 1e-4) return;
            nx /= len; nz /= len;
            const flip = nx * ((p[0] + q[0]) / 2 - cx) + nz * ((p[1] + q[1]) / 2 - cz) < 0;
            if (flip) { nx = -nx; nz = -nz; }
            if (!seen(k, nx, 0, nz)) return;
            const s = flip ? q : p, e = flip ? p : q, su = flip ? up[j] : up[i], eu = flip ? up[i] : up[j];
            let uv = o.uv;
            if (o.win) {
              const w = o.win, cols = Math.max(1, Math.min(16, Math.round(len / w.bay))), rows = Math.max(1, Math.min(16, Math.round((y1 - y0) / w.floor))), r = WIN(w.kind);
              let c0 = (run * 5) % (17 - cols), r0 = (run * 7 + 3) % (17 - rows);
              if (w.kind === 3) c0 -= c0 % 2;
              run += 3;
              uv = [(r[0] + c0 * 32 + 1) / AW, 1 - (r[1] + (r0 + rows) * 32 - 1) / AH, (r[0] + (c0 + cols) * 32 - 1) / AW, 1 - (r[1] + r0 * 32 + 1) / AH];
            }
            m.face([s[0], y0, s[1]], [e[0], y0, e[1]], su, eu, color, { ...o, uv, top: o.up });
          });
          if (o.cap !== false && to > 0.02) {
            const lid = rgb(o.lid || o.up || color), l = o.glow ? 1 : light(0, 1, 0), g = o.glow || 0, area = pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
            const uv = o.lidUv || [0, 0];
            for (let i = 1; i < up.length - 1; i++) for (const p of area < 0 ? [up[0], up[i], up[i + 1]] : [up[0], up[i + 1], up[i]]) corner(p[0], p[1], p[2], lid, l, g, uv[0], uv[1]);
          }
          return m;
        },
        /** x, z: the middle. cut: how much of the corners is taken off. */
        box(x, y, z, w, h, d, color, o = {}) { return m.poly(rect(x, z, w, d, o.cut || 0), y, y + h, color, o); },
        tube(x, y, z, r, h, color, o = {}) { return m.poly(ring(x, z, r, o.sides || 8), y, y + h, color, o); },
        ball(x, y, z, r, color, o = {}) {
          const a = ico[o.detail || 0], c = rgb(color), t = rgb(o.up || color), k = Math.sign(x) || 1, sq = o.squash || 1;
          for (let i = 0; i < a.length; i += 9) {
            const mx = a[i] + a[i + 3] + a[i + 6], my = a[i + 1] + a[i + 4] + a[i + 7], mz = a[i + 2] + a[i + 5] + a[i + 8];
            if (!all && !(my > 0 || mz > 0.5 || -k * mx > 0.5)) continue;
            if (o.half && my < -0.1) continue;
            for (let j = i; j < i + 9; j += 3) { const h = a[j + 1] * 0.5 + 0.5, q = [c[0] + (t[0] - c[0]) * h, c[1] + (t[1] - c[1]) * h, c[2] + (t[2] - c[2]) * h]; corner(x + a[j] * r, y + a[j + 1] * r * sq, z + a[j + 2] * r, q, o.glow ? 1 : light(a[j], a[j + 1], a[j + 2]) * (0.72 + 0.28 * h), o.glow || 0, 0, 0); }
          }
          return m;
        },
        /** A beam between two points: one side to the camera, one to the road. */
        beam(a, b, t, color, o = {}) {
          const k = Math.sign(a[0]) || 1, dx = b[0] - a[0], dy = b[1] - a[1], flat = Math.abs(dy) < Math.abs(dx) + Math.abs(b[2] - a[2]);
          const h = t / 2, up = flat ? [0, h, 0] : [h, 0, 0];
          const quad = (n0, w) => { const p = [[a[0] - w[0], a[1] - w[1], a[2] - w[2]], [b[0] - w[0], b[1] - w[1], b[2] - w[2]], [a[0] + w[0], a[1] + w[1], a[2] + w[2]], [b[0] + w[0], b[1] + w[1], b[2] + w[2]]].map(q => [q[0] + n0[0] * h, q[1] + n0[1] * h, q[2] + n0[2] * h]);
            const e = p[1].map((v, i) => v - p[0][i]), f = p[2].map((v, i) => v - p[0][i]), c = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
            if (c[0] * n0[0] + c[1] * n0[1] + c[2] * n0[2] < 0) m.face(p[1], p[0], p[3], p[2], color, o); else m.face(p[0], p[1], p[2], p[3], color, o); };
          if (Math.abs(b[2] - a[2]) < Math.abs(dx) + Math.abs(dy)) quad([0, 0, 1], up);
          if (Math.abs(dx) < Math.abs(dy) + Math.abs(b[2] - a[2])) quad([-k, 0, 0], flat ? up : [0, 0, h]);
          if (flat) quad([0, 1, 0], Math.abs(dx) > Math.abs(b[2] - a[2]) ? [0, 0, h] : [h, 0, 0]);
          return m;
        },
        /** A soft spot of light that looks at the camera (or lies down): bright in the middle, nothing at the edge. For the lights only. */
        halo(x, y, z, rx, ry, color, o = {}) {
          const c = rgb(color), N = o.sides || 8;
          for (let i = 0; i < N; i++) {
            const a = i / N * Math.PI * 2, b = (i + 1) / N * Math.PI * 2;
            corner(x, y, z, c, 1, 1, 0, 0, o.move || STILL);
            for (const q of [a, b]) corner(x + Math.cos(q) * rx, o.lie ? y : y + Math.sin(q) * ry, o.lie ? z - Math.sin(q) * ry : z, c, 0, 1, 0, 0, o.move || STILL);
          }
          return m;
        },
        raw: corner,
        count: () => n / 3,
        geometry() {
          const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute;
          g.setAttribute('position', new F(P, 3)); g.setAttribute('tint', new F(T, 3)); g.setAttribute('glow', new F(G, 1)); g.setAttribute('row', new F(R, 1)); g.setAttribute('uv', new F(UV, 2));
          if (M.length) g.setAttribute('move', new F(M, 4));
          return kit.own(g);
        },
      };
      return m;
    };
  }
  const STILL = [0, 0, 0, 0];
  const rect = (x, z, w, d, c = 0) => { const a = w / 2, b = d / 2; return c ? [[x - a, z + b - c], [x - a + c, z + b], [x + a - c, z + b], [x + a, z + b - c], [x + a, z - b + c], [x + a - c, z - b], [x - a + c, z - b], [x - a, z - b + c]] : [[x - a, z + b], [x + a, z + b], [x + a, z - b], [x - a, z - b]]; };
  const ring = (x, z, r, n) => Array.from({ length: n }, (_, i) => { const a = (i + 0.5) / n * Math.PI * 2; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; });

  // --- Things that stand on roofs. s: plain corners, t: with the picture, l: moving lights -----------------------------
  function props(s, t, l, rand) {
    const p = {
      waterTower(x, y, z, r = 2, legs = 3.4) {
        for (const a of [-1, 1]) for (const b of [-1, 1]) s.beam([x + a * r * 0.75, y, z + b * r * 0.75], [x + a * r * 0.6, y + legs, z + b * r * 0.6], 0.26, '#6f6a96');
        s.beam([x - r * 0.7, y + 0.4, z + r * 0.72], [x + r * 0.6, y + legs - 0.3, z + r * 0.62], 0.14, '#6f6a96'); s.beam([x + r * 0.7, y + 0.4, z + r * 0.72], [x - r * 0.6, y + legs - 0.3, z + r * 0.62], 0.14, '#6f6a96');
        s.tube(x, y + legs, z, r * 1.18, 0.25, '#8d86b4', { sides: 10, lid: '#a59cc8' });
        s.tube(x, y + legs + 0.25, z, r, r * 1.7, '#b0705a', { sides: 10, up: '#d99a78', low: 0.7, cap: false });
        for (const k of [0.3, 1.0]) s.tube(x, y + legs + 0.25 + r * k, z, r * 1.03, 0.14, '#6a4a5a', { sides: 10, cap: false });
        s.tube(x, y + legs + 0.25 + r * 1.7, z, r * 1.15, r * 0.75, '#7a6cb0', { sides: 10, to: 0.02, up: '#b3a4e4' });
        s.ball(x, y + legs + 0.4 + r * 2.45, z, 0.2, '#ffe27a', { glow: 1 });
      },
      ac(x, y, z, k = 1) {
        s.box(x, y, z, 2.2 * k, 1.1 * k, 1.6 * k, '#a9aecb', { lid: '#ced2ea', low: 0.7 });
        s.tube(x, y + 1.1 * k, z, 0.62 * k, 0.12, '#5a5c86', { sides: 8, lid: '#3f4068' });
        s.box(x, y + 1.2 * k + 0.02, z, 1.1 * k, 0.04, 0.12, '#c8cce4'); 
      },
      vent(x, y, z) { s.tube(x, y, z, 0.28, 0.9, '#b8b4d4', { sides: 6, cap: false }); s.tube(x, y + 0.9, z, 0.55, 0.35, '#d8d4ee', { sides: 6, to: 0.5 }); },
      duct(x, y, z, len) { s.box(x, y + 0.35, z, 0.7, 0.6, len, '#a7a8c8', { lid: '#c9cae4' }); for (let i = 0; i < 3; i++) s.box(x, y, z - len / 2 + (i + 0.5) * len / 3, 0.9, 1.02, 0.18, '#7d7ca6'); },
      hut(x, y, z, c = '#b99ab4') {                     // the door to the stairs, with a lamp over it
        s.box(x, y, z, 2.6, 2.5, 3, c, { lid: '#d3c0da', low: 0.75 }); s.box(x, y + 2.5, z, 3, 0.2, 3.4, '#d9cbe2');
        s.box(x, y, z + 1.52, 1, 1.9, 0.06, '#ffd98a', { glow: 0.9 });
      },
      antenna(x, y, z, h) {
        s.tube(x, y, z, 0.16, h, '#b9b4d8', { sides: 4, to: 0.4 });
        for (const k of [0.55, 0.72, 0.86]) s.beam([x - 0.9 * (1.3 - k), y + h * k, z], [x + 0.9 * (1.3 - k), y + h * k, z], 0.09, '#b9b4d8');
        s.ball(x, y + h, z, 0.2, '#ff5a6a', { glow: 1 }); l.halo(x, y + h, z + 0.3, 1.1, 1.1, '#e0304a', { move: [0, 0, rand() * 6, 1] });
      },
      dish(x, y, z) { s.tube(x, y, z, 0.12, 1.2, '#8f8bb4', { sides: 4 }); s.ball(x, y + 1.6, z, 0.85, '#dcd9f0', { squash: 0.9 }); s.ball(x - Math.sign(x) * 0.5, y + 1.8, z + 0.6, 0.18, ROSE); },
      tree(x, y, z, h = 2.6, c = '#4f9a6c', up = '#9cd483') { s.tube(x, y, z, 0.16, h * 0.5, '#7a5560', { sides: 5, cap: false }); s.ball(x, y + h * 0.72, z, h * 0.38, c, { up, detail: 1 }); s.ball(x + h * 0.2, y + h * 0.98, z - 0.1, h * 0.24, c, { up }); },
      bush(x, y, z, r, c = '#4c9468', up = '#8fcf80') { s.ball(x, y + r * 0.4, z, r, c, { up, half: true }); },
      planter(x, y, z, w, d) { s.box(x, y, z, w, 0.5, d, '#c58a72', { lid: '#4c7f5c' }); const n = Math.max(1, Math.round(Math.max(w, d) / 1.5)); for (let i = 0; i < n; i++) p.bush(x + (w > d ? (i + 0.5) / n * w - w / 2 : 0), y + 0.5, z + (d >= w ? (i + 0.5) / n * d - d / 2 : 0), 0.62, '#4c9468', ['#8fcf80', '#f7a8c0', '#ffe08a'][i % 3]); },
      person(x, y, z, c, skin = '#e8b48c') { s.tube(x, y, z, 0.3, 1.05, c, { sides: 6, to: 0.7 }); s.ball(x, y + 1.32, z, 0.26, skin, { up: '#5a3a50' }); },
      lights(a, b, sag, n) {                            // a string of lamps; the wire is one thin beam per piece
        let last = a; const c = ['#ffe08a', '#ffd06a', '#ff9fb0', '#ffe9b4', '#a8e4ff'];
        for (let i = 1; i <= n; i++) { const k = i / n, q = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - Math.sin(k * Math.PI) * sag, a[2] + (b[2] - a[2]) * k]; s.beam(last, q, 0.05, '#5a4c7c'); if (i < n) s.ball(q[0], q[1] - 0.12, q[2], 0.17, c[i % c.length], { glow: 1 }); last = q; }
      },
      /** A billboard on legs, turned a little towards the runners. y: its feet. */
      board(x, y, z, w, h, pic, legs, edge = '#e9e4ff') {
        const k = Math.sign(x), a = -k * 0.42, cos = Math.cos(a), sin = Math.sin(a), at = (u, v, out = 0) => [x + u * cos + out * sin, y + legs + v, z - u * sin + out * cos];
        const quad = (u0, v0, u1, v1, out, c, o) => s.face(at(u0, v0, out), at(u1, v0, out), at(u0, v1, out), at(u1, v1, out), c, o);
        const b = 0.35;
        t.face(at(-w / 2, 0, 0.3), at(w / 2, 0, 0.3), at(-w / 2, h, 0.3), at(w / 2, h, 0.3), '#ffffff', { glow: 0.92, uv: uvOf(pic, 5) });
        quad(-w / 2 - b, h, w / 2 + b, h + b, 0.34, edge); quad(-w / 2 - b, -b, w / 2 + b, 0, 0.34, edge, { low: 0.7 });
        quad(-w / 2 - b, 0, -w / 2, h, 0.34, edge); quad(w / 2, 0, w / 2 + b, h, 0.34, edge);
        const e = -k * (w / 2 + b), q = [at(e, -b, 0.34), at(e, -b, -0.5), at(e, h + b, 0.34), at(e, h + b, -0.5)];
        if (k > 0) s.face(q[1], q[0], q[3], q[2], '#6f6796'); else s.face(q[0], q[1], q[2], q[3], '#6f6796');
        s.face(at(-w / 2 - b, h + b, 0.34), at(w / 2 + b, h + b, 0.34), at(-w / 2 - b, h + b, -0.5), at(w / 2 + b, h + b, -0.5), '#ffffff');
        // The walkway with its rail, and the lamps that light the picture from below
        s.face(at(-w / 2, -0.6, 1.5), at(w / 2, -0.6, 1.5), at(-w / 2, -0.6, 0), at(w / 2, -0.6, 0), '#8f88b8'); quad(-w / 2, -0.85, w / 2, -0.6, 1.5, '#6f6796');
        for (let i = 0; i < 4; i++) { const u = (i + 0.5) / 4 * w - w / 2, q0 = at(u, -0.5, 1.5); s.box(q0[0], q0[1], q0[2], 0.5, 0.3, 0.35, '#ffe9b4', { glow: 1 }); }
        for (const u of [-0.4, 0, 0.4]) { const f = at(u * w, -0.6, 0); s.beam([f[0], y, f[2]], f, 0.34, '#77709e'); }
        for (const u of [-0.4, 0]) { const f = at(u * w, -0.8, 0), g = at((u + 0.4) * w, 0, 0); s.beam([f[0], y + 0.2, f[2]], [g[0], y + legs - 0.7, g[2]], 0.16, '#77709e'); }
      },
      /** The logo's fan of four cards as a neon sign: every card in a white frame, held from below like a hand of cards. */
      cards(x, y, z, k) {
        [SKY, VIOLET, ROSE, YELLOW].forEach((c, i) => {
          const a = (1.5 - i) * 0.36, cs = Math.cos(a), sn = Math.sin(a), X = x + (i - 1.5) * 0.9 * k;
          const flat = (w, lo, hi, dz, col, glow) => { const q = (u, v) => [X + (u * cs - v * sn) * k, y + (u * sn + v * cs) * k, z + (i * 0.3 + dz) * k]; s.face(q(-w, lo), q(w, lo), q(-w, hi), q(w, hi), col, { glow }); };
          flat(1.95, 0.4, 7.0, 0, '#ffffff', 0.95); flat(1.62, 0.73, 6.67, 0.1, c, 0.95);
          const p = (u, v) => [X + (u * cs - v * sn) * k, y + (u * sn + v * cs) * k, z + (i * 0.3 + 0.2) * k];     // a white pip
          s.face(p(0, 2.6), p(0.75, 3.7), p(-0.75, 3.7), p(0, 4.8), '#ffffff', { glow: 1 });
        });
      },
    };
    return p;
  }

  // --- The bridge under the runners and the railway beside it: twelve metres at a time ----------------------------------
  function bridge(s, l, kit) {
    const E = kit.HALF + 0.42, BANNERS = kit.FAN;
    for (let i = 0; i < 11; i++) {
      const z0 = -i * 12, z1 = z0 - 12, zm = z0 - 6;
      s.row(z1);
      for (const k of [-1, 1]) {
        const at = (x, y, z) => [k * x, y, z];
        const run = (xa, ya, xb, yb, c, o) => (k > 0 ? s.face(at(xa, ya, z0), at(xb, yb, z0), at(xa, ya, z1), at(xb, yb, z1), c, o) : s.face(at(xb, yb, z0), at(xa, ya, z0), at(xb, yb, z1), at(xa, ya, z1), c, o));
        run(5.3, -0.04, E, -0.03, '#3a3f66'); run(E, 0.0, 6.5, 0.02, '#5a6092');                                // a narrow walk behind the kerb
        run(6.5, 0.02, 6.6, 0.42, '#5f6aa4', { top: '#7683bc' });
        run(6.6, 0.42, 7.1, 0.42, '#a9b8e4');                             // the parapet's smooth top
        run(7.1, 0.42, 7.75, -0.15, '#5a66a0'); run(7.75, -0.15, 7.9, -0.15, '#8d9cd0');
        for (let j = 0; j < 4; j++) {                                     // posts lean out over the edge
          const z = z0 - 1.5 - j * 3;
          s.beam(at(6.9, 0.42, z), at(7.12, 1.45, z), 0.13, '#8a8fc0');
        }
        for (const [x, y, w] of [[7.0, 0.82, 0.07], [7.12, 1.45, 0.13]]) s.beam(at(x, y, z0), at(x, y, z1), w, '#b9bee6');
        s.box(k * 7.05, 0.42, zm, 0.3, 0.28, 0.9, '#bcd0ff', { glow: 0.75 });       // small cool lamps: they count the metres
        if (i % 2 === (k > 0 ? 0 : 1)) {                                  // a tall lamp with a banner
          const x = 7.75, z = zm + 1.5;
          s.tube(k * x, -0.6, z, 0.3, 1.5, '#5f6498', { sides: 6, to: 0.7 });
          s.beam(at(x, 0.8, z), at(x, 7.2, z), 0.17, '#757bb0');
          s.beam(at(x, 7.2, z), at(x - 0.45, 8.0, z), 0.15, '#757bb0'); s.beam(at(x, 7.2, z), at(x + 0.9, 8.0, z), 0.15, '#757bb0');
          for (const [dx, r] of [[-0.6, 0.34], [1.05, 0.34]]) { s.tube(k * (x + dx), 8.05, z, 0.5, 0.3, '#8d92c6', { sides: 8, to: 0.4 }); s.ball(k * (x + dx), 7.86, z, r, '#fff0c4', { glow: 1, detail: 1 }); l.halo(k * (x + dx), 7.86, z + 0.4, 1.35, 1.35, '#8a5c3a'); }
          if (i % 4 < 2) {
          const c = BANNERS[(i + (k > 0 ? 0 : 2)) % 4], a = k > 0 ? x + 0.15 : -x - 1.35, low = 4.7;
          s.beam(at(x, 6.5, z), at(x + 1.45, 6.5, z), 0.09, '#b9bee6');
          s.face([a, low, z], [a + 1.2, low, z], [a, 6.45, z], [a + 1.2, 6.45, z], c, { flat: true, low: 0.62 });
          s.face([a, low, z], [a + 0.6, low - 0.55, z], [a, low + 0.01, z], [a + 1.2, low, z], c, { flat: true, low: 0.62 });
          }
        }
        if (i % 4 === 1) { s.box(k * 7.6, DOWN, zm, 1.6, 21, 3, '#8a86b8', { low: 0.8 }); s.box(k * 7.7, -2.4, zm, 2, 1.6, 4, '#a5a2ce'); }
      }
      // The railway: a slim steel bridge with one track
      const X = RAIL_X, Y = RAIL_Y, w = 2.3;
      s.face([X - w, Y, z0], [X + w, Y, z0], [X - w, Y, z1], [X + w, Y, z1], '#544f7e');
      for (let j = 0; j < 8; j++) s.face([X - 1.35, Y + 0.05, z0 - j * 1.5 - 0.2], [X + 1.35, Y + 0.05, z0 - j * 1.5 - 0.2], [X - 1.35, Y + 0.05, z0 - j * 1.5 - 0.75], [X + 1.35, Y + 0.05, z0 - j * 1.5 - 0.75], '#8f7f98');
      for (const x of [-0.8, 0.8]) s.face([X + x - 0.09, Y + 0.16, z0], [X + x + 0.09, Y + 0.16, z0], [X + x - 0.09, Y + 0.16, z1], [X + x + 0.09, Y + 0.16, z1], '#e2e0f6');
      s.face([X + w, Y - 1.9, z0], [X + w, Y - 1.9, z1], [X + w, Y + 0.3, z0], [X + w, Y + 0.3, z1], '#5668a4', { top: '#8aa0d8' });
      s.face([X + w - 0.25, Y + 0.3, z0], [X + w, Y + 0.3, z0], [X + w - 0.25, Y + 0.3, z1], [X + w, Y + 0.3, z1], '#c2d0f6');
      s.face([X - w, Y, z0], [X - w, Y, z1], [X - w, Y + 0.3, z0], [X - w, Y + 0.3, z1], '#8aa0d8');
      for (let j = 0; j < 4; j++) s.box(X + w + 0.06, Y - 1.9, z0 - 1.5 - j * 3, 0.14, 2.2, 0.22, '#9fb2e4', { side: -1 });
      for (let j = 0; j < 3; j++) s.beam([X - w + 0.1, Y, z0 - 2 - j * 4], [X - w + 0.1, Y + 1.15, z0 - 2 - j * 4], 0.09, '#97a4d6');
      s.beam([X - w + 0.1, Y + 1.15, z0], [X - w + 0.1, Y + 1.15, z1], 0.09, '#b7c2ea');
      if (i % 2) {                                      // legs that spread like an A, down to the street
        for (const a of [-1, 1]) { s.beam([X + a * 1.7, Y - 1.8, zm], [X + a * 3.1, DOWN, zm], 0.8, '#7183bc', { low: 1 }); }
        s.beam([X - 1.6, Y - 2.2, zm], [X + 1.7, Y - 2.2, zm], 0.7, '#8a9cd4'); s.beam([X - 2.1, Y - 12, zm], [X + 2.1, Y - 12, zm], 0.5, '#7183bc');
      }
      if (i % 4 === 2) {                                // a signal
        s.beam([X + w - 0.05, Y, zm], [X + w - 0.05, Y + 3.2, zm], 0.13, '#8d92c6'); s.box(X + w - 0.05, Y + 2.7, zm, 0.45, 1.1, 0.35, '#2e2f58');
        s.ball(X + w - 0.05, Y + 3.45, zm + 0.2, 0.15, '#7cf0b0', { glow: 1 });
      }
    }
  }

  // --- The city ---------------------------------------------------------------------------------------------------------
  const WALLS = ['#f07c5c', '#ffe2a8', '#7cc8d0', '#b79cf0', '#ff9a94', '#78a8f0', '#f6b468', '#8fd0b4'];
  const ROOFS = ['#7f8fc0', '#d8a488', '#6fa6b4', '#c8b498', '#8c84c4'];

  function city(s, t, l, rand) {
    const p = props(s, t, l, rand), any = a => a[Math.floor(rand() * a.length)];
    let seed = 1;
    /** A house up to y with windows, a ledge and a low wall round its roof. */
    const house = (x, z, w, d, y, wall, o = {}) => {
      const kind = o.kind ?? Math.floor(rand() * 4), foot = o.foot ?? DOWN, cut = o.cut || 0, roof = o.roof || any(ROOFS), trim = o.trim || '#e6dcf0';
      // Tall ones in two pieces, so that the light from the street stays at the foot
      const mid = y - foot > 22 ? foot + (y - foot) * 0.42 : foot;
      seed += 5;
      if (mid > foot) t.box(x, foot, z, w, mid - foot, d, wall, { cut, cap: false, win: { kind, bay: 2.1, floor: 3 }, seed });
      t.box(x, mid, z, w, y - mid, d, wall, { cut, cap: false, win: { kind, bay: 2.1, floor: 3 }, seed: seed + 2 });
      if (o.lids !== false) s.box(x, y - 0.9, z, w + 0.7, 0.5, d + 0.7, trim, { cut, low: 0.75 });
      s.box(x, y - 0.4, z, w + 0.3, 0.4, d + 0.3, wall, { cut, lid: roof });
      if (o.rim !== false) {
        const h = 0.75, k = Math.sign(x);
        s.box(x, y, z + d / 2 - 0.1, w + 0.4, h, 0.4, wall, { side: k, lid: trim }); s.box(x, y, z - d / 2 + 0.1, w + 0.4, h, 0.4, wall, { side: k, lid: trim });
        for (const q of [-1, 1]) s.box(x + q * (w / 2 - 0.0), y, z, 0.4, h, d - 0.2, wall, { side: k, lid: trim });
      }
      return y;
    };
    const lamp = (x, y, z, r = 1.6, c = '#7a5030') => l.halo(x, y, z, r, r, c);

    // What there is on the roofs beside the road. x: the middle, y: the roof, z: the middle of the lot, w, d: how big.
    const TOPS = {
      tower(x, y, z, w, d, k) { p.waterTower(x + k * w * 0.18, y, z - 1.5, 2.3, 3.6); p.ac(x - k * w * 0.26, y, z + d * 0.24); p.ac(x - k * w * 0.26, y, z - d * 0.02); p.vent(x + k * w * 0.1, y, z + d * 0.34); p.hut(x - k * w * 0.2, y, z - d * 0.33); p.duct(x + k * w * 0.36, y, z + d * 0.2, 6); },
      garden(x, y, z, w, d, k) {
        s.box(x, y, z, w - 2.4, 0.16, d - 2.4, '#5fa070', { lid: '#7cc07e' });
        s.box(x - k * w * 0.08, y + 0.1, z, 1.4, 0.12, d - 2.4, '#e4cfae', { lid: '#f0dcbc' });
        for (const [a, b, h] of [[0.28, 0.3, 3.4], [0.3, -0.28, 2.9], [-0.32, -0.32, 2.7], [-0.34, 0.1, 2.3]]) p.tree(x + k * w * a, y + 0.1, z + d * b, h, rand() < 0.4 ? '#b86a94' : '#4f9a6c', rand() < 0.4 ? '#ffb8cc' : '#a4d987');
        p.planter(x - k * w * 0.38, y, z + d * 0.33, 1.2, 4.6);
        // A pergola with a table under strings of light
        const px = x + k * w * 0.22, pz = z;
        for (const a of [-1, 1]) for (const b of [-1, 1]) s.beam([px + a * 2, y, pz + b * 1.8], [px + a * 2, y + 2.7, pz + b * 1.8], 0.18, '#d8a27c');
        for (let i = 0; i < 5; i++) s.beam([px - 2.4, y + 2.75, pz - 1.8 + i * 0.9], [px + 2.4, y + 2.75, pz - 1.8 + i * 0.9], 0.16, '#edb88e');
        s.tube(px, y, pz + 0.3, 0.9, 0.85, '#fff0dc', { sides: 8, to: 1.1 }); p.person(px - 1.3, y, pz + 0.5, SKY); p.person(px + 1.3, y, pz + 0.6, ROSE);
        p.lights([px - 2.1, y + 2.7, pz + 1.9], [x - k * w * 0.4, y + 2.4, z + d * 0.42], 0.6, 6); lamp(px, y + 2.2, pz + 2.1, 2.6);
      },
      saw(x, y, z, w, d, k) {                           // a workshop: a saw-tooth roof with glass that glows
        const n = 4, step = (d - 2) / n;
        for (let i = 0; i < n; i++) {
          const a = z + d / 2 - 1 - i * step, b = a - step, L = x - w / 2 + 1, R = x + w / 2 - 1;
          t.face([L, y, a], [R, y, a], [L, y + 2.7, a - 0.5], [R, y + 2.7, a - 0.5], '#ffffff', { uv: uvOf(ART.glass) });
          s.face([L, y + 2.7, a - 0.5], [R, y + 2.7, a - 0.5], [L, y, b], [R, y, b], '#9187ba', { top: '#776ca4' });
          s.beam([L, y + 2.75, a - 0.45], [R, y + 2.75, a - 0.45], 0.22, '#dcd4f2');
          const E = k > 0 ? L : R;
          if (k > 0) s.face([E, y, b], [E, y, a], [E, y + 0.02, b], [E, y + 2.7, a - 0.5], '#c78a86'); else s.face([E, y, a], [E, y, b], [E, y + 2.7, a - 0.5], [E, y + 0.02, b], '#c78a86');
        }
        s.tube(x + k * w * 0.3, y, z - d * 0.3, 0.8, 7.5, '#c97a68', { sides: 8, to: 0.72, up: '#e8a68c' }); s.tube(x + k * w * 0.3, y + 7.2, z - d * 0.3, 0.8, 0.5, '#f0d8d0', { sides: 8 });
      },
      laundry(x, y, z, w, d, k) {
        const c = [WHITE, '#ffb8c4', '#b8e0ff', '#ffe6a0', '#d4c4ff', '#ffffff', '#a4e4cc'];
        for (let j = 0; j < 3; j++) {
          const zz = z + d * (0.3 - j * 0.24), a = x - w * 0.4, b = x + w * 0.4;
          s.beam([a, y, zz], [a, y + 2.5, zz], 0.14, '#8d84b0'); s.beam([b, y, zz], [b, y + 2.5, zz], 0.14, '#8d84b0'); s.beam([a, y + 2.4, zz], [b, y + 2.4, zz], 0.05, '#d8d4ee');
          for (let u = a + 0.7, i = j * 3; u < b - 1.6; i++) { const ww = 0.9 + (i * 7 % 4) * 0.35, hh = 1.1 + (i * 5 % 3) * 0.3; s.face([u, y + 2.38 - hh, zz + 0.22], [u + ww, y + 2.38 - hh, zz + 0.1], [u, y + 2.38, zz], [u + ww, y + 2.38, zz], c[i % 7], { low: 0.8 }); u += ww + 0.35; }
        }
        p.hut(x + k * w * 0.28, y, z - d * 0.36, '#d8a08c'); p.dish(x - k * w * 0.32, y, z - d * 0.38); p.planter(x - k * w * 0.1, y, z + d * 0.42, 4, 0.9);
      },
      party(x, y, z, w, d, k) {                         // a pool, sunshades, and people who are still up
        s.box(x, y, z, w - 2, 0.3, d - 3, '#e2b48e', { lid: '#f2cda6' });
        s.box(x + k, y + 0.3, z - 1, w * 0.46, 0.14, d * 0.5, '#fff4e8'); s.box(x + k, y + 0.45, z - 1, w * 0.40, 0.03, d * 0.45, '#4aa8b8', { lid: '#58bcc8', glow: 0.55 });
        for (const [a, b, c] of [[-0.3, 0.3, ROSE], [-0.32, 0.02, YELLOW], [-0.3, -0.3, VIOLET]]) { const X = x + k * w * a, Z = z + d * b; s.beam([X, y + 0.3, Z], [X, y + 2.6, Z], 0.12, '#f4ecff'); s.tube(X, y + 2.3, Z, 1.5, 0.75, c, { sides: 8, to: 0.04, up: WHITE }); }
        [[0.3, 0.34, SKY], [0.2, 0.36, YELLOW], [-0.12, 0.24, '#7cd6a0'], [-0.1, -0.12, ROSE], [0.34, -0.34, VIOLET]].forEach(([a, b, c], i) => p.person(x + k * w * a, y + 0.3, z + d * b, c, i % 2 ? '#a9705a' : '#efc29a'));
        for (const b of [0.42, -0.4]) { for (const a of [-0.42, 0.42]) s.beam([x + w * a, y, z + d * b], [x + w * a, y + 3.6, z + d * b], 0.14, '#8d84b0'); p.lights([x - w * 0.42, y + 3.5, z + d * b], [x + w * 0.42, y + 3.5, z + d * b], 0.8, 8); }
        lamp(x, y + 2.8, z + d * 0.44, 3);
      },
      glasshouse(x, y, z, w, d, k) {
        const L = x - w * 0.36, R = x + w * 0.36, a = z + d * 0.34, b = z - d * 0.34, h = 2.6, top = 4.8, g = uvOf(ART.glass), dim = [g[0], g[1] + (g[3] - g[1]) * 0.5, g[2], g[3]];
        t.face([L, y, a], [R, y, a], [L, y + h, a], [R, y + h, a], '#ffffff', { uv: g }); t.face([L, y + h, a], [R, y + h, a], [x, y + top, a], [x, y + top, a], '#ffffff', { uv: dim });
        if (k > 0) t.face([L, y, b], [L, y, a], [L, y + h, b], [L, y + h, a], '#ffffff', { uv: g }); else t.face([R, y, a], [R, y, b], [R, y + h, a], [R, y + h, b], '#ffffff', { uv: g });
        t.face([L, y + h, a], [x, y + top, a], [L, y + h, b], [x, y + top, b], '#ffffff', { uv: dim }); t.face([x, y + top, a], [R, y + h, a], [x, y + top, b], [R, y + h, b], '#ffffff', { uv: dim });
        s.beam([x, y + top, a], [x, y + top, b], 0.26, '#f0ecff'); s.beam([L, y + h, a], [L, y + h, b], 0.2, '#f0ecff'); s.beam([R, y + h, a], [R, y + h, b], 0.2, '#f0ecff');
        for (let i = 0; i < 3; i++) p.tree(x + k * w * (i % 2 ? 0.4 : -0.42), y, z + d * (0.4 - i * 0.36), 2.2);
        p.planter(x, y, z + d * 0.44, 5, 0.9);
      },
      court(x, y, z, w, d, k) {                         // basketball under the stars
        s.box(x, y, z, w - 2, 0.1, d - 2, '#4f7fc4', { lid: '#5c8ed6' });
        const line = (x0, z0, x1, z1) => s.face([x0, y + 0.14, z0], [x1, y + 0.14, z0], [x0, y + 0.14, z1], [x1, y + 0.14, z1], WHITE), a = w / 2 - 1.8, b = d / 2 - 1.8;
        line(x - a, z + b, x + a, z + b - 0.2); line(x - a, z - b + 0.2, x + a, z - b); line(x - a, z + b, x - a + 0.2, z - b); line(x + a - 0.2, z + b, x + a, z - b); line(x - a, z + 0.1, x + a, z - 0.1);
        for (const q of [1, -1]) { s.face([x - 1.6, y + 0.13, z + q * b + (q > 0 ? 0 : 4)], [x + 1.6, y + 0.13, z + q * b + (q > 0 ? 0 : 4)], [x - 1.6, y + 0.13, z + q * b - (q > 0 ? 4 : 0)], [x + 1.6, y + 0.13, z + q * b - (q > 0 ? 4 : 0)], '#f09a7a'); }
        s.beam([x, y, z - b - 0.6], [x, y + 3.4, z - b - 0.4], 0.24, '#e8e4ff'); s.box(x, y + 2.9, z - b, 2.2, 1.5, 0.15, WHITE); s.tube(x, y + 2.95, z - b + 0.6, 0.5, 0.1, '#ff8a4c', { sides: 8 });
        p.person(x - 1.4, y + 0.1, z - b + 3, YELLOW); p.person(x + 1.2, y + 0.1, z - b + 4.4, ROSE); s.ball(x, y + 2.2, z - b + 3.6, 0.26, '#ff9a4c');
        for (const e of [-1, 1]) for (let i = 0; i < 4; i++) s.beam([x + e * (w / 2 - 0.7), y, z + d / 2 - 1 - i * (d - 2) / 3], [x + e * (w / 2 - 0.7), y + 3.2, z + d / 2 - 1 - i * (d - 2) / 3], 0.12, '#a9a4d0');
        for (const e of [-1, 1]) for (const h of [1.6, 3.2]) s.beam([x + e * (w / 2 - 0.7), y + h, z + d / 2 - 1], [x + e * (w / 2 - 0.7), y + h, z - d / 2 + 1], 0.08, '#a9a4d0');
      },
      machines(x, y, z, w, d, k) {
        for (const [a, b] of [[-0.28, 0.3], [0.04, 0.3], [-0.28, 0.06]]) p.ac(x + k * w * a, y, z + d * b, 1.25);
        p.duct(x + k * w * 0.32, y, z, d * 0.6); p.antenna(x + k * w * 0.2, y, z - d * 0.32, 9); p.dish(x - k * w * 0.05, y, z - d * 0.12); p.dish(x - k * w * 0.3, y, z - d * 0.2); p.hut(x - k * w * 0.18, y, z - d * 0.36); p.vent(x + k * w * 0.14, y, z + d * 0.1);
      },
    };

    // Beside the road, right and left: [what is on the roof, how high the roof is, a billboard?]. A word: a hole down to the city.
    // Three lots in a row are open, on the right and later on the left: one hole alone is hidden behind the house in front of it.
    // There we look all the way down, on streets, a square, small houses and something that shines.
    const RIGHT = [['laundry', -6, 'logo'], ['garden', -5], 'street', 'square', 'homes', ['machines', -7, 'milk'], ['party', -5], ['saw', -9], ['tower', -7], ['laundry', -8, 'cat'], ['court', -6]];
    const LEFT = [['laundry', -7, 'cards'], ['court', -5.5], ['garden', -7], ['tower', -6], ['machines', -8, 'robot'], ['glasshouse', -6], 'street', 'square', 'homes', ['party', -7], ['machines', -9, 'sun']];
    /** A small house with a pointed roof, far below. */
    const home = (x, z, w, d, h, c, roof) => {
      const y = DOWN, k = Math.sign(x), a = x - w / 2, b = x + w / 2, n = z + d / 2, f = z - d / 2, top = y + h + w * 0.42; seed += 3;
      t.box(x, y, z, w, h, d, c, { cap: false, win: { kind: 0, bay: 2, floor: 2.8 }, seed });
      s.face([a, y + h, n], [b, y + h, n], [x, top, n], [x, top, n], c, { glow: 0.12 });
      s.face([a - 0.4, y + h - 0.3, n + 0.3], [x, top + 0.1, n + 0.3], [a - 0.4, y + h - 0.3, f], [x, top + 0.1, f], roof, { glow: k > 0 ? 0.35 : 0.15 });
      s.face([x, top + 0.1, n + 0.3], [b + 0.4, y + h - 0.3, n + 0.3], [x, top + 0.1, f], [b + 0.4, y + h - 0.3, f], roof, { glow: k > 0 ? 0.15 : 0.35 });
      s.box(x - k * w * 0.24, y + h + 0.6, z - d * 0.2, 0.9, 2.4, 0.9, '#d8a498', { lid: '#4a3c60', glow: 0.2 });
    };
    /** The big wheel on the right: seen from above, all lamps. */
    const wheel = (x, z, r) => {
      const y = DOWN + r + 2.4, N = 14, at = (i, q, dz) => { const a = i / N * Math.PI * 2; return [x + Math.cos(a) * q, y + Math.sin(a) * q, z + dz]; }, lamps = [ROSE, YELLOW, SKY, VIOLET];
      for (const e of [-1, 1]) s.beam([x + e * r * 0.55, DOWN, z + 1], [x, y, z + 1], 0.7, '#efe4ff', { glow: 0.3 });
      for (let i = 0; i < N; i++) {
        s.beam(at(i, r, 0), at(i + 1, r, 0), 0.55, i % 2 ? '#ffb8d0' : '#ffe6a8', { glow: 0.9 }); s.beam(at(i, r * 0.6, 0), at(i + 1, r * 0.6, 0), 0.25, '#c9a8ff', { glow: 0.8 });
        s.beam([x, y, z], at(i, r, 0), 0.22, '#d8c8ff', { glow: 0.6 });
        const q = at(i, r + 0.3, 0.6); s.box(q[0], q[1] - 1.7, q[2], 1.6, 1.5, 1.5, lamps[i % 4], { glow: 0.75, lid: WHITE });
      }
      s.tube(x, y - 0.8, z + 1.2, 1, 1.6, '#fff0c8', { sides: 8, glow: 1 }); l.halo(x, y, z - 1, r * 1.5, r * 1.5, '#4a2450', { sides: 12 });
    };
    /** The football ground on the left, under its floodlights. */
    const pitch = (x, z) => {
      const g = DOWN + 0.4, W = 9, D = 10.5, flat = (x0, z0, x1, z1, c, h = 0.1) => s.face([x + x0, g + h, z + z0], [x + x1, g + h, z + z0], [x + x0, g + h, z + z1], [x + x1, g + h, z + z1], c, { flat: true, glow: 0.7 });
      for (let i = 0; i < 6; i++) flat(-W, D - i * 3.5, W, D - i * 3.5 - 3.5, i % 2 ? '#58b06c' : '#6cc47c');
      flat(-W, 0.15, W, -0.15, WHITE, 0.2); for (const e of [-1, 1]) { flat(e * W - 0.15, D, e * W + 0.15, -D, WHITE, 0.2); flat(-W, e * D + 0.15, W, e * D - 0.15, WHITE, 0.2); flat(-3.6, e * (D - 3.4) + 0.12, 3.6, e * (D - 3.4) - 0.12, WHITE, 0.2); }
      const o = ring(x, z, 2.6, 12), u = ring(x, z, 2.3, 12); for (let i = 0; i < 12; i++) { const j = (i + 1) % 12, v = (p) => [p[0], g + 0.2, p[1]]; s.face(v(o[j]), v(o[i]), v(u[j]), v(u[i]), WHITE, { flat: true, glow: 0.7 }); }
      for (let i = 0; i < 4; i++) s.box(x - W - 2 - i * 1.2, DOWN, z, 1.2, 1.6 + i * 1.3, D * 2, [SKY, VIOLET, ROSE, YELLOW][i], { glow: 0.4, side: -1 });
      for (let i = 0; i < 7; i++) { const X = x - 6 + i * 2.1, Z = z - 6 + (i * 5 % 7) * 2; s.tube(X, g, Z, 0.45, 1.4, i % 2 ? ROSE : '#fff2b8', { sides: 6, to: 0.6, glow: 0.5 }); s.ball(X, g + 1.7, Z, 0.36, '#e8b48c', { glow: 0.4 }); }
      for (const [a, b] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) { const X = x + a * (W + 0.8), Z = z + b * (D + 0.4); s.beam([X, DOWN, Z], [X, DOWN + 11, Z], 0.35, '#c9c4ea', { glow: 0.2 }); s.box(X, DOWN + 11, Z, 2.4, 1.3, 0.5, '#fffbe8', { glow: 1 }); l.halo(X, DOWN + 11.6, Z + 0.4, 3.6, 3, '#6a6a58'); }
    };
    for (let i = 0; i < 11; i++) {
      const zf = -(i + 1) * LOT, z = zf + LOT / 2;
      s.row(zf); t.row(zf); l.row(zf);
      for (const k of [1, -1]) {
        const lot = (k > 0 ? RIGHT : LEFT)[i], in0 = k > 0 ? 10.8 : 20.5;
        const lawn = c => s.face([k > 0 ? 4 : -60, DOWN + 0.06, z + 12], [k > 0 ? 60 : -4, DOWN + 0.06, z + 12], [k > 0 ? 4 : -60, DOWN + 0.06, z - 12], [k > 0 ? 60 : -4, DOWN + 0.06, z - 12], c, { flat: true, glow: 0.45 });
        if (Array.isArray(lot)) {
          const w = 12.5 + rand() * 4, d = 18.5 + rand() * 3, x = k * (in0 + w / 2 + rand() * 1.5), y = lot[1];
          house(x, z, w, d, y, WALLS[(i * 3 + (k > 0 ? 0 : 2)) % WALLS.length], { cut: i % 3 === 0 ? 1.6 : 0, kind: (i * (k > 0 ? 1 : 3)) % 4 });
          TOPS[lot[0]](x, y, z, w, d, k);
          if (lot[2]) p.board(x + k * 1.5, y, z - d * 0.2, 12, 9, ART[lot[2]], k > 0 ? 4.6 : 3.4, ['#ffe08a', '#a8e4ff', '#ffc0cc'][i % 3]);
        } else if (lot === 'street') {
          const X = (a, h, zz) => [k * a, DOWN + h, zz], flat = (a, b, z0, z1, h, c, g) => (k > 0 ? s.face(X(a, h, z0), X(b, h, z0), X(a, h, z1), X(b, h, z1), c, { flat: true, glow: g }) : s.face(X(b, h, z0), X(a, h, z0), X(b, h, z1), X(a, h, z1), c, { flat: true, glow: g }));
          flat(4, 56, z + 11.8, z - 11.8, 0.15, '#c08a70', 0.5); flat(4, 56, z + 5.5, z - 5.5, 0.25, '#7c5264', 0.5);
          for (let q = 0; q < 9; q++) flat(9 + q * 6, 12 + q * 6, z + 0.15, z - 0.15, 0.35, '#ffe2b0', 0.8);
          for (let q = 0; q < 7; q++) flat(in0 + 14.6, in0 + 17, z + 4.9 - q * 1.5, z + 4.1 - q * 1.5, 0.35, '#fff0d8', 0.7);
          for (let q = 0; q < 8; q++) { const x = k * (in0 - 2 + Math.floor(q / 2) * 8), zz = z + (q % 2 ? 8.4 : -8.4); if (q % 3) s.ball(x, DOWN + 2.8, zz, 2, '#5f9c62', { up: '#ffdc8c', glow: 0.25 }); l.halo(x + 3 * k, DOWN + 3.6, zz, 2.2, 2.2, '#c8823c', { sides: 6 }); l.halo(x + 3 * k, DOWN + 0.6, zz * 0.6 + z * 0.4, 5, 3.6, '#8a4f22', { lie: true, sides: 6 }); }
          for (let q = 0; q < 6; q++) {                  // cars in both directions
            const a = in0 - 3 + q * 7 + rand() * 3, side = q % 2 ? 1 : -1, zz = z + side * 2.6, c = [ROSE, '#f4ecff', SKY, YELLOW, '#8a7ad8', '#6fd0b0'][q];
            s.box(k * a, DOWN + 0.4, zz, 4.2, 0.9, 1.9, c, { glow: 0.35, cut: 0.4 }); s.box(k * a, DOWN + 1.3, zz, 2.2, 0.7, 1.6, '#3a3566', { glow: 0.2, to: 0.8, lid: c });
            l.halo(k * a + side * 4, DOWN + 0.7, zz, 2.4, 1.2, '#ffe6b0', { lie: true, sides: 6 }); l.halo(k * a - side * 2.3, DOWN + 0.9, zz, 0.8, 0.8, '#ff3a2a', { lie: true, sides: 6 });
          }
        } else if (lot === 'homes') {
          lawn('#5f8a68');
          const ROOF = ['#ff9478', '#6cc0d8', '#ffb87a', '#a890f0', '#f47c98', '#78d0a8'], WALL = ['#ffe8c8', '#ffd0c0', '#d8e4ff', '#fff0b8'];
          for (let q = 0; q < 10; q++) { const a = in0 + [-2, 6.5, 15, 29.5, 38][q % 5], zz = z + (q < 5 ? 6 : -6); home(k * a, zz, 6.4 + (q * 3 % 3) * 0.5, 8, 4.6 + (q * 7 % 4) * 0.9, WALL[q % 4], ROOF[(q * 5 + i) % 6]); if (q % 2) s.ball(k * (a + 4.3), DOWN + 2.4, zz + 4, 1.7, '#5f9c62', { up: '#ffdc8c', glow: 0.25 }); l.halo(k * (a + 4), DOWN + 0.6, zz + 1, 4, 5, '#7a4420', { lie: true, sides: 6 }); }
        } else {                                        // a square with a fountain, sunshades and trees
          lawn(k > 0 ? '#b07c78' : '#5f8a68');
          if (k > 0) wheel(in0 + 38, z, 9.5); else pitch(-(in0 + 37), z);
          const c = k * (in0 + 6), g = DOWN + 0.2, L = Math.min(k * 4, k * (in0 + 16)), R = Math.max(k * 4, k * (in0 + 16));
          s.face([L, g, z + 12], [R, g, z + 12], [L, g, z - 12], [R, g, z - 12], '#c08a70', { flat: true, glow: 0.5 });
          s.tube(c, g, z, 7.4, 0.1, '#e8b488', { sides: 12, glow: 0.6 }); s.tube(c, g, z, 4.2, 0.9, '#ffe9d0', { sides: 12, glow: 0.4 }); s.tube(c, g + 0.9, z, 3.6, 0.05, '#7fe0ea', { sides: 12, glow: 0.8 });
          s.tube(c, g + 0.9, z, 0.5, 2, '#ffe9d0', { sides: 6, glow: 0.4 }); s.tube(c, g + 2.6, z, 1.7, 0.4, '#d8fbff', { sides: 8, glow: 0.8 }); l.halo(c, g + 2.4, z + 1, 7, 5, '#3a6a6c');
          for (let q = 0; q < 8; q++) {
            const a = q / 8 * 6.283 + 0.4, X = c + Math.cos(a) * 9.4, Z = z + Math.sin(a) * 9.4;
            if (q % 2) { s.beam([X, g, Z], [X, g + 2.4, Z], 0.2, '#fff2e0'); s.tube(X, g + 2.2, Z, 1.7, 0.9, [ROSE, YELLOW, SKY, VIOLET][q >> 1], { sides: 8, to: 0.04, up: WHITE, glow: 0.45 }); } else s.ball(X, g + 2.6, Z, 2, '#5f9c62', { up: '#ffdc8c', glow: 0.25 });
            l.halo(X + 2, g + 0.5, Z, 4, 3, '#7a4420', { lie: true, sides: 6 });
          }
        }

        // The avenue below, and the houses on its other side: from a little under the road to well over it
        const a = k * (in0 + 22);
        if (k > 0) s.face([3, DOWN, z + 12], [178, DOWN, z + 12], [3, DOWN, z - 12], [178, DOWN, z - 12], '#7a5078', { flat: true, glow: 0.3 });
        else s.face([-178, DOWN, z + 12], [-3, DOWN, z + 12], [-178, DOWN, z - 12], [-3, DOWN, z - 12], '#7a5078', { flat: true, glow: 0.3 });
        s.face([a - 4, DOWN + 0.25, z + 12], [a + 4, DOWN + 0.25, z + 12], [a - 4, DOWN + 0.25, z - 12], [a + 4, DOWN + 0.25, z - 12], '#7c5264', { flat: true, glow: 0.5 });
        for (let q = 0; q < 2; q++) {
          s.face([a - 0.15, DOWN + 0.4, z + 10 - q * 12], [a + 0.15, DOWN + 0.4, z + 10 - q * 12], [a - 0.15, DOWN + 0.4, z + 5 - q * 12], [a + 0.15, DOWN + 0.4, z + 5 - q * 12], '#ffe2b0', { flat: true, glow: 0.8 });
          if (k > 0 || lot !== 'square') l.halo(a + (q ? 5 : -5), DOWN + 5, z + 6 - q * 12, 2.4, 2.4, '#a8682c', { sides: 6 });
          for (const e of [-1, 1]) if (rand() < 0.8) l.halo(a + e * 2, DOWN + 0.6, z - 6 + q * 12 + rand() * 5, 0.9, 2.2, e * k > 0 ? '#ff4a3a' : '#fff0c0', { lie: true, sides: 6, move: [e * k > 0 ? 9 : -11, 0, 0, 0] });
        }

        if (!Array.isArray(lot)) continue;                             // the street goes on to the horizon
        const mx = in0 + 28, big = (i * 5 + (k > 0 ? 0 : 3)) % 11, y = [-4, 7, 1, 12, -7, 4, 15, -2, 9, 2, 11][big], w = 14 + rand() * 5, d = 19 + rand() * 3, x = k * (mx + w / 2), wall = WALLS[(i * 5 + (k > 0 ? 4 : 1)) % WALLS.length];
        if (k > 0 && i === 7) { house(x, z, w, d, y, wall, { kind: 1 }); p.board(x, y, z - 2, 13, 9.75, ART.shoe, 2.4, '#d8fff4'); } else if (y > 5) {                                    // with a setback: a terrace with green on it, and a smaller house on top
          const step = y - 6 - rand() * 3;
          house(x, z, w, d, step, wall, { kind: big % 4, rim: false });
          p.bush(x - k * w * 0.46, step, z + d * 0.38, 1); p.bush(x - k * w * 0.46, step, z + d * 0.1, 0.9); p.bush(x - k * w * 0.46, step, z - d * 0.25, 1); p.bush(x + k * w * 0.2, step, z + d * 0.46, 0.9);
          house(x + k * 1.2, z - 1, w - 4.5, d - 5, y, wall, { kind: big % 4, foot: step, cut: big % 2 ? 1.4 : 0 });
          if (big % 3 === 0) p.waterTower(x, y, z, 1.9, 2.8); else if (big % 3 === 1) p.antenna(x, y, z - 2, 8); else { p.hut(x, y, z - 3); p.ac(x, y, z + 3); }
        } else {
          house(x, z, w, d, y, wall, { kind: big % 4, cut: big % 2 ? 1.8 : 0 });
          if (big % 2) { p.hut(x, y, z - 4); p.ac(x - k * 3, y, z + 4, 1.2); p.tree(x + k * 3, y, z + 3, 3); } else p.waterTower(x - k * 2, y, z, 2.1, 3);
        }
        if (i % 4 === (k > 0 ? 1 : 3)) {                // a tall sign down the corner of the house, facing us
          const sx = x - k * (w / 2 + 1.3), sy = Math.max(y, 3) - 9.5, sz = z + d / 2 + 0.2, pic = i % 8 < 4 ? ART.hotel : ART.tea;
          t.face([sx - 1.2, sy, sz], [sx + 1.2, sy, sz], [sx - 1.2, sy + 9, sz], [sx + 1.2, sy + 9, sz], '#ffffff', { glow: 1, uv: uvOf(pic) });
          s.box(sx, sy - 0.2, sz - 0.4, 2.7, 9.4, 0.6, '#e8dcff'); l.halo(sx, sy + 4.5, sz + 0.5, 3.6, 7, i % 8 < 4 ? '#4a1430' : '#15304a');
        }
      }
    }

    // The towers behind: eight on each side, every one with its own crown.
    const tiers = (x, z, w, d, list, wall, kind, o = {}) => {       // list: [top, how wide]...
      let y = o.foot ?? DOWN;
      list.forEach(([top, k], i) => {
        const cut = (o.cut || 0) * k; seed += 3;
        t.box(x, y, z, w * k, top - y, d * k, wall, { cut, cap: false, win: { kind, bay: 2.6, floor: 3.4 }, seed });
        s.box(x, top - 0.6, z, w * k + 0.9, 0.9, d * k + 0.9, o.trim || '#efe4ff', { cut: cut * 1.05, low: 0.7, lid: '#b0a2d0' });
        if (o.piers) for (const e of [-1, 1]) s.box(x + e * w * k * 0.32, y, z + d * k / 2 + 0.2, 0.7, top - y + 1.4, 0.6, o.trim || '#efe4ff', { side: Math.sign(x), low: 0.7 });
        y = top;
      });
      return y;
    };
    const CROWN = {
      deco(x, z, h, wall) {
        const y = tiers(x, z, 17, 17, [[2, 1], [h * 0.62, 0.86], [h * 0.86, 0.64], [h, 0.42]], wall, 2, { cut: 2.4, piers: true, trim: '#ffe6c4' });
        s.tube(x, y, z, 3.2, 1.2, '#ffd98a', { sides: 8, glow: 0.9 }); s.tube(x, y + 1.2, z, 3.4, 3, '#c8a8f0', { sides: 8, to: 0.45, up: '#f4dcff' }); s.tube(x, y + 4.2, z, 1.3, 1, '#ffe9b4', { sides: 8, glow: 1 }); s.tube(x, y + 5.2, z, 0.5, 8, '#e8d4ff', { sides: 5, to: 0.05 });
        l.halo(x, y + 13.2, z, 1.6, 1.6, '#e0304a', { move: [0, 0, 1, 1] });
      },
      glass(x, z, h, wall) {                            // slim, a little narrower upwards, with fins that shine
        const w = 15; seed += 7;
        t.box(x, DOWN, z, w, 34, w, wall, { cut: 3, cap: false, win: { kind: 1, bay: 2, floor: 3 }, seed });
        t.box(x, 0, z, w, h, w, wall, { cut: 3, cap: false, to: 0.72, win: { kind: 1, bay: 2, floor: 3 }, seed: seed + 3 });
        s.box(x, h, z, w * 0.74, 0.7, w * 0.74, '#eaf2ff', { cut: 2.2 }); s.box(x, h + 0.7, z, w * 0.5, 2.6, w * 0.5, '#8fd8ff', { cut: 1.6, glow: 0.8, up: '#d8f2ff', to: 0.8 }); s.box(x, h + 3.3, z, w * 0.46, 0.5, w * 0.46, '#eaf2ff', { cut: 1.4 });
        const k = Math.sign(x);
        for (const [a, b] of [[-0.5, 0.3], [-0.3, 0.5], [0.3, 0.5]]) s.beam([x + k * w * a, 0, z + w * b], [x + k * w * a * 0.72, h, z + w * b * 0.72], 0.4, '#a8dcff', { glow: 0.35 });
        p.antenna(x, h + 3.8, z, 7);
      },
      round(x, z, h, wall) {
        const r = 8.4; seed += 3;
        for (const [a, b] of [[DOWN, 0], [0, h]]) t.poly(ring(x, z, r, 12), a, b, wall, { cap: false, win: { kind: 1, bay: 2.2, floor: 3.2 }, seed });
        for (let y = 1; y < h - 2; y += 6.4) s.tube(x, y, z, r + 0.5, 0.55, '#f6e6ff', { sides: 12, cap: false });
        s.tube(x, h, z, r + 0.8, 1, '#f6e6ff', { sides: 12 }); s.tube(x, h + 1, z, r * 0.8, 1.6, '#ffd98a', { sides: 12, glow: 0.9 }); s.tube(x, h + 2.6, z, r * 0.86, 2.6, '#9a86dc', { sides: 12, to: 0.7, up: '#cbb8ff' }); s.tube(x, h + 5.2, z, r * 0.6, 2, '#cbb8ff', { sides: 12, to: 0.1, up: '#f4eaff' });
        s.tube(x, h + 7.2, z, 0.3, 4, '#f4eaff', { sides: 5, to: 0.1 });
      },
      fan(x, z, h, wall) {                              // our own: the four cards of the logo on a glowing lantern
        const y = tiers(x, z, 16, 15, [[h * 0.45, 1], [h * 0.8, 0.8], [h, 0.6]], wall, 0, { cut: 1.6, piers: true });
        s.box(x, y + 0.3, z, 7.4, 1.1, 7.4, '#ffe08a', { glow: 0.95, cut: 1.6 }); s.box(x, y + 1.4, z, 8.4, 0.7, 8.4, '#efe4ff', { cut: 1.8 });
        p.cards(x, y + 2.2, z, 1); l.halo(x, y + 6, z - 0.5, 8.5, 8, '#3c2a5c', { sides: 10 });
      },
      clock(x, z, h, wall) {
        const k = Math.sign(x), y = tiers(x, z, 14, 14, [[h * 0.4, 1], [h, 0.7]], wall, 0, { trim: '#ffe6c4' });
        s.box(x, y, z, 10.8, 8, 10.8, '#d88a80', { lid: '#efe4ff', up: '#f0b0a0' }); s.box(x, y + 8, z, 12, 0.8, 12, '#ffe6c4');
        t.face([x - 3.4, y + 0.6, z + 5.5], [x + 3.4, y + 0.6, z + 5.5], [x - 3.4, y + 7.4, z + 5.5], [x + 3.4, y + 7.4, z + 5.5], '#ffffff', { uv: uvOf(ART.clock) });
        const e = x - k * 5.5; if (k > 0) t.face([e, y + 0.6, z - 3.4], [e, y + 0.6, z + 3.4], [e, y + 7.4, z - 3.4], [e, y + 7.4, z + 3.4], '#ffffff', { uv: uvOf(ART.clock) }); else t.face([e, y + 0.6, z + 3.4], [e, y + 0.6, z - 3.4], [e, y + 7.4, z + 3.4], [e, y + 7.4, z - 3.4], '#ffffff', { uv: uvOf(ART.clock) });
        s.box(x, y + 8.8, z, 11, 8, 11, '#6f8fd8', { to: 0.04, up: '#b4ccff' }); s.ball(x, y + 17.2, z, 0.6, '#ffe27a', { glow: 1 });
        for (const a of [-1, 1]) s.box(x + a * 5.2, y + 8.8, z + 5.2, 1.4, 2.6, 1.4, '#ffe6c4', { to: 0.1, side: k });
      },
      twins(x, z, h, wall) {
        const k = Math.sign(x); seed += 3;
        for (const [e, q] of [[-1, 1], [1, 0.84]]) { const X = x + k * e * 6.2, y = tiers(X, z + e * 2, 8.6, 11, [[0, 1], [h * q * 0.7, 1], [h * q, 0.8]], wall, 1, { cut: 1.2 }); s.box(X, y + 0.3, z + e * 2, 5.4, 3.4, 7, '#b49cf0', { to: 0.5, up: '#ffd0e4' }); s.beam([X, y + 3.4, z + e * 2], [X, y + 8, z + e * 2], 0.25, '#f4eaff'); }
        t.box(x, h * 0.44, z, 7, 3, 5, '#ffffff', { uv: uvOf(ART.glass), cap: false }); s.box(x, h * 0.44 + 3, z, 7, 0.6, 5.8, '#efe4ff'); s.box(x, h * 0.44 - 0.6, z, 7, 0.6, 5.8, '#efe4ff');
      },
    };
    const FAR_R = [['fan', 27], ['glass', 38], ['deco', 26], ['round', 20], ['clock', 17], ['twins', 34], ['deco', 34], ['glass', 24]];
    const FAR_L = [['round', 26], ['deco', 32], ['clock', 20], ['glass', 32], ['twins', 28], ['fan', 24], ['glass', 40], ['round', 17]];
    for (let i = 0; i < 8; i++) for (const k of [1, -1]) {
      const zf = -(i + 1) * 33; s.row(zf); t.row(zf); l.row(zf);
      const [kind, h] = (k > 0 ? FAR_R : FAR_L)[i], x = k * (64 + (i % 3) * 7 + (k < 0 ? 5 : 0));
      CROWN[kind](x, zf + 14, h, WALLS[(i * 3 + (k > 0 ? 2 : 5)) % WALLS.length]);
      // The third row is only a shape with lights: the haze has most of it
      const w = 18, bx = k * (94 + (i * 7 % 3) * 8), top = 14 + (i * 11 % 7) * 4; seed += 1;
      t.box(bx, DOWN, zf + 12, w, top - DOWN, 18, '#a89cdc', { cap: false, cut: 2, win: { kind: i % 4, bay: 2.8, floor: 3.4 }, seed }); s.box(bx, top, zf + 12, w * 0.8, 3, 14, '#a89cdc', { lid: '#c9bcf0' });
      if (i % 4 === (k > 0 ? 2 : 0)) {                  // a searchlight: a thin cone that sways, brightest at its foot
        const X = k * 52, y = 9, r = 2.6, H = 58, c = [0.30, 0.29, 0.44], Z = zf + 10, sw = [0, 14, i + (k > 0 ? 0 : 2), 0];
        for (const e of [-1, 1]) for (const [px, py, li, mv] of [[0, y, 1, STILL], [e * 0.35, y, 0, STILL], [0, y + H, 0, sw], [0, y + H, 0, sw], [e * 0.35, y, 0, STILL], [e * r, y + H, 0, sw]]) l.raw(X + px, py, Z, c, li, 1, 0, 0, mv);
        s.tube(X, y - 1, Z, 0.8, 1.2, '#e8dcff', { sides: 6, up: '#ffffff' });
      }
    }
  }

  // --- The train and the airship: things that go their own way ---------------------------------------------------------
  function trainShape(t) {
    const L = 14.2, W = 1.38, H = 3.1;
    for (let c = 0; c < 4; c++) {
      const z = -c * (L + 0.8), z1 = z - L, zs = [z, z - L / 2, z1], u = uvOf(ART.car), grey = '#77748a';
      for (let j = 0; j < 2; j++) {
        const um = u[0] + (u[2] - u[0]) * j / 2, un = u[0] + (u[2] - u[0]) * (j + 1) / 2, a = zs[j], b = zs[j + 1];
        t.face([W, 0.5, a], [W, 0.5, b], [W, 2.75, a], [W, 2.75, b], '#ffffff', { uv: [um, u[1], un, u[3]] });
        for (const [x0, y0, x1, y1, col] of [[W, 2.75, 0.95, H, '#e8e2ff'], [0.95, H, -0.95, H, '#cfc6f4'], [-0.95, H, -W, 2.75, '#a89cd4']]) t.face([x1, y1, a], [x0, y0, a], [x1, y1, b], [x0, y0, b], col, { uv: PLAIN_UV });
        t.face([-0.28, H + 0.02, a], [0.28, H + 0.02, a], [-0.28, H + 0.02, b], [0.28, H + 0.02, b], '#ffcf5a', { uv: PLAIN_UV });
      }
      t.face([-W, 0.5, z], [W, 0.5, z], [-W, 2.75, z], [W, 2.75, z], '#ffffff', { uv: uvOf(ART.cab) });
      t.face([-W, 2.75, z], [W, 2.75, z], [-0.95, H, z], [0.95, H, z], '#e8e2ff', { uv: PLAIN_UV });
      for (const q of [0.24, 0.74]) { t.box(-0.01, H, z - L * q, 1.3, 0.35, 2.4, '#f4f0ff', { uv: PLAIN_UV, lidUv: PLAIN_UV, side: -1, lid: '#ffffff' }); }
      for (const q of [0.16, 0.84]) t.box(-0.01, 0, z - L * q, 2.3, 0.5, 2.4, grey, { uv: PLAIN_UV, cap: false, side: -1 });
      if (c < 3) t.box(-0.01, 0.6, z1 - 0.4, 2, 2, 0.8, '#5a5478', { uv: PLAIN_UV, lidUv: PLAIN_UV, side: -1 });
    }
  }
  const PLAIN_UV = (() => { const x = 1960 / AW, y = 1 - 1000 / AH; return [x, y, x, y]; })();     // a spot of plain grey

  function shipShape(t) {
    const N = 16, M = 14, A = 13, B = 4.3, u = uvOf(ART.hull, 4), r = q => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(q), 2.3)), 0.56) * B;
    // Round like a cigar, its nose to the left; the picture is laid on from the side.
    const pt = (i, j) => { const q = i / N * 2 - 1, a = j / M * Math.PI * 2, R = r(q); return [q * A, Math.cos(a) * R, Math.sin(a) * R]; };
    const uv = p => [u[0] + (u[2] - u[0]) * (p[0] / A * 0.5 + 0.5), u[1] + (u[3] - u[1]) * (p[1] / B * 0.5 + 0.5)];
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) t.patch(pt(i, j), pt(i + 1, j), pt(i, j + 1), pt(i + 1, j + 1), uv);
    const P = { uv: PLAIN_UV, lidUv: PLAIN_UV };
    // Tail fins, the cabin with lit windows, two engines
    for (const s of [1, -1]) {
      for (const e of [1, -1]) { const f = [[A * 0.6, s * 2.2, 0.1 * e], [A * 1.02, s * 1.2, 0.1 * e], [A * 0.78, s * 5.6, 0.1 * e], [A * 1.1, s * 5.4, 0.1 * e]]; if (s * e > 0) t.face(f[0], f[1], f[2], f[3], '#fb7185', P); else t.face(f[1], f[0], f[3], f[2], '#fb7185', P); }
      const g = [[A * 0.6, 0, s * 2.2], [A * 1.02, 0, s * 1.2], [A * 0.78, 0, s * 5.6], [A * 1.1, 0, s * 5.4]]; t.face(g[0], g[1], g[2], g[3], '#facc15', P); t.face(g[1], g[0], g[3], g[2], '#facc15', P);
      t.box(1.5, -B - 0.4, s * 2.6, 2.4, 1, 1, '#d8ccff', P); t.box(3, -B - 0.7, s * 2.6, 0.15, 1.7, 0.4, '#8a80b8', P);
    }
    t.box(-0.5, -B - 1.5, 0, 7.5, 1.9, 2.2, '#ffffff', { uv: uvOf(ART.car), lidUv: PLAIN_UV });
    t.box(-0.5, -B - 1.8, 0, 6.6, 0.35, 1.8, '#a898e0', P);
  }

  function build(THREE, kit, span) {
    const make = maker(THREE, kit), rand = kit.rand(7), [from, to] = span, picRand = 11;
    const atlas = kit.paint(AW, AH, (ctx, art) => paintAtlas(ctx, art, kit.rand(picRand)));
    const near = make(), plain = make(), pic = make(), lights = make({ all: true });
    // The lights of the bridge repeat after 132 m, those of the city after 264: each length has its own place in one mesh
    const nearLights = { halo(x, y, z, a, b, c, o) { for (const again of [0, -132]) { lights.row(ROW.z + again); lights.halo(x, y, z + again, a, b, c, o); } } }, ROW = { z: 0 };
    const nearRow = near.row; near.row = z => { ROW.z = z; return nearRow(z); };
    bridge(near, nearLights, kit);
    city(plain, pic, lights, rand);

    // What belongs together is placed by its far end, so it goes away only when all of it is behind the camera
    const A = { loop: 132, span: [from + 11, to], order: 2 }, B = { loop: LONG, span: [from + 20, to], order: 2.2 };
    kit.scenery(near.geometry(), A);
    kit.scenery(plain.geometry(), B);
    kit.scenery(pic.geometry(), { ...B, map: atlas, order: 2.1 });

    // One small shader for every light that lives. move: metres per second along the road, how far the top sways, a phase, blinks or not.
    const moving = kit.mat(`attribute vec3 tint; attribute float row; attribute vec4 move; varying mediump vec3 vC;
      void main(){ float z = loopZ(row - move.x * uTime, ${LONG}.0, 14.0), at = uAt - z;
      if (at < ${(from + 20).toFixed(1)} || at >= ${to.toFixed(1)} || z < -150.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vC = vec3(0.0); return; }
      z += position.z - row; vec3 w = vec3(position.x + move.y * sin(uTime * 0.45 + move.z * 1.7), position.y, z);
      vC = tint * uLamp * (1.0 - haze(z)) * (1.0 - move.w * smoothstep(-0.2, 0.3, sin(uTime * 3.1 + move.z)));
      gl_Position = projectionMatrix * viewMatrix * vec4(bend(w), 1.0); }`,
    'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }',
    { opts: { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } });
    const glow = new THREE.Mesh(lights.geometry(), moving);
    glow.frustumCulled = false; glow.renderOrder = 5;
    kit.scene.add(glow);

    // Where the bridge meets the hill of the park: a wall with arches. And the haze over the city's far edge, below the sky.
    const wall = make({ all: true }), W = 118;
    for (const k of [-1, 1]) {
      wall.face([k > 0 ? 5.9 : -W, DOWN - 26, 0], [k > 0 ? W : -5.9, DOWN - 26, 0], [k > 0 ? 5.9 : -W, -0.05, 0], [k > 0 ? W : -5.9, -0.05, 0], '#a08fc0', { top: '#cdbce0' });
      wall.box(k * (W + 6) / 2, -1, 0.3, W - 6, 1, 1, '#f0e2f4', { side: -k });
      for (let x = 12; x < W; x += 12) {
        if (k > 0 || x > 12) wall.box(k * x, DOWN, 0.6, 1.8, 21.4, 1.6, '#b8a6d4', { side: k, lid: '#f0e2f4' });
        const m = k * (x + 6), a = []; for (let i = 0; i <= 8; i++) { const q = i / 8 * Math.PI; a.push([m - Math.cos(q) * 3.6, -9 + Math.sin(q) * 3.6]); }
        for (let i = 0; i < 8; i++) wall.face([a[i][0], DOWN, 0.1], [a[i + 1][0], DOWN, 0.1], [a[i][0], a[i][1], 0.1], [a[i + 1][0], a[i + 1][1], 0.1], '#5a4a86');
      }
    }
    // The railway goes into the hill: a gate of stone round a tunnel, darker the deeper it is
    {
      const X = RAIL_X, foot = RAIL_Y - 1.9, half = 2.35, spring = -2.9, N = 10, front = 1.1;
      const arch = (r, up, z) => { const l = [[X - r, foot, z]]; for (let i = 0; i <= N; i++) { const a = Math.PI * (1 - i / N); l.push([X + Math.cos(a) * r, spring + Math.sin(a) * up, z]); } l.push([X + r, foot, z]); return l; };
      const hole = arch(half, 2.3, front), stone = arch(half + 0.75, 3.05, front);
      wall.box(X, DOWN, 0.5, 7.4, foot - DOWN, 1.2, '#a08fc0', { side: 1, lid: '#cdbce0' });
      const L = X - 3.7, R = X + 3.7, T = 1.0;
      for (let i = 0; i < hole.length - 1; i++) {
        const a = hole[i], b = hole[i + 1], c = stone[i], d = stone[i + 1], edge = p => [p[0] < X - 0.01 ? L : p[0] > X + 0.01 ? R : X, Math.min(T, p[1]), front], round = i > 0 && i < hole.length - 2;
        wall.face(a, b, c, d, i % 2 ? '#f0e2f4' : '#dccbe8', { flat: true });
        if (round) wall.face(c, d, [c[0], T, front], [d[0], T, front], '#b8a6d4', { flat: true, top: '#cdbce0' }); else wall.face(i ? c : [L, foot, front], i ? [R, foot, front] : d, i ? d : [L, spring, front], [i ? R : c[0], spring, front], '#b8a6d4', { flat: true });
        // Three rings go in, each smaller and darker: the depth is drawn, because behind it the park's lawn begins
        const inw = (p, k) => [X + (p[0] - X) * k, foot + 0.9 + (p[1] - foot - 0.9) * k, front - 0.02];
        const tone = ['#7c5f86', '#4c3c72', '#2c2658', '#1c1a44'], ks = [1, 0.8, 0.62, 0.46];
        for (let j = 0; j < 3; j++) wall.face(inw(a, ks[j + 1]), inw(b, ks[j + 1]), inw(a, ks[j]), inw(b, ks[j]), tone[j + 1], { flat: true, top: tone[j] });
        wall.face([X, foot + 0.9, front - 0.02], [X, foot + 0.9, front - 0.02], inw(a, 0.46), inw(b, 0.46), '#120f30', { flat: true });
      }
      for (const e of [-1, 1]) wall.ball(X + e * half * 0.84, spring + 0.5, front, 0.2, '#ffd27a', { glow: 1 });
      wall.box(X, T, 0.5, 8, 0.45, 1.5, '#cdbce0', { side: 1, lid: '#f0e2f4' });
      for (const e of [-1, 1]) { wall.box(X + e * 3.7, foot, 0.6, 1.1, T - foot + 1, 1.4, '#cdbce0', { side: 1, lid: '#f0e2f4' }); wall.ball(X + e * 3.7, T + 1.5, 0.6, 0.5, '#fff0c4', { glow: 1, detail: 1 }); }
    }
    const end = kit.thing(wall.geometry(), { order: 2.3 }), rim = make({ all: true, plain: true });
    rim.face([-230, -90, 0], [230, -90, 0], [-230, -6, 0], [230, -6, 0], '#8878b0', { flat: true });
    const edge = kit.thing(rim.geometry(), { material: end.material, order: 2.5 });
    edge.position.z = -149;

    // The train and the airship share one material
    const cars = make({ plain: true }), hull = make({ all: true, plain: true });
    hull.patch = (a, b, c, d, uv) => {                  // smooth light on something round: every corner by its own direction
      const col = '#ffffff', g = (p, q, r) => { for (const v of [p, q, r]) { const u = uv(v), n = Math.hypot(v[1], v[2]) || 1; hull.smooth(v, col, 0.98 + 0.42 * Math.max(-0.4, v[1] / n), u); } };
      g(a, b, c); g(c, b, d);
    };
    hull.smooth = (v, col, l, u) => hull.raw(v[0], v[1], v[2], [1, 1, 1], l, 0.25, u[0], u[1]);
    trainShape(cars); shipShape(hull);
    const share = kit.thingMat({ map: atlas });
    const train = kit.thing(cars.geometry(), { material: share, order: 1.5 }), ship = kit.thing(hull.geometry(), { material: share, order: 2.6 });
    train.position.set(RAIL_X, RAIL_Y + 0.2, 0);

    const moves = [glow, end, edge, train, ship];
    const hide = () => { for (let i = 0; i < moves.length; i++) moves[i].visible = false; };
    hide();
    const long = to - from;
    let gone = 0, wait = 1.2;                           // the train: metres it is ahead of us, and seconds until the next one
    let running = false;
    return {
      warm(on) { if (on) for (const m of moves) m.visible = true; else hide(); },
      update(dt, sim) {
        const at = kit.U.uAt.value, left = to - at, here = at > from - 150 && left > -5;    // hidden before the world stops calling us
        glow.visible = here;
        edge.visible = here && at > from - 60 && left > 130;
        end.visible = here && left < 150;
        end.position.z = -left;
        // The train comes from behind and overtakes; near the end of the bridge none starts any more
        if (!running) { wait -= dt; if (wait <= 0 && at > from + 45 && left > 260) { running = true; gone = -15; } }
        else { gone += dt * 15; if (gone > 150) { running = false; wait = 5; } }
        train.visible = running && here;
        train.position.z = -gone;
        // The airship hangs far ahead when we come up on the bridge, and we pass under it at the end
        const k = Math.max(0, Math.min(1, (at - from + 40) / long));
        ship.visible = here && at > from - 40 && k < 0.985;
        const close = 128 - 62 * k - 82 * Math.pow(k, 7);
        ship.position.set(-47, 23.5 + Math.sin(kit.U.uTime.value * 0.5) * 0.7 + k * 3, -close);
        ship.rotation.y = 0.35 - k * 0.15; ship.rotation.z = Math.sin(kit.U.uTime.value * 0.37) * 0.03;
        ship.scale.setScalar(Math.min(1, 0.3 + k * 9));
      },
    };
  }

  window.SH_RUNNER_DISTRICTS.skyway = { build };
})();
