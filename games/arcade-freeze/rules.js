// Freeze: dance while the music plays, freeze when it stops. Each phone judges its own
// motion (IMU, or the touch pad as a fallback) and reports two things:
//   dance {energy 0..1}  about twice a second while dancing: hype points
//   moved                once, if it moves after the grace time during a freeze
// The engine scores; phase timers (state.phaseDurations, a new random length each
// round) feed timerExpired, so nothing waits for a host.

export const ROUNDS = 6;
export const FREEZE_POINTS = 5;
export const MAX_DANCE_REPORTS_PER_S = 2;
const READY_MS = 6000;

function lengths(rand, rounds) {
  return Array.from({ length: rounds }, () => ({
    dance: 7000 + Math.floor(rand() * 6) * 1000,  // 7–12 s
    freeze: 3000 + Math.floor(rand() * 4) * 1000, // 3–6 s
  }));
}

function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function enter(state, phase, round) {
  const len = state.schedule[round - 1];
  return {
    ...state,
    phase,
    round,
    caught: {},
    danceReports: phase === 'dance' ? {} : state.danceReports,
    hype: phase === 'dance' ? {} : state.hype,
    phaseDurations: { ...state.phaseDurations, dance: len?.dance, freeze: len?.freeze },
  };
}

export default {
  setup({ players, config = {} }) {
    const ids = players.map(p => (typeof p === 'string' ? p : (p.id ?? p.playerId)));
    const rounds = Number.isInteger(config.rounds) && config.rounds > 0 && config.rounds <= 20 ? config.rounds : ROUNDS;
    const rand = config.seed != null ? seeded(config.seed) : Math.random;
    const schedule = lengths(rand, rounds);
    return {
      phase: 'ready',
      round: 0,
      rounds,
      players: ids,
      scores: Object.fromEntries(ids.map(id => [id, 0])),
      caught: {},        // playerId -> true, this freeze
      hype: {},          // playerId -> last dance energy, this dance
      danceReports: {},  // playerId -> reports this dance (rate cap)
      schedule,
      phaseDurations: { ready: READY_MS, dance: schedule[0].dance, freeze: schedule[0].freeze },
    };
  },

  actions: {
    dance(state, { playerId, energy }) {
      if (state.phase !== 'dance' || !state.players.includes(playerId)) return { state, events: [] };
      const e = Number(energy);
      if (!Number.isFinite(e)) return { state, events: [] };
      const used = state.danceReports[playerId] || 0;
      const cap = Math.ceil((state.phaseDurations.dance / 1000) * MAX_DANCE_REPORTS_PER_S) + 2;
      if (used >= cap) return { state, events: [] };
      const clamped = Math.max(0, Math.min(1, e));
      return {
        state: {
          ...state,
          danceReports: { ...state.danceReports, [playerId]: used + 1 },
          hype: { ...state.hype, [playerId]: Math.round(clamped * 100) / 100 },
          scores: { ...state.scores, [playerId]: state.scores[playerId] + Math.round(clamped * 2) },
        },
        events: [],
      };
    },

    moved(state, { playerId }) {
      if (state.phase !== 'freeze' || !state.players.includes(playerId)) return { state, events: [] };
      if (state.caught[playerId]) return { state, events: [] };
      return {
        state: { ...state, caught: { ...state.caught, [playerId]: true } },
        events: [{ type: 'caught', playerId }],
      };
    },

    timerExpired(state, { phase }) {
      if (phase !== state.phase) return { state, events: [] };
      if (phase === 'ready') return { state: enter(state, 'dance', 1), events: [{ type: 'dance', round: 1 }] };
      if (phase === 'dance') return { state: enter(state, 'freeze', state.round), events: [{ type: 'freeze', round: state.round }] };
      if (phase === 'freeze') {
        const scores = { ...state.scores };
        const survivors = state.players.filter(id => !state.caught[id]);
        for (const id of survivors) scores[id] += FREEZE_POINTS;
        const scored = { ...state, scores };
        const events = [{ type: 'freezeOver', round: state.round, survivors }];
        if (state.round >= state.rounds) {
          return { state: { ...scored, phase: 'finished' }, events: [...events, { type: 'gameEnded' }] };
        }
        return { state: enter(scored, 'dance', state.round + 1), events: [...events, { type: 'dance', round: state.round + 1 }] };
      }
      return { state, events: [] };
    },
  },

  // Nothing is private: everyone sees the scores, who was caught and the hype.
  view(state) {
    return {
      phase: state.phase,
      round: state.round,
      rounds: state.rounds,
      players: state.players,
      scores: state.scores,
      caught: state.caught,
      hype: state.hype,
    };
  },

  endIf(state) {
    if (state.phase !== 'finished') return null;
    const best = Math.max(...state.players.map(id => state.scores[id]));
    const top = state.players.filter(id => state.scores[id] === best);
    return { winner: top.length === 1 ? top[0] : null, scores: state.scores };
  },
};
