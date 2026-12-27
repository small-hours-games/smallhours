// The language of the TV and the phones, and the board style. Both belong to the room and come
// with every LOBBY_UPDATE (src/session/room-settings.js); settings.js is the cogwheel that changes them.
//
// The English text is the key: tr('Pick the next game'), tr('{n} of {total} voted', { n, total }).
// A text without a translation shows in English. Translations: lang-sv.js for the shared pages, and
// client/lib/texts-sv.js in a game (SH.addTexts('sv', { ... })). tests/frontend/i18n.test.js fails
// when a tr() text or a fixed text in the pages has no Swedish.
//
// Texts written in the HTML are translated without any markup: this script notes them as it loads,
// before anything a person typed can be on the page. SH.say(el, text, values) is for a text that a
// script sets once and that must follow a later change of language.
// A word that needs two translations gets a note after ##, which nobody sees: tr('Draw##card'), tr('Draw##tie').
// trKey('text') only marks a text in a table that goes through tr() later, so the test can find it.
// tr() does not escape. Escape names yourself when the result goes into innerHTML.

(function (root) {
  const SH = root.SH = root.SH || {};
  const doc = root.document;
  const texts = { sv: Object.create(null) };   // no prototype: a text may be called "constructor"
  const ATTRIBUTES = ['placeholder', 'title', 'aria-label', 'alt'];
  let language = 'en';
  let simpleTiles = false;
  const fixed = [];          // texts from the HTML: { read, write, key, shown, pad }
  const said = new Map();    // element -> { text, values }

  function tr(text, values) {
    const found = language !== 'en' && texts[language] && texts[language][text];
    const out = found || String(text == null ? '' : text).replace(/##.*$/, '');
    return values ? out.replace(/\{(\w+)\}/g, (all, name) => (name in values ? String(values[name]) : all)) : out;
  }

  /** A message from the server: an exact text, or one with names and numbers filled in. */
  function trMessage(message) {
    const text = String(message || '');
    if (language === 'en' || texts[language][text]) return tr(text);
    for (const key of Object.keys(texts[language])) {
      if (!key.includes('{')) continue;
      const names = [];
      const pattern = key.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, (_, name) => { names.push(name); return '(.+?)'; });
      // Starts or ends with a gap and has little text of its own: it would match anything.
      if (key.replace(/\{\w+\}/g, '').trim().length < 12) continue;
      const m = new RegExp('^' + pattern + '$').exec(text);
      if (m) return tr(key, Object.fromEntries(names.map((name, i) => [name, m[i + 1]])));
    }
    return text;
  }

  function note(read, write) {
    const raw = read();
    const key = (raw || '').replace(/\s+/g, ' ').trim();
    if (!/\p{L}/u.test(key)) return;
    fixed.push({ read, write, key, shown: raw, pad: [/^\s*/.exec(raw)[0], /\s*$/.exec(raw)[0]] });
  }
  function noteFixedTexts(body) {
    const walk = doc.createTreeWalker(body, 4 /* text */);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      if (/^(SCRIPT|STYLE)$/.test(node.parentNode.nodeName)) continue;
      const text = node;
      note(() => text.data, value => { text.data = value; });
    }
    for (const name of ATTRIBUTES) {
      for (const el of body.querySelectorAll('[' + name + ']')) note(() => el.getAttribute(name), value => el.setAttribute(name, value));
    }
  }

  function repaint() {
    for (const f of fixed) {
      if (f.read() !== f.shown) continue;   // a script has written something else there
      f.shown = f.pad[0] + tr(f.key) + f.pad[1];
      f.write(f.shown);
    }
    for (const [el, { text, values }] of said) el.textContent = tr(text, values);
    if (doc) {
      doc.documentElement.lang = language;
      doc.body?.style.setProperty('--say-hello', JSON.stringify(tr('Say hello from your phone.')));
      doc.body?.classList.toggle('simple-tiles', simpleTiles);
    }
  }

  /** Set a text now and again when the language changes. */
  function say(el, text, values) {
    if (!el) return;
    said.set(el, { text, values });
    el.textContent = tr(text, values);
  }

  function remembered(name) { try { return root.localStorage.getItem(name); } catch { return null; } }
  function remember(name, value) { try { root.localStorage.setItem(name, value); } catch { /* only for this visit */ } }

  /** What the room says. Returns true when something changed on this screen. */
  function applySettings(settings) {
    const nextLanguage = settings.language === 'sv' ? 'sv' : 'en';
    const nextSimple = !!settings.simpleTiles;
    if (nextLanguage === language && nextSimple === simpleTiles) return false;
    language = nextLanguage;
    simpleTiles = nextSimple;
    remember('sh_language', language);
    remember('sh_simple_tiles', simpleTiles ? '1' : '0');
    repaint();
    return true;
  }

  Object.assign(SH, {
    tr, trMessage, say, applySettings,
    addTexts: (lang, more) => { Object.assign(texts[lang] = texts[lang] || Object.create(null), more); },
    texts: lang => texts[lang] || {},
    settings: () => ({ language, simpleTiles }),
    /** What this screen used last, for a new room or before the room has answered. */
    lastSettings: () => ({ language: remembered('sh_language') === 'sv' ? 'sv' : 'en', simpleTiles: remembered('sh_simple_tiles') === '1' }),
  });
  root.tr = tr;
  root.trKey = text => text;

  if (doc && doc.body) {
    noteFixedTexts(doc.body);
    const last = SH.lastSettings();
    language = last.language;
    simpleTiles = last.simpleTiles;
    // The dictionaries load after this script.
    doc.addEventListener('DOMContentLoaded', repaint, { once: true });
  }
})(typeof window === 'undefined' ? globalThis : window);
