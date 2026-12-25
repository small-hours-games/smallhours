// Cache narration by transcript and delivery profile; share concurrent requests.
import { createHash } from 'node:crypto';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { synthesizeSpeech } from './gemini-tts.js';

const AUDIO_DIR = fileURLToPath(new URL('../../data/audio/', import.meta.url));
const pending = new Map();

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
  lastVoice = { voice, at: new Date().toISOString(), problem: error ? voiceProblem(error) : null };
}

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

/** { voice: 'google' | 'basic' | 'none', at, problem }, or voice null when nothing was spoken since the start. */
export function getVoiceStatus() {
  if (!process.env.GEMINI_API_KEY) return { voice: 'none', at: null, problem: voiceProblem({ code: 'NO_API_KEY' }) };
  return lastVoice || { voice: null, at: null, problem: null };
}

/** Ask Google for a short clip now. Nothing is saved. */
export async function testVoice() {
  const result = await synthesizeSpeech('Welcome to Smallhours.', { style: 'game-show' });
  if (result.ok) noteVoice('google');
  else noteVoice(isQuotaError(result.error) && (await synthesizeFallbackSpeech('Welcome to Smallhours.')).ok ? 'basic' : 'none', result.error);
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
export async function synthesizeFallbackSpeech(text) {
  try {
    const chunks = splitTextChunks(text, 180);
    if (!chunks.length) {
      return { ok: false, error: { code: 'EMPTY_TEXT', message: 'Empty text' } };
    }
    const buffers = [];
    for (const chunk of chunks) {
      const q = encodeURIComponent(chunk);
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en-GB&q=${q}`;
      const res = await fetch(url);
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

export async function getNarration(text, options = {}) {
  const id = createHash('sha256')
    .update(JSON.stringify(['narration-v4', options.voice || '', options.style || '', text]))
    .digest('hex');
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

    // Out of Gemini quota or credit: use the robotic fallback for now. It is only used after Gemini
    // has said no, so the real voice takes over as soon as the quota is back.
    if (isQuotaError(result.error)) {
      try { await access(mp3Path); noteVoice('basic', result.error); return { ok: true, id, cached: true, fallback: true }; } catch { /* make one */ }
      const fallback = await synthesizeFallbackSpeech(text);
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
export const QUIZ_INTRO_TEXT = 'Welcome to the Small Hours Quiz Challenge! Here we go... 3, 2, 1!';
export const MUSIC_QUIZ_INTRO_TEXT = 'Welcome to the Small Hours Music Quiz! Listen closely... 3, 2, 1!';
export const formatRevealText = (answer) => `The answer is... ${answer}!`;

// Start during game preparation so the opening countdown can hide generation time.
// Caches all questions and answers ahead of time so playback never cuts out mid-game.
export async function warmQuizNarration(questions, options = {}) {
  if (!process.env.GEMINI_API_KEY || !Array.isArray(questions)) return;
  const retryDelayMs = options.retryDelayMs ?? 1500;
  const maxRetries = options.maxRetries ?? 2;
  const concurrency = Math.max(1, options.concurrency ?? 2);

  const tasks = [];
  if (questions.some(q => q && !q.media)) {
    tasks.push({ text: QUIZ_INTRO_TEXT, style: 'game-show' });
  }
  if (questions.some(q => q && q.media)) {
    tasks.push({ text: MUSIC_QUIZ_INTRO_TEXT, style: 'game-show' });
  }

  for (const question of questions) {
    if (!question) continue;
    if (!question.media && question.question) {
      tasks.push({ text: question.question, style: 'game-show' });
    }
    const answer = question.correct_answer ?? question.correctAnswer;
    if (answer != null) {
      tasks.push({ text: formatRevealText(answer), style: 'game-show-reveal' });
    }
  }

  let cursor = 0;
  let stopped = false;

  async function runTask(task) {
    let attempt = 0;
    while (attempt <= maxRetries && !stopped) {
      const result = await getNarration(task.text, { style: task.style });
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
}
