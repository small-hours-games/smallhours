// Records for tests: one of everything that a record can hold.
import { randomUUID } from 'node:crypto';

export const seat = (over = {}) => ({ robot: null, score: 0, place: 1, won: null, left: false, facts: {}, ...over });
export const record = (over = {}) => ({
  v: 1, id: randomUUID(), game: 'tennis', gameVersion: '1.1.0', serverVersion: '2.129.0',
  startedAt: '2026-12-30T20:15:00.000Z', ms: 540_000, end: 'finished', language: 'sv', pot: false, level: 'hard',
  options: { level: 'hard', place: 'surprise', length: 'short' }, facts: { points: 31 },
  seats: [seat({ score: 9, place: 2, won: false }), seat({ robot: 'Nova-7', score: 14, won: true })],
  questions: [], ...over,
});
export const question = (over = {}) => ({
  key: 'otdb_abc123', text: 'Which planet has the most moons?', topic: 'Science', difficulty: 'easy', right: 'Saturn',
  answers: [{ choice: 'Saturn', right: true, ms: 4200 }, { choice: 'Jupiter', right: false, ms: 2900 }], missed: 1, ...over,
});
export const quizRecord = (over = {}) => record({
  game: 'quiz', gameVersion: '1.3.0', level: null, options: { questionCount: 1 }, facts: {},
  seats: [seat({ score: 900, won: true }), seat({ score: 0, place: 2, won: false }), seat({ score: 0, place: 2, won: false, left: true })],
  questions: [question()], ...over,
});
