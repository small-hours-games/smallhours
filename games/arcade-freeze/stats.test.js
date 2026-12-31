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

const start = (rounds = 2, players = ['a', 'b']) => createTestGame(manifest, players, { seed: 7, rounds });
const timer = (at, phase) => [at, 'timerExpired', undefined, { phase }];
const dance = (at, id, energy) => [at, 'dance', id, { energy }];
const moved = (at, id) => [at, 'moved', id];

describe('freeze numbers', () => {
  it('counts the freezes, who was caught and when, and the dancing', () => {
    const p = play(start(3), [
      timer(6000, 'ready'), dance(6500, 'a', 1), dance(7000, 'a', 0.5), dance(7000, 'b', 0.2), timer(14_000, 'dance'),
      timer(18_000, 'freeze'), dance(18_500, 'a', 0.9), dance(18_500, 'b', 0), timer(26_000, 'dance'), moved(26_800, 'b'),
      timer(30_000, 'freeze'), dance(30_500, 'a', 0), dance(30_500, 'b', 0.4), timer(38_000, 'dance'), moved(39_000, 'a'), moved(40_000, 'b'),
      timer(42_000, 'freeze'),
    ]);
    expect(isOver(p.game)).not.toBeNull();
    expect(told(p)).toEqual({
      facts: { rounds: 3, allStill: 33, caughtAfter: 1000 },
      seats: { a: { caught: 1, heldStill: 67, bestRun: 2, energy: 60 }, b: { caught: 2, heldStill: 33, bestRun: 1, energy: 20 } },
      level: null, questions: [],
    });
  });

  it('counts a repeated report once, and one outside a freeze not at all', () => {
    const p = play(start(1), [
      timer(6000, 'ready'), moved(6100, 'a'), dance(6500, 'a', 0.5), dance(6600, 'a', 'x'), dance(6600, 'x', 1), dance(6500, 'b', 0.5), timer(14_000, 'dance'),
      moved(15_000, 'a'), moved(15_500, 'a'), dance(15_600, 'b', 1), timer(15_700, 'dance'), timer(18_000, 'freeze'), timer(18_100, 'freeze'),
    ]);
    expect(told(p)).toMatchObject({ facts: { rounds: 1, allStill: 0, caughtAfter: 1000 }, seats: { a: { caught: 1, energy: 50 }, b: { caught: 0, energy: 50 } } });
  });

  it('does not take a phone that has gone for somebody who stands still', () => {
    const p = play(start(2), [
      timer(6000, 'ready'), dance(6500, 'a', 0.5), dance(6500, 'b', 0.5), timer(14_000, 'dance'), moved(15_000, 'b'), timer(18_000, 'freeze'),
      dance(18_500, 'a', 0.5), timer(26_000, 'dance'), timer(30_000, 'freeze'),
    ]);
    expect(told(p)).toMatchObject({ facts: { allStill: 50 }, seats: { a: { heldStill: 100, bestRun: 2 }, b: { caught: 1, heldStill: 0, bestRun: 0 } } });
  });

  it('says what it knows when the game stops', () => {
    expect(told({ game: start() }, 'left')).toEqual({ facts: { rounds: 0 }, seats: {}, level: null, questions: [] });
    const half = play(start(), [timer(6000, 'ready'), dance(6500, 'a', 0.25), timer(14_000, 'dance'), moved(14_700, 'a')]);
    expect(told(half, 'stopped')).toEqual({ facts: { rounds: 0, caughtAfter: 700 }, seats: { a: { energy: 25 } }, level: null, questions: [] });
  });
});

it('is fast', () => {
  const { state: before } = play(start(), [timer(1, 'ready')]).game;
  const { state: after } = play(start(), [timer(1, 'ready'), dance(2, 'a', 0.5)]).game;
  let memo;
  const t = performance.now();
  for (let i = 0; i < 5000; i++) memo = follow(memo, { before, after, action: {}, events: [], at: i });
  expect((performance.now() - t) / 5000).toBeLessThan(0.2);   // about 0.001 ms alone
});
