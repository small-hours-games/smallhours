// All games, and the parts it shares with the page of one game.
import { esc, num, plural, percent, duration, change, sortRows, addDays, hourName, words, DAYS, ENDS, LANGUAGES } from './format.js';
import * as to from './address.js';
import { share, few, columns, timeline, shares, heat, why } from './charts.js';
import { table } from './table.js';

export const empty = (state, ctx) => ctx.status && !ctx.status.records
  ? '<div class="st-empty"><h2>No games yet</h2><p>They show up here when a game ends.</p></div>'
  : `<div class="st-empty"><h2>No games match</h2><p>Try a longer period, or take away a filter.</p><p><a class="st-button" href="${esc(to.href('all', { period: 'all' }))}">Show all games</a></p></div>`;

// The game's own colour is drawn beside its name.
export const gameTitle = (id, ctx) => {
  const color = ctx.game(id)?.color;
  return `<h2${/^#[0-9a-f]{3,8}$/i.test(color) ? ` style="--st-game:${color}"` : ''}>${esc(ctx.name(id))}</h2>`;
};

// The period before counts only if everything in it was recorded: a half-recorded one would show a rise that never was.
export function comparable(state, status, now) {
  const r = to.range(state.q, now), n = to.length(r);
  return Boolean(n && !state.q.day && status?.firstDay && addDays(r.from, -n) >= status.firstDay);
}

const figure = (value, text, link, diff, good) => {
  const tone = diff?.up == null || good == null ? '' : diff.up === good ? ' is-good' : ' is-bad';
  const inside = `<span class="st-big">${value}</span><span>${text}</span>`;
  return `<div class="st-fig">${link ? `<a href="${esc(link)}">${inside}</a>` : `<div>${inside}</div>`}${diff ? `<small class="st-diff${tone}">${diff.up == null ? '' : `<span aria-hidden="true">${diff.up ? '↑' : '↓'}</span> `}${esc(diff.text)}</small>` : ''}</div>`;
};

export function figures(sum, state, ctx) {
  const ok = comparable(state, ctx.status, ctx.today), before = ok ? sum.before : null;
  const n = to.length(to.range(state.q, ctx.today));
  const abandoned = before?.games >= 10 && sum.games >= 10 ? change(percent(sum.abandoned, sum.games), percent(before.abandoned, before.games), 'points') : null;
  return `<div class="st-figs">${figure(num(sum.games), sum.games === 1 ? 'game' : 'games', to.games(state), before && change(sum.games, before.games), true)}${figure(duration(sum.ms), 'played')}${figure(num(sum.people / sum.games, 1), 'people in a game')}${figure(duration(sum.ms / sum.games), 'long on average')}${figure(percent(sum.abandoned, sum.games) + ' %', 'abandoned' + (sum.games < 10 ? ' ' + few(sum.games) : ''), sum.abandoned ? to.games(state, { end: state.q.end || 'abandoned' }) : '', abandoned, false)}</div>`
    + (n ? `<p class="st-note">${before && before.games ? `Compared with the ${plural(n, 'day')} before.` : ok ? `No games in the ${plural(n, 'day')} before to compare with.` : ''}</p>` : '');
}

const list = (counts, names, key, state) => Object.entries(counts || {}).filter(([, n]) => n).sort((a, b) => b[1] - a[1])
  .map(([value, n]) => ({ name: names[value] || words(value), n, href: to.games(state, { [key]: value }) }));

// The service counts hours for one weekday at a time, so the weekday by hour picture takes seven questions.
// It is an extra: without it hours and weekdays are drawn apart.
export async function loadSummary(api, state) {
  const week = state.q.day ? null : Promise.all(DAYS.map((_, i) => api('summary', to.query(state, { day: i + 1 })).then(s => s.hours))).catch(() => null);
  return { sum: await api('summary', to.query(state)), week: await week };
}

export function charts(sum, week, state, ctx) {
  const r = to.range(state.q, ctx.today), older = sum.singleOnly?.length;
  // Days before the first game ever would only be an empty stretch.
  const first = !older && sum.firstDay > r.from && sum.firstDay <= r.to ? sum.firstDay : r.from;
  const time = timeline(sum.days, { from: first, to: r.to, link: b => b.from === b.to ? to.games(state, { day: b.from }) : to.games(state, { period: '', from: b.from, to: b.to }) });
  const panel = (title, html) => `<section class="st-panel"><h2>${title}</h2>${html}</section>`;
  const ends = `<section class="st-panel"><h2>How games end</h2>${shares(list(sum.ends, ENDS, 'end', state).map(x => ({ ...x, tone: x.name === ENDS.finished ? 'mint' : 'coral' })), sum.games)}<h2 class="st-next">Language</h2>${shares(list(sum.languages, LANGUAGES, 'language', state), Object.values(sum.languages).reduce((a, b) => a + b, 0))}</section>`;
  const hours = () => columns(sum.hours.map((n, h) => ({ name: hourName(h), games: n, href: to.games(state, { hour: h }) })), { label: 'Games by the hour they started, Swedish time', axis: ['00:00', '06:00', '12:00', '18:00', '23:00'] });
  // One day has no weekdays to compare.
  const when = week ? `<div class="st-wide">${panel('When people play', heat(week, DAYS, (day, hour) => to.games(state, { day, ...(hour != null && { hour }) })))}</div>`
    : panel('Time of day', hours()) + (state.q.day ? '' : panel('Day of the week', shares(sum.weekdays.map((n, i) => ({ name: DAYS[i], n, href: to.games(state, { day: i + 1 }) })), sum.games)));
  return `<div class="st-two">${panel(`Games a ${time.unit}`, time.html)}${ends}${when}</div>`;
}

const VALUE = { game: (r, ctx) => ctx.name(r.game), games: r => r.games, ms: r => r.ms / r.games, people: r => r.people / r.games, abandoned: r => r.abandoned / r.games };

function sorted(sum, state, ctx) {
  const sort = VALUE[state.q.sort] ? state.q.sort : 'games', dir = state.q.dir === 'asc' ? 'asc' : 'desc';
  return { sort, dir, rows: sortRows(sum.byGame, r => VALUE[sort](r, ctx), dir, sort === 'abandoned' ? r => r.games : undefined) };
}

export default {
  load: loadSummary,
  sheet: ({ sum }, state, ctx) => [['Game', 'Games', 'Average minutes', 'People in a game', 'Abandoned', 'Abandoned %'],
    ...sorted(sum, state, ctx).rows.map(r => [ctx.name(r.game), r.games, +(r.ms / r.games / 60000).toFixed(1), +(r.people / r.games).toFixed(1), r.abandoned, percent(r.abandoned, r.games)])],
  draw({ sum, week }, state, ctx) {
    if (!sum.games) return empty(state, ctx);
    const { rows, sort, dir } = sorted(sum, state, ctx);
    return figures(sum, state, ctx) + charts(sum, week, state, ctx) + '<h2 class="st-title">Game by game</h2>' + table({
      state, sort, dir, label: 'Game by game',
      cols: [{ label: 'Game', sort: 'game', first: 'asc' }, { label: 'Games', sort: 'games' }, { label: 'Length', sort: 'ms', why: why('The average, from start to end.') }, { label: 'People', sort: 'people' }, { label: 'Abandoned', sort: 'abandoned', why: why('Every game that was not played to its end: somebody gave up, everybody left, or it was stopped.') }],
      rows: rows.map(r => {
        const q = { ...state.q, game: r.game };
        return `<tr><th scope="row"><a href="${esc(to.change({ ...state, page: 'all' }, { game: r.game }))}">${esc(ctx.name(r.game))}</a></th><td><a href="${esc(to.games({ q }))}">${num(r.games)}</a></td><td>${duration(r.ms / r.games)}</td><td>${num(r.people / r.games, 1)}</td><td>${share(r.abandoned, r.games, { to: to.games({ q }, { end: state.q.end || 'abandoned' }) })}</td></tr>`;
      }),
    });
  },
};
