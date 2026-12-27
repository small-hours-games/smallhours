import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';

function loadKit() {
  const context = { Math, Object, String };
  runInNewContext(readFileSync(new URL('../../public/js/table-cards.js', import.meta.url), 'utf8'), context);
  return context;
}

const kit = loadKit();
const card = (rank, suit, id = rank + suit) => ({ id, rank, suit });

describe('renderTableCard', () => {
  it('shows A for rank 1 and Palace ace-high 14, and court names', () => {
    expect(kit.renderTableCard(card(1, 's'))).toContain('<span class="tc-rank">A</span>');
    expect(kit.renderTableCard(card(14, 'h'))).toContain('<span class="tc-rank">A</span>');
    expect(kit.renderTableCard(card(12, 'd'))).toContain('QUEEN');
    expect(kit.renderTableCard(card(7, 'c'))).toContain('<span class="tc-rank">7</span>');
  });

  it('colours hearts and diamonds red only', () => {
    expect(kit.renderTableCard(card(5, 'h'))).toContain('tc-red');
    expect(kit.renderTableCard(card(5, 'd'))).toContain('tc-red');
    expect(kit.renderTableCard(card(5, 's'))).not.toContain('tc-red');
  });

  it('renders a back for face-down or unknown cards, without revealing the card', () => {
    const html = kit.renderTableCard(card(9, 'h'), { facedown: true });
    expect(html).toContain('tc-back');
    expect(html).not.toContain('tc-rank');
    expect(kit.renderTableCard(null)).toContain('tc-back');
  });

  it('adds meld, selection and NEW states with badges', () => {
    expect(kit.renderTableCard(card(3, 's'), { meld: 'set' })).toMatch(/tc-meld-set[\s\S]*>SET</);
    expect(kit.renderTableCard(card(3, 's'), { meld: 'run' })).toMatch(/tc-meld-run[\s\S]*>RUN</);
    expect(kit.renderTableCard(card(3, 's'), { selected: true })).toContain('tc-selected');
    expect(kit.renderTableCard(card(3, 's'), { isNew: true, meld: 'set' })).toContain('>NEW<');
  });

  it('escapes card ids and badge text', () => {
    const html = kit.renderTableCard(card(4, 'c', '"><img src=x onerror=alert(1)>'), { badge: '<b>' });
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<b>');
    expect(html).toContain('data-card-id="&quot;&gt;&lt;img');
  });
});

describe('renderTableStack', () => {
  it('shows an empty slot, or up to 3 layers under the top card', () => {
    expect(kit.renderTableStack(null, 0, { emptyLabel: 'Empty' })).toContain('tc-empty');
    const html = kit.renderTableStack([card(2, 'h'), card(3, 'h'), card(4, 'h')], 30, {});
    expect((html.match(/tc-layer[ "]/g) || []).length).toBe(3);
    expect(html).toMatch(/tc-top[\s\S]*tc-rank">4</);
  });
});

describe('orderHand', () => {
  const hand = [card(9, 'h'), card(2, 's'), card(9, 'c'), card(13, 'd')];

  it('sorts by rank or by suit', () => {
    expect(kit.orderHand(hand, 'rank').map(c => c.id)).toEqual(['2s', '9h', '9c', '13d']);
    expect(kit.orderHand(hand, 'suit').map(c => c.id)).toEqual(['2s', '9h', '9c', '13d'].sort((a, b) => {
      const order = { s: 0, h: 1, c: 2, d: 3 };
      return order[a.slice(-1)] - order[b.slice(-1)];
    }));
  });

  it('puts meld cards first, grouped, then deadwood by rank', () => {
    const melds = [{ type: 'set', cards: [card(9, 'c'), card(9, 'h')] }];
    expect(kit.orderHand(hand, 'melds', null, melds).map(c => c.id)).toEqual(['9h', '9c', '2s', '13d']);
  });

  it('keeps a custom order across updates: new cards last, removed cards dropped', () => {
    const order = ['13d', '9c', '2s', '9h'];
    const next = [card(9, 'h'), card(2, 's'), card(13, 'd'), card(5, 'd')]; // 9c discarded, 5d drawn
    expect(kit.orderHand(next, 'custom', order).map(c => c.id)).toEqual(['13d', '2s', '9h', '5d']);
  });

  it('moves an id to a target position', () => {
    expect(kit.tcMoveId(['a', 'b', 'c', 'd'], 'd', 'b')).toEqual(['a', 'd', 'b', 'c']);
    expect(kit.tcMoveId(['a', 'b'], 'x', 'b')).toEqual(['a', 'b']);
  });
});

describe('renderHandRack', () => {
  const ten = Array.from({ length: 10 }, (_, i) => card(i + 1, 'h'));

  it('uses two rows for a 10-card rack and one row for a fan', () => {
    expect((kit.renderHandRack(ten, { layout: 'rack' }).match(/"tc-rack-row"/g) || []).length).toBe(2);
    expect((kit.renderHandRack(ten, { layout: 'fan' }).match(/"tc-rack-row"/g) || []).length).toBe(1);
    expect((kit.renderHandRack(ten.slice(0, 5), { layout: 'rack' }).match(/"tc-rack-row"/g) || []).length).toBe(1);
  });

  it('keeps every row within the available width', () => {
    const html = kit.renderHandRack(Array.from({ length: 20 }, (_, i) => card((i % 13) + 1, 'sdhc'[i % 4], 'c' + i)), { layout: 'fan', width: 340 });
    const width = Number(html.match(/tc-rack-row" style="width:(\d+)px/)[1]);
    expect(width).toBeLessThanOrEqual(340);
  });

  it('passes per-card options through', () => {
    const html = kit.renderHandRack([card(4, 's')], { cardOpts: () => ({ selected: true }) });
    expect(html).toContain('tc-selected');
  });
});

describe('classifyHandGesture', () => {
  it('tells taps, upward swipes and drags apart', () => {
    expect(kit.classifyHandGesture({ dx: 3, dy: -4 })).toBe('tap');
    expect(kit.classifyHandGesture({ dx: 10, dy: -80 })).toBe('swipe-up');
    expect(kit.classifyHandGesture({ dx: 90, dy: -60 })).toBe('drag');
    expect(kit.classifyHandGesture({ dx: 0, dy: 70 })).toBe('drag');
  });
});

describe('tcNum', () => {
  it('keeps numbers and turns anything else into 0', () => {
    expect(kit.tcNum(12)).toBe(12);
    expect(kit.tcNum('7')).toBe(7);
    expect(kit.tcNum('<img src=x onerror=alert(1)>')).toBe(0);
    expect(kit.tcNum(undefined)).toBe(0);
    expect(kit.tcNum(Infinity)).toBe(0);
  });
});

describe('flick detection', () => {
  it('counts a short, fast upward throw as a play', () => {
    expect(kit.classifyHandGesture({ dx: 4, dy: -30, vx: 0.1, vy: -1.2 })).toBe('swipe-up');
    expect(kit.classifyHandGesture({ dx: 4, dy: -30, vx: 0.1, vy: -0.2 })).toBe('drag');
    expect(kit.classifyHandGesture({ dx: 40, dy: -30, vx: 1.5, vy: -1 })).toBe('drag');
  });

  it('counts a slow drag released high up the screen as a play', () => {
    expect(kit.classifyHandGesture({ dx: 30, dy: -45, releaseRatio: 0.25 })).toBe('swipe-up');
    expect(kit.classifyHandGesture({ dx: 30, dy: -45, releaseRatio: 0.6 })).toBe('drag');
  });

  it('measures release velocity and drops it after a pause', () => {
    const samples = [0, 16, 32, 48, 64, 80].map(t => ({ x: 100, y: 500 - t, t }));
    const v = kit.tcReleaseVelocity(samples, 80);
    expect(v.vy).toBeCloseTo(-1, 5);
    expect(kit.tcReleaseVelocity(samples, 200)).toEqual({ vx: 0, vy: 0 });
  });
});

describe('move log and pile', () => {
  it('keeps new events, skips repeats and restarts with a new game', () => {
    let log = kit.tcLogPush([], { seq: 1, kind: 'play' });
    log = kit.tcLogPush(log, { seq: 1, kind: 'play' });
    log = kit.tcLogPush(log, { seq: 2, kind: 'burn' });
    expect(log.map(e => e.seq)).toEqual([1, 2]);
    expect(kit.tcLogPush(log, { seq: 1, kind: 'play' }).map(e => e.seq)).toEqual([1]);
  });

  it('describes moves in plain words', () => {
    const name = id => ({ bot_1: 'Robo' })[id] || id;
    expect(kit.tcEventText({ kind: 'pickup', by: 'bot_1', count: 5 }, name)).toBe('Robo picked up 5 cards');
    expect(kit.tcEventText({ kind: 'burn', by: 'bot_1', cards: [{ id: 'c1', suit: 's', rank: 10 }] }, name)).toBe('Robo burned the pile with 10♠');
  });

  it('gives a card the same pile tilt every time', () => {
    expect(kit.tcPileTilt('c17')).toEqual(kit.tcPileTilt('c17'));
    expect(kit.tcPileTilt('c17')).not.toEqual(kit.tcPileTilt('c18'));
  });
});

describe('four-colour suits', () => {
  it('uses the four-colour art for clubs and diamonds A to 10 only, when switched on', () => {
    const k = loadKit();
    expect(k.tcFaceUrl(card(7, 'c'))).toBe('/cards/faces/CLUB-7.svg');
    k.tcSetFourColour(true);
    expect(k.tcFaceUrl(card(7, 'c'))).toBe('/cards/faces-4c/CLUB-7.svg');
    expect(k.tcFaceUrl(card(14, 'd'))).toBe('/cards/faces-4c/DIAMOND-1.svg');
    expect(k.tcFaceUrl(card(12, 'd'))).toBe('/cards/faces/DIAMOND-12-QUEEN.svg');
    expect(k.tcFaceUrl(card(7, 'h'))).toBe('/cards/faces/HEART-7.svg');
    expect(k.tcFaceUrl(card(7, 's'))).toBe('/cards/faces/SPADE-7.svg');
  });

  it('marks cards and chips with their suit so the index can be coloured', () => {
    expect(kit.renderTableCard(card(5, 'c'))).toContain('tc-suit-c');
    expect(kit.renderCardChip(card(5, 'd'))).toContain('tc-chip-d');
  });
});

describe('stacked hand', () => {
  it('groups same ranks in order of first appearance', () => {
    const groups = kit.tcStackHand([card(6, 'h'), card(2, 's'), card(6, 'c'), card(6, 'd'), card(9, 'h')]);
    expect(groups.map(g => g.card.id)).toEqual(['6h', '2s', '9h']);
    expect(groups[0].cards.map(c => c.id)).toEqual(['6h', '6c', '6d']);
  });

  it('draws one slot per rank with a count, and only the top card is interactive', () => {
    const html = kit.renderHandRack([card(6, 'h'), card(6, 'c'), card(6, 'd'), card(9, 'h')], { stack: true, width: 360 });
    expect((html.match(/class="tc-slot"/g) || []).length).toBe(2);
    expect(html).toContain('tc-stack-count">×3<');
    expect((html.match(/data-card-id=/g) || []).length).toBe(2);
    expect((html.match(/tc-stack-under/g) || []).length).toBe(2);
  });

  it('passes the whole group to cardOpts', () => {
    const seen = [];
    kit.renderHandRack([card(6, 'h'), card(6, 'c')], { stack: true, cardOpts: (c, group) => { seen.push(group.length); return {}; } });
    expect(seen).toEqual([2]);
  });
});

describe('press-and-slide hand', () => {
  const rect = (left, top) => ({ left, right: left + 70, top, bottom: top + 100 });
  const snap = [{ id: 'a', rect: rect(0, 500) }, { id: 'b', rect: rect(50, 500) }, { id: 'c', rect: rect(100, 500) }];

  it('picks the card on top under the finger', () => {
    expect(kit.tcCardAt(snap, 30, 550).id).toBe('a');
    expect(kit.tcCardAt(snap, 60, 550).id).toBe('b');
    expect(kit.tcCardAt(snap, 160, 550).id).toBe('c');
  });

  // A slow phone sees a quick tap late, after the hold time: it must pick, never rearrange the hand.
  it('a finger that never moved picks its card, however long it was down', () => {
    let hold;
    const ctx = { Math, Object, String, Array, Date, navigator: {}, setTimeout: f => { hold = f; return 1; }, clearTimeout() {}, getComputedStyle: () => ({ transform: 'none' }),
      window: { matchMedia: () => ({ matches: true }) }, document: { documentElement: null } };
    runInNewContext(readFileSync(new URL('../../public/js/table-cards.js', import.meta.url), 'utf8'), ctx);
    const el = { dataset: { cardId: 'a' }, style: {}, classList: { add() {}, remove() {} }, getBoundingClientRect: () => rect(0, 500), closest: () => el };
    const on = {}, seen = [];
    const box = { addEventListener: (t, f) => { on[t] = f; }, contains: () => true, querySelectorAll: () => [el], querySelector: () => el, setPointerCapture() {} };
    ctx.attachHandGestures(box, { peek: true, onTap: id => seen.push('tap ' + id), onReorder: () => seen.push('reorder') });
    const e = { pointerId: 1, pointerType: 'touch', clientX: 30, clientY: 550, timeStamp: 0, target: el };
    on.pointerdown(e);
    hold();
    on.pointerup({ ...e, timeStamp: 900 });
    expect(seen).toEqual(['tap a']);
  });

  it('keeps the row when the finger drifts a little above or below it', () => {
    expect(kit.tcCardAt(snap, 60, 485).id).toBe('b');
    expect(kit.tcCardAt(snap, 60, 640).id).toBe('b');
    expect(kit.tcCardAt(snap, 60, 300)).toBeNull();
  });
});

describe('card tempo', () => {
  // Motion guidance (Material, NN/g): under ~0.5 s, longer for slower throws, never instant.
  it('flies a card to the TV pile in 0.3 to 0.52 s, faster for a harder throw', () => {
    expect(kit.tcFlightMs(2.4)).toBe(458);
    expect(kit.tcFlightMs(100)).toBe(300);
    expect(kit.tcFlightMs(0.1)).toBe(520);
  });

  it('lands a thrown card on the phone pile in 0.18 to 0.32 s', () => {
    expect(kit.tcPileThrowMs(300, 2.4)).toBe(255);
    expect(kit.tcPileThrowMs(300, 6)).toBe(180);
    expect(kit.tcPileThrowMs(900, 1.2)).toBe(320);
    expect(kit.tcPileThrowMs(0, 2.4)).toBe(180);
  });
});

describe('Palace hand order', () => {
  it('goes low to high and keeps the 2s and 10s (play on anything) last', () => {
    const hand = [card(10, 'h', 'a'), card(14, 's', 'b'), card(2, 'c', 'c'), card(5, 'd', 'd'), card(13, 'c', 'e'), card(3, 's', 'f')];
    expect(kit.orderHand(hand, 'palace').map(c => c.rank)).toEqual([3, 5, 13, 14, 2, 10]);
  });
});

describe('tcNewCardIds', () => {
  it('finds only the cards that were not in the hand before', () => {
    expect(kit.tcNewCardIds(['a', 'b'], [card(3, 's', 'b'), card(4, 's', 'c')])).toEqual(['c']);
  });

  it('reports nothing without an earlier hand, so a deal does not count as a draw', () => {
    expect(kit.tcNewCardIds(null, [card(3, 's', 'a')])).toEqual([]);
  });
});

describe('the parts of the card phone', () => {
  const src = readFileSync(new URL('../../public/js/table-cards-phone.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../../public/css/card-phone.css', import.meta.url), 'utf8');
  const part = (name, extra = {}) => {
    const start = src.indexOf('    function ' + name + '(');
    const ctx = Object.assign({ Object, Math, String, Number, tcNum: kit.tcNum, renderTableCard: kit.renderTableCard, renderCardChip: kit.renderCardChip, tcNth: kit.tcNth, TC_CROWN: kit.TC_CROWN,
      escapeHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;') }, extra);
    runInNewContext(src.slice(start, src.indexOf('\n    }\n', start) + 7), ctx);
    return ctx[name];
  };

  it('two or three cards lie side by side, however small the box', () => {
    for (const [w, h] of [[362, 60], [70, 90], [362, 245]]) expect(kit.tcHandPlan(2, w, h, { maxRows: 1 }).rows).toBe(1);
    expect(kit.tcHandPlan(20, 362, 245).rows).toBeGreaterThan(1);
  });

  it('marks melds, with the word on the first card of each', () => {
    const hand = [card(10, 's'), card(10, 'h'), card(10, 'd'), card(4, 'h'), card(5, 'h'), card(6, 'h'), card(1, 'c')];
    const opts = hand.map(part('tcPhoneMelds')(hand, [{ type: 'set', cards: hand.slice(0, 3) }, { type: 'run', cards: hand.slice(3, 6) }]));
    expect(opts.map(o => o.meld || '')).toEqual(['set', 'set', 'set', 'run', 'run', 'run', '']);
    expect(opts.map(o => !!o.className)).toEqual([true, false, false, true, false, false, false]);
  });

  it('shows what fits on each suit, and no card past the ace or the king', () => {
    const el = {};
    part('tcPhoneSuits')(el, { h: 7, d: 13, c: 1, s: 9 }, { mine: (s, r) => s === 'h' && r === 8 });
    const lanes = el.innerHTML.split('data-suit="').slice(1);
    expect(lanes.map(l => l[0])).toEqual(['h', 'd', 'c', 's']);
    expect(lanes[0]).toContain('cp-fit-mine');
    expect(el.innerHTML.match(/cp-fit-end/g)).toHaveLength(2);
    expect(el.innerHTML.match(/cp-fit-mine/g)).toHaveLength(1);
  });

  it('escapes names and notes at the seats and at the end', () => {
    const el = {};
    part('tcPhoneSeats')(el, [{ name: '<b>x', avatar: '', value: '<i>', mark: 'D', tag: '<u>' }]);
    expect(el.innerHTML).not.toMatch(/<b>x|<i>|<u>/);
    expect(el.innerHTML).toContain('cp-mark');
    el.classList = { toggle() {} };
    part('tcPhoneEnd')(el, { title: '<b>x', avatar: '<i>', rows: [{ name: '<b>x', note: '<u>', me: true }], foot: '<u>' });
    expect(el.innerHTML).not.toMatch(/<b>x|<i>|<u>/);
  });

  it('a tap that comes right after live buttons changed meaning does nothing', () => {
    let now = 1000;
    const ctx = { Date: { now: () => now }, TC_TAP_SETTLE_MS: 450 }, section = {};
    const btn = { closest: s => (s === '.cp-screen' ? section : btn) };
    for (const name of ['tcMoment', 'tcTapTooSoon']) {
      const start = src.indexOf('    function ' + name + '(');
      runInNewContext(src.slice(start, src.indexOf('\n    }\n', start) + 7), ctx);
    }
    ctx.tcMoment(section, 'wait', false);
    ctx.tcMoment(section, 'preflop', true);
    expect(ctx.tcTapTooSoon(btn)).toBe(false);   // they were off before: this tap is meant
    now += 5000;
    ctx.tcMoment(section, 'preflop', true);
    expect(ctx.tcTapTooSoon(btn)).toBe(false);
    ctx.tcMoment(section, 'flop', true);
    now += 200;
    expect(ctx.tcTapTooSoon(btn)).toBe(true);
    expect(ctx.tcTapTooSoon({ closest: () => null })).toBe(false);   // a card or a tool
    now += 300;
    expect(ctx.tcTapTooSoon(btn)).toBe(false);
    for (const g of ['palace', 'gin-rummy', 'sjuan', 'blackjack', 'texas-holdem']) {
      const code = readFileSync(new URL('../../games/card-' + g + '/client/phone.js', import.meta.url), 'utf8');
      expect(code).toContain('tcMoment(');
      expect(code).toContain('tcWatching(');
    }
  });

  it('the slider of the bet panel has its own, finer notches', () => {
    expect(src).toContain('now.notch || now.step');
    expect(readFileSync(new URL('../../games/card-texas-holdem/client/phone.js', import.meta.url), 'utf8')).toContain('step: 20, notch: 10');
  });

  it('gives five or more seats with long numbers their own narrow shape', () => {
    const el = {};
    const draw = part('tcPhoneSeats');
    const seats = n => Array.from({ length: n }, () => ({ name: 'A', value: 1240 }));
    draw(el, seats(5));
    expect(el.className).toContain('cp-seats-long');
    draw(el, seats(4));
    expect(el.className).not.toContain('cp-seats-long');
    draw(el, seats(5).map(s => ({ ...s, value: 9, cards: true })));
    expect(el.className).not.toContain('cp-seats-long');
  });

  it('documents every part where the builders look', () => {
    for (const name of ['tcPhoneBoard', 'tcPhoneSuits', 'tcPhoneBet', 'tcPhoneHands', 'tcPhoneMelds', 'tcPhoneSecond', 'tcPhoneEnd']) {
      expect(css.slice(0, css.indexOf('.cp-screen {'))).toContain(name);
      expect(src).toContain('function ' + name + '(');
    }
  });
});
