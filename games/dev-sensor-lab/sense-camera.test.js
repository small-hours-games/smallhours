import { afterEach, describe, expect, it, vi } from 'vitest';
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
  function pass(x0, x1, ms, r, gyro = true) {
    const w = kit.waver(), world = room(7), noise = random(8), skin = room(21), got = [];
    let was = null;
    for (let t = 0; t < 1500 + ms; t += 33) {
      const f = Math.max(0, Math.min(1, (t - 400) / ms)), x = x0 + (x1 - x0) * f;
      const p = shoot(world, { noise, over: (i, j) => (Math.abs(i - x) < r && j > 15 ? 120 + skin((i - x) * 2, j * 2) * 0.4 : undefined) });
      if (was) { const a = w.feed(kit.stir(was, p), t, gyro ? 0 : kit.turned(was, p, kit.flow(was, p), 33)); if (a) got.push(a); }
      was = p;
    }
    return got;
  }
  it.each([[250, 9], [450, 9], [800, 9], [300, 18], [600, 18], [450, 28]])('knows the way: %i ms, half as wide as %i points', (ms, r) => {
    expect(pass(-r - 2, 62 + r, ms, r)).toEqual([1]);
    expect(pass(62 + r, -r - 2, ms, r)).toEqual([-1]);
    expect(pass(-r - 2, 62 + r, ms, r, false), 'without a gyro').toEqual([1]);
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

describe('camera: real swings and strokes, in made-up rooms', () => {
  const base = room(13), many = (v, n) => ((v % n) + n) % n;
  const plain = (x, y) => { const X = many(x, 160), Y = many(y, 160); return X > 20 && X < 60 && Y > 20 && Y < 110 ? 70 : X > 90 && X < 120 && Y > 60 && Y < 100 ? 230 : 180; };
  const half = (x, y) => base(x, y) * (many(x, 240) < 120 ? 1 : 0.15);
  /** What the lens and the wave say; turning(gyro, movement in the picture) is what they are warned with. */
  function fired(world, swings, turning) {
    const out = [];
    swings.forEach(([name, rows]) => {
      const cover = kit.coverer(), wave = kit.waver();
      let was = null, wasAt = 0;
      film(world, rows, (p, t, speed) => {
        const v = turning(speed, () => kit.turned(was, p, kit.flow(was, p), t - wasAt));
        if (cover.feed(kit.looks(p), t, was ? v() : 0)) out.push(name + ' lens');
        if (was && wave.feed(kit.stir(was, p), t, v())) out.push(name + ' wave');
        was = p; wasAt = t;
      });
    });
    return out;
  }
  const none = () => () => 0, gyro = speed => () => speed, picture = (_speed, look) => { let v = null; return () => (v ??= look()); };
  // The swings that did count as a wave in these two rooms when nothing warned of the movement
  const HARD = SWINGS.filter(([n]) => /^(galaxy-s23|bh-topspin|lob|bh-drive|fh-topspin)\.json|^right-android(\.json (16|32|48)|-soft\.json (0|48)|-chop.* (0|48|80))$/.test(n));
  it.each([['a wall with a few things', plain], ['a half dark room', half]])('%s: nothing is pressed or waved, with a gyro or with only the picture to warn of movement', (_name, world) => {
    expect(HARD.length).toBeGreaterThan(8);
    expect(fired(world, HARD, none).length).toBeGreaterThan(0);        // so that the next two say something
    expect(fired(world, HARD, gyro)).toEqual([]);
    expect(fired(world, HARD, picture)).toEqual([]);
  });
  it('a room full of things: nothing in any recording', () => { expect(fired(base, SWINGS, none)).toEqual([]); });
});

// The camera object itself, with a pretend browser: what the page would do with a real camera, step by step.
describe('camera: from the browser to the game', () => {
  afterEach(() => vi.unstubAllGlobals());
  /** next(picture, ms) gives the page one picture. count: how an old browser counts pictures (false: it cannot). */
  async function open(options, { side = 'back', timed = true, old = false, count = true } = {}) {
    let now = 5000, waiting = null, rgba = null, frames = 0;
    const tracks = [], video = { videoWidth: 480, videoHeight: 640, currentTime: 0, play: async () => {} };
    if (!old) Object.assign(video, { requestVideoFrameCallback: fn => { waiting = fn; return 1; }, cancelVideoFrameCallback: () => { waiting = null; } });
    else if (count) video.getVideoPlaybackQuality = () => ({ totalVideoFrames: frames });
    vi.stubGlobal('performance', { now: () => now });
    vi.stubGlobal('window', {});
    vi.stubGlobal('requestAnimationFrame', fn => { waiting = fn; return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => { waiting = null; });
    vi.stubGlobal('document', { createElement: tag => (tag === 'video' ? video : { width: 0, height: 0, getContext: () => ({ drawImage() {}, getImageData: () => ({ data: rgba }) }) }) });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => { const track = { on: true, stop() { this.on = false; } }; tracks.push(track); return { getTracks: () => [track] }; } } });
    const cam = kit.make(options);
    await cam.start(side);
    const tick = ms => { now = ms; const fn = waiting; waiting = null; fn?.(ms, timed ? { captureTime: ms - 30 } : {}); };
    return {
      cam, tracks, tick,
      next(p, ms) {
        const W = p.w * 2, out = new Uint8ClampedArray(W * p.h * 2 * 4);
        for (let y = 0; y < p.h * 2; y++) for (let x = 0; x < W; x++) { const i = (y >> 1) * p.w + (x >> 1); out.set([p.r[i], p.g[i], p.b[i], 255], (y * W + x) * 4); }
        rgba = out; frames += 1; video.currentTime = ms / 1000; tick(ms);
      },
      wait(ms) { video.currentTime = ms / 1000; tick(ms); },
      turn(ms, alpha, beta) { now = ms; cam.motion({ timeStamp: ms, rotationRate: { alpha, beta, gamma: 0 } }); },
    };
  }
  const world = room(7), red = (light, noise) => { const p = shoot(() => 100, { noise }); return { ...p, r: p.r.map(v => v / 100 * light), g: p.g.map(v => v / 100 * light * 0.13), b: p.b.map(v => v / 100 * light * 0.16) }; };
  /** A hand from left to right in the picture. */
  async function wave(side, gyro, x0 = -11, x1 = 71) {
    const got = [], o = await open({ use: ['wave'], onWave: way => got.push(way) }, { side }), noise = random(8), skin = room(21);
    for (let t = 0; t < 1900; t += 33) {
      const x = x0 + (x1 - x0) * Math.max(0, Math.min(1, (t - 400) / 450));
      if (gyro) o.turn(6000 + t - 1, gyro, 0);
      o.next(shoot(world, { noise, over: (i, j) => (Math.abs(i - x) < 9 && j > 15 ? 120 + skin((i - x) * 2, j * 2) * 0.4 : undefined) }), 6000 + t);
    }
    return got;
  }
  it('says the way of a hand as the player sees it, at the front and at the back, also without a gyro', async () => {
    expect(await wave('front', 1)).toEqual(['left']); expect(await wave('back', 1)).toEqual(['right']);
    expect(await wave('front', 0)).toEqual(['left']); expect(await wave('front', 0, 71, -11)).toEqual(['right']);
  });
  it('sees no wave and no press while the gyro says that the phone turns', async () => {
    expect(await wave('front', 120)).toEqual([]);
    const got = [], o = await open({ use: ['cover'], onCover: d => got.push(d) }), noise = random(1);
    const to = (from, till, p, speed) => { for (let t = from; t < till; t += 40) { o.turn(t - 1, speed, 0); o.next(p(), t); } };
    to(6000, 7000, () => shoot(world, { noise }), 2); to(7000, 7300, () => shoot(() => 8, { noise }), 150);
    expect(got).toEqual([]);
    to(7300, 7600, () => shoot(() => 8, { noise }), 2);
    expect(got).toEqual([true]);
  });
  it('a phone without a gyro that is swung in a plain room does not wave', async () => {
    const got = [], o = await open({ use: ['wave'], onWave: way => got.push(way) }), wall = (x, y) => (((x % 160) + 160) % 160 < 50 && y > -40 ? 60 : 180 + y * 0.2), noise = random(5);
    for (let t = 0; t < 2500; t += 40) o.next(shoot(wall, { x: 90 * Math.sin(Math.max(0, Math.min(1, (t - 500) / 1000)) * Math.PI), noise }), 6000 + t);
    expect(got).toEqual([]);
  });
  it('a red thing close by is found and is no finger, but a finger is one after that', async () => {
    const got = [], o = await open({ use: ['cover', 'colour'], onCover: d => got.push(d ? 'down' : 'up'), onColour: name => got.push(name) }), noise = random(2);
    let t = 6000;
    const show = (n, p) => { for (let i = 0; i < n; i++, t += 40) o.next(p(), t); };
    show(25, () => shoot(world, { noise }));
    o.cam.want('red');
    show(4, () => red(190, noise));
    expect(got).toEqual([]);                                      // not before 200 ms
    show(20, () => red(190, noise));
    expect(got).toEqual(['red']);
    show(10, () => shoot(world, { noise })); show(5, () => shoot(() => 10, { noise })); show(5, () => shoot(world, { noise }));
    expect(got).toEqual(['red', 'down', 'up']);
  });
  it('measures from the held picture, and fits the gyro the right way round', async () => {
    const o = await open({ use: ['move'] }), noise = random(3), pos = t => [Math.sin(t / 500) * 12, Math.cos(t / 300) * 6];
    for (let t = 0; t < 5000; t += 10) {
      const a = pos(t), b = pos(t + 1);                           // half a degree a percent: around y sideways, around x up and down
      o.turn(6000 + t, (b[1] - a[1]) * 500, (b[0] - a[0]) * 500);
      if (t % 40 === 0) o.next(shoot(world, { x: a[0], y: a[1], noise }), 6000 + t + 30);
      if (t === 0) expect(o.cam.hold()).toBe(true);
    }
    const g = o.cam.gyro(), end = pos(4960), c = o.cam.now();
    expect(g.agree).toBeGreaterThan(0.95); expect(g.scale).toBeCloseTo(0.5, 1); expect(Math.abs(g.lag)).toBeLessThanOrEqual(12);
    expect(c.away.x).toBeCloseTo(end[0], 0); expect(c.away.y).toBeCloseTo(end[1] - 6, 0);
  });
  it('knows the age of a picture only when the browser says when it was taken', async () => {
    const a = await open({ use: ['move'] }); a.next(shoot(world), 6000);
    expect(a.cam.now()).toMatchObject({ ms: 5970, late: 30 });
    const b = await open({ use: ['move'] }, { timed: false }); b.next(shoot(world), 6000);
    expect(b.cam.now()).toMatchObject({ ms: 6000, late: null });
  });
  it.each([true, false])('an old browser: every picture once (it counts them: %s)', async count => {
    const seen = [], o = await open({ use: ['move'], onPicture: c => seen.push(c.ms) }, { old: true, count }), noise = random(4);
    for (let i = 0; i < 24; i++) { const t = 6000 + i * 48; o.next(shoot(world, { x: i, noise }), t); o.wait(t + 16); o.wait(t + 32); }
    expect(seen.length).toBe(24);
  });
  it('closes the camera at stop, at a new start, and when it opens after stop', async () => {
    const o = await open({ use: ['move'] });
    await o.cam.start('front');
    expect(o.tracks.map(t => t.on)).toEqual([false, true]);
    const late = o.cam.start('back');
    o.cam.stop();
    await expect(late).rejects.toThrow('stopped');
    expect(o.tracks.map(t => t.on)).toEqual([false, false, false]);
    expect(o.cam.video()).toBe(null);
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
    const { CODE } = load('./client/lib/test-09-camera.js').parts, code = new Uint8ClampedArray(W * H * 4).fill(240), k = 9;
    CODE.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') for (let j = 0; j < k; j++) code.fill(15, ((y * k + j + 100) * W + 80 + x * k) * 4, ((y * k + j + 100) * W + 80 + x * k + k) * 4); }));
    expect(kit.rings(code, W, H)).toEqual([]);
  });
});

describe('camera: the Lab test', () => {
  const { sum, verdict, parts } = load('./client/lib/test-09-camera.js');
  const good = { rate: 24, front: 30, work: 9, aimwork: 14, late: 70, move: 0.97, turned: true, cover: 4, covers: 4, covertry: 4, falses: 0, wave: 4, waves: 4, wavetry: 4, wrong: 0, taps: 3, of: 3, rings: 3, seen: 95, off: 1.2, red: true };
  const say = more => verdict({ ...good, ...more });
  it('says good only when everything was done and worked', () => {
    expect(verdict(good)).toBe('good');
    expect(say({ red: undefined, cover: 2, covers: 2, covertry: 2, wave: 2, waves: 2, wavetry: 2, taps: 1, of: 1, rings: 1 })).toBe('good');     // the quick test
    for (const less of [{ aimwork: 200 }, { aimwork: undefined }, { wrong: 1 }, { front: 4 }, { rings: 2 }, { off: 6 }, { off: undefined, rings: 0 }, { taps: 0, rings: 0, off: undefined }, { red: false }, { falses: 1 },
      { wave: 2 }, { wavetry: 2, wave: 2 }, { covertry: 2, cover: 2 }, { late: 180 }, { late: undefined }, { move: undefined }, { rate: 17 }, { work: 28 }]) expect(say(less), JSON.stringify(less)).toBe('usable');
  });
  it('says no when the phone failed, and nothing when the person did not take part', () => {
    for (const bad of [{ work: 60 }, { rate: 10 }, { rate: 0 }, { move: 0.3, cover: 1 }, { move: 0.3, falses: 5 }, { move: undefined, turned: undefined, cover: 0 }]) expect(say(bad), JSON.stringify(bad)).toBe('no');
    expect(verdict({ error: 'the camera was not allowed' })).toBe('no');
    const idle = { ...good, move: undefined, turned: false, cover: 0, covertry: 0, wave: 0, wavetry: 0, taps: 0, rings: 0, off: undefined, seen: 0, red: false };
    expect(verdict(idle)).toBe(null);
    expect(verdict({ ...idle, cover: 0, covertry: 4 })).toBe(null);
    expect(sum(idle)).toBe('too little was done to judge, try again · 24 pictures a second, 9 ms work each, 70 ms late · the phone was not turned · no finger seen on this lens · no hand seen · no red seen · nobody aimed at the TV, 14 ms work each');
    expect(sum({ ...idle, seen: 90 })).toContain('TV seen, but nobody tapped');
  });
  it('shows the heavy part and what was not answered', () => {
    expect(sum(good)).toBe('24 pictures a second, 9 ms work each, 70 ms late · follows the gyro 97% · lens covered 4 of 4 · waves 4 of 4 · red found · TV found at 3 of 3 taps, off by 1.2%, 14 ms work each');
    expect(sum({ ...good, covertry: 3, cover: 3 })).toContain('lens covered 3 of 3 (1 without a finger)');
  });

  /** A test of 4 covers and 4 waves: which of them were answered, and what the phone made of it. */
  function played({ fingers = [0, 1, 2, 3], hands = [0, 1, 2, 3], covered, waved, shots = [], gyro = { agree: 0.96, lag: 55 }, timed = false, rings = true } = {}) {
    const covers = [0, 1, 2, 3].map(i => 10000 + i * 1850), waves = covers.map(t => t + 20000), frames = [];
    const add = (step, from, to, more) => { for (let t = from; t < to; t += 40) frames.push({ step, t, work: 8, ready: 9, timed, light: 100, detail: 9, stir: 0, ...more?.(t) }); };
    const during = (asked, list, t) => list.some(i => t > asked[i] + 400 && t < asked[i] + 800);
    add('look', 1000, 7000); add('cover', 8700, 17400, t => (during(covers, fingers, t) ? { light: 12, detail: 0.5 } : {}));
    add('aim', 18000, 27000, () => ({ work: 21, rings })); add('wave', 28700, 37400, t => (during(waves, hands, t) ? { stir: 0.3 } : {}));
    return parts.measure({
      frames, covers, waves, gyro, angle: 200, shots, of: 3, red: null,
      covered: covered || fingers.map(i => ({ ms: covers[i] + 450, step: 'cover' })), waved: waved || hands.map(i => ({ ms: waves[i] + 700, way: i % 2 ? 'left' : 'right' })),
    }).result;
  }
  it('counts only what was answered', () => {
    expect(played()).toMatchObject({ cover: 4, covertry: 4, falses: 0, wave: 4, wavetry: 4, wrong: 0, rate: 25, work: 8, aimwork: 21, late: 64 });
    expect(played({ fingers: [0, 2], hands: [1] })).toMatchObject({ cover: 2, covertry: 2, covers: 4, wave: 1, wavetry: 1, waves: 4 });
    expect(played({ covered: [], waved: [] })).toMatchObject({ cover: 0, covertry: 4, wave: 0, wavetry: 4 });       // done, but not felt: that is the phone
  });
  it('a press by the red thing is no fault, a press while looking around is', () => {
    expect(played({ fingers: [], covered: [{ ms: 17500, step: 'red' }] }).falses).toBe(0);
    expect(played({ fingers: [], covered: [{ ms: 3000, step: 'look' }] }).falses).toBe(1);
  });
  it('a hand that comes back is no wrong wave, but one the wrong way is', () => {
    expect(played({ hands: [0], waved: [{ ms: 30700, way: 'right' }, { ms: 31400, way: 'left' }] })).toMatchObject({ wave: 1, wrong: 0 });
    expect(played({ hands: [0], waved: [{ ms: 30700, way: 'left' }] })).toMatchObject({ wave: 0, wavetry: 1, wrong: 1 });
  });
  it('the TV was seen, though nobody tapped; a tap without rings is a miss', () => {
    expect(played()).toMatchObject({ taps: 0, rings: 0, seen: 100 });
    expect(played({ rings: false, shots: [{ mark: null, code: null }, { mark: 2, code: null }] })).toMatchObject({ taps: 2, rings: 1, seen: 0, off: 2 });
  });
  it('tells how late a picture is only when it can be known', () => {
    expect(played({ gyro: null }).late).toBe(undefined);
    expect(played({ gyro: { agree: 0.96, lag: -28 } }).late).toBe(9);
    expect(played({ gyro: null, timed: true }).late).toBe(9);
  });
  it('fits in what the server keeps of a result', () => {
    expect(Object.keys({ ...played({ shots: [{ mark: 2, code: null }] }), red: true, saved: true, phone: '' }).length).toBeLessThanOrEqual(24);
  });
  it('pairs what was asked with what was seen', () => {
    expect(parts.pair([1000, 3000, 5000], [1300, 2100, 5400], 900)).toEqual({ hits: 2, falses: 1, waits: [300, 400] });
  });
});
