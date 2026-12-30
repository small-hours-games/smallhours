import { describe, it, expect } from 'vitest';
import rules from './rules.js';
import manifest from './index.js';

describe('tilt-ball', () => {
  it('sets up rounds and clamps tilt inputs', () => {
    const s0 = rules.setup({ players: ['p1', 'p2'], config: { maxRounds: 3 } });
    expect(s0.phase).toBe('playing');
    expect(s0.round).toBe(1);

    const { state: s1 } = rules.actions.setTilt(s0, { playerId: 'p1', x: 5, y: -3, boost: 1 });
    expect(s1.tilts.p1).toEqual({ x: 1, y: -1, boost: 1 });
  });

  it('takes one to seven rounds from the lobby, or three', () => {
    const rounds = n => rules.setup({ players: ['p1', 'p2'], config: { maxRounds: n } }).maxRounds;
    expect([1, 5, 7, undefined, 0, -2, 2.5, 1e9, '5', null, [5]].map(rounds)).toEqual([1, 5, 7, 3, 3, 3, 3, 3, 3, 3, 3]);
  });

  it('scores rounds, advances, and ends after maxRounds', () => {
    let s = rules.setup({ players: ['p1', 'p2'], config: { maxRounds: 2 } });
    s = rules.actions.finishRound(s, { round: 1, winnerId: 'p1', elimOrder: ['p2'] }).state;
    expect(s.phase).toBe('round_over');
    expect(s.scores.p1).toBe(4);

    s = rules.actions.nextRound(s).state;
    expect(s.phase).toBe('playing');
    expect(s.round).toBe(2);

    s = rules.actions.finishRound(s, { round: 2, winnerId: 'p1', elimOrder: ['p2'] }).state;
    expect(s.phase).toBe('finished');
    expect(rules.endIf(s)).toEqual({ winner: 'p1', scores: { p1: 8, p2: 0 } });
  });

  it('scores the round winner above the runner-up with 8 players', () => {
    const players = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
    const rivals = players.slice(1);
    // The second order is a last-moment tie: the TV lists the winner last in elimOrder.
    for (const elimOrder of [rivals, [...rivals, 'p1']]) {
      const s0 = rules.setup({ players, config: { maxRounds: 1 } });
      const { state: s } = rules.actions.finishRound(s0, { round: 1, winnerId: 'p1', elimOrder });
      expect(s.scores).toEqual({ p1: 10, p2: 0, p3: 1, p4: 2, p5: 3, p6: 4, p7: 5, p8: 6 });
      expect(rules.endIf(s).winner).toBe('p1');
    }
  });

  it('supports solo vs AI in manifest', () => {
    const spec = typeof manifest === 'function' ? manifest() : manifest;
    expect(spec.ai).toBeDefined();
    expect(spec.hidden).toBeFalsy();
  });
});
