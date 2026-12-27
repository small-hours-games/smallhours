// Quiz questions in another language. Open Trivia DB is English only, so Gemini translates each
// question once and the result stays on disk (data/question-translations-<language>.json).
// The ids stay the same, so the queue of shown questions is shared between the languages.
// Without a key, or when Google does not answer, a question simply stays in English.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allCachedQuestions } from './cached-fetcher.js';
import { decodeHtml } from './html-entities.js';

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const TIMEOUT_MS = 8000;
const BATCH = 10;           // small batches answer sooner, and run side by side
const LANGUAGE_NAMES = { sv: 'Swedish' };

const defaultPath = language => fileURLToPath(new URL(`../../data/question-translations-${language}.json`, import.meta.url));
const caches = new Map();   // path -> Map(id -> { q, c, i } | null). null: only works in English.
const saving = new Map();   // path -> the last write, so two never overlap

async function loadCache(path) {
  if (caches.has(path)) return caches.get(path);
  let map;
  try {
    map = new Map(Object.entries(JSON.parse(await readFile(path, 'utf8'))));
  } catch {
    map = new Map();
  }
  if (!caches.has(path)) caches.set(path, map);
  return caches.get(path);
}

function saveCache(path, map) {
  const write = async () => {
    try {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(`${path}.tmp`, JSON.stringify(Object.fromEntries(map)), 'utf8');
      await rename(`${path}.tmp`, path);
    } catch { /* the translations still serve from memory */ }
  };
  const next = (saving.get(path) || Promise.resolve()).then(write);
  saving.set(path, next);
  return next;
}

const digits = text => String(text).replace(/\D/g, '');
const clean = (text, max) => {
  const out = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  return out && out.length <= max ? out : null;
};

/**
 * What Gemini said about one question, checked: { q, c, i }, or null when it can't be asked in
 * the language. A number that changed (a converted unit, a slip) or two answers that became the
 * same word would make the question wrong, so those count as "can't".
 */
export function checkTranslation(question, reply) {
  if (!reply || reply.skip) return null;
  const q = clean(reply.question, 400);
  const c = clean(reply.correct, 160);
  const wrong = question.incorrect_answers || [];
  if (!q || !c || !Array.isArray(reply.wrong) || reply.wrong.length !== wrong.length) return null;
  const i = reply.wrong.map(a => clean(a, 160));
  if (i.some(a => !a)) return null;
  const from = [question.correct_answer, ...wrong];
  const to = [c, ...i];
  if (new Set(to.map(a => a.toLocaleLowerCase('sv'))).size !== to.length) return null;
  if (from.some((a, n) => digits(a) !== digits(to[n]))) return null;
  return { q, c, i };
}

function buildPrompt(questions, language) {
  const name = LANGUAGE_NAMES[language];
  return [
    `Translate these multiple-choice trivia questions from English to ${name} for a party quiz that is read aloud on a TV.`,
    `Write natural, everyday ${name}, the way a ${name} quiz host would ask it. Do not translate word for word.`,
    `Use the ${name} names people know: countries, cities, animals, and films that have a well-known ${name} title. Keep names of people, bands, songs, games and brands as they are.`,
    'Keep every number, year and unit exactly as it is; never convert units. Never change which answer is right, and never give a hint about it.',
    'All answers to a question must stay different from each other and have the same form.',
    'Return a JSON array with one object per question: {"n": number, "question": string, "correct": string, "wrong": [strings, same order]}.',
    `When a question only works in English (it asks about English spelling, wordplay, slang, rhymes or what an English word or acronym means) or can't be asked fairly in ${name}, return {"n": number, "skip": true}.`,
    `Questions:\n${JSON.stringify(questions.map((q, n) => ({
      n, category: q.category, question: decodeHtml(q.question), correct: decodeHtml(q.correct_answer), wrong: (q.incorrect_answers || []).map(decodeHtml),
    })))}`,
  ].join('\n');
}

/** Map(id -> translation or null) for what Gemini answered; an empty map when it did not. */
async function askGemini(questions, language) {
  const out = new Map();
  try {
    const res = await fetch(`${GEMINI_ENDPOINT}?key=${process.env.GEMINI_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: buildPrompt(questions, language) }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return out;
    const data = await res.json();
    const replies = JSON.parse(data.candidates?.[0]?.content?.parts?.find(p => p.text)?.text || '[]');
    if (!Array.isArray(replies)) return out;
    for (const reply of replies) {
      const question = questions[reply?.n];
      if (question) out.set(question.id, checkTranslation(question, reply));
    }
  } catch { /* no answer: the questions stay in English this time */ }
  return out;
}

const canTranslate = language => Boolean(LANGUAGE_NAMES[language] && process.env.GEMINI_API_KEY);

/**
 * The same questions, those that could be translated in `language` and marked `language`.
 * The others come back untouched. Never throws.
 */
export async function translateQuestions(questions, language, { cachePath } = {}) {
  if (!Array.isArray(questions) || !LANGUAGE_NAMES[language]) return questions;
  if (process.env.VITEST && !cachePath) return questions;
  const path = cachePath || defaultPath(language);
  const cache = await loadCache(path);
  const todo = canTranslate(language) ? questions.filter(q => q?.id && !q.media && !cache.has(q.id)) : [];
  if (todo.length) {
    const batches = [];
    for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
    const answers = await Promise.all(batches.map(b => askGemini(b, language)));
    const before = cache.size;
    for (const answer of answers) for (const [id, translation] of answer) cache.set(id, translation);
    if (cache.size !== before) await saveCache(path, cache);
  }
  return questions.map(q => {
    const t = q?.id && !q.media && cache.get(q.id);
    return t ? { ...q, language, question: t.q, correct_answer: t.c, incorrect_answers: t.i } : q;
  });
}

/** Leaves out the questions already known to work in English only, unless too few would be left. */
export async function questionsFor(questions, language, atLeast = 1, { cachePath } = {}) {
  if (!Array.isArray(questions) || !LANGUAGE_NAMES[language]) return questions;
  if (process.env.VITEST && !cachePath) return questions;
  const cache = await loadCache(cachePath || defaultPath(language));
  const left = questions.filter(q => cache.get(q.id) !== null);
  return left.length >= atLeast ? left : questions;
}

const warming = new Set();

/**
 * Translate every stored question in the background, a batch every few seconds, the first time a
 * room picks the language. Stops at the first failure; the next room that picks it goes on.
 */
export async function warmTranslations(language, { spacingMs = 4000 } = {}) {
  if (process.env.VITEST || !canTranslate(language) || warming.has(language)) return;
  warming.add(language);
  try {
    const cache = await loadCache(defaultPath(language));
    const todo = (await allCachedQuestions()).filter(q => q.id && !cache.has(q.id));
    for (let i = 0; i < todo.length; i += BATCH * 2) {
      const batch = todo.slice(i, i + BATCH * 2);
      await translateQuestions(batch, language);
      if (!batch.some(q => cache.has(q.id))) return;
      await new Promise(r => setTimeout(r, spacingMs).unref?.());
    }
    if (todo.length) console.log(`[quiz] translated ${todo.length} questions to ${LANGUAGE_NAMES[language]}`);
  } finally {
    warming.delete(language);
  }
}
