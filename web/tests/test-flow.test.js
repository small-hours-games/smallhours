import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync('web/public/site/js/test-flow.js', 'utf8');

function createStorage() {
  const map = new Map();
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, val) => { map.set(key, String(val)); },
    removeItem: key => { map.delete(key); },
    _map: map,
  };
}

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: name => set.add(name),
    remove: name => set.delete(name),
    contains: name => set.has(name),
    toggle: (name, force) => (force === undefined ? (set.has(name) ? (set.delete(name), false) : (set.add(name), true)) : (force ? set.add(name) : set.delete(name), force)),
  };
}

function makeEl(tag = 'div', attrs = {}, initialClasses = []) {
  const listeners = new Map();
  const children = new Map();
  const el = {
    tagName: tag.toUpperCase(),
    hidden: Boolean(attrs.hidden),
    checked: Boolean(attrs.checked),
    textContent: attrs.textContent || '',
    value: '',
    style: {},
    classList: makeClassList(initialClasses),
    attrs: { ...attrs },
    setAttribute: (k, v) => { el.attrs[k] = String(v); },
    getAttribute: k => (k in el.attrs ? el.attrs[k] : null),
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch: type => {
      for (const fn of listeners.get(type) || []) fn({ type, target: el });
    },
    querySelector: sel => children.get(sel) || null,
    _register: (sel, child) => children.set(sel, child),
    select: vi.fn(),
    setSelectionRange: vi.fn(),
    scrollIntoView: vi.fn(),
  };
  return el;
}

function createHarness({ userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', search = '', href = 'https://smallhours.se/site/test', localStorage = createStorage(), sessionStorage = createStorage(), clipboardWrite = null, execCommand = null } = {}) {
  const byId = new Map();
  const bySel = new Map();
  const docListeners = new Map();
  const winListeners = new Map();

  const inAppBanner = makeEl('div', { hidden: true });
  const androidOptInHint = makeEl('p', { hidden: true });
  const installAndroidHint = makeEl('p', { hidden: true });
  const installDefaultHint = makeEl('p', { hidden: false });
  const copyBtn = makeEl('button');
  const copyLabel = makeEl('span', { textContent: 'Copy link' });
  copyBtn._register('[data-copy-label]', copyLabel);
  const copyStatus = makeEl('span');
  const stepProgress = makeEl('span', { textContent: 'Step 1 of 3' });
  const resetBtn = makeEl('button');
  const betaSteps = makeEl('section');

  const ids = {
    inAppBanner,
    androidOptInHint,
    installAndroidHint,
    installDefaultHint,
    copyPageLink: copyBtn,
    copyPageStatus: copyStatus,
    stepProgress,
    resetSteps: resetBtn,
    betaSteps,
  };
  for (const [k, v] of Object.entries(ids)) byId.set(k, v);

  const cards = {};
  const ctas = {};
  const toggles = {};
  const badges = {};
  for (const n of [1, 2, 3]) {
    const card = makeEl('article', { 'data-step': String(n) }, n === 1 ? ['border-2', 'border-[#facc15]'] : []);
    const badge = makeEl('span', { textContent: String(n) });
    const cta = makeEl('a', { 'data-step-cta': String(n) }, n === 1 ? ['btn-sun'] : ['btn-ghost']);
    card._register('.step-badge', badge);
    card._register('[data-step-cta]', cta);
    bySel.set(`[data-step="${n}"]`, card);
    bySel.set(`[data-step-cta="${n}"]`, cta);
    cards[n] = card;
    badges[n] = badge;
    ctas[n] = cta;
    if (n < 3) {
      const toggle = makeEl('input', { type: 'checkbox', 'data-toggle': String(n) });
      card._register(`[data-toggle="${n}"]`, toggle);
      bySel.set(`[data-toggle="${n}"]`, toggle);
      toggles[n] = toggle;
    }
  }

  const document = {
    readyState: 'loading',
    visibilityState: 'visible',
    body: {
      appendChild: () => {},
      removeChild: () => {},
    },
    getElementById: id => byId.get(id) || null,
    querySelector: sel => bySel.get(sel) || null,
    createElement: tag => makeEl(tag),
    execCommand: execCommand || (() => false),
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    dispatch: type => {
      for (const fn of docListeners.get(type) || []) fn({ type });
    },
  };

  const navigator = { userAgent };
  if (clipboardWrite) navigator.clipboard = { writeText: clipboardWrite };

  const window = {
    location: { search, href },
    matchMedia: () => ({ matches: false }),
    setTimeout: fn => { fn(); return 1; },
    clearTimeout: () => {},
    addEventListener: (type, fn) => {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    dispatch: type => {
      for (const fn of winListeners.get(type) || []) fn({ type });
    },
  };

  const ctx = { window, document, navigator, localStorage, sessionStorage, URL, console };
  vm.runInNewContext(source, ctx);

  return {
    api: window.SHTestFlow,
    document,
    window,
    localStorage,
    sessionStorage,
    els: { inAppBanner, androidOptInHint, installAndroidHint, installDefaultHint, copyBtn, copyLabel, copyStatus, stepProgress, resetBtn, cards, ctas, toggles, badges },
  };
}

describe('test-flow helpers', () => {
  it('detects common in-app browsers and the ?inapp=1 override', () => {
    const { api } = createHarness();
    expect(api.isInAppBrowser('Mozilla/5.0 ... [FBAN/FBIOS;FBAV/450.0.0]', '')).toBe(true);
    expect(api.isInAppBrowser('Mozilla/5.0 ... [FB_IAB/FB4A;FBAV/450.0.0]', '')).toBe(true);
    expect(api.isInAppBrowser('Mozilla/5.0 ... Messenger/420', '')).toBe(true);
    expect(api.isInAppBrowser('Mozilla/5.0 ... Instagram 310.0', '')).toBe(true);
    expect(api.isInAppBrowser('Mozilla/5.0 ... BytedanceWebview/d8a2', '')).toBe(true);
    expect(api.isInAppBrowser('Mozilla/5.0 ... LinkedInApp', '')).toBe(true);
    expect(api.isInAppBrowser('Mozilla/5.0 ... Twitter for iPhone', '')).toBe(true);
    expect(api.isInAppBrowser('Mozilla/5.0 Chrome/131.0 Safari/537.36', '?inapp=1')).toBe(true);
    expect(api.isInAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36', '')).toBe(false);
    expect(api.isInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1', '')).toBe(false);
  });

  it('detects Android phones/tablets without matching Android TV or iOS', () => {
    const { api } = createHarness();
    expect(api.isAndroid('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131.0 Mobile Safari/537.36')).toBe(true);
    expect(api.isAndroid('Mozilla/5.0 (Linux; Android 12; BRAVIA 4K) Chrome/120.0 Safari/537.36')).toBe(false);
    expect(api.isAndroid('Mozilla/5.0 (Linux; Android 12; GoogleTV) Chrome/120.0 Safari/537.36')).toBe(false);
    expect(api.isAndroid('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe(false);
    expect(api.isAndroid('Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36')).toBe(false);
  });

  it('does not treat Fire TV devices as Android phones, whatever the model code length', () => {
    const { api } = createHarness();
    for (const model of ['AFTT', 'AFTMM', 'AFTKA']) {
      expect(api.isAndroid(`Mozilla/5.0 (Linux; Android 7.1.2; ${model} Build/NS6265) AppleWebKit/537.36`)).toBe(false);
    }
  });

  it('strips inapp=1 from copied share URLs while preserving other params and hash', () => {
    const { api } = createHarness();
    expect(api.cleanShareUrl('https://smallhours.se/site/test?inapp=1')).toBe('https://smallhours.se/site/test');
    expect(api.cleanShareUrl('https://smallhours.se/site/test?inapp=1&foo=bar#s')).toBe('https://smallhours.se/site/test?foo=bar#s');
    expect(api.cleanShareUrl('https://smallhours.se/site/sv/test')).toBe('https://smallhours.se/site/sv/test');
  });
});

describe('initTestFlow interactive wizard', () => {
  it('shows the in-app banner and Android hints only when applicable', () => {
    const fbAndroid = createHarness({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S911B) [FB_IAB/FB4A;FBAV/450.0]',
    });
    fbAndroid.api.initTestFlow();
    expect(fbAndroid.els.inAppBanner.hidden).toBe(false);
    expect(fbAndroid.els.androidOptInHint.hidden).toBe(false);
    expect(fbAndroid.els.installAndroidHint.hidden).toBe(false);
    expect(fbAndroid.els.installDefaultHint.hidden).toBe(true);

    const iosSafari = createHarness({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1',
    });
    iosSafari.api.initTestFlow();
    expect(iosSafari.els.inAppBanner.hidden).toBe(true);
    expect(iosSafari.els.androidOptInHint.hidden).toBe(true);
    expect(iosSafari.els.installAndroidHint.hidden).toBe(true);
    expect(iosSafari.els.installDefaultHint.hidden).toBe(false);
  });

  it('auto-advances from step 1 → 2 → 3 on link click and tab return, supports manual toggle, persistence, and reset', () => {
    const sharedStorage = createStorage();
    const h = createHarness({ localStorage: sharedStorage });
    const flow = h.api.initTestFlow();

    expect(flow.getActiveStep()).toBe(1);
    expect(h.els.ctas[1].classList.contains('btn-sun')).toBe(true);
    expect(h.els.ctas[2].classList.contains('btn-ghost')).toBe(true);
    expect(h.els.stepProgress.textContent).toBe('Step 1 of 3');

    // Click Step 1 -> switch away -> come back
    h.els.ctas[1].dispatch('click');
    h.document.visibilityState = 'hidden';
    h.document.dispatch('visibilitychange');
    expect(flow.getActiveStep()).toBe(1);
    h.document.visibilityState = 'visible';
    h.document.dispatch('visibilitychange');

    expect(flow.getSteps()).toEqual({ step1: true, step2: false });
    expect(flow.getActiveStep()).toBe(2);
    expect(h.els.badges[1].textContent).toBe('✓');
    expect(h.els.toggles[1].checked).toBe(true);
    expect(h.els.ctas[1].classList.contains('btn-ghost')).toBe(true);
    expect(h.els.ctas[2].classList.contains('btn-sun')).toBe(true);
    expect(h.els.stepProgress.textContent).toBe('Step 2 of 3');
    expect(h.els.cards[2].scrollIntoView).toHaveBeenCalled();

    // Click Step 2 -> return via window focus
    h.els.ctas[2].dispatch('click');
    h.window.dispatch('focus');
    expect(flow.getSteps()).toEqual({ step1: true, step2: true });
    expect(flow.getActiveStep()).toBe(3);
    expect(h.els.ctas[3].classList.contains('btn-sun')).toBe(true);
    expect(h.els.stepProgress.textContent).toBe('Step 3 of 3');

    // Persists across reload
    const h2 = createHarness({ localStorage: sharedStorage });
    const flow2 = h2.api.initTestFlow();
    expect(flow2.getActiveStep()).toBe(3);
    expect(h2.els.toggles[1].checked).toBe(true);
    expect(h2.els.toggles[2].checked).toBe(true);

    // Manual toggle undo
    h2.els.toggles[1].checked = false;
    h2.els.toggles[1].dispatch('change');
    expect(flow2.getActiveStep()).toBe(1);
    expect(h2.els.badges[1].textContent).toBe('1');

    // Reset button clears everything
    h2.els.resetBtn.dispatch('click');
    expect(flow2.getSteps()).toEqual({ step1: false, step2: false });
    expect(flow2.getActiveStep()).toBe(1);
    expect(h2.els.ctas[1].classList.contains('btn-sun')).toBe(true);
  });

  it('copies the clean link via clipboard API and falls back to execCommand', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const h1 = createHarness({ href: 'https://smallhours.se/site/test?inapp=1', search: '?inapp=1', clipboardWrite: writeText });
    expect(await h1.api.copyText(h1.api.cleanShareUrl())).toBe(true);
    expect(writeText).toHaveBeenCalledWith('https://smallhours.se/site/test');

    const execCommand = vi.fn().mockReturnValue(true);
    const h2 = createHarness({ href: 'https://smallhours.se/site/test?inapp=1', search: '?inapp=1', execCommand });
    expect(await h2.api.copyText(h2.api.cleanShareUrl())).toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
  });
});
