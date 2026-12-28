import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// The games folder must run on its own, so the quiz engine exists twice. They must be one engine.
describe('the two copies of the quiz engine', () => {
  it('have the same text', () => {
    const read = path => {
      const text = readFileSync(new URL(path, import.meta.url), 'utf8');
      const start = text.indexOf('/**\n * Deterministic shuffle');
      const end = text.indexOf('export const quizEngine = createQuizEngine();');
      expect(start).toBeGreaterThan(-1);
      expect(end).toBeGreaterThan(start);
      return text.slice(start, end);
    };
    expect(read('../../games/_sdk/index.js')).toBe(read('../../src/games/quiz-engine.js'));
  });
});
