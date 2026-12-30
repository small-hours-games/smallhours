// The quiz's numbers for the statistics, from whole games with fixed times.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkFacts, checkRecord } from '../../src/stats/record.js';
import { buildCustomQuizDefinition, validateQuizSpec } from '../../src/games/quiz-custom.js';
import { act, createTestGame, defaultSdk, isOver, viewFor } from '../_sdk/index.js';
import defineGame from './index.js';
import { configureRules } from './rules.js';

const manifest = defineGame(defaultSdk);
const { stats } = manifest;

const question = (n, extra = {}) => ({
  id: `otdb_00000000000${n}`, question: `Question ${n}?`, correct_answer: `Right ${n}`,
  incorrect_answers: [`Wrong ${n}a`, `Wrong ${n}b`, `Wrong ${n}c`], category: 'Science & Nature', difficulty: 'easy', ...extra,
});

function freeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) Object.values(Object.freeze(o)).forEach(freeze);
  return o;
}

/** A game that is followed as the server does it. Every state is frozen, so a change to one throws. */
function play(players, config, definition = manifest) {
  let game = createTestGame(definition, players, config), memo;
  freeze(game.state);
  const run = {
    get state() { return game.state; },
    get memo() { return memo; },
    do(type, playerId, payload = {}) {
      const before = game.state;
      const { game: next, events } = act(game, type, playerId, payload);
      game = next;
      freeze(game.state);
      memo = freeze(stats.follow(memo, { before, after: game.state, action: { type, playerId, ...payload }, events, at: Date.now() }));
      return run;
    },
    next() { return run.do('timerExpired', undefined, { phase: game.state.phase }); },
    wait(ms) { vi.advanceTimersByTime(ms); return run; },
    collect(end = 'finished') { return stats.collect(game.state, memo, { end, result: isOver(game) }); },
  };
  return run;
}

const recordOf = (out, players, end = 'finished') => ({
  v: 1, id: '0b0f7f0e-3f8b-4c86-9d52-6a1f3f0f2b11', game: 'quiz', gameVersion: '1.3.0', serverVersion: '2.129.0',
  startedAt: '2026-12-31T20:00:00.000Z', ms: 60000, end, language: 'en', pot: false, level: out.level, options: {}, facts: out.facts,
  seats: players.map(id => ({ robot: null, score: 0, place: null, won: null, left: false, facts: out.seats[id] || {} })), questions: out.questions,
});

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-31T20:00:00Z')); });
afterEach(() => vi.useRealTimers());

describe('quiz statistics', () => {
  it('has a valid list of facts', () => expect(checkFacts(stats.facts)).toBeNull());

  it('counts a whole game: power-ups, a miss, a late joiner and somebody who gives up', () => {
    const g = play(['a', 'b'], { questions: [1, 2, 3].map(n => question(n)) }).wait(5000).next();
    g.wait(3000).do('answer', 'a', { answerId: 'Right 1' });
    g.wait(1000).do('answer', 'b', { answerId: 'Wrong 1b' });
    expect(g.state.phase).toBe('locked');
    g.wait(1000).next().wait(7500).next();
    g.wait(1000).do('useFifty', 'a').wait(1000).do('useFreeze', 'a').wait(4000).do('answer', 'a', { answerId: 'Right 2' });
    g.wait(1000).do('answer', 'c', { answerId: 'Wrong 2a' });
    g.do('answer', 'c', { answerId: 'Right 2' });   // refused: one answer each
    g.wait(8000).next().next().wait(5000).next();   // b never answered
    g.wait(1500).do('answer', 'a', { answerId: 'Right 3', powerupType: 'double' });
    g.wait(500).do('forfeit', 'c');
    g.wait(2500).do('answer', 'b', { answerId: 'Right 3' });
    expect(g.state.phase).toBe('locked');
    g.next().next();
    expect(g.state.phase).toBe('finished');

    const out = g.collect();
    // a: 900 + 933 (frozen at 2 s) + 950 doubled twice + 100 for three in a row. b: 850 doubled by the finale.
    expect(g.state.scores).toEqual({ a: 5733, b: 1700, c: 0 });
    expect(out.facts).toEqual({ questions: 3, rightShare: 67, lead: 4033 });
    expect(out.seats).toEqual({
      a: { answerMs: 3000, right: 3, bestStreak: 3, usedDouble: true, usedFifty: true, usedFreeze: true },
      b: { answerMs: 4250, right: 1, bestStreak: 1, usedDouble: false, usedFifty: false, usedFreeze: false },
      c: { answerMs: 7000, right: 0, bestStreak: 0 },
    });
    const about = n => ({ key: `otdb_00000000000${n}`, text: `Question ${n}?`, topic: 'Science & Nature', difficulty: 'easy', right: `Right ${n}` });
    expect(out.questions).toEqual([
      { ...about(1), answers: [{ choice: 'Right 1', right: true, ms: 3000 }, { choice: 'Wrong 1b', right: false, ms: 4000 }], missed: 0 },
      { ...about(2), answers: [{ choice: 'Right 2', right: true, ms: 6000 }, { choice: 'Wrong 2a', right: false, ms: 7000 }], missed: 1 },
      { ...about(3), answers: [{ choice: 'Right 3', right: true, ms: 1500 }, { choice: 'Right 3', right: true, ms: 4500 }], missed: 0 },
    ]);
    expect(out.level).toBeNull();
    expect(checkRecord(recordOf(out, ['a', 'b', 'c']))).toBeNull();
    for (const facts of [out.facts, ...Object.values(out.seats)]) for (const key of Object.keys(facts)) expect(stats.facts).toHaveProperty(key);
  });

  it('keeps the answers of the question a game was stopped in, but calls nobody late', () => {
    const g = play(['a', 'b'], { questions: [1, 2, 3].map(n => question(n)) }).next();
    g.wait(2000).do('answer', 'a', { answerId: 'Right 1' }).wait(13000).next().next();
    g.wait(1000).do('answer', 'b', { answerId: 'Wrong 2c' });
    const out = g.collect('stopped');
    expect(out.questions.map(q => [q.key, q.answers, q.missed])).toEqual([
      ['otdb_000000000001', [{ choice: 'Right 1', right: true, ms: 2000 }], 1],
      ['otdb_000000000002', [{ choice: 'Wrong 2c', right: false, ms: 1000 }], 0],
    ]);
    expect(out.facts).toEqual({ questions: 1, rightShare: 100 });
    expect(out.seats.b).toMatchObject({ answerMs: 1000, right: 0 });
    expect(checkRecord(recordOf(out, ['a', 'b'], 'stopped'))).toBeNull();
  });

  it('counts a question once when the game stops at the reveal or between two', () => {
    const g = play(['a'], { questions: [question(1), question(2)] }).next().next();
    expect(g.state.phase).toBe('reveal');
    expect(g.collect('left').questions).toHaveLength(1);
    expect(g.next().state.phase).toBe('between');
    expect(g.collect('left').questions).toHaveLength(1);
  });

  it('says little about a game stopped before the first question', () => {
    const out = play(['a'], { questions: [question(1)] }).collect('stopped');   // follow never ran
    expect(out).toEqual({ facts: { questions: 0 }, seats: { a: { usedDouble: false, usedFifty: false, usedFreeze: false } }, level: null, questions: [] });
    expect(checkRecord(recordOf(out, ['a'], 'stopped'))).toBeNull();
  });

  it('knows that a game for money has no Freeze, and waits out the clock', () => {
    const g = play(['a', 'b'], { classic: true, questions: [question(1)] }).next();
    g.wait(1500).do('answer', 'a', { answerId: 'Right 1' }).wait(1500).do('answer', 'b', { answerId: 'Wrong 1a' });
    expect(g.state.phase).toBe('question');
    const out = g.wait(12000).next().next().collect();
    expect(out.facts).toEqual({ questions: 1, rightShare: 50, lead: 950 });
    expect(out.seats.a).toEqual({ answerMs: 1500, right: 1, bestStreak: 1, usedDouble: false, usedFifty: false });
    expect(out.questions[0].missed).toBe(0);
  });

  it('counts a Swedish question as the English one', async () => {
    const english = [1, 2].map(n => question(n));
    const toSwedish = q => ({ ...q, language: 'sv', question: 'Fråga?', correct_answer: 'Rätt', incorrect_answers: ['Fel a', 'Fel b', 'Fel c'] });
    configureRules({ fetchQuestions: async () => ({ ok: true, questions: english }), translateQuestions: async qs => qs.map(q => (q.id.endsWith('1') ? toSwedish(q) : q)) });
    try {
      const { config } = await manifest.prepare({ questionCount: 2, language: 'sv' }, { usedQuestionIds: new Set() });
      const g = play(['a'], config).next();
      expect(g.state.questions.map(q => q.question)).toEqual(['Fråga?', 'Question 2?']);
      expect(JSON.stringify(viewFor({ definition: manifest, state: g.state }, 'a'))).not.toContain('Question 1?');
      g.wait(100).do('answer', 'a', { answerId: 'Fel b' }).next().next().next();
      const out = g.wait(200).do('answer', 'a', { answerId: 'Right 2' }).next().next().collect();
      expect(out.questions[0]).toMatchObject({ key: 'otdb_000000000001', text: 'Question 1?', right: 'Right 1', answers: [{ choice: 'Wrong 1b', right: false, ms: 100 }] });
      expect(out.questions[1]).toMatchObject({ text: 'Question 2?', answers: [{ choice: 'Right 2', right: true, ms: 200 }] });
      expect(JSON.stringify(out)).not.toMatch(/Fråga|Rätt|Fel/);
    } finally {
      configureRules(defaultSdk.content);
    }
  });

  it('keeps nothing of the words in a custom quiz, not even its ids', async () => {
    const { spec } = validateQuizSpec({ id: 'annas-party', label: 'Annas party', tts: false, questions: [
      { id: 'who does anna love', question: 'Who does Anna love?', correctAnswer: 'Bertil', incorrectAnswers: ['Cesar'] },
      { question: 'Where did they meet?', correctAnswer: 'Paris', incorrectAnswers: ['Rome'] },
    ] });
    const definition = buildCustomQuizDefinition(spec);
    const run = async () => {
      const { config } = await definition.prepare({});
      const g = play(['a'], config, definition).next();
      g.wait(700).do('answer', 'a', { answerId: g.state.questions[0].correct_answer }).next().next().next();
      return g.wait(800).do('answer', 'a', { answerId: g.state.questions[1].incorrect_answers[0] }).next().next().collect();
    };
    const out = await run();
    for (const q of out.questions) expect(q).toMatchObject({ key: expect.stringMatching(/^custom_[0-9a-f]{12}$/), text: null, topic: null, difficulty: null, right: null });
    expect(out.questions.map(q => q.answers)).toEqual([[{ choice: null, right: true, ms: 700 }], [{ choice: null, right: false, ms: 800 }]]);
    expect(JSON.stringify(out)).not.toMatch(/anna|bertil|cesar|paris|rome/i);
    expect(checkRecord(recordOf(out, ['a']))).toBeNull();
    expect((await run()).questions.map(q => q.key).sort()).toEqual(out.questions.map(q => q.key).sort());
  });

  it('fits a record at the largest size, and follows fast', () => {
    const ids = Array.from({ length: 20 }, (_, i) => `p${i}`);
    const long = 'x'.repeat(600);
    const g = play(ids, { questions: Array.from({ length: 50 }, (_, i) => question(1, { question: long, incorrect_answers: ['w'], correct_answer: `r${i}` })) }).next();
    while (g.state.phase !== 'finished') {
      if (g.state.phase === 'question') for (const id of ids) g.wait(10).do('answer', id, { answerId: 'w' });
      g.next();
    }
    const out = g.collect();
    expect(out.questions).toHaveLength(50);
    expect(checkRecord(recordOf(out, ids))).toBeNull();

    const after = { ...g.state, phase: 'reveal' }, before = { ...g.state, phase: 'question' };
    vi.useRealTimers();
    const start = performance.now();
    for (let i = 0; i < 1000; i++) stats.follow(g.memo, { before, after, at: 0 });
    expect((performance.now() - start) / 1000).toBeLessThan(0.5);   // ms a call, the slowest kind
  });
});
