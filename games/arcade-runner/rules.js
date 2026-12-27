// Midnight Runner: 1–4 runners race a night road to a finish line; the highest score wins.
// The TV runs the race (client/lib/race.js). The engine keeps what the TV reports: a checkpoint
// every 2 s (raceProgress) and the result (reportRaceEnd). It trusts none of it blindly: every
// number is checked and clamped, the winner is worked out here, and the server's own clock
// (phaseDurations + timerExpired) ends a race whose TV went away.

export const TARGET_WORD = ['H', 'O', 'U', 'R', 'S'];

export const LENGTHS = {
  short: { m: 1500, s: 50 },
  normal: { m: 2400, s: 80 },
  long: { m: 3600, s: 120 },
};

export const MAX_SCORE = 99999;

// How long after the race should have ended the server stops waiting for the TV.
const WATCHDOG_EXTRA_S = 90;

// Upper limits of what a TV may report per runner; the lower limit is always 0.
const STAT_MAX = { lives: 3, gems: 999, letters: 31, words: 99, hits: 999, kos: 99, combo: 20, best: 20, shield: 1 };
const STAT_KEYS = Object.keys(STAT_MAX);

const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

function isPlain(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// A reported number, rounded and clamped; anything that is not a finite number keeps `previous`.
function reported(value, max, previous) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return previous;
  return Math.min(max, Math.max(0, Math.round(value)));
}

function freshStats(alive = true) {
  return { lives: 3, gems: 0, letters: 0, words: 0, hits: 0, kos: 0, combo: 0, best: 0, shield: 0, alive };
}

// The scores and stats after a report from the TV. Never throws, whatever the payload is.
function sanitise(state, payload) {
  const inScores = isPlain(payload?.scores) ? payload.scores : null;
  const inStats = isPlain(payload?.stats) ? payload.stats : null;
  const scores = {};
  const stats = {};
  for (const id of state.players) {
    const prevScore = reported(state.scores?.[id], MAX_SCORE, 0);
    scores[id] = inScores && own(inScores, id) ? reported(inScores[id], MAX_SCORE, prevScore) : prevScore;

    const prev = isPlain(state.stats?.[id]) ? state.stats[id] : freshStats();
    const given = inStats && own(inStats, id) && isPlain(inStats[id]) ? inStats[id] : null;
    const next = {};
    for (const key of STAT_KEYS) {
      const before = reported(prev[key], STAT_MAX[key], key === 'lives' ? 3 : 0);
      next[key] = given && own(given, key) ? reported(given[key], STAT_MAX[key], before) : before;
    }
    // Who is still in the race is the server's knowledge, never the TV's.
    next.alive = !state.forfeited.includes(id);
    stats[id] = next;
  }
  return { scores, stats };
}

/**
 * Player ids, best first: those still racing before those who left; then score (high), knock-downs
 * (few), hits (few), gems (many) and the seat.
 */
export function rankPlayers(state) {
  const players = Array.isArray(state?.players) ? state.players : [];
  const forfeited = Array.isArray(state?.forfeited) ? state.forfeited : [];
  const num = value => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
  const rows = players.map((id, seat) => {
    const st = state.stats?.[id] || {};
    return {
      id,
      seat,
      out: forfeited.includes(id) ? 1 : 0,
      score: num(state.scores?.[id]),
      kos: num(st.kos),
      hits: num(st.hits),
      gems: num(st.gems),
    };
  });
  rows.sort((a, b) =>
    a.out - b.out
    || b.score - a.score
    || a.kos - b.kos
    || a.hits - b.hits
    || b.gems - a.gems
    || a.seat - b.seat);
  return rows.map(row => row.id);
}

function finish(state, reason) {
  const winner = rankPlayers(state)[0] ?? null;
  return {
    state: { ...state, phase: 'finished', reason, winner },
    events: [{ type: 'gameEnded', winnerId: winner }],
  };
}

const same = state => ({ state, events: [] });

export default {
  setup({ players, config } = {}) {
    const ids = (Array.isArray(players) ? players : []).map(p => (typeof p === 'string' ? p : (p?.id ?? p?.playerId)));
    const wanted = config && typeof config === 'object' ? config.length : undefined;
    const length = typeof wanted === 'string' && own(LENGTHS, wanted) ? wanted : 'normal';
    const scores = {};
    const stats = {};
    for (const id of ids) {
      scores[id] = 0;
      stats[id] = freshStats();
    }
    return {
      phase: 'playing', // 'playing' | 'finished'
      players: ids,
      scores,
      stats,
      winner: null,
      length,
      lengthM: LENGTHS[length].m,
      raceSeconds: LENGTHS[length].s,
      progress: null, // { seq, distance } after the first raceProgress
      forfeited: [],
      reason: null, // 'line' | 'timeout'
      // The server ends a race nobody reported: its TV has gone.
      phaseDurations: { playing: (LENGTHS[length].s + WATCHDOG_EXTRA_S) * 1000 },
    };
  },

  actions: {
    // The TV's checkpoint, every 2 s: live scores, and where a reloaded TV picks the race up.
    raceProgress(state, payload) {
      const { playerId, seq, distance } = payload || {};
      if (state.phase !== 'playing' || playerId != null) return same(state);
      if (!Number.isInteger(seq) || seq <= (state.progress?.seq ?? 0)) return same(state);
      const before = state.progress?.distance ?? 0;
      const at = typeof distance === 'number' && Number.isFinite(distance)
        ? Math.min(state.lengthM, Math.max(0, distance))
        : before;
      return {
        state: { ...state, ...sanitise(state, payload), progress: { seq, distance: at } },
        events: [],
      };
    },

    // The TV's result. Who won is worked out here; a `winnerId` in the payload is not read.
    reportRaceEnd(state, payload) {
      if (state.phase !== 'playing' || payload?.playerId != null) return same(state);
      return finish({ ...state, ...sanitise(state, payload) }, 'line');
    },

    // The server's clock: no result came, so the race ends on the last checkpoint.
    timerExpired(state, payload) {
      if (state.phase !== 'playing' || payload?.phase !== 'playing') return same(state);
      return finish(state, 'timeout');
    },

    // Somebody left or gave up: out of the race, and behind everybody who stayed.
    forfeit(state, payload) {
      const id = payload?.playerId;
      if (state.phase !== 'playing' || !state.players.includes(id) || state.forfeited.includes(id)) return same(state);
      return {
        state: {
          ...state,
          forfeited: [...state.forfeited, id],
          stats: { ...state.stats, [id]: { ...state.stats[id], alive: false } },
        },
        events: [{ type: 'forfeit', playerId: id }],
      };
    },
  },

  view(state) {
    return {
      phase: state.phase,
      players: state.players,
      scores: state.scores,
      stats: state.stats,
      winner: state.winner,
      targetWord: TARGET_WORD,
      length: state.length,
      lengthM: state.lengthM,
      raceSeconds: state.raceSeconds,
      progress: state.progress,
      forfeited: state.forfeited,
      ranking: rankPlayers(state),
      reason: state.reason,
    };
  },

  endIf(state) {
    if (state.phase !== 'finished') return null;
    return {
      winner: state.winner,
      scores: state.scores,
      stats: state.stats,
      players: state.players,
      ranking: rankPlayers(state),
      forfeited: state.forfeited,
      lengthM: state.lengthM,
      reason: state.reason,
    };
  },
};
