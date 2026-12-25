import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  enrichQuestionsWithImages,
  answerTitleCandidates,
  isConcreteAnswer,
  isGenericImageUrl,
  isQuestionApproved,
} from '../../src/fetcher/cached-question-images.js';

const MINE = {
  id: 'otdb_mine',
  question: 'Located in Chile, El Teniente is the largest underground mine for what metal?',
  correct_answer: 'Copper',
  incorrect_answers: ['Iron', 'Nickel', 'Silver'],
  category: 'General Knowledge',
};

/** A fetch stub: Gemini answers with `reviews`, Wikipedia knows `pages` (title → image url). */
function stubNetwork({ reviews, pages = {} }) {
  return vi.fn(async (url) => {
    const u = String(url);
    if (u.includes('generativelanguage.googleapis.com')) {
      if (!reviews) return { ok: false, json: async () => ({}) };
      return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(reviews) }] } }] }) };
    }
    if (u.includes('en.wikipedia.org')) {
      // A search finds every page whose title holds the searched answer.
      const search = decodeURIComponent(u.match(/gsrsearch=([^&]*)/)?.[1] || '');
      const asked = search ? Object.keys(pages).filter(t => search.includes(t.split(' ')[0]))
        : decodeURIComponent(u.match(/titles=([^&]*)/)?.[1] || '').split('|');
      const found = Object.fromEntries(asked.filter(t => pages[t]).map((t, i) => [i, typeof pages[t] === 'string'
        ? { title: t, thumbnail: { source: pages[t] }, description: 'Metal', extract: 'A metal from mines.' }
        : { title: t, thumbnail: { source: 'https://upload.wikimedia.org/' + encodeURIComponent(t) + '.jpg' }, ...pages[t] }]));
      return { ok: true, json: async () => ({ query: { pages: found } }) };
    }
    throw new Error('Unexpected URL: ' + url);
  });
}

describe('Quiz extras: answer picture and quality review', () => {
  let tempDir;
  let cachePath;
  const origFetch = globalThis.fetch;
  const origKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'sh-qextras-'));
    cachePath = join(tempDir, 'question-extras.json');
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('pictures the answer, not just the question: the answer comes before the subject', () => {
    const titles = answerTitleCandidates(MINE).map(c => c.title);
    expect(titles[0]).toBe('Copper');
    expect(titles).toEqual(expect.arrayContaining(['El Teniente', 'Chile']));
    expect(answerTitleCandidates(MINE, 'Copper (metal)')[0]).toEqual({ title: 'Copper (metal)', role: 'ai' });
  });

  it('only pictures concrete answers, and falls back to the subject for numbers and phrases', () => {
    for (const a of ['Gorilla', 'Cherries', 'George Washington', 'Krypton']) expect(isConcreteAnswer(a), a).toBe(true);
    for (const a of ['1911', '17', '282 feet', 'Three', 'The presence or absence of a nucleus']) expect(isConcreteAnswer(a), a).toBe(false);
    const syllables = { question: 'How many syllables make up a "haiku"?', correct_answer: '17', incorrect_answers: [] };
    expect(answerTitleCandidates(syllables)).toEqual([{ title: 'haiku', role: 'subject' }]);
  });

  it('never uses Wikipedia furniture or category fillers as the picture', () => {
    expect(isGenericImageUrl('https://upload.wikimedia.org/x/960px-Wikipedia_and_Encyclop%C3%A6dia_Britannica.jpg')).toBe(true);
    expect(isGenericImageUrl('https://upload.wikimedia.org/x/Question_book-new.svg.png')).toBe(true);
    expect(isGenericImageUrl('https://upload.wikimedia.org/x/Gorilla_gorilla.jpg')).toBe(false);
    const candidates = answerTitleCandidates({ question: 'What does the F stand for in the FBI?', correct_answer: 'Federal', incorrect_answers: [] }).map(c => c.title);
    expect(candidates).not.toContain('Encyclopedia');
  });

  it('reviews with Gemini, pictures the answer, and caches both', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    globalThis.fetch = stubNetwork({
      reviews: [{ ok: true, reason: '', answerTitle: 'Copper' }],
      pages: { Copper: 'https://upload.wikimedia.org/copper.jpg' },
    });

    const [q] = await enrichQuestionsWithImages([MINE], { allowInTests: true, cachePath });
    expect(q.image).toBe('https://upload.wikimedia.org/copper.jpg');
    expect(q.review).toEqual({ ok: true, reason: '' });
    expect(MINE.image).toBeUndefined(); // the caller's question is not changed

    const saved = JSON.parse(readFileSync(cachePath, 'utf8'));
    expect(saved.otdb_mine).toMatchObject({ v: 2, image: 'https://upload.wikimedia.org/copper.jpg', review: { ok: true } });

    // Second game: straight from the cache, no network.
    globalThis.fetch = vi.fn();
    const [again] = await enrichQuestionsWithImages([MINE], { allowInTests: true, cachePath });
    expect(again.image).toBe('https://upload.wikimedia.org/copper.jpg');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('marks a question the review turned down', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    globalThis.fetch = stubNetwork({ reviews: [{ ok: false, reason: 'too niche', answerTitle: 'Rat' }] });
    const [q] = await enrichQuestionsWithImages([MINE], { allowInTests: true, cachePath });
    expect(q.review).toEqual({ ok: false, reason: 'too niche' });
    expect(isQuestionApproved(q)).toBe(false);
    expect(isQuestionApproved({ ...MINE })).toBe(true); // unreviewed counts as fine
  });

  it('without Gemini still finds a picture of the answer, and asks again once a key exists', async () => {
    delete process.env.GEMINI_API_KEY;
    globalThis.fetch = stubNetwork({ pages: { Copper: 'https://upload.wikimedia.org/copper.jpg' } });
    const [q] = await enrichQuestionsWithImages([MINE], { allowInTests: true, cachePath });
    expect(q.image).toBe('https://upload.wikimedia.org/copper.jpg');
    expect(q.review).toBeUndefined();

    process.env.GEMINI_API_KEY = 'test-key';
    globalThis.fetch = stubNetwork({ reviews: [{ ok: true, reason: '', answerTitle: 'Copper' }], pages: { Copper: 'https://upload.wikimedia.org/copper.jpg' } });
    const [reviewed] = await enrichQuestionsWithImages([MINE], { allowInTests: true, cachePath });
    expect(reviewed.review).toEqual({ ok: true, reason: '' });
  });

  it('offline it returns the questions unchanged and caches nothing', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    globalThis.fetch = vi.fn(async () => { throw new Error('offline'); });
    const [q] = await enrichQuestionsWithImages([MINE], { allowInTests: true, cachePath });
    expect(q.image).toBeUndefined();
    expect(q.review).toBeUndefined();
    expect(() => readFileSync(cachePath, 'utf8')).toThrow();
  });

  it('ignores old spoiler-era cache files and Music Quiz questions', async () => {
    writeFileSync(cachePath, JSON.stringify({ otdb_mine: 'https://img.example/old.jpg' }));
    delete process.env.GEMINI_API_KEY;
    globalThis.fetch = stubNetwork({});
    const music = { id: 'dz_1', question: 'Who is the artist?', correct_answer: 'X', incorrect_answers: [], media: { preview: 'p' } };
    const [q, m] = await enrichQuestionsWithImages([MINE, music], { allowInTests: true, cachePath });
    expect(q.image).toBeUndefined(); // the old bare-URL entry has no version
    expect(m).toBe(music);
  });

  describe('the picture fits the question', () => {
    const picture = async (question, correct_answer, pages, category = 'General Knowledge') => {
      delete process.env.GEMINI_API_KEY;
      globalThis.fetch = stubNetwork({ pages });
      const [q] = await enrichQuestionsWithImages([{ id: 'otdb_' + question.length, question, correct_answer, incorrect_answers: [], category }], { allowInTests: true, cachePath });
      return q.image ? [decodeURIComponent(q.image.split('/').pop()), q.imageCaption] : null;
    };

    it('does not show a country for a bowling term', async () => {
      expect(await picture('In bowling, what is the term used for getting three consecutive strikes?', 'Turkey', {
        Turkey: { description: 'Country in Europe and Asia', extract: 'Turkey is a country. The term is old.' },
      })).toBeNull();
    });

    it('searches for the right meaning of a word', async () => {
      expect(await picture('Which sign of the zodiac is represented by the Crab?', 'Cancer', {
        Cancer: { description: 'Group of diseases', extract: 'Signs and symptoms include a lump.' },
        'Cancer (astrology)': { description: 'Fourth astrological sign of the zodiac', extract: 'The crab.' },
      })).toEqual(['Cancer (astrology).jpg', undefined]);
    });

    it('shows the film, not the word it is named after', async () => {
      expect(await picture('Which of these movies was released in 2000?', 'Gladiator', {
        Gladiator: { description: 'Roman combatant', extract: 'Fighters.' },
        'Gladiator (2000 film)': { description: '2000 film by Ridley Scott', extract: '' },
      }, 'Entertainment: Film')).toEqual(['Gladiator (2000 film).jpg', undefined]);
    });

    it('names what is shown when it is not the answer, and skips the flag of a country only mentioned', async () => {
      const pages = {
        'Nelson Mandela': { description: 'President from 1994 to 1999', extract: '' },
        'South Africa': { description: 'Country in Southern Africa', extract: '' },
      };
      expect(await picture('In which year was Nelson Mandela released in South Africa?', '1990', pages)).toEqual(['Nelson Mandela.jpg', 'Nelson Mandela']);
      expect(await picture('How many capitals does South Africa have?', '3', pages)).toBeNull();
    });
  });

  it('shows nothing when the review says no picture makes sense', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    globalThis.fetch = stubNetwork({ reviews: [{ ok: true, reason: '', answerTitle: '' }], pages: { Copper: 'https://upload.wikimedia.org/copper.jpg' } });
    const [q] = await enrichQuestionsWithImages([MINE], { allowInTests: true, cachePath });
    expect(q.image).toBeUndefined();
  });
});
