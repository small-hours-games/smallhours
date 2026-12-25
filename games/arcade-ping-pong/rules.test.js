import { describe, it, expect } from 'vitest';
import rules, { serverIndexFor } from './rules.js';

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
