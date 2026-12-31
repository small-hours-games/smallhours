import { describe, it, expect } from 'vitest';
import { createTestGame, act, isOver } from '../_sdk/index.js';
import { checkFacts, checkRecord } from '../../src/stats/record.js';
import { record, seat } from '../../tests/stats/example.js';
import manifest from './index.js';

const { facts, follow, collect } = manifest.stats;
const TYPES = { number: 'number', choice: 'string', yesno: 'boolean' };
const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) Object.values(Object.freeze(o)).forEach(freeze); return o; };

/** Plays steps [at, type, playerId, payload] as the server does. The states are frozen: nothing may change them. */
function play(game, steps, memo) {
  for (const [at, type, playerId, payload] of steps) {
    const before = freeze(game.state), res = act(game, type, playerId, payload);
    game = res.game;
    memo = follow(memo, { before, after: freeze(game.state), action: { type, playerId, ...payload }, events: res.events, at });
  }
  return { game, memo };
}

/** What the game says about itself, checked as the server and the stats service do. */
function told({ game, memo }, end = 'finished') {
  const out = collect(game.state, memo, { end, result: isOver(game) });
  const seats = game.state.players.map(id => seat({ facts: out.seats[id] || {} }));
  expect(checkRecord(record({ end, level: out.level, facts: out.facts, seats }))).toBeNull();
  for (const [of, list] of [['game', [out.facts]], ['seat', Object.values(out.seats)]]) {
    for (const [key, value] of list.flatMap(Object.entries)) {
      expect(facts[key], key).toMatchObject({ of });
      expect(typeof value, key).toBe(TYPES[facts[key].kind]);
    }
  }
  return out;
}

it('describes its numbers as agreed', () => {
  expect(checkFacts(facts)).toBeNull();
});

const start = (config = {}, players = ['a', 'b']) => createTestGame(manifest, players, { length: 'short', seed: 0, ...config });
/** Points as "a b a:ace", one every ten seconds from 60 s on. */
const points = (text, first = 1) => text.split(' ').map((p, i) => {
  const [winnerId, call = 'winner'] = p.split(':');
  return [50_000 + (first + i) * 10_000, 'reportPoint', 'a', { winnerId, call, serial: first + i }];
});

describe('tennis numbers', () => {
  it('counts a whole match with a deuce, a comeback, aces and double faults', () => {
    // a serves: 0-40, 40-40, AD, game. b's double fault is nonsense, because a serves.
    const p = play(start(), points('b:double b:net b a:ace a:ace a:double a a:ace'));
    expect(isOver(p.game).winner).toBe('a');
    expect(told(p)).toEqual({
      facts: { points: 8, deuces: 1, comeback: 3, pointTime: 10_000 },
      seats: { a: { aces: 3, doubleFaults: 1, serveWon: 63 }, b: { aces: 0, doubleFaults: 0 } },
      level: null, questions: [],
    });
  });

  it('follows the serve from game to game, and counts a deuce once in a game', () => {
    // Game 1 (a serves): a wins to love. Game 2 (b serves): deuce three times, then b. Game 3 (a serves): b wins to love.
    const p = play(start({ length: 'normal' }), points('a a a a a a a b b b a b a b b b b b b b'));
    expect(isOver(p.game).winner).toBe('b');
    const out = told(p);
    expect(out.facts).toMatchObject({ points: 20, deuces: 1, comeback: 3 });
    expect(out.seats).toEqual({ a: { aces: 0, doubleFaults: 0, serveWon: 50 }, b: { aces: 0, doubleFaults: 0, serveWon: 58 } });
  });

  it('takes the middle time, so that one long break does not count', () => {
    const steps = points('a a a a');
    [60, 65, 72, 900].forEach((s, i) => { steps[i][0] = s * 1000; });
    expect(told(play(start(), steps)).facts.pointTime).toBe(7000);
  });

  it('counts a repeated, skipped or foreign report once or not at all, and keeps no words from a phone', () => {
    const [one, two] = points('a:ace a');
    two[3].call = 'my name is Bo';
    const odd = [70_500, 'reportPoint', 'a', { winnerId: 'x', serial: 3 }], far = [70_600, 'reportPoint', 'a', { winnerId: 'a', serial: 9 }];
    const out = told(play(start(), [odd, one, one, one, two, two, odd, far]), 'stopped');
    expect(out).toMatchObject({ facts: { points: 2, pointTime: 10_000 }, seats: { a: { aces: 1, serveWon: 100 } } });
    expect(JSON.stringify(out)).not.toContain('Bo');
  });

  it('knows the level and the opponent only when a robot plays, and gives the robot no numbers', () => {
    const out = told(play(start({ level: 'hard' }, ['a', 'bot_1']), points('a a a a')));
    expect(out).toMatchObject({ level: 'hard', facts: { rival: 'Nova-7' } });
    expect(Object.keys(out.seats)).toEqual(['a']);
    expect(told(play(start({ level: 'hard' }), points('a a a a'))).level).toBeNull();
  });

  it('says what it knows when the match stops, before the first point too', () => {
    const none = { a: { aces: 0, doubleFaults: 0 }, b: { aces: 0, doubleFaults: 0 } };
    expect(told({ game: start() }, 'left')).toEqual({ facts: { points: 0, deuces: 0 }, seats: none, level: null, questions: [] });
    const p = play(start(), [...points('a b'), [90_000, 'forfeit', 'a']]);
    expect(isOver(p.game).winner).toBe('b');
    expect(told(p, 'gave-up').facts).toEqual({ points: 2, deuces: 0, pointTime: 10_000 });
  });
});

it('is fast', () => {
  const before = start().state, after = play(start(), points('a')).game.state;
  let memo;
  const t = performance.now();
  for (let i = 0; i < 5000; i++) memo = follow(memo, { before, after, action: {}, events: [], at: i });
  expect((performance.now() - t) / 5000).toBeLessThan(0.2);   // about 0.001 ms alone
});
