import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

vi.mock('../../src/fetcher/opentrivia.js', () => ({
  fetchQuestions: vi.fn(), fetchCategories: vi.fn(), requestToken: vi.fn(),
}));

import { fetchQuestions, requestToken } from '../../src/fetcher/opentrivia.js';
import { harvestQuestions } from '../../src/fetcher/question-harvest.js';
import { createQuestionHistory } from '../../src/fetcher/question-history.js';

const DAY = 24 * 60 * 60 * 1000;
let dataDir;
const make = (difficulty, n) => ({
  question: `${difficulty} question ${n}?`, correct_answer: `Right ${n}`,
  incorrect_answers: ['A', 'B', 'C'], category: 'Test', difficulty,
});
const bucket = async name => JSON.parse(await readFile(join(dataDir, 'questions', name), 'utf8'));

// Acts like Open Trivia DB: refuses a batch bigger than what is left, never repeats within a session.
function source(stock) {
  let left = {};
  requestToken.mockImplementation(async () => {
    left = Object.fromEntries(Object.entries(stock).map(([d, n]) => [d, Array.from({ length: n }, (_, i) => make(d, i))]));
    return { ok: true, token: 't' };
  });
  fetchQuestions.mockImplementation(async (id, amount, { difficulty }) => (left[difficulty].length < amount
    ? { ok: false, error: { code: 'NO_RESULTS', message: 'Not enough' } }
    : { ok: true, questions: left[difficulty].splice(0, amount) }));
}

beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  dataDir = await mkdtemp(join(tmpdir(), 'sh-harvest-'));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(dataDir, { recursive: true, force: true });
});

describe('Fetching the whole question pool', () => {
  it('steps the batch size down to get nearly everything, easy ones apart', async () => {
    source({ easy: 115, medium: 60, hard: 12 });
    const result = await harvestQuestions({ dataDir, spacingMs: 0, categories: [9] });
    expect(result).toEqual({ added: 115 + 60 + 10, done: true });
    expect(await bucket('9_easy.json')).toHaveLength(115);
    expect(await bucket('9.json')).toHaveLength(70);
    expect(await bucket('any_easy.json')).toHaveLength(115);
    expect((await bucket('9.json'))[0].id).toMatch(/^otdb_[a-f0-9]{12}$/);
  });

  it('waits and carries on when another server on the same address took its turn', async () => {
    source({ easy: 20, medium: 5, hard: 0 });
    const answer = fetchQuestions.getMockImplementation();
    let n = 0;
    fetchQuestions.mockImplementation(async (...args) => (n++ % 2 === 0
      ? { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many requests' } }
      : answer(...args)));
    expect(await harvestQuestions({ dataDir, spacingMs: 0, categories: [9] })).toEqual({ added: 25, done: true });
  });

  it('keeps the questions already on disk', async () => {
    source({ easy: 5, medium: 0, hard: 0 });
    await mkdir(join(dataDir, 'questions'), { recursive: true });
    await writeFile(join(dataDir, 'questions', '9_easy.json'), JSON.stringify([{ ...make('easy', 99), id: 'otdb_old' }]));
    await harvestQuestions({ dataDir, spacingMs: 0, categories: [9] });
    expect((await bucket('9_easy.json')).map(q => q.id)).toContain('otdb_old');
    expect(await bucket('9_easy.json')).toHaveLength(6);
  });

  it('stops when the source fails, keeps what it got, and carries on from there', async () => {
    source({ easy: 5, medium: 5, hard: 5 });
    const normal = fetchQuestions.getMockImplementation();
    fetchQuestions.mockImplementation(async (id, amount, opts) => (opts.difficulty === 'medium'
      ? { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many requests' } }
      : normal(id, amount, opts)));
    expect(await harvestQuestions({ dataDir, spacingMs: 0, categories: [9] })).toEqual({ added: 5, done: false });

    fetchQuestions.mockImplementation(normal);
    fetchQuestions.mockClear();
    expect(await harvestQuestions({ dataDir, spacingMs: 0, categories: [9] })).toEqual({ added: 10, done: true });
    expect(fetchQuestions.mock.calls.some(([, , { difficulty }]) => difficulty === 'easy')).toBe(false);
  });

  it('asks again only after a week, and does nothing without a session', async () => {
    source({ easy: 5, medium: 5, hard: 5 });
    let now = 1000 * DAY;
    const opts = { dataDir, spacingMs: 0, categories: [9], now: () => now };
    await harvestQuestions(opts);
    requestToken.mockClear();
    now += 6 * DAY;
    await harvestQuestions(opts);
    expect(requestToken).not.toHaveBeenCalled();
    now += 2 * DAY;
    requestToken.mockResolvedValue({ ok: false, error: { code: 'NETWORK_ERROR', message: 'offline' } });
    expect(await harvestQuestions(opts)).toEqual({ added: 0, done: false });
  });
});

describe('The question queue, shared by all rooms', () => {
  it('survives a restart, and a shown question goes to the back', async () => {
    const path = join(dataDir, 'history.json');
    let now = 1000 * DAY;
    const first = createQuestionHistory({ path, now: () => now });
    await first.record(['a', 'b']);
    now += 400 * DAY;
    await first.record(['c', 'a']);
    expect(await createQuestionHistory({ path, now: () => now }).queue()).toEqual(['b', 'c', 'a']);
  });

  it('gives questions that were never shown their old place back', async () => {
    let now = 1;
    const history = createQuestionHistory({ path: null, now: () => now++ });
    await history.record(['a']);
    await history.record(['b']);
    const undo = await history.record(['a', 'new']);
    await history.release(['a', 'new'], undo);
    expect(await history.queue()).toEqual(['a', 'b']);
  });

  it('starts empty when the file is broken', async () => {
    const path = join(dataDir, 'history.json');
    await writeFile(path, '{oops');
    expect(await createQuestionHistory({ path }).queue()).toEqual([]);
  });
});
