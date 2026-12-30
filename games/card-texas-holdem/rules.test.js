import { describe, it, expect } from 'vitest';
import { createTestGame, act, viewFor, isOver, processAction, checkEnd } from '../_sdk/index.js';
import { evaluateBestHand, handInWords } from './hand-eval.js';
import holdem from './rules.js';
import { chooseHoldemAction } from './bot.js';

const c = (rank, suit = 's') => ({ id: `${rank}${suit}_t`, rank, suit });

describe("Texas Hold'em rules", () => {
  it('evaluates 7-card hands accurately including wheel straights and royal flushes', () => {
    const royal = evaluateBestHand([
      c(14, 'h'), c(13, 'h'), c(12, 'h'), c(11, 'h'), c(10, 'h'), c(2, 'c'), c(3, 'd'),
    ]);
    expect(royal.name).toBe('Royal Flush');

    const wheel = evaluateBestHand([
      c(14, 's'), c(2, 'h'), c(3, 'd'), c(4, 'c'), c(5, 's'), c(9, 'h'), c(11, 'd'),
    ]);
    expect(wheel.name).toBe('Straight');
    expect(wheel.tiebreakers[0]).toBe(5);

    const fullHouse = evaluateBestHand([
      c(10, 's'), c(10, 'h'), c(10, 'd'), c(4, 'c'), c(4, 's'), c(14, 'h'), c(2, 'd'),
    ]);
    const flush = evaluateBestHand([
      c(14, 's'), c(12, 's'), c(9, 's'), c(6, 's'), c(2, 's'), c(13, 'h'), c(11, 'd'),
    ]);
    expect(fullHouse.score).toBeGreaterThan(flush.score);
  });

  it('posts blinds, hides other players hole cards, and handles fold wins', () => {
    let g = createTestGame(holdem, ['p1', 'p2', 'p3'], { hands: 3 });
    expect(g.state.phase).toBe('preflop');
    expect(g.state.pot).toBe(30); // SB 10 + BB 20

    const v1 = viewFor(g, 'p1');
    const v2 = viewFor(g, 'p2');
    expect(v1.myHand).toHaveLength(2);
    expect(v2.myHand).toHaveLength(2);
    expect(v1.myHand[0].id).not.toBe(v2.myHand[0].id);
    expect(v1.showdown).toBeNull();

    // UTG (p1) folds, SB (p2) folds -> BB (p3) wins pot
    g = act(g, 'fold', g.state.turn).game;
    g = act(g, 'fold', g.state.turn).game;
    expect(g.state.phase).toBe('showdown');
    expect(g.state.chips.p3).toBe(1010);
  });

  it('progresses through flop, turn, river, and showdown', () => {
    let g = createTestGame(holdem, ['p1', 'p2'], { hands: 1 });
    // Heads-up: p1 is dealer/SB (10), p2 is BB (20), p1 acts first preflop
    expect(g.state.turn).toBe('p1');
    g = act(g, 'call', 'p1').game;
    g = act(g, 'check', 'p2').game;
    expect(g.state.phase).toBe('flop');
    expect(g.state.board).toHaveLength(3);

    // Postflop: BB (p2) acts first
    g = act(g, 'check', g.state.turn).game;
    g = act(g, 'check', g.state.turn).game;
    expect(g.state.phase).toBe('turn');
    expect(g.state.board).toHaveLength(4);

    g = act(g, 'check', g.state.turn).game;
    g = act(g, 'check', g.state.turn).game;
    expect(g.state.phase).toBe('river');
    expect(g.state.board).toHaveLength(5);

    g = act(g, 'check', g.state.turn).game;
    g = act(g, 'check', g.state.turn).game;
    expect(g.state.phase).toBe('showdown');
    expect(g.state.chips.p1 + g.state.chips.p2).toBe(2000);

    g = act(g, 'nextHand', 'p1').game;
    expect(g.state.phase).toBe('finished');
    expect(isOver(g)).not.toBeNull();
  });

  it('plays full AI bot games with zero illegal moves', () => {
    const bots = ['bot_1', 'bot_2', 'bot_3', 'bot_4'];
    let g = createTestGame(holdem, bots, { hands: 5 });
    for (let step = 0; step < 5000; step++) {
      const end = checkEnd(g);
      if (end) {
        expect(bots).toContain(end.winner);
        const totalChips = Object.values(end.scores).reduce((a, b) => a + b, 0);
        expect(totalChips).toBe(4000);
        return;
      }
      let action = null;
      for (const id of bots) {
        const chosen = chooseHoldemAction(g.state, id);
        if (chosen) {
          action = { ...chosen, playerId: id };
          break;
        }
      }
      expect(action).not.toBeNull();
      const res = processAction(g, action);
      expect(res.events.find(e => e.type === 'error')).toBeUndefined();
      g = res.game;
    }
    throw new Error('Holdem bot game did not finish');
  });

  it('requires consensus readyNextHand to deal next hand and supports forfeit', () => {
    let g = createTestGame(holdem, ['p1', 'p2', 'p3'], { hands: 4 });
    g.state.phase = 'showdown';
    g = act(g, 'readyNextHand', 'p1').game;
    expect(g.state.phase).toBe('showdown');
    expect(viewFor(g, 'p1').nextReadyCount).toBe(1);
    expect(viewFor(g, 'p1').nextReadyTotal).toBe(3);

    g = act(g, 'readyNextHand', 'p2').game;
    expect(g.state.phase).toBe('showdown');
    g = act(g, 'readyNextHand', 'p3').game;
    expect(g.state.handNumber).toBe(2);
    expect(g.state.phase).toBe('preflop');

    // Forfeit ends game cleanly if only 1 funded human remains
    let g2 = createTestGame(holdem, ['p1', 'p2'], { hands: 4 });
    g2 = act(g2, 'forfeit', 'p1').game;
    expect(g2.state.phase).toBe('finished');
    expect(isOver(g2).winner).toBe('p2');
  });

  it('tells the screens the pots, the best five cards and the hand in words, without changing who gets what', () => {
    let g = createTestGame(holdem, ['p1', 'p2', 'p3'], { hands: 2 });
    g.state.chips = { p1: 100, p2: 290, p3: 980 };   // the blinds (10 and 20) are already on the table
    while (g.state.phase === 'preflop') {
      const id = g.state.turn;
      const all = g.state.chips[id] + g.state.streetBets[id];
      g = act(g, all > g.state.currentBet ? 'raise' : 'call', id, { to: all }).game;
      if (g.state.phase === 'preflop') expect(viewFor(g, 'p1').pots.reduce((a, b) => a + b, 0)).toBe(g.state.pot);
    }
    const show = g.state.showdown;
    expect(show.pots.map(p => p.amount)).toEqual([300, 400, 700]);
    expect(show.pots.map(p => !!p.back)).toEqual([false, false, true]);
    expect(show.pots[2].winners).toEqual(['p3']);
    const open = new Set([...g.state.board, ...Object.values(show.revealedHands).flat()].map(x => x.id));
    for (const id of ['p1', 'p2', 'p3']) {
      expect(show.bestCards[id]).toHaveLength(5);
      expect(show.bestCards[id].every(x => open.has(x))).toBe(true);
      expect(show.handWords[id]).toBeTruthy();
    }
    expect(Object.values(g.state.chips).reduce((a, b) => a + b, 0)).toBe(1400);
  });

  it('an all-in player who wins because two deeper players fold gets the whole pot, with no parts in the showdown', () => {
    let g = createTestGame(holdem, ['p1', 'p2', 'p3'], { hands: 2 });
    g.state.chips.p1 = 100;
    g = act(g, 'raise', 'p1', { to: 100 }).game;
    g = act(g, 'call', 'p2').game;
    g = act(g, 'call', 'p3').game;
    expect(g.state.phase).toBe('flop');
    g = act(g, 'raise', 'p2', { to: 400 }).game;
    g = act(g, 'call', 'p3').game;
    expect(g.state.phase).toBe('turn');
    g = act(g, 'fold', 'p2').game;
    g = act(g, 'fold', 'p3').game;

    const view = viewFor(g, 'p1');
    expect(view.phase).toBe('showdown');
    expect(view.showdown.reason).toBe('fold');
    expect(view.showdown.winners.map(w => [w.playerId, w.amount])).toEqual([['p1', 1100]]);
    expect(view.showdown.pots).toBeUndefined();   // the TV then shows the pot as one amount
    expect(view.pot).toBe(1100);
    expect(view.pots).toEqual([300, 800]);
    expect(view.chips).toEqual({ p1: 1100, p2: 500, p3: 500 });
  });

  it('says a hand in plain words', () => {
    const words = (...cards) => handInWords(evaluateBestHand(cards));
    expect(words(c(13), c(13, 'h'), c(4), c(4, 'd'), c(9), c(2, 'h'), c(7, 'c'))).toBe('Two pairs: kings and fours');
    expect(words(c(14), c(2, 'h'), c(3, 'd'), c(4, 'c'), c(5), c(9, 'h'), c(11, 'd'))).toBe('Straight: up to the five');
  });

  it('a hand won by folding shows nobody\'s cards', () => {
    let g = createTestGame(holdem, ['p1', 'p2', 'p3'], { hands: 3 });
    const hands = JSON.parse(JSON.stringify(g.state.hands));
    g = act(g, 'fold', g.state.turn).game;
    g = act(g, 'fold', g.state.turn).game;
    const seen = JSON.stringify(viewFor(g, 'p1').showdown);
    for (const id of ['p2', 'p3']) for (const card of hands[id]) expect(seen).not.toContain('"' + card.id + '"');
  });
});

describe('the length chosen in the lobby', () => {
  const length = config => holdem.setup({ players: ['p1', 'p2'], config }).maxHands;

  it('takes a valid choice, and the usual length after nonsense', () => {
    expect(length({ hands: 20 })).toBe(20);
    expect(length({})).toBe(10);
    for (const bad of [1e9, -1, 2.5, '20', 'x', null, {}, [20]]) expect(length({ hands: bad })).toBe(10);
  });
});
