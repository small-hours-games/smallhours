import { describe, it, expect } from 'vitest';
import { createTestGame, act, isOver } from '../_sdk/index.js';
import blackjack from './rules.js';
import stats from './stats.js';

/** Play with cards that are known: `deals` are the ranks in the order they are dealt, for each round. */
function run(players, deals, moves) {
  let game = createTestGame(blackjack, players, { rounds: 5 });
  let memo, round = 0;
  const stack = () => {
    const known = (deals[round++] || []).map((rank, i) => ({ id: `r${round}_${i}`, rank, suit: 's' }));
    game = { ...game, state: { ...game.state, shoe: [...game.state.shoe, ...known.reverse()] } };
  };
  stack();
  for (const [type, playerId, amount] of moves) {
    const r = act(game, type, playerId, { amount });
    memo = stats.follow(memo, { before: game.state, after: r.game.state, action: { type, playerId, amount }, events: r.events, at: 0 });
    const next = r.game.state.round > game.state.round;
    game = r.game;
    if (next) stack();
  }
  const result = isOver(game);
  return { ...stats.collect(game.state, memo, { end: result ? 'finished' : 'left', result }), state: game.state };
}
const none = { hands: 0, busts: 0, blackjacks: 0, doubles: 0, splits: 0 };

describe('Blackjack statistics', () => {
  it('count a bust, a blackjack and a dealer who goes bust', () => {
    // anna 10 + 6, bo ace + king, the dealer 9 + 9; then anna draws a king.
    const one = run(['anna', 'bo'], [[10, 1, 9, 6, 13, 9, 13]], [['placeBet', 'anna', 100], ['placeBet', 'anna', 100], ['placeBet', 'bo', 10], ['stand', 'bo'], ['hit', 'anna'], ['hit', 'anna']]);
    expect(one.facts).toEqual({ rounds: 1, dealerBusts: 0, houseWon: true });
    expect(one.seats).toEqual({ anna: { ...none, hands: 1, busts: 1 }, bo: { ...none, hands: 1, blackjacks: 1 } });
    // anna stands on 20; the dealer has 6 + 10 and draws a king.
    expect(run(['anna'], [[10, 6, 10, 10, 13]], [['placeBet', 'anna', 100], ['stand', 'anna']]).facts).toEqual({ rounds: 1, dealerBusts: 1, houseWon: false });
  });

  it('count a split pair as two hands, and a doubled bet', () => {
    // 8 + 8 against 10 + 7. Split: 8 + 3 and 8 + 10. The first is doubled and gets a 9.
    const { facts, seats } = run(['anna'], [[8, 10, 8, 7, 3, 10, 9]], [['placeBet', 'anna', 100], ['split', 'anna'], ['split', 'anna'], ['double', 'anna'], ['stand', 'anna']]);
    expect(seats.anna).toEqual({ ...none, hands: 2, doubles: 1, splits: 1 });
    expect(facts).toEqual({ rounds: 1, dealerBusts: 0, houseWon: false });
  });

  it('count each round once, through taps on ready and the time running out', () => {
    const { facts, seats, state } = run(['anna', 'bo'], [[10, 10, 10, 10, 10, 10], [10, 10, 10, 10, 10, 10]], [
      ['placeBet', 'anna', 10], ['placeBet', 'bo', 10], ['stand', 'anna'], ['stand', 'bo'],
      ['readyNextRound', 'anna'], ['readyNextRound', 'anna'], ['stand', 'bo'], ['timerExpired'],
      ['placeBet', 'anna', 10], ['placeBet', 'bo', 10], ['stand', 'anna'], ['stand', 'bo'], ['readyNextRound', 'bo'],
    ]);
    expect(state.round).toBe(2);
    expect(facts).toEqual({ rounds: 2, dealerBusts: 0, houseWon: false });
    expect(seats.anna).toEqual({ ...none, hands: 2 });
  });

  it('do not call the hand of somebody who gave up a bust', () => {
    const { facts, seats } = run(['anna', 'bo'], [[10, 10, 10, 6, 10, 10]], [['placeBet', 'anna', 10], ['placeBet', 'bo', 10], ['forfeit', 'anna'], ['stand', 'bo']]);
    expect(facts.rounds).toBe(1);
    expect(seats).toEqual({ anna: none, bo: { ...none, hands: 1 } });
  });

  it('count no round when the others give up during the bets, or when it was stopped halfway', () => {
    const quit = run(['anna', 'bo'], [], [['placeBet', 'anna', 10], ['forfeit', 'bo']]);
    expect(quit.state.phase).toBe('finished');
    expect(quit.facts).toEqual({ rounds: 0, dealerBusts: 0 });
    expect(run(['anna'], [[10, 9, 6, 9]], [['placeBet', 'anna', 10]])).toMatchObject({ facts: { rounds: 0 }, seats: { anna: none } });
  });
});
