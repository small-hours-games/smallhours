// Bluff Quiz. A round:
//   write   everyone fills the gap in an odd fact with a lie
//   pick    the lies and the truth together: which one is true?
//   reveal  the lies are uncovered one by one, the truth last, then the points; meanwhile
//           everybody may vote for the funniest lie (no points, an award at the end)
// The truth and the authors stay on the server until the reveal.
import { FACTS } from './facts.js';
import { FACTS_SV } from './facts-sv.js';

export const ROUNDS = 5;
export const MAX_LIE = 40;
export const MIN_OPTIONS = 4;
export const POINTS = { truth: 2, fooled: 1 };
const MS = { ready: 7000, write: 60000, pick: 30000 };

// The reveal, in milliseconds. A lie somebody fell for gets time; one nobody believed goes fast.
const SHOW = {
  lead: 1200,        // the cards, before the first one is uncovered
  fooled: n => (n <= 5 ? 2800 : n <= 8 ? 2300 : 1800),
  missed: n => (n <= 5 ? 1300 : n <= 8 ? 1000 : 800),
  drum: 1200,        // before the truth
  cards: 6500,       // the truth, the points and the laughs on the cards
  board: 5000,       // the standings; not after the last round, the ending shows them
};

/** The order and the times of the reveal. The TV and the phones both follow it. */
export function showPlan(state) {
  const count = state.options.length;
  const pickers = i => Object.values(state.picks).filter(p => p === i).length;
  const order = state.options.map((o, i) => i).filter(i => !state.options[i].truth)
    .sort((a, b) => pickers(a) - pickers(b) || (state.options[a].authors.length ? 1 : 0) - (state.options[b].authors.length ? 1 : 0) || a - b);
  let t = SHOW.lead;
  const at = order.map(i => {
    const start = t;
    t += pickers(i) ? SHOW.fooled(count) : SHOW.missed(count);
    return start;
  });
  // First who fell for it, then who wrote it. When nobody did, both at once.
  const told = order.map((i, k) => at[k] + (pickers(i) ? Math.round(SHOW.fooled(count) * 0.4) : 0));
  const truthAt = t + SHOW.drum;
  const cardsEnd = truthAt + SHOW.cards;
  const boardAt = state.round < state.rounds ? cardsEnd : null;
  return { order, at, told, drumAt: t, truthAt, boardAt, total: boardAt == null ? cardsEnd : boardAt + SHOW.board };
}

/** Everyone's place, best first. The same score is the same place. */
function placesOf(scores) {
  const all = Object.values(scores);
  return Object.fromEntries(Object.entries(scores).map(([id, score]) => [id, 1 + all.filter(s => s > score).length]));
}

const add = (counts, id, n = 1) => ({ ...counts, [id]: (counts[id] || 0) + n });
const isOut = (state, id) => !!state.out[id];
const plays = (state, id) => state.players.includes(id) && !isOut(state, id);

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
  return { ...state, round, phase: 'write', lies: {}, options: [], picks: {}, gained: {}, laughs: {}, show: null };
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
  let { liar, nose } = state.stats;
  for (const [id, index] of Object.entries(state.picks)) {
    const option = state.options[index];
    if (option.truth) {
      gained[id] += POINTS.truth;
      nose = add(nose, id);
    }
    for (const author of option.authors) {
      gained[author] += POINTS.fooled;
      liar = add(liar, author);
    }
  }
  const scores = Object.fromEntries(state.players.map(id => [id, state.scores[id] + gained[id]]));
  const show = showPlan(state);
  return {
    ...state, phase: 'reveal', gained, scores, show,
    stats: { ...state.stats, liar, nose },
    previousPlaces: state.places, places: placesOf(scores),
    phaseDurations: { ...state.phaseDurations, reveal: show.total },
  };
}

const everyoneDone = (state, given) => state.players.every(id => isOut(state, id) || given[id] != null);

/** On to the next step when nobody is left to wait for. */
function moveOn(state) {
  if (state.phase === 'write' && everyoneDone(state, state.lies)) return openPicks(state);
  if (state.phase === 'pick' && everyoneDone(state, state.picks)) return reveal(state);
  return state;
}

/** How many find this lie the funniest. */
const laughsAt = (state, index) => Object.values(state.laughs).filter(i => i === index).length;

/** The votes may change until the reveal is over, so they are counted when it ends. */
function countLaughs(state) {
  let { funny } = state.stats;
  state.options.forEach((o, i) => {
    const n = laughsAt(state, i);
    if (n) for (const id of o.authors) funny = add(funny, id, n);
  });
  return { ...state, stats: { ...state.stats, funny } };
}

/** At most one player for each award, and nobody when nobody stands out. */
function awardsOf(state) {
  const ids = state.players.filter(id => !isOut(state, id));
  return ['liar', 'nose', 'funny'].flatMap(id => {
    const count = pid => state.stats[id][pid] || 0;
    const top = Math.max(0, ...ids.map(count));
    const who = ids.filter(pid => count(pid) === top);
    return top > 0 && who.length === 1 ? [{ id, playerId: who[0], value: top }] : [];
  });
}

const same = state => ({ state, events: [] });
const refuse = (state, playerId, message) => ({ state, events: [{ type: 'error', playerId, message }] });

/** What everyone may see, the TV included. */
function shared(state) {
  const { phase } = state;
  const out = { phase, round: state.round, rounds: state.rounds, players: state.players, scores: state.scores, places: state.places };
  if (Object.keys(state.out).length) out.out = Object.keys(state.out);
  if (phase === 'ready') return out;
  const { fact } = current(state);
  out.text = fact.text;
  out.done = Object.keys(phase === 'write' ? state.lies : state.picks);
  if (phase === 'pick') out.options = state.options.map(o => ({ text: o.text }));
  if (phase === 'reveal' || phase === 'finished') {
    out.options = state.options.map((o, i) => ({
      ...o, pickedBy: Object.keys(state.picks).filter(id => state.picks[id] === i),
      ...(o.authors.length ? { laughs: laughsAt(state, i) } : {}),
    }));
    out.gained = state.gained;
    out.previousPlaces = state.previousPlaces;
    out.show = state.show;
  }
  return out;
}

export default {
  setup({ players, config = {} }) {
    const ids = players.map(p => (typeof p === 'string' ? p : (p.id ?? p.playerId)));
    const rounds = Number.isInteger(config.rounds) && config.rounds > 0 && config.rounds <= 10 ? config.rounds : ROUNDS;
    const rand = config.seed != null ? seeded(config.seed) : Math.random;
    const scores = Object.fromEntries(ids.map(id => [id, 0]));
    return {
      phase: 'ready',
      round: 0,
      rounds,
      players: ids,
      scores,
      places: placesOf(scores),
      previousPlaces: placesOf(scores),
      out: {},      // playerId -> true: gave up, nobody waits for them
      stats: { liar: {}, nose: {}, funny: {} },   // for the awards
      schedule: shuffled(config.language === 'sv' ? FACTS_SV : FACTS, rand).slice(0, rounds).map(fact => ({
        fact, fakes: shuffled(fact.fakes, rand), mix: Math.floor(rand() * 2 ** 32),
      })),
      lies: {},     // playerId -> text
      options: [],  // { text, truth, authors }, in the order shown
      picks: {},    // playerId -> index in options
      gained: {},
      laughs: {},   // playerId -> index in options: the funniest lie
      show: null,   // the times of the reveal, see showPlan
      phaseDurations: { ...MS },
    };
  },

  actions: {
    lie(state, { playerId, text }) {
      if (state.phase !== 'write' || !plays(state, playerId)) return same(state);
      const lie = cleanLie(text);
      if (!plain(lie)) return refuse(state, playerId, 'Write something first');
      if (isTruth(current(state).fact, lie)) return refuse(state, playerId, 'That is the true answer. Write a lie instead');
      return { state: moveOn({ ...state, lies: { ...state.lies, [playerId]: lie } }), events: [] };
    },

    pick(state, { playerId, option }) {
      if (state.phase !== 'pick' || !plays(state, playerId)) return same(state);
      if (!Number.isInteger(option) || !state.options[option]) return same(state);
      if (state.options[option].authors.includes(playerId)) return refuse(state, playerId, "That's your own lie");
      return { state: moveOn({ ...state, picks: { ...state.picks, [playerId]: option } }), events: [] };
    },

    /** The funniest lie: one vote each, for another player's lie. It can be changed. */
    laugh(state, { playerId, option }) {
      if (state.phase !== 'reveal' || !plays(state, playerId) || !Number.isInteger(option)) return same(state);
      const lie = state.options[option];
      if (!lie?.authors.length || lie.authors.includes(playerId)) return same(state);
      return { state: { ...state, laughs: { ...state.laughs, [playerId]: option } }, events: [] };
    },

    /** Somebody gave up: nobody waits for them, and they cannot win. */
    forfeit(state, { playerId }) {
      if (!plays(state, playerId)) return same(state);
      return { state: moveOn({ ...state, out: { ...state.out, [playerId]: true } }), events: [] };
    },

    timerExpired(state, { phase }) {
      if (phase !== state.phase) return same(state);
      if (phase === 'ready') return { state: startRound(state, 1), events: [] };
      if (phase === 'write') return { state: openPicks(state), events: [] };
      if (phase === 'pick') return { state: reveal(state), events: [] };
      if (phase === 'reveal') {
        const counted = countLaughs(state);
        return { state: state.round >= state.rounds ? { ...counted, phase: 'finished' } : startRound(counted, state.round + 1), events: [] };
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
      myLaugh: state.laughs[playerId] ?? null,
      myPart: state.players.includes(playerId) ? 'player' : 'watcher',
    };
  },

  hostView: shared,

  endIf(state) {
    if (state.phase !== 'finished') return null;
    const ids = state.players.filter(id => !isOut(state, id));
    const best = Math.max(...ids.map(id => state.scores[id]));
    const top = ids.filter(id => state.scores[id] === best);
    return {
      winner: top.length === 1 ? top[0] : null,
      scores: state.scores,
      ...(Object.keys(state.out).length ? { out: Object.keys(state.out) } : {}),   // no place
      awards: awardsOf(state),
      totalRounds: state.rounds,
    };
  },
};
