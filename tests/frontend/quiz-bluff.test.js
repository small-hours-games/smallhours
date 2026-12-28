// Bluff Quiz on the TV and the phone, driven by the views of the real rules. The TV draws on a stage that
// takes notes; the phone on a page of small fake elements.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';
import rules from '../../games/quiz-bluff/rules.js';

const read = file => readFileSync(new URL('../../games/quiz-bluff/client/' + file, import.meta.url), 'utf8');
const NAMES = { a: 'Anna', b: '<b>Bo</b>', c: 'Cy' };

function game({ rounds = 2 } = {}) {
  let s = rules.setup({ players: ['a', 'b', 'c'], config: { seed: 7, rounds } });
  const g = {
    get state() { return s; },
    do(type, playerId, extra) { s = rules.actions[type](s, { playerId, ...extra }).state; return g; },
    tick() { return g.do('timerExpired', undefined, { phase: s.phase }); },
    of: id => s.options.findIndex(o => o.authors.includes(id)),
    truth: () => s.options.findIndex(o => o.truth),
    /** Everybody lies; a and b fall for c, and c finds the truth. */
    play() {
      for (const id of ['a', 'b', 'c']) g.do('lie', id, { text: 'lie of ' + id });
      for (const id of ['a', 'b']) g.do('pick', id, { option: g.of('c') });
      return g.do('pick', 'c', { option: g.truth() });
    },
    msg(who, at = 0) {
      const total = (s.phaseDurations[s.phase] || 0) / 1000;
      return structuredClone({
        type: 'GAME_STATE', ...(who ? rules.view(s, who) : rules.hostView(s)), playerNames: NAMES,
        ...(total ? { timeLeft: total - at / 1000, timeTotal: total } : {}),
      });
    },
    result: () => ({ type: 'GAME_STATE', phase: 'finished', ...rules.endIf(s), sessionPoints: {}, playerNames: NAMES }),
  };
  return g;
}

const clock = () => ({
  performance: { now: () => Date.now() },
  setTimeout: (...a) => setTimeout(...a), clearTimeout: t => clearTimeout(t),
  setInterval: (...a) => setInterval(...a), clearInterval: t => clearInterval(t),
});
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('bluff quiz on the TV', () => {
  function tv() {
    const told = { calls: [], sounds: [], endings: [], destroyed: 0, live: null };
    const names = ['scene', 'head', 'clock', 'title', 'cards', 'cardState', 'land', 'people', 'locked', 'gain', 'standings', 'countdown', 'big'];
    const context = {
      ...clock(),
      state: { playerNames: NAMES, playerAvatars: {} }, escapeHtml: s => s,
      document: { getElementById: () => ({}) },
      SH: {
        registerGame(id, plugin) { this.plugin = plugin; },
        quizSound: s => told.sounds.push(s),
        quizStage: Object.assign(() => {
          if (told.live) return told.live;
          let scene = '', timers = [];
          const s = { stageEl: {}, later: (ms, fn) => { timers.push(setTimeout(fn, ms)); }, destroy() { timers.forEach(clearTimeout); told.live = null; told.destroyed++; } };
          for (const n of names) s[n] = (...args) => told.calls.push([n, ...structuredClone(args)]);
          const note = s.scene;
          s.scene = name => { note(name); if (name !== scene) { timers.forEach(clearTimeout); timers = []; scene = name; } };
          return (told.live = s);
        }, { CLIMB_MS: 900 }),
        quizEnding: Object.assign((el, options) => { told.endings.push(options); return { destroy: () => { told.destroyed++; } }; },
          { data: msg => ({ players: Object.keys(msg.scores).map(id => ({ id, score: msg.scores[id] })) }) }),
      },
    };
    runInNewContext(read('lib/bluff.js') + read('tv.js'), context);
    const plugin = context.SH.plugin;
    return {
      told, plugin, render: msg => plugin.render(msg),
      take(name) { const list = told.calls.filter(c => c[0] === name).map(c => c.slice(1)); return list; },
      forget() { told.calls = []; told.sounds = []; },
    };
  }

  it('uncovers the lies one by one, the least believed first, and the truth last', () => {
    const t = tv(), g = game().tick().play();
    const { show, options } = g.state;
    t.render(g.msg());
    expect(t.take('cardState')).toEqual([]);
    expect(t.take('land')).toEqual([]);
    vi.advanceTimersByTime(show.truthAt - 100);
    const states = t.take('cardState');
    expect(states.map(([k]) => Number(k.split(':')[1]))).toEqual(show.order);
    expect(states.every(([, s]) => s === 'wrong')).toBe(true);
    // First who fell for it, then who wrote it.
    const on = t.take('land').filter(([k]) => k === `1:${g.of('c')}`);
    expect(on[0][1]).toEqual(['a', 'b']);
    expect(on[0][2].note).toBeUndefined();
    expect(on[1][2].note).toBe('Lie by Cy');
    expect(t.take('title').at(-1)[0]).toContain('____');
    expect(t.take('people').at(-1)[0].map(p => p.score)).toEqual([0, 0, 0]);
    vi.advanceTimersByTime(200);
    expect(t.take('cardState').at(-1)).toEqual([`1:${g.truth()}`, 'right']);
    expect(t.take('title').at(-1)[0]).toContain(options[g.truth()].text.toUpperCase());
    expect(t.take('people').at(-1)[0].map(p => p.score)).toEqual([0, 0, 4]);
    vi.advanceTimersByTime(show.boardAt - show.truthAt);
    expect(t.take('standings').at(-1)[0]).toMatchObject([{ id: 'a', place: 2, was: 1, gap: 4 }, { id: 'b' }, { id: 'c', place: 1, points: 4, gap: 0 }]);
  });

  it('tells nothing twice when votes come in, and shows the laughs on the uncovered cards', () => {
    const t = tv(), g = game().tick().play();
    const { show } = g.state;
    t.render(g.msg());
    vi.advanceTimersByTime(show.truthAt + 100);
    t.forget();
    g.do('laugh', 'a', { option: g.of('b') });
    t.render(g.msg(null, show.truthAt + 100));
    expect(t.take('cardState')).toEqual([]);
    expect(t.told.sounds).toEqual([]);
    expect(t.take('land').find(([k]) => k === `1:${g.of('b')}`)[2]).toEqual({ quiet: true, note: '😂 1  Lie by <b>Bo</b>' });
  });

  it('comes back in the middle of the show without playing what is past', () => {
    const t = tv(), g = game().tick().play();
    t.render(g.msg(null, g.state.show.truthAt + 3000));
    expect(t.take('cardState').at(-1)[1]).toBe('right');
    expect(t.take('land').every(([, , o]) => o.quiet)).toBe(true);
    expect(t.told.sounds).toEqual([]);
    const late = tv();
    late.render(g.msg(null, g.state.show.boardAt + 2000));
    expect(late.take('standings').at(-1)[1]).toEqual({ quiet: true });
  });

  it('draws every other phase', () => {
    const t = tv(), g = game();
    t.render(g.msg());
    expect(t.take('countdown')).toHaveLength(1);
    g.tick().do('lie', 'a', { text: 'my lie' });
    t.render(g.msg());
    expect(t.take('locked').at(-1)).toEqual([['a'], { quiet: true }]);
    expect(t.take('cards').at(-1)).toEqual([null]);
    g.do('lie', 'b', { text: 'other' });
    t.render(g.msg());
    expect(t.told.sounds).toEqual(['lock']);
    g.tick();
    t.render(g.msg());
    expect(t.take('cards').at(-1)[0]).toHaveLength(4);
    expect(t.take('cards').at(-1)[0].every(c => c.text === c.text.toUpperCase())).toBe(true);
  });

  it('ends once with the awards although the end comes twice, and leaves nothing behind', () => {
    const t = tv(), g = game({ rounds: 1 }).tick().play();
    g.do('laugh', 'a', { option: g.of('b') });
    t.render(g.msg());
    g.tick();
    t.render(g.msg());         // the last view, without the result
    t.render(g.result());
    t.render(g.result());
    vi.advanceTimersByTime(5000);
    expect(t.told.endings).toHaveLength(1);
    expect(t.told.endings[0].awards).toEqual([
      { title: 'Best liar', text: 'Cy was believed 2 times', playerId: 'c' },
      { title: 'Best nose for the truth', text: 'Cy found the truth once', playerId: 'c' },
      { title: 'Funniest lies', text: '<b>Bo</b> got one vote', playerId: 'b' },
    ]);
    t.plugin.onLeave();
    t.plugin.onLeave();
    expect(t.told.destroyed).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
    // The next game starts from nothing.
    t.forget();
    const next = game().tick().play();
    t.render(next.msg());
    vi.advanceTimersByTime(next.state.show.truthAt + 100);
    expect(t.take('cardState')).toHaveLength(next.state.options.length);
  });

  it('ends after a surrender, when the message holds only the winner', () => {
    const t = tv(), g = game().tick().play();
    t.render(g.msg());
    t.render({ phase: 'finished', winner: 'a', surrenderedBy: 'c' });
    expect(t.told.endings[0]).toMatchObject({ awards: [], players: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] });
  });
});

describe('bluff quiz on the phone', () => {
  class El {
    constructor(tag = 'div') { Object.assign(this, { tag, children: [], dataset: {}, style: {}, attrs: {}, hidden: false, disabled: false, value: '', maxLength: 40, on: {}, own: '' }); }
    get textContent() { return this.children.length ? this.children.map(c => c.textContent).join('') : this.own; }
    set textContent(t) { this.children = []; this.own = t; }
    get lastChild() { return this.children.at(-1); }
    append(...c) { this.children.push(...c); }
    replaceChildren(...c) { this.children = c; }
    setAttribute(k, v) { this.attrs[k] = v; }
    addEventListener(k, fn) { this.on[k] = fn; }
    blur() {} focus() {}
  }
  function phone(me = 'a') {
    const els = Object.fromEntries([...read('phone.html').matchAll(/id="(\w+)"/g)].map(m => [m[1], new El()]));
    const sent = [], buzzed = [];
    const context = {
      ...clock(), sent, els, buzzed,
      state: { playerId: me, playerNames: NAMES, players: [] }, send: m => sent.push(m.action),
      navigator: { vibrate: p => buzzed.push(p) },
      document: { getElementById: id => els[id] || null, createElement: tag => new El(tag) },
      SH: { registerGame(id, plugin) { this.plugin = plugin; } },
    };
    runInNewContext(read('lib/bluff.js') + read('phone.js'), context);
    const plugin = context.SH.plugin;
    return {
      els, sent, buzzed, plugin, render: m => plugin.render(m),
      type(text) { els.bqInput.value = text; els.bqInput.on.input(); },
      submit() { els.bqForm.on.submit({ preventDefault() {} }); },
      tap(box, i) { const b = els[box].children[i]; els[box].on.click({ target: { closest: () => b } }); return b; },
    };
  }

  it('keeps what you type when a state arrives, counts the letters, and waits after sending', () => {
    const p = phone(), g = game().tick();
    p.render(g.msg('a'));
    p.type('a big hat');
    g.do('lie', 'b', { text: 'x y z' });
    p.render(g.msg('a'));
    expect(p.els.bqInput.value).toBe('a big hat');
    expect(p.els.bqLeft.textContent).toBe('31 characters left');
    expect(p.els.bqGap.textContent).toBe('A BIG HAT');
    p.submit();
    expect(p.sent).toEqual([{ type: 'lie', text: 'a big hat' }]);
    expect(p.buzzed).toHaveLength(1);
    expect(p.els.bqForm.hidden).toBe(false);   // not before the server has it
    g.do('lie', 'a', { text: 'a big hat' });
    p.render(g.msg('a'));
    expect(p.els.bqForm.hidden).toBe(true);
    expect(p.els.bqPeople.children.map(c => [c.children[1].textContent, c.dataset.done])).toEqual([['<b>Bo</b>', 'true'], ['Cy', 'false']]);
    // Changing it: the field stays open until the new lie has arrived.
    p.els.bqChange.on.click();
    p.type('a small hat');
    p.render(g.msg('a'));
    expect(p.els.bqForm.hidden).toBe(false);
    p.submit();
    g.do('lie', 'a', { text: 'a small hat' });
    p.render(g.msg('a'));
    expect(p.els.bqForm.hidden).toBe(true);
  });

  it('sends what is in the field when the time runs out', () => {
    const p = phone(), g = game().tick();
    p.render(g.msg('a', 58000));
    p.type('too slow');
    vi.advanceTimersByTime(1500);
    expect(p.sent).toEqual([{ type: 'lie', text: 'too slow' }]);
  });

  it('marks your own lie and does not let you pick it', () => {
    const p = phone(), g = game().tick();
    for (const id of ['a', 'b', 'c']) g.do('lie', id, { text: 'lie of ' + id });
    p.render(g.msg('a'));
    const own = p.els.bqOptions.children[g.of('a')];
    expect([own.disabled, own.dataset.state, own.lastChild.textContent]).toEqual([true, 'own', 'Your lie']);
    p.tap('bqOptions', g.of('a'));
    expect(p.sent).toEqual([]);
    const kept = p.tap('bqOptions', g.of('b'));
    expect(p.sent).toEqual([{ type: 'pick', option: g.of('b') }]);
    g.do('pick', 'a', { option: g.of('b') });
    p.render(g.msg('a'));
    expect(p.els.bqOptions.children[g.of('b')]).toBe(kept);
    expect(kept.dataset.state).toBe('chosen');
  });

  it('tells the end no earlier than the TV, then who fooled whom and the vote', () => {
    const p = phone('a'), c = phone('c'), g = game().tick().play();
    const { show } = g.state;
    const truth = g.state.options[g.truth()].text.toUpperCase();
    const everything = q => Object.values(q.els).filter(e => !e.hidden).map(e => e.textContent).join(' ');
    p.render(g.msg('a'));
    c.render(g.msg('c'));
    expect(everything(p)).not.toContain(truth);
    expect(p.els.bqLines.children).toHaveLength(0);
    expect(c.els.bqScore.textContent).toBe('0 pts');
    expect(p.els.bqVote.hidden).toBe(true);
    vi.advanceTimersByTime(show.drumAt);
    expect(p.els.bqLines.children.map(l => l.textContent)).toEqual(['Nobody fell for your lie', 'You fell for the lie by Cy']);
    expect(c.els.bqLines.children.map(l => l.children[0].textContent)).toEqual(['Your lie fooled Anna and <b>Bo</b>']);
    expect(everything(c)).not.toContain('You found');
    vi.advanceTimersByTime(show.truthAt - show.drumAt + 300);
    expect(p.els.bqGap.textContent).toBe(truth);
    expect(c.els.bqGain.textContent).toBe('+4 pts');
    expect(c.els.bqPlace.textContent).toBe('Place 1 of 3');
    expect(c.buzzed).toHaveLength(2);
    // The vote: the lies of the others.
    expect(p.els.bqVotes.children).toHaveLength(2);
    p.tap('bqVotes', 0);
    expect(p.sent[0].type).toBe('laugh');
    expect(['b', 'c'].map(id => g.of(id))).toContain(p.sent[0].option);
  });

  it('starts the next game empty and stops its clock', () => {
    const p = phone(), g = game().tick();
    p.render(g.msg('a'));
    p.type('old words');
    p.plugin.reset();
    expect(vi.getTimerCount()).toBe(0);
    p.render(game().tick().msg('a'));
    expect(p.els.bqInput.value).toBe('');
    p.render({ phase: 'finished', winner: 'b', surrenderedBy: 'c' });
    expect(p.els.bqBefore.textContent).toBe('Game Over');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('lets somebody who came late only watch', () => {
    const p = phone('zed'), g = game().tick();
    p.render(g.msg('zed'));
    expect(p.els.bqForm.hidden).toBe(true);
    expect(p.els.bqSub.textContent).toBe('You join in the next game.');
    p.render(g.play().msg('zed', g.state.show.truthAt + 500));
    expect([p.els.bqResult.hidden, p.els.bqVote.hidden]).toEqual([true, true]);
  });
});
