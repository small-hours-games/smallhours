// Phone + TV card-table screens for Gin Rummy and Palace, driven by real engine
// views. Functions are cut out of player.html / host.html and run with node:vm.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createTestGame, act, viewFor } from '../engine/game-harness.js';
import { getHostView } from '../../src/transport/host-view.js';
import ginRummy from '../../games/card-gin-rummy/rules.js';
import shithead from '../../games/card-palace/rules.js';

const read = file => readFileSync(new URL('../../public/' + file, import.meta.url), 'utf8');
const KIT = read('js/table-cards.js');
const game = file => readFileSync(new URL('../../games/' + file, import.meta.url), 'utf8');
const PLAYER = read('js/table-cards-phone.js') + game('card-palace/client/phone.js') + game('card-gin-rummy/client/phone.js');
const TV_KIT = read('js/table-cards-tv.js');
const TV_GAMES = game('card-palace/client/tv.js') + '\n' + game('card-gin-rummy/client/tv.js');

function fn(source, name) {
  const start = source.indexOf('    function ' + name + '(');
  if (start === -1) throw new Error('missing ' + name);
  const end = source.indexOf('\n    }\n', start);
  return source.slice(start, end + 7);
}

function phoneContext(playerId) {
  const context = { state: { playerId, playerNames: { p1: 'Anna', p2: 'Bo', p3: 'Cy' } } };
  runInNewContext(KIT, context);
  const names = ['tcName', 'canPlayCard', 'shHasStacks', 'shZone', 'shActiveZoneCards', 'shCtaState', 'grOpponentId', 'grCtaState', 'grStatusText'];
  runInNewContext(names.map(n => fn(PLAYER, n)).join('\n'), context);
  return context;
}

function tvRender(fnName, view) {
  const content = { innerHTML: '' };
  const context = {
    state: { playerNames: { p1: 'Anna', p2: 'Bo', p3: 'Cy' } },
    audio: { play() {} },
    lastGrState: {},
    lastShState: {},
    document: { getElementById: () => content },
    escapeHtml: t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    playerAvatarHtml: () => '',
    tcFitTv: () => {},
    SH: { registerGame() {}, aiPersona: () => null },
  };
  runInNewContext(KIT, context);
  const block = TV_KIT.slice(TV_KIT.indexOf('    // ===== Card table on the TV'));
  runInNewContext(block + '\n' + TV_GAMES, context);
  context[fnName]({ ...view, playerNames: context.state.playerNames });
  return content.innerHTML;
}

/** Palace draws on the shared table (SH.cardTable): this one writes down what it is told to show. */
function palaceTable() {
  const told = { seats: [], places: {}, say: '', rule: '', tell: [], shout: [], finish: null, html: '' };
  const context = {
    state: { playerNames: { p1: 'Anna', p2: 'Bo', p3: 'Cy' } },
    audio: { play() {} }, document: { getElementById: () => ({}) }, setTimeout: () => 0,
    SH: { registerGame() {}, aiPersona: () => null },
  };
  runInNewContext(KIT, context);
  const draw = cards => (Array.isArray(cards) ? cards : []).map(c => context.renderTableCard(c && 'card' in c ? c.card : c)).join('');
  const table = {
    seats(list) { told.seats = list; told.html = list.map(s => JSON.stringify(s.groups) + s.groups.map(g => draw(g.cards)).join('')).join(''); return Object.fromEntries(list.map(s => [s.id, { hand: { all: [], fresh: [] }, table: { all: [], fresh: [] } }])); },
    place(id, d) { told.places[id] = d; }, history(list) { told.history = list; },
    say(s) { told.say = s; }, rule(s) { told.rule = s; }, tell(s) { told.tell.push(s); }, shout(s) { told.shout.push(s); },
    finish(d) { told.finish = d; }, later(ms, fn) { fn(); }, due(ms, fn) { fn(); }, turn(id) { told.turn = id; }, quip() {}, whenClear() {}, cover() {}, hurry() {}, hold: () => () => {},
    seat: () => ({ groups: {} }), rect: () => null, toss: () => 0, sweep: () => 0, burn: () => 0, appear() {}, fly() {}, deal: () => 0,
  };
  context.SH.cardTable = () => table;
  runInNewContext(game('card-palace/client/tv.js'), context);
  return { told, render: view => { context.renderShithead(view); return told; } };
}

const SUIT_NAMES = { h: 'hearts', d: 'diamonds', c: 'clubs', s: 'spades' };
const LABELS = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const ariaOf = c => 'aria-label="' + (LABELS[c.rank] || c.rank) + ' of ' + SUIT_NAMES[c.suit] + '"';

describe('a double tap never sends a card away', () => {
  const sent = [];
  function tapContext(extra) {
    const context = {
      renderGinRummyState() {}, renderShitheadState() {}, tcShake() {}, showToast() {},
      grDiscard: () => sent.push('discard'), playSelectedCards: () => sent.push('play'), shPlayFaceDown: () => sent.push('flip'),
      document: { getElementById: () => ({}) },
      ...extra,
    };
    runInNewContext(KIT, context);
    runInNewContext(['canPlayCard', 'shZone', 'shActiveZoneCards', 'shSwapSelect', 'shTapCard', 'grSelectCard'].map(n => fn(PLAYER, n)).join('\n'), context);
    return context;
  }

  it('Gin Rummy: the second tap deselects', () => {
    sent.length = 0;
    const ctx = tapContext({ state: { grSelectedCard: null, grLastMsg: { isMyTurn: true, phase: 'drawing', turnPhase: 'discard' } } });
    ctx.grSelectCard('c1');
    expect(ctx.state.grSelectedCard).toBe('c1');
    ctx.grSelectCard('c1');
    expect(ctx.state.grSelectedCard).toBe(null);
    expect(sent).toEqual([]);
  });

  const hand = [{ id: 'a', rank: 9, suit: 'h' }, { id: 'b', rank: 9, suit: 's' }];
  const palace = (msg, shStacked) => tapContext({ state: { shSelectedCards: [], shStacked, shLastMsg: { phase: 'play', isMyTurn: true, pileCount: 0, myHand: hand, myFaceUp: [], myFaceDownIds: [], ...msg } } });

  it('Palace: the second tap deselects a card and a stack', () => {
    sent.length = 0;
    for (const stacked of [false, true]) {
      const ctx = palace({}, stacked);
      ctx.shTapCard('a');
      expect(ctx.state.shSelectedCards.length).toBeGreaterThan(0);
      ctx.shTapCard('a');
      expect(ctx.state.shSelectedCards).toEqual([]);
    }
    expect(sent).toEqual([]);
  });

  it('Palace: the second tap does not flip a blind card', () => {
    sent.length = 0;
    const ctx = palace({ myHand: [], myFaceDownIds: ['x'] }, false);
    ctx.shTapCard('x');
    expect(ctx.state.shSelectedCards).toEqual(['x']);
    ctx.shTapCard('x');
    expect(ctx.state.shSelectedCards).toEqual([]);
    expect(sent).toEqual([]);
  });
});

describe('cards landing in the hand', () => {
  function tracker() {
    const context = { tcArrivals: {}, TC_MAX_ARRIVAL_FLIGHTS: 4 };
    runInNewContext(KIT, context);
    runInNewContext(fn(PLAYER, 'tcTrackArrivals'), context);
    return (hand, round) => context.tcTrackArrivals('gr', hand.map(id => ({ id })), round);
  }

  it('marks a drawn card, and only that card, until a card leaves the hand', () => {
    const track = tracker();
    track(['a', 'b'], 1);
    const drew = track(['a', 'b', 'c'], 1);
    expect([...drew.arrived]).toEqual(['c']);
    expect([...drew.t.fresh]).toEqual(['c']);
    expect([...drew.t.flying]).toEqual(['c']);
    expect([...track(['a', 'b', 'c'], 1).t.fresh]).toEqual(['c']);
    expect([...track(['a', 'c'], 1).t.fresh]).toEqual([]);
  });

  it('swaps the mark to the new card when a play and a draw arrive together', () => {
    const track = tracker();
    track(['a', 'b'], 'play');
    track(['a', 'b', 'c'], 'play');
    expect([...track(['a', 'c', 'd'], 'play').t.fresh]).toEqual(['d']);
  });

  it('treats a new deal as no arrival', () => {
    const track = tracker();
    track(['a', 'b'], 1);
    const dealt = track(['x', 'y'], 2);
    expect([...dealt.arrived]).toEqual([]);
    expect([...dealt.t.fresh]).toEqual([]);
  });
});

describe('Gin Rummy phone: next-move button follows the engine phases', () => {
  it('walks upcard → draw → discard', () => {
    let game = createTestGame(ginRummy, ['p1', 'p2']);
    const first = game.state.players[game.state.currentPlayerIndex];
    const ctx = phoneContext(first);
    const v1 = viewFor(game, first);
    expect(ctx.grCtaState(v1, null)).toMatchObject({ action: 'takeUpcard' });
    expect(ctx.grStatusText(v1)).toBe('Take the upcard or decline it');

    game = act(game, 'takeUpcard', first).game;
    const v2 = viewFor(game, first);
    expect(v2.turnPhase).toBe('discard');
    expect(ctx.grCtaState(v2, null)).toMatchObject({ disabled: true, label: 'Tap a card to discard' });
    expect(ctx.grCtaState(v2, v2.lastDrawnCardId)).toMatchObject({ disabled: true });
    const other = v2.myHand.find(c => c.id !== v2.lastDrawnCardId);
    expect(ctx.grCtaState(v2, other.id)).toMatchObject({ action: 'discard' });

    game = act(game, 'discard', first, { cardId: other.id }).game;
    const second = game.state.players.find(id => id !== first);
    const v3 = viewFor(game, second);
    expect(phoneContext(second).grCtaState(v3, null)).toMatchObject({ action: 'drawStock' });
    expect(ctx.grCtaState(viewFor(game, first), null)).toMatchObject({ disabled: true, label: 'Waiting for ' + (second === 'p1' ? 'Anna' : 'Bo') + '…' });
  });

  it('offers Next hand during scoring', () => {
    const ctx = phoneContext('p1');
    expect(ctx.grCtaState({ phase: 'scoring' }, null)).toMatchObject({ action: 'nextHand' });
  });
});

describe('Palace phone: next-move button', () => {
  it('confirms the swap, then plays a selection', () => {
    let game = createTestGame(shithead, ['p1', 'p2', 'p3']);
    const ctx = phoneContext('p1');
    expect(ctx.shCtaState(viewFor(game, 'p1'), [])).toMatchObject({ action: 'confirmSwap' });
    for (const p of ['p1', 'p2', 'p3']) game = act(game, 'confirmSwap', p).game;
    const current = game.state.players[game.state.currentPlayerIndex];
    const pctx = phoneContext(current);
    const view = viewFor(game, current);
    expect(view.phase).toBe('play');
    const card = view.myHand[0];
    expect(pctx.shCtaState(view, [card.id]).label).toMatch(/^Play /);
    expect(pctx.shCtaState(view, [])).toMatchObject({ disabled: true, label: 'Tap cards to play' });
  });

  it('shows the played card on the button: verb, count and card', () => {
    const ctx = phoneContext('p1');
    const hand = [{ id: 'a', rank: 6, suit: 'c' }, { id: 'b', rank: 6, suit: 'h' }, { id: 'c', rank: 6, suit: 'd' }];
    const view = { phase: 'play', isMyTurn: true, myHand: hand, pileTopRank: 5, pileCount: 2 };
    expect(ctx.shCtaState(view, ['a', 'b', 'c'])).toMatchObject({ verb: 'Play', count: 3, label: 'Play 3× 6', action: 'playCards' });
    expect(ctx.shCtaState(view, ['a']).card).toMatchObject({ id: 'a' });
  });

  it('stacks same ranks only once a hand no longer fits two rows of six', () => {
    const ctx = phoneContext('p1');
    const hand = n => Array.from({ length: n }, (_, i) => ({ id: 'x' + i, rank: 2 + (i % 11), suit: 'h' }));
    expect(ctx.shHasStacks(hand(12))).toBe(false);
    expect(ctx.shHasStacks(hand(13))).toBe(true);
    expect(ctx.shHasStacks(hand(11))).toBe(false);
  });

  it('asks to pick up the pile when nothing can be played', () => {
    const ctx = phoneContext('p1');
    const view = { phase: 'play', isMyTurn: true, myHand: [{ id: 'a', rank: 3, suit: 'h' }], pileTopRank: 13, pileCount: 5 };
    expect(ctx.shCtaState(view, [])).toMatchObject({ action: 'pickUpPile', label: 'Pick up the pile (5)' });
  });

  it('switches to blind face-down play at the end', () => {
    const ctx = phoneContext('p1');
    const view = { phase: 'play', isMyTurn: true, myHand: [], myFaceUp: [], myFaceDownIds: ['x1', 'x2'], pileCount: 0 };
    expect(ctx.shZone(view)).toBe('faceDown');
    expect(ctx.shCtaState(view, ['x1'])).toMatchObject({ action: 'playFaceDown' });
  });
});

describe('the card phone: hand size and layout', () => {
  const kit = {};
  runInNewContext(KIT, kit);
  const boxes = [[332, 176], [362, 183], [362, 245], [402, 270], [460, 174]];

  it('fits 1 to 40 cards in every phone, with room for the thumb on each', () => {
    for (const [w, h] of boxes) for (const fan of [true, false]) for (let n = 1; n <= 40; n++) {
      const p = kit.tcHandPlan(n, w, h, { fan });
      const swing = 1.2 * p.w * 1.42 * Math.sin(p.tilt / 2 * Math.PI / 180);
      expect(p.step * (p.perRow - 1) + p.w + 2 * swing).toBeLessThanOrEqual(w + 1);
      expect(p.w * 1.42 + (p.rows - 1) * p.rowStep).toBeLessThanOrEqual(h);
      if (n > 1 && n <= 20) expect(p.step).toBeGreaterThanOrEqual(30);
      expect(p.rows * p.perRow).toBeGreaterThanOrEqual(n);
    }
  });

  it('gives a small hand big cards', () => {
    expect(kit.tcHandPlan(3, 362, 245).w).toBeGreaterThan(130);
    expect(kit.tcHandPlan(3, 362, 245).rows).toBe(1);
  });

  it('draws every card once, later rows on top, and keeps lifted edge cards on screen', () => {
    const cards = Array.from({ length: 20 }, (_, i) => ({ id: 'c' + i, rank: 3 + (i % 9), suit: 'h' }));
    const plan = kit.tcHandPlan(20, 362, 245);
    const html = kit.renderHandRack(cards, { plan });
    expect(html.match(/data-card-id=/g)).toHaveLength(20);
    const z = [...html.matchAll(/z-index:(\d+)/g)].map(m => Number(m[1]));
    expect(z).toEqual([...z].sort((a, b) => a - b));
    const shifts = [...html.matchAll(/--tc-peek-x:(-?\d+)px/g)].map(m => Number(m[1]));
    expect(shifts[0]).toBeGreaterThanOrEqual(0);
    expect(shifts[plan.perRow - 1]).toBeLessThanOrEqual(0);
  });

  it('cards that cannot be played are shaded, never see-through', () => {
    const rule = read('css/table-cards.css').match(/\.tc-dim[^{]*\{[^}]*\}/g).join('');
    expect(rule).not.toMatch(/opacity/);
  });

  it('escapes names, values and tags at the seats', () => {
    const el = {};
    const ctx = { escapeHtml: kit.tcEscape };
    runInNewContext(KIT, ctx);
    runInNewContext(fn(PLAYER, 'tcPhoneSeats'), ctx);
    const bad = '<img src=x onerror=1>';
    ctx.tcPhoneSeats(el, [{ name: bad, avatar: bad, value: bad, tag: bad }]);
    expect(el.innerHTML).not.toContain('<img');
  });

  it('Palace says who won when everybody else left', () => {
    const ctx = phoneContext('p1');
    ctx.escapeHtml = kit.tcEscape;
    runInNewContext(['tcAvatar', 'shEndHtml', 'shStatusText'].map(n => fn(PLAYER, n)).join('\n'), ctx);
    const msg = { phase: 'finished', winner: 'p1', loser: 'p1', finishOrder: [], players: [{ playerId: 'p1' }] };
    expect(ctx.shEndHtml(msg)).toContain('You win!');
    expect(ctx.shEndHtml(msg)).not.toContain('💩');
    expect(ctx.shEndHtml({ ...msg, sessionPoints: { p1: 100 } })).toContain('+100 points');
    expect(ctx.shCtaState(msg, [])).toMatchObject({ action: 'toLobby' });
    expect(ctx.shStatusText(msg, 'none', false).text).toContain('You won!');
  });
});

describe('TV card tables never show private hands', () => {
  it('Gin Rummy: table and seats only, no hand cards', () => {
    const game = createTestGame(ginRummy, ['p1', 'p2']);
    const html = tvRender('renderGinRummy', getHostView(game, 'p1'));
    expect(html).toContain('tc-tv');
    expect(html).toContain('Stock');
    for (const pid of ['p1', 'p2']) {
      for (const c of game.state.hands[pid]) expect(html).not.toContain(ariaOf(c));
    }
    expect(html).toContain(ariaOf(game.state.discard[game.state.discard.length - 1]));
  });

  it('Gin Rummy: reveals both players melds once the hand is scored', () => {
    let game = createTestGame(ginRummy, ['p1', 'p2']);
    const first = game.state.players[game.state.currentPlayerIndex];
    game = { ...game, state: { ...game.state, phase: 'drawing', turnPhase: 'discard' } };
    // Give the current player a knockable hand: A-2-3-4 of hearts, 5-5-5, 9-9-9 (+ a 10 to keep 11 cards)
    const hand = [1, 2, 3, 4].map(r => ({ id: r + 'h_k', rank: r, suit: 'h' }))
      .concat(['s', 'c', 'd'].map(s => ({ id: '5' + s + '_k', rank: 5, suit: s })))
      .concat(['s', 'c', 'd'].map(s => ({ id: '9' + s + '_k', rank: 9, suit: s })))
      .concat([{ id: '10s_k', rank: 10, suit: 's' }]);
    game = { ...game, state: { ...game.state, hands: { ...game.state.hands, [first]: hand } } };
    game = act(game, 'knock', first).game;
    expect(game.state.phase).toBe('scoring');
    const html = tvRender('renderGinRummy', getHostView(game, 'p1'));
    expect(html).toContain('(knocked)');
    expect(html).toContain('tc-meld-run');
    expect(html).toContain('tc-meld-set');
  });

  it('Palace: face-up cards are public, hands are not', () => {
    let game = createTestGame(shithead, ['p1', 'p2', 'p3']);
    for (const p of ['p1', 'p2', 'p3']) game = act(game, 'confirmSwap', p).game;
    const view = getHostView(game, 'p1');
    const told = palaceTable().render(view);
    for (const pid of ['p1', 'p2', 'p3']) {
      for (const c of game.state.hands[pid]) { expect(told.html).not.toContain(ariaOf(c)); expect(told.html).not.toContain('"' + c.id + '"'); }
      for (const c of game.state.faceUp[pid]) expect(told.html).toContain(ariaOf(c));
      for (const c of game.state.faceDown[pid]) { expect(told.html).not.toContain(ariaOf(c)); expect(told.html).not.toContain('"' + c.id + '"'); }
    }
    expect(told.seats.map(x => x.id)).toEqual(['p1', 'p2', 'p3']);
    expect(told.seats.filter(x => x.turn).length).toBe(1);
    expect(told.say).toContain('’s turn');
    expect(told.places.deck.count).toBe(view.drawPileCount);
  });
});

describe('TV card tables escape hostile values', () => {
  const evil = '<img src=x onerror=alert(1)>';
  it('Gin Rummy: numeric fields cannot inject markup', () => {
    const html = tvRender('renderGinRummy', {
      phase: 'drawing', turnPhase: 'draw', currentPlayer: 'p1', handNumber: evil,
      cumulative: { p1: evil, p2: 3 }, boxes: { p1: evil, p2: 0 }, playerCardCounts: { p1: evil, p2: 10 },
      stockCount: evil, discardCount: evil, discardTop: null, events: [],
    });
    expect(html).not.toContain('<img');
  });

  it('Palace: numeric fields cannot inject markup', () => {
    const told = palaceTable().render({
      phase: 'play', currentPlayer: 'p1', drawPileCount: evil, pileCount: evil, pileTopRank: 5,
      players: [{ playerId: 'p1', handCount: evil, faceUp: [], faceDownCount: evil, isOut: false }],
      finishOrder: [],
    });
    expect(JSON.stringify(told)).not.toContain('<img');
  });
});

describe('Gin Rummy move log formatting and TV rendering', () => {
  it('formats Gin Rummy events in renderMoveLog with card chips or card backs', () => {
    const ctx = phoneContext('p1');
    const card = { id: '7h_0', rank: 7, suit: 'h' };
    const log = [
      { seq: 1, kind: 'gr-decline-upcard', by: 'p1', cards: [] },
      { seq: 2, kind: 'gr-draw-stock', by: 'p2', cards: [] },
      { seq: 3, kind: 'gr-discard', by: 'p2', cards: [card] },
      { seq: 4, kind: 'gr-draw-discard', by: 'p1', cards: [card] },
    ];
    const html = ctx.renderMoveLog(log, { name: id => (id === 'p1' ? 'Anna' : 'Bo'), max: 4 });
    expect(html).toContain('Bo discarded 7♥');
    expect(html).toContain('Anna took 7♥ from discard');
    expect(html).toContain('Bo drew from stock');
    expect(html).toContain('tc-chip-back');
    expect(html).toContain('Anna declined the upcard');
  });

  it('renders the move log on the Gin Rummy TV table', () => {
    let game = createTestGame(ginRummy, ['p1', 'p2']);
    const first = game.state.players[game.state.currentPlayerIndex];
    game = act(game, 'takeUpcard', first).game;
    const html = tvRender('renderGinRummy', getHostView(game, 'p1'));
    expect(html).toContain('tc-log');
    expect(html).toContain('took the upcard');
    expect(html).toContain('tc-well-drawn');
  });

  it('shows opponent draw source in phone status text and knock banner on TV', () => {
    const ctx = phoneContext('p1');
    const card = { id: '12h_0', rank: 12, suit: 'h' };
    expect(ctx.grStatusText({
      phase: 'drawing', turnPhase: 'discard', isMyTurn: false,
      cumulative: { p1: 0, p2: 0 },
      lastEvent: { seq: 4, kind: 'gr-draw-stock', by: 'p2', cards: [] },
    })).toBe('Bo drew from stock — discarding');
    expect(ctx.grStatusText({
      phase: 'drawing', turnPhase: 'discard', isMyTurn: false,
      cumulative: { p1: 0, p2: 0 },
      lastEvent: { seq: 5, kind: 'gr-draw-discard', by: 'p2', cards: [card] },
    })).toBe('Bo took Q♥ from discard — discarding');

    const knockHtml = tvRender('renderGinRummy', {
      phase: 'scoring', knocker: 'p2', handNumber: 1,
      cumulative: { p1: 0, p2: 20 }, boxes: { p1: 0, p2: 1 },
      playerCardCounts: { p1: 10, p2: 10 },
      handResult: { type: 'knock', winner: 'p2', points: 20 },
      knockerMelds: [], knockerDeadwood: [], opponentMelds: [], opponentDeadwood: [], opponentLayoffs: [],
    });
    expect(knockHtml).toContain('tc-knock-banner');
    expect(knockHtml).toContain('Bo knocked!');
  });
});

describe('Palace on the shared TV table', () => {
  const card = (id, rank, suit = 'h') => ({ id, rank, suit });
  const player = (playerId, o) => ({ playerId, handCount: 3, faceUp: [], faceDownCount: 3, isOut: false, ...o });
  const view = o => ({ phase: 'play', currentPlayer: 'p2', drawPileCount: 10, pileCount: 1, pileTopRank: 4, pilePreview: [card('a', 4)], players: [player('p1'), player('p2')], finishOrder: [], lastEvent: null, ...o });

  it('says it when a pile is taken or burned, once', () => {
    const t = palaceTable();
    t.render(view());
    const taken = view({ pileCount: 0, pilePreview: [], lastEvent: { seq: 11, kind: 'pickup', by: 'p1', count: 4 } });
    t.render(taken);
    t.render(taken);
    expect(t.told.tell).toEqual(['Anna took 4 cards']);
    t.render(view({ pileCount: 0, pilePreview: [], lastEvent: { seq: 12, kind: 'burn', by: 'p2', cards: [card('b', 10)] } }));
    expect(t.told.tell[1]).toBe('Bo burned the pile');
    expect(t.told.shout).toEqual(['Burned!']);
    expect(t.told.rule).toBe('Empty pile: play anything');
  });

  it('shows no old move when the TV comes back in the middle of a game', () => {
    const told = palaceTable().render(view({ lastEvent: { seq: 30, kind: 'pickup', by: 'p1', count: 9 } }));
    expect(told.tell).toEqual([]);
    expect(told.history.length).toBe(1);
  });

  it('keeps every face-up card in its own place when another one is played', () => {
    const t = palaceTable();
    const up = [card('x', 5), card('y', 6), card('z', 7)];
    const spots = () => Object.fromEntries(t.told.seats[0].groups.find(g => g.id === 'table').cards.filter(c => c.card).map(c => [c.key, c.spot]));
    t.render(view({ players: [player('p1', { faceUp: up }), player('p2')] }));
    expect(spots()).toEqual({ x: 0, y: 1, z: 2 });
    t.render(view({ players: [player('p1', { faceUp: [up[0], up[2]] }), player('p2')] }));
    expect(spots()).toEqual({ x: 0, z: 2 });
    t.render(view({ players: [player('p1', { faceUp: [up[0], card('w', 9), up[2]] }), player('p2')] }));
    expect(spots()).toEqual({ x: 0, w: 1, z: 2 });
  });

  it('ends with the winner, the places and the Palace keeper, once', () => {
    const t = palaceTable();
    const over = view({ phase: 'finished', finishOrder: ['p3', 'p1'], loser: 'p2', players: [player('p1', { isOut: true }), player('p2'), player('p3', { isOut: true })] });
    t.render(over);
    expect(t.told.finish).toEqual({ id: 'p3', title: 'Cy wins!', places: [{ id: 'p1', label: '2nd' }], last: { id: 'p2', label: 'Palace keeper' } });
    t.told.finish = null;
    t.render({ phase: 'finished', winner: 'p3', scores: {} }); // the end is sent twice
    expect(t.told.finish).toBe(null);
  });

  it('gives the win to the last one at the table when the others have left', () => {
    const told = palaceTable().render(view({ phase: 'finished', loser: 'p2', players: [player('p1', { isOut: true, handCount: 0, faceDownCount: 0 }), player('p2')] }));
    expect(told.finish).toMatchObject({ id: 'p2', title: 'Bo wins!', last: null });
    expect(told.seats[0].value).toBe('left the table');
  });
});

describe('Card selection visuals, turn glow, and Gin Rummy hand timer policy', () => {
  it('styles selected cards raised with a red border and turn glow with light green', () => {
    const css = readFileSync(new URL('../../public/css/table-cards.css', import.meta.url), 'utf8');
    expect(css).toContain('translateY(-14px)');
    expect(css).toContain('#ef4444');
    expect(css).toContain('.tc-screen.tc-my-turn-glow');
    expect(css).toContain('#4ade80');
  });

  it('supports No limit, 20s, and 10s between-hands timer in Gin Rummy', () => {
    let game = createTestGame(ginRummy, ['p1', 'p2'], { handTimeLimitSec: 20 });
    expect(game.state.phaseDurations).toEqual({ scoring: 20000 });
    game = { ...game, state: { ...game.state, phase: 'scoring' } };
    game = act(game, 'timerExpired', 'p1', { phase: 'scoring' }).game;
    expect(game.state.handNumber).toBe(2);
    expect(game.state.phase).toBe('first_turn');

    const noLimit = createTestGame(ginRummy, ['p1', 'p2'], { handTimeLimitSec: 0 });
    expect(noLimit.state.phaseDurations).toBeNull();
  });
});
