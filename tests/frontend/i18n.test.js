import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { runInNewContext } from './page-context.js';
import { listGames } from '../../src/games/registry.js';
import { introText, formatRevealText } from '../../src/fetcher/cached-narration.js';

const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
// The games whose own screens are in Swedish. The others are in English so far.
const TRANSLATED = ['quiz-trivia', 'quiz-music', 'quiz-bluff', 'party-secret-agent', 'party-doodle-dash',
  'card-palace', 'card-gin-rummy', 'card-sjuan', 'card-blackjack', 'card-texas-holdem', 'card-hearts',
  'arcade-freeze', 'arcade-tilt-ball', 'arcade-tennis', 'arcade-ping-pong', 'arcade-runner', 'arcade-racing'];
const textFiles = TRANSLATED.map(g => `games/${g}/client/lib/texts-sv.js`).filter(f => existsSync(new URL(f, root)));

function load(files = ['public/js/lang-sv.js', ...textFiles]) {
  const window = { localStorage: { store: {}, getItem(k) { return this.store[k] ?? null; }, setItem(k, v) { this.store[k] = v; } } };
  for (const f of ['public/js/i18n.js', ...files]) new Function('window', 'SH', read(f))(window, window.SH);
  return window;
}

/** The texts written in the HTML itself: between the tags, and in the attributes people see or hear. */
function fixedTexts(html) {
  const body = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*<body[^>]*>/, '');
  const decode = s => s.replace(/&#x?(\w+);/g, (m, n) => String.fromCodePoint(m[2] === 'x' ? parseInt(n, 16) : Number(n)))
    .replace(/&mdash;/g, '—').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const attributes = [...body.matchAll(/\b(?:placeholder|title|aria-label|alt)="([^"]+)"/g)].map(m => m[1]);
  return [...body.split(/<[^>]*>/), ...attributes].map(decode).filter(t => /\p{L}/u.test(t));
}
const unquote = s => new Function(`return ${s}`)();
/** Every text handed to tr() or SH.say() as a literal. */
function calledTexts(js) {
  const string = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/.source;
  const out = [];
  for (const m of js.matchAll(/\b(?:tr|trKey|SH\.trMessage|SH\.say|setConnectionStatus)\(/g)) {
    // Up to the closing bracket or the values: the text may be a choice between several.
    let depth = 1, i = m.index + m[0].length;
    const start = i;
    for (; i < js.length && depth; i++) {
      const q = js[i];
      if (q === "'" || q === '"') { i++; while (js[i] !== q) i += js[i] === '\\' ? 2 : 1; continue; }
      if (q === '(') depth++;
      else if (q === ')') depth--;
      else if (q === '{' && depth === 1) break;
    }
    const args = js.slice(start, i).replace(/(?:===|!==)\s*'[^']*'/g, '').replace(/\[[^\]]*\]/g, '').replace(/(?:getElementById|make)\([^)]*\)/g, '');
    for (const s of args.matchAll(new RegExp(string, 'g'))) out.push(unquote(s[0]));
  }
  return out.filter(t => /\p{L}/u.test(t));
}

// Names, codes and marks that are the same in Swedish.
const SAME = new Set(['Smallhours', 'Small', 'hours', '----', 'connected', 'disconnected', 'reconnecting', 'e', 'Quiz', 'A', 'B', 'C', 'D', '50/50', 'Swish', '#38bdf8', ' {n}',
  // names of games, and the two short pills of Tilt-Ball
  'Palace', 'Gin Rummy', 'Sjuan', 'Hearts', 'Freeze!', 'Tilt-Ball Arena', 'R1/3', 'WS']);

/** Does trMessage know this message with its numbers filled in? */
function trMessageFinds(SH, text) {
  SH.applySettings({ language: 'sv' });
  const found = SH.trMessage(text) !== text;
  SH.applySettings({ language: 'en' });
  return found;
}

describe('Swedish on the TV and the phones', () => {
  const { SH } = load();
  const sv = SH.texts('sv');
  const missing = (list, known = sv) => [...new Set(list)].filter(t => !(t in known) && !SAME.has(t));

  it.each(['public/host.html', 'public/player.html'])('has every text of %s', page => {
    const html = read(page);
    expect(missing(fixedTexts(html))).toEqual(page.includes('host') ? ['Game'] : []);
    expect(missing(calledTexts(html))).toEqual([]);
  });

  it('has every text of the shared scripts, the sections and the topics', () => {
    const files = ['games.js', 'settings.js', 'tv-app.js'];
    expect(missing(files.flatMap(f => calledTexts(read('public/js/' + f))))).toEqual([]);
    const ctx = {};
    runInNewContext(read('public/js/games.js'), ctx);
    expect(missing(ctx.SH_SECTIONS.flatMap(s => [s.title, s.hint]).filter(Boolean))).toEqual([]);
    expect(missing(['Settings', 'Language', 'Game board', 'Pictures', 'One colour'])).toEqual([]);
    expect(missing(JSON.parse(read('src/fetcher/music-playlists.json')).map(p => p.name))).toEqual([]);
  });

  it.each(['public/host.html', 'public/player.html'])('%s loads i18n.js before every script that has texts', page => {
    const order = [...read(page).matchAll(/<script src="\/js\/([\w-]+\.js)"/g)].map(m => m[1]);
    const early = order.slice(0, order.indexOf('i18n.js')).filter(f => /\b(tr|trKey)\(/.test(read('public/js/' + f)));
    expect(early).toEqual([]);
  });

  it.each(['card-table', 'card-table-end', 'table-cards', 'table-cards-phone', 'table-cards-tv', 'get-ready',
    'quiz-stage', 'quiz-ending'])('has every text of %s.js', name => {
    expect(missing(calledTexts(read(`public/js/${name}.js`)), load(['public/js/lang-sv.js']).SH.texts('sv'))).toEqual([]);
  });

  // Only with its own file: the file of a hidden game is not sent to the pages.
  it.each(TRANSLATED)('has every text of %s', game => {
    const own = `games/${game}/client/lib/texts-sv.js`;
    const sv = load(['public/js/lang-sv.js', ...textFiles.filter(f => f === own)]).SH.texts('sv');
    const dir = `games/${game}/client/`;
    const files = [dir, dir + 'lib/', dir + 'tv-lib/'].filter(d => existsSync(new URL(d, root)))
      .flatMap(d => readdirSync(new URL(d, root)).filter(f => f.endsWith('.js') && f !== 'texts-sv.js').map(f => d + f));
    expect(missing(files.flatMap(f => calledTexts(read(f))), sv)).toEqual([]);
    if (existsSync(new URL(dir + 'phone.html', root))) expect(missing(fixedTexts(read(dir + 'phone.html')), sv)).toEqual([]);
  });

  it.each(TRANSLATED.filter(g => /^(card|arcade)-/.test(g)))('has every answer the rules of %s give to a refused move', game => {
    const rules = read(`games/${game}/rules.js`);
    const said = [...rules.matchAll(/(?:new Error|\b(?:error|refuse)\(state, playerId,|message:)\s*\(?('(?:[^'\\\n]|\\.)*'|`[^`]*`)/g)]
      .map(m => m[1].slice(1, -1).replace(/\$\{[^}]*\}/g, '7'));
    expect(said.filter(t => !(t in sv) && !trMessageFinds(SH, t))).toEqual([]);
  });

  it('has Swedish for the words the stylesheets write', () => {
    const files = [...readdirSync(new URL('public/css/', root)).filter(f => f.endsWith('.css')).map(f => 'public/css/' + f),
      ...TRANSLATED.map(g => `games/${g}/client/style.css`).filter(f => existsSync(new URL(f, root)))];
    const only = [];
    for (const f of files) {
      const rules = [...read(f).matchAll(/([^{}]+)\{[^{}]*?content:\s*(['"])([^'"]*\p{L}{2}[^'"]*)\2/gu)].map(m => m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim());
      for (const r of rules) if (!r.startsWith(':lang(sv)') && !rules.includes(':lang(sv) ' + r)) only.push(`${f}: ${r}`);
    }
    expect(only).toEqual([]);
  });

  it('has one translation for each English text, because all games share the dictionary', () => {
    const seen = {}, clashes = [];
    for (const f of ['public/js/lang-sv.js', ...textFiles]) {
      new Function('SH', read(f))({ addTexts: (_l, more) => {
        for (const [en, text] of Object.entries(more)) {
          if (seen[en] && seen[en].text !== text) clashes.push(`${en}: "${seen[en].text}" (${seen[en].f}), "${text}" (${f})`);
          seen[en] = { text, f };
        }
      } });
    }
    expect(clashes).toEqual([]);
  });

  it('keeps every gap of the English text, and leaves no text empty', () => {
    const gaps = t => [...new Set((t.match(/\{\w+\}/g) || []).map(g => g.toLowerCase()))].sort();
    for (const [en, text] of Object.entries(sv)) {
      expect(text.trim(), en).not.toBe('');
      expect(gaps(text), en).toEqual(gaps(en));
    }
  });

  it('gives every game with a tagline a Swedish one', () => {
    expect(listGames().filter(g => g.tagline && !g.taglineSv).map(g => g.id)).toEqual([]);
  });
});

describe('tr', () => {
  it('fills in the gaps, and shows English when there is no translation', () => {
    const { SH, tr } = load();
    expect(tr('{n} of {total} voted', { n: 2, total: 5 })).toBe('2 of 5 voted');
    expect(SH.applySettings({ language: 'sv', simpleTiles: true })).toBe(true);
    expect(SH.applySettings({ language: 'sv', simpleTiles: true })).toBe(false);
    expect(tr('{n} of {total} voted', { n: 2, total: 5 })).toBe('2 av 5 har röstat');
    expect(tr('Something new {n}', { n: 1 })).toBe('Something new 1');
    expect(tr('constructor')).toBe('constructor');
    SH.applySettings({ language: 'xx' });
    expect(tr('Players')).toBe('Players');
  });

  it('knows messages from the server that carry names and numbers', () => {
    const { SH } = load();
    SH.applySettings({ language: 'sv' });
    expect(SH.trMessage('Room is full')).toBe('Rummet är fullt');
    expect(SH.trMessage('Hearts requires at least 4 players')).toBe('Hearts kräver minst 4 spelare');
    expect(SH.trMessage('Something else entirely')).toBe('Something else entirely');
  });

  it('remembers the choice for the next room', () => {
    const window = load();
    window.SH.applySettings({ language: 'sv', simpleTiles: true });
    expect(window.SH.lastSettings()).toEqual({ language: 'sv', simpleTiles: true });
  });
});

describe('The quiz host', () => {
  it('asks on the TV for exactly the lines the server prepared, in both languages', () => {
    const ctx = { Date, setTimeout, clearTimeout };
    runInNewContext(read('games/quiz-trivia/client/lib/quiz-narrator.js') + '\nthis.lines = quizHostLines;', ctx);
    for (const language of ['en', 'sv', undefined]) {
      const tv = ctx.lines(language);
      expect(tv.quiz).toBe(introText('quiz', language));
      expect(tv.music).toBe(introText('music', language));
      expect(tv.reveal('Åre')).toBe(formatRevealText('Åre', language));
    }
    expect(introText('quiz', 'sv')).not.toBe(introText('quiz', 'en'));
  });
});

describe('The simple board', () => {
  const draw = simpleTiles => {
    const ctx = {
      SH: { settings: () => ({ language: 'sv', simpleTiles }) }, escapeHtml: s => String(s),
      SH_GAMES: [{ type: 'a', label: 'A', icon: '🎯', tile: '/a.svg', category: 'quiz', min: 2, max: 4, hasUi: true, tagline: 'race', taglineSv: 'tävla', theme: { color: '#38bdf8' } }],
    };
    runInNewContext(read('public/js/games.js'), ctx);
    return { games: ctx.shCabinets({}).html, topics: ctx.shTopics({ topics: [{ id: 1, name: 'History' }] }).html };
  };
  it('draws each tile in its colour, without picture or icon', () => {
    const { games, topics } = draw(true);
    for (const html of [games, topics]) {
      expect(html).toContain('is-plain');
      expect(html).not.toContain('tile-art');
    }
    expect(games).not.toContain('<img');
    expect(games).toContain('--game-color:#38bdf8');
    expect(games).toContain('tävla');
  });
  it('keeps the pictures otherwise', () => {
    expect(draw(false).games).toContain('<img src="/a.svg"');
    expect(draw(false).topics).toContain('🏛️');
  });
});
