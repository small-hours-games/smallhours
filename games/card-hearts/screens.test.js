// The Hearts phone and TV scripts, run in node:vm with the real card kit and real game views.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext as run } from 'node:vm';
import { createTestGame, act, viewFor, isOver } from '../_sdk/index.js';
import hearts from './rules.js';
import { chooseHeartsAction } from './bot.js';

// The page's text helpers, in English (tests/setup.js).
const runInNewContext = (code, context) => run(code, Object.assign(context, { tr, trKey }));
const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const KIT = read('../../public/js/table-cards.js');
const P = ['p1', 'p2', 'p3', 'p4'];
const names = { p1: 'Anna', p2: 'Bo', p3: 'Cy', p4: 'Di' };
const hostView = game => Object.fromEntries(Object.entries(viewFor(game, 'p1')).filter(([k]) => !/^my[A-Z]/.test(k) && k !== 'isMyTurn'));

function tv() {
  const told = { seats: [], places: {}, tell: [], moments: [], finish: [], flew: 0, taken: [], dealt: 0 };
  const context = { state: { playerNames: names }, audio: { play() {} }, document: { getElementById: () => ({}) }, SH: { registerGame() {}, aiPersona: () => null } };
  runInNewContext(KIT + '\n' + read('../../public/js/card-table.js'), context);
  context.SH.cardTable = () => table;
  const table = {
    seats(l) { told.seats = l; }, place(id, d) { told.places[id] = d; return { all: (d.cards || []).map(() => ({})), fresh: [] }; },
    say(s) { told.say = s; }, rule(s) { told.rule = s; }, tell(s) { told.tell.push(s); }, moment(k, s) { told.moments.push(s); }, finish(d) { told.finish.push(d); },
    later(ms, fn) { fn(); }, due(ms, fn) { fn(); }, hurry() {}, start() { told.dealt++; }, rect: () => ({ width: 1 }), fly() { told.flew++; return 0; },
    collect(from, to) { told.taken.push(to); }, robotsReact() {},
  };
  runInNewContext(read('client/tv.js'), context);
  return { told, render: v => context.renderHearts(v) };
}
function phone(playerId) {
  const context = { state: { playerId, playerNames: names, players: [] }, window: { addEventListener() {} }, document: { getElementById: () => null }, SH: { registerGame() {}, aiPersona: () => null } };
  runInNewContext(KIT + read('../../public/js/table-cards-phone.js') + read('client/phone.js'), context);
  return context;
}
/** The next move of whoever has to do something, chosen by the AI. */
function step(game) {
  const id = P.find(p => chooseHeartsAction(game.state, p));
  const { type, ...payload } = id ? chooseHeartsAction(game.state, id) : { type: 'nextDeal' };
  return act(game, type, id || 'p1', payload).game;
}

describe('Hearts on the TV', () => {
  it('plays a whole game: every card flies once, every trick is taken, and no hand is shown', () => {
    let game = createTestGame(hearts, P);
    const t = tv();
    t.render(hostView(game));
    let cards = 0;
    while (!isOver(game)) {
      const plays = game.state.phase === 'play';
      game = step(game);
      if (plays) cards++;
      const view = hostView(game);
      t.render(view);
      const seen = JSON.stringify([view, t.told.seats, t.told.places]);
      for (const c of Object.values(game.state.hands).flat()) expect(seen).not.toContain('"' + c.id + '"');
    }
    expect(t.told.flew).toBe(cards);
    expect(t.told.taken).toHaveLength(cards / 4);
    expect(t.told.dealt).toBe(game.state.dealNumber);
    t.render({ phase: 'finished', winner: null, winningTeam: game.state.winningTeam });
    expect(t.told.finish).toHaveLength(1);
    expect(t.told.finish[0].title).toMatch(/^(Yellow|Blue) team wins!$/);
  });

  it('shows both totals and which team everybody is in', () => {
    const t = tv();
    t.render({ ...hostView(createTestGame(hearts, P)), totals: [12, 40] });
    expect(t.told.places.team0.html).toContain('<strong>12</strong>');
    expect(t.told.places.team1.html).toContain('<strong>40</strong>');
    expect(t.told.seats.map(s => s.marks[0].text)).toEqual(['Yellow', 'Blue', 'Yellow', 'Blue']);
    expect(t.told.say).toBe('Pass three cards left');
  });
});

describe('Hearts on the phone', () => {
  const plain = x => JSON.parse(JSON.stringify(x));

  it('asks for three cards, then passes them', () => {
    const p = phone('p1'), msg = viewFor(createTestGame(hearts, P), 'p1'), ids = msg.myHand.map(c => c.id);
    expect(plain(p.htStatusText(msg))).toMatchObject({ text: 'Pass 3 cards', meta: 'to Bo', mode: 'turn' });
    expect(p.htCtaState(msg, []).label).toBe('Pick 3 cards for Bo');
    expect(plain(p.htCtaState(msg, ids.slice(0, 2)))).toEqual({ label: 'Pick 1 more for Bo', disabled: true });
    expect(plain(p.htCtaState(msg, ids.slice(0, 3)))).toEqual({ label: 'Pass 3 cards to Bo', action: 'pass' });
  });

  it('offers only cards the rules take, and says why not', () => {
    let game = createTestGame(hearts, P);
    while (game.state.phase === 'pass') game = step(game);
    const id = game.state.players[game.state.turnIndex], p = phone(id), msg = viewFor(game, id);
    expect(p.htCtaState(msg, [])).toMatchObject({ label: 'Play 2♣', action: 'play' });
    expect(p.htRefusal(msg)).toBe('The 2♣ starts');
    expect(p.htRefusal({ ...msg, trick: [{ playerId: 'x', card: { suit: 'c', rank: 3 } }] })).toBe('Follow suit: play a club');
  });

  it('gives partners the same place at the end', () => {
    const msg = { ...viewFor(createTestGame(hearts, P), 'p3'), phase: 'finished', winningTeam: 0, totals: [20, 55] };
    const end = phone('p3').htEndState(msg);
    expect(end.title).toBe('Your team wins!');
    expect(plain(end.rows.map(r => [r.name, r.place, r.me]))).toEqual([['Anna', 1, false], ['You', 1, true], ['Bo', 2, false], ['Di', 2, false]]);
  });
});
