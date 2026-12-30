// Stroke Lab: records how real table tennis strokes move a phone, to tune and test the racket with.
// Nothing is written to disk here. The recording lives in the room, and any host socket of that room
// (/ws/host/CODE) gets it whole as `recordings` once the player is done.

const MAX_TAKES = 140, MAX_ROWS = 700, MAX_COLUMNS = 11;
const num = (v, max = 1e7) => (Number.isFinite(v) ? Math.max(-max, Math.min(max, Math.round(v * 100) / 100)) : 0);
const word = v => (typeof v === 'string' && /^[a-z-]{1,20}$/.test(v) ? v : null);

/** One reading: ['o', ms, alpha, beta, gamma] or ['m', ms, acceleration x3, with gravity x3, turning x3]. */
function row(r) {
  if (!Array.isArray(r) || (r[0] !== 'o' && r[0] !== 'm')) return null;
  return [r[0], ...r.slice(1, MAX_COLUMNS).map(v => num(v))];
}

function aimOf(o) {
  return o && typeof o === 'object' ? { alpha: num(o.alpha), beta: num(o.beta), gamma: num(o.gamma) } : null;
}

const same = state => ({ state, events: [] });
const change = (state, id, patch) => ({ state: { ...state, people: { ...state.people, [id]: { ...state.people[id], ...patch } } }, events: [] });

export default {
  setup({ players }) {
    const ids = players.map(p => (typeof p === 'string' ? p : (p.id ?? p.playerId)));
    return { phase: 'record', players: ids, people: Object.fromEntries(ids.map(id => [id, { hand: null, phone: null, aim: null, now: null, done: false, takes: [] }])) };
  },

  actions: {
    /** Who is holding what: sent once the phone knows straight ahead. */
    about(state, { playerId, hand, phone, aim }) {
      if (!state.people[playerId]) return same(state);
      return change(state, playerId, { hand: hand === 'left' ? 'left' : 'right', phone: phone === 'iphone' ? 'iphone' : 'other', aim: aimOf(aim) });
    },

    /** What the player is asked for now, for the TV to show. */
    now(state, { playerId, set, running }) {
      if (!state.people[playerId] || !word(set)) return same(state);
      return change(state, playerId, { now: { set, running: !!running, n: 0 }, done: false });
    },

    /** One stroke. The first of a set replaces what that set had: that is how a set is done again. */
    take(state, { playerId, set, n, kind, beat, rows }) {
      const me = state.people[playerId];
      if (!me || !word(set) || !word(kind) || !Array.isArray(rows)) return same(state);
      const kept = n === 0 ? me.takes.filter(t => t.set !== set) : me.takes;
      if (kept.length >= MAX_TAKES) return same(state);
      const take = { set, n: num(n), kind, beat: num(beat), rows: rows.slice(0, MAX_ROWS).map(row).filter(Boolean) };
      const now = me.now?.set === set ? { ...me.now, n: take.n + 1 } : me.now;
      return change(state, playerId, { takes: [...kept, take], now });
    },

    done(state, { playerId }) {
      if (!state.people[playerId]) return same(state);
      return change(state, playerId, { done: true, now: null });
    },
  },

  view(state) {
    const counts = {};
    for (const id of state.players) {
      const { takes, now, done } = state.people[id], sets = {};
      for (const t of takes) sets[t.set] = (sets[t.set] || 0) + 1;
      if (now?.running) sets[now.set] = now.n;   // a set done again counts from 0, though its old takes are still kept
      counts[id] = { now, done, sets };
    }
    return { phase: state.phase, players: state.players, counts };
  },

  hostView(state) {
    const ready = state.players.filter(id => state.people[id].done);
    return { ...this.view(state), recordings: Object.fromEntries(ready.map(id => { const { hand, phone, aim, takes } = state.people[id]; return [id, { hand, phone, aim, takes }]; })) };
  },

  endIf() { return null; },
};
