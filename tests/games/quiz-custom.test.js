import { describe, it, expect } from 'vitest';
import { validateQuizSpec, buildCustomQuizDefinition } from '../../src/games/quiz-custom.js';
import { createGame, processAction, getView } from '../../src/engine/engine.js';

describe('Custom quizzes made through the API', () => {
  it('keep the length their author gave them, whatever a phone sends', async () => {
    const questions = Array.from({ length: 6 }, (_, i) => ({ question: 'Q' + i, correctAnswer: 'Yes', incorrectAnswers: ['A', 'B', 'C'] }));
    const definition = buildCustomQuizDefinition(validateQuizSpec({ id: 'long-quiz', label: 'Long', tts: false, questions }).spec);
    const { config } = await definition.prepare({ questionCount: 1 });
    expect(createGame(definition, { players: ['p1'], config }).state.questions).toHaveLength(6);
  });

  it('play with their own questions, picture and time limit', async () => {
    const { spec } = validateQuizSpec({
      id: 'pub-quiz', label: 'Pub Quiz', tts: false, phases: { question: 30000 },
      questions: [{ question: 'Pick one', correctAnswer: 'Yes', incorrectAnswers: ['A', 'B', 'C', 'D', 'E'], imageUrl: 'https://example.com/yes.jpg' }],
    });
    const definition = buildCustomQuizDefinition(spec);
    const { config } = await definition.prepare({});
    let game = createGame(definition, { players: ['p1'], config });
    game = processAction(game, { type: 'timerExpired', phase: 'countdown' }).game;
    const { answers } = getView(game, 'p1').question;
    expect(answers).toHaveLength(4);
    expect(answers).toContain('Yes');

    // Half of this quiz's own 30 seconds gone: half of the speed points.
    game = { ...game, state: { ...game.state, questionStartTime: Date.now() - 15000 } };
    game = processAction(game, { type: 'answer', playerId: 'p1', answerId: 'Yes' }).game;
    game = processAction(game, { type: 'timerExpired', phase: 'question' }).game;
    const view = getView(game, 'p1');
    expect(view.roundResults.p1.points).toBeGreaterThan(740);
    expect(view.roundResults.p1.points).toBeLessThanOrEqual(750);
    expect(view.question.image).toBe('https://example.com/yes.jpg');
  });
});
