// Music Quiz's numbers for the statistics.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { checkFacts, checkRecord } from '../../src/stats/record.js';
import { buildMusicQuestions } from '../../src/fetcher/deezer.js';
import { act, createTestGame, defaultSdk, isOver } from '../_sdk/index.js';
import defineGame from './index.js';

const manifest = defineGame(defaultSdk);
const { stats } = manifest;
const TRACKS = [['Take On Me', 'a-ha'], ['Thriller', 'Michael Jackson'], ['Africa', 'Toto'], ['Jump', 'Van Halen'], ['Holiday', 'Madonna']]
  .map(([title, artist], i) => ({ id: 100 + i, title, artist, album: '', cover: 'https://cdn/c.jpg', preview: `https://cdn/${'x'.repeat(500)}.mp3`, rank: i }));

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-31T20:00:00Z')); });
afterEach(() => vi.useRealTimers());

function playIn(language) {
  const usedIds = new Set(['dz_102', 'dz_103', 'dz_104']);
  const questions = buildMusicQuestions(TRACKS, 2, { usedIds, category: '80s Hits', rng: () => 0.5, language });
  let game = createTestGame(manifest, ['a', 'b'], { questions, questionDuration: 20000, language }), memo;
  const step = (type, playerId, payload) => {
    const before = game.state;
    const { game: next, events } = act(game, type, playerId, payload);
    game = next;
    memo = stats.follow(memo, { before, after: game.state, action: { type, playerId, ...payload }, events, at: Date.now() });
  };
  const next = () => step('timerExpired', undefined, { phase: game.state.phase });
  next();
  for (const q of questions) {
    vi.advanceTimersByTime(4000);
    step('answer', 'a', { answerId: q.correct_answer });
    vi.advanceTimersByTime(6000);
    step('answer', 'b', { answerId: q.incorrect_answers[1] });
    next();
    next();
    if (game.state.phase === 'between') next();
  }
  return { questions, out: stats.collect(game.state, memo, { end: 'finished', result: isOver(game) }) };
}

describe('Music Quiz statistics', () => {
  it('is the same file as in Quiz: a released game cannot share one', () => {
    const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
    expect(read('./stats.js')).toBe(read('../quiz-trivia/stats.js'));
    expect(checkFacts(stats.facts)).toBeNull();
  });

  it('says which song was asked about and what about it, the same in both languages', () => {
    const { questions, out } = playIn('en');
    const [artist, title] = questions;
    expect(out.questions).toEqual([
      {
        key: `${artist.id}_artist`, text: `Who is the artist? (${artist.media.title})`, topic: '80s Hits', difficulty: 'medium', right: artist.media.artist,
        answers: [{ choice: artist.correct_answer, right: true, ms: 4000 }, { choice: artist.incorrect_answers[1], right: false, ms: 10000 }], missed: 0,
      },
      {
        key: `${title.id}_title`, text: `What's the song called? (${title.media.artist})`, topic: '80s Hits', difficulty: 'medium', right: title.media.title,
        answers: [{ choice: title.correct_answer, right: true, ms: 4000 }, { choice: title.incorrect_answers[1], right: false, ms: 10000 }], missed: 0,
      },
    ]);
    expect(out.facts).toEqual({ questions: 2, rightShare: 50, lead: 1800 });   // 900 for each answer
    expect(out.seats.b).toMatchObject({ answerMs: 10000, right: 0, bestStreak: 0 });
    expect(JSON.stringify(out)).not.toContain('http');
    expect(playIn('sv').out).toEqual(out);
    expect(checkRecord({
      v: 1, id: '0b0f7f0e-3f8b-4c86-9d52-6a1f3f0f2b11', game: 'music-quiz', gameVersion: '1.3.0', serverVersion: '2.129.0',
      startedAt: '2026-12-31T20:00:00.000Z', ms: 60000, end: 'finished', language: 'en', pot: false, level: out.level, options: {}, facts: out.facts,
      seats: ['a', 'b'].map(id => ({ robot: null, score: 0, place: null, won: null, left: false, facts: out.seats[id] })), questions: out.questions,
    })).toBeNull();
  });
});
