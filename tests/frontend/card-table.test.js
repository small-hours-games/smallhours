// The shared TV card table: where people sit, how cards lie, and cards that keep their element.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';

const read = file => readFileSync(new URL('../../public/' + file, import.meta.url), 'utf8');

/** Just enough of an element for a group of cards. */
class El {
  constructor() {
    this.children = []; this.parentNode = null; this.innerHTML = ''; this.className = '';
    this.style = {}; this.classList = { set: new Set(), toggle: (c, on) => { on ? this.classList.set.add(c) : this.classList.set.delete(c); } };
  }
  appendChild(c) { c.remove(); c.parentNode = this; this.children.push(c); return c; }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(x => x !== this); this.parentNode = null; }
}

const context = { document: { createElement: () => new El() }, SH: {} };
context.window = context;
runInNewContext(read('js/table-cards.js') + '\n' + read('js/card-table-seats.js') + '\n' + read('js/card-table-cards.js'), context);
const { cardTableSeats: seats, cardTableCards: cards } = context.SH;

// What the five games ask for, read from their own TV scripts, on the shared table's defaults for the words.
const ask = (folder, table) => {
  const page = { SH: { registerGame() {}, aliasGame() {} }, innerWidth: 1920, innerHeight: 1080 };
  page.window = page;
  runInNewContext(readFileSync(new URL('../../games/' + folder + '/client/tv.js', import.meta.url), 'utf8') + '\nvar asked = ' + table + ';', page);
  const of = (v, n) => (typeof v === 'function' ? v(n) : v);
  return { dealer: page.asked.dealer, seat: n => of(page.asked.seat, n), mid: n => ({ head: 150, foot: 62, core: 470, ...of(page.asked.mid, n) }) };
};
const GAMES = {
  palace: { from: 2, to: 6, ...ask('card-palace', 'SH_TABLE') },
  gin: { from: 2, to: 2, ...ask('card-gin-rummy', 'GR_TABLE') },
  sjuan: { from: 2, to: 8, ...ask('card-sjuan', 'SJ_TABLE') },
  blackjack: { from: 1, to: 8, ...ask('card-blackjack', 'BJ_TABLE') },
  holdem: { from: 2, to: 8, ...ask('card-texas-holdem', 'TH_TABLE') },
  hearts: { from: 4, to: 4, ...ask('card-hearts', 'HT_TABLE') },
};
const SCREENS = [[1600, 900], [1600, 1200], [2100, 900]];
const touch = (a, b) => a.x - a.w / 2 < b.x + b.w / 2 - 0.1 && b.x - b.w / 2 < a.x + a.w / 2 - 0.1 && a.y - a.h / 2 < b.y + b.h / 2 - 0.1 && b.y - b.h / 2 < a.y + a.h / 2 - 0.1;

describe('places at the table', () => {
  for (const [name, g] of Object.entries(GAMES)) {
    it(`${name}: nobody sits on anybody, on the piles or off the screen`, () => {
      for (const [w, h] of SCREENS) for (let n = g.from; n <= g.to; n++) {
        const at = `${n} at ${w}x${h}`;
        const seat = g.seat(n), mid = g.mid(n);
        const p = seats.fit(n, { w, h, dealer: g.dealer, seat, mid });
        const boxes = p.seats.map(s => ({ x: s.x, y: s.y, w: seat.w * p.s, h: seat.h * p.s }));
        expect(boxes.length, at).toBe(n);
        const row = { x: p.mid.x, y: p.mid.y, w: p.mid.w, h: p.mid.h };
        const words = { x: p.mid.x, y: (p.mid.top + p.mid.bottom) / 2, w: mid.core, h: p.mid.bottom - p.mid.top };
        boxes.forEach((b, i) => {
          expect(b.x - b.w / 2, at).toBeGreaterThan(40);
          expect(b.x + b.w / 2, at).toBeLessThan(w - 40);
          expect(b.y - b.h / 2, at).toBeGreaterThan(40);
          expect(b.y + b.h / 2, at).toBeLessThan(h - 40);
          expect(touch(b, row), at + ' piles').toBe(false);
          expect(touch(b, words), at + ' words').toBe(false);
          boxes.slice(i + 1).forEach(o => expect(touch(b, o), at + ' seats').toBe(false));
        });
        expect(p.m, at).toBeGreaterThanOrEqual(mid.min - 0.001);
      }
    });
  }

  it('is the same on both sides, for every number of people', () => {
    for (const dealer of [false, true]) for (let n = 1; n <= 8; n++) {
      const list = seats.places(n, { w: 1600, h: 900, seatW: 280, seatH: 170, dealer });
      const key = (x, y) => Math.round(x) + ',' + Math.round(y);
      const there = new Set(list.map(p => key(p.x, p.y)));
      expect(there.size).toBe(n);
      list.forEach(p => expect(there.has(key(1600 - p.x, p.y)), `${n} ${dealer}`).toBe(true));
    }
  });

  it('goes clockwise, and leaves the top to the house when there is a dealer', () => {
    const turn = (list, cy) => list.map(p => Math.atan2(p.y - cy, p.x - 800));
    for (let n = 3; n <= 8; n++) {
      const a = turn(seats.places(n, { w: 1600, h: 900, seatW: 280, seatH: 170 }), 450);
      const steps = a.map((v, i) => ((a[(i + 1) % n] - v) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI));
      expect(steps.reduce((x, y) => x + y, 0), String(n)).toBeCloseTo(2 * Math.PI, 5);
    }
    const bj = seats.places(7, { w: 1600, h: 900, seatW: 280, seatH: 170, dealer: true });
    expect(bj[0].x).toBeGreaterThan(1200);
    expect(bj[6].x).toBeLessThan(400);
    expect(bj.some(p => Math.abs(p.x - 800) < 300 && p.y < 450)).toBe(false);
  });
});

describe('cards on the table', () => {
  const card = (id, rank = 5, suit = 'h') => ({ id, rank, suit });

  it('keeps the element of a card that is still there, and drops the ones that left', () => {
    const el = new El();
    const a = cards.show(el, [card('a'), card('b')], { lay: 'pile' });
    expect(a.fresh.length).toBe(2);
    const b = cards.show(el, [card('b'), card('c')], { lay: 'pile' });
    expect(b.all[0]).toBe(a.all[1]);
    expect(b.fresh).toEqual([b.all[1]]);
    expect(el.children).toEqual([...b.all]);
  });

  it('shows face-down cards for a number, and never a value', () => {
    const el = new El();
    const { all } = cards.show(el, 4, { lay: 'fan' });
    expect(all.length).toBe(4);
    all.forEach(c => { expect(c.innerHTML).toContain('tc-back'); expect(c.innerHTML).not.toContain('tc-art'); });
  });

  it('makes a new element when a card is turned over', () => {
    const el = new El();
    const down = cards.show(el, [{ key: 'x', card: null }]).all[0];
    const up = cards.show(el, [{ key: 'x', card: card('x') }]);
    expect(up.fresh[0]).not.toBe(down);
    expect(el.children.length).toBe(1);
  });

  it('squeezes a big hand into its width instead of growing', () => {
    const items = n => cards.items(n);
    expect(cards.lay.fan(items(20), { max: 3 }).w).toBeCloseTo(3);
    expect(cards.lay.fan(items(3), { max: 3 }).w).toBeLessThan(3);
    expect(cards.lay.row(items(2), { slots: 5 }).w).toBe(cards.lay.row(items(5), { slots: 5 }).w);
  });
});

describe('chips by amount', () => {
  it('shows more chips for more money, never too many, and none for nothing', () => {
    let last = 0;
    for (const n of [0, 1, 5, 10, 40, 95, 420, 1000, 9000, 1e6]) {
      const list = cards.chipsFor(n);
      expect(list.length, String(n)).toBeGreaterThanOrEqual(last);
      expect(list.length).toBeLessThanOrEqual(15);
      last = list.length;
    }
    expect(cards.chipsFor(0)).toEqual([]);
    expect(cards.chipsFor(undefined)).toEqual([]);
  });
  it('uses the same elements again when the amount changes', () => {
    const el = new El();
    el.style.setProperty = () => {};
    context.document.createElement = () => { const e = new El(); e.style.setProperty = () => {}; return e; };
    cards.chips(el, 5000);
    const first = [...el.children];
    cards.chips(el, 5);
    expect(el.children.filter(c => !c.hidden).length).toBeLessThan(first.length);
    cards.chips(el, 5000);
    expect(el.children).toEqual(first);
  });
});

describe('movement leaves nothing behind', () => {
  it('never shows a card that was swept away: the same card coming back gets a new element', () => {
    const el = new El(), a = { id: 'a', rank: 5, suit: 'h' };
    const old = cards.show(el, [a]).all[0];
    old._gone = true;
    const now = cards.show(el, [a]);
    expect(now.fresh[0]).not.toBe(old);
    expect(el.children).toEqual(now.all);
  });
  it('gives a new table its card pictures later, a few at a time, but keeps their elements', () => {
    const el = new El(), jobs = [];
    const { all } = cards.show(el, 3, { soon: fn => jobs.push(fn) });
    expect(all.every(c => c.innerHTML === '')).toBe(true);
    jobs.forEach(fn => fn());
    expect(all.every(c => c.innerHTML.includes('tc-back'))).toBe(true);
  });
  it('ends every big moment within 1.6 seconds', () => {
    const src = read('js/card-table-end.js');
    const part = src.slice(src.indexOf('function moments'));
    for (const m of part.matchAll(/duration: (?:k\.twice \? 300 : )?(\d+)/g)) expect(+m[1]).toBeLessThan(1600);
    for (const kind of ['burn', 'gin', 'knock', 'blackjack', 'allin', 'bust', 'win']) expect(src).toMatch(new RegExp('\\b' + kind + ': \\{ word'));
  });
});

describe('words and numbers', () => {
  const page = { SH: {}, document: { getElementById: () => null } };
  page.window = page;
  runInNewContext(read('js/table-cards.js') + '\n' + read('js/card-table.js') + '\n' + read('js/card-table-end.js'), page);
  const { cardTableMoney: money, cardTableWords: words, cardTableRanks: ranks, cardTableEnd: end } = page.SH;

  it('writes long numbers with spaces', () => {
    expect([0, 980, 9800, 25000, 1000020, -25000].map(money)).toEqual(['0', '980', '9800', '25\u00a0000', '1\u00a0000\u00a0020', '-25\u00a0000']);
  });
  it('shortens the name, never what happened, and escapes both', () => {
    expect(words('Bo<b> wins 8000', ['Bo', 'Bo<b>'])).toBe('<span class="ct-words-named"><b>Bo&lt;b&gt;</b><i> wins 8000</i></span>');
    expect(words('Place your bets', ['Bo'])).toBe('<span>Place your bets</span>');
  });
  it('gives the same value the same place', () => {
    const chips = { a: 9, b: 9, c: 4 };
    expect(ranks(['a', 'b', 'c'], id => chips[id])).toEqual({ a: 2, b: 2, c: 4 });
  });
  it('ends with eight people in two rows of four, and five in one', () => {
    const rows = n => {
      let box = null;
      page.document.createElement = () => (box = { classList: { toggle() {} }, querySelector: () => ({}) });
      end({ el: { appendChild() {} }, go: { still: () => true }, name: id => id, face: () => 'x', fit() {} }, { title: 'Ada wins!', places: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, label: '2nd' })) });
      return box.innerHTML.split('<ol>').slice(1).map(r => r.split('<li').length - 1);
    };
    expect([5, 6, 7, 8].map(rows)).toEqual([[5], [3, 3], [4, 3], [4, 4]]);
  });
});

describe('flying chips', () => {
  it('reads all places once before the first chip moves, and uses the chips again', () => {
    const log = [], made = [], waiting = [];
    const page = { SH: context.SH, tcReducedMotion: () => false, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, clearTimeout() {},
      document: { createElement: () => { const e = { style: { set left(v) { log.push('write'); }, setProperty() {}, removeProperty() {} }, animate: () => { const a = { finish() { a.onfinish(); } }; waiting.push(a); return a; }, getAnimations: () => [] }; made.push(e); return e; } } };
    page.window = page;
    runInNewContext(read('js/card-table-motion.js'), page);
    const go = page.SH.cardTableMotion({ getBoundingClientRect: () => { log.push('read'); return { left: 0, top: 0 }; }, appendChild() {} });
    const at = { left: 5, top: 5, width: 10, height: 10 }, list = Array.from({ length: 8 }, () => ({ from: at, to: at, amount: 500, most: 2 }));
    go.chips(list);
    expect(made.length).toBe(16);
    expect(log.filter(x => x === 'read').length).toBe(1);
    expect(log[0]).toBe('read');
    waiting.splice(0).forEach(a => a.onfinish());
    go.chips(list);
    expect(made.length).toBe(16);
  });
});

describe('the middle stays the middle', () => {
  it('Palace keeps its pile on the centre line, with equal room on both sides', () => {
    const tv = readFileSync(new URL('../../games/card-palace/client/tv.js', import.meta.url), 'utf8');
    expect(tv).toContain("centre: 'pile'");
    expect(read('css/card-table.css')).toMatch(/\.ct-row\.is-centred \{[^}]*minmax\(0, 1fr\) auto minmax\(0, 1fr\)/);
  });
});

describe('the table is cheap for a TV', () => {
  const css = read('css/card-table.css');
  it('never blurs, filters or animates for ever', () => {
    expect(css).not.toMatch(/blur\(|infinite|@keyframes/);
    expect(css.replace(/(backdrop-)?filter: none/g, '')).not.toMatch(/filter:/);
    for (const t of css.match(/transition:[^;]+/g)) expect(t).toMatch(/^transition: (none|(transform|opacity)\b)/);
  });
  it('gives every card a layer that stays, with no soft shadow: a TV drops to half its frames without', () => {
    expect(css).toMatch(/\n\.ct-card \{[^}]*will-change: transform/);
    expect(css).toMatch(/\n\.ct \.tc-card \{[^}]*box-shadow: 0 calc\([^;]+?\) 0 rgba/);
  });
  it('keeps the layer of a chip between two flights', () => {
    expect(css).toMatch(/\n\.ct-chip\.is-fly \{ opacity: 0\.002; will-change: transform, opacity/);
    expect(read('js/card-table-motion.js')).not.toMatch(/el\.hidden/);
  });
  it('has its files on the TV page, in order', () => {
    const host = read('host.html');
    const at = ['table-cards.js', 'ai-stage.js', 'card-table-seats.js', 'card-table-cards.js', 'card-table-motion.js', 'card-table-light.js', 'card-table-robots.js', 'card-table-end.js', 'card-table.js'].map(f => host.indexOf('/js/' + f));
    expect(at.every((x, i) => x > 0 && (!i || x > at[i - 1]))).toBe(true);
    expect(host).toContain('/css/card-table.css');
  });
});
