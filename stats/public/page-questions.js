// Quiz questions: which are hard, slow or missed by everybody, and what people chose instead.
import { esc, num, plural, duration, moment, words, FEW } from './format.js';
import * as to from './address.js';
import { share, shares, why } from './charts.js';
import { table, pager, offset, PAGE } from './table.js';
import { empty } from './page-all.js';
import { TYPICAL } from './page-game.js';

const QUICK = [
  ['Hardest', { sort: 'wrongShare', dir: 'desc', nobody: '' }],
  ['Slowest', { sort: 'medianMs', dir: 'desc', nobody: '' }],
  ['Asked most', { sort: 'shown', dir: 'desc', nobody: '' }],
  // One person who was wrong proves nothing: the most answered come first.
  ['Nobody got it', { sort: 'answers', dir: 'desc', nobody: '1' }],
];
const MIN = [1, 5, 10, 25, 50, 100];
const SORTS = ['wrongShare', 'medianMs', 'answers', 'shown', 'lastShown'];

// Shares and typical times need a number of answers behind them; plain counts do not.
export function asked(q) {
  const sort = SORTS.includes(q.sort) ? q.sort : 'wrongShare', dir = q.dir === 'asc' ? 'asc' : 'desc';
  const min = q.min || (!q.nobody && ['wrongShare', 'medianMs'].includes(sort) ? String(FEW) : '1');
  return { sort, dir, min, topic: q.topic, q: q.q, nobody: q.nobody };
}

// Two games can ask the same question, so the open one is known by both.
const mark = r => r.game + ':' + r.key;
const text = r => r.text || 'A question from somebody’s own quiz (its text is not kept)';

export function drawQuestion(one) {
  const choices = [...(one.choices || [])].sort((a, b) => (b.right - a.right) || b.count - a.count);
  const all = choices.reduce((n, c) => n + c.count, 0) + (one.missed || 0);
  if (!all) return '<p class="st-note">Nobody has answered it in this period.</p>';
  const rows = choices.map(c => ({ name: (c.right ? '✓ ' : '') + (c.choice ?? 'Another answer'), n: c.count, tone: c.right ? 'mint' : 'coral', note: [c.right ? 'the right answer' : '', c.count && c.medianMs != null ? 'typically ' + duration(c.medianMs) : ''].filter(Boolean).join(', ') }));
  const known = one.right && !choices.some(c => c.right);
  if (known) rows.unshift({ name: '✓ ' + one.right, n: 0, tone: 'mint', note: 'the right answer' });
  if (one.missed) rows.push({ name: 'No answer in time', n: one.missed, tone: 'lilac' });
  return shares(rows, all) + `<p class="st-note">${esc([one.topic && words(one.topic), one.difficulty && words(one.difficulty), one.lastShown && 'last asked ' + moment(one.lastShown)].filter(Boolean).join(', '))}</p>`;
}

export default {
  async load(api, state, ctx) {
    // The topics for the filter: from the questions answered most, asked once.
    ctx.topics ||= new Set((await api('questions', 'sort=answers&limit=200').catch(() => ({ rows: [] }))).rows.map(r => r.topic).filter(Boolean));
    const list = api('questions', to.query(state, { ...asked(state.q), limit: PAGE, offset: offset(state.q) }));
    const one = state.q.open ? api('questions/' + encodeURIComponent(state.q.open.replace(/^[^:]*:/, '')), to.query(state, { game: state.q.open.split(':')[0] })).catch(error => ({ error: error.message })) : null;
    return { list: await list, one: await one };
  },
  csv: state => 'questions?' + to.query(state, asked(state.q)),
  draw({ list, one }, state, ctx) {
    const now = asked(state.q), set = patch => esc(to.change(state, patch));
    const topics = [...new Set([...(ctx.topics || []), ...list.rows.map(r => r.topic), state.q.topic].filter(Boolean))].sort();
    const tools = `<div class="st-filters">${QUICK.map(([name, patch]) => {
      const on = patch.sort === now.sort && patch.dir === now.dir && patch.nobody === (now.nobody || '');
      return `<a class="st-button${on ? ' is-on' : ''}" id="st-quick-${patch.sort}${patch.nobody}" href="${set({ ...patch, min: '' })}"${on ? ' aria-current="true"' : ''}>${name}</a>`;
    }).join('')}</div><div class="st-filters"><form data-search role="search"><input type="search" id="st-q" name="q" value="${esc(state.q.q || '')}" placeholder="Search the questions" aria-label="Search the questions"><button>Search</button></form>`
      + `<select id="st-topic" data-q="topic" aria-label="Topic"><option value="">All topics</option>${topics.map(t => `<option value="${esc(t)}"${t === state.q.topic ? ' selected' : ''}>${esc(words(t))}</option>`).join('')}</select>`
      + `<select id="st-min" data-q="min" aria-label="How many answers a question needs">${[...new Set([...MIN, +now.min || 1])].sort((a, b) => a - b).map(n => `<option value="${n}"${String(n) === now.min ? ' selected' : ''}>${n === 1 ? 'Any number of answers' : 'At least ' + n + ' answers'}</option>`).join('')}</select></div>`;
    if (!list.rows.length) {
      if (ctx.status && !ctx.status.records) return tools + empty(state, ctx);
      return tools + `<div class="st-empty"><h2>No questions match</h2><p>${+now.min > 1 ? `Only questions with at least ${now.min} answers are shown.` : 'Try a longer period, or take away a filter.'}</p>${+now.min > 1 ? `<p><a class="st-button" href="${set({ min: 1 })}">Show all, also with few answers</a></p>` : ''}</div>`;
    }
    const rows = list.rows.map((r, i) => {
      const open = state.q.open === mark(r), id = 'st-question-' + i;
      return `<tr${open ? ' class="is-open"' : ''}><th scope="row"><a class="st-open" id="${id}" href="${set({ open: open ? '' : mark(r), p: state.q.p })}" aria-expanded="${open}">${esc(text(r))}</a><small>${esc([ctx.name(r.game), r.topic && words(r.topic)].filter(Boolean).join(', '))}</small></th><td>${num(r.shown)}</td><td>${num(r.answers)}</td><td>${share(r.wrong, r.answers)}</td><td class="${r.answers < FEW ? 'is-few' : ''}">${duration(r.medianMs)}</td><td>${r.topWrong ? `${esc(r.topWrong)} <small>${num(r.topWrongCount)}</small>` : '–'}</td></tr>`
        + (open ? `<tr class="st-detail"><td colspan="6">${one?.error ? `<p class="st-error" role="alert">${esc(one.error)}</p>` : one ? drawQuestion(one) : ''}</td></tr>` : '');
    });
    return tools + `<p class="st-note">${plural(list.total, 'question')}. Open one to see what people chose.</p>` + table({
      state, sort: now.sort, dir: now.dir, rows, label: 'Quiz questions', name: 'st-asked',
      cols: [{ label: 'Question' }, { label: 'Asked', sort: 'shown' }, { label: 'Answers', sort: 'answers' }, { label: 'Wrong', sort: 'wrongShare' }, { label: 'Typical time', sort: 'medianMs', why: why(TYPICAL) }, { label: 'Usual mistake' }],
    }) + pager(state, list.total);
  },
};
