// One game. Everything is drawn from what the service and the catalog say about it, so a new game needs no code here.
import { esc, num, duration, words, choiceName, factValue, LEVELS, PEOPLE, FEW } from './format.js';
import * as to from './address.js';
import { share, shares, spreads, few, why } from './charts.js';
import { figures, charts, empty, gameTitle, loadSummary } from './page-all.js';
import { table } from './table.js';

const VERSIONS = 6; // the newest ones; more would not fit side by side
export const TYPICAL = 'The middle value: half are lower and half are higher. One extreme game does not move it, as it does an average.';

export const newestFirst = versions => [...versions].sort((a, b) => String(b).localeCompare(String(a), 'en', { numeric: true }));

const groupName = (by, value) => value == null ? (by === 'level' ? 'No level' : 'Not known') : by === 'level' ? LEVELS[value] || value : by === 'people' ? PEOPLE[value] || value + ' people' : by === 'gameVersion' ? 'Version ' + value : choiceName(value);
const groupFilter = (by, value) => value == null ? null : { [by.replace(':', '.')]: value };

const tile = (fact, body, note = '') => `<section class="st-panel st-fact"><h3>${esc(fact.label === fact.key ? words(fact.key) : fact.label)}</h3>${fact.help ? `<p class="st-note">${esc(fact.help)}</p>` : ''}${body}${note}</section>`;
// What nobody has numbers of yet takes one line, not a box each.
const without = facts => facts.length ? `<p class="st-note">No numbers yet: ${facts.map(f => esc(f.label === f.key ? words(f.key) : f.label)).join(', ')}.</p>` : '';
const each = fact => fact.of === 'seat' ? 'each person' : 'each game';

export function drawFact(fact, groups = []) {
  const same = groups.map(g => ({ name: g.name, fact: g.facts.find(f => f.key === fact.key && f.of === fact.of) }));
  if (!fact.count) return tile(fact, '<p class="st-note">No numbers yet.</p>');
  if (fact.kind === 'number') {
    const body = groups.length ? spreads(same, fact.unit)
      : `<p class="st-typical${fact.count < FEW ? ' is-few' : ''}"><b>${esc(factValue(fact.median, fact.unit))}</b> typical ${why(TYPICAL)} ${few(fact.count)}</p>${spreads([{ fact }], fact.unit)}`;
    return tile(fact, body, `<p class="st-note">${groups.length ? 'All together: average' : 'Average'} ${esc(factValue(fact.average, fact.unit))}, most between ${esc(factValue(fact.p10, fact.unit))} and ${esc(factValue(fact.p90, fact.unit))}. Counted for ${each(fact)}.</p>`);
  }
  if (fact.kind === 'yesno') {
    const row = (name, f) => `<div class="st-row"><span class="st-name">${esc(name)}</span>${f?.count ? share(f.yes, f.count, { tone: 'sky' }) : '<span class="st-few">no numbers</span>'}</div>`;
    return tile(fact, `<div class="st-rows st-yesno">${groups.length ? same.map(g => row(g.name, g.fact)).join('') : row('Yes', fact)}</div>`, `<p class="st-note">${groups.length ? 'All together: ' : ''}${num(fact.yes)} of ${num(fact.count)}. Counted for ${each(fact)}.</p>`);
  }
  const bars = f => f?.count ? shares((f.choices || []).map(c => ({ name: choiceName(c.value), n: c.count })), f.count) : '<p class="st-note">No numbers.</p>';
  return tile(fact, groups.length ? same.map(g => `<h4>${esc(g.name)}</h4>${bars(g.fact)}`).join('') : bars(fact), `<p class="st-note">Counted for ${each(fact)}.</p>`);
}

const comparison = (state, by, rows, label, first) => table({
  state, label, cols: [{ label: first }, { label: 'Games' }, { label: 'Length' }, { label: 'Abandoned' }],
  rows: rows.map(r => {
    const link = patch => to.games(state, { ...by(r.value), ...patch });
    return `<tr><th scope="row">${esc(r.name)}</th><td><a href="${esc(link())}">${num(r.games)}</a></td><td>${duration(r.games ? r.ms / r.games : null)}</td><td>${share(r.abandoned, r.games, { to: link({ end: state.q.end || 'abandoned' }) })}</td></tr>`;
  }),
});

export default {
  async load(api, state) {
    const by = state.q.by || 'gameVersion', ask = value => api('facts', to.query(state, { by: value }));
    const [base, versions, own] = await Promise.all([loadSummary(api, state), ask('gameVersion'), by === 'gameVersion' ? null : ask(by)]);
    // The versions are always needed; without a comparison the groups are left out when it is drawn.
    const facts = own || versions, all = versions.groups || [];
    const newest = newestFirst(all.map(g => g.value)).slice(0, VERSIONS);
    const each = newest.length > 1 ? await Promise.all(newest.map(v => api('summary', to.query(state, { gameVersion: v })))) : [];
    return { ...base, facts, all: all.length, versions: each.map((s, i) => ({ value: newest[i], games: s.games, ms: s.ms, abandoned: s.abandoned })) };
  },
  sheet({ facts }, state) {
    const by = state.q.by || '', parts = by && facts.groups?.length ? facts.groups.map(g => [groupName(by, g.value), g.facts]) : [['All', facts.facts]];
    const row = (group, f, choice, count) => [group, f.label, f.of === 'seat' ? 'person' : 'game', choice, count, ...[f.median, f.average, f.p10, f.p90].map(n => n == null ? '' : +n.toFixed(2)), f.unit];
    return [['Group', 'Number', 'Counted for each', 'Choice', 'Count', 'Typical', 'Average', 'Lowest tenth', 'Highest tenth', 'Unit'],
      ...parts.flatMap(([group, list]) => list.flatMap(f => f.kind === 'choice' ? f.choices.map(c => row(group, f, c.value, c.count)) : f.kind === 'yesno' ? [row(group, f, 'yes', f.yes), row(group, f, 'no', f.count - f.yes)] : [row(group, f, '', f.count)]))];
  },
  draw({ sum, week, facts, versions, all }, state, ctx) {
    const back = `<div class="st-game">${gameTitle(state.id, ctx)}<a href="${esc(to.change(state, { game: '' }))}">All games</a></div>`;
    if (!sum.games) return back + empty(state, ctx);
    const by = state.q.by || '', known = ctx.game(state.id) || {}, options = facts.options || [];
    const choices = [['', 'Nothing'], ['gameVersion', 'Version'], ['level', 'Level of the computer'], ['people', 'Number of people'], ...[...new Set([...Object.keys(known.options || {}), ...options.map(o => o.key)])].map(k => ['option:' + k, words(k)])];
    const groups = (by && facts.groups || []).map(g => ({ ...g, name: groupName(by, g.value) }));
    const legend = groups.length ? `<p class="st-groups">${groups.map(g => { const f = groupFilter(by, g.value); return `<span>${esc(g.name)}: ${f ? `<a href="${esc(to.games(state, f))}">${num(g.games)}</a>` : num(g.games)} ${g.games === 1 ? 'game' : 'games'}</span>`; }).join('')}</p>` : by ? '<p class="st-note">There is nothing to compare here for these games.</p>' : '';
    return back + figures(sum, state, ctx) + charts(sum, week, state, ctx)
      + (versions.length ? `<h2 class="st-title">Versions side by side</h2>${comparison(state, v => ({ gameVersion: v }), versions.map(v => ({ ...v, name: v.value })), 'Versions side by side', 'Version')}${all > versions.length ? `<p class="st-note">The ${versions.length} newest of ${all}.</p>` : ''}` : '')
      + (options.length ? `<h2 class="st-title">Choices in the lobby</h2><div class="st-two">${options.map(o => `<section class="st-panel"><h3>${esc(words(o.key))}</h3>${comparison(state, v => ({ ['option.' + o.key]: v }), o.values.map(v => ({ ...v, name: choiceName(v.value) })), words(o.key), 'Choice')}</section>`).join('')}</div>` : '')
      + (facts.facts?.length ? `<div class="st-head2"><h2 class="st-title">In the game</h2><label class="st-field"><span>Compare by</span><select id="st-by" data-q="by">${choices.map(([v, t]) => `<option value="${esc(v)}"${v === by ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label></div>${legend}<div class="st-two">${facts.facts.filter(f => f.count).map(f => drawFact(f, groups)).join('')}</div>${without(facts.facts.filter(f => !f.count))}`
        : '<h2 class="st-title">In the game</h2><p class="st-note">This game does not tell more about itself yet.</p>');
  },
};
