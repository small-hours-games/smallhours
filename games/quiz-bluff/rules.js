// Bluff Quiz. A round:
//   write   everyone fills the gap in an odd fact with a lie
//   pick    the lies and the truth together: which one is true?
//   reveal  who wrote what, who fell for it, and the points
// The truth and the authors stay on the server until the reveal.
import { FACTS } from './facts.js';
import { FACTS_SV } from './facts-sv.js';

export const ROUNDS = 5;
export const MAX_LIE = 40;
export const MIN_OPTIONS = 4;
export const POINTS = { truth: 2, fooled: 1 };
const MS = { ready: 7000, write: 60000, pick: 30000, reveal: 16000 };

function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function shuffled(items, rand) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** "The  Unicorns!" and "unicorn" are the same answer; so are "en enhörning" and "enhörning". */
export function plain(text) {
  return String(text ?? '')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^(a|an|the|its|his|her|their|en|ett) (?=.)/, '')
    .replace(/(?<=\p{L}{3})s$/u, '');
}

export function isTruth(fact, text) {
  return [fact.truth, ...fact.also].some(t => plain(t) === plain(text));
}

function cleanLie(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, MAX_LIE).trim();
}

const current = state => state.schedule[state.round - 1];

function startRound(state, round) {
  return { ...state, round, phase: 'write', lies: {}, options: [], picks: {}, gained: {} };
}

/** Same lie from two players is one option with two authors; our fakes fill up small groups. */
function openPicks(state) {
  const { fact, fakes, mix } = current(state);
  const options = [{ text: fact.truth, truth: true, authors: [] }];
  for (const [id, text] of Object.entries(state.lies)) {
    const twin = options.find(o => plain(o.text) === plain(text));
    if (twin) twin.authors.push(id);
    else options.push({ text, truth: false, authors: [id] });
  }
  for (const text of fakes) {
    if (options.length >= MIN_OPTIONS) break;
    if (!options.some(o => plain(o.text) === plain(text))) options.push({ text, truth: false, authors: [] });
  }
  return { ...state, phase: 'pick', options: shuffled(options, seeded(mix)) };
}

function reveal(state) {
  const gained = Object.fromEntries(state.players.map(id => [id, 0]));
  for (const [id, index] of Object.entries(state.picks)) {
    const option = state.options[index];
    if (option.truth) gained[id] += POINTS.truth;
    for (const author of option.authors) gained[author] += POINTS.fooled;
  }
  const scores = Object.fromEntries(state.players.map(id => [id, state.scores[id] + gained[id]]));
  return { ...state, phase: 'reveal', gained, scores };
}

const same = state => ({ state, events: [] });
const refuse = (state, playerId, message) => ({ state, events: [{ type: 'error', playerId, message }] });

/** What everyone may see, the TV included. */
function shared(state) {
  const { phase } = state;
  const out = { phase, round: state.round, rounds: state.rounds, players: state.players, scores: state.scores };
  if (phase === 'ready') return out;
  const { fact } = current(state);
  out.text = fact.text;
  out.done = Object.keys(phase === 'write' ? state.lies : state.picks);
  if (phase === 'pick') out.options = state.options.map(o => ({ text: o.text }));
  if (phase === 'reveal' || phase === 'finished') {
    out.options = state.options.map((o, i) => ({
      ...o, pickedBy: Object.keys(state.picks).filter(id => state.picks[id] === i),
    }));
    out.gained = state.gained;
  }
  return out;
}

export default {
  setup({ players, config = {} }) {
    const ids = players.map(p => (typeof p === 'string' ? p : (p.id ?? p.playerId)));
    const rounds = Number.isInteger(config.rounds) && config.rounds > 0 && config.rounds <= 10 ? config.rounds : ROUNDS;
    const rand = config.seed != null ? seeded(config.seed) : Math.random;
    return {
      phase: 'ready',
      round: 0,
      rounds,
      players: ids,
      scores: Object.fromEntries(ids.map(id => [id, 0])),
      schedule: shuffled(config.language === 'sv' ? FACTS_SV : FACTS, rand).slice(0, rounds).map(fact => ({
        fact, fakes: shuffled(fact.fakes, rand), mix: Math.floor(rand() * 2 ** 32),
      })),
      lies: {},     // playerId -> text
      options: [],  // { text, truth, authors }, in the order shown
      picks: {},    // playerId -> index in options
      gained: {},
      phaseDurations: { ...MS },
    };
  },

  actions: {
    lie(state, { playerId, text }) {
      if (state.phase !== 'write' || !state.players.includes(playerId)) return same(state);
      const lie = cleanLie(text);
      if (!plain(lie)) return refuse(state, playerId, 'Write something first');
      if (isTruth(current(state).fact, lie)) return refuse(state, playerId, "That's the true answer! Write a lie instead");
      const next = { ...state, lies: { ...state.lies, [playerId]: lie } };
      return { state: state.players.every(id => next.lies[id]) ? openPicks(next) : next, events: [] };
    },

    pick(state, { playerId, option }) {
      if (state.phase !== 'pick' || !state.players.includes(playerId)) return same(state);
      if (!Number.isInteger(option) || !state.options[option]) return same(state);
      if (state.options[option].authors.includes(playerId)) return refuse(state, playerId, "That's your own lie");
      const next = { ...state, picks: { ...state.picks, [playerId]: option } };
      return { state: state.players.every(id => next.picks[id] != null) ? reveal(next) : next, events: [] };
    },

    timerExpired(state, { phase }) {
      if (phase !== state.phase) return same(state);
      if (phase === 'ready') return { state: startRound(state, 1), events: [] };
      if (phase === 'write') return { state: openPicks(state), events: [] };
      if (phase === 'pick') return { state: reveal(state), events: [] };
      if (phase === 'reveal') {
        return { state: state.round >= state.rounds ? { ...state, phase: 'finished' } : startRound(state, state.round + 1), events: [] };
      }
      return same(state);
    },
  },

  view(state, playerId) {
    const mine = state.options.findIndex(o => o.authors.includes(playerId));
    return {
      ...shared(state),
      myLie: state.lies[playerId] ?? null,
      myOption: mine < 0 ? null : mine,
      myPick: state.picks[playerId] ?? null,
      myPart: state.players.includes(playerId) ? 'player' : 'watcher',
    };
  },

  hostView: shared,

  endIf(state) {
    if (state.phase !== 'finished') return null;
    const best = Math.max(...state.players.map(id => state.scores[id]));
    const top = state.players.filter(id => state.scores[id] === best);
    return { winner: top.length === 1 ? top[0] : null, scores: state.scores };
  },
};
