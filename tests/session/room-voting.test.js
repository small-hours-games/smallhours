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
    // Keys should be category IDs (numbers as object keys → strings), not player IDs
    expect(Object.keys(state.voteTallies)).not.toContain(p1);
  });

  it('Test 5: resolveWinningCategory() returns category with most votes (plurality)', () => {
    const room = new Room('TEST');
    const { playerId: p1 } = room.addPlayer('Alice');
    const { playerId: p2 } = room.addPlayer('Bob');
    const { playerId: p3 } = room.addPlayer('Charlie');
    room.availableCategories = [{ id: 9, name: 'Gen' }, { id: 10, name: 'Books' }, { id: 11, name: 'Sci' }];
    room.categoryVotes.set(p1, 10);
    room.categoryVotes.set(p2, 10);
    room.categoryVotes.set(p3, 11);
    expect(room.resolveWinningCategory()).toBe(10);
  });

  it('Test 6: a tie between categories is drawn at random among the tied ones, and the draw stands', () => {
    const room = new Room('TEST');
    const ids = ['Alice', 'Bob', 'Charlie', 'Diana', 'Eve'].map(n => room.addPlayer(n).playerId);
    room.votingActive = true;
    room.availableCategories = [{ id: 9, name: 'Gen' }, { id: 10, name: 'Books' }, { id: 11, name: 'Sci' }];
    [9, 9, 10, 10, 11].forEach((cat, i) => room.categoryVotes.set(ids[i], cat));
    expect(room.resolveWinningCategory()).toBeNull();
    room.drawTie();
    const drawn = room.resolveWinningCategory();
    expect([9, 10]).toContain(drawn);
    for (let i = 0; i < 20; i++) { room.drawTie(); expect(room.resolveWinningCategory()).toBe(drawn); }
  });

  it('Test 7: votes of disconnected players do not count', () => {
    const room = new Room('TEST');
    const { playerId: p1 } = room.addPlayer('Alice');
    const { playerId: p2 } = room.addPlayer('Bob');
    room.votingActive = true;
    room.availableCategories = [{ id: 9, name: 'Gen' }, { id: 10, name: 'Books' }];
    room.categoryVotes.set(p1, 9);
    room.categoryVotes.set(p2, 10);
    room.players.get(p1).connected = false;
    expect(room.resolveWinningCategory()).toBe(10);
    expect(room.getState().voteTallies).toEqual({ 10: 1 });
  });

  it('Test 8: resolveWinningCategory() with no votes returns first available category ID', () => {
    const room = new Room('TEST');
    room.addPlayer('Alice');
    room.availableCategories = [{ id: 9, name: 'Gen' }, { id: 10, name: 'Books' }];
    // No votes
    expect(room.resolveWinningCategory()).toBe(9);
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
