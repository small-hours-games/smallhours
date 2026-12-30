import { describe, it, expect } from 'vitest';
import { createTestGame, act, viewFor, isOver } from '../_sdk/index.js';
import hearts, { legalCards, passTarget, pointsOf } from './rules.js';
import { chooseHeartsAction } from './bot.js';

const P = ['p1', 'p2', 'p3', 'p4'];
const BOTS = ['bot_1', 'bot_2', 'bot_3', 'bot_4'];
const card = id => ({ id, suit: id.slice(-1), rank: Number(id.slice(0, -1)) });
const cards = (...ids) => ids.map(card);

/** A game in the middle of play with these hands. */
function table(hands, extra = {}) {
  const game = createTestGame(hearts, P);
  return { ...game, state: { ...game.state, phase: 'play', trickNumber: 5, turnIndex: 0, hands: Object.fromEntries(P.map((id, i) => [id, cards(...hands[i])])), ...extra } };
}
function play(game, ...ids) {
  const seen = [];
  for (const id of ids) {
    const r = act(game, 'playCard', game.state.players[game.state.turnIndex], { cardId: id });
    game = r.game;
    seen.push(...r.events);
  }
  return { game, errors: seen.filter(e => e.type === 'error') };
}
function passAll(game) {
  for (const id of P) game = act(game, 'passCards', id, { cardIds: game.state.hands[id].slice(0, 3).map(c => c.id) }).game;
  return game;
}
const fields = ({ phase, totals, winningTeam, result }) => ({ phase, totals, winningTeam, result });

describe('Hearts: points and teams', () => {
  it('has 26 bad points in the deck: 1 for every heart, 13 for the queen of spades', () => {
    const { state } = createTestGame(hearts, P);
    const deck = P.flatMap(id => state.hands[id]);
    expect(new Set(deck.map(c => c.id)).size).toBe(52);
    expect(deck.reduce((a, c) => a + pointsOf(c), 0)).toBe(26);
    expect([card('12s'), card('5h'), card('14s'), card('12d')].map(pointsOf)).toEqual([13, 1, 0, 0]);
  });

  it('puts partners opposite each other and needs exactly four players', () => {
    expect(viewFor(createTestGame(hearts, P), 'p1').players.map(p => p.team)).toEqual([0, 1, 0, 1]);
    expect(() => createTestGame(hearts, P.slice(0, 3))).toThrow(/4 players/);
  });

  it('adds the points of both partners', () => {
    const { game } = play(table([['14h', '3d'], ['2h', '2d'], ['3h', '14d'], ['4h', '12s']], { heartsBroken: true }), '14h', '2h', '3h', '4h', '3d', '2d', '14d', '12s');
    expect(game.state.taken).toEqual({ p1: 4, p2: 0, p3: 13, p4: 0 });
    expect(game.state.queenTakenBy).toBe('p3');
    expect(fields(game.state)).toEqual({ phase: 'scoring', totals: [17, 0], winningTeam: null, result: { points: [17, 0], moon: null } });
  });

  it('gives all 26 to the other team when one player shoots the moon', () => {
    const { game } = play(table([['14h'], ['2c'], ['3c'], ['12s']], { taken: { p1: 12, p2: 0, p3: 0, p4: 0 } }), '14h', '2c', '3c', '12s');
    expect(game.state.result).toEqual({ points: [0, 26], moon: 'p1' });
  });

  it('is no moon when partners take all 26 between them', () => {
    const { game } = play(table([['14h'], ['2c'], ['3c'], ['12s']], { taken: { p1: 2, p2: 0, p3: 10, p4: 0 } }), '14h', '2c', '3c', '12s');
    expect(game.state.result).toEqual({ points: [26, 0], moon: null });
  });
});

describe('Hearts: passing', () => {
  it('goes left, right, across, and then a deal without passing', () => {
    const game = createTestGame(hearts, P);
    expect([1, 2, 3, 4, 5].map(dealNumber => passTarget({ ...game.state, dealNumber }, 'p1'))).toEqual(['p2', 'p4', 'p3', null, 'p2']);
  });

  it('moves the cards only when all four have chosen', () => {
    let game = createTestGame(hearts, P);
    const before = game.state.hands;
    for (const id of P.slice(0, 3)) game = act(game, 'passCards', id, { cardIds: before[id].slice(0, 3).map(c => c.id) }).game;
    expect(game.state.phase).toBe('pass');
    expect(game.state.hands).toEqual(before);
    game = act(game, 'passCards', 'p4', { cardIds: before.p4.slice(0, 3).map(c => c.id) }).game;
    expect(game.state.phase).toBe('play');
    expect(game.state.hands.p2).toEqual(expect.arrayContaining(before.p1.slice(0, 3)));
    expect(P.map(id => game.state.hands[id].length)).toEqual([13, 13, 13, 13]);
    expect(new Set(P.flatMap(id => game.state.hands[id].map(c => c.id))).size).toBe(52);
  });

  it('refuses too few cards, the same card twice, other people\'s cards and a second pass', () => {
    const game = createTestGame(hearts, P);
    const mine = game.state.hands.p1.map(c => c.id), theirs = game.state.hands.p2[0].id;
    for (const cardIds of [undefined, mine.slice(0, 2), mine.slice(0, 4), [mine[0], mine[0], mine[1]], [mine[0], mine[1], theirs]]) {
      expect(act(game, 'passCards', 'p1', { cardIds }).events[0].type).toBe('error');
    }
    const done = act(game, 'passCards', 'p1', { cardIds: mine.slice(0, 3) }).game;
    expect(act(done, 'passCards', 'p1', { cardIds: mine.slice(3, 6) }).events[0].type).toBe('error');
  });
});

describe('Hearts: tricks', () => {
  it('starts with the 2 of clubs, and with nothing else', () => {
    const game = passAll(createTestGame(hearts, P));
    const starter = game.state.players[game.state.turnIndex];
    expect(legalCards(game.state, starter).map(c => c.id)).toEqual(['2c']);
    const other = game.state.hands[starter].find(c => c.id !== '2c');
    expect(act(game, 'playCard', starter, { cardId: other.id }).events[0].message).toMatch(/2 of clubs/);
  });

  it('makes you follow suit, and the highest card of that suit wins', () => {
    const start = table([['5d', '2c'], ['14c', '9d'], ['13d', '3c'], ['14s', '4c']]);
    expect(play(start, '5d', '14c').errors[0].message).toMatch(/diamond/);
    const { game } = play(start, '5d', '9d', '13d', '14s');
    expect(game.state.lastTrick).toMatchObject({ winner: 'p3', points: 0 });
    expect(game.state.players[game.state.turnIndex]).toBe('p3');
  });

  it('keeps hearts from being led until one has been played', () => {
    const hands = [['5h', '5d'], ['6h', '7h'], ['6d', '8d'], ['7d', '9d']];
    expect(play(table(hands), '5h').errors[0].message).toMatch(/not broken/);
    const { game } = play(table(hands), '5d', '6h');
    expect(game.state.heartsBroken).toBe(true);
    expect(legalCards(table(hands, { heartsBroken: true }).state, 'p1')).toHaveLength(2);
    expect(legalCards(table([['5h', '6h'], ['2c'], ['3c'], ['4c']]).state, 'p1')).toHaveLength(2);   // nothing else left
  });

  it('allows no bad points in the first trick, unless there is nothing else', () => {
    const at = hand => legalCards(table([['2c'], hand, ['3c'], ['4c']], { trickNumber: 1, trick: [{ playerId: 'p1', card: card('2c') }] }).state, 'p2').map(c => c.id);
    expect(at(['5h', '12s', '9d'])).toEqual(['9d']);
    expect(at(['5h', '12s'])).toEqual(['5h', '12s']);
  });

  it('refuses a move out of turn and a card that is not in the hand', () => {
    const game = table([['5d'], ['6d'], ['7d'], ['8d']]);
    expect(act(game, 'playCard', 'p2', { cardId: '6d' }).events[0].message).toBe('Not your turn');
    expect(act(game, 'playCard', 'p1', { cardId: '6d' }).events[0].message).toBe('Card not in hand');
  });
});

describe('Hearts: the end', () => {
  const lastTrick = totals => play(table([['14h'], ['2h'], ['3h'], ['4h']], { totals }), '14h', '2h', '3h', '4h').game;

  it('is won by the team with the fewest when a team reaches the target', () => {
    const game = lastTrick([48, 30]);
    expect(fields(game.state)).toMatchObject({ phase: 'finished', totals: [52, 30], winningTeam: 1 });
    expect(isOver(game)).toEqual({ winner: null, winningTeam: 1, scores: { p1: 0, p2: 1, p3: 0, p4: 1 } });
  });

  it('goes on when both have the same, and deals again on request', () => {
    const game = lastTrick([50, 54]);
    expect(game.state.phase).toBe('scoring');
    const next = act(game, 'nextDeal', 'p2').game.state;
    expect(next).toMatchObject({ phase: 'pass', dealNumber: 2, passDirection: 'right', totals: [54, 54], taken: { p1: 0, p2: 0, p3: 0, p4: 0 } });
  });

  it('goes to the other team when somebody leaves', () => {
    const game = act(createTestGame(hearts, P), 'forfeit', 'p2').game;
    expect(isOver(game).scores).toEqual({ p1: 1, p2: 0, p3: 1, p4: 0 });
  });
});

describe('Hearts: what each player sees', () => {
  it('never shows another hand or what was passed', () => {
    let game = createTestGame(hearts, P);
    game = act(game, 'passCards', 'p1', { cardIds: game.state.hands.p1.slice(0, 3).map(c => c.id) }).game;
    const seen = JSON.stringify(viewFor(game, 'p2'));
    for (const id of ['p1', 'p3', 'p4']) for (const c of game.state.hands[id]) expect(seen).not.toContain('"' + c.id + '"');
    expect(viewFor(game, 'watcher')).toMatchObject({ myHand: [], myPassed: [], myPassTarget: null, isMyTurn: false });
  });
});

describe('Hearts AI', () => {
  it('gives the queen of spades to the other team, but a heart to its partner', () => {
    const choose = (first, second) => chooseHeartsAction(table([['2d'], ['3d'], ['12s', '5h', '9h'], ['4d']], {
      turnIndex: 2, trick: [{ playerId: 'p1', card: card(first) }, { playerId: 'p2', card: card(second) }],
    }).state, 'p3');
    expect(choose('14c', '3c')).toEqual({ type: 'playCard', cardId: '9h' });
    expect(choose('3c', '14c')).toEqual({ type: 'playCard', cardId: '12s' });
  });

  it('plays whole games with legal moves only', () => {
    for (let i = 0; i < 40; i++) {
      let game = createTestGame(hearts, BOTS, { target: i % 2 ? 100 : 50 });
      let steps = 0;
      while (!isOver(game)) {
        if (++steps > 5000) throw new Error('game did not finish');
        const mover = BOTS.find(id => chooseHeartsAction(game.state, id));
        const { type, ...payload } = mover ? chooseHeartsAction(game.state, mover) : { type: 'nextDeal' };
        const r = act(game, type, mover || BOTS[0], payload);
        expect(r.events.filter(e => e.type === 'error')).toEqual([]);
        game = r.game;
        if (game.state.result) expect(game.state.result.points[0] + game.state.result.points[1]).toBe(26);
      }
    }
  });

  it('gives the queen to the other team, never to its partner when it can help it', () => {
    const hand = ['12s', '9d'];
    const at = winner => {
      const trick = [{ playerId: 'bot_1', card: card(winner === 'bot_1' ? '14c' : '3c') }, { playerId: 'bot_2', card: card(winner === 'bot_2' ? '14c' : '4c') }];
      const g = createTestGame(hearts, BOTS);
      return chooseHeartsAction({ ...g.state, phase: 'play', trickNumber: 5, turnIndex: 2, trick, hands: { ...g.state.hands, bot_3: cards(...hand) } }, 'bot_3').cardId;
    };
    expect(at('bot_2')).toBe('12s');
    expect(at('bot_1')).toBe('9d');
  });
});

describe('the target chosen in the lobby', () => {
  const target = config => hearts.setup({ players: P, config }).target;

  it('takes a valid choice, and the usual target after nonsense', () => {
    expect(target({ target: 100 })).toBe(100);
    for (const bad of [undefined, 1e9, -1, '100', 'x', null, {}, [100]]) expect(target({ target: bad })).toBe(50);
  });
});
