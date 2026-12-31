import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const load = (f, page = {}) => { const m = { exports: {} }; new Function('module', 'SH', ...Object.keys(page), readFileSync(new URL(f, import.meta.url), 'utf8'))(m, undefined, ...Object.values(page)); return m.exports; };
const kit = load('../../public/js/sense/touch.js'), test = load('./client/lib/test-06-touch.js'), C = load('./client/lib/controls.js');
const probe = JSON.parse(readFileSync(new URL('./recordings/probe-android-2026-12-31.json', import.meta.url), 'utf8'));

// Every finger here is MADE UP, at the rate of the measured phone (120 points a second). The recordings of real phones
// in tests/frontend/fixtures hold motion only, which this kit never reads, so there is no real touch to replay yet.
const STEP = 1000 / 120;

/** A reader with everything it said in a list: [name, what, more]. */
function listen(o = {}) {
  const said = [], read = kit.reader(o, (name, what, more) => said.push([name, what, more]));
  const names = () => said.map(s => s[0]).filter(n => n !== 'Finger');
  /** One finger along path(ms) from `from` for `ms`, two points at a time, as the phone hands them over. */
  const draw = (path, ms, { key = 1, from = 0, rest = 0, shake = 0 } = {}) => {
    let bunch = [], n = 0;
    const at = t => { const [x, y] = path(t); n += 1; return { x: x + shake * Math.sin(n * 2.4), y: y + shake * Math.cos(n * 3.1), t: from + t }; };
    read.down(key, at(0));
    for (let t = STEP; t <= ms; t += STEP) { bunch.push(at(t)); if (bunch.length === 2) { read.move(key, bunch); bunch = []; } }
    read.tick(from + ms + rest);
    read.up(key, from + ms + rest);
  };
  return { read, said, names, draw, of: name => said.filter(s => s[0] === name).map(s => s[1]) };
}

describe('fingers', () => {
  it('gives each finger a number that stays, and the lowest free one to the next, up to ten', () => {
    const { read } = listen();
    for (let i = 0; i < 12; i++) read.down(100 + i, { x: i, y: 0, t: 0 });
    expect(read.fingers().map(f => f.id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    read.up(103, 10); read.up(101, 11);
    expect(read.fingers().map(f => f.id)).toEqual([0, 2, 4, 5, 6, 7, 8, 9]);
    expect(read.down(200, { x: 0, y: 0, t: 20 }).id).toBe(1);
    expect(read.down(201, { x: 0, y: 0, t: 21 }).id).toBe(3);
  });

  it('counts a point once, although raw and ordinary events both tell it', () => {
    const { read } = listen(), p = [{ x: 1, y: 0, t: 8 }, { x: 2, y: 0, t: 16 }];
    const f = read.down(1, { x: 0, y: 0, t: 0 });
    read.move(1, [p[0]]); read.move(1, [p[1]]); read.move(1, p);
    expect(f.points).toHaveLength(3);
  });

  it('takes the last place when a browser gives a whole bunch the same time', () => {
    const { read } = listen(), f = read.down(1, { x: 0, y: 0, t: 0 });
    read.move(1, [{ x: 20, y: 0, t: 8 }, { x: 40, y: 0, t: 8 }]);
    read.move(1, [{ x: 60, y: 0, t: 8 }]);
    expect(f.x).toBe(60);
  });

  it('says a finger is lost when it comes down twice or the phone takes it, and reads nothing into it', () => {
    const { read, said, names } = listen();
    read.down(1, { x: 0, y: 0, t: 0 }); read.down(1, { x: 5, y: 0, t: 50 }); read.lose(1, 60);
    expect(said.filter(s => s[2] === 'lost')).toHaveLength(2);
    expect(names()).toEqual([]);
  });

  it('offers no size or pressure for the values the real phone gave', () => {
    const { size, force } = probe.facts.touch, s = kit.honest(), f = kit.honest();
    for (let i = 0; i < 500; i++) { expect(s(i % 2 ? size.least : size.most)).toBe(false); expect(f(i % 2 ? force.least : force.most)).toBe(false); }
    expect([0.2, 0.3, 0.4, 0.5].map(kit.honest())).toEqual([false, false, false, true]);
  });
});

describe('what fingers mean', () => {
  it('knows the four swipes before the finger is lifted, also crooked and shaky ones', () => {
    for (const [dir, deg] of [['right', 0], ['up', 90], ['left', 180], ['down', 270]]) for (const off of [-35, 0, 35]) for (const speed of [400, 900, 2500]) {
      const l = listen(), a = (deg + off) * Math.PI / 180;
      l.draw(t => [200 + Math.cos(a) * speed * t / 1000, 400 - Math.sin(a) * speed * t / 1000], 200, { shake: 1.5 });
      expect(l.of('Swipe').map(s => s.dir), `${dir} ${off} ${speed}`).toEqual([dir]);
      expect(l.of('Swipe')[0].ms).toBeLessThan(130);
      expect(l.names()).toEqual(['Swipe', 'Throw']);
    }
  });

  it('does not take a tap, a hold or a slow drag for a swipe', () => {
    const tap = listen(), hold = listen(), drag = listen();
    tap.draw(() => [100, 100], 90, { shake: 3 });
    hold.draw(() => [100, 100], 700, { shake: 3 });
    drag.draw(t => [100 + 0.08 * t, 100], 1500, { shake: 1 });
    expect(tap.names()).toEqual(['Tap']);
    expect(hold.names()).toEqual(['Hold']);
    expect(drag.names()).toEqual(['Throw']);
  });

  it('keeps to its limits: a tap is short, a hold is long, a swipe is quick from the start', () => {
    const kinds = (path, ms) => { const l = listen(); l.draw(path, ms); return l.names(); };
    expect(kinds(() => [100, 100], 240)).toEqual(['Tap']);
    expect(kinds(() => [100, 100], 330)).toEqual([]);                      // neither: too long for a tap, too short for a hold
    expect(kinds(() => [100, 100], 480)).toEqual(['Hold']);
    expect(kinds(t => [100 + 0.2 * t, 100], 300)).toEqual(['Throw']);      // far enough and in time, but slow
    expect(kinds(t => [100 + (t < 500 ? 0.03 * t : 15 + t - 500), 100], 700)).toEqual(['Throw']);      // quick, but long after it came down
  });

  it('gives the speed of a throw within 5%, and none when the finger stopped first', () => {
    const go = listen(), stop = listen();
    go.draw(t => [t * 1.2, 300 - t * 0.5], 200, { shake: 0.5 });
    const thrown = go.of('Throw')[0];
    expect(Math.abs(thrown.speed / 1300 - 1)).toBeLessThan(0.05);
    expect(thrown.angle).toBeCloseTo(22.6, 0);
    stop.draw(t => [t * 1.2, 300], 200, { rest: 90 });
    expect(stop.of('Throw')[0].speed).toBe(0);
  });

  it('hears two quick taps in one place as a double tap, a third as a new tap', () => {
    const l = listen(), tap = (x, from) => l.draw(() => [x, 100], 60, { from });
    tap(100, 0); tap(105, 180); tap(100, 360);
    expect(l.names()).toEqual(['Tap', 'Tap', 'DoubleTap', 'Tap']);
    const far = listen();
    far.draw(() => [100, 100], 60); far.draw(() => [260, 100], 60, { from: 150 });
    far.draw(() => [260, 100], 60, { from: 900 });
    expect(far.names()).toEqual(['Tap', 'Tap', 'Tap']);
  });

  it('measures pinch and turn, past a whole turn, and starts afresh when a finger changes', () => {
    const l = listen({ pair: true }), at = (deg, r) => [{ x: 200 + r * Math.cos(deg * Math.PI / 180), y: 400 + r * Math.sin(deg * Math.PI / 180) }, { x: 200 - r * Math.cos(deg * Math.PI / 180), y: 400 - r * Math.sin(deg * Math.PI / 180) }];
    const put = (deg, r, t, how) => at(deg, r).forEach((p, i) => (how ? l.read.down(i, { ...p, t }) : l.read.move(i, [{ ...p, t }])));
    put(0, 50, 0, true);
    for (let i = 1; i <= 80; i++) put(i * 5, 50 + i * 0.625, i * STEP);
    const p = l.of('Pair').at(-1);
    expect(p.turn).toBeCloseTo(400, 3);
    expect(p.scale).toBeCloseTo(2, 3);
    l.read.down(7, { x: 10, y: 10, t: 700 }); l.read.up(0, 710);
    l.read.move(7, [{ x: 11, y: 10, t: 720 }]);
    expect(l.of('PairEnd')).toHaveLength(1);
    expect(l.of('Pair').at(-1).scale).toBeCloseTo(1, 1);
    l.read.up(1, 730); l.read.up(7, 740);
    expect(l.names().filter(n => !n.startsWith('Pair'))).toEqual([]);      // no swipe, throw or tap out of two fingers
  });

  it('looks ahead along the line', () => {
    const points = Array.from({ length: 10 }, (_, i) => ({ x: i * 10, y: i * -5, t: i * 10 }));
    expect(kit.ahead(points, 20)).toEqual({ x: expect.closeTo(110, 5), y: expect.closeTo(-55, 5) });
  });
});

describe('the pad for two thumbs', () => {
  const twoThumbs = o => { const pad = kit.pad({ width: () => 400, ...o }), l = kit.reader({}, (n, f, what) => n === 'Finger' && pad.feed(f, what)); return { pad, l }; };

  it('starts where the thumb lands, reaches the end, and turns back at once', () => {
    const { pad, l } = twoThumbs();
    l.down(1, { x: 90, y: 500, t: 0 });
    expect(pad.left).toMatchObject({ held: true, x: 0, y: 0 });
    l.move(1, [{ x: 290, y: 500, t: 8 }]);
    expect(pad.left.x).toBe(1);
    l.move(1, [{ x: 200, y: 500, t: 16 }]);
    expect(pad.left.x).toBeLessThan(-0.5);
    l.move(1, [{ x: 234, y: 440, t: 24 }]);
    expect(pad.left.y).toBeGreaterThan(0.8);
  });

  it('keeps each thumb on its own side when they cross', () => {
    const { pad, l } = twoThumbs();
    l.down(1, { x: 100, y: 500, t: 0 }); l.down(2, { x: 300, y: 500, t: 1 });
    l.move(1, [{ x: 350, y: 500, t: 8 }]); l.move(2, [{ x: 50, y: 500, t: 9 }]);
    expect([pad.left.x, pad.right.x]).toEqual([1, -1]);
    l.up(1, 20);
    expect([pad.left.held, pad.left.x, pad.right.held]).toEqual([false, 0, true]);
  });

  it('gives a stick to the thumb and not to a palm, and to the next finger when one is lifted', () => {
    const { pad, l } = twoThumbs();
    l.down(1, { x: 60, y: 700, t: 0 }); l.down(2, { x: 120, y: 500, t: 5 });      // the palm came first
    l.move(2, [{ x: 160, y: 500, t: 13 }]);
    expect(pad.left.x).toBeGreaterThan(0.5);
    l.up(1, 20);
    expect(pad.left.x).toBeGreaterThan(0.5);
    l.down(3, { x: 100, y: 480, t: 30 }); l.up(2, 40);
    expect(pad.left).toMatchObject({ held: true, x: 0 });
    l.lose(3, 50);
    expect(pad.left.held).toBe(false);
  });

  it('leaves the stick with a thumb that pushed it and now holds still, whatever slides beside it', () => {
    const { pad, l } = twoThumbs();
    l.down(1, { x: 90, y: 500, t: 0 }); l.move(1, [{ x: 150, y: 500, t: 8 }]);
    l.down(2, { x: 60, y: 700, t: 900 }); l.move(2, [{ x: 62, y: 714, t: 908 }]); l.move(2, [{ x: 70, y: 760, t: 916 }]);
    expect(pad.left).toMatchObject({ held: true, x: 1, y: 0 });
    l.up(2, 950);
    expect(pad.left).toMatchObject({ held: true, x: 1, y: 0 });
  });

  it('is one stick over the whole box when asked', () => {
    const { pad, l } = twoThumbs({ one: true });
    l.down(1, { x: 390, y: 500, t: 0 });
    expect([pad.left.held, pad.right.held]).toEqual([true, false]);
  });
});

describe('the test in the Lab', () => {
  const fine = { fingers: 5, why: '', taps: 4, tapsof: 4, off: 9, swipes: 6, swipesof: 6, slips: 0, lost: 0, both: 100, delay: 9, points: 120.2, edges: 'taken', hold: true, double: true, pinch: true, saved: true };

  it('judges without the kit', () => {
    C.labTest(test);
    expect(C.sum('touch', fine)).toBe('5 fingers · 4 of 4 taps, 9 px off · 6 of 6 swipes · no thumb lost · 9 ms to the page · 120 points a second · the phone takes swipes from the side');
    expect(test.verdict(fine)).toBe('good');
    expect(test.verdict({ ...fine, swipes: 5 })).toBe('good');
    expect([{ swipes: 4 }, { fingers: 1, lost: null }, { lost: 1 }, { delay: 60 }, { both: 67.2 }].map(x => test.verdict({ ...fine, ...x }))).toEqual(Array(5).fill('usable'));
    expect([{ swipes: 3 }, { fingers: 0 }, { error: 'x' }].map(x => test.verdict({ ...fine, ...x }))).toEqual(Array(3).fill('no'));
    expect(test.verdict(null)).toBe('no');
    expect(test.tvHtml()).toContain('<canvas');
  });

  it('allows one slip in the quick test too, and says no only when it is worse than that', () => {
    const of = (taps, tapsof, swipes, swipesof) => test.verdict({ ...fine, taps, tapsof, swipes, swipesof });
    expect([of(3, 4, 5, 6), of(2, 3, 3, 4)]).toEqual(['good', 'good']);
    expect([of(4, 4, 4, 6), of(3, 3, 2, 4)]).toEqual(['usable', 'usable']);
    expect([of(4, 4, 3, 6), of(3, 3, 1, 4), of(1, 3, 4, 4), of(0, 0, 4, 4)]).toEqual(Array(4).fill('no'));
  });

  it('does not say that no thumb was lost when one was gone for a third of the time', () => {
    expect(test.sum({ ...fine, both: 67.2 })).toContain('both thumbs felt only 67% of the time');
    expect(test.sum({ ...fine, both: 67.2 })).not.toContain('no thumb lost');
    const w = test.parts.thumbWatch(), at = (ms, x) => ({ at: ms, from: ms, x, y: 0 });
    w.finger(at(0, 0), 'up'); w.finger(at(10, 0), 'down');                 // before the watch began
    for (let i = 0; i < 10; i++) w.look(true, i % 5 > 0);
    w.finger(at(500, 100), 'up'); w.finger(at(550, 110), 'down');          // a blink
    w.finger(at(900, 100), 'up'); w.finger(at(1100, 110), 'down');         // a person could do this
    expect(w).toMatchObject({ share: 80, blinks: 1 });
  });

  it('speaks of the sides it saw, and never takes the bottom for a side', () => {
    const { sideOf, edges } = test.parts;
    expect([sideOf(8, 'right', 412, 30), sideOf(405, 'left', 412, 30), sideOf(8, 'left', 412, 30), sideOf(200, 'up', 412, 30)]).toEqual(['left', 'right', '', '']);
    expect([edges({ left: true, right: true }, 0), edges({ left: true }, 0), edges({ right: true }, 0), edges({}, 0), edges({ left: true }, 1)]).toEqual(['free', 'left', 'right', '', 'taken']);
    expect(test.sum({ ...fine, edges: 'left' })).toContain('left side work, right not seen');
  });

  it('says why it saw one finger', () => {
    const { why } = test.parts;
    expect(why({ most: 2, lost: 3 })).toBe('');
    expect(why({ most: 1, lost: 1 })).toContain('took');
    expect(why({ most: 1, lost: 0, beside: 2 })).toContain('beside');
    // The real phone felt one finger and said it can feel five: then the screen is not the likely reason.
    const real = why({ most: probe.facts.touch.most, lost: 0, beside: 0, touches: probe.facts.screen.touches });
    expect(real).toContain('can feel 5');
    expect(real).toContain('probably only one was put down');
    expect(why({ most: 1, touches: 1 })).toContain('feels only one');
  });

  it('measures the points a second, and how far guesses ahead were off', () => {
    const { rate, guesses, pack, unpack } = test.parts;
    const times = Array.from({ length: 60 }, (_, i) => i * STEP);
    expect(rate([...times, ...times.map(t => t + 5000)])).toBe(120);
    const track = times.map(t => ({ t, x: t, y: 0 }));
    const g = guesses(track, [{ t: 100, browser: { x: 101, y: 0 }, own: { x: 100, y: 0 }, none: { x: 84, y: 0 } }, { t: 9999, browser: { x: 0, y: 0 }, own: { x: 0, y: 0 }, none: { x: 0, y: 0 } }]);
    expect(g).toEqual({ browser: 1, own: 0, none: 16, n: 1 });
    expect(unpack(pack([[0, 12.4, 900], [1, 5, 6]]))).toEqual([[0, 12, 900], [1, 5, 6]]);
  });
});

// ---- On a page. The page is made up too: just enough of one for the kit and the test, with a clock that vitest moves ----
const W = 412, H = 860;
class Box extends EventTarget {
  constructor() { super(); this.style = {}; this.caught = []; this.clientWidth = W; this.clientHeight = H; this.parts = {}; this.textContent = ''; }
  closest() { return null; }
  contains(t) { return t === this; }
  getBoundingClientRect() { return { left: 0, top: 0, width: W, height: H }; }
  setPointerCapture(id) { this.caught.push(id); }
  querySelector(name) { return this.parts[name] ||= new Box(); }
  getContext() { return new Proxy({}, { get: () => () => {}, set: () => true }); }
}
function page() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const window = new EventTarget(), document = new EventTarget(), box = new Box(), entries = ['front', 'room'];
  const history = { pushState: () => { entries.push('test'); }, back: () => { entries.pop(); setTimeout(() => window.dispatchEvent(new Event('popstate')), 5); } };
  const env = { window, document, history, innerWidth: W, innerHeight: H, navigator: { maxTouchPoints: 5 }, requestAnimationFrame: fn => setTimeout(fn, 16), cancelAnimationFrame: id => clearTimeout(id) };
  const fire = (type, id, x, y, more = {}) => {
    const e = Object.assign(new Event(type, { cancelable: true }), { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, width: 0, pressure: 1, ...more });
    Object.defineProperty(e, 'timeStamp', { value: more.t ?? performance.now() });
    box.dispatchEvent(e);
    return e;
  };
  return { env, box, entries, history, fire, kit: load('../../public/js/sense/touch.js', env) };
}
afterEach(() => vi.useRealTimers());

describe('the kit on a page', () => {
  it('turns pointer events into fingers and swipes, with every point in between, and keeps the browser away', () => {
    const p = page(), said = [], fresh = [];
    vi.advanceTimersByTime(1000);
    const touch = p.kit.make(p.box, { onSwipe: s => said.push(s.dir), onFinger: (f, what) => what === 'move' && fresh.push(f.fresh.length) });
    expect(p.box.style.touchAction).toBe('none');
    p.fire('pointerdown', 7, 100, 400); p.fire('pointerdown', 9, 300, 400);
    expect(touch.fingers().map(f => [f.id, f.x])).toEqual([[0, 100], [1, 300]]);
    expect(p.box.caught).toEqual([7, 9]);
    for (let i = 1; i <= 6; i++) {
      vi.advanceTimersByTime(16);
      const t = performance.now(), all = [{ clientX: 100 + i * 20 - 10, clientY: 400, timeStamp: t - 8 }, { clientX: 100 + i * 20, clientY: 400, timeStamp: t }];
      p.fire('pointermove', 7, 100 + i * 20, 400, { getCoalescedEvents: () => all });
    }
    expect(said).toEqual(['right']);
    expect(fresh).toEqual(Array(6).fill(2));
    p.fire('pointercancel', 9, 300, 400);
    expect([touch.lost, touch.fingers().length]).toEqual([1, 1]);
    touch.stop();
    expect(p.box.style.touchAction).toBe('');
    p.fire('pointerdown', 11, 10, 10);
    expect(touch.fingers()).toHaveLength(1);
  });

  it('says a hold by itself, and leaves no thumb stuck when the end of a touch went missing', () => {
    const p = page(), said = [];
    vi.advanceTimersByTime(1000);
    const touch = p.kit.make(p.box, { onHold: () => said.push('hold') }), pad = touch.pad();
    p.fire('pointerdown', 1, 100, 400);
    vi.advanceTimersByTime(500);
    expect(said).toEqual(['hold']);
    expect(pad.left.held).toBe(true);
    p.env.window.dispatchEvent(Object.assign(new Event('touchend'), { touches: [] }));
    expect([touch.fingers().length, pad.left.held]).toEqual([0, false]);
    touch.stop();
  });
});

describe('the whole test, with a made-up person', () => {
  /** Plays run() from start to end. person: { fingers, late, gap, back } changes what the person or the phone does. */
  async function play(quick, person = {}) {
    const p = page(), SH = { sense: { load: async () => {}, touch: p.kit.make } };
    p.env.window.SH = SH; p.env.window.ontouchstart = null; Object.assign(p.kit.make, p.kit);
    const lab = load('./client/lib/test-06-touch.js', p.env), sleep = ms => new Promise(ok => setTimeout(ok, ms));
    let v = {}, text = '', result = null, saved = null, asks = [], arrows = 0;
    lab.run({
      quick, stopped: false, say: t => { text = t; asks.push(t); }, go: async () => {}, ready: async () => { await sleep(50); return true; }, wait: sleep, area: () => p.box,
      live: l => { v = { ...l }; }, save: async s => { saved = s; return true; }, done: r => { result = r; },
    }).catch(err => { result = { error: String(err.stack) }; });
    const line = async (id, x, y, dx, dy) => { p.fire('pointerdown', id, x, y); for (let i = 1; i <= 8; i++) { await sleep(16); p.fire('pointermove', id, x + dx * i, y + dy * i); } p.fire('pointerup', id, x + dx * 8, y + dy * 8); };
    (async () => {
      const did = new Set(), once = k => !did.has(k) && did.add(k);
      let last = '';
      for (;;) {
        await sleep(20);
        const now = text + v.kind + (v.mood || '') + v.tx + v.dir;
        if (text !== v.text) continue;
        if (/five fingers/.test(text) && once('five') && person.fingers !== 0) { for (let i = 0; i < 5; i++) p.fire('pointerdown', 20 + i, 60 + i * 70, 500); await sleep(900); for (let i = 0; i < 5; i++) p.fire('pointerup', 20 + i, 60 + i * 70, 500); }
        if (v.kind === 'tap' && !v.mood && now !== last) { last = now; await sleep(350); p.fire('pointerdown', 1, v.tx * W, v.ty * H); await sleep(60); p.fire('pointerup', 1, v.tx * W, v.ty * H); }
        if (v.kind === 'swipe' && !v.mood && now !== last) {
          last = now; arrows++;
          const [dx, dy] = { right: [16, 0], left: [-16, 0], up: [0, -16], down: [0, 16] }[v.dir];
          // Late: the swipe for this arrow comes just when the next one is shown.
          await sleep(arrows <= (person.late || 0) ? 3600 : 350);
          await line(2, 200, 450, dx, dy);
          if (arrows <= (person.late || 0)) last = '';
        }
        if (v.kind === 'thumbs' && once('thumbs')) {
          await sleep(250);
          const from = performance.now(), at = (x, t) => [x + 40 * Math.cos(t / 100), 600 + 40 * Math.sin(t / 100)];
          let id = 31, up = false;
          p.fire('pointerdown', 30, ...at(100, 0)); p.fire('pointerdown', id, ...at(300, 0));
          for (let t = 0; t < 4200; t = performance.now() - from) {
            await sleep(16);
            const gone = person.gap && t > 500 && t % 500 < person.gap;
            p.fire('pointermove', 30, ...at(100, t));
            if (gone && !up) p.fire('pointerup', id, ...at(300, t)); else if (!gone && up) p.fire('pointerdown', ++id, ...at(300, t)); else if (!gone) p.fire('pointermove', id, ...at(300, t));
            up = gone;
          }
          p.fire('pointerup', 30, 100, 600); if (!up) p.fire('pointerup', id, 300, 600);
        }
        if (v.kind === 'edge' && once(v.dir)) {
          await sleep(300);
          if (!person.back) { if (!person.only || person.only === v.dir) await line(3, v.dir === 'left' ? 8 : 404, 500, v.dir === 'left' ? 16 : -16, 0); }
          else for (let i = 0; i < 2; i++) { p.fire('pointerdown', 4 + i, 8, 500); p.fire('pointercancel', 4 + i, 8, 500); p.history.back(); await sleep(800); }
        }
      }
    })();
    let ms = 0;
    while (!result && ms < 90000) { await vi.advanceTimersByTimeAsync(100); ms += 100; }
    await vi.advanceTimersByTimeAsync(300);
    return { result, saved, asks, ms, entries: p.entries, verdict: lab.verdict(result), sum: lab.sum(result) };
  }

  it('calls a good phone good, in time', async () => {
    const r = await play(true);
    expect(r.result).toMatchObject({ fingers: 5, taps: 3, swipes: 4, late: 0, lost: 0, both: 100, slips: 0 });
    expect(r.verdict).toBe('good');
    expect(r.ms).toBeLessThan(20000);
    expect(r.saved.rows.length).toBeGreaterThan(100);
  });

  it('asks again when the person was late, and does not take a late swipe for the next answer', async () => {
    const r = await play(true, { late: 2 });
    expect(r.result.swipes).toBeGreaterThanOrEqual(3);
    expect(r.result.late).toBeGreaterThan(0);
    expect(r.verdict).toBe('good');
    expect(r.ms).toBeLessThan(45000);
  });

  it('does not call a phone good that keeps losing a thumb', async () => {
    const long = await play(true, { gap: 200 }), blink = await play(true, { gap: 40 });
    expect(long.result.both).toBeLessThan(80);
    expect(long.sum).toContain('both thumbs felt only');
    expect(blink.result.lost).toBeGreaterThan(2);
    expect([long.verdict, blink.verdict]).toEqual(['usable', 'usable']);
  });

  it('counts the fingers of all steps, for somebody who was slow at the first', async () => {
    const r = await play(true, { fingers: 0 });
    expect(r.result).toMatchObject({ fingers: 2, why: '' });
    expect(r.saved.facts.first).toBe(0);
    expect(r.verdict).toBe('good');
  });

  it('stays in the room when the phone takes the side as Back, also twice, and leaves no entry behind', async () => {
    const r = await play(false, { back: true });
    expect(r.result.edges).toBe('taken');
    expect(r.asks.some(t => /from the right/.test(t))).toBe(false);
    expect(r.entries).toEqual(['front', 'room']);
  });

  it('says that both sides work only after a swipe from each', async () => {
    const both = await play(false), one = await play(false, { only: 'left' });
    expect(both.result.edges).toBe('free');
    expect(one.result.edges).toBe('left');
    expect(both.entries).toEqual(['front', 'room']);
  });
});
