import { describe, it, expect } from 'vitest';
import defineGame from './index.js';
import { MAX_LIE, MIN_OPTIONS, showPlan, plain, isTruth } from './rules.js';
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

  it('takes the number of rounds from the lobby, and 5 when it is nonsense', () => {
    const rounds = value => createTestGame(manifest, ['a', 'b'], { rounds: value }).state.rounds;
    expect([3, 5, 8].map(rounds)).toEqual([3, 5, 8]);
    expect([undefined, null, 0, -3, 1e9, 2.5, '8', [], {}].map(rounds)).toEqual(Array(9).fill(5));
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
    expect(isOver(g)).toEqual({ winner: null, scores: { a: 0, b: 0, c: 0 }, awards: [], totalRounds: 2 });
  });

  /** A round where a and b fall for c's lie and c finds the truth. */
  const played = g => {
    g = lies(g, { a: 'lie one', b: 'lie two', c: 'lie three' });
    const cs = at(g, o => o.authors.includes('c'));
    for (const id of ['a', 'b']) g = act(g, 'pick', id, { option: cs }).game;
    return act(g, 'pick', 'c', { option: at(g, o => o.truth) }).game;
  };

  it('lets everybody vote for the funniest lie of another player, during the reveal only', () => {
    let g = lies(start(), { a: 'lie one', b: 'lie two', c: 'lie three' });
    const of = id => at(g, o => o.authors.includes(id));
    expect(act(g, 'laugh', 'a', { option: of('b') }).game.state.laughs).toEqual({});
    g = tick(g);
    for (const option of [of('a'), at(g, o => o.truth), -1, 99, '1', null, 0.5]) {
      expect(act(g, 'laugh', 'a', { option }).game.state.laughs).toEqual({});
    }
    expect(act(g, 'laugh', 'zed', { option: of('b') }).game.state.laughs).toEqual({});
    const scores = g.state.scores;
    g = act(g, 'laugh', 'a', { option: of('b') }).game;
    g = act(g, 'laugh', 'a', { option: of('c') }).game;
    g = act(g, 'laugh', 'b', { option: of('c') }).game;
    expect(manifest.hostView(g.state).options.map(o => o.laughs ?? null)).toEqual(
      g.state.options.map(o => (o.truth ? null : o.authors.includes('c') ? 2 : 0)));
    expect(viewFor(g, 'a').myLaugh).toBe(of('c'));
    expect(JSON.stringify(manifest.hostView(g.state))).not.toContain('myLaugh');
    expect(g.state.scores).toEqual(scores);
  });

  it('takes no vote for our own lies', () => {
    const g = tick(lies(start(), { a: 'lie one' }));
    const revealed = tick(g);
    const house = at(revealed, o => !o.truth && !o.authors.length);
    expect(act(revealed, 'laugh', 'b', { option: house }).game.state.laughs).toEqual({});
  });

  it('ends with the best liar, the best nose and the funniest, one player each', () => {
    let g = played(start());
    g = act(g, 'laugh', 'a', { option: at(g, o => o.authors.includes('b')) }).game;
    g = tick(tick(tick(tick(g))));
    expect(isOver(g)).toEqual({
      winner: 'c', scores: { a: 0, b: 0, c: 4 }, totalRounds: 2,
      awards: [{ id: 'liar', playerId: 'c', value: 2 }, { id: 'nose', playerId: 'c', value: 1 }, { id: 'funny', playerId: 'b', value: 1 }],
    });
    // Everybody the same: nobody stands out.
    let even = start(['a', 'b'], { rounds: 1 });
    even = lies(even, { a: 'lie one', b: 'lie two' });
    for (const id of ['a', 'b']) even = act(even, 'pick', id, { option: at(even, o => o.truth) }).game;
    expect(isOver(tick(even))).toMatchObject({ winner: null, awards: [] });
  });

  it('keeps the places before and after a round', () => {
    const g = played(start());
    expect(manifest.hostView(g.state)).toMatchObject({ places: { a: 2, b: 2, c: 1 }, previousPlaces: { a: 1, b: 1, c: 1 } });
  });

  it('waits for nobody who gave up, and they cannot win', () => {
    let g = lies(start(), { a: 'lie one', b: 'lie two' });
    g = act(g, 'forfeit', 'c').game;
    expect(g.state.phase).toBe('pick');
    expect(manifest.hostView(g.state).out).toEqual(['c']);
    expect(act(g, 'pick', 'c', { option: at(g, o => o.truth) }).game.state.picks).toEqual({});
    for (const id of ['a', 'b']) g = act(g, 'pick', id, { option: at(g, o => o.truth) }).game;
    expect(g.state.phase).toBe('reveal');
    // While the others already picked, giving up ends the wait too.
    let h = lies(start(), { a: 'lie one', b: 'lie two', c: 'lie three' });
    for (const id of ['a', 'b']) h = act(h, 'pick', id, { option: at(h, o => o.truth) }).game;
    expect(act(h, 'forfeit', 'c').game.state.phase).toBe('reveal');
    let lead = played(start(undefined, { rounds: 1 }));
    lead = tick(act(lead, 'forfeit', 'c').game);
    expect(isOver(lead)).toMatchObject({ winner: null, awards: [] });
    expect(act(lead, 'forfeit', 'zed').game.state.out).toEqual({ c: true });
  });

  it('gives the reveal the time its show needs', () => {
    const plan = (count, picks, round = 1) => showPlan({
      round, rounds: 2, picks,
      options: Array.from({ length: count }, (_, i) => ({ truth: i === 1, authors: i > 1 ? ['p' + i] : [] })),
    });
    const small = plan(4, { a: 1, b: 2, c: 2, d: 3 });
    expect(small.order).toEqual([0, 3, 2]);   // the least picked first, never the truth
    expect(small.total).toBeLessThanOrEqual(24000);
    const big = plan(13, Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['p' + i, i === 1 ? 0 : i])));
    expect(big.order).toHaveLength(12);
    expect(big.total).toBeLessThanOrEqual(40000);
    for (const p of [small, big]) {
      p.at.slice(1).forEach((t, i) => expect(t - p.at[i]).toBeGreaterThanOrEqual(800));
      expect(p.truthAt).toBeGreaterThan(p.at.at(-1));
      expect(p.boardAt - p.truthAt).toBeGreaterThanOrEqual(5000);
    }
    expect(plan(4, {}, 2).boardAt).toBeNull();
    const g = played(start());
    expect(g.state.phaseDurations.reveal).toBe(g.state.show.total);
    expect(manifest.hostView(g.state).show).toEqual(g.state.show);
  });

  it('says nothing about picks, truth or authors to anybody while people pick', () => {
    let g = lies(start(), { a: 'lie one', b: 'lie two', c: 'lie three' });
    g = act(g, 'pick', 'a', { option: at(g, o => o.truth) }).game;
    for (const seen of [manifest.hostView(g.state), viewFor(g, 'b'), viewFor(g, 'zed')]) {
      expect(JSON.stringify(seen)).not.toMatch(/truth|authors|pickedBy|laughs|show|gained|stats|picks/);
      expect(seen.done).toEqual(['a']);
      expect(seen.myPick ?? null).toBeNull();
    }
    expect(viewFor(g, 'zed')).toMatchObject({ myOption: null, myLie: null, myPart: 'watcher' });
  });
});
