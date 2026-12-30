// Fills the quiz question buckets with everything Open Trivia DB has for the quiz topics.
// Runs slowly in the background and tops up once a week. Buckets only ever grow: questions
// already on disk stay, new ones are merged in (data/questions/<id>_easy.json for easy ones,
// data/questions/<id>.json for the rest, any*.json for everything together).

import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchQuestions as fetchFromApi, requestToken } from './opentrivia.js';
import { MAIN_CATEGORY_IDS, stableId } from './cached-fetcher.js';

const DATA_DIR = fileURLToPath(new URL('../../data/', import.meta.url));
const DIFFICULTIES = ['easy', 'medium', 'hard'];
// The API refuses a batch bigger than what is left, without saying how many are left.
const BATCH_SIZES = [50, 25, 10, 5];
// It allows about one request per 5 seconds per IP.
const API_SPACING_MS = 5500;
const MAX_REQUESTS_PER_BUCKET = 30;
// Several servers can share one address (live and test do) and take each other's turn.
const MAX_BUSY_ANSWERS = 12;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const CHECK_EVERY_MS = 12 * 60 * 60 * 1000;
const USED_UP = new Set(['NO_RESULTS', 'TOKEN_EXHAUSTED']);

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** null when the file is missing; throws when it is there but unreadable, so it is never overwritten. */
async function readJson(path) {
  let raw;
  try {
    raw = await readFile(path, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
  return JSON.parse(raw);
}

// Through a temporary file, so a quiz starting right now never reads half a bucket.
async function writeJson(path, value) {
  await writeFile(`${path}.tmp`, JSON.stringify(value), 'utf8');
  await rename(`${path}.tmp`, path);
}

/** Add the questions a bucket does not have yet, keeping all it has. Returns how many were added. */
export async function mergeInto(path, questions) {
  const existing = (await readJson(path)) || [];
  const byId = new Map(existing.map(q => [q.id, q]));
  for (const q of questions) if (!byId.has(q.id)) byId.set(q.id, q);
  const added = byId.size - existing.length;
  if (added > 0) await writeJson(path, [...byId.values()]);
  return added;
}

/** Every question for one topic and difficulty; { ok: false } when the source stopped answering. */
async function fetchBucket(categoryId, difficulty, token, pause) {
  const questions = [];
  let size = 0;
  let busy = 0;
  for (let i = 0; i < MAX_REQUESTS_PER_BUCKET && size < BATCH_SIZES.length; i++) {
    await pause();
    const result = await fetchFromApi(categoryId, BATCH_SIZES[size], { difficulty, token });
    if (result.ok) questions.push(...result.questions.map(q => ({ ...q, id: stableId(q) })));
    else if (USED_UP.has(result.error.code)) size++;
    else if (result.error.code === 'RATE_LIMITED' && busy < MAX_BUSY_ANSWERS) {
      // An uneven wait, so two servers that started together drift apart.
      busy++;
      i--;
      await pause(1 + Math.random() * 3);
    }
    else return { ok: false, questions, error: result.error };
  }
  return { ok: true, questions };
}

/**
 * Fetch the topics that are due (never fetched, or more than a week ago).
 * Stops at the first real error and carries on from there next time.
 * @returns {Promise<{added: number, done: boolean}>}
 */
export async function harvestQuestions({ dataDir = DATA_DIR, spacingMs = API_SPACING_MS, now = Date.now, categories = MAIN_CATEGORY_IDS } = {}) {
  const dir = join(dataDir, 'questions');
  const logPath = join(dataDir, 'question-harvest.json');
  await mkdir(dir, { recursive: true });
  const fetchedAt = (await readJson(logPath).catch(() => null)) || {};
  const due = categories.flatMap(id => DIFFICULTIES.map(difficulty => ({ id, difficulty, key: `${id}_${difficulty}` })))
    .filter(({ key }) => !(now() - fetchedAt[key] < WEEK_MS));
  if (due.length === 0) return { added: 0, done: true };

  const pause = (times = 1) => wait(spacingMs * times);
  await pause();
  const session = await requestToken();
  if (!session.ok) {
    console.warn('[harvest] could not start:', session.error.message);
    return { added: 0, done: false };
  }

  let added = 0;
  let done = true;
  for (const { id, difficulty, key } of due) {
    const result = await fetchBucket(id, difficulty, session.token, pause);
    const file = difficulty === 'easy' ? `${id}_easy.json` : `${id}.json`;
    added += await mergeInto(join(dir, file), result.questions);
    if (result.questions.length) {
      await mergeInto(join(dir, difficulty === 'easy' ? 'any_easy.json' : 'any.json'), result.questions);
    }
    if (!result.ok) {
      console.warn(`[harvest] stopped at ${key}:`, result.error.message);
      done = false;
      break;
    }
    fetchedAt[key] = now();
    await writeJson(logPath, fetchedAt);
  }
  console.log(`[harvest] ${added} new questions${done ? '' : ' so far, more at the next try'}`);
  return { added, done };
}

/** Harvest now and then look twice a day for topics that are due. `onAdded` runs after new questions. */
export function startQuestionHarvest(onAdded = async () => {}) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const { added } = await harvestQuestions();
      if (added > 0) await onAdded();
    } catch (err) {
      console.warn('[harvest] failed:', err.message);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(run, CHECK_EVERY_MS);
  timer.unref?.();
  return run();
}
