import { describe, it, expect } from 'vitest';
import { createTestGame, act, isOver } from '../_sdk/index.js';
import holdem from './rules.js';
import stats from './stats.js';

const P = ['anna', 'bot_1', 'bot_2'];
const cards = text => text.split(' ').map(t => ({ id: t, suit: t.slice(-1), rank: Number(t.slice(0, -1)) }));
// anna gets aces, bot_1 kings, bot_2 nothing; no board helps anybody.
const HANDS = { anna: cards('14h 14d'), bot_1: cards('13h 13d'), bot_2: cards('2c 7d') };
const known = state => ({ ...state, hands: HANDS, deck: cards('3s 4s 8h 9c 11d') });

function run(players, config, moves, { chips } = {}) {
  let game = createTestGame(holdem, players, config);
  if (chips) game = { ...game, state: { ...game.state, chips } };
  game = { ...game, state: known(game.state) };
  let memo;
  for (const [type, playerId, to] of moves) {
    const r = act(game, type, playerId, { to });
    memo = stats.follow(memo, { before: game.state, after: r.game.state, action: { type, playerId, to }, events: r.events, at: 0 });
    game = r.game;
  }
  const result = isOver(game);
  return { ...stats.collect(game.state, memo, { end: result ? 'finished' : 'left', result }), state: game.state, memo };
}

describe("Texas Hold'em statistics", () => {
  it('count folds before the flop, and leave out chips that nobody matched', () => {
    // anna deals and opens; bot_1 has the small blind, bot_2 the big one. The raise goes back but for 20.
    const { facts, seats } = run(P, {}, [['fold', 'bot_1'], ['raise', 'anna', 900], ['fold', 'bot_1'], ['fold', 'bot_2'], ['fold', 'bot_2'], ['readyNextHand', 'bot_1']]);
    expect(facts).toEqual({ hands: 1, showdowns: 0, biggestPot: 2 });   // 20 + 10 + 20 of 3000 is 1.7 %
    expect(seats).toEqual({
      anna: { foldedEarly: 0, won: 100, allIns: 0 },
      bot_1: { foldedEarly: 100, won: 0, allIns: 0 },
      bot_2: { foldedEarly: 100, won: 0, allIns: 0 },
    });
  });

  it('do not call a fold after the flop early', () => {
    const { seats, facts } = run(P, {}, [['call', 'anna'], ['call', 'bot_1'], ['check', 'bot_2'], ['raise', 'bot_1', 100], ['fold', 'bot_2'], ['fold', 'anna']]);
    expect(facts).toMatchObject({ hands: 1, showdowns: 0 });
    expect(Object.values(seats).map(s => s.foldedEarly)).toEqual([0, 0, 0]);
    expect(seats.bot_1.won).toBe(100);
  });

  it('count all in, a showdown and what the winner had', () => {
    const { facts, seats, state } = run(P.slice(0, 2), { hands: 5 }, [['raise', 'anna', 1000], ['call', 'bot_1'], ['timerExpired']]);
    expect(state.phase).toBe('finished');
    expect(facts).toEqual({ hands: 1, showdowns: 1, biggestPot: 100, winnerShare: 100 });
    expect(seats).toEqual({ anna: { foldedEarly: 0, won: 100, allIns: 1 }, bot_1: { foldedEarly: 0, won: 0, allIns: 1 } });
  });

  it('do not call it a win when chips nobody matched come back', () => {
    // anna is all in with 100 and has the best cards; bot_1 bets 500 and gets 400 back.
    const { facts, seats } = run(P, {}, [['raise', 'anna', 100], ['raise', 'bot_1', 500], ['fold', 'bot_2']], { chips: { anna: 100, bot_1: 990, bot_2: 980 } });
    expect(facts).toEqual({ hands: 1, showdowns: 1, biggestPot: 10 });  // 220 of 2100
    expect(seats.anna).toEqual({ foldedEarly: 0, won: 100, allIns: 1 });
    expect(seats.bot_1).toEqual({ foldedEarly: 0, won: 0, allIns: 0 });
  });

  it('count a hand that is over as soon as it is dealt', () => {
    // Two players: after the first hand anna has 10 chips, just the small or the big blind of the next.
    const { facts, seats } = run(P.slice(0, 2), { hands: 5 }, [['fold', 'anna'], ['timerExpired']], { chips: { anna: 10, bot_1: 1960 } });
    expect(facts.hands).toBe(2);
    expect(facts.showdowns).toBe(1);
    expect(seats.anna).toMatchObject({ foldedEarly: 50, allIns: 1 });
  });

  it('do not count a hand that somebody who gave up broke off, nor guess who was ahead', () => {
    // anna is all in, so when bot_1 gives up only bot_2 has chips: the game ends with the pot on the table.
    const { facts, seats, state } = run(P, {}, [['raise', 'anna', 1000], ['forfeit', 'bot_1']]);
    expect(state.phase).toBe('finished');
    expect(facts).toEqual({ hands: 0, showdowns: 0 });
    expect(seats.anna).toEqual({ allIns: 0 });
  });

  it('count a hand once when it ends because the others gave up', () => {
    const { facts, seats } = run(P.slice(0, 2), {}, [['forfeit', 'anna'], ['forfeit', 'anna']]);
    expect(facts).toMatchObject({ hands: 1, showdowns: 0 });
    expect(seats.anna.foldedEarly).toBe(0);
  });
});
