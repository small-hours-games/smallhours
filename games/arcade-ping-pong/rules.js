// Small Hours Ping Pong: the score. The TV plays the ball; the server counts points,
// says who serves and when the match is won.

export const POINTS_TO_WIN = 11;
export const LEVELS = ['easy', 'normal', 'hard'];
export const PLACES = ['hall', 'rooftop', 'beach'];
/** The computer's players: names of the platform's AI characters. How they play: client/lib/rivals.js. */
export const RIVALS = ['Nova-7', 'Glitch', 'Prof. Byte', 'Turbo', 'Echo'];

// One further for every match, so the next one is somewhere else against somebody else. 3 places and
// 5 rivals: 15 matches before a pair comes back.
let turn = Math.floor(Math.random() * PLACES.length * RIVALS.length);

/** Two serves each, then one each from 10-10. */
export function serverIndexFor(first, a, b) {
  const played = a + b, deuce = POINTS_TO_WIN - 1;
  const turns = a >= deuce && b >= deuce ? deuce + (played - 2 * deuce) : Math.floor(played / 2);
  return (first + turns) % 2;
}

export default {
  /**
   * config: { level: 'easy' | 'normal' | 'hard', place: 'surprise' | 'hall' | 'rooftop' | 'beach' }, the
   * lobby options. A surprise is drawn here, so that the TV and all phones agree. seed: for tests.
   */
  setup({ players, config }) {
    const { level, place, seed } = config || {}, draw = Number.isInteger(seed) ? Math.abs(seed) : turn++;
    const ids = players.map(p => (typeof p === 'string' ? p : (p.id ?? p.playerId)));
    const solo = ids.some(id => String(id).startsWith('bot_'));
    return {
      phase: 'playing', // playing | finished
      players: ids,
      firstServer: 0,
      level: solo && LEVELS.includes(level) ? level : 'normal',        // the computer's: two people play as ever
      place: PLACES.includes(place) ? place : PLACES[draw % PLACES.length],
      rival: solo ? RIVALS[draw % RIVALS.length] : null,
      scores: Object.fromEntries(ids.map(id => [id, 0])),
      pointSerial: 0,
      lastPointWinner: null,
      winner: null,
      leftBy: null,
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

    /** From the server, when a player's phone has been gone for too long: the other one wins. */
    forfeit(state, { playerId }) {
      if (state.phase !== 'playing' || !state.players.includes(playerId)) return { state, events: [] };
      const winner = state.players.find(id => id !== playerId) ?? null;
      return { state: { ...state, phase: 'finished', winner, leftBy: playerId }, events: [{ type: 'forfeited', playerId }] };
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
      leftBy: state.leftBy,
      level: state.level,
      place: state.place,
      rival: state.rival,
    };
  },

  endIf(state) {
    return state.phase === 'finished' ? { winner: state.winner, scores: state.scores } : null;
  },
};
