import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.mock('node:fs/promises', () => ({ access: vi.fn(), mkdir: vi.fn(), writeFile: vi.fn() }));
vi.mock('../../src/fetcher/gemini-tts.js', () => ({ synthesizeSpeech: vi.fn() }));
import { access, writeFile } from 'node:fs/promises';
import { synthesizeSpeech } from '../../src/fetcher/gemini-tts.js';
import { getNarration, warmQuizNarration, getVoiceStatus, testVoice, hostComments, synthesizeFallbackSpeech } from '../../src/fetcher/cached-narration.js';
beforeEach(() => {
  vi.clearAllMocks();
  access.mockRejectedValue(new Error('missing'));
  synthesizeSpeech.mockResolvedValue({ ok: true, audioData: Buffer.from('wav') });
});
describe('Cached host narration', () => {
  it('reuses existing clips without calling the speech provider', async () => {
    access.mockResolvedValue(undefined);
    expect(await getNarration('Cached', { style: 'game-show' })).toMatchObject({ ok: true, cached: true });
    expect(synthesizeSpeech).not.toHaveBeenCalled();
  });
  it('shares concurrent generation and separates delivery profiles', async () => {
    const [a, b] = await Promise.all([
      getNarration('Question?', { style: 'game-show' }), getNarration('Question?', { style: 'game-show' }),
    ]);
    expect(a.id).toBe(b.id);
    expect(synthesizeSpeech).toHaveBeenCalledTimes(1);
    expect(writeFile).toHaveBeenCalledTimes(1);
    const plain = await getNarration('Question?');
    expect(plain.id).not.toBe(a.id);
  });
  it('does not save failed generation', async () => {
    synthesizeSpeech.mockResolvedValue({ ok: false, error: { code: 'API_ERROR', message: 'Unavailable' } });
    const result = await getNarration('Failed question', { style: 'game-show' });
    expect(result.ok).toBe(false);
    expect(writeFile).not.toHaveBeenCalled();
  });
  it('falls back to server-side TTS caching when Gemini returns HTTP 429 quota error', async () => {
    synthesizeSpeech.mockResolvedValue({ ok: false, error: { code: 'API_ERROR', message: 'HTTP 429: RESOURCE_EXHAUSTED' } });
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => new Uint8Array([0x49, 0x44, 0x33, 0x04]).buffer,
    })));
    const result = await getNarration('Question 3 after quota?', { style: 'game-show' });
    expect(result.ok).toBe(true);
    expect(result.fallback).toBe(true);
    expect(writeFile).toHaveBeenCalledTimes(1);
    expect(writeFile.mock.calls[0][0]).toMatch(/\.mp3$/);
    vi.unstubAllGlobals();
  });

  describe('the fallback voice', () => {
    const notFoundWav = path => (String(path).endsWith('.mp3') ? Promise.resolve() : Promise.reject(new Error('missing')));

    it('is not used while Gemini works, even when an old fallback clip exists', async () => {
      access.mockImplementation(notFoundWav);
      const result = await getNarration('Quota is back', { style: 'game-show' });
      expect(result).toMatchObject({ ok: true, cached: false });
      expect(result.fallback).toBeUndefined();
      expect(writeFile.mock.calls[0][0]).toMatch(/\.wav$/);
    });

    describe('when the service stalls', () => {
      afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

      it('sends an abort signal with the request', async () => {
        const fetchStub = vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2]).buffer }));
        vi.stubGlobal('fetch', fetchStub);
        expect((await synthesizeFallbackSpeech('Hello')).ok).toBe(true);
        expect(fetchStub.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
      });

      it('returns FALLBACK_NETWORK_ERROR when the request is aborted', async () => {
        const controller = new AbortController();
        const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
        vi.stubGlobal('fetch', vi.fn((url, { signal }) => new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason));
        })));
        const speech = synthesizeFallbackSpeech('Hello');
        controller.abort();
        expect(await speech).toMatchObject({ ok: false, error: { code: 'FALLBACK_NETWORK_ERROR' } });
        expect(timeout).toHaveBeenCalledWith(10_000);
      });
    });

    it('reuses a stored fallback clip while the quota is out', async () => {
      access.mockImplementation(notFoundWav);
      synthesizeSpeech.mockResolvedValue({ ok: false, error: { code: 'API_ERROR', message: 'HTTP 429: quota' } });
      expect(await getNarration('Still out', { style: 'game-show' })).toMatchObject({ ok: true, cached: true, fallback: true });
      expect(writeFile).not.toHaveBeenCalled();
    });
  });

  describe('out of prepaid credit (HTTP 402)', () => {
    const noCredit = { ok: false, error: { code: 'API_ERROR', message: 'HTTP 402: Your prepayment credits are depleted' } };
    beforeEach(() => {
      process.env.GEMINI_API_KEY = 'test';
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2]).buffer })));
    });
    afterEach(() => { delete process.env.GEMINI_API_KEY; vi.unstubAllGlobals(); });

    it('uses the backup voice, says why, and returns to Google when there is credit', async () => {
      synthesizeSpeech.mockResolvedValue(noCredit);
      expect(await getNarration('No credit?', { style: 'game-show' })).toMatchObject({ ok: true, fallback: true });
      expect(getVoiceStatus()).toMatchObject({ voice: 'basic', problem: expect.stringContaining('out of credit') });
      synthesizeSpeech.mockResolvedValue({ ok: true, audioData: Buffer.from('wav') });
      expect((await getNarration('No credit?', { style: 'game-show' })).fallback).toBeUndefined();
      expect(getVoiceStatus()).toMatchObject({ voice: 'google', problem: null });
    });

    it('still prepares every question of the game, asking Google once per text', async () => {
      synthesizeSpeech.mockResolvedValue(noCredit);
      await warmQuizNarration([{ question: 'Q1?', correct_answer: 'A1' }, { question: 'Q2?', correct_answer: 'A2' }], { retryDelayMs: 0 });
      expect(synthesizeSpeech).toHaveBeenCalledTimes(5);
    });

    it('the admin test saves nothing and never shows the raw reply', async () => {
      synthesizeSpeech.mockResolvedValue(noCredit);
      expect(await testVoice()).toMatchObject({ voice: 'basic' });
      expect(JSON.stringify(getVoiceStatus())).not.toContain('prepayment');
      expect(writeFile).not.toHaveBeenCalled();
    });
  });

  describe('warmQuizNarration', () => {
    const questions = [{ question: 'Q1?', correct_answer: 'A1' }, { question: 'Q2?', correct_answer: 'A2' }];
    const texts = () => synthesizeSpeech.mock.calls.map(c => c[0]);
    const calls = () => synthesizeSpeech.mock.calls.map(([text, opts]) => ({ text, style: opts?.style }));
    beforeEach(() => { process.env.GEMINI_API_KEY = 'test'; });
    afterEach(() => { delete process.env.GEMINI_API_KEY; });

    it('keeps preparing the rest after one text fails and uses reveal style for answers', async () => {
      synthesizeSpeech.mockImplementation(async text => (text === 'Q1?'
        ? { ok: false, error: { code: 'NETWORK_ERROR', message: 'reset' } }
        : { ok: true, audioData: Buffer.from('wav') }));
      await warmQuizNarration(questions, { retryDelayMs: 0 });
      expect(calls()).toEqual(expect.arrayContaining([
        { text: 'The answer is... A1!', style: 'game-show-reveal' },
        { text: 'Q2?', style: 'game-show' },
        { text: 'The answer is... A2!', style: 'game-show-reveal' },
      ]));
    });

    it('tries again when a reply has no audio', async () => {
      synthesizeSpeech.mockImplementation(async text => {
        if (text === 'Q1?' && texts().filter(t => t === 'Q1?').length === 1) {
          return { ok: false, error: { code: 'NO_AUDIO', message: 'none' } };
        }
        return { ok: true, audioData: Buffer.from('wav') };
      });
      await warmQuizNarration(questions.slice(0, 1), { retryDelayMs: 0 });
      expect(texts().filter(t => t === 'Q1?')).toHaveLength(2);
    });

    it('stops when the key is rejected', async () => {
      synthesizeSpeech.mockResolvedValueOnce({ ok: true, audioData: Buffer.from('wav') })
        .mockResolvedValue({ ok: false, error: { code: 'API_ERROR', message: 'HTTP 401: bad key' } });
      await warmQuizNarration(questions, { retryDelayMs: 0, concurrency: 1 });
      expect(texts()).toHaveLength(2);
    });

    it('warms Music Quiz intro and reveal narration (skipping question prompts) for media questions', async () => {
      const musicQuestions = [
        { id: 'dz_1', question: 'Who is the artist?', correct_answer: 'Daft Punk', media: { preview: 'https://cdn.example/1.mp3' } },
        { id: 'dz_2', question: "What's the song called?", correct_answer: 'Get Lucky', media: { preview: 'https://cdn.example/2.mp3' } },
      ];
      await warmQuizNarration(musicQuestions, { retryDelayMs: 0, concurrency: 1 });
      expect(calls()).toEqual([
        { text: 'Welcome to the Small Hours Music Quiz! Listen closely... 3, 2, 1!', style: 'game-show' },
        { text: 'The answer is... Daft Punk!', style: 'game-show-reveal' },
        { text: 'The answer is... Get Lucky!', style: 'game-show-reveal' },
      ]);
    });
  });

  describe('host comments', () => {
    const three = [1, 2, 3].map(n => ({ question: `Q${n}?`, correct_answer: `A${n}` }));
    const texts = () => synthesizeSpeech.mock.calls.map(c => c[0]);
    const lines = language => Object.values(hostComments(language));
    beforeEach(() => { process.env.GEMINI_API_KEY = 'test'; });
    afterEach(() => { delete process.env.GEMINI_API_KEY; vi.unstubAllGlobals(); });

    it('are made after every clip of the questions, in the language of the game only', async () => {
      await warmQuizNarration(three, { retryDelayMs: 0, language: 'sv' });
      expect(texts().slice(0, 7)).toEqual(expect.arrayContaining(['Q1?', 'Q2?', 'Q3?']));
      expect(texts().slice(7)).toEqual(lines('sv'));
    });

    it('are left out of the call that a start waits for', async () => {
      await warmQuizNarration(three.slice(0, 1), { maxRetries: 0 });
      expect(texts().some(t => lines('en').includes(t))).toBe(false);
    });

    it('cost nothing the next time, and little: under 250 characters a language', async () => {
      access.mockResolvedValue(undefined);
      await warmQuizNarration(three, { retryDelayMs: 0 });
      expect(synthesizeSpeech).not.toHaveBeenCalled();
      for (const language of ['en', 'sv']) {
        expect(lines(language).join('').length).toBeLessThan(250);
        expect(lines(language).join('')).not.toContain('!');
      }
    });

    it('stop at the first refusal and never use the basic voice', async () => {
      const fetcher = vi.fn();
      vi.stubGlobal('fetch', fetcher);
      const refused = { ok: false, error: { code: 'API_ERROR', message: 'HTTP 429: quota' } };
      synthesizeSpeech.mockImplementation(async text => (lines('en').includes(text) ? refused : { ok: true, audioData: Buffer.from('wav') }));
      await expect(warmQuizNarration(three, { retryDelayMs: 0 })).resolves.toBeUndefined();
      expect(texts().filter(t => lines('en').includes(t))).toHaveLength(1);
      expect(fetcher).not.toHaveBeenCalled();
      expect(getVoiceStatus()).toMatchObject({ voice: 'google', problem: null });
    });

    it('swallow a disk that is full', async () => {
      writeFile.mockRejectedValue(new Error('ENOSPC'));
      await expect(warmQuizNarration(three, { retryDelayMs: 0, maxRetries: 0 })).resolves.toBeUndefined();
      writeFile.mockResolvedValue(undefined);
    });

    it('are never made because a TV asks, only read from disk', async () => {
      const line = hostComments('en').streak;
      expect(await getNarration(line, { style: 'game-show' })).toMatchObject({ ok: false, error: { code: 'NOT_READY' } });
      expect(synthesizeSpeech).not.toHaveBeenCalled();
      const made = await getNarration(line, { style: 'game-show', prepareComment: true });
      access.mockResolvedValue(undefined);
      expect(await getNarration(line, { style: 'game-show' })).toMatchObject({ ok: true, cached: true, id: made.id });
    });

    it('may be spoken by ElevenLabs, which then saves the clip the TV gets', async () => {
      process.env.ELEVENLABS_API_KEY = 'test';
      vi.stubGlobal('fetch', vi.fn(async () => new Response('mp3')));
      const made = await getNarration(hostComments('sv').leader, { style: 'game-show', prepareComment: true });
      expect(synthesizeSpeech).not.toHaveBeenCalled();
      access.mockImplementation(async file => { if (!String(file).endsWith('.mp3')) throw new Error('missing'); });
      expect(await getNarration(hostComments('sv').leader, { style: 'game-show' })).toMatchObject({ ok: true, id: made.id });
      delete process.env.ELEVENLABS_API_KEY;
    });
  });
});
