import { describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

vi.setConfig({ testTimeout: 40000 });             // thousands of pictures are drawn
const load = f => { const m = { exports: {} }; new Function('module', 'SH', readFileSync(new URL(f, import.meta.url), 'utf8'))(m, undefined); return m.exports; };
const kit = load('../../public/js/sense/camera.js'), FIXTURES = new URL('../../tests/frontend/fixtures/', import.meta.url);

// ---- EVERY PICTURE HERE IS MADE UP: no real picture has gone through this kit yet. The movements that turn the pretend
// camera are real: the gyro of people's own swings, as [ms, x, y, z] in degrees a second ----
const read = f => JSON.parse(readFileSync(new URL(f, FIXTURES), 'utf8'));
const CHECKS = readdirSync(new URL('phone-checks/', FIXTURES)).map(f => [f, read(`phone-checks/${f}`).rows.filter(r => r[0] === 'm' && r[8] !== null).map(r => [r[1], ...r.slice(8, 11)])]);
const SWINGS = [
  ...CHECKS,
  ...readdirSync(new URL('tennis-swings/', FIXTURES)).map(f => [f, read(`tennis-swings/${f}`).events.filter(r => r[1] === 'm').map(r => [r[0], ...r.slice(5, 8)])]),
  ...readdirSync(new URL('ping-pong-strokes/', FIXTURES)).flatMap(f => read(`ping-pong-strokes/${f}`).takes.filter((_, i) => i % 16 === 0).map((t, i) => [`${f} ${i * 16}`, t.rows.filter(r => r[0] === 'm').map(r => [r[1], ...r.slice(8, 11)])])),
].map(([name, rows]) => [name, rows.filter(r => r.every(v => v !== null))]);

function random(seed) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
/** A room: soft blobs of all sizes, in percent of the picture's width. room(x, y) gives 0..255. */
function room(seed) {
  const r = random(seed), N = 64, grid = Array.from({ length: N * N }, () => r());
  const at = (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y), s = t => t * t * (3 - 2 * t), fx = s(x - X), fy = s(y - Y), g = (i, j) => grid[(((Y + j) % N + N) % N) * N + ((X + i) % N + N) % N];
    return (g(0, 0) * (1 - fx) + g(1, 0) * fx) * (1 - fy) + (g(0, 1) * (1 - fx) + g(1, 1) * fx) * fy;
  };
  // Drawn once, a point each percent, and then only looked up: the tests below take thousands of pictures
  const M = 512, big = new Float32Array(M * M);
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) big[y * M + x] = 30 + 190 * (0.55 * at(x / 28, y / 28) + 0.3 * at(x / 11 + 9, y / 11) + 0.15 * at(x / 4, y / 4 + 5));
  return (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, a = (Y & 511) * M, b = ((Y + 1) & 511) * M, i = X & 511, j = (X + 1) & 511;
    return (big[a + i] * (1 - fx) + big[a + j] * fx) * (1 - fy) + (big[b + i] * (1 - fx) + big[b + j] * fx) * fy;
  };
}
/** What the camera sees of it: slid by x, y percent, turned by deg clockwise, with grain, and blurred along `blur` percent. */
function shoot(world, { x = 0, y = 0, deg = 0, light = 1, noise = null, blur = [0, 0], over = null } = {}, W = 60, H = 80) {
  const p = { w: W, h: H }, grey = p.grey = new Float32Array(W * H), c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180), k = 100 / W, steps = Math.hypot(...blur) > 1 ? 3 : 1;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let v = 0;
    for (let b = 0; b < steps; b++) {
      const f = steps > 1 ? b / (steps - 1) - 0.5 : 0, X = (i - (W - 1) / 2) * k - x - blur[0] * f, Y = (j - (H - 1) / 2) * k - y - blur[1] * f;
      v += world(c * X + s * Y, -s * X + c * Y) / steps;
    }
    grey[j * W + i] = Math.max(0, Math.min(255, (over?.(i, j) ?? v * light) + (noise ? (noise() - 0.5) * 3 : 0)));
  }
  p.r = p.g = p.b = grey;
  return p;
}

const SCALE = 0.5, FRAME = 1000 / 24;           // degrees a percent of a camera that sees 50 degrees, pictures a second
/** The pictures of a phone that turns as recorded: calls each(picture, ms, turning speed). */
function film(world, rows, each, late = 0) {
  const noise = random(3), end = rows.at(-1)[0];
  let i = 1, turn = 0, next = rows[0][0], moved = [0, 0], middle = [0, 0], speed = 0;
  for (; i < rows.length && next < end; i++) {
    const [t, a, b, g] = rows[i], s = Math.min(200, t - rows[i - 1][0]) / 1000;
    const dx = b * s / SCALE, dy = a * s / SCALE, c = Math.cos(turn * Math.PI / 180), k = Math.sin(turn * Math.PI / 180);
    middle = [middle[0] - c * dx - k * dy, middle[1] + k * dx - c * dy]; moved = [moved[0] + dx, moved[1] + dy]; turn += g * s;
    speed = Math.hypot(a, b, g);
    if (t < next) continue;
    // Blurred by the third of the time that the shutter is open
    const C = Math.cos(turn * Math.PI / 180), S = Math.sin(turn * Math.PI / 180);
    each(shoot(world, { x: S * middle[1] - C * middle[0], y: -S * middle[0] - C * middle[1], deg: turn, noise, blur: moved.map(v => v / 3) }), t + late, speed);
    moved = [0, 0]; next = Math.max(next + FRAME, t + FRAME / 2);
  }
}

describe('camera: how the whole picture moved (made-up pictures)', () => {
  it('finds a slide and a turn to a tenth of a percent, in other light and with grain', () => {
    const noise = random(9), worst = { x: 0, y: 0, turn: 0 };
    [[0, 0, 0], [1.3, -0.4, 0], [-6, 9, 2], [20, -14, -4], [-28, 5, 1], [0.2, 0.1, 6]].forEach(([x, y, deg], i) => {
      const world = room(i + 3), f = kit.flow(shoot(world, { noise }), shoot(world, { x, y, deg, light: 0.85, noise }));
      expect(f.sure).toBeGreaterThan(0.8);
      worst.x = Math.max(worst.x, Math.abs(f.x - x)); worst.y = Math.max(worst.y, Math.abs(f.y - y)); worst.turn = Math.max(worst.turn, Math.abs(f.turn - deg));
    });
    expect(worst.x).toBeLessThan(0.25); expect(worst.y).toBeLessThan(0.25); expect(worst.turn).toBeLessThan(0.3);
  });
  it('is not sure about a white wall, the dark, or another place', () => {
    const noise = random(4), wall = () => shoot(() => 200, { noise });
    expect(kit.flow(wall(), wall()).sure).toBe(0);
    expect(kit.flow(shoot(room(1)), shoot(room(2))).sure).toBeLessThan(0.3);
  });
  it('hardly notices a hand that moves in front of a still room', () => {
    const world = room(5), hand = x => (i, j) => (Math.hypot(i - x, j - 50) < 11 ? 190 : undefined);
    const f = kit.flow(shoot(world, { over: hand(20) }), shoot(world, { over: hand(26) }));
    expect(Math.hypot(f.x, f.y)).toBeLessThan(0.5);
  });
});

describe('camera: the picture against the gyro (real turning, made-up pictures)', () => {
  it.each(CHECKS)('%s: learns how many degrees a percent is and how late the picture comes', (_name, rows) => {
    let was = null, wasAt = 0;
    const pictures = [];
    film(room(11), rows.slice(0, 500), (p, t) => { if (was) { const f = kit.flow(was, p); if (f.sure > 0.3) pictures.push([t, wasAt, f.x, f.y]); } was = p; wasAt = t; }, 60);
    const r = kit.against(pictures, rows);
    expect(r.agree).toBeGreaterThan(0.9);
    expect(Math.abs(r.scale / SCALE - 1)).toBeLessThan(0.12);
    expect(Math.abs(r.lag - 60)).toBeLessThanOrEqual(16);
  });
  it('sees a gyro that slides, and says nothing without movement', () => {
    const gyro = [], pictures = [], speed = t => [20 * Math.sin(t / 300), 30 * Math.cos(t / 400)];
    for (let t = 0; t < 6000; t += 16) { const s = speed(t); gyro.push([t, s[0] + 0.5, s[1] - 1]); }
    for (let t = 42; t < 5900; t += 42) { const s = speed(t - 21); pictures.push([t, t - 42, s[1] * 0.042 / SCALE, s[0] * 0.042 / SCALE]); }
    const r = kit.against(pictures, gyro);
    expect(r.slide.x).toBeCloseTo(0.5, 1); expect(r.slide.y).toBeCloseTo(-1, 1);
    expect(kit.against(pictures.map(p => [p[0], p[1], 0, 0]), gyro.map(g => [g[0], 0, 0]))).toBe(null);
  });
  it('a held picture brings the phone back to where it was, whatever happened in between', () => {
    const world = room(8), f = kit.flow(shoot(world, { x: 4 }), shoot(world, { x: 9, y: -3, deg: 2 }));
    expect(f.x).toBeCloseTo(5, 0); expect(f.y).toBeCloseTo(-3, 0);
  });
});

describe('camera: a finger over the lens', () => {
  const finger = (noise, light = 12) => shoot(() => light, { noise });
  it('goes down and up, five times, in a light and in a dim room', () => {
    [1, 0.35].forEach(light => {
      const c = kit.coverer(), noise = random(6), world = room(4), got = [];
      for (let t = 0, i = 0; t < 7000; t += FRAME, i++) {
        const shut = t > 1000 && t % 1200 < 350, a = c.feed(kit.looks(shut ? finger(noise, 12 * light) : shoot(world, { x: Math.sin(t / 500) * 3, light, noise })), t, 5);
        if (a) got.push([a, t]);
      }
      expect(got.map(g => g[0])).toEqual(Array(got.length / 2).fill(['down', 'up']).flat());
      expect(got.length).toBe(10);
      got.filter(g => g[0] === 'down').forEach(g => expect(g[1] % 1200).toBeLessThan(2.5 * FRAME));
    });
  });
  it('also when the light shines red through the finger', () => {
    const c = kit.coverer(), p = kit.looks(shoot(room(4)));
    for (let t = 0; t < 1000; t += 40) c.feed(p, t, 0);
    c.feed({ light: 90, detail: 0.5, red: 3 }, 1000, 0);
    expect(c.feed({ light: 90, detail: 0.5, red: 3 }, 1040, 0)).toBe('down');
  });
  it('not for a turn to a white wall', () => {
    const c = kit.coverer(), l = kit.looks(shoot(room(4)));
    for (let t = 0; t < 1000; t += 40) c.feed(l, t, 0);
    for (let t = 1000; t < 2000; t += 40) expect(c.feed({ light: 220, detail: 0.3, red: 1 }, t, 0)).toBe(null);
  });
});

describe('camera: a hand that goes past', () => {
  /** A hand and arm r wide from x0 to x1 (in points of 60) in `ms`. */
  function pass(x0, x1, ms, r) {
    const w = kit.waver(), world = room(7), noise = random(8), skin = room(21), got = [];
    let was = null;
    for (let t = 0; t < 1500 + ms; t += 33) {
      const f = Math.max(0, Math.min(1, (t - 400) / ms)), x = x0 + (x1 - x0) * f;
      const p = shoot(world, { noise, over: (i, j) => (Math.abs(i - x) < r && j > 15 ? 120 + skin((i - x) * 2, j * 2) * 0.4 : undefined) });
      if (was) { const a = w.feed(kit.stir(was, p), t, 0); if (a) got.push(a); }
      was = p;
    }
    return got;
  }
  it.each([[250, 9], [450, 9], [800, 9], [300, 18], [600, 18], [450, 28]])('knows the way: %i ms, half as wide as %i points', (ms, r) => {
    expect(pass(-r - 2, 62 + r, ms, r)).toEqual([1]);
    expect(pass(62 + r, -r - 2, ms, r)).toEqual([-1]);
  });
  it('not for a hand that comes in and goes back, nor for a lamp', () => {
    const w = kit.waver(), world = room(7), got = [];
    let was = null;
    for (let t = 0; t < 2500; t += 33) {
      const x = -12 + 34 * Math.max(0, Math.sin((t - 400) / 1200 * Math.PI)) * (t > 400 && t < 1600 ? 1 : 0);
      const p = shoot(world, { light: t > 2000 ? 1.4 : 1, over: (i, j) => (Math.hypot(i - x, j - 40) < 10 ? 230 : undefined) });
      if (was) got.push(kit.waver && w.feed(kit.stir(was, p), t, 0));
      was = p;
    }
    expect(got.filter(Boolean)).toEqual([]);
  });
});

describe('camera: real swings and strokes, in a made-up room', () => {
  it('never press the lens and never count as a wave, even without the gyro to warn them', () => {
    const fired = [], world = room(13);
    let pictures = 0;
    SWINGS.forEach(([name, rows]) => {
      const cover = kit.coverer(), wave = kit.waver();
      let was = null;
      film(world, rows, (p, t) => {
        pictures += 1;
        if (cover.feed(kit.looks(p), t, 0)) fired.push(name + ' lens');
        if (was && wave.feed(kit.stir(was, p), t, 0)) fired.push(name + ' wave');
        was = p;
      });
    });
    expect(fired).toEqual([]);
    expect(pictures).toBeGreaterThan(1000);
  });
});

describe('camera: colours', () => {
  const is = (...rgb) => kit.COLOURS[kit.colourOf(...rgb)] || null;
  it('knows strong colours, and leaves skin, wood and grey alone', () => {
    expect([is(200, 30, 35), is(240, 130, 20), is(230, 210, 40), is(40, 150, 60), is(30, 80, 190), is(120, 40, 170)]).toEqual(kit.COLOURS);
    [[224, 172, 140], [198, 134, 100], [141, 85, 60], [90, 56, 40], [150, 110, 70], [128, 128, 128], [250, 250, 245], [15, 5, 5]].forEach(c => expect(is(...c), String(c)).toBe(null));
  });
  it('gives the share in the middle', () => {
    const rgba = new Uint8ClampedArray(120 * 160 * 4).fill(128);
    for (let y = 60; y < 100; y++) for (let x = 40; x < 80; x++) rgba.set([200, 20, 30, 255], (y * 120 + x) * 4);
    expect(kit.colours(kit.small(rgba, 120, 160, 2)).red).toBeCloseTo(1600 / (80 * 108), 1);
  });
});

describe('camera: where on the TV the phone points (a made-up TV)', () => {
  const W = 360, H = 480;
  /** A TV `width` percent of the picture wide, its middle at cx, cy percent, seen from the side by `skew`. */
  function tvPicture({ width = 55, cx = 50, cy = 66, deg = 0, skew = 0, noise = random(2), glare = 0 } = {}, spots = kit.SPOTS) {
    const rgba = new Uint8ClampedArray(W * H * 4), world = room(31), w = width * W / 100, c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
    const place = (x, y) => { const u = (x - 0.5), v = (y - 0.5) * 9 / 16, d = 1 + skew * u, X = u * w / d, Y = v * w / d; return { x: cx * W / 100 + c * X - s * Y, y: cy * W / 100 + s * X + c * Y }; };
    const back = kit.toTv([[0, 0], [1, 0], [1, 1], [0, 1]].map(p => place(...p)), [[0, 0], [1, 0], [1, 1], [0, 1]]), R = 0.075 * 9 / 16;       // the ring is 15% of the TV's height
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let v = 0;
      for (let k = 0; k < 4; k++) {
        const p = back(x + (k & 1) / 2 - 0.25, y + (k >> 1) / 2 - 0.25);
        if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) { v += world(x / 3.6, y / 3.6) * 0.4; continue; }
        const near = Math.min(...spots.map(q => Math.hypot(p.x - q[0], (p.y - q[1]) * 9 / 16))) / R * 3.5;
        v += near < 1 + glare || (near > 2.5 - glare && near < 3.5 + glare) ? 235 : 22;
      }
      rgba.fill(Math.max(0, Math.min(255, v / 4 + (noise() - 0.5) * 16)), (y * W + x) * 4, (y * W + x) * 4 + 3);
    }
    return { rgba, truth: back(W / 2, H / 2) };
  }
  const point = (pic, keep = kit.keeper(), t = 0) => { const q = keep.feed(kit.rings(pic.rgba, W, H), t, W); return q && kit.toTv(q, kit.SPOTS)(W / 2, H / 2); };
  const off = (p, q) => 100 * Math.hypot(p.x - q.x, (p.y - q.y) * 9 / 16);

  it.each([[{}], [{ width: 80 }], [{ width: 38 }], [{ cx: 65, cy: 80, deg: 12 }], [{ cx: 40, cy: 55, skew: 0.25, deg: -8 }], [{ glare: 0.3 }]])('%o: it is off by less than one hundredth', how => {
    const pic = tvPicture(how), list = kit.rings(pic.rgba, W, H);
    expect(list.length).toBe(4);
    expect(off(point(pic), pic.truth)).toBeLessThan(1);
  });
  it('goes on with two rings when the others leave the picture, and then forgets', () => {
    const keep = kit.keeper();
    let t = 0, pic;
    for (let cx = 50; cx <= 88; cx += 5) { pic = tvPicture({ cx, width: 70, skew: 0.1 }); expect(off(point(pic, keep, t += 40), pic.truth), `at ${cx}`).toBeLessThan(3); }
    expect(keep.seen()).toBeLessThan(4);
    expect(keep.feed([], t + 700, W)).toBe(null);
  });
  it('sees no rings in a room, in stripes, or in a QR code', () => {
    const blank = tvPicture({}, []), stripes = new Uint8ClampedArray(W * H * 4);
    expect(point(blank)).toBe(null);
    for (let i = 0; i < W * H; i++) stripes.fill((i % W) % 14 < 6 ? 230 : 20, i * 4, i * 4 + 3);
    expect(kit.rings(stripes, W, H)).toEqual([]);
    const { CODE } = load('./client/lib/test-9-camera.js').parts, code = new Uint8ClampedArray(W * H * 4).fill(240), k = 9;
    CODE.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') for (let j = 0; j < k; j++) code.fill(15, ((y * k + j + 100) * W + 80 + x * k) * 4, ((y * k + j + 100) * W + 80 + x * k + k) * 4); }));
    expect(kit.rings(code, W, H)).toEqual([]);
  });
});

describe('camera: the Lab test', () => {
  const { sum, verdict, parts } = load('./client/lib/test-9-camera.js');
  const good = { rate: 24, work: 9, late: 70, move: 0.97, cover: 4, covers: 4, wave: 4, waves: 4, falses: 0, off: 1.2, rings: 3, of: 3 };
  it('judges fairly', () => {
    expect(verdict(good)).toBe('good');
    expect(verdict({ ...good, off: null, rings: 0 })).toBe('usable');
    expect(verdict({ ...good, work: 60 })).toBe('no');
    expect(verdict({ error: 'the camera was not allowed' })).toBe('no');
    expect(sum(good)).toContain('24 pictures a second');
  });
  it('pairs what was asked with what was seen', () => {
    expect(parts.pair([1000, 3000, 5000], [1300, 2100, 5400], 900)).toEqual({ hits: 2, falses: 1, waits: [300, 400] });
  });
});
