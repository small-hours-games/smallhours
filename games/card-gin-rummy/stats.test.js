import { describe, it, expect } from 'vitest';
import { createTestGame, act } from '../_sdk/index.js';
import gin from './rules.js';
import stats from './stats.js';

const cards = text => text.split(' ').map(t => ({ id: t, suit: t.slice(-1), rank: Number(t.slice(0, -1)) }));
const RUNS = '1h 2h 3h 4d 5d 6d 7c 8c 9c';
const LOW = '1s 1c 1d 2s 2c 2d 3s 3c 3d';

/** Play hands that all end at once: each is { hands, knock } or { stock }. */
function playHands(list, between = () => []) {
  let game = createTestGame(gin, ['anna', 'bot_1'], { targetScore: 500 });
  let memo;
  const go = (type, playerId, payload) => {
    const r = act(game, type, playerId, payload);
    memo = stats.follow(memo, { before: game.state, after: r.game.state, action: { type, playerId, ...payload }, events: r.events, at: 0 });
    game = r.game;
    return r;
  };
  list.forEach(({ hands, knock, empty }, i) => {
    if (i) go('timerExpired', undefined, { phase: 'scoring' });
    const state = { ...game.state, phase: 'drawing' };
    if (empty) game = { ...game, state: { ...state, stock: state.stock.slice(0, 3), turnPhase: 'draw' } };
    else game = { ...game, state: { ...state, turnPhase: 'discard', currentPlayerIndex: state.players.indexOf(knock), hands: { anna: cards(hands[0]), bot_1: cards(hands[1]) } } };
    const r = empty ? go('draw', game.state.players[game.state.currentPlayerIndex], { source: 'stock' }) : go('knock', knock);
    expect(r.events).toEqual([]);
    expect(game.state.phase).toBe('scoring');
    for (const [type, id] of between()) go(type, id);
  });
  return { ...stats.collect(game.state, memo, { end: 'stopped', result: null }), state: game.state };
}

describe('Gin Rummy statistics', () => {
  it('tell a knock, a gin, a big gin, an undercut and an empty stock apart', () => {
    const { facts, seats, state } = playHands([
      { knock: 'anna', hands: [`${RUNS} 4s 6s`, '13s 13c 11d 9s 9h 7s 5s 5h 2c 2d'] },   // 10 left, knocks
      { knock: 'anna', hands: [`${RUNS} 10c`, '13s 13d 11d 9s 9h 7s 5s 5h 2c 2d'] },     // gin
      { knock: 'bot_1', hands: ['13s 13d 11d 9s 9h 7s 5s 5h 2c 2d', `${RUNS} 10c 11c`] }, // big gin
      { knock: 'bot_1', hands: [`${LOW} 4h`, '5s 6s 7s 8d 9d 10d 11h 12h 13h 9s 1h'] },   // 10 against 4
      { empty: true },
    ]);
    expect(state.cumulative.anna).toBeGreaterThan(0);
    expect(facts).toMatchObject({ hands: 5, draws: 1 });
    expect(seats.anna).toMatchObject({ knocks: 1, gins: 1, undercuts: 1 });
    expect(seats.bot_1).toMatchObject({ knocks: 0, gins: 1, undercuts: 0 });
  });

  it('count the points left after laying off', () => {
    // bot_1 lays the 10 of clubs off on the run 7-8-9 and keeps 13 + 13 + 11 + 9 + 9 + 5 + 5 + 2 + 2 = 62.
    const { facts, seats } = playHands([{ knock: 'anna', hands: [`${RUNS} 4s 2s`, '13s 13d 11d 9s 9h 10c 5s 5h 2c 2d'] }]);
    expect(seats.anna.deadwood).toBe(6);
    expect(seats.bot_1.deadwood).toBe(62);
    expect(facts.draws).toBe(0);
  });

  it('count a hand once, however often somebody taps while its result is shown', () => {
    const taps = () => [['knock', 'anna'], ['draw', 'anna'], ['noSuchMove', 'anna']];
    const { facts, seats } = playHands([{ knock: 'anna', hands: [`${RUNS} 10c`, '13s 13d 11d 9s 9h 7s 5s 5h 2c 2d'] }], taps);
    expect(facts).toEqual({ hands: 1, draws: 0, turnsPerHand: 0 });
    expect(seats.anna.gins).toBe(1);
  });

  it('count the turns of a hand, and leave out what no hand has shown yet', () => {
    const { facts, seats } = playHands([{ empty: true }]);
    expect(facts).toEqual({ hands: 1, draws: 1, turnsPerHand: 1 });
    expect(seats.anna).toEqual({ knocks: 0, gins: 0, undercuts: 0 });
  });
});
