import { describe, it, expect } from 'vitest';
import { AI_PERSONAS } from '../_sdk/index.js';
import rules, { serverIndexFor, LEVELS, PLACES, RIVALS } from './rules.js';

const play = (state, winners) => winners.reduce((s, winnerId) => rules.actions.reportPoint(s, { winnerId, serial: s.pointSerial + 1 }).state, state);
const many = (id, n) => Array(n).fill(id);

describe('ping pong score', () => {
  it('is won at 11, two points ahead', () => {
    let s = play(rules.setup({ players: ['a', 'b'] }), [...many('a', 10), ...many('b', 10), 'a']);
    expect(rules.endIf(s)).toBeNull();
    s = play(s, ['b', 'b']);
    expect(s.phase).toBe('playing');
    s = play(s, ['b']);
    expect(rules.endIf(s)).toEqual({ winner: 'b', scores: { a: 11, b: 13 } });
  });

  it('changes server every two points, and every point from 10-10', () => {
    const servers = [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2]].map(([a, b]) => serverIndexFor(0, a, b));
    expect(servers).toEqual([0, 0, 1, 1, 0]);
    expect([[10, 9], [10, 10], [11, 10], [11, 11]].map(([a, b]) => serverIndexFor(0, a, b))).toEqual([1, 0, 1, 0]);
  });

  it('counts a point once, however often the TV sends it, and never one that was skipped', () => {
    const s = play(rules.setup({ players: ['a', 'b'] }), ['a']);
    expect(rules.actions.reportPoint(s, { winnerId: 'a', serial: 1 }).state).toBe(s);
    expect(rules.actions.reportPoint(s, { winnerId: 'a', serial: 3 }).state).toBe(s);
    expect(rules.actions.reportPoint(s, { winnerId: 'x', serial: 2 }).state).toBe(s);
  });
});

describe('a player who is gone', () => {
  it('loses the match, with the score as it was', () => {
    const s = play(rules.setup({ players: ['a', 'b'] }), ['a', 'a', 'b']);
    const { state, events } = rules.actions.forfeit(s, { playerId: 'a' });
    expect(events).toEqual([{ type: 'forfeited', playerId: 'a' }]);
    expect(rules.endIf(state)).toEqual({ winner: 'b', scores: { a: 2, b: 1 } });
    expect(rules.view(state, 'b')).toMatchObject({ phase: 'finished', winner: 'b', leftBy: 'a' });
    expect(rules.actions.forfeit(state, { playerId: 'b' }).state).toBe(state);
    expect(rules.actions.forfeit(s, { playerId: 'x' }).state).toBe(s);
  });
});

describe('ping pong options', () => {
  const solo = config => rules.setup({ players: ['a', 'bot_1'], config });

  it('has good defaults and takes only what it knows', () => {
    expect(solo()).toMatchObject({ level: 'normal' });
    expect(PLACES).toContain(solo({}).place);
    for (const level of LEVELS) expect(solo({ level }).level).toBe(level);
    for (const place of PLACES) expect(solo({ place }).place).toBe(place);
    expect(solo({ level: 'constructor', place: 7 }).level).toBe('normal');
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
      expect(rules.view(s, 'a')).toMatchObject({ place: s.place, rival: s.rival, level: 'normal' });
      expect(rules.view(s, 'bot_1')).toEqual(rules.view(s, 'a'));
      before = play(s, ['a']);
      expect(before).toMatchObject({ place: s.place, rival: s.rival });        // for the whole match
    }
    expect(seen.size).toBe(15);
  });

  it('has a rival only against the computer, one of the characters of the platform', () => {
    expect(rules.setup({ players: ['a', 'b'], config: { level: 'easy' } })).toMatchObject({ rival: null, level: 'normal' });
    expect(RIVALS).toEqual(AI_PERSONAS.map(p => p.name));
    expect(solo({ seed: 3 }).rival).toBe('Turbo');
  });
});
