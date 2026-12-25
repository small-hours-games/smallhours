import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// convert(voiceId, body) stands in for the ElevenLabs API; other requests go to the basic voice.
const convert = vi.fn();
const fakeFetch = async (url, init) => {
  const voiceId = /elevenlabs\.io\/v1\/text-to-speech\/([^?]+)/.exec(url)?.[1];
  return voiceId ? convert(voiceId, JSON.parse(init.body)) : new Response('basic');
};
vi.mock('node:fs/promises', () => ({ access: vi.fn(), mkdir: vi.fn(), writeFile: vi.fn() }));
vi.mock('../../src/fetcher/gemini-tts.js', () => ({ synthesizeSpeech: vi.fn() }));

const question = { question: 'Which [real] band?', correct_answer: 'ABBA' };
const spoken = () => convert.mock.calls.map(c => c[1].text);
const refusal = (statusCode, status) => new Response(JSON.stringify({ detail: { status } }), { status: statusCode });
let fs, gemini, voice;

beforeEach(async () => {
  vi.resetModules();   // the rest period and the prepared lines live in the module
  vi.clearAllMocks();
  process.env.ELEVENLABS_API_KEY = 'test';
  process.env.GEMINI_API_KEY = 'test';
  vi.stubGlobal('fetch', fakeFetch);
  fs = await import('node:fs/promises');
  gemini = (await import('../../src/fetcher/gemini-tts.js')).synthesizeSpeech;
  voice = await import('../../src/fetcher/cached-narration.js');
  fs.access.mockRejectedValue(new Error('missing'));
  convert.mockReset().mockImplementation(async () => new Response('mp3'));
  gemini.mockReset().mockResolvedValue({ ok: true, audioData: Buffer.from('wav') });
});
afterEach(() => {
  for (const key of ['ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_ID', 'GEMINI_API_KEY']) delete process.env[key];
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('ElevenLabs quiz voice', () => {
  it('speaks the intro, question and answer of a game, each saved once as MP3', async () => {
    await voice.warmQuizNarration([question], { concurrency: 1 });
    expect(spoken()).toEqual([
      '[enthusiastic] ' + voice.QUIZ_INTRO_TEXT, '[enthusiastic] Which (real) band?', '[excited] The answer is... ABBA!',
    ]);
    expect(convert.mock.calls[0][1].model_id).toBe('eleven_v4');
    expect(fs.writeFile.mock.calls.every(([file, data]) => file.endsWith('.mp3') && String(data) === 'mp3')).toBe(true);
    expect(gemini).not.toHaveBeenCalled();
    expect(voice.getVoiceStatus()).toMatchObject({ voice: 'elevenlabs', problem: null });
  });

  it('speaks the Music Quiz intro and answers, not the question', async () => {
    await voice.warmQuizNarration([{ ...question, media: {} }], { concurrency: 1 });
    expect(spoken()).toEqual(['[enthusiastic] ' + voice.MUSIC_QUIZ_INTRO_TEXT, '[excited] The answer is... ABBA!']);
  });

  it('spends no credits on text that no game prepared, or without a host style', async () => {
    await voice.getNarration('Any text from the internet', { style: 'game-show' });
    await voice.getNarration(voice.QUIZ_INTRO_TEXT);
    expect(convert).not.toHaveBeenCalled();
    expect(gemini).toHaveBeenCalledTimes(2);
  });

  it('reuses a saved clip, and shares one request between callers', async () => {
    await Promise.all([1, 2].map(() => voice.getNarration(voice.QUIZ_INTRO_TEXT, { style: 'game-show' })));
    expect(convert).toHaveBeenCalledTimes(1);
    fs.access.mockResolvedValue(undefined);
    expect(await voice.getNarration(voice.QUIZ_INTRO_TEXT, { style: 'game-show' })).toMatchObject({ cached: true });
    expect(convert).toHaveBeenCalledTimes(1);
  });

  it('lets Google speak when the credits run out, and asks again after half an hour', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    convert.mockImplementation(async () => refusal(401, 'quota_exceeded'));
    await voice.warmQuizNarration([question], { concurrency: 1 });
    expect(convert).toHaveBeenCalledTimes(1);
    expect(gemini).toHaveBeenCalledTimes(3);
    expect(voice.getVoiceStatus()).toMatchObject({ voice: 'google', problem: 'The ElevenLabs account is out of credits.' });
    convert.mockImplementation(async () => new Response('mp3'));
    vi.setSystemTime(Date.now() + 31 * 60_000);
    await voice.getNarration(voice.QUIZ_INTRO_TEXT, { style: 'game-show' });
    expect(voice.getVoiceStatus()).toMatchObject({ voice: 'elevenlabs', problem: null });
  });

  it('uses the basic voice when ElevenLabs refuses and there is no Google key', async () => {
    delete process.env.GEMINI_API_KEY;
    gemini.mockResolvedValue({ ok: false, error: { code: 'NO_API_KEY', message: 'none' } });
    convert.mockImplementation(async () => refusal(401, 'invalid_api_key'));
    expect(await voice.getNarration(voice.QUIZ_INTRO_TEXT, { style: 'game-show' })).toMatchObject({ ok: true, fallback: true });
    expect(voice.getVoiceStatus().problem).toContain('ElevenLabs does not accept');
  });

  it('the admin test asks again at once, saves nothing, and a new voice gets new clips', async () => {
    convert.mockResolvedValueOnce(refusal(500));
    expect(await voice.testVoice()).toMatchObject({ voice: 'google' });
    expect(await voice.testVoice()).toMatchObject({ voice: 'elevenlabs', problem: null });
    expect(fs.writeFile).not.toHaveBeenCalled();
    const first = await voice.getNarration(voice.QUIZ_INTRO_TEXT, { style: 'game-show' });
    process.env.ELEVENLABS_VOICE_ID = 'other';
    const second = await voice.getNarration(voice.QUIZ_INTRO_TEXT, { style: 'game-show' });
    expect(second.id).not.toBe(first.id);
    expect(convert.mock.calls.at(-1)[0]).toBe('other');
  });
});
