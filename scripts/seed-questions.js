#!/usr/bin/env node
// Pre-warm the question cache by fetching 50 questions per category from OpenTrivia DB.
// Skips categories that already have a cache file on disk.
// Usage: node scripts/seed-questions.js [--force]
//   --force: fetch every category and merge new questions into the existing cache files

import { readFile, mkdir } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchQuestions, stableId } from '../src/fetcher/cached-fetcher.js';
import { fetchQuestions as fetchFromApi } from '../src/fetcher/opentrivia.js';
import { mergeInto } from '../src/fetcher/question-harvest.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = resolve(__dirname, '../data/questions');

const CATEGORIES = [
  { id: null, name: 'Any Category' },
  { id: 9,  name: 'General Knowledge' },
  { id: 10, name: 'Books' },
  { id: 11, name: 'Film' },
  { id: 12, name: 'Music' },
  { id: 14, name: 'Television' },
  { id: 15, name: 'Video Games' },
  { id: 17, name: 'Science & Nature' },
  { id: 18, name: 'Computers' },
  { id: 20, name: 'Mythology' },
  { id: 21, name: 'Sports' },
  { id: 22, name: 'Geography' },
  { id: 23, name: 'History' },
  { id: 27, name: 'Animals' },
];

const AMOUNT = 50; // max the API supports per request
const DELAY_MS = 6000; // respect rate limit (~1 req per 5s)

const force = process.argv.includes('--force');

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function cacheExists(categoryId) {
  const key = categoryId ?? 'any';
  try {
    await readFile(join(CACHE_DIR, `${key}.json`), 'utf8');
    return true;
  } catch {
    return false;
  }
}

/** Fetch past the cache and add what is new; a failed fetch leaves the bucket as it was. */
async function fetchAndMerge(categoryId) {
  const result = await fetchFromApi(categoryId, AMOUNT);
  if (!result.ok) return result;
  const questions = result.questions.map(q => ({ ...q, id: stableId(q) }));
  await mkdir(CACHE_DIR, { recursive: true });
  const added = await mergeInto(join(CACHE_DIR, `${categoryId ?? 'any'}.json`), questions);
  return { ok: true, questions, added };
}

async function main() {
  console.log(`Seeding question cache (${CATEGORIES.length} categories, ${AMOUNT} questions each)`);
  if (force) console.log('--force: re-fetching all categories');

  let requested = 0;
  let fetched = 0;
  let skipped = 0;

  for (const cat of CATEGORIES) {
    const label = cat.name + (cat.id ? ` (${cat.id})` : '');

    if (!force && await cacheExists(cat.id)) {
      console.log(`  skip: ${label} (cached)`);
      skipped++;
      continue;
    }

    // Rate limit delay (skip before first request)
    if (requested > 0) {
      await sleep(DELAY_MS);
    }
    requested++;

    const result = force ? await fetchAndMerge(cat.id) : await fetchQuestions(cat.id, AMOUNT);
    if (result.ok) {
      console.log(`  done: ${label} — ${result.questions.length} questions${force ? `, ${result.added} new` : ''}`);
      fetched++;
    } else {
      console.warn(`  FAIL: ${label} — ${result.error.code}: ${result.error.message}`);
    }
  }

  console.log(`\nSeeded ${fetched} categories, skipped ${skipped} (already cached).`);
}

main().catch(err => {
  console.error('Seed failed:', err);
  process.exit(1);
});
