import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createTestGame, act, isOver } from '../_sdk/index.js';
import { checkFacts, checkRecord } from '../../src/stats/record.js';
import { record, seat } from '../../tests/stats/example.js';
import manifest from './index.js';
import { decode } from './rules.js';
import { WORDS } from './words.js';

const { facts, follow, collect } = manifest.stats;
const TYPES = { number: 'number', choice: 'string', yesno: 'boolean' };
const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) Object.values(Object.freeze(o)).forEach(freeze); return o; };

/** Plays steps [at, type, playerId, payload] as the server does. The states are frozen: nothing may change them. */
function play(game, steps, memo) {
  for (const [at, type, playerId, payload] of steps) {
    vi.setSystemTime(at);   // the rules time a drawing themselves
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

// Held-out drawings from the dataset, two per word: { word: [drawing as text, …] }
const drawings = JSON.parse(readFileSync(new URL('./test-drawings.json', import.meta.url), 'utf8')).picked;
const start = (words = ['ladder', 'star'], players = ['a', 'b']) => createTestGame(manifest, players, { words, rounds: words.length });
const timer = (at, phase) => [at, 'timerExpired', undefined, { phase }];
const line = (at, id, points) => [at, 'stroke', id, { points, start: true }];
const draw = (at, id, word) => decode(drawings[word][0]).map(points => line(at, id, points.slice(0, 300)));

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('doodle dash numbers', () => {
  it('counts the drawings the AI got, how fast, and the hardest word', () => {
    const p = play(start(), [
      timer(4000, 'word'), ...draw(9000, 'a', 'ladder'), ...draw(11_000, 'b', 'ladder'), timer(18_000, 'reveal'),
      timer(22_000, 'word'), line(23_000, 'b', [1, 1, 9, 9]), [24_000, 'clear', 'b'], line(25_000, 'b', [1, 1, 9, 9]), line(25_500, 'b', [1, 9, 9, 1]), [25_600, 'undo', 'b'],
      ...draw(32_000, 'a', 'star'), timer(42_000, 'draw'), timer(49_000, 'reveal'),
    ]);
    expect(isOver(p.game).winner).toBe('a');
    expect(told(p)).toEqual({
      facts: { rounds: 2, recognised: 75, guessTime: 7000, hardestWord: 'star' },
      seats: { a: { guessed: 2, redone: 0, speed: 7500 }, b: { guessed: 1, redone: 2, speed: 7000 } },
      level: null, questions: [],
    });
  });

  it('leaves out whoever drew nothing, and names no hardest word when two share it', () => {
    const p = play(start(), [
      timer(4000, 'word'), ...draw(9000, 'a', 'ladder'), timer(24_000, 'draw'), timer(24_000, 'draw'), timer(31_000, 'reveal'),
      timer(35_000, 'word'), ...draw(38_000, 'a', 'star'), timer(55_000, 'draw'), timer(62_000, 'reveal'),
    ]);
    expect(told(p)).toEqual({ facts: { rounds: 2, recognised: 100, guessTime: 4000 }, seats: { a: { guessed: 2, redone: 0, speed: 4000 } }, level: null, questions: [] });
  });

  it('says what it knows when the game stops', () => {
    const nothing = { facts: { rounds: 0 }, seats: {}, level: null, questions: [] };
    expect(told({ game: start() }, 'left')).toEqual(nothing);
    expect(told(play(start(), [timer(4000, 'word'), line(5000, 'a', [1, 1, 9, 9])]), 'stopped')).toEqual(nothing);
    const p = play(start(), [timer(4000, 'word'), line(5000, 'a', [1, 1, 9, 9]), timer(24_000, 'draw')]);
    expect(told(p, 'stopped')).toEqual({ facts: { rounds: 1, recognised: 0 }, seats: { a: { guessed: 0, redone: 0 } }, level: null, questions: [] });
  });

  it('only names words that fit a record', () => {
    expect(WORDS.every(w => w.length <= 40)).toBe(true);
  });
});

it('is fast', () => {
  const { state: before } = play(start(), [timer(1, 'word')]).game;
  const { state: after } = play(start(), [timer(1, 'word'), line(2, 'a', [1, 1, 9, 9])]).game;
  vi.useRealTimers();
  let memo;
  const t = performance.now();
  for (let i = 0; i < 5000; i++) memo = follow(memo, { before, after, action: {}, events: [], at: i });
  expect((performance.now() - t) / 5000).toBeLessThan(0.2);   // about 0.001 ms alone
});
