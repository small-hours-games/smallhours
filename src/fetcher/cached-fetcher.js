// Disk-based cache-through wrapper for the OpenTrivia DB fetcher.
// Exports the same fetchQuestions(categoryId, amount) signature as opentrivia.js.
// Questions are cached to data/questions/{categoryId}.json after fetching,
// and served from disk on subsequent calls. Question IDs are content-hashed
// for stable cross-session deduplication.

import { readFile, readdir, writeFile, mkdir, rm, unlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { fetchQuestions as fetchFromApi, fetchCategories as fetchCategoriesFromApi } from './opentrivia.js';
import { decodeHtml } from './html-entities.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = resolve(__dirname, '../../data/questions');
const CATEGORY_CACHE_PATH = resolve(__dirname, '../../data/categories.json');

// Categories offered in the quiz category vote, in display order: General Knowledge,
// Geography, History, Science & Nature, Sports, Film.
export const MAIN_CATEGORY_IDS = [9, 22, 23, 17, 21, 11];

function bucketKey(categoryId, difficulty) {
  return (categoryId ?? 'any') + (difficulty ? '_' + difficulty : '');
}

// OpenTrivia allows about one request per 5 seconds per IP
const API_SPACING_MS = 5500;

/**
 * Compute a stable, content-based question ID.
 * Uses sha1 of (question text + null byte + correct_answer).
 * This ensures the same question always gets the same ID regardless of when it was fetched.
 *
 * @param {object} question - Question object with .question and .correct_answer fields
 * @returns {string} Stable ID like "otdb_abc123def456"
 */
export function stableId(question) {
  const key = question.question + '\0' + question.correct_answer;
  return 'otdb_' + createHash('sha1').update(key).digest('hex').slice(0, 12);
}

function sanitizeQuestion(q) {
  if (!q || typeof q !== 'object') return q;
  return {
    ...q,
    question: decodeHtml(q.question),
    correct_answer: decodeHtml(q.correct_answer),
    incorrect_answers: Array.isArray(q.incorrect_answers) ? q.incorrect_answers.map(decodeHtml) : q.incorrect_answers,
    category: decodeHtml(q.category),
  };
}

const MAX_ANSWER_CHARS = 30;
// "currently known as" names something; "currently has the longest…" changes over time.
const TIME_SENSITIVE_RE = /\b(currently(?! (?:known|called|named))|as of|this year|latest|nowadays|at the moment|right now)\b/i;

function textKey(str) {
  return String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Whether a (sanitized) question plays well on a TV: short answers that fit the answer tiles,
 * not answered by its own text, and not tied to "now". Pure, for tests.
 */
export function isPlayableQuestion(q) {
  if (!q || typeof q.question !== 'string' || typeof q.correct_answer !== 'string') return false;
  const answers = [q.correct_answer, ...(Array.isArray(q.incorrect_answers) ? q.incorrect_answers : [])];
  if (answers.some(a => String(a).length > MAX_ANSWER_CHARS)) return false;
  if (TIME_SENSITIVE_RE.test(q.question)) return false;
  // The answer must not be in the question: a number anywhere ("M1911" → 1911), a word as a whole word.
  const answer = textKey(q.correct_answer);
  const text = textKey(q.question);
  if (/^\d{3,}$/.test(answer)) {
    if (text.includes(answer)) return false;
  } else if (/^\d+$/.test(answer)) {
    if (` ${text} `.includes(` ${answer} `)) return false;
  } else if (answer.length >= 4 && ` ${text} `.includes(` ${answer} `)) {
    return false;
  }
  return true;
}

/** Playable questions only, and one of each when two read the same after normalising. */
export function playableQuestions(questions) {
  const seen = new Set();
  return questions.filter(q => {
    if (!isPlayableQuestion(q)) return false;
    const key = textKey(q.question);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Normalize question IDs to stable content-hashes.
 *
 * @param {Array} questions - Array of question objects
 * @returns {Array} Questions with stable IDs replacing timestamp-based IDs
 */
function normalizeIds(questions) {
  return questions.map(q => ({ ...q, id: stableId(q) }));
}

/**
 * Fetch quiz questions, using disk cache when available.
 *
 * Cache hit: reads from data/questions/{categoryId}.json, returns without API call.
 * Cache miss: calls the raw API fetcher, normalizes IDs, writes to disk, returns result.
 * Error degradation: disk read errors (non-ENOENT) log a warning and fall through to API.
 *                    disk write errors log a warning but still return questions.
 *
 * @param {number|null} [categoryId] - OpenTrivia DB category ID. null/undefined uses "any".
 * @param {number} [amount=10] - Number of questions to fetch (used only on cache miss)
 * @returns {Promise<{ok: true, questions: Array} | {ok: false, error: {code, message}}>}
 */
export async function fetchQuestions(categoryId, amount = 10, { difficulty } = {}) {
  const cacheKey = bucketKey(categoryId, difficulty);
  const cachePath = join(CACHE_DIR, `${cacheKey}.json`);

  // Try to serve from cache
  try {
    const raw = await readFile(cachePath, 'utf8');
    const cached = JSON.parse(raw);
    // The bucket on disk keeps everything (question-harvest.js fills it up); weak questions are filtered as they are served.
    return { ok: true, questions: Array.isArray(cached) ? playableQuestions(cached.map(sanitizeQuestion)) : cached };
  } catch (err) {
    if (err.code !== 'ENOENT') {
      // Unexpected read error — log and fall through to API
      console.warn('[cache] read error:', err.message);
    }
    // ENOENT = normal cache miss, fall through silently
  }

  // Cache miss: fetch from API
  const result = await fetchFromApi(categoryId, amount, { difficulty });
  if (!result.ok) {
    // API error — don't cache, return error as-is
    return result;
  }

  // Normalize IDs from timestamp-based to content-hash before caching
  const normalized = normalizeIds(result.questions);

  // Write to cache (create directory on first write)
  try {
    await mkdir(dirname(cachePath), { recursive: true });
    await writeFile(cachePath, JSON.stringify(normalized), 'utf8');
  } catch (err) {
    // Write failure is non-fatal — degrade to fetch-through
    console.warn('[cache] write error:', err.message);
  }

  return { ok: true, questions: playableQuestions(normalized.map(sanitizeQuestion)) };
}

/** Every playable question in the cached buckets (for background work such as reviews). */
export async function allCachedQuestions() {
  let files = [];
  try {
    files = (await readdir(CACHE_DIR)).filter(f => f.endsWith('.json'));
  } catch {
    return [];
  }
  const byId = new Map();
  for (const f of files) {
    try {
      const list = JSON.parse(await readFile(join(CACHE_DIR, f), 'utf8'));
      if (Array.isArray(list)) for (const q of playableQuestions(list.map(sanitizeQuestion))) byId.set(q.id, q);
    } catch {
      // A broken bucket file is skipped; fetchQuestions refills it.
    }
  }
  return [...byId.values()];
}

/**
 * Fetch quiz categories, using disk cache when available.
 *
 * Cache hit: reads from data/categories.json, returns without API call.
 * Cache miss: calls the raw API fetcher, writes to disk, returns result.
 * Cache never expires — categories are stable and rarely change.
 * Disk write errors are non-fatal: returns API result without writing.
 *
 * @returns {Promise<{ok: true, categories: Array<{id: number, name: string}>} | {ok: false, error: {code, message}}>}
 */
export async function fetchCategories() {
  // Try disk cache first (never expires)
  try {
    const raw = await readFile(CATEGORY_CACHE_PATH, 'utf8');
    return { ok: true, categories: JSON.parse(raw) };
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.warn('[cache] category read error:', err.message);
    }
    // ENOENT = normal cache miss, fall through silently
  }

  // Cache miss: fetch from API
  const result = await fetchCategoriesFromApi();
  if (!result.ok) return result;

  // Write to disk (non-fatal on error)
  try {
    await mkdir(dirname(CATEGORY_CACHE_PATH), { recursive: true });
    await writeFile(CATEGORY_CACHE_PATH, JSON.stringify(result.categories), 'utf8');
  } catch (err) {
    console.warn('[cache] category write error:', err.message);
  }

  return result;
}

async function isCached(categoryId, difficulty) {
  try {
    await readFile(join(CACHE_DIR, `${bucketKey(categoryId, difficulty)}.json`), 'utf8');
    return true;
  } catch {
    return false;
  }
}

/**
 * Pre-warm the question cache at server startup for the categories the quiz offers
 * (MAIN_CATEGORY_IDS) plus the "any category" bucket.
 * Non-fatal: logs warnings on partial failures and continues.
 * Already-cached buckets are skipped; live API calls are spaced out to stay under
 * OpenTrivia's rate limit (back-to-back calls used to fail with "Too many requests").
 *
 * @param {{spacingMs?: number}} [opts]
 */
export async function prewarmCache({ spacingMs = API_SPACING_MS } = {}) {
  const catResult = await fetchCategories();
  if (!catResult.ok) {
    console.warn('[prewarm] could not fetch categories:', catResult.error.message);
    return;
  }
  const names = new Map(catResult.categories.map(c => [c.id, c.name]));
  const buckets = [...MAIN_CATEGORY_IDS, null].flatMap(id => [{ id }, { id, difficulty: 'easy' }]);
  console.log(`[prewarm] warming ${buckets.length} buckets...`);

  let warmed = 0;
  let calledApi = true; // fetchCategories may just have hit the API
  for (const { id, difficulty } of buckets) {
    if (await isCached(id, difficulty)) {
      warmed++;
      continue;
    }
    if (calledApi) await new Promise(r => setTimeout(r, spacingMs));
    calledApi = true;
    const result = await fetchQuestions(id, 50, { difficulty });
    if (result.ok) {
      warmed++;
    } else {
      console.warn(`[prewarm] failed category ${id ?? 'any'} (${names.get(id) || 'any'}):`, result.error.message);
    }
  }

  console.log(`[prewarm] done — ${warmed}/${buckets.length} buckets ready`);
}

/**
 * Clear cached questions.
 *
 * @param {number|null} [categoryId] - If provided, removes only that category's file.
 *                                      If undefined, removes the entire data/questions/ directory.
 */
export async function clearCache(categoryId) {
  if (categoryId === undefined) {
    // Clear all: remove the entire cache directory
    await rm(CACHE_DIR, { recursive: true, force: true });
  } else {
    // Clear one category
    const key = categoryId ?? 'any';
    await unlink(join(CACHE_DIR, `${key}.json`)).catch(() => {});
    await unlink(join(CACHE_DIR, `${bucketKey(categoryId, 'easy')}.json`)).catch(() => {});
  }
}
