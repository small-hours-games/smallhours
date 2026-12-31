// Single games: the list, and one game opened.
import { esc, num, plural, duration, moment, words, choiceName, factValue, ENDS, RESULTS, LEVELS, LANGUAGES } from './format.js';
import * as to from './address.js';
import { table, pager, offset, PAGE } from './table.js';
import { empty, gameTitle } from './page-all.js';

const SORTS = ['startedAt', 'ms', 'people'];
const asked = q => ({ sort: SORTS.includes(q.sort) ? q.sort : 'startedAt', dir: q.dir === 'asc' ? 'asc' : 'desc' });

export const against = r => [r.robots && plural(r.robots, 'robot'), LEVELS[r.level]].filter(Boolean).join(', ') || 'People';
const ending = r => r.end === 'finished' && r.result ? RESULTS[r.result] : ENDS[r.end] || words(r.end);

export const list = {
  load: async (api, state) => ({ list: await api('games', to.query(state, { ...asked(state.q), limit: PAGE, offset: offset(state.q) })) }),
  csv: state => 'games?' + to.query(state, asked(state.q)),
  draw({ list: found }, state, ctx) {
    if (!found.total) return empty(state, ctx);
    const { sort, dir } = asked(state.q);
    return `<p class="st-count"><b>${plural(found.total, 'game')}</b></p>` + table({
      state, sort, dir, label: 'Single games',
      cols: [{ label: 'Started', sort: 'startedAt' }, { label: 'Game', left: true }, { label: 'People', sort: 'people' }, { label: 'Length', sort: 'ms' }, { label: 'Against' }, { label: 'How it ended' }],
      rows: found.rows.map(r => `<tr><th scope="row"><a href="${esc(to.href('record', state.q, r.id))}">${esc(moment(r.startedAt))}</a></th><td class="st-left">${esc(ctx.name(r.game))} <small>${esc(r.gameVersion)}</small>${r.pot ? ' <span class="st-tag">pot</span>' : ''}</td><td>${num(r.people)}</td><td>${duration(r.ms)}</td><td>${esc(against(r))}</td><td>${esc(ending(r))}</td></tr>`),
    }) + pager(state, found.total);
  },
};

const labelled = (facts, known = {}) => Object.entries(facts || {}).map(([key, value]) => ({ label: known[key]?.label || words(key), value: known[key]?.kind === 'number' || typeof value === 'number' ? factValue(value, known[key]?.unit) : choiceName(value) }));
const pairs = rows => `<dl class="st-pairs">${rows.map(r => `<div><dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd></div>`).join('')}</dl>`;

// Nobody is named: a person is only a number in this one game.
export function seatNames(seats) {
  let person = 0;
  return seats.map(s => s.robot ? s.robot : 'Person ' + ++person);
}

export const record = {
  load: async (api, state) => ({ game: await api('games/' + encodeURIComponent(state.id), '') }),
  draw({ game }, state, ctx) {
    const known = ctx.game(game.game)?.facts || {}, names = seatNames(game.seats), keys = [...new Set(game.seats.flatMap(s => Object.keys(s.facts || {})))];
    const panel = (title, html) => `<section class="st-panel"><h2>${title}</h2>${html}</section>`;
    const facts = labelled(game.facts, known), options = labelled(game.options);
    const seats = game.seats.map((s, i) => ({ s, name: names[i], cells: keys.map(k => s.facts?.[k] == null ? '–' : labelled({ [k]: s.facts[k] }, known)[0].value) }))
      .sort((a, b) => (a.s.place ?? 99) - (b.s.place ?? 99));
    return `<p><a class="st-back" href="${esc(to.href('games', state.q))}">All single games</a></p><div class="st-game">${gameTitle(game.game, ctx)}<span>${esc(moment(game.startedAt))}</span></div>`
      + pairs([{ label: 'How it ended', value: ENDS[game.end] || words(game.end) }, { label: 'Length', value: duration(game.ms) }, { label: 'Version of the game', value: game.gameVersion }, { label: 'Version of the server', value: game.serverVersion }, { label: 'Language', value: LANGUAGES[game.language] || game.language }, ...(game.level ? [{ label: 'Level of the computer', value: LEVELS[game.level] || game.level }] : []), { label: 'Pot game', value: game.pot ? 'Yes' : 'No' }])
      + '<h2 class="st-title">Who played</h2>' + table({
        state, label: 'Who played', cols: ['Seat', 'Place', 'Score', 'Result', ...keys.map(k => known[k]?.label || words(k))].map(label => ({ label })),
        rows: seats.map(({ s, name, cells }) => `<tr><th scope="row">${esc(name)}${s.robot ? '<small>robot</small>' : ''}</th><td>${s.place ?? '–'}</td><td>${s.score == null ? '–' : num(s.score, 1)}</td><td>${[s.won === true ? 'Won' : s.won === false ? 'Lost' : '', s.left ? 'left early' : ''].filter(Boolean).join(', ') || '–'}</td>${cells.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`),
      })
      + (facts.length || options.length ? `<div class="st-two">${facts.length ? panel('The whole game', pairs(facts)) : ''}${options.length ? panel('Choices in the lobby', pairs(options)) : ''}</div>` : '')
      + (game.questions?.length ? `<h2 class="st-title">Questions</h2><ol class="st-questions">${game.questions.map(q => `<li><p><b>${esc(q.text || 'A question from somebody’s own quiz (its text is not kept)')}</b> <small>${esc([q.topic && words(q.topic), q.difficulty && words(q.difficulty)].filter(Boolean).join(', '))}</small></p>${q.right != null ? `<p class="st-note">Right answer: ${esc(q.right)}</p>` : ''}<ul>${(q.answers || []).map(a => `<li class="${a.right ? 'is-right' : 'is-wrong'}"><span aria-hidden="true">${a.right ? '✓' : '✕'}</span> <span>${esc(a.choice ?? (a.right ? 'Right' : 'Wrong'))}</span> <small>${a.right ? 'right' : 'wrong'}${a.ms != null ? ', ' + duration(a.ms) : ''}</small></li>`).join('')}${q.missed ? `<li>${plural(q.missed, 'person', 'people')} did not answer</li>` : ''}</ul></li>`).join('')}</ol>` : '');
  },
};
