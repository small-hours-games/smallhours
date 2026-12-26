// The shared TV card table: where people sit, how cards lie, and cards that keep their element.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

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

// What the five games ask for: Palace, Hold'em, Blackjack, Gin Rummy, Sjuan.
const GAMES = {
  palace: { from: 3, to: 6, seat: { w: 372, h: 238, max: 1.24, min: 0.7 }, mid: { w: 660, h: 328, min: 0.84, max: 1.3, core: 480, head: 150, foot: 62 } },
  palaceDuel: { from: 2, to: 2, seat: { w: 312, h: 372, max: 1.5, min: 0.7 }, mid: { w: 572, h: 328, at: 0.54, min: 1, max: 1.3, core: 480, head: 150, foot: 62 } },
  holdem: { from: 2, to: 8, seat: { w: 286, h: 176, max: 1.3 }, mid: { w: 760, h: 290, min: 0.8, max: 1.25, head: 104, foot: 46, core: 420 } },
  blackjack: { from: 1, to: 7, dealer: true, seat: { w: 300, h: 186, max: 1.3 }, mid: { w: 420, h: 290, min: 0.8, max: 1.4, head: 150, foot: 50, at: 0.3 } },
  gin: { from: 2, to: 2, seat: { w: 430, h: 300, max: 1.3 }, mid: { w: 470, h: 290, min: 0.9, max: 1.4, head: 150, foot: 62 } },
  sjuan: { from: 2, to: 5, seat: { w: 330, h: 200, max: 1.25 }, mid: { w: 760, h: 330, min: 0.8, max: 1.3, head: 150, foot: 50 } },
};
const SCREENS = [[1600, 900], [1600, 1200], [2100, 900]];
const touch = (a, b) => a.x - a.w / 2 < b.x + b.w / 2 - 0.1 && b.x - b.w / 2 < a.x + a.w / 2 - 0.1 && a.y - a.h / 2 < b.y + b.h / 2 - 0.1 && b.y - b.h / 2 < a.y + a.h / 2 - 0.1;

describe('places at the table', () => {
  for (const [name, g] of Object.entries(GAMES)) {
    it(`${name}: nobody sits on anybody, on the piles or off the screen`, () => {
      for (const [w, h] of SCREENS) for (let n = g.from; n <= g.to; n++) {
        const at = `${n} at ${w}x${h}`;
        const p = seats.fit(n, { w, h, dealer: g.dealer, seat: g.seat, mid: g.mid });
        const boxes = p.seats.map(s => ({ x: s.x, y: s.y, w: g.seat.w * p.s, h: g.seat.h * p.s }));
        expect(boxes.length, at).toBe(n);
        const row = { x: p.mid.x, y: p.mid.y, w: p.mid.w, h: p.mid.h };
        const words = { x: p.mid.x, y: (p.mid.top + p.mid.bottom) / 2, w: g.mid.core || g.mid.w, h: p.mid.bottom - p.mid.top };
        boxes.forEach((b, i) => {
          expect(b.x - b.w / 2, at).toBeGreaterThan(40);
          expect(b.x + b.w / 2, at).toBeLessThan(w - 40);
          expect(b.y - b.h / 2, at).toBeGreaterThan(40);
          expect(b.y + b.h / 2, at).toBeLessThan(h - 40);
          expect(touch(b, row), at + ' piles').toBe(false);
          expect(touch(b, words), at + ' words').toBe(false);
          boxes.slice(i + 1).forEach(o => expect(touch(b, o), at + ' seats').toBe(false));
        });
        expect(p.m, at).toBeGreaterThanOrEqual((g.mid.min || 0.8) - 0.001);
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
    expect(css).not.toMatch(/blur\(|backdrop-filter|infinite|@keyframes/);
    expect(css.replace(/filter: none/g, '')).not.toMatch(/filter:/);
    for (const t of css.match(/transition:[^;]+/g)) expect(t).toMatch(/^transition: (none|(transform|opacity)\b)/);
  });
  it('gives every card a layer that stays, with no soft shadow: a TV drops to half its frames without', () => {
    expect(css).toMatch(/\n\.ct-card \{[^}]*will-change: transform/);
    expect(css).toMatch(/\n\.ct \.tc-card \{[^}]*box-shadow: 0 calc\([^;]+?\) 0 rgba/);
  });
  it('has its files on the TV page, in order', () => {
    const host = read('host.html');
    const at = ['table-cards.js', 'ai-stage.js', 'card-table-seats.js', 'card-table-cards.js', 'card-table-motion.js', 'card-table-light.js', 'card-table-robots.js', 'card-table-end.js', 'card-table.js'].map(f => host.indexOf('/js/' + f));
    expect(at.every((x, i) => x > 0 && (!i || x > at[i - 1]))).toBe(true);
    expect(host).toContain('/css/card-table.css');
  });
});
