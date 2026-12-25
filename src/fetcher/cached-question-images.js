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
const EXTRAS_VERSION = 2; // 2: a picture must fit the question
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

const STOP_WORDS = new Set(('about after also another been before being both could does during each first following from have ' +
  'into known last made main make many most name named only other over same some such than that their them then there these ' +
  'they this those time used using very was were what when where which while whose will with would your city country year ' +
  'called originally located won world term three getting sign represented generally commonly').split(' '));

/** Words in the question that say what it is about, without the answer's own words. */
function contextWords(question) {
  const own = new Set(norm(question.correct_answer).split(' '));
  return [...new Set(norm(question.question).split(' '))]
    .filter(w => w.length >= 4 && !/^\d+$/.test(w) && !own.has(w) && !STOP_WORDS.has(w));
}

const isFilmQuestion = q => /\b(film|movie)s?\b/i.test(`${q.category || ''} ${q.question || ''}`);
// What the question asks for, and how Wikipedia describes such a thing.
const ASKS_FOR = [
  [/\b(?:which|what)(?: \S+){0,3} (?:film|movie)s?\b|\b(?:this|these) (?:film|movie)s?\b|(?:title|name) of the(?: \S+){0,3} (?:film|movie)\b/i, /\bfilm|franchise|movie/i],
  [/\b(?:which|what)(?: \S+){0,3} (?:country|nation)\b/i, /country|kingdom|nation|state|republic/i],
  [/^who\b|\b(?:which|what)(?: \S+){0,3} (?:actor|actress|player|singer|president|king|queen|scientist)\b/i,
    /born|\d{3,4}\s?[–-]\s?\d{2,4}|character|president|king|queen|emperor|actor|god|leader|minister/i],
];

/**
 * Does this Wikipedia article mean the same thing as the answer does in this question?
 * "Turkey" the country is not the "turkey" of bowling. Names of several words are clear enough;
 * a single word must share its context with the question: a word in the article's one-line
 * description, or two in its introduction (one there is often chance).
 */
export function articleFitsQuestion(question, page) {
  if (!page || page.disambiguation) return false;
  const text = question.question || '';
  for (const [asks, looksLike] of ASKS_FOR) {
    if (asks.test(text)) return looksLike.test(page.description || page.extract || '');
  }
  const answerWords = norm(question.correct_answer).split(' ').filter(w => !['the', 'a', 'an'].includes(w));
  if (answerWords.length > 1) return true;
  const shared = where => {
    const words = new Set(norm(where).split(' '));
    return contextWords(question).filter(w => words.has(w) || words.has(w.replace(/s$/, '')) || words.has(w + 's')).length;
  };
  return shared(`${page.title} ${page.description || ''}`) > 0 || shared(page.extract || '') > 1;
}

// A country, a town or a studio that is only mentioned: its flag or logo explains nothing.
const BACKDROP_RE = /\b(country|sovereign state|city|town|capital|state of|u\.?s\.? state|province|continent|county|region|island|company|conglomerate|language|nationality|month|day of)\b/i;

/** Subjects named in the question itself: quoted titles first, then names of two words or more. */
export function questionSubjects(question) {
  const text = decodeHtml(question?.question || '');
  const quoted = [];
  for (const m of text.matchAll(/"([^"]{3,50})"|(?<!\w)'([^']{3,50})'(?!\w)/g)) {
    const phrase = (m[1] || m[2]).trim().replace(/[,.]$/, '');
    // A plain word in quotes is only the subject when the question is about that word.
    if (/^[A-Z0-9]/.test(phrase) || /\b(word|mean|means|translat\w*|syllables)\b/i.test(text)) quoted.push(phrase);
  }
  const names = [];
  const withoutLead = text.replace(/^[A-Za-z]+\s+/, '');
  for (const m of withoutLead.matchAll(/\b([A-Z][A-Za-z0-9'.-]*(?:\s+(?:of|the|and|in|on|for|&|[A-Z][A-Za-z0-9'.-]*)){0,4})/g)) {
    const phrase = m[1].replace(/(\s+(of|the|and|in|on|for|&))+$/i, '').replace(/(?:'s|[.'])$/, '').trim();
    // "Elon Musk's mom, Maye Musk" is about her, not him: owners go last.
    if (phrase.length >= 4 && !/^(Which|What|Who|Where|When|How|In|The|A|An)$/i.test(phrase)) names.push({ phrase, owner: /'s$/.test(m[1]) });
  }
  names.sort((a, b) => a.owner - b.owner || b.phrase.split(' ').length - a.phrase.split(' ').length);
  return [...quoted, ...names.map(n => n.phrase)];
}

/** Film titles are often ordinary words, so "Gladiator (2000 film)" is tried before "Gladiator". */
function titleVariants(question, title) {
  // Wikipedia's "Nose" shows a dog's.
  if (/\b(human|surgical|disease|body part)\b/i.test(question.question || '')) return [`Human ${title.toLowerCase()}`, title];
  if (!isFilmQuestion(question)) return [title];
  const year = /\b(19|20)\d\d\b/.exec(question.question || '')?.[0];
  return [year && `${title} (${year} film)`, `${title} (film)`, title].filter(Boolean);
}

/**
 * Wikipedia titles to try for the reveal picture, best first. `role` says what the picture shows:
 * 'ai' (picked by the review), 'answer', or 'subject' (named in the question; the last resort).
 */
export function answerTitleCandidates(question, aiTitle) {
  const list = [];
  if (aiTitle) list.push({ title: String(aiTitle).trim(), role: 'ai' });
  if (isConcreteAnswer(question?.correct_answer)) {
    for (const title of titleVariants(question, decodeHtml(question.correct_answer).trim())) list.push({ title, role: 'answer' });
  }
  for (const subject of questionSubjects(question)) {
    for (const title of titleVariants(question, subject)) list.push({ title, role: 'subject' });
  }
  const seen = new Set();
  return list.filter(({ title }) => {
    const k = norm(title);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** The picture for one candidate, or null when the article is missing or beside the point. */
function pictureFrom(question, { role }, page) {
  if (!page?.url || isGenericImageUrl(page.url) || page.disambiguation) return null;
  if (role === 'answer' && !articleFitsQuestion(question, page)) return null;
  if (role === 'subject' && (!page.description || BACKDROP_RE.test(page.description))) return null;
  // Say what is in the picture when it is not simply the answer.
  const name = page.title.replace(/ \([^)]*\)$/, '');
  const inName = new Set(norm(name).split(' '));
  const obvious = !name.includes(',') && norm(question.correct_answer).split(' ').every(w => inName.has(w));
  const caption = obvious ? null : name;
  return { image: page.url, caption };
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
    'Use the meaning the answer has in this question: "Turkey" in a bowling question is not the country, "Gladiator" in a film question is the film.',
    'If the answer is a number, year, word or abstract idea, give the main subject of the question instead, when a photo of it would make sense to everyone in the room.',
    'Never give a country, city or company that is only mentioned in passing, a list or a disambiguation page. Give "" when no picture would make sense.',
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

const PAGE_PROPS = 'prop=pageimages|description|extracts|pageprops&ppprop=disambiguation&piprop=thumbnail&pilicense=any'
  + '&pithumbsize=640&pilimit=20&exintro=1&explaintext=1&exlimit=20';

async function askWikipedia(query) {
  const res = await fetch(`${WIKI_ENDPOINT}?action=query&${query}&${PAGE_PROPS}&redirects=1&format=json`, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(2500),
  });
  if (!res.ok) throw new Error(`Wikipedia answered ${res.status}`);
  return (await res.json()).query || {};
}

const toPage = p => ({
  title: p.title,
  url: p.thumbnail?.source || null,
  description: p.description || '',
  extract: (p.extract || '').slice(0, 2000),
  disambiguation: p.pageprops?.disambiguation !== undefined || /disambiguation/i.test(p.description || ''),
});

async function fetchWikiPages(titles) {
  const pages = new Map();
  const alias = new Map();
  const unique = [...new Set(titles.map(t => String(t || '').trim()).filter(Boolean))];
  // 20 at a time: Wikipedia gives no more introductions than that per request.
  const batches = [];
  for (let i = 0; i < unique.length; i += 20) batches.push(unique.slice(i, i + 20));
  let failed = null;
  let answered = 0;
  for (let i = 0; i < batches.length; i += 4) {
    await Promise.all(batches.slice(i, i + 4).map(async batch => {
      const ask = () => askWikipedia(`titles=${encodeURIComponent(batch.join('|'))}`);
      try {
        const query = await ask().catch(ask);
        for (const n of [...(query.normalized || []), ...(query.redirects || [])]) alias.set(n.from.toLowerCase(), n.to.toLowerCase());
        for (const page of Object.values(query.pages || {})) if (page.title) pages.set(page.title.toLowerCase(), toPage(page));
        answered++;
      } catch (err) {
        failed = err;
      }
    }));
  }
  if (failed && !answered) throw failed;
  const lookup = title => {
    let key = String(title || '').trim().toLowerCase();
    for (let hop = 0; hop < 3 && alias.has(key); hop++) key = alias.get(key);
    return pages.get(key) || null;
  };
  return { lookup, complete: !failed };
}

/** The answer has no fitting article under its own name: search with the question's words beside it. */
async function searchAnswerPicture(question) {
  const words = contextWords(question).slice(0, 4).join(' ');
  const query = await askWikipedia(`generator=search&gsrlimit=5&gsrsearch=${encodeURIComponent(`${question.correct_answer} ${words}`)}`);
  const pages = Object.values(query.pages || {}).sort((a, b) => a.index - b.index).map(toPage);
  // Only an article that carries the answer's words in its title; anything else is a guess.
  const wanted = norm(question.correct_answer).split(' ').filter(w => !['the', 'a', 'an', 'of'].includes(w));
  for (const page of pages) {
    const title = norm(page.title.replace(/ \([^)]*\)$|, .*$/, '')).split(' ');
    if (!wanted.length || !wanted.every(w => title.includes(w))) continue;
    // One word is not enough to tell "German" from "Low German" or "Gladiator" from "Gladiator II".
    if (wanted.length === 1 && title.some(w => !wanted.includes(w) && !['the', 'language'].includes(w))) continue;
    const picture = pictureFrom(question, { role: 'answer' }, page);
    if (picture) return picture;
  }
  return null;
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
    // A review that names no article means no picture makes sense, so nothing else is tried.
    const candidates = todo.map((q, i) => (reviews?.[i] && !reviews[i].answerTitle ? [] : answerTitleCandidates(q, reviews?.[i]?.answerTitle)));
    let lookup = () => null;
    let online = true;
    let complete = false;
    try {
      ({ lookup, complete } = await fetchWikiPages(candidates.flat().map(c => c.title)));
    } catch {
      online = false; // Keep going without pictures.
    }
    const pictures = await Promise.all(todo.map(async (q, i) => {
      const pick = roles => {
        for (const c of candidates[i]) {
          const picture = roles.includes(c.role) && pictureFrom(q, c, lookup(c.title));
          if (picture) return picture;
        }
        return null;
      };
      const direct = pick(['ai', 'answer']);
      if (direct) return direct;
      if (online && candidates[i].some(c => c.role === 'answer')) {
        const found = await searchAnswerPicture(q).catch(() => { complete = false; return null; });
        if (found) return found;
      }
      return pick(['subject']);
    }));
    let updated = false;
    todo.forEach((q, i) => {
      const { image = null, caption = null } = pictures[i] || {};
      const r = reviews?.[i];
      const entry = { v: EXTRAS_VERSION, review: r ? { ok: r.ok, reason: r.reason } : null, image, ...(caption ? { caption } : {}) };
      // Cache only what is settled: a review, or a picture when there is no Gemini to ask.
      // Nor "no picture" when Wikipedia did not answer everything.
      if (!image && !complete) fresh.set(q.id, entry);
      else if (entry.review || (!process.env.GEMINI_API_KEY && image)) {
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
    delete out.image;
    delete out.imageCaption;
    if (entry.image && !isGenericImageUrl(entry.image)) {
      out.image = entry.image;
      if (entry.caption) out.imageCaption = entry.caption;
    }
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
