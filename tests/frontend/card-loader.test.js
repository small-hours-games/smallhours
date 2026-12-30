import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

/** Just enough of a page: elements with classes, children and a style. */
function page() {
  const doc = {};
  function make(tag) {
    const el = {
      tag, className: '', textContent: '', style: {}, children: [], parentNode: null, ownerDocument: doc, attrs: {},
      appendChild(c) { c.parentNode = el; el.children.push(c); return c; },
      insertBefore(c, next) { c.remove(); c.parentNode = el; el.children.splice(el.children.indexOf(next), 0, c); return c; },
      remove() { if (el.parentNode) el.parentNode.children = el.parentNode.children.filter(c => c !== el); el.parentNode = null; },
      setAttribute(k, v) { el.attrs[k] = v; },
      classList: { add: c => { el.className += ' ' + c; } },
    };
    return el;
  }
  doc.createElement = make;
  doc.body = make('body');
  const window = { document: doc };
  new Function('window', read('public/js/card-loader.js'))(window);
  return { window, SH: window.SH, body: doc.body };
}
const find = (el, name) => (el.className.split(' ').includes(name) ? el : el.children.map(c => find(c, name)).find(Boolean));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the card fan while something loads', () => {
  it('has the four cards of the logo, all at the same point of the movement', () => {
    vi.setSystemTime(10 * 2200 + 700);
    const { SH, body } = page();
    SH.cardLoader(body, {});
    const cards = find(body, 'cl-fan').children;
    expect(cards.length).toBe(4);
    expect(cards.map(c => c.style.animationDelay)).toEqual(Array(4).fill('-700ms'));
    expect(cards[3].innerHTML).toContain('circle');
  });

  it('writes the steps, and its bar only goes forward', () => {
    const { SH, body } = page(), load = SH.cardLoader(body, { title: 'Midnight City', bar: true }), bar = find(body, 'cl-bar');
    expect(find(body, 'cl-title').textContent).toBe('Midnight City');
    load.step('Painting the road', 0.4); load.step('Parking the cars', 0.2);
    expect(bar.style.transform).toBe('scaleX(0.400)');
    expect(find(body, 'cl-text').textContent).toBe('Parking the cars');
    load.step(null, 3);
    expect(bar.style.transform).toBe('scaleX(1.000)');
    load.done();
    vi.advanceTimersByTime(400);
    expect(body.children).toEqual([]);
  });

  it('keeps the words of a failure on the screen, whatever step comes after it', () => {
    const { SH, body } = page(), load = SH.cardLoader(body, { text: 'Rolling the court', bar: true });
    load.fail('The court could not be loaded.');
    load.step('Nearly there', 0.9);
    expect(find(body, 'cl-text').textContent).toBe('The court could not be loaded.');
    expect(find(body, 'cl-bar')).toBeUndefined();
    expect(find(body, 'is-failed')).toBeTruthy();
  });

  it('translates its texts', () => {
    const { window, SH, body } = page();
    window.tr = t => 'sv:' + t;
    SH.cardLoader(body, { title: 'Coast', text: 'Drawing the map' });
    expect([find(body, 'cl-title').textContent, find(body, 'cl-text').textContent]).toEqual(['sv:Coast', 'sv:Drawing the map']);
  });
});

describe('the cover over the whole page', () => {
  it('does not flash for a game that starts at once', () => {
    const { SH, body } = page();
    SH.loadingCover.show({ after: 400 });
    vi.advanceTimersByTime(300);
    SH.loadingCover.hide();
    vi.advanceTimersByTime(1000);
    expect(body.children).toEqual([]);
  });

  it('comes once for a slow one, also when it is asked for again meanwhile', () => {
    const { SH, body } = page();
    SH.loadingCover.show({ title: 'Trivia', after: 400 });
    vi.advanceTimersByTime(300);
    SH.loadingCover.show({ title: 'Trivia', after: 400 });
    vi.advanceTimersByTime(110);
    SH.loadingCover.show({ title: 'Trivia', after: 400 });
    expect(body.children.length).toBe(1);
    SH.loadingCover.hide();
    vi.advanceTimersByTime(400);
    expect(body.children).toEqual([]);
    SH.loadingCover.show({ title: 'Trivia', after: 400 });
    vi.advanceTimersByTime(410);
    expect(body.children.length).toBe(1);
  });

  it('can never stay for ever', () => {
    const { SH, body } = page();
    SH.loadingCover.show({ limit: 15000 });
    vi.advanceTimersByTime(15400);
    expect(body.children).toEqual([]);
  });
});

describe('where it is used', () => {
  it.each(['arcade-tennis', 'arcade-ping-pong', 'arcade-runner', 'arcade-racing'])('%s shows it while the world is built, and when that fails', game => {
    const js = read(`games/${game}/client/tv.js`);
    expect(js).toContain('SH.cardLoader(');
    expect(js).toContain('loading.done()');
    expect(js).toContain('loading.fail(trKey(');
  });

  it('is on the TV page before anything else can be seen, and goes when a start fails', () => {
    const html = read('public/host.html');
    const body = html.slice(html.indexOf('<body'));
    expect(body).toContain('SH.loadingCover.show');
    expect(body.indexOf('SH.loadingCover.show')).toBeLessThan(body.indexOf('<header'));
    expect(html).toContain('if (msg.startFailed) uncover();');
    expect(read('public/tv.html')).toContain('card-loader.js');
  });

  it('moves in step with the screen of the Android app', () => {
    const css = read('public/css/card-loader.css'), java = read('android-tv/src/se/aldervall/smallhours/tv/CardFan.java');
    expect(css).toContain('animation: cl-fan 2.2s');
    expect(java).toContain('PERIOD_MS = 2200');
    const list = name => new RegExp(name + ' = \\{([^}]*)\\}').exec(java)[1].split(',').map(parseFloat);
    const degrees = name => [...css.matchAll(new RegExp('--' + name + ': (-?[\\d.]+)deg', 'g'))].map(m => Number(m[1]));
    expect(list('SHUT')).toEqual(degrees('shut'));
    expect(list('OPEN')).toEqual(degrees('open'));
    expect(read('android-tv/src/se/aldervall/smallhours/tv/MainActivity.java')).toContain('public void ready()');
  });
});
