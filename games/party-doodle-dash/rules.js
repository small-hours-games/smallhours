// Doodle Dash: everyone draws the same word on their phone, and the AI guesses each
// drawing while it grows. The sooner it names your word, the more points you get.
//
// Phones send strokes, never guesses: the recogniser (model.js) runs here, so the
// score cannot be faked. Phase timers (state.phaseDurations) feed timerExpired:
//   word (read the word) -> draw -> reveal -> word … -> finished
// A round also ends as soon as the AI has recognised everyone.
//
// A drawing is a list of strokes; a stroke is a flat list [x0, y0, x1, y1, …] of
// whole numbers 0–255. Views carry a drawing as text (see encode).
import { guess } from './model.js';
import { WORDS } from './words.js';

export const ROUNDS = 6;
export const DRAW_SECONDS = 20;
export const WORD_MS = 4000;
export const REVEAL_MS = 7000;
export const MAX_POINTS = 800;       // per drawing
export const MAX_STROKES = 60;
export const MAX_BATCH_POINTS = 150; // per stroke action
export const MIN_POINTS = 6;         // a dot is never recognised
export const SURE = 0.4;             // how sure the AI must be to call it (4 of 5 held-out drawings pass)
export const TOP_POINTS = 1000;
export const LEAST_POINTS = 100;

function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function pickWords(rand, count) {
  const pool = [...WORDS];
  const out = [];
  while (out.length < count && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));

/** A drawing as text: two hex digits per number, strokes joined by ";". */
export function encode(strokes) {
  return (strokes || []).map(s => s.map(v => HEX[v]).join('')).join(';');
}

export function decode(text) {
  if (!text) return [];
  return text.split(';').map(s => {
    const out = [];
    for (let i = 0; i + 1 < s.length; i += 2) out.push(parseInt(s.slice(i, i + 2), 16));
    return out;
  });
}

function pointCount(strokes) {
  let n = 0;
  for (const s of strokes) n += s.length / 2;
  return n;
}

function startRound(state, round) {
  return {
    ...state,
    phase: 'word',
    round,
    word: state.words[round - 1],
    drawings: Object.fromEntries(state.players.map(id => [id, []])),
    guesses: {},
    solved: {},
    drawStartedAt: null,
  };
}

// Look at one player's drawing again; score it if the AI now sees the word.
function judge(state, playerId, strokes, events) {
  const next = { ...state, drawings: { ...state.drawings, [playerId]: strokes } };
  const points = pointCount(strokes);
  if (!points) {
    const { [playerId]: _gone, ...guesses } = state.guesses;
    return { ...next, guesses };
  }
  const [top] = guess(strokes, 1);
  next.guesses = { ...state.guesses, [playerId]: { word: top.word, chance: Math.round(top.chance * 100) / 100 } };
  if (top.word !== state.word || top.chance < SURE || points < MIN_POINTS) return next;

  const ms = Math.max(0, Date.now() - state.drawStartedAt);
  const left = Math.max(0, 1 - ms / state.phaseDurations.draw);
  const won = LEAST_POINTS + Math.round((TOP_POINTS - LEAST_POINTS) * left);
  next.solved = { ...state.solved, [playerId]: { points: won, seconds: Math.round(ms / 100) / 10 } };
  next.scores = { ...state.scores, [playerId]: state.scores[playerId] + won };
  events.push({ type: 'solved', playerId, word: state.word, points: won });
  if (state.players.every(id => next.solved[id])) {
    next.phase = 'reveal';
    events.push({ type: 'reveal', round: state.round, word: state.word });
  }
  return next;
}

function canDraw(state, playerId) {
  return state.phase === 'draw' && state.players.includes(playerId) && !state.solved[playerId];
}

function shared(state) {
  return {
    phase: state.phase,
    round: state.round,
    rounds: state.rounds,
    drawSeconds: state.phaseDurations.draw / 1000,
    word: state.word,
    players: state.players,
    scores: state.scores,
    guesses: state.guesses,
    solved: state.solved,
  };
}

export default {
  setup({ players, config = {} }) {
    const ids = players.map(p => (typeof p === 'string' ? p : (p.id ?? p.playerId)));
    const rounds = Number.isInteger(config.rounds) && config.rounds > 0 && config.rounds <= 12 ? config.rounds : ROUNDS;
    const seconds = Number.isInteger(config.seconds) && config.seconds >= 10 && config.seconds <= 60 ? config.seconds : DRAW_SECONDS;
    const rand = config.seed != null ? seeded(config.seed) : Math.random;
    const words = Array.isArray(config.words) && config.words.length >= rounds && config.words.every(w => WORDS.includes(w))
      ? config.words.slice(0, rounds)
      : pickWords(rand, rounds);
    return startRound({
      rounds,
      words,
      players: ids,
      scores: Object.fromEntries(ids.map(id => [id, 0])),
      phaseDurations: { word: WORD_MS, draw: seconds * 1000, reveal: REVEAL_MS },
    }, 1);
  },

  actions: {
    // { points: [x, y, …], start: true for a new stroke }. More of the line being drawn.
    stroke(state, { playerId, points, start }) {
      if (!canDraw(state, playerId)) return { state, events: [] };
      if (!Array.isArray(points) || points.length < 2 || points.length % 2 || points.length > MAX_BATCH_POINTS * 2
        || !points.every(v => Number.isInteger(v) && v >= 0 && v <= 255)) {
        return { state, events: [] };
      }
      const strokes = state.drawings[playerId];
      const fresh = start || !strokes.length;
      if (fresh && strokes.length >= MAX_STROKES) return { state, events: [] };
      const room = MAX_POINTS - pointCount(strokes);
      if (room <= 0) return { state, events: [] };
      const add = points.slice(0, room * 2);
      const next = fresh
        ? [...strokes, add]
        : [...strokes.slice(0, -1), [...strokes[strokes.length - 1], ...add]];
      const events = [];
      return { state: judge(state, playerId, next, events), events };
    },

    undo(state, { playerId }) {
      if (!canDraw(state, playerId) || !state.drawings[playerId].length) return { state, events: [] };
      const events = [];
      return { state: judge(state, playerId, state.drawings[playerId].slice(0, -1), events), events };
    },

    clear(state, { playerId }) {
      if (!canDraw(state, playerId) || !state.drawings[playerId].length) return { state, events: [] };
      const events = [];
      return { state: judge(state, playerId, [], events), events };
    },

    timerExpired(state, { phase }) {
      if (phase !== state.phase) return { state, events: [] };
      if (phase === 'word') {
        return { state: { ...state, phase: 'draw', drawStartedAt: Date.now() }, events: [{ type: 'draw', round: state.round }] };
      }
      if (phase === 'draw') {
        return { state: { ...state, phase: 'reveal' }, events: [{ type: 'reveal', round: state.round, word: state.word }] };
      }
      if (phase === 'reveal') {
        if (state.round >= state.rounds) return { state: { ...state, phase: 'finished' }, events: [{ type: 'gameEnded' }] };
        return { state: startRound(state, state.round + 1), events: [{ type: 'word', round: state.round + 1 }] };
      }
      return { state, events: [] };
    },
  },

  // Everyone draws the same word, so nothing is secret. A phone gets its own
  // drawing back (for a reconnect), the TV gets them all.
  view(state, playerId) {
    return { ...shared(state), myDrawing: encode(state.drawings[playerId]) };
  },

  hostView(state) {
    return {
      ...shared(state),
      drawings: Object.fromEntries(state.players.map(id => [id, encode(state.drawings[id])])),
    };
  },

  endIf(state) {
    if (state.phase !== 'finished') return null;
    const best = Math.max(...state.players.map(id => state.scores[id]));
    const top = state.players.filter(id => state.scores[id] === best);
    return { winner: top.length === 1 && best > 0 ? top[0] : null, scores: state.scores };
  },
};
