// A table in its own scrolling box, with headings that sort and, for long lists, pages.
import { esc, num } from './format.js';
import { change } from './address.js';

// cols: [{ label, sort, first, why }]. `sort` is the word in the address; `first` the direction of the first click.
export function table({ state, cols, rows, sort, dir, label, name = '' }) {
  const head = cols.map(c => {
    const on = c.sort && c.sort === sort;
    const to = on ? (dir === 'asc' ? 'desc' : 'asc') : c.first || 'desc';
    const inner = c.sort
      ? `<a class="st-sort" id="st-sort-${esc(c.sort)}" href="${esc(change(state, { sort: c.sort, dir: to }))}">${esc(c.label)}<span aria-hidden="true">${on ? (dir === 'asc' ? '↑' : '↓') : ''}</span></a>`
      : esc(c.label);
    return `<th scope="col"${c.left ? ' class="st-left"' : ''}${on ? ` aria-sort="${dir === 'asc' ? 'ascending' : 'descending'}"` : ''}>${inner}${c.why || ''}</th>`;
  }).join('');
  return `<div class="st-scroll ${name}" tabindex="0" role="region" aria-label="${esc(label)}"><table><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

export const PAGE = 50;
export const offset = q => (Math.max(1, Math.floor(+q.p) || 1) - 1) * PAGE;

export function pager(state, total) {
  if (total <= PAGE) return '';
  const from = offset(state.q), at = from / PAGE + 1, last = Math.ceil(total / PAGE);
  const link = (p, text, id, ok) => ok ? `<a class="st-button" id="${id}" href="${esc(change(state, { p: p === 1 ? '' : p }))}">${text}</a>` : `<span class="st-button is-off" aria-disabled="true">${text}</span>`;
  return `<nav class="st-pager" aria-label="Pages">${link(at - 1, 'Previous', 'st-prev', at > 1)}<span>${num(Math.min(from + 1, total))} to ${num(Math.min(from + PAGE, total))} of ${num(total)}</span>${link(at + 1, 'Next', 'st-next', at < last)}</nav>`;
}
