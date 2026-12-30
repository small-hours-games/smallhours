// Freeze: its numbers for the statistics (docs/statistics.md in small-hours). Every phone reports its dancing about
// twice a second, also when it lies still, so a phone without reports has gone: its silence is not standing still.

function median(list) {
  const s = [...list].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

const fresh = () => ({ frozenAt: null, times: [], rounds: 0, still: 0, judged: 0, seats: {} });

export default {
  facts: {
    rounds: { label: 'Rounds played', kind: 'number', of: 'game' },
    allStill: { label: 'Freezes where nobody moved', kind: 'number', of: 'game', unit: '%' },
    caughtAfter: { label: 'Typical time until somebody is caught', kind: 'number', of: 'game', unit: 'ms', help: 'From when the music stops.' },
    caught: { label: 'Times caught moving', kind: 'number', of: 'seat' },
    heldStill: { label: 'Freezes held', kind: 'number', of: 'seat', unit: '%' },
    bestRun: { label: 'Most freezes held in a row', kind: 'number', of: 'seat' },
    energy: { label: 'Dancing energy', kind: 'number', of: 'seat', unit: '%', help: 'Average of what the phone measured: 0 % is lying still.' },
  },

  follow(memo, { before, after, at }) {
    if (after === before) return memo;
    const m = memo || fresh(), seat = id => m.seats[id] ||= { reports: 0, energy: 0, caught: 0, freezes: 0, run: 0, best: 0 };
    if (before.phase === 'dance' && after.phase === 'dance') {
      for (const id of after.players) {
        if (after.danceReports[id] === before.danceReports[id]) continue;
        const s = seat(id);
        s.reports += 1;
        s.energy += after.hype[id];
      }
    } else if (after.phase === 'freeze' && before.phase === 'dance') {
      m.frozenAt = at;
    } else if (after.phase === 'freeze') {
      if (after.caught !== before.caught && m.frozenAt !== null) m.times.push(at - m.frozenAt);
    } else if (before.phase === 'freeze') {
      m.rounds += 1;
      const there = before.players.filter(id => before.danceReports[id] || before.caught[id]);
      if (there.length) m.judged += 1;
      if (there.length && !there.some(id => before.caught[id])) m.still += 1;
      for (const id of there) {
        const s = seat(id);
        s.freezes += 1;
        if (before.caught[id]) { s.caught += 1; s.run = 0; } else { s.run += 1; s.best = Math.max(s.best, s.run); }
      }
    }
    return m;
  },

  collect(state, memo) {
    const m = memo || fresh(), facts = { rounds: m.rounds }, seats = {};
    if (m.judged) facts.allStill = Math.round(100 * m.still / m.judged);
    if (m.times.length) facts.caughtAfter = median(m.times);
    for (const [id, s] of Object.entries(m.seats)) {
      seats[id] = {};
      if (s.freezes) Object.assign(seats[id], { caught: s.caught, heldStill: Math.round(100 * (s.freezes - s.caught) / s.freezes), bestRun: s.best });
      if (s.reports) seats[id].energy = Math.round(100 * s.energy / s.reports);
    }
    return { facts, seats, level: null, questions: [] };
  },
};
