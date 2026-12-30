import { describe, it, expect } from 'vitest';
import { shareQuestions, takeTurns, chosenCategories } from '../../games/_sdk/index.js';

describe('Sharing the questions between categories', () => {
  for (const amount of [5, 10, 15]) {
    it(`gives 1 to 9 categories equal parts of ${amount} questions`, () => {
      for (let n = 1; n <= 9; n++) {
        const shares = shareQuestions(Array.from({ length: n }, (_, i) => i + 1), amount);
        const counts = shares.map(s => s.count);
        expect(shares).toHaveLength(Math.min(n, amount));
        expect(counts.reduce((a, b) => a + b, 0)).toBe(amount);
        expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
        expect(counts).toEqual([...counts].sort((a, b) => b - a));   // the most voted get what is left over
        expect(takeTurns(shares)).toHaveLength(amount);
      }
    });
  }

  it('lets the categories take turns', () => {
    expect(takeTurns(shareQuestions([7, 8], 5))).toEqual([7, 8, 7, 8, 7]);
    expect(shareQuestions([], 10)).toEqual([]);
  });

  it('reads the vote, or the single category of an API start', () => {
    expect(chosenCategories({ categories: [3, 3, 'x', 4], categoryId: 9 })).toEqual([3, 4]);
    expect(chosenCategories({ categoryId: 9 })).toEqual([9]);
    expect(chosenCategories({})).toEqual([]);
  });
});
