// Small Hours - Hearts for four, in two teams.
//
// Everybody gets 13 cards and passes three on (left, right, across, then a deal without
// passing). The 2 of clubs starts. Follow suit if you can; the highest card of the suit led
// takes the trick. Every heart taken is 1 bad point and the queen of spades is 13, so a deal
// has 26. Partners sit opposite each other and their bad points are added together. When a
// team reaches the target, the team with the fewest wins. One player who takes all 26 "shoots
// the moon": the other team gets them instead.
//
// Engine pattern: { setup, actions, view, endIf }. Aces are high (rank 14).

import { createDeck as defaultCreateDeck, deal as defaultDeal } from '../_sdk/index.js';
let createDeck = defaultCreateDeck;
let deal = defaultDeal;
export function configureRules(cards = {}) {
  if (cards.createDeck) createDeck = cards.createDeck;
  if (cards.deal) deal = cards.deal;
}

export const PASS_COUNT = 3;
export const ALL_POINTS = 26;
export const TARGETS = [50, 100];
const PASS_STEPS = [['left', 1], ['right', 3], ['across', 2], ['none', 0]];

export const isQueen = card => card.suit === 's' && card.rank === 12;
export const pointsOf = card => (card.suit === 'h' ? 1 : isQueen(card) ? 13 : 0);
export const teamOf = (state, id) => state.players.indexOf(id) % 2;
const sum = list => list.reduce((a, b) => a + b, 0);
const refuse = (state, playerId, message) => ({ state, events: [{ type: 'error', playerId, message }] });

/** The play that takes a trick: the highest card of the suit that was led. */
export function winningPlay(trick) {
  return trick.reduce((best, p) => (p.card.suit === best.card.suit && p.card.rank > best.card.rank ? p : best));
}

/** Who gets the cards this player passes, or null in a deal without passing. */
export function passTarget(state, id) {
  const step = PASS_STEPS[(state.dealNumber - 1) % 4][1];
  return step ? state.players[(state.players.indexOf(id) + step) % 4] : null;
}

/** The cards this player may put down now, as if it were their turn. */
export function legalCards(state, id) {
  const hand = state.hands[id] || [];
  const only = test => { const some = hand.filter(test); return some.length ? some : hand; };
  if (!state.trick.length) {
    if (state.trickNumber === 1) return hand.filter(c => c.suit === 'c' && c.rank === 2);
    return state.heartsBroken ? hand : only(c => c.suit !== 'h');
  }
  const led = state.trick[0].card.suit;
  if (hand.some(c => c.suit === led)) return hand.filter(c => c.suit === led);
  // Nobody gets bad points in the first trick, unless there is nothing else to play.
  return state.trickNumber === 1 ? only(c => !pointsOf(c)) : hand;
}

function whyNot(state, id) {
  if (!state.trick.length) return state.trickNumber === 1 ? 'The 2 of clubs starts' : 'Hearts are not broken yet: lead another suit';
  const led = state.trick[0].card.suit;
  if (state.hands[id].some(c => c.suit === led)) return 'Follow suit: play ' + { h: 'a heart', d: 'a diamond', c: 'a club', s: 'a spade' }[led];
  return 'No bad points in the first trick';
}

function startPlay(state) {
  const starter = state.players.findIndex(id => state.hands[id].some(c => c.suit === 'c' && c.rank === 2));
  return { ...state, phase: 'play', turnIndex: starter, trickNumber: 1 };
}

function newDeal(state) {
  const dealNumber = state.dealNumber + 1;
  const { hands } = deal(createDeck({ aceHigh: true }), state.players, 13);
  const next = {
    ...state,
    phase: 'pass',
    dealNumber,
    passDirection: PASS_STEPS[(dealNumber - 1) % 4][0],
    hands,
    passed: {},
    trick: [],
    lastTrick: null,
    trickNumber: 0,
    heartsBroken: false,
    taken: Object.fromEntries(state.players.map(id => [id, 0])),
    queenTakenBy: null,
    result: null,
    lastEvent: { seq: state.lastEvent.seq + 1, kind: 'deal' },
  };
  return next.passDirection === 'none' ? startPlay(next) : next;
}

function scoreDeal(state) {
  const moon = state.players.find(id => state.taken[id] === ALL_POINTS) || null;
  const points = [0, 1].map(team => (moon
    ? (teamOf(state, moon) === team ? 0 : ALL_POINTS)
    : sum(state.players.filter(id => teamOf(state, id) === team).map(id => state.taken[id]))));
  const totals = state.totals.map((t, i) => t + points[i]);
  // Equal at the target: play on until one team has fewer.
  const over = Math.max(...totals) >= state.target && totals[0] !== totals[1];
  return {
    ...state,
    totals,
    result: { points, moon },
    phase: over ? 'finished' : 'scoring',
    winningTeam: over ? (totals[0] < totals[1] ? 0 : 1) : null,
  };
}

const hearts = {
  setup({ players, config = {} }) {
    const ids = players.map(p => (typeof p === 'string' ? p : (p.id ?? p.playerId)));
    if (ids.length !== 4) throw new Error('Hearts needs exactly 4 players');
    return newDeal({
      players: ids,
      target: TARGETS.includes(config.target) ? config.target : TARGETS[0],
      totals: [0, 0],
      dealNumber: 0,
      winningTeam: null,
      leftBy: null,
      lastEvent: { seq: 0, kind: 'start' },
    });
  },

  actions: {
    passCards(state, { playerId, cardIds }) {
      if (state.phase !== 'pass' || !state.players.includes(playerId)) return refuse(state, playerId, 'No cards to pass now');
      if (state.passed[playerId]) return refuse(state, playerId, 'You have already passed your cards');
      const ids = Array.isArray(cardIds) ? [...new Set(cardIds)] : [];
      const cards = state.hands[playerId].filter(c => ids.includes(c.id));
      if (ids.length !== PASS_COUNT || cards.length !== PASS_COUNT) return refuse(state, playerId, 'Pick three cards to pass');

      const passed = { ...state.passed, [playerId]: cards.map(c => c.id) };
      const event = { seq: state.lastEvent.seq + 1, kind: 'pass', by: playerId };
      if (state.players.some(id => !passed[id])) return { state: { ...state, passed, lastEvent: event }, events: [{ type: 'passed', playerId }] };

      // Everybody has chosen: all cards change hands at the same moment.
      const hands = Object.fromEntries(state.players.map(id => [id, state.hands[id].filter(c => !passed[id].includes(c.id))]));
      for (const id of state.players) hands[passTarget(state, id)].push(...state.hands[id].filter(c => passed[id].includes(c.id)));
      return { state: startPlay({ ...state, passed, hands, lastEvent: { ...event, kind: 'swapped' } }), events: [{ type: 'swapped' }] };
    },

    playCard(state, { playerId, cardId }) {
      if (state.phase !== 'play' || state.players[state.turnIndex] !== playerId) return refuse(state, playerId, 'Not your turn');
      const card = state.hands[playerId].find(c => c.id === cardId);
      if (!card) return refuse(state, playerId, 'Card not in hand');
      if (!legalCards(state, playerId).includes(card)) return refuse(state, playerId, whyNot(state, playerId));

      const trick = [...state.trick, { playerId, card }];
      const seq = state.lastEvent.seq + 1;
      const next = {
        ...state,
        hands: { ...state.hands, [playerId]: state.hands[playerId].filter(c => c !== card) },
        heartsBroken: state.heartsBroken || card.suit === 'h',
        trick,
        turnIndex: (state.turnIndex + 1) % 4,
        lastEvent: { seq, kind: 'play', by: playerId, card },
      };
      const events = [{ type: 'played', playerId, card }];
      if (trick.length < 4) return { state: next, events };

      const winner = winningPlay(trick).playerId;
      const points = sum(trick.map(p => pointsOf(p.card)));
      Object.assign(next, {
        trick: [],
        lastTrick: { cards: trick, winner, points },
        taken: { ...state.taken, [winner]: state.taken[winner] + points },
        queenTakenBy: trick.some(p => isQueen(p.card)) ? winner : state.queenTakenBy,
        turnIndex: state.players.indexOf(winner),
        trickNumber: state.trickNumber + 1,
        lastEvent: { seq, kind: 'trick', by: playerId, card, winner, points },
      });
      events.push({ type: 'trick', playerId: winner, points });
      return { state: next.hands[winner].length ? next : scoreDeal(next), events };
    },

    nextDeal(state, { playerId }) {
      if (state.phase !== 'scoring' || !state.players.includes(playerId)) return { state, events: [] };
      return { state: newDeal(state), events: [{ type: 'dealt' }] };
    },

    // Three cannot play this game, so when somebody leaves the other team wins.
    forfeit(state, { playerId }) {
      if (state.phase === 'finished' || !state.players.includes(playerId)) return { state, events: [] };
      return {
        state: { ...state, phase: 'finished', leftBy: playerId, winningTeam: 1 - teamOf(state, playerId) },
        events: [{ type: 'forfeited', playerId }],
      };
    },
  },

  view(state, playerId) {
    const seated = state.players.includes(playerId);
    const turn = state.phase === 'play' ? state.players[state.turnIndex] : null;
    return {
      phase: state.phase,
      dealNumber: state.dealNumber,
      target: state.target,
      totals: state.totals,
      passDirection: state.passDirection,
      currentPlayer: turn,
      trick: state.trick,
      lastTrick: state.lastTrick,
      trickNumber: state.trickNumber,
      heartsBroken: state.heartsBroken,
      queenTakenBy: state.queenTakenBy,
      result: state.result,
      winningTeam: state.winningTeam,
      leftBy: state.leftBy,
      lastEvent: state.lastEvent,
      players: state.players.map(id => ({
        playerId: id,
        team: teamOf(state, id),
        handCount: state.hands[id].length,
        taken: state.taken[id],
        passed: !!state.passed[id],
      })),
      isMyTurn: turn === playerId,
      myHand: seated ? state.hands[playerId] : [],
      myPlayable: turn === playerId ? legalCards(state, playerId).map(c => c.id) : [],
      myPassed: (seated && state.phase === 'pass' && state.passed[playerId]) || [],
      myPassTarget: seated && state.phase === 'pass' ? passTarget(state, playerId) : null,
    };
  },

  // Partners share the result. No single "winner": the session score would then give one of
  // them more points than the other.
  endIf(state) {
    if (state.phase !== 'finished') return null;
    return {
      winner: null,
      winningTeam: state.winningTeam,
      scores: Object.fromEntries(state.players.map(id => [id, teamOf(state, id) === state.winningTeam ? 1 : 0])),
    };
  },
};

export default hearts;
