import { describe, it, expect } from 'vitest';
import defineGame from './index.js';
import rules from './rules.js';
import { defaultSdk, createTestGame, act, viewFor, isOver } from '../_sdk/index.js';

const manifest = typeof defineGame === 'function' ? defineGame(defaultSdk) : defineGame;

describe('radar-lab', () => {
  it('is a hidden dev game', () => {
    expect(manifest.id).toBe('radar-lab');
    expect(manifest.hidden).toBe(true);
    expect(manifest.status).toBe('dev');
    expect(manifest.category).toBe('dev');
  });

  it('lets any player label the segment, and ignores unknown labels and strangers', () => {
    const s0 = rules.setup({ players: ['p1', 'p2'] });
    expect(s0.segment).toEqual({ label: 'none', seq: 0, by: null });
    const { state: s1, events } = rules.actions.mark(s0, { playerId: 'p2', label: 'walk' });
    expect(s1.segment).toEqual({ label: 'walk', seq: 1, by: 'p2' });
    expect(events).toEqual([{ type: 'segment', label: 'walk' }]);
    expect(rules.actions.mark(s1, { playerId: 'p1', label: 'walk' }).state).toBe(s1);
    expect(rules.actions.mark(s1, { playerId: 'p1', label: '<script>' }).state).toBe(s1);
    expect(rules.actions.mark(s1, { playerId: 'x', label: 'empty' }).state).toBe(s1);
  });

  it('counts calibration requests', () => {
    const s0 = rules.setup({ players: ['p1'] });
    const s1 = rules.actions.calibrate(s0, { playerId: 'p1' }).state;
    expect(s1.calibrateSeq).toBe(1);
    expect(rules.actions.calibrate(s1, { playerId: 'nobody' }).state).toBe(s1);
  });

  it('shows everyone the same view and ends on finish', () => {
    let game = createTestGame(manifest, ['p1', 'p2']);
    game = act(game, 'mark', 'p1', { label: 'empty' }).game;
    expect(viewFor(game, 'p1')).toEqual(viewFor(game, 'p2'));
    expect(viewFor(game, 'p2').segment.label).toBe('empty');
    expect(isOver(game)).toBeNull();
    game = act(game, 'finish', 'p2').game;
    expect(isOver(game)).toEqual({ winner: null, scores: {} });
    expect(rules.actions.mark(game.state, { playerId: 'p1', label: 'walk' }).state).toBe(game.state);
  });
});
