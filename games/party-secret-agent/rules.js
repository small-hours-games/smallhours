// Secret Agent. One player per round is the agent and doesn't get the word. A round:
//   peek    everyone looks at their phone
//   clue    one player at a time says a clue out loud and taps Done
//   talk    free discussion
//   vote    everyone points out a suspect on their phone
//   guess   only if the agent was caught: the agent may guess the word
//   reveal  who, what and the points
// Every phase is timed, so nobody can hold up the room. The word and the agent leave the
// server only through myWord/myRole until the vote is over: never put them in an event
// or a shared field, because the TV gets those.
import { TOPICS } from './words.js';
import { TOPICS_SV } from './words-sv.js';

export const ROUNDS = 3;
export const CHOICES = 6;
export const POINTS = { caught: 1, spotted: 1, escaped: 3, guessed: 2 };
const MS = { peek: 12000, clue: 25000, talk: 40000, vote: 30000, guess: 20000, reveal: 12000 };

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

/** All rounds are drawn at the start: no topic twice, and clue order differs each round. */
function drawRounds(ids, count, rand, words) {
  const topics = shuffled(Object.keys(words), rand).slice(0, count);
  return topics.map(topic => {
    const choices = shuffled(words[topic], rand).slice(0, CHOICES);
    return {
      topic,
      choices,
      word: choices[Math.floor(rand() * CHOICES)],
      agent: ids[Math.floor(rand() * ids.length)],
      order: shuffled(ids, rand),
    };
  });
}

// Each speaker's turn is a phase of its own ("clue:0", "clue:1"), because the server
// only restarts its clock when the phase changes.
const clue = turn => `clue:${turn}`;
const phaseName = state => state.phase.split(':')[0];
const current = state => state.schedule[state.round - 1];

function startRound(state, round) {
  return { ...state, round, phase: 'peek', turn: 0, votes: {}, caught: false, guess: null, gained: {} };
}

function nextTurn(state) {
  const turn = state.turn + 1;
  return turn < state.players.length ? { ...state, turn, phase: clue(turn) } : { ...state, turn, phase: 'talk' };
}

/** The agent is caught only when they alone got the most votes. */
export function isCaught(votes, agent) {
  const tally = {};
  for (const id of Object.values(votes)) tally[id] = (tally[id] || 0) + 1;
  const mine = tally[agent] || 0;
  return mine > 0 && Object.entries(tally).every(([id, n]) => id === agent || n < mine);
}

function closeVote(state) {
  const caught = isCaught(state.votes, current(state).agent);
  return caught ? { ...state, caught, phase: 'guess' } : score({ ...state, caught });
}

function score(state) {
  const { agent, word } = current(state);
  const gained = Object.fromEntries(state.players.map(id => [id, 0]));
  for (const id of state.players) {
    if (id === agent) continue;
    if (state.caught) gained[id] += POINTS.caught;
    if (state.votes[id] === agent) gained[id] += POINTS.spotted;
  }
  if (!state.caught) gained[agent] += POINTS.escaped;
  else if (state.guess === word) gained[agent] += POINTS.guessed;
  const scores = Object.fromEntries(state.players.map(id => [id, state.scores[id] + gained[id]]));
  return { ...state, phase: 'reveal', gained, scores };
}

const same = state => ({ state, events: [] });
const refuse = (state, playerId, message) => ({ state, events: [{ type: 'error', playerId, message }] });

/** What everyone may see, the TV included. */
function shared(state) {
  const phase = phaseName(state);
  const r = current(state);
  const out = {
    phase,
    round: state.round,
    rounds: state.rounds,
    players: state.players,
    scores: state.scores,
    topic: r.topic,
    order: r.order,
    turn: state.turn,
    speaker: phase === 'clue' ? r.order[state.turn] : null,
    voted: Object.keys(state.votes),
  };
  if (phase === 'guess') Object.assign(out, { agent: r.agent, choices: r.choices });
  if (phase === 'reveal' || phase === 'finished') {
    Object.assign(out, { agent: r.agent, word: r.word, votes: state.votes, caught: state.caught, guess: state.guess, gained: state.gained });
  }
  return out;
}

export default {
  setup({ players, config = {} }) {
    const ids = players.map(p => (typeof p === 'string' ? p : (p.id ?? p.playerId)));
    const words = config.language === 'sv' ? TOPICS_SV : TOPICS;
    const max = Object.keys(words).length;
    const rounds = Number.isInteger(config.rounds) && config.rounds > 0 && config.rounds <= max ? config.rounds : ROUNDS;
    const rand = config.seed != null ? seeded(config.seed) : Math.random;
    const phaseDurations = { ...MS };
    ids.forEach((_, i) => { phaseDurations[clue(i)] = MS.clue; });
    return startRound({
      players: ids,
      rounds,
      scores: Object.fromEntries(ids.map(id => [id, 0])),
      schedule: drawRounds(ids, rounds, rand, words),
      phaseDurations,
    }, 1);
  },

  actions: {
    done(state, { playerId }) {
      if (phaseName(state) !== 'clue' || current(state).order[state.turn] !== playerId) return same(state);
      return { state: nextTurn(state), events: [] };
    },

    vote(state, { playerId, target }) {
      if (state.phase !== 'vote' || !state.players.includes(playerId)) return same(state);
      if (!state.players.includes(target)) return refuse(state, playerId, 'Pick one of the players');
      if (target === playerId) return refuse(state, playerId, "You can't vote for yourself");
      const voted = { ...state, votes: { ...state.votes, [playerId]: target } };
      const all = state.players.every(id => voted.votes[id]);
      return { state: all ? closeVote(voted) : voted, events: [] };
    },

    guess(state, { playerId, word }) {
      const { agent, choices } = current(state);
      if (state.phase !== 'guess' || playerId !== agent || !choices.includes(word)) return same(state);
      return { state: score({ ...state, guess: word }), events: [] };
    },

    timerExpired(state, { phase }) {
      if (phase !== state.phase) return same(state);
      const next = {
        peek: () => ({ ...state, phase: clue(0) }),
        clue: () => nextTurn(state),
        talk: () => ({ ...state, phase: 'vote' }),
        vote: () => closeVote(state),
        guess: () => score(state),
        reveal: () => (state.round >= state.rounds ? { ...state, phase: 'finished' } : startRound(state, state.round + 1)),
      }[phaseName(state)];
      return { state: next ? next() : state, events: [] };
    },
  },

  view(state, playerId) {
    const { agent, word } = current(state);
    const out = shared(state);
    if (!state.players.includes(playerId)) return { ...out, myRole: 'watcher', myWord: null, myVote: null };
    const isAgent = playerId === agent;
    return { ...out, myRole: isAgent ? 'agent' : 'insider', myWord: isAgent ? null : word, myVote: state.votes[playerId] || null };
  },

  hostView: shared,

  endIf(state) {
    if (state.phase !== 'finished') return null;
    const best = Math.max(...state.players.map(id => state.scores[id]));
    const top = state.players.filter(id => state.scores[id] === best);
    return { winner: top.length === 1 ? top[0] : null, scores: state.scores };
  },
};
