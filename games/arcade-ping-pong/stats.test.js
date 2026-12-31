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

const start = (config = {}, players = ['a', 'b']) => createTestGame(manifest, players, { seed: 0, ...config });
/** Points as "aab", one every eight seconds. */
const points = text => [...text].map((winnerId, i) => [i * 8000, 'reportPoint', 'a', { winnerId, serial: i + 1 }]);

describe('ping pong numbers', () => {
  it('counts a match that a turns around', () => {
    // 0-7, 10-7, 10-10, 12-10. Serves are aabb..., one each from 10-10.
    const p = play(start(), points('b'.repeat(7) + 'a'.repeat(10) + 'bbb' + 'aa'));
    expect(isOver(p.game)).toEqual({ winner: 'a', scores: { a: 12, b: 10 } });
    // a serves points 1 2 5 6 9 10 13 14 17 18 21 and wins 9 10 13 14 17 21; b serves the rest and wins 3 4 7 19 20.
    expect(told(p)).toEqual({
      facts: { points: 22, tenAll: true, comeback: 7, pointTime: 8000 },
      seats: { a: { bestRun: 10, serveWon: 55 }, b: { bestRun: 7, serveWon: 45 } }, level: null, questions: [],
    });
  });

  it('counts a straight win against a robot, and gives the robot no numbers', () => {
    expect(told(play(start({ level: 'easy' }, ['a', 'bot_1']), points('a'.repeat(11))))).toEqual({
      facts: { points: 11, tenAll: false, comeback: 0, pointTime: 8000, rival: 'Nova-7' },
      seats: { a: { bestRun: 11, serveWon: 100 } }, level: 'easy', questions: [],
    });
  });

  it('counts a repeated or foreign report once or not at all', () => {
    const [one, two] = points('ab'), odd = [9000, 'reportPoint', 'a', { winnerId: 'x', serial: 3 }];
    const out = told(play(start(), [odd, one, one, two, two, odd]), 'stopped');
    expect(out.facts).toEqual({ points: 2, pointTime: 8000 });
    expect(out.seats).toEqual({ a: { bestRun: 1, serveWon: 50 }, b: { bestRun: 1 } });
  });

  it('does not guess about a match that stopped', () => {
    expect(told({ game: start() }, 'left')).toEqual({ facts: { points: 0 }, seats: { a: { bestRun: 0 }, b: { bestRun: 0 } }, level: null, questions: [] });
    const p = play(start(), [...points('aab'), [60_000, 'forfeit', 'a']]);
    expect(isOver(p.game).winner).toBe('b');
    expect(told(p, 'gave-up').facts).toEqual({ points: 3, pointTime: 8000 });
    expect(told(play(start(), points('ab'.repeat(10))), 'stopped').facts.tenAll).toBe(true);
  });
});

it('is fast', () => {
  const before = start().state, after = play(start(), points('a')).game.state;
  let memo;
  const t = performance.now();
  for (let i = 0; i < 5000; i++) memo = follow(memo, { before, after, action: {}, events: [], at: i });
  expect((performance.now() - t) / 5000).toBeLessThan(0.2);   // about 0.001 ms alone
});
