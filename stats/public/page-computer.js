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
    const box = (title, all, key, name, note) => {
      const sorted = rows => [...rows].sort(key === 'level' ? (a, b) => order.indexOf(a.level) - order.indexOf(b.level) : (a, b) => b.games - a.games);
      const part = (rows, game) => sorted(rows).map(r => outcome(r, name(r[key]), result => to.games(state, { ...(game && { game }), ...(r[key] && { [key]: r[key] }), result }))).join('');
      const games = [...new Set(all.map(r => r.game))].sort((a, b) => ctx.name(a).localeCompare(ctx.name(b)));
      return `<section class="st-panel"><h2>${title}</h2>${!all.length ? '<p class="st-note">No such games in this period.</p>' : (games.length > 1 ? `<h3>All games</h3>${part(added(all, key))}` : '') + games.map(g => `<h3>${esc(ctx.name(g))}</h3>${part(all.filter(r => r.game === g), g)}`).join('')}<p class="st-note">${note}</p></section>`;
    };
    return `<ul class="st-legend"><li><i class="st-mint"></i>People won</li><li><i class="st-coral st-striped"></i>People lost</li><li><i class="st-lilac"></i>People gave up</li></ul>`
      + `<div class="st-two">${box('By level', levels, 'level', v => LEVELS[v] || 'No level', 'Games where the computer has levels.')}${box('By robot', robots, 'robot', v => v || 'Robot', 'A game with three robots counts once for each of them.')}</div>`;
  },
};
