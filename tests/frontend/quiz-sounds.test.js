import { describe, it, expect, vi, afterEach } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const NAMES = ['lock', 'tick', 'drum', 'wrong', 'right', 'points', 'climb', 'streak', 'final', 'freeze', 'pop', 'podium', 'winner'];
const wav = name => new URL(`public/quiz/sounds/${name}.wav`, root);
const settle = () => new Promise(r => setTimeout(r));

/** The TV page: the real card-sounds.js on a Web Audio that only writes down what it is asked. */
function page({ broken = [], cards = true, wait = () => {} } = {}) {
  const started = [], fetched = [];
  class AudioContext {
    constructor() { this.currentTime = 1; this.state = 'running'; this.destination = {}; }
    createWaveShaper() { return { connect() {} }; }
    createGain() { return { gain: { value: 1, setTargetAtTime() {} }, connect(to) { this.to = to; }, disconnect() {} }; }
    createBufferSource() { return { playbackRate: { value: 1 }, connect(to) { this.to = to; }, start() { started.push(this); }, stop() {} }; }
    async decodeAudioData(b) { return { name: b }; }
  }
  const clock = { now: 1000 };
  const context = {
    AudioContext, Math, console: { warn() {} }, Date: { now: () => clock.now },
    fetch: vi.fn(async url => { fetched.push(url); await wait(url); return { ok: !broken.some(n => url.includes(n)), arrayBuffer: async () => url }; }),
  };
  context.window = context;
  runInNewContext((cards ? read('public/js/card-sounds.js') : '') + '\n' + read('public/js/quiz-sounds.js'), context);
  const pass = ms => { clock.now += ms; if (context.audio?.ctx) context.audio.ctx.currentTime += ms / 1000; };
  const quizFetches = () => fetched.filter(u => u.startsWith('/quiz/'));
  return { play: context.SH.quizSound, audio: context.audio, started, quizFetches, fetched, pass, played: () => started.map(s => s.buffer.name) };
}

function samples(name) {
  const b = readFileSync(wav(name));
  expect(b.toString('latin1', 36, 40)).toBe('data');
  const data = Array.from({ length: b.readUInt32LE(40) / 2 }, (_, i) => b.readInt16LE(44 + i * 2) / 32768);
  let sum = 0, most = 0;
  data.forEach((v, i) => { sum += v * v - (i >= 1600 ? data[i - 1600] ** 2 : 0); most = Math.max(most, sum / 1600); });
  return { data, form: [b.readUInt16LE(20), b.readUInt16LE(22), b.readUInt32LE(24), b.readUInt16LE(34)], loud: 10 * Math.log10(most) };
}

describe('Quiz sound files', () => {
  it('has exactly one file for every name, under 500 kB together', () => {
    expect(readdirSync(new URL('public/quiz/sounds/', root)).sort()).toEqual(NAMES.map(n => n + '.wav').sort());
    expect(NAMES.reduce((sum, n) => sum + statSync(wav(n)).size, 0)).toBeLessThan(500000);
    expect(existsSync(new URL('scripts/quiz-sounds.py', root))).toBe(true);
  });

  it.each(NAMES)('%s is mono 16 bit 32 kHz, at the level of the card sounds, and ends in silence', name => {
    const s = samples(name);
    expect(s.form).toEqual([1, 1, 32000, 16]);
    expect(s.loud).toBeGreaterThan(-42);
    expect(s.loud).toBeLessThan(-26);
    expect(s.data.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeLessThan(0.25);
    expect(Math.abs(s.data[0])).toBeLessThan(0.002);
    expect(Math.max(...s.data.slice(-20).map(Math.abs))).toBeLessThan(0.002);
  });
});

describe('SH.quizSound', () => {
  afterEach(() => vi.restoreAllMocks());

  it('loads nothing until a quiz asks, then every file once', async () => {
    const { play, audio, quizFetches, fetched } = page();
    audio.init();
    await settle();
    expect(quizFetches()).toHaveLength(0);
    const cards = fetched.length;
    play.load();
    play.load();
    await settle();
    play('lock');
    expect(quizFetches().sort()).toEqual(NAMES.map(n => `/quiz/sounds/${n}.wav`).sort());
    expect(fetched.length - cards).toBe(NAMES.length);   // and nothing was asked of /cards
  });

  it('plays the first sound when its file is quick, and leaves it out when it is slow', async () => {
    const quick = page();
    quick.play('right');
    await settle();
    expect(quick.played()).toEqual(['/quiz/sounds/right.wav']);
    const slow = page();
    slow.play('right');
    slow.pass(400);
    await settle();
    expect(slow.played()).toEqual([]);
  });

  /** A page where lock.wav comes when arrive() is called, and no other file ever does. */
  function lockOnTheWay() {
    let arrive;
    const file = new Promise(r => { arrive = r; });
    return { ...page({ wait: url => (url.endsWith('/lock.wav') ? file : new Promise(() => {})) }), arrive };
  }

  it('plays a sound asked for while its file is loading, without waiting for the other files', async () => {
    const { play, played, quizFetches, pass, arrive } = lockOnTheWay();
    play.load();
    pass(50);
    play('lock');
    await settle();
    expect(played()).toEqual([]);
    pass(50);
    arrive();
    await settle();
    expect(played()).toEqual(['/quiz/sounds/lock.wav']);
    expect(quizFetches().sort()).toEqual(NAMES.map(n => `/quiz/sounds/${n}.wav`).sort());   // each one once
  });

  it('leaves out a sound asked for while loading when its file comes too late', async () => {
    const { play, played, pass, arrive } = lockOnTheWay();
    play.load();
    pass(50);
    play('lock');
    pass(300);
    arrive();
    await settle();
    expect(played()).toEqual([]);
    play('lock');   // the file is there now
    expect(played()).toEqual(['/quiz/sounds/lock.wav']);
  });

  it('thins out many answers at once', async () => {
    const { play, started, pass } = page();
    play.load();
    await settle();
    for (let i = 0; i < 20; i++) { play('lock'); pass(20); }
    expect(started.length).toBeGreaterThanOrEqual(3);
    expect(started.length).toBeLessThanOrEqual(4);
  });

  it('lets the podium sound for each of its steps', async () => {
    const { play, started, pass } = page();
    play.load();
    await settle();
    for (let i = 0; i < 3; i++) { play('podium'); pass(600); }
    expect(started).toHaveLength(3);
  });

  it('is muted and comes back as host.html does it', async () => {
    const { play, audio, started, pass } = page();
    play.load();
    await settle();
    audio._origPlay = audio._origPlay || audio.play;
    audio.play = () => {};
    play('final');
    expect(started).toHaveLength(0);
    pass(2000);
    audio.play = audio._origPlay;
    play('final');
    expect(started).toHaveLength(1);
  });

  it('is silent for an unknown name, a missing file, and a page without card sounds', async () => {
    const { play, started, quizFetches, pass } = page({ broken: ['drum'] });
    for (const name of ['nothing', undefined, 'toString']) expect(() => play(name)).not.toThrow();
    expect(quizFetches()).toHaveLength(0);
    for (let i = 0; i < 6; i++) { play('drum'); pass(1000); await settle(); }
    expect(started).toHaveLength(0);
    expect(quizFetches().filter(u => u.includes('drum'))).toHaveLength(3);
    const phone = page({ cards: false });
    expect(() => { phone.play('lock'); phone.play.load(); }).not.toThrow();
  });

  it('does not throw where there is no Web Audio', () => {
    const { play, audio } = page();
    audio.init = () => { throw new Error('none'); };
    expect(() => { play('lock'); play.load(); }).not.toThrow();
  });
});
