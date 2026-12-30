// The countdown that starts a game once the players have voted.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Room } from '../../src/session/room.js';
import { createAutoStart, ALL_VOTED_MS, SETUP_MS, AFTER_CHANGE_MS, MAJORITY_MS } from '../../src/transport/auto-start.js';

describe('auto start', () => {
  let room, start, auto, open;
  beforeEach(() => {
    vi.useFakeTimers();
    room = new Room('AUTO');
    open = true;
    start = vi.fn(async () => { room.game = {}; });
    auto = createAutoStart({ start, isOpen: () => open });
  });
  afterEach(() => { auto.stop(); vi.useRealTimers(); });

  const join = n => Array.from({ length: n }, (_, i) => room.addPlayer('P' + i).playerId);
  // Sjuan has no settings to wait for.
  const vote = (id, game = 'card-sjuan', opts) => { room.suggestGame(id, game); auto.check(room, opts); };
  const left = () => room.getState().countdown?.secondsLeft ?? null;

  it('starts 5 seconds after everyone has voted, once', () => {
    const [a, b] = join(2);
    vote(a);
    expect(left()).toBeNull();   // half is not more than half
    vote(b);
    expect(left()).toBe(5);
    vi.advanceTimersByTime(ALL_VOTED_MS - 1);
    expect(start).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    auto.check(room);
    vi.advanceTimersByTime(MAJORITY_MS);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('gives the rest 30 seconds once more than half have voted', () => {
    const [a, b, c, d] = join(4);
    vote(a); vote(b);
    expect(left()).toBeNull();
    vote(c);
    expect(left()).toBe(30);
    vi.advanceTimersByTime(10_000);
    auto.check(room);            // any lobby change: the clock keeps running
    expect(left()).toBe(20);
    vote(d);
    expect(left()).toBe(5);
  });

  it('the last vote never moves the start further away', () => {
    const [a, b, c] = join(3);
    vote(a); vote(b);
    vi.advanceTimersByTime(MAJORITY_MS - 2000);
    vote(c);
    expect(left()).toBe(2);
  });

  it('starts without the idle phone when the 30 seconds are up', () => {
    const [a, b] = join(3);
    vote(a); vote(b);
    vi.advanceTimersByTime(MAJORITY_MS);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('runs again after a changed vote and stops when a vote is taken back', () => {
    const [a, b] = join(2);
    vote(a, 'tennis'); vote(b, 'tennis');
    vi.advanceTimersByTime(4000);
    vote(b, 'shithead', { restart: true });
    expect(left()).toBe(15);
    vote(b, null);
    expect(left()).toBeNull();
    vi.advanceTimersByTime(MAJORITY_MS);
    expect(start).not.toHaveBeenCalled();
  });

  it('a new player gets time to vote; one who drops off is not waited for', () => {
    const [a, b] = join(2);
    vote(a); vote(b);
    const { playerId: late } = room.addPlayer('Late');
    auto.check(room);
    expect(left()).toBe(30);
    room.players.get(late).connected = false;
    auto.check(room);
    expect(left()).toBe(5);
  });

  it('gives a group 15 seconds when the game has settings', () => {
    const [a, b] = join(2);
    vote(a, 'tennis'); vote(b, 'tennis');
    expect(left()).toBe(15);
    vi.advanceTimersByTime(SETUP_MS);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('a changed setting never leaves less than 10 seconds, and never takes any away', () => {
    const [a, b] = join(2);
    vote(a, 'tennis'); vote(b, 'tennis');
    vi.advanceTimersByTime(3000);
    auto.check(room, { changed: true });
    expect(left()).toBe(12);
    vi.advanceTimersByTime(8000);
    auto.check(room, { changed: true });
    expect(left()).toBe(AFTER_CHANGE_MS / 1000);
    expect(room.autoStart.mode).toBe('all');
  });

  it('draws a tie when the countdown starts and says so', () => {
    const [a, b] = join(2);
    vote(a, 'quiz'); vote(b, 'shithead');
    const state = room.getState();
    expect(state.countdown.tie).toBe(true);
    expect(['quiz', 'shithead']).toContain(state.leadingGame);
  });

  it('somebody alone gets no countdown and starts when they want', () => {
    const [a] = join(1);
    expect(auto.startNow(room)).toBe(false);   // nothing voted for
    vote(a, 'tennis');
    vi.advanceTimersByTime(MAJORITY_MS * 10);
    expect(left()).toBeNull();
    expect(start).not.toHaveBeenCalled();
    expect(auto.startNow(room)).toBe(true);
    expect(auto.startNow(room)).toBe(false);   // it is running
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('nobody in a group can start it alone', () => {
    const [a, b] = join(2);
    vote(a);
    expect(auto.startNow(room)).toBe(false);
    vote(b);
    expect(auto.startNow(room)).toBe(false);
  });

  it('stops counting when everyone but one has left', () => {
    const [a, b] = join(2);
    vote(a); vote(b);
    room.players.get(b).connected = false;
    auto.check(room);
    expect(left()).toBeNull();
    expect(auto.startNow(room)).toBe(true);
  });

  it('does nothing in a room that was closed', () => {
    const [a, b] = join(2);
    vote(a); vote(b);
    open = false;
    vi.advanceTimersByTime(ALL_VOTED_MS);
    expect(start).not.toHaveBeenCalled();
  });

  it('leaves the topic vote when the players switch to a game without topics', () => {
    const [a, b] = join(2);
    vote(a, 'quiz'); vote(b, 'quiz');
    room.votingActive = true;
    room.availableCategories = [{ id: 9, name: 'General' }];
    auto.check(room);
    expect(room.getState().vote).toEqual({ voted: 0, total: 2 });
    vote(a, 'shithead');
    expect(room.votingActive).toBe(true);      // one of two is only a tie: the quiz stays
    vote(b, 'shithead');
    expect(room.votingActive).toBe(false);
    expect(room.getState()).toMatchObject({ leadingGame: 'shithead', vote: { voted: 2, total: 2 } });
  });

  it('leaves the categories of one quiz when the players switch to the other quiz', () => {
    const [a, b] = join(2);
    vote(a, 'quiz'); vote(b, 'quiz');
    room.openCategories('quiz', [{ id: 9, name: 'General' }]);
    auto.check(room);
    vote(a, 'music-quiz');
    expect(room.votingActive).toBe(true);
    vote(b, 'music-quiz');
    expect(room.votingActive).toBe(false);
    expect(room.getState()).toMatchObject({ leadingGame: 'music-quiz', vote: { voted: 2, total: 2 } });
  });

  it('a pot room waits until at least 4 have paid and every one of them is ready', () => {
    const ids = join(6);
    room.pot = { gameType: 'quiz', status: 'collecting', entries: new Map(), stake: 20, bankPct: 5 };
    const pay = id => room.pot.entries.set(id, { paid: true });
    ids.slice(0, 3).forEach(id => { pay(id); room.setReady(id, true); });
    auto.check(room);
    expect(left()).toBeNull();                 // three is too few
    pay(ids[3]);
    auto.check(room);
    vi.advanceTimersByTime(MAJORITY_MS * 2);
    expect(start).not.toHaveBeenCalled();      // no majority rule with money in it
    room.setReady(ids[3], true);
    auto.check(room);
    expect(left()).toBe(5);
    pay(ids[4]);                               // a fifth pays in during the countdown
    auto.check(room);
    expect(left()).toBeNull();
  });
});
