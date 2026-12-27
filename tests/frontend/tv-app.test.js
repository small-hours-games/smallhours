import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../../public/js/tv-app.js', import.meta.url), 'utf8');

/** As much of a page as the menu needs. */
function fakeDocument() {
  const doc = { activeElement: null };
  doc.createElement = () => {
    const el = {
      children: [], dataset: {}, className: '', textContent: '', clicks: [],
      setAttribute() {}, classList: { toggle() {} },
      appendChild(c) { el.children.push(c); c.parent = el; return c; },
      remove() { el.parent.children = el.parent.children.filter(c => c !== el); },
      addEventListener(_t, fn) { el.clicks.push(fn); },
      click() { el.clicks.forEach(fn => fn({})); },
      focus() { doc.activeElement = el; },
    };
    return el;
  };
  doc.body = doc.createElement();
  return doc;
}

const window = {};
let document;
new Function('window', code)(window);
window.SH.say = (el, text, values) => { el.textContent = globalThis.tr(text, values); };
const { createTvApp, tvAwake, tvAppInfo, tvNeedsUpdate } = window.SH;

const MIN = 60_000;

function setup(over = {}, { bridge } = {}) {
  const host = {
    off: false,
    muted: () => host.off,
    toggleMute: vi.fn(() => { host.off = !host.off; }),
    setQuiet: vi.fn(),
    playing: () => false,
    canEndGame: () => false,
    endGame: vi.fn(),
    arrowsBusy: () => false,
    ...over,
  };
  let clock = 0;
  const app = createTvApp(host, { doc: document, bridge, now: () => clock });
  const key = (k, more = {}) => {
    const e = { key: k, repeat: false, defaultPrevented: false, preventDefault() { e.defaultPrevented = true; }, stopPropagation() {}, ...more };
    app.onKey(e);
    return e;
  };
  return { host, app, key, tick: ms => { clock += ms; } };
}

const texts = () => document.body.children[0].children[0].children.map(b => b.textContent);

describe('TV remote menu', () => {
  beforeEach(() => { document = fakeDocument(); vi.useFakeTimers(); });
  afterEach(() => vi.useRealTimers());

  it('opens on OK with the first button focused, and turns the sound off and on', () => {
    const { host, app, key } = setup();
    key('Enter');
    expect(app.isOpen).toBe(true);
    expect(document.activeElement.dataset.do).toBe('sound');
    key('Enter');
    expect(host.toggleMute).toHaveBeenCalledTimes(1);
    expect(texts()[0]).toContain('off');
  });

  it('opens the settings, and gives them the arrows and OK until they close', () => {
    let open = false;
    const settings = { open: vi.fn(() => { open = true; }), close: vi.fn(() => { const was = open; open = false; return was; }), isOpen: () => open, key: vi.fn(e => e.key.startsWith('Arrow')) };
    const { app, key } = setup({ settings });
    key('Enter');
    key('ArrowRight');
    key('Enter');
    expect(settings.open).toHaveBeenCalledTimes(1);
    expect(app.isOpen).toBe(false);
    key('ArrowDown');
    expect(settings.key).toHaveBeenCalledTimes(1);
    const pressed = document.createElement('button');
    pressed.addEventListener('click', vi.fn());
    document.activeElement = pressed;
    key('Enter');
    expect(pressed.clicks[0]).toHaveBeenCalledTimes(1);
    expect(app.isOpen).toBe(false);
    expect(app.back()).toBe(true);   // the app's Back button closes them
    expect(app.back()).toBe(false);
  });

  it('ends a game only after a second OK, and forgets the first when you move away', () => {
    const { host, key } = setup({ canEndGame: () => true });
    key('Enter');
    key('ArrowRight');
    key('Enter');
    expect(host.endGame).not.toHaveBeenCalled();
    key('ArrowLeft');
    key('ArrowRight');
    key('Enter');
    expect(host.endGame).not.toHaveBeenCalled();
    key('Enter');
    expect(host.endGame).toHaveBeenCalledTimes(1);
  });

  it('does not end a game when OK is held down', () => {
    const { host, key } = setup({ canEndGame: () => true });
    key('Enter');
    key('ArrowRight');
    key('Enter');
    key('Enter', { repeat: true });
    expect(host.endGame).not.toHaveBeenCalled();
  });

  it('has no "End the game" in the lobby, closes with Back and by itself', () => {
    const { app, key } = setup();
    key('ArrowRight');
    expect(texts()).toHaveLength(3);
    expect(app.back()).toBe(true);    // what the app calls on Back
    expect(app.back()).toBe(false);   // nothing to close: Back goes on to leave the app
    key('Enter');
    vi.advanceTimersByTime(8000);
    expect(app.isOpen).toBe(false);
  });

  it('the Menu button, which only the app hears, opens and closes the menu', () => {
    const { app } = setup();
    app.menu();
    expect(app.isOpen).toBe(true);
    app.menu();
    expect(app.isOpen).toBe(false);
  });

  it('leaves up and down to the sound delay while the lobby show plays', () => {
    const { app, key } = setup({ arrowsBusy: () => true });
    expect(key('ArrowUp').defaultPrevented).toBe(false);
    expect(app.isOpen).toBe(false);
  });

  it('the play/pause key switches the sound', () => {
    const { host, key } = setup();
    key('MediaPlayPause');
    expect(host.toggleMute).toHaveBeenCalledTimes(1);
  });
});

describe('TV sleep', () => {
  it('stays awake during a game, and lets a left lobby sleep', () => {
    expect(tvAwake({ playing: true, players: 0, idleMs: 999 * MIN })).toBe(true);
    expect(tvAwake({ playing: false, players: 0, idleMs: 9 * MIN })).toBe(true);
    expect(tvAwake({ playing: false, players: 0, idleMs: 11 * MIN })).toBe(false);
    expect(tvAwake({ playing: false, players: 2, idleMs: 11 * MIN })).toBe(true);
    expect(tvAwake({ playing: false, players: 2, idleMs: 31 * MIN })).toBe(false);
  });

  it('tells the app once per change, and wakes on the next sign of life', () => {
    const bridge = { info: () => '{}', keepAwake: vi.fn() };
    const { app, tick } = setup({}, { bridge });
    app.life(0);
    tick(11 * MIN);
    app.checkAwake();
    app.checkAwake();
    app.life(1);
    expect(bridge.keepAwake.mock.calls).toEqual([[true], [false], [true]]);
  });
});

describe('TV app version', () => {
  it('knows the new app, the old app and a plain browser', () => {
    const bridge = { info: () => '{"versionCode":20,"versionName":"2.0","source":"play"}' };
    expect(tvAppInfo(bridge, '').versionCode).toBe(20);
    expect(tvAppInfo(undefined, 'Mozilla/5.0 (Linux; Android 14; TV; wv) Chrome/150').versionCode).toBe(0);
    expect(tvAppInfo(undefined, 'Mozilla/5.0 (X11; Linux x86_64) Chrome/150')).toBe(null);
  });

  it('only asks for an update when a newer download exists, never in the Google Play version', () => {
    const at = (versionCode, source) => ({ versionCode, source });
    expect(tvNeedsUpdate(at(20, 'download'), { versionCode: 21 })).toBe(true);
    expect(tvNeedsUpdate(at(21, 'download'), { versionCode: 21 })).toBe(false);
    expect(tvNeedsUpdate(at(20, 'play'), { versionCode: 21 })).toBe(false);
    expect(tvNeedsUpdate(at(20, 'download'), null)).toBe(false);
    expect(tvNeedsUpdate(null, { versionCode: 21 })).toBe(false);
  });

  it('says so in the join panel, where it covers nothing', async () => {
    document = fakeDocument();
    const foot = { textContent: 'Good games. Better together.' };
    document.getElementById = () => null;
    document.querySelector = q => (q === '.invite-foot' ? foot : null);
    const { app } = setup({}, { bridge: { info: () => '{"versionCode":21,"versionName":"2.0.1","source":"download"}' } });
    await app.checkUpdate(async () => ({ versionCode: 21, versionName: '2.0.1' }));
    expect(foot.textContent).toBe('Good games. Better together.');
    await app.checkUpdate(async () => ({ versionCode: 22, versionName: '2.0.2' }));
    expect(foot.textContent).toContain('2.0.2');
    expect(document.body.children).toHaveLength(0);
  });
});
