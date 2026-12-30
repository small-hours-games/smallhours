import { describe, it, expect } from 'vitest';
import { createTestGame, act, isOver } from '../_sdk/index.js';
import sjuan from './rules.js';
import stats from './stats.js';

const cards = text => text.split(' ').filter(Boolean).map(t => ({ id: t, suit: t.slice(-1), rank: Number(t.slice(0, -1)) }));

function run(hands, deck, moves) {
  let game = createTestGame(sjuan, Object.keys(hands));
  game = { ...game, state: { ...game.state, deck: cards(deck), hands: Object.fromEntries(Object.entries(hands).map(([id, h]) => [id, cards(h)])) } };
  let memo;
  for (const [type, playerId, cardId] of moves) {
    const r = act(game, type, playerId, { cardId });
    memo = stats.follow(memo, { before: game.state, after: r.game.state, action: { type, playerId, cardId }, events: r.events, at: 0 });
    game = r.game;
  }
  const result = isOver(game);
  return stats.collect(game.state, memo, { end: result ? 'finished' : 'left', result });
}

describe('Sjuan statistics', () => {
  it('count turns, cards drawn, passes and cards left', () => {
    const out = run({ anna: '2h', bot_1: '6h 5h' }, '3s', [
      ['draw', 'bot_1'],                 // refused: not their turn
      ['draw', 'anna'],                  // takes the last card
      ['playCard', 'bot_1', '9c'],       // refused: not in hand
      ['playCard', 'bot_1', '6h'],
      ['draw', 'anna'],                  // nothing to draw: a pass
      ['playCard', 'bot_1', '5h'],
    ]);
    expect(out.facts).toEqual({ turns: 4, ended: 'out', starterOut: false });
    expect(out.seats).toEqual({ anna: { drawn: 1, passes: 1, cardsLeft: 2 }, bot_1: { drawn: 0, passes: 0, cardsLeft: 0 } });
  });

  it('say when the one who started got out, and when the game was stuck', () => {
    expect(run({ anna: '6h', bo: '2c' }, '', [['playCard', 'anna', '6h']]).facts).toEqual({ turns: 1, ended: 'out', starterOut: true });
    const stuck = run({ anna: '2h 3h', bo: '2c' }, '', [['draw', 'anna']]);
    expect(stuck.facts).toEqual({ turns: 0, ended: 'stuck' });
    expect(stuck.seats.anna).toEqual({ drawn: 0, passes: 0, cardsLeft: 2 });
  });

  it('do not guess when somebody gave up or the game was stopped', () => {
    const left = run({ anna: '6h', bo: '2c' }, '', [['forfeit', 'bo']]);
    expect(left).toEqual({ facts: { turns: 0 }, seats: { anna: { drawn: 0, passes: 0 }, bo: { drawn: 0, passes: 0 } } });
    // bo gave up earlier; the two others play on to the end.
    const three = run({ anna: '6h', bo: '2c', cia: '2d' }, '', [['forfeit', 'bo'], ['playCard', 'anna', '6h']]);
    expect(three.facts.ended).toBe('out');
    expect(three.seats.bo).not.toHaveProperty('cardsLeft');
    expect(three.seats.cia.cardsLeft).toBe(1);
    expect(run({ anna: '6h 2h', bo: '2c' }, '', [['playCard', 'anna', '6h']]).facts).toEqual({ turns: 1 });
  });

  it('count a skipped turn as nothing', () => {
    expect(run({ anna: '6h 2h', bo: '2c' }, '', [['skip', 'bo']]).facts).toEqual({ turns: 0 });
  });
});
