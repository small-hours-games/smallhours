// Small Hours - Blackjack: what the statistics keep about a game (docs/statistics.md). Numbers only, never cards.
// Everything is read when a round is settled, so a round that was stopped halfway does not count.

import { evalHand } from './rules.js';

const add = (counts, id) => { counts[id] = (counts[id] || 0) + 1; };

export default {
  facts: {
    rounds: { label: 'Rounds played', kind: 'number', of: 'game' },
    dealerBusts: { label: 'Rounds where the dealer went bust', kind: 'number', of: 'game' },
    houseWon: { label: 'The house won overall', kind: 'yesno', of: 'game', help: 'The players together lost more chips than they won.' },
    hands: { label: 'Hands played', kind: 'number', of: 'seat', help: 'A split pair is two hands.' },
    busts: { label: 'Hands over 21', kind: 'number', of: 'seat' },
    blackjacks: { label: 'Blackjacks', kind: 'number', of: 'seat', help: '21 with the first two cards.' },
    doubles: { label: 'Bets doubled', kind: 'number', of: 'seat' },
    splits: { label: 'Pairs split', kind: 'number', of: 'seat' },
  },

  follow(memo, { before, after }) {
    const m = memo || { rounds: 0, dealerBusts: 0, net: 0, hands: {}, busts: {}, blackjacks: {}, doubles: {}, splits: {} };
    const playing = before.phase === 'betting' || before.phase === 'playing';
    const settled = after.phase === 'settled' || after.phase === 'finished';
    // The dealer has no cards when the game ends during the bets, because the others gave up.
    if (!playing || !settled || !after.dealerHand.length) return m;

    m.rounds++;
    if (evalHand(after.dealerHand).isBusted) m.dealerBusts++;
    for (const id of after.players) {
      const seat = after.seats[id];
      m.net += seat.lastNet;
      if (seat.hands.length > 1) add(m.splits, id);
      for (const hand of seat.hands) {
        const over = evalHand(hand.cards).isBusted;
        // The rules call a hand "busted" too when its player gave up in the middle of it.
        if (hand.status === 'busted' && !over) continue;
        add(m.hands, id);
        if (over) add(m.busts, id);
        if (hand.status === 'blackjack') add(m.blackjacks, id);
        if (hand.doubled) add(m.doubles, id);
      }
    }
    return m;
  },

  collect(state, memo) {
    if (!memo) return { facts: {}, seats: {} };
    const of = id => Object.fromEntries(['hands', 'busts', 'blackjacks', 'doubles', 'splits'].map(key => [key, memo[key][id] || 0]));
    return {
      facts: { rounds: memo.rounds, dealerBusts: memo.dealerBusts, ...(memo.rounds ? { houseWon: memo.net < 0 } : {}) },
      seats: Object.fromEntries(state.players.map(id => [id, of(id)])),
    };
  },
};
