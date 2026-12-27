// Phone + TV card-table screens for Gin Rummy and Palace, driven by real engine
// views. Functions are cut out of player.html / host.html and run with node:vm.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInContext } from 'node:vm';
import { runInNewContext } from './page-context.js';
import { createTestGame, act, viewFor, isOver } from '../engine/game-harness.js';
import { getHostView } from '../../src/transport/host-view.js';
import ginRummy from '../../games/card-gin-rummy/rules.js';
import shithead from '../../games/card-palace/rules.js';
import sjuan from '../../games/card-sjuan/rules.js';
import blackjack from '../../games/card-blackjack/rules.js';
import holdem from '../../games/card-texas-holdem/rules.js';

const read = file => readFileSync(new URL('../../public/' + file, import.meta.url), 'utf8');
const KIT = read('js/table-cards.js');
const game = file => readFileSync(new URL('../../games/' + file, import.meta.url), 'utf8');
const GIN_PHONE = game('card-gin-rummy/client/phone.js');
const PLAYER = read('js/table-cards-phone.js') + game('card-palace/client/phone.js') + game('card-gin-rummy/client/phone.js');

/** The page before a game's TV script runs: card pictures, names and places from the real kit, a table that takes notes. */
function kitFor(context, table) {
  runInNewContext(KIT + '\n' + read('js/card-table.js'), context);
  context.SH.cardTable = () => table;
}

/** The same for a phone script: the card phone's helpers come first. */
function phoneKitFor(context, code) {
  context.window = { addEventListener() {} };
  runInNewContext(KIT + read('js/table-cards-phone.js') + code, context);
  return context;
}

function fn(source, name) {
  const start = source.indexOf('    function ' + name + '(');
  if (start === -1) throw new Error('missing ' + name);
  const end = source.indexOf('\n    }\n', start);
  return source.slice(start, end + 7);
}

function phoneContext(playerId) {
  const context = { state: { playerId, playerNames: { p1: 'Anna', p2: 'Bo', p3: 'Cy' } } };
  runInNewContext(KIT, context);
  const names = ['tcName', 'canPlayCard', 'shHasStacks', 'shZone', 'shActiveZoneCards', 'shCtaState', 'grOpponentId', 'grTarget', 'grTargetReached', 'grIsDiscard', 'grPoints', 'grPointWord', 'grCtaState', 'grSecondState', 'grStatusText', 'grMoveText', 'grRuleText', 'grOpenHtml', 'grSheetHtml', 'tcAvatar', 'grEndRows', 'tcPhoneEndStatus'];
  runInNewContext(names.map(n => fn(PLAYER, n)).join('\n'), context);
  return context;
}

/** Palace draws on the shared table (SH.cardTable): this one writes down what it is told to show. */
function palaceTable() {
  const told = { seats: [], places: {}, say: '', rule: '', tell: [], moments: [], dealt: 0, finish: null, html: '' };
  const context = {
    state: { playerNames: { p1: 'Anna', p2: 'Bo', p3: 'Cy' } },
    audio: { play() {} }, document: { getElementById: () => ({}) }, setTimeout: () => 0,
    SH: { registerGame() {}, aiPersona: () => null },
  };
  const draw = cards => (Array.isArray(cards) ? cards : []).map(c => context.renderTableCard(c && 'card' in c ? c.card : c)).join('');
  const table = {
    seats(list) { told.seats = list; told.html = list.map(s => JSON.stringify(s.groups) + s.groups.map(g => draw(g.cards)).join('')).join(''); return Object.fromEntries(list.map(s => [s.id, { hand: { all: [], fresh: [] }, table: { all: [], fresh: [] } }])); },
    place(id, d) { told.places[id] = d; }, history(list) { told.history = list; },
    say(s) { told.say = s; }, rule(s) { told.rule = s; }, tell(s) { told.tell.push(s); }, moment(kind, s) { told.moments.push([kind, s]); },
    finish(d) { told.finish = d; }, later(ms, fn) { fn(); }, due(ms, fn) { fn(); }, turn(id) { told.turn = id; }, robotsReact() {}, start() { told.dealt++; }, hurry() {}, hold: () => () => {},
    seat: () => ({ groups: {} }), rect: () => null, toss: () => 0, sweep: () => 0, burn: () => 0, appear() {}, fly() {}, deal: () => 0,
  };
  kitFor(context, table);
  runInNewContext(game('card-palace/client/tv.js'), context);
  return { told, render: view => { context.renderShithead(view); return told; } };
}

/** The same for Gin Rummy. It keeps everything it was ever told, so a card shown for a moment is found too. */
function ginTable({ resume = false } = {}) {
  const told = { seats: [], places: {}, say: '', rule: '', tell: [], moments: [], finished: [], tossed: [], dealt: 0, ever: '' };
  const seatEls = {}, boxes = {};
  let screen;
  const context = {
    state: { playerNames: { p1: 'Anna', p2: 'Bo' } }, audio: { play() {} }, setTimeout: () => 0,
    document: { getElementById: () => ({}) }, SH: { registerGame(id, o) { screen = o; }, aiPersona: () => null },
  };
  const note = d => { told.ever += JSON.stringify(d); };
  const table = {
    seats(list) {
      told.seats = list; note(list);
      return Object.fromEntries(list.map(s => {
        seatEls[s.id] = { groups: Object.fromEntries(s.groups.map(g => [g.id, (boxes[s.id + g.id] ||= { dataset: {} })])) };
        return [s.id, Object.fromEntries(s.groups.map(g => [g.id, { all: [], fresh: [] }]))];
      }));
    },
    place(id, d) { told.places[id] = d; note(d); return { all: [], fresh: [] }; }, history(list) { told.history = list; note(list); },
    say(s) { told.say = s; note(s); }, rule(s) { told.rule = s; note(s); }, tell(s) { told.tell.push(s); note(s); },
    moment(kind, text, at) { told.moments.push([kind, text, at]); }, finish(d) { told.finished.push(d); },
    due(ms, fn) { fn(); }, later(ms, fn) { fn(); }, turn(id) { told.turn = id; }, timer(s) { told.timer = s; },
    toss(id, cards) { told.tossed.push(cards); return 0; }, start(from, o) { told.dealt++; if (o.then) o.then(); }, collect: () => 0, flip: () => 0,
    seat: id => seatEls[id], hurry() {}, layout() {}, robotsReact() {}, fly() {}, appear() {},
  };
  kitFor(context, table);
  runInNewContext(game('card-gin-rummy/client/tv.js'), context);
  if (resume) screen.onEnter({ resume: true });
  return { told, words: id => boxes[id + 'dead'].dataset.words, render: view => { context.renderGinRummy(view); return told; } };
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
  it('every take button that is on sends a move the rules accept, also after both passed', () => {
    let game = createTestGame(ginRummy, ['p1', 'p2']);
    const turn = () => game.state.players[game.state.currentPlayerIndex];
    const check = () => {
      const id = turn(), view = viewFor(game, id), els = {}, sent = [];
      const el = () => ({ classList: { toggle() {}, remove() {} } });
      const context = { state: { playerId: id, playerNames: {}, grLastMsg: view }, SH: { registerGame() {}, aiPersona: () => null }, document: { getElementById: x => (els[x] ||= el()) },
        send: m => sent.push(m.action), setTimeout: () => 1, clearTimeout() {} };
      phoneKitFor(context, GIN_PHONE);
      context.grRenderTable(view, true);
      for (const [btn, pile] of [['grTakeStockBtn', 'stock'], ['grTakeDiscardBtn', 'discard']]) {
        sent.length = 0;
        runInContext('grLock.answered()', context);
        context.grTapStack(pile);
        expect([btn, view.phase, sent.length]).toEqual([btn, view.phase, els[btn].disabled ? 0 : 1]);
        if (sent.length) { const { type, ...rest } = sent[0]; expect(act(game, type, id, rest).events.filter(e => e.type === 'error')).toEqual([]); }
      }
    };
    check();
    game = act(game, 'declineUpcard', turn()).game;
    game = act(game, 'declineUpcard', turn()).game;
    expect(game.state.phase).toBe('first_turn_draw');
    check();
    game = act(game, 'draw', turn(), { source: 'stock' }).game;
    check();
  });

  it('walks upcard → draw → discard', () => {
    let game = createTestGame(ginRummy, ['p1', 'p2']);
    const first = game.state.players[game.state.currentPlayerIndex];
    const ctx = phoneContext(first);
    const v1 = viewFor(game, first);
    expect(ctx.grCtaState(v1, null)).toMatchObject({ action: 'takeUpcard' });
    expect(ctx.grStatusText(v1)).toMatchObject({ text: 'Your turn', meta: 'Take it or pass', mode: 'turn' });
    expect(ctx.grSecondState(v1, null)).toMatchObject({ label: 'Pass', action: 'declineUpcard' });

    game = act(game, 'takeUpcard', first).game;
    const v2 = viewFor(game, first);
    expect(v2.turnPhase).toBe('discard');
    expect(ctx.grCtaState(v2, null)).toMatchObject({ disabled: true, label: 'Pick a card to throw away' });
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
    expect(ctx.grCtaState({ phase: 'scoring' }, null)).toMatchObject({ label: 'Next hand', action: 'nextHand' });
    expect(ctx.grCtaState({ phase: 'scoring', targetScore: 50, cumulative: { p1: 51, p2: 0 } }, null, 7.2)).toMatchObject({ label: 'See who won (8 s)', action: 'nextHand' });
  });

  it('offers knock and gin beside the throw button, only when they are allowed', () => {
    const ctx = phoneContext('p1');
    const msg = { phase: 'drawing', turnPhase: 'discard', isMyTurn: true, canKnock: true, myDeadwoodValue: 7, myHand: [{ id: 'x', rank: 13, suit: 's' }] };
    expect(ctx.grSecondState(msg, null)).toMatchObject({ label: 'Knock (7)', action: 'knock' });
    expect(ctx.grSecondState({ ...msg, canKnock: false }, null)).toBe(null);
    expect(ctx.grSecondState({ ...msg, isMyTurn: false }, null)).toBe(null);
    expect(ctx.grCtaState({ ...msg, myDeadwoodValue: 0 }, null)).toMatchObject({ label: 'Gin!', action: 'knock-gin' });
    expect(ctx.grCtaState({ ...msg, myDeadwoodValue: 0 }, 'x')).toMatchObject({ action: 'discard' });
    expect(ctx.grSecondState({ ...msg, myDeadwoodValue: 0 }, 'x')).toMatchObject({ label: 'Gin!', action: 'knock' });
  });

  it('counts the hand in words and escapes names', () => {
    const ctx = phoneContext('p1');
    ctx.escapeHtml = ctx.tcEscape;
    ctx.state.playerNames.p2 = '<img src=x>';
    const html = ctx.grSheetHtml({ knocker: 'p1', targetScore: 100, cumulative: { p1: 0, p2: 14 }, handResult: { type: 'undercut', winner: 'p2', points: 14 },
      knockerMelds: [], knockerDeadwood: [{ id: 'a', rank: 7, suit: 's' }], opponentMelds: [], opponentDeadwood: [{ id: 'b', rank: 3, suit: 's' }], opponentLayoffs: [] });
    expect(html).toContain('You knocked too early');
    expect(html).toContain('gets 14 points');
    expect(html).toContain('Left over: 7 points');
    expect(html).toContain('Left over: 3 points');
    expect(html).not.toContain('<img src=x>');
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
    runInNewContext(['shEndState', 'shStatusText'].map(n => fn(PLAYER, n)).join('\n'), ctx);
    const msg = { phase: 'finished', winner: 'p1', loser: 'p1', finishOrder: [], players: [{ playerId: 'p1' }] };
    expect(ctx.shEndState(msg)).toMatchObject({ title: 'You win!', rows: [{ place: 1, me: true }] });
    expect(ctx.shEndState({ ...msg, sessionPoints: { p1: 100 } }).rows[0].note).toBe('+100 points');
    expect(ctx.shCtaState(msg, [])).toMatchObject({ action: 'toLobby' });
    // Bo left first, then Cy: both are named, and nobody keeps the palace.
    const left = ctx.shEndState({ phase: 'finished', winner: 'p1', surrenderedBy: 'p3', finishOrder: [], players: [{ playerId: 'p1' }, { playerId: 'p2', isOut: true }, { playerId: 'p3' }] });
    expect(left.rows.map(r => [r.name, !!r.left, r.mark || ''])).toEqual([['You', false, ''], ['Cy', true, ''], ['Bo', true, '']]);
    const played = { phase: 'finished', winner: 'p2', loser: 'p1', finishOrder: ['p2', 'p3'], players: [{ playerId: 'p1' }, { playerId: 'p2', isOut: true }, { playerId: 'p3', isOut: true }] };
    expect(ctx.shEndState(played).rows.map(r => r.place || r.mark)).toEqual([1, 2, '💩']);
    expect(ctx.shStatusText(played, 'none', false).text).toBe('💩 You keep the palace');
    ctx.state.playerId = 'p3';
    expect(ctx.shStatusText(played, 'none', false).text).toBe('You came 2nd');
  });
});

describe('TV card tables never show private hands', () => {
  it('Gin Rummy: a whole hand never tells the TV a hidden card, or how good a hand is', () => {
    let game = createTestGame(ginRummy, ['p1', 'p2']);
    const tv = ginTable();
    const seen = new Set([game.state.discard.at(-1).id]);
    const look = () => {
      const view = getHostView(game, 'p1');
      tv.render(view);
      const s = game.state;
      for (const c of s.stock.concat(s.hands.p1, s.hands.p2)) if (!seen.has(c.id)) expect(tv.told.ever).not.toContain('"' + c.id + '"');
      expect(tv.told.ever).not.toMatch(/deadwood|canKnock|Left over/i);
      expect(tv.told.seats.map(x => x.groups)).toEqual(['p1', 'p2'].map(id => [expect.objectContaining({ id: 'hand', cards: s.hands[id].length })]));
    };
    look();
    expect(tv.told.dealt).toBe(1);
    for (let i = 0; i < 2; i++) { game = act(game, 'declineUpcard', game.state.players[game.state.currentPlayerIndex]).game; look(); }
    for (let i = 0; i < 12; i++) {
      const me = game.state.players[game.state.currentPlayerIndex];
      game = act(game, 'draw', me, { source: i % 3 === 2 ? 'discard' : 'stock' }).game; look();
      const card = game.state.hands[me].find(c => c.id !== game.state.lastDrawnCardId);
      seen.add(card.id);
      game = act(game, 'discard', me, { cardId: card.id }).game; look();
    }
    expect(tv.told.tossed.length).toBe(12);
    expect(tv.told.dealt).toBe(1);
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
    const card = { id: evil, rank: evil, suit: evil };
    const told = ginTable().render({
      phase: 'scoring', knocker: 'p1', handNumber: evil, targetScore: evil, timeLeft: null,
      cumulative: { p1: evil, p2: 3 }, boxes: { p1: evil, p2: 0 }, playerCardCounts: { p1: evil, p2: 10 },
      stockCount: evil, discardCount: evil, handResult: { type: 'knock', winner: 'p2', points: evil },
      knockerMelds: [], knockerDeadwood: [card], opponentMelds: [], opponentDeadwood: [], opponentLayoffs: [],
    });
    expect(told.places.sum.html).toContain('gin-sum');
    expect(told.places.sum.html).not.toContain('<img');
    expect(told.seats.map(x => x.value).join()).not.toContain('<img');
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

  it('says on the phone what the other player just did', () => {
    const ctx = phoneContext('p1');
    const msg = { phase: 'drawing', turnPhase: 'discard', isMyTurn: false, handNumber: 2, cumulative: { p1: 0, p2: 0 } };
    expect(ctx.grStatusText(msg)).toMatchObject({ text: "Bo's turn", meta: 'Hand 2' });
    expect(ctx.grRuleText({ ...msg, lastEvent: { seq: 4, kind: 'gr-draw-stock', by: 'p2', cards: [] } })).toBe('Bo took a card from the deck');
    expect(ctx.grRuleText({ ...msg, lastEvent: { seq: 5, kind: 'gr-draw-discard', by: 'p2', cards: [{ id: '12h_0', rank: 12, suit: 'h' }] } })).toBe('Bo took Q♥ from the pile');
  });
});

describe('Gin Rummy on the shared TV table', () => {
  const cards = text => text.split(' ').filter(Boolean).map(x => ({ id: x + '_k', suit: x.slice(-1), rank: ({ A: 1, J: 11, Q: 12, K: 13 })[x.slice(0, -1)] || Number(x.slice(0, -1)) }));
  /** The first player holds these cards and knocks. */
  function knock(mine, theirs, tv = ginTable()) {
    let game = createTestGame(ginRummy, ['p1', 'p2']);
    const me = game.state.players[game.state.currentPlayerIndex], other = game.state.players.find(id => id !== me);
    game = act(game, 'takeUpcard', me).game;
    tv.render(getHostView(game, 'p1'));
    game = { ...game, state: { ...game.state, hands: { [me]: cards(mine), [other]: cards(theirs) } } };
    game = act(game, 'knock', me).game;
    expect(game.state.phase).toBe('scoring');
    const told = tv.render(getHostView(game, 'p1'));
    return { game, tv, told, me, other, group: (id, g) => told.seats.find(s => s.id === id).groups.find(x => x.id === g) };
  }

  it('shows who took what from where', () => {
    let game = createTestGame(ginRummy, ['p1', 'p2']);
    const tv = ginTable();
    tv.render(getHostView(game, 'p1'));
    const first = game.state.players[game.state.currentPlayerIndex], up = game.state.discard.at(-1);
    game = act(game, 'takeUpcard', first).game;
    const told = tv.render(getHostView(game, 'p1'));
    expect(told.history[0]).toMatchObject({ id: first, note: 'took', cards: [up] });
    expect(told.rule).toMatch(/^Took .+, now throws one away$/);
    expect(told.turn).toBe(first);
  });

  it('opens both hands, moves the cards that fit, and counts in words', () => {
    const { told, tv, me, other, group, game } = knock('4h 5h 6h 9c 9d 9s Jd Qd Kd 2c As', '7h 8h 9h 10d Kc 3s 3d 5c 6s Ah');
    expect(told.moments[0].slice(0, 2)).toEqual(['knock', 'Knock!']);
    const laid = told.seats.find(s => s.id === me).groups.filter(g => g.id !== 'dead').map(g => g.cards.map(c => c.key));
    expect(laid).toContainEqual(['10d_k', '11d_k', '12d_k', '13d_k'].map(k => ({ '11d_k': 'Jd_k', '12d_k': 'Qd_k', '13d_k': 'Kd_k' })[k] || k));
    expect(group(other, 'dead').cards.map(c => c.key)).not.toContain('10d_k');
    expect(tv.words(me)).toBe('Left over: 3 points');
    expect(tv.words(other)).toBe('Left over: 28 points');
    expect(told.places.sum.html).toContain('<strong>25</strong>');
    expect(told.seats.find(s => s.id === me).value).toBe(game.state.cumulative[me] + ' of 100');
  });

  it('names gin and a knock that came too early', () => {
    expect(knock('4h 5h 6h 7h 9c 9d 9s 10s Js Qs Ks', '2h 5s 7c 8d Kc 10h 4s Jd Qd Kd').told).toMatchObject({ moments: [['gin', 'Gin!', undefined]], say: expect.stringContaining('has gin!') });
    const early = knock('4h 5h 6h 9c 9d 9s 2c 3c As 2d Ac', '7h 8h 9h 3s 3d 3h Jd Qd Kd Ah').told;
    expect(early.places.sum.html).toContain('Knocked too early');
    expect(early.moments[1][1]).toBe('Undercut!');
  });

  it('comes back in the middle of a game without dealing or playing a move again', () => {
    let game = createTestGame(ginRummy, ['p1', 'p2']);
    game = act(game, 'takeUpcard', game.state.players[game.state.currentPlayerIndex]).game;
    const told = ginTable({ resume: true }).render(getHostView(game, 'p1'));
    expect(told).toMatchObject({ dealt: 0, moments: [], tossed: [] });
    const over = knock('4h 5h 6h 9c 9d 9s Jd Qd Kd 2c As', '7h 8h 9h 10d Kc 3s 3d 5c 6s Ah').game;
    const again = ginTable({ resume: true }).render(getHostView(over, 'p1'));
    expect(again.moments).toEqual([]);
    expect(again.places.sum.html).toContain('<strong>25</strong>');
  });

  it('shows the winner once, although the end is sent twice', () => {
    const tv = ginTable();
    tv.render(getHostView(createTestGame(ginRummy, ['p1', 'p2']), 'p1'));
    tv.render({ phase: 'finished', winner: 'p2', finalScores: { p1: 40, p2: 230 } });
    const told = tv.render({ phase: 'finished', winner: 'p2', scores: { p1: 40, p2: 230 } });
    expect(told.finished).toEqual([{ id: 'p2', title: 'Bo wins!', note: '', places: [{ id: 'p2', label: '230 points' }, { id: 'p1', label: '2nd · 40 points' }] }]);
  });

  it('says where the last points come from', () => {
    const tv = ginTable(), view = getHostView(createTestGame(ginRummy, ['p1', 'p2']), 'p1');
    tv.render(view);
    const told = tv.render({ ...view, phase: 'finished', winner: 'p2', cumulative: { p1: 0, p2: 8 }, boxes: { p1: 0, p2: 1 }, finalScores: { p1: 0, p2: 228 } });
    expect(told.finished[0].note).toBe('8 points + 20 for 1 hand won + 200 for the win');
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
    expect(t.told.moments).toEqual([['burn', 'Burned!']]);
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

describe("Texas Hold'em on the shared TV table", () => {
  /** A stand-in for SH.cardTable that writes down what it is told, with every timer run at once. */
  function holdemTv(names) {
    const told = { seen: [], seats: [], places: {}, say: '', rule: '', finish: [] };
    let game = null;
    const context = {
      state: { playerNames: names || { p1: 'Anna', p2: 'Bo', p3: 'Cy' } },
      audio: { play() {} }, document: { getElementById: () => ({}) },
      SH: { registerGame(id, def) { game = def; }, aiPersona: () => null },
    };
    const known = {
      seats(list) { told.seats = list; told.seen.push(JSON.stringify(list)); return {}; },
      place(id, d) { told.places[id] = d; told.seen.push(JSON.stringify(d)); return { all: [], fresh: [] }; },
      say(s) { told.say = s; }, rule(s) { told.rule = s; }, finish(d) { told.finish.push(d); },
      due(ms, run) { run(); }, later(ms, run) { run(); }, start(from, o) { o.then(); },
      seat: () => ({}), deal: () => 0, flip: () => 0, collect: () => 0,
    };
    const table = new Proxy(known, { get: (o, k) => (k in o || k === 'game' || k === 'el' ? o[k] : () => 0) });
    kitFor(context, table);
    runInNewContext(HOLDEM_TV, context);
    return { told, render: g => { game.render(JSON.parse(JSON.stringify({ ...getHostView(g, 'p1'), playerNames: context.state.playerNames }))); return told; } };
  }
  const HOLDEM_TV = game('card-texas-holdem/client/tv.js');
  const step = g => act(g, g.state.currentBet > (g.state.streetBets[g.state.turn] || 0) ? 'call' : 'check', g.state.turn).game;
  const ids = cards => cards.map(x => x.id);

  it('shows no hand before the showdown, and never a folded one', () => {
    const tv = holdemTv();
    let g = createTestGame(holdem, ['p1', 'p2', 'p3'], { hands: 2 });
    const hands = JSON.parse(JSON.stringify(g.state.hands));
    tv.render(g);
    const folder = g.state.turn;
    g = act(g, 'fold', folder).game;
    while (g.state.phase !== 'showdown') {
      tv.render(g);
      const seen = tv.told.seen.join('');
      for (const id of Object.keys(hands)) for (const c of ids(hands[id])) expect(seen).not.toContain('"' + c + '"');
      g = step(g);
    }
    tv.render(g);
    const seen = tv.told.seen.join('');
    for (const id of Object.keys(hands)) for (const c of ids(hands[id])) expect(seen.includes('"' + c + '"')).toBe(id !== folder);
  });

  it('lights the five cards of the winner and names the hand', () => {
    const tv = holdemTv();
    let g = createTestGame(holdem, ['p1', 'p2'], { hands: 2 });
    while (g.state.phase !== 'showdown') { tv.render(g); g = step(g); }
    const told = tv.render(g);
    const show = g.state.showdown;
    const won = show.pots[0].winners;
    const lit = [...told.places.board.cards, ...told.seats.filter(s => won.includes(s.id)).flatMap(s => s.groups[0].cards)].filter(x => x.lit).map(x => x.key);
    expect(new Set(lit)).toEqual(new Set(won.flatMap(id => show.bestCards[id])));
    expect(told.rule).toContain(show.handWords[won[0]]);
    expect(told.say).toMatch(/wins 40|share the pot/);
  });

  it('keeps the words of many side pots short, and names who won', () => {
    const base = getHostView(createTestGame(holdem, ['p1', 'p2', 'p3'], { hands: 2 }), 'p1');
    const pots = [{ amount: 300, winners: ['p1'] }, { amount: 400, winners: ['p2'] }, { amount: 700, winners: ['p3'], back: true }];
    const msg = { ...base, phase: 'showdown', turn: null, board: [], pot: 1400, showdown: { reason: 'showdown', pots, winners: [{ playerId: 'p1', amount: 300 }, { playerId: 'p2', amount: 400 }, { playerId: 'p3', amount: 700 }], revealedHands: {}, handWords: {}, bestCards: {} } };
    const text = runInNewContext(KIT + '\nvar SH = { registerGame() {}, aiPersona: () => null }; var state = { playerNames: { p1: "Anna", p2: "Bo", p3: "Cy" } };\n' + read('js/card-table.js') + HOLDEM_TV + '\n[thPotText(msg, true), thWinLine(msg), thPotText({ pot: 900, pots: [300, 200, 400] }, false)]', { msg });
    expect([...text]).toEqual(['Main pot 300 to Anna \u00b7 Side pot 400 to Bo', 'Bo and Anna win', 'Main pot 300 \u00b7 Side pots 600']);
  });

  it('tells the end once, with whoever left last', () => {
    const tv = holdemTv();
    let g = createTestGame(holdem, ['p1', 'p2'], { hands: 2 });
    tv.render(g);
    g = act(g, 'forfeit', 'p1').game;
    tv.render(g); tv.render(g);
    expect(tv.told.finish).toHaveLength(1);
    expect(tv.told.finish[0].id).toBe('p2');
    expect(tv.told.finish[0].title).toBe('Bo wins!');
    expect(tv.told.finish[0].places.at(-1)).toMatchObject({ id: 'p1', label: 'left' });
  });
});

describe("Texas Hold'em phone: what the main button says", () => {
  const PHONE = game('card-texas-holdem/client/phone.js');
  const cta = (msg, extra) => {
    const context = { SH: { registerGame() {} }, state: { playerId: 'p1', playerNames: { p2: 'Bo' } }, Date };
    phoneKitFor(context, PHONE);
    Object.assign(context.state, extra);
    return context.thCtaState({ phase: 'flop', chips: { p1: 500 }, ...msg });
  };

  it('check, call, all in, wait', () => {
    expect(cta({ isMyTurn: true, myCanCheck: true })).toMatchObject({ label: 'Check', action: 'check' });
    expect(cta({ isMyTurn: true, myToCall: 40 })).toMatchObject({ label: 'Call 40', action: 'call' });
    expect(cta({ isMyTurn: true, myToCall: 900 }).label).toBe('Call 500 \u00b7 all in');
    expect(cta({ turn: 'p2' })).toMatchObject({ disabled: true });
  });

  it('the next hand waits for the TV, and somebody without chips cannot hold it up', () => {
    const show = { phase: 'showdown', nextReadyTotal: 2, nextReadyCount: 1, activePlayers: ['p1', 'p2'] };
    expect(cta(show, { thWaitUntil: Date.now() + 5000 })).toMatchObject({ label: 'Look at the TV', disabled: true });
    expect(cta(show)).toMatchObject({ action: 'readyNextHand' });
    expect(cta({ ...show, activePlayers: ['p2'] })).toMatchObject({ disabled: true });
    expect(cta({ phase: 'finished' })).toMatchObject({ action: 'toLobby' });
  });

  it('says "See who won" when there is no next hand', () => {
    const show = { phase: 'showdown', nextReadyTotal: 2, nextReadyCount: 0, activePlayers: ['p1', 'p2'], handNumber: 1, maxHands: 3 };
    expect(cta({ ...show, chips: { p1: 500, p2: 1500 } }).label).toBe('Next hand (0 of 2 ready)');
    expect(cta({ ...show, chips: { p1: 0, p2: 2000 } }).label).toBe('See who won (0 of 2 ready)');
    expect(cta({ ...show, chips: { p1: 500, p2: 1500 }, handNumber: 3 }).label).toBe('See who won (0 of 2 ready)');
  });

  it('names everybody who left, and gives equal chips the same place', () => {
    const context = phoneKitFor({ SH: { registerGame() {}, aiPersona: () => null }, state: { playerId: 'p1', playerNames: { p2: 'Bo', p3: 'Cy', p4: 'Di' } }, Date }, PHONE);
    const rows = context.thEndRows({ winner: 'p1', chips: { p1: 980, p2: 990, p3: 1010, p4: 20 }, surrendered: { p3: true }, surrenderedBy: 'p2' });
    expect(rows.map(r => [r.name, r.left])).toEqual([['You', false], ['Di', false], ['Bo', true], ['Cy', true]]);
    expect(context.thEndRows({ winner: 'p1', chips: { p1: 3000, p2: 500, p3: 500, p4: 0 } }).map(r => r.place)).toEqual([1, 2, 2, 4]);
  });
});

/** Blackjack on the shared table: a table that writes down what it is told, step by step when asked. */
function blackjackTable() {
  const told = { dealer: [], seats: [], say: [], finish: [], moments: [], all: '' }, waiting = [];
  const context = {
    state: { playerNames: { p1: 'Anna', p2: 'Bo' } }, audio: { play() {} },
    document: { getElementById: () => ({}), querySelector: () => null, createElement: () => ({}) },
    SH: { registerGame() {} },
  };
  const seats = {}, note = x => { told.all += JSON.stringify(x); };
  const table = {
    el: { classList: { add() {} } },
    seats(list) {
      told.seats = list; note(list);
      return Object.fromEntries(list.map(s => {
        seats[s.id] = { av: {}, groups: Object.fromEntries(s.groups.map(g => [g.id, { appendChild() {} }])) };
        return [s.id, Object.fromEntries(s.groups.map(g => [g.id, { all: [], fresh: [] }]))];
      }));
    },
    place(id, d) { if (id === 'dealer') { told.dealer.push(d); note(d); } return { all: [], fresh: [] }; },
    seat: id => seats[id], say(s) { told.say.push(s); }, rule() {}, turn(id) { told.turn = id; }, timer(s) { told.timer = s; },
    finish(d) { told.finish.push(d); }, moment(kind, _t, at) { told.moments.push(kind + ' ' + at); },
    due(_ms, f) { waiting.push(f); }, later() {}, hurry() { while (waiting.length) waiting.shift()(); },
    chips: () => 0, fly: () => 0, flip() {}, appear() {}, collect() {}, robotsReact() {},
  };
  kitFor(context, table);
  runInNewContext(game('card-blackjack/client/tv.js'), context);
  return { told, table, render: v => context.renderBlackjackTv(v) };
}

const bjCard = (rank, suit) => ({ id: rank + suit + '_x', rank, suit });
/** p1 has 17, p2 has 18; the dealer shows a 6 and hides the king of diamonds, then draws a 10. */
function blackjackGame(rounds = 2) {
  let g = createTestGame(blackjack, ['p1', 'p2'], { rounds });
  g.state.shoe = [...g.state.shoe.slice(0, 190), ...[[10, 's'], [10, 'h'], [6, 'c'], [7, 's'], [8, 'h'], [13, 'd'], [10, 'c']].map(c => bjCard(...c)).reverse()];
  const views = [getHostView(g, 'p1')];
  const go = (type, id, extra) => { g = act(g, type, id, extra).game; views.push(getHostView(g, 'p1')); };
  go('placeBet', 'p1', { amount: 50 });
  go('placeBet', 'p2', { amount: 50 });
  return { views, go, get: () => g };
}

describe('Blackjack on the shared table', () => {
  it('the hidden card reaches no TV message, no drawing and no other phone before the dealer plays', () => {
    const { views, go, get } = blackjackGame();
    go('stand', 'p1');
    expect(get().state.phase).toBe('playing');
    expect(JSON.stringify(views)).not.toContain('13d_x');
    expect(JSON.stringify([viewFor(get(), 'p1'), viewFor(get(), 'p2')])).not.toContain('13d_x');
    const tv = blackjackTable();
    views.forEach(tv.render);
    tv.table.hurry();
    expect(tv.told.all).not.toContain('13d_x');
    expect(tv.told.dealer.at(-1).cards[1]).toBe(null);
    expect(tv.told.dealer.at(-1).count).toBe(6);
    expect(tv.told.turn).toBe('p2');
  });

  it('the dealer turns and draws one card at a time before anybody is told how it went', () => {
    const { views, go, get } = blackjackGame();
    go('stand', 'p1');
    const tv = blackjackTable();
    views.forEach(tv.render);
    go('stand', 'p2');
    expect(get().state.phase).toBe('settled');
    tv.told.dealer.length = 0;
    tv.render(views.at(-1));
    expect(tv.told.dealer.at(-1).cards[1]).toBe(null);
    expect(tv.told.seats[0].value).toBe('950');          // not paid yet
    tv.table.hurry();
    expect(tv.told.dealer.map(d => d.cards.length)).toEqual(expect.arrayContaining([2, 3]));
    expect(tv.told.dealer.at(-1)).toMatchObject({ count: 26, label: 'Dealer' });   // the line says that he is over 21
    expect(tv.told.say.at(-1)).toBe('Dealer is over 21!');
    expect(tv.told.seats[0].value).toBe('1050');
  });

  it('shows the ending once, though the end is sent twice', () => {
    const { views, go, get } = blackjackGame(1);
    go('stand', 'p1');
    go('stand', 'p2');
    const tv = blackjackTable();
    views.forEach(tv.render);
    tv.render({ phase: 'finished', winner: isOver(get()).winner, scores: isOver(get()).scores });
    tv.table.hurry();
    expect(tv.told.finish).toHaveLength(1);
    expect(tv.told.finish[0].title).toMatch(/wins!$/);
  });

  it('the same chips are the same place', () => {
    const tv = blackjackTable(), seats = Object.fromEntries([1100, 1000, 1000, 25000, 900].map((chips, i) => ['p' + i, { chips, hands: [], pendingBet: 0 }]));
    tv.render({ phase: 'finished', players: Object.keys(seats), seats, winner: 'p3', dealer: null });
    tv.table.hurry();
    expect(tv.told.finish[0].places.map(p => p.id + ' ' + p.label)).toEqual(['p3 25\u00a0000 chips', 'p0 2nd \u00b7 1100', 'p1 3rd \u00b7 1000', 'p2 3rd \u00b7 1000', 'p4 5th \u00b7 900']);
  });

  it('a surrender ends it with only a winner in the message', () => {
    const tv = blackjackTable();
    blackjackGame().views.forEach(tv.render);
    tv.render({ phase: 'finished', winner: 'p2', surrenderedBy: 'p1' });
    tv.table.hurry();
    expect(tv.told.finish).toHaveLength(1);
    expect(tv.told.finish[0]).toMatchObject({ id: 'p2', title: 'Bo wins!' });
    expect(tv.told.finish[0].places.at(-1)).toEqual({ id: 'p1', label: 'left' });
  });

  it('says who has bet and who is still choosing', () => {
    const g = act(createTestGame(blackjack, ['p1', 'p2']), 'placeBet', 'p1', { amount: 100 }).game;
    const tv = blackjackTable();
    tv.render(getHostView(g, 'p1'));
    expect(tv.told.seats[0].marks[0].text).toContain('Bet');
    expect(tv.told.seats[0].groups.find(x => x.id === 'bet').amount).toBe(100);
    expect(tv.told.seats[1].note.text).toBe('Choosing a bet');
  });

  it('has room for one to eight people on every screen', () => {
    const context = { SH: {} };
    context.window = context;
    runInNewContext(read('js/card-table-seats.js'), context);
    const tv = { SH: { registerGame() {} } };
    runInNewContext(game('card-blackjack/client/tv.js'), tv);
    const { seat, mid } = tv.BJ_TABLE;
    for (const [w, h] of [[1600, 900], [1600, 1200], [2100, 900]]) for (let n = 1; n <= 8; n++) {
      const p = context.SH.cardTableSeats.fit(n, { w, h, dealer: true, seat: seat(n), mid: mid(n) });
      const box = s => [s.x - seat(n).w * p.s / 2, s.y - seat(n).h * p.s / 2, s.x + seat(n).w * p.s / 2, s.y + seat(n).h * p.s / 2];
      const over = (a, b) => a[0] < b[2] - 0.1 && b[0] < a[2] - 0.1 && a[1] < b[3] - 0.1 && b[1] < a[3] - 0.1;
      const all = p.seats.map(box), at = n + ' at ' + w + 'x' + h;
      all.forEach((a, i) => {
        expect(a[0] > 0 && a[1] > 0 && a[2] < w && a[3] < h, at).toBe(true);
        expect(over(a, [p.mid.x - p.mid.w / 2, p.mid.y - p.mid.h / 2, p.mid.x + p.mid.w / 2, p.mid.y + p.mid.h / 2]), at + ' dealer').toBe(false);
        all.slice(i + 1).forEach(b => expect(over(a, b), at + ' seats').toBe(false));
      });
    }
  });
});

describe('Blackjack phone', () => {
  function phone() {
    const sent = [];
    const context = {
      state: { playerId: 'p1', playerNames: { p1: 'Anna', p2: 'Bo' } }, SH: { registerGame() {} }, Date, sent,
      send: m => sent.push(m), setTimeout: () => 1, clearTimeout() {}, clearInterval() {}, showToast() {}, document: { getElementById: () => null },
    };
    return phoneKitFor(context, game('card-blackjack/client/phone.js'));
  }

  it('one tap is one move until the server answers, and only the answer unlocks it', () => {
    const p = phone();
    p.bjAct('hit');
    p.bjAct('hit');
    expect(p.sent).toHaveLength(1);
    p.bjRedraw();   // a tool, a rotation, somebody joining
    p.bjAct('hit');
    expect(p.sent).toHaveLength(1);
    runInContext('bjLock.answered()', p);
    p.bjAct('stand');
    expect(p.sent.map(m => m.action.type)).toEqual(['hit', 'stand']);
  });

  it('says both values of an ace, and how a hand went', () => {
    const p = phone();
    expect(p.bjValue({ soft: true, total: 17, status: 'active' })).toBe('7 or 17');
    expect(p.bjValue({ soft: true, total: 17, status: 'stood' })).toBe('17');
    expect(p.bjResult({ outcome: 'win', payout: 100, bet: 50, total: 20 }).text).toBe('Won +50');
    expect(p.bjResult({ outcome: 'push', payout: 50, bet: 50, total: 20 }).text).toBe('Tie, bet back');
  });

  it('keeps the result back while the TV plays the dealer', () => {
    const { go, get } = blackjackGame();
    go('stand', 'p1');
    go('stand', 'p2');
    const p = phone(), real = viewFor(get(), 'p1');
    p.state.bjRevealAt = Date.now() + 5000;
    const shown = p.bjShown(real);
    expect(shown.phase).toBe('dealer');
    expect(JSON.stringify(shown)).not.toContain('13d_x');
    expect(shown.mySeat.chips).toBe(950);
    p.state.bjRevealAt = 0;
    expect(p.bjShown(real)).toBe(real);
  });
});

describe('Sjuan on the shared TV table and the card phone', () => {
  const tvCode = game('card-sjuan/client/tv.js'), phoneCode = game('card-sjuan/client/phone.js');
  const card = (rank, suit) => ({ id: rank + suit, rank, suit });
  const base = o => ({ phase: 'play', turn: 'p1', round: 1, deckCount: 20, stacks: { h: 7, d: 7, c: 7, s: 7 }, laid: { h: [], d: [], c: [], s: [] }, handCounts: { p1: 7, p2: 7, p3: 7 }, lastPlay: null, lastResult: null, winner: null, ...o });

  function sjTable() {
    const told = { seats: [], places: {}, say: '', rule: '', tell: [], sounds: [], react: [], finish: null, flew: 0 };
    const context = { state: { playerNames: { p1: 'Anna', p2: 'Bo', p3: 'Cy' } }, audio: { play(n) { told.sounds.push(n); } }, document: { getElementById: () => ({}) }, SH: { registerGame(id, def) { context.def = def; }, aiPersona: () => null } };
    const table = {
      seats(list) { told.seats = list; return Object.fromEntries(list.map(s => [s.id, { hand: { all: [{}], fresh: [] } }])); },
      place(id, d) { told.places[id] = d; return { all: (d.cards || []).map ? (d.cards.map ? d.cards.map(() => ({})) : []) : [], fresh: [] }; },
      history(l) { told.history = l; }, say(s) { told.say = s; }, rule(s) { told.rule = s; }, tell(s) { told.tell.push(s); }, finish(d) { told.finish = d; },
      later(ms, fn) { fn(); }, due(ms, fn) { fn(); }, hurry() {}, start() { told.dealt = 1; }, rect: () => ({ width: 1 }), fly() { told.flew++; return 0; },
      robotsReact(...a) { told.react.push(a); },
    };
    kitFor(context, table);
    runInNewContext(tvCode, context);
    return { told, context, render: v => { context.renderSjuan(v); return told; } };
  }
  function sjPhone(playerId) {
    const context = { state: { playerId, playerNames: { p1: 'Anna', p2: 'Bo', p3: 'Cy' }, players: [] }, document: { getElementById: () => null }, SH: { registerGame() {}, aiPersona: () => null } };
    return phoneKitFor(context, phoneCode);
  }

  it('the TV gets no hand, no deck and not the card that was drawn', () => {
    let g = createTestGame(sjuan, ['p1', 'p2', 'p3']);
    const t = sjTable();
    t.render(getHostView(g, 'p1'));
    const drawn = g.state.deck[g.state.deck.length - 1];
    g = act(g, 'draw', 'p1').game;
    const view = getHostView(g, 'p1'), told = t.render(view);
    for (const c of [drawn, ...g.state.deck, ...Object.values(g.state.hands).flat()]) {
      expect(JSON.stringify(view)).not.toContain('"' + c.id + '"');
      if (c.rank !== 7) expect(JSON.stringify([told.seats, told.places, told.history])).not.toContain('"' + c.id + '"');
    }
    expect(told.seats.map(s => s.value)).toEqual(['8 cards', '7 cards', '7 cards']);
    expect(told.seats[0].marks).toEqual([{ text: '+1' }]);
    expect(told.sounds).toEqual(['draw']);
    expect(told.places.deck.count).toBe(30);
  });

  it('shows the highest, the seven and the lowest, with the card to build on bright and on top', () => {
    const { context } = sjTable();
    const lane = (top, laid) => JSON.parse(JSON.stringify(context.sjLaneCards(base({ stacks: { h: top }, laid: { h: laid } }), 'h').map(c => [c.card.rank, c.spot, c.low])));
    expect(lane(7, [])).toEqual([]);   // the seven a suit starts from is a mark in the cloth, not a card
    expect(lane(9, [8, 9])).toEqual([[9, 0, false]]);
    expect(lane(7, [8, 7])).toEqual([[8, 0, true], [7, 1, false]]);
    expect(lane(5, [8, 7, 6, 5])).toEqual([[8, 0, true], [7, 1, true], [5, 2, false]]);
    expect(lane(8, [6, 7, 8])).toEqual([[6, 2, true], [7, 1, true], [8, 0, false]]);
  });

  it('offers only cards that the rules take and that are not on the table yet', () => {
    const { context } = sjTable();
    const next = (top, laid) => { const l = context.sjLane(base({ stacks: { h: top }, laid: { h: laid } }), 'h'); return [l.up, l.down]; };
    expect(next(7, [])).toEqual([8, 6]);
    expect(next(8, [8])).toEqual([9, 7]);
    expect(next(9, [8, 9])).toEqual([10, null]);
    expect(next(13, [8, 9, 10, 11, 12, 13])).toEqual([null, null]);
  });

  it('a played card flies once, with its sound; the last card is told once', () => {
    const t = sjTable();
    t.render(base({ handCounts: { p1: 2, p2: 7, p3: 7 } }));
    const played = base({ round: 2, turn: 'p2', stacks: { h: 8, d: 7, c: 7, s: 7 }, laid: { h: [8], d: [], c: [], s: [] }, handCounts: { p1: 1, p2: 7, p3: 7 }, lastPlay: { playerId: 'p1', card: card(8, 'h') } });
    t.render(played);
    t.render(played);
    expect(t.told.flew).toBe(1);
    expect(t.told.sounds).toEqual(['place']);
    expect(t.told.tell).toEqual(['Anna has one card left!']);
    expect(t.told.react).toEqual([['play', 'p1', 'sjuan']]);
    expect(t.told.seats[0].marks).toEqual([{ text: 'Last card!', kind: 'hot' }]);
    t.render({ ...played, round: 3, turn: 'p3' });
    expect(t.told.history[0]).toMatchObject({ id: 'p2', note: 'pass' });
  });

  it('shows no old move when the TV comes back in the middle of a game', () => {
    const told = sjTable().render(base({ round: 9, lastPlay: { playerId: 'p2', card: card(8, 'h') } }));
    expect([told.flew, told.tell, told.sounds]).toEqual([0, [], []]);
    expect(told.history.length).toBe(1);
  });

  it('ends once with the winner and the places; who left comes last', () => {
    const t = sjTable();
    t.render(base({ handCounts: { p1: 3, p2: 1, p3: 0 } }));
    t.render(base({ phase: 'finished', winner: 'p2', round: 2, handCounts: { p1: 3, p2: 0, p3: 0 }, lastPlay: { playerId: 'p2', card: card(8, 'h') } }));
    expect(t.told.finish).toEqual({ id: 'p2', title: 'Bo wins!', note: '', places: [{ id: 'p2', label: 'no cards left' }, { id: 'p1', label: '2nd · 3 cards' }, { id: 'p3', label: 'left' }] });
    t.told.finish = null;
    t.render({ phase: 'finished', winner: 'p2', scores: { p2: 1 } });
    expect(t.told.finish).toBe(null);
  });

  it('ends also when all others gave up and only the result comes', () => {
    const t = sjTable();
    t.render(base({ handCounts: { p1: 3, p2: 4 } }));
    expect(t.render({ phase: 'finished', winner: 'p1', surrenderedBy: 'p2' }).finish).toMatchObject({ id: 'p1', title: 'Anna wins!', places: [{ id: 'p1', label: '3 cards' }, { id: 'p2', label: 'left' }] });
  });

  it('a stuck game lists the winner with his cards and says why it is over', () => {
    const t = sjTable(), stuck = { phase: 'finished', winner: 'p2', deckCount: 0, lastResult: { stuck: true, winner: 'p2' } };
    t.render(base({ handCounts: { p1: 6, p2: 5, p3: 6 } }));
    const { note, places } = t.render(base({ ...stuck, handCounts: { p1: 6, p2: 5, p3: 6 } })).finish;
    expect(note).toBe('No card fits. Fewest cards win.');
    expect(places.map(p => p.id + ' ' + p.label)).toEqual(['p2 5 cards', 'p1 2nd · 6 cards', 'p3 2nd · 6 cards']);
  });

  it('with reduced motion the small cards still follow every move', () => {
    const t = sjTable();   // here a flight takes 0 ms and lands at once, as with reduced motion
    t.render(base({}));
    t.render(base({ round: 2, turn: 'p2', stacks: { h: 8, d: 7, c: 7, s: 7 }, laid: { h: [8], d: [], c: [], s: [] }, lastPlay: { playerId: 'p1', card: card(8, 'h') } }));
    expect(t.told.rule).toBe('One up or one down from a bright card');
  });

  it('phone: play, draw and pass on the right buttons', () => {
    const c = sjPhone('p1');
    const view = (cards, o) => base({ isMyTurn: true, myHand: cards, ...o });
    const one = view([card(8, 'h'), card(2, 's')]), two = view([card(8, 'h'), card(6, 's')]), none = view([card(2, 's')]);
    expect(c.sjCtaState(one, null)).toMatchObject({ action: 'play', card: card(8, 'h') });
    expect(c.sjCtaState(two, null)).toMatchObject({ disabled: true });
    expect(c.sjCtaState(two, '6s')).toMatchObject({ action: 'play', label: 'Play 6♠' });
    expect(c.sjSecondState(two)).toMatchObject({ action: 'draw', label: 'Draw' });
    expect(c.sjSecondState({ ...two, deckCount: 0 })).toMatchObject({ label: 'Pass' });
    expect(c.sjCtaState(none, null)).toMatchObject({ action: 'draw', label: 'Draw a card' });
    expect(c.sjCtaState({ ...none, deckCount: 0 }, null)).toMatchObject({ action: 'draw', label: 'Pass and end the game' });
    expect(c.sjSecondState(none)).toBe(null);
    expect(c.sjCtaState({ ...two, isMyTurn: false, turn: 'p2' }, '6s')).toMatchObject({ disabled: true, label: 'Waiting for Bo…' });
  });

  it('phone: a move locks until the server answers, and the same cards left give the same place', () => {
    const c = sjPhone('p1'), sent = [];
    Object.assign(c, { send: m => sent.push(m), setTimeout: () => 1, clearTimeout() {} });
    c.state.sjLastMsg = base({ isMyTurn: true, myHand: [card(2, 's')] });
    c.sjDraw(); c.sjDraw();
    expect(sent.length).toBe(1);
    const end = c.sjEndState(base({ phase: 'finished', winner: 'p2', handCounts: { p1: 3, p2: 0, p3: 3 } }));
    expect(end.title).toBe('Bo wins!');
    expect(end.rows.map(r => r.place)).toEqual([1, 2, 2]);
    expect(c.sjStatusText(base({ phase: 'finished', winner: 'p2', handCounts: { p1: 3, p2: 0, p3: 3 } })).text).toBe('You came 2nd');
  });
});
