import { describe, it, expect } from 'vitest';
import { createTestGame, act, isOver } from '../_sdk/index.js';
import hearts from './rules.js';
import stats from './stats.js';

const P = ['anna', 'bot_1', 'bo', 'bot_2'];
const cards = text => text.split(' ').map(t => ({ id: t, suit: t.slice(-1), rank: Number(t.slice(0, -1)) }));

/** The last tricks of a deal, with what everybody has taken so far. Then the moves, as [type, player, card]. */
function run(hands, state, moves) {
  let game = createTestGame(hearts, P);
  game = { ...game, state: { ...game.state, phase: 'play', trickNumber: 12, turnIndex: 0, heartsBroken: true, hands: Object.fromEntries(P.map((id, i) => [id, cards(hands[i])])), ...state } };
  let memo;
  for (const [type, playerId, cardId] of moves) {
    const r = act(game, type, playerId, { cardId });
    memo = stats.follow(memo, { before: game.state, after: r.game.state, action: { type, playerId, cardId }, events: r.events, at: 0 });
    game = r.game;
  }
  const result = isOver(game);
  return { ...stats.collect(game.state, memo, { end: result ? 'finished' : 'left', result }), state: game.state };
}
const none = { tricks: 0, hearts: 0, queens: 0, moons: 0 };
const lastTricks = ['14h 2d', '3h 12s', '4h 3d', '5h 4d'];
const plays = [
  ['playCard', 'bo', '4h'],              // refused: not their turn
  ['playCard', 'anna', '14h'], ['playCard', 'bot_1', '3h'], ['playCard', 'bo', '4h'], ['playCard', 'bot_2', '5h'],
  ['playCard', 'anna', '2d'], ['playCard', 'bot_1', '12s'], ['playCard', 'bo', '3d'], ['playCard', 'bot_2', '4d'],
];

describe('Hearts statistics', () => {
  it('count tricks, hearts and the queen for each seat', () => {
    const { facts, seats, state } = run(lastTricks, { taken: { anna: 0, bot_1: 9, bo: 0, bot_2: 0 } }, [...plays, ['playCard', 'anna', '2d']]);
    expect(state.phase).toBe('scoring');
    expect(facts).toEqual({ deals: 1 });
    expect(seats).toEqual({ anna: { ...none, tricks: 1, hearts: 4 }, bot_1: { ...none, hearts: 9 }, bo: none, bot_2: { ...none, tricks: 1, queens: 1 } });
  });

  it('see somebody shoot the moon, and what the game was won by', () => {
    const { facts, seats } = run(['14h 14s', '3h 12s', '4h 3d', '5h 4d'], { taken: { anna: 9, bot_1: 0, bo: 0, bot_2: 0 }, totals: [10, 40] }, [
      ['playCard', 'anna', '14h'], ['playCard', 'bot_1', '3h'], ['playCard', 'bo', '4h'], ['playCard', 'bot_2', '5h'],
      ['playCard', 'anna', '14s'], ['playCard', 'bot_1', '12s'], ['playCard', 'bo', '3d'], ['playCard', 'bot_2', '4d'],
    ]);
    expect(facts).toEqual({ deals: 1, margin: 56 });
    expect(seats.anna).toEqual({ tricks: 2, hearts: 13, queens: 1, moons: 1 });
  });

  it('count a deal once, and not the next one that is broken off', () => {
    const { facts, seats, state } = run(lastTricks, { taken: { anna: 0, bot_1: 9, bo: 0, bot_2: 0 } }, [...plays, ['nextDeal', 'anna'], ['nextDeal', 'bo'], ['forfeit', 'bo']]);
    expect(state).toMatchObject({ phase: 'finished', leftBy: 'bo', dealNumber: 2 });
    expect(facts).toEqual({ deals: 1 });
    expect(seats.anna.hearts).toBe(4);
  });

  it('leave out averages when no deal was played to its end', () => {
    const { facts, seats } = run(lastTricks, {}, plays.slice(0, 5));
    expect(facts).toEqual({ deals: 0 });
    expect(seats.anna).toEqual({ queens: 0, moons: 0 });
  });
});
