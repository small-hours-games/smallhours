import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkTranslation, questionsFor, translateQuestions } from '../../src/fetcher/question-translations.js';

const question = (n, over = {}) => ({ id: 'otdb_' + n, question: `Question ${n}?`, correct_answer: 'Horse', incorrect_answers: ['Cow', 'Pig', 'Cat'], category: 'Animals', difficulty: 'easy', ...over });
const reply = (n, over = {}) => ({ n, question: `Fråga ${n}?`, correct: 'Häst', wrong: ['Ko', 'Gris', 'Katt'], ...over });
const answers = list => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(list) }] } }] }) });

describe('checkTranslation', () => {
  it('takes a good one', () => {
    expect(checkTranslation(question(1), reply(1))).toEqual({ q: 'Fråga 1?', c: 'Häst', i: ['Ko', 'Gris', 'Katt'] });
  });
  it.each([
    ['skipped', { skip: true }],
    ['an answer too few', { wrong: ['Ko', 'Gris'] }],
    ['an empty answer', { wrong: ['Ko', '', 'Katt'] }],
    ['two answers that became the same', { wrong: ['häst', 'Gris', 'Katt'] }],
    ['no question', { question: '' }],
  ])('turns down %s', (_why, over) => expect(checkTranslation(question(1), reply(1, over))).toBeNull());
  it('turns down a changed number, not another way to write it', () => {
    const q = question(1, { correct_answer: '1,000', incorrect_answers: ['5 miles', '20', '30'] });
    expect(checkTranslation(q, reply(1, { correct: '1 000', wrong: ['5 miles', '20', '30'] }))).not.toBeNull();
    expect(checkTranslation(q, reply(1, { correct: '1 000', wrong: ['8 kilometer', '20', '30'] }))).toBeNull();
  });
});

describe('translateQuestions', () => {
  let dir, cachePath;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'sh-sv-'));
    cachePath = join(dir, 'sv.json');
    vi.stubEnv('GEMINI_API_KEY', 'test');
  });
  afterEach(async () => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); await rm(dir, { recursive: true, force: true }); });

  it('translates once, keeps the ids, and remembers what only works in English', async () => {
    const fetch = vi.fn(async () => answers([reply(0), { n: 1, skip: true }]));
    vi.stubGlobal('fetch', fetch);
    const list = [question(0), question(1)];
    const out = await translateQuestions(list, 'sv', { cachePath });
    expect(out[0]).toMatchObject({ id: 'otdb_0', language: 'sv', question: 'Fråga 0?', correct_answer: 'Häst' });
    expect(out[1]).toBe(list[1]);
    await translateQuestions(list, 'sv', { cachePath });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(Object.keys(JSON.parse(await readFile(cachePath, 'utf8')))).toEqual(['otdb_0', 'otdb_1']);
    expect(await questionsFor(list, 'sv', 1, { cachePath })).toEqual([list[0]]);
    expect(await questionsFor(list, 'sv', 2, { cachePath })).toEqual(list);   // too few left
  });

  it('stays in English when Google does not answer, and asks again next time', async () => {
    const fetch = vi.fn(async () => { throw new Error('offline'); });
    vi.stubGlobal('fetch', fetch);
    const list = [question(0)];
    expect(await translateQuestions(list, 'sv', { cachePath })).toEqual(list);
    await translateQuestions(list, 'sv', { cachePath });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('asks nobody for English, a song or without a key', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await translateQuestions([question(0)], 'en', { cachePath });
    await translateQuestions([question(0, { media: {} })], 'sv', { cachePath });
    vi.stubEnv('GEMINI_API_KEY', '');
    await translateQuestions([question(0)], 'sv', { cachePath });
    expect(fetch).not.toHaveBeenCalled();
  });
});
