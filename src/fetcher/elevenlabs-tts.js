// ElevenLabs speech for the quiz host. Needs ELEVENLABS_API_KEY; ELEVENLABS_VOICE_ID picks another voice.
// Plain fetch, not the SDK: loading that blocked the server for 2 s and took 178 MB (2026-12-25).
const MODEL = 'eleven_v4';
const DEFAULT_VOICE_ID = 'JBFqnCBsd6RMkjVDRZzb';   // George: warm, deep, British; works on the free plan
// Eleven v4 takes its delivery from a tag in front of the text. The tag is not read out.
const TAGS = { 'game-show': '[enthusiastic]', 'game-show-reveal': '[excited]' };

export const hasElevenLabs = () => Boolean(process.env.ELEVENLABS_API_KEY);
const voiceId = () => process.env.ELEVENLABS_VOICE_ID || DEFAULT_VOICE_ID;

/** Everything that changes how a clip sounds, for its cache key. */
export const elevenLabsProfile = style => ['elevenlabs-v1', MODEL, voiceId(), TAGS[style] || ''];

/** NO_CREDIT, REJECTED (key or voice) or BUSY. An empty account answers 401, like a wrong key. */
function errorCode(status, body) {
  if (/quota_exceeded/.test(body)) return 'NO_CREDIT';
  return status >= 400 && status < 500 && status !== 429 && status !== 408 ? 'REJECTED' : 'BUSY';
}

/**
 * @param {string} text
 * @param {{ style?: 'game-show' | 'game-show-reveal' }} [options]
 * @returns {Promise<{ok: true, audioData: Buffer, mimeType: string} | {ok: false, error: {code: string, message: string}}>}
 */
export async function synthesizeElevenLabs(text, { style } = {}) {
  if (!hasElevenLabs()) return { ok: false, error: { code: 'NO_API_KEY', message: 'ELEVENLABS_API_KEY not set' } };
  // Square brackets in a question would be taken as directions, not words.
  const words = String(text).replaceAll('[', '(').replaceAll(']', ')');
  try {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId())}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: TAGS[style] ? `${TAGS[style]} ${words}` : words,
        model_id: MODEL,
        voice_settings: { stability: 0.4, similarity_boost: 0.75 },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      return { ok: false, error: { code: errorCode(res.status, await res.text()), message: `ElevenLabs HTTP ${res.status}` } };
    }
    const audioData = Buffer.from(await res.arrayBuffer());
    if (!audioData.length) return { ok: false, error: { code: 'BUSY', message: 'No audio in the reply' } };
    return { ok: true, audioData, mimeType: 'audio/mpeg' };
  } catch {
    return { ok: false, error: { code: 'BUSY', message: 'ElevenLabs did not answer' } };
  }
}
