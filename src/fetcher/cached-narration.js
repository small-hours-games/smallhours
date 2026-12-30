// Cache narration by transcript and delivery profile; share concurrent requests.
import { createHash } from 'node:crypto';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { synthesizeSpeech } from './gemini-tts.js';
import { elevenLabsProfile, hasElevenLabs, synthesizeElevenLabs } from './elevenlabs-tts.js';

const AUDIO_DIR = fileURLToPath(new URL('../../data/audio/', import.meta.url));
const pending = new Map();

export const QUIZ_INTRO_TEXT = 'Welcome to the Small Hours Quiz Challenge! Here we go... 3, 2, 1!';
export const MUSIC_QUIZ_INTRO_TEXT = 'Welcome to the Small Hours Music Quiz! Listen closely... 3, 2, 1!';
// The TV asks for exactly these texts: keep them in step with games/quiz-trivia/client/lib/quiz-narrator.js.
const LINES = {
  en: { quiz: QUIZ_INTRO_TEXT, music: MUSIC_QUIZ_INTRO_TEXT, reveal: answer => `The answer is... ${answer}!` },
  sv: {
    quiz: 'Välkommen till frågesporten i Small Hours! Då kör vi... 3, 2, 1!',
    music: 'Välkommen till musikquizet i Small Hours! Lyssna noga... 3, 2, 1!',
    reveal: answer => `Rätt svar är... ${answer}!`,
  },
};
const linesFor = language => LINES[language] || LINES.en;
export const introText = (kind, language) => linesFor(language)[kind === 'music' ? 'music' : 'quiz'];
export const formatRevealText = (answer, language) => linesFor(language).reveal(answer);
const INTROS = new Set(Object.values(LINES).flatMap(l => [l.quiz, l.music]));

// What the host says now and then between the questions. Fixed texts without names, so each is
// paid for once per language and then comes from disk for ever. In step with QUIZ_COMMENTS in
// games/quiz-trivia/client/lib/quiz-narrator.js.
const COMMENTS = {
  en: {
    streak: 'Three in a row.', everyone: 'Everyone got that one.', nobody: 'Nobody got that one.',
    alone: 'Only one of you knew that.', fast: 'That was fast.', leader: 'New leader.',
    close: 'Close at the top.', halfway: 'Halfway there.', last: 'Last question.',
    lastDouble: 'Last question. It counts double.', winner: 'And the winner is...',
  },
  sv: {
    streak: 'Tre rätt i rad.', everyone: 'Alla hade rätt.', nobody: 'Ingen hade rätt.',
    alone: 'Bara en av er kunde det.', fast: 'Det gick fort.', leader: 'Ny ledare.',
    close: 'Jämnt i toppen.', halfway: 'Halvvägs.', last: 'Sista frågan.',
    lastDouble: 'Sista frågan. Den räknas dubbelt.', winner: 'Och vinnaren är...',
  },
};
export const hostComments = language => COMMENTS[language] || COMMENTS.en;
const COMMENT_TEXTS = new Set(Object.values(COMMENTS).flatMap(Object.values));

// ElevenLabs costs credits per character and /api/tts is open to anyone, so it only speaks lines
// that a game on this server prepared. Any other text gets Google's voice.
const PREPARED_MAX = 5000;
const FIXED = new Set([...INTROS, ...COMMENT_TEXTS]);
const prepared = new Set(FIXED);
function notePrepared(text) {
  prepared.add(text);
  if (prepared.size > PREPARED_MAX) {
    for (const old of prepared) {
      if (FIXED.has(old)) continue;
      prepared.delete(old);
      break;
    }
  }
}

// After a refusal ElevenLabs rests, so a game does not ask it in vain for every line.
const ELEVEN_REST_MS = { NO_CREDIT: 30 * 60_000, REJECTED: 30 * 60_000, BUSY: 30_000 };
const ELEVEN_PROBLEMS = {
  NO_CREDIT: 'The ElevenLabs account is out of credits.',
  REJECTED: 'ElevenLabs does not accept the API key or the voice.',
  BUSY: 'ElevenLabs is busy or did not answer.',
};
let elevenRestUntil = 0;
let elevenProblem = null;

async function askElevenLabs(text, options) {
  const result = await synthesizeElevenLabs(text, options);
  elevenProblem = result.ok ? null : ELEVEN_PROBLEMS[result.error.code] || ELEVEN_PROBLEMS.BUSY;
  elevenRestUntil = result.ok ? 0 : Date.now() + (ELEVEN_REST_MS[result.error.code] || ELEVEN_REST_MS.BUSY);
  return result;
}

/** Is there a voice provider worth preparing clips with? */
const hasVoiceKey = () => hasElevenLabs() || Boolean(process.env.GEMINI_API_KEY);

// Google has no voice for us right now: over the limit (429), out of prepaid credit (402) or busy (503).
const isQuotaError = error => /\bHTTP (402|429|503)\b/.test(error?.message || '');
const isOutOfCredit = error => /\bHTTP 402\b/.test(error?.message || '');
// Worth another try: the provider was busy, or a preview model answered without audio.
const isTemporaryError = error => (isQuotaError(error) && !isOutOfCredit(error)) || error?.code === 'NO_AUDIO';
// No use asking again for any other text: the key or the request itself is wrong.
const isPermanentError = error => error?.code === 'NO_API_KEY' || /\bHTTP 40[013]\b/.test(error?.message || '');

// How the last request for new speech went, for /admin. Clips from disk say nothing about it.
let lastVoice = null;
function noteVoice(voice, error) {
  const problems = [hasElevenLabs() && elevenProblem, error && voiceProblem(error)].filter(Boolean);
  lastVoice = { voice, at: new Date().toISOString(), problem: problems.join(' ') || null };
}

/** Google can't speak now, or was never set up and ElevenLabs can't either. */
const needsBasicVoice = error => isQuotaError(error) || (hasElevenLabs() && error?.code === 'NO_API_KEY');

/** The provider's error in words an admin can act on; never the raw reply. */
function voiceProblem(error) {
  const status = /\bHTTP (\d{3})\b/.exec(error.message || '')?.[1];
  if (error.code === 'NO_API_KEY') return 'No Gemini API key is set on this server.';
  if (status === '402') return 'The Google AI Studio account is out of credit.';
  if (status === '429') return 'Over Google\u2019s limit for now.';
  if (status === '503') return 'Google\u2019s voice service is busy.';
  if (status === '400' || status === '401' || status === '403') return 'Google does not accept the API key or the request.';
  return 'Google\u2019s voice service did not answer with speech.';
}

/** { voice: 'elevenlabs' | 'google' | 'basic' | 'none', at, problem }, or voice null when nothing was spoken since the start. */
export function getVoiceStatus() {
  if (!hasVoiceKey()) return { voice: 'none', at: null, problem: voiceProblem({ code: 'NO_API_KEY' }) };
  return lastVoice || { voice: null, at: null, problem: null };
}

/** Ask for a short clip now, from the first provider that answers. Nothing is saved. */
export async function testVoice() {
  if (hasElevenLabs() && (await askElevenLabs('Welcome to Smallhours.', { style: 'game-show' })).ok) {
    noteVoice('elevenlabs');
    return getVoiceStatus();
  }
  const result = await synthesizeSpeech('Welcome to Smallhours.', { style: 'game-show' });
  if (result.ok) noteVoice('google');
  else noteVoice(needsBasicVoice(result.error) && (await synthesizeFallbackSpeech('Welcome to Smallhours.')).ok ? 'basic' : 'none', result.error);
  return getVoiceStatus();
}

/**
 * Split text into <=180-character chunks on sentence/word boundaries for fallback TTS.
 */
function splitTextChunks(text, maxLen = 180) {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const chunks = [];
  let remaining = cleaned;
  while (remaining.length > maxLen) {
    let slice = remaining.slice(0, maxLen);
    let splitAt = Math.max(
      slice.lastIndexOf('. '),
      slice.lastIndexOf('? '),
      slice.lastIndexOf('! '),
      slice.lastIndexOf('; '),
      slice.lastIndexOf(', ')
    );
    if (splitAt > 40) {
      splitAt += 1;
    } else {
      splitAt = slice.lastIndexOf(' ');
      if (splitAt <= 0) splitAt = maxLen;
    }
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

/**
 * Server-side fallback TTS when Gemini's quota (429) or prepaid credit (402) is used up.
 * Produces an MP3 buffer that is cached on disk in data/audio/tts_<id>.mp3.
 */
export async function synthesizeFallbackSpeech(text, language) {
  try {
    const chunks = splitTextChunks(text, 180);
    if (!chunks.length) {
      return { ok: false, error: { code: 'EMPTY_TEXT', message: 'Empty text' } };
    }
    const buffers = [];
    for (const chunk of chunks) {
      const q = encodeURIComponent(chunk);
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${language === 'sv' ? 'sv' : 'en-GB'}&q=${q}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) {
        return { ok: false, error: { code: 'FALLBACK_TTS_ERROR', message: `HTTP ${res.status}` } };
      }
      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      if (!buf.length) {
        return { ok: false, error: { code: 'FALLBACK_NO_AUDIO', message: 'Empty fallback audio' } };
      }
      buffers.push(buf);
    }
    return { ok: true, audioData: Buffer.concat(buffers), ext: 'mp3', mimeType: 'audio/mpeg' };
  } catch (err) {
    return { ok: false, error: { code: 'FALLBACK_NETWORK_ERROR', message: err.message } };
  }
}

const clipId = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const googleClipId = (text, { voice, style }) => clipId(['narration-v4', voice || '', style || '', text]);

/** A clip from ElevenLabs, or null when Google should speak instead. */
async function getElevenLabsNarration(text, options) {
  if (!hasElevenLabs() || !options.style) return null;
  const id = clipId([...elevenLabsProfile(options.style), text]);
  const file = `${AUDIO_DIR}tts_${id}.mp3`;
  try { await access(file); return { ok: true, id, cached: true }; } catch { /* generate it */ }
  if (pending.has(id)) return pending.get(id);
  if (!prepared.has(text) || Date.now() < elevenRestUntil) return null;
  const generation = (async () => {
    const result = await askElevenLabs(text, options);
    if (!result.ok) return null;
    await mkdir(AUDIO_DIR, { recursive: true });
    await writeFile(file, result.audioData);
    noteVoice('elevenlabs');
    return { ok: true, id, cached: false };
  })().catch(() => null);
  pending.set(id, generation);
  try { return await generation; } finally { pending.delete(id); }
}

/** A saved clip of a host comment, or NOT_READY: the TV never makes one, only prepareComments does. */
async function getSavedComment(text, options) {
  if (options.style) {
    const id = clipId([...elevenLabsProfile(options.style), text]);
    try { if (hasElevenLabs()) { await access(`${AUDIO_DIR}tts_${id}.mp3`); return { ok: true, id, cached: true }; } } catch { /* Google's? */ }
  }
  const id = googleClipId(text, options);
  try { await access(`${AUDIO_DIR}tts_${id}.wav`); return { ok: true, id, cached: true }; } catch { /* not made yet */ }
  return { ok: false, error: { code: 'NOT_READY', message: 'This line is not prepared yet' } };
}

/**
 * options.prepareComment: make a missing host comment. Without it a comment only comes from disk,
 * so the open /api/tts costs nothing for these lines, and with it never in the basic voice.
 */
export async function getNarration(text, options = {}) {
  if (COMMENT_TEXTS.has(text) && !options.prepareComment) return getSavedComment(text, options);
  const eleven = await getElevenLabsNarration(text, options);
  if (eleven) return eleven;

  const id = googleClipId(text, options);
  const wavPath = `${AUDIO_DIR}tts_${id}.wav`;
  const mp3Path = `${AUDIO_DIR}tts_${id}.mp3`;

  try { await access(wavPath); return { ok: true, id, cached: true }; } catch { /* generate it */ }

  if (pending.has(id)) return pending.get(id);
  const generation = (async () => {
    const result = await synthesizeSpeech(text, options);
    if (result.ok) {
      await mkdir(AUDIO_DIR, { recursive: true });
      await writeFile(wavPath, result.audioData);
      noteVoice('google');
      return { ok: true, id, cached: false };
    }

    if (options.prepareComment) return result;   // another game tries again; no robot, and no news for /admin

    // Out of Gemini quota or credit: use the robotic fallback for now. It is only used after Gemini
    // has said no, so the real voice takes over as soon as the quota is back.
    if (needsBasicVoice(result.error)) {
      try { await access(mp3Path); noteVoice('basic', result.error); return { ok: true, id, cached: true, fallback: true }; } catch { /* make one */ }
      const fallback = await synthesizeFallbackSpeech(text, options.language);
      if (fallback.ok) {
        await mkdir(AUDIO_DIR, { recursive: true });
        await writeFile(mp3Path, fallback.audioData);
        noteVoice('basic', result.error);
        return { ok: true, id, cached: false, fallback: true };
      }
    }

    noteVoice('none', result.error);
    return result;
  })();
  pending.set(id, generation);
  try { return await generation; }
  catch { return { ok: false, error: { code: 'CACHE_ERROR', message: 'Could not save narration audio' } }; }
  finally { pending.delete(id); }
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Start during game preparation so the opening countdown can hide generation time.
// Caches all questions and answers ahead of time so playback never cuts out mid-game.
export async function warmQuizNarration(questions, options = {}) {
  if (!hasVoiceKey() || !Array.isArray(questions)) return;
  const retryDelayMs = options.retryDelayMs ?? 1500;
  const maxRetries = options.maxRetries ?? 2;
  const concurrency = Math.max(1, options.concurrency ?? 2);

  const tasks = [];
  if (questions.some(q => q && !q.media)) {
    tasks.push({ text: introText('quiz', options.language), language: options.language, style: 'game-show' });
  }
  if (questions.some(q => q && q.media)) {
    tasks.push({ text: introText('music', options.language), language: options.language, style: 'game-show' });
  }

  for (const question of questions) {
    if (!question) continue;
    if (!question.media && question.question) {
      tasks.push({ text: question.question, language: question.language, style: 'game-show' });
    }
    const answer = question.correct_answer ?? question.correctAnswer;
    if (answer != null) {
      tasks.push({ text: formatRevealText(answer, question.language), language: question.language, style: 'game-show-reveal' });
    }
  }

  for (const task of tasks) notePrepared(task.text);

  let cursor = 0;
  let stopped = false;

  async function runTask(task) {
    let attempt = 0;
    while (attempt <= maxRetries && !stopped) {
      const result = await getNarration(task.text, { style: task.style, language: task.language });
      if (result.ok) return;
      if (isPermanentError(result.error)) { stopped = true; return; }
      if (!isTemporaryError(result.error)) return; // Skip this text, keep preparing the rest.
      attempt++;
      if (attempt <= maxRetries && !stopped) {
        await sleep(retryDelayMs);
      }
    }
  }

  async function worker() {
    while (!stopped) {
      const idx = cursor++;
      if (idx >= tasks.length) return;
      await runTask(tasks[idx]);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker());
  await Promise.all(workers);
  // Last, so they never take the quota from a question. The call that a start waits for has one question.
  if (!stopped && questions.length >= COMMENTS_FROM) await prepareComments(options.language);
}

const COMMENTS_FROM = 3;   // questions; a shorter game has nothing to comment on

/** The missing host comments of one language, one at a time. The first refusal ends it until the next game. */
async function prepareComments(language) {
  try {
    for (const text of Object.values(hostComments(language))) {
      const result = await getNarration(text, { style: 'game-show', language, prepareComment: true });
      if (!result.ok && result.error?.code !== 'NO_AUDIO') return;
    }
  } catch { /* the show goes on without them */ }
}
