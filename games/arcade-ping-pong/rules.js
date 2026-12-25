// Small Hours Ping Pong: the score. The TV plays the ball; the server counts points,
// says who serves and when the match is won.

export const POINTS_TO_WIN = 11;

/** Two serves each, then one each from 10-10. */
export function serverIndexFor(first, a, b) {
  const played = a + b, deuce = POINTS_TO_WIN - 1;
  const turns = a >= deuce && b >= deuce ? deuce + (played - 2 * deuce) : Math.floor(played / 2);
  return (first + turns) % 2;
}

export default {
  setup({ players }) {
    const ids = players.map(p => (typeof p === 'string' ? p : (p.id ?? p.playerId)));
    return {
      phase: 'playing', // playing | finished
      players: ids,
      firstServer: 0,
      scores: Object.fromEntries(ids.map(id => [id, 0])),
      pointSerial: 0,
      lastPointWinner: null,
      winner: null,
    };
  },

  actions: {
    /** Sent by the TV through a phone, and again until it is in: `serial` makes it count once. */
    reportPoint(state, { winnerId, serial }) {
      if (state.phase !== 'playing' || !state.players.includes(winnerId)) return { state, events: [] };
      if (serial !== state.pointSerial + 1) return { state, events: [] };
      const loserId = state.players.find(id => id !== winnerId);
      const scores = { ...state.scores, [winnerId]: state.scores[winnerId] + 1 };
      const won = scores[winnerId] >= POINTS_TO_WIN && scores[winnerId] - (scores[loserId] ?? 0) >= 2;
      return {
        state: { ...state, scores, pointSerial: serial, lastPointWinner: winnerId, phase: won ? 'finished' : 'playing', winner: won ? winnerId : null },
        events: [{ type: 'pointScored', winnerId }, ...(won ? [{ type: 'gameEnded', winnerId }] : [])],
      };
    },
  },

  view(state) {
    const [a, b] = state.players;
    return {
      phase: state.phase,
      players: state.players,
      scores: state.scores,
      serverId: state.players[serverIndexFor(state.firstServer, state.scores[a] || 0, state.scores[b] || 0)],
      pointSerial: state.pointSerial,
      lastPointWinner: state.lastPointWinner,
      winner: state.winner,
    };
  },

  endIf(state) {
    return state.phase === 'finished' ? { winner: state.winner, scores: state.scores } : null;
  },
};
