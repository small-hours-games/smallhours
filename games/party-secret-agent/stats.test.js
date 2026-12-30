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

const timer = (at, phase) => [at, 'timerExpired', undefined, { phase }];
const vote = (at, playerId, target) => [at, 'vote', playerId, { target }];
const start = (rounds = 3) => createTestGame(manifest, ['a', 'b', 'c'], { rounds, seed: 5 });
/** The three clues of a round, from `at`: said in 5 s and 9 s, and one that runs out after 25 s. */
const clues = (at, { order }) => [
  timer(at, 'peek'), [at + 5000, 'done', order[0]], [at + 5000, 'done', order[0]], [at + 14_000, 'done', order[1]],
  timer(at + 39_000, 'clue:2'), timer(at + 79_000, 'talk'),
];

describe('secret agent numbers', () => {
  it('counts three rounds: found, found but guessed, and escaped', () => {
    const game = start(), seats = Object.fromEntries(['a', 'b', 'c'].map(id => [id, { asAgent: 0, won: 0, votes: 0, right: 0 }])), steps = [];
    game.state.schedule.forEach((r, i) => {
      const at = 200_000 * i, [x, y] = ['a', 'b', 'c'].filter(id => id !== r.agent), escapes = i === 2;
      // Rounds 1 and 2: both vote for the agent. Round 3: x is wrong and y never votes.
      steps.push(...clues(at, r), vote(at + 80_000, r.agent, x), vote(at + 81_000, x, escapes ? y : r.agent));
      if (escapes) steps.push(timer(at + 109_000, 'vote'));
      else steps.push(vote(at + 82_000, y, r.agent), [at + 90_000, 'guess', r.agent, { word: i === 1 ? r.word : r.choices.find(w => w !== r.word) }]);
      steps.push(timer(at + 120_000, 'reveal'));
      seats[r.agent].asAgent += 1;
      if (i > 0) seats[r.agent].won += 1;
      for (const id of escapes ? [x] : [x, y]) { seats[id].votes += 1; seats[id].right += escapes ? 0 : 1; }
    });
    const p = play(game, steps), out = told(p);
    expect(isOver(p.game)).not.toBeNull();
    expect(out.facts).toEqual({ rounds: 3, found: 67, agentWon: 67, rightVotes: 80, clueTime: 9000 });
    for (const [id, s] of Object.entries(seats)) {
      expect(out.seats[id]).toEqual({
        asAgent: s.asAgent, ...(s.asAgent ? { wonAsAgent: s.won } : {}), ...(s.votes ? { spotted: Math.round(100 * s.right / s.votes) } : {}),
      });
    }
    expect(game.state.schedule.some(r => JSON.stringify(out).includes(r.word))).toBe(false);
  });

  it('counts a round without votes as one the agent won', () => {
    const game = start(1), { agent } = game.state.schedule[0], others = ['a', 'b', 'c'].filter(id => id !== agent);
    const p = play(game, [...clues(0, game.state.schedule[0]), vote(80_000, others[0], others[0]), timer(109_000, 'vote'), timer(109_100, 'vote'), timer(121_000, 'reveal')]);
    expect(told(p)).toEqual({
      facts: { rounds: 1, found: 0, agentWon: 100, clueTime: 9000 },
      seats: { [agent]: { asAgent: 1, wonAsAgent: 1 }, [others[0]]: { asAgent: 0 }, [others[1]]: { asAgent: 0 } }, level: null, questions: [],
    });
  });

  it('says what it knows when the game stops', () => {
    expect(told({ game: start() }, 'left')).toEqual({ facts: { rounds: 0 }, seats: {}, level: null, questions: [] });
    const game = start();
    expect(told(play(game, clues(0, game.state.schedule[0]).slice(0, 3)), 'stopped').facts).toEqual({ rounds: 0, clueTime: 5000 });
  });
});

it('is fast', () => {
  const before = { ...start().state, phase: 'vote' }, after = { ...before, phase: 'reveal' };
  let memo;
  const t = performance.now();
  for (let i = 0; i < 5000; i++) memo = follow(memo, { before, after, action: {}, events: [], at: i });
  expect((performance.now() - t) / 5000).toBeLessThan(0.2);   // about 0.001 ms alone
});
