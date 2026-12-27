import { describe, it, expect } from 'vitest';
import defineGame from './index.js';
import { MAX_LIE, MIN_OPTIONS, plain, isTruth } from './rules.js';
import { FACTS } from './facts.js';
import { FACTS_SV } from './facts-sv.js';
import { defaultSdk, createTestGame, act, viewFor, isOver, manifestProblem } from '../_sdk/index.js';

const manifest = defineGame(defaultSdk);
const tick = game => act(game, 'timerExpired', undefined, { phase: game.state.phase }).game;
const start = (players = ['a', 'b', 'c'], config = {}) => tick(createTestGame(manifest, players, { seed: 7, rounds: 2, ...config }));
const fact = game => game.state.schedule[game.state.round - 1].fact;
const lies = (game, map) => Object.entries(map).reduce((g, [id, text]) => act(g, 'lie', id, { text }).game, game);
const at = (game, test) => game.state.options.findIndex(test);

describe('bluff quiz', () => {
  it('has a valid, hidden manifest', () => {
    expect(manifestProblem(manifest, 'quiz-bluff')).toBeNull();
    expect(manifest.hidden).toBe(true);
  });

  it('has facts with one gap, and fakes that are neither true nor doubled', () => {
    expect(FACTS.length).toBeGreaterThanOrEqual(50);
    expect(new Set(FACTS.map(f => f.text)).size).toBe(FACTS.length);
    expect(FACTS_SV.length).toBeGreaterThanOrEqual(45);
    expect(new Set(FACTS_SV.map(f => f.text)).size).toBe(FACTS_SV.length);
    for (const f of [...FACTS, ...FACTS_SV]) {
      expect(f.text.split('____'), f.text).toHaveLength(2);
      expect(f.truth.length).toBeLessThanOrEqual(MAX_LIE);
      expect(new Set(f.fakes.map(plain)).size, f.text).toBe(3);
      expect(f.fakes.some(t => isTruth(f, t)), f.text).toBe(false);
    }
  });

  it('plays Swedish facts in a Swedish room', () => {
    expect(FACTS_SV).toContain(fact(start(undefined, { language: 'sv' })));
    expect(FACTS).toContain(fact(start(undefined, { language: 'en' })));
    expect(isTruth(FACTS_SV[0], 'En enhörning')).toBe(true);
  });

  it('sees through capitals, articles, accents and plurals, but keeps short words apart', () => {
    expect(plain('  The Unicorns! ')).toBe(plain('unicorn'));
    expect(plain('Crème')).toBe('creme');
    expect(plain('gas')).toBe('gas');
    expect(plain('a')).toBe('a');
    expect(plain('!!!')).toBe('');
  });

  it('refuses the truth, an empty lie and a stranger, and trims a long one', () => {
    const g = start();
    const truth = act(g, 'lie', 'a', { text: 'the ' + fact(g).truth.toUpperCase() });
    expect(truth.events[0].type).toBe('error');
    expect(JSON.stringify(truth.events)).not.toContain(fact(g).truth);
    expect(truth.game.state.lies).toEqual({});
    for (const text of ['', '  ', '?!', null, 7, {}]) expect(act(g, 'lie', 'a', { text }).game.state.lies).toEqual({});
    expect(act(g, 'lie', 'zed', { text: 'hello' }).game.state.lies).toEqual({});
    expect(lies(g, { a: 'x'.repeat(200) }).state.lies.a).toHaveLength(MAX_LIE);
  });

  it('keeps the truth, the authors and other lies secret until the reveal', () => {
    let g = lies(start(), { a: 'my fine lie' });
    for (const seen of [manifest.hostView(g.state), viewFor(g, 'b')]) {
      expect(JSON.stringify(seen)).not.toContain('my fine lie');
      expect(JSON.stringify(seen)).not.toContain(fact(g).truth);
      expect(seen.done).toEqual(['a']);
    }
    expect(viewFor(g, 'a').myLie).toBe('my fine lie');
    g = lies(g, { b: 'second lie', c: 'third lie' });
    expect(g.state.phase).toBe('pick');
    for (const seen of [manifest.hostView(g.state), viewFor(g, 'b')]) {
      expect(seen.options).toHaveLength(4);
      for (const o of seen.options) expect(Object.keys(o)).toEqual(['text']);
    }
    expect(g.state.options[viewFor(g, 'b').myOption].text).toBe('second lie');
  });

  it('merges equal lies and fills up with our own fakes', () => {
    const g = lies(start(), { a: 'Big Dog', b: 'the big dogs', c: 'something' });
    expect(g.state.options).toHaveLength(MIN_OPTIONS);
    expect(g.state.options.find(o => o.authors.length === 2).authors).toEqual(['a', 'b']);
    expect(g.state.options.filter(o => o.truth)).toHaveLength(1);
    expect(tick(start()).state.options).toHaveLength(MIN_OPTIONS);
  });

  it('gives points for the truth and for fooling others, never for your own lie', () => {
    let g = lies(start(), { a: 'lie one', b: 'lie two', c: 'lie three' });
    const mine = at(g, o => o.authors.includes('a'));
    expect(act(g, 'pick', 'a', { option: mine }).events[0].type).toBe('error');
    for (const option of [-1, 99, '0', null, 1.5]) expect(act(g, 'pick', 'a', { option }).game.state.picks).toEqual({});
    g = act(g, 'pick', 'a', { option: at(g, o => o.truth) }).game;
    g = act(g, 'pick', 'b', { option: mine }).game;
    expect(manifest.hostView(g.state)).toMatchObject({ phase: 'pick', done: ['a', 'b'] });
    g = act(g, 'pick', 'c', { option: mine }).game;
    expect(g.state).toMatchObject({ phase: 'reveal', gained: { a: 4, b: 0, c: 0 } });
    expect(manifest.hostView(g.state).options[mine]).toMatchObject({ authors: ['a'], pickedBy: ['b', 'c'] });
  });

  it('runs on the clock alone and ends with the scores', () => {
    let g = start();
    for (let i = 0; i < 3; i++) g = tick(g);
    expect(g.state).toMatchObject({ round: 2, phase: 'write', lies: {} });
    for (let i = 0; i < 3; i++) g = tick(g);
    expect(isOver(g)).toEqual({ winner: null, scores: { a: 0, b: 0, c: 0 } });
  });
});
