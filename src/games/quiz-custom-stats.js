// Small Hours - What the statistics keep about somebody's own quiz: numbers only. The words of its questions,
// answers and topics stay the author's, and its ids may be words too, so a question is known by a hash.
import { createHash } from 'node:crypto';

const facts = {
  questions: { label: 'Questions played', kind: 'number', of: 'game' },
  rightShare: { label: 'Share of right answers', kind: 'number', unit: '%', of: 'game', help: 'Of the answers that were given.' },
  right: { label: 'Right answers', kind: 'number', of: 'seat' },
};

const keyOf = q => `custom_${createHash('sha1').update(`${q.id}\0${q.question}`).digest('hex').slice(0, 12)}`;

function asked(state, closed) {
  const q = state.questions[state.currentQuestion];
  return {
    key: keyOf(q), text: null, topic: null, difficulty: null, right: null,
    answers: Object.values(state.answers).slice(0, 24).map(a => ({
      choice: null, right: a.answerId === q.correct_answer, ms: Math.max(0, Math.round(a.timestamp - state.questionStartTime)),
    })),
    missed: closed ? Math.min(24, Object.keys(state.scores).filter(id => !state.answers[id] && !state.out?.[id]).length) : 0,
  };
}

/** The answers stay in the state until the next question, so the reveal has them all. */
const follow = (memo = [], { before, after }) => (after.phase === 'reveal' && before.phase !== 'reveal' ? [...memo, asked(after, true)] : memo);

function collect(state, memo = []) {
  const stoppedInOne = state.phase === 'question' || state.phase === 'locked';
  const given = memo.flatMap(q => q.answers);
  return {
    facts: { questions: memo.length, ...(given.length ? { rightShare: Math.round(100 * given.filter(a => a.right).length / given.length) } : {}) },
    seats: memo.length ? Object.fromEntries(Object.entries(state.stats || {}).map(([id, s]) => [id, { right: s.right }])) : {},
    level: null,
    questions: stoppedInOne ? [...memo, asked(state, false)] : memo,
  };
}

export default { facts, follow, collect };
