import { describe, it, expect } from 'vitest';
import { AI_PERSONAS } from '../_sdk/index.js';
import rules, { LEVELS, PLACES, LENGTHS, RIVALS } from './rules.js';
import manifest from './index.js';

const play = (state, winners) => winners.reduce((s, winnerId) => rules.actions.reportPoint(s, { winnerId, serial: s.pointSerial + 1 }).state, state);
const many = (id, n) => Array(n).fill(id);
const two = config => rules.setup({ players: ['p1', 'p2'], config });

describe('tennis score', () => {
  it('counts 15, 30, 40, deuce and advantage, and changes server after a game', () => {
    let s = two();
    expect(rules.view(s)).toMatchObject({ pointLabels: { p1: '0', p2: '0' }, serverId: 'p1', gamesToWin: 2 });
    expect(rules.view(play(s, ['p1', 'p1', 'p2'])).pointLabels).toEqual({ p1: '30', p2: '15' });
    s = play(s, [...many('p1', 3), ...many('p2', 3)]);
    expect(rules.view(s).pointLabels).toEqual({ p1: '40', p2: '40' });
    s = play(s, ['p1']);
    expect(rules.view(s).pointLabels).toEqual({ p1: 'AD', p2: '40' });
    s = play(s, ['p2', 'p2']);
    expect(rules.view(s).pointLabels).toEqual({ p1: '40', p2: 'AD' });
    s = play(s, ['p2']);
    expect(rules.view(s)).toMatchObject({ games: { p1: 0, p2: 1 }, points: { p1: 0, p2: 0 }, serverId: 'p2', phase: 'playing' });
  });

  it('serves from the right first, then from the left, and from the right again at deuce', () => {
    const sides = [[], ['p1'], ['p1', 'p2'], ['p1', 'p1', 'p2'], [...many('p1', 3), ...many('p2', 3)], many('p1', 4)].map(w => rules.view(play(two(), w)).serveSide);
    expect(sides).toEqual(['right', 'left', 'right', 'left', 'right', 'right']);
  });

  it('is won with more than half of the games', () => {
    const s = play(two({ length: 'short' }), many('p1', 4));
    expect(rules.endIf(s)).toEqual({ winner: 'p1', scores: { p1: 7, p2: 0 } });
    expect(rules.endIf(play(two(), many('p1', 4)))).toBeNull();
    expect(rules.endIf(play(two(), many('p1', 8)))).toMatchObject({ winner: 'p1' });
    expect(rules.endIf(play(two({ length: 'long' }), many('p1', 8)))).toBeNull();
    expect(rules.endIf(play(two({ length: 'long' }), many('p1', 12)))).toMatchObject({ winner: 'p1' });
  });

  it('counts a point once, however often the TV sends it, and never one that was skipped', () => {
    const s = play(two(), ['p1']);
    for (const wrong of [{ winnerId: 'p1', serial: 1 }, { winnerId: 'p1', serial: 3 }, { winnerId: 'p1' }, { winnerId: 'x', serial: 2 }]) expect(rules.actions.reportPoint(s, wrong)).toEqual({ state: s, events: [] });
    const done = play(two({ length: 'short' }), many('p1', 4));
    expect(rules.actions.reportPoint(done, { winnerId: 'p2', serial: 5 }).state).toBe(done);
  });
});

describe('a player who is gone', () => {
  it('loses the match, with the score as it was', () => {
    const s = play(two(), ['p1', 'p1', 'p2']), { state, events } = rules.actions.forfeit(s, { playerId: 'p1' });
    expect(events).toEqual([{ type: 'forfeited', playerId: 'p1' }]);
    expect(rules.endIf(state)).toEqual({ winner: 'p2', scores: { p1: 2, p2: 1 } });
    expect(rules.view(state, 'p2')).toMatchObject({ phase: 'finished', winner: 'p2', leftBy: 'p1' });
    expect(rules.actions.forfeit(state, { playerId: 'p2' }).state).toBe(state);
    expect(rules.actions.forfeit(s, { playerId: 'x' }).state).toBe(s);
  });
});

describe('tennis options', () => {
  const solo = config => rules.setup({ players: ['a', 'bot_1'], config });

  it('has good defaults and takes only what it knows', () => {
    expect(solo()).toMatchObject({ level: 'normal', length: 'normal', bestOf: 3 });
    for (const level of LEVELS) expect(solo({ level }).level).toBe(level);
    for (const place of PLACES) expect(solo({ place }).place).toBe(place);
    for (const length of Object.keys(LENGTHS)) expect(solo({ length })).toMatchObject({ length, bestOf: LENGTHS[length] });
    expect(solo({ bestOf: 5 }).length).toBe('long');
    expect(solo({ level: 'constructor', place: 7, length: 'constructor' })).toMatchObject({ level: 'normal', length: 'normal' });
    expect(PLACES).toContain(solo({ place: '../x' }).place);
  });

  it('a surprise is another place and another rival than last time, and everybody sees the same', () => {
    let before = solo({ place: 'surprise' });
    const seen = new Set();
    for (let k = 0; k < 15; k++) {
      const s = solo({ place: 'surprise' });
      expect(s.place).not.toBe(before.place);
      expect(s.rival).not.toBe(before.rival);
      seen.add(s.place + s.rival);
      expect(rules.view(s, 'a')).toMatchObject({ place: s.place, rival: s.rival, level: 'normal', length: 'normal' });
      expect(rules.view(s, 'bot_1')).toEqual(rules.view(s, 'a'));
      before = play(s, ['a']);
      expect(before).toMatchObject({ place: s.place, rival: s.rival });        // for the whole match
    }
    expect(seen.size).toBe(15);
  });

  it('has a rival only against the computer, one of the characters of the platform', () => {
    expect(two({ level: 'easy' })).toMatchObject({ rival: null, level: 'normal' });
    expect(RIVALS).toEqual(AI_PERSONAS.map(p => p.name));
    expect(solo({ seed: 3 }).rival).toBe('Turbo');
    expect(manifest().ai).toMatchObject({ default: 1, max: 1 });
    expect(manifest().hidden).toBeFalsy();
  });
});
