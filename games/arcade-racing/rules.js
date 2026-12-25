// Small Hours Racing: the result. The TV drives the race; the server starts it, keeps the laps the
// players chose and takes the finishing order once.

export const LAPS = 3;
export const MAPS = ['coast', 'city', 'snow'];
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

/** 'random' is drawn here, from the seed, so every screen shows the same map. 'test' is for trying the driving. */
function pickMap(wish, seed) {
  if (wish === 'random') return MAPS[Math.abs(seed) % MAPS.length];
  return wish === 'test' || MAPS.includes(wish) ? wish : MAPS[0];
}

export default {
  setup({ players, config = {} }) {
    const ids = players.map(p => (typeof p === 'string' ? p : (p.id ?? p.playerId)));
    const laps = Number.isInteger(config.laps) && config.laps >= 1 && config.laps <= 9 ? config.laps : LAPS;
    const seed = Number.isInteger(config.seed) ? config.seed : Math.floor(Math.random() * 1e9);
    return {
      phase: 'playing', // playing | finished
      players: ids,
      laps,
      map: pickMap(config.map, seed),
      seed,
      scores: Object.fromEntries(ids.map(id => [id, 0])),
      results: null,
      winner: null,
    };
  },

  actions: {
    /**
     * Sent by the TV through a phone, and again until it is in. places: { playerId: place }, counted
     * among all cars, the computer's too, so a player's best is not always first. times: seconds for the race; best: seconds for the fastest lap.
     */
    reportRace(state, { places, times, best }) {
      const same = { state, events: [] };
      if (state.phase !== 'playing' || !places || typeof places !== 'object') return same;
      const place = id => (Number.isInteger(places[id]) && places[id] >= 1 && places[id] <= 8 ? places[id] : null);
      if (!state.players.every(place)) return same;
      if (new Set(state.players.map(place)).size !== state.players.length) return same;
      const order = [...state.players].sort((a, b) => place(a) - place(b));
      const seconds = (list, id) => (Number.isFinite(list?.[id]) && list[id] > 0 ? Math.round(list[id] * 100) / 100 : null);
      return {
        state: {
          ...state,
          phase: 'finished',
          scores: Object.fromEntries(state.players.map(id => [id, POINTS[place(id) - 1]])),
          results: order.map(id => ({ id, place: place(id), time: seconds(times, id), best: seconds(best, id) })),
          winner: order[0],
        },
        events: [{ type: 'gameEnded', winnerId: order[0] }],
      };
    },
  },

  view(state) {
    const { phase, players, laps, map, seed, scores, results, winner } = state;
    return { phase, players, laps, map, seed, scores, results, winner };
  },

  endIf(state) {
    return state.phase === 'finished' ? { winner: state.winner, scores: state.scores } : null;
  },
};
