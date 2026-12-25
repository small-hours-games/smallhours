import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const js = readFileSync(new URL('../../public/js/get-ready.js', import.meta.url), 'utf8');
const racketJs = readFileSync(new URL('../../games/arcade-ping-pong/client/lib/1-racket.js', import.meta.url), 'utf8');
const READING = { alpha: 40, beta: 48, gamma: 3 };

/** As much of a page as the step needs. */
function fakePage() {
  const all = root => root.children.flatMap(c => [c, ...all(c)]);
  function el(tag) {
    const on = {}, e = {
      tag, className: '', children: [], dataset: {}, style: {}, attrs: {}, parent: null, own: '',
      get textContent() { return e.own + e.children.map(c => c.textContent).join(''); },
      set textContent(v) { e.own = v; e.children = []; },
      set innerHTML(v) { e.children = []; if (/gr-ring/.test(v)) e.appendChild(Object.assign(el('circle'), { className: 'gr-ring' })); },
      appendChild(c) { c.parent = e; e.children.push(c); return c; },
      remove() { if (e.parent) e.parent.children = e.parent.children.filter(c => c !== e); e.parent = null; },
      setAttribute(k, v) { e.attrs[k] = v; },
      addEventListener(t, fn) { (on[t] ||= []).push(fn); },
      click() { (on.click || []).forEach(fn => fn({})); },
      classList: { toggle(c, yes) { const set = new Set(e.className.split(' ')); set[yes ? 'add' : 'delete'](c); e.className = [...set].join(' '); } },
      querySelectorAll: sel => all(e).filter(c => sel.startsWith('.') ? c.className.split(' ').includes(sel.slice(1)) : c.dataset.hand === /"(.*)"/.exec(sel)[1]),
      querySelector: sel => e.querySelectorAll(sel)[0] || null,
    };
    return e;
  }
  const body = el('body'), listeners = new Set(), store = {};
  return {
    document: { body, createElement: el, querySelector: body.querySelector, querySelectorAll: body.querySelectorAll },
    window: { addEventListener: (_, fn) => listeners.add(fn), removeEventListener: (_, fn) => listeners.delete(fn) },
    orient: o => [...listeners].forEach(fn => fn(o)),
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
  };
}

let SH, sent, document, localStorage, orient;
beforeEach(() => {
  vi.useFakeTimers();
  const page = fakePage();
  ({ document, localStorage, orient } = page);
  SH = {};
  sent = [];
  new Function('SH', 'send', 'document', 'window', 'localStorage', 'navigator', js)(SH, m => sent.push(m), document, page.window, localStorage, {});
});
afterEach(() => vi.useRealTimers());

function phone(opts = {}) {
  const got = [];
  const ready = SH.getReady({ hand: true, onReady: r => got.push(r), ...opts });
  /** Holds the phone for `ms`; how(t) gives the angles at t. */
  const hold = (ms, how = () => READING) => { for (let t = 0; t < ms; t += 16) { orient(how(t)); vi.advanceTimersByTime(16); } };
  return { ready, got, hold, text: () => document.querySelector('.gr-hint')?.textContent, screen: () => document.querySelector('.gr-screen') };
}
const toTv = () => sent.filter(m => m.signal?.getReady?.ready).map(m => m.signal.getReady);

describe('the get-ready step on the phone', () => {
  it('ends by itself after a second of reading, and tells the TV', () => {
    localStorage.setItem('sh-hand', 'right');
    const p = phone();
    p.ready.start();
    p.hold(700);
    expect(p.got).toHaveLength(0);
    p.hold(500);
    expect(p.got).toEqual([{ how: 'still', left: false, orient: READING }]);
    expect(toTv()).toEqual([{ ready: true, left: false }]);
    expect(p.text()).toBe('Ready!');
    vi.advanceTimersByTime(600);
    expect(p.screen()).toBeNull();
    p.hold(3000);
    expect(p.got).toHaveLength(1);
  });

  it('gives time to read and to pick a hand the first time, and remembers the hand', () => {
    const p = phone();
    p.ready.start();
    p.hold(2000);
    expect(p.got).toHaveLength(0);
    document.querySelector('[data-hand="left"]').click();
    p.hold(1200);
    expect(p.got[0]).toMatchObject({ how: 'still', left: true });
    p.ready.stop();
    const next = phone();
    next.ready.start();
    next.hold(1200);
    expect(next.got[0].left).toBe(true);
  });

  it('lets a hand tremble, but starts over when the phone moves', () => {
    localStorage.setItem('sh-hand', 'right');
    const p = phone();
    p.ready.start();
    p.hold(1200, t => ({ alpha: 40 + Math.sin(t / 90) * 1.5, beta: 48 + Math.sin(t / 70) * 1.5, gamma: 3 }));
    expect(p.got).toHaveLength(1);

    p.ready.stop();
    const shaky = phone();
    shaky.ready.start();
    shaky.hold(5000, t => ({ alpha: 40, beta: 48 + Math.sin(t / 120) * 20, gamma: 3 }));
    expect(shaky.got).toHaveLength(0);
    shaky.hold(1200);
    expect(shaky.got).toHaveLength(1);
  });

  it('says what is wrong with a phone that lies flat or sideways', () => {
    const p = phone();
    p.ready.start();
    p.hold(3000, () => ({ alpha: 0, beta: 2, gamma: 1 }));
    expect(p.got).toHaveLength(0);
    expect(p.text()).toMatch(/Lift it up/);
    p.hold(500, () => ({ alpha: 0, beta: 5, gamma: -80 }));
    expect(p.text()).toMatch(/upright/);
  });

  it('takes a phone in a stand, which sends one reading and then nothing', () => {
    localStorage.setItem('sh-hand', 'right');
    const p = phone();
    p.ready.start();
    p.hold(16);
    vi.advanceTimersByTime(1100);
    expect(p.got[0].how).toBe('still');
  });

  it('never keeps anybody: a best guess in the end, and no step without a sensor', () => {
    const flat = phone();
    flat.ready.start();
    flat.hold(13200, () => ({ alpha: 10, beta: 2, gamma: 1 }));
    expect(flat.got).toEqual([{ how: 'time', left: false, orient: { alpha: 10, beta: 2, gamma: 1 } }]);
    flat.ready.stop();

    const none = phone();
    none.ready.start();
    vi.advanceTimersByTime(1700);
    expect(none.got).toEqual([{ how: 'none', left: false, orient: null }]);
    expect(none.screen()).toBeNull();
    none.ready.stop();

    const blocked = phone();
    blocked.ready.start();
    blocked.ready.motion('denied');
    expect(blocked.got[0].how).toBe('none');
  });

  it('waits for the touch an iPhone needs, and gives the step to a phone that allows motion late', () => {
    const p = phone();
    p.ready.start();
    p.ready.motion('touch');
    vi.advanceTimersByTime(5000);
    expect(p.got).toHaveLength(0);
    expect(p.text()).toMatch(/Touch the screen/);
    vi.advanceTimersByTime(9000);
    expect(p.got.map(r => r.how)).toEqual(['none']);
    p.hold(2800);
    expect(p.got.map(r => r.how)).toEqual(['none', 'still']);
  });

  it('answers a TV that loads later, centres again, and starts over for the next match', () => {
    localStorage.setItem('sh-hand', 'right');
    const p = phone();
    p.ready.start();
    expect(p.ready.signal({ getReady: 'who' })).toBe(true);
    expect(toTv()).toHaveLength(0);                     // not yet
    p.hold(1200);
    p.ready.signal({ getReady: 'who' });
    expect(toTv()).toHaveLength(2);
    expect(p.ready.signal({ sdp: {} })).toBe(false);

    p.ready.again();
    expect(p.ready.isOpen()).toBe(true);
    p.hold(2800, () => ({ alpha: 90, beta: 60, gamma: 0 }));
    expect(p.got[1].orient.alpha).toBe(90);

    p.ready.stop();
    expect(p.screen()).toBeNull();
    p.ready.start();
    p.hold(1200);
    expect(p.got).toHaveLength(3);
  });
});

describe('where straight ahead is', () => {
  it('is the same sitting up, leaning back and lying down', () => {
    const w = {};
    new Function('window', racketJs)(w);
    const R = w.SH_PONG_RACKET;
    for (const beta of [20, 48, 80, 100, 125, 150]) {
      const h = R.headingOf(R.fromAngles(30, beta, 0));
      expect(Math.abs(h - 30 * Math.PI / 180)).toBeLessThan(0.02);
      expect(SH.getReady.judge({ beta, gamma: 0 })).toBe('still');
    }
  });
});

describe('the TV', () => {
  const players = [{ id: 'a', name: 'Nial' }, { id: 'b', name: 'Eva' }, { id: 'bot_1', name: 'Nova-7' }];
  function tv(opts = {}) {
    const box = document.createElement('div'), log = [];
    document.body.appendChild(box);
    const wait = SH.waitForReady({ box, players, onReady: (id, r) => log.push([id, r.left]), onStart: () => log.push('start'), ...opts });
    return { box, log, wait, rows: () => [...box.querySelectorAll('.gr-tv-row')].map(r => r.textContent) };
  }

  it('asks the people, shows who is ready, and starts when all are', () => {
    const t = tv();
    expect(sent.map(m => m.toPlayerId)).toEqual(['a', 'b']);
    expect(t.rows()).toEqual(['NialGetting ready', 'EvaGetting ready', 'Nova-7Ready']);
    t.wait.signal('a', { getReady: { ready: true, left: true } });
    t.wait.signal('stranger', { getReady: { ready: true } });
    vi.advanceTimersByTime(5000);
    expect(t.log).toEqual([['a', true]]);
    t.wait.signal('b', { getReady: { ready: true, left: false } });
    vi.advanceTimersByTime(800);
    expect(t.log).toEqual([['a', true], ['b', false], 'start']);
    expect(t.box.children).toHaveLength(0);
    t.wait.signal('b', { getReady: { ready: true, left: true } });     // reloaded in the middle of the game
    vi.advanceTimersByTime(20000);
    expect(t.log.filter(x => x === 'start')).toHaveLength(1);
    expect(t.log.at(-1)).toEqual(['b', true]);
  });

  it('does not wait longer than 15 seconds for a lost phone, and not at all once closed', () => {
    const t = tv();
    vi.advanceTimersByTime(14900);
    expect(t.wait.waiting()).toBe(true);
    vi.advanceTimersByTime(200);
    expect(t.log).toEqual(['start']);
    const gone = tv();
    gone.wait.close();
    vi.advanceTimersByTime(20000);
    expect(gone.log).toEqual([]);
  });
});
