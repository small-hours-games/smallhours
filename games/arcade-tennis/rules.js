// Small Hours Tennis: the score. The TV plays the ball, faults and second serves too; the server counts
// points and games, says who serves from which side and when the match is won.

export const LEVELS = ['easy', 'normal', 'hard'];
export const PLACES = ['stadium', 'seaside', 'city'];
/** How many games are played at most: the winner has more than half of them. */
export const LENGTHS = { short: 1, normal: 3, long: 5 };
/** The computer's players: names of the platform's AI characters. How they play: client/lib/rivals.js. */
export const RIVALS = ['Nova-7', 'Glitch', 'Prof. Byte', 'Turbo', 'Echo'];

const LABELS = ['0', '15', '30', '40'];

// One further for every match, so the next one is somewhere else against somebody else. 3 places and
// 5 rivals: 15 matches before a pair comes back.
let turn = Math.floor(Math.random() * PLACES.length * RIVALS.length);

export function pointLabels(a, b) {
  if (a >= 3 && b >= 3 && a !== b) return a > b ? ['AD', '40'] : ['40', 'AD'];
  return [LABELS[Math.min(3, a)], LABELS[Math.min(3, b)]];
}

/** The first point of a game is served from the right of the centre mark, the next one from the left. */
export const serveSideFor = (a, b) => ((a + b) % 2 === 0 ? 'right' : 'left');

const lengthOf = ({ length, bestOf }) => (Object.hasOwn(LENGTHS, length ?? '') ? length : Object.keys(LENGTHS).find(k => LENGTHS[k] === Number(bestOf)) || 'normal');

export default {
  /**
   * config: { level: 'easy' | 'normal' | 'hard', place: 'surprise' | 'stadium' | 'seaside' | 'city',
   * length: 'short' | 'normal' | 'long' }, the lobby options. A surprise is drawn here, so that the TV
   * and all phones agree. seed: for tests.
   */
  setup({ players, config }) {
    const { level, place, seed } = config || {}, draw = Number.isInteger(seed) ? Math.abs(seed) : turn++;
    const ids = players.map(p => (typeof p === 'string' ? p : (p.id ?? p.playerId))), none = () => Object.fromEntries(ids.map(id => [id, 0]));
    const solo = ids.some(id => String(id).startsWith('bot_')), length = lengthOf(config || {});
    return {
      phase: 'playing', // playing | finished
      players: ids,
      length,
      bestOf: LENGTHS[length],
      gamesToWin: Math.floor(LENGTHS[length] / 2) + 1,
      level: solo && LEVELS.includes(level) ? level : 'normal',        // the computer's: two people play as ever
      place: PLACES.includes(place) ? place : PLACES[draw % PLACES.length],
      rival: solo ? RIVALS[draw % RIVALS.length] : null,
      serverIndex: 0,
      points: none(),
      games: none(),
      scores: none(),
      pointSerial: 0,
      lastPointWinner: null,
      lastCall: null,
      winner: null,
      leftBy: null,
    };
  },

  actions: {
    /** Sent by the TV through a phone, and again until it is in: `serial` makes it count once. */
    reportPoint(state, { winnerId, call = 'POINT', serial }) {
      const loserId = state.players.find(id => id !== winnerId);
      if (state.phase !== 'playing' || !state.players.includes(winnerId) || loserId == null) return { state, events: [] };
      if (serial !== state.pointSerial + 1) return { state, events: [] };
      const mine = state.points[winnerId] + 1, gameWon = mine >= 4 && mine - state.points[loserId] >= 2;
      const games = gameWon ? { ...state.games, [winnerId]: state.games[winnerId] + 1 } : state.games;
      const won = games[winnerId] >= state.gamesToWin;
      return {
        state: {
          ...state,
          phase: won ? 'finished' : 'playing',
          serverIndex: gameWon ? 1 - state.serverIndex : state.serverIndex,
          points: gameWon ? { [winnerId]: 0, [loserId]: 0 } : { ...state.points, [winnerId]: mine },
          games,
          // For the evening's scoreboard: one for a point, three more for a game.
          scores: { ...state.scores, [winnerId]: state.scores[winnerId] + (gameWon ? 4 : 1) },
          pointSerial: serial,
          lastPointWinner: winnerId,
          lastCall: String(call || 'POINT').slice(0, 32),
          winner: won ? winnerId : null,
        },
        events: [{ type: 'pointScored', winnerId, gameWon, call }, ...(won ? [{ type: 'gameEnded', winnerId }] : [])],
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
    const [a, b] = state.players, pa = state.points[a] || 0, pb = state.points[b] || 0, labels = pointLabels(pa, pb);
    return {
      phase: state.phase,
      players: state.players,
      length: state.length,
      bestOf: state.bestOf,
      gamesToWin: state.gamesToWin,
      level: state.level,
      place: state.place,
      rival: state.rival,
      serverId: state.players[state.serverIndex] || a,
      serveSide: serveSideFor(pa, pb),
      points: state.points,
      pointLabels: { [a]: labels[0], [b]: labels[1] },
      games: state.games,
      scores: state.scores,
      pointSerial: state.pointSerial,
      lastPointWinner: state.lastPointWinner,
      lastCall: state.lastCall,
      winner: state.winner,
      leftBy: state.leftBy,
    };
  },

  endIf(state) {
    return state.phase === 'finished' ? { winner: state.winner, scores: state.scores } : null;
  },
};
