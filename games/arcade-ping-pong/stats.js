// Small Hours Ping Pong: its numbers for the statistics (docs/statistics.md in small-hours). Everything comes from
// states the rules have accepted, so a point that is reported twice counts once. The robot gets no numbers of its own.
import { POINTS_TO_WIN, serverIndexFor } from './rules.js';

const isRobot = id => String(id).startsWith('bot_');

function median(list) {
  const s = [...list].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

const fresh = ids => ({ lastAt: null, gaps: [], run: 0, seats: Object.fromEntries(ids.map(id => [id, { behind: 0, best: 0, served: 0, won: 0 }])) });

export default {
  facts: {
    points: { label: 'Points played', kind: 'number', of: 'game' },
    tenAll: { label: 'Reached 10-10', kind: 'yesno', of: 'game' },
    comeback: { label: 'Biggest lead turned around', kind: 'number', of: 'game', unit: 'points', help: 'The most points the winner was behind. Only for matches played to the end.' },
    pointTime: { label: 'Typical time for a point', kind: 'number', of: 'game', unit: 'ms', help: 'From one point to the next, the wait before the serve included. The first point is not counted.' },
    rival: { label: 'Computer opponent', kind: 'choice', of: 'game' },
    bestRun: { label: 'Longest run of points', kind: 'number', of: 'seat', unit: 'points', help: 'People only.' },
    serveWon: { label: 'Points won on own serve', kind: 'number', of: 'seat', unit: '%', help: 'People only.' },
  },

  follow(memo, { before, after, at }) {
    if (after.pointSerial === before.pointSerial) return memo;
    const m = memo || fresh(after.players), winner = after.lastPointWinner, [a, b] = after.players, loser = winner === a ? b : a;
    if (m.lastAt !== null) m.gaps.push(at - m.lastAt);
    m.lastAt = at;

    m.run = before.lastPointWinner === winner ? m.run + 1 : 1;
    m.seats[winner].best = Math.max(m.seats[winner].best, m.run);
    m.seats[loser].behind = Math.max(m.seats[loser].behind, after.scores[winner] - after.scores[loser]);

    const server = after.players[serverIndexFor(before.firstServer, before.scores[a], before.scores[b])];
    m.seats[server].served += 1;
    if (server === winner) m.seats[server].won += 1;
    return m;
  },

  collect(state, memo) {
    const m = memo || fresh(state.players), facts = { points: state.pointSerial }, seats = {};
    const playedOut = state.phase === 'finished' && !state.leftBy;
    const tenAll = state.players.every(id => state.scores[id] >= POINTS_TO_WIN - 1);
    if (tenAll || playedOut) facts.tenAll = tenAll;       // a match that was stopped might still have got there
    if (playedOut) facts.comeback = m.seats[state.winner].behind;
    if (m.gaps.length) facts.pointTime = median(m.gaps);
    if (state.rival) facts.rival = state.rival;
    for (const id of state.players) {
      if (isRobot(id)) continue;
      const s = m.seats[id];
      seats[id] = { bestRun: s.best };
      if (s.served) seats[id].serveWon = Math.round(100 * s.won / s.served);
    }
    return { facts, seats, level: state.rival ? state.level : null, questions: [] };
  },
};
