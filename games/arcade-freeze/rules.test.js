import { describe, it, expect } from 'vitest';
import defineGame from './index.js';
import { FREEZE_POINTS } from './rules.js';
import { defaultSdk, createTestGame, act, viewFor, isOver, manifestProblem } from '../_sdk/index.js';

const manifest = defineGame(defaultSdk);
const timer = (game, phase) => act(game, 'timerExpired', undefined, { phase });

function start(players = ['a', 'b'], config = { seed: 7, rounds: 2 }) {
  return createTestGame(manifest, players, config);
}

describe('freeze', () => {
  it('has a valid, hidden manifest', () => {
    expect(manifestProblem(manifest, 'arcade-freeze')).toBeNull();
    expect(manifest.hidden).toBe(true);
    expect(manifest.music).toBe(true);
  });

  it('takes the number of rounds from the lobby, or six', () => {
    const rounds = n => manifest.setup({ players: ['a'], config: { rounds: n } }).rounds;
    expect([4, 6, 10, undefined, 0, -1, 2.5, 1e9, '4', null, [4]].map(rounds)).toEqual([4, 6, 10, 6, 6, 6, 6, 6, 6, 6, 6]);
  });

  it('runs ready -> dance -> freeze per round, with each round its own length', () => {
    let g = start();
    expect(g.state.phase).toBe('ready');
    g = timer(g, 'ready').game;
    expect(g.state).toMatchObject({ phase: 'dance', round: 1 });
    expect(g.state.phaseDurations.dance).toBe(g.state.schedule[0].dance);
    g = timer(g, 'dance').game;
    expect(g.state).toMatchObject({ phase: 'freeze', round: 1 });
    expect(g.state.phaseDurations.freeze).toBeGreaterThanOrEqual(3000);
    g = timer(g, 'freeze').game;
    expect(g.state).toMatchObject({ phase: 'dance', round: 2 });
    expect(g.state.phaseDurations.dance).toBe(g.state.schedule[1].dance);
  });

  it('ignores a late timer for another phase', () => {
    let g = timer(start(), 'ready').game;
    expect(timer(g, 'freeze').game.state).toBe(g.state);
  });

  it('scores dancing and catches movers only during a freeze', () => {
    let g = timer(start(), 'ready').game;
    expect(act(g, 'moved', 'a').game.state).toBe(g.state);
    g = act(g, 'dance', 'a', { energy: 1 }).game;
    g = act(g, 'dance', 'b', { energy: 0.3 }).game;
    expect(g.state.scores).toEqual({ a: 2, b: 1 });
    expect(g.state.hype).toEqual({ a: 1, b: 0.3 });
    g = timer(g, 'dance').game;
    expect(act(g, 'dance', 'a', { energy: 1 }).game.state).toBe(g.state);
    const { game, events } = act(g, 'moved', 'b');
    expect(events).toEqual([{ type: 'caught', playerId: 'b' }]);
    expect(act(game, 'moved', 'b').game.state).toBe(game.state);
    g = timer(game, 'freeze').game;
    expect(g.state.scores).toEqual({ a: 2 + FREEZE_POINTS, b: 1 });
    expect(g.state.caught).toEqual({});
    expect(g.state.hype).toEqual({});
  });

  it('rejects strangers, junk energy and clamps it', () => {
    let g = timer(start(), 'ready').game;
    expect(act(g, 'dance', 'x', { energy: 1 }).game.state).toBe(g.state);
    expect(act(g, 'dance', 'a', { energy: 'lots' }).game.state).toBe(g.state);
    g = act(g, 'dance', 'a', { energy: 50 }).game;
    expect(g.state.scores.a).toBe(2);
  });

  it('caps dance reports at about two a second', () => {
    let g = timer(start(), 'ready').game;
    const cap = Math.ceil(g.state.phaseDurations.dance / 1000 * 2) + 2;
    for (let i = 0; i < cap + 10; i++) g = act(g, 'dance', 'a', { energy: 1 }).game;
    expect(g.state.scores.a).toBe(cap * 2);
  });

  it('ends after the last freeze with the top scorer as winner, and everyone sees the same', () => {
    let g = timer(start(), 'ready').game;
    g = act(g, 'dance', 'a', { energy: 1 }).game;
    g = timer(g, 'dance').game;
    g = timer(g, 'freeze').game;
    g = timer(g, 'dance').game;
    g = act(g, 'moved', 'a').game;
    expect(viewFor(g, 'a')).toEqual(viewFor(g, 'b'));
    expect(isOver(g)).toBeNull();
    g = timer(g, 'freeze').game;
    expect(g.state.phase).toBe('finished');
    expect(isOver(g)).toEqual({ winner: 'b', scores: { a: 2 + FREEZE_POINTS, b: 2 * FREEZE_POINTS } });
  });
});
