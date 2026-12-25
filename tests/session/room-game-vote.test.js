import { describe, it, expect } from 'vitest';
import { Room } from '../../src/session/room.js';

function roomWith(n) {
  const room = new Room('TEST');
  const ids = [];
  for (let i = 0; i < n; i++) ids.push(room.addPlayer(`P${i}`).playerId);
  return { room, ids };
}

describe('Room game vote resolution', () => {
  it('returns null when nobody has voted', () => {
    const { room } = roomWith(3);
    expect(room.resolveWinningGame()).toBeNull();
    expect(room.getState().leadingGame).toBeNull();
  });

  it('picks the most-voted game', () => {
    const { room, ids } = roomWith(3);
    room.suggestGame(ids[0], 'shithead');
    room.suggestGame(ids[1], 'quiz');
    room.suggestGame(ids[2], 'quiz');
    expect(room.resolveWinningGame()).toBe('quiz');
    expect(room.getState().leadingGame).toBe('quiz');
  });

  it('draws a tie at random, whoever joined first', () => {
    const drawn = new Set();
    for (let i = 0; i < 200; i++) {
      const { room, ids } = roomWith(2);
      room.suggestGame(ids[0], 'quiz');
      room.suggestGame(ids[1], 'shithead');
      expect(room.resolveWinningGame()).toBeNull();   // not drawn yet
      room.drawTie();
      drawn.add(room.resolveWinningGame());
    }
    expect([...drawn].sort()).toEqual(['quiz', 'shithead']);
  });

  it('counts only connected players and lets a vote be taken back', () => {
    const { room, ids } = roomWith(3);
    room.suggestGame(ids[0], 'quiz');
    room.suggestGame(ids[1], 'quiz');
    expect(room.voteStatus()).toMatchObject({ voted: 2, total: 3 });
    room.players.get(ids[0]).connected = false;
    expect(room.voteStatus()).toMatchObject({ voted: 1, total: 2 });
    room.suggestGame(ids[1], null);
    expect(room.voteStatus()).toMatchObject({ voted: 0, total: 2 });
    expect(room.resolveWinningGame()).toBeNull();
  });

  it('lets only voters of the leading game set its options', () => {
    const { room, ids } = roomWith(3);
    room.suggestGame(ids[0], 'shithead');
    room.suggestGame(ids[1], 'shithead');
    room.suggestGame(ids[2], 'quiz');
    expect(room.setGameOptions(ids[2], 'shithead', { decks: 4 })).toBe(false);
    expect(room.setGameOptions(ids[2], 'quiz', { questionCount: 1 })).toBe(false);
    expect(room.setGameOptions(ids[1], 'shithead', { junk: 'x'.repeat(5000) })).toBe(false);
    expect(room.setGameOptions(ids[1], 'shithead', { decks: 2 })).toBe(true);
    expect(room.getState().gameOptions).toEqual({ decks: 2 });
  });

  it('ignores games incompatible with the player count', () => {
    const { room, ids } = roomWith(3);
    room.suggestGame(ids[0], 'gin-rummy'); // two players at most
    room.suggestGame(ids[1], 'gin-rummy');
    expect(room.resolveWinningGame()).toBeNull();
  });
});
