// The frame around every Statistics page: tabs, filters, the CSV link, loading, errors and the footer.
// A page is { load(api, state), draw(data, state, ctx), csv(state) }: load asks, draw gives HTML text.
import { esc, num, plural, today, addDays, dayName, moment, hourName, words, choiceName, DAYS, ENDS, RESULTS, LEVELS, LANGUAGES, PEOPLE } from './format.js';
import * as to from './address.js';
import all from './page-all.js';
import game, { newestFirst } from './page-game.js';
import questions from './page-questions.js';
import computer from './page-computer.js';
import { list, record } from './page-games.js';

const PAGES = { all, game, questions, computer, games: list, record };
const TABS = [['all', 'All games'], ['questions', 'Quiz questions'], ['computer', 'Against the computer'], ['games', 'Single games']];
const API = '/admin/api/stats/';

// --- Filters ---

const options = (list, now) => list.map(([value, name]) => `<option value="${esc(value)}"${String(value) === String(now ?? '') ? ' selected' : ''}>${esc(name)}</option>`).join('');
// A value from the address that is not in the list (an old version, a game that is gone) is still shown as chosen.
const select = (key, label, choices, now) => `<select id="st-f-${key}" data-q="${key}" aria-label="${label}"${now ? ' class="is-set"' : ''}>${options(now && !choices.some(([v]) => String(v) === String(now)) ? [...choices, [now, now]] : choices, now)}</select>`;

export function drillName(key, value) {
  if (key === 'day') return DAYS[value - 1] ? DAYS[value - 1] + 's' : dayName(value, true);
  if (key === 'hour') return 'Started ' + hourName(value) + ' to ' + hourName((+value + 1) % 24);
  if (key === 'language') return LANGUAGES[value] || value;
  if (key === 'robot') return 'Against ' + value;
  if (key === 'result') return { won: 'People won', lost: 'People lost', 'gave-up': 'People gave up' }[value] || RESULTS[value] || value;
  return words(key.replace('option.', '')) + ': ' + choiceName(value);
}

export function filters(state, ctx, more = false) {
  const { q } = state, own = Boolean(q.from || q.to), r = to.range(q, ctx.today);
  // Games that nobody has played have nothing to show.
  const names = Object.keys(ctx.catalog).filter(id => id === q.game || ctx.catalog[id].versions?.length).map(id => [id, ctx.name(id)]).sort((a, b) => a[1].localeCompare(b[1]));
  const versions = newestFirst(ctx.catalog[q.game]?.versions || []).map(v => [v, 'Version ' + v]);
  const hidden = ['people', 'level', 'pot', 'end', 'gameVersion'].filter(k => q[k]).length;
  const main = `<select id="st-f-period" data-period aria-label="Period">${options([...Object.entries(to.PERIODS).sort((a, b) => (a[0] === 'all') - (b[0] === 'all') || a[0] - b[0]), ['own', 'Own dates']], own ? 'own' : q.period || '30')}</select>`
    + (own ? `<span class="st-dates"><input type="date" id="st-f-from" data-q="from" value="${esc(r.from)}" max="${esc(r.to)}" aria-label="First day"><span>to</span><input type="date" id="st-f-to" data-q="to" value="${esc(r.to)}" min="${esc(r.from)}" max="${esc(ctx.today)}" aria-label="Last day"></span>` : '')
    + select('game', 'Game', [['', 'All games'], ...names], q.game);
  const rest = (q.game ? select('gameVersion', 'Version', [['', 'All versions'], ...versions], q.gameVersion) : '')
    + select('people', 'Number of people', [['', 'Any number of people'], ...Object.entries(PEOPLE)], q.people)
    + select('level', 'Level of the computer', [['', 'Any level'], ...Object.entries(LEVELS)], q.level)
    + select('pot', 'Pot games', [['', 'With and without a pot'], ['0', 'No pot games'], ['1', 'Only pot games']], q.pot)
    + select('end', 'How it ended', [['', 'Any ending'], ['finished', ENDS.finished], ['abandoned', 'Abandoned, any way'], ...Object.entries(ENDS).filter(([k]) => k !== 'finished')], q.end);
  const chips = Object.entries(q).filter(([key]) => to.isDrill(key)).map(([key, value]) => `<a class="st-chip" href="${esc(to.change(state, { [key]: '' }))}" aria-label="Take away: ${esc(drillName(key, value))}">${esc(drillName(key, value))} <span aria-hidden="true">✕</span></a>`);
  const kept = state.page === 'game' ? { game: q.game } : {};
  const any = chips.length || hidden || own || q.period || (q.game && state.page !== 'game');
  return `<div class="st-filters${more ? ' is-more' : ''}">${main}<button type="button" class="st-more" id="st-more" data-more aria-expanded="${more}">${more ? 'Fewer filters' : 'More filters' + (hidden ? ` (${hidden} on)` : '')}</button><span class="st-rest">${rest}</span></div>`
    + (any ? `<div class="st-chips">${chips.join('')}<a class="st-clear" href="${esc(to.href(state.page, kept))}">Clear the filters</a></div>` : '');
}

// Single games are removed after a while and only the totals of each day stay. The service says when a question reached them.
export function reach(data, ctx) {
  const seen = [data.sum, data.list, data.data, data.facts].filter(Boolean), some = seen.find(d => d.partial || d.singleOnly?.length);
  if (!some) return '';
  return `<p class="st-note st-reach">Single games are kept from ${esc(some.firstDay ? dayName(some.firstDay, true) : 'today')}. For the days before that only totals are left, ${data.sum && !data.sum.partial ? 'so hours, languages and what happened in the games are counted from then on.' : 'and they are not counted here.'}</p>`;
}

const size = bytes => bytes > 1e9 ? num(bytes / 1e9, 1) + ' GB' : num(Math.max(0.1, bytes / 1e6), 1) + ' MB';
const kept = days => days % 365 ? plural(days, 'day') : plural(days / 365, 'year');

export function footer(status) {
  if (!status) return '';
  const parts = [status.records ? `${plural(status.records, 'game')} stored${status.firstDay ? ', since ' + dayName(status.firstDay, true) : ''}` : 'No games stored yet',
    status.keepDays && `Single games are kept for ${kept(status.keepDays)}, the totals of each day for ever`,
    status.lastRecordAt && 'Last game came in ' + moment(status.lastRecordAt),
    status.refused && `${plural(status.refused, 'game')} refused, because something in the record was wrong`,
    status.bytes && size(status.bytes), status.version && 'Service ' + status.version];
  return parts.filter(Boolean).map(t => esc(t) + '.').join(' ');
}

// The service makes the files of its long lists; the tables that are worked out here are made into a file here.
// A spreadsheet would run a cell that begins with = + - or @ as a formula: the apostrophe makes it plain text.
export function csv(rows) {
  const cell = v => {
    const text = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : String(v ?? '');
    return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  };
  return '\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

function save(text, name) {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// --- The app ---

export function createApp(admin, { place = () => location, now = () => today() } = {}) {
  const ctx = { catalog: {}, status: null, topics: null, today: now(), game: id => ctx.catalog[id], name: id => ctx.catalog[id]?.label || words(id) };
  const ready = new WeakSet();
  let turn = 0, shown = '', more = false, known = 0, sheet = null;
  const api = (path, query = '') => admin.api(API + path + (query ? '?' + query : ''));
  const part = (box, name) => box.querySelector(`[data-part="${name}"]`);

  // What the games are called. Without it the pages still work, with the games' ids as names.
  async function context() {
    ctx.today = now();
    if (Date.now() - known < 60000) return;
    const [catalog, status] = await Promise.all([api('catalog').catch(() => null), api('status').catch(() => null)]);
    if (catalog?.games) ctx.catalog = catalog.games;
    if (status) ctx.status = status;
    if (catalog && status) known = Date.now();
  }

  // Redraws a part and leaves the keyboard where it was.
  function put(box, name, html) {
    const el = part(box, name), id = el.contains(document.activeElement) ? document.activeElement.id : '';
    el.innerHTML = html;
    if (id) document.getElementById(id)?.focus({ preventScroll: true });
  }

  function top(box, state) {
    const tab = { game: 'all', record: 'games' }[state.page] || state.page;
    put(box, 'tabs', TABS.map(([page, name]) => `<a href="${esc(to.tab(state, page))}" id="st-tab-${page}"${page === tab ? ' class="is-on" aria-current="page"' : ''}>${name}</a>`).join(''));
    put(box, 'filters', state.page === 'record' ? '' : filters(state, ctx, more));
    const page = PAGES[state.page], csv = page.csv?.(state);
    // On a phone the tabs are wider than the screen.
    const tabs = part(box, 'tabs'), on = tabs.querySelector('.is-on');
    if (tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = on.offsetLeft - tabs.offsetLeft - (tabs.clientWidth - on.offsetWidth) / 2;
    put(box, 'csv', csv ? `<a class="st-button" id="st-csv" href="${esc(API + csv + '&format=csv')}" download>Download CSV</a>`
      : page.sheet ? '<button type="button" id="st-csv" data-sheet>Download CSV</button>' : '');
    put(box, 'foot', footer(ctx.status));
  }

  async function show(box) {
    const mine = ++turn, { pathname, search } = place(), state = to.parse(pathname, search);
    const page = PAGES[state.page], key = state.page + ' ' + state.id, fresh = shown !== key || !part(box, 'body');
    if (!part(box, 'body')) {
      box.innerHTML = '<div class="st"><div class="st-head"><h1 tabindex="-1">Statistics</h1><div data-part="csv"></div></div><nav class="st-tabs" data-part="tabs" aria-label="Statistics"></nav><div data-part="filters"></div><p class="st-sr" role="status" data-part="say"></p><div class="st-body" data-part="body"></div><footer class="st-foot" data-part="foot"></footer><div class="st-tip" role="tooltip" hidden></div></div>';
    }
    if (!ready.has(box)) { ready.add(box); listen(box); }
    const body = part(box, 'body');
    top(box, state);
    // The old numbers stay, pale, until the new ones are here: nothing jumps.
    if (fresh) {
      body.innerHTML = '<div class="st-wait" aria-hidden="true"><i></i><i></i><i></i></div>';
      if (shown) scrollTo(0, 0);
    }
    const moved = fresh && Boolean(shown);
    shown = key;
    body.setAttribute('aria-busy', 'true');
    part(box, 'say').textContent = 'Loading';
    let html, said = '';
    try {
      const [data] = await Promise.all([page.load(api, state, ctx), context()]);
      if (mine !== turn) return; // another filter was chosen meanwhile
      sheet = page.sheet && (() => page.sheet(data, state, ctx));
      html = page.draw(data, state, ctx) + reach(data, ctx);
      const total = data.sum?.games ?? data.list?.total;
      said = total == null ? 'Ready' : plural(total, state.page === 'questions' ? 'question' : 'game');
    } catch (error) {
      if (mine !== turn) return;
      sheet = null;
      html = `<div class="st-empty st-error" role="alert"><h2>${error.status === 404 && state.page === 'record' ? 'This game is not stored any more' : 'The statistics could not be shown'}</h2><p>${esc(error.message)}</p><p><button type="button" id="st-again" data-again>Try again</button></p></div>`;
      if (error.status === undefined || error instanceof TypeError) console.warn('[statistics]', error);
    }
    top(box, state);
    put(box, 'body', html);
    body.removeAttribute('aria-busy');
    part(box, 'say').textContent = said;
    // The link that led here is gone: the keyboard goes on from the top of the page.
    if (moved && document.activeElement === document.body) box.querySelector('h1').focus({ preventScroll: true });
  }

  // --- What people do ---

  function changed(box, el) {
    const state = to.parse(place().pathname, place().search);
    if ('period' in el.dataset) {
      if (el.value !== 'own') return admin.go(to.change(state, { period: el.value === '30' ? '' : el.value, from: '', to: '' }));
      const r = to.range(state.q, ctx.today);
      return admin.go(to.change(state, { period: '', from: r.from || ctx.status?.firstDay || addDays(ctx.today, -29), to: r.to }));
    }
    // While a year is typed the field holds years such as 0002.
    if (el.type === 'date' && (!el.value || el.value < '2020')) return;
    return admin.go(to.change(state, { [el.dataset.q]: el.value }));
  }

  function tip(box, target) {
    const el = box.querySelector('.st-tip');
    if (!el) return;
    el.hidden = !target;
    if (!target) return;
    el.textContent = target.dataset.tip;
    const at = target.getBoundingClientRect(), own = el.getBoundingClientRect(), wide = document.documentElement.clientWidth;
    el.style.left = Math.max(8, Math.min(wide - own.width - 8, at.left + at.width / 2 - own.width / 2)) + 'px';
    el.style.top = (at.top - own.height - 8 < 8 ? at.bottom + 8 : at.top - own.height - 8) + 'px';
  }

  function listen(box) {
    box.addEventListener('change', e => { if (e.target.matches('[data-q],[data-period]')) changed(box, e.target); });
    box.addEventListener('submit', e => {
      if (!e.target.matches('[data-search]')) return;
      e.preventDefault();
      admin.go(to.change(to.parse(place().pathname, place().search), { q: e.target.elements.q.value.trim() }));
    });
    box.addEventListener('click', e => {
      const button = e.target.closest('button');
      tip(box, e.target.closest('.st-why'));
      if (button && 'again' in button.dataset) { known = 0; show(box); }
      if (button && 'sheet' in button.dataset && sheet) save(csv(sheet()), 'statistics.csv');
      if (button && 'more' in button.dataset) {
        more = !more;
        put(box, 'filters', filters(to.parse(place().pathname, place().search), ctx, more));
      }
    });
    for (const on of ['pointerover', 'focusin']) box.addEventListener(on, e => tip(box, e.target.closest('[data-tip]')));
    box.addEventListener('pointerleave', () => tip(box, null));
    box.addEventListener('focusout', () => tip(box, null));
    box.addEventListener('keydown', e => {
      if (e.key === 'Escape') return tip(box, null);
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], chart = step && e.target.closest('[data-chart]');
      if (!chart) return;
      e.preventDefault();
      const marks = [...chart.querySelectorAll('a')], next = marks[marks.indexOf(e.target) + step];
      if (!next) return;
      e.target.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    });
  }

  return { show, hide() { turn++; shown = ''; } };
}
