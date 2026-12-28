// The studio of the quiz games on the TV (public/js/quiz-stage.js): everything fits, elements stay, timers stop.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { tvPage } from './quiz-tv-page.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const people = (n, more = {}) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'Player ' + i, avatarHtml: '<svg id="' + i + '"></svg>', score: 0, place: 1, streak: 0, ...more }));
const answers = ['One', 'Two', 'Three', 'Four'];
function stage(kind = 'quiz') {
  const page = tvPage();
  const s = page.SH.quizStage(page.root, { colour: '#38bdf8', kind });
  return { page, s, cards: () => s.cards(answers.map((text, i) => ({ key: i, ...page.SH.quizStage.ANSWERS[i], text }))) };
}

describe('the plan of the picture', () => {
  const { pure } = tvPage().SH.quizStage;

  it('keeps title, answers and podiums apart and on the screen, for 0 to 13 cards and 1 to 20 people', () => {
    for (let cards = 0; cards <= 13; cards++) for (let n = 1; n <= 20; n++) {
      const p = pure.plan(cards, n), at = `${cards} cards, ${n} people`;
      expect(p.title.h, at).toBeGreaterThanOrEqual(120);
      if (cards) {
        expect(p.rows * p.cols, at).toBeGreaterThanOrEqual(cards);
        expect(p.cols * p.card.w + 24 * (p.cols - 1), at).toBeLessThanOrEqual(pure.W - 80);
        expect(p.title.top + p.title.h, at).toBeLessThan(p.cardsTop);
        expect(p.cardsTop + p.rows * (p.card.h + p.card.gap), at).toBeLessThanOrEqual(p.footTop);
      }
      const f = p.foot;
      expect(f.rows * f.per, at).toBeGreaterThanOrEqual(n);
      expect(f.per * (f.w + f.gap) - f.gap, at).toBeLessThanOrEqual(pure.W - 80);
      expect(f.w, at).toBeGreaterThanOrEqual(136);
      expect(p.footTop + f.rows * f.h + (f.rows - 1) * 8, at).toBeLessThanOrEqual(pure.H);
    }
  });

  it('gives everybody a row of their own in the standings', () => {
    for (let n = 2; n <= 20; n++) {
      const t = pure.table(n), spots = Array.from({ length: n }, (_, i) => pure.slotAt(t, i));
      expect(new Set(spots.map(s => s.x + ',' + s.y)).size).toBe(n);
      spots.forEach(s => {
        expect(s.x).toBeGreaterThanOrEqual(0);
        expect(s.x + t.w).toBeLessThanOrEqual(pure.W);
        expect(s.y).toBeGreaterThanOrEqual(100);
        expect(s.y + t.h).toBeLessThanOrEqual(pure.H);
      });
    }
  });

  it('makes long texts smaller, but keeps them readable', () => {
    const words = n => 'monument '.repeat(Math.ceil(n / 9)).slice(0, n);
    const h = pure.plan(4, 20).title.h - 28;
    expect(pure.textSize('Which planet has the most moons?', 1440, h, pure.TITLE)).toBeGreaterThanOrEqual(66);
    expect(pure.textSize(words(300), 1440, h, pure.TITLE)).toBeGreaterThanOrEqual(33);
    expect(pure.textSize('Mars', 580, 112, pure.ANSWER)).toBe(44);
    expect(pure.textSize(words(120), 580, 112, pure.ANSWER)).toBeGreaterThanOrEqual(23);
    expect(pure.linesOf('aaaaaaaaaaaa', 5)).toBe(3);
  });

  it('orders by place, and ties as they came', () => {
    expect(pure.slots([{ id: 'a', place: 2 }, { id: 'b', place: 1 }, { id: 'c', place: 2 }], 'place')).toEqual({ b: 0, a: 1, c: 2 });
  });
});

describe('the stage', () => {
  it('is one per screen, and is made again when the page emptied the game area', () => {
    const { page, s } = stage();
    expect(page.SH.quizStage(page.root, {})).toBe(s);
    page.root.textContent = '';
    const again = page.SH.quizStage(page.root, {});
    expect(again).not.toBe(s);
    expect(page.root.children).toHaveLength(1);
  });

  it('makes no new elements and starts no movement when the same state comes again', () => {
    const { page, s, cards } = stage();
    const draw = () => { s.scene('question'); s.people(people(12)); s.title('Q'); cards(); s.clock(15, 15); s.locked(['p1']); s.badge('p1', 'double'); };
    draw();
    const made = page.made;
    page.classes.length = 0;
    draw();
    expect(page.made).toBe(made);
    expect(page.classes).not.toContain('is-hopping');
  });

  it('keeps the order of the podiums; newcomers stand last', () => {
    const { page, s } = stage();
    s.people(people(3));
    s.people([...people(4)].reverse());
    expect(page.has('qs-seat').map(e => e.attrs['data-player-id'])).toEqual(['p0', 'p1', 'p2', 'p3']);
    s.people(people(4).slice(1));
    expect(page.has('qs-seat')).toHaveLength(3);
  });

  it('writes names and answers as text, never as HTML', () => {
    const { page, s } = stage();
    s.people([{ ...people(1)[0], name: '<img src=x>' }]);
    s.cards([{ key: 1, text: '<b>x</b>' }, { key: 2, text: 'y' }]);
    expect(page.has('qs-name')[0].textContent).toBe('<img src=x>');
    expect(page.has('qs-card-text')[0].textContent).toBe('<b>x</b>');
    expect(page.has('qs-name')[0].html + page.has('qs-card-text')[0].html).toBe('');
  });

  it('counts the seconds down with a tick in the last five, and not when the clock is gone', () => {
    const { page, s } = stage();
    s.clock(7, 15);
    expect(page.has('qs-secs')[0].textContent).toBe('7');
    vi.advanceTimersByTime(3500);
    s.clock(3.5, 15);   // a message in between changes nothing
    expect(page.has('qs-secs')[0].textContent).toBe('4');
    expect(page.sounds).toEqual(['tick', 'tick']);
    s.clock(null);
    vi.advanceTimersByTime(5000);
    expect(page.sounds).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts the standings at the old places and climbs to the new ones', () => {
    const { page, s } = stage();
    const rows = [{ id: 'a', name: 'A', score: 900, points: 900, place: 1, was: 2, streak: 1, gap: 0 }, { id: 'b', name: 'B', score: 500, points: 0, place: 2, was: 1, streak: 0, gap: 400 }];
    s.scene('standings');
    s.standings(rows);
    const [a, b] = page.has('qs-row'), before = [a.style.transform, b.style.transform];
    expect(page.has('qs-row-score').map(e => e.textContent)).toEqual(['0', '500']);
    vi.advanceTimersByTime(2500);
    s.standings(rows);
    expect([b.style.transform, a.style.transform]).toEqual(before);
    expect(page.has('qs-row-score').map(e => e.textContent)).toEqual(['900', '500']);
    expect(page.has('qs-row-gap').map(e => e.textContent)).toEqual(['In the lead', '−400']);
  });

  it('draws the end at once when it is asked to be quiet', () => {
    const { page, s } = stage();
    s.scene('standings');
    s.standings([{ id: 'a', name: 'A', score: 900, points: 900, place: 1, was: 2 }, { id: 'b', name: 'B', score: 500, points: 0, place: 2, was: 1, gap: 400 }], { quiet: true });
    expect(page.has('qs-row-score')[0].textContent).toBe('900');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels s.later when the scene changes, and everything when it is destroyed', () => {
    const { page, s, cards } = stage(), fn = vi.fn();
    s.scene('reveal');
    s.later(100, fn);
    s.scene('standings');
    vi.advanceTimersByTime(200);
    expect(fn).not.toHaveBeenCalled();
    s.countdown(5, { title: 'Quiz', lines: ['a'] });
    s.scene('question');
    s.people(people(2)); s.people(people(2, { score: 700 })); cards(); s.clock(9, 15); s.big('Last question', 'Counts double'); s.react('p1', '🔥'); s.later(100, fn);
    expect(vi.getTimerCount()).toBeGreaterThan(3);
    s.destroy();
    expect(vi.getTimerCount()).toBe(0);
    expect(page.root.children).toHaveLength(0);
  });

  it('takes the reactions and the large words away by itself', () => {
    const { page, s } = stage();
    s.scene('reveal');
    s.people(people(2));
    s.react('p1', '🔥'); s.react('nobody', '🔥');
    s.big('Last question');
    expect(page.has('qs-react')).toHaveLength(1);
    expect(page.has('qs-big')[0].hidden).toBe(false);
    vi.advanceTimersByTime(1800);
    expect(page.has('qs-react')).toHaveLength(0);
    expect(page.has('qs-big')[0].hidden).toBe(true);
  });
});
