// The record of Music Quiz on the TV: it turns with the song and gives nothing away before the answer.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';

const read = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');

class El {
  constructor() {
    this.children = []; this.className = ''; this.textContent = ''; this.on = new Set();
    this.classList = { toggle: (c, on) => { if (on) this.on.add(c); else this.on.delete(c); } };
  }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(x => x !== this); this.parentNode = null; }
  find(cls) { if (this.className === cls) return this; for (const c of this.children) { const f = c.find(cls); if (f) return f; } return null; }
}
function record() {
  const ctx = { document: { createElement: () => new El() }, setTimeout, clearTimeout };
  ctx.window = ctx;
  runInNewContext(read('games/quiz-trivia/client/tv-lib/quiz-record.js'), ctx);
  const r = ctx.SH.quizRecord();
  return { ...r, has: c => r.el.on.has(c), text: c => r.el.find(c).textContent, img: () => r.el.find('qr-sleeve').children[0] };
}
const ask = (id = 'a') => ({ phase: 'question', timeLeft: 20, timeTotal: 20, question: { id, category: '80s Hits', media: { preview: 'p' } } });
const tell = (timeLeft = 7, id = 'a') => ({ phase: 'reveal', timeLeft, timeTotal: 7, question: { id, category: '80s Hits', media: { preview: 'p', title: 'Take On Me', artist: 'a-ha', cover: 'c.jpg' } } });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('The record', () => {
  it('turns while the song is asked about, and stops at the reveal and in between', () => {
    const r = record();
    r.sync(ask());
    expect(r.has('is-playing')).toBe(true);
    expect(r.text('qr-genre')).toBe('80s Hits');
    r.sync({ ...ask(), phase: 'locked' });
    expect(r.has('is-playing')).toBe(true);
    r.sync(tell());
    expect(r.has('is-playing')).toBe(false);
    r.sync(ask('b'));
    r.sync({ phase: 'between' });
    expect(r.has('is-playing')).toBe(false);
  });
  it('uncovers the song with the right answer, 1.4 s into the reveal, however many messages come', () => {
    const r = record();
    r.sync(ask());
    r.sync(tell(7));
    vi.advanceTimersByTime(1000);
    r.sync(tell(6));
    expect(r.has('has-sleeve')).toBe(true);
    expect(r.has('is-open')).toBe(false);
    expect(r.text('qr-title')).toBe('');
    vi.advanceTimersByTime(400);
    expect(r.has('is-open')).toBe(true);
    expect([r.text('qr-title'), r.text('qr-artist')]).toEqual(['Take On Me', 'a-ha']);
  });
  it('is open at once on a page that loads during the reveal', () => {
    const r = record();
    r.sync(tell(6.8));
    expect(r.has('is-open')).toBe(true);
    expect(r.has('is-live')).toBe(false);
  });
  it('keeps the drawn sleeve when the cover is missing or broken', () => {
    const r = record();
    r.sync(tell());
    r.img().onerror();
    expect(r.img()).toBeUndefined();
    expect(r.has('has-cover')).toBe(false);
    expect(r.has('is-open')).toBe(true);
    const none = tell(7, 'b');
    delete none.question.media.cover;
    r.sync(none);
    expect(r.img()).toBeUndefined();
    expect(r.text('qr-title')).toBe('Take On Me');
  });
  it('forgets the last song when a new question comes, also in the middle of the reveal', () => {
    const r = record(), el = r.el;
    r.sync(ask());
    r.sync(tell());
    const late = r.img();
    r.sync(ask('b'));
    vi.advanceTimersByTime(5000);
    expect(late.onload).toBe(null);
    expect([r.has('is-open'), r.has('has-sleeve'), r.text('qr-title')]).toEqual([false, false, '']);
    expect(r.el).toBe(el);
  });
  it('leaves no timer behind, and can be destroyed twice', () => {
    const r = record();
    r.sync(ask());
    r.sync(tell());
    r.destroy();
    r.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('takes a message without a question or a song', () => {
    const r = record();
    expect(() => { r.sync(); r.sync({ phase: 'finished' }); r.sync({ phase: 'reveal', question: { id: 'x' } }); }).not.toThrow();
    expect(r.has('has-sleeve')).toBe(false);
  });
  it('has Swedish for its own words', () => {
    const sv = {};
    new Function('SH', read('games/quiz-trivia/client/lib/texts-sv.js'))({ addTexts: (_l, more) => Object.assign(sv, more) });
    expect(Object.keys(sv)).toEqual(expect.arrayContaining(['Genre', 'Song playing']));
  });
});
