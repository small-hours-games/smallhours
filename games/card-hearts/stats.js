// Small Hours - Hearts: what the statistics keep about a game (docs/statistics.md). Numbers only, never cards.
// A deal counts when it is scored, so a deal that was stopped halfway does not count.

const oneDecimal = n => Math.round(n * 10) / 10;
const add = (counts, id, n = 1) => { counts[id] = (counts[id] || 0) + n; };

export default {
  facts: {
    deals: { label: 'Deals played', kind: 'number', of: 'game', help: 'Everybody gets 13 cards in a deal.' },
    margin: { label: 'Won by', kind: 'number', unit: 'points', of: 'game', help: 'Bad points between the two teams at the end. Not when somebody gave up.' },
    tricks: { label: 'Tricks taken in a deal', kind: 'number', of: 'seat', help: 'On average. There are 13.' },
    hearts: { label: 'Hearts taken in a deal', kind: 'number', of: 'seat', help: 'On average. There are 13.' },
    queens: { label: 'Times taking the queen of spades', kind: 'number', of: 'seat', help: 'She is worth 13 bad points.' },
    moons: { label: 'Times shooting the moon', kind: 'number', of: 'seat', help: 'Took every heart and the queen of spades in one deal.' },
  },

  follow(memo, { before, after, events }) {
    // now: the tricks in the deal that is being played.
    const m = memo || { deals: 0, now: {}, tricks: {}, hearts: {}, queens: {}, moons: {} };
    if (before === after) return m;
    for (const e of events || []) if (e.type === 'trick') add(m.now, e.playerId);
    // A deal has a result from its last card until the next deal.
    if (!after.result || before.result) return m;

    m.deals++;
    for (const id of after.players) {
      const queen = after.queenTakenBy === id;
      add(m.tricks, id, m.now[id] || 0);
      add(m.hearts, id, after.taken[id] - (queen ? 13 : 0));
      if (queen) add(m.queens, id);
      if (after.result.moon === id) add(m.moons, id);
    }
    m.now = {};
    return m;
  },

  collect(state, memo) {
    if (!memo) return { facts: {}, seats: {} };
    const facts = { deals: memo.deals };
    if (state.phase === 'finished' && !state.leftBy) facts.margin = Math.abs(state.totals[0] - state.totals[1]);
    return {
      facts,
      seats: Object.fromEntries(state.players.map(id => [id, {
        ...(memo.deals ? { tricks: oneDecimal(memo.tricks[id] / memo.deals), hearts: oneDecimal(memo.hearts[id] / memo.deals) } : {}),
        queens: memo.queens[id] || 0,
        moons: memo.moons[id] || 0,
      }])),
    };
  },
};
