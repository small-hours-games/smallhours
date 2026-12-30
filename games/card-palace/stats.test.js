import { describe, it, expect } from 'vitest';
import { createTestGame, act, isOver } from '../_sdk/index.js';
import palace from './rules.js';
import stats from './stats.js';

let made = 0;
const cards = (...ranks) => ranks.map(rank => ({ id: `x${made++}`, rank, suit: 'h' }));

/** A game in the middle of play. seats: { id: { hand, up, down } } in ranks. */
function table(seats, extra = {}) {
  const players = Object.keys(seats);
  const { state } = createTestGame(palace, players);
  const lay = key => Object.fromEntries(players.map(id => [id, cards(...(seats[id][key] || []))]));
  return { definition: palace, state: { ...state, phase: 'play', drawPile: [], pile: [], hands: lay('hand'), faceUp: lay('up'), faceDown: lay('down'), ...extra } };
}

/** Make the moves and collect. A move is [type, player, payload from the state]. */
function run(game, moves) {
  let memo;
  for (const [type, playerId, payload = () => ({})] of moves) {
    const action = { type, playerId, ...payload(game.state) };
    const r = act(game, type, playerId, action);
    memo = stats.follow(memo, { before: game.state, after: r.game.state, action, events: r.events, at: 0 });
    game = r.game;
  }
  const result = isOver(game);
  return { ...stats.collect(game.state, memo, { end: result ? 'finished' : 'left', result }), result };
}
const all = id => s => ({ cardIds: s.hands[id].map(c => c.id) });
const blind = id => s => ({ cardId: s.faceDown[id][0].id });
const none = { swaps: 0, burns: 0, pickups: 0, blindHits: 0, blindMisses: 0 };

describe('Palace statistics', () => {
  it('count burns, piles picked up and the biggest one', () => {
    const game = table({ anna: { hand: [10, 3, 3], up: [4] }, bot_1: { hand: [5, 5] } }, { pile: cards(4, 6, 8) });
    const out = run(game, [
      ['playCards', 'anna', s => ({ cardIds: [s.hands.anna[0].id] })],                    // burns, goes on
      ['playCards', 'bot_1', all('bot_1')],                                               // refused: not their turn
      ['playCards', 'anna', all('anna')],
      ['pickUpPile', 'bot_1'],
      ['pickUpPile', 'anna'],                                                              // nothing there: a turn, not a pile
    ]);
    expect(out.facts).toEqual({ turns: 4, biggestPickup: 2 });
    expect(out.seats).toEqual({ anna: { ...none, burns: 1 }, bot_1: { ...none, pickups: 1 } });
  });

  it('count blind cards, and say who was last', () => {
    const game = table({ anna: { down: [3, 9] }, bot_1: { hand: [4, 11], down: [5] } }, { pile: cards(8, 8) });
    const out = run(game, [
      ['playFaceDown', 'anna', blind('anna')],                                             // 3 on 8: picks up all three
      ['playCards', 'bot_1', s => ({ cardIds: [s.hands.bot_1[0].id] })],
      ['playCards', 'anna', s => ({ cardIds: s.hands.anna.slice(0, 2).map(c => c.id) })],
      ['playCards', 'bot_1', all('bot_1')],
      ['pickUpPile', 'anna'],
      ['playFaceDown', 'bot_1', blind('bot_1')],                                           // fits on the empty table: out
    ]);
    expect(out.result.loser).toBe('anna');
    expect(out.facts).toEqual({ turns: 6, biggestPickup: 4, last: 'person' });
    expect(out.seats).toEqual({ anna: { ...none, pickups: 2, blindMisses: 1 }, bot_1: { ...none, blindHits: 1 } });
  });

  it('count swaps before the start, not refused ones', () => {
    const game = createTestGame(palace, ['anna', 'bo']);
    const swap = s => ({ handCardId: s.hands.anna[0].id, faceUpCardId: s.faceUp.anna[0].id });
    const out = run(game, [['swapCard', 'anna', swap], ['swapCard', 'anna', () => ({ handCardId: 'no', faceUpCardId: 'no' })], ['confirmSwap', 'anna'], ['swapCard', 'anna', swap]]);
    expect(out).toMatchObject({ facts: { turns: 0 }, seats: { anna: { ...none, swaps: 1 }, bo: none } });
    expect(out.facts).not.toHaveProperty('biggestPickup');
  });

  it('do not call anybody last when the others gave up, or when only people played', () => {
    const quit = run(table({ anna: { hand: [4] }, bo: { hand: [5] }, bot_1: { hand: [6] } }), [['forfeit', 'anna'], ['forfeit', 'bo']]);
    expect(quit.result.winner).toBe('bot_1');
    expect(quit.facts).toEqual({ turns: 0 });
    const people = run(table({ anna: { hand: [4] }, bo: { hand: [5] } }), [['playCards', 'anna', all('anna')]]);
    expect(people.result.loser).toBe('bo');
    expect(people.facts).toEqual({ turns: 1 });
  });
});
