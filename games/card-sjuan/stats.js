// Small Hours - Sjuan: what the statistics keep about a game (docs/statistics.md). Numbers only, never cards.

const TURNS = ['played', 'drew', 'passed'];

export default {
  facts: {
    turns: { label: 'Turns', kind: 'number', of: 'game', help: 'Cards played, cards drawn and passes.' },
    ended: { label: 'Ended by', kind: 'choice', of: 'game', help: 'out: somebody played their last card. stuck: nobody could play or draw.' },
    starterOut: { label: 'The one who started was first out', kind: 'yesno', of: 'game', help: 'Only when somebody got rid of all cards.' },
    drawn: { label: 'Cards drawn', kind: 'number', of: 'seat' },
    passes: { label: 'Passes', kind: 'number', of: 'seat', help: 'No card to play or draw, or none they wanted to play.' },
    cardsLeft: { label: 'Cards left at the end', kind: 'number', of: 'seat', help: 'Not for somebody who gave up.' },
  },

  follow(memo, { before, after, events }) {
    const m = memo || { turns: 0, drawn: {}, passes: {} };
    if (before === after) return m;
    // The rules send one of these for each turn.
    for (const { type, playerId } of events || []) {
      if (TURNS.includes(type)) m.turns++;
      if (type === 'drew') m.drawn[playerId] = (m.drawn[playerId] || 0) + 1;
      if (type === 'passed') m.passes[playerId] = (m.passes[playerId] || 0) + 1;
    }
    return m;
  },

  collect(state, memo) {
    if (!memo) return { facts: {}, seats: {} };
    const facts = { turns: memo.turns };
    // When the others give up the game is over too, but then nobody got out and nobody was stuck.
    const over = state.phase === 'finished';
    const ended = !over ? null : state.lastResult?.stuck ? 'stuck' : state.lastResult?.out ? 'out' : null;
    if (ended) facts.ended = ended;
    if (ended === 'out') facts.starterOut = state.winner === state.players[0];
    return {
      facts,
      seats: Object.fromEntries(state.players.map(id => [id, {
        drawn: memo.drawn[id] || 0,
        passes: memo.passes[id] || 0,
        ...(ended && state.order.includes(id) ? { cardsLeft: state.hands[id].length } : {}),
      }])),
    };
  },
};
