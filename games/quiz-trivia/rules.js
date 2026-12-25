// Small Hours - Quiz / Trivia Game
import {
  defaultSdk,
  quizEngine,
  PHASE_DURATIONS,
} from '../_sdk/index.js';

let fetchQuestions = defaultSdk.content.fetchQuestions;
let warmQuizNarration = defaultSdk.content.warmQuizNarration;
let enrichQuestionsWithImages = defaultSdk.content.enrichQuestionsWithImages;

export function configureRules(content = {}) {
  if (content.fetchQuestions) fetchQuestions = content.fetchQuestions;
  if (content.warmQuizNarration) warmQuizNarration = content.warmQuizNarration;
  if (content.enrichQuestionsWithImages) enrichQuestionsWithImages = content.enrichQuestionsWithImages;
}

const EASY_POOL_SIZE = 50;

// Extra questions enriched per game so reviewed-out ones can be replaced without a second round trip.
const SPARE_QUESTIONS = 4;

const quiz = {
  ...quizEngine,

  async prepare(config, { usedQuestionIds }) {
    const amount = config.questionCount || 10;

    // Party game: easy questions first. The mixed bucket is the fallback when they run out.
    let result = await fetchQuestions(config.categoryId, EASY_POOL_SIZE, { difficulty: 'easy' });
    if (!result.ok) result = await fetchQuestions(config.categoryId, amount);
    if (!result.ok) {
      throw new Error(`Failed to fetch questions: ${result.error.message}`);
    }

    // usedQuestionIds is ordered by when each question was last shown, oldest first.
    let candidates = result.questions;
    if (candidates.filter(q => !usedQuestionIds.has(q.id)).length < amount) {
      const supplement = await fetchQuestions(config.categoryId, amount);
      if (supplement.ok) candidates = [...candidates, ...supplement.questions];
    }
    const pool = [...new Map(candidates.map(q => [q.id, q])).values()];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const recency = new Map([...usedQuestionIds].map((id, i) => [id, i]));
    const unused = pool.filter(q => !recency.has(q.id));
    const repeats = pool.filter(q => recency.has(q.id))
      .sort((a, b) => recency.get(a.id) - recency.get(b.id));
    // Every question gets its turn before any comes again: unseen ones first (easy, medium,
    // then hard), after them the one that was shown longest ago.
    const level = q => ({ easy: 0, medium: 1 }[q.difficulty] ?? 2);
    const ordered = [...unused.sort((a, b) => level(a) - level(b)), ...repeats];
    // A few spares: a question the AI review turned down is swapped for the next one.
    const shortlist = await enrichQuestionsWithImages(ordered.slice(0, amount + SPARE_QUESTIONS));
    const approved = shortlist.filter(q => q?.review?.ok !== false);
    // Never fewer questions because of the review: fall back to the turned-down ones last.
    const enriched = [...approved, ...shortlist.filter(q => q?.review?.ok === false)].slice(0, amount);
    if (enriched.length === 0) {
      throw new Error('No questions available for this category');
    }
    if (enriched.length > 0 && (process.env.ELEVENLABS_API_KEY || process.env.GEMINI_API_KEY)) {
      await Promise.race([
        warmQuizNarration(enriched.slice(0, 1), { maxRetries: 0 }),
        new Promise(resolve => setTimeout(resolve, 3500)),
      ]).catch(() => {});
    }
    warmQuizNarration(enriched).catch(() => {});
    return {
      config: { ...config, questions: enriched },
      trackIds: enriched.map(q => q.id),
    };
  },
};

export { PHASE_DURATIONS };
export default quiz;
