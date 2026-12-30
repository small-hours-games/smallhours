// Small Hours - What the statistics keep about a quiz game. The agreement is docs/statistics.md.
// Quiz and Music Quiz have the same file, because a released game is one folder: change both.
import { createHash } from 'node:crypto';

const facts = {
  questions: { label: 'Questions played', kind: 'number', of: 'game' },
  rightShare: { label: 'Share of right answers', kind: 'number', unit: '%', of: 'game', help: 'Of the answers that were given.' },
  lead: { label: 'First ahead of second', kind: 'number', unit: 'points', of: 'game', help: 'Only games played to the end by two or more.' },
  right: { label: 'Right answers', kind: 'number', of: 'seat' },
  answerMs: { label: 'Typical answer time', kind: 'number', unit: 'ms', of: 'seat', help: 'The middle one of the player\'s answers.' },
  bestStreak: { label: 'Most right in a row', kind: 'number', of: 'seat' },
  usedDouble: { label: 'Used double points', kind: 'yesno', of: 'seat' },
  usedFifty: { label: 'Used 50:50', kind: 'yesno', of: 'seat' },
  usedFreeze: { label: 'Used Freeze', kind: 'yesno', of: 'seat', help: 'Games for money have no Freeze.' },
};

const MAX_SEATS = 24;   // LIMITS in src/stats/record.js
const text = (value, max = 400) => (typeof value === 'string' && value.trim() ? value.slice(0, max) : null);

export function median(list) {
  if (!list.length) return null;
  const a = [...list].sort((x, y) => x - y), half = a.length >> 1;
  return Math.round(a.length % 2 ? a[half] : (a[half - 1] + a[half]) / 2);
}

/** The question on the screen, with the answers so far. `missed`: who could have answered and did not. */
function asked(state, closed) {
  return {
    index: state.currentQuestion, closed,
    answers: Object.entries(state.answers).map(([id, a]) => ({
      id, answerId: a.answerId, ms: Math.max(0, Math.round(a.timestamp - state.questionStartTime)),
    })),
    missed: closed ? Object.keys(state.scores).filter(id => !state.answers[id] && !state.out?.[id]).length : 0,
  };
}

/** The answers stay in the state until the next question, so the reveal has them all. */
function follow(memo = [], { before, after }) {
  return after.phase === 'reveal' && before.phase !== 'reveal' ? [...memo, asked(after, true)] : memo;
}

/**
 * What a question is called: { key, text, topic, difficulty, right, choices }, in English whatever the room speaks.
 * `choices` are in the order [correct, ...incorrect] of the question that was played.
 */
export function describeQuestion(q) {
  const id = String(q.id);
  if (/^dz_\d+$/.test(id) && q.media) {
    const kind = q.correct_answer === q.media.artist ? 'artist' : 'title';
    return {
      key: `${id}_${kind}`,
      text: text(kind === 'artist' ? `Who is the artist? (${q.media.title})` : `What's the song called? (${q.media.artist})`),
      topic: text(q.category, 80), difficulty: text(q.difficulty, 80),
      right: text(q.correct_answer), choices: [q.correct_answer, ...q.incorrect_answers].map(a => text(a)),
    };
  }
  // Somebody's own quiz: its words stay theirs, and its ids may be words too.
  if (!/^otdb_[0-9a-f]{12}$/.test(id)) {
    const hash = createHash('sha1').update(`${id}\0${q.question}`).digest('hex').slice(0, 12);
    return { key: `custom_${hash}`, text: null, topic: null, difficulty: null, right: null, choices: [] };
  }
  const en = q.original || ((q.language || 'en') === 'en' ? q : null);   // rules.js keeps the English of a translation
  return {
    key: id, text: text(en?.question), topic: text(q.category, 80), difficulty: text(q.difficulty, 80),
    right: text(en?.correct_answer), choices: en ? [en.correct_answer, ...en.incorrect_answers].map(a => text(a)) : [],
  };
}

function questionRecord(q, { answers, missed }) {
  const { choices, ...about } = describeQuestion(q);
  const played = [q.correct_answer, ...q.incorrect_answers];
  return {
    ...about,
    answers: answers.slice(0, MAX_SEATS).map(a => ({
      choice: choices[played.indexOf(a.answerId)] ?? null, right: a.answerId === q.correct_answer, ms: a.ms,
    })),
    missed: Math.min(missed, MAX_SEATS),
  };
}

function collect(state, memo = []) {
  const open = state.phase === 'question' || state.phase === 'locked';   // stopped in the middle of one
  const all = open ? [...memo, asked(state, false)] : memo;
  const isRight = ({ index }, a) => a.answerId === state.questions[index].correct_answer;

  const game = { questions: memo.length };
  const given = memo.flatMap(m => m.answers.map(a => isRight(m, a)));
  if (given.length) game.rightShare = Math.round(100 * given.filter(Boolean).length / given.length);
  const points = Object.keys(state.scores).filter(id => !state.out?.[id]).map(id => state.scores[id]).sort((a, b) => b - a);
  if (state.phase === 'finished' && points.length > 1) game.lead = points[0] - points[1];

  const seats = {};
  for (const id of Object.keys(state.scores)) {
    const seat = seats[id] = {};
    const times = all.flatMap(m => m.answers.filter(a => a.id === id).map(a => a.ms));
    if (times.length) seat.answerMs = median(times);
    const mine = state.stats?.[id];
    if (memo.length && mine) Object.assign(seat, { right: mine.right, bestStreak: mine.bestStreak });
    const left = state.powerups[id];   // who joined during the game has none
    if (left) {
      Object.assign(seat, { usedDouble: !left.double, usedFifty: !left.fifty });
      if (!state.classic) seat.usedFreeze = !left.freeze;
    }
  }
  return { facts: game, seats, level: null, questions: all.map(m => questionRecord(state.questions[m.index], m)) };
}

export default { facts, follow, collect };
