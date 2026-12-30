import { describe, it, expect } from 'vitest';
import { createTestGame, act, isOver, viewFor, manifestProblem } from '../_sdk/index.js';
import template from './index.js';

describe('the card game template', () => {
  it('is a valid plugin', () => {
    expect(manifestProblem(template, '_template')).toBeNull();
  });

  it('can be played to a winner', () => {
    let game = createTestGame(template, ['a', 'b']);
    // Deterministic deal so a long random game cannot flake the test.
    game.state = {
      ...game.state,
      hands: {
        a: [{ id: '1h', suit: 'h', rank: 1 }, { id: '2h', suit: 'h', rank: 2 }],
        b: [{ id: '3h', suit: 'h', rank: 3 }, { id: '4d', suit: 'd', rank: 4 }],
      },
      pile: [{ id: '5h', suit: 'h', rank: 5 }],
      deck: [{ id: '6d', suit: 'd', rank: 6 }],
    };
    for (let guard = 0; guard < 50 && !isOver(game); guard++) {
      const { turn, hands, pile } = game.state;
      const top = pile[pile.length - 1];
      const card = hands[turn].find(c => c.suit === top.suit || c.rank === top.rank);
      game = (card ? act(game, 'play', turn, { cardId: card.id }) : act(game, 'draw', turn)).game;
    }
    expect(isOver(game)?.winner).toBeTruthy();
  });

  it('refills an empty deck from the pile under the top card', () => {
    const game = createTestGame(template, ['a', 'b']);
    const top = { id: '5s', suit: 's', rank: 5 };
    game.state = {
      ...game.state,
      hands: { a: [{ id: '1h', suit: 'h', rank: 1 }], b: [{ id: '2d', suit: 'd', rank: 2 }] },
      pile: [{ id: '7c', suit: 'c', rank: 7 }, { id: '8c', suit: 'c', rank: 8 }, { id: '9s', suit: 's', rank: 9 }, top],
      deck: [],
    };
    const { hands, deck, pile, turn } = act(game, 'draw', 'a').game.state;
    expect(hands.a).toHaveLength(2);
    expect(deck).toHaveLength(2);
    expect(pile).toEqual([top]);
    expect(turn).toBe('b');
    const ids = [...hands.a, ...hands.b, ...deck, ...pile].map(c => c.id).sort();
    expect(ids).toEqual(['1h', '2d', '5s', '7c', '8c', '9s']);
  });

  it('passes the turn when the deck is empty and the pile has only its top card', () => {
    const game = createTestGame(template, ['a', 'b']);
    const hands = { a: [{ id: '1h', suit: 'h', rank: 1 }], b: [{ id: '2d', suit: 'd', rank: 2 }] };
    const pile = [{ id: '5s', suit: 's', rank: 5 }];
    game.state = { ...game.state, hands, pile, deck: [] };
    const after = act(game, 'draw', 'a').game.state;
    expect(after.hands).toEqual(hands);
    expect(after.pile).toEqual(pile);
    expect(after.deck).toEqual([]);
    expect(after.turn).toBe('b');
  });

  it('shows a player only their own hand', () => {
    const game = createTestGame(template, ['a', 'b']);
    expect(viewFor(game, 'a').myHand).toEqual(game.state.hands.a);
    expect(viewFor(game, 'a').hands).toBeUndefined();
  });
});
