import { describe, it, expect } from 'vitest';
import defineGame from './index.js';
import { MAPS } from './rules.js';
import { defaultSdk, createTestGame, act, isOver, viewFor, manifestProblem } from '../_sdk/index.js';

const manifest = defineGame(defaultSdk);
const map = config => manifest.setup({ players: ['a'], config }).map;

describe('the start', () => {
  it('is a game for one to four', () => {
    expect(manifestProblem(manifest, 'arcade-racing')).toBeNull();
    expect([manifest.min, manifest.max]).toEqual([1, 4]);
  });

  it('knows its maps; anything else is the coast', () => {
    for (const id of ['coast', 'city', 'snow', 'test']) expect(map({ map: id })).toBe(id);
    for (const wish of [undefined, null, 7, '', 'moon', '__proto__', {}, ['city']]) expect(map({ map: wish })).toBe('coast');
    expect(manifest.setup({ players: ['a'] }).map).toBe('coast');
  });

  it('draws a random map from the seed: the same seed the same map, and all of them turn up', () => {
    const drawn = Array.from({ length: 30 }, (_, seed) => map({ map: 'random', seed }));
    expect(new Set(drawn)).toEqual(new Set(MAPS));
    expect(map({ map: 'random', seed: 12 })).toBe(drawn[12]);
    expect(MAPS).toContain(map({ map: 'random', seed: -5 }));
    expect(MAPS).toContain(map({ map: 'random' }));
  });

  it('takes one to nine laps, or three', () => {
    const laps = n => manifest.setup({ players: ['a'], config: { laps: n } }).laps;
    expect([1, 5, 9, 0, 10, 2.5, '4', undefined].map(laps)).toEqual([1, 5, 9, 3, 3, 3, 3, 3]);
  });
});

describe('the result', () => {
  it('takes a full and sensible finishing order, once', () => {
    const g = createTestGame(manifest, ['a', 'b']);
    for (const places of [null, {}, { a: 1 }, { a: 1, b: 1 }, { a: 0, b: 2 }, { a: 1, b: '2' }]) expect(act(g, 'reportRace', 'a', { places }).game.state.phase).toBe('playing');
    const over = act(g, 'reportRace', 'a', { places: { a: 4, b: 2 }, times: { a: 190.123, b: 'x' }, best: { a: 61.456, b: 60 } }).game;
    expect(isOver(over)).toEqual({ winner: 'b', scores: { a: 5, b: 8 } });
    expect(over.state.results).toEqual([{ id: 'b', place: 2, time: null, best: 60 }, { id: 'a', place: 4, time: 190.12, best: 61.46 }]);
    expect(viewFor(over, 'a').results).toEqual(over.state.results);
    expect(act(over, 'reportRace', 'a', { places: { a: 1, b: 2 } }).game.state.winner).toBe('b');
  });

  it('does without best laps, and with nonsense in them', () => {
    for (const best of [undefined, null, 5, {}, { a: -1 }, { a: 0 }, { a: Infinity }, { a: '61' }]) {
      const over = act(createTestGame(manifest, ['a']), 'reportRace', 'a', { places: { a: 1 }, times: { a: 180 }, best }).game;
      expect(over.state.results).toEqual([{ id: 'a', place: 1, time: 180, best: null }]);
    }
  });
});
