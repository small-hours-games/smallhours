import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./client/lib/audio.js', import.meta.url), 'utf8');

const CONTROL = ['setMuted', 'unlock', 'stop', 'dispose'];
const BOT_SILENT = ['ready', 'jump', 'lane', 'land', 'bounce', 'stumble', 'respawn', 'gem', 'smash', 'slide', 'near'];
const BOT_QUIET = ['bump', 'hit', 'knockdown', 'letter', 'wordComplete', 'powerEnd', 'power', 'shieldBreak', 'jetEnd'];
const PLAIN = ['count', 'go', 'milestone', 'sprint', 'finish', 'fanfare', 'tick'];
const SOUNDS = [...BOT_SILENT, ...BOT_QUIET, ...PLAIN];
const METHODS = [...CONTROL, ...SOUNDS, 'wind', 'jet'];

function load(window) {
  runInNewContext(source, { window });
  return window.SH_RUNNER_AUDIO;
}

// A counting stand-in for WebAudio: every node remembers what it was connected to.
function fakeAudio() {
  const contexts = [];
  function param(value = 0) {
    return {
      value,
      calls: [],
      setValueAtTime(v, t) { this.calls.push(['set', v, t]); },
      linearRampToValueAtTime(v, t) { this.calls.push(['lin', v, t]); },
      exponentialRampToValueAtTime(v, t) { this.calls.push(['exp', v, t]); },
      setTargetAtTime(v, t, k) { this.calls.push(['target', v, t, k]); },
      cancelScheduledValues() {},
    };
  }
  class AudioContext {
    constructor() {
      this.currentTime = 0;
      this.sampleRate = 8000;
      this.state = 'running';
      this.destination = { kind: 'destination', to: [] };
      this.nodes = [];
      this.closed = 0;
      this.resumed = 0;
      contexts.push(this);
    }
    node(kind, extra) {
      const n = {
        kind, to: [], started: null, stopped: null,
        connect(target) { this.to.push(target); return target; },
        disconnect() { this.to = []; },
        start(t) { this.started = t; },
        stop(t) { this.stopped = t; },
        ...extra,
      };
      this.nodes.push(n);
      return n;
    }
    createGain() { return this.node('gain', { gain: param(1) }); }
    createOscillator() { return this.node('osc', { frequency: param(440), type: 'sine', setPeriodicWave(w) { this.wave = w; } }); }
    createPeriodicWave(real, imag) { this.waves = (this.waves || 0) + 1; return { real, imag }; }
    createDelay() { return this.node('delay', { delayTime: param(0) }); }
    createBufferSource() { return this.node('noise', { buffer: null, loop: false }); }
    createBiquadFilter() { return this.node('filter', { frequency: param(350), Q: param(1), type: 'lowpass' }); }
    createStereoPanner() { return this.node('panner', { pan: param(0) }); }
    createDynamicsCompressor() {
      return this.node('compressor', {
        threshold: param(-24), knee: param(30), ratio: param(12), attack: param(0.003), release: param(0.25),
      });
    }
    createBuffer(channels, length) {
      this.buffers = (this.buffers || 0) + 1;
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    }
    resume() { this.resumed++; return Promise.resolve(); }
    close() { this.closed++; this.state = 'closed'; return Promise.resolve(); }
  }
  return { AudioContext, contexts };
}

const sources = (c) => c.nodes.filter((n) => n.kind === 'osc' || n.kind === 'noise');
const oscillators = (nodes) => nodes.filter((n) => n.kind === 'osc');
const firstPitch = (osc) => osc.frequency.calls[0][1];

// Every node a source's signal passes through on its way out.
function path(node, seen = []) {
  for (const next of node.to) {
    if (seen.includes(next)) continue;
    seen.push(next);
    if (next.to) path(next, seen);
  }
  return seen;
}

// The loudest envelope peak among the gains a sound made (its bus gain has no envelope).
function peakOf(nodes) {
  const peaks = nodes
    .filter((n) => n.kind === 'gain')
    .flatMap((n) => n.gain.calls.filter((call) => call[0] === 'lin').map((call) => call[1]));
  return peaks.length ? Math.max(...peaks) : 0;
}

// Plays one sound on a quiet context and returns the nodes it made.
function play(audio, c, name, arg) {
  c.currentTime += 5;
  const from = c.nodes.length;
  audio[name](arg);
  return c.nodes.slice(from);
}

function started() {
  const { AudioContext, contexts } = fakeAudio();
  const audio = load({ AudioContext });
  audio.unlock();
  return { audio, c: contexts[0], contexts, AudioContext };
}

describe('Midnight Runner audio', () => {
  it('has every method of the contract', () => {
    const audio = load({});
    for (const m of METHODS) expect(typeof audio[m], m).toBe('function');
    expect(Object.keys(audio).sort()).toEqual([...METHODS].sort());
  });

  it('is safe with no AudioContext at all, whatever it is given', () => {
    const audio = load({});
    const odd = [undefined, null, 0, 7, -1, Number.NaN, 'x', true, [], {}, { bot: 'yes', pan: 'left', combo: {}, index: -9 },
      { bot: true, pan: -1, combo: 30, high: true, index: 4 }];
    for (let round = 0; round < 2; round++) {
      for (const m of METHODS) {
        expect(() => audio[m](), m).not.toThrow();
        for (const arg of odd) expect(() => audio[m](arg), m).not.toThrow();
      }
    }
  });

  it('survives an AudioContext that cannot be built, or one that breaks', () => {
    const audio = load({ AudioContext: function () { throw new Error('no audio device'); } });
    for (const m of METHODS) expect(() => audio[m]({ pan: 1 }), m).not.toThrow();

    const { AudioContext } = fakeAudio();
    AudioContext.prototype.createOscillator = () => { throw new Error('out of nodes'); };
    AudioContext.prototype.createBufferSource = () => { throw new Error('out of nodes'); };
    const broken = load({ AudioContext });
    for (const m of METHODS) expect(() => broken[m](0.5), m).not.toThrow();
  });

  it('takes odd arguments with a live context too', () => {
    const { audio } = started();
    for (const m of METHODS) {
      for (const arg of [undefined, null, 3, 'x', true, [], { pan: Number.NaN, combo: Infinity, index: 99 }]) {
        expect(() => audio[m](arg), m).not.toThrow();
      }
    }
  });

  it('creates no context at load, and none while muted', () => {
    const { AudioContext, contexts } = fakeAudio();
    const audio = load({ AudioContext });
    expect(contexts).toHaveLength(0);
    audio.setMuted(true);
    for (const m of SOUNDS) audio[m]();
    audio.wind(1);
    audio.unlock();
    audio.stop();
    expect(contexts).toHaveLength(0);
    audio.setMuted(false);
    expect(contexts).toHaveLength(0);
    audio.jump();
    expect(contexts).toHaveLength(1);
    expect(sources(contexts[0])).toHaveLength(2);
  });

  it('turns the master gain down at once on mute and plays nothing new', () => {
    const { audio, c } = started();
    audio.jump();
    const before = c.nodes.length;
    const master = c.nodes.find((n) => n.kind === 'gain');
    audio.setMuted(true);
    const down = master.gain.calls.at(-1);
    expect(down[0]).toBe('target');
    expect(down[1]).toBe(0);
    expect(down[3] * 4).toBeLessThanOrEqual(0.03); // four time constants: under 2 % left
    for (const m of SOUNDS) audio[m]({ pan: 0.5 });
    expect(c.nodes.length).toBe(before);
    audio.setMuted(false);
    expect(master.gain.calls.at(-1).slice(0, 2)).toEqual(['target', 0.9]);
    audio.hit();
    expect(c.nodes.length).toBeGreaterThan(before);
  });

  it('routes every source through one master gain and the limiter', () => {
    const { audio, c, contexts } = started();
    let pan = -1;
    for (const m of SOUNDS) {
      audio[m]({ pan, combo: 7, high: true, index: 3 });
      pan = -pan;
      c.currentTime += 2;
    }
    audio.wind(1);
    expect(contexts).toHaveLength(1);
    const limiters = c.nodes.filter((n) => n.kind === 'compressor');
    expect(limiters).toHaveLength(1);
    expect(limiters[0].threshold.value).toBe(-14);
    expect(limiters[0].knee.value).toBe(6);
    expect(limiters[0].ratio.value).toBe(6);
    expect(limiters[0].attack.value).toBe(0.003);
    expect(limiters[0].release.value).toBe(0.12);
    expect(limiters[0].to).toEqual([c.destination]);
    const master = c.nodes.find((n) => n.to.includes(limiters[0]));
    expect(master.kind).toBe('gain');
    expect(master.gain.value).toBe(0.9);
    expect(c.nodes.filter((n) => n.to.includes(c.destination))).toEqual([limiters[0]]);
    expect(c.nodes.filter((n) => n.kind === 'delay')).toHaveLength(1);   // one echo for all of them
    expect(c.waves).toBe(4);                                            // each instrument is made once
    expect(sources(c).length).toBeGreaterThanOrEqual(SOUNDS.length + 1);
    for (const src of sources(c)) {
      const p = path(src);
      expect(p).toContain(master);
      expect(p).toContain(limiters[0]);
      expect(p).toContain(c.destination);
      expect(src.started).not.toBeNull();
    }
    expect(c.buffers).toBe(1); // one noise buffer, shared by every sound and the wind
  });

  it('skips sounds while the context is suspended and asks it to resume', () => {
    const { audio, c } = started();
    c.state = 'suspended';
    const before = c.nodes.length;
    audio.jump();
    expect(c.resumed).toBe(1);
    for (const m of SOUNDS) audio[m]();
    audio.wind(1);
    audio.jet(1);
    expect(c.nodes.length).toBe(before);
    expect(c.resumed).toBeGreaterThan(1);
    c.state = 'running';
    audio.jump();
    expect(sources(c)).toHaveLength(2);
  });

  it('is silent for an AI runner\'s small sounds and plays its big ones at 35 %', () => {
    const { audio, c } = started();
    for (const m of BOT_SILENT) {
      expect(play(audio, c, m, { bot: true }), m).toHaveLength(0);
      expect(play(audio, c, m, { bot: false }).length, m).toBeGreaterThan(0);
      expect(play(audio, c, m, { bot: 1 }).length, m).toBeGreaterThan(0); // only `true` is a bot
    }
    for (const m of BOT_QUIET) {
      const person = peakOf(play(audio, c, m, {}));
      const bot = peakOf(play(audio, c, m, { bot: true }));
      expect(person, m).toBeGreaterThan(0);
      expect(bot / person, m).toBeCloseTo(0.35, 5);
    }
  });

  it('keeps every voice between 0.03 and 0.2, lane the quietest and hit, knockdown, fanfare the loudest', () => {
    const { audio, c } = started();
    const peaks = {};
    for (const m of SOUNDS) {
      peaks[m] = peakOf(play(audio, c, m, { high: true }));
      expect(peaks[m], m).toBeGreaterThanOrEqual(0.03);
      expect(peaks[m], m).toBeLessThanOrEqual(0.2);
    }
    for (const m of SOUNDS) if (m !== 'lane') expect(peaks[m], m).toBeGreaterThan(peaks.lane);
    const loud = ['hit', 'knockdown', 'fanfare'];
    const rest = Math.max(...SOUNDS.filter((m) => !loud.includes(m)).map((m) => peaks[m]));
    for (const m of loud) expect(peaks[m], m).toBeGreaterThan(rest);
  });

  it('caps the voices so a burst cannot pile up oscillators', () => {
    const { audio, c } = started();
    for (let i = 0; i < 30; i++) audio.jump();
    expect(sources(c)).toHaveLength(14);
    for (let i = 0; i < 200; i++) { audio.respawn(); audio.land(); audio.smash(); audio.tick(); }
    expect(sources(c)).toHaveLength(14);
    audio.hit(); // a sound that must be heard still gets through
    expect(sources(c)).toHaveLength(16);
    for (let i = 0; i < 200; i++) { audio.hit(); audio.count(3); audio.go(); audio.letter(); audio.fanfare(); }
    expect(sources(c).length).toBeLessThanOrEqual(22);
    c.currentTime += 5; // they have all rung out
    const before = sources(c).length;
    audio.jump();
    expect(sources(c)).toHaveLength(before + 2);
  });

  it('rate-limits lane and gem', () => {
    const { audio, c } = started();
    const count = () => sources(c).length;

    audio.gem();
    const oneGem = count();
    expect(oneGem).toBeGreaterThan(0);
    c.currentTime += 0.03;
    audio.gem();
    expect(count()).toBe(oneGem);
    c.currentTime += 0.03;
    audio.gem();
    expect(count()).toBe(oneGem * 2);

    c.currentTime += 1;
    const base = count();
    audio.lane();
    expect(count()).toBe(base + 1);
    c.currentTime += 0.05;
    audio.lane({ pan: 1 });
    expect(count()).toBe(base + 1);
    c.currentTime += 0.05;
    audio.lane();
    expect(count()).toBe(base + 2);

    // An AI runner's lane change does not use up the gate for the people.
    c.currentTime += 1;
    audio.lane({ bot: true });
    audio.lane();
    expect(count()).toBe(base + 3);
  });

  it('counts 3-2-1 upwards: 440, 494, 554 Hz', () => {
    const { audio, c } = started();
    const pitch = (n) => firstPitch(oscillators(play(audio, c, 'count', n))[0]);
    expect(pitch(3)).toBe(440);
    expect(pitch(2)).toBe(494);
    expect(pitch(1)).toBe(554);
    for (const n of [0, 4, -1, undefined, null, 'x', 2.5, {}]) expect(pitch(n)).toBe(440);
    expect(firstPitch(oscillators(play(audio, c, 'go'))[0])).toBeGreaterThan(554);
  });

  it('raises the gem pitch with the combo and adds a note for a high gem', () => {
    const { audio, c } = started();
    const pitch = (combo) => firstPitch(oscillators(play(audio, c, 'gem', { combo }))[0]);
    const base = pitch(0);
    let last = base;
    for (let combo = 1; combo <= 10; combo++) {
      const f = pitch(combo);
      expect(f, `combo ${combo}`).toBeGreaterThan(last);
      last = f;
    }
    expect(pitch(1) / base).toBeCloseTo(2 ** (2 / 12), 5);
    expect(pitch(4) / base).toBeCloseTo(2 ** (9 / 12), 5);
    expect(pitch(5) / base).toBeCloseTo(2, 5);
    // Two octaves up it stays, and dances there: a long run is not one note over and over.
    const top = [1, 2, 3, 4, 5, 6].map(() => pitch(20) / base);
    expect(Math.max(...top)).toBeCloseTo(4, 5);
    expect(Math.min(...top)).toBeGreaterThan(2);
    expect(new Set(top.map((x) => x.toFixed(3))).size).toBe(3);
    expect(pitch(Number.NaN)).toBe(base);
    expect(pitch('7')).toBe(base);

    const notes = (o) => oscillators(play(audio, c, 'gem', o))[0].frequency.calls.filter((call) => call[0] === 'set');
    expect(notes({ combo: 3 })).toHaveLength(1);
    const high = notes({ combo: 3, high: true });
    expect(high).toHaveLength(2);
    expect(high[1][1]).toBeGreaterThan(high[0][1]);
  });

  it('pitches a letter by its index', () => {
    const { audio, c } = started();
    const pitch = (index) => firstPitch(oscillators(play(audio, c, 'letter', { index }))[0]);
    const all = [0, 1, 2, 3, 4].map(pitch);
    for (let i = 1; i < 5; i++) expect(all[i]).toBeGreaterThan(all[i - 1]);
    expect(pitch(99)).toBe(all[4]);
    expect(pitch(-3)).toBe(all[0]);
    expect(pitch(undefined)).toBe(all[0]);
  });

  it('pans by 0.6 of the lane through a StereoPannerNode when there is one, and plays without', () => {
    const { audio, c } = started();
    const panOf = (pan) => play(audio, c, 'jump', { pan }).find((n) => n.kind === 'panner');
    expect(panOf(1).pan.value).toBeCloseTo(0.6, 9);
    expect(panOf(-0.5).pan.value).toBeCloseTo(-0.3, 9);
    expect(panOf(-5).pan.value).toBeCloseTo(-0.6, 9);
    expect(panOf(0)).toBeUndefined();
    expect(panOf('left')).toBeUndefined();

    const plain = fakeAudio();
    delete plain.AudioContext.prototype.createStereoPanner;
    delete plain.AudioContext.prototype.createDynamicsCompressor;
    delete plain.AudioContext.prototype.createDelay;
    delete plain.AudioContext.prototype.createPeriodicWave;
    const bare = load({ webkitAudioContext: plain.AudioContext });
    bare.jump({ pan: 1 });
    const pc = plain.contexts[0];
    expect(sources(pc)).toHaveLength(2);
    expect(oscillators(pc.nodes)[0].type).toBe('triangle');
    expect(path(sources(pc)[0])).toContain(pc.destination);
  });

  it('uses at most seven nodes per sound and releases them when it ends', () => {
    const { audio, c } = started();
    for (const m of SOUNDS) {
      const made = play(audio, c, m, { pan: 0.5, combo: 3, high: true, index: 2 });
      expect(made.length, m).toBeGreaterThan(0);
      expect(made.length, m).toBeLessThanOrEqual(7);
      for (const n of made) if (n.onended) n.onended();
      for (const n of made) expect(n.to, m).toEqual([]);
    }
  });

  it('gives each sound its length', () => {
    const { audio, c } = started();
    const lengthOf = (m) => {
      const made = play(audio, c, m, { high: true });
      return Math.max(...sources({ nodes: made }).map((n) => n.stopped)) - c.currentTime;
    };
    expect(lengthOf('fanfare')).toBeGreaterThan(1.4);
    expect(lengthOf('fanfare')).toBeLessThan(1.6);
    expect(lengthOf('finish')).toBeGreaterThan(0.6);
    expect(lengthOf('finish')).toBeLessThan(0.8);
    expect(lengthOf('knockdown')).toBeGreaterThan(0.65);
    expect(lengthOf('knockdown')).toBeLessThan(0.8);
    expect(lengthOf('sprint')).toBeGreaterThan(0.45);
    expect(lengthOf('sprint')).toBeLessThan(0.6);
    expect(lengthOf('tick')).toBeLessThan(0.07);
    expect(lengthOf('wordComplete')).toBeLessThan(1);
    expect(lengthOf('milestone')).toBeLessThan(0.9);
    expect(lengthOf('power')).toBeLessThan(0.7);
    const long = ['fanfare', 'finish', 'knockdown', 'sprint', 'wordComplete', 'milestone', 'power'];
    for (const m of SOUNDS) if (!long.includes(m)) expect(lengthOf(m), m).toBeLessThan(0.55);

    // knockdown falls, respawn and sprint rise
    const glide = (m) => {
      const calls = oscillators(play(audio, c, m))[0].frequency.calls;
      return calls.at(-1)[1] - calls[0][1];
    };
    expect(glide('knockdown')).toBeLessThan(0);
    expect(glide('respawn')).toBeGreaterThan(0);
    expect(glide('sprint')).toBeGreaterThan(0);
  });

  it('makes one looping wind voice, follows the level and falls silent at 0', () => {
    const { audio, c } = started();
    audio.wind(0);
    expect(c.nodes.filter((n) => n.kind === 'noise')).toHaveLength(0);
    audio.wind(0.5);
    const noises = c.nodes.filter((n) => n.kind === 'noise');
    expect(noises).toHaveLength(1);
    expect(noises[0].loop).toBe(true);
    expect(noises[0].started).not.toBeNull();
    expect(noises[0].stopped).toBeNull();
    const made = c.nodes.length;
    const gain = noises[0].to[0].to[0];
    expect(gain.kind).toBe('gain');
    expect(gain.gain.calls.at(-1).slice(0, 2)).toEqual(['target', 0.015]);
    expect(gain.gain.calls.at(-1)[3] * 3).toBeCloseTo(0.3, 5); // glides in about 0.3 s

    audio.wind(0.5);
    audio.wind(1);
    audio.wind(9);
    expect(c.nodes.length).toBe(made);
    expect(gain.gain.calls.at(-1).slice(0, 2)).toEqual(['target', 0.03]);

    // The wind is not one of the capped voices.
    for (let i = 0; i < 30; i++) audio.respawn();
    expect(oscillators(c.nodes)).toHaveLength(14);

    // wind(0) takes even while muted, so it cannot come back with the sound.
    audio.setMuted(true);
    audio.wind(0);
    expect(gain.gain.calls.at(-1).slice(0, 2)).toEqual(['target', 0]);
    audio.wind('fast');
    expect(gain.gain.calls.at(-1).slice(0, 2)).toEqual(['target', 0]);
    expect(c.nodes.filter((n) => n.kind === 'noise')).toHaveLength(1);
  });

  it('has a roar for the jet of its own, beside the wind', () => {
    const { audio, c } = started();
    audio.jet(0);
    expect(sources(c)).toHaveLength(0);
    audio.wind(1);
    audio.jet(1);
    const [air, roar] = sources(c);
    expect(sources(c)).toHaveLength(2);
    const level = (src) => src.to[0].to[0].gain.calls.at(-1)[1];
    expect(level(roar)).toBeGreaterThan(level(air));
    audio.jet(0);
    expect(level(roar)).toBe(0);
    expect(level(air)).toBeGreaterThan(0);
    audio.jet(1);
    expect(sources(c)).toHaveLength(2);
    audio.stop();
    expect(roar.stopped).toBeLessThanOrEqual(c.currentTime + 0.05 + 1e-9);
  });

  it('gives each pickup its own colour', () => {
    const { audio, c } = started();
    const shape = (what) => JSON.stringify(sources({ nodes: play(audio, c, 'power', { what }) }).map((n) => [n.kind, (n.frequency || { calls: [] }).calls.map((x) => x[1])]));
    const all = ['shield', 'jet', 'magnet'].map(shape);
    expect(new Set(all).size).toBe(3);
    expect(shape('something else')).toBe(shape(undefined));
  });

  it('lets the echo ring after a bright sound and takes it away on stop()', () => {
    const { audio, c } = started();
    const delay = c.nodes.find((n) => n.kind === 'delay');
    const wet = delay.to[0].to[0];
    expect(wet.to).toContain(delay);
    expect(wet.gain.value).toBeLessThan(0.5);             // each round is much weaker: it cannot build up
    expect(path(sources({ nodes: play(audio, c, 'gem') })[0])).toContain(delay);
    expect(path(sources({ nodes: play(audio, c, 'hit') })[0])).not.toContain(delay);
    audio.stop();
    expect(wet.gain.calls.at(-1).slice(0, 2)).toEqual(['target', 0]);
    play(audio, c, 'gem');
    expect(wet.gain.calls.at(-1).slice(0, 2)).toEqual(['target', wet.gain.value]);
  });

  it('stop() silences everything within 50 ms, turns the wind off and keeps the context', () => {
    const { audio, c, contexts } = started();
    c.currentTime = 10;
    audio.fanfare();
    audio.knockdown({ pan: 1 });
    audio.wind(1);
    const before = sources(c);
    const windSrc = before.find((n) => n.kind === 'noise' && n.stopped === null);
    expect(windSrc).toBeDefined();
    audio.stop();
    for (const src of before) expect(src.stopped).toBeLessThanOrEqual(10.05 + 1e-9);
    // every sound's own bus was faded: at least three time constants inside the 50 ms
    const faded = c.nodes.filter((n) => n.kind === 'gain' && n.gain.calls.some((call) => call[0] === 'target' && call[1] === 0));
    expect(faded.length).toBeGreaterThanOrEqual(3); // fanfare, knockdown, wind
    for (const g of faded) expect(g.gain.calls.at(-1)[3] * 3).toBeLessThanOrEqual(0.05);
    expect(c.closed).toBe(0);
    expect(() => audio.stop()).not.toThrow();

    // the cap is free again and the wind can be made anew
    for (const src of before) if (src.onended) src.onended();
    const from = c.nodes.length;
    for (let i = 0; i < 30; i++) audio.respawn();
    expect(oscillators(c.nodes.slice(from))).toHaveLength(14);
    audio.wind(0.5);
    expect(c.nodes.slice(from).filter((n) => n.kind === 'noise')).toHaveLength(1);
    expect(contexts).toHaveLength(1);
  });

  it('closes the context on dispose and makes a new one on the next sound', () => {
    const { audio, contexts } = started();
    audio.jump();
    audio.wind(1);
    const old = sources(contexts[0]);
    audio.dispose();
    for (const src of old) expect(src.stopped).not.toBeNull();
    expect(contexts[0].closed).toBe(1);
    audio.dispose();
    audio.stop();
    audio.wind(0);
    audio.setMuted(false);
    expect(contexts[0].closed).toBe(1);
    expect(contexts).toHaveLength(1);
    audio.jump();
    expect(contexts).toHaveLength(2);
    expect(sources(contexts[1])).toHaveLength(2);
    audio.gem(); // the rate limit did not carry over from the old context's clock
    expect(sources(contexts[1])).toHaveLength(4);
    audio.wind(1);
    expect(contexts[1].buffers).toBe(1);
  });

  it('reads nothing but window and uses no harsh waveform', () => {
    expect(source).not.toMatch(/\bSH\.|document\.|navigator\.|localStorage|setInterval|setTimeout/);
    expect(source).not.toMatch(/sawtooth|square/);
    expect(source).toMatch(/Midnight Runner/);
    expect(source).not.toMatch(/After Hours|synthwave/i);
  });
});
