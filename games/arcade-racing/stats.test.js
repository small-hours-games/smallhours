import { describe, it, expect } from 'vitest';
import { createTestGame, act, isOver } from '../_sdk/index.js';
import { checkFacts, checkRecord } from '../../src/stats/record.js';
import { record, seat } from '../../tests/stats/example.js';
import manifest from './index.js';

const { facts, collect } = manifest.stats;
const TYPES = { number: 'number', choice: 'string', yesno: 'boolean' };
const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) Object.values(Object.freeze(o)).forEach(freeze); return o; };

/** What the game says about itself, checked as the server and the stats service do. */
function told({ game }, end = 'finished') {
  const out = collect(game.state, undefined, { end, result: isOver(game) });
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

const start = (players = ['a', 'b'], config = {}) => createTestGame(manifest, players, { map: 'city', laps: 3, ...config });
const report = payload => ['reportRace', 'a', payload];
function race(game, ...steps) {
  for (const step of steps) { freeze(game.state); game = act(game, ...step).game; }
  freeze(game.state);
  return { game };
}
const RESULT = { places: { a: 4, b: 2 }, times: { a: 95.5, b: 93.21 }, best: { a: 30.75, b: 31.04 } };

describe('racing numbers', () => {
  it('has the times, the places among all cars and how close it was', () => {
    const p = race(start(), report(RESULT));
    expect(isOver(p.game).winner).toBe('b');
    expect(told(p)).toEqual({
      facts: { map: 'city', wonBy: 2290 },
      seats: {
        a: { finished: true, placeOfAll: 4, raceTime: 95_500, lapTime: 31_833, bestLap: 30_750 },
        b: { finished: true, placeOfAll: 2, raceTime: 93_210, lapTime: 31_070, bestLap: 31_040 },
      },
      level: null, questions: [],
    });
  });

  it('keeps the first result when it is reported again', () => {
    expect(told(race(start(), report(RESULT), report({ places: { a: 1, b: 2 } })))).toEqual(told(race(start(), report(RESULT))));
  });

  it('says so when somebody did not reach the line', () => {
    const out = told(race(start(), report({ ...RESULT, times: { b: 93.21 }, best: { b: 31.04 } })));
    expect(out.facts).toEqual({ map: 'city' });
    expect(out.seats.a).toEqual({ finished: false, placeOfAll: 4 });
  });

  it('leaves out times that cannot be true', () => {
    const out = told(race(start(), report({ places: RESULT.places, times: { a: 1e308, b: 93.21 }, best: { a: -4, b: 'x' } })));
    expect(out).toMatchObject({ facts: { map: 'city' }, seats: { a: { finished: true, placeOfAll: 4 } } });
    expect(Object.keys(out.seats.a)).toEqual(['finished', 'placeOfAll']);
    expect(out.seats.b.bestLap).toBeUndefined();
    expect(told(race(start(), report({ ...RESULT, times: { a: 50, b: 60 } }))).facts.wonBy).toBeUndefined();
  });

  it('has the map that was drawn, and no more, when the race was stopped', () => {
    expect(told(race(start(['a'], { map: 'random', seed: 2 })), 'stopped')).toEqual({ facts: { map: 'snow' }, seats: {}, level: null, questions: [] });
    expect(told(race(start(), report({ places: { a: 1, b: 1 } })), 'left').seats).toEqual({});
  });
});
