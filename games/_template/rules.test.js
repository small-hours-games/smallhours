import { describe, it, expect } from 'vitest';
import { createTestGame, act, isOver, viewFor, manifestProblem } from '../_sdk/index.js';
import template from './index.js';

describe('the card game template', () => {
  it('is a valid plugin', () => {
    expect(manifestProblem(template, '_template')).toBeNull();
  });

  it('can be played to a winner', () => {
    let game = createTestGame(template, ['a', 'b']);
    // Deterministic deal so empty-deck stalemates cannot flake the test.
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

  it('shuffles the pile into a new deck when the deck is empty', () => {
    const game = createTestGame(template, ['a', 'b']);
    const top = { id: '5h', suit: 'h', rank: 5 };
    game.state = {
      ...game.state,
      turn: 'a',
      hands: { a: [{ id: '2c', suit: 'c', rank: 2 }], b: [{ id: '3d', suit: 'd', rank: 3 }] },
      pile: [{ id: '7h', suit: 'h', rank: 7 }, { id: '8h', suit: 'h', rank: 8 }, { id: '9h', suit: 'h', rank: 9 }, top],
      deck: [],
    };
    const { state } = act(game, 'draw', 'a').game;
    expect(state.hands.a).toHaveLength(2);
    expect(state.pile).toEqual([top]);
    expect(state.deck).toHaveLength(2);
    expect(state.turn).toBe('b');
    const ids = [...state.hands.a, ...state.hands.b, ...state.pile, ...state.deck].map(c => c.id);
    expect(ids.sort()).toEqual(['2c', '3d', '5h', '7h', '8h', '9h']);
  });

  it('just passes the turn when neither the deck nor the pile has a spare card', () => {
    const game = createTestGame(template, ['a', 'b']);
    const hands = { a: [{ id: '2c', suit: 'c', rank: 2 }], b: [{ id: '3d', suit: 'd', rank: 3 }] };
    const pile = [{ id: '5h', suit: 'h', rank: 5 }];
    game.state = { ...game.state, turn: 'a', hands, pile, deck: [] };
    const { state } = act(game, 'draw', 'a').game;
    expect(state.hands).toEqual(hands);
    expect(state.pile).toEqual(pile);
    expect(state.deck).toEqual([]);
    expect(state.turn).toBe('b');
  });

  it('shows a player only their own hand', () => {
    const game = createTestGame(template, ['a', 'b']);
    expect(viewFor(game, 'a').myHand).toEqual(game.state.hands.a);
    expect(viewFor(game, 'a').hands).toBeUndefined();
  });
});
