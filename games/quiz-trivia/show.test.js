import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { quizEngine as quiz, answerPoints, streakBonus, awardsOf } from '../_sdk/index.js';

const questions = n => Array.from({ length: n }, (_, i) => ({
  id: 'q' + i, question: 'Q' + i, correct_answer: 'right', incorrect_answers: ['w1', 'w2', 'w3'], category: 'c', difficulty: 'easy',
}));
const start = (players, n = 4, config = {}) => quiz.setup({ players, config: { questions: questions(n), ...config } });
const act = (state, type, payload = {}) => quiz.actions[type](state, payload).state;
const tick = (state, phase = state.phase) => act(state, 'timerExpired', { phase });
const answer = (state, playerId, answerId = 'right', powerupType) => act(state, 'answer', { playerId, answerId, powerupType });

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(100000); });
afterEach(() => vi.useRealTimers());

/** Plays one question from its start to the next one; `given` is { playerId: answer }. */
function round(state, given) {
  for (const [id, a] of Object.entries(given)) state = answer(state, id, a);
  const reveal = tick(state);
  const next = tick(reveal);
  return { reveal, next: next.phase === 'between' ? tick(next) : next };
}

describe('tempo', () => {
  it('locks the question when the last player has answered, and then reveals', () => {
    let s = tick(start(['a', 'b']));
    s = answer(s, 'a');
    expect(s.phase).toBe('question');
    s = answer(s, 'b', 'w1');
    expect(s.phase).toBe('locked');
    expect(quiz.view(s, 'a').question.answers).toHaveLength(4);
    expect(quiz.view(s, 'a').correctAnswer).toBeUndefined();
    s = tick(s, 'locked');
    expect(s.phase).toBe('reveal');
    expect(s.scores.a).toBe(1000);
  });

  it('does not wait for somebody who gave up, and they cannot win', () => {
    let s = answer(answer(tick(start(['a', 'b', 'c'])), 'a'), 'b', 'w1');
    s = act(s, 'forfeit', { playerId: 'c' });
    expect(s.phase).toBe('locked');
    expect(quiz.view(s, 'a').out).toEqual(['c']);
    expect(quiz.endIf({ ...s, phase: 'finished', scores: { a: 10, b: 5, c: 99 } }).winner).toBe('a');
  });

  it('tells who has answered but not what', () => {
    const s = answer(tick(start(['a', 'b'])), 'a', 'w1');
    const seen = quiz.view(s, 'b');
    expect(seen.answered).toEqual(['a']);
    expect(seen.playerAnswers).toBeUndefined();
  });
});

describe('a quiz of 5, 10 or 15 questions', () => {
  /** The question each full standings come before, and the ones that count double. */
  function played(n, config) {
    let s = tick(start(['a', 'b'], n, config));
    const standings = [], double = [];
    while (s.phase !== 'finished') {
      if (s.phase === 'question' && quiz.view(s, 'a').finalQuestion) double.push(s.currentQuestion + 1);
      if (s.phase === 'between') standings.push(s.currentQuestion + 1);
      s = tick(s);
    }
    return { standings, double, last: s.currentQuestion + 1 };
  }

  it('has halftime in the middle (not in the short one), and the standings before a double last question', () => {
    expect(played(5)).toEqual({ standings: [5], double: [5], last: 5 });
    expect(played(10)).toEqual({ standings: [6, 10], double: [10], last: 10 });
    expect(played(15)).toEqual({ standings: [9, 15], double: [15], last: 15 });
  });
});

describe('streaks and the last question', () => {
  it('gives 100, 200, then 300 from the third right answer in a row', () => {
    expect([1, 2, 3, 4, 5, 9].map(streakBonus)).toEqual([0, 0, 100, 200, 300, 300]);
  });

  it('adds the bonus to the points, and doubles only the last question itself', () => {
    let s = tick(start(['a', 'b'], 4));
    const points = [];
    for (let i = 0; i < 4; i++) {
      const r = round(s, { a: 'right', b: 'w1' });
      points.push(r.reveal.roundResults.a.points);
      s = r.next;
    }
    expect(points).toEqual([1000, 1000, 1100, 2200]);
    expect(s.phase).toBe('finished');
  });

  it('shows the last question as the final one, but not in a very short quiz', () => {
    expect(quiz.view({ ...start(['a'], 4), currentQuestion: 3 }, 'a').finalQuestion).toBe(true);
    expect(quiz.view({ ...start(['a'], 2), currentQuestion: 1 }, 'a').finalQuestion).toBeUndefined();
  });
});

describe('Freeze', () => {
  it('stops the points from falling for the one who used it', () => {
    let s = tick(start(['a', 'b']));
    vi.advanceTimersByTime(3000);
    s = act(s, 'useFreeze', { playerId: 'a' });
    vi.advanceTimersByTime(9000);
    s = answer(answer(s, 'a'), 'b');
    expect(quiz.view(s, 'a').myFrozenAt).toBe(3);
    expect(quiz.view(s, 'b').myFrozenAt).toBeUndefined();
    s = tick(s);
    expect(s.scores).toEqual({ a: 900, b: 600 });
  });

  it('works once, and only before answering', () => {
    let s = act(tick(start(['a', 'b'])), 'useFreeze', { playerId: 'a' });
    expect(quiz.actions.useFreeze(s, { playerId: 'a' }).events[0].type).toBe('error');
    s = answer(s, 'b');
    expect(quiz.actions.useFreeze(s, { playerId: 'b' }).events[0].type).toBe('error');
    expect(quiz.view(s, 'b').powerupsUsed).toEqual({ a: ['freeze'] });
  });
});

describe('a classic (pot) game', () => {
  it('keeps the full clock and the plain points, without Freeze', () => {
    let s = tick(start(['a', 'b'], 4, { classic: true }));
    expect(s.powerups.a).toEqual({ double: true, fifty: true, freeze: false });
    for (let i = 0; i < 4; i++) {
      s = answer(answer(s, 'a'), 'b', 'w1');
      expect(s.phase).toBe('question');
      const reveal = tick(s);
      expect(reveal.roundResults.a.points).toBe(1000);
      s = tick(reveal);
      if (s.phase === 'between') s = tick(s);
    }
    expect(s.scores.a).toBe(4000);
  });
});

describe('the full standings', () => {
  it.each([[1, []], [2, [1]], [3, [2]], [5, [4]], [6, [3, 5]], [7, [4, 6]], [10, [5, 9]]])('%i questions: after question %j', (n, after) => {
    let s = tick(start(['a', 'b'], n));
    const seen = [];
    for (let i = 1; i <= n; i++) {
      s = tick(answer(s, 'a'));
      const straight = !after.includes(i) && i < n;
      expect(!!quiz.view(s, 'a').straightOn).toBe(straight);
      s = tick(s);
      if (s.phase === 'between') { seen.push(i); s = tick(s); }
      if (i < n) expect(s).toMatchObject({ phase: 'question', currentQuestion: i, round: i, answers: {}, reactions: [] });
    }
    expect(s.phase).toBe('finished');
    expect(seen).toEqual(after);
  });
});

describe('reactions', () => {
  it('are allowed at the reveal only, three each, and start over with the next question', () => {
    let s = tick(start(['a', 'b']));
    expect(act(s, 'react', { playerId: 'a', reaction: 0 })).toBe(s);
    s = tick(s);
    for (let i = 0; i < 5; i++) s = act(s, 'react', { playerId: 'a', reaction: 1 });
    expect(quiz.view(s, 'b').reactions).toHaveLength(3);
    expect(act(s, 'react', { playerId: 'b', reaction: 99 })).toBe(s);
    expect(act(s, 'react', { playerId: 'stranger', reaction: 1 })).toBe(s);
    s = tick(tick(s));
    expect(s.reactions).toEqual([]);
  });
});

describe('places and awards', () => {
  it('gives the same place for the same score and remembers the one before', () => {
    const { reveal } = round(tick(start(['a', 'b', 'c'])), { a: 'w1', b: 'right', c: 'right' });
    const v = quiz.view(reveal, 'a');
    expect(v.places).toEqual({ a: 3, b: 1, c: 1 });
    expect(v.previousPlaces).toEqual({ a: 1, b: 1, c: 1 });
    expect(v.myPlace).toBe(3);
  });

  it('names the fastest, the longest streak, the only one who knew and the comeback', () => {
    const stats = (right, bestStreak, fastest, alone, worstPlace) => ({ right, bestStreak, fastest, alone, worstPlace });
    const awards = awardsOf({
      scores: { a: 900, b: 500, c: 100 },
      stats: { a: stats(3, 3, 2400, 0, 3), b: stats(2, 1, 1240, 2, 2), c: stats(0, 0, null, 0, 3) },
    });
    expect(awards).toEqual([
      { id: 'fastest', playerId: 'b', value: 1.2 },
      { id: 'streak', playerId: 'a', value: 3 },
      { id: 'comeback', playerId: 'a', value: 2 },
      { id: 'alone', playerId: 'b', value: 2 },
    ]);
  });

  it('names no streak in a pot game', () => {
    const stats = bestStreak => ({ right: 4, bestStreak, fastest: 1000 + bestStreak, alone: 0, worstPlace: 1 });
    const state = { scores: { a: 900, b: 500 }, stats: { a: stats(4), b: stats(1) } };
    expect(awardsOf(state).map(a => a.id)).toContain('streak');
    expect(awardsOf({ ...state, classic: true }).map(a => a.id)).not.toContain('streak');
  });

  it('gives no awards to somebody playing alone', () => {
    expect(awardsOf(start(['a']))).toEqual([]);
  });

  it('sends the ending with the result', () => {
    let s = tick(start(['a', 'b'], 1));
    s = round(s, { a: 'right', b: 'w1' }).next;
    const end = quiz.endIf(s);
    expect(end).toMatchObject({ winner: 'a', totalQuestions: 1, results: { a: { right: 1 }, b: { right: 0 } } });
    expect(end.awards[0]).toMatchObject({ id: 'fastest', playerId: 'a' });
  });
});

it('explains the points in parts', () => {
  expect(answerPoints(0, 15000, true, { final: true, streak: 5 })).toEqual({
    points: 4300, base: 500, speed: 500, double: true, final: true, bonus: 300, streak: 5, seconds: 0,
  });
});

describe('what a phone may send', () => {
  it('refuses an answer that is not on the card, whatever it is', () => {
    const s = tick(start(['a', 'b']));
    for (const odd of ['x'.repeat(1000), null, 4, {}, ['right']]) expect(answer(s, 'a', odd).answers).toEqual({});
  });

  it('plays an answer with an unknown power-up as a normal answer', () => {
    for (const odd of ['constructor', '__proto__', ['double'], { toString: null }]) {
      const s = answer(tick(start(['a', 'b'])), 'a', 'right', odd);
      expect(s.answers.a.powerupType).toBeNull();
      expect(tick(answer(s, 'b')).scores.a).toBe(1000);
    }
  });

  it('keeps its own clock when the length of a question makes no sense', () => {
    for (const questionDuration of ['abc', -1, 0, 5, 1e12, NaN, {}]) expect(start(['a'], 4, { questionDuration }).questionDuration).toBe(15000);
    expect(start(['a'], 4, { questionDuration: 30000 }).questionDuration).toBe(30000);
  });
});

describe('who comes later', () => {
  it('is waited for after their first answer, right or wrong', () => {
    let s = answer(tick(start(['a'])), 'late', 'w1');
    expect(s.scores).toEqual({ a: 0, late: 0 });
    expect(s.phase).toBe('question');
    s = tick(tick(answer(s, 'a')));
    expect(s.phase).toBe('question');
    expect(answer(s, 'a').phase).toBe('question');
  });
});
