import { describe, it, expect } from 'vitest';
import { Room } from '../../src/session/room.js';

describe('Room voting state', () => {
  it('Test 1: new Room has empty categoryVotes, empty availableCategories, votingActive false', () => {
    const room = new Room('TEST');
    expect(room.categoryVotes).toBeInstanceOf(Map);
    expect(room.categoryVotes.size).toBe(0);
    expect(room.availableCategories).toEqual([]);
    expect(room.votingActive).toBe(false);
  });

  it('Test 2: getState() does NOT include voting fields when votingActive is false', () => {
    const room = new Room('TEST');
    room.addPlayer('Alice');
    const state = room.getState();
    expect(state.votingActive).toBeUndefined();
    expect(state.availableCategories).toBeUndefined();
    expect(state.voteTallies).toBeUndefined();
  });

  it('Test 3: getState() includes availableCategories, voteTallies, votingActive when votingActive is true', () => {
    const room = new Room('TEST');
    room.addPlayer('Alice');
    room.votingActive = true;
    room.availableCategories = [{ id: 9, name: 'General Knowledge' }];
    const state = room.getState();
    expect(state.votingActive).toBe(true);
    expect(state.availableCategories).toEqual([{ id: 9, name: 'General Knowledge' }]);
    expect(state.voteTallies).toBeDefined();
  });

  it('Test 4: voteTallies is aggregated {categoryId: count}, not raw {playerId: categoryId}', () => {
    const room = new Room('TEST');
    const { playerId: p1 } = room.addPlayer('Alice');
    const { playerId: p2 } = room.addPlayer('Bob');
    const { playerId: p3 } = room.addPlayer('Charlie');
    room.votingActive = true;
    room.availableCategories = [{ id: 9, name: 'Gen' }, { id: 10, name: 'Books' }];
    room.categoryVotes.set(p1, 9);
    room.categoryVotes.set(p2, 9);
    room.categoryVotes.set(p3, 10);
    const state = room.getState();
    expect(state.voteTallies).toEqual({ 9: 2, 10: 1 });
  });

  /** A room whose players vote for these categories, one each; null has not voted. */
  function votes(...picks) {
    const room = new Room('TEST');
    const ids = picks.map((_, i) => room.addPlayer('P' + i).playerId);
    room.openCategories('quiz', [{ id: 9, name: 'Gen' }, { id: 10, name: 'Books' }, { id: 11, name: 'Sci' }]);
    picks.forEach((pick, i) => { if (pick) room.categoryVotes.set(ids[i], pick); });
    return { room, ids };
  }

  it('Test 5: every chosen category is in the game, in equal parts whatever the number of votes', () => {
    const { room } = votes(10, 10, 10, 11);
    expect(room.chosenCategories()).toEqual([10, 11]);
    expect(room.getState().categoryShares).toEqual({ 10: 5, 11: 5 });
  });

  it('Test 6: the most voted gets the question left over, and a tie is drawn once', () => {
    const { room } = votes(9, 11, 11);
    room.gameOptions.set('quiz', { questionCount: 5 });
    room.gameSuggestions.set([...room.players.keys()][0], 'quiz');
    expect(room.getState().categoryShares).toEqual({ 11: 3, 9: 2 });

    const firsts = new Set();
    for (let i = 0; i < 60; i++) {
      const tied = votes(9, 10).room;
      const [first] = tied.chosenCategories();
      for (let n = 0; n < 5; n++) expect(tied.chosenCategories()[0]).toBe(first);
      firsts.add(first);
    }
    expect([...firsts].sort()).toEqual([10, 9]);
  });

  it('Test 7: votes of disconnected players do not count', () => {
    const { room, ids } = votes(9, 10);
    room.players.get(ids[0]).connected = false;
    expect(room.chosenCategories()).toEqual([10]);
    expect(room.getState()).toMatchObject({ voteTallies: { 10: 1 }, categoryShares: { 10: 10 } });
  });

  it('Test 8: without votes no category is chosen', () => {
    const { room } = votes(null);
    expect(room.chosenCategories()).toEqual([]);
    expect(room.getState().categoryShares).toEqual({});
  });

  it('Test 9: removePlayer() also deletes from categoryVotes', () => {
    const room = new Room('TEST');
    const { playerId: p1 } = room.addPlayer('Alice');
    room.addPlayer('Bob'); // need 2 players so room isn't empty after removal
    room.categoryVotes.set(p1, 9);
    expect(room.categoryVotes.has(p1)).toBe(true);
    room.removePlayer(p1);
    expect(room.categoryVotes.has(p1)).toBe(false);
  });

  it('Test 10: startGame() resets votingActive, categoryVotes, availableCategories', async () => {
    const room = new Room('TEST');
    const { playerId: p1 } = room.addPlayer('Alice');
    room.addPlayer('Bob');
    room.votingActive = true;
    room.availableCategories = [{ id: 9, name: 'Gen' }];
    room.categoryVotes.set(p1, 9);

    // Start a simple game (hilow doesn't require async fetching)
    await room.startGame('hilow', {});

    expect(room.votingActive).toBe(false);
    expect(room.availableCategories).toEqual([]);
    expect(room.categoryVotes.size).toBe(0);
  });

  it('Test 11: endGame() resets votingActive, categoryVotes, availableCategories', () => {
    const room = new Room('TEST');
    const { playerId: p1 } = room.addPlayer('Alice');
    room.votingActive = true;
    room.availableCategories = [{ id: 9, name: 'Gen' }];
    room.categoryVotes.set(p1, 9);
    // Simulate a running game
    room.game = { id: 'fake-game' };

    room.endGame();

    expect(room.votingActive).toBe(false);
    expect(room.availableCategories).toEqual([]);
    expect(room.categoryVotes.size).toBe(0);
  });
});
