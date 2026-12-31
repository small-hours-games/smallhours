import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

// Every sound here is made up: the repo has no recording of a real microphone. How the detectors did on real
// recordings (claps, coughs, speech, singing) is in the header of sound.js; a phone's own is still missing.
const load = f => { const m = { exports: {} }; new Function('module', 'SH', readFileSync(new URL(f, import.meta.url), 'utf8'))(m, undefined); return m.exports; };
const K = load('../../public/js/sense/sound.js'), lab = load('./client/lib/test-07-sound.js'), C = load('./client/lib/controls.js');
const RATE = 48000;

/** The same noise every time, -1..1. */
function noise(seed = 7) { let s = seed; return () => (s = s * 16807 % 2147483647) / 2147483647 * 2 - 1; }
/** Seconds of a quiet room (about -65 dB) with sounds laid in it: [from second, seconds, (t, i) => sample]. */
function room(seconds, sounds, rate = RATE) {
  const n = noise(), x = Float32Array.from({ length: seconds * rate }, () => n() * 0.001);
  for (const [from, long, make] of sounds) for (let i = 0; i < long * rate; i++) x[Math.round(from * rate) + i] += make(i / rate, i);
  return x;
}
function hear(x, rate = RATE, chunk = 512) {
  const got = { hits: [], claps: [], blows: [], ends: [], hums: [], frames: [] };
  const frames = K.measure(rate, K.judge({ onHit: h => got.hits.push(h), onClap: c => got.claps.push(c), onBlow: b => (b.on ? got.blows : got.ends).push(b), onHum: h => got.hums.push(h), onFrame: f => got.frames.push(f) }));
  for (let i = 0; i < x.length; i += chunk) frames(x.subarray(i, i + chunk), Math.min(i + chunk, x.length) / rate * 1000);
  return got;
}
const clap = (seed, loud = 0.6) => { const n = noise(seed); return t => n() * loud * Math.exp(-t / 0.012); };
/** Air on a microphone: noise that is mostly deep. */
const wind = (loud = 1) => { const n = noise(3); let a = 0; return () => { const w = n(); a += (w - a) * 0.03; return (a * 2 + w * 0.05) * loud; }; };
const hiss = () => { const n = noise(5); let was = 0; return () => { const w = n(), y = w - was; was = w; return y * 0.15; }; };
/** A voice: a tone with overtones, the second one louder than the first, which is what fools octaves. */
const voice = (hz, loud = 0.12) => t => loud * (0.5 * Math.sin(2 * Math.PI * hz * t) + Math.sin(4 * Math.PI * hz * t) + 0.6 * Math.sin(6 * Math.PI * hz * t));
const cents = (a, b) => 1200 * Math.log2(a / b);

describe('claps', () => {
  it('counts each clap once and says when, whatever the sizes of the chunks', () => {
    const at = [0.5, 0.9, 1.3037, 1.7, 2.1009];
    const x = room(3, at.map((s, i) => [s, 0.1, clap(i + 2)]));
    for (const chunk of [128, 512, 4000]) {
      const got = hear(x, RATE, chunk);
      expect(got.claps).toHaveLength(5);
      got.claps.forEach((c, i) => { expect(Math.abs(c.at - at[i] * 1000)).toBeLessThan(12); expect(c.known - c.at).toBeLessThan(100); });
      got.hits.forEach(h => expect(h.known - h.at).toBeLessThan(15));
      expect(got.claps.at(-1).count).toBe(5);
    }
    expect(hear(room(1, [[0.5, 0.1, clap(2)]], 16000), 16000).claps).toHaveLength(1);
  });
  it('is not set off by a shout, a long hiss, a hum or a noise that stays', () => {
    for (const make of [voice(180, 0.3), hiss(), voice(120), wind()]) expect(hear(room(2, [[0.6, 1, make]])).claps).toHaveLength(0);
  });
});

describe('blowing', () => {
  it('starts within a third of a second, stops, and lasts as long as the air', () => {
    const got = hear(room(4, [[1, 1.5, wind()]]));
    expect(got.blows).toHaveLength(1);
    expect(got.blows[0].known - 1000).toBeLessThan(350);
    expect(got.ends[0].ms).toBeGreaterThan(1300);
    expect(got.ends[0].ms).toBeLessThan(1900);
  });
  it('ends after eight seconds when it is a noise that stays, and does not start again', () => {
    const got = hear(room(20, [[1, 19, wind(0.3)]], 16000), 16000);
    expect(got.blows).toHaveLength(1);
    expect(got.ends[0].ms).toBeGreaterThan(7900);
    expect(got.ends[0].ms).toBeLessThan(8200);
  });
  it('is not a voice, an "s", claps or the room', () => {
    for (const make of [voice(110, 0.3), voice(300), hiss()]) expect(hear(room(2.5, [[0.5, 1.5, make]])).blows).toHaveLength(0);
    expect(hear(room(3, [0.5, 0.8, 1.1, 1.4].map(s => [s, 0.1, clap(4)]))).blows).toHaveLength(0);
    expect(hear(room(3, [])).blows).toHaveLength(0);
  });
});

describe('humming', () => {
  it('gives the right note within 10 cents, and never the octave, also when the overtone is louder', () => {
    for (const hz of [90, 130.8, 220, 392, 660]) {
      const tones = hear(room(1.5, [[0.3, 1, voice(hz)]])).hums.filter(h => h && h.ms > 100);
      expect(tones.length).toBeGreaterThan(70);
      for (const h of tones) expect(Math.abs(cents(h.hz, hz))).toBeLessThan(10);
    }
    expect([K.noteName(69), K.noteName(60), K.noteName(K.noteOf(261.63)), K.noteName(58.7)]).toEqual(['A4', 'C4', 'C4', 'B3']);
  });
  it('takes a whistle for no note, not for one an octave too low', () => {
    for (const hz of [1100, 1500, 2100]) expect(hear(room(1, [[0.3, 0.6, t => 0.1 * Math.sin(2 * Math.PI * hz * t)]])).hums.filter(Boolean)).toHaveLength(0);
  });
  it('says how long a tone was held and when it ended, and hears none in air or claps', () => {
    const got = hear(room(2, [[0.3, 1, voice(200)]]));
    expect(Math.max(...got.hums.filter(Boolean).map(h => h.ms))).toBeGreaterThan(850);
    expect(got.hums.at(-1)).toBeNull();
    expect(hear(room(2.5, [[0.5, 1.5, wind()]])).hums.filter(h => h?.ms > 300)).toHaveLength(0);
    expect(hear(room(1, [[0.5, 0.1, clap(3)]])).hums).toHaveLength(0);
  });
});

// The limits were chosen on real recordings that are not in the repo. Here each one is held in place: frames that just
// pass, and the same frames with one thing changed, so that a loosened limit is noticed.
describe('the limits', () => {
  const QUIET = { db: -60, low: -66, high: -66, top: -75, clear: 0.2, hz: 0 };
  /** Half a second of room, the frames, half a second of room. */
  function judged(list, quiet = QUIET) {
    const got = { claps: 0, blows: 0, notes: [] }, feed = K.judge({ onClap: () => got.claps++, onBlow: b => { if (b.on) got.blows++; }, onHum: h => { if (h) got.notes.push(h.note); } });
    [...Array(50).fill(quiet), ...list, ...Array(50).fill(quiet)].forEach((f, i) => feed({ ...f, t: i * 10 }));
    return got;
  }
  const times = (n, f) => Array.from({ length: n }, (_, i) => ({ ...QUIET, ...(typeof f === 'function' ? f(i) : f) }));
  /** One clap: loud at once, then `down` dB less in each frame. */
  const burst = (top = -20, down = 4, more = {}) => times(Math.ceil((top + 66) / down), i => ({ db: top - i * down + 2, high: top - i * down, ...more }));

  it('of a clap: loud, sudden, short, bright, without a tone, and not twice', () => {
    expect(judged(burst()).claps).toBe(1);
    expect(judged(burst(-38)).claps).toBe(1);
    expect(judged(burst(-42)).claps).toBe(0);                                                     // least
    const noisy = { ...QUIET, db: -40, high: -40 };
    expect(judged(burst(-22), noisy).claps).toBe(1);
    expect(judged(burst(-27), noisy).claps).toBe(0);                                              // over the room
    expect(judged(burst(-22), { ...QUIET, db: -32, low: -32 }).claps).toBe(0);                    // hardly over a booming room
    expect(judged([...times(6, i => ({ db: -60 + 6 * i, high: -60 + 6 * i })), ...burst(-24)]).claps).toBe(0);      // it swells: no jump
    expect(judged(burst(-20, 0.4)).claps).toBe(0);                                                // dies too slowly
    expect(judged([...times(12, { db: -18, high: -20 }), ...burst(-20)]).claps).toBe(1);
    expect(judged([...times(17, { db: -18, high: -20 }), ...burst(-20)]).claps).toBe(0);          // too long
    expect(judged(burst(-20, 4, { db: -8 })).claps).toBe(0);                                      // a thump
    expect(judged(burst(-20, 4).map((f, i) => (i === 3 ? { ...f, clear: 0.75 } : f))).claps).toBe(0);      // a vowel behind it: "ta"
    expect(judged([...times(3, { db: -40, clear: 0.9 }), ...times(3, {}), ...burst()]).claps).toBe(0);     // the end of a word
    expect(judged([...burst(-20, 12), ...times(3, {}), ...burst(-20, 12)]).claps).toBe(1);        // 80 ms later: an echo
    expect(judged([...burst(-20, 12), ...times(20, {}), ...burst(-20, 12)]).claps).toBe(2);
  });
  it('of blowing: long, loud, deep, and air instead of a tone', () => {
    const air = { db: -30, low: -32, high: -50, clear: 0.3 };
    expect(judged(times(35, air)).blows).toBe(1);
    expect(judged(times(20, air)).blows).toBe(0);                                                 // short
    expect(judged(times(35, { ...air, db: -42, low: -44 })).blows).toBe(0);                       // soft
    const noisy = { ...QUIET, db: -40, low: -46 };
    expect(judged(times(35, { ...air, db: -24, low: -26 }), noisy).blows).toBe(1);
    expect(judged(times(35, { ...air, db: -28, low: -30 }), noisy).blows).toBe(0);                // hardly over the room
    expect(judged(times(35, { ...air, low: -44 })).blows).toBe(0);                                // high, an "s"
    expect(judged(times(35, { ...air, clear: 0.6 })).blows).toBe(0);                              // half a tone
    expect(judged(times(35, i => ({ ...air, clear: i % 8 < 1 ? 0.85 : 0.3 }))).blows).toBe(0);    // pieces of a tone
  });
  it('of a tone: clear, over the room, in range, and it does not jump an octave for a moment', () => {
    const tone = { db: -40, clear: 0.9, hz: 220 };
    expect(judged(times(30, tone)).notes.length).toBeGreaterThan(20);
    for (const bad of [{ clear: 0.75 }, { db: -55 }, { hz: 70 }, { hz: 1050 }]) expect(judged(times(30, { ...tone, ...bad })).notes).toEqual([]);
    const slip = judged([...times(30, tone), ...times(9, { ...tone, hz: 110 }), ...times(30, tone)]).notes;
    expect(Math.min(...slip)).toBeGreaterThan(56);
    expect(judged([...times(30, tone), ...times(30, { ...tone, hz: 110 })]).notes.at(-1)).toBeCloseTo(45);      // unless it stays there
    expect(judged(times(30, i => ({ ...tone, hz: i % 2 ? 220 : 300 }))).notes).toEqual([]);
  });
});

describe('the rest of the kit', () => {
  it('shows loudness between 0 and 1, and takes digital silence without NaN', () => {
    const got = hear(room(2, [[1, 0.8, voice(200, 0.4)]]));
    expect(got.frames[50].loud).toBe(0);
    expect(Math.max(...got.frames.map(f => f.loud))).toBeGreaterThan(0.7);
    const dead = hear(new Float32Array(RATE));
    expect(dead.frames.every(f => Number.isFinite(f.db + f.loud + f.blow + f.hz + f.clear))).toBe(true);
    expect([dead.hits, dead.blows, dead.hums]).toEqual([[], [], []]);
  });
  it('keeps the time of a sound when a busy page hands it over late', () => {
    const time = K.clock(1000);
    time(100, 1110); time(200, 1210);
    expect(Math.abs(time(300, 1700) - 1310)).toBeLessThan(1);
  });
  it('measures a rhythm, also with a beat missing', () => {
    const r = K.rhythm([0, 502, 998, 2001, 2499]);
    expect(Math.round(r.bpm)).toBe(120);
    expect(r.off).toBeLessThan(5);
    expect(K.rhythm([1, 2])).toBeNull();
  });
});

describe('opening the microphone', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  /** A pretend browser. gives(audio, contexts made) tells whether this microphone has sound. */
  function browser(gives, refuse) {
    const open = new Set(), contexts = [];
    class AudioContext {
      constructor() { this.sampleRate = 8000; this.state = 'running'; this.from = Date.now(); contexts.push(this); }
      get currentTime() { return (Date.now() - this.from) / 1000; }
      resume() { return Promise.resolve(); }
      close() { this.state = 'closed'; clearInterval(this.pump); return Promise.resolve(); }
      createGain() { return { gain: {}, connect() {}, disconnect() {} }; }
      createMediaStreamSource(s) { this.stream = s; return { connect() {}, disconnect() {} }; }
      createScriptProcessor() {
        const node = { connect() {}, disconnect() {} };
        this.pump = setInterval(() => node.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(320).fill(Number(gives(this.stream.audio, contexts.length)) * 0.001) } }), 40);
        return node;
      }
    }
    const navigator = { mediaDevices: {
      enumerateDevices: async () => [{ kind: 'audioinput', deviceId: 'a' }, { kind: 'audioinput', deviceId: 'b' }],
      getUserMedia: async ({ audio }) => {
        if (refuse) throw Object.assign(new Error('no'), { name: refuse });
        const track = { readyState: 'live', getSettings: () => ({ deviceId: audio.deviceId?.exact || 'a' }), stop() { this.readyState = 'ended'; open.delete(this); } };
        open.add(track);
        return { audio, getTracks: () => [track], getAudioTracks: () => [track] };
      } } };
    const m = { exports: {} };
    new Function('module', 'SH', 'window', 'navigator', readFileSync(new URL('../../public/js/sense/sound.js', import.meta.url), 'utf8'))(m, undefined, { AudioContext }, navigator);
    return { make: m.exports, open, contexts, frozen: () => contexts.forEach(c => clearInterval(c.pump)) };
  }
  const start = async (gives, refuse) => {
    const b = browser(gives, refuse), asked = [], ear = b.make({ onTry: how => asked.push(how) });
    const started = ear.start();
    await vi.advanceTimersByTimeAsync(10000);
    const r = await started, open = b.open.size;
    ear.stop();
    expect([b.open.size, b.contexts.filter(c => c.state !== 'closed').length]).toEqual([0, 0]);
    return { ...r, asked, open };
  };
  it('goes on until one way gives sound, and says which', async () => {
    expect(await start(() => true)).toMatchObject({ ok: true, how: 'raw', asked: [], open: 1 });
    expect(await start((_a, contexts) => contexts > 1)).toMatchObject({ ok: true, how: 'context', open: 1 });
    expect(await start(a => a.echoCancellation)).toMatchObject({ ok: true, how: 'processed', open: 1 });
    expect(await start(a => a.deviceId?.exact === 'b')).toMatchObject({ ok: true, how: 'other', open: 1, asked: ['context', 'processed', 'other'] });
  });
  it('does not take the last bit of a dead input for sound', async () => {
    expect(await start(() => 1000 / 32768)).toMatchObject({ ok: false, error: 'silent', asked: ['context', 'processed', 'other'] });
    expect(await start(a => (a.echoCancellation ? 1 : 1000 / 32768))).toMatchObject({ ok: true, how: 'processed' });
  });
  it('tells once when the sound stops later on, and why', async () => {
    const run = async (wreck, wait = 9000) => {
      let gives = 1;
      const b = browser(() => gives), lost = [], ear = b.make({ onLost: why => lost.push(why) }), started = ear.start();
      await vi.advanceTimersByTimeAsync(500);
      expect((await started).ok).toBe(true);
      await vi.advanceTimersByTimeAsync(8000);
      expect(lost).toEqual([]);
      wreck(b, v => { gives = v; });
      await vi.advanceTimersByTimeAsync(wait);
      ear.stop();
      await vi.advanceTimersByTimeAsync(9000);
      return lost;
    };
    expect(await run((_b, give) => give(0))).toEqual(['silent']);
    expect(await run(b => { [...b.open][0].readyState = 'ended'; }, 1000)).toEqual(['ended']);
    expect(await run((b, give) => { [...b.open][0].muted = true; give(0); })).toEqual(['muted']);
    expect(await run(b => { b.contexts[0].state = 'suspended'; b.frozen(); })).toEqual(['suspended']);
    expect(await run((_b, give) => give(0), 3000)).toEqual([]);                                   // a pause
    expect(await run(() => {})).toEqual([]);
  });
  it('ends politely when all are silent, when the person says no, and when it is stopped', async () => {
    const silent = await start(() => false);
    expect(silent).toMatchObject({ ok: false, error: 'silent', open: 0 });
    expect(silent.tries.map(t => [t.how, t.peak])).toEqual([['raw', -120], ['context', -120], ['processed', -120], ['other', -120]]);
    expect(await start(() => true, 'NotAllowedError')).toMatchObject({ ok: false, error: 'NotAllowedError', asked: [] });
    const b = browser(() => false), ear = b.make(), r = ear.start();
    setTimeout(ear.stop, 60);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await r).toMatchObject({ ok: false, error: 'stopped' });
    expect(b.open.size).toBe(0);
  });
});

describe('the Lab test', () => {
  const best = { how: 'raw', quiet: -60, loud: -10, claps: 6, asked: 6, blows: 2, puffs: 2, steady: 20, higher: true, jumps: 0, unasked: 0, behind: 90, knocks: 6, clapped: 6, puffed: 2, hummed: true, talked: true };
  it('says what a game may build on', () => {
    expect(lab.verdict(best)).toBe('good');
    expect(lab.verdict({ ...best, claps: 5 })).toBe('good');
    expect(lab.verdict({ ...best, claps: 3 })).toBe('usable');
    expect(lab.verdict({ ...best, asked: 4, claps: 3 })).toBe('usable');
    expect(lab.verdict({ ...best, unasked: 5 })).toBe('no');
    expect(lab.verdict({ ...best, claps: 0, blows: 0, steady: undefined })).toBe('no');      // all was there to hear; the server drops a null
    expect(lab.verdict({ error: 'no' })).toBe('no');
  });
  it('never calls a late phone good, nor one whose delay is not known, and says so', () => {
    expect(['behind', 'talked'].map(k => lab.verdict({ ...best, [k]: undefined }))).toEqual(['usable', 'usable']);
    expect([150, 151, 300, 301, 420].map(behind => lab.verdict({ ...best, behind }))).toEqual(['good', 'usable', 'usable', 'no', 'no']);
    expect(lab.sum({ ...best, behind: 420 })).toContain('420 ms after the touch: too late for a game');
    expect(lab.sum({ ...best, behind: null })).toContain('delay not measured: the knocks were not heard clearly');
    expect(lab.sum({ ...best, behind: null, knocks: 1 })).toContain('delay not measured: too few knocks');
  });
  it('does not blame the phone for what the person did not do', () => {
    const idle = { ...best, claps: 0, clapped: 0, blows: 0, puffed: 0, steady: null, higher: false, hummed: false, behind: null, knocks: 0 };
    expect(lab.parts.works(idle)).toEqual({ clap: null, blow: null, hum: null });
    expect(lab.verdict(idle)).toBeNull();
    C.labTest(lab);
    expect(C.verdict('sound', idle)).toBe('again');
    expect(lab.sum(idle)).toContain('0 of 6 claps (none reached the microphone) · 0 of 2 blows (none reached the microphone) · no humming heard');
    expect(lab.verdict({ ...idle, claps: 6 })).toBe('usable');
    expect(lab.verdict({ ...idle, unasked: 5 })).toBe('no');
    expect(lab.parts.works({ ...best, claps: 3, clapped: 3 }).clap).toBeNull();             // three claps, three counted
    expect(lab.parts.works({ ...best, claps: 9, clapped: 9 }).clap).toBeNull();
    expect(lab.parts.works({ ...best, claps: 9 }).clap).toBe(false);
    expect(lab.parts.works({ ...best, higher: false }).hum).toBeNull();
    expect(lab.parts.works({ ...best, steady: null }).hum).toBe(false);                      // there was a voice, and no tone in it
    const room = Array(100).fill(-60), loud = Array(5).fill(-20);
    expect(lab.parts.bursts([...room, ...loud, ...room, ...loud, ...room], -60)).toBe(2);
    expect(lab.parts.bursts(room, -60)).toBe(0);
  });
  it('counts everything that came unasked, each held tone once', () => {
    const { strays } = lab.parts, one = (kind, step) => strays([{ kind, step, ms: 600 }]);
    expect(['quiet', 'talk', 'blow', 'rest', 'low', 'high', 'clap', 'knock', 'ready'].map(s => one('c', s))).toEqual([1, 1, 1, 1, 1, 1, 0, 0, 0]);
    expect(['quiet', 'talk', 'clap', 'knock', 'low', 'high', 'blow', 'rest'].map(s => one('b', s))).toEqual([1, 1, 1, 1, 1, 1, 0, 0]);
    expect(['quiet', 'talk', 'clap', 'knock', 'blow', 'low', 'high'].map(s => one('t', s))).toEqual([1, 1, 1, 1, 1, 0, 0]);
    expect(strays([480, 490, 500, 510, 10, 499, 505].map(ms => ({ kind: 't', step: 'talk', ms })))).toBe(2);
  });
  it('has one line for people, and works without the kit', () => {
    C.labTest(lab);
    expect(C.sum('sound', { ...best, how: 'processed' })).toBe('6 of 6 claps · 2 of 2 blows · tone within 20 cents · 0 false · room -60 dB, loud -10 dB · a knock is known 90 ms after the touch · microphone works only with the phone’s own processing');
    expect(C.sum('sound', { error: 'The microphone was not allowed' })).toBe('The microphone was not allowed');
    expect(lab.tvHtml()).toContain('sl-sound-tv');
  });
  it('finds the sound that belongs to each knock, and an octave in a tone', () => {
    const { pairs, tones } = lab.parts, lags = (k, hits) => pairs(k, hits.map(at => ({ at }))).map(([a, h]) => h.at - a);
    expect(lags([1000, 2000, 3000, 4000], [1060, 1500, 3055, 4058])).toEqual([60, 55, 58]);
    // Even knocks on a slow phone: each sound lies closer to the next knock than to its own.
    for (const [gap, late] of [[333, 380], [400, 420], [500, 450], [333, 900], [500, 60]]) {
      const k = [0, 1, 2, 3, 4, 5].map(i => 1000 + i * gap);
      expect(lags(k, k.map(t => t + late))).toEqual(Array(6).fill(late));
      expect(lags(k, k.slice(0, 2).concat(k.slice(3)).map(t => t + late))).toEqual(Array(5).fill(late));      // one not heard
      for (const some of [k.slice(0, 5), k.slice(1)]) expect(lags(k, some.map(t => t + late)).filter(l => l !== late)).toEqual([]);      // cannot be told: nothing, not a wrong number
    }
    expect(lags([1000, 2000], [1060, 2060])).toEqual([]);
    expect(lags([1000, 2000, 3000], [])).toEqual([]);
    const low = Array.from({ length: 100 }, (_, i) => ({ note: 48 + (i % 2) * 0.1 }));
    expect(tones(low, low.map(t => ({ note: t.note + 5 })))).toMatchObject({ jumps: 0, higher: true });
    expect(tones([...low, { note: 60 }], low)).toMatchObject({ higher: false });
    expect(tones([...low, { note: 60 }], low).jumps).toBeGreaterThan(0);
  });
});
