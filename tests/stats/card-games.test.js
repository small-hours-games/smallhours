// Whole card games, played by the bots, with the statistics following along. Every number is counted a
// second time here from the cards and chips themselves, and the two must agree.
import { describe, it, expect } from 'vitest';
import { createGame, processAction, checkEnd } from '../../src/engine/engine.js';
import { checkFacts, checkRecord } from '../../src/stats/record.js';
import { record, seat } from './example.js';
import palace from '../../games/card-palace/index.js';
import gin from '../../games/card-gin-rummy/index.js';
import sjuan from '../../games/card-sjuan/index.js';
import blackjack from '../../games/card-blackjack/index.js';
import holdem from '../../games/card-texas-holdem/index.js';
import hearts from '../../games/card-hearts/index.js';
import { calcDeadwoodValue } from '../../games/card-gin-rummy/rules.js';

const sum = list => list.reduce((a, b) => a + b, 0);
const tally = (steps, test) => steps.filter(test).length;
const oneDecimal = n => Math.round(n * 10) / 10;
const share = (part, whole) => Math.round((100 * part) / whole);

/** Freeze a state and all in it. Parts that are frozen already were checked in an earlier step. */
function freeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) Object.values(Object.freeze(o)).forEach(freeze);
  return o;
}

const points = cards => {
  const low = sum(cards.map(c => Math.min(c.rank, 10)));
  return low <= 11 && cards.some(c => c.rank === 1) ? low + 10 : low;
};

/** Blackjack has no robots: bet, split every pair, double on 9 to 11 and stand from 17. */
function blackjackMove(s) {
  if (s.phase === 'betting') return { type: 'placeBet', playerId: s.players.find(id => !s.seats[id].betPlaced), amount: 10 };
  if (s.phase !== 'playing') return { type: 'timerExpired', phase: s.phase };
  const me = s.seats[s.turn];
  const { cards, bet } = me.hands[s.activeHandIndex];
  const now = points(cards);
  const rich = cards.length === 2 && me.chips >= bet;
  if (rich && me.hands.length === 1 && Math.min(cards[0].rank, 10) === Math.min(cards[1].rank, 10)) return { type: 'split', playerId: s.turn };
  if (rich && now >= 9 && now <= 11) return { type: 'double', playerId: s.turn };
  return { type: now < 17 ? 'hit' : 'stand', playerId: s.turn };
}

/** Everybody plays as a robot would; what is left is the time between two hands running out. */
function botMove(game, s) {
  for (const id of s.players) {
    const move = game.ai.choose(s, id);
    if (move) return { ...move, playerId: id };
  }
  return s.phase === 'scoring' && s.dealNumber ? { type: 'nextDeal', playerId: s.players[0] } : { type: 'timerExpired', phase: s.phase };
}

/** Play until the end (or for some steps), with refused moves and unknown ones in between. */
function play(define, players, config = {}, most = 20_000) {
  const def = define();
  let game = createGame(def, { players, config });
  let memo, ms = 0, calls = 0;
  const steps = [];
  const go = action => {
    const before = freeze(game.state);
    const { game: next, events } = processAction(game, action);
    freeze(next.state);
    freeze(events);
    const from = performance.now();
    memo = def.stats.follow(memo, { before, after: next.state, action: Object.freeze(action), events, at: 1000 * calls });
    ms += performance.now() - from;
    calls++;
    game = next;
    return { before, after: next.state, action, events };
  };
  while (!checkEnd(game) && steps.length < most) {
    if (steps.length % 5 === 0) {
      const refused = [go({ type: 'noSuchMove', playerId: players[0] }), go({ type: 'playCard', playerId: players[0], cardId: 'none' }), go({ type: 'raise', playerId: 'nobody', to: 1 })];
      for (const r of refused) expect(r.after).toBe(r.before);
    }
    const step = go(def.ai ? botMove(def, game.state) : blackjackMove(game.state));
    expect(step.events.find(e => e.type === 'error')).toBeUndefined();
    steps.push(step);
  }
  const result = checkEnd(game);
  const out = def.stats.collect(game.state, Object.freeze(memo), { end: result ? 'finished' : 'stopped', result });
  checkOutput(def, players, out, config);
  return { ...out, steps, state: game.state, result, msPerCall: ms / calls };
}

/** What the server does with it: only facts from the list, of the right kind, in a record that can be kept. */
function checkOutput(def, players, { facts, seats, level }, options) {
  expect(checkFacts(def.stats.facts)).toBeNull();
  expect(level ?? null).toBeNull();
  const kinds = { number: 'number', choice: 'string', yesno: 'boolean' };
  const fits = (values, of) => {
    for (const [key, value] of Object.entries(values)) {
      expect(def.stats.facts[key], key).toMatchObject({ of });
      expect(typeof value, key).toBe(kinds[def.stats.facts[key].kind]);
    }
  };
  fits(facts, 'game');
  expect(Object.keys(seats).every(id => players.includes(id))).toBe(true);
  for (const s of Object.values(seats)) fits(s, 'seat');
  const kept = record({
    game: def.id, level: null, options, facts,
    seats: players.map(id => seat({ robot: id.startsWith('bot_') ? 'Nova-7' : null, facts: seats[id] || {} })),
  });
  expect(checkRecord(kept)).toBeNull();
}

const bots = n => Array.from({ length: n }, (_, i) => `bot_${i + 1}`);
const others = (n, first = 'anna') => [first, ...bots(n - 1)];
const handSize = (s, id) => s.hands[id].length;

const GAMES = {
  palace: {
    define: palace,
    tables: [others(2), others(3), others(5), bots(4), ['anna', 'bo', 'bot_1']],
    count({ steps, state, result }) {
      const moves = steps.filter(({ before }) => before.phase === 'play');
      const burned = ({ before, after }) => after.burned.length > before.burned.length;
      const emptied = step => step.before.pile.length > 0 && step.after.pile.length === 0 && !burned(step);
      const blind = ({ before, action }) => action.type === 'playFaceDown' && before.faceDown[action.playerId].length > 0;
      const sizes = moves.filter(emptied).map(({ before, after, action }) => handSize(after, action.playerId) - handSize(before, action.playerId));
      const mixed = new Set(state.players.map(id => id.startsWith('bot_'))).size === 2;
      return {
        facts: {
          turns: moves.length,
          ...(sizes.length ? { biggestPickup: Math.max(...sizes) } : {}),
          ...(mixed && result ? { last: result.loser.startsWith('bot_') ? 'robot' : 'person' } : {}),
        },
        seat: id => {
          const mine = moves.filter(s => s.action.playerId === id);
          return {
            swaps: tally(steps, s => s.before.phase === 'swap' && s.action.playerId === id && s.after.faceUp[id] !== s.before.faceUp[id]),
            burns: tally(mine, burned),
            pickups: tally(mine, emptied),
            blindHits: tally(mine, s => blind(s) && !emptied(s)),
            blindMisses: tally(mine, s => blind(s) && emptied(s)),
          };
        },
      };
    },
  },
  'gin rummy': {
    define: gin,
    tables: [others(2), bots(2), ['anna', 'bo']],
    config: { targetScore: 60 },
    count({ steps, state }) {
      const ends = steps.filter(s => s.after.phase === 'scoring');
      const won = ends.filter(s => s.action.type === 'knock');
      const lastHand = steps.findLastIndex(s => s.after.phase === 'scoring');
      const taken = tally(steps.slice(0, lastHand + 1), ({ before, after, action }) => ['draw', 'takeUpcard'].includes(action.type) && handSize(after, action.playerId) === handSize(before, action.playerId) + 1);
      const gained = ({ before, after }, id) => after.cumulative[id] - before.cumulative[id];
      const left = ({ after, action }, id) => {
        if (id === action.playerId) return calcDeadwoodValue(after.hands[id]) - calcDeadwoodValue(after.knockerMelds.flatMap(m => m.cards));
        return calcDeadwoodValue(after.hands[id]) - calcDeadwoodValue([...after.opponentMelds.flatMap(m => m.cards), ...after.opponentLayoffs]);
      };
      return {
        facts: { hands: ends.length, draws: ends.length - won.length, ...(ends.length ? { turnsPerHand: oneDecimal(taken / ends.length) } : {}) },
        seat: id => ({
          knocks: tally(won, s => s.action.playerId === id && gained(s, id) > 0 && left(s, id) > 0),
          gins: tally(won, s => s.action.playerId === id && left(s, id) === 0),
          undercuts: tally(won, s => s.action.playerId !== id && gained(s, id) > 0),
          ...(won.length ? { deadwood: oneDecimal(sum(won.map(s => left(s, id))) / won.length) } : {}),
        }),
        state,
      };
    },
  },
  sjuan: {
    define: sjuan,
    tables: [others(2), others(4), bots(5), ['anna', 'bo', 'cia']],
    count({ steps, state, result }) {
      const by = id => steps.filter(s => s.action.playerId === id);
      const grew = ({ before, after }) => after.deck.length < before.deck.length;
      const passed = s => s.after.round > s.before.round && s.after.deck === s.before.deck && s.after.hands === s.before.hands;
      const out = state.players.find(id => handSize(state, id) === 0);
      return {
        // A last try to draw that finds the game stuck is no turn.
        facts: { turns: steps.length - (result && !out ? 1 : 0), ...(result ? { ended: out ? 'out' : 'stuck' } : {}), ...(result && out ? { starterOut: out === state.players[0] } : {}) },
        seat: id => ({ drawn: tally(by(id), grew), passes: tally(by(id), passed), ...(result ? { cardsLeft: handSize(state, id) } : {}) }),
      };
    },
  },
  blackjack: {
    define: blackjack,
    tables: [['anna'], ['anna', 'bo', 'cia'], ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']],
    config: { rounds: 20 },
    count({ steps, state }) {
      const ends = steps.filter(s => ['betting', 'playing'].includes(s.before.phase) && ['settled', 'finished'].includes(s.after.phase));
      const hands = id => ends.flatMap(s => s.after.seats[id].hands);
      const until = steps.slice(0, steps.lastIndexOf(ends.at(-1)) + 1);
      const did = (id, type) => tally(until, s => s.action.type === type && s.action.playerId === id);
      // Chips won and lost: what everybody has, less what they began with and were given when out of chips.
      const chips = s => sum(s.players.map(id => s.seats[id].chips));
      const given = sum(until.filter(s => s.before.phase === 'settled').map(s => chips(s.after) - chips(s.before)));
      return {
        facts: {
          rounds: ends.length,
          dealerBusts: tally(ends, s => points(s.after.dealerHand) > 21),
          ...(ends.length ? { houseWon: chips(ends.at(-1).after) < 1000 * state.players.length + given } : {}),
        },
        seat: id => ({
          hands: ends.length + did(id, 'split'),
          busts: hands(id).filter(h => points(h.cards) > 21).length,
          blackjacks: hands(id).filter(h => h.cards.length === 2 && points(h.cards) === 21 && !h.fromSplit).length,
          doubles: did(id, 'double'),
          splits: did(id, 'split'),
        }),
      };
    },
  },
  "hold'em": {
    define: holdem,
    tables: [others(2), others(4), bots(6), ['anna', 'bo', 'cia']],
    config: { hands: 30 },
    count({ steps, state, result }) {
      // A hand is over in the step that writes a new result; it began at the end of the one before.
      const ends = steps.filter(s => s.after.showdown && s.after.showdown !== s.before.showdown);
      const all = 1000 * state.players.length;
      const pots = ends.map(({ after }) => {
        const bets = Object.values(after.totalHandBets);
        const top = Math.max(...bets);
        // What the highest bet had alone goes back.
        const next = bets.filter(b => b === top).length > 1 ? top : Math.max(...bets.filter(b => b < top));
        return sum(bets.map(b => Math.min(b, next)));
      });
      return {
        facts: {
          hands: ends.length,
          showdowns: tally(ends, s => tally(s.after.activePlayers, id => !s.after.folded[id]) > 1),
          ...(ends.length ? { biggestPot: share(Math.max(...pots), all) } : {}),
          ...(result ? { winnerShare: share(Math.max(...Object.values(state.chips)), all) } : {}),
        },
        seat: id => {
          const mine = ends.filter(s => s.after.activePlayers.includes(id));
          const lastEnd = steps.lastIndexOf(ends.at(-1));
          const folds = tally(steps.slice(0, lastEnd + 1), s => s.action.type === 'fold' && s.action.playerId === id && s.before.board.length === 0);
          const won = tally(mine, s => {
            const paid = s.after.showdown.winners.find(w => w.playerId === id)?.amount || 0;
            const bets = Object.entries(s.after.totalHandBets);
            const back = Math.max(0, s.after.totalHandBets[id] - Math.max(...bets.filter(([who]) => who !== id).map(([, b]) => b)));
            return paid > back;
          });
          return {
            ...(mine.length ? { foldedEarly: share(folds, mine.length), won: share(won, mine.length) } : {}),
            allIns: tally(mine, s => s.after.allIn[id]),
          };
        },
      };
    },
  },
  hearts: {
    define: hearts,
    tables: [others(4), bots(4), ['anna', 'bot_1', 'bo', 'bot_2']],
    count({ steps, state, result }) {
      const all = steps.filter(s => s.before.phase === 'play' && s.before.trick.length === 3)
        .map(({ after }) => ({ winner: after.lastTrick.winner, cards: after.lastTrick.cards.map(p => p.card) }));
      const deals = Math.floor(all.length / 13);
      const tricks = all.slice(0, 13 * deals);
      const queen = c => c.suit === 's' && c.rank === 12;
      const heartsIn = list => list.flatMap(t => t.cards).filter(c => c.suit === 'h').length;
      return {
        facts: { deals, ...(result ? { margin: Math.max(...state.totals) - Math.min(...state.totals) } : {}) },
        seat: id => {
          const mine = tricks.filter(t => t.winner === id);
          const inDeal = i => tricks.slice(13 * i, 13 * i + 13).filter(t => t.winner === id);
          return {
            ...(deals ? { tricks: oneDecimal(mine.length / deals), hearts: oneDecimal(heartsIn(mine) / deals) } : {}),
            queens: tally(mine, t => t.cards.some(queen)),
            moons: tally([...Array(deals).keys()], i => heartsIn(inDeal(i)) === 13 && inDeal(i).some(t => t.cards.some(queen))),
          };
        },
      };
    },
  },
};

for (const [name, { define, tables, config = {}, count }] of Object.entries(GAMES)) {
  describe(`statistics of ${name}`, () => {
    const agree = game => {
      const counted = count(game);
      expect(game.facts).toEqual(counted.facts);
      for (const id of game.state.players) expect(game.seats[id], id).toEqual(counted.seat(id));
    };

    it('agree with the cards and chips in whole games', () => {
      for (const players of tables) {
        for (let i = 0; i < 6; i++) {
          const game = play(define, players, config);
          expect(game.result).not.toBeNull();
          agree(game);
        }
      }
    }, 60_000);

    it('are right for a game that stops halfway, and empty when nothing was followed', () => {
      for (const most of [1, 7, 30, 90]) {
        const game = play(define, tables[0], config, most);
        agree(game);
      }
      const { stats, setup } = define();
      expect(stats.collect(setup({ players: tables[0], config }), undefined, { end: 'left', result: null })).toEqual({ facts: {}, seats: {} });
    });

    it('take well under a millisecond a move', () => {
      expect(play(define, tables[1], config).msPerCall).toBeLessThan(0.2);
    }, 20_000);
  });
}
