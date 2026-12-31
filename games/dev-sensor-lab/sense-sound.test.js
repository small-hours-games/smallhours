import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

// Every sound here is made up: the repo has no recording of a real microphone. How the detectors did on real
// recordings (claps, coughs, speech, singing) is in the header of sound.js; a phone's own is still missing.
const load = f => { const m = { exports: {} }; new Function('module', 'SH', readFileSync(new URL(f, import.meta.url), 'utf8'))(m, undefined); return m.exports; };
const K = load('../../public/js/sense/sound.js'), lab = load('./client/lib/test-7-sound.js'), C = load('./client/lib/controls.js');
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
  it('says how long a tone was held and when it ended, and hears none in air or claps', () => {
    const got = hear(room(2, [[0.3, 1, voice(200)]]));
    expect(Math.max(...got.hums.filter(Boolean).map(h => h.ms))).toBeGreaterThan(850);
    expect(got.hums.at(-1)).toBeNull();
    expect(hear(room(2.5, [[0.5, 1.5, wind()]])).hums.filter(h => h?.ms > 300)).toHaveLength(0);
    expect(hear(room(1, [[0.5, 0.1, clap(3)]])).hums).toHaveLength(0);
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
      constructor() { this.sampleRate = RATE; this.state = 'running'; this.from = Date.now(); contexts.push(this); }
      get currentTime() { return (Date.now() - this.from) / 1000; }
      resume() { return Promise.resolve(); }
      close() { this.state = 'closed'; clearInterval(this.pump); return Promise.resolve(); }
      createGain() { return { gain: {}, connect() {}, disconnect() {} }; }
      createMediaStreamSource(s) { this.stream = s; return { connect() {}, disconnect() {} }; }
      createScriptProcessor() {
        const node = { connect() {}, disconnect() {} };
        this.pump = setInterval(() => node.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(512).fill(gives(this.stream.audio, contexts.length) ? 0.001 : 0) } }), 10);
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
    return { make: m.exports, open, contexts };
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
  const best = { how: 'raw', quiet: -60, loud: -10, claps: 6, asked: 6, blows: 2, puffs: 2, steady: 20, higher: true, jumps: 0, unasked: 0, behind: 90 };
  it('says what a game may build on', () => {
    expect(lab.verdict(best)).toBe('good');
    expect(lab.verdict({ ...best, claps: 5 })).toBe('good');
    expect(lab.verdict({ ...best, claps: 3 })).toBe('usable');
    expect(lab.verdict({ ...best, asked: 4, claps: 3 })).toBe('usable');
    expect(lab.verdict({ ...best, unasked: 5 })).toBe('no');
    expect(lab.verdict({ ...best, claps: 0, blows: 0, steady: undefined })).toBe('no');      // the server drops a null
    expect(lab.verdict({ error: 'no' })).toBe('no');
  });
  it('has one line for people, and works without the kit', () => {
    C.labTest(lab);
    expect(C.sum('sound', { ...best, how: 'processed' })).toBe('6 of 6 claps · 2 of 2 blows · tone within 20 cents · 0 false · room -60 dB, loud -10 dB · a knock is known 90 ms after the touch · microphone works only with the phone’s own processing');
    expect(C.sum('sound', { error: 'The microphone was not allowed' })).toBe('The microphone was not allowed');
    expect(lab.tvHtml()).toContain('sl-sound-tv');
  });
  it('finds the sound that belongs to each knock, and an octave in a tone', () => {
    const { pairs, tones } = lab.parts;
    expect(pairs([1000, 2000, 3000], [{ at: 1060 }, { at: 1500 }, { at: 3055 }]).map(([k, h]) => h.at - k)).toEqual([60, 55]);
    const low = Array.from({ length: 100 }, (_, i) => ({ note: 48 + (i % 2) * 0.1 }));
    expect(tones(low, low.map(t => ({ note: t.note + 5 })))).toMatchObject({ jumps: 0, higher: true });
    expect(tones([...low, { note: 60 }], low)).toMatchObject({ higher: false });
    expect(tones([...low, { note: 60 }], low).jumps).toBeGreaterThan(0);
  });
});
