import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const root = new URL('../../', import.meta.url);
const source = readFileSync(new URL('public/js/card-sounds.js', root), 'utf8');
const wav = name => new URL(`public/cards/sounds/${name}.wav`, root);
const TODAY = ['draw', 'place', 'deck_redraw', 'win'];
const NEW = ['deal', 'flip', 'shuffle', 'chip', 'chips', 'burn', 'knock', 'allin', 'bigwin', 'turn'];

/** The page with a Web Audio that only writes down what it is asked to do. */
async function page(extra = {}, missing = []) {
  const started = [];
  class AudioContext {
    constructor() { this.currentTime = 1; this.state = 'running'; this.resume = async () => { this.woken = true; }; this.destination = { is: 'speakers' }; }
    createWaveShaper() { return { connect(to) { this.to = to; } }; }
    createGain() {
      return {
        gain: { value: 1, setTargetAtTime(v) { this.target = v; } },
        connect(to) { this.to = to; }, disconnect() { this.off = true; },
      };
    }
    createBufferSource() {
      return {
        playbackRate: { value: 1 }, connect(to) { this.to = to; }, start() { started.push(this); },
        stop() { this.stopped = true; },
      };
    }
    async decodeAudioData(b) { if (b == null) throw new Error('no sound'); return { name: b }; }
  }
  const context = {
    window: { AudioContext }, Math, console: { warn() {} },
    fetch: async url => ({ arrayBuffer: async () => { const n = url.match(/(\w+)\.wav$/)[1]; return missing.includes(n) ? null : n; } }),
    ...extra,
  };
  runInNewContext(source, context);
  const { audio } = context;
  audio.init();
  await new Promise(r => setTimeout(r));
  return { audio, started, context };
}

function read(name) {
  const b = readFileSync(wav(name));
  let at = 12, rate, data, form;
  while (at + 8 <= b.length) {
    const id = b.toString('latin1', at, at + 4), size = b.readUInt32LE(at + 4);
    if (id === 'fmt ') { form = [b.readUInt16LE(at + 8), b.readUInt16LE(at + 10), b.readUInt16LE(at + 22)]; rate = b.readUInt32LE(at + 12); }
    if (id === 'data') data = Array.from({ length: Math.floor(Math.min(size, b.length - at - 8) / 2) }, (_, i) => b.readInt16LE(at + 8 + i * 2) / 32768);
    at += 8 + size + (size % 2);
  }
  const n = Math.round(rate * 0.05);
  let sum = 0, most = 0;
  data.forEach((v, i) => { sum += v * v - (i >= n ? data[i - n] ** 2 : 0); most = Math.max(most, sum / n); });
  const peak = data.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return { data, form, peak, seconds: data.length / rate, start: data.findIndex(v => Math.abs(v) > peak * 0.1) / rate, loud: 10 * Math.log10(most) };
}

describe('Card sound files', () => {
  it('has a file for every name, the new ones under 400 kB together', async () => {
    const { audio } = await page();
    expect(Object.keys(audio.buffers).sort()).toEqual([...TODAY, ...NEW].sort());
    [...TODAY, ...NEW].forEach(n => expect(existsSync(wav(n)), n).toBe(true));
    expect(NEW.reduce((s, n) => s + statSync(wav(n)).size, 0)).toBeLessThan(400000);
  });

  it.each(NEW)('%s starts at once, is short, as quiet as today\'s and ends in silence', name => {
    const s = read(name);
    expect(s.form).toEqual([1, 1, 16]);
    expect(s.start).toBeLessThan(0.07);
    expect(s.seconds).toBeLessThan(1.5);
    expect(s.peak).toBeLessThan(0.25);
    expect(s.loud).toBeGreaterThan(-42);
    expect(s.loud).toBeLessThan(read('win').loud + 2);
    expect(Math.abs(s.data[0])).toBeLessThan(0.002);
    expect(Math.max(...s.data.slice(-20).map(Math.abs))).toBeLessThan(0.002);
  });
});

describe('audio.play', () => {
  it('is silent without Web Audio, for an unknown name and for a file that did not load', async () => {
    const { audio, started } = await page({}, ['burn']);
    expect(() => { audio.play('nothing'); audio.play('burn'); }).not.toThrow();
    const cold = {};
    runInNewContext(source, cold);
    expect(() => cold.audio.play('draw')).not.toThrow();
    expect(started).toHaveLength(0);
  });

  it('starts itself on a TV that nobody touches, and saves nothing up while it is asleep', async () => {
    const { audio, started } = await page();
    audio.ctx.state = 'suspended';
    audio.play('win');
    expect(audio.ctx.woken).toBe(true);
    expect(started).toHaveLength(0);
    audio.ctx = null;
    audio.buffers = {};
    audio.play('win');
    await new Promise(r => setTimeout(r));
    audio.play('win');
    expect(started).toHaveLength(1);
  });

  it('plays repeats a little differently, but keeps a tune in tune', async () => {
    const { audio, started } = await page();
    for (let i = 0; i < 12; i++) { audio.ctx.currentTime += 1; audio.play('deal'); started.at(-1).onended(); }
    const rates = started.map(s => s.playbackRate.value);
    expect(new Set(rates).size).toBeGreaterThan(6);
    rates.forEach(r => expect(Math.abs(r - 1)).toBeLessThanOrEqual(0.07));
    audio.play('win');
    expect(started.at(-1).playbackRate.value).toBe(1);
    expect(started.at(-1).to.gain.value).toBe(1);
  });

  it('plays one sound when the same is asked for twice at once', async () => {
    const { audio, started } = await page();
    audio.play('place'); audio.play('place'); audio.play('chip');
    expect(started).toHaveLength(2);
    audio.ctx.currentTime += 0.05;
    audio.play('place');
    expect(started).toHaveLength(3);
    audio.play('win');
    audio.ctx.currentTime += 0.9;
    audio.play('win');
    expect(started).toHaveLength(4);
  });

  it('plays only a few at once and never cuts off a big moment', async () => {
    const { audio, started } = await page();
    const next = n => { audio.ctx.currentTime += 0.04; audio.play(n); };
    next('bigwin');
    for (let i = 0; i < 9; i++) next('chip');
    expect(audio.voices).toHaveLength(audio.MOST);
    expect(started[0].stopped).toBeUndefined();
    expect(started[1].stopped).toBe(true);
    started.forEach(s => s.onended());
    expect(audio.voices).toHaveLength(0);
  });

  it('is quieter while the story is read, and as before after it', async () => {
    const storyAudio = { paused: false, ended: false };
    const { audio, started } = await page({ storyAudio });
    audio.play('win');
    expect(started[0].to.gain.value).toBe(0.4);
    storyAudio.paused = true;
    audio.ctx.currentTime += 1.1;
    audio.play('win');
    expect(started[1].to.gain.value).toBe(1);
  });

  it('goes through a limiter that leaves one sound alone and never clips', async () => {
    const { audio, started } = await page();
    audio.play('win');
    expect(started[0].to.to).toBe(audio.out);
    const at = x => audio.out.curve[Math.round((x + 1) * 1024)];
    expect(at(0)).toBe(0);
    expect(at(0.25)).toBeCloseTo(0.25);
    expect(at(-0.5)).toBeCloseTo(-0.5);
    expect(at(1)).toBeLessThan(0.9);
    expect(at(1)).toBeGreaterThan(at(0.75));
  });

  it('is muted and comes back as host.html does it', async () => {
    const { audio, started } = await page();
    audio._origPlay = audio._origPlay || audio.play;
    audio.play = () => {};
    audio.play('win');
    expect(started).toHaveLength(0);
    audio.play = audio._origPlay;
    audio.play('win');
    expect(started).toHaveLength(1);
  });
});
