// What the action games offer in the lobby, against what their rules take.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';
import { listGames } from '../../src/games/registry.js';

const read = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
const GAMES = {
  'arcade-ping-pong': { place: null, level: 'level' },   // a surprise is drawn by the rules
  'arcade-runner': { length: 'length' },
  'arcade-racing': { map: null, laps: 'laps' },
  'arcade-tilt-ball': { maxRounds: 'maxRounds' },
  'arcade-freeze': { rounds: 'rounds' },
};
const manifest = folder => listGames().find(g => g.folder === folder);

function groups(folder, config, players = 1, more = []) {
  const context = {};
  context.window = context;
  for (const file of ['public/js/game-api.js', ...more, `games/${folder}/client/lib/options.js`]) runInNewContext(read(file), context);
  return context.SH.optionsOf([manifest(folder).id], config, { players });
}

describe('The lobby settings of the action games', () => {
  it.each(Object.keys(GAMES))('%s: the rules take every choice, and start with the marked one', folder => {
    const setup = config => manifest(folder).setup({ players: ['a', 'bot_1'], config });
    const list = groups(folder, {});
    expect(list.map(g => g.key)).toEqual(Object.keys(GAMES[folder]));
    for (const g of list) {
      const field = GAMES[folder][g.key];
      if (!field) continue;
      expect(setup({})[field]).toBe(g.value);
      for (const c of g.choices) expect(setup({ [g.key]: c.value })[field]).toBe(c.value);
    }
  });

  it('ping pong asks for the computer’s level only when somebody plays alone', () => {
    const [place, level] = groups('arcade-ping-pong', { place: 'beach', level: 'hard' });
    expect([place.value, level.value]).toEqual(['beach', 'hard']);
    expect(place.choices.every(c => c.picture.startsWith('<svg'))).toBe(true);
    for (const c of place.choices.slice(1)) expect(manifest('arcade-ping-pong').setup({ players: ['a', 'b'], config: { place: c.value } }).place).toBe(c.value);
    expect(groups('arcade-ping-pong', {}, 2).map(g => g.key)).toEqual(['place']);
  });

  it('racing draws its maps from the roads, and does without them', () => {
    const lib = 'games/arcade-racing/client/lib/', [map] = groups('arcade-racing', { map: 'snow' }, 1, [lib + 'dash.js']);
    expect(map.value).toBe('snow');
    expect(map.choices.at(-1).value).toBe('random');
    for (const c of map.choices.slice(0, -1)) expect(manifest('arcade-racing').setup({ players: ['a'], config: { map: c.value } }).map).toBe(c.value);
    const road = 'window.SH_RACE_TRACK = { MAPS: { snow: { points: [[0, 0], [90, 10], [60, 50]] } } };';
    const context = {};
    context.window = context;
    for (const code of [read('public/js/game-api.js'), read(lib + 'dash.js'), road, read(lib + 'options.js')]) runInNewContext(code, context);
    const drawn = context.SH.optionsOf(['arcade-racing'], {}, { players: 1 })[0].choices;
    expect(drawn.every(c => c.picture.startsWith('<svg'))).toBe(true);
    expect(drawn.find(c => c.value === 'snow').picture).toContain('stroke-dasharray');
  });
});
