import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = name => readFileSync(new URL(`./client/lib/${name}`, import.meta.url), 'utf8');
const window = {};
new Function('window', read('sounds.js'))(window);
const { BAKE, bake } = window.SH_TENNIS_SOUNDS.kitchen();
const audio = read('audio.js');
const LOOPS = ['clap', 'hush', 'talk', 'stadium', 'seaside', 'city'];

describe('tennis sounds', () => {
  it('has every sound that audio.js asks for', () => {
    const lists = [...audio.matchAll(/const (?:BALL|SIGNS|EVENT) = \[(.*?)\]/g)].map(m => m[1]).join(',') + [...audio.matchAll(/(?:play|loop|source)\('(\w+)'/g)].map(m => `'${m[1]}'`).join(',');
    const names = [...lists.matchAll(/'(\w+)'/g)].map(m => m[1]);
    expect(names.length).toBeGreaterThan(30);
    expect(names.filter(n => !BAKE[n])).toEqual([]);
  });

  it('makes sounds that are whole, not too loud, and start and end in silence', () => {
    for (const name of Object.keys(BAKE)) {
      const { data } = bake(name);
      let top = 0;
      for (const v of data) { if (!Number.isFinite(v)) throw new Error(`${name} is broken`); top = Math.max(top, Math.abs(v)); }
      expect(top, name).toBeGreaterThan(0.2);
      expect(top, name).toBeLessThanOrEqual(0.901);
      if (LOOPS.includes(name)) expect(Math.abs(data[0] - data[data.length - 1]), name).toBeLessThan(0.25);
      else expect(Math.abs(data[0]) + Math.abs(data[data.length - 1]), name).toBeLessThan(0.01);
    }
  }, 30000);

  it('can be sent to a worker as text', () => {
    const { bake: again } = new Function(`return (${window.SH_TENNIS_SOUNDS.kitchen})()`)();
    expect(again('pock1').data.length).toBeGreaterThan(1000);
  });

  /** How loud the loudest 40 ms are to the ear, in dB: deep tones count for less. */
  function loudness(name) {
    const { data, rate } = bake(name), n = Math.round(rate * 0.04), k = 1 - Math.exp(-Math.PI * 2 * 420 / rate), ear = [];
    let low = 0, sum = 0, most = 0;
    data.forEach((v, i) => { low += (v - low) * k; ear.push((v - low) ** 2); sum += ear[i] - (i >= n ? ear[i - n] : 0); most = Math.max(most, sum / n); });
    return 10 * Math.log10(most);
  }

  it('makes all hits equally loud, so that only audio.js decides how loud a stroke is', () => {
    const all = ['pock0', 'pock1', 'pock2', 'lob', 'volley', 'smash', 'frame', 'hard', 'clay'].map(loudness);
    expect(Math.max(...all) - Math.min(...all)).toBeLessThan(1.5);
  });

  // --- audio.js against a stand-in for WebAudio that counts what is connected
  function rig() {
    const open = new Set(), played = [];
    const param = () => ({ value: 0, setValueAtTime() {}, setTargetAtTime(v) { this.value = v; }, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
    const node = more => { const n = { gain: param(), pan: param(), playbackRate: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect(to) { open.add(n); n.to = to; return to; }, disconnect() { open.delete(n); }, ...more }; return n; };
    class Ctx {
      constructor() { this.state = 'running'; this.currentTime = 1; this.destination = {}; }
      resume() { return Promise.resolve(); } suspend() { return Promise.resolve(); }
      createGain() { return node(); } createStereoPanner() { return node(); } createWaveShaper() { return node(); } createDynamicsCompressor() { return node(); }
      createBuffer(_c, length, rate) { return { length, duration: length / rate, getChannelData: () => ({ set() {} }) }; }
      createBufferSource() { const s = node({ start() { played.push(s); }, stop() { s.stopped = true; } }); return s; }
    }
    const win = { AudioContext: Ctx, SH_TENNIS_SOUNDS: { kitchen: () => ({ bake: () => ({ data: new Float32Array(8), rate: 16000 }) }) } };
    const later = [], timer = fn => { later.push(fn); return later.length; };
    new Function('window', 'setTimeout', 'clearTimeout', 'Worker', audio)(win, timer, () => {}, undefined);
    const A = win.SH_TENNIS_AUDIO;
    const settle = () => { for (let i = 0; i < 200 && A.stats().wanted; i++) later.splice(0).forEach(fn => fn()); };
    return { A, open, played, settle, loudOf: fn => { played.length = 0; fn(); return Math.max(...played.map(s => s.to.gain.value)); }, end: () => played.splice(0).forEach(s => s.onended()) };
  }

  it('spreads strokes over about 8 dB, from a touch to a smash', () => {
    const { A, settle, loudOf } = rig(), db = (a, b) => 20 * Math.log10(a / b), as = (kind, power) => loudOf(() => A.hit({ kind, power, clean: 0.8 }));
    A.wake();
    settle();
    const soft = as('drop', 0.1), row = [soft, as('flat', 0.2), as('flat', 0.6), as('flat', 1), as('smash', 1)];
    expect(db(row[4], soft)).toBeGreaterThan(7);
    expect(db(row[4], soft)).toBeLessThan(9);
    for (let i = 1; i < row.length; i++) expect(row[i]).toBeGreaterThan(row[i - 1]);
  });

  it('leaves the crack of a hit to the phone that made it, and a ball hit again to nobody', () => {
    const { A, settle, played, loudOf } = rig();
    A.place('stadium');
    settle();
    const alone = loudOf(() => A.hit({ kind: 'flat', power: 0.6, clean: 0.8 })), shared = loudOf(() => A.hit({ kind: 'flat', power: 0.6, clean: 0.8, phone: true }));
    expect(shared).toBeLessThan(alone);
    played.length = 0;
    A.hit({ kind: 'flat', power: 1, again: true });
    expect(played).toHaveLength(0);
  });

  it('lets go of every sound that has ended, however long the match', () => {
    const { A, settle, open, end } = rig();
    A.place('seaside');
    settle();
    A.rally(0);
    const some = () => { for (let n = 1; n < 12; n++) { A.hit({ kind: 'topspin', power: 0.6, spin: 0.7, clean: 1 }); A.bounce('clay', 15, { x: 1, z: 2 }); A.rally(n); } A.net(); A.crowd(1); A.point(true); A.rally(0); };
    some();
    end();
    const before = open.size;
    for (let i = 0; i < 20; i++) { some(); end(); }
    expect(open.size).toBe(before);
    A.stop();
    expect(A.stats().beds).toBe(0);
  });

  it('starts the place when it is chosen while the sound is off and turned on later', () => {
    const { A, settle } = rig();
    A.setMuted(true);
    A.place('city');
    expect(A.stats().state).toBe('none');
    A.setMuted(false);
    settle();
    expect(A.stats().beds).toBe(2);
  });
});
