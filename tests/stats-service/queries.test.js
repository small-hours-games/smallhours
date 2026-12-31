// The numbers here are worked out by hand from the few games in `games`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { percentile } from '../../stats/queries.js';
import { resultOf } from '../../stats/store.js';
import { question, quizRecord, record, seat } from '../stats/example.js';
import { startService } from './help.js';

const nova = over => seat({ robot: 'Nova-7', ...over });
const MIN = 60_000;

// Tennis: A won, B lost, C given up, D two people. Quiz: E (pot) and F. Hearts: G, won with a robot as partner.
const A = record({ startedAt: '2026-12-30T20:15:00Z', ms: 4 * MIN, level: 'easy', gameVersion: '1.9.0', options: { length: 'short', fast: true }, facts: { points: 10, how: 'ace' },
  seats: [seat({ won: true, facts: { aces: 1, lefty: true } }), nova({ won: false, facts: { aces: 4 } })] });
const B = record({ startedAt: '2026-12-30T21:15:00Z', ms: 6 * MIN, level: 'hard', gameVersion: '1.10.0', options: { length: 'short', fast: false }, facts: { points: 20, how: 'ace' },
  seats: [seat({ won: false, facts: { aces: 2, lefty: false } }), nova({ won: true, facts: { aces: 9 } })] });
const C = record({ startedAt: '2026-12-29T07:00:00Z', ms: 1 * MIN, level: 'hard', gameVersion: '1.10.0', end: 'gave-up', options: { length: 'long' }, facts: { points: 90, how: 'net' },
  seats: [seat({ left: true }), seat({ robot: 'Turbo', won: true })] });
const D = record({ startedAt: '2026-12-20T07:30:00Z', ms: 9 * MIN, level: null, language: 'en', gameVersion: '1.10.0', options: {}, facts: { points: 41 },
  seats: [seat({ won: true }), seat({ won: false })] });
const quizQuestion = (key, wrong, right, over = {}) => question({ key, text: `${key} ÄR?`, missed: 0, right: 'yes',
  answers: [...wrong.map(([choice, ms]) => ({ choice, right: false, ms })), ...right.map(ms => ({ choice: 'yes', right: true, ms }))], ...over });
const E = quizRecord({ startedAt: '2026-12-30T22:59:00Z', ms: 5 * MIN, pot: true, questions: [
  quizQuestion('q1', [['no', 1000], ['maybe', 2000]], [4000]), quizQuestion('q2', [['no', 500]], [], { missed: 2, topic: 'History' }), quizQuestion('q3', [], [], { missed: 3 })] });
const F = quizRecord({ startedAt: '2026-12-30T23:00:00Z', ms: 7 * MIN, end: 'stopped', questions: [quizQuestion('q1', [['no', 9000]], [])] });
const G = record({ game: 'card-hearts', startedAt: '2026-12-28T12:00:00Z', ms: 10 * MIN, level: null, options: {}, facts: {},
  seats: [seat({ won: true }), nova({ won: false }), seat({ robot: 'Turbo', won: true }), seat({ robot: 'Glitch', won: false })] });
const games = [A, B, C, D, E, F, G];
const name = Object.fromEntries(games.map((g, i) => [g.id, 'ABCDEFG'[i]]));

let s;
beforeAll(async () => {
  s = await startService();
  expect(await s.post(games)).toEqual({ saved: 7, known: 0, refused: [] });
});
afterAll(() => s.stop());

const found = async query => (await s.get(`/v1/games?${query}`)).rows.map(r => name[r.id]).sort().join('');

describe('the summary', () => {
  it('counts everything', async () => {
    const r = await s.get('/v1/summary');
    expect(r).toMatchObject({
      games: 7, ms: 42 * MIN, people: 1 + 1 + 1 + 2 + 3 + 3 + 1, abandoned: 2, languages: { sv: 6, en: 1 }, partial: false, firstDay: '2026-12-20',
      ends: { finished: 5, 'gave-up': 1, stopped: 1, left: 0, error: 0, restart: 0 }, before: { games: 0, abandoned: 0 },
      // 20 December is a Sunday; F began at midnight in Sweden, so on Thursday the 31st
      weekdays: [1, 1, 3, 1, 0, 0, 1],
    });
    expect(r.byGame).toEqual([
      { game: 'tennis', games: 4, ms: 20 * MIN, people: 5, abandoned: 1 },
      { game: 'quiz', games: 2, ms: 12 * MIN, people: 6, abandoned: 1 },
      { game: 'card-hearts', games: 1, ms: 10 * MIN, people: 1, abandoned: 0 },
    ]);
    expect(Object.fromEntries(r.hours.map((n, h) => [h, n]).filter(([, n]) => n))).toEqual({ 0: 1, 8: 2, 13: 1, 21: 1, 22: 1, 23: 1 });
    expect(r.week.map(day => day.reduce((a, b) => a + b))).toEqual(r.weekdays);
    expect(r.hours.map((_, h) => r.week.reduce((n, day) => n + day[h], 0))).toEqual(r.hours);
    expect(r.days).toHaveLength(12);   // 20 to 31 December, empty days too
    expect(r.days.filter(d => d.games)).toEqual([{ day: '2026-12-20', games: 1 }, { day: '2026-12-28', games: 1 }, { day: '2026-12-29', games: 1 }, { day: '2026-12-30', games: 3 }, { day: '2026-12-31', games: 1 }]);
  });

  it('compares with the same number of days before', async () => {
    // Two days, compared with the 28th and 29th: G, and C that was given up
    expect(await s.get('/v1/summary?from=2026-12-30&to=2026-12-31')).toMatchObject({ games: 4, before: { games: 2, abandoned: 1 } });
    expect(await s.get('/v1/summary?day=2026-12-30')).toMatchObject({ games: 3, days: [{ day: '2026-12-30', games: 3 }], before: { games: 1, abandoned: 1 } });
    // Without `to` it is until today, the 31st
    expect((await s.get('/v1/summary?from=2026-12-30&game=tennis')).before).toEqual({ games: 1, abandoned: 1 });
  });
});

describe('the filters', () => {
  it.each([
    ['from=2026-12-30', 'ABEF'], ['to=2026-12-29', 'CDG'], ['from=2026-12-28&to=2026-12-29', 'CG'],
    ['game=tennis', 'ABCD'], ['gameVersion=1.10.0', 'BCD'], ['people=1', 'ABCG'], ['people=2', 'D'], ['people=3%2B', 'EF'], ['people=3+', 'EF'],
    ['level=hard', 'BC'], ['robot=Nova-7', 'ABG'], ['end=finished', 'ABDEG'], ['end=stopped', 'F'], ['end=abandoned', 'CF'],
    ['result=won', 'AG'], ['result=lost', 'B'], ['result=gave-up', 'C'], ['pot=1', 'E'], ['pot=0', 'ABCDFG'], ['language=en', 'D'],
    ['day=2026-12-31', 'F'], ['day=7', 'D'], ['day=3', 'ABE'], ['hour=8', 'CD'], ['option.length=short', 'AB'], ['option.fast=false', 'B'],
    ['option.length=short&option.fast=true&level=easy', 'A'], ['game=nothing', ''],
  ])('%s', async (query, expected) => {
    expect(await found(query)).toBe(expected);
    // The same games everywhere
    expect((await s.get(`/v1/summary?${query}`)).games).toBe(expected.length);
    if (!query.includes('game=')) expect((await s.get(`/v1/facts?game=tennis&${query}`)).games).toBe([...expected].filter(x => 'ABCD'.includes(x)).length);
  });

  it('are refused when unknown or badly written', async () => {
    for (const bad of ['nope=1', 'from=2026-02-30', 'from=yesterday', 'day=8', 'hour=24', 'people=4', 'level=insane', 'end=won', 'result=draw', 'pot=true', 'language=swe', 'option.=1', 'option.a%20b=1', 'option.length=',
      'game=', 'game=a%27b', 'game=quiz&game=tennis', 'from=2026-12-31&to=2026-12-30', 'constructor=1', '__proto__=1']) {
      for (const list of ['summary', 'games', 'questions', 'computer', 'questions/q1']) {
        const res = await s.call(`/v1/${list}?${bad}`);
        expect([bad, list, res.status, typeof (await res.json()).error]).toEqual([bad, list, 400, 'string']);
      }
    }
    for (const bad of ['summary?sort=ms', 'summary?limit=5', 'games?sort=id', 'games?limit=201', 'games?limit=0', 'games?dir=up', 'games?offset=-1', 'games?format=xml', 'games?topic=x', 'questions?sort=text',
      'questions?nobody=2', 'questions?min=x', 'facts', 'facts?game=tennis&by=robot', 'facts?game=tennis&by=option:', 'catalog?game=tennis', 'status?x=1', `games/${A.id}?x=1`]) {
      expect([bad, (await s.call(`/v1/${bad}`)).status]).toEqual([bad, 400]);
    }
  });
});

describe('the list of games', () => {
  it('sorts and pages', async () => {
    const order = async q => (await s.get(`/v1/games?${q}`)).rows.map(r => name[r.id]).join('');
    expect(await order('')).toBe('FEBACGD');
    expect(await order('dir=asc')).toBe('DGCABEF');
    expect(await order('sort=ms')).toBe('GDFBEAC');
    expect(await order('sort=people&dir=asc')).toBe('BACGDFE');
    expect(await order('sort=ms&limit=2&offset=2')).toBe('FB');
    expect((await s.get('/v1/games?limit=2&offset=6')).total).toBe(7);
    expect((await s.get('/v1/games?result=won&game=tennis')).rows).toEqual([{
      id: A.id, game: 'tennis', gameVersion: '1.9.0', startedAt: '2026-12-30T20:15:00.000Z', ms: 4 * MIN, end: 'finished', people: 1, robots: 1, level: 'easy', pot: false, result: 'won',
    }]);
  });

  it('gives a whole record back', async () => {
    expect(await s.get(`/v1/games/${E.id}`)).toEqual(E);
    expect((await s.call('/v1/games/nope')).status).toBe(404);
  });
});

describe('the questions', () => {
  it('have right counts, medians and wrong answers', async () => {
    const { total, rows } = await s.get('/v1/questions');
    expect(total).toBe(3);
    expect(rows.map(r => r.key)).toEqual(['q2', 'q1', 'q3']);   // 1 of 1, 3 of 4, and nobody answered
    expect(rows[1]).toEqual({
      key: 'q1', game: 'quiz', text: 'q1 ÄR?', topic: 'Science', difficulty: 'easy', shown: 2, answers: 4, wrong: 3, missed: 0,
      medianMs: 3000, topWrong: 'no', topWrongCount: 2, lastShown: '2026-12-30T23:00:00.000Z',   // 1000 2000 | 4000 9000
    });
    expect(rows[2]).toMatchObject({ shown: 1, answers: 0, wrong: 0, missed: 3, medianMs: null, topWrong: null, topWrongCount: 0 });
  });

  it('follow the filters', async () => {
    const keys = async q => (await s.get(`/v1/questions?${q}`)).rows.map(r => r.key).join();
    expect((await s.get('/v1/questions?pot=1&q=q1')).rows[0]).toMatchObject({ answers: 3, wrong: 2, medianMs: 2000, topWrongCount: 1 });
    expect(await keys('nobody=1')).toBe('q2');
    expect(await keys('nobody=1&end=stopped')).toBe('q1');
    expect(await keys('min=2')).toBe('q1');
    expect(await keys('topic=History')).toBe('q2');
    expect(await keys('q=Q3%20%C3%A4r')).toBe('q3');      // small and large letters, also ä
    expect(await keys('q=%25')).toBe('');                 // % is a letter like any other
    expect(await keys('sort=medianMs')).toBe('q1,q2,q3');
    expect(await keys('sort=medianMs&dir=asc')).toBe('q2,q1,q3');
    expect(await keys('sort=shown')).toBe('q1,q2,q3');
    expect(await keys('sort=answers&dir=asc')).toBe('q3,q2,q1');
    expect(await keys('sort=lastShown&limit=1')).toBe('q1');
    expect(await keys('limit=1&offset=1')).toBe('q1');
  });

  it('can be looked at one by one', async () => {
    const q = await s.get('/v1/questions/q1');
    expect(q).toMatchObject({ key: 'q1', right: 'yes', shown: 2, answers: 4, wrong: 3, medianMs: 3000, topWrong: 'no',
      choices: [{ choice: 'no', right: false, count: 2, medianMs: 5000 }, { choice: 'maybe', right: false, count: 1, medianMs: 2000 }, { choice: 'yes', right: true, count: 1, medianMs: 4000 }],
      days: [{ day: '2026-12-30', shown: 1, answers: 3, wrong: 2 }, { day: '2026-12-31', shown: 1, answers: 1, wrong: 1 }] });
    expect(await s.get('/v1/questions/q1?day=2026-12-01')).toMatchObject({ shown: 0, answers: 0, medianMs: null, lastShown: null, choices: [], days: [] });
    expect((await s.call('/v1/questions/nope')).status).toBe(404);
    expect((await s.call('/v1/questions/q1?game=tennis')).status).toBe(404);
  });

  it('keep the newest wording, and never mix two games with the same key', async () => {
    const t = await startService();
    const at = (startedAt, text, over = {}) => quizRecord({ startedAt, questions: [question({ key: 'a/b ?', text })], ...over });
    await t.post([at('2026-12-02T10:00:00Z', 'new'), at('2026-12-01T10:00:00Z', 'old'), at('2026-11-01T10:00:00Z', 'other', { game: 'quiz-bluff' })]);
    expect((await t.get('/v1/questions?sort=shown')).rows.map(r => [r.game, r.text, r.shown])).toEqual([['quiz', 'new', 2], ['quiz-bluff', 'other', 1]]);
    expect(await t.get(`/v1/questions/${encodeURIComponent('a/b ?')}`)).toMatchObject({ game: 'quiz', text: 'new', shown: 2 });
    expect(await t.get(`/v1/questions/${encodeURIComponent('a/b ?')}?game=quiz-bluff`)).toMatchObject({ text: 'other', shown: 1 });
    await t.stop();
  });
});

describe('people against robots', () => {
  it('takes the result from the person, also with a robot as partner', async () => {
    const r = await s.get('/v1/computer');
    expect(r.levels).toEqual([
      { game: 'card-hearts', level: null, games: 1, won: 1, lost: 0, gaveUp: 0 },
      { game: 'tennis', level: 'easy', games: 1, won: 1, lost: 0, gaveUp: 0 },
      { game: 'tennis', level: 'hard', games: 2, won: 0, lost: 1, gaveUp: 1 },
    ]);
    expect(r.robots.filter(x => x.game === 'tennis')).toEqual([
      { game: 'tennis', robot: 'Nova-7', games: 2, won: 1, lost: 1, gaveUp: 0 }, { game: 'tennis', robot: 'Turbo', games: 1, won: 0, lost: 0, gaveUp: 1 }]);
    expect(r.robots.filter(x => x.game === 'card-hearts').map(x => [x.robot, x.won])).toEqual([['Glitch', 1], ['Nova-7', 1], ['Turbo', 1]]);
    expect((await s.get('/v1/computer?level=easy')).levels).toHaveLength(1);
  });

  const person = (won, over) => seat({ won, ...over });
  it.each([
    ['a draw', 'finished', [person(null), nova({ won: null })], null],
    ['one of two people won', 'finished', [person(true), person(false), nova({ won: false })], null],
    ['partners on both sides', 'finished', [person(true), person(false), nova({ won: true }), nova({ won: false })], null],
    ['a team won', 'finished', [person(true), person(true), nova({ won: false })], 'won'],
    ['no robot', 'gave-up', [person(true), person(false)], null],
    ['the room closed', 'left', [person(null), nova()], 'gave-up'],
    ['the TV stopped it', 'stopped', [person(true), nova()], 'gave-up'],
    ['the game broke', 'error', [person(null), nova()], null],
    ['somebody who had gone "won"', 'finished', [person(true, { left: true }), nova({ won: false })], 'gave-up'],
  ])('%s', (_, end, seats, expected) => expect(resultOf(record({ end, seats }))).toBe(expected));

  it('leaves out broken games, and people who did not play as one team', async () => {
    const t = await startService();
    await t.post([
      record({ end: 'error' }), record({ end: 'restart' }),
      record({ seats: [person(false, { place: 2, score: 5 }), person(false, { place: 3, score: 1 }), nova({ won: true })] }),
      record({ seats: [person(true, { score: 5 }), person(true, { score: 5 }), nova({ won: false })] }),
    ]);
    expect((await t.get('/v1/computer')).levels).toEqual([{ game: 'tennis', level: 'hard', games: 1, won: 1, lost: 0, gaveUp: 0 }]);
    await t.stop();
  });
});

describe("a game's own numbers", () => {
  it('are described as the game says', async () => {
    const t = await startService();
    await t.post([A, B, C, D]);
    await t.call('/v1/catalog', { method: 'PUT', body: JSON.stringify({ games: { tennis: { label: 'Tennis', category: 'arcade', color: '#a3e635', facts: {
      points: { label: 'Points', kind: 'number', of: 'game', unit: 'points' }, aces: { label: 'Aces', kind: 'number', of: 'seat' }, how: { label: 'Ended by', kind: 'choice', of: 'game', help: 'Last point' },
      never: { label: 'Never sent', kind: 'number' } } } } }) });
    const r = await t.get('/v1/facts?game=tennis&by=gameVersion');
    const fact = (list, key) => list.find(f => f.key === key);
    expect(r.games).toBe(4);
    expect(r.facts.map(f => f.key)).toEqual(['points', 'aces', 'how', 'never', 'lefty']);
    // 10 20 41 90
    expect(fact(r.facts, 'points')).toEqual({ key: 'points', label: 'Points', kind: 'number', unit: 'points', of: 'game', help: '', count: 4, average: 40.25, median: 30.5, p10: 13, p90: expect.closeTo(75.3), yes: null, choices: [] });
    expect(fact(r.facts, 'aces')).toMatchObject({ of: 'seat', count: 2, average: 1.5, median: 1.5 });   // people only
    expect(fact(r.facts, 'how')).toMatchObject({ help: 'Last point', count: 3, choices: [{ value: 'ace', count: 2 }, { value: 'net', count: 1 }], median: null });
    expect(fact(r.facts, 'never')).toMatchObject({ count: 0, average: null, median: null });
    expect(fact(r.facts, 'lefty')).toMatchObject({ kind: 'yesno', of: 'seat', count: 2, yes: 1 });   // not in the list, still shown
    expect(r.options).toEqual([
      { key: 'fast', values: [{ value: 'false', games: 1, abandoned: 0, ms: 6 * MIN }, { value: 'true', games: 1, abandoned: 0, ms: 4 * MIN }] },
      { key: 'length', values: [{ value: 'long', games: 1, abandoned: 1, ms: MIN }, { value: 'short', games: 2, abandoned: 0, ms: 10 * MIN }] }]);
    expect(r.groups.map(g => [g.value, g.games, fact(g.facts, 'points').median])).toEqual([['1.10.0', 3, 41], ['1.9.0', 1, 10]]);
    const groups = async by => (await t.get(`/v1/facts?game=tennis&by=${by}`)).groups.map(g => [g.value, g.games, fact(g.facts, 'points').average]);
    expect(await groups('level')).toEqual([['easy', 1, 10], ['hard', 2, 55], [null, 1, 41]]);
    expect(await groups('people')).toEqual([['1', 3, 40], ['2', 1, 41]]);
    expect(await groups('option:length')).toEqual([['long', 1, 90], ['short', 2, 15], [null, 1, 41]]);
    expect(fact((await t.get('/v1/facts?game=tennis&end=finished')).facts, 'points').median).toBe(20);
    await t.stop();
  });

  it('percentiles', () => {
    expect(percentile([], 0.5)).toBeNull();
    expect(percentile([7], 0.9)).toBe(7);
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(percentile([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 0.1)).toBe(10);
  });
});
