// Distance by sound. No real recording of a TV's chirps exists yet, so EVERY ROOM HERE IS MADE UP: two speakers, echoes
// from six walls, a tail of echoes, noise, and two clocks that differ. The recordings of real phones that we have hold
// movement and no sound; they only show here how a real hand trembles. What a real TV and phone do is still to be measured.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const load = f => { const m = { exports: {} }; new Function('module', 'SH', readFileSync(new URL(f, import.meta.url), 'utf8'))(m, undefined); return m.exports; };
const kit = load('../../public/js/sense/distance.js'), lab = load('./client/lib/test-8-distance.js');
const { tracker, finder, pattern, place, line, PERIOD, GAP, SOUND } = kit;
const RATE = 48000;

function random(seed) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; }; }

/** The sound of one speaker at time t, worked out and not looked up, so that a moving phone hears the true change of pitch. */
function speaker(t, right, band) {
  const [a, b] = band === 'low' ? [2000, 6000] : [16000, 19000], from = right ? b : a, k = (right ? a - b : b - a) / 0.04;
  const at = t - PERIOD * Math.floor(t / PERIOD) - (right ? GAP : 0);
  return at < 0 || at >= 0.04 ? 0 : (band === 'low' ? 0.25 : 0.7) * Math.sin(2 * Math.PI * (from * at + k * at * at / 2)) * (0.5 - 0.5 * Math.cos(2 * Math.PI * at / 0.04));
}
const ROOM = { left: -2.5, right: 2.5, front: -0.3, back: 4.2, floor: -1, top: 1.5 };
/** What a phone that walks along where(seconds) -> [x, y] hears. */
function room(seconds, where, { bands = ['high'], noise = 0.0005, echo = 0.6, tail = 0.004, ppm = 60, gain = 0.1, mono = false, seed = 7 } = {}) {
  const out = new Float32Array(seconds * RATE), rnd = random(seed), wall = [];
  for (let i = 0; i < PERIOD * RATE; i++) wall.push(rnd() * 2);
  const speakers = [-0.5, 0.5].flatMap((x, right) => [[x, 0, 0, 1], [2 * ROOM.left - x, 0, 0, echo], [2 * ROOM.right - x, 0, 0, echo], [x, 2 * ROOM.front, 0, echo], [x, 2 * ROOM.back, 0, echo], [x, 0, 2 * ROOM.floor, echo], [x, 0, 2 * ROOM.top, echo]].map(s => [right, ...s]));
  for (let i = 0; i < out.length; i++) out[i] = noise * 2 * rnd() + tail * wall[i % wall.length];
  const BIT = 48;                                                                // 1 ms: the way is a straight line in it
  for (let i = 0; i < out.length; i += BIT) {
    const a = where(i / RATE), b = where((i + BIT) / RATE);
    for (const [right, sx, sy, sz, loud] of speakers) {
      const far = Math.hypot(a[0] - sx, a[1] - sy, sz), more = (Math.hypot(b[0] - sx, b[1] - sy, sz) - far) / BIT;
      const from = i / RATE * (1 + ppm / 1e6) - far / SOUND + 1, by = (1 + ppm / 1e6) / RATE - more / SOUND;
      const at = from - PERIOD * Math.floor(from / PERIOD);                      // no chirp from this speaker in this ms: next
      if ((at > 0.042 && at < GAP - 0.002) || (at > GAP + 0.042 && at < PERIOD - 0.002) || (!mono && (at > 0.05 && at < 0.17) !== !!right)) continue;
      for (const band of bands) for (let k = 0; k < BIT && i + k < out.length; k++) {
        const when = from + k * by;
        out[i + k] += gain * loud / Math.max(0.3, far) * (mono ? (speaker(when, 0, band) + speaker(when, 1, band)) / 2 : speaker(when, right, band));
      }
    }
  }
  return out;
}
/** Plays sound through the finder and the trackers; at(second, tracks) may call hold and go. */
function hear(sound, { bands = ['high'], at = () => {}, rate = RATE } = {}) {
  const looks = [], tracks = Object.fromEntries(bands.map(b => [b, tracker(1, b)]));
  const feed = finder(rate, bands, h => looks.push(tracks[h.band].feed(h)));
  for (let i = 0; i < sound.length; i += 1024) { at(i / rate, tracks); feed(sound.subarray(i, i + 1024)); }
  return looks;
}
const mean = l => l.reduce((a, b) => a + b, 0) / l.length;
const between = (looks, a, b) => looks.filter(h => h.heard && h.t >= a && h.t < b);
/** One step from the TV, two steps back, the first spot again, then one step to the right. */
const walk = t => (t < 5 ? [0, 1] : t < 7 ? [0, 1 + 0.8 * (t - 5)] : t < 10 ? [0, 2.6] : t < 12 ? [0, 2.6 - 0.8 * (t - 10)] : t < 15 ? [0, 1] : t < 16 ? [0.8 * (t - 15), 1] : [0.8, 1]);
const known = () => { let done = false, fit; return { at: (t, tracks) => { const all = Object.values(tracks); if (t === 0) all.forEach(k => k.hold(1)); if (t >= 5 && !done) { done = true; fit = all.map(k => k.go()); } }, fit: () => fit }; };

describe('what the TV plays', () => {
  it('has one chirp per speaker, never both at once, and never clips', () => {
    for (const rate of [44100, 48000]) {
      const [l, r] = pattern(rate, 'high'), [ll] = pattern(rate, 'low');
      expect(l.length).toBe(Math.round(PERIOD * rate));
      expect(l.some((v, i) => v && r[i])).toBe(false);
      expect(Math.max(...l.map((v, i) => Math.abs(v) + Math.abs(ll[i])))).toBeLessThan(1);
    }
  });
});

describe('distance in a made-up room', { timeout: 30000 }, () => {
  it.each([['a normal room', {}], ['a noisy one', { noise: 0.003 }], ['hard walls and a long echo', { echo: 0.9, tail: 0.02 }], ['a TV that is hardly loud enough', { gain: 0.01 }]])('follows a walk to a few cm and finds the first spot again: %s', (_name, options) => {
    const k = known(), looks = hear(room(18, walk, options), k), { drift } = k.fit()[0];
    expect(Math.abs(drift + 60)).toBeLessThan(5);                                // the clocks differ by 60 millionths
    expect(looks.filter(h => h.heard).length / looks.length).toBeGreaterThan(0.95);
    expect(Math.abs(mean(between(looks, 8, 10).map(h => h.metres)) - 2.6)).toBeLessThan(0.05);
    expect(Math.abs(mean(between(looks, 13, 15).map(h => h.metres)) - 1)).toBeLessThan(0.05);
    expect(Math.abs(mean(between(looks, 17, 18).map(h => h.x)) - 0.8)).toBeLessThan(0.1);
    expect(looks.at(-1).jumps).toBe(0);
  });

  it('without a known spot tells left from right, but no distance', () => {
    for (const x of [-0.8, 0.8]) {
      const looks = hear(room(2, () => [x, 2.2])).filter(h => h.heard);
      expect(looks.every(h => Math.sign(h.side) === Math.sign(x) && h.metres === undefined)).toBe(true);
    }
  });

  it('a TV that plays both sides from every speaker spoils left and right, not the distance', () => {
    const looks = hear(room(18, walk, { mono: true }), known());
    expect(Math.abs(mean(between(looks, 17, 18).map(h => h.x)))).toBeLessThan(0.1);
    expect(Math.abs(mean(between(looks, 8, 10).map(h => h.metres)) - 2.6)).toBeLessThan(0.05);
  });

  it('counts a hiccup in the sound and does not take it for a walk', () => {
    const sound = room(12, () => [0, 1]), cut = 8 * RATE, gone = 480;             // 10 ms are lost
    const looks = hear(Float32Array.from([...sound.subarray(0, cut), ...sound.subarray(cut + gone)]), known());
    expect(looks.at(-1).jumps).toBe(1);
    expect(Math.abs(looks.at(-1).metres - 1)).toBeLessThan(0.05);
  });

  it('finds somebody again who walked while the sound was blocked', () => {
    const sound = room(12, t => [0, t < 6 ? 1 : 2.6]), quiet = random(3);
    for (let i = 6 * RATE; i < 9 * RATE; i++) sound[i] = quiet() * 0.001;
    const looks = hear(sound, known());
    expect(between(looks, 6.6, 9)).toHaveLength(0);
    expect(looks.at(-1).jumps).toBe(0);
    expect(Math.abs(looks.at(-1).metres - 2.6)).toBeLessThan(0.05);
  });

  // The hand is real (Galaxy S23, Phone Check: still, slow turns, swings), the sound is not. The microphone is taken to
  // sit at the end of a lower arm and a phone, 40 cm from the elbow.
  it('stays within the reach of an arm while a real hand moves the phone', () => {
    const rows = JSON.parse(readFileSync(new URL('../../tests/frontend/fixtures/phone-checks/galaxy-s23.json', import.meta.url), 'utf8')).rows.filter(r => r[0] === 'o');
    const arm = t => { const r = rows.find(q => q[1] >= t * 1000) || rows.at(-1), a = (r[2] - rows[0][2]) * Math.PI / 180, b = r[3] * Math.PI / 180; return [-0.4 * Math.sin(a) * Math.cos(b), 2 - 0.4 * Math.cos(a) * Math.cos(b)]; };
    const poses = Array.from({ length: 1201 }, (_, i) => arm(i / 60)), smooth = t => { const i = Math.min(1199, Math.floor(t * 60)), f = Math.min(1, t * 60 - i); return poses[i].map((v, k) => v + (poses[i + 1][k] - v) * f); };
    const looks = hear(room(20, smooth), known()).filter(h => h.t > 5.3);
    expect(looks.filter(h => h.heard).length / looks.length).toBeGreaterThan(0.8);
    const metres = looks.filter(h => h.heard).map(h => h.metres);
    expect(Math.max(...metres) - Math.min(...metres)).toBeLessThan(0.9);
  });
});

describe('what is no chirp', { timeout: 30000 }, () => {
  it('hears nothing in noise, silence, a held high tone or a chirp from one side only', () => {
    const rnd = random(11), n = 5 * RATE, one = pattern(RATE, 'high')[0];
    const sounds = { noise: () => rnd(), silence: () => 0, tone: i => 0.5 * Math.sin(2 * Math.PI * 17500 * i / RATE), half: i => one[i % one.length] + 0.001 * rnd() };
    for (const [name, at] of Object.entries(sounds)) expect(hear(Float32Array.from({ length: n }, (_, i) => at(i))).filter(h => h.heard).length, name).toBe(0);
  });
  it('random clicks do not count: they never come twice at the same moment', () => {
    const rnd = random(5), sound = Float32Array.from({ length: 10 * RATE }, () => rnd() * 0.0002);
    for (let i = 0; i < 50; i++) { const at = Math.floor((rnd() + 0.5) * 9.9 * RATE); for (let k = 0; k < 40; k++) sound[at + k] += rnd(); }
    expect(hear(sound, { bands: ['high', 'low'] }).filter(h => h.heard).length).toBeLessThanOrEqual(1);
  });
});

describe('the small parts', () => {
  it('place turns two ways of the sound into a spot on the floor', () => {
    const l = Math.hypot(0.7 + 0.5, 2), r = Math.hypot(0.7 - 0.5, 2), p = place((l + r) / 2, l - r, 1);
    expect(p.x).toBeCloseTo(0.7, 5);
    expect(p.y).toBeCloseTo(2, 5);
  });
  it('line is not moved by a few wrong points', () => {
    const points = Array.from({ length: 25 }, (_, i) => [i * 0.24, 3 + 0.06 * i * 0.24 + (i % 9 === 4 ? 5 : 0)]);
    expect(line(points).up).toBeCloseTo(0.06, 3);
  });
  it('go says no when too little was heard', () => { const t = tracker(1); t.hold(1); expect(t.go()).toBe(null); });
});

describe('the test in the Lab', () => {
  const steps = [['quiet', 0], ['find', 1500], ['hold', 3000], ['back', 9000], ['home', 15000], ['left', 21000], ['right', 26000], ['turned', 32000]];
  const at = { hold: [1, 0, -40], back: [2.7, 0, -45], home: [1.08, 0, -40], left: [1.3, -0.8, -41], right: [1.3, 0.8, -41], turned: [1, 0, -60] };
  const looks = [];
  for (let ms = 3000; ms < 37000; ms += 240) { const id = steps.filter(s => s[1] <= ms).at(-1)[0]; looks.push({ ms, heard: id !== 'turned' || looks.length % 2 === 0, metres: id === 'hold' ? undefined : at[id][0], x: at[id][1], db: at[id][2], clear: 20, age: 160, jumps: 0 }); }

  it('scores a walk', () => {
    const s = lab.parts.score(looks, steps, 37000);
    expect(s).toMatchObject({ heard: 100, home: 8, back: 1.7, fade: 5, sides: true, jumps: 0 });
    expect(s.turned).toBeGreaterThan(40);
    expect(s.turned).toBeLessThan(60);
    expect(lab.parts.score([], steps, 37000)).toMatchObject({ heard: 0 });
  });
  it('gives a verdict and a line for people for every way it can end', () => {
    const good = { mic: true, band: 'high', heard: 97, home: 8, back: 1.7, sides: true, jumps: 0, falsely: 0, turned: 80 };
    expect(lab.verdict(good)).toBe('good');
    for (const less of [{ home: 30 }, { sides: false }, { jumps: 1 }, { band: 'low' }, { heard: 70 }]) expect(lab.verdict({ ...good, ...less })).toBe('usable');
    for (const bad of [{ home: 60 }, { home: null }, { heard: 40 }, { back: 0.1 }, { mic: false, why: 'silent' }]) expect(lab.verdict({ ...good, ...bad })).toBe('no');
    expect(lab.verdict({ error: 'it stopped' })).toBe('no');
    expect(lab.sum(good)).toContain('off by 8 cm');
    expect(lab.sum({ mic: false, why: 'silent' })).toContain('only silence');
    expect(lab.sum({ mic: true, heard: 0 })).toContain('not heard');
  });
  it('fits the time it may take, and the server keeps its results', () => {
    const total = key => lab.parts.STEPS.reduce((a, s) => a + (s[key] || 0), 0);
    expect(1.5 + 2 + total('s')).toBeLessThanOrEqual(45);
    expect(1 + 4 + total('quick')).toBeLessThanOrEqual(20);
    for (const key of Object.keys(lab.parts.score(looks, steps, 37000))) expect(key).toMatch(/^[a-z]{1,16}$/);
  });
});
