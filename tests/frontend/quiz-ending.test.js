// The ending of the quiz games on the TV: who stands where, when, and that nothing is left behind.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';

const read = file => readFileSync(new URL('../../public/js/' + file, import.meta.url), 'utf8');

/** Just enough of an element for the ending. */
class El {
  constructor() { this.children = []; this.style = { setProperty: () => {} }; this.className = ''; this.textContent = ''; this.innerHTML = ''; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(x => x !== this); this.parentNode = null; }
  animate(frames, options) { const a = { frames, options, cancel: vi.fn() }; El.moves.push(a); return a; }
  all(cls) { return [...(this.className.split(' ').includes(cls) ? [this] : []), ...this.children.flatMap(c => c.all(cls))]; }
}
function page({ language = 'en', still = false } = {}) {
  El.moves = [];
  const sounds = [];
  const ctx = { document: { createElement: () => new El() }, setTimeout, clearTimeout, matchMedia: () => ({ matches: still }) };
  ctx.window = ctx;
  runInNewContext(read('i18n.js').replace(/noteFixedTexts\(doc\.body\)/, ''), Object.assign(ctx, { document: undefined }));
  ctx.document = { createElement: () => new El() };
  runInNewContext(read('lang-sv.js') + '\n' + read('quiz-ending.js'), ctx);
  ctx.SH.applySettings({ language });
  ctx.SH.quizSound = name => sounds.push(name);
  return { ending: ctx.SH.quizEnding, sounds };
}
const people = scores => scores.map((score, i) => ({ id: 'p' + i, name: 'P' + i, avatarHtml: '<svg></svg>', score }));
const ids = list => list.map(p => p.id);

afterEach(() => vi.useRealTimers());

describe('The places', () => {
  const { layout, plan, data } = page().ending;

  it('puts the winner in the middle, and everybody from place 4 down in the list', () => {
    const l = layout(people([10, 50, 30, 20, 40]));
    expect(l.kind).toBe('podium');
    expect(ids(l.podium)).toEqual(['p4', 'p1', 'p2']);
    expect(l.rest.map(p => [p.id, p.place])).toEqual([['p3', 4], ['p0', 5]]);
  });
  it('lets two winners share the first place, with nobody second', () => {
    const l = layout(people([50, 50, 20]));
    expect(l.podium.map(p => p.place).sort()).toEqual([1, 1, 3]);
  });
  it('never splits players who tie, and shows everybody exactly once', () => {
    const tables = [[5, 4, 3, 3, 3], [5, 4, 3, 3, 3, 3], [5, 5, 5, 1], [5, 4, 4, 4, 4, 4], [9, 9, 9, 9, 9, 9, 1], [3, 2], Array(20).fill(7), Array.from({ length: 20 }, (_, i) => i)];
    for (const scores of tables) {
      const l = layout(people(scores)), up = new Set(l.podium.map(p => p.place));
      expect(ids([...l.podium, ...l.rest]).sort()).toEqual(ids(people(scores)).sort());
      expect(l.rest.filter(p => up.has(p.place))).toEqual([]);
      if (l.kind === 'podium') expect(l.podium.length).toBeLessThanOrEqual(5);
    }
  });
  it('has no contest for one player, nobody with points, or a crowd in the first place', () => {
    expect(layout(people([300])).kind).toBe('solo');
    expect(layout(people([0, 0, 0])).kind).toBe('crowd');
    expect(layout(people([5, 5, 5, 5, 5, 5])).kind).toBe('crowd');
  });
  it('never lets somebody who gave up win', () => {
    const d = data({ scores: { a: 100, b: 900 }, surrenderedBy: 'b' }, { a: 'Anna', b: 'Bo' });
    const l = layout(d.players);
    expect(l.kind).toBe('podium');
    expect(ids(l.podium)).toEqual(['a']);
    expect(ids(l.rest)).toEqual(['b']);
  });
  it('survives a finished message with almost nothing in it', () => {
    expect(data({ surrenderedBy: 'b' }, {}).players).toEqual([]);
    expect(data(undefined).awards).toEqual([]);
  });
  it('steps up from the last place, pauses before the winner and ends within 10 seconds', () => {
    const t = plan('podium', [2, 1, 3], 4);
    expect(t.step[3]).toBeLessThan(t.step[2]);
    expect(t.winner - t.step[2]).toBeGreaterThan(t.step[2] - t.step[3]);
    expect(t.awards).toHaveLength(4);
    expect(t.awards[3] + 2000).toBeLessThan(t.endMs);
  });
});

describe('The awards in words', () => {
  const awards = [{ id: 'fastest', playerId: 'a', value: 1.4 }, { id: 'streak', playerId: 'b', value: 5 }, { id: 'comeback', playerId: 'a', value: 3 }, { id: 'alone', playerId: 'b', value: 1 }];
  const names = { a: 'Anna', b: 'Bo' };
  it('says who and how much', () => {
    expect(page().ending.awardTexts({ awards }, names).map(a => a.text)).toEqual([
      'Anna needed 1.4 seconds', 'Bo had 5 right in a row', 'Anna climbed 3 places', 'Bo was alone with the right answer once']);
  });
  it('speaks Swedish, with a decimal comma', () => {
    expect(page({ language: 'sv' }).ending.awardTexts({ awards }, names).map(a => a.text)).toEqual([
      'Anna behövde 1,4 sekunder', 'Bo hade 5 rätt i rad', 'Anna klättrade 3 placeringar', 'Bo var ensam om rätt svar en gång']);
  });
  it('leaves out what it does not know', () => {
    const { awardTexts } = page().ending;
    expect(awardTexts({}, names)).toEqual([]);
    expect(awardTexts({ awards: [{ id: 'new', playerId: 'a', value: 1 }, { id: 'streak', playerId: 'gone', value: 4 }] }, names)).toEqual([]);
  });
});

describe('The picture', () => {
  const awards = [{ title: 'T', text: 'x', playerId: 'p0' }];
  it('plays each sound once, counts to the real points and takes the confetti away', () => {
    vi.useFakeTimers();
    const { ending, sounds } = page(), el = new El();
    ending(el, { players: people([700, 500, 300]), awards });
    vi.advanceTimersByTime(10000);
    expect(sounds).toEqual(['podium', 'podium', 'winner', 'pop']);
    expect(el.all('qe-score').map(e => e.textContent)).toEqual(['500', '700', '300']);
    expect(el.all('qe-confetti')).toHaveLength(1);
    El.moves.forEach(a => a.onfinish?.());
    expect(el.all('qe-confetti')).toHaveLength(0);
  });
  it('keeps running when the finished message comes twice', () => {
    vi.useFakeTimers();
    const { ending, sounds } = page(), el = new El(), options = { players: people([2, 1]), awards };
    const handle = ending(el, options);
    vi.advanceTimersByTime(4000);
    expect(ending(el, { ...options })).toBe(handle);
    expect(el.children).toHaveLength(1);
    vi.advanceTimersByTime(6000);
    expect(sounds.filter(s => s === 'winner')).toHaveLength(1);
  });
  it('stops everything when destroyed, also twice', () => {
    vi.useFakeTimers();
    const { ending, sounds } = page(), el = new El();
    const handle = ending(el, { players: people([3, 2, 1]), awards });
    vi.advanceTimersByTime(1000);
    handle.destroy();
    handle.destroy();
    expect(vi.getTimerCount()).toBe(0);
    expect(El.moves.every(a => a.cancel.mock.calls.length === 1)).toBe(true);
    expect(el.children).toHaveLength(0);
    vi.advanceTimersByTime(10000);
    expect(sounds).toEqual(['podium']);
  });
  it('shows the end state at once to those who want less motion', () => {
    vi.useFakeTimers();
    const { ending, sounds } = page({ still: true }), el = new El();
    ending(el, { players: people([700, 500, 300]), awards });
    expect(El.moves).toEqual([]);
    expect(el.all('qe-score').map(e => e.textContent)).toEqual(['500', '700', '300']);
    expect(el.all('qe-title').map(e => e.textContent)).toEqual(['P0 wins']);
    vi.advanceTimersByTime(10000);
    expect(sounds).toEqual(['winner']);
  });
  it('never puts a name in as HTML', () => {
    const { ending } = page(), el = new El();
    const handle = ending(el, { players: [{ id: 'a', name: '<img src=x>', score: 5 }, { id: 'b', name: 'Bo', score: 1 }], awards: [] });
    expect(el.all('qe-name').map(e => e.innerHTML)).toEqual(['', '']);
    handle.destroy();
  });
  it('has nothing to break on without players', () => {
    const { ending } = page();
    expect(() => ending(new El(), { players: [], awards: [] }).destroy()).not.toThrow();
    expect(() => ending(new El()).destroy()).not.toThrow();
  });
});
