import { describe, expect, it } from 'vitest';
import { buildCustomQuizDefinition, validateQuizSpec } from '../../src/games/quiz-custom.js';
import { checkFacts, checkRecord } from '../../src/stats/record.js';
import { createGame, processAction } from '../../src/engine/engine.js';
import { record, seat } from './example.js';

describe("the statistics of somebody's own quiz", () => {
  it('count right, wrong and missed, and keep none of its words', async () => {
    const { spec } = validateQuizSpec({
      id: 'family-quiz', label: 'Family', tts: false,
      questions: [
        { id: 'otdb_0123456789ab', question: 'SECRET one?', correctAnswer: 'SECRETyes', incorrectAnswers: ['SECRETno'], category: 'SECRETtopic' },
        { id: 'SECRETid', question: 'SECRET two?', correctAnswer: 'SECRETyes', incorrectAnswers: ['SECRETno'], category: 'SECRETtopic' },
      ],
    });
    const def = buildCustomQuizDefinition(spec);
    expect(checkFacts(def.stats.facts)).toBeNull();
    const { config } = await def.prepare({ language: 'sv' });
    let game = createGame(def, { players: ['a', 'b', 'c'], config }), memo;
    const step = action => {
      const before = game.state;
      game = processAction(game, action).game;
      memo = def.stats.follow(memo, { before, after: game.state, action, events: [], at: Date.now() });
    };
    step({ type: 'timerExpired', phase: 'countdown' });
    step({ type: 'answer', playerId: 'a', answerId: 'SECRETyes' });
    step({ type: 'answer', playerId: 'b', answerId: 'SECRETno' });
    step({ type: 'timerExpired', phase: 'question' });
    const out = def.stats.collect(game.state, memo, { end: 'stopped', result: null });
    expect(out.facts).toEqual({ questions: 1, rightShare: 50 });
    expect(out.seats).toEqual({ a: { right: 1 }, b: { right: 0 }, c: { right: 0 } });
    expect(out.questions).toHaveLength(1);
    expect(out.questions[0].missed).toBe(1);
    expect(out.questions[0].answers.map(a => a.right)).toEqual([true, false]);
    const r = record({ game: spec.id, level: null, options: {}, facts: out.facts, questions: out.questions, seats: Object.values(out.seats).map(facts => seat({ facts })) });
    expect(checkRecord(r)).toBeNull();
    expect(JSON.stringify(r)).not.toMatch(/SECRET|otdb_/);
  });
});
