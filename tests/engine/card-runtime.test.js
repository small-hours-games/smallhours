import { describe, it, expect } from 'vitest';
import { validateCardSpec, buildCardGameDefinition } from '../../src/cards/runtime.js';
import { createTestGame, act, viewFor, isOver } from './game-harness.js';

describe('Declarative Card Game Runtime', () => {
  it('validates card game specs and rejects invalid ids', () => {
    expect(validateCardSpec({ id: 'AB', label: 'Bad' }).ok).toBe(false);
    const valid = validateCardSpec({
      id: 'crazy-eights-test',
      label: 'Crazy Eights',
      deal: { hand: 5 },
      rules: { playMatch: 'suitOrRank', wildRanks: [8], specialEffects: { '2': 'nextDraw2' } },
    });
    expect(valid.ok).toBe(true);
    expect(valid.spec.rules.wildRanks).toEqual([8]);
  });

  it('deals private hands, enforces suit/rank rules, wild suits, and wins', () => {
    const { spec } = validateCardSpec({
      id: 'crazy-eights-test',
      label: 'Crazy Eights',
      min: 2,
      max: 4,
      aiMax: 2,
      deal: { hand: 5, flipStarter: true },
      rules: { playMatch: 'suitOrRank', wildRanks: [8], specialEffects: { '1': 'skip' } },
    });
    const def = buildCardGameDefinition(spec);
    let game = createTestGame(def, ['p1', 'p2']);

    // Private view isolation
    const v1 = viewFor(game, 'p1');
    const v2 = viewFor(game, 'p2');
    expect(v1.myHand).toHaveLength(5);
    expect(v2.myHand).toHaveLength(5);
    expect(v1.isMyTurn).toBe(true);
    expect(v2.isMyTurn).toBe(false);

    // Force a deterministic wild 8 in p1's hand and win condition
    const wild8 = { id: '8h', suit: 'h', rank: 8 };
    game = { ...game, state: { ...game.state, hands: { p1: [wild8], p2: game.state.hands.p2 } } };
    const res = act(game, 'playCards', 'p1', { cardIds: ['8h'], chosenSuit: 's' });
    expect(res.events[0].type).toBe('play');
    expect(res.game.state.activeSuit).toBe('s');
    const end = isOver(res.game);
    expect(end).not.toBeNull();
    expect(end.winner).toBe('p1');
  });

  describe('multi-card plays with allowMultiSameRank', () => {
    const eightS = { id: '8s', suit: 's', rank: 8 };
    const eightD = { id: '8d', suit: 'd', rank: 8 };
    const threeC = { id: '3c', suit: 'c', rank: 3 };
    const eightH = { id: '8h', suit: 'h', rank: 8 };

    function multiGame() {
      const { spec } = validateCardSpec({
        id: 'multi-test',
        label: 'Multi Test',
        deal: { hand: 3 },
        rules: { playMatch: 'any', allowMultiSameRank: true },
      });
      const game = createTestGame(buildCardGameDefinition(spec), ['p1', 'p2']);
      return {
        ...game,
        state: {
          ...game.state,
          hands: { ...game.state.hands, p1: [eightS, eightD, threeC] },
          pile: [eightH],
          activeSuit: 'h',
        },
      };
    }

    it('rejects a repeated card id and leaves the state unchanged', () => {
      const game = multiGame();
      const before = structuredClone(game.state);
      const res = act(game, 'playCards', 'p1', { cardIds: ['8s', '8s'] });
      expect(res.events).toEqual([{ type: 'error', message: 'Card selected twice' }]);
      expect(res.game.state).toEqual(before);
    });

    it('plays two different cards of the same rank', () => {
      const res = act(multiGame(), 'playCards', 'p1', { cardIds: ['8s', '8d'] });
      expect(res.events[0].type).toBe('play');
      expect(res.game.state.hands.p1).toEqual([threeC]);
      expect(res.game.state.pile).toEqual([eightH, eightS, eightD]);
    });
  });

  describe('passing with allowPass false', () => {
    const threeC = { id: '3c', suit: 'c', rank: 3 };
    const nineH = { id: '9h', suit: 'h', rank: 9 };
    const fiveH = { id: '5h', suit: 'h', rank: 5 };
    const sixD = { id: '6d', suit: 'd', rank: 6 };

    function noPassGame({ reshuffle = false, hand = [threeC], drawPile = [], pile = [fiveH] } = {}) {
      const { spec } = validateCardSpec({
        id: 'no-pass-test',
        label: 'No Pass Test',
        aiMax: 2,
        deal: { hand: 3 },
        rules: { playMatch: 'suitOrRank', allowPass: false, reshuffleDiscardWhenEmpty: reshuffle },
      });
      const def = buildCardGameDefinition(spec);
      const game = createTestGame(def, ['p1', 'p2']);
      return {
        def,
        game: {
          ...game,
          state: {
            ...game.state,
            hands: { ...game.state.hands, p1: hand },
            drawPile,
            pile,
            activeSuit: 'h',
            pileReset: false,
          },
        },
      };
    }

    it.each([
      ['reshuffling is off', false],
      ['the discard pile has only one card', true],
    ])('lets a stuck player pass when %s', (_label, reshuffle) => {
      const { def, game } = noPassGame({ reshuffle });
      expect(def.ai.chooseMove(game.state, 'p1')).toEqual({ type: 'passTurn' });
      const res = act(game, 'passTurn', 'p1');
      expect(res.events).toEqual([{ type: 'pass', playerId: 'p1' }]);
      expect(viewFor(res.game, 'p2').isMyTurn).toBe(true);
    });

    it.each([
      ['draw a card', { drawPile: [sixD] }],
      ['draw after a reshuffle', { reshuffle: true, pile: [sixD, fiveH] }],
      ['play a card', { hand: [threeC, nineH] }],
    ])('rejects a pass while the player can %s', (_label, setup) => {
      const { game } = noPassGame(setup);
      const res = act(game, 'passTurn', 'p1');
      expect(res.events).toEqual([{ type: 'error', message: 'Passing is not allowed' }]);
      expect(viewFor(res.game, 'p1').isMyTurn).toBe(true);
    });
  });

  it('draws from deck when requested and exposes legal AI moves', () => {
    const { spec } = validateCardSpec({
      id: 'draw-test',
      label: 'Draw Test',
      aiMax: 2,
      deal: { hand: 3 },
      rules: { playMatch: 'any' },
    });
    const def = buildCardGameDefinition(spec);
    let game = createTestGame(def, ['p1', 'bot_1']);
    const move = def.ai.chooseMove(game.state, 'bot_1');
    expect(['playCards', 'drawCard', 'passTurn']).toContain(move.type);

    game = act(game, 'drawCard', 'p1').game;
    expect(viewFor(game, 'p1').myHand).toHaveLength(4);
    expect(viewFor(game, 'bot_1').isMyTurn).toBe(true);
  });
});
