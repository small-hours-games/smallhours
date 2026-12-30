// Small Hours Racing: the road, its kerbs, verges, barriers, signs and the start gantry, for every map.
//
// A map describes its road in SH_RACE_SCENES.<id>.road. Every key is optional; colours are 0xrrggbb.
//   road    [colour, colour]   the tarmac, and the colour of its worn patches
//   line    colour             painted lines (default white)
//   centre  'dash' | 'double' | 'none', and centreLine: its colour (default line)
//   kerb    [colour, colour]   the two kerb stripes
//   ground  [colour, colour]   the ground beside the road, in soft bands along the lap
//   verge   colour             dusty rim between kerb and ground (default: made from ground and road)
//   groundEnd colour           what the ground turns into at its far edge; use your own ground's colour there
//   groundWidth metres         how far the ground reaches past the barrier (default 40), or (at, side) => metres;
//                              0 = stops just behind the barrier, so you can put water, a cliff or houses there
//   wall    [colour, colour]   the barrier and its stripes
//   barrier 'rail' | 'concrete' | 'bank' | 'none', or (at, side) => one of those. 'bank' is a soft heap
//                              (snow, sand, hedge) in the wall colours. Default 'rail'
//   tyres   false              no tyre stacks on the outside of tight bends
//   boards  false              no logo and game boards; or your own list: [{ at, side, art }], art being one of
//                              'logo', 'quiz', 'palace', 'tennis', 'runner'
//   arrows  false              no arrow boards at sharp bends
//   flags   false              no waving flags at the start
//   gantry  false              no start gantry
//   arch    'arch'             a model from models.js that carries the start's board, in place of the lattice
//   wet     0..1               a wet street that mirrors streaks of light, in glow: [colours] (default: the brand's four)
//   snow    0..1               packed snow with tyre tracks instead of tarmac
//   sheen   colour, shine 0..1 the light that glances off the road far ahead
//   turf    false              plain ground without blades of grass
//   lit     brightness         of barriers, signs and gantry (default 1; a night map may take 0.8), signs: 1.3 = they glow
// `at` is the place on the lap, 0..1; `side` is 1 for left, -1 for right (as in track offsets).
//
// For a map that wants to join on, or keep clear of the signs (call it any time, it is worked out once):
//   SH_RACE_ROAD.edges(track, style) -> { left, right }: per sample { off, y, deck }, where my ground ends.
//     Point: x = p.x + p.tz * off, z = p.z - p.tx * off (off is negative on the right). The ground is cut
//     where two parts of the lap meet, so it never lies on another road; deck: this is a bridge over a lower one.
//   SH_RACE_ROAD.plan(track, style) -> { bends: [{ from, peak, to, side, tier }], boards: [{ i, side, off, art, w }] }
//     from/peak/to/i are sample indexes; side is the OUTSIDE of the bend, tier 1-3 how sharp.
//   for (const _ of SH_RACE_ROAD.prepare(ctx)) ...  does the work of build(ctx) in small steps, so that a slow TV can
//     draw a loading picture in between. ctx: { THREE, renderer, track, race, style }. build(ctx) then only puts it
//     in the scene; without prepare, or after half of it, build does the rest itself.
// Behind the barrier, keep about 5 m free there. Everything stands on track.samples, so it follows hills.
//
// Cost: at most about 9,000 triangles and 12-14 draw calls in the worst places, half of that on average.
// How it is drawn: one mesh per stretch of road, one shader, one texture with a layer each for tarmac, ground,
// barrier, signs and (only where a map has ice) ice. Tarmac, kerbs, ice and ground are cells of one surface: nothing lies on top of
// anything, so nothing flickers. A stretch further away than FAR is drawn with a shorter list of the same corners.
(function () {
  'use strict';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const mixN = (a, b, t) => a + (b - a) * t;
  const PLAIN = {
    road: [0x5b6472, 0x4d5563], line: 0xf8fafc, centre: 'dash', kerb: [0xf8fafc, 0xef4444], ground: [0x74c45e, 0x66b452], groundWidth: 40,
    wall: [0xf1f5f9, 0xcbd5e1], barrier: 'rail', wet: 0, snow: 0, sheen: 0xcfe4ff, shine: 0.16, lit: 1, signs: 1.05,
    glow: [0x38bdf8, 0xa78bfa, 0xfb7185, 0xfacc15],
  };
  const FAN = [0x38bdf8, 0xa78bfa, 0xfb7185, 0xfacc15], NAVY = 0x0b1530, WHITE = 0xf8fafc;
  const SHARP = [0, 0x67e8f9, 0xfacc15, 0xfb7185];      // arrow boards, by how sharp the bend is
  const TILE = 18, PIECE = 88, W = 1024, H = 512;       // metres per repeat of the pictures; samples per mesh; size of a picture
  const FAR = 75, FAR_SMALL = 40;                        // metres to where a stretch is drawn with fewer corners; the second for the small pictures of 3 or 4 players (view.js marks their cameras)
  const KERB_U = 64 / W, KERB_UP = 0.05;
  const ROAD = 0, GROUND = 1, TRIM = 2, SIGN = 3, ICE = 4;
  const GAMES = ['quiz', 'palace', 'tennis', 'runner'];
  // Pictures in the sign layer: [x, y, w, h]. The barrier layer has bands side by side instead, repeated along the lap.
  const ART = {
    gantry: [0, 0, 1024, 128], logo: [0, 128, 512, 128], flagA: [512, 128, 256, 128], flagB: [768, 128, 256, 128],
    quiz: [0, 256, 256, 128], palace: [256, 256, 256, 128], tennis: [512, 256, 256, 128], runner: [768, 256, 256, 128],
    chevron: [0, 384, 128, 128], warn: [128, 384, 128, 128], tyre: [256, 384, 128, 128], tyreTop: [384, 384, 64, 64], lamp: [448, 384, 64, 64],
    plain: [384, 448, 64, 64], checker: [512, 384, 512, 64], fan: [512, 448, 512, 64],
  };
  const BAND = { rail: [0, 256], concrete: [256, 512], bank: [512, 768], truss: [768, 1024] };

  // ---- Where things go ----

  const known = new WeakMap();
  function lookup(track, style, name, make) {
    let all = known.get(track);
    if (!all) known.set(track, all = new Map());
    const key = style || PLAIN;
    if (!all.has(key)) all.set(key, {});
    return all.get(key)[name] ||= make(Object.assign({}, PLAIN, style));
  }

  /** How far the ground reaches at each sample. Between two parts of the lap it is cut half-way. */
  function edges(track, style) {
    return lookup(track, style, 'edges', look => {
      const S = track.samples, n = track.count, half = n / 2, width = typeof look.groundWidth === 'function' ? look.groundWidth : () => look.groundWidth;
      const side = k => {
        const out = S.map((p, i) => {
          const wall = p.half + track.kerb + track.grass, most = wall + Math.max(0.6, width(p.s / track.length, k));
          const nx = p.tz * k, nz = -p.tx * k;
          let off = most, other = null, deck = false;
          for (let j = 0; j < n; j += 2) {
            const q = S[j], dx = q.x - p.x, dz = q.z - p.z, along = dx * nx + dz * nz;
            if (along <= 0.05) continue;
            const cut = (dx * dx + dz * dz) / (2 * along), near = cut < wall + 3;       // near and at another height: a crossing
            if (cut >= off || (near && q.y > p.y + 4)) continue;
            if (near && q.y < p.y - 4) { deck = true; continue; }
            const apart = Math.abs(j - i);
            off = cut; other = { q, far: Math.min(apart, n - apart) * track.gap > 90 && half > 60 };
          }
          // A bridge: only the deck, whatever runs below it.
          if (deck) { off = Math.min(off, wall + 0.6); if (off === wall + 0.6) other = null; }
          return { off, wall: off >= wall ? wall : other?.far ? off - 0.2 : 0, y: other ? (p.y + other.q.y) / 2 : null, deck };
        });
        return out.map((e, i) => {
          let off = e.off;
          for (const d of [-2, -1, 1, 2]) off = Math.min(off, out[track.wrap(i + d)].off + 1.5 * Math.abs(d));
          const p = S[i], edge = p.half + track.kerb;
          off = Math.max(off, edge + 0.4);
          return { off: off * k, y: e.y === null ? p.y + p.bank * k * edge : e.y, wall: e.wall && Math.min(e.wall, Math.max(off, edge + 0.4)), deck: e.deck, meets: e.y !== null };
        });
      };
      return { left: side(1), right: side(-1) };
    });
  }

  /** The bends worth a warning, and where the boards stand. */
  function plan(track, style) {
    return lookup(track, style, 'plan', look => {
      const S = track.samples, n = track.count, E = edges(track, style), bends = [];
      const metres = m => Math.round(m / track.gap), room = (i, side) => Math.abs(E[side > 0 ? 'left' : 'right'][i].off) - S[i].half - track.kerb - track.grass;
      const sharp = i => (Math.abs(S[track.wrap(i)].bend) > 1 / 60 ? Math.sign(S[track.wrap(i)].bend) : 0);
      let first = 0;
      while (first < n && sharp(first)) first++;
      for (let i = first; i < first + n; i++) {
        const way = sharp(i);
        if (!way) continue;
        let to = i, turn = 0, peak = i, gap = 0;
        for (let k = i; k < first + n && gap < metres(9); k++) {
          if (sharp(k) !== way) { if (sharp(k)) break; gap++; continue; }
          gap = 0; to = k;
          turn += Math.abs(S[track.wrap(k)].bend) * track.gap;
          if (Math.abs(S[track.wrap(k)].bend) > Math.abs(S[track.wrap(peak)].bend)) peak = k;
        }
        const radius = 1 / Math.abs(S[track.wrap(peak)].bend);
        if (turn > 0.6) bends.push({ from: track.wrap(i), peak: track.wrap(peak), to: track.wrap(to), side: -way, tier: radius < 22 ? 3 : radius < 36 ? 2 : 1 });
        i = to;
      }

      const boards = [];
      const put = (i, side, art, far) => {
        const big = art === 'logo', p = S[i];
        boards.push({ i, side, art, w: big ? 9.6 : 5.6, off: side * (p.half + track.kerb + track.grass + far), up: far > 3 ? 2.6 : 1.1 });
      };
      if (Array.isArray(look.boards)) for (const b of look.boards) put(track.wrap(Math.round(b.at * n)), b.side < 0 ? -1 : 1, ART[b.art] ? b.art : 'logo', 3);
      else if (look.boards !== false) {
        let games = 0, side = 1;
        // At the end of a straight everybody looks at the outside of the bend.
        for (const b of bends) { const i = track.wrap(b.from + metres(10)); if (b.tier > 1 && room(i, b.side) > 9) put(i, b.side, 'logo', 5); }
        const free = i => [...boards.map(b => b.i), 0].every(k => { const d = Math.abs(k - i); return Math.min(d, n - d) > metres(48); });
        for (let i = metres(60); i < n - metres(20); i += metres(6)) {
          if (Math.abs(S[i].bend) > 1 / 130 || !free(i)) continue;
          if (room(i, side) < 7) side = -side;
          if (room(i, side) < 7) continue;
          put(i, side, games % 3 === 2 ? 'logo' : GAMES[(games - Math.floor(games / 3)) % GAMES.length], 2.6);
          games++; side = -side;
        }
      }
      return { bends, boards };
    });
  }

  // ---- The pictures ----

  const rgb = c => [c >> 16 & 255, c >> 8 & 255, c & 255];
  const css = c => (typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : c);
  const blend = (a, b, t) => { const p = rgb(a), q = rgb(b); return Math.round(mixN(p[0], q[0], t)) << 16 | Math.round(mixN(p[1], q[1], t)) << 8 | Math.round(mixN(p[2], q[2], t)); };

  /** Soft noise that repeats every 256 pixels, 0..1. */
  function cloud(rand) {
    const out = new Float32Array(65536);
    for (const [cells, power] of [[8, 0.42], [16, 0.28], [32, 0.18], [64, 0.12]]) {
      const grid = Array.from({ length: cells * cells }, rand), step = 256 / cells;
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const gx = x / step, gy = y / step, i = gx | 0, j = gy | 0, i2 = (i + 1) % cells, j2 = (j + 1) % cells;
        let a = gx - i, b = gy - j;
        a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
        out[y * 256 + x] += power * mixN(mixN(grid[j * cells + i], grid[j * cells + i2], a), mixN(grid[j2 * cells + i], grid[j2 * cells + i2], a), b);
      }
    }
    return out;
  }

  function painter() {
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    c.box = (x, y, w, h, color) => { c.fillStyle = css(color); c.fillRect(x, y, w, h); };
    return c;
  }

  /** Tarmac and kerbs: across the road is across the picture, the lap runs down it. Alpha says how much it shines. */
  function paintRoad(c, look, width, noise, rand, out) {
    const [base, worn] = look.road, metre = (W - 128) / width, mid = W / 2, along = H / TILE;
    c.box(0, 0, W, H, base);
    c.globalAlpha = 0.35;
    for (let i = 0; i < 9; i++) c.box(64 + rand() * 800, rand() * H, 60 + rand() * 180, 40 + rand() * 90, worn);     // mended patches
    c.globalAlpha = 1;
    // Fine cracks
    c.strokeStyle = 'rgba(11,21,48,0.2)'; c.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) { let x = 120 + rand() * 780, y = rand() * 380; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 6; k++) c.lineTo(x += (rand() - 0.5) * 46, y += 8 + rand() * 14); c.stroke(); }
    const line = look.line, paint = look.snow ? 0.35 : 1;
    c.globalAlpha = paint;
    for (const s of [-1, 1]) c.box(mid + s * (width / 2 - 0.42) * metre - 0.13 * metre, 0, 0.26 * metre, H, line);
    const middle = look.centreLine ?? line;
    if (look.centre === 'double') for (const s of [-1, 1]) c.box(mid + s * 0.2 * metre - 0.08 * metre, 0, 0.16 * metre, H, middle);
    else if (look.centre === 'dash') for (const y of [0, 1, 2]) c.box(mid - 0.12 * metre, (y * 6 + 1) * along, 0.24 * metre, 3 * along, middle);
    c.globalAlpha = 1;
    for (let k = 0; k < 12; k++) for (const x of [0, W - 64]) c.box(x, k * H / 12, 64, H / 12 + 1, look.kerb[k & 1]);
    // Darker where kerb and tarmac meet: it looks deep
    for (const [x, w] of [[58, 12], [W - 70, 12]]) { c.globalAlpha = 0.45; c.box(x, 0, w, H, 0x0b1530); }
    c.globalAlpha = 1;
    const d = c.getImageData(0, 0, W, H).data, wear = new Float32Array(W), gloss = new Float32Array(W);
    const bell = (x, at, w) => Math.exp(-((x - at) ** 2) / (w * w));
    for (let x = 0; x < W; x++) {
      const m = (x - mid) / metre;
      for (const s of [-1, 1]) for (const t of [-0.84, 0.84]) wear[x] += bell(m, s * width * 0.21 + t, 0.42);
      if (x < 64 || x >= W - 64) wear[x] = 0;
      gloss[x] = x < 64 || x >= W - 64 ? 0.5 : 0.45 + 0.4 * wear[x];
    }
    const wet = look.wet, snow = look.snow, SNOW = rgb(0xeef6ff), TRACK = rgb(0xa9c0dc);
    return (y0, y1) => { for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4, isRoad = x >= 64 && x < W - 64, big = noise[((y >> 1) & 255) * 256 + ((x >> 2) & 255)], fine = rand();
      const streak = noise[(Math.abs(y - 256) >> 2) * 256 + ((x + 90) & 255)];          // long along the road
      let f = isRoad ? (0.86 + big * 0.3 + (fine - 0.5) * 0.13) * (1 - wear[x] * (0.17 + streak * 0.1)) : 0.9 + big * 0.14 + (fine - 0.5) * 0.05;
      if (wet && isRoad) f *= 1 - wet * 0.3;
      const cover = snow && isRoad ? snow * clamp(0.92 - wear[x] * 0.62 + (big - 0.5) * 0.9, 0, 1) : 0;
      for (let q = 0; q < 3; q++) {
        let v = d[k + q] * f;
        if (snow && isRoad) v = mixN(mixN(v, TRACK[q] * (0.86 + big * 0.2), snow * 0.72), SNOW[q] * (0.94 + (fine - 0.5) * 0.06), cover);
        out[k + q] = v;
      }
      const puddle = wet ? clamp((streak * 0.7 + big * 0.3 - 0.42) * 5, 0, 1) : 0;
      out[k + 3] = 255 * (wet ? mixN(gloss[x] * 0.4, 0.16 + puddle * 0.84, wet) : gloss[x] * (0.7 + big * 0.6));
    } };
  }

  function paintGround(c, look, noise, rand, out) {
    const [a, b] = look.ground;
    c.box(0, 0, W, H, a);
    const g = c.createLinearGradient(0, 0, 0, H);
    for (const [at, color] of [[0, a], [0.42, a], [0.5, b], [0.92, b], [1, a]]) g.addColorStop(at, css(color));
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    if (look.turf !== false && !look.snow) for (let i = 0; i < 4200; i++) {
      const x = rand() * W, y = rand() * H, l = 3 + rand() * 7;
      c.strokeStyle = css(blend(i & 1 ? a : b, i % 3 ? 0x0b3d2a : 0xfef9c3, i % 3 ? 0.08 : 0.1));
      c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (rand() - 0.5) * 7, y - l); c.stroke();
    }
    const d = c.getImageData(0, 0, W, H).data, shine = look.snow ? 60 : look.wet ? 90 * look.wet : 0;
    return (y0, y1) => { for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4, big = noise[((y >> 1) & 255) * 256 + ((x >> 2) & 255)], f = 0.84 + big * 0.32 + (rand() - 0.5) * 0.06;
      out[k] = d[k] * f; out[k + 1] = d[k + 1] * f; out[k + 2] = d[k + 2] * f;
      out[k + 3] = shine;
    } };
  }

  function paintTrim(c, look, noise, rand, out) {
    const [a, b] = look.wall, shade = (from, to, list) => { const g = c.createLinearGradient(from, 0, to, 0); for (const [at, v] of list) g.addColorStop(at, v > 0 ? `rgba(255,255,255,${v})` : `rgba(11,21,48,${-v})`); c.fillStyle = g; c.fillRect(from, 0, to - from, H); };
    // The rail: painted steel, a brand colour now and then, two ribs
    c.box(0, 0, 256, H, a);
    for (let k = 0; k < 4; k++) { c.box(0, k * 128 + 84, 256, 44, FAN[k]); c.globalAlpha = 0.45; for (const y of [0, 84]) c.box(0, k * 128 + y - 1, 256, 3, NAVY); c.globalAlpha = 1; }
    shade(0, 256, [[0, -0.55], [0.12, -0.2], [0.24, 0.35], [0.36, -0.05], [0.5, -0.5], [0.62, -0.1], [0.78, 0.45], [0.92, 0.1], [1, -0.15]]);
    for (let k = 0; k < 8; k++) for (const x of [70, 200]) { c.fillStyle = 'rgba(11,21,48,.55)'; c.beginPath(); c.arc(x, k * 64 + 32, 5, 0, 7); c.fill(); }
    // Concrete with a painted stripe
    c.box(256, 0, 256, H, a);
    for (let k = 0; k < 4; k++) c.box(256, k * 128, 256, 64, b);
    for (let k = 0; k < 8; k++) { c.box(372, k * 64, 50, 64, FAN[k % 4]); c.globalAlpha = 0.4; c.box(256, k * 64, 256, 3, NAVY); c.globalAlpha = 1; }
    shade(256, 512, [[0, -0.45], [0.2, -0.12], [0.36, 0.12], [0.7, 0.02], [0.78, 0.4], [1, 0.25]]);
    // A soft heap
    c.box(512, 0, 256, H, a);
    for (let i = 0; i < 60; i++) { c.globalAlpha = 0.22; c.fillStyle = css(b); c.beginPath(); c.ellipse(520 + rand() * 240, 30 + rand() * (H - 60), 14 + rand() * 40, 10 + rand() * 24, 0, 0, 7); c.fill(); }
    c.globalAlpha = 1;
    shade(512, 768, [[0, -0.42], [0.3, -0.12], [0.55, 0.25], [1, 0]]);
    // The gantry's lattice
    c.box(768, 0, 256, H, 0x17254a);
    c.strokeStyle = '#dbe7f7'; c.lineWidth = 17;
    for (let k = -1; k < 4; k++) { c.beginPath(); c.moveTo(780, k * 128 + 0); c.lineTo(1012, k * 128 + 128); c.lineTo(780, k * 128 + 256); c.stroke(); }
    c.box(768, 0, 34, H, 0xf1f5f9); c.box(990, 0, 34, H, 0xb6c4da);
    const d = c.getImageData(0, 0, W, H).data;
    return (y0, y1) => { for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4, f = 0.92 + noise[((y >> 1) & 255) * 256 + ((x >> 1) & 255)] * 0.16;
      out[k] = d[k] * f; out[k + 1] = d[k + 1] * f; out[k + 2] = d[k + 2] * f;
      out[k + 3] = 0;
    } };
  }

  function paintSigns(c, art, out) {
    const { drawFanStrip } = SH.stage3d, font = px => `700 ${px}px Fredoka, system-ui, sans-serif`;
    const cell = name => { const [x, y, w, h] = ART[name]; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); return [w, h]; };
    const moon = (x, y, r, color, back) => { for (const [dx, dy, k, f] of [[0, 0, 1, color], [0.47, -0.4, 0.84, back]]) { c.fillStyle = css(f); c.beginPath(); c.arc(x + dx * r, y + dy * r, k * r, 0, 7); c.fill(); } };
    const words = (text, x, y, px, color, align) => { c.font = font(px); c.fillStyle = css(color); c.textAlign = align || 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y); };
    const logo = (x, y, w, h) => { if (art.logo) c.drawImage(art.logo, x, y, w, h); else words('Small Hours', x + w / 2, y + h / 2, h * 0.6, WHITE); };
    c.box(0, 0, W, H, NAVY);
    let [w, h] = cell('gantry');
    logo(150, 12, 420, 96); words('RACING', 730, 66, 78, 0xfacc15); drawFanStrip(c, 0, 118, w, 10, 6); drawFanStrip(c, 0, 0, w, 5, 6);
    for (const x of [0, 928]) for (let i = 0; i < 4; i++) for (let k = 0; k < 5; k++) if (i + k & 1) c.box(x + 8 + i * 20, 12 + k * 20, 20, 20, WHITE);
    c.restore();
    [w, h] = cell('logo');
    logo(46, 13, 420, 96); drawFanStrip(c, 0, h - 9, w, 9, 2); c.restore();
    [['flagA', FAN[0], FAN[1]], ['flagB', FAN[2], FAN[3]]].forEach(([name, a, b]) => { [w, h] = cell(name); c.box(0, 0, 128, h, a); c.box(128, 0, 128, h, b); moon(60, 64, 34, NAVY, a); moon(188, 64, 34, NAVY, b); c.box(0, 0, 5, h, WHITE); c.box(w - 5, 0, 5, h, WHITE); c.restore(); });
    // Boards for our other games
    const board = (name, color, text, draw) => {
      [w, h] = cell(name);
      c.box(0, 0, w, h, color); c.globalAlpha = 0.16; for (let i = 0; i < 7; i += 2) { c.fillStyle = '#fff'; c.beginPath(); c.moveTo(i * 44, h); c.lineTo(i * 44 + 44, h); c.lineTo(i * 44 + 84, 0); c.lineTo(i * 44 + 40, 0); c.fill(); }
      c.globalAlpha = 1;
      words(text, 166, 70, text.length > 5 ? 46 : 58, NAVY); draw(); c.lineWidth = 8; c.strokeStyle = css(WHITE); c.strokeRect(4, 4, w - 8, h - 8); c.restore();
    };
    const disc = (x, y, r, color) => { c.fillStyle = css(color); c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
    board('quiz', FAN[3], 'Quiz', () => { disc(54, 64, 36, NAVY); words('?', 54, 68, 58, FAN[3]); });
    board('palace', FAN[2], 'Palace', () => { for (const [r, color] of [[-0.35, FAN[0]], [0, FAN[1]], [0.35, FAN[3]]]) { c.save(); c.translate(52, 96); c.rotate(r); c.box(-19, -72, 38, 56, WHITE); c.box(-15, -68, 30, 48, color); c.restore(); } });
    board('tennis', FAN[0], 'Tennis', () => { disc(50, 64, 32, 0xd9f99d); c.lineWidth = 6; c.strokeStyle = '#fff'; for (const x of [6, 94]) { c.beginPath(); c.arc(x, 64, 30, 0, 7); c.save(); c.clip(); c.restore(); } c.beginPath(); c.arc(16, 64, 28, -0.9, 0.9); c.stroke(); c.beginPath(); c.arc(84, 64, 28, 2.24, 4.04); c.stroke(); });
    board('runner', FAN[1], 'Runner', () => { for (let i = 0; i < 3; i++) { c.strokeStyle = css(i === 2 ? NAVY : WHITE); c.lineWidth = 12; c.lineCap = 'round'; c.beginPath(); c.moveTo(18 + i * 18, 38); c.lineTo(42 + i * 18, 64); c.lineTo(18 + i * 18, 90); c.stroke(); } });
    // Black and white: the colour comes from the board
    [w, h] = cell('chevron');
    c.fillStyle = '#fff'; c.beginPath(); for (const [x, y] of [[26, 10], [66, 10], [108, 64], [66, 118], [26, 118], [68, 64]]) c.lineTo(x, y); c.fill(); c.restore();
    [w, h] = cell('warn');
    c.box(0, 0, w, h, 0xfacc15); c.lineWidth = 8; c.strokeStyle = css(NAVY); c.strokeRect(9, 9, w - 18, h - 18);
    c.lineWidth = 17; c.lineCap = 'butt'; c.beginPath(); c.moveTo(44, 108); c.lineTo(44, 74); c.arc(66, 74, 22, Math.PI, Math.PI * 1.5); c.lineTo(80, 52); c.stroke();
    c.fillStyle = css(NAVY); c.beginPath(); c.moveTo(76, 24); c.lineTo(112, 52); c.lineTo(76, 80); c.fill(); c.restore();
    [w, h] = cell('tyre');
    for (let k = 0; k < 3; k++) {
      const g = c.createLinearGradient(0, k * 43, 0, k * 43 + 43);
      for (const [at, v] of [[0, 60], [0.25, 235], [0.6, 190], [1, 40]]) g.addColorStop(at, `rgb(${v},${v},${v})`);
      c.fillStyle = g; c.fillRect(0, k * 43, w, 43);
      c.fillStyle = 'rgba(0,0,0,.3)'; for (let x = 0; x < w; x += 16) c.fillRect(x, k * 43 + 13, 5, 18);
    }
    c.restore();
    [w, h] = cell('tyreTop'); c.box(0, 0, w, h, 0x9a9a9a); disc(32, 32, 26, 0xd6d6d6); disc(32, 32, 15, 0x0c0f18); c.restore();
    [w, h] = cell('lamp'); c.box(0, 0, w, h, 0x05070d); disc(32, 32, 27, 0x6b7280); disc(32, 32, 24, WHITE); c.restore();
    c.box(...ART.plain, 0xffffff);
    [w, h] = cell('checker'); for (let y = 0; y < 3; y++) for (let x = 0; x < 16; x++) c.box(x * 32, y * 21.4, 32, 22, x + y & 1 ? NAVY : 0xffffff); c.restore();
    [w, h] = cell('fan'); drawFanStrip(c, 0, 0, w, h, 2); c.restore();
    out.set(c.getImageData(0, 0, W, H).data);
    for (let k = 3; k < out.length; k += 4) out[k] = 0;
  }

  /** A whole patch of ice is one picture: frosted, cracked, with a ragged snowy rim over the tarmac. */
  function paintIce(c, road, noise, rand, out) {
    c.box(0, 0, W, H, 0x9be4fb);
    c.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      let x = rand() * W, y = rand() * H, way = rand() * 7;
      c.strokeStyle = i & 1 ? 'rgba(255,255,255,.85)' : 'rgba(56,150,210,.5)'; c.lineWidth = 2 + rand() * 4; c.beginPath(); c.moveTo(x, y);
      for (let k = 0; k < 6; k++) { way += (rand() - 0.5) * 1.5; c.lineTo(x += Math.cos(way) * 44, y += Math.sin(way) * 26); }
      c.stroke();
    }
    const d = c.getImageData(0, 0, W, H).data, under = [0, 0, 0];
    for (let k = 0; k < road.length; k += 4 * 97) if ((k / 4) % W > 80 && (k / 4) % W < W - 80) { under[0] += road[k]; under[1] += road[k + 1]; under[2] += road[k + 2]; under.n = (under.n || 0) + 1; }
    return (y0, y1) => { for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4, big = noise[((y >> 1) & 255) * 256 + ((x >> 2) & 255)], ragged = noise[(y & 255) * 256 + ((x >> 1) & 255)];
      const rim = Math.min(x / W, 1 - x / W, y / H * 2, (1 - y / H) * 2) * 13 - ragged * 0.8;     // under 0: tarmac, 0..0.5: frost
      const grain = 0.88 + big * 0.24 + (rand() - 0.5) * 0.12, ice = clamp((rim + 0.02) * 14, 0, 1), frost = clamp(1 - Math.abs(rim - 0.2) * 3.2, 0, 1);
      for (let q = 0; q < 3; q++) out[k + q] = mixN(under[q] / under.n * grain, mixN(d[k + q] * (0.8 + big * 0.42), 250, Math.max(frost * 0.9, clamp((big - 0.6) * 4, 0, 0.7))), ice);
      out[k + 3] = 255 * mixN(0.45, 1, ice);
    } };
  }

  /**
   * All layers in one texture, in steps. Each paint function draws with the canvas and returns what works out
   * the rows y0..y1 pixel by pixel; `out` rounds and clamps by itself.
   */
  function* pictures(THREE, renderer, look, width, icy) {
    // The logo is asked for first and painted last: mostly it is there by then, and everything is uploaded once.
    const art = { logo: null };
    let done = false, up = false, gone = false, tex = null;
    Promise.all([SH.stage3d.image(SH.stage3d.LOGO), document.fonts?.load?.('700 40px Fredoka').catch(() => null)]).then(([logo]) => {
      art.logo = logo;
      if (!done || gone) return;
      paintSigns(c, art, layer(SIGN));
      if (up && renderer) {      // too late: only the signs go up again
        const one = new THREE.DataTexture(data.subarray(size * SIGN, size * (SIGN + 1)), W, H);
        renderer.copyTextureToTexture3D(new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(W - 1, H - 1, 0)), new THREE.Vector3(0, 0, SIGN), one, tex);
      } else if (up) tex.needsUpdate = true;
    });
    const c = painter(), rand = SH.stage3d.seeded(77), noise = cloud(rand), size = W * H * 4, deep = icy ? 5 : 4, data = new Uint8Array(size * deep);
    const layer = k => new Uint8ClampedArray(data.buffer, size * k, size);
    yield;
    const jobs = [() => paintRoad(c, look, width, noise, rand, layer(ROAD)), () => paintGround(c, look, noise, rand, layer(GROUND)), () => paintTrim(c, look, noise, rand, layer(TRIM))];
    if (icy) jobs.push(() => paintIce(c, layer(ROAD), noise, rand, layer(ICE)));
    for (const job of jobs) {
      const some = job();
      yield;
      for (let y = 0; y < H; y += 128) { some(y, y + 128); yield; }
    }
    paintSigns(c, art, layer(SIGN));
    done = true;
    tex = new THREE.DataArrayTexture(data, W, H, deep);
    tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true; tex.anisotropy = SH.stage3d.lowPower ? 4 : 8;
    tex.onUpdate = () => { up = true; };
    tex.needsUpdate = true;
    tex.addEventListener('dispose', () => { gone = true; });
    yield;
    return tex;
  }

  // ---- The shader: everything is worked out per corner; a pixel is one texture read and a few sums ----

  const VERT = `
    attribute vec4 tint;      // colour (128 is plain) and how much it can shine
    attribute vec4 extra;     // picture layer, how far it waves (1/100 m), start light number, painted on top
    uniform float uTime, uLit, uShine, uWet; uniform vec3 uLamp, uSheen, uGlow[4]; uniform vec2 uFogAt;
    varying highp vec2 vUv; varying float vLayer; varying vec3 vTint; varying vec3 vSheen; varying float vFog;
    void main() {
      vUv = uv; vLayer = extra.x;
      vec3 p = position;
      float sway = extra.y * 0.01;
      p.x += sway * sin(uTime * 5.2 + p.y * 1.3 + p.z * 0.4); p.z += sway * sin(uTime * 4.3 + p.y * 1.7 + p.x * 0.4);
      vec3 to = cameraPosition - p;
      float far = length(to), low = clamp(1.0 - (3.2 - 1.6 * uWet) * to.y / far, 0.0, 1.0);
      low *= low * tint.a;
      float sun = max(0.0, dot(to.xz, vec2(-0.87, -0.49)) / far);
      // Lights in a wet street wander along as you drive past, as mirrored lights do
      vec3 glow = vec3(0.0);
      float q = dot(p.xz - 0.45 * cameraPosition.xz, vec2(0.085, 0.063));
      for (int k = 0; k < 4; k++) glow += uGlow[k] * max(0.0, cos(q - float(k) * 1.5708) * 1.8 - 0.6);
      vSheen = low * mix(uSheen * uShine * (0.6 + 1.6 * sun * sun), glow * 0.75 + uSheen * 0.12, uWet);
      vTint = tint.rgb * 1.9922;
      if (extra.z > 0.5) vTint = extra.z <= uLit + 0.5 ? uLamp : vec3(0.2, 0.09, 0.12);
      vec4 mv = viewMatrix * vec4(p, 1.0);
      vFog = smoothstep(uFogAt.x, uFogAt.y, -mv.z);
      mv.xyz *= 1.0 - 0.002 * extra.w;      // paint on the road: nearer, but on the same spot of the screen
      gl_Position = projectionMatrix * mv;
    }`;
  // Fog is mixed in (almost) linear light, like the rest of the scene: squared here, and the root at the end.
  // Half precision is enough for colours and is quicker on a TV; only the place in the picture needs more.
  const FRAG = `
    precision mediump float; precision mediump sampler2DArray;
    uniform sampler2DArray tiles; uniform vec3 uFog;
    varying highp vec2 vUv; varying float vLayer; varying vec3 vTint; varying vec3 vSheen; varying float vFog;
    void main() {
      vec4 t = texture(tiles, vec3(vUv, vLayer));
      vec3 c = t.rgb * vTint + vSheen * t.a;
      gl_FragColor = vec4(sqrt(mix(c * c, uFog, vFog)), 1.0);
    }`;

  // ---- The shapes ----

  /** Collects corners for one mesh. */
  function collector() {
    const pos = [], uvs = [], tint = [], extra = [], parts = { far: [], both: [], near: [] };
    let index = parts.near;
    const b = {
      /** What follows is drawn from 'far' away only, 'near' only, or 'both'. */
      from(name) { index = parts[name]; return b; },
      /** A corner. t: [r, g, b] about 1, shine 0..1; e: [waves, lamp, on top]. Returns its number. */
      point(p, u, v, layer, t, shine, e) {
        pos.push(p[0], p[1], p[2]); uvs.push(u, v);
        for (let k = 0; k < 3; k++) tint.push(clamp(Math.round(t[k] * 128), 0, 255));
        tint.push(Math.round((shine || 0) * 255)); extra.push(layer, e?.[0] || 0, e?.[1] || 0, e?.[2] || 0);
        return pos.length / 3 - 1;
      },
      face(a, c, d) { index.push(a, c, d); },
      join(a, c, d, e) { index.push(a, c, d, a, d, e); },
      /** Corners in the order: bottom left, bottom right, top right, top left, as the reader sees it. art: a sign, or [u0, v0, u1, v1, layer]. */
      quad(a, c, d, e, art, t, x, flip) {
        let r = art;
        if (typeof art === 'string') { const [px, py, w, h] = ART[art]; r = [(px + 1.5) / W, (py + 1.5) / H, (px + w - 1.5) / W, (py + h - 1.5) / H, SIGN]; }
        const [l, m] = flip ? [r[2], r[0]] : [r[0], r[2]];
        b.join(b.point(a, l, r[3], r[4], t, 0, x), b.point(c, m, r[3], r[4], t, 0, x), b.point(d, m, r[1], r[4], t, 0, x), b.point(e, l, r[1], r[4], t, 0, x));
      },
      build(THREE, material) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        g.setAttribute('tint', new THREE.Uint8BufferAttribute(tint, 4, true));
        g.setAttribute('extra', new THREE.Uint8BufferAttribute(extra, 4));
        g.setIndex(parts.far.concat(parts.both, parts.near));
        g.computeBoundingSphere();
        const mesh = new THREE.Mesh(g, material), { center, radius } = g.boundingSphere, far = parts.far.length, both = parts.both.length, near = parts.near.length;
        // Far away: every other row, fewer corners across, no posts and tyres. The same corners, another part of the list.
        mesh.onBeforeRender = (_, __, camera) => { if (center.distanceTo(camera.position) - radius > (camera.userData?.small ? FAR_SMALL : FAR)) g.setDrawRange(0, far + both); else g.setDrawRange(far, both + near); };
        mesh.matrixAutoUpdate = false;
        return mesh;
      },
    };
    return b;
  }
  const flat = (c, k) => { const p = rgb(c); return [p[0] / 255 * k, p[1] / 255 * k, p[2] / 255 * k]; };

  /** Which samples get a row of corners: few where the road is straight and even, all of them where it bends. */
  function rows(track, must) {
    const S = track.samples, out = [];
    let i = 0;
    while (i < track.count) {
      out.push(i);
      let step = 1;
      for (let far = 2; far <= 5 && i + far <= track.count; far++) {
        if (must(i + far - 1) || (i + far - 1) % PIECE === 0) break;
        const a = S[i], b = S[track.wrap(i + far)];
        let good = true;
        for (let k = 1; k < far && good; k++) {
          const p = S[i + k], t = k / far, x = mixN(a.x, b.x, t) - p.x, z = mixN(a.z, b.z, t) - p.z;
          good = Math.abs(x * p.tz - z * p.tx) < 0.05 && Math.abs(mixN(a.y, b.y, t) - p.y) < 0.02 && Math.abs(mixN(a.bank, b.bank, t) - p.bank) < 0.004 && Math.abs(mixN(a.half, b.half, t) - p.half) < 0.04;
        }
        if (!good) break;
        step = far;
      }
      i += step;
    }
    out.push(track.count);
    return out;
  }

  /** The track in pieces, so that what lies behind a camera is not drawn. In steps; nothing is in the scene yet. */
  function* work({ THREE, renderer, track, race, style }) {
    edges(track, style);
    yield;

    const look = Object.assign({}, PLAIN, style), S = track.samples, n = track.count, E = edges(track, style), P = plan(track, style);
    const metres = m => Math.round(m / track.gap), kerb = track.kerb, lit = look.lit, sign = [look.signs, look.signs, look.signs];
    const width = S.reduce((a, p) => a + p.half * 2, 0) / n;
    const repeat = Math.max(1, Math.round(track.length / TILE)) / n;       // pictures per sample, so that the ends of the lap meet
    const at = (p, off, up, ahead) => { const a = ahead || 0; return [p.x + p.tz * off + p.tx * a, p.y + p.bank * clamp(off, -p.half - kerb, p.half + kerb) + p.slope * a + (up || 0), p.z - p.tx * off + p.tz * a]; };
    const edge = (i, k) => (k > 0 ? E.left : E.right)[track.wrap(i)], wallOf = p => p.half + kerb + track.grass;
    const kind = typeof look.barrier === 'function' ? look.barrier : () => look.barrier;
    const pieces = Array.from({ length: Math.ceil(n / PIECE) }, collector), pieceOf = i => pieces[Math.floor(track.wrap(i) / PIECE)];

    // Tyre stacks: the outside of tight bends, where cars end up. The barrier steps back behind them.
    const tyres = { 1: new Uint8Array(n), [-1]: new Uint8Array(n) };
    if (look.tyres !== false) for (const b of P.bends) if (b.tier > 1) {
      const long = Math.min(track.wrap(b.to - b.from), metres(46));
      for (let k = metres(2); k < long; k++) { const i = track.wrap(b.from + k); if (edge(i, b.side).wall === wallOf(S[i]) && kind(S[i].s / track.length, b.side) !== 'none') tyres[b.side][i] = 1; }
    }

    const patches = (track.map.patches || []).filter(q => q.surface !== 'road').map(q => ({ ...q, a: Math.ceil(q.from * n - 0.001), b: Math.min(n, Math.floor(q.to * n + 0.001)), left: Math.min(1, q.left ?? 1), right: Math.max(-1, q.right ?? -1) })).filter(q => q.b > q.a);
    const marks = new Set([0, 2]);
    for (const q of patches) { marks.add(q.a); marks.add(q.b); }
    for (let k = metres(24); k <= metres(31); k++) marks.add(k);
    const R = rows(track, i => marks.has(i) || (i < n && [1, -1].some(k => tyres[k][i] !== tyres[k][track.wrap(i - 1)])));

    const ONE = [1, 1, 1], mean = flat(blend(look.ground[0], look.ground[1], 0.5), 1);
    const dust = flat(look.verge ?? blend(blend(look.ground[0], look.road[0], 0.5), 0x1e293b, 0.12), 1).map((v, k) => v / Math.max(0.05, mean[k]));
    const end = look.groundEnd == null ? ONE : flat(look.groundEnd, 1).map((v, k) => v / Math.max(0.05, mean[k]));
    const across = (off, half) => mixN(KERB_U, 1 - KERB_U, 0.5 - off / half / 2);

    /** One row over the ground, the kerbs and the tarmac: lists of corners that the next row joins. */
    function surface(b, i, v) {
      const p = S[track.wrap(i)], out = [], e = p.half + kerb;
      const rubber = clamp(Math.abs(p.bend) * 26, 0, 1), inner = Math.sign(p.bend);
      for (const k of [1, -1]) {
        const g = edge(i, k), stop = Math.abs(g.off), wall = Math.min(wallOf(p), stop), rim = Math.min(e + 1.5, stop), base = at(p, k * e);
        const last = [p.x + p.tz * k * stop, stop > e + 8 ? g.y : mixN(base[1], g.y, clamp((stop - e) / 8, 0, 1)), p.z - p.tx * k * stop];
        const near = at(p, k * wall), u = o => o / TILE * 0.5 * k;
        if (stop <= wall + 0.01) near[1] = last[1];
        // Where two parts of the lap meet, each goes on a little below the other: no gap, and no two at one height
        if (g.meets) { last[0] += p.tz * k * 2.2; last[1] -= 0.45; last[2] -= p.tx * k * 2.2; }
        out.push([b.point(last, u(stop), v, GROUND, stop > wall + 6 ? end : ONE, 0), b.point(near, u(wall), v, GROUND, ONE, 0), b.point(at(p, k * rim), u(rim), v, GROUND, ONE, 0.3), b.point(base, u(e), v, GROUND, dust, 0.5)]);
        const uk = k > 0 ? 0 : 1, dim = [0.5, 0.5, 0.56];
        out.push([b.point(base, uk + k * 0.01, v, ROAD, dim, 0), b.point(at(p, k * e, KERB_UP), uk + k * 0.01, v, ROAD, dim, 0)]);
        out.push([b.point(at(p, k * e, KERB_UP), uk + k * 0.004, v, ROAD, ONE, 0.6), b.point(at(p, k * (p.half + 0.22), KERB_UP), uk + k * KERB_U * 0.8, v, ROAD, [1.06, 1.06, 1.06], 0.6), b.point(at(p, k * p.half), uk + k * KERB_U, v, ROAD, ONE, 0.8)]);
      }
      // Rubber lies on the inside of a bend; the tarmac is a little uneven in colour all the way round.
      out.push([1, 0.5, 0, -0.5, -1].map(o => { const t = 1 + 0.05 * Math.sin(i * 0.071 + o * 2) + 0.04 * Math.sin(i * 0.023) - 0.17 * rubber * clamp(1 - Math.abs(o - inner * 0.5) * 2, 0, 1); return b.point(at(p, o * p.half), across(o, 1), v, ROAD, [t, t, t], 1); }));
      return out;
    }

    function patchCells(b, i, j, vi, vj, active) {
      const p = S[i], q = S[track.wrap(j)], cuts = [...new Set([1, 0.5, 0, -0.5, -1, ...active.flatMap(a => [a.left, a.right])])].sort((x, y) => y - x);
      for (let k = 0; k + 1 < cuts.length; k++) {
        const l = cuts[k], r = cuts[k + 1], on = active.find(a => l <= a.left && r >= a.right), ice = on?.surface === 'ice';
        const t = !on || ice ? ONE : on.surface === 'grass' ? [0.8, 0.95, 0.6] : [0.8, 0.84, 0.95];
        const put = (s, o, v, row) => (ice
          ? b.point(at(s, o * s.half), 0.002 + 0.996 * (on.left - o) / (on.left - on.right), 0.003 + 0.994 * (row - on.a) / (on.b - on.a), ICE, ONE, 1)
          : b.point(at(s, o * s.half), across(o, 1), v, ROAD, t, 1));
        b.join(put(p, r, vi, i), put(p, l, vi, i), put(q, l, vj, j), put(q, r, vj, j));
      }
    }

    // The side of a barrier: [towards the road, up] from the foot to the back, and where on its band
    const SHAPE = {
      rail: [[0, 0.36, 0], [0.13, 0.63, 0.5], [0, 0.92, 1]],
      concrete: [[0.32, 0, 0], [0.14, 0.32, 0.34], [0, 0.98, 0.76], [-0.3, 0.98, 1], [-0.34, 0, 0.1]],
      bank: [[0.25, -0.05, 0], [0.02, 0.62, 0.45], [-0.5, 1.05, 0.7], [-1.5, 0.9, 1], [-2.3, -0.2, 0.3]],
    };
    function barrier(b, i, j, vi, vj, k, coarse) {
      const type = SHAPE[kind(S[i].s / track.length, k)] ? kind(S[i].s / track.length, k) : null;
      if (!type || !edge(i, k).wall || !edge(j, k).wall) return;
      const band = BAND[type], both = [i, j].map((r, m) => {
        const w = track.wrap(r), p = S[w], back = tyres[k][i] ? 0.95 : 0, high = type === 'bank' ? 0.85 + 0.3 * Math.abs(Math.sin(w * 0.9) * Math.cos(w * 0.37)) : 1;
        return SHAPE[type].map(([into, up, u], z) => b.point(at(p, k * (edge(r, k).wall + back - into), up * high), (band[0] + 3 + u * 250) / W, m ? vj : vi, TRIM, [lit, lit, lit].map(x => x * (z === 0 ? 0.82 : 1)), 0));
      });
      const step = coarse && type === 'rail' ? 2 : 1;
      for (let z = 0; z + step < Math.min(both[0].length, coarse ? 4 : 9); z += step) b.join(both[0][z], both[1][z], both[1][z + step], both[0][z + step]);
    }

    /** A box between two points across the road or straight up; only the sides one can see. */
    function box(b, c, right, w, h, ahead, d, color, bright) {
      const p = (x, y, z) => [c[0] + right[0] * x * w / 2 + ahead[0] * z * d / 2, c[1] + y * h, c[2] + right[1] * x * w / 2 + ahead[1] * z * d / 2], t = k => flat(color, k * (bright ?? lit));
      b.quad(p(-1, 0, -1), p(1, 0, -1), p(1, 1, -1), p(-1, 1, -1), 'plain', t(0.95));
      b.quad(p(1, 0, -1), p(1, 0, 1), p(1, 1, 1), p(1, 1, -1), 'plain', t(0.68));
      b.quad(p(-1, 0, 1), p(-1, 0, -1), p(-1, 1, -1), p(-1, 1, 1), 'plain', t(0.78));
      b.quad(p(1, 0, 1), p(-1, 0, 1), p(-1, 1, 1), p(1, 1, 1), 'plain', t(0.6));
      b.quad(p(-1, 1, -1), p(1, 1, -1), p(1, 1, 1), p(-1, 1, 1), 'plain', t(1.1));
    }

    /** A board at a point, turned to whoever comes from `back` metres before it. */
    function facing(i, off, back) {
      const p = S[track.wrap(i)], c = at(p, off), f = S[track.wrap(i - metres(back))];
      const dx = c[0] - f.x, dz = c[2] - f.z, l = Math.hypot(dx, dz) || 1;
      return { c, ahead: [dx / l, dz / l], right: [-dz / l, dx / l] };           // right: as the driver sees it
    }
    const corner = (c, right, x, y, ahead, z) => [c[0] + right[0] * x + (ahead ? ahead[0] * z : 0), c[1] + y, c[2] + right[1] * x + (ahead ? ahead[1] * z : 0)];
    function panel(b, spot, w, low, high, art, t, x, flip) {
      const { c, right } = spot;
      b.quad(corner(c, right, -w / 2, low), corner(c, right, w / 2, low), corner(c, right, w / 2, high), corner(c, right, -w / 2, high), art, t, x, flip);
    }

    // Surface and barriers
    const FEW = [[0, 1, 3], null, [0, 2], [0, 1, 3], null, [0, 2], [0, 2, 4]];       // corners used far away, for each list of surface()
    for (let r = 0, before = null, old = null; r + 1 < R.length; r++) {
      const i = R[r], j = R[r + 1], b = pieceOf(i), zero = Math.floor(Math.floor(i / PIECE) * PIECE * repeat), vi = i * repeat - zero, vj = j * repeat - zero;
      if (i % PIECE === 0 || !before) { before = surface(b, i, vi); old = null; }
      old ||= { row: before, i, v: vi };
      const next = surface(b, j, vj), active = patches.filter(q => i >= q.a && j <= q.b), special = active.length || i < 2;
      const stop = special || !R[r + 2] || j % PIECE === 0 || patches.some(q => R[r + 2] > q.a && j < q.b) || r % 2 || j - old.i > 6;
      for (let s = 0; s < next.length - (special ? 1 : 0); s++) for (let z = 0; z + 1 < next[s].length; z++) b.join(before[s][z], before[s][z + 1], next[s][z + 1], next[s][z]);
      if (stop) {
        b.from('far');
        FEW.forEach((few, s) => { if (few && !(special && s === 6)) for (let z = 0; z + 1 < few.length; z++) b.join(old.row[s][few[z]], old.row[s][few[z + 1]], next[s][few[z + 1]], next[s][few[z]]); });
        for (const k of [1, -1]) barrier(b, old.i, j, old.v, vj, k, true);
        old = { row: next, i: j, v: vj };
      }
      b.from('both');
      if (i < 2) { const p = S[i], q = S[j]; b.quad(at(p, p.half), at(p, -p.half), at(q, -q.half), at(q, q.half), 'checker', ONE); }
      else if (active.length) patchCells(b, i, j, vi, vj, active);
      for (const k of [1, -1]) {
        b.from('near'); barrier(b, i, j, vi, vj, k);
        b.from('both');
        const g = edge(i, k), h = edge(j, k);
        if (g.deck && h.deck) {     // the side of a bridge
          const p = S[i], q = S[track.wrap(j)], a = [p.x + p.tz * g.off, g.y, p.z - p.tx * g.off], c = [q.x + q.tz * h.off, h.y, q.z - q.tx * h.off], down = v => [v[0], v[1] - 1.3, v[2]];
          b.quad(down(a), down(c), c, a, [BAND.concrete[0] / W + 0.02, vi, BAND.concrete[1] / W - 0.02, vj, TRIM], [0.8 * lit, 0.8 * lit, 0.86 * lit]);
          if (k > 0) { const o = edge(i, -k), m = edge(j, -k), a2 = [p.x + p.tz * o.off, o.y - 1.3, p.z - p.tx * o.off], c2 = [q.x + q.tz * m.off, m.y - 1.3, q.z - q.tx * m.off]; b.quad(down(a), down(c), c2, a2, 'plain', flat(0x475569, 0.8 * lit)); }
        }
      }
      b.from('near');
      before = next;
      if (r % 60 === 59) yield;
    }
    yield;

    for (let i = 0; i < n; i++) for (const k of [1, -1]) {
      const g = edge(i, k), p = S[i], b = pieceOf(i);
      if (!g.wall || kind(p.s / track.length, k) !== 'rail') continue;
      if (i % 4 === 0 && 1 - k * g.wall * p.bend > 0.4) {        // posts, with a coloured cap: they tell the eye how fast it goes
        const back = tyres[k][i] ? 0.95 : 0, c = at(p, k * (g.wall + back + 0.12)), tall = i % 12 === 0, right = [-p.tz, p.tx], fwd = [p.tx, p.tz], h = tall ? 1.35 : 0.86;
        const q = (x, y, z) => [c[0] + right[0] * x + fwd[0] * z, c[1] + y, c[2] + right[1] * x + fwd[1] * z], t = flat(0x8b9bb4, lit), side = flat(0x64748b, lit);
        b.quad(q(-0.1, 0, -0.1), q(0.1, 0, -0.1), q(0.1, h, -0.1), q(-0.1, h, -0.1), 'plain', t);
        b.quad(q(k * 0.1, 0, 0.1), q(k * 0.1, 0, -0.1), q(k * 0.1, h, -0.1), q(k * 0.1, h, 0.1), 'plain', side);
        if (tall) box(b, q(0, h - 0.34, 0), right, 0.3, 0.42, fwd, 0.3, FAN[i / 12 % 4], look.signs);
      }
    }

    // Tyre stacks
    for (const k of [1, -1]) for (let i = 0, step = 0, count = 0; i < n; i++) {
      if (!tyres[k][i]) { step = 0; continue; }
      const p = S[i], b = pieceOf(i), wall = edge(i, k).wall + 0.42, long = track.gap * (1 - k * wall * p.bend);        // how far apart samples are out there
      for (; step < long; step += 0.84, count++) {
        const c = at(p, k * wall, 0, step), h = 1.14, r = 0.42, color = Math.floor(count / 3) & 1 ? WHITE : [0x3b4766, FAN[Math.floor(count / 6) % 4]][count % 3 === 1 ? 1 : 0];
        const ring = z => { const a = (z / 3 - 0.5) * Math.PI, into = Math.cos(a) * r, on = Math.sin(a) * r; return [c[0] - k * p.tz * into + p.tx * on, c[2] + k * p.tx * into + p.tz * on]; };
        const T = ART.tyre, low = [], top = [], K = ART.tyreTop, mid = b.point([c[0], c[1] + h, c[2]], (K[0] + 32) / W, (K[1] + 32) / H, SIGN, flat(color, lit), 0);
        for (let z = 0; z <= 3; z++) {
          const [x, y] = ring(z), t = flat(color, lit * (0.72 + 0.4 * Math.sin((z + 0.6) / 4 * Math.PI))), u = (T[0] + 2 + z * 41) / W, a = (z / 3 - 0.5) * Math.PI;
          low.push(b.point([x, c[1] - 0.05, y], u, (T[1] + 126) / H, SIGN, t.map(v => v * 0.75), 0)); top.push(b.point([x, c[1] + h, y], u, (T[1] + 2) / H, SIGN, t, 0));
          if (z) { b.join(low[z - 1], low[z], top[z], top[z - 1]); }
          ring.last = ring.now; ring.now = b.point([x, c[1] + h, y], (K[0] + 32 + Math.sin(a) * 29) / W, (K[1] + 32 + Math.cos(a) * 29) / H, SIGN, flat(color, lit * 1.05), 0);
          if (z) b.join(mid, ring.last, ring.now, mid);
        }
      }
      step -= long;
    }

    for (const b of pieces) b.from('both');
    yield;

    // Arrow boards round the outside of a bend, and a warning before it
    if (look.arrows !== false) for (const bend of P.bends) {
      const long = track.wrap(bend.to - bend.from), left = bend.side < 0;
      for (let k = metres(4), m = 0; k < Math.min(long * 0.8, metres(60)); k += metres(8), m++) {
        const i = track.wrap(bend.from + k), g = edge(i, bend.side);
        if (!g.wall) continue;
        const spot = facing(i, bend.side * (g.wall + 1.7), 38), b = pieceOf(i), t = flat(SHARP[bend.tier], look.signs);
        box(b, corner(spot.c, spot.right, 0, -0.2), spot.right, 0.16, 1.4, spot.ahead, 0.16, 0x64748b);
        spot.c = corner(spot.c, spot.right, 0, 0, spot.ahead, -0.12);
        panel(b, spot, 2, 1.05, 3.05, 'plain', flat(WHITE, look.signs * 0.95));
        panel(b, { c: corner(spot.c, spot.right, 0, 0, spot.ahead, 0.12), right: spot.right }, 2, 1.05, 3.05, 'plain', flat(0x475569, lit));
        spot.c = corner(spot.c, spot.right, 0, 0, spot.ahead, -0.06);
        panel(b, spot, 1.76, 1.17, 2.93, 'chevron', t, null, left);
      }
      if (bend.tier > 1) for (const side of [1, -1]) {
        const i = track.wrap(bend.from - metres(32)), g = edge(i, side);
        if (!g.wall || Math.abs(S[i].bend) > 1 / 50) continue;
        const spot = facing(i, side * (g.wall + 1.1), 40), b = pieceOf(i);
        box(b, corner(spot.c, spot.right, 0, -0.2), spot.right, 0.16, 2, spot.ahead, 0.16, 0x64748b);
        spot.c = corner(spot.c, spot.right, 0, 2.6, spot.ahead, -0.12);
        const { c, right } = spot, r = 1.35;      // a square on its corner; the arrow in it stays upright enough to read
        b.quad(corner(c, right, -r, 0), corner(c, right, 0, -r), corner(c, right, r, 0), corner(c, right, 0, r), 'plain', flat(0xfacc15, look.signs));
        spot.c = corner(c, right, 0, 0, spot.ahead, -0.05);
        panel(b, spot, 1.24, -0.62, 0.62, 'chevron', [1.6, 1.6, 1.6], null, left);
      }
    }

    for (const s of P.boards) {
      const b = pieceOf(s.i), spot = facing(s.i, s.off, 46), h = s.art === 'logo' ? s.w / 4 : s.w / 2, { right, ahead } = spot, low = s.up;
      for (const x of [-s.w * 0.36, s.w * 0.36]) box(b, corner(spot.c, right, x, -0.6, ahead, 0.25), right, 0.26, low + h * 0.8 + 0.6, ahead, 0.26, 0x64748b);
      box(b, corner(spot.c, right, 0, low - 0.16), right, s.w + 0.32, h + 0.32, ahead, 0.24, s.art === 'logo' ? WHITE : NAVY);
      spot.c = corner(spot.c, right, 0, 0, ahead, -0.2);
      panel(b, spot, s.w, low, low + h, s.art, sign);
    }

    // The start: panels on the barrier, flags, where the cars stand, and the gantry
    const start = S[0];
    for (let m = -9; m <= 9; m++) for (const k of [1, -1]) {
      const i = track.wrap(metres(m * 6.4)), p = S[i], q = S[track.wrap(i + metres(5))], g = edge(i, k), h = edge(i + metres(5), k), b = pieceOf(i);
      if (!g.wall || !h.wall || tyres[k][i] || kind(p.s / track.length, k) === 'none') continue;
      const a = [at(p, k * (g.wall - 0.4), 0.08), at(q, k * (h.wall - 0.4), 0.08), at(q, k * (h.wall - 0.36), 1.3), at(p, k * (g.wall - 0.36), 1.3)];
      if (k > 0) b.quad(a[0], a[1], a[2], a[3], 'logo', sign); else b.quad(a[1], a[0], a[3], a[2], 'logo', sign);
    }
    if (look.flags !== false) for (let m = 0; m < 7; m++) for (const k of [1, -1]) {
      const i = track.wrap(metres(m * 16 - 62)), g = edge(i, k), p = S[i], b = pieceOf(i);
      if (!g.wall || Math.abs(m * 16 - 62) < 8) continue;
      const c = at(p, k * (g.wall + 0.9)), out = [p.tz * k, -p.tx * k], col = (m + (k > 0 ? 0 : 2)) % 4, cell = ART[col < 2 ? 'flagA' : 'flagB'], x0 = cell[0] + (col & 1 ? 128 : 0);
      box(b, c, out, 0.12, 6.2, [p.tx, p.tz], 0.12, 0xe2e8f0);
      const grid = [];
      for (let y = 0; y <= 4; y++) for (let x = 0; x <= 2; x++) {
        const w = x / 2, f = y / 4, shade = look.signs * (1 - 0.12 * (x & 1));
        grid.push(b.point([c[0] + out[0] * w * 1.5, c[1] + 6.1 - f * 3.4 + w * 0.12, c[2] + out[1] * w * 1.5], (x0 + 3 + 122 * w) / W, (cell[1] + 3 + 122 * Math.min(1, y / 2)) / H, SIGN, [shade, shade, shade], 0, [w * 22 + f * w * 14]));
      }
      for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) b.join(grid[y * 3 + x], grid[y * 3 + x + 1], grid[y * 3 + x + 4], grid[y * 3 + x + 3]);
    }
    const TOP = [0, 0, 1];
    Array.from({ length: race?.cars.length ?? 6 }).forEach((_, i) => {
      const back = 8 + i * 7.5 - 2.5, p = S[track.wrap(-metres(back))], b = pieceOf(-metres(back)), o = i % 2 ? -3.1 : 3.1, ink = flat(look.line, 0.95);
      const bar = (l, r, z0, z1) => b.quad(at(p, l, 0.012, z0), at(p, r, 0.012, z0), at(p, r, 0.012, z1), at(p, l, 0.012, z1), 'plain', ink, TOP);
      bar(o + 1.35, o - 1.35, 0, 0.22); bar(o + 1.35, o + 1.2, -1.6, 0); bar(o - 1.2, o - 1.35, -1.6, 0);
    });
    if (look.boards !== false) {        // the logo painted on the first straight, long, so that it reads from a low seat
      const from = metres(24), to = metres(31);
      for (let i = from; i < to; i++) {
        const p = S[i], q = S[i + 1], [x, y, w, h] = ART.logo, v = r => (y + h - 14 - (h - 18) * (r - from) / (to - from)) / H;
        pieceOf(i).quad(at(p, 4.3, 0.012), at(p, -4.3, 0.012), at(q, -4.3, 0.012), at(q, 4.3, 0.012), [(x + 3) / W, v(i + 1), (x + w - 3) / W, v(i), SIGN], ONE.map(() => 0.92), TOP);
      }
    }
    if (look.gantry !== false) {
      const b = pieces[0], right = [-start.tz, start.tx], fwd = [start.tx, start.tz], mid = [start.x + fwd[0] * 1.5, start.y, start.z + fwd[1] * 1.5];
      const reach = k => (edge(0, k).wall || wallOf(start)) + 1.1, L = reach(1), Rr = reach(-1), span = L + Rr, c = corner(mid, right, (Rr - L) / 2, 0), TR = BAND.truss;
      /** Lattice between two points: four sides. */
      const truss = (a, e, u, v, thick) => {
        const long = Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]) / 4.4, art = [TR[0] / W + 0.002, 0, TR[1] / W - 0.002, long, TRIM];
        const o = (q, x, y) => q.map((z, m) => z + (u[m] * x + v[m] * y) * thick / 2);
        [[-1, -1, 1, -1, 1], [1, -1, 1, 1, 0.75], [1, 1, -1, 1, 0.7], [-1, 1, -1, -1, 0.85]].forEach(([x1, y1, x2, y2, s]) => b.quad(o(a, x1, y1), o(a, x2, y2), o(e, x2, y2), o(e, x1, y1), art, [s * lit, s * lit, s * lit]));
      };
      const X = [right[0], 0, right[1]], Z = [fwd[0], 0, fwd[1]], Y = [0, 1, 0], high = 7.1;
      const arch = look.arch && window.SH_RACE_MODELS?.get(look.arch);
      if (arch) {
        const [x0, y0, x1, y1] = [ART.plain[0] + 32, ART.plain[1] + 32, W, H], from = arch.corners.map(v => {
          const p = corner(c, right, -v.p[0], v.p[1], fwd, v.p[2]), k = v.glow ? 1.45 : (0.86 + 0.2 * v.n[1] - 0.16 * v.n[2] + 0.08 * v.n[0]) * v.light * lit;
          return b.point(p, x0 / x1, y0 / y1, SIGN, v.color.map(q => q * k));
        });
        for (let i = 0; i < arch.faces.length; i += 3) b.face(from[arch.faces[i]], from[arch.faces[i + 1]], from[arch.faces[i + 2]]);
      } else for (const s of [-1, 1]) {
        const foot = corner(c, right, s * span / 2, -0.5);
        truss(foot, corner(foot, right, 0, high + 1.4), X, Z, 1.15);
        box(b, corner(foot, right, 0, 0.3), right, 1.9, 0.75, fwd, 1.9, FAN[s > 0 ? 2 : 0], lit);
        box(b, corner(foot, right, 0, high + 1.35), right, 1.5, 0.3, fwd, 1.5, 0xfacc15, lit);
      }
      if (!arch) truss(corner(c, right, -span / 2, high), corner(c, right, span / 2, high), Y, Z, 1.2);
      const w = Math.min(24, span * 0.74), hh = w / 8;
      box(b, corner(c, right, 0, high - hh / 2 + 0.15), right, w + 0.4, hh + 0.4, fwd, 1.5, WHITE, lit);
      const board = z => { const spot = { c: corner(c, right, 0, high + 0.35, fwd, z), right: z < 0 ? right : [-right[0], -right[1]] }; panel(b, spot, w, -hh / 2, hh / 2, 'gantry', sign); };
      board(-0.82); board(0.82);
      // Three lights, one for each second
      box(b, corner(c, right, 0, high - hh / 2 - 1.75), right, 6.6, 1.95, fwd, 0.7, 0x16213f, lit);
      for (let k = 0; k < 3; k++) for (const z of [-0.4]) panel(b, { c: corner(c, right, (k - 1) * 2.1, high - hh / 2 - 0.8, fwd, z), right }, 1.75, -0.875, 0.875, 'lamp', ONE, [0, k + 1, 0]);
    }

    const square = c => { const k = new THREE.Color(c).convertLinearToSRGB(); return new THREE.Vector3(k.r * k.r, k.g * k.g, k.b * k.b); }, light = c => new THREE.Vector3(...flat(c, 1));
    yield;
    const tiles = yield* pictures(THREE, renderer, look, width, patches.some(q => q.surface === 'ice')), RED = new THREE.Vector3(1.25, 0.16, 0.2), GREEN = new THREE.Vector3(0.2, 1.2, 0.5);
    const uniforms = {
      tiles: { value: tiles }, uTime: { value: 0 }, uLit: { value: 0 }, uLamp: { value: RED }, uShine: { value: look.shine }, uWet: { value: look.wet },
      uSheen: { value: light(look.sheen) }, uGlow: { value: [0, 1, 2, 3].map(k => light(look.glow[k % look.glow.length])) }, uFog: { value: new THREE.Vector3() }, uFogAt: { value: new THREE.Vector2(1e6, 2e6) },
    };
    const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, side: THREE.DoubleSide });
    material.map = tiles;       // so that SH.stage3d.dispose frees it
    const meshes = [];
    for (const b of pieces) { meshes.push(b.build(THREE, material)); if (meshes.length % 6 === 0) yield; }
    if (renderer) { renderer.initTexture(tiles); yield; }       // onto the graphics chip now, not in the first picture
    return { meshes, uniforms, square, RED, GREEN };
  }

  const begun = new WeakMap();      // track -> work that was begun and that build() has not used yet

  function* prepare(ctx) {
    let job = begun.get(ctx.track);
    if (!job || job.style !== ctx.style) begun.set(ctx.track, job = { style: ctx.style, steps: work(ctx), made: null });
    while (!job.made) {
      const s = job.steps.next();
      if (s.done) job.made = s.value; else yield;
    }
    return job;
  }

  function build(ctx) {
    const { THREE, scene, track } = ctx, steps = prepare(ctx);
    let s = steps.next();
    while (!s.done) s = steps.next();
    begun.delete(track);
    const { meshes, uniforms, square, RED, GREEN } = s.value.made;
    for (const m of meshes) scene.add(m);

    const fogColor = new THREE.Color(-1, -1, -1);
    let green = 0;
    return {
      update(dt, { race: now }) {
        uniforms.uTime.value = (uniforms.uTime.value + dt) % 628.3;
        if (scene.fog && !fogColor.equals(scene.fog.color)) { fogColor.copy(scene.fog.color); uniforms.uFog.value.copy(square(fogColor)); }
        if (scene.fog) uniforms.uFogAt.value.set(scene.fog.near, scene.fog.far);
        if (green > 0) green -= dt;
        const grid = now.phase === 'grid';
        uniforms.uLit.value = grid ? (now.countdown < 3 ? clamp(4 - Math.ceil(now.countdown), 0, 3) : 0) : green > 0 ? 3 : 0;
        uniforms.uLamp.value = grid ? RED : GREEN;
      },
      event(e) { if (e.type === 'go') green = 5; },
    };
  }

  window.SH_RACE_ROAD = { build, prepare, edges, plan };
})();
