import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import defineGame from './index.js';
import { decode, encode, MAX_POINTS, MAX_STROKES, TOP_POINTS, LEAST_POINTS } from './rules.js';
import { defaultSdk, createTestGame, act, viewFor, isOver, manifestProblem } from '../_sdk/index.js';

const manifest = defineGame(defaultSdk);
// Held-out drawings from the dataset, two per word: { word: [drawing as text, …] }
const drawings = JSON.parse(readFileSync(new URL('./test-drawings.json', import.meta.url), 'utf8')).picked;
const timer = (game, phase) => act(game, 'timerExpired', undefined, { phase });

function start(players = ['a', 'b'], config = {}) {
  return createTestGame(manifest, players, { words: ['ladder', 'star'], rounds: 2, ...config });
}

// Draw a whole drawing as the phone would: one action per stroke.
function draw(game, playerId, text) {
  let events = [];
  for (const points of decode(text)) {
    const res = act(game, 'stroke', playerId, { points: points.slice(0, 300), start: true });
    game = res.game;
    events = events.concat(res.events);
  }
  return { game, events };
}

describe('doodle dash', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000); });
  afterEach(() => { vi.useRealTimers(); });

  it('has a valid, hidden manifest', () => {
    expect(manifestProblem(manifest, 'party-doodle-dash')).toBeNull();
    expect(manifest.hidden).toBe(true);
    expect(manifest.roundCountdown).toBe(false);
  });

  it('takes rounds and drawing time from the lobby options', () => {
    const g = createTestGame(manifest, ['a'], { rounds: 4, seconds: 30, seed: 3 });
    expect(g.state.rounds).toBe(4);
    expect(g.state.phaseDurations.draw).toBe(30_000);
    expect(new Set(g.state.words).size).toBe(4);
    const odd = createTestGame(manifest, ['a'], { rounds: 99, seconds: 1 });
    expect(odd.state.rounds).toBe(6);
    expect(odd.state.phaseDurations.draw).toBe(20_000);
  });

  it('runs word -> draw -> reveal each round, then ends', () => {
    let g = start();
    expect(g.state).toMatchObject({ phase: 'word', round: 1, word: 'ladder' });
    g = timer(g, 'word').game;
    expect(g.state.phase).toBe('draw');
    g = timer(g, 'draw').game;
    expect(g.state.phase).toBe('reveal');
    g = timer(g, 'reveal').game;
    expect(g.state).toMatchObject({ phase: 'word', round: 2, word: 'star' });
    g = timer(timer(timer(g, 'word').game, 'draw').game, 'reveal').game;
    expect(g.state.phase).toBe('finished');
    expect(isOver(g)).toEqual({ winner: null, scores: { a: 0, b: 0 } });
  });

  it('ignores a late timer for another phase', () => {
    const g = timer(start(), 'word').game;
    expect(timer(g, 'reveal').game.state).toBe(g.state);
  });

  it('refuses strokes outside the drawing phase, from strangers and with bad points', () => {
    let g = start();
    expect(act(g, 'stroke', 'a', { points: [1, 2, 3, 4], start: true }).game.state).toBe(g.state);
    g = timer(g, 'word').game;
    for (const points of [null, [], [1], [1, 2, 3], [1, 2, 300, 4], [1.5, 2], ['1', 2], new Array(302).fill(5)]) {
      expect(act(g, 'stroke', 'a', { points, start: true }).game.state).toBe(g.state);
    }
    expect(act(g, 'stroke', 'zed', { points: [1, 2, 3, 4], start: true }).game.state).toBe(g.state);
  });

  it('adds to the last stroke or starts a new one, and undoes and clears', () => {
    let g = timer(start(), 'word').game;
    g = act(g, 'stroke', 'a', { points: [10, 10, 20, 20], start: true }).game;
    g = act(g, 'stroke', 'a', { points: [30, 30] }).game;
    g = act(g, 'stroke', 'a', { points: [50, 50, 60, 60], start: true }).game;
    expect(g.state.drawings.a).toEqual([[10, 10, 20, 20, 30, 30], [50, 50, 60, 60]]);
    expect(g.state.drawings.b).toEqual([]);
    expect(g.state.guesses.a.word).toEqual(expect.any(String));
    g = act(g, 'undo', 'a').game;
    expect(g.state.drawings.a).toEqual([[10, 10, 20, 20, 30, 30]]);
    g = act(g, 'clear', 'a').game;
    expect(g.state.drawings.a).toEqual([]);
    expect(g.state.guesses.a).toBeUndefined();
  });

  it('caps the size of a drawing', () => {
    let g = timer(start(), 'word').game;
    const line = Array.from({ length: 300 }, (_, i) => (i % 2 ? 100 : i % 256));
    for (let i = 0; i < 8; i++) g = act(g, 'stroke', 'a', { points: line, start: true }).game;
    expect(g.state.drawings.a.reduce((n, s) => n + s.length / 2, 0)).toBe(MAX_POINTS);
    let h = timer(start(), 'word').game;
    for (let i = 0; i < MAX_STROKES + 5; i++) h = act(h, 'stroke', 'b', { points: [i, i], start: true }).game;
    expect(h.state.drawings.b.length).toBe(MAX_STROKES);
  });

  it('scores a recognised drawing by how fast it came, and locks it', () => {
    let g = timer(start(), 'word').game;
    vi.advanceTimersByTime(5000); // a quarter of the 20 s
    const res = draw(g, 'a', drawings.ladder[0]);
    g = res.game;
    const expected = LEAST_POINTS + Math.round((TOP_POINTS - LEAST_POINTS) * 0.75);
    expect(res.events).toContainEqual({ type: 'solved', playerId: 'a', word: 'ladder', points: expected });
    expect(g.state.solved.a).toEqual({ points: expected, seconds: 5 });
    expect(g.state.scores).toEqual({ a: expected, b: 0 });
    expect(g.state.phase).toBe('draw'); // b is still drawing
    expect(act(g, 'stroke', 'a', { points: [1, 1, 9, 9], start: true }).game.state).toBe(g.state);
    expect(act(g, 'clear', 'a').game.state).toBe(g.state);
  });

  it('does not score a drawing of something else', () => {
    let g = timer(start(), 'word').game;
    const res = draw(g, 'a', drawings.star[0]);
    expect(res.game.state.solved.a).toBeUndefined();
    expect(res.game.state.guesses.a.word).toBe('star');
    expect(res.game.state.scores.a).toBe(0);
  });

  it('ends the round early when the AI has recognised everyone', () => {
    let g = timer(start(), 'word').game;
    g = draw(g, 'a', drawings.ladder[0]).game;
    const res = draw(g, 'b', drawings.ladder[1]);
    expect(res.game.state.phase).toBe('reveal');
    expect(res.events).toContainEqual({ type: 'reveal', round: 1, word: 'ladder' });
  });

  it('names the winner at the end', () => {
    let g = timer(start(), 'word').game;
    g = draw(g, 'b', drawings.ladder[0]).game;
    g = timer(timer(g, 'draw').game, 'reveal').game;
    g = timer(timer(timer(g, 'word').game, 'draw').game, 'reveal').game;
    const end = isOver(g);
    expect(end.winner).toBe('b');
    expect(end.scores.b).toBeGreaterThan(0);
  });

  it('gives a phone its own drawing only, and the TV all of them; no words to come', () => {
    let g = timer(start(), 'word').game;
    g = act(g, 'stroke', 'a', { points: [0, 255, 16, 32], start: true }).game;
    const mine = viewFor(g, 'a');
    expect(mine.myDrawing).toBe('00ff1020');
    expect(viewFor(g, 'b').myDrawing).toBe('');
    expect(mine.drawings).toBeUndefined();
    expect(mine.words).toBeUndefined();
    const tv = manifest.hostView(g.state);
    expect(tv.drawings).toEqual({ a: '00ff1020', b: '' });
    expect(tv.words).toBeUndefined();
    expect(tv.myDrawing).toBeUndefined();
    expect(decode(encode([[1, 2, 3, 4], [5, 6]]))).toEqual([[1, 2, 3, 4], [5, 6]]);
  });
});
