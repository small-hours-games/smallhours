import { describe, expect, it } from 'vitest';
import { checkFacts, checkRecord, LIMITS } from '../../src/stats/record.js';
import { question, quizRecord, record, seat } from './example.js';

describe('a statistics record', () => {
  it('passes when it follows the agreement', () => {
    expect(checkRecord(record())).toBeNull();
    expect(checkRecord(quizRecord())).toBeNull();
    expect(checkRecord(quizRecord({ questions: [question({ text: null, right: null, topic: null, difficulty: null, answers: [{ choice: null, right: false, ms: 0 }] })] }))).toBeNull();
  });

  it.each([
    ['a name on a seat', record({ seats: [seat({ name: 'Alex' })] }), 'unknown field: name'],
    ['a room code', record({ room: 'ABCD' }), 'unknown field: room'],
    ['an amount', record({ stake: 20 }), 'unknown field: stake'],
    ['who answered', quizRecord({ questions: [question({ answers: [{ choice: 'x', right: true, ms: 1, playerId: 'p1' }] })] }), 'unknown field: playerId'],
    ['a long text as an option', record({ options: { note: 'x'.repeat(41) } }), 'options.note'],
    ['a list as an option', record({ options: { list: [1] } }), 'options.list'],
    ['a number that is none', record({ facts: { points: NaN } }), 'facts.points'],
    ['an odd ending', record({ end: 'won' }), 'end'],
    ['no seats', record({ seats: [] }), 'seats'],
    ['too many seats', record({ seats: Array.from({ length: LIMITS.seats + 1 }, () => seat()) }), 'seats'],
    ['a level that does not exist', record({ level: 'insane' }), 'level'],
    ['a time without a zone', record({ startedAt: '2026-12-30 20:15' }), 'startedAt'],
    ['another version', record({ v: 2 }), 'version 2'],
    ['nothing', null, 'not an object'],
  ])('is refused with %s', (_, r, why) => expect(checkRecord(r)).toContain(why));
});

describe("a game's own numbers", () => {
  it('need a label and a known kind', () => {
    expect(checkFacts({ rounds: { label: 'Rounds', kind: 'number', of: 'game' }, first: { label: 'Went first', kind: 'yesno', of: 'seat', help: 'x' } })).toBeNull();
    expect(checkFacts({ rounds: { kind: 'number' } })).toContain('label');
    expect(checkFacts({ rounds: { label: 'R', kind: 'text' } })).toContain('kind');
    expect(checkFacts({ 'a b': { label: 'R', kind: 'number' } })).toContain('letters');
    expect(checkFacts([])).toContain('not an object');
  });
});
