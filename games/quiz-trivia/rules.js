// Small Hours - Quiz / Trivia Game
import {
  defaultSdk,
  quizEngine,
  PHASE_DURATIONS,
  shuffle,
  shareQuestions,
  takeTurns,
  chosenCategories,
} from '../_sdk/index.js';

let quizCategories = defaultSdk.content.quizCategories;
let fetchQuestions = defaultSdk.content.fetchQuestions;
let warmQuizNarration = defaultSdk.content.warmQuizNarration;
let enrichQuestionsWithImages = defaultSdk.content.enrichQuestionsWithImages;
let translateQuestions = defaultSdk.content.translateQuestions;
let questionsFor = defaultSdk.content.questionsFor;

export function configureRules(content = {}) {
  if (content.quizCategories) quizCategories = content.quizCategories;
  if (content.fetchQuestions) fetchQuestions = content.fetchQuestions;
  if (content.warmQuizNarration) warmQuizNarration = content.warmQuizNarration;
  if (content.enrichQuestionsWithImages) enrichQuestionsWithImages = content.enrichQuestionsWithImages;
  if (content.translateQuestions) translateQuestions = content.translateQuestions;
  if (content.questionsFor) questionsFor = content.questionsFor;
}

const EASY_POOL_SIZE = 50;

// Extra questions enriched per game so reviewed-out ones can be replaced without a second round trip.
const SPARE_QUESTIONS = 4;

/** The lobby offers 5, 10 and 15, and an API start may ask for up to 50. Anything else a phone sends becomes the usual 10. */
const questionsWanted = n => (Number.isInteger(n) && n >= 1 && n <= 50 ? n : 10);

/**
 * Everything one topic has for a game of `amount` questions, best first: unseen ones (easy, medium,
 * then hard), after them the one that was shown longest ago.
 * @param {Set<string>} usedQuestionIds - ordered by when each question was last shown, oldest first
 */
async function topicQuestions(topic, amount, { usedQuestionIds, language }) {
  // Party game: easy questions first. The mixed bucket is the fallback when they run out.
  let result = await fetchQuestions(topic, EASY_POOL_SIZE, { difficulty: 'easy' });
  if (!result.ok) result = await fetchQuestions(topic, amount);
  if (!result.ok) return { questions: [], error: result.error.message };

  let candidates = result.questions;
  if (candidates.filter(q => !usedQuestionIds.has(q.id)).length < amount) {
    const supplement = await fetchQuestions(topic, amount);
    if (supplement.ok) candidates = [...candidates, ...supplement.questions];
  }
  const pool = shuffle([...new Map(candidates.map(q => [q.id, q])).values()]);
  const recency = new Map([...usedQuestionIds].map((id, i) => [id, i]));
  const unused = pool.filter(q => !recency.has(q.id));
  const repeats = pool.filter(q => recency.has(q.id))
    .sort((a, b) => recency.get(a.id) - recency.get(b.id));
  const level = q => ({ easy: 0, medium: 1 }[q.difficulty] ?? 2);
  return { questions: await questionsFor([...unused.sort((a, b) => level(a) - level(b)), ...repeats], language, amount) };
}

/** The questions in the room's language. A translated one keeps its English words for the statistics (stats.js). */
async function inLanguage(questions, language) {
  if (language === 'en') return questions;
  const english = new Map(questions.map(q => [q?.id, q]));
  return (await translateQuestions(questions, language)).map(q => {
    const from = english.get(q?.id);
    if (!from || !q.language || q.language === 'en') return q;
    const { question, correct_answer, incorrect_answers } = from;
    return { ...q, original: { question, correct_answer, incorrect_answers } };
  });
}

/** A topic with too few questions hands its missing ones to the others, one each in turn. */
function coverShortage(topics, amount) {
  for (const t of topics) t.count = Math.min(t.count, t.questions.length);
  let missing = amount - topics.reduce((sum, t) => sum + t.count, 0);
  while (missing > 0) {
    const roomy = topics.filter(t => t.count < t.questions.length).slice(0, missing);
    if (!roomy.length) return;
    for (const t of roomy) t.count += 1;
    missing -= roomy.length;
  }
}

const quiz = {
  ...quizEngine,

  /** For the topic vote. */
  categories: () => quizCategories(),
  categoryShares: (ids, config = {}) => shareQuestions(ids, questionsWanted(config.questionCount)),

  async prepare(config, { usedQuestionIds }) {
    const amount = questionsWanted(config.questionCount);
    const { language = 'en' } = config;
    const chosen = chosenCategories(config);

    // Every topic somebody chose gets its part. Without a choice: any topic.
    const taken = new Set();
    const topics = await Promise.all(shareQuestions(chosen.length ? chosen : [undefined], amount)
      .map(async share => ({ ...share, ...await topicQuestions(share.id, amount, { usedQuestionIds, language }) })));
    for (const t of topics) t.questions = t.questions.filter(q => !taken.has(q.id) && taken.add(q.id));
    if (topics.every(t => t.error)) throw new Error(`Failed to fetch questions: ${topics[0].error}`);
    coverShortage(topics, amount);

    // A few spares: a question the AI review turned down is swapped for the next one of its topic.
    // Another language needs more: some questions only work in English.
    const spares = Math.max(2, Math.ceil((language === 'en' ? SPARE_QUESTIONS : 2 * SPARE_QUESTIONS) / topics.length));
    const topicOf = new Map(topics.flatMap(t => t.questions.map(q => [q.id, t])));
    const reviewed = await enrichQuestionsWithImages(topics.flatMap(t => (t.count ? t.questions.slice(0, t.count + spares) : [])));
    // The review and the pictures need the English words, so translating comes after them.
    const shortlist = await inLanguage(reviewed, language);
    // Never fewer questions because of the review or the translation: what fell short comes last.
    const shortfall = q => (q?.review?.ok === false ? 2 : 0) + ((q?.language || 'en') === language ? 0 : 1);
    const sorted = [...shortlist].sort((a, b) => shortfall(a) - shortfall(b));
    const queues = new Map(topics.map(t => [t, sorted.filter(q => topicOf.get(q.id) === t)]));
    const enriched = takeTurns(topics.map(t => ({ id: t, count: t.count }))).map(t => queues.get(t).shift()).filter(Boolean);
    if (enriched.length === 0) {
      throw new Error('No questions available for this category');
    }
    if (process.env.ELEVENLABS_API_KEY || process.env.GEMINI_API_KEY) {
      await Promise.race([
        warmQuizNarration(enriched.slice(0, 1), { maxRetries: 0, language }),
        new Promise(resolve => setTimeout(resolve, 3500)),
      ]).catch(() => {});
    }
    warmQuizNarration(enriched, { language }).catch(() => {});
    return {
      config: { ...config, questions: enriched, questionCount: enriched.length },
      trackIds: enriched.map(q => q.id),
    };
  },
};

export { PHASE_DURATIONS };
export default quiz;
