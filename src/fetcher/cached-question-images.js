// Quiz question extras, resolved once per question and cached on disk:
// - a quality review (Gemini): is this question fair and fun on a TV at a party?
// - a picture of the ANSWER, shown only at the reveal (the engine never sends it earlier).
// Because the picture is only seen after everyone has answered it cannot spoil anything,
// so there are no spoiler or flag checks here, only "is it the right picture or none at all".
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeHtml } from './html-entities.js';

const DEFAULT_CACHE_PATH = fileURLToPath(new URL('../../data/question-extras.json', import.meta.url));
const EXTRAS_VERSION = 1;
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const WIKI_ENDPOINT = 'https://en.wikipedia.org/w/api.php';
const USER_AGENT = 'SmallHoursGames/2.0 (https://smallhours.games)';
const GEMINI_TIMEOUT_MS = 3500;

// Thumbnails that are Wikipedia furniture rather than a picture of the subject.
const GENERIC_IMAGE_RE = /wikipedia[_ -]?and[_ -]?encyclop|wikipedia-logo|wiki_letter|commons-logo|question_book|ambox|edit-clear|disambig|crystal_clear|nuvola|placeholder|no[_-]?image|symbol_support|padlock/i;

let memoryCache = null;

function norm(str = '') {
  return decodeHtml(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** True for a picture-able answer: a name or thing, not a number, a year or a sentence. */
export function isConcreteAnswer(answer) {
  const a = decodeHtml(String(answer || '')).trim();
  if (a.length < 2 || a.length > 40) return false;
  if (/^[\d\s.,:%$£€-]+(?:\s*(?:feet|ft|km|miles|m|cm|kg|lbs?|pounds|years?|days?|bc|ad|ce))?$/i.test(a)) return false;
  if (/^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|true|false|yes|no|none|all)$/i.test(a)) return false;
  return a.split(/\s+/).length <= 5;
}

/** Subjects named in the question itself: quoted titles and proper nouns (no generic fallbacks). */
export function questionSubjects(question) {
  const text = decodeHtml(question?.question || '');
  const out = [];
  for (const m of text.matchAll(/"([^"]{3,50})"/g)) out.push(m[1].trim());
  const withoutLead = text.replace(/^[A-Za-z]+\s+/, '');
  for (const m of withoutLead.matchAll(/\b([A-Z][A-Za-z0-9'.-]*(?:\s+(?:of|the|and|in|on|for|&|[A-Z][A-Za-z0-9'.-]*)){0,4})\b/g)) {
    const phrase = m[1].replace(/\s+(of|the|and|in|on|for)$/i, '').trim();
    if (phrase.length >= 4 && !/^(Which|What|Who|Where|When|How|In|The|A|An)$/i.test(phrase)) out.push(phrase);
  }
  return out;
}

/** Wikipedia titles to try for the reveal picture, best first: AI title, the answer, then the question's subject. */
export function answerTitleCandidates(question, aiTitle) {
  const list = [];
  if (aiTitle) list.push(String(aiTitle).trim());
  if (isConcreteAnswer(question?.correct_answer)) list.push(decodeHtml(question.correct_answer).trim());
  list.push(...questionSubjects(question));
  const seen = new Set();
  return list.filter(t => {
    const k = norm(t);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function isGenericImageUrl(url) {
  return !url || GENERIC_IMAGE_RE.test(decodeURIComponent(String(url)));
}

/**
 * One Gemini call for a batch: per question { ok, reason, answerTitle }. Returns null when there
 * is no key or the call fails; callers then treat the questions as unreviewed (and playable).
 */
async function reviewWithGemini(questions) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || questions.length === 0) return null;

  const payload = questions.map(q => ({
    question: decodeHtml(q.question),
    category: q.category || 'General Knowledge',
    correct: decodeHtml(q.correct_answer),
    wrong: (q.incorrect_answers || []).map(decodeHtml),
  }));
  const prompt = [
    'You review multiple-choice trivia for a party quiz shown on a TV in a living room (adults and teenagers, 4 options, 15 seconds).',
    'For each question return an object {"ok": boolean, "reason": string, "answerTitle": string} in a JSON array, same order.',
    'ok = false if ANY of these hold: the correct answer is wrong or disputed; more than one option could be right; the question is time-sensitive or outdated;',
    'the question is so obscure that almost nobody at a party could know or reasonably guess it (deep internet, fandom or game-lore minutiae); the wording is confusing.',
    'Otherwise ok = true. reason: at most 8 words, empty when ok.',
    'answerTitle: the exact English Wikipedia article title whose main photo best shows the CORRECT answer (a person, animal, place, object, artwork, film poster).',
    'If the answer is a number, year, word or abstract idea, give the article of the main subject of the question instead. Never a list or disambiguation page.',
    `Questions:\n${JSON.stringify(payload)}`,
  ].join('\n');

  const res = await fetch(`${GEMINI_ENDPOINT}?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json' },
    }),
    signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.find(p => p.text)?.text;
  if (!text) return null;
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) return null;
  return parsed.map(r => (r && typeof r === 'object'
    ? { ok: r.ok !== false, reason: String(r.reason || '').slice(0, 80), answerTitle: String(r.answerTitle || '').trim() }
    : null));
}

async function fetchWikiThumbnailsByTitles(titles) {
  const thumbMap = new Map();
  const unique = [...new Set(titles.map(t => String(t || '').trim()).filter(Boolean))];
  if (unique.length === 0) return { lookup: () => null };

  const redirectMap = new Map();
  const normMap = new Map();

  for (let i = 0; i < unique.length; i += 45) {
    const batch = unique.slice(i, i + 45);
    const url = `${WIKI_ENDPOINT}?action=query&titles=${encodeURIComponent(batch.join('|'))}&redirects=1&prop=pageimages&piprop=thumbnail&pilicense=any&pithumbsize=640&format=json`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) continue;
    const data = await res.json();
    for (const n of data.query?.normalized || []) normMap.set(n.from.toLowerCase(), n.to.toLowerCase());
    for (const r of data.query?.redirects || []) redirectMap.set(r.from.toLowerCase(), r.to.toLowerCase());
    for (const page of Object.values(data.query?.pages || {})) {
      if (page.thumbnail?.source && page.title) {
        thumbMap.set(page.title.toLowerCase(), { title: page.title, url: page.thumbnail.source });
      }
    }
  }

  return {
    lookup(rawTitle) {
      let key = String(rawTitle || '').trim().toLowerCase();
      if (normMap.has(key)) key = normMap.get(key);
      if (redirectMap.has(key)) key = redirectMap.get(key);
      return thumbMap.get(key) || null;
    },
  };
}

async function loadCache(cachePath) {
  if (cachePath === DEFAULT_CACHE_PATH && memoryCache) return memoryCache;
  let map;
  try {
    map = new Map(Object.entries(JSON.parse(await readFile(cachePath, 'utf8'))));
  } catch {
    map = new Map();
  }
  if (cachePath === DEFAULT_CACHE_PATH) memoryCache = map;
  return map;
}

async function saveCache(cachePath, map) {
  try {
    await mkdir(dirname(cachePath), { recursive: true });
    await writeFile(cachePath, JSON.stringify(Object.fromEntries(map)), 'utf8');
  } catch {
    // Non-fatal if disk write fails
  }
}

/** An entry is complete once it has a review, or when no review can be had (no Gemini key). */
function needsWork(entry) {
  if (!entry || entry.v !== EXTRAS_VERSION) return true;
  return !entry.review && Boolean(process.env.GEMINI_API_KEY);
}

/**
 * Adds `image` (a picture of the answer, for the reveal only) and `review` ({ ok, reason })
 * to each trivia question, from the disk cache or by asking Gemini and Wikipedia once.
 * Never throws and never blocks for long: missing data just means no picture / unreviewed.
 * Music Quiz questions (with `media`) are left alone. Returns new objects; inputs are untouched.
 */
export async function enrichQuestionsWithImages(questions, options = {}) {
  if (!Array.isArray(questions) || questions.length === 0) return questions;
  if (process.env.VITEST && !options.allowInTests) return questions;

  const cachePath = options.cachePath || DEFAULT_CACHE_PATH;
  const cache = await loadCache(cachePath);
  const todo = questions.filter(q => q && q.id && !q.media && needsWork(cache.get(q.id)));
  // Results for this call that are not settled enough to cache (e.g. Gemini timed out):
  // they still serve this game, and the question is tried again next time.
  const fresh = new Map();

  if (todo.length > 0) {
    let reviews = null;
    try {
      reviews = await reviewWithGemini(todo);
    } catch {
      reviews = null;
    }
    const candidates = todo.map((q, i) => answerTitleCandidates(q, reviews?.[i]?.answerTitle));
    let lookup = () => null;
    try {
      ({ lookup } = await fetchWikiThumbnailsByTitles(candidates.flat()));
    } catch {
      // Offline: keep going without pictures.
    }
    let updated = false;
    todo.forEach((q, i) => {
      let image = null;
      for (const title of candidates[i]) {
        const hit = lookup(title);
        if (hit && !isGenericImageUrl(hit.url)) { image = hit.url; break; }
      }
      const r = reviews?.[i];
      const entry = { v: EXTRAS_VERSION, review: r ? { ok: r.ok, reason: r.reason } : null, image };
      // Cache only what is settled: a review, or a picture when there is no Gemini to ask.
      if (entry.review || (!process.env.GEMINI_API_KEY && image)) {
        cache.set(q.id, entry);
        updated = true;
      } else {
        fresh.set(q.id, entry);
      }
    });
    if (updated) await saveCache(cachePath, cache);
  }

  return questions.map(q => {
    if (!q || q.media || !q.id) return q;
    const cached = cache.get(q.id);
    const entry = fresh.get(q.id) || (cached?.v === EXTRAS_VERSION ? cached : null);
    if (!entry) return q;
    const out = { ...q };
    if (entry.image && !isGenericImageUrl(entry.image)) out.image = entry.image;
    else delete out.image;
    if (entry.review) out.review = { ...entry.review };
    return out;
  });
}

/** True unless a review said the question should not be played. */
export function isQuestionApproved(question) {
  return question?.review?.ok !== false;
}

/**
 * Background warm-up: review and picture cached questions in small spaced batches, so most
 * games start with everything cached. Stops quietly on the first failure.
 */
export async function warmQuestionExtras(questions, { batchSize = 20, spacingMs = 4000, cachePath } = {}) {
  if (process.env.VITEST || !process.env.GEMINI_API_KEY || !Array.isArray(questions)) return 0;
  const cache = await loadCache(cachePath || DEFAULT_CACHE_PATH);
  const todo = questions.filter(q => q && q.id && !q.media && needsWork(cache.get(q.id)));
  let done = 0;
  for (let i = 0; i < todo.length; i += batchSize) {
    const batch = todo.slice(i, i + batchSize);
    const out = await enrichQuestionsWithImages(batch, { cachePath, allowInTests: true });
    done += out.filter(q => q.review).length;
    if (!out.some(q => q.review)) break; // Gemini unavailable or out of quota: try again next start
    if (i + batchSize < todo.length) await new Promise(r => setTimeout(r, spacingMs));
  }
  return done;
}
