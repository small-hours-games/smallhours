// Tilt-Ball Arena: its numbers for the statistics (docs/statistics.md in small-hours). The TV reports who fell in
// which order; what it is worth is read from the points the rules gave, so a repeated report counts once.
// Robots get no numbers of their own.

const isRobot = id => String(id).startsWith('bot_');

function median(list) {
  const s = [...list].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export default {
  facts: {
    rounds: { label: 'Rounds played', kind: 'number', of: 'game' },
    roundTime: { label: 'Typical time for a round', kind: 'number', of: 'game', unit: 'ms', help: 'From the second round on: the server does not hear when the first one begins.' },
    sameWinner: { label: 'One player won every round', kind: 'yesno', of: 'game', help: 'Games with two or more rounds, robots included.' },
    roundsWon: { label: 'Rounds won', kind: 'number', of: 'seat', help: 'People only.' },
    firstOut: { label: 'Times first to fall', kind: 'number', of: 'seat', help: 'People only.' },
    outlasted: { label: 'Rivals outlasted', kind: 'number', of: 'seat', unit: '%', help: 'Average over the rounds: 100 % is winning them all, 0 % is falling first every time. People only.' },
  },

  follow(memo, { before, after, at }) {
    if (after.phase === before.phase) return memo;      // a phone's tilt: many times a second
    const m = memo || { rounds: 0, startedAt: null, times: [], winners: [], ranked: 0, seats: {} };
    if (after.phase === 'playing') { m.startedAt = at; return m; }

    m.rounds += 1;
    if (m.startedAt !== null) m.times.push(at - m.startedAt);
    const winner = after.lastRoundWinner, rivals = after.players.length - 1;
    m.winners.push(winner);
    // One point for everybody who fell earlier, three more for the winner. Only when nobody is missing in the
    // TV's list does no point mean first to fall.
    const outlasted = after.players.map(id => after.scores[id] - before.scores[id] - (id === winner ? 3 : 0));
    const complete = Math.max(...outlasted) === rivals;
    if (complete) m.ranked += 1;
    after.players.forEach((id, i) => {
      const s = m.seats[id] ||= { won: 0, first: 0, share: 0 };
      if (id === winner) s.won += 1;
      if (!complete) return;
      s.share += outlasted[i] / rivals;
      if (outlasted[i] === 0) s.first += 1;
    });
    return m;
  },

  collect(state, m) {
    const facts = { rounds: m?.rounds ?? 0 }, seats = {};
    if (!m?.rounds) return { facts, seats, level: null, questions: [] };
    if (m.times.length) facts.roundTime = median(m.times);
    if (state.phase === 'finished' && m.rounds > 1) facts.sameWinner = m.winners[0] !== null && m.winners.every(id => id === m.winners[0]);
    for (const id of state.players) {
      if (isRobot(id)) continue;
      const s = m.seats[id];
      seats[id] = { roundsWon: s.won };
      if (m.ranked) Object.assign(seats[id], { firstOut: s.first, outlasted: Math.round(100 * s.share / m.ranked) });
    }
    return { facts, seats, level: null, questions: [] };
  },
};
