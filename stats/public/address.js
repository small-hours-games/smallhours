// The address holds the page and every filter, so a view can be bookmarked, sent and gone back to.
//   /admin/statistics                 all games         /admin/statistics/game/<id>    one game
//   /admin/statistics/questions       quiz questions    /admin/statistics/computer     against the computer
//   /admin/statistics/games           single games      /admin/statistics/games/<id>   one single game
import { today, addDays, daysBetween } from './format.js';

export const HOME = '/admin/statistics';
export const PERIODS = { 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 90 days', 365: 'Last year', all: 'All the time' };

// Chosen above every page, and kept when you go to another tab.
const MAIN = ['period', 'from', 'to', 'game', 'gameVersion', 'people', 'level', 'pot', 'end'];
// Set by a click on a number, shown as a label that can be taken away.
const DRILL = ['day', 'hour', 'language', 'robot', 'result'];
// Only the page itself understands these.
const OWN = ['sort', 'dir', 'p', 'open', 'topic', 'q', 'min', 'nobody', 'by'];
const KNOWN = new Set([...MAIN, ...DRILL, ...OWN]);
const isOption = key => key.startsWith('option.');
export const isDrill = key => DRILL.includes(key) || isOption(key);

const decode = text => { try { return decodeURIComponent(text); } catch { return text; } };

export function parse(pathname, search = '') {
  const [kind = '', id = ''] = pathname.replace(HOME, '').split('/').filter(Boolean).map(decode);
  const q = {};
  for (const [key, value] of new URLSearchParams(search)) if (value && (KNOWN.has(key) || isOption(key))) q[key] = value;
  let page = { game: id && 'game', questions: 'questions', computer: 'computer', games: id ? 'record' : 'games' }[kind] || 'all';
  // One game chosen on "All games" is that game's page.
  let which = page === 'game' || page === 'record' ? id : '';
  if (page === 'all' && q.game) { page = 'game'; which = q.game; }
  if (page === 'game') q.game = which;
  return { page, id: which, q };
}

export function href(page, q = {}, id = '') {
  const own = { ...q };
  if (page === 'game') { id = id || own.game; delete own.game; }
  const path = { all: '', game: '/game/' + encodeURIComponent(id), questions: '/questions', computer: '/computer', games: '/games', record: '/games/' + encodeURIComponent(id) }[page];
  const search = new URLSearchParams(Object.entries(own).filter(([, v]) => v != null && v !== '')).toString();
  return HOME + path + (search ? '?' + search : '');
}

// The same page with something changed. Anything but turning the page starts from the first one again.
export function change(state, patch) {
  const q = { ...state.q, ...patch };
  if (!('p' in patch)) delete q.p;
  if (!('open' in patch)) delete q.open;
  if ('game' in patch) { delete q.gameVersion; delete q.by; for (const key of Object.keys(q)) if (isOption(key)) delete q[key]; }
  if (state.page === 'game' && !q.game) return href('all', q);
  if (state.page === 'all' && q.game) return href('game', { ...q, sort: '', dir: '' });
  return href(state.page, q, state.page === 'record' ? state.id : '');
}

const pick = (q, test) => Object.fromEntries(Object.entries(q).filter(([key]) => test(key)));
export const tab = (state, page) => href(page, pick(state.q, key => MAIN.includes(key)));
// A number that counts games leads to those games.
export const games = (state, patch = {}) => href('games', { ...pick(state.q, key => !OWN.includes(key)), ...patch });

// The first and last day asked for. '' for the first day means from the beginning.
export function range(q, now = today()) {
  if (q.from || q.to) return { from: q.from || '', to: q.to || now };
  if (q.period === 'all') return { from: '', to: now };
  const n = PERIODS[q.period] ? +q.period : 30;
  return { from: addDays(now, 1 - n), to: now };
}
export const length = r => r.from ? daysBetween(r.from, r.to) + 1 : null;

// What the service is asked: its own filter names, never a word it does not know.
export function query(state, extra = {}, now) {
  const { from, to } = range(state.q, now);
  const out = { ...(from && { from }), ...((from || state.q.to) && { to }) };
  for (const [key, value] of Object.entries(state.q)) if (!OWN.includes(key) && !['period', 'from', 'to'].includes(key)) out[key] = value;
  return new URLSearchParams(Object.entries({ ...out, ...extra }).filter(([, v]) => v != null && v !== '')).toString();
}
