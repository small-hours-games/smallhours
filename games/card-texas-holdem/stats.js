// Small Hours - Texas Hold'em: what the statistics keep about a game (docs/statistics.md). Numbers only, never cards.
// A hand counts when its pot has been won, so a hand that was stopped halfway does not count.

const share = (part, whole) => Math.round((100 * part) / whole);
const sum = list => list.reduce((a, b) => a + b, 0);
const add = (counts, id) => { counts[id] = (counts[id] || 0) + 1; };

/** Whether this step settled a hand. The last hand's result stays in the state when the game ends after it. */
function settled(before, after) {
  if (!after.showdown) return false;
  if (!before.showdown) return true;
  // Two players, and the blinds took the last chips: the new hand is over as soon as it is dealt.
  return after.phase === 'showdown' && after.handNumber !== before.handNumber;
}

/** The pot without the chips that nobody could or would match: those only go back. */
function realPot(state) {
  const [most = 0, next = 0] = Object.values(state.totalHandBets).sort((a, b) => b - a);
  return state.pot - (most - next);
}

function potWinners({ reason, winners, pots }) {
  if (reason === 'fold') return winners.map(w => w.playerId);
  return [...new Set(pots.filter(p => !p.back).flatMap(p => p.winners))];
}

export default {
  facts: {
    hands: { label: 'Hands played', kind: 'number', of: 'game' },
    showdowns: { label: 'Hands with a showdown', kind: 'number', of: 'game', help: 'In the other hands everybody but one folded.' },
    biggestPot: { label: 'Biggest pot', kind: 'number', unit: '%', of: 'game', help: 'Of all chips at the table.' },
    winnerShare: { label: "The winner's chips at the end", kind: 'number', unit: '%', of: 'game', help: 'Of all chips at the table. 100 % means that everybody else was out.' },
    foldedEarly: { label: 'Folded before the flop', kind: 'number', unit: '%', of: 'seat', help: 'Of the hands this player got cards in.' },
    won: { label: 'Hands won', kind: 'number', unit: '%', of: 'seat', help: 'Of the hands this player got cards in. A shared pot counts for everybody who shared it.' },
    allIns: { label: 'Times all in', kind: 'number', of: 'seat', help: 'Also when a blind took the last chips.' },
  },

  follow(memo, { before, after, action }) {
    const m = memo || { hands: 0, showdowns: 0, biggestPot: 0, early: {}, dealt: {}, foldedEarly: {}, won: {}, allIns: {} };
    if (before === after) return m;
    // early: who has folded before the flop in the hand that is being played.
    if (action.type === 'fold' && before.phase === 'preflop') m.early[action.playerId] = true;
    if (!settled(before, after)) return m;

    m.hands++;
    if (after.showdown.reason === 'showdown') m.showdowns++;
    m.biggestPot = Math.max(m.biggestPot, share(realPot(after), sum(Object.values(after.chips))));
    for (const id of after.activePlayers) {
      add(m.dealt, id);
      if (m.early[id]) add(m.foldedEarly, id);
      if (after.allIn[id]) add(m.allIns, id);
    }
    for (const id of potWinners(after.showdown)) add(m.won, id);
    m.early = {};
    return m;
  },

  collect(state, memo, { result } = {}) {
    if (!memo) return { facts: {}, seats: {} };
    const facts = { hands: memo.hands, showdowns: memo.showdowns };
    if (memo.hands) facts.biggestPot = memo.biggestPot;
    // Without a showdown somebody gave up in the middle of a hand, and its pot is still on the table.
    if (state.phase === 'finished' && state.showdown && result?.winner) {
      facts.winnerShare = share(state.chips[result.winner], sum(Object.values(state.chips)));
    }
    return {
      facts,
      seats: Object.fromEntries(state.players.map(id => [id, {
        ...(memo.dealt[id] ? { foldedEarly: share(memo.foldedEarly[id] || 0, memo.dealt[id]), won: share(memo.won[id] || 0, memo.dealt[id]) } : {}),
        allIns: memo.allIns[id] || 0,
      }])),
    };
  },
};
