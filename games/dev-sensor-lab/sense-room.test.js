// Place in the room. No recording from a real phone with AR exists yet, so every place in here is made up, or worked
// out from the real motion recordings: how the phone was turned is measured, where it went is the sum of its
// acceleration. That shows what a swing does to the detectors, never how exact or how late a real phone's AR is.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const load = (f, { SH, ...more } = {}) => {
  const m = { exports: {} };
  new Function('module', 'SH', ...Object.keys(more), readFileSync(new URL(f, import.meta.url), 'utf8'))(m, SH, ...Object.values(more));
  return m.exports;
};
const KIT = '../../public/js/sense/room.js';
const room = load(KIT), lab = load('./client/lib/test-10-room.js'), C = load('./client/lib/controls.js');
const { turned, look, follow, moves } = room.parts, { mark, lost, frozen, jumps, behind, score, measure } = lab.parts;
const read = f => JSON.parse(readFileSync(new URL(`../../tests/frontend/fixtures/${f}.json`, import.meta.url), 'utf8'));

const R = Math.PI / 180;
const times = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const about = (axis, deg) => { const s = Math.sin(deg * R / 2); return [axis === 'x' ? s : 0, axis === 'y' ? s : 0, axis === 'z' ? s : 0, Math.cos(deg * R / 2)]; };
/** A phone's alpha, beta, gamma (z up) as a quaternion in AR's axes (y up). */
const pose = o => times(about('x', -90), times(times(about('z', o[0]), about('x', o[1])), about('y', o[2])));
const LEVEL = [0, 0, 0, 1];

/** A real recording as places, 30 a second: acceleration without gravity summed twice. It fades (0.6 s), or it would run off. */
function pathOf(events) {
  let q = null, v = [0, 0, 0], p = [0, 0, 0], before = null, next = -Infinity;
  const out = [];
  for (const e of events) {
    if (e.o) { q = pose(e.o); continue; }
    if (!q || e.a[0] == null) continue;
    const dt = before === null ? 0 : Math.min(0.05, Math.max(0, e.t - before) / 1000), a = turned(q, e.a);
    v = v.map((x, i) => x * Math.exp(-dt / 0.6) + a[i] * dt); p = p.map((x, i) => x + v[i] * dt); before = e.t;
    if (e.t >= next) { out.push({ t: e.t, p, q }); next = e.t + 32; }
  }
  return out;
}
const ofRows = rows => rows.map(r => (r[0] === 'o' ? { t: r[1], o: r.slice(2, 5) } : { t: r[1], a: r.slice(2, 5) }));
/** What the kit calls out for these places. */
function calls(raws, stand = null) {
  const out = [], way = follow(), m = moves({ onCrouch: down => out.push(down ? 'down' : 'up'), onSwing: s => out.push(s) });
  raws.forEach((raw, i) => { const p = way.feed(raw); if (i === 0 && stand !== null) m.stand(stand); m.feed(p); });
  return out;
}
/** A made-up way: at(seconds) gives [x, y, z], 30 places a second. */
const walk = (seconds, at, q = LEVEL) => Array.from({ length: Math.round(seconds * 30) }, (_, i) => ({ t: i * 1000 / 30, p: at(i / 30), q }));

describe('directions and places', () => {
  it('knows where the camera looks, also when it looks at the floor', () => {
    expect(look(LEVEL).yaw).toBeCloseTo(0); expect(look(LEVEL).pitch).toBeCloseTo(0);
    expect(look(about('y', 40)).yaw).toBeCloseTo(40);
    const floor = look(times(about('y', 40), about('x', -88)));
    expect(floor.yaw).toBeCloseTo(40); expect(floor.pitch).toBeCloseTo(-88);
    expect(look(times(about('y', 40), about('x', 88))).yaw).toBeCloseTo(40);
  });
  it('goes on straight ahead when a tilted or sideways phone looks more and more at the floor or the ceiling', () => {
    for (const roll of [0, 20, -45, 90]) for (const way of [-1, 1]) {
      const f = follow();
      for (let pitch = 0; pitch <= 85; pitch += 5) {
        const p = f.feed({ t: pitch, p: [0, 0, 0], q: times(times(about('y', 40), about('x', way * pitch)), about('z', roll)) });
        expect(Math.abs(p.yaw), `roll ${roll}, pitch ${way * pitch}`).toBeLessThan(0.01);
      }
    }
  });
  it('is in the middle at once after centre(), and says how fast in the same directions', () => {
    const way = follow();
    walk(1, s => [s, 0, 0]).forEach(p => way.feed(p));                          // along x, looking along -z: to the right
    expect(way.now().vel.right).toBeCloseTo(1); expect(way.now().vel.ahead).toBeCloseTo(0);
    expect(way.now().right).toBeGreaterThan(0.9);
    way.centre();
    expect(way.now()).toMatchObject({ right: 0, up: 0, ahead: 0, yaw: 0 });
    const on = follow();
    walk(1, s => [0, 0, -s]).forEach(p => on.feed(p));
    expect(on.now().vel.ahead).toBeCloseTo(1); expect(on.now().speed).toBeCloseTo(1);
  });
  it('measures from the middle, along the way the person looked there', () => {
    const way = follow();
    way.feed({ t: 0, p: [5, 1, 5], q: about('y', 90) });        // looks along -x
    expect(way.centre()).toBe(true);
    const p = way.feed({ t: 33, p: [3, 0.6, 4], q: about('y', 100) });
    expect(p.ahead).toBeCloseTo(2); expect(p.right).toBeCloseTo(1); expect(p.up).toBeCloseTo(-0.4); expect(p.yaw).toBeCloseTo(10);
  });
  it('keeps the last place when it is lost, and never calls a found place a movement', () => {
    const way = follow(), a = { t: 0, p: [0, 0, 0], q: LEVEL };
    expect(follow().feed({ t: 0, p: null }).tracked).toBe(false);
    way.feed(a); way.feed({ ...a, t: 16 });
    expect(way.now().fresh).toBe(false);
    way.feed({ t: 33, p: [1, 0, 0], q: LEVEL });
    expect(way.feed({ t: 50, p: null })).toMatchObject({ tracked: false, right: 1, speed: 0 });
    expect(way.feed({ t: 100, p: [3, 0, 0], q: LEVEL }).speed).toBe(0);
  });
});

describe('swings and crouching', () => {
  const strokes = ['right-android', 'right-android-soft', 'right-android-third-2026-12-30'].flatMap(f => read('ping-pong-strokes/' + f).takes);
  const real = strokes.filter(t => t.kind !== 'none'), idle = strokes.filter(t => t.kind === 'none');
  it('hears the real strokes, and nothing when the real phone was only held', () => {
    const heard = real.map(t => calls(pathOf(ofRows(t.rows))).filter(c => c.speed).length);
    expect(heard.length).toBe(162);
    expect(heard.filter(n => n === 0).length).toBeLessThanOrEqual(1);
    expect(heard.filter(n => n > 1).length).toBeLessThanOrEqual(15);          // the arm going back is heard as well
    expect(idle.length).toBeGreaterThan(10);
    for (const t of idle) expect(calls(pathOf(ofRows(t.rows)))).toEqual([]);
  });
  it('hears the other real strokes; of the real slow movements and held poses one counts as a swing (a known limit)', () => {
    const takes = read('ping-pong-strokes/right-android-chop-hold-sit-2026-12-30').takes, calm = t => /^(none|hold|slow)/.test(t.kind);
    const heard = t => calls(pathOf(ofRows(t.rows))).filter(c => c.speed).length;
    expect(takes.filter(t => !calm(t))).toHaveLength(92); expect(takes.filter(t => !calm(t) && !heard(t))).toEqual([]);
    expect(takes.filter(calm)).toHaveLength(17);
    expect(takes.filter(t => calm(t) && heard(t)).map(t => t.kind)).toEqual(['slow-glass']);
  });
  it('hears the real tennis swings, and nothing in the one that was held still', () => {
    for (const f of ['bh-drive', 'bh-slice', 'fh-drive', 'fh-hard', 'fh-soft', 'fh-topspin', 'lob', 'smash', 'still']) {
      const path = pathOf(read('tennis-swings/' + f).events.map(e => (e[1] === 'o' ? { t: e[0], o: e.slice(2) } : { t: e[0], a: e.slice(2, 5) })));
      expect(calls(path).some(c => c.speed), f).toBe(f !== 'still');
    }
  });
  it('tells walking and one jump of the map from a swing (made up)', () => {
    expect(calls(walk(3, s => [0, 0.03 * Math.sin(12 * s), -1.6 * s]))).toEqual([]);
    expect(calls(walk(2, s => [s > 1 ? 0.6 : 0, 0, 0]))).toEqual([]);
  });
  it('is not fooled when even pictures come at uneven times (made up)', () => {
    for (const late of [16.7, 25]) for (const speed of [1.2, 1.6]) {
      const path = walk(3, s => [0, 0, -speed * s]).map((p, i) => ({ ...p, t: p.t + (i % 2) * late }));
      expect(calls(path), `${late} ms late, ${speed} m/s`).toEqual([]);
    }
  });
  it('says where a swing went, and calls there and back one swing (made up)', () => {
    const swing = to => walk(1.5, s => to.map(v => v * Math.sin(Math.PI * Math.max(0, Math.min(1, (s - 0.5) / 0.4))) ** 2));
    const right = calls(swing([0.8, 0, 0])), ahead = calls(swing([0, 0, -0.8]));
    expect(right).toHaveLength(1); expect(right[0].right).toBeCloseTo(1); expect(right[0].speed).toBeGreaterThan(4);
    expect(ahead).toHaveLength(1); expect(ahead[0].ahead).toBeCloseTo(1);
  });
  it('does not call a very short dip crouching (made up)', () => {
    expect(calls(walk(2, s => [0, s > 1 && s < 1.15 ? -0.5 : 0, 0]), 0)).toEqual([]);
  });
  it('calls crouching once, down and up, and not a dip of the knees (made up)', () => {
    const dip = deep => walk(3, s => [0, -deep * Math.sin(Math.PI * Math.min(1, s / 2)) ** 2, 0]);
    expect(calls(dip(0.55), 0)).toEqual(['down', 'up']);
    expect(calls(dip(0.25), 0)).toEqual([]);
  });
});

describe('the camera session (a pretend browser)', () => {
  function browser(request) {
    const spaces = [], frames = [];
    const session = Object.assign(new EventTarget(), {
      renderState: {}, updateRenderState(s) { this.renderState = s; }, requestAnimationFrame: fn => frames.push(fn),
      requestReferenceSpace: async () => { const s = new EventTarget(); spaces.push(s); return s; },
      end: vi.fn(async () => { session.dispatchEvent(new Event('end')); }),
    });
    const gl = { bindFramebuffer() {}, clearColor() {}, clear() {}, getExtension: () => ({ loseContext: gl.lose }), lose: vi.fn() };
    const xr = { isSessionSupported: async () => true, requestSession: vi.fn(request || (async () => session)) };
    const kit = load(KIT, { navigator: { xr }, document: { createElement: () => ({ getContext: () => gl }) }, XRWebGLLayer: class { framebuffer = {}; } });
    const frame = (t, p, emulatedPosition = false) => frames.shift()(t, { session, getViewerPose: () => p && { emulatedPosition, transform: { position: { x: p[0], y: p[1], z: p[2] }, orientation: { x: 0, y: 0, z: 0, w: 1 } } } });
    return { kit, session, gl, xr, frame, frames, spaces };
  }
  it('gives places, shows our box, and cleans up when the person goes back', async () => {
    const b = browser(), root = { hidden: true }, onEnd = vi.fn(), onReset = vi.fn(), r = b.kit({ root, onEnd, onReset });
    expect(await b.kit.has()).toBe(true);
    expect(await r.start()).toBe(true);
    expect(b.xr.requestSession).toHaveBeenCalledWith('immersive-ar', { requiredFeatures: ['dom-overlay'], domOverlay: { root } });
    expect(root.hidden).toBe(false);
    b.frame(0, [0, 0, 0]); b.frame(33, [0, 0, -1]);
    expect(r.now()).toMatchObject({ tracked: true, ahead: 1 });
    b.frame(66, [0, 0, -2], true);                                // turned, but only a guess of where it is
    expect(r.now()).toMatchObject({ tracked: false, ahead: 1 });
    b.spaces[0].dispatchEvent(new Event('reset'));
    expect(onReset).toHaveBeenCalledOnce();
    b.session.dispatchEvent(new Event('end'));
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(true);
    expect(root.hidden).toBe(true); expect(b.gl.lose).toHaveBeenCalled();
    b.frame(99, [0, 0, 0]);
    expect(b.frames).toEqual([]);
  });
  it('measures crouching from stand(), also when centre() is called after it', async () => {
    const b = browser(), onCrouch = vi.fn(), r = b.kit({ onCrouch });
    let t = 0;
    const hold = (up, ms = 600) => { for (const end = t + ms; t < end; t += 33) b.frame(t, [0, up, 0]); };
    await r.start();
    hold(0); r.centre(); hold(0.5);
    r.stand(); hold(0.2);
    expect(onCrouch).not.toHaveBeenCalled();                      // 30 cm under standing height
    hold(0.5); r.centre(); r.centre(); hold(0.5);
    expect(onCrouch).not.toHaveBeenCalled();
    hold(0.1);
    expect(onCrouch).toHaveBeenCalledExactlyOnceWith(true);
    hold(0.5);
    expect(onCrouch).toHaveBeenLastCalledWith(false);
  });
  it('says why when AR opens but knows no place, or is closed before it runs, and leaves onEnd out of it', async () => {
    const b = browser(), onEnd = vi.fn(), r = b.kit({ onEnd });
    b.session.requestReferenceSpace = async () => { throw new DOMException('', 'NotSupportedError'); };
    expect(await r.start()).toBe(false);
    expect(r.problem).toBe('AR is not allowed or not installed'); expect(b.session.end).toHaveBeenCalled();
    const c = browser(), s = c.kit({ onEnd });
    c.session.requestReferenceSpace = () => { setTimeout(() => c.session.end()); return new Promise(() => {}); };
    expect(await s.start()).toBe(false);
    expect(s.problem).toBe('it was closed'); expect(onEnd).not.toHaveBeenCalled();
  });
  it('says why it did not start, and ends when it was stopped while the phone was still asking', async () => {
    const no = browser(async () => { throw new DOMException('', 'NotSupportedError'); }), root = { hidden: true }, r = no.kit({ root });
    expect(await r.start()).toBe(false);
    expect(r).toMatchObject({ problem: 'AR is not allowed or not installed', reason: 'NotSupportedError' }); expect(root.hidden).toBe(true);
    let answer;
    const slow = browser(() => new Promise(ok => { answer = ok; })), onEnd = vi.fn(), s = slow.kit({ onEnd }), started = s.start();
    s.stop(); answer(slow.session);
    expect(await started).toBe(false);
    expect(slow.session.end).toHaveBeenCalled(); expect(onEnd).not.toHaveBeenCalled();
    const none = load(KIT, { navigator: {} });
    expect(await none.has()).toBe(false); expect(await none().start()).toBe(false);
  });
});

describe('what the test measures', () => {
  /** Real turning, seen `late` ms later by a pretend AR with `rate` places a second. */
  function late(name, ms, rate, then = behind) {
    const all = read('phone-checks/' + name).rows, rows = [];
    let q = LEVEL, before = null;
    const truth = [];
    for (const r of all) if (r[0] === 'm') {
      const w = r.slice(-3), dt = before ? (r[1] - before[1]) / 1000 : 0, v = before ? w.map((x, i) => (x + before.at(i - 3)) / 2) : w, size = Math.hypot(...v), a = size * dt * R / 2;
      if (size) q = times(q, [...v.map(x => x / size * Math.sin(a)), Math.cos(a)]);
      before = r; truth.push([r[1], q]);
      rows.push(['m', r[1], ...r.slice(2, 5), ...w]);
    }
    let i = 1;
    for (let t = truth[0][0] + ms; t < truth.at(-1)[0]; t += 1000 / rate) {
      while (truth[i][0] < t - ms) i++;
      const [a, b] = [truth[i - 1], truth[i]], k = (t - ms - a[0]) / (b[0] - a[0]), near = a[1].map((x, j) => x + (b[1][j] - x) * k), n = Math.hypot(...near);
      rows.push(['x', t, 0, 0, 0, ...near.map(x => Math.round(x / n * 1e5) / 100)]);
    }
    return then(rows.sort((a, b) => a[1] - b[1]));
  }
  it('finds a known delay within 10 ms on real turning, whatever the rate', () => {
    for (const name of ['galaxy-s23', 'cheaper-samsung']) for (const [ms, rate] of [[0, 60], [80, 30], [150, 30], [60, 60], [400, 30], [700, 30]]) {
      const got = late(name, ms, rate);
      expect(Math.abs(got.ms - ms), `${name} ${ms} ${rate}: ${got.ms}`).toBeLessThanOrEqual(10);
      expect(got.fit).toBeGreaterThan(0.9);
    }
  });
  it('is not put off by two sudden turns of the map, but sees when the turning is not that of the phone', () => {
    const rows = late('galaxy-s23', 80, 30, r => r), places = rows.filter(r => r[0] === 'x'), spin = [0, Math.sin(R * 20) * 1000, 0, Math.cos(R * 20) * 1000];
    for (const k of [200, 300]) places[k].splice(5, 4, ...times(places[k].slice(5), spin).map(v => v / 1000));
    expect(behind(rows).fit).toBeGreaterThan(0.8); expect(Math.abs(behind(rows).ms - 80)).toBeLessThanOrEqual(15);
    const other = late('cheaper-samsung', 80, 30, r => r).filter(r => r[0] === 'x');
    expect(behind([...rows.filter(r => r[0] === 'm'), ...other].sort((a, b) => a[1] - b[1])).fit).toBeLessThan(0.7);
  });
  it('gives no delay when nothing turned', () => {
    const rows = [];
    for (let t = 0; t < 5000; t += 16) rows.push(['m', t, 0, 0, 0, 0.1, 0, 0], ['x', t, 0, 0, 0, 0, 0, 0, 1000]);
    expect(behind(rows)).toBe(null);
  });

  const line = (from, to, at) => { const out = []; for (let t = from; t < to; t += 33) out.push(['x', t, ...at(t), 0, 0, 0, 1000]); return out; };
  it('measures drift, the hand and the slip from taps on the table (made up)', () => {
    const go = t => 200 * Math.sin(Math.PI * (t - 4000) / 6000);                 // cm: two metres out and back
    const rows = [...line(0, 2000, () => [0, 0, 0]), ...line(2000, 4000, () => [1, 0, 0]), ...line(4000, 10000, t => [0, 0, -go(t)]), ...line(10000, 12000, () => [3, 0, 4]), ['l', 12000, 1], ['l', 13000, 0], ...line(13000, 14000, () => [3, 0, 10])];
    expect(measure(rows, { first: 1900, again: 3900, back: 11900, covered: 13900 }, 14000)).toMatchObject({ drift: 5, unsure: 1, slip: 6, tremble: 0, far: 2, lost: 0, losses: 0, nowhere: false, refound: true });
    expect(measure(rows.filter(r => r[1] < 13000), { first: 1900, back: 11900, covered: 13900 }, 14000)).toMatchObject({ drift: 5, refound: false });
    expect(measure(rows, { first: 1900 }, 14000)).toMatchObject({ losses: 1, lost: 7.1 });
    expect(measure([], {}, 1000)).toMatchObject({ rate: 0, far: 0 });
    const swung = [...line(0, 3000, () => [0, 0, 0]), ...line(3000, 3500, t => [150 * Math.sin(Math.PI * (t - 3000) / 500), 0, 0]), ...line(3500, 8000, () => [0, 0, 0])];
    expect(measure(swung, { first: 1900, back: 7900 }, 8000).far).toBeLessThan(0.5);              // a swing at the table is no walk
    expect(mark(rows, 12900)).toBe(null);
    expect(measure(rows, { first: 1900, back: 12900 }, 14000)).toMatchObject({ nowhere: true });
  });
  it('sees when AR freezes: a lower rate, and the time without places (made up)', () => {
    const all = line(0, 30000, () => [0, 0, 0]);
    expect(measure(all, {}, 30000)).toMatchObject({ rate: 30.3, frozen: 0 });
    for (const hole of [300, 1000, 2000]) {
      const got = measure(all.filter(r => r[1] % (1000 + hole) < 1000), {}, 30000), part = 1000 / (1000 + hole);
      expect(Math.abs(got.rate - 30.3 * part), `rate with ${hole} ms`).toBeLessThan(2);
      expect(Math.abs(got.frozen - 100 * (1 - part)), `frozen with ${hole} ms`).toBeLessThan(5);
      expect(got.lost).toBe(0);
    }
    const said = all.filter(r => r[1] < 10000 || r[1] > 12000).concat([['l', 10000, 1], ['l', 12000, 0]]).sort((a, b) => a[1] - b[1]);
    expect(frozen(said, 0, 30000)).toBe(0);                                       // lost is not frozen
    expect(frozen(all.filter(r => r[1] < 20000), 0, 30000)).toBeCloseTo(1 / 3);   // and never came back
  });
  it('counts lost time, map jumps and answers (made up)', () => {
    expect(lost([['l', 0, 1], ['l', 500, 0], ['l', 800, 1]], 0, 1000)).toEqual({ times: 2, share: 0.7 });
    expect(jumps(line(0, 2000, t => [t / 10 + (t > 1000 ? 12 : 0), 0, 0]))).toHaveLength(1);
    expect(jumps(line(0, 2000, t => [30 * Math.sin(t / 60), 0, 0]))).toEqual([]);
    expect(jumps(line(0, 2000, t => [t / 8, 0, 0]).map((r, i) => [r[0], r[1] + (i % 2) * 25, ...r.slice(2)]))).toEqual([]);   // only the clock is uneven
    const asked = [{ kind: 'crouch', from: 0, to: 10 }, { kind: 'swing', from: 20, to: 30 }];
    expect(score(asked, [{ kind: 'crouch', t: 5 }, { kind: 'crouch', t: 6 }, { kind: 'crouch', t: 25 }])).toEqual({ asked: 2, right: 1, extra: 2 });
  });
  const fine = { drift: 4, far: 2, rate: 30, behind: 80, fit: 0.95, lost: 0, losses: 0, frozen: 0, jumps: 0, jump: 0, slip: 3, refound: true, find: 2, asked: 5, right: 5, extra: 0 };
  it('judges by every number that would spoil a game', () => {
    expect(lab.verdict(fine)).toBe('good');
    for (const [more, but] of [
      [{ drift: 20 }, 'usable'], [{ drift: 45 }, 'no'], [{ far: 0.8 }, null], [{ far: 0.8, frozen: 40 }, 'no'], [{ far: 0.8, rate: 8 }, 'no'], [{ drift: 45, unsure: 1 }, 'no'], [{ drift: 45, unsure: 30 }, null], [{ rate: 20 }, 'usable'], [{ rate: 10 }, 'no'],
      [{ behind: 200 }, 'usable'], [{ behind: 400 }, 'no'], [{ behind: undefined, fit: undefined }, 'usable'], [{ behind: undefined, fit: 0.3 }, 'no'],
      [{ lost: 8 }, 'usable'], [{ lost: 20 }, 'no'], [{ frozen: 8 }, 'usable'], [{ frozen: 20 }, 'no'], [{ lost: 8, frozen: 8 }, 'no'],
      [{ jumps: 3, jump: 8 }, 'good'], [{ jumps: 1, jump: 20 }, 'usable'], [{ jumps: 1, jump: 60 }, 'no'], [{ jumps: 4, losses: 4, jump: 5 }, 'usable'], [{ jumps: 20, jump: 5 }, 'no'],
      [{ slip: 150 }, 'usable'], [{ refound: false }, 'usable'], [{ slip: undefined, refound: undefined }, 'good'],
      [{ find: 8 }, 'usable'], [{ right: 3 }, 'usable'], [{ extra: 2 }, 'usable'], [{ right: 0 }, 'usable'], [{ extra: 4 }, 'no'], [{ left: true }, null], [{ error: 'x' }, 'no'], [{ error: 'x', redo: true }, null],
      [{ drift: undefined }, null], [{ drift: undefined, lost: 40 }, 'no'], [{ drift: undefined, nowhere: true }, 'no'],
    ]) expect(lab.verdict({ ...fine, ...more }), JSON.stringify(more)).toBe(but);
    expect(lab.verdict({})).toBe('no');
  });
  it('says in one line what is wrong, and blames nobody for what the phone did', () => {
    expect(C.sum('room', { error: 'no AR' })).toBe('no AR');
    expect(lab.sum(fine)).toContain('off by 4 cm after a walk to 2 m away');
    expect(lab.sum(fine)).not.toMatch(/jump|frozen|undefined/);
    const bad = lab.sum({ ...fine, slip: 150, jumps: 20, jump: 40, losses: 9, lost: 3, frozen: 7 });
    for (const words of ['150 cm after the camera was covered', '20 jumps of up to 40 cm', 'lost 3% (9 times)', 'frozen 7%']) expect(bad).toContain(words);
    expect(lab.sum({ ...fine, far: 0.8 })).toContain('no walk seen');
    expect(lab.sum({ ...fine, drift: undefined, nowhere: true, lost: 13.4 })).toBe('the phone did not know its place at the table · lost 13.4%');
    expect(lab.sum({ ...fine, drift: undefined })).toBe('nobody pressed HERE after the walk back: try again · lost 0%');
    expect(lab.sum({ left: true })).toBe('closed before the end: try again');
    expect(lab.sum({ ...fine, drift: 45, unsure: 30 })).toMatch(/^the phone was not put back on the same spot, try again: /);
    expect(lab.tvHtml()).toContain('sl-room-floor');
  });
});

describe('the whole test, with a pretend phone and a pretend person', { timeout: 30000 }, () => {
  afterEach(() => vi.useRealTimers());
  /** how: { stay, lazy, held, blind, quick, motions, stall(ms), lostWhen, closeWhen, noTap (the words on the phone), nospace }. Gives what the owner would see. */
  async function play(how = {}) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const out = { said: [], saved: [], result: null }, parts = {}, log = [], me = { p: [0, 0, 0], yaw: 0, goal: [0, 0, 0], swing: -1e9 };
    const now = () => performance.now(), words = () => out.said.at(-1) || '';
    const part = () => ({ hidden: false, on: {}, addEventListener(what, fn) { this.on[what] = fn; } });
    const box = { querySelector: q => (parts[q] ??= part()), remove: () => { out.removed = true; } };
    const gl = { bindFramebuffer() {}, clearColor() {}, clear() {}, getExtension: () => null };
    const document = { createElement: what => (what === 'canvas' ? { getContext: () => gl } : box), body: { appendChild() {} }, addEventListener() {}, removeEventListener() {} };
    const session = Object.assign(new EventTarget(), {
      renderState: {}, updateRenderState(s) { this.renderState = s; },
      requestReferenceSpace: async () => { if (how.nospace) throw new DOMException('', 'NotSupportedError'); return new EventTarget(); },
      requestAnimationFrame(fn) { setTimeout(() => { if (out.closed) return; if (how.stall?.(now())) this.requestAnimationFrame(fn); else fn(now(), { session, getViewerPose: seen }); }, 33); },
      async end() { if (!out.closed) { out.closed = true; session.dispatchEvent(new Event('end')); } },
    });
    function seen() {                                              // 80 ms old
      if (how.blind || now() < 1500 || how.lostWhen?.test(words()) || /cover the camera/.test(words())) return null;
      const old = log.find(l => l.t >= now() - 80) || log.at(-1), a = old.yaw * R / 2;
      return { emulatedPosition: false, transform: { position: { x: old.p[0], y: old.p[1], z: old.p[2] }, orientation: { x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) } } };
    }
    const globals = { document, navigator: { xr: { isSessionSupported: async () => true, requestSession: async () => session } }, requestAnimationFrame: fn => setTimeout(fn, 16) };
    const sense = { room: load(KIT, { ...globals, XRWebGLLayer: class { framebuffer = {}; } }), load: async () => {} };
    let motion = null, shown = 0;
    const phone = load('./client/lib/test-10-room.js', { ...globals, SH: { sense } });
    const running = phone.run({
      quick: !!how.quick, stopped: false, go: async () => {}, live() {}, onMotion(fn) { motion = fn; }, wait: ms => new Promise(ok => setTimeout(ok, ms)),
      say(text) {
        out.said.push(text);
        me.goal = how.stay ? [0, 0, 0] : /big steps|Stand/.test(text) ? [0, 0, -1.7] : /Walk back/.test(text) ? [0, 0, 0] : me.goal;
        if (how.lazy) return;
        if (text === 'Crouch!') me.goal = [0, -0.55, me.goal[2]]; else if (text === 'Stand up') me.goal = [0, 0, me.goal[2]];
        if (/^Swing|^Again/.test(text)) me.swing = now() + 400;
        if (how.closeWhen?.test(text) || /Last: go back/.test(text)) setTimeout(() => session.end(), 500);
      },
      save: async more => { out.saved.push(more); return true; }, done(result) { out.result = result; },
    });
    for (let i = 0; i < 6000 && !out.result; i++) {
      await vi.advanceTimersByTimeAsync(10);
      const t = now(), before = me.yaw;
      me.p = me.p.map((v, j) => v + Math.max(-0.018, Math.min(0.018, (me.goal[j] - v) * 0.04)));
      me.yaw = how.held ? 0 : 12 * Math.sin(t / 420) + 6 * Math.sin(t / 170);
      const s = (t - me.swing) / 350;
      log.push({ t, p: [me.p[0] + (s > 0 && s < 1 ? 0.8 * Math.sin(Math.PI * s) ** 2 : 0), me.p[1], me.p[2]], yaw: me.yaw }); if (log.length > 50) log.shift();
      for (let k = 0; k < (how.motions || 1); k++) motion?.({ timeStamp: t, acceleration: { x: 0, y: 0, z: 0 }, rotationRate: { alpha: 0, beta: (me.yaw - before) * 100, gamma: 0 } });
      const key = parts['.sl-room-tap'];
      if (!key || key.hidden || !out.said.some(w => /HERE/.test(w))) shown = 0;
      else if (++shown === 300 && !how.noTap?.test(words())) key.on.pointerdown({ preventDefault() {}, timeStamp: t });
    }
    await running;
    return { ...out, verdict: phone.verdict(out.result), line: out.result.error || phone.sum(out.result), motion };
  }
  it('calls a phone that does it well good, saves the recording and closes everything', async () => {
    const got = await play();
    expect(got.result).toMatchObject({ asked: 5, right: 5, extra: 0, lost: 0, frozen: 0, jumps: 0, refound: true, left: false, back: true, saved: true });
    expect(got.result.drift).toBeLessThan(2); expect(got.result.far).toBeGreaterThan(1.2);
    expect(Math.abs(got.result.behind - 80)).toBeLessThanOrEqual(35);              // up to one picture (33 ms) older than 80 ms
    expect(got.verdict, got.line).toBe('good');
    expect(got.saved).toHaveLength(1); expect(got.saved[0].rows.length).toBeGreaterThan(2000);
    expect(Object.keys(got.saved[0].result).length).toBeLessThanOrEqual(24);       // the server keeps no more
    expect(got).toMatchObject({ closed: true, removed: true, motion: null });
  });
  it('blames the phone when AR froze, and not when nobody walked', async () => {
    const stay = await play({ stay: true });
    expect(stay.said).toContain('Further away from the table!');
    expect(stay.line).toContain('no walk seen'); expect(stay.verdict).toBe(null);
    const stall = await play({ stall: t => t > 2500 && t % 1500 > 500 });
    expect(stall.result.frozen).toBeGreaterThan(40); expect(stall.result.rate).toBeLessThan(15);
    expect(stall.verdict).toBe('no');
  });
  it('says so when the phone lost its place at the table, was closed, or never got one', async () => {
    const gone = await play({ lostWhen: /Walk back/ });
    expect(gone.line).toMatch(/^the phone did not know its place at the table · lost [1-9]/); expect(gone.verdict).toBe('no');
    const left = await play({ closeWhen: /Crouch/ });
    expect(left.line).toBe('closed before the end: try again'); expect(left.verdict).toBe(null); expect(left.saved).toHaveLength(1); expect(left.removed).toBe(true);
    const none = await play({ nospace: true });
    expect(none.result).toEqual({ error: 'AR is not allowed or not installed', redo: true }); expect(none.saved).toEqual([]);
    expect(none).toMatchObject({ closed: true, removed: true });
  });
  it('blames nobody\'s phone when the person did not move it, press HERE, crouch or swing', async () => {
    const dark = await play({ blind: true }), held = await play({ blind: true, held: true });
    expect(dark.line).toBe('it did not find its place in the room'); expect(dark.verdict).toBe('no');
    expect(held.line).toContain('held still'); expect(held.verdict).toBe(null);
    const never = await play({ noTap: /on a table edge/ }), gone = await play({ noTap: /Walk back/ });
    expect(never.line).toBe('nobody pressed HERE'); expect(never.verdict).toBe(null);
    expect(gone.line).toContain('nobody pressed HERE after the walk back'); expect(gone.verdict).toBe(null);
    const lazy = await play({ lazy: true });
    expect(lazy.result).toMatchObject({ asked: 5, right: 0, extra: 0 }); expect(lazy.verdict, lazy.line).toBe('usable');
  });
  it('keeps the places when the motion sensor is very quick, and has a short version', async () => {
    const quick = await play({ motions: 4 });
    expect(quick.result.drift).toBeLessThan(2); expect(quick.saved[0].rows.length).toBeLessThan(7900); expect(quick.verdict).toBe('good');
    const short = await play({ quick: true });
    expect(short.result.asked).toBeUndefined(); expect(short.verdict, short.line).toBe('good');
    expect(short.said.join()).not.toMatch(/Crouch|Swing|cover/);
  });
});
