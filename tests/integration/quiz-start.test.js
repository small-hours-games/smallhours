// Integration test: Quiz game start flow through Room
// Tests that starting a quiz game fetches questions, creates game, and handles errors.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../src/fetcher/cached-fetcher.js', () => ({
  fetchQuestions: vi.fn(),
}));

import { fetchQuestions } from '../../src/fetcher/cached-fetcher.js';
import { Room } from '../../src/session/room.js';
import { questionHistory } from '../../src/fetcher/question-history.js';

describe('Quiz start flow', () => {
  let room;

  beforeEach(() => {
    questionHistory.clear();
    room = new Room('TEST');
    // Add connected players so startGame meets minPlayers for both quiz and hilow
    room.addPlayer('Alice');
    room.addPlayer('Bob');
  });

  afterEach(() => {
    // Vitest 4: restoreAllMocks no longer resets vi.fn() mocks, so reset them too.
    vi.resetAllMocks();
    vi.restoreAllMocks();
  });

  it('starts quiz with fetched questions', async () => {
    const mockQuestions = [
      {
        id: 'q1',
        question: 'Test question?',
        correct_answer: 'A',
        incorrect_answers: ['B', 'C', 'D'],
        category: 'General',
        difficulty: 'easy',
      },
    ];

    fetchQuestions.mockResolvedValue({ ok: true, questions: mockQuestions });

    const game = await room.startGame('quiz', { categoryId: 9, questionCount: 1 });

    expect(fetchQuestions).toHaveBeenCalledWith(9, 50, { difficulty: 'easy' });
    expect(game).not.toBeNull();
    expect(room.game).not.toBeNull();
    expect(room.game.state.questions).toHaveLength(1);
    expect(room.game.state.phase).toBe('countdown');
  });

  it('passes default amount when questionCount not specified', async () => {
    const mockQuestions = Array.from({ length: 10 }, (_, i) => ({
      id: `q${i}`,
      question: `Question ${i}?`,
      correct_answer: 'A',
      incorrect_answers: ['B', 'C', 'D'],
      category: 'General',
      difficulty: 'easy',
    }));

    fetchQuestions.mockResolvedValue({ ok: true, questions: mockQuestions });

    await room.startGame('quiz', {});

    expect(fetchQuestions).toHaveBeenCalledWith(undefined, 50, { difficulty: 'easy' });
  });

  const levelled = (id, difficulty) => ({ id, question: id + '?', correct_answer: 'A', incorrect_answers: ['B', 'C', 'D'], category: 'Test', difficulty });

  it('falls back to the mixed bucket when no easy questions can be fetched', async () => {
    fetchQuestions
      .mockResolvedValueOnce({ ok: false, error: { code: 'RATE_LIMITED', message: 'Too many requests' } })
      .mockResolvedValue({ ok: true, questions: [levelled('m1', 'medium')] });
    await room.startGame('quiz', { questionCount: 1 });
    expect(fetchQuestions).toHaveBeenLastCalledWith(undefined, 1);
    expect(room.game.state.questions[0].id).toBe('m1');
  });

  it('plays easy, then medium, and hard only when nothing else is left', async () => {
    fetchQuestions.mockResolvedValue({ ok: true, questions: [levelled('h1', 'hard'), levelled('m1', 'medium'), levelled('e1', 'easy')] });
    await room.startGame('quiz', { questionCount: 2 });
    expect(room.game.state.questions.map(q => q.id)).toEqual(['e1', 'm1']);
  });

  it('gives every question its turn, hard ones too, before any comes again', async () => {
    const all = [levelled('otdb_h', 'hard'), levelled('otdb_m', 'medium'), levelled('otdb_e', 'easy')];
    fetchQuestions.mockResolvedValue({ ok: true, questions: all });
    const order = [];
    for (let i = 0; i < 7; i++) {
      const next = new Room('R' + i); // a new room each time: the queue is shared
      next.addPlayer('Alice');
      await next.startGame('quiz', { questionCount: 1 });
      order.push(next.game.state.questions[0].id.slice(-1));
    }
    expect(order.join('')).toBe('emhemhe');
  });

  it('keeps the place of questions nobody got to see when a game stops early', async () => {
    const all = ['otdb_1', 'otdb_2', 'otdb_3'].map(id => levelled(id, 'easy'));
    fetchQuestions.mockResolvedValue({ ok: true, questions: all });
    await room.startGame('quiz', { questionCount: 3 });
    const [first] = room.game.state.questions;
    room.game = { ...room.game, state: { ...room.game.state, phase: 'question', currentQuestion: 0 } };
    room.endGame();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(await questionHistory.queue()).toEqual([first.id]);
  });

  it('throws when API fails', async () => {
    fetchQuestions.mockResolvedValue({
      ok: false,
      error: { code: 'RATE_LIMITED', message: 'Too many requests' },
    });

    await expect(room.startGame('quiz', {})).rejects.toThrow('Failed to fetch questions');
  });

  it('non-quiz games still work without fetching', async () => {
    const game = await room.startGame('hilow', {});

    expect(game).not.toBeNull();
    expect(room.game).not.toBeNull();
    expect(fetchQuestions).not.toHaveBeenCalled();
  });

  it('tracks used question IDs across quiz starts', async () => {
    const questions1 = [
      { id: 'otdb_aaa', question: 'Q1?', correct_answer: 'A', incorrect_answers: ['B','C','D'], category: 'Test', difficulty: 'easy' },
      { id: 'otdb_bbb', question: 'Q2?', correct_answer: 'A', incorrect_answers: ['B','C','D'], category: 'Test', difficulty: 'easy' },
    ];
    const questions2 = [
      { id: 'otdb_aaa', question: 'Q1?', correct_answer: 'A', incorrect_answers: ['B','C','D'], category: 'Test', difficulty: 'easy' },
      { id: 'otdb_ccc', question: 'Q3?', correct_answer: 'A', incorrect_answers: ['B','C','D'], category: 'Test', difficulty: 'easy' },
    ];

    fetchQuestions.mockResolvedValueOnce({ ok: true, questions: questions1 });
    await room.startGame('quiz', { questionCount: 2 });
    // Both questions were shown; one that was not would keep its place in the queue.
    room.game = { ...room.game, state: { ...room.game.state, phase: 'reveal', currentQuestion: 1 } };
    room.endGame();

    // Second game — same category returns overlapping questions
    fetchQuestions.mockResolvedValueOnce({ ok: true, questions: questions2 });
    await room.startGame('quiz', { questionCount: 1 });

    // otdb_aaa should be filtered out (already used), leaving otdb_ccc
    expect(room.game.state.questions).toHaveLength(1);
    expect(room.game.state.questions[0].id).toBe('otdb_ccc');
  });

  it('supplements with fresh fetch when too few unused questions', async () => {
    const cached = [
      { id: 'otdb_aaa', question: 'Q1?', correct_answer: 'A', incorrect_answers: ['B','C','D'], category: 'Test', difficulty: 'easy' },
    ];
    const fresh = [
      { id: 'otdb_aaa', question: 'Q1?', correct_answer: 'A', incorrect_answers: ['B','C','D'], category: 'Test', difficulty: 'easy' },
      { id: 'otdb_bbb', question: 'Q2?', correct_answer: 'A', incorrect_answers: ['B','C','D'], category: 'Test', difficulty: 'easy' },
    ];

    // First game shows otdb_aaa
    fetchQuestions.mockResolvedValueOnce({ ok: true, questions: cached });
    await room.startGame('quiz', { questionCount: 1 });
    room.game = { ...room.game, state: { ...room.game.state, phase: 'question' } };
    room.endGame();

    // Second game — cache returns only otdb_aaa (used), supplement fetch returns otdb_aaa + otdb_bbb
    fetchQuestions
      .mockResolvedValueOnce({ ok: true, questions: cached })   // first call: cache hit
      .mockResolvedValueOnce({ ok: true, questions: fresh });    // second call: supplement

    await room.startGame('quiz', { questionCount: 1 });
    expect(room.game.state.questions).toHaveLength(1);
    expect(room.game.state.questions[0].id).toBe('otdb_bbb');
  });

  it('usedQuestionIds is per-room instance', () => {
    const room2 = new Room('TST2');
    room2.addPlayer('Bob');

    expect(room.usedQuestionIds).not.toBe(room2.usedQuestionIds);
    expect(room.usedQuestionIds).toBeInstanceOf(Set);
    expect(room2.usedQuestionIds).toBeInstanceOf(Set);
  });
});
