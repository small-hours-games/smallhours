// A small TV page for the quiz tests: enough of a document for SH.quizStage, and the quiz's own tv.js on top of it.
import { readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';

const read = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');

export class El {
  constructor(tag, page) {
    this.tag = tag; this.page = page; this.children = []; this.parentNode = null; this.className = ''; this.hidden = false; this.attrs = {}; this.words = ''; this.html = '';
    this.style = { setProperty: (k, v) => { this.style[k] = v; } };
    const has = () => this.className.split(' ').filter(Boolean);
    this.classList = {
      contains: c => has().includes(c),
      add: c => { if (!has().includes(c)) this.className = [...has(), c].join(' '); page.classes.push(c); },
      remove: c => { this.className = has().filter(x => x !== c).join(' '); },
      toggle: (c, on) => this.classList[(on === undefined ? !has().includes(c) : on) ? 'add' : 'remove'](c),
    };
    page.made++;
  }
  get firstChild() { return this.children[0] || null; }
  appendChild(c) { c.remove(); c.parentNode = this; this.children.push(c); return c; }
  removeChild(c) { this.children = this.children.filter(x => x !== c); c.parentNode = null; return c; }
  remove() { this.parentNode?.removeChild(this); }
  setAttribute(k, v) { this.attrs[k] = v; }
  get textContent() { return this.words + this.children.map(c => c.textContent).join(' '); }
  set textContent(v) { this.children.forEach(c => { c.parentNode = null; }); this.children = []; this.words = String(v); }
  get innerHTML() { return this.html; }
  set innerHTML(v) { this.textContent = ''; this.html = String(v); }
  get offsetWidth() { return 0; }
  all(cls) { return [...(this.className.split(' ').includes(cls) ? [this] : []), ...this.children.flatMap(c => c.all(cls))]; }
  one(cls) { return this.all(cls)[0]; }
  /** What is written on the parts that are not hidden. */
  shown() { return this.hidden ? '' : [this.words, ...this.children.map(c => c.shown())].filter(Boolean).join(' '); }
}

export function tvPage({ gameType = 'quiz', names = {}, ending = false, record = false } = {}) {
  const page = { made: 0, classes: [], sounds: [], narrated: [], songs: [], ended: [], records: [] };
  const root = new El('div', page), body = new El('body', page);
  const find = (el, id) => (el.id === id ? el : el.children.map(c => find(c, id)).find(Boolean));
  const document = { createElement: tag => new El(tag, page), getElementById: id => (id === 'gameContent' ? root : find(body, id) || null), addEventListener() {}, body };
  const context = {
    document, setTimeout, clearTimeout, setInterval, clearInterval, Date, isMuted: false,
    state: { gameType, playerNames: names, playerAvatars: {} },
    shCategoryLabel: name => name.replace(/^Entertainment: /, ''),
    shGame: id => ({ quiz: { title: 'Quiz Time', theme: { color: '#38bdf8' } }, 'music-quiz': { label: 'Music Quiz', theme: { color: '#a78bfa' } } })[id],
    createQuizNarrator: () => ({ sync: m => page.narrated.push(m.phase), stop: () => page.narrated.push('stop'), prepareIntro() {}, retry() {}, setMuted() {} }),
    createMusicFade: () => ({ start() {}, stop() {}, sync() {} }),
    Audio: class { constructor(src) { this.src = src; this.playing = false; page.songs.push(this); } play() { this.playing = true; return Promise.resolve(); } pause() { this.playing = false; } },
    SH: {
      registerGame: (id, game) => { page.game = game; }, duckMusic() {}, lastSettings: () => ({}), settings: () => ({ language: 'en' }),
      avatarSvg: a => '<svg data-a="' + a + '"></svg>', quizSound: name => page.sounds.push(name),
    },
  };
  if (ending) {
    context.SH.quizEnding = (el, d) => { page.ended.push(d); return { destroy: () => page.ended.push('gone') }; };
    context.SH.quizEnding.data = (msg, who) => ({ scores: msg.scores, out: msg.out, names: who, results: msg.results, awards: msg.awards });
  }
  if (record) context.SH.quizRecord = () => { const r = { el: new El('div', page), synced: [], sync: m => r.synced.push(m.phase), destroy: () => r.synced.push('gone') }; page.records.push(r); return r; };
  runInNewContext(read('public/js/quiz-stage.js'), context);
  runInNewContext(read('games/quiz-trivia/client/tv.js'), context);
  return Object.assign(page, { root, body, context, SH: context.SH, render: msg => page.game.render(msg), has: cls => root.all(cls) });
}
