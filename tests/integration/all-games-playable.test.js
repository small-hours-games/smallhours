import { describe, it, expect, vi } from 'vitest';

// The quiz's prepare() fetches questions from OpenTrivia DB. Serve canned questions
// instead so this test runs offline and doesn't write the on-disk question cache.
vi.mock('../../src/fetcher/cached-fetcher.js', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchQuestions: vi.fn(async (categoryId, amount = 10) => ({
    ok: true,
    questions: Array.from({ length: amount }, (_, i) => ({
      id: `q${i}`,
      question: `Question ${i}?`,
      correct_answer: 'Right',
      incorrect_answers: ['Wrong 1', 'Wrong 2', 'Wrong 3'],
      category: 'General Knowledge',
      difficulty: 'easy',
    })),
  })),
}));

import { Room } from '../../src/session/room.js';
import { createGame, processAction, checkEnd } from '../../src/engine/engine.js';
import hilow from '../../games/card-hilow/rules.js';

const ALL_GAMES = ['quiz', 'card-palace', 'card-gin-rummy', 'card-hilow', 'card-sjuan', 'card-uno', 'shithead', 'gin-rummy'];

describe('all games are registered and startable', () => {
  it('offers only games with screens', () => {
    const r = new Room('T1');
    r.addPlayer('A'); r.addPlayer('B'); r.addPlayer('C');
    const avail = r.availableGames().map(g => g.type);
    expect(avail).toContain('card-palace');
    expect(avail).not.toContain('card-hilow');
  });

  it('every game type can be instantiated via the engine (including legacy aliases)', async () => {
    for (const type of ALL_GAMES) {
      const r = new Room('R_' + type);
      // gin-rummy needs exactly 2; others fine with 2-3.
      const players = (type === 'gin-rummy' || type === 'card-gin-rummy') ? ['A', 'B'] : ['A', 'B', 'C'];
      for (const p of players) r.addPlayer(p);
      const game = await r.startGame(type, {});
      expect(game, `game ${type} should start`).not.toBeNull();
      expect(r.game).not.toBeNull();
      r.endGame();
    }
  });

  it('hilow can be played to a winner and produced winner in endIf', () => {
    let g = createGame(hilow, { players: ['A', 'B'], config: { target: 1 } });
    let guard = 0;
    while (!checkEnd(g) && guard < 300) {
      const s = g.state;
      const active = s.activePlayer;
      const guesser = s.players.find(p => p !== active);
      g = processAction(g, { type: 'guess', playerId: guesser, direction: 'higher' }).game;
      guard++;
    }
    const end = checkEnd(g);
    expect(end).not.toBeNull();
    expect(end.winner).toBeTruthy();
  });
});
