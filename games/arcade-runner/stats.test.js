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

const start = (players = ['a', 'b', 'bot_1'], config = { length: 'short' }) => createTestGame(manifest, players, config);
const at = (seq, distance, a, b, bot = 0, stats) => [seq * 2000, 'raceProgress', null, { seq, distance, scores: { a, b, bot_1: bot }, stats }];
const STATS = {
  a: { lives: 1, gems: 12, letters: 3, words: 1, hits: 4, kos: 1, combo: 2, best: 9 },
  b: { lives: 3, gems: 20, letters: 0, words: 2, hits: 0, kos: 0, combo: 5, best: 15 },
  bot_1: { lives: 2, gems: 7, hits: 5, kos: 0, best: 6 },
};
const SEATS = {
  a: { bestCombo: 9, knockdowns: 1, hits: 4, gems: 12, words: 1 },
  b: { bestCombo: 15, knockdowns: 0, hits: 0, gems: 20, words: 2 },
};
const end = (scores, stats = STATS) => [50_000, 'reportRaceEnd', null, { scores, stats }];

describe('runner numbers', () => {
  it('counts a race to the line, and who took the lead', () => {
    // a leads, level (nobody new), b, the robot, and b at the line: three changes.
    const p = play(start(), [at(1, 60, 10, 5), at(2, 120, 20, 20), at(3, 180, 25, 40), at(4, 240, 30, 45, 60), end({ a: 300, b: 500, bot_1: 400 })]);
    expect(isOver(p.game).winner).toBe('b');
    expect(told(p)).toEqual({ facts: { reachedLine: true, distance: 1500, leadChanges: 3 }, seats: SEATS, level: null, questions: [] });
  });

  it('counts a repeated or old checkpoint once, and survives nonsense', () => {
    const one = at(1, 60, 10, 5), two = at(2, 120, 10, 30);
    const p = play(start(), [one, one, two, one, two, end('x', [1]), end({ a: 1e9 })]);
    expect(told(p).facts).toEqual({ reachedLine: true, distance: 1500, leadChanges: 1 });
    const odd = play(start(), [at(1, NaN, Infinity, -5, {}, { a: { best: 1e300, kos: 'x' } })]);
    expect(told(odd, 'stopped')).toMatchObject({ facts: { distance: 0, leadChanges: 0 }, seats: { a: { bestCombo: 20, knockdowns: 0 } } });
  });

  it('ends on the last checkpoint when the TV has gone', () => {
    const p = play(start(), [at(1, 640.4, 10, 5, 0, STATS), [140_000, 'timerExpired', undefined, { phase: 'playing' }]]);
    expect(told(p)).toEqual({ facts: { reachedLine: false, distance: 640, leadChanges: 0 }, seats: SEATS, level: null, questions: [] });
  });

  it('does not call it the line when the others left and the TV ended the race early', () => {
    const p = play(start(['a', 'b']), [at(1, 300, 10, 5, 0, STATS), [2500, 'forfeit', 'b'], end({ a: 12, b: 5 })]);
    expect(isOver(p.game)).toMatchObject({ winner: 'a', forfeited: ['b'] });
    expect(told(p).facts).toEqual({ distance: 300, leadChanges: 0 });
    const three = play(start(), [at(1, 300, 10, 5, 0, STATS), [2500, 'forfeit', 'a'], end({ a: 10, b: 50, bot_1: 40 })]);
    expect(told(three).facts).toEqual({ reachedLine: true, distance: 1500, leadChanges: 1 });
  });

  it('says what it knows of a race that was stopped, and nothing before the first checkpoint', () => {
    expect(told({ game: start() }, 'left')).toEqual({ facts: {}, seats: {}, level: null, questions: [] });
    expect(told(play(start(['a']), [at(1, 500, 10, 0, 0, STATS)]), 'stopped')).toEqual({ facts: { distance: 500 }, seats: { a: SEATS.a }, level: null, questions: [] });
  });
});

it('is fast', () => {
  const before = start().state, after = play(start(), [at(1, 60, 10, 5)]).game.state;
  let memo;
  const t = performance.now();
  for (let i = 0; i < 5000; i++) memo = follow(memo, { before, after, action: {}, events: [], at: i });
  expect((performance.now() - t) / 5000).toBeLessThan(0.2);   // about 0.001 ms alone
});
