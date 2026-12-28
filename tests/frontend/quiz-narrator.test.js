import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { hostComments } from '../../src/fetcher/cached-narration.js';
const source = readFileSync(new URL('../../games/quiz-trivia/client/lib/quiz-narrator.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const question = { phase: 'question', timeLeft: 15, question: { id: 'q1', text: 'Question?' } };
function setup(fetcher = vi.fn(async () => ({ ok: true, json: async () => ({ url: '/voice.wav' }) })), playClip = () => Promise.resolve(), clipDuration, extra = {}) {
  const clips = [];
  const browserSpeech = { speak: vi.fn(), cancel: vi.fn(), getVoices: () => [{ name: 'Daniel', lang: 'en-GB' }] };
  const context = { speechSynthesis: browserSpeech, SpeechSynthesisUtterance: function(text) { this.text = text; }, Date, fetch: fetcher, Audio: function(url) {
    const clip = { url, play: vi.fn(playClip), pause: vi.fn(), duration: clipDuration };
    clips.push(clip); return clip;
  } };
  Object.assign(context, extra);
  runInNewContext(source, context);
  const speaking = [];
  return { context, narrator: context.createQuizNarrator(on => speaking.push(on)), clips, fetcher, browserSpeech, speaking };
}
describe('TV game-show narration', () => {
  it('plays a prepared intro at once, without waiting for the network', async () => {
    const { narrator, clips, fetcher } = setup(undefined, undefined, 6.5);
    narrator.prepareIntro();
    narrator.prepareIntro();
    await settle();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(clips).toHaveLength(1);
    narrator.sync({ phase: 'countdown', timeLeft: 5, gameType: 'quiz' });
    expect(clips[0].play).toHaveBeenCalledTimes(1); // same tick, no await
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(clips[0].playbackRate).toBeGreaterThan(1.15);
  });

  it('rewinds the prepared intro for the next game', async () => {
    const { narrator, clips } = setup();
    narrator.prepareIntro();
    await settle();
    narrator.sync({ phase: 'countdown', timeLeft: 5, gameType: 'quiz' });
    clips[0].currentTime = 3;
    narrator.stop();
    narrator.sync({ phase: 'countdown', timeLeft: 5, gameType: 'quiz' });
    expect(clips[0].currentTime).toBe(0);
    expect(clips[0].play).toHaveBeenCalledTimes(2);
  });

  it('still fetches the intro when preparing it failed', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true, json: async () => ({ url: '/voice.wav' }) });
    const { narrator, clips } = setup(fetcher);
    narrator.prepareIntro();
    await settle();
    narrator.sync({ phase: 'countdown', timeLeft: 5, gameType: 'quiz' });
    await settle();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(clips[0].play).toHaveBeenCalled();
  });

  describe('fitting the intro and covering for slow audio', () => {
    afterEach(() => vi.useRealTimers());
    const intro = { phase: 'countdown', timeLeft: 5, gameType: 'quiz' };
    const never = () => new Promise(() => {});

    it('fits the intro to its real length, once that is known', async () => {
      const { narrator, clips } = setup();
      narrator.sync(intro);
      await settle();
      expect(clips[0].playbackRate).toBe(1);
      clips[0].duration = 7;
      clips[0].onloadedmetadata();
      expect(clips[0].playbackRate).toBeCloseTo(7 / 4.75, 1);
    });

    it('never slows a short intro or speeds a long one past 1.6', async () => {
      const short = setup(undefined, undefined, 2);
      short.narrator.sync(intro);
      await settle();
      expect(short.clips[0].playbackRate).toBe(1);
      const long = setup(undefined, undefined, 30);
      long.narrator.sync(intro);
      await settle();
      expect(long.clips[0].playbackRate).toBe(1.6);
    });

    it('lets the intro play to the end of the countdown without a cut-off timer', async () => {
      vi.useFakeTimers();
      const { narrator, clips } = setup(undefined, undefined, 5, { setTimeout, clearTimeout });
      narrator.sync(intro);
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(6000);
      expect(clips[0].pause).not.toHaveBeenCalled();
    });

    it('reads with the browser voice when a clip is too slow, and ignores the late clip', async () => {
      vi.useFakeTimers();
      let answer;
      const fetcher = vi.fn(() => new Promise(resolve => { answer = resolve; }));
      const { narrator, clips, browserSpeech } = setup(fetcher, undefined, undefined, { setTimeout, clearTimeout });
      narrator.sync(question);
      await vi.advanceTimersByTimeAsync(2999);
      expect(browserSpeech.speak).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(browserSpeech.speak).toHaveBeenCalledTimes(1);
      answer({ ok: true, json: async () => ({ url: '/voice.wav' }) });
      await vi.advanceTimersByTimeAsync(0);
      expect(clips).toHaveLength(0);
    });

    it('does not start the browser voice when the clip arrives in time', async () => {
      vi.useFakeTimers();
      const { narrator, clips, browserSpeech } = setup(undefined, undefined, undefined, { setTimeout, clearTimeout });
      narrator.sync(question);
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(5000);
      expect(clips).toHaveLength(1);
      expect(browserSpeech.speak).not.toHaveBeenCalled();
    });

    it('waits for the clip when the device has no browser voices', async () => {
      vi.useFakeTimers();
      let answer;
      const fetcher = vi.fn(() => new Promise(resolve => { answer = resolve; }));
      const { narrator, clips, browserSpeech } = setup(fetcher, undefined, undefined, { setTimeout, clearTimeout });
      browserSpeech.getVoices = () => [];
      narrator.sync(question);
      await vi.advanceTimersByTimeAsync(5000);
      answer({ ok: true, json: async () => ({ url: '/voice.wav' }) });
      await vi.advanceTimersByTimeAsync(0);
      expect(clips).toHaveLength(1);
      expect(browserSpeech.speak).not.toHaveBeenCalled();
    });

    it('does not read over a new phase after waiting', async () => {
      vi.useFakeTimers();
      const { narrator, browserSpeech } = setup(never, undefined, undefined, { setTimeout, clearTimeout });
      narrator.sync(question);
      narrator.sync({ phase: 'lobby' });
      await vi.advanceTimersByTimeAsync(5000);
      expect(browserSpeech.speak).not.toHaveBeenCalled();
    });
  });

  it('says when the voice speaks and when it has finished', async () => {
    const { narrator, clips, speaking } = setup();
    narrator.sync(question);
    await settle();
    expect(speaking.at(-1)).toBe(true);
    clips[0].onended();
    expect(speaking.at(-1)).toBe(false);
  });

  it('ends the speaking state when a new phase cuts the voice off', async () => {
    const { narrator, speaking } = setup();
    narrator.sync(question);
    await settle();
    narrator.sync({ phase: 'lobby' });
    expect(speaking.at(-1)).toBe(false);
  });

  it('does not count blocked autoplay as speaking until a gesture starts it', async () => {
    const { narrator, clips, speaking } = setup(undefined, () => Promise.reject(new Error('blocked')));
    narrator.sync(question);
    await settle();
    expect(speaking.at(-1)).toBe(false);
    clips[0].play = vi.fn(() => Promise.resolve());
    await narrator.retry();
    expect(speaking.at(-1)).toBe(true);
  });

  it('reports the browser voice too', async () => {
    const { narrator, browserSpeech, speaking } = setup(vi.fn(async () => ({ ok: false })));
    narrator.sync(question);
    await settle();
    const utterance = browserSpeech.speak.mock.calls[0][0];
    utterance.onstart();
    expect(speaking.at(-1)).toBe(true);
    utterance.onend();
    expect(speaking.at(-1)).toBe(false);
  });

  it('narrates countdown introduction and scales playbackRate to finish right as Question 1 starts', async () => {
    const { narrator, clips, fetcher } = setup(undefined, undefined, 7.5);
    narrator.sync({ phase: 'countdown', timeLeft: 5, gameType: 'quiz' });
    await settle();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({
      text: 'Welcome to the Small Hours Quiz Challenge! Here we go... 3, 2, 1!',
      style: 'game-show',
    });
    expect(clips[0].playbackRate).toBeGreaterThan(1.15);
    expect(clips[0].playbackRate).toBeLessThanOrEqual(1.6);
    // Transitioning to question 1 immediately stops the intro clip
    narrator.sync(question);
    expect(clips[0].pause).toHaveBeenCalled();
  });

  it('narrates a dedicated Music Quiz countdown intro while keeping music questions silent', async () => {
    const { narrator, clips, fetcher } = setup(undefined, undefined, 4);
    narrator.sync({ phase: 'countdown', timeLeft: 5, gameType: 'music-quiz' });
    await settle();
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({
      text: 'Welcome to the Small Hours Music Quiz! Listen closely... 3, 2, 1!',
      style: 'game-show',
    });
    narrator.sync({ phase: 'question', timeLeft: 20, gameType: 'music-quiz', question: { id: 'dz_1', text: 'Who is the artist?', media: { preview: 'song.mp3' } } });
    expect(clips[0].pause).toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('reads once per phase and uses reveal style when cancelling the question at reveal', async () => {
    const { narrator, clips, fetcher } = setup();
    narrator.sync(question);
    narrator.sync(question);
    await settle();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ text: 'Question?', style: 'game-show' });
    expect(clips[0].playbackRate).toBe(1);
    narrator.sync({ ...question, phase: 'reveal', correctAnswer: 'Paris' });
    expect(clips[0].pause).toHaveBeenCalled();
    await settle();
    expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({
      text: 'The answer is... Paris!',
      style: 'game-show-reveal',
    });
    narrator.stop();
    expect(clips[1].pause).toHaveBeenCalled();
  });
  it('drops late responses after a phase changes', async () => {
    let resolve;
    const { narrator, clips } = setup(() => new Promise(r => { resolve = r; }));
    narrator.sync(question);
    narrator.sync({ phase: 'between' });
    resolve({ ok: true, json: async () => ({ url: '/late.wav' }) });
    await settle();
    expect(clips).toHaveLength(0);
  });
  it('honors mute and leaves music questions free of narration', async () => {
    const { narrator, fetcher, clips } = setup();
    narrator.setMuted(true);
    narrator.sync(question);
    expect(fetcher).not.toHaveBeenCalled();
    narrator.setMuted(false);
    narrator.sync({ ...question, question: { ...question.question, id: 'q2', media: { preview: 'song' } } });
    expect(fetcher).not.toHaveBeenCalled();
    narrator.sync({ ...question, question: { ...question.question, id: 'q3' } });
    await settle();
    narrator.setMuted(true);
    expect(clips[0].pause).toHaveBeenCalled();
  });
});


it('uses the browser host voice when Gemini is unavailable, retries /api/tts on next phase, and honors mute', async () => {
  const { narrator, fetcher, browserSpeech } = setup(vi.fn(async () => ({ ok: false })));
  narrator.sync(question);
  await settle();
  expect(browserSpeech.speak).toHaveBeenCalledTimes(1);
  expect(browserSpeech.speak.mock.calls[0][0].text).toBe('Question?');
  expect(browserSpeech.speak.mock.calls[0][0].rate).toBe(1.02);
  expect(browserSpeech.speak.mock.calls[0][0].pitch).toBe(0.94);
  narrator.sync({ ...question, phase: 'reveal', correctAnswer: 'Mars' });
  expect(browserSpeech.cancel).toHaveBeenCalled();
  await settle();
  expect(browserSpeech.speak.mock.calls[1][0].text).toBe('The answer is... Mars!');
  expect(fetcher).toHaveBeenCalledTimes(2);
  narrator.setMuted(true);
  expect(browserSpeech.cancel).toHaveBeenCalledTimes(2);
});

describe('The host comments', () => {
  const { pickQuizComment: pick } = setup().context;
  const scores = { a: 900, b: 500, c: 100 };
  const reveal = {
    phase: 'reveal', timeLeft: 7, currentQuestion: 4, totalQuestions: 10, correctAnswer: 'Mars', question: { id: 'q5', text: 'Q?' },
    scores, places: { a: 1, b: 2, c: 3 }, previousPlaces: { a: 1, b: 2, c: 3 }, streaks: { a: 1, b: 1, c: 0 }, answered: ['a', 'b', 'c'],
    correctPlayers: ['a', 'b'], roundResults: { a: { seconds: 6 }, b: { seconds: 8 } },
  };
  const between = { ...reveal, phase: 'between', timeLeft: 5, currentQuestion: 4, question: undefined, correctPlayers: undefined };

  it('has the same lines as the server, in both languages', () => {
    const lines = runInNewContext(source + '\nJSON.stringify(QUIZ_COMMENTS)', { Date });
    expect(JSON.parse(lines)).toEqual({ en: hostComments('en'), sv: hostComments('sv') });
  });

  it.each([
    ['nothing special', {}, null],
    ['three in a row', { streaks: { a: 3, b: 1, c: 0 } }, 'streak'],
    ['four in a row is no news', { streaks: { a: 4, b: 1, c: 0 } }, null],
    ['one of three knew it', { correctPlayers: ['b'] }, 'alone'],
    ['nobody knew it', { correctPlayers: [] }, 'nobody'],
    ['nobody even answered', { correctPlayers: [], answered: [] }, null],
    ['a quick right answer', { roundResults: { a: { seconds: 1.8 }, b: { seconds: 9 } } }, 'fast'],
    ['quick only because of Freeze', { roundResults: { a: { seconds: 1.8 } }, powerupsUsed: { a: ['freeze'] } }, null],
    ['everyone was right', { correctPlayers: ['a', 'b', 'c'] }, 'everyone'],
    ['everyone still playing was right', { out: ['c'] }, 'everyone'],
    ['two players, one right', { scores: { a: 1, b: 0 }, correctPlayers: ['a'] }, null],
    ['alone at home, right', { scores: { a: 1 }, correctPlayers: ['a'] }, null],
    ['alone at home, wrong', { scores: { a: 1 }, correctPlayers: [] }, null],
    ['no streaks in a pot game', { classic: true, streaks: { a: 3 } }, null],
  ])('at the reveal: %s', (_, change, line) => expect(pick({ ...reveal, ...change })).toBe(line));

  it.each([
    ['nothing special', {}, null],
    ['a new leader', { previousPlaces: { a: 2, b: 1, c: 3 } }, 'leader'],
    ['two share the lead', { places: { a: 1, b: 1, c: 3 }, previousPlaces: { a: 2, b: 1, c: 3 } }, null],
    ['halfway', { currentQuestion: 5 }, 'halfway'],
    ['close at the top', { scores: { a: 900, b: 800, c: 0 } }, 'close'],
    ['not close at nought', { scores: { a: 0, b: 0 } }, null],
    ['the last one', { currentQuestion: 9, finalQuestion: true }, 'lastDouble'],
    ['the last one of a pot game', { currentQuestion: 9, classic: true }, 'last'],
    ['never double in a pot game', { currentQuestion: 9, classic: true, finalQuestion: true }, 'last'],
  ])('between: %s', (_, change, line) => expect(pick({ ...between, ...change })).toBe(line));

  it('tells the race at the reveal when no standings follow, and only then', () => {
    const leader = { ...reveal, previousPlaces: { a: 2, b: 1, c: 3 } };
    expect(pick(leader)).toBe(null);
    expect(pick({ ...leader, straightOn: true })).toBe('leader');
    expect(pick({ ...reveal, straightOn: true, scores: { a: 900, b: 800, c: 0 } })).toBe('close');
  });

  it('announces a winner only when there is one', () => {
    const end = { phase: 'finished', scores, winner: 'a' };
    expect(pick(end)).toBe('winner');
    expect(pick({ ...end, scores: { a: 5, b: 5 } })).toBe(null);
    expect(pick({ ...end, scores: { a: 5 } })).toBe(null);
    expect(pick({ ...end, surrenderedBy: 'b' })).toBe(null);
  });

  it('rests a question after a comment, does not repeat a line soon, but always calls the last question', () => {
    const all = { ...reveal, correctPlayers: ['a', 'b', 'c'] };
    expect(pick(all, { fast: 3 })).toBe(null);
    expect(pick(all, { fast: 2 })).toBe('everyone');
    expect(pick(all, { everyone: 1 })).toBe(null);
    expect(pick({ ...between, currentQuestion: 5 }, { everyone: 4 })).toBe(null);
    expect(pick({ ...between, currentQuestion: 9, finalQuestion: true }, { everyone: 8 })).toBe('lastDouble');
  });

  it('survives any message', () => {
    for (const msg of [{}, { phase: 'reveal' }, { phase: 'between' }, { phase: 'finished' }, { phase: 'reveal', currentQuestion: 0, correctPlayers: [] }]) {
      expect(pick(msg)).toBe(null);
    }
  });

  describe('spoken', () => {
    afterEach(() => vi.useRealTimers());
    const good = { ok: true, json: async () => ({ url: '/voice.wav' }) };
    const textOf = call => JSON.parse(call[1].body).text;
    function show(fetcher = vi.fn(async (_, init) => ({ ok: true, json: async () => ({ url: JSON.parse(init.body).text }) })), duration = 1.5) {
      vi.useFakeTimers();
      const s = setup(fetcher, undefined, duration, { setTimeout, clearTimeout });
      s.played = () => s.clips.filter(c => c.play.mock.calls.length).map(c => c.url);
      return s;
    }
    const streak = { ...reveal, streaks: { a: 3 } };
    const answer = 'The answer is... Mars!';

    it('follows the answer, with the music kept low in between', async () => {
      const { narrator, clips, played, speaking } = show();
      narrator.sync(streak);
      await vi.advanceTimersByTimeAsync(2000);
      expect(played()).toEqual([answer]);
      clips.find(c => c.url === answer).onended();
      expect(speaking.at(-1)).toBe(true);
      await vi.advanceTimersByTimeAsync(300);
      expect(new Set(played())).toEqual(new Set([answer, 'Three in a row.']));
      narrator.sync({ ...streak, reactions: [{ n: 1 }] });
      clips.find(c => c.url === 'Three in a row.').onended();
      expect(speaking.at(-1)).toBe(false);
      await vi.advanceTimersByTimeAsync(3000);
      expect(clips.every(c => c.play.mock.calls.length <= 1)).toBe(true);
    });

    it('waits for the strip before it names a new leader', async () => {
      const { narrator, clips, played } = show();
      narrator.sync({ ...reveal, timeLeft: 7.5, straightOn: true, previousPlaces: { a: 2, b: 1, c: 3 } });
      await vi.advanceTimersByTimeAsync(2000);
      clips.find(c => c.url === answer).onended();
      await vi.advanceTimersByTimeAsync(3200);
      expect(played()).toEqual([answer]);
      await vi.advanceTimersByTimeAsync(300);
      expect(played()).toContain('New leader.');
    });

    it('is left out when it would run into the next phase', async () => {
      const { narrator, clips, played, speaking } = show();
      narrator.sync(streak);
      await vi.advanceTimersByTimeAsync(5000);
      clips.find(c => c.url === answer).onended();
      await vi.advanceTimersByTimeAsync(3000);
      expect(played()).toEqual([answer]);
      expect(speaking.at(-1)).toBe(false);
    });

    it('is left out when its clip is not there, and no other voice steps in', async () => {
      const { narrator, clips, played, browserSpeech } = show(vi.fn(async (_, init) =>
        (textOf([0, init]) === answer ? { ok: true, json: async () => ({ url: answer }) } : { ok: false })));
      narrator.sync(streak);
      await vi.advanceTimersByTimeAsync(1000);
      clips[0].onended();
      await vi.advanceTimersByTimeAsync(1000);
      narrator.sync({ ...between, currentQuestion: 9, finalQuestion: true });
      await vi.advanceTimersByTimeAsync(4000);
      expect(played()).toEqual([answer]);
      expect(browserSpeech.speak).not.toHaveBeenCalled();
    });

    it('comes from the browser voice when that read the answer', async () => {
      const { narrator, browserSpeech } = show(vi.fn(async () => ({ ok: false })));
      narrator.sync(streak);
      await vi.advanceTimersByTimeAsync(0);
      browserSpeech.speak.mock.calls[0][0].onend();
      await vi.advanceTimersByTimeAsync(300);
      expect(browserSpeech.speak.mock.calls.map(c => c[0].text)).toEqual([answer, 'Three in a row.']);
    });

    it('says the last question between the two, loaded during the reveal before it', async () => {
      const { narrator, fetcher, played } = show();
      narrator.sync({ ...reveal, currentQuestion: 8, language: 'sv', question: { id: 'q9', language: 'sv' } });
      await vi.advanceTimersByTimeAsync(0);
      expect(fetcher.mock.calls.map(textOf)).toContain('Sista frågan. Den räknas dubbelt.');
      const asked = fetcher.mock.calls.length;
      narrator.sync({ ...between, currentQuestion: 9, finalQuestion: true, language: 'sv' });
      await vi.advanceTimersByTimeAsync(400);
      expect(played()).toContain('Sista frågan. Den räknas dubbelt.');
      expect(fetcher).toHaveBeenCalledTimes(asked);
    });

    it('stops a comment that waits when the next question comes, and when muted', async () => {
      const leader = { ...between, previousPlaces: { a: 2, b: 1, c: 3 } };
      const { narrator, played } = show();
      narrator.sync(leader);
      await vi.advanceTimersByTimeAsync(500);
      narrator.sync({ ...question, question: { id: 'm', media: {} } });
      await vi.advanceTimersByTimeAsync(4000);
      narrator.sync(leader);
      narrator.setMuted(true);
      await vi.advanceTimersByTimeAsync(4000);
      expect(played()).toEqual([]);
    });

    it('announces the winner once, though the message comes twice, and not on a page that opens then', async () => {
      const end = { phase: 'finished', scores, winner: 'a' };
      const { narrator, played, clips } = show();
      narrator.sync(end);
      await vi.advanceTimersByTimeAsync(2000);
      expect(clips).toHaveLength(0);
      narrator.stop();
      narrator.sync({ ...reveal, currentQuestion: 9 });
      narrator.sync({ phase: 'finished', scores, currentQuestion: 9 });   // as the server sends them: the first knows no winner
      narrator.sync(end);
      narrator.sync(end);
      await vi.advanceTimersByTimeAsync(2000);
      expect(played()).toEqual(['And the winner is...']);
      expect(clips.find(c => c.url === 'And the winner is...').play).toHaveBeenCalledTimes(1);
    });

    it('lets the question finish when everyone has answered, and starts nothing new', async () => {
      const locked = { ...question, phase: 'locked', timeLeft: 1 };
      const playing = show();
      playing.narrator.sync(question);
      await vi.advanceTimersByTimeAsync(100);
      playing.narrator.sync(locked);
      expect(playing.clips[0].pause).not.toHaveBeenCalled();
      expect(playing.clips[0].play).toHaveBeenCalledTimes(1);
      playing.narrator.sync({ ...question, phase: 'reveal', correctAnswer: 'Mars' });
      expect(playing.clips[0].pause).toHaveBeenCalled();
      let reply;
      const slow = show(vi.fn(() => new Promise(r => { reply = r; })));
      slow.narrator.sync(question);
      await vi.advanceTimersByTimeAsync(2900);
      slow.narrator.sync(locked);
      reply(good);
      await vi.advanceTimersByTimeAsync(900);
      expect(slow.clips).toHaveLength(0);
      expect(slow.browserSpeech.speak).not.toHaveBeenCalled();
    });

    it('speaks after about half of the questions at most in a whole game', async () => {
      const { narrator, played, clips } = show();
      let spoken = 0;
      for (let i = 0; i < 10; i++) {
        const q = { id: 'g' + i, text: 'Question ' + i };
        narrator.sync({ ...reveal, currentQuestion: i, correctPlayers: i % 3 ? ['a', 'b', 'c'] : ['b'], question: q, correctAnswer: 'x' + i });
        await vi.advanceTimersByTimeAsync(2000);
        clips.find(c => c.url.includes('x' + i)).onended();
        await vi.advanceTimersByTimeAsync(5000);
        if (i < 9) narrator.sync({ ...between, currentQuestion: i + 1, finalQuestion: i === 8 });
        await vi.advanceTimersByTimeAsync(5000);
      }
      clips.filter(c => !c.url.includes('answer')).forEach(c => { spoken += c.play.mock.calls.length; });
      expect(spoken).toBeGreaterThanOrEqual(3);
      expect(spoken).toBeLessThanOrEqual(6);
      expect(played().filter(u => u.startsWith('Last question'))).toHaveLength(1);
    });
  });
});
