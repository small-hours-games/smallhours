// Small Hours - What the statistics keep about a game of Bluff Quiz. The agreement is docs/statistics.md.
// The lies are the players' own words: only whether an answer was the truth is kept, never what it said.
import { createHash } from 'node:crypto';
import { FACTS } from './facts.js';
import { FACTS_SV } from './facts-sv.js';

const facts = {
  rounds: { label: 'Rounds played', kind: 'number', of: 'game' },
  truthShare: { label: 'Found the truth', kind: 'number', unit: '%', of: 'game', help: 'Of the answers that were picked.' },
  fooledShare: { label: 'Fooled by another player', kind: 'number', unit: '%', of: 'game', help: 'Picked a lie that somebody in the room wrote. The rest fell for one of the game\'s own.' },
  lead: { label: 'First ahead of second', kind: 'number', unit: 'points', of: 'game', help: 'Only games played to the end by two or more.' },
  truths: { label: 'Times found the truth', kind: 'number', of: 'seat' },
  fooled: { label: 'Players fooled', kind: 'number', of: 'seat', help: 'How often others picked this player\'s lies.' },
  pickMs: { label: 'Typical time to pick', kind: 'number', unit: 'ms', of: 'seat', help: 'The middle one of the player\'s picks.' },
  laughs: { label: 'Votes for funniest lie', kind: 'number', of: 'seat', help: 'Only games played to the end.' },
};

// The facts that exist in English only. The others stand in the same order in both lists.
const ONLY_ENGLISH = ['flamboyance', 'parliament', 'prickle', 'tittle', 'aglet', 'petrichor'];
const IN_BOTH = FACTS.filter(f => !ONLY_ENGLISH.includes(f.truth));

/** The same fact in English, or itself when it has none, so that both languages count as one question. */
export function inEnglish(fact) {
  const i = IN_BOTH.length === FACTS_SV.length ? FACTS_SV.findIndex(f => f.text === fact.text) : -1;
  return i < 0 ? fact : IN_BOTH[i];
}

function median(list) {
  const a = [...list].sort((x, y) => x - y), half = a.length >> 1;
  return Math.round(a.length % 2 ? a[half] : (a[half - 1] + a[half]) / 2);
}

/** The round whose answers are on the screen. `missed`: who could have picked and did not. */
function asked(state, pickAt, times, closed) {
  return {
    round: state.round,
    answers: Object.entries(state.picks).map(([id, i]) => ({
      id, right: state.options[i].truth, byPlayer: state.options[i].authors.length > 0, ms: Math.max(0, Math.round(times[id] - pickAt)),
    })),
    missed: closed ? state.players.filter(id => !state.out[id] && state.picks[id] == null).length : 0,
  };
}

/** memo: { asked, pickAt, times }. A pick may be changed; the last one counts. */
function follow(memo = { asked: [], pickAt: 0, times: {} }, { before, after, at }) {
  if (after.phase === 'pick' && before.phase !== 'pick') return { ...memo, pickAt: at, times: {} };
  if (before.phase !== 'pick') return memo;
  let { times } = memo;
  for (const id of Object.keys(after.picks)) if (after.picks[id] !== before.picks[id]) times = { ...times, [id]: at };
  if (after.phase === 'reveal') return { ...memo, times, asked: [...memo.asked, asked(after, memo.pickAt, times, true)] };
  return times === memo.times ? memo : { ...memo, times };
}

function questionRecord({ fact }, { answers, missed }) {
  const en = inEnglish(fact);
  return {
    key: 'bluff_' + createHash('sha1').update(en.text).digest('hex').slice(0, 12),
    text: en.text, topic: null, difficulty: null, right: en.truth,
    answers: answers.map(({ right, ms }) => ({ choice: null, right, ms })),
    missed,
  };
}

function collect(state, memo) {
  const done = memo?.asked || [];
  // Stopped while people picked. While they still write, nobody has seen the answers yet.
  const all = memo && state.phase === 'pick' ? [...done, asked(state, memo.pickAt, memo.times, false)] : done;
  const finished = state.phase === 'finished';

  const game = { rounds: done.length };
  const given = done.flatMap(m => m.answers);
  const share = test => Math.round(100 * given.filter(test).length / given.length);
  if (given.length) Object.assign(game, { truthShare: share(a => a.right), fooledShare: share(a => !a.right && a.byPlayer) });
  const points = state.players.filter(id => !state.out[id]).map(id => state.scores[id]).sort((a, b) => b - a);
  if (finished && points.length > 1) game.lead = points[0] - points[1];

  const seats = {};
  for (const id of state.players) {
    const seat = seats[id] = {};
    const times = all.flatMap(m => m.answers.filter(a => a.id === id).map(a => a.ms));
    if (times.length) seat.pickMs = median(times);
    const { nose, liar, funny } = state.stats;
    if (done.length) Object.assign(seat, { truths: nose[id] || 0, fooled: liar[id] || 0 });
    if (finished) seat.laughs = funny[id] || 0;
  }
  return { facts: game, seats, level: null, questions: all.map(m => questionRecord(state.schedule[m.round - 1], m)) };
}

export default { facts, follow, collect };
