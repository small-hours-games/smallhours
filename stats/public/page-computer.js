// People against the computer: won, lost and given up, for every level and every robot.
import { esc, LEVELS } from './format.js';
import * as to from './address.js';
import { outcome } from './charts.js';
import { empty } from './page-all.js';

const COUNTS = ['games', 'won', 'lost', 'gaveUp'];

// The same level or robot in several games, added up.
export function added(rows, key) {
  const sums = new Map();
  for (const row of rows) {
    const sum = sums.get(row[key]) || { [key]: row[key], games: 0, won: 0, lost: 0, gaveUp: 0 };
    for (const c of COUNTS) sum[c] += row[c] || 0;
    sums.set(row[key], sum);
  }
  return [...sums.values()];
}

export default {
  load: async (api, state) => ({ data: await api('computer', to.query(state)) }),
  sheet: ({ data }, state, ctx) => [['Game', 'Level', 'Robot', 'Games', 'Won', 'Lost', 'Gave up'],
    ...[...data.levels, ...data.robots].map(r => [ctx.name(r.game), LEVELS[r.level] || '', r.robot || '', r.games, r.won, r.lost, r.gaveUp])],
  draw({ data }, state, ctx) {
    const levels = data.levels.filter(r => r.level), { robots } = data;
    if (!levels.length && !robots.length) return ctx.status && !ctx.status.records ? empty(state, ctx) : '<div class="st-empty"><h2>No games against the computer</h2><p>Games with one person, or one team, against robots only are counted here. Try a longer period.</p></div>';
    const order = Object.keys(LEVELS);
    const byLevel = rows => rows.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level)), byGames = rows => rows.sort((a, b) => b.games - a.games);
    const rows = (list, key, game) => list.map(r => outcome(r, key === 'level' ? LEVELS[r.level] || r.level : r.robot, result => to.games(state, { ...(game && { game }), [key]: r[key], result }))).join('');
    const panel = (title, html, note) => `<section class="st-panel"><h2>${esc(title)}</h2>${html}${note ? `<p class="st-note">${note}</p>` : ''}</section>`;
    const none = '<p class="st-note">No such games in this period.</p>';
    const games = [...new Set([...levels, ...robots].map(r => r.game))].sort((a, b) => ctx.name(a).localeCompare(ctx.name(b)));
    return `<ul class="st-legend"><li><i class="st-mint"></i>People won</li><li><i class="st-coral st-striped"></i>People lost</li><li><i class="st-lilac"></i>People gave up</li></ul>`
      + `<div class="st-two is-loose">${panel('By level', rows(byLevel(added(levels, 'level')), 'level') || none, 'Games where the computer has levels.')}${panel('By robot', rows(byGames(added(robots, 'robot')), 'robot') || none, 'A game with three robots counts once for each of them.')}</div>`
      + (games.length > 1 ? `<h2 class="st-title">Game by game</h2><div class="st-two is-loose">${games.map(g => {
        const mine = byLevel(levels.filter(r => r.game === g)), foes = byGames(robots.filter(r => r.game === g));
        return panel(ctx.name(g), (mine.length ? '<h3>By level</h3>' + rows(mine, 'level', g) : '') + (foes.length ? '<h3>By robot</h3>' + rows(foes, 'robot', g) : ''));
      }).join('')}</div>` : '');
  },
};
