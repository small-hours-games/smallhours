// Small Hours - Gin Rummy: what the statistics keep about a game (docs/statistics.md). Numbers only, never cards.
// Everything is read when a hand ends, so a hand that was stopped halfway does not count.

import { calcDeadwoodValue } from './rules.js';

const oneDecimal = n => Math.round(n * 10) / 10;

export default {
  facts: {
    hands: { label: 'Hands played', kind: 'number', of: 'game' },
    draws: { label: 'Hands nobody won', kind: 'number', of: 'game', help: 'The stock ran out before anybody knocked.' },
    turnsPerHand: { label: 'Turns in a hand', kind: 'number', of: 'game', help: 'Both players together, on average.' },
    knocks: { label: 'Hands won by knocking', kind: 'number', of: 'seat', help: 'Without gin.' },
    gins: { label: 'Hands won with gin', kind: 'number', of: 'seat', help: 'Gin and big gin.' },
    undercuts: { label: 'Undercuts', kind: 'number', of: 'seat', help: 'The other player knocked, but this one had as few points or fewer.' },
    deadwood: { label: 'Points left in hand', kind: 'number', unit: 'points', of: 'seat', help: 'Deadwood when somebody knocked, after laying off. The average of the hands.' },
  },

  follow(memo, { before, after }) {
    const m = memo || { hands: 0, draws: 0, turns: 0, knocks: {}, gins: {}, undercuts: {}, deadwood: {} };
    if (after.phase !== 'scoring' || before.phase === 'scoring') return m;

    m.hands++;
    // Every turn begins with one card taken. The list of events starts again with each hand.
    m.turns += after.events.filter(e => e.type === 'draw' || e.type === 'takeUpcard').length;
    const { type, winner } = after.handResult;
    if (type === 'cancelled') {
      m.draws++;
      return m;
    }
    const wins = { knock: m.knocks, gin: m.gins, bigGin: m.gins, undercut: m.undercuts }[type];
    wins[winner] = (wins[winner] || 0) + 1;
    for (const id of after.players) {
      m.deadwood[id] = (m.deadwood[id] || 0) + calcDeadwoodValue(id === after.knocker ? after.knockerDeadwood : after.opponentDeadwood);
    }
    return m;
  },

  collect(state, memo) {
    if (!memo) return { facts: {}, seats: {} };
    const knocked = memo.hands - memo.draws;
    return {
      facts: { hands: memo.hands, draws: memo.draws, ...(memo.hands ? { turnsPerHand: oneDecimal(memo.turns / memo.hands) } : {}) },
      seats: Object.fromEntries(state.players.map(id => [id, {
        knocks: memo.knocks[id] || 0,
        gins: memo.gins[id] || 0,
        undercuts: memo.undercuts[id] || 0,
        ...(knocked ? { deadwood: oneDecimal(memo.deadwood[id] / knocked) } : {}),
      }])),
    };
  },
};
