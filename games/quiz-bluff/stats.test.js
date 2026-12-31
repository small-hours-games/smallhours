// Bluff Quiz's numbers for the statistics, from whole games with fixed times.
import { describe, expect, it } from 'vitest';
import { checkFacts, checkRecord } from '../../src/stats/record.js';
import { act, createTestGame, defaultSdk, isOver } from '../_sdk/index.js';
import defineGame from './index.js';
import { FACTS } from './facts.js';
import { FACTS_SV } from './facts-sv.js';
import { inEnglish } from './stats.js';

const manifest = defineGame(defaultSdk);
const { stats } = manifest;

function freeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) Object.values(Object.freeze(o)).forEach(freeze);
  return o;
}

/** A game that is followed as the server does it. Every state is frozen, so a change to one throws. */
function play(players = ['a', 'b', 'c'], config = {}) {
  let game = createTestGame(manifest, players, { seed: 7, rounds: 2, ...config }), memo, at = 1000000;
  freeze(game.state);
  const run = {
    get state() { return game.state; },
    get memo() { return memo; },
    do(type, playerId, payload = {}) {
      const before = game.state;
      const { game: next, events } = act(game, type, playerId, payload);
      game = next;
      freeze(game.state);
      memo = freeze(stats.follow(memo, { before, after: game.state, action: { type, playerId, ...payload }, events, at }));
      return run;
    },
    next: () => run.do('timerExpired', undefined, { phase: game.state.phase }),
    wait(ms) { at += ms; return run; },
    lies(map) { for (const [id, text] of Object.entries(map)) run.wait(5000).do('lie', id, { text }); return run; },
    pick: (id, test) => run.do('pick', id, { option: game.state.options.findIndex(test) }),
    collect: (end = 'finished') => stats.collect(game.state, memo, { end, result: isOver(game) }),
  };
  return run;
}

const truth = o => o.truth;
const by = id => o => o.authors.includes(id);
const ours = o => !o.truth && !o.authors.length;
const LIES = { a: 'Secret alpha', b: 'Secret beta', c: 'Secret gamma' };

const recordOf = (out, players, end = 'finished') => ({
  v: 1, id: '0b0f7f0e-3f8b-4c86-9d52-6a1f3f0f2b11', game: 'quiz-bluff', gameVersion: '1.2.0', serverVersion: '2.129.0',
  startedAt: '2026-12-31T20:00:00.000Z', ms: 60000, end, language: 'en', pot: false, level: out.level, options: {}, facts: out.facts,
  seats: players.map(id => ({ robot: null, score: 0, place: null, won: null, left: false, facts: out.seats[id] })), questions: out.questions,
});

describe('Bluff Quiz statistics', () => {
  it('has a valid list of facts', () => expect(checkFacts(stats.facts)).toBeNull());

  it('counts a whole game and keeps no lie', () => {
    const g = play().next().lies(LIES);
    const first = g.state.schedule[0].fact;
    g.wait(2000).pick('a', truth);
    g.wait(1000).pick('b', truth);
    g.wait(1000).pick('b', by('a'));          // changes her mind: the last one counts
    g.wait(1000).pick('b', by('a'));          // the same again changes nothing
    g.wait(3000).pick('c', by('a'));
    expect(g.state.phase).toBe('reveal');
    g.do('laugh', 'c', { option: g.state.options.findIndex(by('b')) }).next();
    const second = g.state.schedule[1].fact;
    g.lies({ a: LIES.a }).wait(50000).next(); // b and c wrote nothing, so two of the options are the game's own
    g.wait(4000).pick('a', truth);
    g.wait(6000).pick('b', ours);
    g.wait(20000).next().next();              // c never picked
    expect(g.state.phase).toBe('finished');

    const out = g.collect();
    expect(g.state.scores).toEqual({ a: 6, b: 0, c: 0 });   // the truth twice, and two fooled
    expect(out.facts).toEqual({ rounds: 2, truthShare: 40, fooledShare: 40, lead: 6 });
    expect(out.seats).toEqual({
      a: { pickMs: 3000, truths: 2, fooled: 2, laughs: 0 },
      b: { pickMs: 7000, truths: 0, fooled: 0, laughs: 1 },
      c: { pickMs: 8000, truths: 0, fooled: 0, laughs: 0 },
    });
    const about = fact => ({ key: expect.stringMatching(/^bluff_[0-9a-f]{12}$/), text: fact.text, topic: null, difficulty: null, right: fact.truth });
    expect(out.questions).toEqual([
      { ...about(first), answers: [[true, 2000], [false, 4000], [false, 8000]].map(([right, ms]) => ({ choice: null, right, ms })), missed: 0 },
      { ...about(second), answers: [[true, 4000], [false, 10000]].map(([right, ms]) => ({ choice: null, right, ms })), missed: 1 },
    ]);
    expect(JSON.stringify([out, g.memo])).not.toContain('Secret');
    expect(checkRecord(recordOf(out, ['a', 'b', 'c']))).toBeNull();
    for (const facts of [out.facts, ...Object.values(out.seats)]) for (const key of Object.keys(facts)) expect(stats.facts).toHaveProperty(key);
  });

  it('does not call somebody late who gave up', () => {
    const g = play().next().lies(LIES).wait(1000).pick('a', truth);
    g.do('forfeit', 'c').wait(1000).pick('b', truth);
    expect(g.state.phase).toBe('reveal');
    expect(g.collect('gave-up').questions[0]).toMatchObject({ answers: [{ ms: 1000 }, { ms: 2000 }], missed: 0 });
  });

  it('keeps the picks of a stopped round, and nothing of one where people still wrote', () => {
    const g = play().next().lies({ a: LIES.a });
    expect(g.collect('stopped')).toEqual({ facts: { rounds: 0 }, seats: { a: {}, b: {}, c: {} }, level: null, questions: [] });
    g.next().wait(1500).pick('b', truth);
    const out = g.collect('stopped');
    expect(out.questions).toMatchObject([{ answers: [{ choice: null, right: true, ms: 1500 }], missed: 0 }]);
    expect(out.facts).toEqual({ rounds: 0 });
    expect(out.seats).toEqual({ a: {}, b: { pickMs: 1500 }, c: {} });
    expect(checkRecord(recordOf(out, ['a', 'b', 'c'], 'stopped'))).toBeNull();
  });

  it('says nothing about a game stopped before it began', () => {
    const out = play().collect('stopped');   // follow never ran
    expect(checkRecord(recordOf(out, ['a', 'b', 'c'], 'stopped'))).toBeNull();
    expect(out.questions).toEqual([]);
  });

  it('counts a Swedish fact as the English one', () => {
    // Words that are the same in both languages, spread over the list: a fact out of order moves them apart.
    const pairs = FACTS_SV.map(sv => [sv.truth, inEnglish(sv).truth]);
    expect(new Set(pairs.map(p => p[1])).size).toBe(FACTS_SV.length);
    const same = { 'enhörningen': 'unicorn', 'hjärtan': 'hearts', Jumpman: 'Jumpman', marsvin: 'guinea pig', emuer: 'emus', bajsa: 'poop', 'måleri': 'painting',
      koalor: 'koalas', 116: '116', ost: 'cheese', 'tänder': 'teeth', medicin: 'medicine', pingvin: 'penguin', latin: 'Latin', Roberts: 'Roberts',
      'förnamn': 'first name', kaffebryggare: 'coffee pot', laserpekare: 'laser pointer', 'ett zoo': 'zoo' };
    expect(Object.fromEntries(pairs.filter(([sv]) => sv in same))).toEqual(same);
    expect(inEnglish(FACTS[1])).toBe(FACTS[1]);

    const g = play(['a', 'b'], { language: 'sv' }).next().next().next();
    const [q] = g.collect('stopped').questions;
    expect(FACTS.map(f => f.text)).toContain(q.text);
    expect(q.missed).toBe(2);
  });

  it('follows fast', () => {
    const g = play().next().lies(LIES).pick('a', truth);
    const after = { ...g.state, phase: 'reveal' };
    const start = performance.now();
    for (let i = 0; i < 1000; i++) stats.follow(g.memo, { before: g.state, after, at: 0 });
    expect((performance.now() - start) / 1000).toBeLessThan(0.5);
  });
});
