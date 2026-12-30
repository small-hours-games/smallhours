// Small Hours Tennis: its numbers for the statistics (docs/statistics.md in small-hours). Everything comes from
// states the rules have accepted, so a point that is reported twice counts once. The robot gets no numbers of its own.

const isRobot = id => String(id).startsWith('bot_');

function median(list) {
  const s = [...list].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

const fresh = () => ({ lastAt: null, gaps: [], deuces: 0, behind: {}, comeback: null, seats: {} });

export default {
  facts: {
    points: { label: 'Points played', kind: 'number', of: 'game' },
    deuces: { label: 'Games that went to deuce', kind: 'number', of: 'game', help: 'Games that reached 40-40.' },
    comeback: { label: 'Biggest lead turned around in a game', kind: 'number', of: 'game', unit: 'points', help: 'The most points a player was behind in a game and still won it. From 0-40 is 3.' },
    pointTime: { label: 'Typical time for a point', kind: 'number', of: 'game', unit: 'ms', help: 'From one point to the next, the wait before the serve included. The first point is not counted.' },
    rival: { label: 'Computer opponent', kind: 'choice', of: 'game' },
    aces: { label: 'Aces', kind: 'number', of: 'seat', help: 'People only.' },
    doubleFaults: { label: 'Double faults', kind: 'number', of: 'seat', help: 'People only.' },
    serveWon: { label: 'Points won on own serve', kind: 'number', of: 'seat', unit: '%', help: 'People only.' },
  },

  follow(memo, { before, after, at }) {
    if (after.pointSerial === before.pointSerial) return memo;
    const m = memo || fresh(), winner = after.lastPointWinner, loser = after.players.find(id => id !== winner);
    if (m.lastAt !== null) m.gaps.push(at - m.lastAt);
    m.lastAt = at;

    const server = before.players[before.serverIndex];
    const s = m.seats[server] ||= { served: 0, won: 0, aces: 0, doubles: 0 };
    s.served += 1;
    if (server === winner) s.won += 1;
    // The call comes from the TV through a phone: it only counts when it fits who served.
    if (after.lastCall === 'ace' && server === winner) s.aces += 1;
    if (after.lastCall === 'double' && server === loser) s.doubles += 1;

    if (after.games[winner] > before.games[winner]) {
      m.comeback = Math.max(m.comeback ?? 0, m.behind[winner] || 0);
      m.behind = {};
    } else {
      if (after.points[winner] === 3 && after.points[loser] === 3) m.deuces += 1;
      m.behind[loser] = Math.max(m.behind[loser] || 0, after.points[winner] - after.points[loser]);
    }
    return m;
  },

  collect(state, memo) {
    const m = memo || fresh(), facts = { points: state.pointSerial, deuces: m.deuces }, seats = {};
    if (m.comeback !== null) facts.comeback = m.comeback;
    if (m.gaps.length) facts.pointTime = median(m.gaps);
    if (state.rival) facts.rival = state.rival;
    for (const id of state.players) {
      if (isRobot(id)) continue;
      const s = m.seats[id];
      seats[id] = { aces: s?.aces ?? 0, doubleFaults: s?.doubles ?? 0 };
      if (s) seats[id].serveWon = Math.round(100 * s.won / s.served);
    }
    return { facts, seats, level: state.rival ? state.level : null, questions: [] };
  },
};
