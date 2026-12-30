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

const start = (players = ['a', 'b', 'bot_1'], maxRounds = 3) => createTestGame(manifest, players, { maxRounds });
const over = (at, round, winnerId, elimOrder) => [at, 'finishRound', 'a', { round, winnerId, elimOrder }];
const next = at => [at, 'nextRound', 'a'];
const tilt = at => [at, 'setTilt', 'a', { x: 0.5, y: 0, boost: 1 }];

describe('tilt-ball numbers', () => {
  it('counts rounds, wins, falls and how long people last', () => {
    // The TV lists the winner too when both fall at the last moment (round 2).
    const p = play(start(), [
      tilt(1000), over(30_000, 1, 'a', ['bot_1', 'b']), next(34_000), tilt(35_000),
      over(59_000, 2, 'b', ['a', 'bot_1', 'b']), next(63_000), over(98_000, 3, 'a', ['b', 'bot_1']),
    ]);
    expect(isOver(p.game).winner).toBe('a');
    expect(told(p)).toEqual({
      facts: { rounds: 3, roundTime: 30_000, sameWinner: false },
      seats: { a: { roundsWon: 2, firstOut: 1, outlasted: 67 }, b: { roundsWon: 1, firstOut: 1, outlasted: 50 } },
      level: null, questions: [],
    });
  });

  it('counts a repeated report and a repeated next round once', () => {
    const one = over(30_000, 1, 'a', ['b']), two = over(60_000, 2, 'a', ['b']);
    const p = play(start(['a', 'b'], 2), [one, one, next(34_000), next(34_100), one, two, two]);
    expect(told(p)).toEqual({
      facts: { rounds: 2, roundTime: 26_000, sameWinner: true },
      seats: { a: { roundsWon: 2, firstOut: 0, outlasted: 100 }, b: { roundsWon: 0, firstOut: 2, outlasted: 0 } }, level: null, questions: [],
    });
  });

  it('does not guess who fell when the list is not complete', () => {
    const out = told(play(start(undefined, 1), [over(30_000, 1, 'a', ['x', 7])]));
    expect(out).toMatchObject({ facts: { rounds: 1 }, seats: { a: { roundsWon: 1 }, b: { roundsWon: 0 } } });
    expect(Object.keys(out.seats.b)).toEqual(['roundsWon']);
    expect(told(play(start(undefined, 1), [over(1, 1, null, 'x')])).seats.a).toEqual({ roundsWon: 0 });
  });

  it('says what it knows when the game stops', () => {
    const nothing = { facts: { rounds: 0 }, seats: {}, level: null, questions: [] };
    expect(told({ game: start() }, 'left')).toEqual(nothing);
    expect(told(play(start(), [tilt(1000)]), 'stopped')).toEqual(nothing);
    expect(told(play(start(), [over(30_000, 1, 'b', ['a', 'bot_1']), next(34_000)]), 'stopped').facts).toEqual({ rounds: 1 });
  });
});

it('is fast', () => {
  const before = start().state, after = play(start(), [over(1, 1, 'a', ['b', 'bot_1'])]).game.state;
  let memo;
  const t = performance.now();
  for (let i = 0; i < 5000; i++) memo = follow(memo, { before, after, action: {}, events: [], at: i });
  expect((performance.now() - t) / 5000).toBeLessThan(0.2);   // about 0.001 ms alone
});
